'use client';
import {useCallback,useEffect,useState} from 'react';
import {clientApprovalEvidenceRequired,hasClientApprovalEvidence,isFunCrowd} from '../../../lib/funcrowd-phase1';

import {correctionTopics,formatDuration,type SessionEntry} from '../../../lib/funcrowd-guidance';
type CurrentReport={runId:string;attempt:number;sessionCount:number;reports:{role:string;sessions:SessionEntry[];updatedAt:string}[]};
type Pair={id:string;publicCode:string;state:string;campaign:{slug:string;name:string;provider:string|null}|null;members:{role:string;name:string;email:string}[]};

export default function QaConsole(){
 const[pairs,setPairs]=useState<Pair[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(''),[reports,setReports]=useState<Record<string,CurrentReport>>({});
 const[page,setPage]=useState(1),[total,setTotal]=useState(0),[loaded,setLoaded]=useState(false);
 const load=useCallback(async()=>{setError('');setLoaded(false);try{const r=await fetch('/api/admin/pairs?queue=qa&page='+page,{cache:'no-store'}),d=await r.json();if(!r.ok)throw Error(d.error||'Unable to load QA queue.');setPairs(d.pairs||[]);setTotal(d.total||0);setLoaded(true)}catch(e:any){setPairs([]);setError(e.message)}},[page]);
 useEffect(()=>{void load()},[load]);
 async function getReport(pairId:string):Promise<CurrentReport|null>{
  try{const r=await fetch('/api/admin/qa?pairId='+encodeURIComponent(pairId),{cache:'no-store'}),d=await r.json();
   if(!r.ok){setError(d.error||'Unable to load the current attempt.');return null}
   setReports(v=>({...v,[pairId]:d}));return d;
  }catch{setError('Unable to load the current attempt.');return null}
 }
 async function review(pair:Pair,decision:'APPROVED'|'REWORK_REQUIRED'|'REJECTED'){
  const stage=pair.state==='CLIENT_QA'?'CLIENT':'INTERNAL';
  const evidenceRequired=clientApprovalEvidenceRequired(pair.campaign?.provider,stage,decision);
  const externalReference=evidenceRequired?window.prompt('Enter the actual FunCrowd / buyer acceptance reference for this submission (not a password or participant identifier):'):null;
  if(evidenceRequired&&!externalReference?.trim())return;
  const notes=window.prompt(evidenceRequired?'Describe how you verified buyer acceptance of this attempt. Do not enter sensitive recording content.':decision==='APPROVED'?'Review notes (optional):':'Reason / instructions:');
  if(notes===null)return;
  if(evidenceRequired&&!hasClientApprovalEvidence(externalReference,notes)){setError('A valid provider acceptance reference and confirmation notes are required.');return}
  if(decision!=='APPROVED'&&!notes.trim())return;
  let correction:Record<string,unknown>={};
  if(decision==='REWORK_REQUIRED'&&isFunCrowd(pair.campaign?.provider)){
   const current=await getReport(pair.id);if(!current)return;
   const answer=window.prompt('Which topic numbers require correction? Enter comma-separated numbers, 1–'+current.sessionCount+'.');if(answer===null)return;
   const topics=correctionTopics(answer.split(',').map(n=>Number(n.trim())),current.sessionCount);
   if(!topics){setError('Select valid, distinct topic numbers.');return}
   const instructions=window.prompt('Participant-facing correction instructions. Explain exactly what to fix; do not include passwords, private buyer information or internal notes.');if(!instructions?.trim()||instructions.trim().length>2000){setError('Specific participant-facing instructions are required.');return}
   correction={runId:current.runId,attempt:current.attempt,correctionTopics:topics,participantInstructions:instructions.trim()};
  }
  setBusy(pair.id);setError('');
  try{
   const r=await fetch('/api/admin/qa',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pairId:pair.id,stage,decision,notes,externalReference,...correction,idempotencyKey:`qa:${pair.id}:${stage}:${crypto.randomUUID()}`})});
   const d=await r.json();
   if(!r.ok){setError(d.error||'Review failed.');return}setReports(v=>{const next={...v};delete next[pair.id];return next});await load();
  }catch{setError('Unable to confirm the decision. Refresh the QA queue before retrying.')}finally{setBusy('')}
 }
 return <main style={{maxWidth:1100,margin:'0 auto',padding:'32px 20px'}}>
  <div className="logo">PAIR<span>VOICE</span></div><p className="eyebrow">ADMIN · QA</p><h1>Review <em>without bypassing history.</em></h1>
  <p>Participant submission is not buyer acceptance. For FunCrowd, verify the current submission against authorized provider evidence before recording client approval; only then can earnings be created.</p>
  {error&&<p className="error">{error}</p>}
  <div className="opportunityGrid" style={{marginTop:24}}>
   <div className="actions"><button disabled={page===1||!!busy} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page} · {total} pending reviews</span><button disabled={page*50>=total||!!busy} onClick={()=>setPage(p=>p+1)}>Next</button></div>{pairs.map(p=><article className="opportunityCard" key={p.id}><small>{p.state.replaceAll('_',' ')}</small><h3>{p.publicCode}</h3><p>{p.campaign?.name||'Campaign'}</p><p>{p.members.map(m=>m.role+': '+m.name).join(' · ')}</p>
    {isFunCrowd(p.campaign?.provider)&&<><button disabled={!!busy} onClick={()=>void getReport(p.id)}>View reported topic status</button>{reports[p.id]&&<div><p>Attempt {reports[p.id].attempt} — participant claims only; independently verify with provider.</p>{reports[p.id].reports.length===0?<p>No participant reports saved for this attempt.</p>:reports[p.id].reports.map(report=><details key={report.role}><summary>Recorder {report.role} · {report.sessions.filter(s=>s.status==='UPLOADED').length}/{reports[p.id].sessionCount} reported uploaded</summary><ol>{report.sessions.map((s,i)=><li key={i}>{s.topic||'Unnamed'} · {formatDuration(s.durationSeconds)} · {s.status.replaceAll('_',' ')}</li>)}</ol></details>)}</div>}</>}
    {p.state==='REWORK_REQUIRED'?<p>Waiting for the participants to resubmit.</p>:<div style={{display:'grid',gap:8,marginTop:'auto'}}>
     <button disabled={!!busy} onClick={()=>review(p,'APPROVED')}>{p.state==='CLIENT_QA'?'Approve & create earnings':'Pass internal QA'} →</button>
     <button disabled={!!busy} onClick={()=>review(p,'REWORK_REQUIRED')}>Request rework</button>
     <button disabled={!!busy} onClick={()=>review(p,'REJECTED')}>Reject</button>
    </div>}
   </article>)}
   {loaded&&!error&&!pairs.length&&<article className="opportunityCard"><h3>QA queue clear</h3><p>No submitted, internal-review, client-review, or rework pairs are waiting.</p></article>}
  </div>
 </main>;
}
