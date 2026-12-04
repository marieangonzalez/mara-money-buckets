-- Test-only copy of the production table structure. Contains no production data.
create table public.mara_money_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.mara_money_data enable row level security;
grant select, insert, update on public.mara_money_data to authenticated;
create policy "Read own money data" on public.mara_money_data
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Insert own money data" on public.mara_money_data
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own money data" on public.mara_money_data
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
