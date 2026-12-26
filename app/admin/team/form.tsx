'use client';
import {useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import {adminRoles} from '../../../lib/admin-access';
export default function TeamForm(){
 const router=useRouter(),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e:FormEvent<HTMLFormElement>){
 e.preventDefault();const form=e.currentTarget,f=new FormData(form);
 if(!window.confirm('Confirm this administrator membership change?'))return;
 setBusy(true);setMessage('');
 try{const r=await fetch('/api/admin/team',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({userId:f.get('userId'),role:f.get('role'),active:f.get('active')==='true',reason:f.get('reason')})}),d=await r.json();if(!r.ok)throw Error(d.error||'Change failed.');setMessage('Membership updated.');form.reset();router.refresh()}catch(e:any){setMessage(e.message)}finally{setBusy(false)}
 }
 return <form className="credential-form" onSubmit={submit}><label>Verified auth user ID<input name="userId" required/></label><label>Role<select name="role">{adminRoles.filter(r=>r!=='SUPER_ADMIN').map(r=><option key={r}>{r}</option>)}<option>SUPER_ADMIN</option></select></label><label>Access<select name="active"><option value="true">Active</option><option value="false">Revoked</option></select></label><label>Reason<input name="reason" minLength={5} required/></label><button disabled={busy}>{busy?'Saving…':'Save membership'}</button>{message&&<p role="status">{message}</p>}</form>
}
