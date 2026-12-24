'use client';
import {useState} from 'react';
import {experienceCopy} from '../lib/participant-experience';
import type {UiLanguage} from '../lib/locale-navigation';

export default function ReturningGigCard({slug,name,sessionCount,lang}:{slug:string;name:string;sessionCount:number|null;lang:UiLanguage}){
 const t=experienceCopy(lang);
 const [open,setOpen]=useState(false),[age,setAge]=useState(false),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(false);
 async function apply(){
  if(!age||!consent||busy)return;
  setBusy(true);setError('');setReload(false);
  try{
   const response=await fetch('/api/participant/enroll',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({campaign:slug,is18Plus:age,consent})});
   if(response.ok){window.location.assign('/dashboard?lang='+lang);return}
   setError(response.status===409?t.already:t.applyFailed);setReload(response.status===409);
  }catch{setError(t.applyFailed)}finally{setBusy(false)}
 }
 return <article className="opportunityCard experienceCard"><h3>{name}</h3>{!!sessionCount&&<p>{sessionCount} {t.sessions}</p>}
  {!open?<button type="button" onClick={()=>setOpen(true)}>{t.join} →</button>:<form onSubmit={e=>{e.preventDefault();void apply()}}>
   <label className="check"><input type="checkbox" checked={age} onChange={e=>setAge(e.target.checked)} required/>{t.age}</label>
   <label className="check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/>{t.consentText}</label>
   <p>{t.consentFine}</p>
   <button type="submit" disabled={!age||!consent||busy||reload}>{busy?t.applying:t.apply} →</button>
  </form>}
  {error&&<p role="alert">{error}</p>}{reload&&<a href={'/dashboard?lang='+lang}>{t.refresh}</a>}
 </article>;
}
