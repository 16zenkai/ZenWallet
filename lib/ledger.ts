export type Currency = "INR" | "USD";
export type TransactionKind = "expense" | "income";

export type Transaction = {
  id: string;
  amount: number;
  currency: Currency;
  kind: TransactionKind;
  title: string;
  category: string;
  date: string;
};

export type TransactionDraft = Omit<Transaction, "id">;

export type LedgerData = {
  version: 2;
  transactions: Transaction[];
  preferredCurrency: Currency;
};

export const STORAGE_KEY = "ledger-data";
export const LEGACY_STORAGE_KEY = "ledger-transactions";
export const LEGACY_PREFERENCE_KEY = "ledger-preferred-currency";

export const STANDARD_CATEGORIES = [
  "Food & drink",
  "Transport",
  "Shopping",
  "Bills",
  "Subscriptions",
  "Home",
  "Health",
  "Work",
  "Income",
  "Other",
] as const;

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

export function formatMoney(amount: number, currency: Currency) {
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: amount % 1 ? 2 : 0,
  }).format(amount);
}

export function formatLocalDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function toDateInputValue(iso: string) {
  const date = new Date(iso);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

export function dateInputToIso(value: string) {
  return new Date(`${value}T12:00:00`).toISOString();
}

export function getMonthKey(date: Date | string) {
  const value = typeof date === "string" ? new Date(date) : date;
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}`;
}

export function parseEntry(raw: string, defaultCurrency: Currency, now = new Date()): TransactionDraft | null {
  let text = raw.trim();
  const match = text.match(/^([+-])?\s*([$₹])?\s*([\d,]+(?:\.\d{1,2})?)\s+(.+)$/);
  if (!match) return null;

  const [, sign, symbol, amountText] = match;
  text = match[4].trim();
  const occurredAt = new Date(now);

  if (/\byesterday\b/i.test(text)) {
    occurredAt.setDate(occurredAt.getDate() - 1);
    text = text.replace(/\byesterday\b/gi, "").trim();
  } else {
    text = text.replace(/\btoday\b/gi, "").trim();
  }

  const explicitCategory = text.match(/\s+#([\p{L}\p{N}& -]+)$/u);
  if (explicitCategory) text = text.slice(0, explicitCategory.index).trim();
  if (!text) return null;

  const amount = Number(amountText.replaceAll(",", ""));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const currency: Currency = symbol === "$" ? "USD" : symbol === "₹" ? "INR" : defaultCurrency;
  const kind: TransactionKind = sign === "+" ? "income" : "expense";
  const inferredCategory = categoryRules.find(([, rule]) => rule.test(text))?.[0];
  const category = explicitCategory?.[1].trim() || (kind === "income" ? "Income" : inferredCategory || "Other");

  return {
    amount,
    currency,
    kind,
    title: text.charAt(0).toLocaleUpperCase() + text.slice(1),
    category,
    date: occurredAt.toISOString(),
  };
}

export function isTransaction(value: unknown): value is Transaction {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Transaction>;
  return typeof item.id === "string"
    && item.id.length > 0
    && typeof item.title === "string"
    && item.title.trim().length > 0
    && typeof item.category === "string"
    && item.category.trim().length > 0
    && typeof item.amount === "number"
    && Number.isFinite(item.amount)
    && item.amount > 0
    && (item.currency === "INR" || item.currency === "USD")
    && (item.kind === "income" || item.kind === "expense")
    && typeof item.date === "string"
    && Number.isFinite(Date.parse(item.date));
}

export function readStoredLedger(
  currentValue: string | null,
  legacyTransactions: string | null,
  legacyPreference: string | null,
): LedgerData {
  const fallbackCurrency: Currency = legacyPreference === "USD" ? "USD" : "INR";

  try {
    const current = JSON.parse(currentValue || "null");
    if (current?.version === 2 && Array.isArray(current.transactions)) {
      return {
        version: 2,
        transactions: current.transactions.filter(isTransaction),
        preferredCurrency: current.preferredCurrency === "USD" ? "USD" : "INR",
      };
    }
  } catch {}

  try {
    const legacy = JSON.parse(legacyTransactions || "[]");
    return {
      version: 2,
      transactions: Array.isArray(legacy) ? legacy.filter(isTransaction) : [],
      preferredCurrency: fallbackCurrency,
    };
  } catch {
    return { version: 2, transactions: [], preferredCurrency: fallbackCurrency };
  }
}

export function serializeLedger(transactions: Transaction[], preferredCurrency: Currency) {
  const data: LedgerData = { version: 2, transactions, preferredCurrency };
  return JSON.stringify(data);
}

export function parseBackup(contents: string): Transaction[] | null {
  try {
    const parsed = JSON.parse(contents);
    const incoming = Array.isArray(parsed) ? parsed : parsed?.transactions;
    if (!Array.isArray(incoming)) return null;
    return incoming.filter(isTransaction);
  } catch {
    return null;
  }
}

export function mergeTransactions(existing: Transaction[], incoming: Transaction[]) {
  const merged = new Map(existing.map((transaction) => [transaction.id, transaction]));
  incoming.forEach((transaction) => merged.set(transaction.id, transaction));
  return [...merged.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export function calculateTotals(transactions: Transaction[]) {
  const income = transactions.filter((transaction) => transaction.kind === "income").reduce((sum, transaction) => sum + transaction.amount, 0);
  const spent = transactions.filter((transaction) => transaction.kind === "expense").reduce((sum, transaction) => sum + transaction.amount, 0);
  return { income, spent, net: income - spent };
}

export function calculateCategoryTotals(transactions: Transaction[]) {
  const totals = new Map<string, number>();
  transactions
    .filter((transaction) => transaction.kind === "expense")
    .forEach((transaction) => totals.set(transaction.category, (totals.get(transaction.category) || 0) + transaction.amount));
  return [...totals.entries()].sort((a, b) => b[1] - a[1]);
}

function safeCsvValue(value: string | number) {
  const stringValue = String(value);
  const protectedValue = /^[=+\-@]/.test(stringValue) ? `'${stringValue}` : stringValue;
  return `"${protectedValue.replaceAll('"', '""')}"`;
}

export function createCsv(transactions: Transaction[]) {
  const rows = [
    ["Date", "Type", "Title", "Category", "Amount", "Currency"],
    ...transactions.map((transaction) => [
      transaction.date,
      transaction.kind,
      transaction.title,
      transaction.category,
      transaction.amount,
      transaction.currency,
    ]),
  ];
  return `\uFEFF${rows.map((row) => row.map(safeCsvValue).join(",")).join("\n")}`;
}
