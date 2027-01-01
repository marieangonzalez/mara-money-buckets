-- Additive candidate. No existing financial rows are rewritten.
set local lock_timeout = '5s';
create or replace function public.protect_money_card_ledger()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  marked boolean := coalesce(new.data -> 'cardLedger' = '1'::jsonb,false);
  features boolean := coalesce(jsonb_path_exists(new.data,'$.creditCards[*] ? (exists(@.bankLink))'),false)
    or coalesce(jsonb_path_exists(new.data,'$.creditCards[*].movements[*] ? (exists(@.billPayment) || exists(@.settlement) || exists(@.cardTransaction))'),false)
    or coalesce(jsonb_path_exists(new.data,'$.billHistory[*] ? (exists(@.card))'),false)
    or coalesce(jsonb_path_exists(new.data,'$.expenses[*] ? (exists(@.cardSettlement))'),false);
begin
  if (features or new.data ? 'cardLedger' or (tg_op='UPDATE' and old.data ? 'cardLedger')) and not marked then
    raise exception using errcode='23514',message='SMART_SCHEMA: actualiza Mara Money para conservar las tarjetas vinculadas.';
  end if;
  if not marked then return new; end if;
  if jsonb_typeof(new.data->'creditCards') is distinct from 'array' or jsonb_typeof(new.data->'billHistory') is distinct from 'array' or jsonb_typeof(new.data->'expenses') is distinct from 'array' then
    raise exception using errcode='23514',message='SMART_SCHEMA: faltan registros de tarjetas.';
  end if;
  if exists(select 1 from jsonb_array_elements(new.data->'creditCards') c(card) where jsonb_typeof(card->'movements') is distinct from 'array') then raise exception using errcode='23514',message='SMART_SCHEMA: movimientos de tarjeta inválidos.'; end if;
  if exists(select 1 from jsonb_array_elements(new.data->'creditCards') c(card) where card ? 'bankLink' group by card->'bankLink'->'accountId' having count(*)<>1) then raise exception using errcode='23514',message='SMART_SCHEMA: cuenta de crédito repetida.'; end if;
  if exists(
    with moves as (select m.move,c.card from jsonb_array_elements(new.data->'creditCards') c(card) cross join lateral jsonb_array_elements(c.card->'movements') m(move)),
    charges as (select move,move->'billPayment' p from moves where move ? 'billPayment')
    select 1 from charges c where c.move->>'kind' is distinct from 'purchase' or (select count(*) from jsonb_array_elements(new.data->'billHistory') h(r) where r->'card'='true'::jsonb and r->'id'=c.p->'id' and r->'due'=c.p->'due' and r->'account'=c.p->'fundingAccount' and r->'day'=c.move->'day' and r->'amount'=c.move->'amount')<>1
    union all select 1 from jsonb_array_elements(new.data->'billHistory') h(r) where r ? 'card' and (r->'card' is distinct from 'true'::jsonb or (select count(*) from charges c where c.p->'id'=r->'id' and c.p->'due'=r->'due')<>1 or exists(select 1 from jsonb_array_elements(new.data->'expenses') e(x) where x->'billPayment'->'id'=r->'id' and x->'billPayment'->'due'=r->'due'))
  ) then raise exception using errcode='23514',message='SMART_SCHEMA: la compra y la factura de tarjeta no coinciden.'; end if;
  if exists(
    with moves as (select m.move from jsonb_array_elements(new.data->'creditCards') c(card) cross join lateral jsonb_array_elements(c.card->'movements') m(move) where move ? 'settlement')
    select 1 from moves m where m.move->>'kind' is distinct from 'payment' or (select count(*) from jsonb_array_elements(new.data->'expenses') e(x) where x->'cardSettlement'=m.move->'settlement'->'id' and x->'account'=m.move->'settlement'->'account' and x->'day'=m.move->'day' and x->'amount'=m.move->'amount' and not (x ?| array['billPayment','budgetId','shared','stock','ivuPayment','archived','businessExpense']))<>1
    union all select 1 from jsonb_array_elements(new.data->'expenses') e(x) where x ? 'cardSettlement' and (select count(*) from moves m where m.move->'settlement'->'id'=x->'cardSettlement')<>1
  ) then raise exception using errcode='23514',message='SMART_SCHEMA: el pago de tarjeta y la salida bancaria no coinciden.'; end if;
  if exists(
    with moves as (select m.move,c.card from jsonb_array_elements(new.data->'creditCards') c(card) cross join lateral jsonb_array_elements(c.card->'movements') m(move) where move ? 'cardTransaction')
    select 1 from moves where move->'cardTransaction'->'itemId' is distinct from card->'bankLink'->'itemId' or move->'cardTransaction'->'accountId' is distinct from card->'bankLink'->'accountId'
    union all select 1 from moves group by move->'cardTransaction'->'itemId',move->'cardTransaction'->'accountId',move->'cardTransaction'->'transactionId' having count(*)<>1
  ) then raise exception using errcode='23514',message='SMART_SCHEMA: movimiento de crédito repetido o no corresponde a su tarjeta.'; end if;
  return new;
end;
$$;
revoke execute on function public.protect_money_card_ledger() from public,anon,authenticated;
create trigger protect_money_card_ledger before insert or update of data on public.mara_money_data for each row execute function public.protect_money_card_ledger();
