import {NextRequest,NextResponse} from 'next/server';
import {requireAdmin} from '../../../../lib/admin-server';
import {clientApprovalEvidenceRequired,hasClientApprovalEvidence,isFunCrowd} from '../../../../lib/funcrowd-phase1';

import {correctionTopics} from '../../../../lib/funcrowd-guidance';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const stages=new Set(['INTERNAL','CLIENT']);
const decisions=new Set(['PENDING','APPROVED','REWORK_REQUIRED','REJECTED']);

export async function GET(req:NextRequest){
 const admin=await requireAdmin(['SUPER_ADMIN','QA_REVIEWER','OPERATIONS']);
 if(!admin)return NextResponse.json({error:'Forbidden'},{status:403});
 try{
  const pairId=req.nextUrl.searchParams.get('pairId')||'';
  if(!uuid.test(pairId))return NextResponse.json({error:'Invalid pair.'},{status:400});
  const {data:pair,error:pe}=await admin.db.from('pairs').select('campaign_id,campaign_version_id,state').eq('id',pairId).maybeSingle();
  if(pe||!pair)return NextResponse.json({error:'Pair unavailable.'},{status:404});
  const [{data:campaign,error:ce},{data:version,error:ve},{data:run,error:re},{data:members,error:me}]=await Promise.all([
   admin.db.from('campaigns').select('provider').eq('id',pair.campaign_id).maybeSingle(),
   admin.db.from('campaign_versions').select('sessions_required').eq('id',pair.campaign_version_id).maybeSingle(),
   admin.db.from('work_provider_runs').select('id,attempt_number,state').eq('pair_id',pairId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(1).maybeSingle(),
   admin.db.from('pair_members').select('role,enrollment_id').eq('pair_id',pairId).eq('active',true)
  ]);
  if(ce||ve||re||me||!isFunCrowd(campaign?.provider)||!version||!run)return NextResponse.json({error:'Current FunCrowd attempt unavailable.'},{status:409});
  const {data:enrollments,error:ee}=await admin.db.from('campaign_enrollments').select('id,participant_id').in('id',(members||[]).map(m=>m.enrollment_id));
  if(ee)return NextResponse.json({error:'Unable to load members.'},{status:503});
  const roles=new Map((members||[]).map(m=>[m.enrollment_id,m.role]));
  const byId=new Map((enrollments||[]).map(e=>[e.participant_id,roles.get(e.id)]));
  const {data:reports,error:ge}=await admin.db.from('funcrowd_guidance_progress').select('participant_id,payload,updated_at').eq('pair_id',pairId).eq('phase_key',run.id+':'+run.attempt_number);
  if(ge)return NextResponse.json({error:'Unable to load reported sessions.'},{status:503});
  return NextResponse.json({runId:run.id,attempt:run.attempt_number,sessionCount:version.sessions_required,runState:run.state,reports:(reports||[]).filter(r=>byId.has(r.participant_id)).map(r=>({role:byId.get(r.participant_id),sessions:r.payload.sessions,updatedAt:r.updated_at}))},{headers:{'Cache-Control':'private, no-store'}});
 }catch{return NextResponse.json({error:'Unable to load current work evidence.'},{status:503})}
}

export async function POST(req:NextRequest){
 const admin=await requireAdmin(['SUPER_ADMIN','QA_REVIEWER','OPERATIONS']);
 if(!admin)return NextResponse.json({error:'Forbidden'},{status:403});
 try{
  const b=await req.json(),stage=String(b.stage||'').toUpperCase(),decision=String(b.decision||'').toUpperCase();
  if(!b.pairId||!stages.has(stage)||!decisions.has(decision)||!b.idempotencyKey)
   return NextResponse.json({error:'pairId, valid stage/decision, and idempotencyKey are required.'},{status:400});
  if(['REWORK_REQUIRED','REJECTED'].includes(decision)&&(typeof b.notes!=='string'||!b.notes.trim()||b.notes.length>4000))return NextResponse.json({error:'A review reason is required.'},{status:400});
  if(decision==='REWORK_REQUIRED'){
   const {data:pair,error:pe}=await admin.db.from('pairs').select('campaign_id,campaign_version_id').eq('id',String(b.pairId)).maybeSingle();
   if(pe||!pair)return NextResponse.json({error:'Unable to verify pair campaign.'},{status:409});
   const {data:campaign,error:ce}=await admin.db.from('campaigns').select('provider').eq('id',pair.campaign_id).maybeSingle();
   if(ce||!campaign)return NextResponse.json({error:'Unable to verify provider.'},{status:409});
   if(isFunCrowd(campaign.provider)){
    const {data:version,error:ve}=await admin.db.from('campaign_versions').select('sessions_required').eq('id',pair.campaign_version_id).maybeSingle();
    const topics=correctionTopics(b.correctionTopics,version?.sessions_required||0),instructions=typeof b.participantInstructions==='string'?b.participantInstructions.trim():'';
    if(ve||!uuid.test(String(b.runId||''))||!Number.isInteger(b.attempt)||b.attempt<1||!topics||!instructions||instructions.length>2000)return NextResponse.json({error:'Choose specific topics, current attempt and separate participant-facing correction instructions.'},{status:400});
    const {data,error}=await admin.db.rpc('record_funcrowd_rework',{p_pair_id:String(b.pairId),p_run_id:b.runId,p_attempt:b.attempt,p_stage:stage,p_notes:b.notes?String(b.notes):null,p_actor_user_id:admin.user.id,p_actor_label:'ADMIN:'+admin.role,p_idempotency_key:String(b.idempotencyKey),p_topics:topics,p_instructions:instructions});
    if(error)return NextResponse.json({error:'Unable to record the current correction. Refresh the work attempt.'},{status:409});
    return NextResponse.json(data);
   }
  }
  if(stage==='CLIENT'&&decision==='APPROVED'){
   const {data:pair,error:pairError}=await admin.db.from('pairs').select('campaign_id').eq('id',String(b.pairId)).maybeSingle();
   if(pairError||!pair)return NextResponse.json({error:'Unable to verify pair campaign.'},{status:409});
   const {data:campaign,error:campaignError}=await admin.db.from('campaigns').select('provider').eq('id',pair.campaign_id).maybeSingle();
   if(campaignError||!campaign||!campaign.provider)return NextResponse.json({error:'Unable to verify recording provider.'},{status:409});
   if(clientApprovalEvidenceRequired(campaign.provider,stage,decision)&&!hasClientApprovalEvidence(b.externalReference,b.notes))
    return NextResponse.json({error:'FunCrowd client approval requires the provider acceptance reference and confirmation notes for the current submission.'},{status:400});
  }
  const {data,error}=await admin.db.rpc('record_pair_review',{
   p_pair_id:String(b.pairId),p_stage:stage,p_decision:decision,
   p_notes:b.notes?String(b.notes):null,p_external_reference:b.externalReference?String(b.externalReference):null,
   p_actor_user_id:admin.user.id,p_actor_label:`ADMIN:${admin.role}`,p_idempotency_key:String(b.idempotencyKey)
  });
  if(error){console.error(error);return NextResponse.json({error:error.message},{status:409})}
  return NextResponse.json(data);
 }catch(e){console.error(e);return NextResponse.json({error:'Unable to record review.'},{status:500})}
}
