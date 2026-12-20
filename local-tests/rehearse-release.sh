#!/usr/bin/env bash
set -euo pipefail
# Run only against a disposable PostgreSQL 17 CI service. Never use hosted data.
: "${FIXTURE_CONTAINER:?Specify the ephemeral service container}"
test "${GITHUB_ACTIONS:-}" = true
test "$(docker inspect --format '{{.Config.Image}}' "$FIXTURE_CONTAINER")" = postgres:17
sql(){ docker exec -i "$FIXTURE_CONTAINER" psql -X -U postgres -v ON_ERROR_STOP=1 -d "$1"; }
sql smart_fixture <<'SQL'
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
SQL
sql smart_fixture < local-tests/supabase/migrations/20261204184418_local_money_data.sql
{ printf 'begin;\n'; cat local-tests/supabase/migrations/20261209122338_protect_calendar_format.sql; printf '\ncommit;\n'; } | sql smart_fixture
sql smart_fixture <<'SQL'
insert into auth.users values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.mara_money_data(user_id,data,updated_at) values
 ('00000000-0000-4000-8000-000000000001','{"version":1,"entries":[],"expenses":[],"manualTransfers":[],"bills":[],"billHistory":[],"accounts":["Fixture A"],"opening":[10000]}','2026-12-01T00:00:00Z'),
 ('00000000-0000-4000-8000-000000000002','{"version":1,"entries":[],"expenses":[],"manualTransfers":[],"bills":[],"billHistory":[],"accounts":["Fixture B"],"opening":[20000]}','2026-12-02T00:00:00Z');
SQL
before="$(docker exec "$FIXTURE_CONTAINER" psql -XAt -U postgres -d smart_fixture -c "select md5(string_agg(row_to_json(m)::text,',' order by user_id)) from public.mara_money_data m")"
# Full database dump of synthetic fixtures; do not publish it as an artifact.
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
docker exec "$FIXTURE_CONTAINER" pg_dump -U postgres -Fc smart_fixture > "$tmp/fixture.dump"
test -s "$tmp/fixture.dump"
docker exec "$FIXTURE_CONTAINER" createdb -U postgres restored_fixture
docker exec -i "$FIXTURE_CONTAINER" pg_restore -U postgres --exit-on-error -d restored_fixture < "$tmp/fixture.dump"
restored="$(docker exec "$FIXTURE_CONTAINER" psql -XAt -U postgres -d restored_fixture -c "select md5(string_agg(row_to_json(m)::text,',' order by user_id)) from public.mara_money_data m")"
test "$restored" = "$before"
# Rehearse only additive production migrations, in the restored disposable database.
sql restored_fixture < release/migrations/20261211033950_plaid_production.sql
{ printf 'begin;\n'; cat release/migrations/20261212063923_protect_money_smart_format.sql; printf '\ncommit;\n'; } | sql restored_fixture
{ printf 'begin;\n'; cat local-tests/payment-ledger-guard.candidate.sql; printf '\ncommit;\n'; } | sql restored_fixture
{ printf 'begin;\n'; cat local-tests/partial-payment-ledger-guard.candidate.sql; printf '\ncommit;\n'; } | sql restored_fixture
{ printf 'begin;\n'; cat local-tests/budget-guard.candidate.sql; printf '\ncommit;\n'; } | sql restored_fixture
after="$(docker exec "$FIXTURE_CONTAINER" psql -XAt -U postgres -d restored_fixture -c "select md5(string_agg(row_to_json(m)::text,',' order by user_id)) from public.mara_money_data m")"
test "$after" = "$before"
sql restored_fixture < local-tests/smart-format-guard.test.sql
sql restored_fixture < local-tests/payment-ledger-guard.test.sql
sql restored_fixture < local-tests/partial-payment-ledger-guard.test.sql
sql restored_fixture < local-tests/budget-guard.test.sql
sql restored_fixture <<'SQL'
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$
declare n integer;
begin
 if (select count(*) from public.mara_money_data)<>1 then raise exception 'Restored RLS read isolation failed'; end if;
 update public.mara_money_data set data='{"forbidden":true}' where user_id='00000000-0000-4000-8000-000000000002';
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Restored RLS foreign update succeeded'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$
begin
 if (select count(*) from public.mara_money_data)<>1 then raise exception 'Second identity isolation failed'; end if;
end $$;
rollback;
SQL
sql restored_fixture <<'SQL'
do $$
begin
  if not (select relrowsecurity from pg_class where oid='public.bank_production_state'::regclass) then raise exception 'Bank RLS disabled'; end if;
  if has_function_privilege('authenticated','public.protect_responsibility_payment_ledger()','EXECUTE') or has_function_privilege('anon','public.protect_responsibility_payment_ledger()','EXECUTE') then raise exception 'Ledger trigger function exposed'; end if;
  if has_table_privilege('authenticated','public.bank_production_state','SELECT') or has_table_privilege('anon','public.bank_production_state','SELECT') then raise exception 'Bank state exposed'; end if;
  if has_function_privilege('authenticated','public.commit_bank_production(uuid,bigint,jsonb,jsonb,timestamptz)','EXECUTE') or has_function_privilege('anon','public.commit_bank_production(uuid,bigint,jsonb,jsonb,timestamptz)','EXECUTE') then raise exception 'Bank RPC exposed'; end if;
end $$;
SQL
# A separate connection confirms that the test transaction did not mutate the restored money rows.
final="$(docker exec "$FIXTURE_CONTAINER" psql -XAt -U postgres -d restored_fixture -c "select md5(string_agg(row_to_json(m)::text,',' order by user_id)) from public.mara_money_data m")"
test "$final" = "$before"
printf 'PASS: synthetic database dump, restore, migration without financial row changes, RLS and RPC privileges.\n'
