-- Serialize signed webhook and polling reconciliation. A previously terminal
-- failed attempt must never become successful automatically after its funds
-- have been released. Contradictory provider evidence requires finance review.
create or replace function public.reconcile_verified_paypal_attempt(
 p_attempt_id uuid,p_outcome text,p_provider_reference text,p_result_metadata jsonb,
 p_last_error text,p_actor_label text,p_reason text
) returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare a public.provider_payout_attempts%rowtype;
begin
 select * into a from public.provider_payout_attempts where id=p_attempt_id for update;
 if not found or a.provider<>'paypal-payouts' or a.submit_claimed_at is null then
  raise exception 'paypal_attempt_not_claimed';
 end if;
 if upper(p_outcome) not in ('SUCCEEDED','FAILED','MANUAL_REVIEW') then raise exception 'invalid_verified_paypal_outcome'; end if;
 if a.state in ('SUCCEEDED','FAILED') then
  return jsonb_build_object('state',a.state,'duplicate',a.state=upper(p_outcome),'conflict',a.state<>upper(p_outcome));
 end if;
 return public.reconcile_payout_attempt(p_attempt_id,p_outcome,p_provider_reference,p_result_metadata,p_last_error,null,p_actor_label,p_reason);
end $$;
revoke all on function public.reconcile_verified_paypal_attempt(uuid,text,text,jsonb,text,text,text) from public,anon,authenticated;
grant execute on function public.reconcile_verified_paypal_attempt(uuid,text,text,jsonb,text,text,text) to service_role;
