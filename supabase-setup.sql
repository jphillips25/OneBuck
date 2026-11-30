-- OneBuck database setup
-- Paste this whole file into Supabase > SQL Editor > New query, then click "Run".
-- Safe to run more than once.

create table if not exists public.ob_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  monthly_budget numeric(12,2) not null default 0,
  kind text not null default 'variable' check (kind in ('constant', 'variable')),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.ob_spending (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category_id uuid references public.ob_categories(id) on delete set null,
  amount numeric(12,2) not null check (amount > 0),
  note text,
  spent_on date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists ob_spending_user_date on public.ob_spending (user_id, spent_on);
create index if not exists ob_categories_user on public.ob_categories (user_id);

-- Signed-in users may use these tables (newer Supabase projects don't grant this automatically)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.ob_categories to authenticated;
grant select, insert, update, delete on public.ob_spending to authenticated;

-- Each person can only see and change their own data
alter table public.ob_categories enable row level security;
alter table public.ob_spending enable row level security;

drop policy if exists "own categories" on public.ob_categories;
create policy "own categories" on public.ob_categories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own spending" on public.ob_spending;
create policy "own spending" on public.ob_spending
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Pay schedule

create table if not exists public.ob_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  pay_frequency text not null check (pay_frequency in ('monthly', 'semimonthly', 'biweekly')),
  pay_day1 int check (pay_day1 between 1 and 31),     -- monthly: payday; semi-monthly: first payday
  pay_day2 int check (pay_day2 between 1 and 31),     -- semi-monthly: second payday
  pay_anchor date,                                    -- biweekly: any one payday
  paycheck_amount numeric(12,2) not null default 0 check (paycheck_amount >= 0),
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.ob_settings to authenticated;

alter table public.ob_settings enable row level security;
drop policy if exists "own settings" on public.ob_settings;
create policy "own settings" on public.ob_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
