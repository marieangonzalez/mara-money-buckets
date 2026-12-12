-- Synthetic PostgreSQL RLS exercise. Never execute against a hosted database.
begin;
alter table public.mara_money_data add column user_id uuid primary key;
alter table public.mara_money_data enable row level security;
grant select,insert,update on public.mara_money_data to authenticated;
grant select on public.mara_money_data to anon;
-- Simulate the user identity provided by Supabase auth.uid() from JWT claims.
create schema auth;
create function auth.uid() returns uuid language sql stable set search_path='' as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated,anon;
grant execute on function auth.uid() to authenticated,anon;
create policy fixture_read on public.mara_money_data for select to authenticated using ((select auth.uid())=user_id);
create policy fixture_insert on public.mara_money_data for insert to authenticated with check ((select auth.uid())=user_id);
create policy fixture_update on public.mara_money_data for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
insert into public.mara_money_data(user_id,data) values
 ('00000000-0000-0000-0000-000000000001','{"version":1,"entries":[],"expenses":[],"manualTransfers":[]}'),
 ('00000000-0000-0000-0000-000000000002','{"version":1,"entries":[],"expenses":[],"manualTransfers":[]}');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare n integer;
begin
 select count(*) into n from public.mara_money_data;
 if n<>1 then raise exception 'Expected one own record, got %',n; end if;
 update public.mara_money_data set data='{"attempt":true}' where user_id='00000000-0000-0000-0000-000000000002';
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Foreign update succeeded';end if;
 begin
  insert into public.mara_money_data values ('{}'::jsonb,'00000000-0000-0000-0000-000000000003');
  raise exception 'Foreign insert succeeded';
 exception when insufficient_privilege then null;end;
 begin
  update public.mara_money_data set user_id='00000000-0000-0000-0000-000000000003';
  raise exception 'Owner reassignment succeeded';
 exception when insufficient_privilege then null;end;
 update public.mara_money_data set data='{"version":1,"smartSchema":2,"smartFinance":null,"entries":[],"expenses":[],"manualTransfers":[],"business":{"items":[],"usage":[],"invoices":[]},"debts":[],"subBuckets":[]}';
 get diagnostics n=row_count;
 if n<>1 then raise exception 'Own smart format update failed';end if;
 begin
  update public.mara_money_data set data='{"version":1,"entries":[],"expenses":[],"manualTransfers":[]}';
  raise exception 'Downgrade succeeded';
 exception when check_violation then
  if sqlerrm not like 'SMART_SCHEMA:%' then raise;end if;
 end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$
begin
 if (select count(*) from public.mara_money_data)<>1 then raise exception 'Second account isolation failed';end if;
 if exists(select 1 from public.mara_money_data where data ? 'smartSchema') then raise exception 'Second account was migrated';end if;
 update public.mara_money_data set data='{"version":1,"entries":[],"expenses":[],"manualTransfers":[]}';
end $$;
reset role;
set local role anon;
do $$begin if exists(select 1 from public.mara_money_data) then raise exception 'Anonymous read succeeded';end if;end $$;
reset role;
rollback;
