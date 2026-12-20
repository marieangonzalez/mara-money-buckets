-- Additive, no financial data rewritten. Reject obsolete clients that drop budgets.
set local lock_timeout='5s';
create function public.protect_recurring_budgets()
returns trigger language plpgsql security invoker set search_path='' as $$
declare marked boolean := coalesce(new.data->'budgetSchema'='1'::jsonb,false);
begin
 if tg_op='UPDATE' and coalesce(old.data->'budgetSchema'='1'::jsonb,false) and not marked then
  raise exception using errcode='23514',message='SMART_SCHEMA: actualiza Mara Money para conservar tus presupuestos.';
 end if;
 if not marked then
  if new.data ?| array['budgetSchema','budgets'] or jsonb_path_exists(new.data,'$.expenses[*] ? (exists(@.budgetId))') then
   raise exception using errcode='23514',message='SMART_SCHEMA: falta el formato de presupuestos.';
  end if;
  return new;
 end if;
 if jsonb_typeof(new.data->'budgets') is distinct from 'array' or jsonb_typeof(new.data->'expenses') is distinct from 'array' then
  raise exception using errcode='23514',message='SMART_SCHEMA: faltan presupuestos o gastos.';
 end if;
 if jsonb_array_length(new.data->'budgets')>250 or exists(
  select 1 from jsonb_array_elements(new.data->'budgets') b(v)
  where jsonb_typeof(v) is distinct from 'object' or jsonb_typeof(v->'id') is distinct from 'string'
   or coalesce(v->>'id','') !~ '^[a-zA-Z0-9_-]{1,80}$'
   or jsonb_typeof(v->'name') is distinct from 'string' or length(trim(coalesce(v->>'name',''))) not between 1 and 65
   or jsonb_typeof(v->'account') is distinct from 'number' or coalesce(v->>'account','') !~ '^[0-9]{1,4}$'
   or jsonb_typeof(v->'amount') is distinct from 'number' or coalesce(v->>'amount','') !~ '^[1-9][0-9]{0,8}$'
   or coalesce(v->>'frequency','') not in ('weekly','monthly') or coalesce(v->>'start','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
 ) or exists(select 1 from jsonb_array_elements(new.data->'budgets') b(v) group by v->>'id' having count(*)<>1) then
  raise exception using errcode='23514',message='SMART_SCHEMA: presupuesto inválido.';
 end if;
 if exists(
  select 1 from jsonb_array_elements(new.data->'expenses') e(v)
  where v ? 'budgetId' and (
    jsonb_typeof(v->'budgetId') is distinct from 'string' or v ?| array['billPayment','shared','stock','ivuPayment']
    or not exists (select 1 from jsonb_array_elements(new.data->'budgets') b(budget)
      where budget->'id'=v->'budgetId' and budget->'account'=v->'account' and v->>'day'>=budget->>'start')
  )
 ) then raise exception using errcode='23514',message='SMART_SCHEMA: gasto de presupuesto inválido.'; end if;
 return new;
end;
$$;
revoke execute on function public.protect_recurring_budgets() from public, anon, authenticated;
create trigger protect_recurring_budgets before insert or update of data on public.mara_money_data
for each row execute function public.protect_recurring_budgets();
