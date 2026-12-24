'use client';
import {useEffect,useState} from 'react';
import type {UiLanguage} from '../lib/locale-navigation';
type Doc={id:string;document_key:string;title:string;body_text:string;version:number;locale:string};
const copy={
 en:{loading:'Loading campaign documents…',error:'Unable to load campaign documents. Try again.',retry:'Try again',required:'Review before work',complete:'Consent complete',unpublished:'The required campaign documents are not yet available. Work cannot start until the published documents are available.',confirm:'I have read both published documents and agree to them. I understand the recording provider may require separate consent.',saving:'Saving…',accept:'Accept both documents',failed:'Unable to record acceptance. Reload the documents and try again.',saved:'Accepted. The exact document versions are recorded.',refresh:'Refresh gig status'},
 es:{loading:'Cargando los documentos del proyecto…',error:'No se pudieron cargar los documentos. Inténtalo de nuevo.',retry:'Reintentar',required:'Revisa antes de trabajar',complete:'Consentimiento completo',unpublished:'Los documentos requeridos aún no están disponibles. No puedes empezar hasta que se publiquen.',confirm:'He leído ambos documentos publicados y los acepto. Entiendo que el proveedor de grabación puede requerir un consentimiento separado.',saving:'Guardando…',accept:'Aceptar ambos documentos',failed:'No se pudo registrar tu aceptación. Vuelve a cargar los documentos e inténtalo de nuevo.',saved:'Aceptado. Se registraron las versiones exactas de los documentos.',refresh:'Actualizar estado del proyecto'}
};
export default function CampaignConsentCard({campaignSlug,campaignName,lang='en'}:{campaignSlug:string;campaignName:string;lang?:UiLanguage}){
 const t=copy[lang];
 const [docs,setDocs]=useState<Doc[]>([]),[accepted,setAccepted]=useState<string[]>([]),[complete,setComplete]=useState(false),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false),[revision,setRevision]=useState(0),[confirmed,setConfirmed]=useState(false);
 useEffect(()=>{let live=true;setLoading(true);setFailed(false);setConfirmed(false);setStatus('');void(async()=>{
  try{const r=await fetch('/api/consent?campaign='+encodeURIComponent(campaignSlug),{cache:'no-store'}),d=await r.json();if(!r.ok)throw new Error('load');if(live){setDocs(Array.isArray(d.documents)?d.documents:[]);setAccepted(Array.isArray(d.acceptedDocumentIds)?d.acceptedDocumentIds:[]);setComplete(Boolean(d.complete));}}
  catch{if(live)setFailed(true)}finally{if(live)setLoading(false)}
 })();return()=>{live=false}},[campaignSlug,revision]);
 async function acceptAll(){
  if(docs.length!==2||!confirmed||busy)return;setBusy(true);setStatus('');
  try{const r=await fetch('/api/consent',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({campaignSlug,documentIds:docs.map(d=>d.id)})});if(!r.ok)throw new Error('accept');setAccepted(docs.map(d=>d.id));setComplete(true);setStatus(t.saved);}
  catch{setStatus(t.failed);setConfirmed(false);}finally{setBusy(false)}
 }
 return <article className="opportunityCard experienceCard" lang={lang}><small>{complete&&!loading&&!failed?t.complete:t.required}</small><h3>{campaignName}</h3>
 {loading?<p role="status">{t.loading}</p>:failed?<><p role="alert">{t.error}</p><button type="button" onClick={()=>setRevision(v=>v+1)}>{t.retry}</button></>:docs.length!==2?<><p>{t.unpublished}</p><button type="button" onClick={()=>setRevision(v=>v+1)}>{t.retry}</button></>:<>
  {docs.map(d=><details key={d.id} className="consentDocument"><summary><strong>{d.title}</strong> · v{d.version} · {d.locale}{accepted.includes(d.id)?' ✓':''}</summary><div lang={d.locale} style={{whiteSpace:'pre-wrap',marginTop:10}}>{d.body_text}</div></details>)}
  {!complete?<><label className="check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{t.confirm}</label><button type="button" disabled={busy||!confirmed} onClick={acceptAll}>{busy?t.saving:t.accept} →</button></>:<a className="experienceLink" href={'/dashboard?lang='+lang}>{t.refresh} →</a>}
  {status&&<p role="status">{status}</p>}
  {!complete&&status&&<button type="button" onClick={()=>setRevision(v=>v+1)}>{t.retry}</button>}
 </>}
 </article>;
}
