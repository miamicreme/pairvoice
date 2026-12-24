import {NextRequest,NextResponse} from 'next/server';
import {requireAdmin} from '../../../../../../lib/admin-server';
import {campaignDestinationPatch} from '../../../../../../lib/funcrowd-phase1';

const allowedRevealStates=new Set(['PARTNER_PENDING','PAIRED','READY','IN_PROGRESS']);
const storeFallbacks={
 android:'https://play.google.com/store/apps/details?id=com.magicdata.magiccollection',
 ios:'https://apps.apple.com/us/app/funcrowd/id1574837524'
};

export async function GET(_req:NextRequest,{params}:{params:Promise<{slug:string}>}){
 const admin=await requireAdmin(['SUPER_ADMIN','OPERATIONS']);
 if(!admin)return NextResponse.json({error:'Forbidden'},{status:403});
 try{
  const {slug}=await params;
  const {data:campaign,error:campaignError}=await admin.db.from('campaigns').select('id,slug,name,provider').eq('slug',slug).maybeSingle();
  if(campaignError)throw campaignError;if(!campaign)return NextResponse.json({error:'Campaign not found'},{status:404});
  const {data,error}=await admin.db.from('campaign_access')
   .select('provider,invitation_code,launch_url,android_launch_url,ios_launch_url,reveal_state,updated_at')
   .eq('campaign_id',campaign.id).maybeSingle();
  if(error)throw error;
  return NextResponse.json({campaign,access:data?{
   provider:data.provider,invitationCode:data.invitation_code,launchUrl:data.launch_url,
   androidLaunchUrl:data.android_launch_url,iosLaunchUrl:data.ios_launch_url,
   revealState:data.reveal_state,updatedAt:data.updated_at
  }:null,storeFallbacks});
 }catch(e){console.error(e);return NextResponse.json({error:'Unable to load campaign access.'},{status:500})}
}

export async function PATCH(req:NextRequest,{params}:{params:Promise<{slug:string}>}){
 const admin=await requireAdmin(['SUPER_ADMIN','OPERATIONS']);
 if(!admin)return NextResponse.json({error:'Forbidden'},{status:403});
 try{
  const {slug}=await params,body=await req.json();
  const provider=String(body.provider||'').trim().toUpperCase();
  const invitationCode=String(body.invitationCode||'').trim().toUpperCase()||null;
  let destinations:Record<string,string|null>;
  try{destinations=campaignDestinationPatch(body)}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Invalid destination.'},{status:400})}
  const revealState=String(body.revealState||'READY').trim().toUpperCase();
  if(!provider)return NextResponse.json({error:'Provider is required.'},{status:400});
  if(!allowedRevealStates.has(revealState))return NextResponse.json({error:'Invalid reveal state.'},{status:400});
  const {data:campaign,error:campaignError}=await admin.db.from('campaigns').select('id,slug,name').eq('slug',slug).maybeSingle();
  if(campaignError)throw campaignError;if(!campaign)return NextResponse.json({error:'Campaign not found'},{status:404});
  // PATCH must not null previously configured destinations when older clients omit them.
  const {data:existing,error:existingError}=await admin.db.from('campaign_access').select('campaign_id').eq('campaign_id',campaign.id).maybeSingle();
  if(existingError)throw existingError;
  const row={
   campaign_id:campaign.id,provider,
   ...(Object.prototype.hasOwnProperty.call(body,'invitationCode')?{invitation_code:invitationCode}:{}),
   ...destinations,
   reveal_state:revealState,updated_at:new Date().toISOString()
  };
  const mutation=existing?admin.db.from('campaign_access').update(row).eq('campaign_id',campaign.id):admin.db.from('campaign_access').insert(row);
  const {data,error}=await mutation
   .select('provider,invitation_code,launch_url,android_launch_url,ios_launch_url,reveal_state,updated_at').single();
  if(error)throw error;
  await admin.db.from('audit_events').insert({
   actor_user_id:admin.user.id,actor_label:`ADMIN:${admin.role}`,role:admin.role,
   operation:'CAMPAIGN_ACCESS_UPDATED',resource_type:'CAMPAIGN',resource_id:campaign.id,
   after_data:{
    provider,reveal_state:revealState,has_invitation_code:Boolean(data.invitation_code),has_launch_url:Boolean(data.launch_url),
    has_android_launch_url:Boolean(data.android_launch_url),has_ios_launch_url:Boolean(data.ios_launch_url)
   },
   reason:String(body.reason||'Campaign access configuration updated')
  });
  return NextResponse.json({ok:true,access:{
   provider:data.provider,invitationCode:data.invitation_code,launchUrl:data.launch_url,
   androidLaunchUrl:data.android_launch_url,iosLaunchUrl:data.ios_launch_url,
   revealState:data.reveal_state,updatedAt:data.updated_at
  }});
 }catch(e){console.error(e);return NextResponse.json({error:'Unable to update campaign access.'},{status:500})}
}
