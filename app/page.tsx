"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChartNoAxesColumnIncreasing,
  ChevronRight,
  CircleUserRound,
  Command,
  Download,
  LayoutDashboard,
  Plus,
  Search,
  SlidersHorizontal,
  Tags,
  Trash2,
  WalletCards,
  X,
} from "lucide-react";

type Currency = "USD" | "INR";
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

const DAY = 86_400_000;
const colors = ["#c6f069", "#f1b864", "#a98cf4", "#f08080", "#65b8f3", "#63d0b0"];

function daysAgo(days: number, hour = 12, minute = 0) {
  const d = new Date(Date.now() - days * DAY);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

const legacySeed: Transaction[] = [
  { id: "1", amount: 1499, currency: "INR", kind: "expense", title: "Domain renewal", category: "Domains", date: daysAgo(0, 10, 42) },
  { id: "2", amount: 12, currency: "USD", kind: "expense", title: "VPS server", category: "VPS", date: daysAgo(0, 9, 18) },
  { id: "3", amount: 99, currency: "INR", kind: "expense", title: "Cold coffee", category: "Coffee", date: daysAgo(0, 8, 36) },
  { id: "4", amount: 45, currency: "USD", kind: "income", title: "Client payment", category: "Client payment", date: daysAgo(1, 18, 24) },
  { id: "5", amount: 350, currency: "INR", kind: "expense", title: "Groceries", category: "Groceries", date: daysAgo(1, 16, 12) },
  { id: "6", amount: 8, currency: "USD", kind: "expense", title: "Spotify", category: "Spotify", date: daysAgo(2, 11, 5) },
  { id: "7", amount: 250, currency: "INR", kind: "expense", title: "Pizza night", category: "Pizza", date: daysAgo(3, 20, 30) },
  { id: "8", amount: 18, currency: "USD", kind: "expense", title: "Discord accounts", category: "Discord accounts", date: daysAgo(5, 14, 8) },
  { id: "9", amount: 12000, currency: "INR", kind: "income", title: "Flow Store", category: "Flow Store", date: daysAgo(6, 17, 46) },
];

const fmt = (amount: number, currency: Currency, compact = false) =>
  new Intl.NumberFormat(currency === "USD" ? "en-US" : "en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: amount % 1 ? 2 : 0,
    notation: compact ? "compact" : "standard",
  }).format(amount);

function isToday(iso: string) {
  const d = new Date(iso), n = new Date();
  return d.toDateString() === n.toDateString();
}

function isThisMonth(iso: string) {
  const d = new Date(iso), n = new Date();
  return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear();
}

function parseInput(raw: string): Omit<Transaction, "id" | "date" | "category"> | null {
  const text = raw.trim();
  const match = text.match(/^([+-])?\s*([$₹])\s*([\d,]+(?:\.\d{1,2})?)\s+(.+)$/i);
  if (!match) return null;
  const [, sign, symbol, amount, title] = match;
  return {
    amount: Number(amount.replaceAll(",", "")),
    currency: symbol === "$" ? "USD" : "INR",
    kind: sign === "+" ? "income" : "expense",
    title: title.trim(),
  };
}

function timeLabel(iso: string) {
  const d = new Date(iso);
  if (isToday(iso)) return `Today, ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
  const yesterday = new Date(Date.now() - DAY).toDateString();
  if (d.toDateString() === yesterday) return `Yesterday, ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

function bestCategory(title: string, categories: string[]) {
  const lower = title.toLowerCase();
  const match = categories.find((c) => lower.includes(c.toLowerCase()) || c.toLowerCase().includes(lower));
  if (match) return match;
  return title.replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function Home() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [kindFilter, setKindFilter] = useState<"all" | Kind>("all");
  const [currency, setCurrency] = useState<"ALL" | Currency>("ALL");
  const [active, setActive] = useState("Overview");
  const [toast, setToast] = useState("");
  const [lastDeleted, setLastDeleted] = useState<Transaction | null>(null);
  const [ready, setReady] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const saved = localStorage.getItem("ledger-transactions");
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as Transaction[];
        const isUntouchedDemo = parsed.length === legacySeed.length
          && parsed.every((transaction) => legacySeed.some((demo) => demo.id === transaction.id));
        setTransactions(isUntouchedDemo ? [] : parsed);
      } catch {}
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) localStorage.setItem("ledger-transactions", JSON.stringify(transactions));
  }, [transactions, ready]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === "Escape") setSearchOpen(false);
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);

  const filteredCurrency = useMemo(
    () => transactions.filter((t) =>
      (currency === "ALL" || t.currency === currency)
      && (kindFilter === "all" || t.kind === kindFilter),
    ),
    [transactions, currency, kindFilter],
  );
  const queryResults = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return filteredCurrency;
    return filteredCurrency.filter((t) => {
      if (q === "today") return isToday(t.date);
      if (q === "this month") return isThisMonth(t.date);
      return `${t.title} ${t.category} ${t.currency}`.toLowerCase().includes(q);
    });
  }, [filteredCurrency, search]);

  const categories = useMemo(() => [...new Set(transactions.map((t) => t.category))], [transactions]);
  const parsed = parseInput(input);
  const suggestions = useMemo(() => {
    const words = input.replace(/[+$₹\d,.-]/g, "").trim().toLowerCase();
    if (!words) return [];
    return categories.filter((c) => c.toLowerCase().includes(words) || words.includes(c.toLowerCase())).slice(0, 3);
  }, [input, categories]);

  const totals = useMemo(() => {
    const out = { USD: { balance: 0, today: 0, month: 0 }, INR: { balance: 0, today: 0, month: 0 } };
    transactions.forEach((t) => {
      const signed = t.kind === "income" ? t.amount : -t.amount;
      out[t.currency].balance += signed;
      if (t.kind === "expense" && isToday(t.date)) out[t.currency].today += t.amount;
      if (t.kind === "expense" && isThisMonth(t.date)) out[t.currency].month += t.amount;
    });
    return out;
  }, [transactions]);

  const categoryTotals = useMemo(() => {
    const map = new Map<string, { amount: number; currency: Currency }>();
    filteredCurrency.filter((t) => t.kind === "expense" && isThisMonth(t.date)).forEach((t) => {
      const key = `${t.category}::${t.currency}`;
      const current = map.get(key);
      map.set(key, { amount: (current?.amount || 0) + t.amount, currency: t.currency });
    });
    return [...map.entries()]
      .map(([key, data]) => [key.split("::")[0], data] as [string, { amount: number; currency: Currency }])
      .sort((a, b) => b[1].amount - a[1].amount)
      .slice(0, 5);
  }, [filteredCurrency]);

  function addTransaction() {
    const p = parseInput(input);
    if (!p) {
      setToast("Try: ₹250 Pizza or +$45 Client payment");
      setTimeout(() => setToast(""), 2800);
      return;
    }
    const category = bestCategory(p.title, categories);
    const tx: Transaction = { ...p, id: crypto.randomUUID(), date: new Date().toISOString(), category };
    setTransactions((current) => [tx, ...current]);
    setInput("");
    setToast(`${p.kind === "income" ? "Income" : "Expense"} added · ${fmt(p.amount, p.currency)}`);
    setLastDeleted(null);
    setTimeout(() => setToast(""), 2800);
    inputRef.current?.focus();
  }

  function selectSuggestion(category: string) {
    const match = input.match(/^([+-]?\s*[$₹]\s*[\d,]+(?:\.\d{1,2})?)\s+/);
    if (match) setInput(`${match[1]} ${category}`);
  }

  function deleteTransaction(transaction: Transaction) {
    setTransactions((current) => current.filter((item) => item.id !== transaction.id));
    setLastDeleted(transaction);
    setToast(`Deleted ${transaction.title}`);
    setTimeout(() => {
      setToast("");
      setLastDeleted(null);
    }, 5000);
  }

  function undoDelete() {
    if (!lastDeleted) return;
    setTransactions((current) => [lastDeleted, ...current].sort((a, b) => b.date.localeCompare(a.date)));
    setToast("Transaction restored");
    setLastDeleted(null);
    setTimeout(() => setToast(""), 2200);
  }

  function exportCsv() {
    if (!transactions.length) {
      setToast("Add a transaction before exporting");
      setTimeout(() => setToast(""), 2200);
      return;
    }
    const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const rows = [
      ["Date", "Type", "Title", "Category", "Amount", "Currency"],
      ...transactions.map((t) => [t.date, t.kind, t.title, t.category, t.amount, t.currency]),
    ];
    const csv = rows.map((row) => row.map(escape).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const visibleTransactions = active === "Transactions" || search ? queryResults : queryResults.slice(0, 6);

  return (
    <main className="min-h-screen bg-canvas text-white">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[244px] border-r border-line bg-[#0c0e10] px-4 py-5 lg:flex lg:flex-col">
        <Brand />
        <nav className="mt-9 space-y-1">
          {[
            ["Overview", LayoutDashboard],
            ["Transactions", WalletCards],
            ["Insights", ChartNoAxesColumnIncreasing],
            ["Categories", Tags],
          ].map(([label, Icon]) => (
            <button key={label as string} onClick={() => setActive(label as string)} className={`nav-item ${active === label ? "active" : ""}`}>
              <Icon size={17} strokeWidth={1.8} />
              <span>{label as string}</span>
            </button>
          ))}
        </nav>
        <div className="mt-auto">
          <div className="rounded-xl border border-line bg-panel p-3.5">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><span className="h-2 w-2 rounded-full bg-lime" />Saved on this device</div>
            <p className="text-xs leading-5 text-muted">Private to this browser. Export a backup anytime.</p>
          </div>
          <button onClick={exportCsv} className="nav-item mt-2"><Download size={17} /><span>Export CSV</span></button>
          <button className="mt-4 flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-panel">
            <CircleUserRound size={28} className="text-muted" />
            <span><b className="block text-sm">Personal ledger</b><small className="text-muted">Your workspace</small></span>
          </button>
        </div>
      </aside>

      <section className="min-h-screen pb-24 lg:ml-[244px] lg:pb-8">
        <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between border-b border-line/70 bg-canvas/90 px-4 backdrop-blur-xl sm:px-7 lg:px-10">
          <div className="lg:hidden"><Brand /></div>
          <div className="hidden lg:block">
            <p className="text-sm text-muted">{new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long" }).format(new Date())}</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setSearchOpen(true)} className="search-trigger">
              <Search size={15} /><span className="hidden sm:inline">Search transactions</span>
              <kbd className="hidden sm:inline-flex"><Command size={11} /> K</kbd>
            </button>
            <div className="relative">
              <button onClick={() => setFiltersOpen((open) => !open)} className={`icon-btn ${filtersOpen || kindFilter !== "all" ? "active-filter" : ""}`} aria-label="Filter transactions" aria-expanded={filtersOpen}><SlidersHorizontal size={17} /></button>
              {filtersOpen && (
                <div className="filter-menu">
                  <p>Show</p>
                  {(["all", "expense", "income"] as const).map((kind) => (
                    <button key={kind} onClick={() => { setKindFilter(kind); setFiltersOpen(false); }} className={kindFilter === kind ? "active" : ""}>
                      {kind === "all" ? "All transactions" : kind === "expense" ? "Expenses only" : "Income only"}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-[1280px] px-4 py-7 sm:px-7 lg:px-10 lg:py-9">
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="eyebrow">{active}</p>
              <h1 className="display mt-1">{active === "Overview" ? "Your money, clearly." : active}</h1>
              <p className="mt-2 text-sm text-muted">{active === "Overview" ? "Every dollar and rupee, accounted for." : "Everything you need. Nothing you don’t."}</p>
            </div>
            <CurrencyFilter value={currency} setValue={setCurrency} />
          </div>

          <SmartInput
            value={input}
            setValue={setInput}
            add={addTransaction}
            parsed={parsed}
            suggestions={suggestions}
            choose={selectSuggestion}
            inputRef={inputRef}
          />

          <section className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <MetricCard label="Current balance" values={[fmt(totals.USD.balance, "USD"), fmt(totals.INR.balance, "INR")]} detail="Income minus expenses" featured />
            <MetricCard label="Spent today" values={[fmt(totals.USD.today, "USD"), fmt(totals.INR.today, "INR")]} detail={`${transactions.filter((t) => t.kind === "expense" && isToday(t.date)).length} transactions today`} />
            <MetricCard label="This month" values={[fmt(totals.USD.month, "USD"), fmt(totals.INR.month, "INR")]} detail="Across both currencies" />
          </section>

          {active === "Insights" ? (
            <Insights categoryTotals={categoryTotals} totals={totals} />
          ) : active === "Categories" ? (
            <Categories categories={categories} transactions={transactions} />
          ) : (
            <div className="mt-7 grid gap-5 xl:grid-cols-[1.55fr_1fr]">
              <section className="card overflow-hidden">
                <div className="card-head">
                  <div>
                    <h2>Latest transactions</h2>
                    <p>{search ? `${queryResults.length} matching results` : "Your most recent activity"}</p>
                  </div>
                  <button onClick={() => setActive("Transactions")} className="text-button">View all <ChevronRight size={14} /></button>
                </div>
                {visibleTransactions.length ? (
                  <div>
                    {visibleTransactions.map((t, i) => <TransactionRow key={t.id} transaction={t} color={colors[Math.max(0, categories.indexOf(t.category)) % colors.length]} last={i === visibleTransactions.length - 1} onDelete={deleteTransaction} />)}
                  </div>
                ) : <EmptyState filtered={Boolean(search || kindFilter !== "all" || currency !== "ALL")} focus={() => inputRef.current?.focus()} />}
              </section>
              <SpendingCard categoryTotals={categoryTotals} />
            </div>
          )}
        </div>
      </section>

      <nav className="fixed inset-x-3 bottom-3 z-30 grid grid-cols-4 rounded-2xl border border-line bg-[#121417]/95 p-1.5 shadow-soft backdrop-blur-xl lg:hidden">
        {[
          ["Overview", LayoutDashboard],
          ["Transactions", WalletCards],
          ["Insights", ChartNoAxesColumnIncreasing],
          ["Categories", Tags],
        ].map(([label, Icon]) => (
          <button key={label as string} onClick={() => setActive(label as string)} className={`mobile-nav ${active === label ? "active" : ""}`}>
            <Icon size={18} /><span>{label as string}</span>
          </button>
        ))}
      </nav>

      {searchOpen && (
        <div className="modal-backdrop" onMouseDown={() => setSearchOpen(false)}>
          <div className="search-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Search size={19} className="text-muted" />
              <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search “spotify”, “today”, or “this month”" />
              <button onClick={() => setSearchOpen(false)} className="icon-btn"><X size={16} /></button>
            </div>
            <div className="max-h-[440px] overflow-y-auto">
              {queryResults.slice(0, 8).map((t, i) => <TransactionRow key={t.id} transaction={t} color={colors[i % colors.length]} last={i === queryResults.length - 1} onDelete={deleteTransaction} />)}
              {!queryResults.length && <div className="p-10 text-center text-sm text-muted">Nothing found. Try a title, category, or date phrase.</div>}
            </div>
            <div className="border-t border-line px-4 py-3 text-xs text-muted"><kbd>↵</kbd> open <span className="ml-4"><kbd>esc</kbd> close</span></div>
          </div>
        </div>
      )}
      {toast && <div className="toast"><span className="h-2 w-2 rounded-full bg-lime" />{toast}{lastDeleted && <button onClick={undoDelete}>Undo</button>}</div>}
    </main>
  );
}

function Brand() {
  return <div className="flex items-center gap-2.5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-lime font-black text-[#10130c]">L</span><span className="font-[var(--font-manrope)] text-[17px] font-bold tracking-tight">Ledger</span></div>;
}

function CurrencyFilter({ value, setValue }: { value: string; setValue: (v: "ALL" | Currency) => void }) {
  return <div className="segmented">{(["ALL", "USD", "INR"] as const).map((v) => <button key={v} onClick={() => setValue(v)} className={value === v ? "active" : ""}>{v === "ALL" ? "All" : v}</button>)}</div>;
}

function SmartInput({ value, setValue, add, parsed, suggestions, choose, inputRef }: {
  value: string; setValue: (v: string) => void; add: () => void;
  parsed: ReturnType<typeof parseInput>; suggestions: string[]; choose: (v: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  return <section className="smart-wrap">
    <div className="mb-3 flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-[.16em] text-lime">Quick add</span><span className="hidden text-xs text-muted sm:block">Type it like you’d say it</span></div>
    <div className="smart-input">
      <Plus size={21} className="shrink-0 text-lime" />
      <input ref={inputRef} value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="₹250 Pizza  or  +$45 Client payment" aria-label="Quick add transaction" />
      <button onClick={add}>Add <span className="hidden sm:inline">transaction</span><kbd>↵</kbd></button>
    </div>
    <div className="mt-3 flex min-h-6 flex-wrap items-center gap-2">
      {parsed ? <span className="parse-note"><b>{parsed.kind === "income" ? "Income" : "Expense"}</b><i />{fmt(parsed.amount, parsed.currency)}<i />{parsed.title}</span> : <span className="text-xs text-muted">Start with $ or ₹. Add + for income.</span>}
      {suggestions.map((s) => <button key={s} onClick={() => choose(s)} className="suggestion">{s}</button>)}
    </div>
  </section>;
}

function MetricCard({ label, values, detail, featured = false }: { label: string; values: string[]; detail: string; featured?: boolean }) {
  return <article className={`metric ${featured ? "featured" : ""}`}>
    <p>{label}</p>
    <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">{values.map((v, i) => <strong key={v} className={i ? "secondary" : ""}>{v}</strong>)}</div>
    <span>{detail}</span>
  </article>;
}

function TransactionRow({ transaction: t, color, last, onDelete }: { transaction: Transaction; color: string; last: boolean; onDelete: (transaction: Transaction) => void }) {
  return <div className={`transaction-row ${last ? "last" : ""}`}>
    <span className="category-mark" style={{ background: `${color}16`, color }}>
      {t.kind === "income" ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}
    </span>
    <div className="min-w-0 flex-1"><h3>{t.title}</h3><p><span className="truncate">{t.category}</span><i />{timeLabel(t.date)}</p></div>
    <div className="text-right"><b className={t.kind === "income" ? "income" : ""}>{t.kind === "income" ? "+" : "−"}{fmt(t.amount, t.currency)}</b><small>{t.currency}</small></div>
    <button className="delete-btn" onClick={() => onDelete(t)} aria-label={`Delete ${t.title}`} title="Delete transaction"><Trash2 size={15} /></button>
  </div>;
}

function EmptyState({ filtered, focus }: { filtered: boolean; focus: () => void }) {
  return <div className="empty-state">
    <span className="grid h-10 w-10 place-items-center rounded-xl bg-lime/10 text-lime"><WalletCards size={19} /></span>
    <h3>{filtered ? "No matching transactions" : "Your ledger is ready"}</h3>
    <p>{filtered ? "Change the search or filters to see more." : "Add your first expense or income above. Nothing fake has been added for you."}</p>
    {!filtered && <button onClick={focus}>Add first transaction</button>}
  </div>;
}

function SpendingCard({ categoryTotals }: { categoryTotals: [string, { amount: number; currency: Currency }][] }) {
  const max = categoryTotals[0]?.[1].amount || 1;
  return <section className="card p-5 sm:p-6">
    <div className="mb-6"><h2 className="font-semibold">Where it went</h2><p className="mt-1 text-xs text-muted">Top categories this month</p></div>
    <div className="space-y-5">
      {categoryTotals.map(([name, data], i) => <div key={name}>
        <div className="mb-2 flex items-center justify-between text-sm"><span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full" style={{ background: colors[i] }} />{name}</span><b>{fmt(data.amount, data.currency)}</b></div>
        <div className="h-1.5 overflow-hidden rounded-full bg-[#25282d]"><div className="h-full rounded-full" style={{ width: `${Math.max(12, (data.amount / max) * 100)}%`, background: colors[i] }} /></div>
      </div>)}
    </div>
    {categoryTotals[0] && <div className="insight mt-7"><span className="grid h-8 w-8 place-items-center rounded-lg bg-lime/10 text-lime"><ChartNoAxesColumnIncreasing size={16} /></span><p>You spent the most on <b>{categoryTotals[0][0]}</b> this month.</p></div>}
  </section>;
}

function Insights({ categoryTotals, totals }: { categoryTotals: [string, { amount: number; currency: Currency }][], totals: Record<Currency, { balance: number; today: number; month: number }> }) {
  return <div className="mt-7 grid gap-5 lg:grid-cols-2">
    <SpendingCard categoryTotals={categoryTotals} />
    <section className="card p-6">
      <p className="eyebrow">At a glance</p>
      <h2 className="mt-2 font-[var(--font-manrope)] text-2xl font-semibold">A quieter way to understand spending.</h2>
      <div className="mt-8 space-y-3">
        <InsightLine text={`You’ve spent ${fmt(totals.INR.month, "INR")} this month.`} />
        <InsightLine text={`Your USD spending is ${fmt(totals.USD.month, "USD")} this month.`} />
        {categoryTotals[0] && <InsightLine text={`${categoryTotals[0][0]} is your biggest expense category.`} />}
      </div>
    </section>
  </div>;
}

function InsightLine({ text }: { text: string }) {
  return <div className="flex items-center justify-between rounded-xl border border-line bg-[#0d0f11] p-4"><p className="text-sm text-[#d6d9dd]">{text}</p><ChevronRight size={15} className="text-muted" /></div>;
}

function Categories({ categories, transactions }: { categories: string[]; transactions: Transaction[] }) {
  return <section className="card mt-7 overflow-hidden">
    <div className="card-head"><div><h2>Learned categories</h2><p>Created automatically from your entries</p></div><span className="rounded-full bg-lime/10 px-3 py-1 text-xs font-semibold text-lime">{categories.length} total</span></div>
    <div className="grid gap-px bg-line sm:grid-cols-2 lg:grid-cols-3">
      {categories.map((c, i) => <div key={c} className="flex items-center gap-3 bg-panel p-5"><i className="h-3 w-3 rounded-full" style={{ background: colors[i % colors.length] }} /><div><b className="text-sm">{c}</b><p className="mt-1 text-xs text-muted">{transactions.filter((t) => t.category === c).length} transactions</p></div></div>)}
    </div>
  </section>;
}
