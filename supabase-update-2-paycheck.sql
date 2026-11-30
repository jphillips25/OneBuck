-- OneBuck update 2: pay schedule (how often you're paid, paydays, paycheck amount)
-- Paste into Supabase > Explorer (SQL editor) > New query, then Run. Safe to run more than once.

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
