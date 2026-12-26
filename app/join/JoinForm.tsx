'use client';
import {FormEvent,useEffect,useMemo,useRef,useState} from 'react';
import {trackFunnelEvent} from '../../lib/funnel';
import {normalizePhone} from '../../lib/validation';
import {signupFieldErrors, localizedOpportunityName, signupEmailFailure} from '../../lib/signup-ux';
import type {PublicOpportunity} from '../../lib/public-marketplace';
import './signup.css';
import {dashboardPath,signinPath,localPath,type initialJoin} from '../../lib/locale-navigation';

type Opportunity=PublicOpportunity;

const countryName=(c:string,es:boolean)=>({US:es?'Estados Unidos':'United States',ES:es?'España':'Spain',CA:es?'Canadá':'Canada',GB:es?'Reino Unido':'United Kingdom',AU:'Australia'} as Record<string,string>)[c]||c;
const money=(c:number,x:string)=>{try{return new Intl.NumberFormat('en-US',{style:'currency',currency:x,maximumFractionDigits:0}).format(c/100)}catch{return'$'+Math.round(c/100)}};

export default function JoinForm({initial,initialOpportunity}:{initial:ReturnType<typeof initialJoin>;initialOpportunity:Opportunity|null}){
 const {campaign,partnerCode,lang}=initial;
 const[ops,setOps]=useState<Opportunity[]>(initialOpportunity?[initialOpportunity]:[]),[catalogFailed,setCatalogFailed]=useState(false),[catalogRetry,setCatalogRetry]=useState(0);
 const submitting=useRef(false),resending=useRef(false);
 const[leadOnly,setLeadOnly]=useState(false),[market,setMarket]=useState<'US'|'ES'>(initial.market);const[busy,setBusy]=useState(false),[error,setError]=useState(''),[errorCode,setErrorCode]=useState(''),[fieldErrors,setFieldErrors]=useState<Record<string,string>>({}),[done,setDone]=useState(false),[magicSent,setMagicSent]=useState(false),[submittedEmail,setSubmittedEmail]=useState(''),[resendBusy,setResendBusy]=useState(false),[resendMessage,setResendMessage]=useState(''),[resendCooldown,setResendCooldown]=useState(0);
 useEffect(()=>{
  document.documentElement.lang=lang;
  let active=true;
  if(!initialOpportunity&&campaign){setCatalogFailed(false);fetch('/api/opportunities').then(r=>r.ok?r.json():Promise.reject()).then(d=>{if(active){const list=Array.isArray(d.opportunities)?d.opportunities:[];setOps(list);setCatalogFailed(!!campaign&&!list.some((o:Opportunity)=>o.slug===campaign));}}).catch(()=>{if(active)setCatalogFailed(true)});}
  if(catalogRetry===0)trackFunnelEvent('signup_started',{campaign_slug:campaign||'general',surface:'production_join'});
  return()=>{active=false};
 },[campaign,lang,initialOpportunity,catalogRetry]);
 useEffect(()=>{if(resendCooldown<=0)return;const t=window.setInterval(()=>setResendCooldown(v=>v<=1?0:v-1),1000);return()=>window.clearInterval(t)},[resendCooldown]);
 const selected=useMemo(()=>ops.find(o=>o.slug===campaign)||null,[ops,campaign]);
 const es=lang==='es';
 const t=es?{
  title:campaign?'Únete a este proyecto':'Únete a la lista de acceso anticipado',lead:campaign?'Tu proyecto ya está seleccionado. Crea tu cuenta, confirma los datos básicos y comprueba si calificas antes de grabar.':'Regístrate gratis para recibir noticias sobre proyectos de voz compatibles. La inscripción no garantiza trabajo ni pago.',
  first:'Nombre',email:'Correo electrónico',phone:'Número de teléfono',phoneHelp:'Lo usaremos para coordinación del proyecto, recordatorios y opciones como WhatsApp/SMS.',country:'País',language:'Idioma',age:'Confirmo que tengo 18 años o más.',consent:'Acepto recibir comunicaciones relacionadas con mi cuenta PairVoice y mis proyectos por correo electrónico, SMS y WhatsApp usando los datos que proporciono.',consentFine:'Pueden aplicarse tarifas de mensajes y datos. La frecuencia de los mensajes varía. Responde STOP a un SMS para dejar de recibir SMS. Los mensajes promocionales, si se ofrecen, requerirán consentimiento por separado y no son necesarios para crear una cuenta ni calificar para un proyecto.',terms:'Términos',privacy:'Privacidad',fixed:'Ya configurado por este proyecto',resend:'Reenviar enlace',resent:'Nuevo enlace enviado.',sending:'Enviando…',
  button:campaign?'Registrarme gratis':'Unirme a la lista',saving:'Creando cuenta…',done:'Revisa tu correo.',next:'PairVoice envió el enlace. La entrega puede tardar un momento; revisa también Spam/No deseado. Si usaste Ocultar mi correo de Apple y no aparece, vuelve a intentarlo con tu correo directo.',
  back:'Volver a proyectos',signin:'¿Ya tienes cuenta? Entrar',partner:'Compañero requerido',payout:'Pago por pareja aprobada'
 }:{
  title:campaign?'Join this gig':'Join the PairVoice early-access list',lead:campaign?'Your gig is already selected. Create your account, confirm the basics, and check your eligibility before you record.':'Register free to hear about compatible voice opportunities. Joining the list does not guarantee work or payment.',
  first:'First name',email:'Email address',phone:'Phone number',phoneHelp:'We use this for gig coordination, reminders, and options like WhatsApp/SMS.',country:'Country',language:'Language',age:'I confirm I am 18 or older.',consent:'I agree to receive PairVoice account- and gig-related communications by email, SMS, and WhatsApp using the contact information I provide.',consentFine:'Message and data rates may apply. Message frequency varies. Reply STOP to an SMS to opt out of SMS. Promotional marketing, if offered, requires separate consent and is not required to create an account or qualify for a gig.',terms:'Terms',privacy:'Privacy',fixed:'Already set by this gig',resend:'Resend link',resent:'New link sent.',sending:'Sending…',
  button:campaign?'Sign up free':'Join early-access list',saving:'Creating account…',done:'Check your email.',next:'PairVoice sent the link. Delivery can take a moment; check Spam/Junk too. If you used Apple Hide My Email and it does not appear, retry with your direct email address.',
  back:'Back to gigs',signin:'Already have an account? Sign in',partner:'Partner required',payout:'Payout per approved pair'
 };
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(submitting.current)return;setError('');setErrorCode('');setFieldErrors({});setMagicSent(false);
  if(campaign&&!selected){setError(es?'No se pudo cargar el proyecto. Vuelve a intentarlo.':'Unable to load the gig. Please try again.');return;}
  const form=e.currentTarget,f=new FormData(form),email=String(f.get('email')||'').trim(),firstName=String(f.get('first_name')||'').trim(),phoneRaw=String(f.get('phone')||'').trim();
  const countryCode=String(f.get('country')||selected?.countryCode||market),phone=normalizePhone(phoneRaw,countryCode);
  const nextErrors=signupFieldErrors({firstName,email,phoneRaw,countryCode,requiresAge:!!campaign,age:f.get('age')==='on',consent:f.get('consent')==='on',lang});
  if(Object.keys(nextErrors).length){setFieldErrors(nextErrors);const first=Object.keys(nextErrors)[0];form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();return;}
  submitting.current=true;setBusy(true);
  try{
   if(campaign){
    const r=await fetch('/api/signup',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
     campaign,firstName,email,phone,countryCode,
     languageCode:String(f.get('language')||selected?.languageCode||''),is18Plus:f.get('age')==='on',consent:f.get('consent')==='on',
     ref:new URLSearchParams(location.search).get('ref'),partnerCode:partnerCode||undefined
    })});
    const d=await r.json();if(!r.ok){const code=String(d.code||'');setErrorCode(code);if(code==='INVALID_PHONE'){setFieldErrors({phone:es?'Escribe un número de teléfono válido para este país.':d.error});document.getElementById('join-phone')?.focus();return}if(code==='INVALID_EMAIL'){setFieldErrors({email:es?'Escribe un correo electrónico válido.':d.error});document.getElementById('join-email')?.focus();return}if(code==='ALREADY_ENROLLED'){
      await finishCampaignSignup(email,false);return;
     }throw new Error(es?(code==='PHONE_ALREADY_REGISTERED'?'Ese teléfono ya está asociado a otra cuenta. Entra con esa cuenta o usa otro número.':'No se pudo crear la cuenta. Inténtalo de nuevo.'):d.error||'Unable to create account.');}
   }else{
    const locale=navigator.language||'en-US';
    const r=await fetch('/api/lead',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
     first_name:firstName,email,phone,consent:f.get('consent')==='on',market_code:countryCode,language:lang,
     detected_locale:locale,detected_languages:Array.from(navigator.languages||[]),source:'production_join',
     marketing_campaign_key:'account_creation',landing_path:location.pathname,referrer:document.referrer||null
    })});
    const d=await r.json();if(!r.ok)throw new Error(es?'No se pudo crear la cuenta. Inténtalo de nuevo.':d.error||'Unable to create account.');
   }
   if(!campaign){setSubmittedEmail(email);setLeadOnly(true);setMagicSent(false);setDone(true);trackFunnelEvent('signup_completed',{campaign_slug:'general',surface:'production_join',mode:'early_access_lead'});return;}
   trackFunnelEvent('signup_completed',{campaign_slug:campaign,surface:'production_join'});
   await finishCampaignSignup(email,true);
  }catch(err){setError(err instanceof Error?err.message:'Unable to create account.')}
  finally{submitting.current=false;setBusy(false)}
 }

 async function finishCampaignSignup(email:string,created:boolean){
  // Registration is already saved. Email failures must not send the user back through signup.
  setSubmittedEmail(email);setDone(true);setMagicSent(false);setResendBusy(true);setResendMessage('');resending.current=true;
  try{
   const r=await fetch('/api/auth/magic-link',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,next:dashboardPath(campaign,partnerCode,lang),intent:'signup',lang})});
   if(!r.ok){setResendCooldown(r.status===429?900:30);throw new Error(signupEmailFailure(lang,r.status,created));}
   setMagicSent(true);setResendCooldown(60);
  }catch(err){setResendMessage(err instanceof Error&&err.message===signupEmailFailure(lang,429,created)?err.message:signupEmailFailure(lang,0,created));setResendCooldown(v=>v||30)}
  finally{resending.current=false;setResendBusy(false)}
 }

 async function resendMagicLink(){
  if(!submittedEmail||resending.current||resendCooldown>0)return;
  resending.current=true;setResendBusy(true);setResendMessage('');
  try{
   const next=dashboardPath(campaign,partnerCode,lang);
   const r=await fetch('/api/auth/magic-link',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:submittedEmail,next,intent:'signup',lang})});
   if(!r.ok){setResendCooldown(r.status===429?900:30);throw new Error(signupEmailFailure(lang,r.status,false));}
   setResendMessage(t.resent);setResendCooldown(60);setMagicSent(true);
  }catch(err){setResendMessage(err instanceof Error&&err.message===signupEmailFailure(lang,429,false)?err.message:signupEmailFailure(lang,0,false));setResendCooldown(v=>v||30)}
  finally{resending.current=false;setResendBusy(false)}
 }
 const signinHref=signinPath(dashboardPath(campaign,partnerCode,lang),lang);
 const homeHref=localPath('/',{lang});
 return <main className="prodJoin" lang={lang}>
  <nav className="pvnav"><a className="logo" href={homeHref}>PAIR<span>VOICE</span></a><div className="navright"><a className="navsignin" href={homeHref}>{t.back}</a><a className="navcta" href={signinHref}>{es?'Entrar':'Sign in'}</a></div></nav>
  <section className="joinShell" data-signup-experience="streamlined">
   {!campaign&&<div className="joinContext"><div className="eyebrow">{es?'CUENTA PAIRVOICE':'PAIRVOICE ACCOUNT'}</div><h1>{t.title}</h1><p>{t.lead}</p></div>}
   <div id="signup-form" className="joinAccountCard">{done?<div className="success"><div>✓</div><h2>{leadOnly?(es?'¡Estás en la lista!':'You’re on the early-access list!'):magicSent?t.done:(es?'Tu registro está guardado':'Your signup is saved')}</h2><p>{leadOnly?(es?'Hemos recibido tu interés. Te avisaremos cuando haya oportunidades compatibles. No necesitas grabar nada ahora.':'We received your registration interest. We’ll notify you when matching opportunities become available. No recording is needed now.'):magicSent?t.next:resendBusy?(es?'Estamos preparando tu enlace de acceso…':'Preparing your access link…'):(es?'Puedes solicitar el enlace de acceso sin volver a registrarte.':'You can request your access link without signing up again.')}</p>{submittedEmail&&<p className="sentTo">{leadOnly?(es?'Registrado con':'Registered with'):(magicSent?(es?'Enviado a':'Sent to'):(es?'Correo registrado':'Registered email'))} <strong>{submittedEmail}</strong></p>}{!leadOnly&&<button type="button" onClick={resendMagicLink} disabled={resendBusy||resendCooldown>0}>{resendBusy?t.sending:resendCooldown>0?t.resend+' ('+resendCooldown+'s)':(magicSent?t.resend:(es?'Enviar enlace de acceso':'Send access link'))+' →'}</button>}{resendMessage&&<p role="status" className="resendStatus">{resendMessage}</p>}</div>:
    <form noValidate onSubmit={submit} onChange={e=>{const target=e.target;if(!(target instanceof HTMLInputElement||target instanceof HTMLSelectElement))return;const name=target.name;if(name)setFieldErrors(old=>{if(!old[name])return old;const next={...old};delete next[name];return next})}}>{partnerCode&&<div className="partnerInviteBanner"><small>{es?'TU COMPAÑERO YA ESTÁ CONECTADO':'PARTNER INVITE READY'}</small><strong>{partnerCode}</strong><span>{es?'El código de tu compañero ya está aplicado. Solo continúa.':'Your partner’s code is already applied. Just continue.'}</span></div>}<div className="formTop"><span>PAIRVOICE</span><b>{es?'CUENTA':'ACCOUNT'}</b></div>{campaign&&<div className="signupOffer"><h1>{selected?localizedOpportunityName(selected.name,lang):t.title}</h1>{selected&&<><p><strong>{selected.participantPayoutCents!=null?money(selected.participantPayoutCents,selected.payoutCurrency):es?'Pago por confirmar':'Payout to be confirmed'}</strong> {t.payout}</p><p>{countryName(selected.countryCode,es)} · {selected.languageCode==='es'?(es?'Español':'Spanish'):selected.languageCode==='en'?(es?'Inglés':'English'):selected.languageCode.toUpperCase()} {selected.requiresPair&&' · '+t.partner}</p></>}<p>{es?'Regístrate gratis. Te enviaremos un enlace por correo. Trabajo y pago sujetos a requisitos y aprobación.':'Sign up free. We’ll email you an access link. Work and payment are subject to eligibility and approval.'}</p></div>}
     <label htmlFor="join-first-name">{t.first}<input id="join-first-name" name="first_name" required autoComplete="given-name" enterKeyHint="next" aria-invalid={!!fieldErrors.first_name} aria-describedby={fieldErrors.first_name?'join-error-first_name':undefined}/>{fieldErrors.first_name&&<small id="join-error-first_name" className="fieldError" role="alert">{fieldErrors.first_name}</small>}</label>
     <label htmlFor="join-email">{t.email}<input id="join-email" name="email" required type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} enterKeyHint="next" aria-invalid={!!fieldErrors.email} aria-describedby={fieldErrors.email?'join-error-email':undefined}/>{fieldErrors.email&&<small id="join-error-email" className="fieldError" role="alert">{fieldErrors.email}</small>}</label>
     <label htmlFor="join-phone">{t.phone}<input id="join-phone" name="phone" required type="tel" autoComplete="tel" inputMode="tel" enterKeyHint="next" placeholder={(selected?.countryCode||market)==='ES'?'+34 612 345 678':'+1 305 555 0123'} aria-invalid={!!fieldErrors.phone} aria-describedby={fieldErrors.phone?'join-error-phone':undefined}/>{fieldErrors.phone?<small id="join-error-phone" className="fieldError" role="alert">{fieldErrors.phone}</small>:<small className="fieldHelp">{t.phoneHelp}</small>}</label>
     {!campaign&&<label htmlFor="join-market">{t.country}<select id="join-market" name="country" value={market} onChange={e=>setMarket(e.target.value as 'US'|'ES')} required><option value="US">{es?'Estados Unidos':'United States'}</option><option value="ES">España</option></select></label>}
     {campaign&&<>
      <input type="hidden" name="country" value={selected?.countryCode||''}/>
      <input type="hidden" name="language" value={selected?.languageCode||''}/>
      
      <label className="check"><input name="age" type="checkbox" required aria-invalid={!!fieldErrors.age} aria-describedby={fieldErrors.age?'join-error-age':undefined}/><span>{t.age}{fieldErrors.age&&<small id="join-error-age" className="fieldError" role="alert">{fieldErrors.age}</small>}</span></label>
     </>}
     <label className="check consentCheck"><input name="consent" type="checkbox" required aria-invalid={!!fieldErrors.consent} aria-describedby={fieldErrors.consent?'join-error-consent':undefined}/><span>{t.consent}{fieldErrors.consent&&<small id="join-error-consent" className="fieldError" role="alert">{fieldErrors.consent}</small>}<small className="consentFinePrint">{t.consentFine} <a href={localPath('/terms',{lang})} target="_blank" rel="noreferrer">{t.terms}</a> · <a href={localPath('/privacy',{lang})} target="_blank" rel="noreferrer">{t.privacy}</a></small></span></label>
     {campaign&&!selected&&<p role="status">{catalogFailed?(es?'No se pudo cargar el proyecto. Inténtalo de nuevo.':'Unable to load this gig. Try again.'):(es?'Cargando proyecto…':'Loading gig…')}{catalogFailed&&<button className="signupRetry" type="button" onClick={()=>setCatalogRetry(n=>n+1)}>{es?'Reintentar':'Retry'}</button>}</p>}{error&&<div className="error" role="alert"><p>{error}</p>{errorCode==='PHONE_ALREADY_REGISTERED'&&<div className="identityRecovery"><button type="button" onClick={()=>{setError('');setErrorCode('');document.getElementById('join-phone')?.focus()}}>{es?'Usar otro número':'Use a different number'}</button><a href={signinHref}>{es?'Entrar a mi cuenta':'Sign in to my account'}</a></div>}</div>}<button type="submit" disabled={busy||!!campaign&&!selected}>{busy?t.saving:t.button+' →'}</button>
     <small>{es?'No necesitas tarjeta para crear una cuenta.':'No card required to create an account.'}</small>
    </form>}
    <a className="joinSigninLink" href={signinHref}>{t.signin}</a>
   </div>
  </section>
 </main>;
}
