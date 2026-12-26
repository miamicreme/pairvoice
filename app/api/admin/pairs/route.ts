import {NextRequest,NextResponse} from 'next/server';
import {requireAdmin} from '../../../../lib/admin-server';
import {pageWindow,qaStates} from '../../../../lib/admin-console';
import {pairStates,type PairState} from '../../../../lib/workflow';

export async function GET(req:NextRequest){
 const admin=await requireAdmin(['SUPER_ADMIN','OPERATIONS','QA_REVIEWER','SUPPORT']);
 if(!admin)return NextResponse.json({error:'Forbidden'},{status:403});
 try{
  const {page,size,from,to}=pageWindow(req.nextUrl.searchParams.get('page'));
  const queue=req.nextUrl.searchParams.get('queue');
  const state=req.nextUrl.searchParams.get('state');
  const qa=queue==='qa'||admin.role==='QA_REVIEWER';
  let query=admin.db.from('pairs').select('id,public_code,state,campaign_id,created_at,updated_at',{count:'exact'});
  if(qa)query=query.in('state',[...qaStates]);
  else if(state&&pairStates.includes(state as PairState))query=query.eq('state',state);
  const pairQ=await query.order(qa?'updated_at':'created_at',{ascending:qa}).order('id',{ascending:true}).range(from,to);
  if(pairQ.error)throw pairQ.error;
  const pairs=pairQ.data||[],total=pairQ.count||0;
  if(!pairs.length)return NextResponse.json({pairs:[],page,size,total});
  const ids=pairs.map(p=>p.id),campaignIds=[...new Set(pairs.map(p=>p.campaign_id))];
  const [campaigns,members,assignments]=await Promise.all([
   admin.db.from('campaigns').select('id,slug,name,provider').in('id',campaignIds),
   admin.db.from('pair_members').select('pair_id,enrollment_id,role').in('pair_id',ids).eq('active',true),
   admin.role==='SUPER_ADMIN'||admin.role==='OPERATIONS'?admin.db.from('credential_assignments').select('pair_id,bundle_id,released_at,reserved_at').in('pair_id',ids).order('reserved_at',{ascending:false}):Promise.resolve({data:[],error:null})
  ]);
  if(campaigns.error||members.error||assignments.error)throw Error('Related rows unavailable.');
  const enrollmentIds=[...new Set((members.data||[]).map(m=>m.enrollment_id))],bundleIds=[...new Set((assignments.data||[]).map(a=>a.bundle_id))];
  const [enrollments,bundles]=await Promise.all([
   enrollmentIds.length?admin.db.from('campaign_enrollments').select('id,participant_id').in('id',enrollmentIds):Promise.resolve({data:[],error:null}),
   bundleIds.length?admin.db.from('credential_bundles').select('id,label,status').in('id',bundleIds):Promise.resolve({data:[],error:null})
  ]);
  if(enrollments.error||bundles.error)throw Error('Related rows unavailable.');
  const participantIds=[...new Set((enrollments.data||[]).map(e=>e.participant_id))];
  const people=participantIds.length?await admin.db.from('participants').select('id,first_name').in('id',participantIds):{data:[],error:null};
  if(people.error)throw people.error;
  const campaignMap=new Map((campaigns.data||[]).map(c=>[c.id,c]));
  const enrollmentMap=new Map((enrollments.data||[]).map(e=>[e.id,e.participant_id]));
  const participantMap=new Map((people.data||[]).map(p=>[p.id,p.first_name]));
  const bundleMap=new Map((bundles.data||[]).map(b=>[b.id,b]));
  return NextResponse.json({page,size,total,pairs:pairs.map(p=>{
   const a=(assignments.data||[]).find(x=>x.pair_id===p.id),bundle=a?bundleMap.get(a.bundle_id):null;
   return {id:p.id,publicCode:p.public_code,state:p.state,campaign:campaignMap.get(p.campaign_id)||null,members:(members.data||[]).filter(m=>m.pair_id===p.id).map(m=>({role:m.role,name:participantMap.get(enrollmentMap.get(m.enrollment_id))||'Unknown'})),credential:bundle&&a?{label:bundle.label,status:bundle.status,releasedAt:a.released_at}:null,createdAt:p.created_at,updatedAt:p.updated_at};
  })},{headers:{'Cache-Control':'private, no-store'}});
 }catch{return NextResponse.json({error:'Unable to load pair queue.'},{status:503})}
}
