-- Exact server-side aggregates; mock activity is explicitly separated.
create or replace function public.admin_is_qa_campaign(p_slug text,p_provider text,p_rules jsonb)
returns boolean language sql immutable set search_path=pg_catalog,public as $$
 select coalesce(p_slug ~* '^qa[-_]',false)
  or coalesce(upper(p_provider)='QA_MOCK',false)
  or coalesce(p_rules->>'qa_only'='true',false)
  or coalesce(p_rules->>'simulated'='true',false)
  or coalesce(p_rules->>'no_real_payout'='true',false);
$$;
revoke execute on function public.admin_is_qa_campaign(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.admin_is_qa_campaign(text,text,jsonb) to service_role;

create or replace function public.admin_mission_metrics()
returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
with classified as (
 select p.id,p.state::text state,v.currency,v.client_revenue_cents,
  public.admin_is_qa_campaign(c.slug,c.provider,v.rules) qa
 from public.pairs p join public.campaigns c on c.id=p.campaign_id
 join public.campaign_versions v on v.id=p.campaign_version_id
), real_pairs as (select * from classified where not qa),
 counted as (
 select count(*) filter(where state in ('APPROVED','PAYABLE','PAID','PAYMENT_FAILED')) approved,
 count(*) filter(where state in ('INTERNAL_QA','CLIENT_QA','REWORK_REQUIRED','APPROVED','PAYABLE','PAID','PAYMENT_FAILED','REJECTED')) reviewed,
 count(*) filter(where state not in ('PAID','REJECTED','CANCELLED')) active
 from real_pairs
), revenue as (
 select currency,sum(coalesce(client_revenue_cents,0)) approved_revenue,
 count(*) filter(where client_revenue_cents is null) unknown_revenue
 from real_pairs where state in ('APPROVED','PAYABLE','PAID','PAYMENT_FAILED') group by currency
), earnings as (
 select l.currency,
 sum(l.amount_cents) filter(where l.entry_type='CAMPAIGN_EARNING') participant_cost,
 sum(l.amount_cents) filter(where l.entry_type='REFERRAL_EARNING') referral_cost
 from public.ledger_entries l left join public.referral_commissions rc on rc.id=l.referral_commission_id
 join real_pairs rp on rp.id=coalesce(l.pair_id,rc.pair_id)
 where l.entry_type in ('CAMPAIGN_EARNING','REFERRAL_EARNING') group by l.currency
), currencies as (select currency from revenue union select currency from earnings union select 'USD'::text),
 totals as (
 select c.currency,coalesce(r.approved_revenue,0) approved_revenue,coalesce(r.unknown_revenue,0) unknown_revenue,
 coalesce(e.participant_cost,0) participant_cost,coalesce(e.referral_cost,0) referral_cost,
 case when c.currency='USD' then (select coalesce(sum(amount_cents),0) from public.acquisition_spend) else 0 end acquisition_spend
 from currencies c left join revenue r using(currency) left join earnings e using(currency)
)
select jsonb_build_object(
 'leads',(select count(*) from public.leads l where l.status<>'UNSUBSCRIBED' and not exists(select 1 from public.campaigns c where c.id=l.campaign_id and public.admin_is_qa_campaign(c.slug,c.provider,null))),
 'converted',(select count(*) from public.leads l where l.status='CONVERTED' and not exists(select 1 from public.campaigns c where c.id=l.campaign_id and public.admin_is_qa_campaign(c.slug,c.provider,null))),
 'activePairs',counted.active,'approvedPairs',counted.approved,
 'approvalRate',case when counted.reviewed>0 then round(100.0*counted.approved/counted.reviewed,2) else null end,
 'qaPairs',(select count(*) from classified where qa),
 'qaApprovedPairs',(select count(*) from classified where qa and state in ('APPROVED','PAYABLE','PAID','PAYMENT_FAILED')),
 'launchTarget',10,'launchProgress',least(100,round(100.0*counted.approved/10,2)),
 'financials',(select coalesce(jsonb_agg(jsonb_build_object('currency',currency,'approvedRevenueCents',approved_revenue,'unknownRevenuePairs',unknown_revenue,'participantCostCents',participant_cost,'referralCostCents',referral_cost,'acquisitionSpendCents',acquisition_spend,'contributionCents',approved_revenue-participant_cost-referral_cost-acquisition_spend) order by currency),'[]'::jsonb) from totals),
 'pipeline',(select coalesce(jsonb_agg(jsonb_build_object('state',state,'count',n) order by state),'[]'::jsonb) from (select state,count(*) n from real_pairs group by state) s)
) from counted;
$$;
revoke execute on function public.admin_mission_metrics() from public,anon,authenticated;
grant execute on function public.admin_mission_metrics() to service_role;

-- Filter before pagination, and obtain the latest attempt per selected payout rather
-- than using a separate global limit.
create or replace function public.admin_latest_payout_attempts(p_ids uuid[])
returns table(id uuid,payout_id uuid,provider text,state text,provider_reference text,last_error text,created_at timestamptz,updated_at timestamptz)
language sql stable security invoker set search_path=pg_catalog,public as $$
 select distinct on (a.payout_id) a.id,a.payout_id,a.provider::text,a.state::text,a.provider_reference,a.last_error,a.created_at,a.updated_at
 from public.provider_payout_attempts a where a.payout_id=any(p_ids)
 order by a.payout_id,a.created_at desc,a.id desc;
$$;
revoke execute on function public.admin_latest_payout_attempts(uuid[]) from public,anon,authenticated;
grant execute on function public.admin_latest_payout_attempts(uuid[]) to service_role;

create or replace function public.admin_growth_funnel(p_days integer default 30)
returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
with client as (
 select event_name,session_id,coalesce(nullif(metadata#>>'{first_touch,utm_source}',''),nullif(metadata#>>'{first_touch,source}',''),'direct') source
 from public.funnel_events where created_at>=now()-make_interval(days=>greatest(1,least(p_days,365)))
), business as (
 select b.event_name from public.business_funnel_events b
 left join public.pairs p on p.id=b.pair_id left join public.campaigns c on c.id=coalesce(p.campaign_id,b.campaign_id)
 left join public.campaign_versions v on v.id=p.campaign_version_id
 where b.occurred_at>=now()-make_interval(days=>greatest(1,least(p_days,365)))
 and c.id is not null and not public.admin_is_qa_campaign(c.slug,c.provider,v.rules)
), client_counts as (select event_name,count(*) n from client group by event_name),
 business_counts as (select event_name,count(*) n from business group by event_name),
 sources as (select source,count(*) events,count(*) filter(where event_name='signup_completed') signups from client group by source)
select jsonb_build_object(
 'days',greatest(1,least(p_days,365)),
 'uniqueSessions',(select count(distinct session_id) from client),
 'client',(select coalesce(jsonb_object_agg(event_name,n),'{}'::jsonb) from client_counts),
 'business',(select coalesce(jsonb_object_agg(event_name,n),'{}'::jsonb) from business_counts),
 'sources',(select coalesce(jsonb_agg(jsonb_build_object('source',source,'events',events,'signups',signups) order by signups desc,events desc,source),'[]'::jsonb) from (select * from sources order by signups desc,events desc,source limit 50) s)
);
$$;
revoke execute on function public.admin_growth_funnel(integer) from public,anon,authenticated;
grant execute on function public.admin_growth_funnel(integer) to service_role;

-- Atomic, narrowly scoped owner bootstrap: allow the configured, verified owner
-- to claim when a non-owner operator was provisioned first, never when another
-- active super-admin exists. Caller must independently verify configured email.
create or replace function public.admin_claim_verified_owner(p_user uuid)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare old_role public.admin_role; old_active boolean;
begin
 perform pg_advisory_xact_lock(hashtext('pairvoice_admin_memberships'));
 select role,active into old_role,old_active from public.admin_memberships where user_id=p_user for update;
 if old_role='SUPER_ADMIN' and old_active then return jsonb_build_object('ok',true,'alreadyProvisioned',true,'role','SUPER_ADMIN'); end if;
 if exists(select 1 from public.admin_memberships where role='SUPER_ADMIN' and active) then raise exception 'owner_already_provisioned'; end if;
 insert into public.admin_memberships(user_id,role,active) values(p_user,'SUPER_ADMIN',true)
 on conflict(user_id) do update set role='SUPER_ADMIN',active=true;
 insert into public.audit_events(actor_user_id,actor_label,role,operation,resource_type,resource_id,reason,before_data,after_data)
 values(p_user,'OWNER_BOOTSTRAP','SUPER_ADMIN','OWNER_BOOTSTRAPPED','ADMIN_MEMBERSHIP',p_user,'Configured owner identity verified',jsonb_build_object('role',old_role,'active',old_active),jsonb_build_object('role','SUPER_ADMIN','active',true));
 return jsonb_build_object('ok',true,'role','SUPER_ADMIN');
end $$;
revoke execute on function public.admin_claim_verified_owner(uuid) from public,anon,authenticated;
grant execute on function public.admin_claim_verified_owner(uuid) to service_role;

create or replace function public.admin_update_membership(p_actor uuid,p_target uuid,p_role public.admin_role,p_active boolean,p_reason text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare previous public.admin_memberships%rowtype;
begin
 perform pg_advisory_xact_lock(hashtext('pairvoice_admin_memberships'));
 if not exists(select 1 from public.admin_memberships where user_id=p_actor and active and role='SUPER_ADMIN') then raise exception 'forbidden'; end if;
 if p_target=p_actor then raise exception 'cannot_modify_self'; end if;
 if p_reason is null or length(trim(p_reason))<5 then raise exception 'reason_required'; end if;
 if not exists(select 1 from auth.users where id=p_target) then raise exception 'identity_not_found'; end if;
 select * into previous from public.admin_memberships where user_id=p_target for update;
 insert into public.admin_memberships(user_id,role,active) values(p_target,p_role,p_active)
 on conflict(user_id) do update set role=excluded.role,active=excluded.active;
 insert into public.audit_events(actor_user_id,actor_label,role,operation,resource_type,resource_id,reason,before_data,after_data)
 values(p_actor,'ADMIN:SUPER_ADMIN','SUPER_ADMIN','ADMIN_MEMBERSHIP_CHANGED','ADMIN_MEMBERSHIP',p_target,p_reason,jsonb_build_object('role',previous.role,'active',previous.active),jsonb_build_object('role',p_role,'active',p_active));
 return jsonb_build_object('ok',true);
end $$;
revoke execute on function public.admin_update_membership(uuid,uuid,public.admin_role,boolean,text) from public,anon,authenticated;
grant execute on function public.admin_update_membership(uuid,uuid,public.admin_role,boolean,text) to service_role;

-- Campaign drafts are never automatically made public. Copy only the commercial
-- template; credentials, codes, provider bindings, legal consent and work history
-- are deliberately not copied.
create or replace function public.admin_copy_campaign_draft(p_actor uuid,p_source uuid,p_slug text,p_name text,p_reason text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare actor_role public.admin_role; source public.campaigns%rowtype; v public.campaign_versions%rowtype; new_id uuid; version_id uuid;
begin
 select role into actor_role from public.admin_memberships where user_id=p_actor and active and role in ('SUPER_ADMIN','OPERATIONS');
 if actor_role is null then raise exception 'forbidden'; end if;
 if p_slug !~ '^[a-z0-9][a-z0-9-]{2,79}$' or length(trim(p_name))<3 or length(trim(p_reason))<5 then raise exception 'invalid_draft'; end if;
 select * into source from public.campaigns where id=p_source;
 if not found then raise exception 'campaign_not_found'; end if;
 select * into v from public.campaign_versions where campaign_id=p_source and status='PUBLISHED' order by version desc limit 1;
 if not found or public.admin_is_qa_campaign(source.slug,source.provider,v.rules) or p_slug ~ '^qa[-_]' then raise exception 'published_business_template_required'; end if;
 insert into public.campaigns(slug,name,active,job_family_id,locale,accent_target,participant_count,device_requirement,provider)
 values(p_slug,trim(p_name),false,source.job_family_id,source.locale,source.accent_target,source.participant_count,source.device_requirement,source.provider) returning id into new_id;
 insert into public.campaign_versions(campaign_id,version,status,market_code,country_code,language_code,native_region,sessions_required,target_seconds_min,target_seconds_max,hard_seconds_min,hard_seconds_max,repeat_participation_allowed,currency,pair_compensation_cents,client_revenue_cents,referral_commission_cents,invitation_code_mode,invitation_code_scope_confirmed,rules)
 values(new_id,1,'DRAFT',v.market_code,v.country_code,v.language_code,v.native_region,v.sessions_required,v.target_seconds_min,v.target_seconds_max,v.hard_seconds_min,v.hard_seconds_max,v.repeat_participation_allowed,v.currency,v.pair_compensation_cents,v.client_revenue_cents,v.referral_commission_cents,'NONE',false,'{}'::jsonb)
 returning id into version_id;
 insert into public.audit_events(actor_user_id,actor_label,role,operation,resource_type,resource_id,reason,after_data)
 values(p_actor,'ADMIN:'||actor_role::text,actor_role,'CAMPAIGN_DRAFT_COPIED','CAMPAIGN',new_id,p_reason,jsonb_build_object('source',p_source,'version',version_id,'active',false));
 return jsonb_build_object('id',new_id,'versionId',version_id,'status','DRAFT');
end $$;
revoke execute on function public.admin_copy_campaign_draft(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.admin_copy_campaign_draft(uuid,uuid,text,text,text) to service_role;

create or replace function public.admin_pause_campaign(p_actor uuid,p_campaign uuid,p_reason text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare actor_role public.admin_role; previous boolean;
begin
 select role into actor_role from public.admin_memberships where user_id=p_actor and active and role in ('SUPER_ADMIN','OPERATIONS');
 if actor_role is null then raise exception 'forbidden'; end if;
 if length(trim(coalesce(p_reason,'')))<5 then raise exception 'reason_required'; end if;
 select active into previous from public.campaigns where id=p_campaign for update;
 if not found then raise exception 'campaign_not_found'; end if;
 if not previous then return jsonb_build_object('ok',true,'alreadyPaused',true); end if;
 update public.campaigns set active=false,updated_at=now() where id=p_campaign;
 insert into public.audit_events(actor_user_id,actor_label,role,operation,resource_type,resource_id,reason,before_data,after_data)
 values(p_actor,'ADMIN:'||actor_role::text,actor_role,'CAMPAIGN_PAUSED','CAMPAIGN',p_campaign,p_reason,jsonb_build_object('active',previous),jsonb_build_object('active',false));
 return jsonb_build_object('ok',true);
end $$;
revoke execute on function public.admin_pause_campaign(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.admin_pause_campaign(uuid,uuid,text) to service_role;
