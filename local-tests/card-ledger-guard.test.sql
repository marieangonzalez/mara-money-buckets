begin;
create temporary table card_fixture(id integer primary key,data jsonb not null);
create trigger card_fixture_guard before insert or update of data on card_fixture for each row execute function public.protect_money_card_ledger();
do $$
declare
 base jsonb := '{"creditCards":[],"billHistory":[],"expenses":[]}'::jsonb;
 receipt jsonb := '{"id":"phone","due":"2027-01-01","day":"2027-01-01","account":1,"amount":20239,"card":true}'::jsonb;
 charge jsonb := '{"kind":"purchase","day":"2027-01-01","amount":20239,"billPayment":{"id":"phone","due":"2027-01-01","fundingAccount":1,"origin":"created"}}'::jsonb;
 payment jsonb := '{"kind":"payment","day":"2027-01-02","amount":20239,"settlement":{"id":"pay1","account":1}}'::jsonb;
 expense jsonb := '{"day":"2027-01-02","amount":20239,"cardSettlement":"pay1","account":1}'::jsonb;
 valid jsonb; bad jsonb;
begin
 insert into card_fixture values(1,base),(2,base);
 valid:=base||jsonb_build_object('cardLedger',1,'creditCards',jsonb_build_array(jsonb_build_object('movements',jsonb_build_array(charge,payment))),'billHistory',jsonb_build_array(receipt),'expenses',jsonb_build_array(expense));
 update card_fixture set data=valid where id=1;
 foreach bad in array array[base,valid-'cardLedger',valid||'{"billHistory":[]}',valid||'{"expenses":[]}',valid||jsonb_build_object('expenses',jsonb_build_array(expense,expense)),valid||jsonb_build_object('expenses',jsonb_build_array(expense||'{"amount":100}')),valid||jsonb_build_object('creditCards',jsonb_build_array(jsonb_build_object('movements',jsonb_build_array(charge,charge,payment))))] loop
  begin update card_fixture set data=bad where id=1;raise exception 'Invalid write accepted';exception when check_violation then if sqlerrm not like 'SMART_SCHEMA:%' then raise;end if;end;
  if (select data from card_fixture where id=1) is distinct from valid then raise exception 'Rejected write changed fixture';end if;
 end loop;
 if(select data from card_fixture where id=2) is distinct from base then raise exception 'Other account changed';end if;
 raise notice 'Card ledger protection passed';
end $$;
rollback;
