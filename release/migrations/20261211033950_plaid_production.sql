-- Production preparation; apply separately after review. No financial data is rewritten by this migration.
create table public.bank_production_state (
 user_id uuid primary key references auth.users(id),
 revision bigint not null default 0,
 document jsonb not null default '{"items":[]}'
);
alter table public.bank_production_state enable row level security;
revoke all on public.bank_production_state from public, anon, authenticated;
grant all on public.bank_production_state to service_role;

-- Atomic compare-and-swap for both the review decision and the financial document.
create function public.commit_bank_production(p_user uuid, p_revision bigint, p_document jsonb,
 p_money jsonb default null, p_money_revision timestamptz default null)
returns void language plpgsql security invoker set search_path = '' as $$
begin
 if p_money is not null then
   update public.mara_money_data set data=p_money, updated_at=clock_timestamp()
    where user_id=p_user and updated_at=p_money_revision;
   if not found then raise exception 'Financial revision conflict'; end if;
 end if;
 update public.bank_production_state set document=p_document, revision=revision+1
  where user_id=p_user and revision=p_revision;
 if not found then raise exception 'Bank revision conflict'; end if;
end $$;
revoke all on function public.commit_bank_production(uuid,bigint,jsonb,jsonb,timestamptz) from public, anon, authenticated;
grant execute on function public.commit_bank_production(uuid,bigint,jsonb,jsonb,timestamptz) to service_role;
