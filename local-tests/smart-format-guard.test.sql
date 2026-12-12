-- Run against the local database AFTER installing the candidate.
-- Synthetic rows in a temporary table; all effects are rolled back.
begin;
create temporary table smart_format_fixture (id int primary key, data jsonb not null);
create trigger smart_format_fixture_guard before insert or update of data on smart_format_fixture
for each row execute function public.protect_money_smart_format();
do $$
declare
  legacy jsonb := '{"version":1,"entries":[],"expenses":[],"manualTransfers":[]}'::jsonb;
  current_data jsonb := '{"version":1,"smartSchema":2,"business":{"items":[],"usage":[],"invoices":[]},"debts":[],"subBuckets":[],"smartFinance":null,"entries":[],"expenses":[],"manualTransfers":[]}'::jsonb;
  bad jsonb;
begin
  insert into smart_format_fixture values (1,legacy),(2,legacy),(3,current_data);
  update smart_format_fixture set data=legacy where id=1;
  update smart_format_fixture set data=current_data where id=1;
  update smart_format_fixture set data=current_data || '{"smartFinance":{"version":1}}'::jsonb where id=1;
  foreach bad in array array[
    legacy,
    current_data - 'smartFinance',
    current_data - 'entries',
    current_data - 'expenses',
    current_data - 'manualTransfers',
    current_data || '{"smartSchema":1}'::jsonb,
    current_data || '{"smartSchema":4}'::jsonb,
    current_data - 'business',
    current_data - 'debts',
    current_data - 'subBuckets',
    current_data || '{"business":{"items":[]}}'::jsonb,
    current_data || '{"smartSchema":null}'::jsonb,
    current_data || '{"smartFinance":[]}'::jsonb,
    current_data || '{"entries":{}}'::jsonb
  ] loop
    begin
      update smart_format_fixture set data=bad where id=1;
      raise exception 'Expected SMART_SCHEMA rejection: %', bad;
    exception when check_violation then
      if sqlerrm not like 'SMART_SCHEMA:%' then raise; end if;
    end;
  end loop;
  -- Explicit reset retains the marker and null config.
  update smart_format_fixture set data=current_data where id=1;
  begin
    update smart_format_fixture set data=legacy where id=1;
    raise exception 'Downgrade after reset accepted';
  exception when check_violation then
    if sqlerrm not like 'SMART_SCHEMA:%' then raise; end if;
  end;
  update smart_format_fixture set data=current_data || '{"smartSchema":3}'::jsonb where id=3;
  begin
    update smart_format_fixture set data=current_data where id=3;
    raise exception 'Reconciliation format downgrade accepted';
  exception when check_violation then
    if sqlerrm not like 'SMART_SCHEMA:%' then raise; end if;
  end;
  foreach bad in array array[
    current_data || '{"smartSchema":3,"entries":[{"bankMovementId":"invalid"}]}'::jsonb,
    current_data || '{"smartSchema":3,"entries":[{"bankMovementId":"00000000-0000-4000-8000-000000000001"}],"expenses":[{"bankMovementId":"00000000-0000-4000-8000-000000000001"}]}'::jsonb,
    current_data || '{"entries":[{"bankMovementId":"00000000-0000-4000-8000-000000000001"}]}'::jsonb
  ] loop
    begin
      update smart_format_fixture set data=bad where id=3;
      raise exception 'Invalid movement identifier accepted';
    exception when check_violation then
      if sqlerrm not like 'SMART_SCHEMA:%' then raise; end if;
    end;
  end loop;
  -- Legacy users are not migrated or blocked until they use the new format.
  update smart_format_fixture set data=legacy where id=2;
  foreach bad in array array[
    legacy || '{"smartFinance":{"version":1}}'::jsonb,
    legacy || '{"entries":[{"adaptive":true}]}'::jsonb,
    legacy || '{"entries":[{"external":true}]}'::jsonb,
    legacy || '{"expenses":[{"shared":{"id":"fixture"}}]}'::jsonb,
    legacy || '{"manualTransfers":[{"sharedId":"fixture"}]}'::jsonb,
    legacy || '{"entries":[{"ivu":{"amount":100}}]}'::jsonb,
    legacy || '{"expenses":[{"stock":{"quantity":1}}]}'::jsonb,
    legacy || '{"subBuckets":[]}'::jsonb
  ] loop
    begin
      insert into smart_format_fixture values (4,bad);
      raise exception 'Unmarked feature write accepted';
    exception when check_violation then
      if sqlerrm not like 'SMART_SCHEMA:%' then raise; end if;
    end;
  end loop;
  if (select data from smart_format_fixture where id=2) <> legacy then
    raise exception 'Legacy fixture changed';
  end if;
  raise notice 'Smart format guard fixture checks passed';
end $$;
rollback;
