import type {ReactNode} from 'react';
import {requireAdmin} from '../../lib/admin-server';

export const dynamic='force-dynamic';
export default async function AdminLayout({children}:{children:ReactNode}){
 // This server-side membership check prevents rendering admin pages for signed-in
 // participants or inactive administrators. Each API still checks its own RBAC.
 const admin=await requireAdmin();
 if(!admin)return <main className="admin"><h1>Admin access denied</h1><p>An active administrator account is required.</p><a href="/signin?next=%2Fadmin">Use another account</a></main>;
 return children;
}
