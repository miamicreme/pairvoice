-- Rollback-only guide fixture. Never calls external FunCrowd or payout.
begin;
do $$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); op uuid:=gen_random_uuid();
 pa uuid; pb uuid; cid uuid; vid uuid; ea uuid; eb uuid; pid uuid; rid uuid; provider_id uuid;
 k text; snapshot jsonb; response jsonb; sessions jsonb; duplicated jsonb; invalid jsonb; rev_key text:='qa-guide-review:'||gen_random_uuid();
 setup jsonb:='{"profile":true,"project":true,"partner":true,"device":true,"consent":true,"providerEmail":"guide-a@example.invalid","shareEmail":true}'::jsonb;
begin
 if has_table_privilege('anon','public.funcrowd_guidance_progress','select') or has_table_privilege('authenticated','public.funcrowd_guidance_progress','select') or has_table_privilege('authenticated','public.funcrowd_guidance_progress','insert') or has_table_privilege('authenticated','public.funcrowd_rework_instructions','select') then raise exception 'private tables exposed'; end if;
 if has_function_privilege('anon','public.read_funcrowd_guidance(uuid,uuid)','execute') or has_function_privilege('authenticated','public.save_funcrowd_guidance(uuid,uuid,text,uuid,integer,integer,jsonb)','execute') or has_function_privilege('authenticated','public.submit_funcrowd_guided(uuid,uuid,uuid,integer,text)','execute') or has_function_privilege('authenticated','public.record_funcrowd_rework(uuid,uuid,integer,review_stage,text,uuid,text,text,integer[],text)','execute') then raise exception 'private RPC exposed'; end if;
 insert into auth.users(id,email) values(a,a||'@example.invalid'),(b,b||'@example.invalid'),(outsider,outsider||'@example.invalid'),(op,op||'@example.invalid');
 insert into participants(auth_user_id,first_name,email,country_code,primary_language_code) values(a,'QA guide A',a||'@example.invalid','US','en') returning id into pa;
 insert into participants(auth_user_id,first_name,email,country_code,primary_language_code) values(b,'QA guide B',b||'@example.invalid','US','en') returning id into pb;
 insert into campaigns(slug,name,provider,active) values('qa-guide-'||gen_random_uuid(),'Isolated rollback QA guide','FUNCROWD',false) returning id into cid;
 insert into campaign_versions(campaign_id,version,status,market_code,country_code,language_code,sessions_required,target_seconds_min,target_seconds_max,hard_seconds_min,hard_seconds_max,pair_compensation_cents,rules)
 values(cid,1,'DRAFT','US','US','en',7,1260,1320,1201,1439,0,'{"qa_only":true}'::jsonb) returning id into vid;
 insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(cid,vid,pa,'QUALIFIED') returning id into ea;
 insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(cid,vid,pb,'QUALIFIED') returning id into eb;
 insert into pairs(campaign_id,campaign_version_id,state) values(cid,vid,'RECORDING') returning id into pid;
 insert into pair_members(pair_id,enrollment_id,role) values(pid,ea,'A'),(pid,eb,'B');
 select id into provider_id from provider_integrations where lower(provider_key)='funcrowd';
 if provider_id is null then insert into provider_integrations(provider_key,provider_type,display_name,mode,status) values('funcrowd','WORK','FunCrowd rollback QA','MANUAL','ACTIVE') returning id into provider_id; end if;
 insert into campaign_provider_bindings(campaign_id,campaign_version_id,provider_id,purpose,active) values(cid,vid,provider_id,'WORK',true);
 insert into work_provider_runs(pair_id,campaign_id,provider_id,idempotency_key,state,started_at,attempt_number) values(pid,cid,provider_id,'qa-guide-run:'||gen_random_uuid(),'IN_PROGRESS',now(),1) returning id into rid;
 foreach k in array array['PARTNER_ACCEPTED','ELIGIBILITY_A','ELIGIBILITY_B','SAMPLE_A','SAMPLE_B','CONSENT_A','CONSENT_B','PARTICIPATION_HISTORY','CAPACITY','CREDENTIAL'] loop
  insert into pair_readiness_gates(pair_id,gate_key,status) values(pid,k,'PASSED') on conflict(pair_id,gate_key) do update set status='PASSED';
 end loop;

 begin perform read_funcrowd_guidance(outsider,pid); raise exception 'outsider read passed'; exception when others then if sqlerrm<>'guidance_forbidden' then raise; end if; end;
 begin perform save_funcrowd_guidance(outsider,pid,'setup',null,null,0,setup); raise exception 'outsider write passed'; exception when others then if sqlerrm<>'guidance_forbidden' then raise; end if; end;
 response:=save_funcrowd_guidance(a,pid,'setup',null,null,0,setup);
 if (response->>'revision')::integer<>1 then raise exception 'initial revision mismatch'; end if;
 snapshot:=read_funcrowd_guidance(b,pid);
 if snapshot->>'partnerEmail'<>'guide-a@example.invalid' or snapshot->'setup'<>'null'::jsonb or snapshot->'gates'->>'SAMPLE_A'<>'PASSED' then raise exception 'sharing / sample readback wrong'; end if;
 perform save_funcrowd_guidance(a,pid,'setup',null,null,1,jsonb_set(setup,'{shareEmail}','false'));
 if read_funcrowd_guidance(b,pid)->>'partnerEmail' is not null then raise exception 'email retraction failed'; end if;
 begin perform save_funcrowd_guidance(a,pid,'setup',null,null,1,setup); raise exception 'stale tab write passed'; exception when others then if sqlerrm<>'guidance_conflict' then raise; end if; end;

 select jsonb_build_object('sessions',jsonb_agg(jsonb_build_object('topic','QA topic '||i,'approved',true,'durationSeconds',1260,'status','UPLOADED') order by i)) into sessions from generate_series(1,7)i;
 duplicated:=jsonb_set(sessions,'{sessions,1,topic}','"QA topic 1"');
 invalid:=jsonb_set(sessions,'{sessions,0,durationSeconds}','1200');
 begin perform save_funcrowd_guidance(a,pid,'attempt',rid,2,0,sessions); raise exception 'stale attempt permitted'; exception when others then if sqlerrm<>'guidance_stale_attempt' then raise; end if; end;
 begin perform save_funcrowd_guidance(a,pid,'attempt',rid,1,0,duplicated); raise exception 'duplicate topic permitted'; exception when others then if sqlerrm<>'guidance_duplicate_topic' then raise; end if; end;
 begin perform save_funcrowd_guidance(a,pid,'attempt',rid,1,0,invalid); raise exception 'duration violation permitted'; exception when others then if sqlerrm<>'guidance_invalid_upload' then raise; end if; end;
 begin perform submit_funcrowd_guided(a,pid,rid,1,'ios'); raise exception 'submission without reports passed'; exception when others then if sqlerrm<>'guidance_uploads_incomplete' then raise; end if; end;
 response:=save_funcrowd_guidance(a,pid,'attempt',rid,1,0,sessions);
 if response->'payload' is distinct from sessions then raise exception 'session save mismatch'; end if;
 if read_funcrowd_guidance(b,pid)->'current'<>'null'::jsonb then raise exception 'partner reports leaked'; end if;
 begin perform submit_funcrowd_guided(b,pid,rid,1,'ios'); raise exception 'partner submitted with other member report'; exception when others then if sqlerrm<>'guidance_uploads_incomplete' then raise; end if; end;
 response:=submit_funcrowd_guided(a,pid,rid,1,'ios');
 if response->>'state'<>'SUBMITTED' or (select state from pairs where id=pid)<>'SUBMITTED' then raise exception 'valid guided submission failed'; end if;
 response:=submit_funcrowd_guided(a,pid,rid,1,'ios');
 if response->>'state'<>'SUBMITTED' then raise exception 'submission retry failed'; end if;
 begin perform save_funcrowd_guidance(a,pid,'attempt',rid,1,1,sessions); raise exception 'submitted report modified'; exception when others then if sqlerrm<>'guidance_readonly' then raise; end if; end;
 response:=record_funcrowd_rework(pid,rid,1,'INTERNAL','private test notes',op,'ADMIN:QA_REVIEWER',rev_key,array[2,5],'Correct topics 2 and 5 only.');
 if response->>'decision'<>'REWORK_REQUIRED' then raise exception 'review response mismatch'; end if;
 snapshot:=read_funcrowd_guidance(a,pid);
 if snapshot->'run'->>'attempt'<>'2' or snapshot->'current'<>'null'::jsonb or snapshot->'previous'->'payload' is distinct from sessions or snapshot->'correction'->'topics'<>'[2,5]'::jsonb or snapshot::text like '%private test notes%' then raise exception 'rework or confidentiality mismatch'; end if;
 perform record_funcrowd_rework(pid,rid,1,'INTERNAL','private test notes',op,'ADMIN:QA_REVIEWER',rev_key,array[2,5],'Correct topics 2 and 5 only.');
 if (select attempt_number from work_provider_runs where id=rid)<>2 then raise exception 'duplicate correction incremented attempt'; end if;
 begin perform submit_funcrowd_guided(a,pid,rid,1,'ios'); raise exception 'old attempt submitted'; exception when others then if sqlerrm<>'stale_work_attempt' then raise; end if; end;
 if exists(select 1 from funcrowd_guidance_progress where pair_id=pid and participant_id=pb and phase_key<>'setup') then raise exception 'partner report incorrectly created'; end if;
 raise notice 'FUNCROWD_GUIDANCE_PASS: privacy, sample gates, revisions, duration, duplicate topics, submit, retry, rework, stale attempt';
end $$;
select 'FUNCROWD_GUIDANCE_PASS' as result;
rollback;
