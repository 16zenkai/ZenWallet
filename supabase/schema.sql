create extension if not exists "uuid-ossp";

create table public.categories (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  color text not null default '#c6f069',
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table public.transactions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  amount numeric(14,2) not null check (amount > 0),
  currency text not null check (currency in ('USD', 'INR')),
  kind text not null check (kind in ('income', 'expense')),
  title text not null,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.account_balances (
  user_id uuid not null references auth.users(id) on delete cascade,
  currency text not null check (currency in ('USD', 'INR')),
  amount numeric(14,2) not null default 0,
  as_of timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, currency)
);

alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.account_balances enable row level security;

create policy "Users manage their categories"
on public.categories for all using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users manage their transactions"
on public.transactions for all using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users manage their account balances"
on public.account_balances for all using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create index transactions_user_date_idx
on public.transactions (user_id, occurred_at desc);
