import type {ReactNode} from 'react';
import Link from 'next/link';
import OwnerClaim from './owner-claim';
import AdminNavigation from './navigation';
import {requireAdmin} from '../../lib/admin-server';
import {permittedSections} from '../../lib/admin-console';
import './admin.css';
export const dynamic='force-dynamic';
export default async function AdminLayout({children}:{children:ReactNode}){
 const admin=await requireAdmin();
 if(!admin)return <div className="admin-app"><main className="admin"><h1>Admin access denied</h1><p>An active administrator account is required.</p><Link href="/signin?next=%2Fadmin">Use another account</Link><OwnerClaim/></main></div>;
 const environment=process.env.PAIRVOICE_ENVIRONMENT||'unverified';
 return <div className="admin-app"><header className="admin-top">
  <div className="admin-topline"><Link href="/admin" className="admin-brand">PAIR<span>VOICE</span><small> Admin</small></Link><div className="admin-identity"><span className="admin-environment">{environment}</span><span>{admin.role.replaceAll('_',' ')}</span></div></div>
  <AdminNavigation sections={permittedSections(admin.role)}/>
 </header>{children}</div>;
}
