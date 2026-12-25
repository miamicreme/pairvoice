'use client';
import {useEffect,useState} from 'react';
import {participantCopy,participantError,participantInvitePath} from '../lib/participant-copy';
import type {UiLanguage} from '../lib/locale-navigation';

type RequestRow={
 id:string;status:string;created_at:string;requester_participant_id:string;target_participant_id:string;
 campaigns:{slug:string;name:string}|{slug:string;name:string}[]|null;
 requester:{first_name:string;public_code:string}|{first_name:string;public_code:string}[]|null;
 target:{first_name:string;public_code:string}|{first_name:string;public_code:string}[]|null;
};
const one=<T,>(v:T|T[]|null)=>Array.isArray(v)?v[0]||null:v;

export default function ExistingPartnerLink({campaignSlug,campaignName,lang='en'}:{campaignSlug:string;campaignName:string;lang?:UiLanguage}){
 const t=participantCopy(lang).partner;
 const[code,setCode]=useState(''),[email,setEmail]=useState(''),[mode,setMode]=useState<'code'|'email'>('code'),[mine,setMine]=useState(''),[copied,setCopied]=useState(false),[requests,setRequests]=useState<RequestRow[]>([]),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 async function load(){
  try{
   const r=await fetch('/api/existing-partner',{cache:'no-store'}),d=await r.json();
   if(r.ok){setMine(d.participantCode||'');setRequests(d.requests||[])}else setStatus(participantError(d.error,lang,t.loadFailed));
  }catch{setStatus(t.loadFailed)}
 }
 useEffect(()=>{void load()},[lang]);
 async function request(){
  if(mode==='code'&&!code.trim())return;if(mode==='email'&&!email.trim())return;setBusy(true);setStatus('');
  try{
   const r=await fetch('/api/existing-partner',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'REQUEST',campaignSlug,partnerCode:mode==='code'?code.trim().toUpperCase():undefined,partnerEmail:mode==='email'?email.trim().toLowerCase():undefined})});
   const d=await r.json();
   if(!r.ok){setStatus(participantError(d.error,lang,t.requestFailed));return}
   setStatus(t.requestSent);setCode('');setEmail('');await load();
  }catch{setStatus(t.requestFailed)}finally{setBusy(false)}
 }
 async function respond(id:string,accept:boolean){
  setBusy(true);setStatus('');
  try{
   const r=await fetch('/api/existing-partner',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'RESPOND',requestId:id,accept})});
   const d=await r.json();
   if(!r.ok){setStatus(participantError(d.error,lang,t.respondFailed));return}
   setStatus(accept?t.pairConnected:t.requestDeclined);await load();
   if(accept)window.location.reload();
  }catch{setStatus(t.respondFailed)}finally{setBusy(false)}
 }
 const related=requests.filter(r=>one(r.campaigns)?.slug===campaignSlug);
 const inviteUrl=typeof window!=='undefined'&&mine?new URL(participantInvitePath(campaignSlug,mine,lang),window.location.origin).href:'';
 const inviteText=t.invitePrefix+' '+campaignName+'. '+t.inviteBody;
 const inviteMessage=inviteUrl?inviteText+' '+inviteUrl:'';
 function shareBy(kind:'sms'|'email'|'native'){
  if(!inviteUrl)return;
  if(kind==='sms'){window.location.href='sms:?&body='+encodeURIComponent(inviteMessage);return}
  if(kind==='email'){window.location.href='mailto:?subject='+encodeURIComponent(t.shareTitle)+'&body='+encodeURIComponent(inviteMessage);return}
  if(navigator.share){void navigator.share({title:t.shareTitle,text:inviteText,url:inviteUrl});return}
  void navigator.clipboard.writeText(inviteMessage);setCopied(true);setTimeout(()=>setCopied(false),1600);
 }
 return <article className="opportunityCard" lang={lang}>
  <small>{t.connect}</small><h3>{campaignName}</h3>
  <p>{t.intro}</p>
  <div className="myPairCode"><small>{t.myCode}</small><strong>{mine||'…'}</strong><div className="pairShareActions"><button type="button" disabled={!mine} onClick={async()=>{if(!mine)return;await navigator.clipboard.writeText(mine);setCopied(true);setTimeout(()=>setCopied(false),1600)}}>{copied?<>{t.copied} ✓</>:t.copy}</button><button type="button" disabled={!mine} onClick={()=>shareBy('native')}>{t.share} ↗</button></div><div className="pairQuickShare"><button type="button" disabled={!mine} onClick={()=>shareBy('sms')}>{t.text}</button><button type="button" disabled={!mine} onClick={()=>shareBy('email')}>{t.email}</button></div><p>{t.filled}</p></div>
  <div className="partnerLookupTabs"><button type="button" className={mode==='code'?'active':''} onClick={()=>{setMode('code');setStatus('')}}>{t.byCode}</button><button type="button" className={mode==='email'?'active':''} onClick={()=>{setMode('email');setStatus('')}}>{t.byEmail}</button></div>
  {mode==='code'?<label>{t.theirCode}<input value={code} onChange={e=>setCode(e.target.value)} placeholder="ABC1234567" autoCapitalize="characters" autoComplete="off"/></label>:<label>{t.theirEmail}<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder={t.emailPlaceholder} autoComplete="email"/></label>}
  <button type="button" onClick={request} disabled={busy||(mode==='code'?!code.trim():!email.trim())}>{busy?t.connecting:<>{t.connectPartner} →</>}</button>
  {related.map(r=>{
   const requester=one(r.requester),target=one(r.target),incoming=r.target_participant_id!==undefined&&target?.public_code===mine;
   return <div key={r.id} style={{marginTop:14,paddingTop:14,borderTop:'1px solid #30403a'}}>
    <p>{incoming?<><strong>{requester?.first_name||t.user}</strong> {t.wants}</>:<>{t.waiting} <strong>{target?.first_name||t.yourPartner}</strong> {t.toAccept}</>}</p>
    {incoming&&<div style={{display:'flex',gap:8}}><button type="button" disabled={busy} onClick={()=>respond(r.id,true)}>{t.accept}</button><button type="button" disabled={busy} onClick={()=>respond(r.id,false)}>{t.decline}</button></div>}
   </div>
  })}
  {status&&<p role="status">{status}</p>}
 </article>;
}
