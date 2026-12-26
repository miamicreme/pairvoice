import type {requireAdmin} from './admin-server';
import {isMobileDestinationConfigured} from './admin-console';

type Check={key:string;label:string;pass:boolean;blocking:boolean;detail:string};

export async function releaseReadiness(admin:NonNullable<Awaited<ReturnType<typeof requireAdmin>>>){
  const db=admin.db;
  const [controlsQ,payoutQ,outboxQ,campaignsQ,versionsQ,accessQ,bindingsQ,providersQ,credentialsQ,legalQ,adminsQ]=await Promise.all([
   db.from('subsystem_controls').select('subsystem,enabled,reason'),
   db.from('provider_payout_attempts').select('id,state').in('state',['UNKNOWN','MANUAL_REVIEW']),
   db.from('outbox_events').select('id').eq('status','DEAD_LETTER'),
   db.from('campaigns').select('id,slug,name,active,provider').eq('active',true),
   db.from('campaign_versions').select('id,campaign_id,status,invitation_code_mode,invitation_code_scope_confirmed,language_code').eq('status','PUBLISHED'),
   db.from('campaign_access').select('campaign_id,provider,invitation_code,launch_url,android_launch_url,ios_launch_url'),
   db.from('campaign_provider_bindings').select('campaign_id,campaign_version_id,provider_id,purpose,active').eq('active',true),
   db.from('provider_integrations').select('id,provider_key,provider_type,status'),
   db.from('provider_credentials').select('provider_id,campaign_id,status').eq('status','AVAILABLE'),
   db.from('legal_documents').select('id,scope,document_key,campaign_version_id,locale,status').eq('status','PUBLISHED'),
   db.from('admin_memberships').select('user_id,role').eq('active',true)
  ]);
  const queryError=[controlsQ.error,payoutQ.error,outboxQ.error,campaignsQ.error,versionsQ.error,accessQ.error,bindingsQ.error,providersQ.error,credentialsQ.error,legalQ.error,adminsQ.error].find(Boolean);
  if(queryError)throw queryError;

  const checks:Check[]=[];
  const controls=controlsQ.data||[];
  for(const key of ['MATCHING','WORK','PAYOUT','MESSAGING','REFERRAL']){
   const c=controls.find(x=>x.subsystem===key);
   checks.push({key:`control_${key.toLowerCase()}`,label:`${key} subsystem enabled`,pass:c?.enabled===true,blocking:key!=='REFERRAL',detail:c?.enabled?'Enabled':c?.reason||'Paused'});
  }
  checks.push({key:'payout_reconciliation',label:'No unresolved payout outcomes',pass:(payoutQ.data||[]).length===0,blocking:true,detail:`${(payoutQ.data||[]).length} UNKNOWN/MANUAL_REVIEW attempt(s)`});
  checks.push({key:'message_dead_letters',label:'No dead-letter lifecycle messages',pass:(outboxQ.data||[]).length===0,blocking:false,detail:`${(outboxQ.data||[]).length} dead-letter message(s)`});

  const envChecks=[
   ['env_supabase','Supabase public configuration',Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),'NEXT_PUBLIC_SUPABASE_URL + publishable key'],
   ['env_service','Supabase service role',Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),'SUPABASE_SERVICE_ROLE_KEY'],
   ['env_site','Canonical site URL',Boolean(process.env.NEXT_PUBLIC_SITE_URL),'NEXT_PUBLIC_SITE_URL'],
   ['env_resend','Lifecycle email provider',Boolean(process.env.RESEND_API_KEY),'RESEND_API_KEY'],
   ['env_worker','Internal/cron worker secret',Boolean(process.env.PAIRVOICE_INTERNAL_SECRET||process.env.CRON_SECRET),'PAIRVOICE_INTERNAL_SECRET or CRON_SECRET'],
   ['env_crypto','Credential encryption key',Boolean(process.env.PAIRVOICE_CREDENTIAL_ENCRYPTION_KEY),'PAIRVOICE_CREDENTIAL_ENCRYPTION_KEY'],
   ['env_owner','Owner bootstrap identity',Boolean(process.env.PAIRVOICE_OWNER_EMAIL),'PAIRVOICE_OWNER_EMAIL'],
   ['env_paypal','PayPal Payouts credentials',Boolean(process.env.PAYPAL_CLIENT_ID&&process.env.PAYPAL_CLIENT_SECRET&&process.env.PAYPAL_WEBHOOK_ID),'PAYPAL_CLIENT_ID + PAYPAL_CLIENT_SECRET + PAYPAL_WEBHOOK_ID']
  ] as const;
  for(const [key,label,pass,detail] of envChecks)checks.push({key,label,pass,blocking:true,detail:pass?'Configured':`Missing ${detail}`});
  checks.push({key:'owner_available',label:'Active super administrator',pass:(adminsQ.data||[]).some(a=>a.role==='SUPER_ADMIN'),blocking:true,detail:(adminsQ.data||[]).some(a=>a.role==='SUPER_ADMIN')?'Configured':'Owner provisioning required'});
  checks.push({key:'admin_bootstrap',label:'At least one active administrator',pass:(adminsQ.data||[]).length>0,blocking:true,detail:`${(adminsQ.data||[]).length} active administrator(s)`});

  const versions=versionsQ.data||[],access=accessQ.data||[],bindings=bindingsQ.data||[],providers=providersQ.data||[],credentials=credentialsQ.data||[],legal=legalQ.data||[];
  for(const locale of ['en','es'])for(const key of ['PRIVACY','TERMS']){const ok=legal.some(d=>d.scope==='SITE'&&d.document_key===key&&d.locale===locale);checks.push({key:'legal_site_'+key+'_'+locale,label:'Published site '+key+' ('+locale+')',pass:ok,blocking:true,detail:ok?'Published':'Missing reviewed published document'});}
  for(const campaign of campaignsQ.data||[]){
   const version=versions.find(v=>v.campaign_id===campaign.id);
   const ca=access.find(a=>a.campaign_id===campaign.id);
   const workBinding=version?bindings.find(b=>b.campaign_version_id===version.id&&b.purpose==='WORK'):null;
   const workProvider=workBinding?providers.find(p=>p.id===workBinding.provider_id):null;
   checks.push({key:`campaign_${campaign.slug}_published`,label:`${campaign.name}: published version`,pass:Boolean(version),blocking:true,detail:version?'Published':'No published version'});
   checks.push({key:`campaign_${campaign.slug}_work`,label:`${campaign.name}: active work provider`,pass:Boolean(workProvider&&workProvider.status==='ACTIVE'),blocking:true,detail:workProvider?.provider_key||'No active WORK binding'});
   if(String(campaign.provider||'').toUpperCase()==='FUNCROWD'){
    const hasMobileLaunch=Boolean(ca?.android_launch_url&&ca?.ios_launch_url);
    checks.push({key:`campaign_${campaign.slug}_launch`,label:`${campaign.name}: mobile provider destinations`,pass:isMobileDestinationConfigured(ca),blocking:true,detail:ca?.launch_url?'Campaign launch configured':hasMobileLaunch?'Android + iPhone destinations configured':'Missing provider destinations'});
   }
   if(version?.invitation_code_mode&&version.invitation_code_mode!=='NONE'){
    checks.push({key:'scope_'+campaign.slug,label:campaign.name+': confirmed invitation scope',pass:version.invitation_code_scope_confirmed===true,blocking:true,detail:version.invitation_code_scope_confirmed?'Confirmed':'Organizer confirmation required'});
    checks.push({key:`campaign_${campaign.slug}_code`,label:`${campaign.name}: invitation code`,pass:Boolean(ca?.invitation_code),blocking:true,detail:ca?.invitation_code?'Configured':'Missing invitation code'});
   }
   if(version){const campaignDocs=legal.filter(d=>d.scope==='CAMPAIGN'&&d.campaign_version_id===version.id);for(const key of ['CAMPAIGN_TERMS','PARTICIPANT_CONSENT']){const ok=campaignDocs.some(d=>d.document_key===key&&d.locale===version.language_code);checks.push({key:`campaign_${campaign.slug}_${key.toLowerCase()}`,label:`${campaign.name}: ${key.toLowerCase().replaceAll('_',' ')}`,pass:ok,blocking:true,detail:ok?'Published':'Missing reviewed published document'});}}
   const credentialBindings=version?bindings.filter(b=>b.campaign_version_id===version.id&&b.purpose==='CREDENTIAL'):[];
   if(credentialBindings.length){
    const available=credentialBindings.reduce((sum,b)=>sum+credentials.filter(c=>c.provider_id===b.provider_id&&c.campaign_id===campaign.id).length,0);
    checks.push({key:`campaign_${campaign.slug}_credentials`,label:`${campaign.name}: credential inventory`,pass:available>0,blocking:true,detail:`${available} available credential(s)`});
   }
  }

  const blockingFailures=checks.filter(c=>c.blocking&&!c.pass);
  return {ready:blockingFailures.length===0,blockingFailures:blockingFailures.length,checks};
}
