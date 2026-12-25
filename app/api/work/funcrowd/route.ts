import {NextRequest,NextResponse} from 'next/server';
import {sessionClient,serviceClient} from '../../../../lib/supabase-server';
import {campaignVisible} from '../../../../lib/qa-campaign';
import {isFunCrowd} from '../../../../lib/funcrowd-phase1';
import {cleanSetup,cleanSessions,type Guidance} from '../../../../lib/funcrowd-guidance';
export const dynamic='force-dynamic';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
async function context(req:NextRequest,pairId:string){
 const auth=await sessionClient(),{data,error}=await auth.auth.getUser();
 if(error||!data.user)return null;
 const db=serviceClient(),{data:pair,error:pairError}=await db.from('pairs').select('campaign_id,campaign_version_id').eq('id',pairId).maybeSingle();
 if(pairError||!pair)return null;
 const [{data:campaign,error:ce},{data:version,error:ve}]=await Promise.all([
  db.from('campaigns').select('slug,provider').eq('id',pair.campaign_id).maybeSingle(),
  db.from('campaign_versions').select('rules').eq('id',pair.campaign_version_id).maybeSingle()
 ]);
 if(ce||ve||!campaign||!version||!isFunCrowd(campaign.provider)||!campaignVisible(campaign.slug,version.rules,req.headers.get('host')))return null;
 return {db,userId:data.user.id};
}
function failure(message:string){
 const code=['guidance_forbidden','guidance_readonly','guidance_stale_attempt','guidance_conflict','guidance_duplicate_topic','guidance_invalid_upload','guidance_invalid'].find(k=>message.includes(k))||'guidance_unavailable';
 return reply({code},code==='guidance_forbidden'?403:code==='guidance_unavailable'?503:409);
}
export async function GET(req:NextRequest){
 try{
  const pairId=req.nextUrl.searchParams.get('pairId')||'';if(!uuid.test(pairId))return reply({code:'guidance_invalid'},400);
  const ctx=await context(req,pairId);if(!ctx)return reply({code:'guidance_forbidden'},403);
  const {data,error}=await ctx.db.rpc('read_funcrowd_guidance',{p_auth_user_id:ctx.userId,p_pair_id:pairId});
  if(error)return failure(error.message);
  return reply(data||{});
 }catch{return reply({code:'guidance_unavailable'},503)}
}
export async function POST(req:NextRequest){
 try{
  const b=await req.json().catch(()=>null),pairId=typeof b?.pairId==='string'?b.pairId:'';
  if(!uuid.test(pairId)||!['setup','attempt'].includes(b?.phase)||!Number.isInteger(b?.revision)||b.revision<0)return reply({code:'guidance_invalid'},400);
  const ctx=await context(req,pairId);if(!ctx)return reply({code:'guidance_forbidden'},403);
  const {data,error}=await ctx.db.rpc('read_funcrowd_guidance',{p_auth_user_id:ctx.userId,p_pair_id:pairId});
  if(error)return failure(error.message);
  const g=data as Guidance;
  if(b.phase==='attempt'&&(!g.run||b.runId!==g.run.id||b.attempt!==g.run.attempt))return failure('guidance_stale_attempt');
  const setup=b.phase==='setup'?cleanSetup(b.payload):null,sessions=b.phase==='attempt'?cleanSessions(b.payload?.sessions,g.campaign):null;
  if(b.phase==='setup'?!setup:!sessions)return reply({code:'guidance_invalid'},400);
  const saved=await ctx.db.rpc('save_funcrowd_guidance',{
   p_auth_user_id:ctx.userId,p_pair_id:pairId,p_phase:b.phase,p_run_id:b.phase==='attempt'?g.run?.id:null,p_attempt:b.phase==='attempt'?g.run?.attempt:null,
   p_expected_revision:b.revision,p_payload:b.phase==='setup'?setup:{sessions}
  });
  if(saved.error)return failure(saved.error.message);
  return reply(saved.data||{});
 }catch{return reply({code:'guidance_unavailable'},503)}
}
