import type {ReactNode} from 'react';
import OwnerClaim from './owner-claim';
import {requireAdmin} from '../../lib/admin-server';
import {permittedSections} from '../../lib/admin-console';
export const dynamic='force-dynamic';
export default async function AdminLayout({children}:{children:ReactNode}){
 const admin=await requireAdmin();
 if(!admin)return <main className="admin"><h1>Admin access denied</h1><p>An active administrator account is required.</p><a href="/signin?next=%2Fadmin">Use another account</a><OwnerClaim/></main>;
 const environment=process.env.PAIRVOICE_ENVIRONMENT||'unverified';
 return <><header style={{borderBottom:'1px solid #d1d5db',padding:'16px 24px',maxWidth:1500,margin:'auto'}}>
  <div style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}><a href="/admin" className="logo">PAIR<span>VOICE</span> ADMIN</a><strong>{environment.toUpperCase()} · {admin.role.replaceAll('_',' ')}</strong></div>
  <nav aria-label="Administration" style={{display:'flex',flexWrap:'wrap',gap:'10px 20px',marginTop:16}}>{permittedSections(admin.role).map(s=><a key={s.path} href={s.path} style={{fontWeight:600,textDecoration:'underline'}}>{s.label}</a>)}</nav>
 </header>{children}</>;
}
