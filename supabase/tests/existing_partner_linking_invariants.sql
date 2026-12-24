\set ON_ERROR_STOP on
begin;
do $$
declare c uuid; v uuid; a uuid; b uuid; ea uuid; eb uuid; pa uuid; pb uuid; req uuid; reverse_req uuid; result jsonb;
begin
 insert into campaigns(slug,name,active) values('existing-link-test','Existing Link Test',true) returning id into c;
 insert into campaign_versions(campaign_id,version,status,market_code,country_code,language_code,sessions_required,target_seconds_min,target_seconds_max,hard_seconds_min,hard_seconds_max,pair_compensation_cents,currency)
 values(c,1,'PUBLISHED','US','US','en',1,60,120,30,180,6000,'USD') returning id into v;
 insert into participants(first_name,email,country_code,primary_language_code) values('A','existing-a@example.test','US','en') returning id into a;
 insert into participants(first_name,email,country_code,primary_language_code) values('B','existing-b@example.test','US','en') returning id into b;
 insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(c,v,a,'QUALIFIED') returning id into ea;
 insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(c,v,b,'QUALIFIED') returning id into eb;
 insert into pairs(campaign_id,campaign_version_id,state) values(c,v,'PARTNER_PENDING') returning id into pa;
 insert into pair_members(pair_id,enrollment_id,role) values(pa,ea,'A');
 insert into pairs(campaign_id,campaign_version_id,state) values(c,v,'PARTNER_PENDING') returning id into pb;
 insert into pair_members(pair_id,enrollment_id,role) values(pb,eb,'A');

 req:=request_existing_partner(a,(select public_code from participants where id=b),'existing-link-test');
 if req<>request_existing_partner(a,(select public_code from participants where id=b),'existing-link-test') then raise exception 'request_not_idempotent'; end if;

 -- Competing requests, null responses and stale membership must not link a pair.
 reverse_req:=request_existing_partner(b,(select public_code from participants where id=a),'existing-link-test');
 begin
  perform respond_existing_partner_request(req,null,true);
  raise exception 'null_actor_accepted';
 exception when others then
  if sqlerrm<>'partner_request_forbidden' then raise; end if;
 end;
 begin
  perform respond_existing_partner_request(req,b,null);
  raise exception 'null_response_accepted';
 exception when others then
  if sqlerrm<>'partner_response_required' then raise; end if;
 end;
 begin
  update pair_members set active=false,removed_at=now() where pair_id=pb and active=true;
  perform respond_existing_partner_request(req,b,true);
  raise exception 'stale_membership_accepted';
 exception when others then
  if sqlerrm<>'target_membership_changed' then raise; end if;
 end;
 begin
  update campaign_enrollments set state='APPLIED' where id=ea;
  perform respond_existing_partner_request(req,b,true);
  raise exception 'unqualified_requester_accepted';
 exception when others then
  if sqlerrm<>'requester_enrollment_missing' then raise; end if;
 end;
 begin
  update campaign_partner_requests set target_pair_id=null where id=req;
  perform respond_existing_partner_request(req,b,true);
  raise exception 'null_pair_accepted';
 exception when others then
  if sqlerrm<>'partner_request_pair_invalid' then raise; end if;
 end;

 result:=respond_existing_partner_request(req,b,true);
 if result->>'status'<>'ACCEPTED' then raise exception 'request_not_accepted'; end if;
 if (result->>'pairId')::uuid<>pa then raise exception 'wrong_canonical_pair'; end if;
 -- PAIRED is transient: both invitation paths evaluate readiness immediately.
 -- This fixture has only the partner-acceptance gate, so READY is forbidden.
 if (select state from pairs where id=pa)<>'READINESS_PENDING' then raise exception 'canonical_pair_not_readiness_pending'; end if;
 if not exists(select 1 from pair_readiness_gates where pair_id=pa and gate_key='PARTNER_ACCEPTED' and status='PASSED')
  then raise exception 'partner_acceptance_gate_missing'; end if;
 if (select count(*) from pair_readiness_gates where pair_id=pa and status in('PASSED','WAIVED'))<>1
  then raise exception 'unexpected_readiness_evidence'; end if;
 if (select status from campaign_partner_requests where id=reverse_req)<>'CANCELLED'
  then raise exception 'overlapping_request_not_cancelled'; end if;
 begin
  update pairs set state='READY' where id=pa;
  raise exception 'missing_gates_bypassed';
 exception when others then
  if sqlerrm<>'readiness_gates_incomplete' then raise; end if;
 end;
 if (select state from pairs where id=pb)<>'CANCELLED' then raise exception 'superseded_pair_not_preserved_cancelled'; end if;
 if (select count(*) from pair_members where pair_id=pa and active=true)<>2 then raise exception 'canonical_pair_member_count_wrong'; end if;
 if exists(select 1 from pair_members where pair_id=pb and active=true) then raise exception 'superseded_pair_membership_still_active'; end if;
 if not exists(select 1 from campaign_enrollments where id=eb and participant_id=b and state='QUALIFIED') then raise exception 'target_enrollment_history_lost'; end if;
 if not exists(select 1 from business_funnel_events where pair_id=pa and event_name='partner_invite_accepted' and metadata->>'source'='existing_user') then raise exception 'existing_link_telemetry_missing'; end if;

 result:=respond_existing_partner_request(req,b,true);
 if result->>'status'<>'ACCEPTED' or (result->>'pairId')::uuid is distinct from pa
  then raise exception 'repeat_accept_not_idempotent'; end if;
 if (select count(*) from pair_members where pair_id=pa and active=true)<>2
  then raise exception 'repeat_accept_duplicate_membership'; end if;
 result:=respond_existing_partner_request(reverse_req,a,true);
 if result->>'status'<>'CANCELLED' then raise exception 'cancelled_request_reactivated'; end if;

 begin
  perform request_existing_partner(a,(select public_code from participants where id=a),'existing-link-test');
  raise exception 'self_pair_allowed';
 exception when others then
  if sqlerrm='self_pair_allowed' then raise; end if;
 end;
end $$;
-- Two fresh locales: transfer only the target's verified individual evidence;
-- do not transfer target-pair history, capacity or credential checks.
do $$
declare market text; lang text; c uuid; v uuid; a uuid; b uuid; ea uuid; eb uuid;
 pa uuid; pb uuid; req uuid; result jsonb; v_slug text; g text;
begin
 foreach market in array array['US','ES'] loop
  lang:=case when market='ES' then 'es' else 'en' end;
  v_slug:='existing-readiness-'||lower(market);
  insert into campaigns(slug,name,active) values(v_slug,'Partner Readiness Test',true) returning id into c;
  insert into campaign_versions(campaign_id,version,status,market_code,country_code,language_code,sessions_required,target_seconds_min,target_seconds_max,hard_seconds_min,hard_seconds_max,pair_compensation_cents,currency)
  values(c,1,'PUBLISHED',market,market,lang,1,60,120,30,180,6000,'USD') returning id into v;
  insert into participants(first_name,email,country_code,primary_language_code) values('A','existing-readiness-a-'||lower(market)||'@example.test',market,lang) returning id into a;
  insert into participants(first_name,email,country_code,primary_language_code) values('B','existing-readiness-b-'||lower(market)||'@example.test',market,lang) returning id into b;
  insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(c,v,a,'QUALIFIED') returning id into ea;
  insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(c,v,b,'QUALIFIED') returning id into eb;
  insert into pairs(campaign_id,campaign_version_id,state) values(c,v,'PARTNER_PENDING') returning id into pa;
  insert into pair_members(pair_id,enrollment_id,role) values(pa,ea,'A');
  insert into pairs(campaign_id,campaign_version_id,state) values(c,v,'PARTNER_PENDING') returning id into pb;
  insert into pair_members(pair_id,enrollment_id,role) values(pb,eb,'A');
  insert into pair_readiness_gates(pair_id,gate_key,status,evidence,checked_at) values
   (pa,'ELIGIBILITY_A','PASSED','{"fixture":"A"}',now()),
   (pa,'CONSENT_A','PASSED','{"fixture":"A"}',now()),
   (pa,'SAMPLE_A','PASSED','{"fixture":"A"}',now()),
   (pa,'SAMPLE_B','PASSED','{"fixture":"stale_B"}',now()),
   (pb,'ELIGIBILITY_A','PASSED','{"fixture":"B"}',now()),
   (pb,'CONSENT_A','PASSED','{"fixture":"B"}',now()),
   (pb,'SAMPLE_A','PENDING','{"fixture":"B"}',now()),
   (pb,'PARTICIPATION_HISTORY','PASSED','{"fixture":"old_pair"}',now()),
   (pb,'CAPACITY','PASSED','{"fixture":"old_pair"}',now()),
   (pb,'CREDENTIAL','PASSED','{"fixture":"old_pair"}',now());
  req:=request_existing_partner(a,(select public_code from participants where id=b),v_slug);
  result:=respond_existing_partner_request(req,b,true);
  if result->>'status'<>'ACCEPTED' then raise exception 'localized_link_not_accepted:%',market; end if;
  if (select state from pairs where id=pa)<>'READINESS_PENDING' then raise exception 'localized_link_skipped_readiness:%',market; end if;
  if (select count(*) from pair_readiness_gates where pair_id=pa and gate_key in('ELIGIBILITY_B','CONSENT_B') and status='PASSED' and evidence->>'fixture'='B' and evidence->>'source_pair_id'=pb::text)<>2
   then raise exception 'target_evidence_not_transferred:%',market; end if;
  if not exists(select 1 from pair_readiness_gates where pair_id=pa and gate_key='SAMPLE_B' and status='PENDING')
   then raise exception 'stale_target_sample_reused:%',market; end if;
  if exists(select 1 from pair_readiness_gates where pair_id=pa and gate_key in('PARTICIPATION_HISTORY','CAPACITY','CREDENTIAL') and status in('PASSED','WAIVED'))
   then raise exception 'superseded_pair_evidence_transferred:%',market; end if;
  -- Complete three of the four remaining checks; the final credential gate
  -- must still block readiness. Only an explicit fresh credential check unlocks.
  foreach g in array array['SAMPLE_B','PARTICIPATION_HISTORY','CAPACITY'] loop
   insert into pair_readiness_gates(pair_id,gate_key,status,evidence,checked_at)
    values(pa,g,'PASSED','{"fixture":"new_pair_verified"}',now())
    on conflict(pair_id,gate_key) do update set status=excluded.status,evidence=excluded.evidence,checked_at=excluded.checked_at;
  end loop;
  result:=evaluate_pair_readiness(pa,'TEST_INCOMPLETE');
  if (result->>'ready')::boolean is distinct from false or (select state from pairs where id=pa)<>'READINESS_PENDING'
     or not (result->'missing' ? 'CREDENTIAL') then raise exception 'credential_check_bypassed:%',market; end if;
  insert into pair_readiness_gates(pair_id,gate_key,status,evidence,checked_at) values(pa,'CREDENTIAL','PASSED','{"fixture":"new_pair_verified"}',now());
  result:=evaluate_pair_readiness(pa,'TEST_COMPLETE');
  if (result->>'ready')::boolean is distinct from true or (select state from pairs where id=pa)<>'READY'
   then raise exception 'complete_readiness_not_ready:%',market; end if;
  -- Revoked readiness must demote a formerly ready pair.
  update pair_readiness_gates set status='BLOCKED' where pair_id=pa and gate_key='CONSENT_B';
  result:=evaluate_pair_readiness(pa,'TEST_REVOKED_CONSENT');
  if (result->>'ready')::boolean is distinct from false or (select state from pairs where id=pa)<>'READINESS_PENDING'
   then raise exception 'revoked_consent_not_enforced:%',market; end if;
 end loop;
end $$;

-- Fully satisfied PAIRED states also use the two-step state machine.
do $$
declare c uuid; v uuid; p uuid; a uuid; b uuid; ea uuid; eb uuid; result jsonb; g text;
begin
 insert into campaigns(slug,name,active) values('paired-ready-transition-test','Paired Ready Transition Test',true) returning id into c;
 insert into campaign_versions(campaign_id,version,status,market_code,country_code,language_code,sessions_required,target_seconds_min,target_seconds_max,hard_seconds_min,hard_seconds_max,pair_compensation_cents,currency)
 values(c,1,'PUBLISHED','US','US','en',1,60,120,30,180,6000,'USD') returning id into v;
 insert into participants(first_name,email,country_code,primary_language_code) values('A','paired-ready-a@example.test','US','en') returning id into a;
 insert into participants(first_name,email,country_code,primary_language_code) values('B','paired-ready-b@example.test','US','en') returning id into b;
 insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(c,v,a,'QUALIFIED') returning id into ea;
 insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(c,v,b,'QUALIFIED') returning id into eb;
 insert into pairs(campaign_id,campaign_version_id,state) values(c,v,'PAIRED') returning id into p;
 insert into pair_members(pair_id,enrollment_id,role) values(p,ea,'A'),(p,eb,'B');
 foreach g in array array['PARTNER_ACCEPTED','ELIGIBILITY_A','ELIGIBILITY_B','SAMPLE_A','SAMPLE_B','CONSENT_A','CONSENT_B','PARTICIPATION_HISTORY','CAPACITY','CREDENTIAL'] loop
  insert into pair_readiness_gates(pair_id,gate_key,status,evidence,checked_at) values(p,g,'PASSED','{"fixture":"verified"}',now());
 end loop;
 result:=evaluate_pair_readiness(p,'TEST_PAIRED_COMPLETE');
 if (result->>'ready')::boolean is distinct from true or (select state from pairs where id=p)<>'READY'
  then raise exception 'fully_gated_paired_transition_failed'; end if;
end $$;

-- Standard invitation acceptance uses the same readiness state semantics.
do $$
declare c uuid; v uuid; a uuid; ea uuid; pa uuid; code text; result jsonb;
begin
 insert into campaigns(slug,name,active) values('invite-readiness-test','Invite Readiness Test',true) returning id into c;
 insert into campaign_versions(campaign_id,version,status,market_code,country_code,language_code,sessions_required,target_seconds_min,target_seconds_max,hard_seconds_min,hard_seconds_max,pair_compensation_cents,currency)
 values(c,1,'PUBLISHED','US','US','en',1,60,120,30,180,6000,'USD') returning id into v;
 insert into participants(first_name,email,country_code,primary_language_code) values('A','invite-readiness-a@example.test','US','en') returning id into a;
 insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(c,v,a,'QUALIFIED') returning id into ea;
 insert into pairs(campaign_id,campaign_version_id,state) values(c,v,'PARTNER_PENDING') returning id,invite_code into pa,code;
 insert into pair_members(pair_id,enrollment_id,role) values(pa,ea,'A');
 result:=join_pair_invite(code,'B','invite-readiness-b@example.test',null,'US','en',true,true);
 if (result->>'ok')::boolean is distinct from true or (select state from pairs where id=pa)<>'READINESS_PENDING'
  then raise exception 'standard_invite_readiness_inconsistent'; end if;
 if not exists(select 1 from pair_readiness_gates where pair_id=pa and gate_key='PARTNER_ACCEPTED' and status='PASSED')
  then raise exception 'standard_invite_acceptance_gate_missing'; end if;
 if (select count(*) from pair_members where pair_id=pa and active=true)<>2
  then raise exception 'standard_invite_member_count_wrong'; end if;
end $$;
rollback;
select 'existing partner linking and readiness invariants passed' result;
