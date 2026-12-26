'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
export default function OwnerClaim(){
 const router=useRouter(),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 async function claim(){
 setBusy(true);setStatus('');
 try{const r=await fetch('/api/admin/claim-owner',{method:'POST'}),d=await r.json();if(!r.ok)throw Error(d.error||'Unable to claim owner access.');router.refresh()}catch(e:any){setStatus(e.message)}finally{setBusy(false)}
 }
 return <div style={{marginTop:16}}><button disabled={busy} onClick={claim}>Claim configured owner access</button>{status&&<p role="status">{status}</p>}</div>;
}
