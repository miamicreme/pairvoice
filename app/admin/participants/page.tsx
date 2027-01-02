import {requireAdmin} from '../../../lib/admin-server';
import {pageWindow,searchTerm} from '../../../lib/admin-console';
export default async function ParticipantsPage({searchParams}:{searchParams:Promise<{page?:string,q?:string,country?:string,language?:string}>}){
 const admin=await requireAdmin(['SUPER_ADMIN','OPERATIONS','SUPPORT']);if(!admin)return <main className="admin"><h1>Access denied</h1></main>;
 const params=await searchParams,{page,size,from,to}=pageWindow(params.page||null),q=searchTerm(params.q||null),country=searchTerm(params.country||null).toUpperCase(),language=searchTerm(params.language||null).toLowerCase();
 let query=admin.db.from('participants').select('id,first_name,email,public_code,country_code,primary_language_code,status,onboarding_completed_at,created_at',{count:'exact'});
 if(q)query=query.ilike('email','%'+q+'%');if(country)query=query.eq('country_code',country);if(language)query=query.eq('primary_language_code',language);
 const {data,error,count}=await query.order('created_at',{ascending:false}).order('id',{ascending:true}).range(from,to);
 const url=(n:number)=>'/admin/participants?'+new URLSearchParams({page:String(n),q,country,language}).toString();
 if(error)return <main className="admin"><h1>Participant data unavailable</h1><p role="alert">Unable to retrieve participants.</p></main>;
 return <main className="admin admin-shell"><h1>Participants</h1><p>{count||0} matching records in this environment.</p>
 <form method="get" className="actions" style={{flexWrap:'wrap'}}><label>Email search<input name="q" defaultValue={q}/></label><label>Country<input name="country" defaultValue={country} placeholder="US"/></label><label>Language<input name="language" defaultValue={language} placeholder="en"/></label><button className="admin-primary">Search</button></form>
 <section className="panel admin-responsive-table"><table style={{width:'100%',textAlign:'left'}}><thead><tr>{['Participant','Code','Country / language','Account status','Onboarding','Registered'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{(data||[]).map(p=><tr key={p.id}><td data-label="Participant"><div>{p.first_name}<br/>{p.email}</div></td><td data-label="Code"><div>{p.public_code}</div></td><td data-label="Country / language"><div>{p.country_code} / {p.primary_language_code}</div></td><td data-label="Account status"><div>{p.status}</div></td><td data-label="Onboarding"><div>{p.onboarding_completed_at?'Complete':'Pending'}</div></td><td data-label="Registered"><div>{new Date(p.created_at).toLocaleDateString()}</div></td></tr>)}</tbody></table>{!data?.length&&<p>No matching participants.</p>}</section>
 <div className="admin-pager">{page>1&&<a href={url(page-1)}>← Previous</a>}<span>Page {page}</span>{page*size<(count||0)&&<a href={url(page+1)}>Next →</a>}</div></main>;
}
