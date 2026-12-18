function visible(element) {
  if (!element?.isConnected || !element.getClientRects().length) return false;
  for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
    const style = getComputedStyle(ancestor);
    if (ancestor.hidden || ancestor.inert || ancestor.getAttribute('aria-hidden') === 'true' ||
        style.display === 'none' || style.visibility !== 'visible' || style.opacity === '0' ||
        style.contentVisibility === 'hidden') return false;
  }
  return true;
}

function shown(selector, root = document) {
  const matches = root.querySelectorAll(selector);
  return matches.length === 1 && visible(matches[0]) ? matches[0] : null;
}

function text(element) {
  return element.innerText.trim();
}

function screen(kind, section, heading) {
  const billing = kind === 'billing';
  const paths = billing ? ['/', '/index.html'] : ['/products.html'];
  if (!paths.includes(location.pathname) || Array.from(document.querySelectorAll('.modal')).some(visible)) return null;
  const title = shown('h1');
  const panel = shown(section);
  const label = panel && shown('h2', panel);
  return title && text(title) === (billing ? 'RetailCheck' : 'RetailCheck Products') &&
    label && text(label) === heading ? panel : null;
}

function validArgs(args, key) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return false;
  const keys = Object.keys(args);
  if (!key) return keys.length === 0;
  return keys.length === 1 && keys[0] === key && typeof args[key] === 'string' &&
    args[key].length <= 120 && args[key].trim().length > 0 && !/[\x00-\x1f\x7f]/.test(args[key]);
}

function failure(reason) {
  return {ok: false, reason};
}

function readSchema() {
  return {type: 'object', properties: {}, additionalProperties: false};
}

function draftSchema(key) {
  return {
    type: 'object',
    properties: {[key]: {type: 'string', minLength: 1, maxLength: 120}},
    required: [key],
    additionalProperties: false
  };
}

function draft(args, key, kind, section, heading, selector) {
  if (!validArgs(args, key)) return failure('Provide one nonblank, single-line text value.');
  const panel = screen(kind, section, heading);
  const field = panel && shown(selector, panel);
  if (!(field instanceof HTMLInputElement) || field.type !== 'text' || field.matches(':disabled') || field.readOnly) {
    return failure('The expected editable field is not visible on this screen.');
  }
  if (field.value !== '') return failure('The field already contains text.');
  field.value = args[key];
  return {ok: true, value: field.value};
}

export default [
  {
    name: 'read_product_catalog',
    description: 'Read the visible product rows and displayed product count on the Products screen.',
    inputSchema: readSchema(),
    execute: async (args) => {
      if (!validArgs(args)) return failure('No input is accepted.');
      const panel = screen('products', 'section.products-list', 'All Products');
      const body = panel && shown('tbody#productsTable', panel);
      const count = panel && shown('#productCount', panel);
      if (!body || !count) return failure('The product catalog is not visible.');
      const rows = [];
      for (const row of Array.from(body.rows).filter(visible)) {
        const cells = Array.from(row.cells).slice(-7, -1);
        if (cells.length === 6 && cells.every(visible)) rows.push(cells.map(text));
      }
      return {ok: true, count: text(count), rows};
    }
  },
  {
    name: 'draft_product_search',
    description: 'Draft a query in the empty product search box without running the search.',
    inputSchema: draftSchema('query'),
    execute: async (args) => draft(args, 'query', 'products', 'section.products-list', 'All Products', 'input#productSearch')
  },
  {
    name: 'draft_new_product_name',
    description: 'Draft a name in the empty new-product name field without saving the product.',
    inputSchema: draftSchema('name'),
    execute: async (args) => draft(args, 'name', 'products', 'section.add-product-form', 'Add New Product', 'input#newName')
  },
  {
    name: 'read_quick_add_products',
    description: 'Read the product names, prices, and sold counts shown in Billing Quick Add.',
    inputSchema: readSchema(),
    execute: async (args) => {
      if (!validArgs(args)) return failure('No input is accepted.');
      const panel = screen('billing', 'section.quick-add', 'Quick Add (Frequently Bought)');
      if (!panel) return failure('Billing Quick Add is not visible.');
      const products = [];
      for (const button of panel.querySelectorAll('button.quick-item')) {
        if (!visible(button)) continue;
        const name = shown('.quick-item-name', button);
        const price = shown('.quick-item-price', button);
        const sold = shown('.quick-item-stats', button);
        if (name && price && sold) products.push({name: text(name), price: text(price), sold: text(sold)});
      }
      if (!products.length) return failure('No Quick Add products are visible.');
      return {ok: true, products};
    }
  },
  {
    name: 'read_bill_summary',
    description: 'Read the displayed subtotal, discount, and total without generating a bill.',
    inputSchema: readSchema(),
    execute: async (args) => {
      if (!validArgs(args)) return failure('No input is accepted.');
      const panel = screen('billing', 'section.bill-summary', 'Bill Summary');
      const subtotal = panel && shown('#subtotalAmount', panel);
      const discount = panel && shown('#discountAmount', panel);
      const total = panel && shown('#totalAmount', panel);
      if (!subtotal || !discount || !total) return failure('The billing totals are not visible.');
      return {ok: true, subtotal: text(subtotal), discount: text(discount), total: text(total)};
    }
  },
  {
    name: 'draft_checkout_barcode',
    description: 'Draft a barcode in the empty billing product entry field without looking it up.',
    inputSchema: draftSchema('barcode'),
    execute: async (args) => draft(args, 'barcode', 'billing', 'section.product-entry', 'Product Entry', 'input#barcodeInput')
  }
];
