"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";

type Currency = "INR" | "USD";
type Kind = "expense" | "income";
type Transaction = {
  id: string;
  amount: number;
  currency: Currency;
  kind: Kind;
  title: string;
  category: string;
  date: string;
};
type Draft = Omit<Transaction, "id">;

const STORAGE_KEY = "ledger-transactions";
const PREF_KEY = "ledger-preferred-currency";
const categories = ["Food & drink", "Transport", "Shopping", "Bills", "Subscriptions", "Home", "Health", "Work", "Income", "Other"];
const categoryRules: [string, RegExp][] = [
  ["Food & drink", /\b(food|lunch|dinner|breakfast|coffee|tea|pizza|burger|restaurant|cafe|grocery|groceries|swiggy|zomato)\b/i],
  ["Transport", /\b(uber|ola|taxi|metro|bus|train|fuel|petrol|diesel|flight|parking)\b/i],
  ["Subscriptions", /\b(netflix|spotify|youtube|prime|subscription|hosting|server|vps|domain|software|icloud)\b/i],
  ["Bills", /\b(bill|electricity|water|gas|internet|wifi|mobile|recharge|insurance)\b/i],
  ["Shopping", /\b(shop|shopping|clothes|shoes|amazon|flipkart|myntra)\b/i],
  ["Home", /\b(rent|repair|furniture|cleaning|maid)\b/i],
  ["Health", /\b(doctor|medicine|pharmacy|hospital|gym|health)\b/i],
  ["Work", /\b(client|freelance|project|salary|invoice|office|business)\b/i],
];

function money(amount: number, currency: Currency) {
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: amount % 1 ? 2 : 0,
  }).format(amount);
}

function localDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function inputDate(iso: string) {
  const d = new Date(iso);
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function dateAtNoon(value: string) {
  return new Date(`${value}T12:00:00`).toISOString();
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function parseEntry(raw: string, defaultCurrency: Currency): Draft | null {
  let text = raw.trim();
  const match = text.match(/^([+-])?\s*([$₹])?\s*([\d,]+(?:\.\d{1,2})?)\s+(.+)$/);
  if (!match) return null;

  const [, sign, symbol, amountText] = match;
  text = match[4].trim();
  let date = new Date();
  if (/\byesterday\b/i.test(text)) {
    date.setDate(date.getDate() - 1);
    text = text.replace(/\byesterday\b/gi, "").trim();
  } else {
    text = text.replace(/\btoday\b/gi, "").trim();
  }

  const explicitCategory = text.match(/#([\w& -]+)$/);
  if (explicitCategory) text = text.slice(0, explicitCategory.index).trim();
  if (!text) return null;

  const amount = Number(amountText.replaceAll(",", ""));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const currency: Currency = symbol === "$" ? "USD" : symbol === "₹" ? "INR" : defaultCurrency;
  const kind: Kind = sign === "+" ? "income" : "expense";
  const learned = categoryRules.find(([, rule]) => rule.test(text))?.[0];
  const category = explicitCategory?.[1].trim() || (kind === "income" ? "Income" : learned || "Other");

  return {
    amount,
    currency,
    kind,
    title: text.charAt(0).toUpperCase() + text.slice(1),
    category,
    date: date.toISOString(),
  };
}

function csvCell(value: string | number) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

export default function Home() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [preferredCurrency, setPreferredCurrency] = useState<Currency>("INR");
  const [selectedCurrency, setSelectedCurrency] = useState<Currency>("INR");
  const [selectedMonth, setSelectedMonth] = useState(() => new Date());
  const [quickEntry, setQuickEntry] = useState("");
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | Kind>("all");
  const [editing, setEditing] = useState<Transaction | "new" | null>(null);
  const [toast, setToast] = useState("");
  const [deleted, setDeleted] = useState<Transaction | null>(null);
  const [ready, setReady] = useState(false);
  const quickRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      if (Array.isArray(stored)) setTransactions(stored);
      const pref = localStorage.getItem(PREF_KEY);
      if (pref === "USD" || pref === "INR") {
        setPreferredCurrency(pref);
        setSelectedCurrency(pref);
      }
    } catch {}
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
    localStorage.setItem(PREF_KEY, preferredCurrency);
  }, [transactions, preferredCurrency, ready]);

  const monthTransactions = useMemo(() => transactions.filter((t) =>
    monthKey(new Date(t.date)) === monthKey(selectedMonth) && t.currency === selectedCurrency,
  ), [transactions, selectedMonth, selectedCurrency]);

  const visibleTransactions = useMemo(() => {
    const query = search.trim().toLowerCase();
    return monthTransactions.filter((t) =>
      (kindFilter === "all" || t.kind === kindFilter)
      && (!query || `${t.title} ${t.category}`.toLowerCase().includes(query)),
    );
  }, [monthTransactions, search, kindFilter]);

  const totals = useMemo(() => {
    const income = monthTransactions.filter((t) => t.kind === "income").reduce((sum, t) => sum + t.amount, 0);
    const spent = monthTransactions.filter((t) => t.kind === "expense").reduce((sum, t) => sum + t.amount, 0);
    return { income, spent, net: income - spent };
  }, [monthTransactions]);

  const allTimeBalance = useMemo(() => transactions
    .filter((t) => t.currency === selectedCurrency)
    .reduce((sum, t) => sum + (t.kind === "income" ? t.amount : -t.amount), 0),
  [transactions, selectedCurrency]);

  const categoryTotals = useMemo(() => {
    const map = new Map<string, number>();
    monthTransactions.filter((t) => t.kind === "expense").forEach((t) => map.set(t.category, (map.get(t.category) || 0) + t.amount));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [monthTransactions]);

  const parsed = parseEntry(quickEntry, preferredCurrency);

  function flash(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }

  function addQuick() {
    const draft = parseEntry(quickEntry, preferredCurrency);
    if (!draft) {
      flash(`Try “250 lunch” or “+5000 client payment”`);
      return;
    }
    const transaction = { ...draft, id: crypto.randomUUID() };
    setTransactions((current) => [transaction, ...current]);
    setSelectedMonth(new Date(draft.date));
    setSelectedCurrency(draft.currency);
    setQuickEntry("");
    flash(`${draft.kind === "income" ? "Income" : "Expense"} saved`);
    quickRef.current?.focus();
  }

  function saveDraft(draft: Draft) {
    if (editing && editing !== "new") {
      setTransactions((current) => current.map((t) => t.id === editing.id ? { ...draft, id: editing.id } : t));
      flash("Transaction updated");
    } else {
      setTransactions((current) => [{ ...draft, id: crypto.randomUUID() }, ...current]);
      flash("Transaction saved");
    }
    setSelectedMonth(new Date(draft.date));
    setSelectedCurrency(draft.currency);
    setEditing(null);
  }

  function remove(transaction: Transaction) {
    setTransactions((current) => current.filter((t) => t.id !== transaction.id));
    setDeleted(transaction);
    setToast(`${transaction.title} deleted`);
    window.setTimeout(() => { setDeleted(null); setToast(""); }, 5000);
  }

  function undo() {
    if (!deleted) return;
    setTransactions((current) => [deleted, ...current]);
    setDeleted(null);
    flash("Transaction restored");
  }

  function moveMonth(offset: number) {
    setSelectedMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  }

  function download(filename: string, contents: string, type: string) {
    const url = URL.createObjectURL(new Blob([contents], { type }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function exportCsv() {
    const rows = [
      ["Date", "Type", "Title", "Category", "Amount", "Currency"],
      ...transactions.map((t) => [t.date, t.kind, t.title, t.category, t.amount, t.currency]),
    ];
    download(`ledger-${inputDate(new Date().toISOString())}.csv`, rows.map((row) => row.map(csvCell).join(",")).join("\n"), "text/csv");
  }

  function exportBackup() {
    download(`ledger-backup-${inputDate(new Date().toISOString())}.json`, JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), transactions }, null, 2), "application/json");
  }

  async function importBackup(file: File) {
    try {
      const data = JSON.parse(await file.text());
      const incoming = Array.isArray(data) ? data : data.transactions;
      if (!Array.isArray(incoming)) throw new Error();
      const valid = incoming.filter((t): t is Transaction =>
        typeof t.id === "string" && typeof t.title === "string" && typeof t.amount === "number"
        && ["USD", "INR"].includes(t.currency) && ["income", "expense"].includes(t.kind),
      );
      setTransactions((current) => {
        const merged = new Map(current.map((t) => [t.id, t]));
        valid.forEach((t) => merged.set(t.id, t));
        return [...merged.values()].sort((a, b) => b.date.localeCompare(a.date));
      });
      flash(`${valid.length} records imported`);
    } catch {
      flash("That backup file is not valid");
    }
  }

  return (
    <main className="ledger-shell">
      <header className="topbar">
        <a className="wordmark" href="#" aria-label="Ledger home"><span>L</span>Ledger</a>
        <div className="top-actions">
          <span className="save-state"><i />Saved locally</span>
          <button className="utility-button" onClick={() => importRef.current?.click()}><FileUp size={14} />Restore</button>
          <button className="utility-button" onClick={exportBackup}><Download size={14} />Backup</button>
          <input ref={importRef} className="sr-only" type="file" accept=".json,application/json" onChange={(e) => e.target.files?.[0] && importBackup(e.target.files[0])} />
        </div>
      </header>

      <div className="ledger-page">
        <section className="page-heading">
          <div>
            <p className="kicker">Personal ledger</p>
            <h1>Cash book</h1>
          </div>
          <button className="primary-button" onClick={() => setEditing("new")}><Plus size={17} />New entry</button>
        </section>

        <section className="quick-section">
          <label htmlFor="quick-entry">Quick entry</label>
          <div className="quick-row">
            <input
              id="quick-entry"
              ref={quickRef}
              autoComplete="off"
              value={quickEntry}
              onChange={(e) => setQuickEntry(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addQuick()}
              placeholder="250 lunch  ·  +5000 client payment  ·  $12 hosting"
            />
            <button onClick={addQuick}>Save entry <span>↵</span></button>
          </div>
          <div className="parse-line">
            {parsed ? (
              <><b>{parsed.kind}</b><span>{money(parsed.amount, parsed.currency)}</span><span>{parsed.category}</span><span>{localDate(parsed.date)}</span></>
            ) : (
              <span>No symbol means {preferredCurrency}. Use + for income, “yesterday” for date, or #category.</span>
            )}
            <div className="default-currency" aria-label="Default currency">
              <small>Default</small>
              {(["INR", "USD"] as const).map((currency) => <button key={currency} onClick={() => setPreferredCurrency(currency)} className={preferredCurrency === currency ? "active" : ""}>{currency}</button>)}
            </div>
          </div>
        </section>

        <section className="period-bar">
          <div className="month-control">
            <button onClick={() => moveMonth(-1)} aria-label="Previous month"><ChevronLeft size={18} /></button>
            <strong>{selectedMonth.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</strong>
            <button onClick={() => moveMonth(1)} aria-label="Next month"><ChevronRight size={18} /></button>
          </div>
          <div className="currency-switch">
            {(["INR", "USD"] as const).map((currency) => <button key={currency} onClick={() => setSelectedCurrency(currency)} className={selectedCurrency === currency ? "active" : ""}>{currency}</button>)}
          </div>
        </section>

        <section className="numbers-grid">
          <article className="balance-block">
            <p>Available balance <span>all time</span></p>
            <strong className={allTimeBalance < 0 ? "negative" : ""}>{money(allTimeBalance, selectedCurrency)}</strong>
          </article>
          <article><p>Money in</p><strong>{money(totals.income, selectedCurrency)}</strong><small><ArrowDown size={13} /> this month</small></article>
          <article><p>Money out</p><strong>{money(totals.spent, selectedCurrency)}</strong><small><ArrowUp size={13} /> this month</small></article>
          <article><p>Net movement</p><strong className={totals.net < 0 ? "negative" : ""}>{money(totals.net, selectedCurrency)}</strong><small>{totals.net >= 0 ? "You kept more than you spent" : "You spent more than came in"}</small></article>
        </section>

        <div className="content-grid">
          <section className="transactions-panel">
            <div className="section-head">
              <div><p className="kicker">Entries</p><h2>Transaction log</h2></div>
              <button className="text-action" onClick={exportCsv}><Download size={14} />CSV</button>
            </div>
            <div className="table-tools">
              <label><Search size={15} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search entries" /></label>
              <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value as "all" | Kind)} aria-label="Filter transaction type">
                <option value="all">All types</option>
                <option value="expense">Expenses</option>
                <option value="income">Income</option>
              </select>
            </div>
            <div className="transaction-list">
              {visibleTransactions.map((transaction) => (
                <article className="transaction" key={transaction.id}>
                  <time dateTime={transaction.date}><b>{new Date(transaction.date).getDate()}</b>{new Date(transaction.date).toLocaleDateString("en-IN", { month: "short" })}</time>
                  <div className="transaction-copy"><strong>{transaction.title}</strong><span>{transaction.category}</span></div>
                  <div className={`transaction-amount ${transaction.kind}`}>
                    <strong>{transaction.kind === "income" ? "+" : "−"}{money(transaction.amount, transaction.currency)}</strong>
                    <span>{transaction.kind}</span>
                  </div>
                  <div className="row-actions">
                    <button onClick={() => setEditing(transaction)} aria-label={`Edit ${transaction.title}`}><Pencil size={14} /></button>
                    <button onClick={() => remove(transaction)} aria-label={`Delete ${transaction.title}`}><Trash2 size={14} /></button>
                  </div>
                </article>
              ))}
              {!visibleTransactions.length && (
                <div className="empty-log">
                  <CalendarDays size={24} />
                  <strong>{monthTransactions.length ? "No entries match your filters" : "No entries for this month"}</strong>
                  <p>{monthTransactions.length ? "Clear the search or change the type." : "Use quick entry above. Your first real number starts the ledger."}</p>
                </div>
              )}
            </div>
          </section>

          <aside className="breakdown">
            <div className="section-head"><div><p className="kicker">Breakdown</p><h2>Where it went</h2></div></div>
            {categoryTotals.length ? (
              <div className="category-list">
                {categoryTotals.map(([category, amount], index) => (
                  <div className="category-row" key={category}>
                    <div><span>{String(index + 1).padStart(2, "0")}</span><strong>{category}</strong></div>
                    <b>{money(amount, selectedCurrency)}</b>
                    <i><em style={{ width: `${(amount / categoryTotals[0][1]) * 100}%` }} /></i>
                  </div>
                ))}
              </div>
            ) : <p className="quiet-copy">Expense categories will appear here as you add entries.</p>}
          </aside>
        </div>
      </div>

      {editing && <EntryDialog transaction={editing === "new" ? null : editing} defaultCurrency={preferredCurrency} onClose={() => setEditing(null)} onSave={saveDraft} />}
      {toast && <div className="toast-note">{toast}{deleted && <button onClick={undo}>Undo</button>}</div>}
    </main>
  );
}

function EntryDialog({ transaction, defaultCurrency, onClose, onSave }: {
  transaction: Transaction | null;
  defaultCurrency: Currency;
  onClose: () => void;
  onSave: (draft: Draft) => void;
}) {
  const [kind, setKind] = useState<Kind>(transaction?.kind || "expense");
  const [amount, setAmount] = useState(transaction?.amount.toString() || "");
  const [currency, setCurrency] = useState<Currency>(transaction?.currency || defaultCurrency);
  const [title, setTitle] = useState(transaction?.title || "");
  const [category, setCategory] = useState(transaction?.category || (transaction?.kind === "income" ? "Income" : "Other"));
  const [date, setDate] = useState(inputDate(transaction?.date || new Date().toISOString()));
  const valid = Number(amount) > 0 && title.trim() && date;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    onSave({ kind, amount: Number(amount), currency, title: title.trim(), category, date: dateAtNoon(date) });
  }

  return (
    <div className="dialog-backdrop" onMouseDown={onClose}>
      <form className="entry-dialog" onSubmit={submit} onMouseDown={(e) => e.stopPropagation()}>
        <div className="dialog-head"><div><p className="kicker">{transaction ? "Edit record" : "New record"}</p><h2>{transaction ? "Correct the entry" : "Add an entry"}</h2></div><button type="button" onClick={onClose}><X size={18} /></button></div>
        <div className="kind-switch">
          <button type="button" className={kind === "expense" ? "active" : ""} onClick={() => setKind("expense")}>Expense</button>
          <button type="button" className={kind === "income" ? "active" : ""} onClick={() => { setKind("income"); if (category === "Other") setCategory("Income"); }}>Income</button>
        </div>
        <div className="form-grid">
          <label className="amount-field"><span>Amount</span><div><select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}><option>INR</option><option>USD</option></select><input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" /></div></label>
          <label><span>Description</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What was this for?" /></label>
          <label><span>Category</span><select value={category} onChange={(e) => setCategory(e.target.value)}>{[...new Set([...categories, category])].map((item) => <option key={item}>{item}</option>)}</select></label>
          <label><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <div className="dialog-actions"><button type="button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={!valid}>Save entry</button></div>
      </form>
    </div>
  );
}
