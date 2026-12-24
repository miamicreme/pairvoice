import {NextRequest,NextResponse} from 'next/server';
import {requireAdmin} from '../../../../lib/admin-server';
import {clientApprovalEvidenceRequired,hasClientApprovalEvidence} from '../../../../lib/funcrowd-phase1';

const stages=new Set(['INTERNAL','CLIENT']);
const decisions=new Set(['PENDING','APPROVED','REWORK_REQUIRED','REJECTED']);

export async function POST(req:NextRequest){
 const admin=await requireAdmin(['SUPER_ADMIN','QA_REVIEWER','OPERATIONS']);
 if(!admin)return NextResponse.json({error:'Forbidden'},{status:403});
 try{
  const b=await req.json(),stage=String(b.stage||'').toUpperCase(),decision=String(b.decision||'').toUpperCase();
  if(!b.pairId||!stages.has(stage)||!decisions.has(decision)||!b.idempotencyKey)
   return NextResponse.json({error:'pairId, valid stage/decision, and idempotencyKey are required.'},{status:400});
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
