'use client';
import Link from 'next/link';
import {usePathname,useRouter} from 'next/navigation';

type Section={path:string;label:string};
export default function AdminNavigation({sections}:{sections:readonly Section[]}){
 const pathname=usePathname(),router=useRouter();
 const current=sections.find(s=>s.path===pathname)??sections[0];
 return <nav className="admin-navigation" aria-label="Administration">
  <div className="admin-tabs">{sections.map(s=><Link key={s.path} href={s.path} aria-current={s.path===pathname?'page':undefined}>{s.label}</Link>)}</div>
  <label className="admin-mobile-nav">
   <span>Workspace</span>
   <select aria-label="Admin workspace" value={current?.path??'/admin'} onChange={e=>router.push(e.target.value)}>{sections.map(s=><option key={s.path} value={s.path}>{s.label}</option>)}</select>
  </label>
 </nav>;
}
