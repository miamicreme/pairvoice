import {campaignVisible} from '../../../../lib/qa-campaign';
import {NextRequest,NextResponse} from 'next/server';
import {sessionClient,serviceClient} from '../../../../lib/supabase-server';
import {workDevice,selectedWorkDestination} from '../../../../lib/work-access';
import {isFunCrowd} from '../../../../lib/funcrowd-phase1';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const codes:Record<string,string>={
 guidance_uploads_incomplete:'Save all verified FunCrowd uploads for the current attempt before reporting completion.',
 provider_launch_destination_missing:'Provider launch destination is not configured for this device.',
 readiness_gates_incomplete:'Work is paused until all readiness checks pass.',
 work_member_forbidden:'Forbidden',
 work_paused:'New work starts are temporarily paused.',
 stale_work_attempt:'This work attempt has changed. Reload the gig.',
 work_not_started:'Start the work before submitting.',
 pair_not_ready_for_work:'This pair is not ready for that action.',
 work_run_pair_state_mismatch:'This work status requires a support review.',
 active_work_run_missing:'This work status requires a support review.',
 work_provider_not_bound:'The work provider is not configured.',
 work_provider_changed:'The work provider has changed. Contact support.',
 work_run_not_found:'Work run not found.',
 invalid_work_transition:'That work transition is not allowed from the current state.'
};
function workError(message:string){
 const code=Object.keys(codes).find(key=>message.includes(key))||'work_update_failed';
 return NextResponse.json({code,error:codes[code]||'Unable to update work status.'},{status:code==='work_member_forbidden'?403:code==='work_paused'?503:409});
}
async function context(pairId:string,host:string|null){
 const auth=await sessionClient(),{data}=await auth.auth.getUser();
 if(!data.user)return null;
 const db=serviceClient();
 const {data:participant}=await db.from('participants').select('id').eq('auth_user_id',data.user.id).eq('status','ACTIVE').maybeSingle();
 if(!participant)return null;
 const {data:enrollments}=await db.from('campaign_enrollments').select('id').eq('participant_id',participant.id).eq('state','QUALIFIED');
 const ids=(enrollments||[]).map((e:{id:string})=>e.id);
 if(!ids.length)return null;
 const {data:member}=await db.from('pair_members').select('pair_id').eq('pair_id',pairId).in('enrollment_id',ids).eq('active',true).maybeSingle();
 if(!member)return null;
 const {data:pair,error:pairError}=await db.from('pairs').select('campaign_id,campaign_version_id').eq('id',pairId).maybeSingle();
 if(pairError||!pair)return null;
 const {data:campaign,error:campaignError}=await db.from('campaigns').select('slug,provider').eq('id',pair.campaign_id).maybeSingle();
 const {data:version,error:versionError}=await db.from('campaign_versions').select('rules').eq('id',pair.campaign_version_id).maybeSingle();
 if(campaignError||versionError||!campaign||!version||!campaignVisible(campaign.slug,version.rules,host))return null;
 return {db,participant,userId:data.user.id,provider:campaign.provider};
}

export async function GET(req:NextRequest){
 const pairId=req.nextUrl.searchParams.get('pairId')||'';
 if(!uuid.test(pairId))return NextResponse.json({error:'pairId is required.'},{status:400});
 const ctx=await context(pairId,req.headers.get('host'));if(!ctx)return NextResponse.json({error:'Forbidden'},{status:403});
 const {data,error}=await ctx.db.from('work_provider_runs').select('id,state,attempt_number').eq('pair_id',pairId).in('state',['READY','LAUNCHING','IN_PROGRESS','SUBMITTED','REWORK_REQUIRED','MANUAL_REVIEW']).order('created_at',{ascending:false}).limit(1).maybeSingle();
 if(error)return NextResponse.json({error:'Unable to load work access.'},{status:500});
 if(!data)return NextResponse.json({error:'Work access has not been prepared yet.'},{status:409});
 const {data:pair,error:pairError}=await ctx.db.from('pairs').select('state').eq('id',pairId).maybeSingle();
 if(pairError||!pair)return NextResponse.json({error:'Unable to load pair state.'},{status:500});
 return NextResponse.json({runId:data.id,state:data.state,pairState:pair.state,attemptNumber:data.attempt_number});
}

export async function POST(req:NextRequest){
 try{
  const b=await req.json(),pairId=String(b.pairId||''),runId=String(b.runId||''),action=String(b.action||'').toUpperCase();
  if(!uuid.test(pairId))return NextResponse.json({error:'pairId is required.'},{status:400});
  const ctx=await context(pairId,req.headers.get('host'));if(!ctx)return NextResponse.json({error:'Forbidden'},{status:403});
  const device=workDevice(req.headers.get('user-agent')||'');
  if(b.prepare===true){
   // The DB owns idempotency; never trust a caller-supplied key.
   const {data,error}=await ctx.db.rpc('prepare_pair_work_access',{p_pair_id:pairId,p_idempotency_key:'work:prepare:'+pairId});
   if(error){console.error('Work access prepare:',error.message);return workError(error.message)}
   return NextResponse.json({...data,selectedLaunchUrl:selectedWorkDestination(data,device,pairId)});
  }
  const attempt=Number(b.attemptNumber);
  if(!uuid.test(runId)||!['START','SUBMIT'].includes(action)||!Number.isInteger(attempt)||attempt<1)
   return NextResponse.json({error:'pairId, runId, attempt and START/SUBMIT action are required.'},{status:400});
  const {data,error}=action==='SUBMIT'&&isFunCrowd(ctx.provider)?await ctx.db.rpc('submit_funcrowd_guided',{
   p_auth_user_id:ctx.userId,p_pair_id:pairId,p_run_id:runId,p_attempt:attempt,p_device:device
  }):await ctx.db.rpc('participant_transition_work_provider_run',{
   p_participant_id:ctx.participant.id,p_pair_id:pairId,p_run_id:runId,p_action:action,p_attempt_number:attempt,p_device:device
  });
  if(error){console.error('Work access transition:',error.message);return workError(error.message)}
  return NextResponse.json(data);
 }catch(e){console.error(e);return NextResponse.json({error:'Unable to update work status.'},{status:500})}
}
