import {NextRequest,NextResponse} from 'next/server';
import {sessionClient,serviceClient} from '../../../../lib/supabase-server';
import {isQaCampaign} from '../../../../lib/qa-campaign';

export const dynamic='force-dynamic';
const reply=(data:Record<string,unknown>,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(req:NextRequest){
 try{
  const auth=await sessionClient(),{data:user,error:authError}=await auth.auth.getUser();
  if(authError||!user.user)return reply({error:'Sign in required.'},401);
  const body=await req.json().catch(()=>null),slug=typeof body?.campaign==='string'?body.campaign.trim():'';
  if(!slug||slug.length>160||body?.is18Plus!==true||body?.consent!==true)return reply({error:'Campaign and explicit confirmations are required.'},400);
  const {data:p,error:profileError}=await auth.from('participants').select('id,first_name,email,phone,country_code,primary_language_code').eq('auth_user_id',user.user.id).eq('status','ACTIVE').maybeSingle();
  if(profileError)return reply({error:'Unable to verify profile.'},503);
  if(!p?.id||!p.email||!p.first_name||!p.phone||!p.country_code||!p.primary_language_code)return reply({error:'Complete your account profile first.'},400);
  const db=serviceClient();
  const {data:campaign,error:campaignError}=await db.from('campaigns').select('id,slug,campaign_versions(status,rules,country_code,language_code)').eq('slug',slug).eq('active',true).maybeSingle();
  if(campaignError)return reply({error:'Unable to verify campaign.'},503);
  const version=campaign?.campaign_versions?.find((v:{status:string})=>v.status==='PUBLISHED');
  if(!campaign||!version||isQaCampaign(slug,version.rules)||String(version.country_code).toUpperCase()!==String(p.country_code).toUpperCase()||String(version.language_code).toLowerCase()!==String(p.primary_language_code).toLowerCase())return reply({error:'Gig is unavailable or not compatible with your profile.'},400);
  // Use only the session-bound profile. Never trust email, phone, country, or identity in the request.
  const {data:result,error}=await db.rpc('register_campaign_participant',{
   p_campaign_slug:slug,p_first_name:p.first_name,p_email:p.email,p_phone:p.phone,p_country_code:p.country_code,p_language_code:p.primary_language_code,p_is_18_plus:true,p_consent:true,p_referral_code:null,p_marketing_consent:false
  });
  if(error){if(String(error.message).includes('already_enrolled'))return reply({error:'Already enrolled.'},409);console.error('returning enrollment failed',error.message);return reply({error:'Unable to enroll in this gig.'},400)}
  if(result?.ok!==true)return reply({error:'Unable to enroll in this gig.'},502);
  return reply({ok:true});
 }catch(e){console.error('returning enrollment failed',e);return reply({error:'Unable to enroll in this gig.'},500)}
}
