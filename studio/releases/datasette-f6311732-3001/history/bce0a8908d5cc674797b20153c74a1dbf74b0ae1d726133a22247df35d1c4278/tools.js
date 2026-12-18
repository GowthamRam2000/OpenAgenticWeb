function deny(reason) {
  return { ok: false, reason };
}

function visible(element) {
  if (!element || !element.getClientRects().length || getComputedStyle(element).visibility !== 'visible') return false;
  for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
    if (ancestor.matches('[hidden], [inert], [aria-hidden="true"]')) return false;
    const style = getComputedStyle(ancestor);
    if (style.opacity === '0' || style.contentVisibility === 'hidden' || style.clip !== 'auto') return false;
  }
  return true;
}

function one(scope, selector) {
  const matches = scope.querySelectorAll(selector);
  return matches.length === 1 && visible(matches[0]) ? matches[0] : null;
}

function text(element) {
  return element.innerText.trim();
}

function publicText(element) {
  return visible(element) && text(element) !== '' && !text(element).includes('🔒');
}

function screen(kind) {
  const body = document.body;
  if (!body || ['index', 'db', 'table', 'row'].filter(name => body.classList.contains(name)).join('') !== kind) return null;
  if (body.querySelector('header nav .actor, header nav form[action$="/-/logout"]')) return null;
  const content = one(body, ':scope > .not-footer > section.content');
  if (!content) return null;
  const heading = one(content, kind === 'db' || kind === 'table' ? ':scope > .page-header > h1' : ':scope > h1');
  return publicText(heading) ? { content, heading } : null;
}

function localLink(anchor) {
  if (!visible(anchor) || !anchor.hasAttribute('href') || !URL.canParse(anchor.href, location.href)) return null;
  const url = new URL(anchor.href, location.href);
  if (url.origin !== location.origin || url.protocol !== location.protocol || url.search || url.hash) return null;
  return url.pathname;
}

function filterForm(content) {
  const form = one(content, ':scope > form.filters[method="get"]');
  if (!form || !one(form, 'input[type="submit"][value="Apply"]') || !URL.canParse(form.action, location.href)) return null;
  const action = new URL(form.action, location.href);
  return action.origin === location.origin && action.pathname === location.pathname ? form : null;
}

function visibleGrid(content) {
  const table = one(content, ':scope > .table-wrapper > table.rows-and-columns');
  if (!table) return null;
  const rows = Array.from(table.querySelectorAll(':scope > tbody > tr')).filter(visible);
  const headers = Array.from(table.querySelectorAll(':scope > thead > tr > th'));
  const columns = headers.filter(visible).map(text);
  const cells = rows.map(row => Array.from(row.querySelectorAll(':scope > td')).filter(visible));
  return headers.length && cells.length && cells.every(row => row.length === headers.length)
    ? { columns, cells } : null;
}

function tool(name, description, kind, read, properties = {}, required = []) {
  return {
    name,
    description,
    inputSchema: { type: 'object', properties, additionalProperties: false, ...(required.length ? { required } : {}) },
    execute: async (args) => {
      if (!args || typeof args !== 'object' || Array.isArray(args) ||
          Object.keys(args).some(key => !Object.hasOwn(properties, key)) ||
          required.some(key => !Object.hasOwn(args, key))) return deny('Invalid input.');
      const page = screen(kind);
      return page ? read(page, args) : deny('Open the matching public Datasette screen.');
    }
  };
}

export default [
  tool('read_database_catalog', 'Read the public database names and links listed on the catalog page.', 'index', ({ content, heading }) => {
    const databases = [];
    for (const title of content.querySelectorAll(':scope > h2')) {
      if (!publicText(title)) continue;
      const anchor = one(title, ':scope > a[href]');
      const path = localLink(anchor);
      if (path) databases.push({ name: text(anchor), path });
    }
    return databases.length ? { ok: true, title: text(heading), databases } : deny('No visible public database listing.');
  }),
  tool('read_database_overview', 'Read the visible public table names, columns, and reported sizes on the database page.', 'db', ({ content, heading }) => {
    const label = one(content, ':scope > h2#tables');
    if (!label || text(label) !== 'Tables') return deny('No visible table overview.');
    const tables = [];
    for (const entry of content.querySelectorAll(':scope > .db-table')) {
      const title = one(entry, ':scope > h3');
      if (!publicText(title) || title.querySelector('em')) continue;
      const anchor = one(title, ':scope > a[href]');
      const path = localLink(anchor);
      const details = Array.from(entry.querySelectorAll(':scope > p')).filter(visible).map(text);
      if (path && details.length === 2) tables.push({ name: text(anchor), path, columns: details[0], size: details[1] });
    }
    return tables.length ? { ok: true, title: text(heading), tables } : deny('No visible public tables.');
  }),
  tool('read_table_records', 'Read the cells on the current public table page and list visible record links separately.', 'table', ({ content }) => {
    if (!filterForm(content)) return deny('No matching table filter form.');
    const grid = visibleGrid(content);
    if (!grid) {
      const empty = one(content, ':scope > p.zero-results');
      return empty && text(empty) === '0 records'
        ? { ok: true, summary: text(empty), columns: [], rows: [], recordLinks: [] }
        : deny('No visible record grid.');
    }
    const recordLinks = [];
    grid.cells.forEach((row, rowIndex) => {
      const first = row[0];
      const anchor = first.matches('td.type-pk') && one(first, ':scope > a[href]');
      if (!anchor) return;
      const path = localLink(anchor);
      if (path && path.slice(0, path.lastIndexOf('/')) === location.pathname) {
        recordLinks.push({ rowIndex, label: text(anchor), path });
      }
    });
    return { ok: true, columns: grid.columns, rows: grid.cells.map(row => row.map(text)), recordLinks };
  }),
  tool('read_result_summary', 'Read the result count and filter summary as displayed above the table filters.', 'table', ({ content }) => {
    const summary = filterForm(content)?.previousElementSibling;
    return summary?.matches('h3') && visible(summary) && text(summary)
      ? { ok: true, summary: text(summary) } : deny('No visible result summary.');
  }),
  tool('read_record_detail', 'Read the heading and visible field values of the open public record.', 'row', ({ content, heading }) => {
    const tablePath = location.pathname.slice(0, location.pathname.lastIndexOf('/'));
    const tableCrumb = Array.from(document.querySelectorAll('header nav p.crumbs > a[href]'))
      .find(anchor => localLink(anchor) === tablePath);
    const grid = visibleGrid(content);
    if (!tableCrumb || !grid || grid.cells.length !== 1) return deny('No matching public record detail.');
    return { ok: true, title: text(heading), columns: grid.columns, values: grid.cells[0].map(text) };
  }),
  tool('draft_table_filter', 'Fill the blank filter value and leave column selection, review, and submission to the visitor.', 'table', ({ content }, { value }) => {
    if (typeof value !== 'string' || !value.trim() || value.length > 200 || /[\u0000-\u001f\u007f]/u.test(value)) {
      return deny('Enter a nonblank single-line value of at most 200 characters.');
    }
    const form = filterForm(content);
    const field = form && one(form, ':scope > .filter-row > input.filter-value[type="text"][name="_filter_value"]');
    if (!field || field.form !== form || field.matches(':disabled, [readonly]')) return deny('No editable new filter value field.');
    if (field.value !== '') return deny('The filter value already contains text.');
    field.value = value;
    return { ok: true, value: field.value };
  }, { value: { type: 'string', minLength: 1, maxLength: 200 } }, ['value'])
];
