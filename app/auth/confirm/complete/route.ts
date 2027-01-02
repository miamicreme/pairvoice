import {NextRequest,NextResponse} from 'next/server';
import {sessionClient,serviceClient} from '../../../../lib/supabase-server';
import {safeReturnPath,languageFromReturnPath,signinPath,signupFromNext} from '../../../../lib/locale-navigation';
import {isAdminPageReturn,isAuthorizedAdmin,isConfiguredOwnerEmail} from '../../../../lib/admin-access';

function origin(req:NextRequest){const configured=(process.env.NEXT_PUBLIC_SITE_URL||'').replace(/\/$/,'');return configured&&!/localhost/i.test(configured)?configured:req.nextUrl.origin}
export async function POST(req:NextRequest){
 const base=origin(req);
 let next='/dashboard',lang:'en'|'es'='en';
 try{
  const form=await req.formData(),tokenHash=String(form.get('token_hash')||''),type=form.get('type')==='signup'?'signup':'magiclink';
  next=safeReturnPath(form.get('next'));lang=languageFromReturnPath(next,form.get('lang'),req.headers.get('accept-language')||'');
  if(!tokenHash)return NextResponse.redirect(new URL(signinPath(next,lang,'invalid'),base),303);

  const auth=await sessionClient();
  const verified=await auth.auth.verifyOtp({token_hash:tokenHash,type} as any);
  if(verified.error||!verified.data.user?.id||!verified.data.user.email)throw verified.error||new Error('Authenticated identity missing');

  const user=verified.data.user,email=String(verified.data.user.email).trim().toLowerCase();
  const trusted=serviceClient();
  if(isAdminPageReturn(next)){
   const {data:membership,error:membershipError}=await trusted.from('admin_memberships').select('role,active').eq('user_id',user.id).maybeSingle();
   if(membershipError)throw membershipError;
   if(isAuthorizedAdmin(membership)||(user.email_confirmed_at&&isConfiguredOwnerEmail(email,process.env.PAIRVOICE_OWNER_EMAIL)))return NextResponse.redirect(new URL(next,base),303);
   // A non-admin can never get an admin session by requesting an admin return path.
   // Continue the regular participant claim if appropriate; the admin layout denies access.
  }
  const {data:participant,error:lookupError}=await trusted.from('participants').select('id,auth_user_id').eq('email',email).maybeSingle();
  if(lookupError)throw lookupError;
  if(!participant){
   await auth.auth.signOut({scope:'local'});
   return NextResponse.redirect(new URL(signupFromNext(next,lang),base),303);
  }
  if(participant.auth_user_id&&participant.auth_user_id!==user.id){
   console.error('AUTH_IDENTITY_CONFLICT',{participantId:participant.id,userId:user.id});
   await auth.auth.signOut({scope:'local'});
   return NextResponse.redirect(new URL(signinPath(next,lang,'identity-conflict'),base),303);
  }

  // Claim through the authenticated RPC first so RLS/business invariants remain
  // authoritative. Then verify the durable link before allowing dashboard access.
  const {error:claimError}=await auth.rpc('claim_pairvoice_identity_self');
  if(claimError)throw claimError;
  const {data:claimed,error:verifyError}=await trusted.from('participants').select('auth_user_id').eq('id',participant.id).single();
  if(verifyError||claimed?.auth_user_id!==user.id)throw verifyError||new Error('Identity claim did not persist');

  return NextResponse.redirect(new URL(next,base),303);
 }catch(e){
  try{const auth=await sessionClient();await auth.auth.signOut({scope:'local'})}catch{}
  console.error('auth confirmation failure',e);
  return NextResponse.redirect(new URL(signinPath(next,lang,'failed'),base),303);
 }
}
