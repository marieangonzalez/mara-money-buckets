begin;
create temporary table partial_fixture(id integer primary key,data jsonb not null);
create trigger partial_fixture_guard before insert or update of data on partial_fixture
for each row execute function public.protect_responsibility_payment_ledger();
do $$
declare
  base jsonb := '{"version":2,"smartSchema":3,"paymentLedger":1,"bills":[],"billHistory":[],"expenses":[]}'::jsonb;
  b jsonb := '{"id":"rent","account":0,"amount":10000,"due":"2026-12-19","paidTowardDue":4000}'::jsonb;
  r jsonb := '{"id":"rent","due":"2026-12-19","day":"2026-12-19","account":0,"amount":4000,"installment":"part-a"}'::jsonb;
  e jsonb := '{"day":"2026-12-19","account":0,"amount":4000,"billPayment":{"id":"rent","due":"2026-12-19","origin":"created","installment":"part-a"}}'::jsonb;
  partial jsonb;
  complete jsonb;
  bad jsonb;
begin
  partial := base || jsonb_build_object('paymentLedger',2,'bills',jsonb_build_array(b),'billHistory',jsonb_build_array(r),'expenses',jsonb_build_array(e));
  insert into partial_fixture values(1,base),(2,base);
  update partial_fixture set data=partial where id=1;
  foreach bad in array array[
    base,partial-'paymentLedger',partial||'{"paymentLedger":1}'::jsonb,
    partial||'{"bills":[]}'::jsonb,partial||'{"expenses":[]}'::jsonb,
    partial||jsonb_build_object('bills',jsonb_build_array(b-'paidTowardDue')),
    partial||jsonb_build_object('bills',jsonb_build_array(b||'{"paidTowardDue":3999}'::jsonb)),
    partial||jsonb_build_object('expenses',jsonb_build_array(e,e)),
    partial||jsonb_build_object('billHistory',jsonb_build_array(r,r)),
    partial||jsonb_build_object('expenses',jsonb_build_array(e||'{"amount":3000}'::jsonb)),
    partial||jsonb_build_object('bills',jsonb_build_array(b||'{"account":1}'::jsonb))
  ] loop
    begin
      update partial_fixture set data=bad where id=1;
      raise exception 'Invalid partial payment write accepted';
    exception when check_violation then
      if sqlerrm not like 'SMART_SCHEMA:%' then raise; end if;
    end;
    if (select data from partial_fixture where id=1) is distinct from partial then raise exception 'Rejected write changed fixture'; end if;
  end loop;
  complete := partial||jsonb_build_object('bills',jsonb_build_array((b-'paidTowardDue')||'{"due":"2026-12-26"}'::jsonb),
    'billHistory',jsonb_build_array(r,(r-'installment')||'{"amount":6000}'::jsonb),
    'expenses',jsonb_build_array(e,jsonb_set(e||'{"amount":6000}'::jsonb,'{billPayment}',(e->'billPayment')-'installment')));
  update partial_fixture set data=complete where id=1;
  update partial_fixture set data=partial where id=1;
  update partial_fixture set data=base||'{"paymentLedger":2}'::jsonb where id=1;
  if (select data from partial_fixture where id=2) is distinct from base then raise exception 'Another fixture changed'; end if;
  raise notice 'Partial ledger guards passed';
end $$;
rollback;
