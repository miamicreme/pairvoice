'use client';
import {useState} from 'react';
import type {UiLanguage} from '../lib/locale-navigation';

type Access={
 runId:string;providerName:string;providerKey:string;selectedLaunchUrl?:string|null;
 invitationCode?:string|null;pairState:string;runState:string;attemptNumber:number
};

const words={
 en:{submitted:'Submitted for review',submittedCopy:'PairVoice will keep the submission history and update you after QA.',rework:'Rework required',recording:'Continue your recording',ready:'Your pair is ready to work',copy:'PairVoice selects the correct provider destination for your device and keeps the campaign code visible.',preparing:'Preparing…',loadRework:'Open rework instructions →',load:'Get work access →',provider:'Provider:',code:'Invitation code:',open:'Open',noDestination:'Provider launch destination is not configured for this device. Contact PairVoice support.',save:'Saving…',submit:'I finished and submitted →',network:'Unable to connect. Please try again.',failed:'Unable to update work status. Please try again.',pair:'Pair',stale:'This work attempt has changed. Reload the gig.',gates:'Work is paused until all readiness checks pass.',paused:'New work starts are temporarily paused.',unstarted:'Start the work before submitting.',support:'This work status requires a support review.'},
 es:{submitted:'Enviado para revisión',submittedCopy:'PairVoice conservará el historial del envío y te informará después de la revisión.',rework:'Se requiere una corrección',recording:'Continúa tu grabación',ready:'Tu pareja está lista para trabajar',copy:'PairVoice elige el proveedor adecuado para tu dispositivo y mantiene visible el código del proyecto.',preparing:'Preparando…',loadRework:'Abrir instrucciones de corrección →',load:'Obtener acceso al trabajo →',provider:'Proveedor:',code:'Código de invitación:',open:'Abrir',noDestination:'El enlace del proveedor no está configurado para este dispositivo. Contacta con el soporte de PairVoice.',save:'Guardando…',submit:'He terminado y enviado el trabajo →',network:'No se ha podido conectar. Inténtalo de nuevo.',failed:'No se ha podido actualizar el estado. Inténtalo de nuevo.',pair:'Pareja',stale:'Este intento de trabajo ha cambiado. Vuelve a cargar el proyecto.',gates:'El trabajo está en pausa hasta superar todas las comprobaciones.',paused:'Los nuevos trabajos están temporalmente en pausa.',unstarted:'Inicia el trabajo antes de enviarlo.',support:'El estado del trabajo requiere una revisión del soporte.'}
};

export default function WorkAccessCard({pairId,pairCode,campaignName,state,lang='en'}:{pairId:string;pairCode:string;campaignName:string;state:string;lang?:UiLanguage}){
 const w=words[lang];
 const[access,setAccess]=useState<Access|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[submitted,setSubmitted]=useState(state==='SUBMITTED');
 const [started,setStarted]=useState(state==='RECORDING');
 function message(code?:string){
  switch(code){case 'provider_launch_destination_missing':return w.noDestination;case 'stale_work_attempt':return w.stale;case 'readiness_gates_incomplete':return w.gates;case 'work_paused':return w.paused;case 'work_not_started':return w.unstarted;case 'work_run_pair_state_mismatch':case 'active_work_run_missing':return w.support;default:return w.failed}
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
  if(!access||busy||(action==='START'&&!access.selectedLaunchUrl)||(action==='SUBMIT'&&!started))return;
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
 if(submitted)return <article className="opportunityCard"><small>{campaignName}</small><h3>{w.submitted}</h3><p>{w.pair} {pairCode}. {w.submittedCopy}</p></article>;
 return <article className="opportunityCard" lang={lang}>
  <small>{campaignName}</small><h3>{state==='REWORK_REQUIRED'?w.rework:state==='RECORDING'?w.recording:w.ready}</h3>
  <p>{w.pair} {pairCode}. {w.copy}</p>
  {!access?<button onClick={load} disabled={busy}>{busy?w.preparing:state==='REWORK_REQUIRED'?w.loadRework:w.load}</button>:<>
   <p><strong>{w.provider}</strong> {access.providerName}</p>
   {access.invitationCode&&<p><strong>{w.code}</strong> <code>{access.invitationCode}</code></p>}
   {access.selectedLaunchUrl?<button className="primary" disabled={busy} onClick={()=>void update('START')}>{w.open} {access.providerName} →</button>:<p>{w.noDestination}</p>}
   <div style={{marginTop:16}}><button onClick={()=>void update('SUBMIT')} disabled={busy||!started}>{busy?w.save:w.submit}</button></div>
  </>}
  {error&&<p role="alert">{error}</p>}
 </article>;
}
