-- Additive candidate: no financial rows are rewritten, no privileges expanded.
-- Install only inside a transaction; review/verify on a disposable database first.
set local lock_timeout = '5s';
create function public.protect_responsibility_payment_ledger()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  marked boolean := coalesce(new.data -> 'paymentLedger' = '1'::jsonb,false);
  has_links boolean := coalesce(jsonb_path_exists(new.data,'$.expenses[*] ? (exists(@.billPayment))'),false);
  previously_protected boolean := false;
begin
  if tg_op = 'UPDATE' then
    previously_protected := coalesce(old.data ? 'paymentLedger',false)
      or coalesce(jsonb_path_exists(old.data,'$.expenses[*] ? (exists(@.billPayment))'),false);
  end if;
  -- Older clients construct a whitelist of JSON fields, dropping both the marker
  -- and billPayment. Reject their writes, even after the last payment is undone.
  if (previously_protected or has_links or new.data ? 'paymentLedger') and not marked then
    raise exception using errcode='23514', message='SMART_SCHEMA: actualiza Mara Money antes de guardar pagos vinculados.';
  end if;
  -- Legacy rows without a payment ledger are left exactly as they were.
  if not marked then return new; end if;
  if new.data -> 'smartSchema' is null or new.data -> 'smartSchema' not in ('2'::jsonb,'3'::jsonb)
    or jsonb_typeof(new.data -> 'expenses') is distinct from 'array'
    or jsonb_typeof(new.data -> 'billHistory') is distinct from 'array'
    or jsonb_typeof(new.data -> 'bills') is distinct from 'array'
  then
    raise exception using errcode='23514', message='SMART_SCHEMA: faltan campos del historial de pagos vinculados.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(new.data -> 'expenses') as e(value)
    where value ? 'billPayment' and (
      jsonb_typeof(value -> 'billPayment') is distinct from 'object'
      or jsonb_typeof(value -> 'billPayment' -> 'id') is distinct from 'string'
      or coalesce(value -> 'billPayment' ->> 'id','') !~ '^[a-zA-Z0-9_-]{1,80}$'
      or jsonb_typeof(value -> 'billPayment' -> 'due') is distinct from 'string'
      or coalesce(value -> 'billPayment' ->> 'due','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or jsonb_typeof(value -> 'billPayment' -> 'origin') is distinct from 'string'
      or coalesce(value -> 'billPayment' ->> 'origin','') not in ('created','linked')
      or jsonb_typeof(value -> 'account') is distinct from 'number'
      or coalesce(value ->> 'account','') !~ '^[0-9]+$'
      or jsonb_typeof(value -> 'amount') is distinct from 'number'
      or coalesce(value ->> 'amount','') !~ '^[1-9][0-9]*$'
      or jsonb_typeof(value -> 'day') is distinct from 'string'
      or coalesce(value ->> 'day','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or value ?| array['shared','stock','ivuPayment']
    )
  ) then
    raise exception using errcode='23514', message='SMART_SCHEMA: referencia de pago inválida.';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(new.data -> 'expenses') as e(value)
    where value ? 'billPayment'
    group by value -> 'billPayment' -> 'id', value -> 'billPayment' -> 'due'
    having count(*) <> 1
  ) then
    raise exception using errcode='23514', message='SMART_SCHEMA: un vencimiento no puede tener dos gastos vinculados.';
  end if;
  if exists (
    with links as (
      select value as expense, value -> 'billPayment' -> 'id' as id, value -> 'billPayment' -> 'due' as due
      from jsonb_array_elements(new.data -> 'expenses') as e(value)
      where value ? 'billPayment'
    ), receipts as (
      select value -> 'id' as id, value -> 'due' as due, count(*) as matches, jsonb_agg(value) -> 0 as receipt
      from jsonb_array_elements(new.data -> 'billHistory') as h(value)
      group by value -> 'id', value -> 'due'
    )
    select 1 from links l left join receipts r on l.id=r.id and l.due=r.due
    where r.matches is distinct from 1::bigint
      or l.expense -> 'account' is distinct from r.receipt -> 'account'
      or l.expense -> 'amount' is distinct from r.receipt -> 'amount'
      or l.expense -> 'day' is distinct from r.receipt -> 'day'
  ) then
    raise exception using errcode='23514', message='SMART_SCHEMA: el gasto y el pago registrado no coinciden.';
  end if;
  return new;
end;
$$;
revoke execute on function public.protect_responsibility_payment_ledger() from public, anon, authenticated;
create trigger protect_responsibility_payment_ledger
before insert or update of data on public.mara_money_data
for each row execute function public.protect_responsibility_payment_ledger();
