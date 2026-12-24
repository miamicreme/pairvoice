-- Revenue workflow: preserve all readiness checks and align work/review attempts.
alter table public.work_provider_runs add column if not exists attempt_number integer not null default 1 check (attempt_number>0);

create or replace function public.assert_work_readiness(p_pair_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
 if exists(select 1 from (values('PARTNER_ACCEPTED'),('ELIGIBILITY_A'),('ELIGIBILITY_B'),('SAMPLE_A'),('SAMPLE_B'),('CONSENT_A'),('CONSENT_B'),('PARTICIPATION_HISTORY'),('CAPACITY'),('CREDENTIAL')) req(gate_key)
  where not exists(select 1 from pair_readiness_gates g where g.pair_id=p_pair_id and g.gate_key=req.gate_key and g.status in('PASSED','WAIVED')))
 then raise exception 'readiness_gates_incomplete'; end if;
end $$;
revoke all on function public.assert_work_readiness(uuid) from public,anon,authenticated;
grant execute on function public.assert_work_readiness(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.create_work_provider_run(p_pair_id uuid, p_provider_key text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_pair pairs%rowtype; v_provider uuid; v_existing work_provider_runs%rowtype; v_run uuid;
begin
 if nullif(trim(p_idempotency_key),'') is null then raise exception 'work_idempotency_key_required'; end if;
 select * into v_pair from pairs where id=p_pair_id for update;
 if not found then raise exception 'pair_not_found'; end if;
 select id into v_provider from provider_integrations where provider_key=p_provider_key and provider_type='WORK' and status='ACTIVE';
 if not found then raise exception 'work_provider_unavailable'; end if;
 if v_pair.state not in('READY','RECORDING','REWORK_REQUIRED') then raise exception 'pair_not_ready_for_work'; end if;
 select * into v_existing from work_provider_runs where idempotency_key=p_idempotency_key;
 if found and (v_existing.pair_id is distinct from p_pair_id or v_existing.provider_id is distinct from v_provider)
  then raise exception 'work_idempotency_conflict'; end if;
 select * into v_existing from work_provider_runs where pair_id=p_pair_id
  and state in('READY','LAUNCHING','IN_PROGRESS','SUBMITTED','REWORK_REQUIRED','MANUAL_REVIEW')
  order by created_at desc,id desc limit 1;
 if found then
  if v_existing.provider_id is distinct from v_provider then raise exception 'work_provider_changed'; end if;
  if not ((v_pair.state='READY' and v_existing.state in('READY','LAUNCHING')) or
          (v_pair.state='RECORDING' and v_existing.state='IN_PROGRESS') or
          (v_pair.state='REWORK_REQUIRED' and v_existing.state='REWORK_REQUIRED'))
   then raise exception 'work_run_pair_state_mismatch'; end if;
  return v_existing.id;
 end if;
 if v_pair.state<>'READY' then raise exception 'active_work_run_missing'; end if;
 insert into work_provider_runs(pair_id,campaign_id,provider_id,idempotency_key) values(p_pair_id,v_pair.campaign_id,v_provider,p_idempotency_key) returning id into v_run;
 return v_run;
end $function$;

CREATE OR REPLACE FUNCTION public.prepare_pair_work_access(p_pair_id uuid, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_pair pairs%rowtype; v_provider provider_integrations%rowtype; v_run uuid; v_access campaign_access%rowtype; v_run_row work_provider_runs%rowtype;
begin
 select * into v_pair from pairs where id=p_pair_id for update;
 if not found then raise exception 'pair_not_found'; end if;
 if v_pair.state not in('READY','RECORDING','REWORK_REQUIRED') then raise exception 'pair_not_ready_for_work'; end if;
 if v_pair.state<>'RECORDING' and not subsystem_is_enabled('WORK') then raise exception 'work_paused'; end if;
 -- Recheck the same ten gates without forcing RECORDING or REWORK_REQUIRED
 -- into the readiness-only state machine.
 perform public.assert_work_readiness(p_pair_id);

 select pi.* into v_provider
 from campaign_provider_bindings b
 join provider_integrations pi on pi.id=b.provider_id
 where b.campaign_version_id=v_pair.campaign_version_id
   and b.purpose='WORK' and b.active=true and pi.status='ACTIVE'
 limit 1;
 if not found then raise exception 'work_provider_not_bound'; end if;

 select * into v_access from campaign_access where campaign_id=v_pair.campaign_id;
 if v_pair.state<>'RECORDING' and not (
  coalesce(v_access.launch_url,'') ~ '^https://[^[:space:]]+$' or
  coalesce(v_access.android_launch_url,'') ~ '^https://[^[:space:]]+$' or
  coalesce(v_access.ios_launch_url,'') ~ '^https://[^[:space:]]+$'
 ) then raise exception 'provider_launch_destination_missing'; end if;
 v_run:=create_work_provider_run(p_pair_id,v_provider.provider_key,p_idempotency_key);
 select * into v_run_row from work_provider_runs where id=v_run;

 return jsonb_build_object(
  'runId',v_run,
  'providerKey',v_provider.provider_key,
  'providerName',v_provider.display_name,
  'mode',v_provider.mode,
  'launchUrl',v_access.launch_url,
  'androidLaunchUrl',v_access.android_launch_url,
  'iosLaunchUrl',v_access.ios_launch_url,
  'invitationCode',v_access.invitation_code,
  'pairState',v_pair.state,
  'runState',v_run_row.state,
  'attemptNumber',v_run_row.attempt_number
 );
end $function$;

CREATE OR REPLACE FUNCTION public.transition_work_provider_run(p_run_id uuid, p_to_state text, p_external_reference text, p_result_metadata jsonb, p_last_error text, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_run work_provider_runs%rowtype; v_response jsonb; v_pair_id uuid; v_pair_state pair_state;
begin
 if nullif(trim(p_idempotency_key),'') is null then raise exception 'work_idempotency_key_required'; end if;
 select pair_id into v_pair_id from work_provider_runs where id=p_run_id;
 if not found then raise exception 'work_run_not_found'; end if;
 -- Lock pair first, consistent with review and participant transition.
 select state into v_pair_state from pairs where id=v_pair_id for update;
 select * into v_run from work_provider_runs where id=p_run_id for update;
 if not found then raise exception 'work_run_not_found'; end if;
 select response into v_response from idempotency_records where key=p_idempotency_key and operation='WORK_PROVIDER_TRANSITION';
 if found then
  if (v_response->>'runId') is distinct from p_run_id::text or (v_response->>'state') is distinct from p_to_state
     or coalesce((v_response->>'attemptNumber')::integer,1)<>v_run.attempt_number
   then raise exception 'work_transition_idempotency_conflict'; end if;
  return v_response;
 end if;
 if exists(select 1 from idempotency_records where key=p_idempotency_key) then raise exception 'work_transition_idempotency_conflict'; end if;
 if p_to_state is null then raise exception 'invalid_work_transition'; end if;
 if p_to_state='IN_PROGRESS' and v_pair_state not in('READY','RECORDING','REWORK_REQUIRED')
  then raise exception 'pair_not_ready_for_work'; end if;
 if p_to_state='SUBMITTED' and v_pair_state not in('RECORDING','SUBMITTED')
  then raise exception 'pair_not_recording'; end if;

 if not (
  (v_run.state='READY' and p_to_state in('LAUNCHING','IN_PROGRESS','CANCELLED','MANUAL_REVIEW')) or
  (v_run.state='LAUNCHING' and p_to_state in('IN_PROGRESS','FAILED','MANUAL_REVIEW')) or
  (v_run.state='IN_PROGRESS' and p_to_state in('SUBMITTED','FAILED','MANUAL_REVIEW')) or
  (v_run.state='SUBMITTED' and p_to_state in('COMPLETED','REWORK_REQUIRED','MANUAL_REVIEW')) or
  (v_run.state='REWORK_REQUIRED' and p_to_state in('IN_PROGRESS','CANCELLED','MANUAL_REVIEW')) or
  (v_run.state='FAILED' and p_to_state in('LAUNCHING','MANUAL_REVIEW')) or
  v_run.state=p_to_state
 ) then raise exception 'invalid_work_transition:%->%',v_run.state,p_to_state; end if;

 update work_provider_runs set
  state=p_to_state,
  external_reference=coalesce(nullif(trim(coalesce(p_external_reference,'')),''),external_reference),
  result_metadata=coalesce(result_metadata,'{}'::jsonb)||(coalesce(p_result_metadata,'{}'::jsonb)-'attempt_history'),
  last_error=p_last_error,
  started_at=case when p_to_state='IN_PROGRESS' then coalesce(started_at,now()) else started_at end,
  submitted_at=case when p_to_state='SUBMITTED' then coalesce(submitted_at,now()) else submitted_at end,
  completed_at=case when p_to_state='COMPLETED' then coalesce(completed_at,now()) else completed_at end
 where id=p_run_id returning * into v_run;

 if p_to_state='IN_PROGRESS' then
  update pairs set state='RECORDING' where id=v_run.pair_id and state in('READY','REWORK_REQUIRED');
 elsif p_to_state='SUBMITTED' then
  update pairs set state='SUBMITTED',submitted_at=coalesce(submitted_at,now()) where id=v_run.pair_id and state='RECORDING';
 end if;

 insert into activity_events(actor_type,action,entity_type,entity_id,campaign_id,pair_id,metadata)
 values('SYSTEM','WORK_PROVIDER_'||p_to_state,'WORK_PROVIDER_RUN',p_run_id,v_run.campaign_id,v_run.pair_id,
  jsonb_build_object('provider_id',v_run.provider_id,'state',p_to_state,'attempt_number',v_run.attempt_number));

 v_response:=jsonb_build_object('ok',true,'runId',v_run.id,'state',v_run.state,'pairId',v_run.pair_id,'attemptNumber',v_run.attempt_number);
 insert into idempotency_records(key,operation,response)
 values(p_idempotency_key,'WORK_PROVIDER_TRANSITION',v_response)
 on conflict(key) do nothing;
 return v_response;
end $function$;

CREATE OR REPLACE FUNCTION public.record_pair_review(p_pair_id uuid, p_stage review_stage, p_decision review_decision, p_notes text, p_external_reference text, p_actor_user_id uuid, p_actor_label text, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_pair pairs%rowtype; v_response jsonb; v_review_id uuid; v_run work_provider_runs%rowtype;
begin
 if nullif(trim(p_idempotency_key),'') is null then raise exception 'review_idempotency_key_required'; end if;
 select * into v_pair from pairs where id=p_pair_id for update;
 if not found then raise exception 'pair_not_found'; end if;
 select response into v_response from idempotency_records where key=p_idempotency_key and operation='PAIR_REVIEW';
 if found then
  if (v_response->>'pairId') is distinct from p_pair_id::text or (v_response->>'stage') is distinct from p_stage::text
     or (v_response->>'decision') is distinct from p_decision::text then raise exception 'review_idempotency_conflict'; end if;
  return v_response;
 end if;
 if exists(select 1 from idempotency_records where key=p_idempotency_key) then raise exception 'review_idempotency_conflict'; end if;
 select * into v_run from work_provider_runs where pair_id=p_pair_id order by created_at desc,id desc limit 1 for update;
 -- Legacy/imported manual reviews may have no provider run; if one exists it
 -- must be the submitted attempt, never a not-started or already rejected run.
 if found and v_run.state<>'SUBMITTED' then raise exception 'work_run_not_submitted_for_review'; end if;

 if p_stage='INTERNAL' then
  if v_pair.state='SUBMITTED' then
   update pairs set state='INTERNAL_QA' where id=p_pair_id returning * into v_pair;
  elsif v_pair.state<>'INTERNAL_QA' then
   raise exception 'pair_not_in_internal_qa';
  end if;
 elsif p_stage='CLIENT' then
  if v_pair.state<>'CLIENT_QA' then raise exception 'pair_not_in_client_qa'; end if;
 end if;

 insert into reviews(pair_id,stage,decision,notes,external_reference,actor_user_id)
 values(p_pair_id,p_stage,p_decision,nullif(trim(coalesce(p_notes,'')),''),nullif(trim(coalesce(p_external_reference,'')),''),p_actor_user_id)
 returning id into v_review_id;

 if p_stage='INTERNAL' then
  if p_decision='APPROVED' then
   update pairs set state='CLIENT_QA' where id=p_pair_id;
  elsif p_decision='REWORK_REQUIRED' then
   update pairs set state='REWORK_REQUIRED' where id=p_pair_id;
  elsif p_decision='REJECTED' then
   update pairs set state='REJECTED' where id=p_pair_id;
  end if;
 elsif p_stage='CLIENT' then
  if p_decision='APPROVED' then
   perform approve_pair_and_create_earnings(p_pair_id,p_idempotency_key||':approval',p_actor_label);
  elsif p_decision='REWORK_REQUIRED' then
   update pairs set state='REWORK_REQUIRED' where id=p_pair_id;
  elsif p_decision='REJECTED' then
   update pairs set state='REJECTED' where id=p_pair_id;
  end if;
 end if;

 -- Keep the provider run synchronized with the pair in the same transaction.
 if v_run.id is not null and p_decision='REWORK_REQUIRED' then
  update work_provider_runs set state='REWORK_REQUIRED',
   attempt_number=attempt_number+1,started_at=null,submitted_at=null,completed_at=null,
   result_metadata=jsonb_build_object('attempt_history',
    coalesce(result_metadata->'attempt_history','[]'::jsonb)||jsonb_build_array(jsonb_build_object(
      'attempt_number',attempt_number,'started_at',started_at,'submitted_at',submitted_at,
      'external_reference',external_reference,'result_metadata',result_metadata-'attempt_history','review_id',v_review_id))),
   external_reference=null,last_error=null,updated_at=now()
  where id=v_run.id;
 elsif v_run.id is not null and p_decision='REJECTED' then
  update work_provider_runs set state='CANCELLED',updated_at=now() where id=v_run.id;
 elsif v_run.id is not null and p_stage='CLIENT' and p_decision='APPROVED' then
  update work_provider_runs set state='COMPLETED',completed_at=coalesce(completed_at,now()),updated_at=now() where id=v_run.id;
 end if;

 insert into activity_events(actor_type,actor_user_id,action,entity_type,entity_id,campaign_id,pair_id,metadata)
 values('ADMIN',p_actor_user_id,'PAIR_REVIEW_'||p_stage||'_'||p_decision,'PAIR',p_pair_id,v_pair.campaign_id,p_pair_id,
  jsonb_build_object('review_id',v_review_id,'stage',p_stage,'decision',p_decision));

 insert into audit_events(actor_user_id,actor_label,operation,resource_type,resource_id,reason,after_data)
 values(p_actor_user_id,p_actor_label,'PAIR_REVIEW','PAIR',p_pair_id,coalesce(nullif(trim(coalesce(p_notes,'')),''),'QA decision'),
  jsonb_build_object('review_id',v_review_id,'stage',p_stage,'decision',p_decision));

 v_response:=jsonb_build_object('ok',true,'reviewId',v_review_id,'pairId',p_pair_id,'stage',p_stage,'decision',p_decision);
 insert into idempotency_records(key,operation,response) values(p_idempotency_key,'PAIR_REVIEW',v_response)
 on conflict(key) do nothing;
 return v_response;
end $function$;

-- Participant-facing transitions must be scoped to a current active member,
-- live readiness, the actual run/attempt, and a configured device destination.
create or replace function public.participant_transition_work_provider_run(
 p_participant_id uuid,p_pair_id uuid,p_run_id uuid,p_action text,p_attempt_number integer,p_device text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_pair pairs%rowtype; v_run work_provider_runs%rowtype; v_access campaign_access%rowtype;
 v_to_state text; v_key text; v_response jsonb; v_destination text;
begin
 if p_action is null or p_action not in('START','SUBMIT') then raise exception 'invalid_work_action'; end if;
 select * into v_pair from pairs where id=p_pair_id for update;
 if not found then raise exception 'pair_not_found'; end if;
 if not exists(select 1 from pair_members pm join campaign_enrollments e on e.id=pm.enrollment_id
  join participants p on p.id=e.participant_id where pm.pair_id=p_pair_id and pm.active=true
  and e.participant_id=p_participant_id and e.campaign_id=v_pair.campaign_id
  and e.campaign_version_id=v_pair.campaign_version_id and e.state='QUALIFIED' and p.status='ACTIVE')
 then raise exception 'work_member_forbidden'; end if;
 select * into v_run from work_provider_runs where id=p_run_id and pair_id=p_pair_id for update;
 if not found then raise exception 'work_run_not_found'; end if;
 if p_attempt_number is distinct from v_run.attempt_number then raise exception 'stale_work_attempt'; end if;
 v_to_state:=case when p_action='START' then 'IN_PROGRESS' else 'SUBMITTED' end;
 v_key:='work:participant:'||v_run.id||':'||v_run.attempt_number||':'||v_to_state;
 select response into v_response from idempotency_records where key=v_key and operation='WORK_PROVIDER_TRANSITION';
 -- A submitted retry is a readback of the same attempt, not a second event.
 if found and p_action='SUBMIT' then return v_response; end if;
 perform public.assert_work_readiness(p_pair_id);
 if not exists(select 1 from campaign_provider_bindings b join provider_integrations pi on pi.id=b.provider_id
  where b.campaign_version_id=v_pair.campaign_version_id and b.provider_id=v_run.provider_id
  and b.purpose='WORK' and b.active=true and pi.status='ACTIVE') then raise exception 'work_provider_not_bound'; end if;
 if p_action='START' then
  if v_pair.state<>'RECORDING' and not subsystem_is_enabled('WORK') then raise exception 'work_paused'; end if;
  if v_pair.state not in('READY','RECORDING','REWORK_REQUIRED') or v_run.state not in('READY','LAUNCHING','IN_PROGRESS','REWORK_REQUIRED')
   then raise exception 'pair_not_ready_for_work'; end if;
  select * into v_access from campaign_access where campaign_id=v_pair.campaign_id;
  v_destination:=case p_device
   when 'ios' then coalesce(nullif(v_access.ios_launch_url,''),nullif(v_access.launch_url,''))
   when 'android' then coalesce(nullif(v_access.android_launch_url,''),nullif(v_access.launch_url,''))
   when 'desktop' then nullif(v_access.launch_url,'') else null end;
  if coalesce(v_destination,'') !~ '^https://[^[:space:]]+$' then raise exception 'provider_launch_destination_missing'; end if;
 elsif v_pair.state<>'RECORDING' or v_run.state<>'IN_PROGRESS' or v_run.started_at is null
  then raise exception 'work_not_started'; end if;
 if v_response is not null then return v_response; end if;
 return public.transition_work_provider_run(v_run.id,v_to_state,null,
  jsonb_build_object('reported_by','participant','participant_id',p_participant_id),null,v_key);
end $$;
revoke all on function public.participant_transition_work_provider_run(uuid,uuid,uuid,text,integer,text) from public,anon,authenticated;
grant execute on function public.participant_transition_work_provider_run(uuid,uuid,uuid,text,integer,text) to service_role;
