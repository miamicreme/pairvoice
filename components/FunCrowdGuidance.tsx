'use client';
import {useEffect,useState,type FormEvent} from 'react';
import type {UiLanguage} from '../lib/locale-navigation';
import {allUploaded,attemptEditable,blankSessions,blankSetup,cleanSessions,cleanSetup,durationValid,formatDuration,intro,setupEditable,setupKeys,statuses,type Guidance,type Setup,type SessionEntry} from '../lib/funcrowd-guidance';

export default function FunCrowdGuidance({pairId,lang='en',refreshKey='',standalone=false,onComplete}:{pairId:string;lang?:UiLanguage;refreshKey?:string;standalone?:boolean;onComplete?:(complete:boolean)=>void}){
 const es=lang==='es',tr=(en:string,sp:string)=>es?sp:en;
 const [g,setG]=useState<Guidance|null>(null),[setup,setSetup]=useState<Setup>(blankSetup),[sessions,setSessions]=useState<SessionEntry[]>([]);
 const [dirty,setDirty]=useState(false),[setupDirty,setSetupDirty]=useState(false),[busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0),[loading,setLoading]=useState(true);
 const errors:Record<string,string>={
  guidance_forbidden:tr('This checklist is not available for your account.','Esta lista no está disponible para tu cuenta.'),
  guidance_invalid:tr('Check the email, unique topic names, topic approval and recording durations.','Comprueba el correo, los temas distintos, su aprobación y las duraciones.'),
  guidance_invalid_upload:tr('An uploaded session needs a confirmed topic and a duration within the published limits.','Una sesión subida requiere un tema confirmado y una duración dentro de los límites publicados.'),
  guidance_duplicate_topic:tr('Each conversation must have a distinct topic.','Cada conversación debe tener un tema distinto.'),
  guidance_conflict:tr('Another window changed this checklist. Reload before saving again.','Otra ventana cambió esta lista. Recarga antes de volver a guardar.'),
  guidance_readonly:tr('This gig is now read-only. Reload to see the current state.','Este trabajo es de solo lectura. Recarga para ver el estado actual.'),
  guidance_stale_attempt:tr('The attempt changed. Reload the checklist.','El intento cambió. Recarga la lista.'),
  guidance_unavailable:tr('Unable to load or save your checklist. Try again.','No se pudo cargar o guardar la lista. Inténtalo de nuevo.')
 };
 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);setError('');setNotice('');
  fetch('/api/work/funcrowd?pairId='+encodeURIComponent(pairId),{cache:'no-store',signal:controller.signal}).then(async r=>{
   const d=await r.json();
   if(!r.ok){setG(null);setError(d.code||'guidance_unavailable');return}
   const snapshot=d as Guidance;
   setG(snapshot);setSetup(snapshot.setup?.payload||blankSetup);
   setSessions(snapshot.current?.payload.sessions||blankSessions(snapshot.campaign.sessions,snapshot.previous?.payload.sessions,snapshot.correction));
   setDirty(false);setSetupDirty(false);
  }).catch(()=>{if(!controller.signal.aborted){setG(null);setError('guidance_unavailable')}}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});
  return ()=>controller.abort();
 },[pairId,refreshKey,reload]);
 const verified=!!g?.current&&!loading&&!dirty&&allUploaded(g.current.payload.sessions,g.campaign);
 useEffect(()=>{onComplete?.(verified)},[verified,onComplete]);
 function patchSetup<K extends keyof Setup>(key:K,value:Setup[K]){setSetup(s=>({...s,[key]:value}));setSetupDirty(true);setNotice('')}
 function patchSession(index:number,patch:Partial<SessionEntry>){
  setSessions(s=>s.map((v,i)=>{
   if(i!==index)return v;
   // Changing identifying evidence invalidates a previous upload report until reconfirmed.
   const changed=('topic' in patch&&patch.topic!==v.topic)||('durationSeconds' in patch&&patch.durationSeconds!==v.durationSeconds)||('approved' in patch&&patch.approved!==v.approved);
   return {...v,...(changed&&v.status==='UPLOADED'?{status:'PLANNED' as const}:{}),...patch};
  }));
  setDirty(true);setNotice('');
 }
 async function save(e:FormEvent,phase:'setup'|'attempt'){
  e.preventDefault();if(!g||busy)return;
  const payload=phase==='setup'?cleanSetup(setup):{sessions:cleanSessions(sessions,g.campaign)};
  if(!payload||(phase==='attempt'&&!(payload as {sessions:SessionEntry[]|null}).sessions)){setError('guidance_invalid');return}
  setBusy(phase);setError('');setNotice('');
  try{
   const r=await fetch('/api/work/funcrowd',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pairId,phase,revision:phase==='setup'?g.setup?.revision||0:g.current?.revision||0,runId:g.run?.id,attempt:g.run?.attempt,payload})});
   const d=await r.json();
   if(!r.ok){setError(d.code||'guidance_unavailable');return}
   if(phase==='setup'){setG(v=>v?{...v,setup:d}:v);setSetup(d.payload);setSetupDirty(false)}
   else{setG(v=>v?{...v,current:d}:v);setSessions(d.payload.sessions);setDirty(false)}
   setNotice(tr('Saved to your PairVoice account.','Guardado en tu cuenta de PairVoice.'));
  }catch{setError('guidance_unavailable')}finally{setBusy('')}
 }
 const title=tr('FunCrowd step-by-step checklist','Lista guiada de FunCrowd');
 const sectionStyle={display:'grid',gap:12,minWidth:0};
 const rowStyle={display:'flex',gap:8,alignItems:'flex-start'};
 const labels:Record<(typeof setupKeys)[number],string>={
  device:tr('Phone ready: quiet separate location, Wi-Fi, battery, storage and microphone permission.','Móvil listo: lugar separado y silencioso, Wi-Fi, batería, almacenamiento y permiso de micrófono.'),
  profile:tr('My FunCrowd account is verified and the profile (Me / Nick Name) has my full name.','Mi cuenta FunCrowd está verificada y mi perfil (Me / Nick Name) tiene mi nombre completo.'),
  project:tr('I joined the assigned FunCrowd project with the organizer’s invitation.','Me uní al proyecto asignado con la invitación del organizador.'),
  partner:tr('My partner and I connected in FunCrowd using the correct registration email.','Mi compañero y yo nos conectamos en FunCrowd con el correo de registro correcto.'),
  consent:tr('I followed the provider’s consent and signature prompts.','Seguí las instrucciones de consentimiento y firma del proveedor.')
 };
 const statusLabel:Record<string,string>={PLANNED:tr('Not uploaded','Sin subir'),RECORDED:tr('Recorded, not uploaded','Grabado, sin subir'),UPLOADED:tr('Upload verified by me','Carga verificada por mí'),CORRECTION_REQUIRED:tr('Needs correction','Necesita corrección')};
 const gateLabel=(s?:string)=>s==='PASSED'?tr('Approved','Aprobado'):s==='WAIVED'?tr('Not required by authorized reviewer','No exigido por el revisor autorizado'):s==='FAILED'?tr('Needs attention','Necesita atención'):tr('Pending verification','Pendiente de verificación');
 return <section className={standalone?'opportunityCard funcrowdGuide':'funcrowdGuide'} lang={lang} aria-label={title} style={sectionStyle}>
  <h3>{title}</h3>
  {loading?<p role="status">{tr('Loading saved progress…','Cargando el progreso guardado…')}</p>:!g?null:<>
   <p>{tr('Your checklist records what you have done; it does not approve samples, grant work access or confirm buyer acceptance.','Tu lista registra tus acciones; no aprueba muestras, concede acceso ni confirma la aceptación del comprador.')}</p>
   <details open={!g.run} className="appDetails"><summary>{tr('1. Prepare both accounts and phones','1. Prepara ambas cuentas y móviles')}</summary>
    <div style={sectionStyle}>
     <p>{tr('Before paid recording, each person submits the sample requested by the organizer, with the phone’s recorder in a quiet location. The historical US sample called for the supplied paragraph, a five-second pause and about 30 seconds of self-introduction. Confirm current sample instructions; paid conversations are improvised.','Antes de grabar, cada persona envía la muestra solicitada por el organizador, con la grabadora del móvil en un lugar silencioso. La muestra histórica de EE. UU. pedía leer el párrafo facilitado, hacer una pausa de cinco segundos y presentarse durante unos 30 segundos. Confirma las instrucciones actuales; las conversaciones son improvisadas.')}</p>
     <div aria-label={tr('Official sample readiness','Estado oficial de las muestras')}><p><strong>{tr('Sample A: ','Muestra A: ')}</strong>{gateLabel(g.gates.SAMPLE_A)}</p><p><strong>{tr('Sample B: ','Muestra B: ')}</strong>{gateLabel(g.gates.SAMPLE_B)}</p></div>
     <p>{g.campaign.country==='ES'?tr('Spain guidance: phone on a table about 10–20 cm away; no headphones, charging, other apps or screen-off recording. Confirm current instructions.','España: móvil sobre una mesa a unos 10–20 cm; sin auriculares, carga, otras aplicaciones ni pantalla apagada. Confirma las instrucciones actuales.'):tr('Historical US guidance: hold the phone near your ear, not on speaker; avoid headphones and charging, keep the screen active. Confirm current instructions.','Guía histórica de EE. UU.: móvil cerca del oído, sin altavoz; evita auriculares y carga, mantén la pantalla activa. Confirma las instrucciones actuales.')}</p>
     <form onSubmit={e=>void save(e,'setup')} style={sectionStyle}>
      <fieldset disabled={!!busy||loading||!setupEditable(g.pairState)} style={{...sectionStyle,border:0,padding:0,margin:0}}>
       {setupKeys.map(key=><label style={rowStyle} key={key}><input type="checkbox" checked={setup[key]} onChange={e=>patchSetup(key,e.target.checked)}/><span>{labels[key]}</span></label>)}
       <label>{tr('My FunCrowd registration email (optional)','Mi correo de registro en FunCrowd (opcional)')}<input type="email" maxLength={254} value={setup.providerEmail} onChange={e=>patchSetup('providerEmail',e.target.value)} autoComplete="email"/></label>
       <label style={rowStyle}><input type="checkbox" checked={setup.shareEmail} onChange={e=>patchSetup('shareEmail',e.target.checked)}/><span>{tr('Share this email only with my currently connected PairVoice partner for FunCrowd pairing.','Comparte este correo solo con mi compañero actual de PairVoice para conectarnos en FunCrowd.')}</span></label>
       <p>{tr('Never enter a password or verification code.','Nunca introduzcas contraseñas ni códigos de verificación.')}</p>
       <button type="submit" disabled={!setupDirty||!!busy}>{busy==='setup'?tr('Saving…','Guardando…'):tr('Save preparation','Guardar preparación')}</button>
      </fieldset>
     </form>
     <p>{g.partnerEmail?<><strong>{tr('Partner’s shared FunCrowd email: ','Correo FunCrowd compartido por tu compañero: ')}</strong><span style={{overflowWrap:'anywhere'}}>{g.partnerEmail}</span></>:tr('Partner email is not shared here yet. Ask your connected partner for the exact FunCrowd registration email.','Tu compañero aún no ha compartido su correo aquí. Pídele el correo exacto de registro en FunCrowd.')}</p>
    </div>
   </details>
   <details open={!!g.run} className="appDetails"><summary>{tr('2. Topics, recording and upload','2. Temas, grabación y cargas')}</summary>
    <div style={sectionStyle}>
     <p>{tr('Choose distinct topics from the current organizer list. Confirm the topic is allowed and approved where required before recording. In FunCrowd, Recorder 1 enters the topic, confirms and starts the call; Recorder 2 accepts. Both state the required introduction, converse naturally and take turns.','Elige temas distintos de la lista actual del organizador. Confirma que el tema está permitido y aprobado si se exige antes de grabar. En FunCrowd, la persona 1 introduce el tema, confirma e inicia la llamada; la persona 2 acepta. Ambas dicen la introducción requerida, conversan de forma natural y se turnan.')}</p>
     <div><strong>{tr('Opening instruction','Introducción')}</strong><p>{intro(g.campaign,1,lang)}</p>{g.campaign.country!=='ES'&&<p>{intro(g.campaign,2,lang)}</p>}<p>{tr('Both participants repeat this introduction at every topic. Historical guidance: no scripted conversation, no monologue over 60 seconds, and no silence of 40 seconds or longer. Follow exact current rules.','Ambas personas repiten la introducción en cada tema. Guía histórica: sin guiones, sin monólogos de más de 60 segundos y sin silencios de 40 segundos o más. Sigue las reglas actuales.')}</p></div>
     <p>{tr('Published campaign: ','Campaña publicada: ')}{g.campaign.sessions} {tr('sessions','sesiones')}{g.campaign.targetMin!==null&&g.campaign.targetMax!==null?' · '+formatDuration(g.campaign.targetMin)+'–'+formatDuration(g.campaign.targetMax)+' '+tr('target','objetivo'):''}{g.campaign.hardMin!==null&&g.campaign.hardMax!==null?' · '+formatDuration(g.campaign.hardMin)+'–'+formatDuration(g.campaign.hardMax)+' '+tr('configured limits','límites configurados'):''}. {tr('Follow the latest organizer rules.','Sigue las reglas actuales del organizador.')}</p>
     {g.campaign.country==='ES'&&<p>{tr('Historical Spain guide: natural Spanish for about 90–95% of the conversation; do not change partners or recording locations during the project. Confirm current buyer rules.','Guía histórica de España: español natural durante aproximadamente el 90–95 % de la conversación; no cambies de compañero ni de lugar durante el proyecto. Confirma las reglas actuales del comprador.')}</p>}
     <p>{tr('After every conversation: end the call, open Upload list, use One-click upload and keep the app open and screen unlocked. Verify uploaded status. Playback is different from the destructive restart control.','Después de cada conversación: termina la llamada, abre Upload list, usa One-click upload y mantén la aplicación abierta y la pantalla desbloqueada. Verifica el estado de carga. Reproducir es distinto del control de reinicio que borra la grabación.')}</p>
     {!g.run?<p>{tr('Your individual topic tracker becomes available when PairVoice prepares authorized work access.','Tu lista individual estará disponible cuando PairVoice prepare el acceso autorizado.')}</p>:<>
      <p><strong>{tr('Attempt','Intento')} {g.run.attempt}</strong> · {sessions.filter(s=>s.status==='UPLOADED').length}/{g.campaign.sessions} {tr('reported uploaded','cargas declaradas')}</p>
      <progress value={sessions.filter(s=>s.status==='UPLOADED').length} max={g.campaign.sessions} aria-label={tr('Reported uploads','Cargas declaradas')} style={{width:'100%'}}/>
      {g.run.attempt>1&&<div role="status"><strong>{tr('Current correction','Corrección actual')}</strong>{g.correction?<><p>{tr('Topics to correct: ','Temas que debes corregir: ')}{g.correction.topics.join(', ')}</p><p style={{overflowWrap:'anywhere'}}>{g.correction.instructions}</p><p>{tr('Recheck unchanged uploads; only repeat the topics the reviewer requests.','Comprueba las cargas que no cambiaron; repite solo los temas que solicite el revisor.')}</p></>:<p>{tr('Ask PairVoice for exact correction instructions before recording again.','Pide instrucciones concretas a PairVoice antes de volver a grabar.')}</p>}</div>}
      <form style={sectionStyle} onSubmit={e=>void save(e,'attempt')}>
       <fieldset disabled={!!busy||!attemptEditable(g)} style={{...sectionStyle,border:0,margin:0,padding:0}}>
        {sessions.map((s,i)=><fieldset key={i} style={{...sectionStyle,border:'1px solid #aaa5',borderRadius:10,padding:10,margin:0,minWidth:0}}>
         <legend>{tr('Topic','Tema')} {i+1}{g.correction?.topics.includes(i+1)?' · '+tr('correction requested','corrección solicitada'):''}</legend>
         <label>{tr('Approved topic name','Nombre del tema aprobado')}<input value={s.topic} maxLength={120} onChange={e=>patchSession(i,{topic:e.target.value,approved:false})}/></label>
         <label style={rowStyle}><input type="checkbox" checked={s.approved} onChange={e=>patchSession(i,{approved:e.target.checked})}/><span>{tr('Topic allowed by the organizer; approved if required','Tema permitido por el organizador; aprobado si es obligatorio')}</span></label>
         <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:8}}>
          <label>{tr('Minutes','Minutos')}<input type="number" min={0} max={1440} value={Math.floor(s.durationSeconds/60)} onChange={e=>patchSession(i,{durationSeconds:Math.max(0,Math.min(1440,Number(e.target.value)||0))*60+s.durationSeconds%60})}/></label>
          <label>{tr('Seconds','Segundos')}<input type="number" min={0} max={59} value={s.durationSeconds%60} onChange={e=>patchSession(i,{durationSeconds:Math.floor(s.durationSeconds/60)*60+Math.max(0,Math.min(59,Number(e.target.value)||0))})}/></label>
         </div>
         {s.durationSeconds>0&&!durationValid(s.durationSeconds,g.campaign)&&<p role="status">{tr('Outside the configured duration limits. Confirm a correction; do not report it as uploaded here.','Fuera de los límites de duración. Confirma una corrección; no declares la carga aquí.')}</p>}
         <label>{tr('Recording status','Estado de grabación')}<select value={s.status} onChange={e=>patchSession(i,{status:e.target.value as SessionEntry['status']})}>{statuses.map(status=><option key={status} value={status} disabled={status==='UPLOADED'&&(!s.approved||!s.topic.trim()||!durationValid(s.durationSeconds,g.campaign))}>{statusLabel[status]}</option>)}</select></label>
        </fieldset>)}
        <button type="submit" disabled={!dirty||!!busy}>{busy==='attempt'?tr('Saving…','Guardando…'):tr('Save topic progress','Guardar progreso de temas')}</button>
       </fieldset>
      </form>
      <p role="status">{verified?tr('All required uploads are saved as self-reported. You may report completion using the work access card.','Todas las cargas requeridas están guardadas como declaraciones propias. Puedes comunicar la finalización en la tarjeta de acceso.'):tr('Save every verified upload before reporting completion to PairVoice.','Guarda todas las cargas verificadas antes de declarar la finalización a PairVoice.')}</p>
     </>}
    </div>
   </details>
  </>}
  {error&&<p role="alert">{errors[error]||errors.guidance_unavailable}</p>}{notice&&<p role="status">{notice}</p>}
  <button type="button" disabled={!!busy||loading} onClick={()=>{if((dirty||setupDirty)&&!window.confirm(tr('Discard unsaved changes and reload?','¿Descartar los cambios sin guardar y recargar?')))return;setReload(n=>n+1)}}>{tr('Refresh checklist','Actualizar lista')}</button>
  <a className="experienceLink" href={'/guide?lang='+lang+'#recover'}>{tr('Troubleshoot a problem','Resolver un problema')} →</a>
 </section>;
}
