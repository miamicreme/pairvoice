'use client';
import {useCallback,useEffect,useState} from 'react';
import {adminJson,adminPost,canStartPayout,lastAdminPage,needsPageCorrection} from '../../../lib/admin-ui';

type Method={id:string;participant_id:string;provider:string;label:string|null;status:string;is_default:boolean;participants:any};
type Attempt={id:string;state:string;provider:string;provider_reference:string|null;last_error:string|null};
type Payout={id:string;participant_id:string;payout_method_id:string|null;amount_cents:number;currency:string;state:string;provider:string|null;external_reference:string|null;failure_reason:string|null;participants:any;latestAttempt:Attempt|null};
const one=(v:any)=>Array.isArray(v)?v[0]:v;

export default function PaymentsConsole(){
 const[methods,setMethods]=useState<Method[]>([]),[payouts,setPayouts]=useState<Payout[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState('');
 const[payoutEnabled,setPayoutEnabled]=useState(false),[notice,setNotice]=useState('');
 const[methodPage,setMethodPage]=useState(1),[payoutPage,setPayoutPage]=useState(1),[methodTotal,setMethodTotal]=useState(0),[payoutTotal,setPayoutTotal]=useState(0),[loaded,setLoaded]=useState(false),[filter,setFilter]=useState('action');
 const load=useCallback(async()=>{
  setLoaded(false);setError('');
  try{const[md,pd]=await Promise.all([adminJson('/api/admin/payout-methods?page='+methodPage),adminJson('/api/admin/payouts?page='+payoutPage+'&state='+filter)]);
  setMethods(md.methods||[]);setPayouts(pd.payouts||[]);setMethodTotal(md.total||0);setPayoutTotal(pd.total||0);setPayoutEnabled(pd.payoutEnabled===true);
  if(needsPageCorrection(methodPage,md.total||0)){setMethodPage(lastAdminPage(md.total||0));return}
  if(needsPageCorrection(payoutPage,pd.total||0)){setPayoutPage(lastAdminPage(pd.total||0));return}
  setLoaded(true);
  }catch(e:any){setMethods([]);setPayouts([]);setPayoutEnabled(false);setError(e.message)}

 },[methodPage,payoutPage,filter]);
 useEffect(()=>{void load()},[load]);
 async function action(id:string,url:string,body:unknown,method='POST'){
  setBusy(id);setError('');setNotice('');
  try{await adminJson(url,adminPost(body,method));setNotice('Update recorded.');await load()}catch(e:any){setError(e.message+' Refresh before retrying.')}finally{setBusy('')}
 }
 async function methodStatus(id:string,status:'VERIFIED'|'DISABLED'){
  const reason=window.prompt(status==='VERIFIED'?'Verification evidence / reason:':'Reason for disabling:');if(!reason?.trim())return;
  await action(id,'/api/admin/payout-methods',{methodId:id,status,reason},'PATCH');
 }
 async function reveal(id:string){
  setBusy(id);setError('');
  try{const d=await adminJson('/api/admin/payout-methods/'+encodeURIComponent(id)+'/recipient');window.prompt('Authorized payout destination — do not copy into notes or analytics:',d.recipient||'')}catch(e:any){setError(e.message)}finally{setBusy('')}
 }
 async function start(p:Payout){
  if(!loaded||!canStartPayout(payoutEnabled,p.state)||!window.confirm('Start this controlled payout attempt?'))return;
  await action(p.id,'/api/admin/payouts',{action:'START',payoutId:p.id,idempotencyKey:'payout-attempt:'+p.id+':'+crypto.randomUUID()});
 }
 async function reconcile(p:Payout,outcome:'SUCCEEDED'|'FAILED'|'UNKNOWN'|'MANUAL_REVIEW'){
  const a=p.latestAttempt;if(!a)return;
  let providerReference:string|null=null;
  if(outcome==='SUCCEEDED'){providerReference=window.prompt('Provider transaction/reference ID:');if(!providerReference?.trim())return}
  const reason=window.prompt('Reconciliation reason/evidence:');if(!reason?.trim())return;
  const lastError=outcome==='FAILED'||outcome==='UNKNOWN'||outcome==='MANUAL_REVIEW'?window.prompt('Provider/error detail (optional):')||null:null;
  await action(p.id,'/api/admin/payouts',{action:'RECONCILE',attemptId:a.id,outcome,providerReference,lastError,reason,resultMetadata:{operator_reconciled:true}});
 }
 return <main className="admin admin-shell"><div className="admin-section-heading"><h1>Payments</h1><button disabled={!!busy} onClick={()=>void load()}>Refresh</button></div>
  <p>Verify payout destinations, execute controlled transfers, and reconcile uncertain provider outcomes. Never mark a timeout paid.</p>
  {error&&<p role="alert" className="error">{error}</p>}{notice&&<p role="status">{notice}</p>}{!loaded&&!error&&<p role="status">Loading payments…</p>}{loaded&&!payoutEnabled&&<div className="admin-notice" role="status">New payouts are paused or unavailable. You can still reconcile existing attempts.</div>}
  <section className="admin-section"><h2>Payout methods</h2><div className="actions"><button disabled={methodPage===1||!!busy} onClick={()=>setMethodPage(p=>p-1)}>Previous</button><span>Page {methodPage} · {methodTotal} methods</span><button disabled={methodPage*50>=methodTotal||!!busy} onClick={()=>setMethodPage(p=>p+1)}>Next</button></div><div className="opportunityGrid">
   {methods.map(m=>{const person=one(m.participants);return <article className="opportunityCard" key={m.id}><small>{m.status}</small><h3>{person?.first_name||'Participant'} · {m.provider}</h3><p>{m.label||'Payout method'} · {person?.public_code||''}</p>
    <div className="queue-actions"><button disabled={!!busy||!loaded} onClick={()=>reveal(m.id)}>Reveal destination</button>{m.status==='PENDING'&&<button disabled={!!busy||!loaded} onClick={()=>methodStatus(m.id,'VERIFIED')}>Verify method</button>}<button disabled={!!busy||!loaded} onClick={()=>methodStatus(m.id,'DISABLED')}>Disable method</button></div>
   </article>})}
   {loaded&&!error&&!methods.length&&<article className="opportunityCard"><h3>No payout methods on this page</h3></article>}
  </div></section>
  <section className="admin-section"><h2>Payout queue</h2><div className="actions"><label>Filter <select value={filter} onChange={e=>{setFilter(e.target.value);setPayoutPage(1)}}><option value="action">Requires action</option><option value="all">All history</option></select></label><button disabled={payoutPage===1||!!busy} onClick={()=>setPayoutPage(p=>p-1)}>Previous</button><span>Page {payoutPage} · {payoutTotal} payouts</span><button disabled={payoutPage*50>=payoutTotal||!!busy} onClick={()=>setPayoutPage(p=>p+1)}>Next</button></div><div className="opportunityGrid">
   {payouts.map(p=>{const person=one(p.participants),a=p.latestAttempt;return <article className="opportunityCard" key={p.id}><small>{p.state}</small><h3>{new Intl.NumberFormat('en-US',{style:'currency',currency:p.currency}).format(p.amount_cents/100)}</h3><p>{person?.first_name||'Participant'} · {person?.public_code||''} · {p.provider||'provider pending'}</p>
    {a&&<p>Latest attempt: <strong>{a.state}</strong>{a.last_error?' · '+a.last_error:''}</p>}
    {p.payout_method_id&&<button disabled={!!busy||!loaded} onClick={()=>reveal(p.payout_method_id!)}>Reveal frozen destination</button>}
    {(p.state==='REQUESTED'||p.state==='FAILED')&&<button disabled={!!busy||!loaded||!canStartPayout(payoutEnabled,p.state)} onClick={()=>start(p)}>{payoutEnabled?'Start payout attempt':'Payouts paused'}</button>}
    {p.state==='PROCESSING'&&a&&<div className="queue-actions"><button disabled={!!busy||!loaded} onClick={()=>reconcile(p,'SUCCEEDED')}>Confirm provider success</button><button disabled={!!busy||!loaded} onClick={()=>reconcile(p,'FAILED')}>Confirm provider failure</button><button disabled={!!busy||!loaded} onClick={()=>reconcile(p,'UNKNOWN')}>Mark outcome unknown</button><button disabled={!!busy||!loaded} onClick={()=>reconcile(p,'MANUAL_REVIEW')}>Send to manual review</button></div>}
    {p.state==='PAID'&&<p>Provider reference: {p.external_reference||'recorded'}</p>}
   </article>})}
   {loaded&&!error&&!payouts.length&&<article className="opportunityCard"><h3>No matching payout requests</h3></article>}
  </div></section>
 </main>;
}
