'use client';
import {useState} from 'react';
import {trackFunnelEvent} from '../lib/funnel';
import {participantCopy} from '../lib/participant-copy';
import type {UiLanguage} from '../lib/locale-navigation';

export default function PartnerPoolButton({lang='en'}:{lang?:UiLanguage}={}){
 const t=participantCopy(lang).pool;
 const[status,setStatus]=useState<'idle'|'loading'|'waiting'|'error'>('idle');
 async function join(){
  setStatus('loading');
  trackFunnelEvent('partner_choice_need_match');
  trackFunnelEvent('partner_matching_requested');
  try{
   const r=await fetch('/api/partner-pool',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
   if(r.ok){
    setStatus('waiting');
    const d=await r.json().catch(()=>({}));
    trackFunnelEvent('partner_matching_joined',{match_available:Boolean(d.matchAvailable)});
   }else setStatus('error');
  }catch{setStatus('error')}
 }
 if(status==='waiting')return <p lang={lang}>✓ {t.waiting}</p>;
 return <><button lang={lang} onClick={join} disabled={status==='loading'}>{status==='loading'?t.loading:<>{t.find} →</>}</button>
  {status==='error'&&<p role="alert" lang={lang}>{t.error}</p>}
 </>;
}
