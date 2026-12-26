import {requireAdmin} from '../../../lib/admin-server';
import {pageWindow} from '../../../lib/admin-console';
import TeamForm from './form';
export default async function TeamPage({searchParams}:{searchParams:Promise<{page?:string}>}){
 const admin=await requireAdmin(['SUPER_ADMIN']);if(!admin)return <main className="admin"><h1>Access denied</h1></main>;
 const p=await searchParams,{page,from,to,size}=pageWindow(p.page||null);
 const [members,audit]=await Promise.all([admin.db.from('admin_memberships').select('user_id,role,active,created_at').order('created_at').limit(100),admin.db.from('audit_events').select('id,occurred_at,role,operation,resource_type,resource_id',{count:'exact'}).order('occurred_at',{ascending:false}).order('id',{ascending:true}).range(from,to)]);
 if(members.error||audit.error)return <main className="admin"><h1>Team or audit data unavailable</h1></main>;
 return <main className="admin admin-shell"><h1>Team &amp; audit</h1><p>Grant or revoke access only for an existing email-verified account. You cannot modify your own role.</p>
 <section className="panel"><h2>Administrator memberships (first 100)</h2><div style={{overflowX:'auto'}}><table><thead><tr><th>User ID</th><th>Role</th><th>Access</th></tr></thead><tbody>{(members.data||[]).map(m=><tr key={m.user_id}><td>{m.user_id}</td><td>{m.role}</td><td>{m.active?'Active':'Revoked'}</td></tr>)}</tbody></table></div><TeamForm/></section>
 <section className="panel"><h2>Audit trail</h2><p>{audit.count||0} events. Sensitive snapshots are not rendered.</p><div style={{overflowX:'auto'}}><table><thead><tr><th>Time</th><th>Role</th><th>Operation</th><th>Resource</th></tr></thead><tbody>{(audit.data||[]).map(a=><tr key={a.id}><td>{new Date(a.occurred_at).toLocaleString()}</td><td>{a.role}</td><td>{a.operation}</td><td>{a.resource_type} · {a.resource_id}</td></tr>)}</tbody></table></div><div className="actions">{page>1&&<a href={'/admin/team?page='+(page-1)}>Previous</a>}<span>Page {page}</span>{page*size<(audit.count||0)&&<a href={'/admin/team?page='+(page+1)}>Next</a>}</div></section>
 </main>;
}
