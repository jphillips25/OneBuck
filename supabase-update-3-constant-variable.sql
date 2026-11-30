-- OneBuck update 3: Constant vs Variable categories
-- Paste into Supabase > Explorer (SQL editor) > New query, then Run. Run it once.

alter table public.ob_categories
  add column if not exists kind text not null default 'variable'
  check (kind in ('constant', 'variable'));

-- Start the usual fixed bills off in Constant (you can move any category later in the app)
update public.ob_categories set kind = 'constant'
where name in ('Housing', 'Bills & utilities', 'Rent', 'Mortgage', 'Insurance', 'Car payment', 'Phone', 'Internet');
