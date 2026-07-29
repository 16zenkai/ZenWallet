import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateCategoryTotals,
  calculateAvailableBalance,
  calculateTotals,
  createCsv,
  mergeTransactions,
  parseBackup,
  parseEntry,
  readStoredLedger,
  userStorageKey,
  type Transaction,
} from "../lib/ledger.ts";

const fixedNow = new Date("2026-07-28T10:00:00.000Z");

function transaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "tx-1",
    amount: 250,
    currency: "INR",
    kind: "expense",
    title: "Lunch",
    category: "Food & drink",
    date: "2026-07-28T10:00:00.000Z",
    ...overrides,
  };
}

test("plain-number entries use the preferred currency and infer a category", () => {
  const result = parseEntry("250 lunch", "INR", fixedNow);
  assert.deepEqual(result, {
    amount: 250,
    currency: "INR",
    kind: "expense",
    title: "Lunch",
    category: "Food & drink",
    date: fixedNow.toISOString(),
  });
});

test("symbols and signs override currency and transaction type", () => {
  const result = parseEntry("+$1,250 client invoice", "INR", fixedNow);
  assert.equal(result?.amount, 1250);
  assert.equal(result?.currency, "USD");
  assert.equal(result?.kind, "income");
  assert.equal(result?.category, "Income");
});

test("currency markers work before or after the amount", () => {
  assert.equal(parseEntry("rs100 chai", "USD", fixedNow)?.currency, "INR");
  assert.equal(parseEntry("100rs chai", "USD", fixedNow)?.currency, "INR");
  assert.equal(parseEntry("inr 100 chai", "USD", fixedNow)?.currency, "INR");
  assert.equal(parseEntry("$10 hosting", "INR", fixedNow)?.currency, "USD");
  assert.equal(parseEntry("10$ hosting", "INR", fixedNow)?.currency, "USD");
});

test("relative dates and explicit categories are parsed without polluting the title", () => {
  const result = parseEntry("₹99 coffee yesterday #Team meals", "USD", fixedNow);
  assert.equal(result?.title, "Coffee");
  assert.equal(result?.category, "Team meals");
  assert.equal(result?.currency, "INR");
  assert.equal(result?.date, "2026-07-27T10:00:00.000Z");
});

test("invalid or incomplete entries are rejected", () => {
  assert.equal(parseEntry("", "INR", fixedNow), null);
  assert.equal(parseEntry("0 lunch", "INR", fixedNow), null);
  assert.equal(parseEntry("250", "INR", fixedNow), null);
  assert.equal(parseEntry("hello lunch", "INR", fixedNow), null);
});

test("totals and categories only use valid arithmetic within the supplied set", () => {
  const entries = [
    transaction({ id: "expense-1", amount: 250 }),
    transaction({ id: "expense-2", amount: 50 }),
    transaction({ id: "income-1", amount: 1000, kind: "income", category: "Income" }),
  ];
  assert.deepEqual(calculateTotals(entries), { income: 1000, spent: 300, net: 700 });
  assert.deepEqual(calculateCategoryTotals(entries), [["Food & drink", 300]]);
});

test("stored data migration drops malformed records and preserves preference", () => {
  const valid = transaction();
  const ledger = readStoredLedger(null, JSON.stringify([valid, { id: "broken" }]), "USD");
  assert.equal(ledger.version, 3);
  assert.equal(ledger.preferredCurrency, "USD");
  assert.deepEqual(ledger.transactions, [valid]);
});

test("local caches are namespaced per authenticated user", () => {
  assert.equal(userStorageKey("user-a"), "ledger-data:user:user-a");
  assert.notEqual(userStorageKey("user-a"), userStorageKey("user-b"));
});

test("current balances use a baseline and only apply later entries", () => {
  const baseline = { amount: 10_000, asOf: "2026-07-15T00:00:00.000Z" };
  const entries = [
    transaction({ id: "old", amount: 999, date: "2026-07-10T00:00:00.000Z" }),
    transaction({ id: "expense", amount: 250, date: "2026-07-20T00:00:00.000Z" }),
    transaction({ id: "income", amount: 1000, kind: "income", date: "2026-07-21T00:00:00.000Z" }),
    transaction({ id: "usd", amount: 50, currency: "USD", date: "2026-07-22T00:00:00.000Z" }),
  ];
  assert.equal(calculateAvailableBalance(entries, "INR", baseline), 10_750);
});

test("backups validate records and merge by stable id", () => {
  const original = transaction();
  const updated = transaction({ amount: 300 });
  const additional = transaction({ id: "tx-2", title: "Metro", category: "Transport" });
  const parsed = parseBackup(JSON.stringify({ version: 2, transactions: [updated, additional, { bad: true }] }));
  assert.deepEqual(parsed, [updated, additional]);
  assert.deepEqual(mergeTransactions([original], parsed || []), [updated, additional]);
});

test("CSV output is Excel-friendly and neutralizes formula injection", () => {
  const csv = createCsv([transaction({ title: "=HYPERLINK(\"bad\")" })]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /"'=HYPERLINK\(""bad""\)"/);
});
