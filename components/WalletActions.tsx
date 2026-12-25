'use client';
import {useRef,useState} from 'react';
import {participantCopy,participantError,providerLabel} from '../lib/participant-copy';
import type {UiLanguage} from '../lib/locale-navigation';
import {walletStorageKey} from '../lib/wallet-summary';

type Method={id:string;provider:string;label?:string|null;status:string;is_default:boolean};

export default function WalletActions({availableCents,currency,methods,lang='en',requestScope,payoutPaused=false}:{availableCents:number;currency:string;methods:Method[];lang?:UiLanguage;requestScope:string;payoutPaused?:boolean}){
 const t=participantCopy(lang).actions;
 const payoutKey=useRef<{scope:string;key:string}|null>(null),inFlight=useRef(false);
 const storageKey=walletStorageKey(requestScope,currency,availableCents);
 const[provider,setProvider]=useState('PAYPAL'),[recipient,setRecipient]=useState(''),[label,setLabel]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 const verified=methods.find(m=>m.status==='VERIFIED'&&m.is_default);
 // Newly submitted methods are intentionally PENDING/non-default until verified.
 const pending=methods.find(m=>m.status==='PENDING');
 async function saveMethod(){
  if(!recipient.trim()||inFlight.current)return;inFlight.current=true;setBusy(true);setStatus('');
  let reloading=false;
  try{
   const r=await fetch('/api/payout-method',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({provider,recipientReference:recipient.trim(),label:label.trim()})});
   const d=await r.json();
   if(!r.ok){setStatus(participantError(d.error,lang,t.saveFailed));return}
   setStatus(t.saveSuccess);setRecipient('');reloading=true;window.setTimeout(()=>window.location.reload(),900);
  }catch{setStatus(t.saveFailed)}finally{if(!reloading){inFlight.current=false;setBusy(false)}}
 }
 function durablePayoutKey(){
  if(!storageKey)throw new Error('invalid_wallet_request_scope');
  if(payoutKey.current?.scope===storageKey)return payoutKey.current.key;
  let key=crypto.randomUUID();
  try{
   const existing=window.localStorage.getItem(storageKey);
   if(existing&&/^[a-f0-9-]{36}$/i.test(existing))key=existing;
   else window.localStorage.setItem(storageKey,key);
  }catch{/* Keep the in-memory key stable when storage is inaccessible. */}
  payoutKey.current={scope:storageKey,key};
  return key;
 }
 function clearDurablePayoutKey(){
  if(storageKey)try{window.localStorage.removeItem(storageKey)}catch{}
  payoutKey.current=null;
 }
 async function requestPayout(){
  if(payoutPaused||availableCents<=0||!verified||!storageKey||inFlight.current)return;
  inFlight.current=true;setBusy(true);setStatus('');
  let reloading=false;
  try{
   const r=await fetch('/api/payout',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({amountCents:availableCents,currency,idempotencyKey:durablePayoutKey()})});
   const d=await r.json();
   if(!r.ok){setStatus(participantError(d.error,lang,t.requestFailed));return}
   clearDurablePayoutKey();setStatus(t.requestSuccess);reloading=true;window.setTimeout(()=>window.location.reload(),900);
  }catch{setStatus(t.requestFailed)}finally{if(!reloading){inFlight.current=false;setBusy(false)}}
 }
 return <section className="walletAction" lang={lang}>
  <small>{t.next}</small><h2>{verified?(availableCents>0?t.getPaid:t.ready):pending?t.verifying:t.setup}</h2>
  {verified?<><p><strong>{providerLabel(verified.provider,lang)}</strong> · {t.verified} ✓</p>
   <button type="button" onClick={requestPayout} disabled={busy||payoutPaused||availableCents<=0||!storageKey}>{busy?t.saving:availableCents>0?<>{t.requestBalance} →</>:t.noBalance}</button></>:
   <><p>{pending?t.verifyingCopy:t.setupCopy}</p>
   {!pending&&<><label>{t.method}<select value={provider} onChange={e=>setProvider(e.target.value)}><option value="PAYPAL">PayPal</option><option value="CASH_APP">Cash App</option><option value="MANUAL">{t.other}</option></select></label>
   <label>{t.recipient}<input value={recipient} onChange={e=>setRecipient(e.target.value)} autoComplete="off" placeholder={provider==='PAYPAL'?t.paypalEmail:t.payoutRecipient}/></label>
   <details className="walletOptional"><summary>{t.addLabel}</summary><label>{t.label}<input value={label} onChange={e=>setLabel(e.target.value)} placeholder={t.labelPlaceholder}/></label></details>
   <button type="button" onClick={saveMethod} disabled={busy||!recipient.trim()}>{busy?t.saving:<>{t.save} →</>}</button></>}</>}
  {payoutPaused&&<p role="status">{lang==='es'?'Las solicitudes de pago están temporalmente en pausa.':'Payout requests are temporarily paused.'}</p>}
  <small className="walletSecurity">🔒 {t.encrypted}</small>
  {status&&<p role="status">{status}</p>}
 </section>;
}
