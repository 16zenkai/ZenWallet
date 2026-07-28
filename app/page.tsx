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
import {
  LEGACY_PREFERENCE_KEY,
  LEGACY_STORAGE_KEY,
  STANDARD_CATEGORIES,
  STORAGE_KEY,
  calculateCategoryTotals,
  calculateTotals,
  createCsv,
  dateInputToIso,
  formatLocalDate,
  formatMoney,
  getMonthKey,
  mergeTransactions,
  parseBackup,
  parseEntry,
  readStoredLedger,
  serializeLedger,
  toDateInputValue,
  type Currency,
  type Transaction,
  type TransactionDraft,
  type TransactionKind,
} from "@/lib/ledger";

export default function Home() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [preferredCurrency, setPreferredCurrency] = useState<Currency>("INR");
  const [selectedCurrency, setSelectedCurrency] = useState<Currency>("INR");
  const [selectedMonth, setSelectedMonth] = useState(() => new Date());
  const [quickEntry, setQuickEntry] = useState("");
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | TransactionKind>("all");
  const [editing, setEditing] = useState<Transaction | "new" | null>(null);
  const [toast, setToast] = useState("");
  const [deleted, setDeleted] = useState<Transaction | null>(null);
  const [ready, setReady] = useState(false);
  const quickRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const deleteTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const ledger = readStoredLedger(
      localStorage.getItem(STORAGE_KEY),
      localStorage.getItem(LEGACY_STORAGE_KEY),
      localStorage.getItem(LEGACY_PREFERENCE_KEY),
    );
    setTransactions(ledger.transactions);
    setPreferredCurrency(ledger.preferredCurrency);
    setSelectedCurrency(ledger.preferredCurrency);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORAGE_KEY, serializeLedger(transactions, preferredCurrency));
    } catch {
      setToast("This browser could not save your latest change");
    }
  }, [transactions, preferredCurrency, ready]);

  useEffect(() => () => {
    window.clearTimeout(toastTimer.current);
    window.clearTimeout(deleteTimer.current);
  }, []);

  const monthTransactions = useMemo(() => transactions
    .filter((t) => getMonthKey(t.date) === getMonthKey(selectedMonth) && t.currency === selectedCurrency)
    .sort((a, b) => b.date.localeCompare(a.date)),
  [transactions, selectedMonth, selectedCurrency]);

  const visibleTransactions = useMemo(() => {
    const query = search.trim().toLowerCase();
    return monthTransactions.filter((t) =>
      (kindFilter === "all" || t.kind === kindFilter)
      && (!query || `${t.title} ${t.category}`.toLowerCase().includes(query)),
    );
  }, [monthTransactions, search, kindFilter]);

  const totals = useMemo(() => calculateTotals(monthTransactions), [monthTransactions]);

  const allTimeBalance = useMemo(() => transactions
    .filter((t) => t.currency === selectedCurrency)
    .reduce((sum, t) => sum + (t.kind === "income" ? t.amount : -t.amount), 0),
  [transactions, selectedCurrency]);

  const categoryTotals = useMemo(() => calculateCategoryTotals(monthTransactions), [monthTransactions]);

  const parsed = parseEntry(quickEntry, preferredCurrency);

  function flash(message: string) {
    window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(""), 2600);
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

  function saveDraft(draft: TransactionDraft) {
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
    window.clearTimeout(toastTimer.current);
    window.clearTimeout(deleteTimer.current);
    setTransactions((current) => current.filter((t) => t.id !== transaction.id));
    setDeleted(transaction);
    setToast(`${transaction.title} deleted`);
    deleteTimer.current = window.setTimeout(() => { setDeleted(null); setToast(""); }, 5000);
  }

  function undo() {
    if (!deleted) return;
    window.clearTimeout(deleteTimer.current);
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
    download(`ledger-${toDateInputValue(new Date().toISOString())}.csv`, createCsv(transactions), "text/csv;charset=utf-8");
  }

  function exportBackup() {
    download(
      `ledger-backup-${toDateInputValue(new Date().toISOString())}.json`,
      serializeLedger(transactions, preferredCurrency),
      "application/json",
    );
  }

  async function importBackup(file: File) {
    const incoming = parseBackup(await file.text());
    if (!incoming) {
      flash("That backup file is not valid");
      return;
    }
    setTransactions((current) => mergeTransactions(current, incoming));
    flash(`${incoming.length} records imported`);
  }

  return (
    <main className="ledger-shell">
      <header className="topbar">
        <a className="wordmark" href="#" aria-label="Ledger home"><span>L</span>Ledger</a>
        <div className="top-actions">
          <span className="save-state"><i />Saved locally</span>
          <button className="utility-button" onClick={() => importRef.current?.click()}><FileUp size={14} />Restore</button>
          <button className="utility-button" onClick={exportBackup}><Download size={14} />Backup</button>
          <input
            ref={importRef}
            className="sr-only"
            type="file"
            accept=".json,application/json"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) void importBackup(file);
              event.currentTarget.value = "";
            }}
          />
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
              <><b>{parsed.kind}</b><span>{formatMoney(parsed.amount, parsed.currency)}</span><span>{parsed.category}</span><span>{formatLocalDate(parsed.date)}</span></>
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
            <strong className={allTimeBalance < 0 ? "negative" : ""}>{formatMoney(allTimeBalance, selectedCurrency)}</strong>
          </article>
          <article><p>Money in</p><strong>{formatMoney(totals.income, selectedCurrency)}</strong><small><ArrowDown size={13} /> this month</small></article>
          <article><p>Money out</p><strong>{formatMoney(totals.spent, selectedCurrency)}</strong><small><ArrowUp size={13} /> this month</small></article>
          <article><p>Net movement</p><strong className={totals.net < 0 ? "negative" : ""}>{formatMoney(totals.net, selectedCurrency)}</strong><small>{totals.net >= 0 ? "You kept more than you spent" : "You spent more than came in"}</small></article>
        </section>

        <div className="content-grid">
          <section className="transactions-panel">
            <div className="section-head">
              <div><p className="kicker">Entries</p><h2>Transaction log</h2></div>
              <button className="text-action" onClick={exportCsv}><Download size={14} />CSV</button>
            </div>
            <div className="table-tools">
              <label><Search size={15} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search entries" /></label>
              <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value as "all" | TransactionKind)} aria-label="Filter transaction type">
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
                    <strong>{transaction.kind === "income" ? "+" : "−"}{formatMoney(transaction.amount, transaction.currency)}</strong>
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
                    <b>{formatMoney(amount, selectedCurrency)}</b>
                    <i><em style={{ width: `${(amount / categoryTotals[0][1]) * 100}%` }} /></i>
                  </div>
                ))}
              </div>
            ) : <p className="quiet-copy">Expense categories will appear here as you add entries.</p>}
          </aside>
        </div>
      </div>

      {editing && <EntryDialog transaction={editing === "new" ? null : editing} defaultCurrency={preferredCurrency} onClose={() => setEditing(null)} onSave={saveDraft} />}
      {toast && <div className="toast-note" role="status" aria-live="polite">{toast}{deleted && <button onClick={undo}>Undo</button>}</div>}
    </main>
  );
}

function EntryDialog({ transaction, defaultCurrency, onClose, onSave }: {
  transaction: Transaction | null;
  defaultCurrency: Currency;
  onClose: () => void;
  onSave: (draft: TransactionDraft) => void;
}) {
  const [kind, setKind] = useState<TransactionKind>(transaction?.kind || "expense");
  const [amount, setAmount] = useState(transaction?.amount.toString() || "");
  const [currency, setCurrency] = useState<Currency>(transaction?.currency || defaultCurrency);
  const [title, setTitle] = useState(transaction?.title || "");
  const [category, setCategory] = useState(transaction?.category || (transaction?.kind === "income" ? "Income" : "Other"));
  const [date, setDate] = useState(toDateInputValue(transaction?.date || new Date().toISOString()));
  const valid = Number(amount) > 0 && title.trim() && date;

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    onSave({ kind, amount: Number(amount), currency, title: title.trim(), category, date: dateInputToIso(date) });
  }

  return (
    <div className="dialog-backdrop" onMouseDown={onClose}>
      <form className="entry-dialog" role="dialog" aria-modal="true" aria-labelledby="entry-dialog-title" onSubmit={submit} onMouseDown={(e) => e.stopPropagation()}>
        <div className="dialog-head"><div><p className="kicker">{transaction ? "Edit record" : "New record"}</p><h2 id="entry-dialog-title">{transaction ? "Correct the entry" : "Add an entry"}</h2></div><button type="button" onClick={onClose} aria-label="Close entry form"><X size={18} /></button></div>
        <div className="kind-switch">
          <button type="button" className={kind === "expense" ? "active" : ""} onClick={() => setKind("expense")}>Expense</button>
          <button type="button" className={kind === "income" ? "active" : ""} onClick={() => { setKind("income"); if (category === "Other") setCategory("Income"); }}>Income</button>
        </div>
        <div className="form-grid">
          <label className="amount-field"><span>Amount</span><div><select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}><option>INR</option><option>USD</option></select><input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" /></div></label>
          <label><span>Description</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What was this for?" /></label>
          <label><span>Category</span><select value={category} onChange={(e) => setCategory(e.target.value)}>{[...new Set([...STANDARD_CATEGORIES, category])].map((item) => <option key={item}>{item}</option>)}</select></label>
          <label><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <div className="dialog-actions"><button type="button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={!valid}>Save entry</button></div>
      </form>
    </div>
  );
}
