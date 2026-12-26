begin;
do $$
declare m jsonb; expected bigint; f jsonb;
begin
 if not public.admin_is_qa_campaign('QA-example','FUNCROWD','{}') then raise exception 'QA slug not classified'; end if;
 if not public.admin_is_qa_campaign('custom','QA_MOCK','{}') then raise exception 'QA provider not classified'; end if;
 if not public.admin_is_qa_campaign('custom','FUNCROWD','{"simulated":true}') then raise exception 'QA flag not classified'; end if;
 if public.admin_is_qa_campaign('us-english-v1','FUNCROWD','{}') then raise exception 'real campaign misclassified'; end if;
 if has_function_privilege('anon','public.admin_mission_metrics()','EXECUTE') or has_function_privilege('authenticated','public.admin_mission_metrics()','EXECUTE') then raise exception 'metrics leaked'; end if;
 if has_function_privilege('anon','public.admin_claim_verified_owner(uuid)','EXECUTE') or has_function_privilege('authenticated','public.admin_claim_verified_owner(uuid)','EXECUTE') then raise exception 'owner bootstrap leaked'; end if;
 if has_function_privilege('authenticated','public.admin_update_membership(uuid,uuid,public.admin_role,boolean,text)','EXECUTE') then raise exception 'membership mutation leaked'; end if;
 if not has_function_privilege('service_role','public.admin_mission_metrics()','EXECUTE') then raise exception 'service role missing'; end if;
 m:=public.admin_mission_metrics();
 select count(*) into expected from public.pairs p join public.campaigns c on c.id=p.campaign_id join public.campaign_versions v on v.id=p.campaign_version_id
 where p.state in ('APPROVED','PAYABLE','PAID','PAYMENT_FAILED') and not public.admin_is_qa_campaign(c.slug,c.provider,v.rules);
 if (m->>'approvedPairs')::bigint<>expected then raise exception 'incorrect approved pair count'; end if;
 f:=public.admin_growth_funnel(30);
 if f->>'days'<>'30' then raise exception 'funnel days wrong'; end if;
end $$;
rollback;
