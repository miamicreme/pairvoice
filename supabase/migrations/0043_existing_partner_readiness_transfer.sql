-- Preserve participant-specific readiness when two existing accounts link.
CREATE OR REPLACE FUNCTION public.respond_existing_partner_request(p_request_id uuid, p_target_participant_id uuid, p_accept boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_req campaign_partner_requests%rowtype; v_requester_pair pairs%rowtype; v_target_pair pairs%rowtype;
 v_target_enrollment uuid; v_existing_role_b uuid;
begin
 select * into v_req from campaign_partner_requests where id=p_request_id for update;
 if not found then raise exception 'partner_request_not_found'; end if;
 if v_req.target_participant_id<>p_target_participant_id then raise exception 'partner_request_forbidden'; end if;
 if v_req.status<>'PENDING' then
  return jsonb_build_object('ok',true,'status',v_req.status,'pairId',v_req.connected_pair_id);
 end if;

 if not p_accept then
  update campaign_partner_requests set status='DECLINED',responded_at=now() where id=p_request_id;
  return jsonb_build_object('ok',true,'status','DECLINED');
 end if;
 if not subsystem_is_enabled('MATCHING') then raise exception 'matching_paused'; end if;

 select * into v_requester_pair from pairs where id=v_req.requester_pair_id for update;
 select * into v_target_pair from pairs where id=v_req.target_pair_id for update;
 if v_requester_pair.state<>'PARTNER_PENDING' then raise exception 'requester_pair_no_longer_available'; end if;
 if v_target_pair.state<>'PARTNER_PENDING' then raise exception 'target_pair_no_longer_available'; end if;

 if participant_pending_pair_for_campaign(v_req.requester_participant_id,v_req.campaign_id)<>v_requester_pair.id
  then raise exception 'requester_membership_changed'; end if;
 if participant_pending_pair_for_campaign(v_req.target_participant_id,v_req.campaign_id)<>v_target_pair.id
  then raise exception 'target_membership_changed'; end if;

 select e.id into v_target_enrollment
 from campaign_enrollments e
 where e.participant_id=v_req.target_participant_id and e.campaign_id=v_req.campaign_id and e.state='QUALIFIED';
 if not found then raise exception 'target_enrollment_missing'; end if;

 select id into v_existing_role_b from pair_members where pair_id=v_requester_pair.id and role='B' and active=true;
 if found then raise exception 'requester_pair_already_has_partner'; end if;

 update pair_members set active=false,removed_at=now()
 where pair_id=v_target_pair.id and enrollment_id=v_target_enrollment and active=true;

 update pairs set state='CANCELLED' where id=v_target_pair.id;
 insert into pair_members(pair_id,enrollment_id,role,share_basis_points)
 values(v_requester_pair.id,v_target_enrollment,'B',5000);
 update pairs set state='PAIRED',paired_at=now() where id=v_requester_pair.id;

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
