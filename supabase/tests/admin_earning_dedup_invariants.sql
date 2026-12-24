\set ON_ERROR_STOP on
begin;
do $$
declare
 c uuid; v uuid; a uuid; b uuid; ea uuid; eb uuid; p uuid; r1 jsonb; r2 jsonb;
 a2 uuid; b2 uuid; ea2 uuid; eb2 uuid; p2 uuid;
 active_admin uuid:=gen_random_uuid(); inactive_admin uuid:=gen_random_uuid();
begin
 if has_function_privilege('anon','public.is_active_admin_email(text)','EXECUTE')
    or has_function_privilege('authenticated','public.is_active_admin_email(text)','EXECUTE')
 then raise exception 'admin_identity_lookup_exposed'; end if;
 if not has_function_privilege('service_role','public.is_active_admin_email(text)','EXECUTE')
 then raise exception 'admin_lookup_service_grant_missing'; end if;
 insert into auth.users(id,email) values(active_admin,'admin-only-fixture@example.test'),(inactive_admin,'inactive-admin-fixture@example.test');
 insert into admin_memberships(user_id,role,active) values(active_admin,'OPERATIONS',true),(inactive_admin,'OPERATIONS',false);
 if not is_active_admin_email(' ADMIN-ONLY-FIXTURE@EXAMPLE.TEST ') then raise exception 'admin_only_lookup_failed'; end if;
 if is_active_admin_email('inactive-admin-fixture@example.test') or is_active_admin_email('unknown-admin-fixture@example.test') then raise exception 'unauthorized_admin_lookup'; end if;
 if has_function_privilege('anon','public.approve_pair_and_create_earnings(uuid,text,text)','EXECUTE')
    or has_function_privilege('authenticated','public.approve_pair_and_create_earnings(uuid,text,text)','EXECUTE')
 then raise exception 'financial_approval_rpc_exposed'; end if;
 insert into campaigns(slug,name,active) values('earning-dedup-test','Earning Dedup Test',true) returning id into c;
 insert into campaign_versions(campaign_id,version,status,market_code,country_code,language_code,sessions_required,target_seconds_min,target_seconds_max,hard_seconds_min,hard_seconds_max,pair_compensation_cents,currency)
 values(c,1,'DRAFT','US','US','en',1,60,120,30,180,6000,'USD') returning id into v;
 insert into participants(first_name,email,country_code,primary_language_code) values('A','earning-dedup-a@example.test','US','en') returning id into a;
 insert into participants(first_name,email,country_code,primary_language_code) values('B','earning-dedup-b@example.test','US','en') returning id into b;
 insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(c,v,a,'QUALIFIED') returning id into ea;
 insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(c,v,b,'QUALIFIED') returning id into eb;
 insert into pairs(campaign_id,campaign_version_id,state,submitted_at) values(c,v,'CLIENT_QA',now()) returning id into p;
 insert into pair_members(pair_id,enrollment_id,role,share_basis_points) values(p,ea,'A',5000),(p,eb,'B',5000);
 r1:=approve_pair_and_create_earnings(p,'earning-dedup:original','TEST');
 r2:=approve_pair_and_create_earnings(p,'earning-dedup:original','TEST');
 if r1<>r2 then raise exception 'approval_same_key_not_idempotent'; end if;
 r2:=approve_pair_and_create_earnings(p,'earning-dedup:distinct-key','TEST');
 if r1<>r2 then raise exception 'approval_new_key_not_idempotent'; end if;
 if (select state from pairs where id=p)<>'PAYABLE' then raise exception 'approval_state_wrong'; end if;
 if (select count(*) from ledger_entries where pair_id=p and entry_type='CAMPAIGN_EARNING')<>2
    or (select sum(amount_cents) from ledger_entries where pair_id=p and entry_type='CAMPAIGN_EARNING')<>6000
    or participant_available_balance(a,'USD')<>3000 or participant_available_balance(b,'USD')<>3000
 then raise exception 'duplicate_earnings_or_wrong_balance'; end if;
 if (select count(*) from audit_events where resource_id=p and operation='PAIR_APPROVED_EARNINGS_CREATED')<>1
 then raise exception 'duplicate_approval_audit'; end if;
 begin
  insert into ledger_entries(participant_id,pair_id,entry_type,amount_cents,currency,idempotency_key)
  values(a,p,'CAMPAIGN_EARNING',3000,'USD','earning-dedup:direct-duplicate');
  raise exception 'business_key_constraint_missing';
 exception when unique_violation then null; end;

 -- The same caller-controlled idempotency key cannot alias a different pair.
 insert into participants(first_name,email,country_code,primary_language_code) values('A2','earning-dedup-a2@example.test','US','en') returning id into a2;
 insert into participants(first_name,email,country_code,primary_language_code) values('B2','earning-dedup-b2@example.test','US','en') returning id into b2;
 insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(c,v,a2,'QUALIFIED') returning id into ea2;
 insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(c,v,b2,'QUALIFIED') returning id into eb2;
 insert into pairs(campaign_id,campaign_version_id,state,submitted_at) values(c,v,'CLIENT_QA',now()) returning id into p2;
 insert into pair_members(pair_id,enrollment_id,role,share_basis_points) values(p2,ea2,'A',5000),(p2,eb2,'B',5000);
 begin
  perform approve_pair_and_create_earnings(p2,'earning-dedup:original','TEST');
  raise exception 'cross_pair_key_accepted';
 exception when others then if sqlerrm<>'approval_idempotency_key_conflict' then raise; end if; end;
 if (select state from pairs where id=p2)<>'CLIENT_QA' or exists(select 1 from ledger_entries where pair_id=p2)
 then raise exception 'cross_pair_conflict_mutated_pair'; end if;
 -- Historical premature credit must not be silently normalized or duplicated.
 insert into ledger_entries(participant_id,pair_id,entry_type,amount_cents,currency,idempotency_key)
 values(a2,p2,'CAMPAIGN_EARNING',3000,'USD','earning-dedup:premature');
 begin
  perform approve_pair_and_create_earnings(p2,'earning-dedup:premature-approval','TEST');
  raise exception 'premature_credit_not_detected';
 exception when others then if sqlerrm<>'premature_pair_earning_requires_reconciliation' then raise; end if; end;
 if (select state from pairs where id=p2)<>'CLIENT_QA' or (select count(*) from ledger_entries where pair_id=p2)<>1
 then raise exception 'premature_credit_reconciliation_not_atomic'; end if;
end $$;
rollback;
select 'admin-only authentication privilege and duplicate earning invariants passed' result;
