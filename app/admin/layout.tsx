import type {ReactNode} from 'react';
import Link from 'next/link';
import OwnerClaim from './owner-claim';
import AdminNavigation from './navigation';
import {requireAdmin} from '../../lib/admin-server';
import {sessionClient} from '../../lib/supabase-server';
import {isConfiguredOwnerEmail} from '../../lib/admin-access';
import {permittedSections} from '../../lib/admin-console';
import './admin.css';
export const dynamic='force-dynamic';
export default async function AdminLayout({children}:{children:ReactNode}){
 const admin=await requireAdmin();
 if(!admin){
  let owner=false;try{const auth=await sessionClient();const {data}=await auth.auth.getUser();owner=!!data.user?.email_confirmed_at&&isConfiguredOwnerEmail(data.user?.email,process.env.PAIRVOICE_OWNER_EMAIL)}catch{}
  return <div className="admin-app"><main className="admin"><h1>{owner?'Complete owner setup':'Admin access denied'}</h1><p>{owner?'Your verified email matches the configured owner. Claim access once to finish setup.':'An active administrator account is required.'}</p>{owner&&<OwnerClaim/>}<Link href="/signin?next=%2Fadmin">Use another account</Link></main></div>;
 }
 const environment=process.env.PAIRVOICE_ENVIRONMENT||'unverified';
 return <div className="admin-app"><header className="admin-top">
  <div className="admin-topline"><Link href="/admin" className="admin-brand">PAIR<span>VOICE</span><small> Admin</small></Link><div className="admin-identity"><span className="admin-environment">{environment}</span><span>{admin.role.replaceAll('_',' ')}</span></div></div>
  <AdminNavigation sections={permittedSections(admin.role)}/>
  {admin.role!=='SUPER_ADMIN'&&admin.user.email_confirmed_at&&isConfiguredOwnerEmail(admin.user.email,process.env.PAIRVOICE_OWNER_EMAIL)&&<OwnerClaim/>}
 </header>{children}</div>;
}
