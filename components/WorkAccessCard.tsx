'use client';
import {useMemo,useState} from 'react';

type Access={
 runId:string;providerName:string;launchUrl?:string|null;
 androidLaunchUrl?:string|null;iosLaunchUrl?:string|null;
 invitationCode?:string|null;pairState:string
};

export default function WorkAccessCard({pairId,pairCode,campaignName,state}:{pairId:string;pairCode:string;campaignName:string;state:string}){
 const[access,setAccess]=useState<Access|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[submitted,setSubmitted]=useState(state==='SUBMITTED');
 const launchUrl=useMemo(()=>{
  if(!access)return null;
  if(typeof navigator==='undefined')return access.launchUrl||access.androidLaunchUrl||access.iosLaunchUrl||null;
  const ua=navigator.userAgent||'';
  if(/iPhone|iPad|iPod/i.test(ua))return access.iosLaunchUrl||access.launchUrl||access.androidLaunchUrl||null;
  if(/Android/i.test(ua))return access.androidLaunchUrl||access.launchUrl||access.iosLaunchUrl||null;
  return access.launchUrl||access.androidLaunchUrl||access.iosLaunchUrl||null;
 },[access]);
 const [started,setStarted]=useState(state==='IN_PROGRESS');
 async function load(){
  if(busy)return;
  setBusy(true);setError('');
  try{
   const r=await fetch('/api/work/access',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pairId,prepare:true,idempotencyKey:`work:prepare:${pairId}`})});
   const d=await r.json();
   if(!r.ok){setError(d.error||'Unable to load work access.');return}
   setAccess(d);
  }catch{setError('Unable to connect. Please try again.')}finally{setBusy(false)}
 }
 async function update(action:'START'|'SUBMIT'){
  if(!access||busy||!launchUrl||(action==='SUBMIT'&&!started))return;
  setBusy(true);setError('');
  const tab=action==='START'?window.open('about:blank','_blank'):null;
  if(tab)tab.opener=null;
  try{
   const r=await fetch('/api/work/access',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pairId,runId:access.runId,action})});
   const d=await r.json();
   if(!r.ok){tab?.close();setError(d.error||'Unable to update work status.');return}
   if(action==='START'){setStarted(true);if(tab)tab.location.href=launchUrl;else window.location.assign(launchUrl)}
   else setSubmitted(true);
  }catch{tab?.close();setError('Unable to confirm work status. Please try again.')}finally{setBusy(false)}
 }
 if(submitted)return <article className="opportunityCard"><small>{campaignName}</small><h3>Submitted for review</h3><p>Pair {pairCode}. PairVoice will keep the submission history and update you after QA.</p></article>;
 return <article className="opportunityCard">
  <small>{campaignName}</small><h3>{state==='REWORK_REQUIRED'?'Rework required':'Your pair is ready to work'}</h3>
  <p>Pair {pairCode}. PairVoice selects the correct provider destination for your device and keeps the campaign code visible.</p>
  {!access?<button onClick={load} disabled={busy}>{busy?'Preparing…':state==='REWORK_REQUIRED'?'Open rework instructions →':'Get work access →'}</button>:<>
   <p><strong>Provider:</strong> {access.providerName}</p>
   {access.invitationCode&&<p><strong>Invitation code:</strong> <code>{access.invitationCode}</code></p>}
   {launchUrl?<button className="primary" disabled={busy} onClick={()=>void update('START')}>Open {access.providerName} →</button>:<p>Provider launch destination has not been configured yet. Keep this page open and contact PairVoice support.</p>}
   <div style={{marginTop:16}}><button onClick={()=>update('SUBMIT')} disabled={busy||!launchUrl||!started}>{busy?'Saving…':'I finished and submitted →'}</button></div>
  </>}
  {error&&<p role="alert">{error}</p>}
 </article>;
}
