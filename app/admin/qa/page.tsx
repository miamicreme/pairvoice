import {requireAdmin} from '../../../lib/admin-server';
import Console from './console';
import Link from 'next/link';
export default async function Page(){
 const admin=await requireAdmin(['SUPER_ADMIN','OPERATIONS','QA_REVIEWER']);
 if(!admin)return <main className="admin"><h1>Access denied</h1><p>Your role cannot use this workspace.</p><Link href="/admin">Return to overview</Link></main>;
 return <Console/>;
}
