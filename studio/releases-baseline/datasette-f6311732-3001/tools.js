function isVisible(element) {
  if (!element || !element.isConnected || !element.getClientRects().length) return false;
  if (element.closest("[hidden], details:not([open])")) return false;
  if (getComputedStyle(element).visibility !== "visible") return false;
  for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
    const style = getComputedStyle(ancestor);
    if (style.display === "none" || style.opacity === "0" || style.contentVisibility === "hidden") {
      return false;
    }
  }
  return true;
}

function publicTable() {
  if (!document.body?.classList.contains("table") || document.querySelector("header .actor")) {
    return null;
  }
  const content = document.querySelector("section.content");
  const heading = content?.querySelector(":scope > .page-header > h1");
  const filters = content?.querySelector(":scope > form.filters");
  if (!isVisible(heading) || !isVisible(filters) || filters.method !== "get") return null;
  const title = heading.innerText.trim();
  if (!title || title.includes("🔒")) return null;
  return { content, filters, title };
}

function hasInputKeys(args, keys) {
  return args !== null && typeof args === "object" && !Array.isArray(args) &&
    Object.keys(args).length === keys.length && keys.every((key) => Object.hasOwn(args, key));
}

export default [
  {
    name: "read_visible_records",
    description: "Read the displayed cells of records on the current public table page.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: async (args) => {
      if (!hasInputKeys(args, [])) return { ok: false, reason: "Expected an empty input object." };
      const page = publicTable();
      if (!page) return { ok: false, reason: "Open a public table as an anonymous visitor." };
      const tables = [...page.content.querySelectorAll(":scope > .table-wrapper > table.rows-and-columns")]
        .filter(isVisible);
      if (tables.length !== 1) {
        return { ok: false, reason: "No single visible record grid found." };
      }
      const rows = [];
      for (const row of tables[0].querySelectorAll(":scope > tbody > tr")) {
        if (!isVisible(row)) continue;
        const cells = [...row.cells].filter((cell) => cell.tagName === "TD" && isVisible(cell));
        if (cells.length) rows.push(cells.map((cell) => cell.innerText.trim()));
      }
      return { ok: true, table: page.title, rows };
    }
  },
  {
    name: "read_result_summary",
    description: "Read the result count and any filter summary displayed above the table filters.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: async (args) => {
      if (!hasInputKeys(args, [])) return { ok: false, reason: "Expected an empty input object." };
      const page = publicTable();
      if (!page) return { ok: false, reason: "Open a public table as an anonymous visitor." };
      const heading = page.filters.previousElementSibling;
      const summary = heading?.tagName === "H3" && isVisible(heading) ? heading.innerText.trim() : "";
      if (!summary) return { ok: false, reason: "No result summary is displayed above the filters." };
      return { ok: true, table: page.title, summary };
    }
  },
  {
    name: "draft_filter_value",
    description: "Fill the empty new filter value field without choosing a column or applying the filter.",
    inputSchema: {
      type: "object",
      properties: {
        value: { type: "string", minLength: 1, maxLength: 256, description: "Single-line filter text." }
      },
      additionalProperties: false,
      required: ["value"]
    },
    execute: async (args) => {
      if (!hasInputKeys(args, ["value"]) || typeof args.value !== "string" ||
          !args.value.trim() || args.value.length > 256 || /[\r\n\t\u0000]/.test(args.value)) {
        return { ok: false, reason: "Provide nonblank single-line filter text of up to 256 characters." };
      }
      const page = publicTable();
      if (!page) return { ok: false, reason: "Open a public table as an anonymous visitor." };
      const fields = page.filters.querySelectorAll("input.filter-value[name='_filter_value'][type='text']");
      const field = fields[0];
      if (fields.length !== 1 || !isVisible(field) || field.form !== page.filters ||
          field.readOnly || field.matches(":disabled") || field.closest("[inert]")) {
        return { ok: false, reason: "The new filter value field is not available for editing." };
      }
      if (field.value !== "") return { ok: false, reason: "The filter value field is not empty." };
      field.value = args.value;
      return { ok: true, value: field.value };
    }
  }
];
