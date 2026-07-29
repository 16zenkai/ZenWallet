"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheckBig,
  CloudOff,
  Download,
  Filter,
  LoaderCircle,
  LogOut,
  Mail,
  PencilLine,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import {
  LEGACY_PREFERENCE_KEY,
  LEGACY_STORAGE_KEY,
  STANDARD_CATEGORIES,
  STORAGE_KEY,
  calculateCategoryTotals,
  calculateAvailableBalance,
  calculateTotals,
  createDefaultBalances,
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
  userStorageKey,
  type BalanceBaselines,
  type Currency,
  type Transaction,
  type TransactionDraft,
  type TransactionKind,
} from "@/lib/ledger";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import {
  loadAndMergeBalances,
  loadAndMergeTransactions,
  removeTransaction,
  saveBalances,
  saveTransaction,
} from "@/lib/sync";

export default function Home() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [preferredCurrency, setPreferredCurrency] = useState<Currency>("INR");
  const [balances, setBalances] = useState<BalanceBaselines>(() => createDefaultBalances());
  const [selectedCurrency, setSelectedCurrency] = useState<Currency>("INR");
  const [selectedMonth, setSelectedMonth] = useState(() => new Date());
  const [quickEntry, setQuickEntry] = useState("");
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | TransactionKind>("all");
  const [editing, setEditing] = useState<Transaction | "new" | null>(null);
  const [toast, setToast] = useState("");
  const [deleted, setDeleted] = useState<Transaction | null>(null);
  const [ready, setReady] = useState(false);
  const [authReady, setAuthReady] = useState(!supabaseConfigured);
  const [dataOwnerId, setDataOwnerId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [balancesOpen, setBalancesOpen] = useState(false);
  const [syncState, setSyncState] = useState<"local" | "syncing" | "synced" | "offline">("local");
  const quickRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const deleteTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!supabaseConfigured || !supabase) return;
    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setUserId(data.session?.user.id || null);
      setUserEmail(data.session?.user.email || null);
      setAuthReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id || null);
      setUserEmail(session?.user.email || null);
      setAuthReady(true);
      if (session) setAuthOpen(false);
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;

    setReady(false);
    setSyncState("local");
    setQuickEntry("");
    setSearch("");
    setEditing(null);
    setDeleted(null);

    if (supabaseConfigured && !userId) {
      setTransactions([]);
      setBalances(createDefaultBalances());
      setPreferredCurrency("INR");
      setSelectedCurrency("INR");
      setDataOwnerId(null);
      setReady(true);
      return;
    }

    const scopedKey = userId ? userStorageKey(userId) : STORAGE_KEY;
    let currentValue = localStorage.getItem(scopedKey);
    let legacyTransactions: string | null = null;
    let legacyPreference: string | null = null;

    // Claim the pre-account browser ledger once, for the first account that signs in.
    if (userId && !currentValue) {
      currentValue = localStorage.getItem(STORAGE_KEY);
      legacyTransactions = localStorage.getItem(LEGACY_STORAGE_KEY);
      legacyPreference = localStorage.getItem(LEGACY_PREFERENCE_KEY);
      if (currentValue || legacyTransactions) {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(LEGACY_STORAGE_KEY);
        localStorage.removeItem(LEGACY_PREFERENCE_KEY);
      }
    } else if (!userId) {
      legacyTransactions = localStorage.getItem(LEGACY_STORAGE_KEY);
      legacyPreference = localStorage.getItem(LEGACY_PREFERENCE_KEY);
    }

    const ledger = readStoredLedger(currentValue, legacyTransactions, legacyPreference);
    setTransactions(ledger.transactions);
    setBalances(ledger.balances);
    setPreferredCurrency(ledger.preferredCurrency);
    setSelectedCurrency(ledger.preferredCurrency);
    setDataOwnerId(userId || "local");
    setReady(true);
  }, [authReady, userId]);

  useEffect(() => {
    if (!ready || !userId || dataOwnerId !== userId) return;
    let active = true;
    setSyncState("syncing");
    void Promise.all([
      loadAndMergeTransactions(userId, transactions),
      loadAndMergeBalances(userId, balances),
    ])
      .then(([mergedTransactions, mergedBalances]) => {
        if (!active) return;
        setTransactions(mergedTransactions);
        setBalances(mergedBalances);
        setSyncState("synced");
      })
      .catch(() => active && setSyncState("offline"));
    return () => {
      active = false;
    };
    // A user session should trigger this once; mutations sync individually below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, userId, dataOwnerId]);

  useEffect(() => {
    if (!ready) return;
    if (supabaseConfigured && (!userId || dataOwnerId !== userId)) return;
    try {
      const key = userId ? userStorageKey(userId) : STORAGE_KEY;
      localStorage.setItem(key, serializeLedger(transactions, preferredCurrency, balances));
    } catch {
      setToast("This browser could not save your latest change");
    }
  }, [transactions, preferredCurrency, balances, ready, userId, dataOwnerId]);

  useEffect(
    () => () => {
      window.clearTimeout(toastTimer.current);
      window.clearTimeout(deleteTimer.current);
    },
    [],
  );

  const monthTransactions = useMemo(
    () =>
      transactions
        .filter((t) => getMonthKey(t.date) === getMonthKey(selectedMonth) && t.currency === selectedCurrency)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [transactions, selectedMonth, selectedCurrency],
  );

  const visibleTransactions = useMemo(() => {
    const query = search.trim().toLowerCase();
    return monthTransactions.filter(
      (t) =>
        (kindFilter === "all" || t.kind === kindFilter) &&
        (!query || `${t.title} ${t.category}`.toLowerCase().includes(query)),
    );
  }, [monthTransactions, search, kindFilter]);

  const totals = useMemo(() => calculateTotals(monthTransactions), [monthTransactions]);

  const availableBalance = useMemo(
    () => calculateAvailableBalance(transactions, selectedCurrency, balances[selectedCurrency]),
    [transactions, selectedCurrency, balances],
  );

  const categoryTotals = useMemo(() => calculateCategoryTotals(monthTransactions), [monthTransactions]);

  const parsed = parseEntry(quickEntry, preferredCurrency);
  const hasStartingBalance = !balances.INR.asOf.startsWith("1970") || !balances.USD.asOf.startsWith("1970");
  const monthLabel = selectedMonth.toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  function flash(message: string) {
    window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(""), 2600);
  }

  async function syncWrite(transaction: Transaction) {
    if (!userId) return;
    try {
      await saveTransaction(userId, transaction);
      setSyncState("synced");
    } catch {
      setSyncState("offline");
      flash("Saved here; cloud sync will retry when available");
    }
  }

  function updateBalances(next: BalanceBaselines) {
    setBalances(next);
    setBalancesOpen(false);
    flash("Current balances set");
    if (!userId) return;
    void saveBalances(userId, next)
      .then(() => setSyncState("synced"))
      .catch(() => {
        setSyncState("offline");
        flash("Balances saved here; cloud sync will retry");
      });
  }

  function addQuick() {
    const draft = parseEntry(quickEntry, preferredCurrency);
    if (!draft) {
      flash('Try "250 lunch" or "+5000 client payment"');
      return;
    }
    const transaction = { ...draft, id: crypto.randomUUID() };
    setTransactions((current) => [transaction, ...current]);
    setSelectedMonth(new Date(draft.date));
    setSelectedCurrency(draft.currency);
    setQuickEntry("");
    flash(`${draft.kind === "income" ? "Income" : "Expense"} saved`);
    void syncWrite(transaction);
    quickRef.current?.focus();
  }

  function focusBalances() {
    setBalancesOpen(true);
  }

  function focusLog() {
    logRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function saveDraft(draft: TransactionDraft) {
    if (editing && editing !== "new") {
      setTransactions((current) => current.map((t) => (t.id === editing.id ? { ...draft, id: editing.id } : t)));
      void syncWrite({ ...draft, id: editing.id });
      flash("Transaction updated");
    } else {
      const transaction = { ...draft, id: crypto.randomUUID() };
      setTransactions((current) => [transaction, ...current]);
      void syncWrite(transaction);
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
    if (userId) {
      void removeTransaction(userId, transaction.id).catch(() => {
        setSyncState("offline");
        flash("Deleted here; cloud removal will retry when available");
      });
    }
    deleteTimer.current = window.setTimeout(() => {
      setDeleted(null);
      setToast("");
    }, 5000);
  }

  function undo() {
    if (!deleted) return;
    window.clearTimeout(deleteTimer.current);
    setTransactions((current) => [deleted, ...current]);
    void syncWrite(deleted);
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
      serializeLedger(transactions, preferredCurrency, balances),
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

  const syncIcon =
    syncState === "syncing" ? (
      <LoaderCircle size={14} className="spin" />
    ) : syncState === "offline" ? (
      <CloudOff size={14} />
    ) : (
      <CircleCheckBig size={14} />
    );

  const syncLabel =
    syncState === "syncing"
      ? "Syncing"
      : syncState === "synced"
        ? `Synced${userEmail ? ` · ${userEmail}` : ""}`
        : syncState === "offline"
          ? "Cloud offline"
          : "Saved locally";

  if (!authReady || (userId && (!ready || dataOwnerId !== userId))) {
    return <AuthLoading />;
  }

  if (supabaseConfigured && !userId) {
    return <AuthScreen />;
  }

  return (
    <main className="ledger-shell">
      <header className="app-header">
        <a className="brand" href="#" aria-label="ZenWallet home">
          <span className="brand-mark">
            <Wallet size={16} />
          </span>
          <span className="brand-copy">
            <strong>ZenWallet</strong>
            <small>Cash + crypto</small>
          </span>
        </a>

        <div className="header-tools">
          <span className={`status-pill ${syncState === "offline" ? "is-offline" : ""}`}>
            {syncIcon}
            {syncLabel}
          </span>
          {supabaseConfigured && (
            userId ? (
              <button className="toolbar-button" onClick={() => void supabase?.auth.signOut()}>
                <LogOut size={15} />
                <span>Sign out</span>
              </button>
            ) : (
              <button className="toolbar-button" onClick={() => setAuthOpen(true)}>
                <ShieldCheck size={15} />
                <span>Sign in</span>
              </button>
            )
          )}
          <button className="toolbar-button" onClick={() => importRef.current?.click()}>
            <Upload size={15} />
            <span>Restore</span>
          </button>
          <button className="toolbar-button" onClick={exportBackup}>
            <Download size={15} />
            <span>Backup</span>
          </button>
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
        <section className="page-head">
          <div>
            <p className="kicker">ZenWallet</p>
            <h1>Cash book</h1>
          </div>
          <button className="primary-button" onClick={() => setEditing("new")}>
            <Plus size={16} />
            <span>New entry</span>
          </button>
        </section>

        <section className="action-rail" aria-label="Quick actions">
          <button className="action-chip" onClick={focusBalances}>
            <Wallet size={15} />
            <span>Balances</span>
          </button>
          <button className="action-chip" onClick={() => quickRef.current?.focus()}>
            <Plus size={15} />
            <span>Add entry</span>
          </button>
          <button className="action-chip" onClick={focusLog}>
            <CalendarDays size={15} />
            <span>Log</span>
          </button>
        </section>

        {!transactions.length && (
          <section className="starter-strip" aria-labelledby="getting-started-title">
            <div className="starter-copy">
              <p className="kicker">Start</p>
              <h2 id="getting-started-title">Set it once.</h2>
            </div>
            <button className={hasStartingBalance ? "starter-step complete" : "starter-step"} onClick={() => setBalancesOpen(true)}>
              <span>1</span>
              <div>
                <strong>{hasStartingBalance ? "Balances set" : "Balances"}</strong>
                <small>INR + USD</small>
              </div>
            </button>
            <button className="starter-step" onClick={() => quickRef.current?.focus()}>
              <span>2</span>
              <div>
                <strong>First entry</strong>
                <small>100rs lunch</small>
              </div>
            </button>
          </section>
        )}

        <section className="composer-panel">
          <div className="section-head compact">
            <div>
              <p className="kicker">Add</p>
              <h2>Quick entry</h2>
            </div>
            <button className="ghost-button" onClick={() => setBalancesOpen(true)}>
              <Wallet size={14} />
              <span>Balances</span>
            </button>
          </div>

          <div className="quick-input-row">
            <label htmlFor="quick-entry" className="sr-only">
              Quick entry
            </label>
            <input
              id="quick-entry"
              ref={quickRef}
              autoComplete="off"
              value={quickEntry}
              onChange={(e) => setQuickEntry(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addQuick()}
              placeholder="100rs lunch, +5000rs salary, $10 hosting"
            />
            <button className="primary-button" onClick={addQuick}>
              <Plus size={16} />
              <span>Add</span>
            </button>
          </div>

          <div className="composer-meta">
            {parsed ? (
              <div className="parse-preview" aria-live="polite">
                <span className={`kind-chip ${parsed.kind}`}>{parsed.kind}</span>
                <span>{formatMoney(parsed.amount, parsed.currency)}</span>
                <span>{parsed.category}</span>
                <span>{formatLocalDate(parsed.date)}</span>
              </div>
            ) : (
              <p className="hint-copy">
                Default {preferredCurrency}. Use + for income.
              </p>
            )}
            <div className="currency-toggle" aria-label="Default currency">
              <small>Default</small>
              {(["INR", "USD"] as const).map((currency) => (
                <button
                  key={currency}
                  onClick={() => setPreferredCurrency(currency)}
                  className={preferredCurrency === currency ? "active" : ""}
                >
                  {currency}
                </button>
              ))}
            </div>
          </div>

          {!quickEntry && (
            <div className="example-row">
              <span>Try</span>
              {["100rs lunch", "$10 hosting", "+5000rs salary"].map((example) => (
                <button
                  key={example}
                  onClick={() => {
                    setQuickEntry(example);
                    quickRef.current?.focus();
                  }}
                >
                  {example}
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="summary-bar">
          <div className="month-control">
            <button onClick={() => moveMonth(-1)} aria-label="Previous month">
              <ChevronLeft size={18} />
            </button>
            <strong>{monthLabel}</strong>
            <button onClick={() => moveMonth(1)} aria-label="Next month">
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="currency-tabs" role="tablist" aria-label="Currency">
            {(["INR", "USD"] as const).map((currency) => (
              <button
                key={currency}
                onClick={() => setSelectedCurrency(currency)}
                className={selectedCurrency === currency ? "active" : ""}
              >
                {currency}
              </button>
            ))}
          </div>
        </section>

        <section className="stats-grid" aria-label="Monthly totals">
          <article className="metric-card accent">
            <div className="metric-head">
              <span>{selectedCurrency === "INR" ? "INR balance" : "USD balance"}</span>
              <button onClick={() => setBalancesOpen(true)}>Edit</button>
            </div>
            <strong className={availableBalance < 0 ? "negative-amount" : availableBalance > 0 ? "positive-amount" : ""}>
              {formatMoney(availableBalance, selectedCurrency)}
            </strong>
            <small>
              {balances[selectedCurrency].asOf.startsWith("1970")
                ? "Not set"
                : `Since ${formatLocalDate(balances[selectedCurrency].asOf)}`}
            </small>
          </article>

          <article className="metric-card">
            <div className="metric-head">
              <span>In</span>
              <ArrowDownLeft size={15} className="metric-icon positive" />
            </div>
            <strong className="positive-amount">{formatMoney(totals.income, selectedCurrency)}</strong>
            <small>Income</small>
          </article>

          <article className="metric-card">
            <div className="metric-head">
              <span>Out</span>
              <ArrowUpRight size={15} className="metric-icon negative" />
            </div>
            <strong className="negative-amount">{formatMoney(totals.spent, selectedCurrency)}</strong>
            <small>Spend</small>
          </article>

          <article className="metric-card">
            <div className="metric-head">
              <span>Net</span>
              <CalendarDays size={15} className="metric-icon" />
            </div>
            <strong className={totals.net < 0 ? "negative-amount" : totals.net > 0 ? "positive-amount" : ""}>
              {formatMoney(totals.net, selectedCurrency)}
            </strong>
            <small>{totals.net > 0 ? "Profit" : totals.net < 0 ? "Loss" : "Even"}</small>
          </article>
        </section>

        <div className="content-grid">
          <section className="transactions-panel" ref={logRef}>
            <div className="section-head">
              <div>
                <p className="kicker">Log</p>
                <h2>Entries</h2>
              </div>
              <button className="ghost-button" onClick={exportCsv}>
                <Download size={14} />
                <span>CSV</span>
              </button>
            </div>

            <div className="table-tools">
              <label className="search-field">
                <Search size={15} />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" />
              </label>
              <span className="filter-chip" aria-hidden="true">
                <Filter size={14} />
                <span>Filter</span>
              </span>
              <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value as "all" | TransactionKind)} aria-label="Filter transaction type">
                <option value="all">All types</option>
                <option value="expense">Expenses</option>
                <option value="income">Income</option>
              </select>
            </div>

            <div className="transaction-list">
              {visibleTransactions.map((transaction) => (
                <article className="transaction-row" key={transaction.id}>
                  <time dateTime={transaction.date}>
                    <b>{new Date(transaction.date).getDate()}</b>
                    {new Date(transaction.date).toLocaleDateString("en-IN", { month: "short" })}
                  </time>
                  <div className="transaction-copy">
                    <strong>{transaction.title}</strong>
                    <span>{transaction.category}</span>
                  </div>
                  <div className={`transaction-amount ${transaction.kind}`}>
                    <strong>{transaction.kind === "income" ? "+" : "-"}</strong>
                    <div>
                      <span>{transaction.kind}</span>
                      <b>{formatMoney(transaction.amount, transaction.currency)}</b>
                    </div>
                  </div>
                  <div className="row-actions">
                    <button onClick={() => setEditing(transaction)} aria-label={`Edit ${transaction.title}`}>
                      <PencilLine size={14} />
                    </button>
                    <button onClick={() => remove(transaction)} aria-label={`Delete ${transaction.title}`}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              ))}

              {!visibleTransactions.length && (
                <div className="empty-log">
                  <CalendarDays size={24} />
                  <strong>{monthTransactions.length ? "No match" : "No entries"}</strong>
                  <p>
                    {monthTransactions.length
                      ? "Clear search or filter."
                      : "Add one above."}
                  </p>
                </div>
              )}
            </div>
          </section>

          <aside className="side-stack">
            <section className="sidebar-panel">
              <div className="section-head">
                <div>
                  <p className="kicker">Now</p>
                  <h2>Balances</h2>
                </div>
              </div>
              <div className="balance-mini-grid">
                <button className="balance-mini" onClick={() => setBalancesOpen(true)}>
                  <span>INR cash</span>
                  <strong>{formatMoney(balances.INR.amount, "INR")}</strong>
                  <small>{balances.INR.asOf.startsWith("1970") ? "Not set yet" : formatLocalDate(balances.INR.asOf)}</small>
                </button>
                <button className="balance-mini" onClick={() => setBalancesOpen(true)}>
                  <span>Crypto USD</span>
                  <strong>{formatMoney(balances.USD.amount, "USD")}</strong>
                  <small>{balances.USD.asOf.startsWith("1970") ? "Not set yet" : formatLocalDate(balances.USD.asOf)}</small>
                </button>
              </div>
            </section>

            <section className="sidebar-panel">
              <div className="section-head">
                <div>
                  <p className="kicker">Spend</p>
                  <h2>Categories</h2>
                </div>
              </div>
              {categoryTotals.length ? (
                <div className="category-list">
                  {categoryTotals.map(([category, amount], index) => (
                    <div className="category-row" key={category}>
                      <div>
                        <span>{String(index + 1).padStart(2, "0")}</span>
                        <strong>{category}</strong>
                      </div>
                      <b>{formatMoney(amount, selectedCurrency)}</b>
                      <i>
                        <em style={{ width: `${(amount / categoryTotals[0][1]) * 100}%` }} />
                      </i>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="quiet-copy">No spend yet.</p>
              )}
            </section>
          </aside>
        </div>
      </div>

      {editing && <EntryDialog transaction={editing === "new" ? null : editing} defaultCurrency={preferredCurrency} onClose={() => setEditing(null)} onSave={saveDraft} />}
      {balancesOpen && <BalanceDialog balances={balances} onClose={() => setBalancesOpen(false)} onSave={updateBalances} />}
      {authOpen && <AuthDialog onClose={() => setAuthOpen(false)} />}
      {toast && (
        <div className="toast-note" role="status" aria-live="polite">
          <span>{toast}</span>
          {deleted && (
            <button onClick={undo}>
              Undo
            </button>
          )}
        </div>
      )}
    </main>
  );
}

function EntryDialog({
  transaction,
  defaultCurrency,
  onClose,
  onSave,
}: {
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
    onSave({
      kind,
      amount: Number(amount),
      currency,
      title: title.trim(),
      category,
      date: dateInputToIso(date),
    });
  }

  return (
    <div className="dialog-backdrop" onMouseDown={onClose}>
      <form
        className="entry-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="entry-dialog-title"
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="dialog-head">
          <div>
            <p className="kicker">{transaction ? "Edit" : "New"}</p>
            <h2 id="entry-dialog-title">Entry</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close entry form">
            <X size={18} />
          </button>
        </div>

        <div className="kind-switch">
          <button type="button" className={kind === "expense" ? "active" : ""} onClick={() => setKind("expense")}>
            Expense
          </button>
          <button
            type="button"
            className={kind === "income" ? "active" : ""}
            onClick={() => {
              setKind("income");
              if (category === "Other") setCategory("Income");
            }}
          >
            Income
          </button>
        </div>

        <div className="form-grid">
          <label className="amount-field">
            <span>Amount</span>
            <div>
              <select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
                <option>INR</option>
                <option>USD</option>
              </select>
              <input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
            </div>
          </label>
          <label>
            <span>Description</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Lunch" />
          </label>
          <label>
            <span>Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {[...new Set([...STANDARD_CATEGORIES, category])].map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Date</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        <div className="dialog-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-button" disabled={!valid}>
            Save
          </button>
        </div>
      </form>
    </div>
  );
}

function BalanceDialog({
  balances,
  onClose,
  onSave,
}: {
  balances: BalanceBaselines;
  onClose: () => void;
  onSave: (balances: BalanceBaselines) => void;
}) {
  const [inr, setInr] = useState(String(balances.INR.amount));
  const [usd, setUsd] = useState(String(balances.USD.amount));
  const valid = Number.isFinite(Number(inr)) && Number.isFinite(Number(usd));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid) return;
    const asOf = new Date().toISOString();
    onSave({
      INR: { amount: Number(inr), asOf },
      USD: { amount: Number(usd), asOf },
    });
  }

  return (
    <div className="dialog-backdrop" onMouseDown={onClose}>
      <form className="entry-dialog" role="dialog" aria-modal="true" aria-labelledby="balance-dialog-title" onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <p className="kicker">Now</p>
            <h2 id="balance-dialog-title">Balances</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close balance form">
            <X size={18} />
          </button>
        </div>
        <p className="auth-copy">
          Set current INR cash and crypto USD.
        </p>
        <div className="balance-fields">
          <label>
            <span>INR cash</span>
            <div>
              <b>Rs</b>
              <input inputMode="decimal" value={inr} onChange={(event) => setInr(event.target.value)} />
            </div>
          </label>
          <label>
            <span>Crypto value in USD</span>
            <div>
              <b>$</b>
              <input inputMode="decimal" value={usd} onChange={(event) => setUsd(event.target.value)} />
            </div>
          </label>
        </div>
        <div className="dialog-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-button" disabled={!valid}>
            Save
          </button>
        </div>
      </form>
    </div>
  );
}

function AuthLoading() {
  return (
    <main className="auth-shell">
      <div className="auth-loading" role="status">
        <span className="brand-mark"><Wallet size={18} /></span>
        <LoaderCircle className="spin" size={20} />
        <span>Opening your wallet...</span>
      </div>
    </main>
  );
}

function AuthScreen() {
  return (
    <main className="auth-shell">
      <section className="auth-welcome">
        <a className="brand auth-brand" href="#" aria-label="ZenWallet home">
          <span className="brand-mark"><Wallet size={16} /></span>
          <span className="brand-copy">
            <strong>ZenWallet</strong>
            <small>Your private cash book</small>
          </span>
        </a>
        <div className="auth-welcome-copy">
          <p className="kicker">Private by default</p>
          <h1>Your money, on every device.</h1>
          <p>Sign in to keep your cash, crypto balances, and transaction history synced securely to your account.</p>
        </div>
        <AuthDialog />
      </section>
    </main>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
      <path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.4a4.6 4.6 0 0 1-2 3v2.6h3.2c1.9-1.8 3-4.4 3-7.5Z" />
      <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.3l-3.2-2.6c-.9.6-2 1-3.4 1a5.8 5.8 0 0 1-5.4-4H3.3v2.6A10 10 0 0 0 12 22Z" />
      <path fill="#FBBC05" d="M6.6 14.1a6 6 0 0 1 0-4.2V7.3H3.3a10 10 0 0 0 0 9.4l3.3-2.6Z" />
      <path fill="#EA4335" d="M12 5.9c1.5 0 2.9.5 4 1.6l2.7-2.7A9 9 0 0 0 3.3 7.3l3.3 2.6a5.8 5.8 0 0 1 5.4-4Z" />
    </svg>
  );
}

function AuthDialog({ onClose }: { onClose?: () => void }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<"google" | "email" | null>(null);
  const [message, setMessage] = useState("");
  const standalone = !onClose;

  async function signInWithGoogle() {
    if (!supabase) return;
    setBusy("google");
    setMessage("");
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/` },
    });
    if (error) {
      setBusy(null);
      setMessage(error.message || "Google sign-in is unavailable. Try email instead.");
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase || !email.trim()) return;
    setBusy("email");
    setMessage("");
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/`, shouldCreateUser: true },
    });
    setBusy(null);
    if (error) setMessage(error.message || "Could not send the sign-in link. Try again.");
    else setMessage("Check your email for the sign-in link.");
  }

  const form = (
    <form className="entry-dialog auth-dialog" role="dialog" aria-modal={!standalone} aria-labelledby="sign-in-title" onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}>
      <div className="dialog-head">
        <div>
          <p className="kicker">Secure sync</p>
          <h2 id="sign-in-title">Sign in to ZenWallet</h2>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close sign in">
            <X size={18} />
          </button>
        )}
      </div>
      <p className="auth-copy">
        New here? Your account is created automatically when you continue.
      </p>
      <button className="google-auth-button" type="button" onClick={() => void signInWithGoogle()} disabled={Boolean(busy)}>
        {busy === "google" ? <LoaderCircle className="spin" size={18} /> : <GoogleMark />}
        <span>{busy === "google" ? "Connecting..." : "Continue with Google"}</span>
      </button>
      <div className="auth-divider"><span>or use email</span></div>
      <label className="auth-field">
        <span>Email address</span>
        <div className="auth-input">
          <Mail size={15} />
          <input autoFocus={Boolean(onClose)} type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
        </div>
      </label>
      {message && <p className="auth-message" aria-live="polite">{message}</p>}
      <div className="dialog-actions">
        {onClose && (
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        )}
        <button className="primary-button auth-email-button" disabled={Boolean(busy)}>
          {busy === "email" ? "Sending..." : "Email me a sign-in link"}
        </button>
      </div>
      <p className="auth-privacy"><ShieldCheck size={13} /> Every account can access only its own ledger.</p>
    </form>
  );

  if (standalone) return form;

  return (
    <div className="dialog-backdrop" onMouseDown={onClose}>
      {form}
    </div>
  );
}
