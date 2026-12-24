-- Ensure an authenticated operator signs in as an existing, active admin even
-- when the auth user has no participant profile. Never grant this lookup to
-- browser roles: the server uses it only for scanner-safe magic link recovery.
create or replace function public.is_active_admin_email(p_email text)
returns boolean language sql stable security definer set search_path=public as $$
 select exists(
  select 1 from public.admin_memberships m
  join auth.users u on u.id=m.user_id
  where m.active and lower(trim(u.email))=lower(trim(p_email))
 )
$$;
revoke all on function public.is_active_admin_email(text) from public,anon,authenticated;
grant execute on function public.is_active_admin_email(text) to service_role;

-- Financial rows are immutable. If this index fails due to historic duplicates,
-- stop migration and reconcile them explicitly. Do not delete or rewrite entries.
create unique index if not exists ledger_campaign_earning_one_per_member
 on public.ledger_entries(pair_id,participant_id)
 where entry_type='CAMPAIGN_EARNING' and pair_id is not null and participant_id is not null;

-- The caller's request key remains useful for retry/audit, but must never be the
-- uniqueness boundary for money. Pair + participant + CAMPAIGN_EARNING is the
-- business key, including earnings originally posted with historical keys.
create or replace function public.approve_pair_and_create_earnings(p_pair_id uuid,p_idempotency_key text,p_actor_label text default 'SYSTEM')
returns jsonb language plpgsql security definer set search_path=public as $$
declare
 v_pair pairs%rowtype;
 v_version campaign_versions%rowtype;
 v_member record;
 v_response jsonb;
 v_existing idempotency_records%rowtype;
 v_amount integer; v_total integer:=0;
 v_count integer; v_distinct integer; v_share integer; v_existing_count integer;
 v_returning boolean;
begin
 if p_pair_id is null or trim(coalesce(p_idempotency_key,''))='' then raise exception 'approval_request_required'; end if;
 select * into v_pair from pairs where id=p_pair_id for update;
 if not found then raise exception 'pair_not_found'; end if;
 -- The lock serializes different idempotency keys for the same pair.
 select * into v_existing from idempotency_records where key=p_idempotency_key;
 if found and (v_existing.operation<>'APPROVE_PAIR' or v_existing.response->>'pairId' is distinct from p_pair_id::text) then
  raise exception 'approval_idempotency_key_conflict';
 end if;
 if v_pair.state not in('CLIENT_QA','APPROVED','PAYABLE','PAID','PAYMENT_FAILED') then
  raise exception 'pair_not_awaiting_client_approval';
 end if;
 v_returning:=v_pair.state in('PAYABLE','PAID','PAYMENT_FAILED');
 select * into v_version from campaign_versions where id=v_pair.campaign_version_id;
 if not found then raise exception 'campaign_version_not_found'; end if;
 -- Require the canonical two active members and exact share total before any credit.
 select count(*),count(distinct e.participant_id),coalesce(sum(pm.share_basis_points),0)
 into v_count,v_distinct,v_share
 from pair_members pm join campaign_enrollments e on e.id=pm.enrollment_id
 where pm.pair_id=p_pair_id and pm.active=true;
 if v_count<>2 or v_distinct<>2 or v_share<>10000 then raise exception 'pair_share_total_mismatch'; end if;
 if exists(select 1 from ledger_entries l where l.pair_id=p_pair_id and l.entry_type='CAMPAIGN_EARNING'
  and not exists(select 1 from pair_members pm join campaign_enrollments e on e.id=pm.enrollment_id
   where pm.pair_id=p_pair_id and pm.active=true and e.participant_id=l.participant_id))
 then raise exception 'pair_earning_membership_mismatch'; end if;
 if v_pair.state='CLIENT_QA' and exists(select 1 from ledger_entries where pair_id=p_pair_id and entry_type='CAMPAIGN_EARNING')
 then raise exception 'premature_pair_earning_requires_reconciliation'; end if;
 if v_pair.state='CLIENT_QA' then update pairs set state='APPROVED',approved_at=now() where id=p_pair_id; end if;

 for v_member in select pm.role,pm.share_basis_points,e.participant_id
  from pair_members pm join campaign_enrollments e on e.id=pm.enrollment_id
  where pm.pair_id=p_pair_id and pm.active=true order by pm.role
 loop
  v_amount:=round(v_version.pair_compensation_cents*v_member.share_basis_points/10000.0);
  v_total:=v_total+v_amount;
  -- Zero-cent shares are not legal ledger entries. Validate existing credits
  -- regardless of which historical request key originally created them.
  if exists(select 1 from ledger_entries where pair_id=p_pair_id and participant_id=v_member.participant_id
    and entry_type='CAMPAIGN_EARNING' and (amount_cents<>v_amount or currency<>v_version.currency))
   then raise exception 'pair_earning_amount_mismatch'; end if;
  select count(*) into v_existing_count from ledger_entries where pair_id=p_pair_id
    and participant_id=v_member.participant_id and entry_type='CAMPAIGN_EARNING';
  if v_amount=0 then
   if v_existing_count<>0 then raise exception 'pair_earning_amount_mismatch'; end if;
  elsif v_returning then
   -- Once payable/paid, a replay is read-only with respect to earnings. Missing
   -- history must be reconciled explicitly rather than silently credited anew.
   if v_existing_count<>1 then raise exception 'pair_earning_integrity_mismatch'; end if;
  elsif v_existing_count=0 then
   insert into ledger_entries(participant_id,pair_id,entry_type,amount_cents,currency,idempotency_key,metadata)
   values(v_member.participant_id,p_pair_id,'CAMPAIGN_EARNING',v_amount,v_version.currency,
    'campaign-earning:'||p_pair_id||':'||v_member.participant_id,jsonb_build_object('shareBps',v_member.share_basis_points));
  end if;
 end loop;
 if v_total<>v_version.pair_compensation_cents then raise exception 'pair_share_total_mismatch'; end if;
 if not v_returning then
  update pairs set state='PAYABLE' where id=p_pair_id and state='APPROVED';
  insert into audit_events(actor_label,operation,resource_type,resource_id,reason)
  values(p_actor_label,'PAIR_APPROVED_EARNINGS_CREATED','PAIR',p_pair_id,'Client approval created participant earnings');
 end if;
 v_response:=jsonb_build_object('ok',true,'pairId',p_pair_id,'amountCents',v_total);
 insert into idempotency_records(key,operation,response)
 values(p_idempotency_key,'APPROVE_PAIR',v_response) on conflict(key) do nothing;
 -- Catch a concurrent cross-pair reuse of the caller's key. Any writes above
 -- roll back with this exception, including the approval transition.
 select * into v_existing from idempotency_records where key=p_idempotency_key;
 if v_existing.operation<>'APPROVE_PAIR' or v_existing.response->>'pairId' is distinct from p_pair_id::text then
  raise exception 'approval_idempotency_key_conflict';
 end if;
 return v_response;
end $$;
revoke all on function public.approve_pair_and_create_earnings(uuid,text,text) from public,anon,authenticated;
grant execute on function public.approve_pair_and_create_earnings(uuid,text,text) to service_role;
