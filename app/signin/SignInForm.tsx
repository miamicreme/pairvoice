'use client';
import {FormEvent,useEffect,useState} from 'react';
import {localPath,signupFromNext,type UiLanguage} from '../../lib/locale-navigation';
export default function SignInForm({next,lang,authError}:{next:string;lang:UiLanguage;authError:string}){
 const es=lang==='es',failure=es?'No se pudo enviar el enlace de acceso.':'Unable to send sign-in link.';
 const [email,setEmail]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(authError?(es?'No se pudo confirmar el acceso. Solicita otro enlace.':'We could not confirm your access. Request a new link.'):''),[sent,setSent]=useState(false),[cooldown,setCooldown]=useState(0);
 useEffect(()=>{document.documentElement.lang=lang},[lang]);
 useEffect(()=>{if(cooldown<=0)return;const t=window.setInterval(()=>setCooldown(v=>v<=1?0:v-1),1000);return()=>window.clearInterval(t)},[cooldown]);
 async function submit(e:FormEvent){e.preventDefault();if(busy||cooldown>0)return;setBusy(true);setError('');
  try{
   const r=await fetch('/api/auth/magic-link',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,next,lang,intent:'recover-existing'})}),d=await r.json();
   if(!r.ok){
    if(r.status===429){setCooldown(Number(r.headers.get('Retry-After'))||60);setError(es?'Demasiados intentos. Revisa tu correo o inténtalo más tarde.':d.error||'A link was sent recently. Check your inbox or try again shortly.');return}
    setError(es?(d.code==='PAIRVOICE_ACCOUNT_NOT_FOUND'?'No encontramos una cuenta con ese correo. Crea tu cuenta primero.':failure):d.error||failure);return;
   }
   setSent(true);setCooldown(60);
  }catch{setError(failure)}finally{setBusy(false)}
 }
 const home=localPath('/',{lang});
 return <main className="prodJoin" lang={lang}><nav className="pvnav"><a className="logo" href={home}>PAIR<span>VOICE</span></a><div className="navright"><a className="navcta" href={signupFromNext(next,lang)}>{es?'Crear cuenta':'Create account'}</a></div></nav>
  <section className="signinShell"><div className="joinAccountCard">{sent?<div className="success"><div>✓</div><h1>{es?'Revisa tu correo.':'Check your email.'}</h1><p>{es?'Enviamos un enlace seguro de acceso a PairVoice a':'We sent a secure PairVoice sign-in link to'} <strong>{email}</strong>.</p><p className="resendStatus">{es?`Puedes solicitar otro enlace en ${cooldown}s.`:`You can request another link in ${cooldown}s.`}</p><button onClick={()=>setSent(false)}>{es?'Usar otro correo':'Use another email'}</button></div>:
   <form onSubmit={submit}><div className="formTop"><span>PAIRVOICE</span><b>{es?'INICIAR SESIÓN':'SIGN IN'}</b></div><h1>{es?'Te damos la bienvenida de nuevo.':'Welcome back.'}</h1><p>{es?'Introduce el correo asociado a tu cuenta de PairVoice.':'Enter the email connected to your PairVoice account.'}</p><label htmlFor="signin-email">{es?'Correo electrónico':'Email address'}<input id="signin-email" name="email" value={email} onChange={e=>setEmail(e.target.value)} required type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} enterKeyHint="send"/></label>{error&&<p role="alert" className={cooldown>0?'notice':'error'}>{error}</p>}<button disabled={busy||cooldown>0}>{busy?(es?'Enviando…':'Sending…'):cooldown>0?(es?`Espera ${cooldown}s`:`Wait ${cooldown}s`):(es?'Enviar enlace seguro →':'Send secure sign-in link →')}</button><small>{es?'No necesitas contraseña.':'No password required.'}</small></form>}<a className="joinSigninLink" href={home}>{es?'← Volver a PairVoice':'← Back to PairVoice'}</a></div></section>
 </main>;
}
