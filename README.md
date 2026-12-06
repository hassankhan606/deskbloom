# DeskBloom

A fast, zero-dependency, local-first business suite built as a single self-contained HTML application. Manage contacts, products, multi-line invoices, expenses, tasks, and cash-basis profit without servers, accounts, or build steps.

**Live App:** [https://deskbloom.netlify.app](https://www.google.com/search?q=https%3A%2F%2Fdeskbloom.netlify.app)

---

## Why DeskBloom

Most small-business tools force monthly subscriptions, cloud lock-in, or bloated setup pipelines just to track simple operations. **DeskBloom** runs directly in the browser from a single file with instant startup, automatic light/dark theming, undoable actions, and full JSON/CSV backup and restore.

---

## Key Features

* **Cash-Basis Dashboard**
* Period filters for **This month**, **Last 6 months**, and **All time**
* Tracks **Net revenue**, **Cost of goods (COGS)**, **Gross profit**, **Expenses**, **Net profit**, **Awaiting payment**, **Low stock**, and **Open tasks** (with overdue counts)
* 6-month revenue vs. expenses bar chart with compact formatting and accessible labels
* Built-in one-click demo dataset for instant exploration


* **Multi-Line Invoices & Sales**
* Sequential invoice numbering (`INV-0001`, `INV-0002`, ...)
* Add, edit, or remove multiple product lines per invoice with live subtotal, tax, and total calculation
* Snapshots unit price, unit cost, tax rate, and paid date so later catalog edits never rewrite historical records
* One-click workflow progression from **Draft** → **Confirmed** → **Paid**, with live stock deduction and oversell warnings


* **Inventory & Contacts**
* Track opening stock, unit price, unit cost, per-product reorder thresholds, and live remaining stock
* Manage **Customer**, **Lead**, and **Supplier** contacts with safe-delete protection against records referenced by existing invoices


* **Expenses & Tasks**
* Categorize expenses across **Rent**, **Salaries**, **Supplies**, **Marketing**, and **Other**
* Track tasks by status (**To do**, **Doing**, **Done**), priority (**Low**, **Normal**, **High**), and due dates with automatic overdue badges


* **Search, Filtering, Sorting & Undo**
* Instant search across records, resolved customer/product names, and invoice numbers without losing input focus
* Status filter pills, sortable columns, keyboard-navigable rows, and accessible modal focus trapping
* Snapshot-backed **Undo** on edits, deletions, status advances, imports, and resets


* **Settings, Backup & Portability**
* Configure custom currency symbols (up to 4 characters) and default sales tax/VAT rates
* Export full **JSON** backups or per-collection **CSV** files, copy to clipboard, and restore from JSON files or pasted text with schema and reference validation



---

## Architecture

Everything lives cleanly inside a single HTML file with zero external runtime dependencies:

* **Schema-Driven Core:** A single `SCHEMA` definition powers forms, tables, sorting, filtering, CSV export, and backup validation.
* **Versioned Local Persistence:** Stored in `localStorage` under `opendesk` with automatic migration (`migrate()`) across schema versions and storage quota error alerts.
* **Delegated Event System:** Uses a single set of document-level event listeners and an `ACTIONS` map inside a strict IIFE (`'use strict'`) to keep state transitions predictable and self-contained.

---

## Running Locally

Because DeskBloom is a single static HTML file with no build step:

1. Clone the repository:
```bash
git clone https://github.com/hassankhan606/deskbloom.git
cd deskbloom

```


2. Open `index.html` directly in any modern browser, or serve the folder with any static server:
```bash
npx serve .

```



---

## Data & Privacy Notice

All business records and settings are stored locally in your browser's `localStorage`. Clearing site data or switching browsers/devices will not automatically sync records unless you export a **JSON** backup from **Settings & backup** and import it where needed.

---

## Author

Built by **Hassan** ([@hassankhan606](https://www.google.com/url?sa=E&source=gmail&q=https://github.com/hassankhan606)).
