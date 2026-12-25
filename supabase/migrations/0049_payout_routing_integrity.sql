-- Bind payout idempotency to its owner and immutable request, and route only verified
-- PayPal methods to the automated rail. Manual/Cash App remain controlled manual.
-- No existing payout or attempt is rewritten; ambiguous historical attempts require review.
create or replace function public.request_participant_payout(
 p_participant_id uuid,p_amount_cents integer,p_currency text,p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare v_existing public.payouts%rowtype; v_method public.participant_payout_methods%rowtype;
 v_available integer; v_payout uuid; v_currency text:=upper(trim(p_currency));
begin
 if p_amount_cents is null or p_amount_cents<=0 or v_currency is null or v_currency !~ '^[A-Z]{3}$'
    or nullif(trim(p_idempotency_key),'') is null then raise exception 'invalid_payout_request'; end if;
 -- The same participant's retry must see the winning transaction after waiting.
 perform 1 from public.participants where id=p_participant_id for update;
 if not found then raise exception 'participant_not_found'; end if;
 select * into v_existing from public.payouts where idempotency_key=p_idempotency_key;
 if found then
  if v_existing.participant_id is distinct from p_participant_id
   or v_existing.amount_cents is distinct from p_amount_cents
   or v_existing.currency is distinct from v_currency then raise exception 'payout_idempotency_conflict'; end if;
  return v_existing.id;
 end if;
 select * into v_method from public.participant_payout_methods where participant_id=p_participant_id
  and status='VERIFIED' and is_default=true order by created_at desc limit 1;
 if not found then raise exception 'verified_default_payout_method_required'; end if;
 v_available:=public.participant_available_balance(p_participant_id,v_currency);
 if v_available<p_amount_cents then raise exception 'insufficient_available_balance'; end if;
 insert into public.payouts(participant_id,amount_cents,currency,state,provider,payout_method_id,idempotency_key)
 values(p_participant_id,p_amount_cents,v_currency,'REQUESTED',v_method.provider,v_method.id,p_idempotency_key) returning id into v_payout;
 insert into public.activity_events(actor_type,actor_participant_id,action,entity_type,entity_id,metadata)
 values('PARTICIPANT',p_participant_id,'PAYOUT_REQUESTED','PAYOUT',v_payout,jsonb_build_object('currency',v_currency,'payout_method_id',v_method.id));
 return v_payout;
end $$;
revoke all on function public.request_participant_payout(uuid,integer,text,text) from public,anon,authenticated;
grant execute on function public.request_participant_payout(uuid,integer,text,text) to service_role;

create or replace function public.create_payout_attempt(
 p_payout_id uuid,p_idempotency_key text,p_actor_user_id uuid,p_actor_label text
) returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare v_payout public.payouts%rowtype; v_existing public.provider_payout_attempts%rowtype;
 v_method public.participant_payout_methods%rowtype; v_attempt uuid; v_provider text;
begin
 if nullif(trim(p_idempotency_key),'') is null then raise exception 'invalid_payout_attempt_key'; end if;
 select * into v_payout from public.payouts where id=p_payout_id for update;
 if not found then raise exception 'payout_not_found'; end if;
 select * into v_existing from public.provider_payout_attempts where idempotency_key=p_idempotency_key;
 if found then
  if v_existing.payout_id is distinct from p_payout_id then raise exception 'payout_attempt_idempotency_conflict'; end if;
  return v_existing.id;
 end if;
 if v_payout.state='FAILED' then raise exception 'failed_payout_requires_new_request'; end if;
 if v_payout.state<>'REQUESTED' then raise exception 'payout_not_ready_for_attempt'; end if;
 select * into v_method from public.participant_payout_methods where id=v_payout.payout_method_id
  and participant_id=v_payout.participant_id and status='VERIFIED';
 if not found then raise exception 'frozen_verified_payout_method_required'; end if;
 case upper(v_method.provider)
  when 'PAYPAL' then v_provider:='paypal-payouts';
  when 'CASH_APP' then v_provider:='manual-payout';
  when 'MANUAL' then v_provider:='manual-payout';
  else raise exception 'unsupported_payout_provider';
 end case;
 insert into public.provider_payout_attempts(payout_id,provider,state,idempotency_key,request_metadata)
 values(p_payout_id,v_provider,'PROCESSING',p_idempotency_key,
  jsonb_build_object('amount_cents',v_payout.amount_cents,'currency',v_payout.currency,'payout_method_id',v_method.id)) returning id into v_attempt;
 update public.payouts set state='PROCESSING',provider=v_provider,failure_reason=null where id=p_payout_id;
 insert into public.audit_events(actor_user_id,actor_label,operation,resource_type,resource_id,reason,after_data)
 values(p_actor_user_id,p_actor_label,'PAYOUT_ATTEMPT_STARTED','PAYOUT',p_payout_id,'Payout execution started',jsonb_build_object('attempt_id',v_attempt,'provider',v_provider));
 return v_attempt;
end $$;
revoke all on function public.create_payout_attempt(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.create_payout_attempt(uuid,text,uuid,text) to service_role;
