'use client';
import {useState} from 'react';
import type {UiLanguage} from '../lib/locale-navigation';
import {isFunCrowd} from '../lib/funcrowd-phase1';
import FunCrowdGuidance from './FunCrowdGuidance';

type Access={
 runId:string;providerName:string;providerKey:string;selectedLaunchUrl?:string|null;
 invitationCode?:string|null;pairState:string;runState:string;attemptNumber:number
};

const words={
 en:{submitted:'Submitted for review',submittedCopy:'Your submission is reported, not approved. PairVoice will update you after quality review and provider confirmation.',internalQa:'PairVoice quality review',clientQa:'Waiting for provider confirmation',handoff:'Install or open FunCrowd on your phone. Complete your account profile, join the assigned project with the authorized invitation, then connect with your partner using their FunCrowd registration email. Follow approved topic, consent and recording instructions; verify each upload before returning here.',mobileOnly:'FunCrowd recording requires a supported mobile device. Sign in to PairVoice on your phone to continue.',reported:'I submitted in FunCrowd →',rework:'Rework required',recording:'Continue your recording',ready:'Your pair is ready to work',copy:'PairVoice selects the correct provider destination for your device and keeps the campaign code visible.',preparing:'Preparing…',loadRework:'Open current rework attempt →',load:'Get work access →',provider:'Provider:',code:'Invitation code:',open:'Open',noDestination:'Provider launch destination is not configured for this device. Contact PairVoice support.',save:'Saving…',submit:'I finished and submitted →',network:'Unable to connect. Please try again.',failed:'Unable to update work status. Please try again.',pair:'Pair',stale:'This work attempt has changed. Reload the gig.',gates:'Work is paused until all readiness checks pass.',paused:'New work starts are temporarily paused.',unstarted:'Start the work before submitting.',support:'This work status requires a support review.'},
 es:{submitted:'Enviado para revisión',submittedCopy:'Tu envío se ha notificado, pero todavía no está aprobado. PairVoice te informará después de la revisión y confirmación del proveedor.',internalQa:'Revisión de calidad de PairVoice',clientQa:'Esperando la confirmación del proveedor',handoff:'Instala o abre FunCrowd en tu teléfono. Completa tu perfil, únete al proyecto asignado con la invitación autorizada y conecta con tu compañero mediante su correo registrado en FunCrowd. Sigue las instrucciones aprobadas sobre temas, consentimiento y grabación; comprueba cada archivo enviado antes de regresar aquí.',mobileOnly:'Para grabar en FunCrowd necesitas un dispositivo móvil compatible. Inicia sesión en PairVoice desde tu teléfono para continuar.',reported:'He enviado el trabajo en FunCrowd →',rework:'Se requiere una corrección',recording:'Continúa tu grabación',ready:'Tu pareja está lista para trabajar',copy:'PairVoice elige el proveedor adecuado para tu dispositivo y mantiene visible el código del proyecto.',preparing:'Preparando…',loadRework:'Abrir intento de corrección actual →',load:'Obtener acceso al trabajo →',provider:'Proveedor:',code:'Código de invitación:',open:'Abrir',noDestination:'El enlace del proveedor no está configurado para este dispositivo. Contacta con el soporte de PairVoice.',save:'Guardando…',submit:'He terminado y enviado el trabajo →',network:'No se ha podido conectar. Inténtalo de nuevo.',failed:'No se ha podido actualizar el estado. Inténtalo de nuevo.',pair:'Pareja',stale:'Este intento de trabajo ha cambiado. Vuelve a cargar el proyecto.',gates:'El trabajo está en pausa hasta superar todas las comprobaciones.',paused:'Los nuevos trabajos están temporalmente en pausa.',unstarted:'Inicia el trabajo antes de enviarlo.',support:'El estado del trabajo requiere una revisión del soporte.'}
};

export default function WorkAccessCard({pairId,pairCode,campaignName,state,provider,lang='en'}:{pairId:string;pairCode:string;campaignName:string;state:string;provider?:string|null;lang?:UiLanguage}){
 const w=words[lang],es=lang==='es';
 const guide=es?'Guía del participante':'Participant guide';
 const checklist=es?['Verifica las cuentas y la conexión con tu compañero.','Sigue las reglas y el consentimiento del proyecto.','Completa y comprueba todas las cargas exigidas.']:['Verify both accounts and your partner connection.','Follow the project rules and consent prompts.','Complete and verify every required upload.'];
 const reworkCopy=es?'Sigue las instrucciones de corrección enviadas por PairVoice. Si no tienes instrucciones específicas, solicita aclaración antes de volver a grabar.':'Follow the correction instructions sent by PairVoice. If you do not have specific instructions, ask for clarification before recording again.';

 const[access,setAccess]=useState<Access|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[submitted,setSubmitted]=useState(['SUBMITTED','INTERNAL_QA','CLIENT_QA'].includes(state));
 const [started,setStarted]=useState(state==='RECORDING');
 const [allReported,setAllReported]=useState(false);
 const funCrowd=isFunCrowd(access?.providerKey||provider);
 function message(code?:string){
  switch(code){case 'guidance_uploads_incomplete':return es?'Guarda todas las cargas verificadas del intento actual.':'Save all verified uploads for the current attempt.';case 'provider_launch_destination_missing':return w.noDestination;case 'stale_work_attempt':return w.stale;case 'readiness_gates_incomplete':return w.gates;case 'work_paused':return w.paused;case 'work_not_started':return w.unstarted;case 'work_run_pair_state_mismatch':case 'active_work_run_missing':return w.support;default:return w.failed}
 }
 async function load(){
  if(busy)return;setBusy(true);setError('');
  try{
   const r=await fetch('/api/work/access',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pairId,prepare:true})});
   const d=await r.json();
   if(!r.ok){setError(message(d.code));return}
   setAccess(d);setStarted(d.runState==='IN_PROGRESS');setSubmitted(d.runState==='SUBMITTED');
  }catch{setError(w.network)}finally{setBusy(false)}
 }
 async function update(action:'START'|'SUBMIT'){
  if(!access||busy||(action==='START'&&!access.selectedLaunchUrl)||(action==='SUBMIT'&&(!started||(funCrowd&&!allReported))))return;
  setBusy(true);setError('');
  const tab=action==='START'?window.open('about:blank','_blank'):null;if(tab)tab.opener=null;
  try{
   const r=await fetch('/api/work/access',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pairId,runId:access.runId,action,attemptNumber:access.attemptNumber})});
   const d=await r.json();
   if(!r.ok){tab?.close();setError(message(d.code));return}
   if(action==='START'){
    setStarted(true);setAccess({...access,runState:'IN_PROGRESS'});
    const destination=new URL(access.selectedLaunchUrl!);
    if(destination.origin===window.location.origin&&destination.pathname==='/qa/mock-work')destination.searchParams.set('lang',lang);
    if(tab)tab.location.href=destination.toString();else window.location.assign(destination.toString());
   }else setSubmitted(true);
  }catch{tab?.close();setError(w.network)}finally{setBusy(false)}
 }
 if(submitted)return <article className="opportunityCard"><small>{campaignName}</small><h3>{state==='CLIENT_QA'?w.clientQa:state==='INTERNAL_QA'?w.internalQa:w.submitted}</h3><p>{w.pair} {pairCode}. {w.submittedCopy}</p>{funCrowd&&<FunCrowdGuidance pairId={pairId} lang={lang} refreshKey={'submitted:'+String(access?.attemptNumber||'')}/>}</article>;
 return <article className="opportunityCard" lang={lang}>
  <small>{campaignName}</small><h3>{state==='REWORK_REQUIRED'?w.rework:state==='RECORDING'?w.recording:w.ready}</h3>
  <p>{w.pair} {pairCode}. {w.copy}</p>
  {state==='REWORK_REQUIRED'&&<p>{reworkCopy}</p>}
  <p><a className="experienceLink" href={'/guide?lang='+lang}>{guide} →</a></p>
  {!access?<button onClick={load} disabled={busy}>{busy?w.preparing:state==='REWORK_REQUIRED'?w.loadRework:w.load}</button>:<>
   <p><strong>{w.provider}</strong> {access.providerName}</p>
   {isFunCrowd(access.providerKey)&&<><p>{w.handoff}</p><ol className="workChecklist">{checklist.map(step=><li key={step}>{step}</li>)}</ol></>}
   {access.invitationCode&&<p><strong>{w.code}</strong> <code>{access.invitationCode}</code></p>}
   {access.selectedLaunchUrl?<button className="primary" disabled={busy} onClick={()=>void update('START')}>{w.open} {access.providerName} →</button>:<p>{isFunCrowd(access.providerKey)?w.mobileOnly:w.noDestination}</p>}
   {funCrowd&&<FunCrowdGuidance pairId={pairId} lang={lang} refreshKey={access.runId+':'+access.attemptNumber} onComplete={setAllReported}/>}
   <div style={{marginTop:16}}><button onClick={()=>void update('SUBMIT')} disabled={busy||!started||(funCrowd&&!allReported)}>{busy?w.save:isFunCrowd(access.providerKey)?w.reported:w.submit}</button></div>
  </>}
  {error&&<><p role="alert">{error}</p><a className="experienceLink" href={'/guide?lang='+lang+'#recover'}>{es?'Resolver un problema':'Troubleshoot a problem'} →</a></>}
 </article>;
}
