'use client';
import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {clientApprovalEvidenceRequired,hasClientApprovalEvidence,isFunCrowd} from '../../../lib/funcrowd-phase1';
import {correctionTopics,formatDuration,type SessionEntry} from '../../../lib/funcrowd-guidance';
import {adminJson,adminPost,displayAdminState,lastAdminPage,needsPageCorrection} from '../../../lib/admin-ui';
type CurrentReport={runId:string;attempt:number;sessionCount:number;reports:{role:string;sessions:SessionEntry[];updatedAt:string}[]};
type Pair={id:string;publicCode:string;state:string;campaign:{slug:string;name:string;provider:string|null}|null;members:{role:string;name:string}[]};
type Decision='APPROVED'|'REWORK_REQUIRED'|'REJECTED';
type Draft={pair:Pair;decision:Decision;notes:string;reference:string;topics:number[];instructions:string;idempotencyKey:string;confirmed:boolean};
export default function QaConsole(){
 const[pairs,setPairs]=useState<Pair[]>([]),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(''),[reports,setReports]=useState<Record<string,CurrentReport>>({});
 const[page,setPage]=useState(1),[total,setTotal]=useState(0),[loaded,setLoaded]=useState(false),[draft,setDraft]=useState<Draft|null>(null);
 const load=useCallback(async()=>{setError('');setLoaded(false);try{const d=await adminJson('/api/admin/pairs?queue=qa&page='+page);setPairs(d.pairs||[]);setTotal(d.total||0);if(needsPageCorrection(page,d.total||0)){setPage(lastAdminPage(d.total||0));return}setLoaded(true)}catch(e:any){setPairs([]);setError(e.message)}},[page]);
 useEffect(()=>{void load()},[load]);
 async function getReport(pairId:string){
  setBusy(pairId);setError('');
  try{const d=await adminJson<CurrentReport>('/api/admin/qa?pairId='+encodeURIComponent(pairId));setReports(v=>({...v,[pairId]:d}));return d}catch(e:any){setError(e.message);return null}finally{setBusy('')}
 }
 async function openReview(pair:Pair,decision:Decision){
  setError('');setMessage('');
  if(decision==='REWORK_REQUIRED'&&isFunCrowd(pair.campaign?.provider)&&!await getReport(pair.id))return;
  setDraft({pair,decision,notes:'',reference:'',topics:[],instructions:'',idempotencyKey:'qa:'+pair.id+':'+crypto.randomUUID(),confirmed:false});
 }
 async function review(e:FormEvent){e.preventDefault();if(!draft||busy||!loaded)return;
  const {pair,decision,notes,reference,topics,instructions,idempotencyKey,confirmed}=draft;
  const stage=pair.state==='CLIENT_QA'?'CLIENT':'INTERNAL',evidence=clientApprovalEvidenceRequired(pair.campaign?.provider,stage,decision);
  if((decision!=='APPROVED'&&!notes.trim())||(evidence&&!hasClientApprovalEvidence(reference,notes))||!confirmed){setError('Complete the required review evidence and confirmation.');return}
  let correction={};
  if(decision==='REWORK_REQUIRED'&&isFunCrowd(pair.campaign?.provider)){
   const current=reports[pair.id],selected=current&&correctionTopics(topics,current.sessionCount);
   if(!current||!selected||!instructions.trim()||instructions.trim().length>2000){setError('Select the topics and enter participant-facing correction instructions.');return}
   correction={runId:current.runId,attempt:current.attempt,correctionTopics:selected,participantInstructions:instructions.trim()};
  }
  setBusy(pair.id);setError('');
  try{await adminJson('/api/admin/qa',adminPost({pairId:pair.id,stage,decision,notes,externalReference:evidence?reference:null,...correction,idempotencyKey}));setDraft(null);setReports(v=>{const next={...v};delete next[pair.id];return next});setMessage('Review recorded for '+pair.publicCode+'.');await load()}
  catch(e:any){setError(e.message+' Refresh to verify the current state before retrying.')}finally{setBusy('')}
 }
 return <main className="admin admin-shell"><div className="admin-section-heading"><h1>QA queue</h1><button disabled={!!busy} onClick={()=>{setDraft(null);void load()}}>Refresh</button></div>
  <p>Verify buyer acceptance before client approval. Participant reports are not acceptance evidence.</p>
  {error&&<p role="alert" className="error">{error}</p>}{message&&<p role="status">{message}</p>}
  <div className="admin-pager"><button disabled={page===1||!!busy||!loaded} onClick={()=>{setDraft(null);setPage(p=>p-1)}}>Previous</button><span>{total} queued · Page {page} of {lastAdminPage(total)}</span><button disabled={page*50>=total||!!busy||!loaded} onClick={()=>{setDraft(null);setPage(p=>p+1)}}>Next</button></div>
  {!loaded&&!error&&<p role="status">Loading reviews…</p>}
  {loaded&&<div className="opportunityGrid">{pairs.map(p=>{
   const form=draft?.pair.id===p.id?draft:null,stage=p.state==='CLIENT_QA'?'CLIENT':'INTERNAL',evidence=form&&clientApprovalEvidenceRequired(p.campaign?.provider,stage,form.decision),rework=form?.decision==='REWORK_REQUIRED'&&isFunCrowd(p.campaign?.provider),report=reports[p.id];
   return <article className="opportunityCard" key={p.id}><small>{displayAdminState(p.state)}</small><h3>{p.publicCode}</h3><p>{p.campaign?.name||'Campaign'} · {p.members.map(m=>m.role+': '+m.name).join(' · ')}</p>
   {isFunCrowd(p.campaign?.provider)&&<><button disabled={!!busy||!!form} onClick={()=>void getReport(p.id)}>{report?'Refresh reported topics':'View reported topics'}</button>{report&&<div><p>Attempt {report.attempt} · reported by participants</p>{!report.reports.length?<p>No participant reports saved.</p>:report.reports.map(r=><details key={r.role}><summary>Recorder {r.role} · {r.sessions.filter(s=>s.status==='UPLOADED').length}/{report.sessionCount} reported uploaded</summary><ol>{r.sessions.map((s,i)=><li key={i}>{s.topic||'Unnamed'} · {formatDuration(s.durationSeconds)} · {displayAdminState(s.status)}</li>)}</ol></details>)}</div>}</>}
   {p.state==='REWORK_REQUIRED'?<p>Waiting for resubmission.</p>:!form?<div className="queue-actions"><button className="admin-primary" disabled={!!busy||!!draft} onClick={()=>void openReview(p,'APPROVED')}>{stage==='CLIENT'?'Approve earnings':'Pass internal QA'}</button><button disabled={!!busy||!!draft} onClick={()=>void openReview(p,'REWORK_REQUIRED')}>Request rework</button><button className="admin-danger" disabled={!!busy||!!draft} onClick={()=>void openReview(p,'REJECTED')}>Reject</button></div>:<form className="admin-review-form" onSubmit={review}><h3>{displayAdminState(form.decision)} · {p.publicCode}</h3>
    {evidence&&<label>Buyer acceptance reference<input required maxLength={500} value={form.reference} onChange={e=>setDraft({...form,reference:e.target.value})}/></label>}
    <label>{evidence?'Acceptance verification notes':form.decision==='APPROVED'?'Review notes (optional)':'Review reason'}<textarea required={!!evidence||form.decision!=='APPROVED'} maxLength={4000} value={form.notes} onChange={e=>setDraft({...form,notes:e.target.value})}/></label>
    {rework&&report&&<><fieldset><legend>Topics to correct</legend><div className="topic-grid">{Array.from({length:report.sessionCount},(_,i)=>i+1).map(n=><label key={n}><input type="checkbox" checked={form.topics.includes(n)} onChange={e=>setDraft({...form,topics:e.target.checked?[...form.topics,n]:form.topics.filter(x=>x!==n)})}/>{n}</label>)}</div></fieldset><label>Participant-facing instructions<textarea required maxLength={2000} value={form.instructions} onChange={e=>setDraft({...form,instructions:e.target.value})}/></label></>}
    <label className="admin-check"><input type="checkbox" required checked={form.confirmed} onChange={e=>setDraft({...form,confirmed:e.target.checked})}/>Confirm this recorded review{stage==='CLIENT'&&form.decision==='APPROVED'?' and earnings creation':''}.</label><div className="queue-actions"><button className={form.decision==='REJECTED'?'admin-danger':'admin-primary'} disabled={!!busy||!form.confirmed} type="submit">{busy?'Saving…':'Record decision'}</button><button disabled={!!busy} type="button" onClick={()=>setDraft(null)}>Cancel</button></div>
   </form>}
   </article>
  })}{!pairs.length&&<p className="admin-empty">No pairs waiting for review or rework.</p>}</div>}
 </main>;
}
