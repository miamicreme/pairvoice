-- Guided FunCrowd workflow: private, participant-reported preparation and session records.
-- No provider integration, readiness override, client approval or financial mutation.
create table public.funcrowd_guidance_progress (
 pair_id uuid not null references public.pairs(id) on delete cascade,
 participant_id uuid not null references public.participants(id) on delete cascade,
 phase_key text not null,
 payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=24000),
 revision integer not null default 1 check (revision>0),
 updated_at timestamptz not null default now(),
 primary key(pair_id,participant_id,phase_key),
 check (phase_key='setup' or phase_key ~ '^[0-9a-f-]{36}:[1-9][0-9]*$')
);
alter table public.funcrowd_guidance_progress enable row level security;
revoke all on public.funcrowd_guidance_progress from public,anon,authenticated;
grant select,insert,update on public.funcrowd_guidance_progress to service_role;

create table public.funcrowd_rework_instructions (
 run_id uuid not null references public.work_provider_runs(id) on delete cascade,
 attempt_number integer not null check(attempt_number>1),
 review_id uuid not null unique references public.reviews(id) on delete cascade,
 topic_numbers integer[] not null check(cardinality(topic_numbers)>0),
 instructions text not null check(length(trim(instructions)) between 1 and 2000),
 created_at timestamptz not null default now(),
 primary key(run_id,attempt_number)
);
alter table public.funcrowd_rework_instructions enable row level security;
revoke all on public.funcrowd_rework_instructions from public,anon,authenticated;
grant select,insert on public.funcrowd_rework_instructions to service_role;

-- Service-only functions use invoker privileges; identity is derived from auth.getUser() in the route.
create function public.funcrowd_guidance_identity(p_auth_user_id uuid,p_pair_id uuid)
returns uuid language sql stable security invoker set search_path=public as $$
 select p.id from participants p
 join campaign_enrollments e on e.participant_id=p.id
 join pair_members pm on pm.enrollment_id=e.id and pm.active
 join pairs pr on pr.id=pm.pair_id and pr.campaign_id=e.campaign_id and pr.campaign_version_id=e.campaign_version_id
 join campaigns c on c.id=pr.campaign_id and upper(c.provider)='FUNCROWD'
 where p.auth_user_id=p_auth_user_id and p.status='ACTIVE' and pr.id=p_pair_id
 limit 1
$$;
revoke all on function public.funcrowd_guidance_identity(uuid,uuid) from public,anon,authenticated;
grant execute on function public.funcrowd_guidance_identity(uuid,uuid) to service_role;

create function public.read_funcrowd_guidance(p_auth_user_id uuid,p_pair_id uuid)
returns jsonb language plpgsql stable security invoker set search_path=public as $$
declare v_pid uuid; v_pair pairs%rowtype; v_version campaign_versions%rowtype; v_run work_provider_runs%rowtype;
 v_setup jsonb; v_current jsonb; v_previous jsonb; v_partner text; v_gates jsonb; v_correction jsonb;
begin
 v_pid:=funcrowd_guidance_identity(p_auth_user_id,p_pair_id);
 if v_pid is null then raise exception 'guidance_forbidden'; end if;
 select * into v_pair from pairs where id=p_pair_id;
 select * into v_version from campaign_versions where id=v_pair.campaign_version_id;
 select * into v_run from work_provider_runs where pair_id=p_pair_id order by created_at desc,id desc limit 1;
 select jsonb_build_object('payload',payload,'revision',revision) into v_setup from funcrowd_guidance_progress where pair_id=p_pair_id and participant_id=v_pid and phase_key='setup';
 if v_run.id is not null then
  select jsonb_build_object('payload',payload,'revision',revision) into v_current from funcrowd_guidance_progress where pair_id=p_pair_id and participant_id=v_pid and phase_key=v_run.id::text||':'||v_run.attempt_number;
  if v_run.attempt_number>1 then
   select jsonb_build_object('payload',payload,'revision',revision) into v_previous from funcrowd_guidance_progress where pair_id=p_pair_id and participant_id=v_pid and phase_key=v_run.id::text||':'||(v_run.attempt_number-1);
   select jsonb_build_object('topics',topic_numbers,'instructions',instructions) into v_correction from funcrowd_rework_instructions where run_id=v_run.id and attempt_number=v_run.attempt_number;
  end if;
 end if;
 -- Only a currently paired, active participant can see the other person's voluntarily shared provider email.
 if v_pair.state in ('PAIRED','READINESS_PENDING','READY','RECORDING','REWORK_REQUIRED') then
  select gp.payload->>'providerEmail' into v_partner from funcrowd_guidance_progress gp
  join participants p on p.id=gp.participant_id and p.status='ACTIVE'
  join campaign_enrollments e on e.participant_id=p.id and e.campaign_id=v_pair.campaign_id and e.campaign_version_id=v_pair.campaign_version_id
  join pair_members pm on pm.enrollment_id=e.id and pm.active and pm.pair_id=p_pair_id
  where gp.pair_id=p_pair_id and gp.participant_id<>v_pid and gp.phase_key='setup' and gp.payload->'shareEmail'='true'::jsonb limit 1;
 end if;
 select coalesce(jsonb_object_agg(gate_key,status::text),'{}'::jsonb) into v_gates from pair_readiness_gates where pair_id=p_pair_id and gate_key in ('SAMPLE_A','SAMPLE_B','CONSENT_A','CONSENT_B','PARTNER_ACCEPTED','ELIGIBILITY_A','ELIGIBILITY_B','PARTICIPATION_HISTORY','CAPACITY','CREDENTIAL');
 return jsonb_build_object('pairState',v_pair.state,'gates',v_gates,
  'campaign',jsonb_build_object('country',v_version.country_code,'language',v_version.language_code,'sessions',v_version.sessions_required,'targetMin',v_version.target_seconds_min,'targetMax',v_version.target_seconds_max,'hardMin',v_version.hard_seconds_min,'hardMax',v_version.hard_seconds_max,'openingPhrase',v_version.rules->>'openingPhrase'),
  'setup',v_setup,'current',v_current,'previous',v_previous,'partnerEmail',v_partner,'correction',v_correction,
  'run',case when v_run.id is null then null else jsonb_build_object('id',v_run.id,'attempt',v_run.attempt_number,'state',v_run.state) end);
end $$;
revoke all on function public.read_funcrowd_guidance(uuid,uuid) from public,anon,authenticated;
grant execute on function public.read_funcrowd_guidance(uuid,uuid) to service_role;

create function public.save_funcrowd_guidance(p_auth_user_id uuid,p_pair_id uuid,p_phase text,p_run_id uuid,p_attempt integer,p_expected_revision integer,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare v_pid uuid; v_pair pairs%rowtype; v_run work_provider_runs%rowtype; v_version campaign_versions%rowtype; v_key text; v_saved funcrowd_guidance_progress%rowtype; v_item jsonb; v_topics text[]:='{}'; v_name text; v_seconds integer;
begin
 -- Same lock ordering as participant_transition_work_provider_run and record_pair_review.
 select * into v_pair from pairs where id=p_pair_id for update;
 v_pid:=funcrowd_guidance_identity(p_auth_user_id,p_pair_id);
 if v_pid is null then raise exception 'guidance_forbidden'; end if;
 if v_pair.state not in ('PARTNER_PENDING','PAIRED','READINESS_PENDING','READY','RECORDING','REWORK_REQUIRED') then raise exception 'guidance_readonly'; end if;
 if p_expected_revision is null or p_expected_revision<0 or jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>24000 then raise exception 'guidance_invalid'; end if;
 if p_phase='setup' then
  v_key:='setup';
  if (p_payload - array['profile','project','partner','device','consent','providerEmail','shareEmail']) <> '{}'::jsonb then raise exception 'guidance_invalid'; end if;
  if exists(select 1 from jsonb_each(p_payload) as j(key,value) where (key='providerEmail' and (jsonb_typeof(value)<>'string' or length(value#>>'{}')>254)) or (key<>'providerEmail' and jsonb_typeof(value)<>'boolean')) then raise exception 'guidance_invalid'; end if;
  if p_payload->'shareEmail'='true'::jsonb and coalesce(p_payload->>'providerEmail','') !~ '^[^ @]+@[^ @]+\.[^ @]+$' then raise exception 'guidance_invalid'; end if;
 elsif p_phase='attempt' then
  if v_pair.state not in ('READY','RECORDING','REWORK_REQUIRED') then raise exception 'guidance_readonly'; end if;
  select * into v_run from work_provider_runs where pair_id=p_pair_id order by created_at desc,id desc limit 1 for update;
  if not found or v_run.id is distinct from p_run_id or v_run.attempt_number is distinct from p_attempt or v_run.state not in ('READY','LAUNCHING','IN_PROGRESS','REWORK_REQUIRED') then raise exception 'guidance_stale_attempt'; end if;
  select * into v_version from campaign_versions where id=v_pair.campaign_version_id;
  if (p_payload - 'sessions')<>'{}'::jsonb or jsonb_typeof(p_payload->'sessions') is distinct from 'array' then raise exception 'guidance_invalid'; end if;
  if v_version.sessions_required not between 1 and 50 or jsonb_array_length(p_payload->'sessions')<>v_version.sessions_required then raise exception 'guidance_invalid'; end if;
  for v_item in select value from jsonb_array_elements(p_payload->'sessions') loop
   if jsonb_typeof(v_item) is distinct from 'object' or (v_item - array['topic','approved','durationSeconds','status'])<>'{}'::jsonb
    or jsonb_typeof(v_item->'topic') is distinct from 'string' or jsonb_typeof(v_item->'approved') is distinct from 'boolean'
    or jsonb_typeof(v_item->'status') is distinct from 'string' or jsonb_typeof(v_item->'durationSeconds') is distinct from 'number'
    or (v_item->>'durationSeconds') !~ '^[0-9]{1,5}$' then raise exception 'guidance_invalid'; end if;
   v_name:=trim(v_item->>'topic'); v_seconds:=(v_item->>'durationSeconds')::integer;
   if length(v_name)>120 or v_seconds>86400 or v_item->>'status' not in ('PLANNED','RECORDED','UPLOADED','CORRECTION_REQUIRED') then raise exception 'guidance_invalid'; end if;
   if v_name<>'' then
    if lower(v_name)=any(v_topics) then raise exception 'guidance_duplicate_topic'; end if;
    v_topics:=array_append(v_topics,lower(v_name));
   end if;
   if v_item->'approved'='true'::jsonb and v_name='' then raise exception 'guidance_invalid'; end if;
   if v_item->>'status'='UPLOADED' and (v_item->'approved'<>'true'::jsonb or v_seconds<=0 or (v_version.hard_seconds_min is not null and v_seconds<v_version.hard_seconds_min) or (v_version.hard_seconds_max is not null and v_seconds>v_version.hard_seconds_max)) then raise exception 'guidance_invalid_upload'; end if;
  end loop;
  v_key:=v_run.id::text||':'||v_run.attempt_number;
 else raise exception 'guidance_invalid'; end if;
 if p_expected_revision=0 then
  insert into funcrowd_guidance_progress(pair_id,participant_id,phase_key,payload) values(p_pair_id,v_pid,v_key,p_payload)
  on conflict do nothing returning * into v_saved;
 else
  update funcrowd_guidance_progress set payload=p_payload,revision=revision+1,updated_at=now()
   where pair_id=p_pair_id and participant_id=v_pid and phase_key=v_key and revision=p_expected_revision returning * into v_saved;
 end if;
 if v_saved.revision is null then raise exception 'guidance_conflict'; end if;
 return jsonb_build_object('payload',v_saved.payload,'revision',v_saved.revision);
end $$;
revoke all on function public.save_funcrowd_guidance(uuid,uuid,text,uuid,integer,integer,jsonb) from public,anon,authenticated;
grant execute on function public.save_funcrowd_guidance(uuid,uuid,text,uuid,integer,integer,jsonb) to service_role;

-- Store actionable instructions atomically with the ordinary review transition.
-- Admin route separately checks active QA role; no arbitrary review notes are exposed to participants.
create function public.record_funcrowd_rework(p_pair_id uuid,p_run_id uuid,p_attempt integer,p_stage review_stage,p_notes text,p_actor_user_id uuid,p_actor_label text,p_idempotency_key text,p_topics integer[],p_instructions text)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare v_pair pairs%rowtype; v_run work_provider_runs%rowtype; v_count integer; v_result jsonb;
begin
 select * into v_pair from pairs where id=p_pair_id for update;
 if not found or not exists(select 1 from campaigns where id=v_pair.campaign_id and upper(provider)='FUNCROWD') then raise exception 'guidance_invalid'; end if;
 select * into v_run from work_provider_runs where pair_id=p_pair_id order by created_at desc,id desc limit 1 for update;
 if not found or v_run.id is distinct from p_run_id then raise exception 'guidance_stale_attempt'; end if;
 -- Replay an identical prior decision without incrementing the attempt twice.
 select response into v_result from idempotency_records where key=p_idempotency_key and operation='PAIR_REVIEW';
 if found then
  if v_result->>'pairId' is distinct from p_pair_id::text or v_result->>'decision' is distinct from 'REWORK_REQUIRED' or v_result->>'stage' is distinct from p_stage::text
   or not exists(select 1 from funcrowd_rework_instructions where run_id=p_run_id and attempt_number=p_attempt+1 and review_id::text=v_result->>'reviewId' and topic_numbers=p_topics and instructions=trim(p_instructions)) then raise exception 'guidance_conflict'; end if;
  return v_result;
 end if;
 if v_run.attempt_number is distinct from p_attempt or v_run.state<>'SUBMITTED' then raise exception 'guidance_stale_attempt'; end if;
 select sessions_required into v_count from campaign_versions where id=v_pair.campaign_version_id;
 if p_topics is null or cardinality(p_topics)<1 or cardinality(p_topics)>v_count or array_position(p_topics,null) is not null
  or exists(select 1 from unnest(p_topics) t where t<1 or t>v_count) or (select count(distinct t) from unnest(p_topics)t)<>cardinality(p_topics)
  or p_instructions is null or length(trim(p_instructions)) not between 1 and 2000 then raise exception 'guidance_invalid'; end if;
 v_result:=record_pair_review(p_pair_id,p_stage,'REWORK_REQUIRED',p_notes,null,p_actor_user_id,p_actor_label,p_idempotency_key);
 insert into funcrowd_rework_instructions(run_id,attempt_number,review_id,topic_numbers,instructions) values(p_run_id,p_attempt+1,(v_result->>'reviewId')::uuid,p_topics,trim(p_instructions));
 return v_result;
end $$;
revoke all on function public.record_funcrowd_rework(uuid,uuid,integer,review_stage,text,uuid,text,text,integer[],text) from public,anon,authenticated;
grant execute on function public.record_funcrowd_rework(uuid,uuid,integer,review_stage,text,uuid,text,text,integer[],text) to service_role;

-- A participant report is permitted only after the reporting member has checked each
-- required file, on the current attempt. It remains self-report, never provider acceptance.
create function public.submit_funcrowd_guided(p_auth_user_id uuid,p_pair_id uuid,p_run_id uuid,p_attempt integer,p_device text)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare v_pid uuid; v_pair pairs%rowtype; v_run work_provider_runs%rowtype; v_count integer; v_payload jsonb;
begin
 select * into v_pair from pairs where id=p_pair_id for update;
 v_pid:=funcrowd_guidance_identity(p_auth_user_id,p_pair_id);
 if v_pid is null then raise exception 'guidance_forbidden'; end if;
 select * into v_run from work_provider_runs where pair_id=p_pair_id order by created_at desc,id desc limit 1 for update;
 if not found or v_run.id is distinct from p_run_id or v_run.attempt_number is distinct from p_attempt then raise exception 'stale_work_attempt'; end if;
 select sessions_required into v_count from campaign_versions where id=v_pair.campaign_version_id;
 select payload into v_payload from funcrowd_guidance_progress where pair_id=p_pair_id and participant_id=v_pid and phase_key=p_run_id::text||':'||p_attempt;
 if v_payload is null or jsonb_array_length(v_payload->'sessions')<>v_count or exists(select 1 from jsonb_array_elements(v_payload->'sessions') i where i->>'status'<>'UPLOADED' or i->'approved'<>'true'::jsonb) then raise exception 'guidance_uploads_incomplete'; end if;
 return participant_transition_work_provider_run(v_pid,p_pair_id,p_run_id,'SUBMIT',p_attempt,p_device);
end $$;
revoke all on function public.submit_funcrowd_guided(uuid,uuid,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.submit_funcrowd_guided(uuid,uuid,uuid,integer,text) to service_role;
