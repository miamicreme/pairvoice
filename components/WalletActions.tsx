'use client';
import {useRef,useState} from 'react';
import {participantCopy,participantError,providerLabel} from '../lib/participant-copy';
import type {UiLanguage} from '../lib/locale-navigation';

type Method={id:string;provider:string;label:string|null;status:string;is_default:boolean};

export default function WalletActions({availableCents,currency,methods,lang='en'}:{availableCents:number;currency:string;methods:Method[];lang?:UiLanguage}){
 const t=participantCopy(lang).actions;
 const payoutKey=useRef<string>('');
 const[provider,setProvider]=useState('PAYPAL'),[recipient,setRecipient]=useState(''),[label,setLabel]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 const verified=methods.find(m=>m.status==='VERIFIED'&&m.is_default);
 const pending=methods.find(m=>m.status==='PENDING'&&m.is_default);
 async function saveMethod(){
  if(!recipient.trim())return;setBusy(true);setStatus('');
  try{
   const r=await fetch('/api/payout-method',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({provider,recipientReference:recipient.trim(),label:label.trim()})});
   const d=await r.json();
   if(!r.ok){setStatus(participantError(d.error,lang,t.saveFailed));return}
   setStatus(t.saveSuccess);setRecipient('');window.setTimeout(()=>window.location.reload(),900);
  }catch{setStatus(t.saveFailed)}finally{setBusy(false)}
 }
 function durablePayoutKey(){
  if(payoutKey.current)return payoutKey.current;
  const storageKey=`pairvoice:payout:${currency}:${availableCents}`;
  try{payoutKey.current=window.localStorage.getItem(storageKey)||crypto.randomUUID();window.localStorage.setItem(storageKey,payoutKey.current)}catch{payoutKey.current=crypto.randomUUID()}
  return payoutKey.current;
 }
 function clearDurablePayoutKey(){
  const storageKey=`pairvoice:payout:${currency}:${availableCents}`;
  try{window.localStorage.removeItem(storageKey)}catch{}
  payoutKey.current='';
 }
 async function requestPayout(){
  if(availableCents<=0||!verified)return;setBusy(true);setStatus('');
  try{
   const r=await fetch('/api/payout',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({amountCents:availableCents,currency,idempotencyKey:durablePayoutKey()})});
   const d=await r.json();
   if(!r.ok){setStatus(participantError(d.error,lang,t.requestFailed));return}
   clearDurablePayoutKey();setStatus(t.requestSuccess);window.setTimeout(()=>window.location.reload(),900);
  }catch{setStatus(t.requestFailed)}finally{setBusy(false)}
 }
 return <section className="walletAction" lang={lang}>
  <small>{t.next}</small><h2>{verified?(availableCents>0?t.getPaid:t.ready):pending?t.verifying:t.setup}</h2>
  {verified?<><p><strong>{providerLabel(verified.provider,lang)}</strong> · {t.verified} ✓</p>
   <button type="button" onClick={requestPayout} disabled={busy||availableCents<=0}>{busy?t.saving:availableCents>0?<>{t.requestBalance} →</>:t.noBalance}</button></>:
   <><p>{pending?t.verifyingCopy:t.setupCopy}</p>
   {!pending&&<><label>{t.method}<select value={provider} onChange={e=>setProvider(e.target.value)}><option value="PAYPAL">PayPal</option><option value="CASH_APP">Cash App</option><option value="MANUAL">{t.other}</option></select></label>
   <label>{t.recipient}<input value={recipient} onChange={e=>setRecipient(e.target.value)} autoComplete="off" placeholder={provider==='PAYPAL'?t.paypalEmail:t.payoutRecipient}/></label>
   <details className="walletOptional"><summary>{t.addLabel}</summary><label>{t.label}<input value={label} onChange={e=>setLabel(e.target.value)} placeholder={t.labelPlaceholder}/></label></details>
   <button type="button" onClick={saveMethod} disabled={busy||!recipient.trim()}>{busy?t.saving:<>{t.save} →</>}</button></>}</>}
  <small className="walletSecurity">🔒 {t.encrypted}</small>
  {status&&<p role="status">{status}</p>}
 </section>;
}
