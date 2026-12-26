import {NextRequest,NextResponse} from 'next/server';
import {requireAdmin} from '../../../../../lib/admin-server';
export async function POST(req:NextRequest){
 const admin=await requireAdmin(['SUPER_ADMIN','OPERATIONS']);
 if(!admin)return NextResponse.json({error:'Forbidden'},{status:403});
 try{
 const body=await req.json(),id=String(body.campaignId||''),reason=String(body.reason||'').trim();
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||reason.length<5)return NextResponse.json({error:'Campaign ID and reason required.'},{status:400});
 if(body.action==='PAUSE'){
  const {data,error}=await admin.db.rpc('admin_pause_campaign',{p_actor:admin.user.id,p_campaign:id,p_reason:reason});
  return error?NextResponse.json({error:'Campaign pause rejected.'},{status:409}):NextResponse.json(data);
 }
 if(body.action==='COPY_DRAFT'){
  const slug=String(body.slug||'').trim(),name=String(body.name||'').trim();
  if(!/^[a-z0-9][a-z0-9-]{2,79}$/.test(slug)||name.length<3||name.length>150)return NextResponse.json({error:'Valid new slug and name required.'},{status:400});
  const {data,error}=await admin.db.rpc('admin_copy_campaign_draft',{p_actor:admin.user.id,p_source:id,p_slug:slug,p_name:name,p_reason:reason});
  return error?NextResponse.json({error:'Draft creation rejected; choose a published business campaign and a unique slug.'},{status:409}):NextResponse.json(data);
 }
 return NextResponse.json({error:'Unknown campaign action.'},{status:400});
 }catch{return NextResponse.json({error:'Unable to manage campaign.'},{status:503})}
}
