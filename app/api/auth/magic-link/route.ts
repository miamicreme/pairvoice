import {createHash,randomBytes} from 'node:crypto';
import {NextRequest,NextResponse} from 'next/server';
import {serviceClient} from '../../../../lib/supabase-server';
import {isValidEmail,normalizeEmail} from '../../../../lib/validation';
import {sendAuthConfirmationEmail} from '../../../../lib/email';
import {safeReturnPath,languageFromReturnPath} from '../../../../lib/locale-navigation';
import {isAdminPageReturn,isConfiguredOwnerEmail} from '../../../../lib/admin-access';

function publicOrigin(req:NextRequest){
 const configured=(process.env.NEXT_PUBLIC_SITE_URL||'').replace(/\/$/,'');
 if(configured&&!/localhost/i.test(configured))return configured;
 return req.nextUrl.origin;
}
export async function POST(req:NextRequest){
 try{
  const b=await req.json(),email=normalizeEmail(b.email),next=safeReturnPath(b.next),lang=languageFromReturnPath(next,b.lang,req.headers.get('accept-language')||'');
  if(!isValidEmail(email))return NextResponse.json({error:'Enter a valid email.'},{status:400});
  const trusted=serviceClient();
  const {data:participant,error:participantError}=await trusted.from('participants').select('id,auth_user_id').eq('email',email).maybeSingle();
  if(participantError)throw participantError;
  // The database performs an atomic upsert so concurrent requests share limits.
  const emailKey=createHash('sha256').update(email).digest('hex');
  const {data:allowed,error:limitError}=await trusted.rpc('consume_auth_email_limit',{
   p_key:`email:${emailKey}`,p_max:4,p_window_seconds:900
  });
  if(limitError)throw limitError;
  if(!allowed)return NextResponse.json({error:'Too many sign-in emails. Try again in 15 minutes.'},{status:429,headers:{'Cache-Control':'no-store','Retry-After':'900'}});

  const signupIntent=b.intent==='signup';
  const recoveryIntent=b.intent==='recover-existing';
  // Pre-provisioned admin-only Auth users need not have participant records.
  // A new admin can never be created merely by requesting a link.
  if(!participant){
   if(recoveryIntent&&isAdminPageReturn(next)){
    const {data:adminExists,error:adminError}=await trusted.rpc('is_active_admin_email',{p_email:email});
    if(adminError)throw adminError;
    // Generic success avoids exposing whether an administrator exists.
    if(adminExists!==true&&!isConfiguredOwnerEmail(email,process.env.PAIRVOICE_OWNER_EMAIL))return NextResponse.json({ok:true,redirectHost:publicOrigin(req),scannerSafe:true},{headers:{'Cache-Control':'no-store'}});
   }else return NextResponse.json({error:'No PairVoice account exists for that email. Create your account first.',code:'PAIRVOICE_ACCOUNT_NOT_FOUND'},{status:404});
  }

  // Generate the Supabase token server-side but NEVER place the provider action_link
  // in email. Email scanners may GET our PairVoice landing page safely; only the
  // explicit POST on that page consumes the one-time token.
  let linkType:'magiclink'|'signup'='magiclink';
  if((signupIntent||recoveryIntent)&&participant&&!participant.auth_user_id)linkType='signup';
  const options={redirectTo:`${publicOrigin(req)}/dashboard`};
  // Supabase requires a password for signup link generation. Generate a unique
  // high-entropy server-only credential; participants still use the email link.
  const generated=await trusted.auth.admin.generateLink(linkType==='signup'
   ?{type:'signup',email,password:'Aa1!'+randomBytes(32).toString('hex'),options}
   :{type:'magiclink',email,options});
  let generatedData=generated.data;
  if(generated.error){
   const message=String(generated.error.message||'');
   // A participant can have an Auth user before auth_user_id has been claimed.
   // In that case signup generation reports that the user exists; retry as magiclink.
   if(linkType==='signup'&&/already|registered|exists/i.test(message)){
    const retry=await trusted.auth.admin.generateLink({type:'magiclink',email,options});
    if(retry.error)throw retry.error;
    generatedData=retry.data;
    linkType='magiclink';
   }else throw generated.error;
  }
  const tokenHash=generatedData?.properties?.hashed_token;
  if(!tokenHash)throw new Error('Auth provider did not return a token hash');

  const confirm=new URL('/auth/confirm',publicOrigin(req));
  confirm.searchParams.set('token_hash',tokenHash);
  confirm.searchParams.set('type',linkType);
  confirm.searchParams.set('next',next);
  confirm.searchParams.set('lang',lang);
  await sendAuthConfirmationEmail({to:email,confirmUrl:confirm.toString(),language:lang});
  return NextResponse.json({ok:true,redirectHost:publicOrigin(req),scannerSafe:true},{headers:{'Cache-Control':'no-store'}});
 }catch(e){
  console.error('scanner-safe auth route failure',e);
  return NextResponse.json({error:'Unable to send sign-in link.'},{status:500});
 }
}
