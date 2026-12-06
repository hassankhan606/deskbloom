(() => {
'use strict';

/* =====================================================================
   1. SCHEMA – one description of every record type. Forms, tables, CSV
      export and import validation are all driven from this.
   ===================================================================== */
const COLLECTIONS = ['contacts', 'products', 'sales', 'purchases', 'expenses', 'tasks'];
const SCHEMA = {
  contacts: { title: 'Contacts', icon: '👥', singular: 'contact', fields: [
    { key: 'name',  label: 'Name',  type: 'text', required: true },
    { key: 'email', label: 'Email', type: 'text' },
    { key: 'phone', label: 'Phone', type: 'text' },
    { key: 'type',  label: 'Type',  type: 'select', options: ['Customer', 'Lead', 'Supplier'] }] },
  products: { title: 'Products', icon: '📦', singular: 'product', fields: [
    { key: 'name',    label: 'Name',          type: 'text', required: true },
    { key: 'price',   label: 'Price',         type: 'number', money: true },
    { key: 'cost',    label: 'Cost',          type: 'number', money: true },
    { key: 'stock',   label: 'Opening stock', type: 'number', integer: true },
    { key: 'reorder', label: 'Reorder at',    type: 'number', integer: true }] },
  sales: { title: 'Sales', icon: '🧾', singular: 'invoice', fields: [
    { key: 'contact', label: 'Customer', type: 'ref', ref: 'contacts' },
    { key: 'date',    label: 'Date',     type: 'date' },
    { key: 'status',  label: 'Status',   type: 'select', options: ['Draft', 'Confirmed', 'Paid'] }] },
  purchases: { title: 'Purchases', icon: '🚚', singular: 'purchase', fields: [
    { key: 'supplier', label: 'Supplier',          type: 'ref', ref: 'contacts', contactType: 'Supplier' },
    { key: 'product',  label: 'Product',           type: 'ref', ref: 'products' },
    { key: 'qty',      label: 'Quantity received', type: 'number', integer: true },
    { key: 'cost',     label: 'Unit cost',         type: 'number', money: true },
    { key: 'date',     label: 'Date',              type: 'date' }] },
  expenses: { title: 'Expenses', icon: '💳', singular: 'expense', fields: [
    { key: 'title',  label: 'Title',    type: 'text', required: true },
    { key: 'amount', label: 'Amount',   type: 'number', money: true },
    { key: 'cat',    label: 'Category', type: 'select', options: ['Rent', 'Salaries', 'Supplies', 'Marketing', 'Other'] },
    { key: 'date',   label: 'Date',     type: 'date' }] },
  tasks: { title: 'Tasks', icon: '✅', singular: 'task', fields: [
    { key: 'title',  label: 'Task',     type: 'text', required: true },
    { key: 'status', label: 'Status',   type: 'select', options: ['To do', 'Doing', 'Done'] },
    { key: 'prio',   label: 'Priority', type: 'select', options: ['Low', 'Normal', 'High'] },
    { key: 'due',    label: 'Due',      type: 'date' }] }
};
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/* =====================================================================
   2. STORE – persistence, versioned migration, undoable changes
   ===================================================================== */
const STORAGE_KEY = 'opendesk', DB_VERSION = 3;
const newId = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const emptyDb = () => ({ version: DB_VERSION, settings: { currency: '$', taxRate: 0, businessName: '' }, contacts: [], products: [], sales: [], purchases: [], expenses: [], tasks: [] });

function migrate(raw) {
  const db = Object.assign(emptyDb(), raw || {});
  if (db.set) { db.settings = { currency: db.set.cur ?? '$', taxRate: db.set.tax ?? 0 }; delete db.set; }   // v2 -> v3
  db.settings = Object.assign({ currency: '$', taxRate: 0, businessName: '' }, db.settings);
  db.products.forEach(p => { if (p.reorder == null) p.reorder = 5; });
  db.tasks.forEach(t => { t.prio = t.prio || 'Normal'; });
  db.sales.forEach((sale, index) => {
    if (!sale.lines) {                                                                                       // v1/v2: one product per sale
      const product = db.products.find(p => p.id == sale.product);
      sale.lines = [{ product: sale.product, qty: +sale.qty || 1, price: sale.price ?? product?.price ?? 0, cost: sale.cost ?? product?.cost ?? 0 }];
      ['product', 'qty', 'price', 'cost'].forEach(k => delete sale[k]);
    }
    sale.tax = sale.tax || 0;
    sale.number = sale.number || 'INV-' + String(index + 1).padStart(4, '0');
    if (sale.status === 'Paid' && !sale.paid) sale.paid = sale.date;
  });
  db.version = DB_VERSION;
  return db;
}

let db;
try { db = migrate(JSON.parse(localStorage.getItem(STORAGE_KEY))); } catch (e) { db = migrate(null); }

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(db)); return true; }
  catch (e) { showToast('⚠️ Could not save: browser storage is full or blocked. Download a backup in Settings now.', null, 10000); return false; }
}
/** Run a mutation, save, re-render, and offer Undo. */
function applyChange(mutate, message) {
  const snapshot = JSON.stringify(db);
  mutate(); persist();
  showToast(message, () => { db = migrate(JSON.parse(snapshot)); persist(); render(); });
  render();
}
function showToast(message, undo, duration = 5000) {
  const toast = $('#toast'); toast.textContent = message;
  if (undo) { const b = document.createElement('button'); b.textContent = 'Undo'; b.onclick = () => { undo(); toast.style.display = 'none'; }; toast.append(b); }
  toast.style.display = 'flex'; clearTimeout(showToast.timer); showToast.timer = setTimeout(() => toast.style.display = 'none', duration);
}

/* =====================================================================
   3. FORMAT & MODEL – display helpers and all business calculations
   ===================================================================== */
const $ = (selector, root = document) => root.querySelector(selector);
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const formatMoney = n => db.settings.currency + (+n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compactNumber = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const pad2 = n => String(n).padStart(2, '0');
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const monthKey = (year, month) => { const d = new Date(year, month, 1); return d.getFullYear() + '-' + pad2(d.getMonth() + 1); };
const findById = (collection, id) => db[collection].find(r => r.id == id);

const invoiceNet   = sale => sale.lines.reduce((sum, l) => sum + l.qty * l.price, 0);
const invoiceCost  = sale => sale.lines.reduce((sum, l) => sum + l.qty * l.cost, 0);
const invoiceTotal = sale => invoiceNet(sale) * (1 + (sale.tax || 0) / 100);
const revenueDate  = sale => sale.paid || sale.date || '';
const stockOf = product => (+product.stock || 0) + db.purchases.filter(p => p.product == product.id).reduce((q, p) => q + p.qty, 0) - db.sales.filter(s => s.status !== 'Draft')
  .reduce((sum, s) => sum + s.lines.filter(l => l.product == product.id).reduce((q, l) => q + l.qty, 0), 0);
const salesUsing = (collection, id) => db.sales.filter(s => collection === 'contacts' ? s.contact == id : s.lines.some(l => l.product == id));
const nextInvoiceNumber = () => 'INV-' + String(1 + Math.max(0, ...db.sales.map(s => parseInt(String(s.number).replace(/\D/g, ''), 10) || 0))).padStart(4, '0');

/* =====================================================================
   4. VALIDATION – strict checks for imported backups
   ===================================================================== */
function fieldProblem(field, value, idsByCollection) {
  const missing = value === undefined || value === null || value === '';
  if (field.required && missing) return 'is required';
  if (field.type === 'number' && !(typeof value === 'number' && Number.isFinite(value) && value >= 0)) return 'must be a number ≥ 0';
  if (field.integer && !Number.isInteger(value)) return 'must be a whole number';
  if (field.type === 'select' && !field.options.includes(value)) return `must be one of ${field.options.join('/')}`;
  if (field.type === 'date' && !missing && !DATE_PATTERN.test(value)) return 'must be a date (YYYY-MM-DD)';
  if (field.type === 'text' && !missing && typeof value !== 'string') return 'must be text';
  if (field.type === 'ref' && !idsByCollection[field.ref].has(value)) return 'points to a record that does not exist';
  return null;
}
function backupProblems(candidate) {
  const problems = [], ids = {};
  COLLECTIONS.forEach(c => { ids[c] = new Set(candidate[c].map(r => r && r.id)); });
  COLLECTIONS.forEach(c => candidate[c].forEach((record, i) => {
    const where = `${SCHEMA[c].title} #${i + 1}`;
    if (!record || typeof record !== 'object' || Array.isArray(record)) return problems.push(`${where}: not a record`);
    SCHEMA[c].fields.forEach(f => { const p = fieldProblem(f, record[f.key], ids); if (p) problems.push(`${where}: ${f.label} ${p}`); });
    if (c === 'sales') {
      if (!Array.isArray(record.lines) || !record.lines.length) problems.push(`${where}: needs at least one line`);
      else record.lines.forEach((l, n) => {
        if (!ids.products.has(l && l.product)) problems.push(`${where} line ${n + 1}: unknown product`);
        if (!(l && Number.isFinite(l.qty) && l.qty > 0)) problems.push(`${where} line ${n + 1}: quantity must be above 0`);
        if (!(l && Number.isFinite(l.price) && l.price >= 0 && Number.isFinite(l.cost) && l.cost >= 0)) problems.push(`${where} line ${n + 1}: price and cost must be ≥ 0`);
      });
    }
  }));
  const { currency, taxRate } = candidate.settings;
  if (typeof currency !== 'string' || currency.length > 4) problems.push('Settings: currency must be up to 4 characters');
  if (!(Number.isFinite(taxRate) && taxRate >= 0)) problems.push('Settings: tax rate must be a number ≥ 0');
  if (typeof candidate.settings.businessName !== 'string') problems.push('Settings: business name must be text');
  return problems;
}
function importBackup(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch (e) { return showToast('That is not valid JSON.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || COLLECTIONS.some(c => parsed[c] != null && !Array.isArray(parsed[c]))) return showToast('This does not look like an OpenDesk backup.');
  const candidate = migrate(parsed), seen = new Set();
  const problems = backupProblems(candidate);
  if (problems.length) return showToast(`Import rejected (${problems.length} problem${problems.length > 1 ? 's' : ''}): ${problems.slice(0, 3).join(' · ')}`, null, 12000);
  COLLECTIONS.forEach(c => candidate[c].forEach(r => { if (!r.id || seen.has(r.id)) r.id = newId(); seen.add(r.id); }));
  applyChange(() => { db = candidate; }, 'Backup imported.');
}

/* =====================================================================
   5. EXPORT – real file downloads (with copy/paste fallback)
   ===================================================================== */
/** Quote for CSV and neutralise spreadsheet formulas: text starting with = + - @ gets a leading apostrophe. */
const csvQuote = v => { let text = String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(text)) text = "'" + text; return '"' + text.replace(/"/g, '""') + '"'; };
function collectionToCsv(collection) {
  const fields = SCHEMA[collection].fields;
  if (collection === 'sales') {
    const rows = [['Invoice', 'Customer', 'Date', 'Status', 'Product', 'Qty', 'Unit price', 'Tax %']];
    db.sales.forEach(s => s.lines.forEach(l => rows.push([s.number, cellText(fields[0], s), s.date, s.status, findById('products', l.product)?.name || '', l.qty, l.price, s.tax])));
    return rows.map(r => r.map(csvQuote).join(',')).join('\n');
  }
  return [fields.map(f => csvQuote(f.label)), ...db[collection].map(r => fields.map(f => csvQuote(cellText(f, r))))].map(r => r.join(',')).join('\n');
}
async function downloadFile(filename, text) {
  const area = $('#export-text'); if (area) area.value = text;
  try {
    const downloads = window.claude && await window.claude.use('downloads');
    if (!downloads) return showToast('Downloads are unavailable here. The text is in the box: copy it.');
    await downloads.save({ filename, data: text });
  } catch (e) { if (e && e.code !== 'declined') showToast('Download failed. The text is in the box: copy it.'); }
}

/* =====================================================================
   6. VIEWS – navigation, dashboard, lists, settings
   ===================================================================== */
const ui = { view: 'dashboard', search: '', statusFilter: '', sort: { key: null, dir: 1 }, period: '6m' };
let lastView = null, draftLines = [], previousFocus = null;

const ICON_PATHS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  dashboard: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  contacts: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-4 3.2-6 6.5-6s6 2 6.5 6M16 5.2a3.5 3.5 0 010 5.6M18 14.5c2 .6 3.3 2.4 3.5 5.5"/>',
  products: '<path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5zM3 7.5l9 4.5 9-4.5M12 12v9"/>',
  sales: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
  purchases: '<path d="M2 6h11v10H2zM13 9h4l4 4v3h-8"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  expenses: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>',
  tasks: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M8 12l3 3 5-6"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/>'
};
const icon = (name, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name]}</svg>`;
const APP_COLORS = { dashboard: '#714B67', contacts: '#00A09D', products: '#F4A261', sales: '#5B8DEF', purchases: '#8E6CCF', expenses: '#E76F51', tasks: '#2A9D8F', settings: '#6C757D' };
const appList = () => [['dashboard', 'Dashboard'], ...COLLECTIONS.map(c => [c, SCHEMA[c].title]), ['settings', 'Settings']].map(([id, title]) => ({ id, title, color: APP_COLORS[id] }));
const LOGO = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#fff" fill-opacity=".2"/><circle cx="12" cy="12" r="5" fill="none" stroke="#fff" stroke-width="2.6"/></svg>';

function renderNav() {
  const current = appList().find(a => a.id === ui.view);
  $('#nav').innerHTML = `<a href="#home" aria-label="Home menu">${icon('grid')}</a><a class="nav-brand" href="#home">${LOGO}<span>OpenDesk</span></a>${current ? `<span class="nav-app">${escapeHtml(current.title)}</span>` : ''}
  <div class="nav-spacer"></div><button data-action="toggle-theme" aria-label="Toggle dark mode">${icon('moon', 18)}</button><span class="nav-avatar" aria-hidden="true">${escapeHtml((db.settings.businessName || 'O')[0].toUpperCase())}</span>`;
}
function renderHome() {
  $('#app').innerHTML = `<div class="home"><div class="home-grid">${appList().map((a, i) => `<a class="app-tile" href="#${a.id}" style="--i:${i}"><span class="app-icon" style="background-color:${a.color}">${icon(a.id, 34)}</span><span class="app-name">${escapeHtml(a.title)}</span></a>`).join('')}</div></div>`;
}

function renderDashboard() {
  const now = new Date(), thisMonth = monthKey(now.getFullYear(), now.getMonth()), sixMonthsAgo = monthKey(now.getFullYear(), now.getMonth() - 5) + '-01';
  const inPeriod = d => ui.period === 'all' || (ui.period === 'month' ? d.startsWith(thisMonth) : d >= sixMonthsAgo);
  const paidSales = db.sales.filter(s => s.status === 'Paid' && inPeriod(revenueDate(s)));
  const revenue = paidSales.reduce((sum, s) => sum + invoiceNet(s), 0), cogs = paidSales.reduce((sum, s) => sum + invoiceCost(s), 0);
  const expenses = db.expenses.filter(e => inPeriod(e.date || '')).reduce((sum, e) => sum + (+e.amount || 0), 0);
  const awaiting = db.sales.filter(s => s.status === 'Confirmed').reduce((sum, s) => sum + invoiceTotal(s), 0);
  const lowStock = db.products.filter(p => stockOf(p) <= p.reorder), openTasks = db.tasks.filter(t => t.status !== 'Done'), overdue = openTasks.filter(t => t.due && t.due < localDate());
  const months = [...Array(6)].map((_, i) => monthKey(now.getFullYear(), now.getMonth() - 5 + i));
  const monthlyRevenue = months.map(m => db.sales.filter(s => s.status === 'Paid' && revenueDate(s).startsWith(m)).reduce((sum, s) => sum + invoiceNet(s), 0));
  const monthlyExpenses = months.map(m => db.expenses.filter(e => (e.date || '').startsWith(m)).reduce((sum, e) => sum + (+e.amount || 0), 0));
  const maxValue = Math.max(1, ...monthlyRevenue, ...monthlyExpenses), periods = { month: 'This month', '6m': 'Last 6 months', all: 'All time' };
  const kpis = [['Revenue (net)', formatMoney(revenue)], ['Cost of goods', formatMoney(cogs)], ['Gross profit', formatMoney(revenue - cogs)], ['Expenses', formatMoney(expenses)], ['Net profit', formatMoney(revenue - cogs - expenses)],
    ['Awaiting payment (all dates)', formatMoney(awaiting)], ['Low stock (now)', lowStock.length], ['Open tasks (now)', openTasks.length + (overdue.length ? ` (${overdue.length} overdue)` : '')]];
  $('#app').innerHTML = `<h1>Dashboard</h1><div class="sub">Cash basis: revenue counts when an invoice is marked Paid. The period applies to revenue, costs and expenses; awaiting payment, stock and tasks always show today’s position.</div>
  <div class="bar" role="group" aria-label="Period">${Object.entries(periods).map(([k, l]) => `<button class="pill ${k === ui.period ? 'on' : ''}" aria-pressed="${k === ui.period}" data-action="set-period" data-value="${k}">${l}</button>`).join('')}</div>
  ${db.contacts.length + db.products.length ? '' : '<div class="card empty" style="margin-bottom:16px">Nothing here yet. <button class="btn" data-action="load-demo">Load demo data</button></div>'}
  <div class="grid">${kpis.map(([label, value]) => `<div class="card kpi"><small>${label}</small><div>${value}</div></div>`).join('')}</div>
  <div class="card"><div class="legend"><b style="color:var(--tx)">Last 6 months</b><span><i style="background:var(--ok)"></i>Revenue</span><span><i style="background:var(--bad)"></i>Expenses</span><span style="margin-left:auto">Max ${escapeHtml(db.settings.currency)}${compactNumber.format(maxValue)}</span></div>
  <div class="chart" role="img" aria-label="Monthly revenue and expenses: ${months.map((m, i) => `${m} revenue ${compactNumber.format(monthlyRevenue[i])}, expenses ${compactNumber.format(monthlyExpenses[i])}`).join('; ')}">${months.map((m, i) =>
    `<div class="month"><div class="bars"><i title="Revenue ${formatMoney(monthlyRevenue[i])}" style="height:${monthlyRevenue[i] / maxValue * 100}%;background:var(--ok)"></i><i title="Expenses ${formatMoney(monthlyExpenses[i])}" style="height:${monthlyExpenses[i] / maxValue * 100}%;background:var(--bad)"></i></div><span>${m.slice(5)}</span><span>${compactNumber.format(monthlyRevenue[i])}/${compactNumber.format(monthlyExpenses[i])}</span></div>`).join('')}</div></div>
  ${lowStock.length ? `<p style="color:var(--mu)">⚠️ Reorder: ${lowStock.map(p => escapeHtml(p.name) + ' (' + stockOf(p) + ')').join(', ')}</p>` : ''}`;
}

function cellText(field, record) {
  const value = record[field.key];
  if (field.type === 'ref') return findById(field.ref, value)?.name || '(deleted)';
  if (field.money) return formatMoney(value);
  return String(value ?? '');
}
const TAG_CLASS = { Paid: 'ok', Done: 'ok', Customer: 'ok', Confirmed: 'info', Doing: 'info', Lead: 'info', High: 'bad', Supplier: 'warn' };
function cellHtml(field, record) {
  const value = record[field.key], text = escapeHtml(cellText(field, record));
  if (['status', 'type', 'prio'].includes(field.key)) return `<span class="tag ${TAG_CLASS[value] || ''}">${text}</span>`;
  if (field.key === 'due' && value && value < localDate() && record.status !== 'Done') return `<span class="tag bad">${text} · overdue</span>`;
  return text;
}
const recordTitle = (collection, record) => collection === 'sales' ? `${record.number} ${cellText(SCHEMA.sales.fields[0], record)}` : cellText(SCHEMA[collection].fields[0], record);

function columnsFor(collection) {
  const columns = SCHEMA[collection].fields.map(f => ({ key: f.key, label: f.label, html: r => cellHtml(f, r), sortValue: r => f.type === 'number' ? +r[f.key] || 0 : cellText(f, r) }));
  if (collection === 'sales') columns.unshift({ key: 'number', label: 'Invoice', html: r => escapeHtml(r.number), sortValue: r => r.number });
  if (collection === 'sales') columns.push({ key: 'subtotal', label: 'Subtotal', html: r => formatMoney(invoiceNet(r)), sortValue: invoiceNet },
    { key: 'taxamount', label: 'Tax', html: r => formatMoney(invoiceTotal(r) - invoiceNet(r)), sortValue: r => invoiceTotal(r) - invoiceNet(r) },
    { key: 'total', label: 'Total', html: r => `<b>${formatMoney(invoiceTotal(r))}</b>`, sortValue: invoiceTotal },
    { label: '', html: r => r.status === 'Paid' ? '' : `<button class="btn ghost small" data-action="advance-sale" data-id="${r.id}" aria-label="${r.status === 'Draft' ? 'Confirm' : 'Mark paid'} ${escapeHtml(r.number)}">${r.status === 'Draft' ? 'Confirm' : 'Mark paid'}</button>` });
  if (collection === 'products') columns.push({ key: 'instock', label: 'In stock', html: r => stockOf(r) <= r.reorder ? `<span class="tag bad">${stockOf(r)}</span>` : stockOf(r), sortValue: stockOf });
  return columns;
}
function rowSearchText(collection, record) {
  const text = SCHEMA[collection].fields.map(f => cellText(f, record));
  if (collection === 'sales') text.push(record.number, ...record.lines.map(l => findById('products', l.product)?.name || ''));
  return text.join(' ').toLowerCase();
}

function renderList() {
  const collection = ui.view, schema = SCHEMA[collection], statuses = schema.fields.find(f => f.key === 'status')?.options;
  $('#app').innerHTML = `<div class="control-panel"><div class="cp-top"><button class="btn" data-action="new-record">New</button>
  <ol class="breadcrumb"><li>${schema.title}</li><li class="count">${db[collection].length}</li></ol>
  <label class="cp-search" for="search">${icon('search', 16)}<input id="search" type="search" aria-label="Search ${schema.title}" placeholder="Search…" value="${escapeHtml(ui.search)}"></label></div>
  ${statuses ? `<div class="cp-filters" role="group" aria-label="Filter by status">${['', ...statuses].map(s => `<button class="pill ${s === ui.statusFilter ? 'on' : ''}" aria-pressed="${s === ui.statusFilter}" data-action="filter-status" data-value="${s}">${s || 'All'}</button>`).join('')}</div>` : ''}</div>
  <div class="card scroll" id="table"></div>`;
  renderTable();
}
function renderTable() {
  const collection = ui.view, columns = columnsFor(collection), query = ui.search.toLowerCase();
  const rows = db[collection].filter(r => (!ui.statusFilter || r.status === ui.statusFilter) && (!query || rowSearchText(collection, r).includes(query)));
  const sortColumn = columns.find(c => c.key && c.key === ui.sort.key);
  if (sortColumn) rows.sort((a, b) => { const x = sortColumn.sortValue(a), y = sortColumn.sortValue(b); return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y))) * ui.sort.dir; });
  $('#table').innerHTML = rows.length ? `<table><thead><tr>${columns.map(c => `<th scope="col">${c.key ? `<button class="sort" data-action="sort-by" data-value="${c.key}">${c.label}${ui.sort.key === c.key ? (ui.sort.dir > 0 ? ' ▲' : ' ▼') : ''}</button>` : ''}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(r => `<tr data-row-id="${r.id}">${columns.map((c, i) => `<td>${i === 0 ? `<button class="link" data-action="edit-record" data-id="${r.id}" aria-label="Edit ${escapeHtml(recordTitle(collection, r))}">${c.html(r)}</button>` : c.html(r)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    : `<div class="empty">${db[collection].length ? 'No matches. <button class="btn ghost small" data-action="clear-filters">Clear filters</button>' : `No ${SCHEMA[collection].title.toLowerCase()} yet. Press “+ New” to add the first one.`}</div>`;
}

function renderSettings() {
  $('#app').innerHTML = `<h1>Settings & backup</h1><div class="sub">All data lives only in this browser. Download a backup regularly.</div>
  <div class="card pad"><h3>Business</h3><form id="settings-form"><label for="business-name">Business name (shown on invoices)</label><input id="business-name" maxlength="80" value="${escapeHtml(db.settings.businessName)}"><div class="two-cols"><div><label for="currency">Currency symbol</label><input id="currency" maxlength="4" value="${escapeHtml(db.settings.currency)}"></div><div><label for="tax-rate">Default tax / VAT % for new invoices</label><input id="tax-rate" type="number" min="0" step="any" value="${db.settings.taxRate}"></div></div><button class="btn" style="margin-top:14px">Save</button></form></div>
  <div class="card pad" style="margin-top:16px"><h3>Export & import</h3><div class="bar"><button class="btn ghost" data-action="export-json">Download JSON</button><select id="csv-table" aria-label="Table for CSV" style="width:auto">${COLLECTIONS.map(c => `<option value="${c}">${SCHEMA[c].title}</option>`).join('')}</select><button class="btn ghost" data-action="export-csv">Download CSV</button><button class="btn ghost" data-action="copy-export">Copy text</button></div>
  <label for="import-file">Restore from a JSON backup</label><div class="bar"><input id="import-file" type="file" accept=".json,application/json" style="max-width:320px"><button class="btn" data-action="import-text">Import</button></div>
  <textarea id="export-text" rows="7" aria-label="Backup text" placeholder="Exports appear here. To import, choose a file or paste JSON here, then press Import."></textarea>
  <p><button class="btn danger" data-action="erase-all">Erase all data</button> <span style="color:var(--mu)">(you can undo right after)</span></p></div>`;
}

function render() {
  const view = (location.hash || '#home').slice(1);
  if (view !== lastView) { ui.search = ''; ui.statusFilter = ''; ui.sort = { key: null, dir: 1 }; lastView = view; }
  ui.view = view; closeModal(); renderNav(); document.body.classList.toggle('is-home', view === 'home');
  const app = $('#app'); app.classList.remove('enter'); void app.offsetWidth; app.classList.add('enter');
  view === 'home' ? renderHome() : view === 'settings' ? renderSettings() : SCHEMA[view] ? renderList() : renderDashboard();
}

/* =====================================================================
   7. FORMS – modal, record editor, invoice line editor
   ===================================================================== */
function openModal(html) {
  previousFocus = document.activeElement;
  $('#modal').innerHTML = `<div class="backdrop" data-action="close-backdrop">${html}</div>`;
  ($('#modal input, #modal select') || { focus() {} }).focus();
}
function closeModal() { if (!$('#modal').innerHTML) return; $('#modal').innerHTML = ''; previousFocus?.focus?.(); }

function fieldHtml(field, value) {
  const id = 'f_' + field.key;
  if (field.type === 'select') return `<select id="${id}" name="${field.key}">${field.options.map(o => `<option ${o === value ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
  if (field.type === 'ref') return `<select id="${id}" name="${field.key}" required>${db[field.ref].filter(r => field.ref !== 'contacts' || (field.contactType ? r.type === field.contactType : r.type !== 'Supplier')).map(r => `<option value="${r.id}" ${r.id == value ? 'selected' : ''}>${escapeHtml(r.name)}</option>`).join('')}</select>`;
  const type = field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text';
  return `<input id="${id}" name="${field.key}" type="${type}" ${field.type === 'number' ? `step="${field.integer ? 1 : 'any'}" min="0"` : ''} value="${escapeHtml(value)}" ${field.required ? 'required' : ''}>`;
}
function renderLineEditor() {
  $('#lines').innerHTML = draftLines.map((line, i) => `<div class="line">
    <select aria-label="Line ${i + 1} product" data-line="${i}" data-line-field="product">${db.products.map(p => `<option value="${p.id}" ${p.id == line.product ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}</select>
    <input type="number" min="0.01" step="any" aria-label="Line ${i + 1} quantity" data-line="${i}" data-line-field="qty" value="${line.qty}">
    <input type="number" min="0" step="any" aria-label="Line ${i + 1} unit price" data-line="${i}" data-line-field="price" value="${line.price}">
    <button type="button" class="btn ghost small" data-action="remove-line" data-index="${i}" aria-label="Remove line ${i + 1}">✕</button></div>`).join('');
  updateInvoiceTotal();
}
function updateInvoiceTotal() {
  const net = draftLines.reduce((s, l) => s + l.qty * l.price, 0), tax = $('#invoice-total').dataset.tax;
  $('#invoice-total').textContent = `Subtotal ${formatMoney(net)} · Tax ${tax}% · Total ${formatMoney(net * (1 + tax / 100))}`;
}
function productToLine(productId) { const p = findById('products', productId); return { product: p.id, qty: 1, price: p.price, cost: p.cost }; }

const statusbarHtml = current => `<ol class="statusbar" id="statusbar" aria-label="Stage">${['Draft', 'Confirmed', 'Paid'].map(s => `<li class="${s === current ? 'on' : ''}">${s}</li>`).join('')}</ol>`;
function openRecordForm(collection, id) {
  const schema = SCHEMA[collection], record = id ? findById(collection, id) : {};
  const needs = { sales: ['customer', c => c.type !== 'Supplier'], purchases: ['supplier', c => c.type === 'Supplier'] }[collection];
  if (needs && (!db.products.length || !db.contacts.some(needs[1]))) return showToast(`Add at least one ${needs[0]} and one product first.`);
  const defaults = { date: localDate(), status: schema.fields.find(f => f.key === 'status')?.options[0], reorder: 5, prio: 'Normal' };
  const fields = schema.fields.map(f => `<label for="f_${f.key}">${f.label}</label>${fieldHtml(f, record[f.key] ?? defaults[f.key] ?? '')}`).join('');
  const paidField = collection === 'sales' ? `<label for="f_paid">Paid on (set automatically when status is Paid)</label><input id="f_paid" name="paid" type="date" value="${escapeHtml(record.paid || '')}">` : '';
  const statusbar = collection === 'sales' ? statusbarHtml(record.status || 'Draft') : '';
  let lineSection = '';
  if (collection === 'sales') {
    draftLines = record.lines ? record.lines.map(l => ({ ...l })) : [productToLine(db.products[0].id)];
    lineSection = `<fieldset><legend>Invoice lines</legend><div id="lines"></div><button type="button" class="btn ghost small" data-action="add-line">+ Add line</button><p id="invoice-total" data-tax="${record.tax ?? db.settings.taxRate}" style="font-weight:600"></p></fieldset>`;
  }
  openModal(`<form id="record-form" role="dialog" aria-modal="true" aria-labelledby="form-title" data-collection="${collection}" data-id="${id || ''}"><h2 id="form-title" style="margin:0">${id ? 'Edit' : 'New'} ${schema.singular}${record.number ? ' ' + record.number : ''}</h2>${statusbar}${fields}${paidField}${lineSection}
  <div class="footer"><button class="btn">Save</button><button type="button" class="btn ghost" data-action="close-modal">Discard</button>${id && collection === 'sales' ? '<button type="button" class="btn ghost" data-action="view-invoice">View / print</button>' : ''}${id ? '<button type="button" class="btn danger" data-action="delete-record" style="margin-left:auto">Delete</button>' : ''}</div></form>`);
  if (collection === 'sales') renderLineEditor();
}
function saveRecordForm(form) {
  const collection = form.dataset.collection, existing = form.dataset.id ? findById(collection, form.dataset.id) : null;
  const data = Object.fromEntries(new FormData(form));
  SCHEMA[collection].fields.forEach(f => { if (f.type === 'number') { data[f.key] = +data[f.key] || 0; if (f.integer) data[f.key] = Math.round(data[f.key]); } });
  if (collection === 'sales') {
    if (!draftLines.length || draftLines.some(l => !(l.qty > 0))) return showToast('Every invoice line needs a quantity above 0.');
    data.lines = draftLines.map(l => ({ product: l.product, qty: +l.qty, price: +l.price || 0, cost: +l.cost || 0 }));
    data.tax = existing ? existing.tax : db.settings.taxRate;
    data.number = existing ? existing.number : nextInvoiceNumber();
    data.paid = data.status === 'Paid' ? (DATE_PATTERN.test(data.paid) ? data.paid : existing?.paid || localDate()) : '';
  }
  if (existing) Object.assign(existing, data); else db[collection].push({ id: newId(), ...data });
  persist(); closeModal(); render();
  if (collection === 'sales' && data.status !== 'Draft') {
    const oversold = data.lines.map(l => findById('products', l.product)).filter(p => p && stockOf(p) < 0);
    if (oversold.length) showToast(`⚠️ Oversold: ${oversold.map(p => `${p.name} (${stockOf(p)})`).join(', ')}`);
  }
}
function deleteRecord(form) {
  const collection = form.dataset.collection, id = form.dataset.id;
  const used = ['contacts', 'products'].includes(collection) ? salesUsing(collection, id).length + db.purchases.filter(p => p[collection === 'contacts' ? 'supplier' : 'product'] == id).length : 0;
  if (used) return showToast(`Can’t delete: used by ${used} invoice/purchase record${used > 1 ? 's' : ''}. Remove those first.`, null, 7000);
  const button = $('[data-action=delete-record]');
  if (!button.dataset.armed) { button.dataset.armed = 1; button.textContent = 'Click again to confirm'; return; }
  closeModal(); applyChange(() => { db[collection] = db[collection].filter(r => r.id != id); }, 'Deleted.');
}

/* =====================================================================
   7b. INVOICE VIEW – clean on-screen invoice; @media print shows only this
   ===================================================================== */
function invoiceSheetHtml(sale) {
  const customer = findById('contacts', sale.contact) || {}, net = invoiceNet(sale);
  const rows = sale.lines.map(l => `<tr><td>${escapeHtml(findById('products', l.product)?.name || '(deleted)')}</td><td>${l.qty}</td><td>${formatMoney(l.price)}</td><td>${formatMoney(l.qty * l.price)}</td></tr>`).join('');
  return `<article class="invoice-sheet"><header><div><h2 id="invoice-title">Invoice ${escapeHtml(sale.number)}</h2><div>${escapeHtml(db.settings.businessName || 'Your business')}</div></div>
  <div class="invoice-meta">Date: ${escapeHtml(sale.date)}<br>Status: ${escapeHtml(sale.status)}${sale.paid ? `<br>Paid on: ${escapeHtml(sale.paid)}` : ''}</div></header>
  <p><b>Bill to</b><br>${escapeHtml(customer.name || '(deleted)')}<br>${escapeHtml(customer.email || '')}<br>${escapeHtml(customer.phone || '')}</p>
  <table><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>${rows}</tbody>
  <tfoot><tr><td colspan="3">Subtotal</td><td>${formatMoney(net)}</td></tr><tr><td colspan="3">Tax (${sale.tax}%)</td><td>${formatMoney(invoiceTotal(sale) - net)}</td></tr><tr><td colspan="3">Total</td><td>${formatMoney(invoiceTotal(sale))}</td></tr></tfoot></table>
  <p style="margin-top:24px">Thank you for your business.</p></article>`;
}
function viewInvoice(id) {
  const sale = findById('sales', id); if (!sale) return;
  openModal(`<div class="invoice-modal" role="dialog" aria-modal="true" aria-labelledby="invoice-title">${invoiceSheetHtml(sale)}
  <div class="footer no-print"><button class="btn" data-action="print-invoice">Print / save as PDF</button><button class="btn ghost" data-action="close-modal">Close</button></div></div>`);
}

/* =====================================================================
   8. DEMO DATA
   ===================================================================== */
function loadDemoData() {
  const now = new Date(), dateMonthsAgo = k => localDate(new Date(now.getFullYear(), now.getMonth() - k, 15)), withIds = list => list.map(r => ({ id: newId(), ...r }));
  db.contacts = withIds([{ name: 'Acme Bakery', email: 'hi@acme.test', phone: '555-0101', type: 'Customer' }, { name: 'Greenleaf Cafe', email: 'cafe@green.test', phone: '555-0102', type: 'Customer' }, { name: 'Sunrise Supplies', email: 'sales@sun.test', phone: '555-0103', type: 'Supplier' }]);
  db.products = withIds([{ name: 'Coffee beans 1kg', price: 18, cost: 9, stock: 90, reorder: 10 }, { name: 'Paper cups (100)', price: 7, cost: 3, stock: 40, reorder: 8 }, { name: 'Oat milk 1L', price: 3.5, cost: 2, stock: 60, reorder: 10 }]);
  db.sales = [0, 1, 2, 3, 4, 5].map(k => ({ id: newId(), number: 'INV-' + String(6 - k).padStart(4, '0'), contact: db.contacts[k % 2].id, date: dateMonthsAgo(k), status: k === 0 ? 'Confirmed' : 'Paid', paid: k === 0 ? '' : dateMonthsAgo(k), tax: db.settings.taxRate,
    lines: [productToLine(db.products[k % 3].id), productToLine(db.products[(k + 1) % 3].id)].map((l, i) => ({ ...l, qty: 2 + k * 2 + i })) }));
  db.expenses = withIds([0, 1, 2, 3, 4, 5].map(k => ({ title: 'Monthly rent', amount: 300 + k * 20, cat: 'Rent', date: dateMonthsAgo(k) })));
  db.tasks = withIds([{ title: 'Call Acme about invoice', status: 'To do', prio: 'High', due: dateMonthsAgo(1) }, { title: 'Reorder paper cups', status: 'Doing', prio: 'Normal', due: localDate() }]);
  persist(); render();
}

/* =====================================================================
   9. EVENTS – one delegated handler per event type
   ===================================================================== */
const ACTIONS = {
  'new-record':     () => openRecordForm(ui.view),
  'edit-record':    el => openRecordForm(ui.view, el.dataset.id),
  'close-modal':    closeModal,
  'close-backdrop': (el, e) => { if (e.target === el) closeModal(); },
  'delete-record':  () => deleteRecord($('#record-form')),
  'add-line':       () => { if (!db.products.length) return showToast('Add a product first.'); draftLines.push(productToLine(db.products[0].id)); renderLineEditor(); },
  'remove-line':    el => { draftLines.splice(+el.dataset.index, 1); renderLineEditor(); },
  'sort-by':        el => { ui.sort = { key: el.dataset.value, dir: ui.sort.key === el.dataset.value ? -ui.sort.dir : 1 }; renderTable(); },
  'filter-status':  el => { ui.statusFilter = el.dataset.value; renderList(); },
  'clear-filters':  () => { ui.search = ''; ui.statusFilter = ''; renderList(); },
  'set-period':     el => { ui.period = el.dataset.value; renderDashboard(); },
  'load-demo':      loadDemoData,
  'advance-sale':   el => { const sale = findById('sales', el.dataset.id); applyChange(() => { if (sale.status === 'Draft') sale.status = 'Confirmed'; else { sale.status = 'Paid'; sale.paid = localDate(); } }, `${sale.number} updated.`); },
  'toggle-theme':   () => { const root = document.documentElement, dark = (root.dataset.theme || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light')) === 'dark'; root.dataset.theme = dark ? 'light' : 'dark'; },
  'export-json':    () => downloadFile('opendesk-backup-' + localDate() + '.json', JSON.stringify(db, null, 2)),
  'export-csv':     () => { const c = $('#csv-table').value; downloadFile(`opendesk-${c}-${localDate()}.csv`, collectionToCsv(c)); },
  'copy-export':    () => { const area = $('#export-text'); area.select(); try { navigator.clipboard.writeText(area.value); } catch (e) { document.execCommand('copy'); } showToast('Copied.'); },
  'import-text':    () => importBackup($('#export-text').value),
  'view-invoice':   () => viewInvoice($('#record-form').dataset.id),
  'print-invoice':  () => window.print(),   // hosted artifact: use the page menu's Export → PDF instead
  'erase-all':      () => applyChange(() => { db = migrate(null); }, 'All data erased.')
};
document.addEventListener('click', e => {
  const actionEl = e.target.closest('[data-action]');
  if (actionEl) return ACTIONS[actionEl.dataset.action]?.(actionEl, e);
  const row = e.target.closest('tbody tr[data-row-id]');           // mouse convenience: clicking anywhere on a row opens it
  if (row) openRecordForm(ui.view, row.dataset.rowId);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') return closeModal();
  if (e.key !== 'Tab' || !$('.backdrop')) return;                  // keep focus inside the open dialog
  const focusable = [...$('.backdrop').querySelectorAll('input,select,button,textarea')], first = focusable[0], last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'search') { ui.search = e.target.value; renderTable(); }
  const field = e.target.dataset.lineField;
  if (field === 'qty' || field === 'price') { draftLines[+e.target.dataset.line][field] = +e.target.value; updateInvoiceTotal(); }
});
document.addEventListener('change', e => {
  if (e.target.dataset.lineField === 'product') {
    const i = +e.target.dataset.line, qty = draftLines[i].qty;               // keep the typed quantity, restore focus after re-render
    draftLines[i] = { ...productToLine(e.target.value), qty }; renderLineEditor(); $(`[data-line="${i}"][data-line-field="product"]`).focus();
  }
  if (e.target.id === 'f_status' && $('#statusbar')) $('#statusbar').outerHTML = statusbarHtml(e.target.value);
  if (e.target.id === 'f_product' && $('#f_cost') && !$('#record-form').dataset.id) $('#f_cost').value = findById('products', e.target.value)?.cost ?? 0;
  if (e.target.id === 'import-file' && e.target.files[0]) { const reader = new FileReader(); reader.onload = () => { $('#export-text').value = reader.result; showToast('File loaded. Press Import to restore it.'); }; reader.readAsText(e.target.files[0]); }
});
document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'settings-form') {
    db.settings.businessName = $('#business-name').value.trim(); db.settings.currency = $('#currency').value.trim().slice(0, 4) || '$'; db.settings.taxRate = Math.max(0, +$('#tax-rate').value || 0);
    persist(); showToast('Settings saved.');
  } else saveRecordForm(e.target);
});
addEventListener('hashchange', () => { scrollTo(0, 0); render(); });
render();
})();
