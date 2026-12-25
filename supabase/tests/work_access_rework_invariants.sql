\set ON_ERROR_STOP on
begin;
do $$
declare market text; lang text; c uuid; v uuid; a uuid; b uuid; outsider uuid; ea uuid; eb uuid; p uuid;
 provider uuid; access jsonb; run_id uuid; r jsonb; r2 jsonb; key text; v_slug text; g text;
begin
 foreach market in array array['US','ES'] loop
  lang:=case when market='US' then 'en' else 'es' end;
  key:='revenue-work-fixture-'||lower(market); v_slug:=key;
  insert into campaigns(slug,name,active,provider) values(v_slug,'Revenue work fixture',true,'QA_MOCK') returning id into c;
  insert into campaign_versions(campaign_id,version,status,market_code,country_code,language_code,sessions_required,target_seconds_min,target_seconds_max,hard_seconds_min,hard_seconds_max,pair_compensation_cents,currency)
  values(c,1,'PUBLISHED',market,market,lang,1,60,120,30,180,case when market='US' then 6000 else 5000 end,'USD') returning id into v;
  insert into participants(first_name,email,country_code,primary_language_code) values('A',key||'-a@example.test',market,lang) returning id into a;
  insert into participants(first_name,email,country_code,primary_language_code) values('B',key||'-b@example.test',market,lang) returning id into b;
  insert into participants(first_name,email,country_code,primary_language_code) values('Other',key||'-other@example.test',market,lang) returning id into outsider;
  insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(c,v,a,'QUALIFIED') returning id into ea;
  insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(c,v,b,'QUALIFIED') returning id into eb;
  insert into pairs(campaign_id,campaign_version_id,state) values(c,v,'READINESS_PENDING') returning id into p;
  insert into pair_members(pair_id,enrollment_id,role,share_basis_points) values(p,ea,'A',5000),(p,eb,'B',5000);
  foreach g in array array['PARTNER_ACCEPTED','ELIGIBILITY_A','ELIGIBILITY_B','SAMPLE_A','SAMPLE_B','CONSENT_A','CONSENT_B','PARTICIPATION_HISTORY','CAPACITY','CREDENTIAL'] loop
   insert into pair_readiness_gates(pair_id,gate_key,status,evidence,checked_at) values(p,g,'PASSED','{"test":true}',now());
  end loop;
  update pairs set state='READY' where id=p;
  insert into provider_integrations(provider_key,provider_type,display_name,mode,status) values(key,'WORK','QA mock','MANUAL','ACTIVE') returning id into provider;
  insert into campaign_provider_bindings(campaign_id,campaign_version_id,provider_id,purpose,active,settings) values(c,v,provider,'WORK',true,'{}');
  insert into campaign_access(campaign_id,provider,reveal_state) values(c,'QA_MOCK','READY');

  begin
   perform prepare_pair_work_access(p,key||':prepare');
   raise exception 'missing_destination_allowed';
  exception when others then
   if sqlerrm<>'provider_launch_destination_missing' then raise; end if;
  end;
  if exists(select 1 from work_provider_runs where pair_id=p) then raise exception 'blocked_prepare_created_run'; end if;
  update campaign_access set launch_url='https://example.test/mock' where campaign_id=c;
  access:=prepare_pair_work_access(p,key||':prepare');
  run_id:=(access->>'runId')::uuid;
  if access->>'runState'<>'READY' or (access->>'attemptNumber')::integer<>1 then raise exception 'first_attempt_not_ready'; end if;
  begin
   perform participant_transition_work_provider_run(outsider,p,run_id,'START',1,'desktop');
   raise exception 'outsider_allowed';
  exception when others then
   if sqlerrm<>'work_member_forbidden' then raise; end if;
  end;
  begin
   perform participant_transition_work_provider_run(a,p,run_id,'SUBMIT',1,'desktop');
   raise exception 'unstarted_submit_allowed';
  exception when others then
   if sqlerrm<>'work_not_started' then raise; end if;
  end;
  begin
   update campaign_access set launch_url=null where campaign_id=c;
   perform participant_transition_work_provider_run(a,p,run_id,'START',1,'desktop');
   raise exception 'missing_destination_start_allowed';
  exception when others then
   if sqlerrm<>'provider_launch_destination_missing' then raise; end if;
  end;
  begin
   update pair_readiness_gates set status='BLOCKED' where pair_id=p and gate_key='CONSENT_B';
   perform participant_transition_work_provider_run(a,p,run_id,'START',1,'desktop');
   raise exception 'revoked_consent_start_allowed';
  exception when others then
   if sqlerrm<>'readiness_gates_incomplete' then raise; end if;
  end;

  r:=participant_transition_work_provider_run(a,p,run_id,'START',1,'desktop');
  r2:=participant_transition_work_provider_run(b,p,run_id,'START',1,'desktop');
  if r<>r2 or (select state from pairs where id=p)<>'RECORDING' then raise exception 'start_not_idempotent'; end if;
  access:=prepare_pair_work_access(p,key||':prepare');
  if access->>'runState'<>'IN_PROGRESS' or (access->>'runId')::uuid<>run_id then raise exception 'recording_resume_failed'; end if;
  r:=participant_transition_work_provider_run(a,p,run_id,'SUBMIT',1,'desktop');
  r2:=participant_transition_work_provider_run(b,p,run_id,'SUBMIT',1,'desktop');
  if r<>r2 or (select state from pairs where id=p)<>'SUBMITTED' then raise exception 'submit_not_idempotent'; end if;
  r:=record_pair_review(p,'INTERNAL','REWORK_REQUIRED','test rework',null,null,'TEST',key||':review1');
  r2:=record_pair_review(p,'INTERNAL','REWORK_REQUIRED','test rework',null,null,'TEST',key||':review1');
  if r<>r2 or (select state from pairs where id=p)<>'REWORK_REQUIRED' then raise exception 'rework_review_failed'; end if;
  access:=prepare_pair_work_access(p,key||':prepare');
  if access->>'runState'<>'REWORK_REQUIRED' or (access->>'attemptNumber')::integer<>2 or (access->>'runId')::uuid<>run_id then raise exception 'rework_access_failed'; end if;
  if (select jsonb_array_length(result_metadata->'attempt_history') from work_provider_runs where id=run_id)<>1
    then raise exception 'work_attempt_history_lost'; end if;
  begin
   perform participant_transition_work_provider_run(a,p,run_id,'SUBMIT',1,'desktop');
   raise exception 'stale_attempt_replayed';
  exception when others then
   if sqlerrm<>'stale_work_attempt' then raise; end if;
  end;
  begin
   perform participant_transition_work_provider_run(a,p,run_id,'SUBMIT',2,'desktop');
   raise exception 'rework_unstarted_submit_allowed';
  exception when others then
   if sqlerrm<>'work_not_started' then raise; end if;
  end;
  r:=participant_transition_work_provider_run(b,p,run_id,'START',2,'desktop');
  r:=participant_transition_work_provider_run(a,p,run_id,'SUBMIT',2,'desktop');
  if (select state from pairs where id=p)<>'SUBMITTED' then raise exception 'resubmission_failed'; end if;
  if market='US' then
   r:=record_pair_review(p,'INTERNAL','APPROVED','test internal',null,null,'TEST',key||':review2');
   r:=record_pair_review(p,'CLIENT','APPROVED','test client',null,null,'TEST',key||':review3');
   if (select state from pairs where id=p)<>'PAYABLE' or (select state from work_provider_runs where id=run_id)<>'COMPLETED'
    then raise exception 'approved_work_not_completed'; end if;
   if (select count(*) from ledger_entries where pair_id=p and entry_type='CAMPAIGN_EARNING')<>2 then raise exception 'approved_credit_count_wrong'; end if;
  else
   r:=record_pair_review(p,'INTERNAL','REJECTED','test reject',null,null,'TEST',key||':review2');
   if (select state from pairs where id=p)<>'REJECTED' or (select state from work_provider_runs where id=run_id)<>'CANCELLED'
    then raise exception 'rejected_work_not_cancelled'; end if;
   if exists(select 1 from ledger_entries where pair_id=p and entry_type='CAMPAIGN_EARNING') then raise exception 'rejected_work_credited'; end if;
  end if;
  if (select count(*) from work_provider_runs where pair_id=p)<>1 then raise exception 'duplicate_work_run'; end if;
 end loop;
end $$;
rollback;
select 'work access, resume, review rework, submit, approval and rejection invariants passed' result;
