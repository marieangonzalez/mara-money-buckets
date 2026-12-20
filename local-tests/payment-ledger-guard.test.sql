-- Only synthetic fixtures; rollback all rows.
begin;
create temporary table ledger_fixture(id integer primary key, data jsonb not null);
create trigger ledger_fixture_guard before insert or update of data on ledger_fixture
for each row execute function public.protect_responsibility_payment_ledger();
do $$
declare
  legacy jsonb := '{"version":2,"smartSchema":2,"bills":[],"billHistory":[],"expenses":[],"opening":[10000]}'::jsonb;
  receipt jsonb := '{"id":"rent","due":"2026-12-19","day":"2026-12-19","account":0,"amount":2500}'::jsonb;
  expense jsonb := '{"day":"2026-12-19","account":0,"amount":2500,"note":"Fixture","billPayment":{"id":"rent","due":"2026-12-19","origin":"created"}}'::jsonb;
  marked jsonb;
  paid jsonb;
  corrected jsonb;
  reset jsonb;
  bad jsonb;
begin
  marked := legacy || '{"paymentLedger":1}'::jsonb;
  paid := marked || jsonb_build_object('expenses',jsonb_build_array(expense),'billHistory',jsonb_build_array(receipt));
  insert into ledger_fixture values(1,legacy),(2,legacy),(3,paid);
  update ledger_fixture set data=legacy where id=1;
  update ledger_fixture set data=paid where id=1;
  -- Old client with current finance schema (and even current optimistic revision)
  -- drops BOTH the version marker and links. No row changes may occur.
  foreach bad in array array[
    (paid - 'paymentLedger') || jsonb_build_object('expenses',jsonb_build_array(expense - 'billPayment')),
    paid - 'paymentLedger',
    paid || '{"paymentLedger":null}'::jsonb,
    paid || '{"paymentLedger":"1"}'::jsonb,
    paid || '{"smartSchema":1}'::jsonb,
    paid - 'smartSchema',
    paid - 'billHistory',
    paid - 'bills',
    paid || '{"expenses":{}}'::jsonb,
    paid || '{"billHistory":{}}'::jsonb,
    paid || jsonb_build_object('expenses',jsonb_build_array(expense,expense)),
    paid || jsonb_build_object('billHistory',jsonb_build_array(receipt,receipt)),
    paid || '{"billHistory":[]}'::jsonb,
    paid || jsonb_build_object('expenses',jsonb_build_array(expense || '{"amount":999}'::jsonb)),
    paid || jsonb_build_object('expenses',jsonb_build_array(expense || '{"account":1}'::jsonb)),
    paid || jsonb_build_object('expenses',jsonb_build_array(expense || '{"day":"2026-12-18"}'::jsonb)),
    paid || jsonb_build_object('expenses',jsonb_build_array(expense || '{"billPayment":null}'::jsonb)),
    paid || jsonb_build_object('expenses',jsonb_build_array(jsonb_set(expense,'{billPayment,origin}','"bad"'))),
    paid || jsonb_build_object('expenses',jsonb_build_array(expense || '{"ivuPayment":true}'::jsonb)),
    paid || jsonb_build_object('expenses',jsonb_build_array(jsonb_set(expense,'{billPayment,id}','"wrong"')))
  ] loop
    begin
      update ledger_fixture set data=bad where id=1;
      raise exception 'Invalid or downgraded linked payment write accepted: %',bad;
    exception when check_violation then
      if sqlerrm not like 'SMART_SCHEMA:%' then raise; end if;
    end;
    if (select data from ledger_fixture where id=1) is distinct from paid then raise exception 'Rejected write mutated ledger'; end if;
  end loop;
  begin
    insert into ledger_fixture values(4,paid - 'paymentLedger');
    raise exception 'Unmarked payment link accepted';
  exception when check_violation then
    if sqlerrm not like 'SMART_SCHEMA:%' then raise; end if;
  end;
  -- Current client can edit both sides and archive a movement, preserving the link.
  corrected := paid || jsonb_build_object('expenses',jsonb_build_array(expense || '{"amount":2000}'::jsonb),'billHistory',jsonb_build_array(receipt || '{"amount":2000}'::jsonb));
  update ledger_fixture set data=corrected where id=1;
  update ledger_fixture set data=paid || jsonb_build_object('expenses',jsonb_build_array(expense || '{"archived":true}'::jsonb)) where id=1;
  update ledger_fixture set data=paid || '{"smartSchema":3}'::jsonb || jsonb_build_object('expenses',jsonb_build_array(expense || '{"bankMovementId":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}'::jsonb)) where id=1;
  -- A linked payment can be undone through the current client; the marker persists.
  reset := marked || '{"expenses":[],"billHistory":[]}'::jsonb;
  update ledger_fixture set data=reset where id=3;
  begin
    update ledger_fixture set data=legacy where id=3;
    raise exception 'Downgrade after undo accepted';
  exception when check_violation then
    if sqlerrm not like 'SMART_SCHEMA:%' then raise; end if;
  end;
  -- Other, unmarked users remain unaffected; no data is retroactively migrated.
  if (select data from ledger_fixture where id=2) is distinct from legacy then raise exception 'Legacy user changed'; end if;
  if (select data from ledger_fixture where id=3) is distinct from reset then raise exception 'Undo marker changed'; end if;
  raise notice 'Payment ledger fixture checks passed: older writes blocked, duplicate links rejected, current edits/undo preserved, untouched legacy rows.';
end $$;
rollback;
