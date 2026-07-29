import { supabase } from "@/lib/supabase";
import {
  createDefaultBalances,
  mergeTransactions,
  type BalanceBaselines,
  type Currency,
  type Transaction,
} from "@/lib/ledger";

type RemoteTransaction = {
  id: string;
  amount: number | string;
  currency: "USD" | "INR";
  kind: "income" | "expense";
  title: string;
  occurred_at: string;
  categories: { name: string } | { name: string }[] | null;
};

function clientOrThrow() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

function categoryName(value: RemoteTransaction["categories"]) {
  return Array.isArray(value) ? value[0]?.name || "Other" : value?.name || "Other";
}

async function categoryId(userId: string, name: string) {
  const client = clientOrThrow();
  const { data, error } = await client
    .from("categories")
    .upsert({ user_id: userId, name }, { onConflict: "user_id,name" })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

async function writeTransaction(userId: string, transaction: Transaction) {
  const client = clientOrThrow();
  const category_id = await categoryId(userId, transaction.category);
  const { error } = await client.from("transactions").upsert({
    id: transaction.id,
    user_id: userId,
    category_id,
    amount: transaction.amount,
    currency: transaction.currency,
    kind: transaction.kind,
    title: transaction.title,
    occurred_at: transaction.date,
  });
  if (error) throw error;
}

export async function loadAndMergeTransactions(userId: string, local: Transaction[]) {
  const client = clientOrThrow();
  const { data, error } = await client
    .from("transactions")
    .select("id,amount,currency,kind,title,occurred_at,categories(name)")
    .eq("user_id", userId)
    .order("occurred_at", { ascending: false });
  if (error) throw error;

  const remote = ((data || []) as RemoteTransaction[]).map((row) => ({
    id: row.id,
    amount: Number(row.amount),
    currency: row.currency,
    kind: row.kind,
    title: row.title,
    category: categoryName(row.categories),
    date: row.occurred_at,
  }));
  const merged = mergeTransactions(remote, local);
  for (const transaction of merged) await writeTransaction(userId, transaction);
  return merged;
}

export async function saveTransaction(userId: string, transaction: Transaction) {
  await writeTransaction(userId, transaction);
}

export async function removeTransaction(userId: string, id: string) {
  const client = clientOrThrow();
  const { error } = await client.from("transactions").delete().eq("id", id).eq("user_id", userId);
  if (error) throw error;
}

export async function loadAndMergeBalances(userId: string, local: BalanceBaselines) {
  const client = clientOrThrow();
  const { data, error } = await client
    .from("account_balances")
    .select("currency,amount,as_of")
    .eq("user_id", userId);
  if (error) throw error;

  const merged = createDefaultBalances();
  for (const currency of ["INR", "USD"] as const) {
    const remote = data?.find((row) => row.currency === currency);
    const remoteBalance = remote
      ? { amount: Number(remote.amount), asOf: String(remote.as_of) }
      : null;
    merged[currency] = remoteBalance && remoteBalance.asOf >= local[currency].asOf
      ? remoteBalance
      : local[currency];
  }
  await saveBalances(userId, merged);
  return merged;
}

export async function saveBalances(userId: string, balances: BalanceBaselines) {
  const client = clientOrThrow();
  const rows = (["INR", "USD"] as Currency[]).map((currency) => ({
    user_id: userId,
    currency,
    amount: balances[currency].amount,
    as_of: balances[currency].asOf,
    updated_at: new Date().toISOString(),
  }));
  const { error } = await client.from("account_balances").upsert(rows, { onConflict: "user_id,currency" });
  if (error) throw error;
}
