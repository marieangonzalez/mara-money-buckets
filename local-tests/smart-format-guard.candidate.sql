-- Candidate only. Execute in isolated PostgreSQL first, never directly in production.
-- Generate the actual migration through the pinned Supabase CLI after review.
set local lock_timeout = '5s';
create function public.protect_money_smart_format()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  marked boolean := coalesce(new.data -> 'smartSchema' in ('2'::jsonb,'3'::jsonb),false);
  was_marked boolean := false;
  feature_data boolean;
begin
  if tg_op = 'UPDATE' then
    if old.data -> 'smartSchema' = '3'::jsonb and new.data -> 'smartSchema' is distinct from '3'::jsonb then
      raise exception using errcode = '23514', message = 'SMART_SCHEMA: la conciliación exige el formato 3.';
    end if;
    was_marked := old.data ? 'smartSchema'
      or old.data ?| array['business','debts','subBuckets']
      or (old.data ? 'smartFinance' and old.data -> 'smartFinance' <> 'null'::jsonb)
      or jsonb_path_exists(old.data, '$.entries[*] ? (exists(@.adaptive) || exists(@.external) || exists(@.ivu) || exists(@.businessSale) || exists(@.invoiceId))')
      or jsonb_path_exists(old.data, '$.expenses[*] ? (exists(@.shared) || exists(@.ivuPayment) || exists(@.stock) || exists(@.businessExpense))')
      or jsonb_path_exists(old.data, '$.manualTransfers[*] ? (exists(@.sharedId))');
  end if;
  feature_data := new.data ?| array['business','debts','subBuckets']
      or (new.data ? 'smartFinance' and new.data -> 'smartFinance' <> 'null'::jsonb)
      or jsonb_path_exists(new.data, '$.entries[*] ? (exists(@.adaptive) || exists(@.external) || exists(@.ivu) || exists(@.businessSale) || exists(@.invoiceId))')
      or jsonb_path_exists(new.data, '$.expenses[*] ? (exists(@.shared) || exists(@.ivuPayment) || exists(@.stock) || exists(@.businessExpense))')
      or jsonb_path_exists(new.data, '$.manualTransfers[*] ? (exists(@.sharedId))');
  if (was_marked or new.data ? 'smartSchema' or feature_data) and not marked then
    raise exception using errcode = '23514', message = 'SMART_SCHEMA: actualiza la aplicación antes de guardar.';
  end if;
  if new.data -> 'smartSchema' is distinct from '3'::jsonb and (
    jsonb_path_exists(new.data, '$.entries[*] ? (exists(@.bankMovementId))')
    or jsonb_path_exists(new.data, '$.expenses[*] ? (exists(@.bankMovementId))')
    or jsonb_path_exists(new.data, '$.manualTransfers[*] ? (exists(@.bankMovementId))')
  ) then raise exception using errcode = '23514', message = 'SMART_SCHEMA: identificadores bancarios requieren el formato 3.'; end if;
  if marked and (
      jsonb_typeof(new.data) is distinct from 'object'
      or not (new.data ? 'smartFinance')
      or coalesce(jsonb_typeof(new.data -> 'smartFinance'), '') not in ('null', 'object')
      or jsonb_typeof(new.data -> 'entries') is distinct from 'array'
      or jsonb_typeof(new.data -> 'expenses') is distinct from 'array'
      or jsonb_typeof(new.data -> 'manualTransfers') is distinct from 'array'
      or jsonb_typeof(new.data -> 'business') is distinct from 'object'
      or jsonb_typeof(new.data -> 'business' -> 'items') is distinct from 'array'
      or jsonb_typeof(new.data -> 'business' -> 'usage') is distinct from 'array'
      or jsonb_typeof(new.data -> 'business' -> 'invoices') is distinct from 'array'
      or jsonb_typeof(new.data -> 'debts') is distinct from 'array'
      or jsonb_typeof(new.data -> 'subBuckets') is distinct from 'array'
  ) then
    raise exception using errcode = '23514', message = 'SMART_SCHEMA: faltan campos requeridos del formato.';
  end if;
  if new.data -> 'smartSchema' = '3'::jsonb then
    if exists (
      select 1 from (
        select value from jsonb_array_elements(new.data -> 'entries')
        union all select value from jsonb_array_elements(new.data -> 'expenses')
        union all select value from jsonb_array_elements(new.data -> 'manualTransfers')
      ) as rows
      where value ? 'bankMovementId' and (
        jsonb_typeof(value -> 'bankMovementId') is distinct from 'string'
        or value ->> 'bankMovementId' !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}
end;
$$;
revoke execute on function public.protect_money_smart_format() from public, anon, authenticated;
create trigger protect_money_smart_format
before insert or update of data on public.mara_money_data
for each row execute function public.protect_money_smart_format();

      )
    ) or exists (
      select lower(value ->> 'bankMovementId') from (
        select value from jsonb_array_elements(new.data -> 'entries')
        union all select value from jsonb_array_elements(new.data -> 'expenses')
        union all select value from jsonb_array_elements(new.data -> 'manualTransfers')
      ) as rows
      where value ? 'bankMovementId'
      group by lower(value ->> 'bankMovementId') having count(*) > 1
    ) then
      raise exception using errcode = '23514', message = 'SMART_SCHEMA: identificadores bancarios inválidos o repetidos.';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.protect_money_smart_format() from public, anon, authenticated;
create trigger protect_money_smart_format
before insert or update of data on public.mara_money_data
for each row execute function public.protect_money_smart_format();
