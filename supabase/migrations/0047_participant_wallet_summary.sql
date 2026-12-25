-- Participant wallet totals: lifetime ledger and payout aggregates scoped to one
-- server-verified participant. Recent activity is deliberately a separate query.
-- Called ONLY by authenticated server code with a session-derived participant ID.
create or replace function public.participant_wallet_summary(p_participant_id uuid)
returns table (
 currency text,
 earned_cents bigint,
 paid_cents bigint,
 available_cents integer,
 balance_revision text
)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 with ledger_rollup as (
  select le.currency,
   sum(le.amount_cents) filter (where le.entry_type in ('CAMPAIGN_EARNING','REFERRAL_EARNING')) as earned,
   count(*) as entries, extract(epoch from max(le.created_at))::text as latest
  from public.ledger_entries le where le.participant_id=p_participant_id group by le.currency
 ), payout_rollup as (
  select p.currency,
   sum(p.amount_cents) filter (where p.state='PAID') as paid,
   count(*) as entries, extract(epoch from max(p.updated_at))::text as latest
  from public.payouts p where p.participant_id=p_participant_id group by p.currency
 ), currencies as (
  select le.currency from ledger_rollup le
  union select p.currency from payout_rollup p
 ), selected as (
  select c.currency from currencies c
  union all
  select 'USD'::text where not exists(select 1 from currencies)
 )
 select s.currency,
  coalesce(le.earned,0)::bigint,
  coalesce(p.paid,0)::bigint,
  public.participant_available_balance(p_participant_id,s.currency),
  concat_ws(':',coalesce(le.entries,0),coalesce(le.latest,'none'),coalesce(p.entries,0),coalesce(p.latest,'none'))
 from selected s
 left join ledger_rollup le on le.currency=s.currency
 left join payout_rollup p on p.currency=s.currency
 where exists(select 1 from public.participants person where person.id=p_participant_id)
 order by s.currency
$$;
revoke all on function public.participant_wallet_summary(uuid) from public,anon,authenticated;
grant execute on function public.participant_wallet_summary(uuid) to service_role;
