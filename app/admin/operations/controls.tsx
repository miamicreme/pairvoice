'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
export default function ControlToggle({subsystem,enabled}:{subsystem:string,enabled:boolean}){
 const [status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 const router=useRouter();
 async function change(){
  // No new payout enablement from this UI; finance authorization and sandbox
  // certification are separate release gates.
  if(subsystem==='PAYOUT'&&!enabled)return;
  const reason=window.prompt((enabled?'Pause ':'Enable ')+subsystem+' — enter reason and approval evidence:');
  if(!reason?.trim())return;
  if(!window.confirm('Confirm '+(enabled?'pause ':'enable ')+subsystem+'?'))return;
  setBusy(true);setStatus('');
  try{
   const r=await fetch('/api/admin/controls',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({subsystem,enabled:!enabled,reason})});
   const d=await r.json();
   if(!r.ok)throw Error(d.error||'Unable to change control.');
   setStatus('Saved.');router.refresh();
  }catch(e:any){setStatus(e.message)}finally{setBusy(false)}
 }
 return <><button disabled={busy||(subsystem==='PAYOUT'&&!enabled)} onClick={change}>{enabled?'Pause':subsystem==='PAYOUT'?'Separate payout approval required':'Enable'}</button>{status&&<p role="status">{status}</p>}</>;
}
