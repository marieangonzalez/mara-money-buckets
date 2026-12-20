begin;
create temporary table budget_fixture(id integer primary key,data jsonb not null);
create trigger budget_fixture_guard before insert or update of data on budget_fixture
for each row execute function public.protect_recurring_budgets();
do $$
declare base jsonb:='{"expenses":[]}'::jsonb;
 b jsonb:='{"id":"fuel","name":"Gasolina","account":0,"amount":5000,"frequency":"weekly","start":"2026-12-14"}'::jsonb;
 e jsonb:='{"day":"2026-12-19","account":0,"amount":2000,"budgetId":"fuel"}'::jsonb;
 valid jsonb; bad jsonb;
begin
 insert into budget_fixture values(1,base),(2,base);
 valid:=base||jsonb_build_object('budgetSchema',1,'budgets',jsonb_build_array(b),'expenses',jsonb_build_array(e));
 update budget_fixture set data=valid where id=1;
 foreach bad in array array[base,valid-'budgetSchema',valid-'budgets',valid||'{"budgets":[]}'::jsonb,
  valid||jsonb_build_object('budgets',jsonb_build_array(b,b)),
  valid||jsonb_build_object('expenses',jsonb_build_array(e||'{"account":1}'::jsonb)),
  valid||jsonb_build_object('expenses',jsonb_build_array(e||'{"billPayment":{}}'::jsonb)),
  valid||jsonb_build_object('expenses',jsonb_build_array(e||'{"day":"2026-12-01"}'::jsonb))
 ] loop
  begin
   update budget_fixture set data=bad where id=1;
   raise exception 'Invalid budget write accepted';
  exception when check_violation then
   if sqlerrm not like 'SMART_SCHEMA:%' then raise;end if;
  end;
  if (select data from budget_fixture where id=1) is distinct from valid then raise exception 'Rejected write modified fixture';end if;
 end loop;
 update budget_fixture set data=base||'{"budgetSchema":1,"budgets":[]}'::jsonb where id=1;
 if (select data from budget_fixture where id=2) is distinct from base then raise exception 'Other fixture changed';end if;
 if has_function_privilege('authenticated','public.protect_recurring_budgets()','EXECUTE') or has_function_privilege('anon','public.protect_recurring_budgets()','EXECUTE') then raise exception 'Budget guard executable by public roles';end if;
end $$;
rollback;
