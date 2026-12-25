-- Align the shared evaluator with the state machine. Demotion is fail-closed.
create or replace function public.pair_transition_allowed(p_from pair_state,p_to pair_state) returns boolean language sql immutable set search_path=public as $$
select case p_from
 when 'PARTNER_PENDING' then p_to in('PAIRED','CANCELLED','ON_HOLD')
 when 'PAIRED' then p_to in('READINESS_PENDING','CANCELLED','ON_HOLD')
 when 'READINESS_PENDING' then p_to in('READY','CANCELLED','ON_HOLD')
 when 'READY' then p_to in('READINESS_PENDING','RECORDING','CANCELLED','ON_HOLD')
 when 'RECORDING' then p_to in('SUBMITTED','REWORK_REQUIRED','CANCELLED','ON_HOLD')
 when 'SUBMITTED' then p_to in('INTERNAL_QA','ON_HOLD')
 when 'INTERNAL_QA' then p_to in('CLIENT_QA','REWORK_REQUIRED','REJECTED','ON_HOLD')
 when 'CLIENT_QA' then p_to in('APPROVED','REWORK_REQUIRED','REJECTED','ON_HOLD')
 when 'REWORK_REQUIRED' then p_to in('RECORDING','SUBMITTED','CANCELLED','ON_HOLD')
 when 'APPROVED' then p_to in('PAYABLE','ON_HOLD')
 when 'PAYABLE' then p_to in('PAID','PAYMENT_FAILED','ON_HOLD')
 when 'PAYMENT_FAILED' then p_to in('PAYABLE','PAID','ON_HOLD')
 when 'ON_HOLD' then p_to in('PARTNER_PENDING','PAIRED','READINESS_PENDING','READY','RECORDING','SUBMITTED','INTERNAL_QA','CLIENT_QA','REWORK_REQUIRED','APPROVED','PAYABLE','CANCELLED')
 else false end $$;

create or replace function public.evaluate_pair_readiness(p_pair_id uuid,p_actor_label text default 'SYSTEM')
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_pair pairs%rowtype; v_missing text[]; v_ready boolean;
begin
 select * into v_pair from pairs where id=p_pair_id for update;
 if not found then raise exception 'pair_not_found'; end if;
 if v_pair.state not in('PAIRED','READINESS_PENDING','READY') then raise exception 'pair_not_in_readiness'; end if;
 select array_agg(req.gate_key order by req.gate_key) into v_missing from
 (values('PARTNER_ACCEPTED'),('ELIGIBILITY_A'),('ELIGIBILITY_B'),('SAMPLE_A'),('SAMPLE_B'),('CONSENT_A'),('CONSENT_B'),('PARTICIPATION_HISTORY'),('CAPACITY'),('CREDENTIAL')) req(gate_key)
 where not exists(select 1 from pair_readiness_gates g where g.pair_id=p_pair_id and g.gate_key=req.gate_key and g.status in('PASSED','WAIVED'));
 v_ready:=coalesce(array_length(v_missing,1),0)=0;
 -- PAIRED -> READY is not a permitted direct transition. Preserve the
 -- state machine and let the existing READY trigger enforce all ten gates.
 if v_pair.state='PAIRED' then
  update pairs set state='READINESS_PENDING' where id=p_pair_id;
  if v_ready then update pairs set state='READY' where id=p_pair_id; end if;
 elsif v_ready and v_pair.state='READINESS_PENDING' then
  update pairs set state='READY' where id=p_pair_id;
 elsif not v_ready and v_pair.state='READY' then
  update pairs set state='READINESS_PENDING' where id=p_pair_id;
 end if;
 insert into activity_events(actor_type,action,entity_type,entity_id,campaign_id,pair_id,metadata)
 values('SYSTEM','PAIR_READINESS_EVALUATED','PAIR',p_pair_id,v_pair.campaign_id,p_pair_id,jsonb_build_object('ready',v_ready,'missing',coalesce(to_jsonb(v_missing),'[]'::jsonb)));
 return jsonb_build_object('ready',v_ready,'missing',coalesce(to_jsonb(v_missing),'[]'::jsonb));
end $$;

-- Existing-partner linking: campaign-scoped serialization and fail-closed readiness.
-- Both partner paths still use evaluate_pair_readiness; no gate is bypassed.

create or replace function request_existing_partner(
 p_requester_id uuid,p_target_public_code text,p_campaign_slug text
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_campaign campaigns%rowtype; v_version campaign_versions%rowtype; v_target participants%rowtype;
 v_requester_pair uuid; v_target_pair uuid; v_request uuid;
begin
 if not subsystem_is_enabled('MATCHING') then raise exception 'matching_paused'; end if;
 select * into v_campaign from campaigns where slug=p_campaign_slug and active=true;
 if not found then raise exception 'campaign_unavailable'; end if;
 -- Serialize requests and responses in this campaign before taking pair/row locks.
 perform pg_advisory_xact_lock(hashtextextended('pairvoice:existing-partner:'||v_campaign.id::text,0));
 if not exists(select 1 from campaigns where id=v_campaign.id and active=true)
  then raise exception 'campaign_unavailable'; end if;
 select * into v_version from campaign_versions where campaign_id=v_campaign.id and status='PUBLISHED';
 if not found then raise exception 'campaign_not_published'; end if;
 select * into v_target from participants where public_code=upper(trim(p_target_public_code)) and status='ACTIVE';
 if not found then raise exception 'partner_code_not_found'; end if;
 if p_requester_id is null then raise exception 'requester_not_qualified_for_campaign'; end if;
 if v_target.id=p_requester_id then raise exception 'participant_cannot_pair_with_self'; end if;
 if not exists(select 1 from participants where id=p_requester_id and status='ACTIVE')
  then raise exception 'requester_not_qualified_for_campaign'; end if;

 if not exists(select 1 from campaign_enrollments where participant_id=p_requester_id and campaign_id=v_campaign.id and campaign_version_id=v_version.id and state='QUALIFIED')
  then raise exception 'requester_not_qualified_for_campaign'; end if;
 if not exists(select 1 from campaign_enrollments where participant_id=v_target.id and campaign_id=v_campaign.id and campaign_version_id=v_version.id and state='QUALIFIED')
  then raise exception 'target_not_qualified_for_campaign'; end if;

 v_requester_pair:=participant_pending_pair_for_campaign(p_requester_id,v_campaign.id);
 v_target_pair:=participant_pending_pair_for_campaign(v_target.id,v_campaign.id);
 if v_requester_pair is null then raise exception 'requester_not_available_for_linking'; end if;
 if v_target_pair is null then raise exception 'target_not_available_for_linking'; end if;
 if v_requester_pair=v_target_pair then raise exception 'participants_already_share_pair'; end if;
 -- Lock both parent rows in a stable order; ordinary invite acceptance locks the
 -- same parent rows. Revalidate after any wait.
 perform 1 from pairs where id in(v_requester_pair,v_target_pair) order by id for update;
 if not exists(select 1 from pairs where id=v_requester_pair and campaign_id=v_campaign.id and campaign_version_id=v_version.id and state='PARTNER_PENDING')
    or participant_pending_pair_for_campaign(p_requester_id,v_campaign.id) is distinct from v_requester_pair
  then raise exception 'requester_not_available_for_linking'; end if;
 if not exists(select 1 from pairs where id=v_target_pair and campaign_id=v_campaign.id and campaign_version_id=v_version.id and state='PARTNER_PENDING')
    or participant_pending_pair_for_campaign(v_target.id,v_campaign.id) is distinct from v_target_pair
  then raise exception 'target_not_available_for_linking'; end if;

 select id into v_request from campaign_partner_requests
 where campaign_id=v_campaign.id and requester_participant_id=p_requester_id
   and target_participant_id=v_target.id and status='PENDING'
   and requester_pair_id=v_requester_pair and target_pair_id=v_target_pair
   and campaign_version_id=v_version.id;
 if found then return v_request; end if;
 -- A pending request for replaced membership is no longer actionable.
 update campaign_partner_requests set status='CANCELLED',responded_at=now()
 where campaign_id=v_campaign.id and requester_participant_id=p_requester_id
   and target_participant_id=v_target.id and status='PENDING';

 insert into campaign_partner_requests(
  campaign_id,campaign_version_id,requester_participant_id,target_participant_id,
  requester_pair_id,target_pair_id
 ) values(
  v_campaign.id,v_version.id,p_requester_id,v_target.id,v_requester_pair,v_target_pair
 ) returning id into v_request;

 insert into activity_events(actor_type,actor_participant_id,action,entity_type,entity_id,campaign_id,metadata)
 values('PARTICIPANT',p_requester_id,'EXISTING_PARTNER_REQUESTED','PARTNER_REQUEST',v_request,v_campaign.id,
  jsonb_build_object('target_participant_id',v_target.id));
 return v_request;
end $$;
revoke all on function request_existing_partner(uuid,text,text) from public,anon,authenticated;
grant execute on function request_existing_partner(uuid,text,text) to service_role;

-- Serialize existing-partner mutations, fail closed on stale membership, and preserve readiness evidence.
CREATE OR REPLACE FUNCTION public.respond_existing_partner_request(p_request_id uuid, p_target_participant_id uuid, p_accept boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_req campaign_partner_requests%rowtype; v_requester_pair pairs%rowtype; v_target_pair pairs%rowtype;
 v_target_enrollment uuid; v_requester_enrollment uuid; v_target_member uuid; v_campaign_id uuid;
begin
 -- Do not lock a request before acquiring the campaign lock: accepting one
 -- request may cancel another request in the same campaign.
 select campaign_id into v_campaign_id from campaign_partner_requests where id=p_request_id;
 if not found then raise exception 'partner_request_not_found'; end if;
 perform pg_advisory_xact_lock(hashtextextended('pairvoice:existing-partner:'||v_campaign_id::text,0));
 select * into v_req from campaign_partner_requests where id=p_request_id for update;
 if not found then raise exception 'partner_request_not_found'; end if;
 if v_req.target_participant_id is distinct from p_target_participant_id then raise exception 'partner_request_forbidden'; end if;
 if p_accept is null then raise exception 'partner_response_required'; end if;
 if v_req.status<>'PENDING' then
  return jsonb_build_object('ok',true,'status',v_req.status,'pairId',v_req.connected_pair_id);
 end if;

 if not p_accept then
  update campaign_partner_requests set status='DECLINED',responded_at=now() where id=p_request_id;
  return jsonb_build_object('ok',true,'status','DECLINED');
 end if;
 if not subsystem_is_enabled('MATCHING') then raise exception 'matching_paused'; end if;

 -- Reject null, stale or cross-version request pointers before changing membership.
 if v_req.requester_pair_id is null or v_req.target_pair_id is null
    or v_req.requester_pair_id=v_req.target_pair_id then raise exception 'partner_request_pair_invalid'; end if;
 perform 1 from pairs where id in(v_req.requester_pair_id,v_req.target_pair_id) order by id for update;
 select * into v_requester_pair from pairs where id=v_req.requester_pair_id;
 if not found or v_requester_pair.state<>'PARTNER_PENDING' then raise exception 'requester_pair_no_longer_available'; end if;
 select * into v_target_pair from pairs where id=v_req.target_pair_id;
 if not found or v_target_pair.state<>'PARTNER_PENDING' then raise exception 'target_pair_no_longer_available'; end if;
 if v_requester_pair.campaign_id is distinct from v_req.campaign_id
    or v_target_pair.campaign_id is distinct from v_req.campaign_id
    or v_requester_pair.campaign_version_id is distinct from v_req.campaign_version_id
    or v_target_pair.campaign_version_id is distinct from v_req.campaign_version_id
    or not exists(select 1 from campaigns c join campaign_versions v on v.campaign_id=c.id
      where c.id=v_req.campaign_id and c.active=true and v.id=v_req.campaign_version_id and v.status='PUBLISHED')
  then raise exception 'partner_request_campaign_version_mismatch'; end if;

 if participant_pending_pair_for_campaign(v_req.requester_participant_id,v_req.campaign_id) is distinct from v_requester_pair.id
  then raise exception 'requester_membership_changed'; end if;
 if participant_pending_pair_for_campaign(v_req.target_participant_id,v_req.campaign_id) is distinct from v_target_pair.id
  then raise exception 'target_membership_changed'; end if;

 -- Recheck qualified membership for both participants, not just the target.
 select e.id into v_requester_enrollment
 from pair_members pm join campaign_enrollments e on e.id=pm.enrollment_id
 join participants p on p.id=e.participant_id
 where pm.pair_id=v_requester_pair.id and pm.role='A' and pm.active=true
  and e.participant_id=v_req.requester_participant_id and e.campaign_id=v_req.campaign_id
  and e.campaign_version_id=v_req.campaign_version_id and e.state='QUALIFIED' and p.status='ACTIVE'
 for update of pm,e;
 if not found then raise exception 'requester_enrollment_missing'; end if;

 select e.id,pm.id into v_target_enrollment,v_target_member
 from pair_members pm join campaign_enrollments e on e.id=pm.enrollment_id
 join participants p on p.id=e.participant_id
 where pm.pair_id=v_target_pair.id and pm.role='A' and pm.active=true
  and e.participant_id=v_req.target_participant_id and e.campaign_id=v_req.campaign_id
  and e.campaign_version_id=v_req.campaign_version_id and e.state='QUALIFIED' and p.status='ACTIVE'
 for update of pm,e;
 if not found then raise exception 'target_enrollment_missing'; end if;

 if (select count(*) from pair_members where pair_id=v_requester_pair.id and active=true)<>1
  then raise exception 'requester_pair_already_has_partner'; end if;
 if (select count(*) from pair_members where pair_id=v_target_pair.id and active=true)<>1
  then raise exception 'target_pair_already_has_partner'; end if;

 update pair_members set active=false,removed_at=now()
 where id=v_target_member and active=true;
 if not found then raise exception 'target_membership_changed'; end if;

 update pairs set state='CANCELLED' where id=v_target_pair.id;
 insert into pair_members(pair_id,enrollment_id,role,share_basis_points)
 values(v_requester_pair.id,v_target_enrollment,'B',5000);
 update pairs set state='PAIRED',paired_at=now() where id=v_requester_pair.id;

 -- The canonical pair may not reuse evidence about a different B member.
 -- Retain old evidence for audit but require a fresh check unless the current
 -- target's own passed gate is transferred below.
 update pair_readiness_gates set status='PENDING',checked_at=null,
  evidence=jsonb_build_object('previous_evidence',evidence,'previous_status',status,'source','existing_partner_recheck','request_id',p_request_id)
 where pair_id=v_requester_pair.id and gate_key in('ELIGIBILITY_B','CONSENT_B','SAMPLE_B');
 -- Carry participant-specific passed gates from the superseded pair, not
 -- pair-level capacity, credential or participation history evidence.
 insert into pair_readiness_gates(pair_id,gate_key,status,evidence,checked_at)
 select v_requester_pair.id,
   case g.gate_key when 'ELIGIBILITY_A' then 'ELIGIBILITY_B' when 'CONSENT_A' then 'CONSENT_B' when 'SAMPLE_A' then 'SAMPLE_B' end,
   g.status,g.evidence||jsonb_build_object('source_pair_id',v_target_pair.id,'source','existing_partner_transfer'),g.checked_at
 from pair_readiness_gates g
 where g.pair_id=v_target_pair.id and g.gate_key in('ELIGIBILITY_A','CONSENT_A','SAMPLE_A') and g.status='PASSED'
 on conflict(pair_id,gate_key) do update set status=excluded.status,evidence=excluded.evidence,checked_at=excluded.checked_at,updated_at=now();
 insert into pair_readiness_gates(pair_id,gate_key,status,evidence,checked_at)
 values(v_requester_pair.id,'PARTNER_ACCEPTED','PASSED',jsonb_build_object('request_id',p_request_id,'accepted_by',p_target_participant_id,'source','existing_partner_request'),now())
 on conflict(pair_id,gate_key) do update set status=excluded.status,evidence=excluded.evidence,checked_at=excluded.checked_at,updated_at=now();
 perform evaluate_pair_readiness(v_requester_pair.id,'EXISTING_PARTNER_CONNECTED');


 update campaign_partner_requests
 set status='ACCEPTED',responded_at=now(),connected_pair_id=v_requester_pair.id
 where id=p_request_id;

 update campaign_partner_requests
 set status='CANCELLED',responded_at=now()
 where campaign_id=v_req.campaign_id and status='PENDING' and id<>p_request_id
   and (requester_participant_id in(v_req.requester_participant_id,v_req.target_participant_id)
     or target_participant_id in(v_req.requester_participant_id,v_req.target_participant_id));

 perform record_business_funnel_event(
  'partner_invite_accepted',v_req.campaign_id,v_requester_pair.id,v_req.target_participant_id,
  'existing-partner-request:'||p_request_id,
  jsonb_build_object('source','existing_user','request_id',p_request_id)
 );

 insert into activity_events(actor_type,actor_participant_id,action,entity_type,entity_id,campaign_id,pair_id,metadata)
 values('PARTICIPANT',p_target_participant_id,'EXISTING_PARTNER_CONNECTED','PAIR',v_requester_pair.id,
  v_req.campaign_id,v_requester_pair.id,jsonb_build_object('request_id',p_request_id,'superseded_pair_id',v_target_pair.id));

 return jsonb_build_object('ok',true,'status','ACCEPTED','pairId',v_requester_pair.id,'supersededPairId',v_target_pair.id);
end $function$
;
revoke all on function public.respond_existing_partner_request(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.respond_existing_partner_request(uuid,uuid,boolean) to service_role;

