import {requireAdmin} from '../../../lib/admin-server';
import {pageWindow,searchTerm} from '../../../lib/admin-console';
export default async function LeadsPage({searchParams}:{searchParams:Promise<{page?:string,q?:string,status?:string,market?:string}>}){
 const admin=await requireAdmin(['SUPER_ADMIN','OPERATIONS','SUPPORT']);if(!admin)return <main className="admin"><h1>Access denied</h1></main>;
 const p=await searchParams,{page,from,to,size}=pageWindow(p.page||null);
 const q=searchTerm(p.q||null),status=['LEAD','CONVERTED','UNSUBSCRIBED'].includes(p.status||'')?p.status:'',market=searchTerm(p.market||null);
 let query=admin.db.from('leads').select('id,first_name,email,market_code,status,marketing_consent,utm_source,utm_campaign,created_at,campaigns(name)',{count:'exact'});
 if(q)query=query.ilike('email','%'+q+'%');if(status)query=query.eq('status',status);if(market)query=query.eq('market_code',market);
 const {data,error,count}=await query.order('created_at',{ascending:false}).order('id',{ascending:true}).range(from,to);
 const url=(n:number)=>'/admin/leads?'+new URLSearchParams({page:String(n),q,status:status||'',market}).toString();
 if(error)return <main className="admin"><h1>Lead data unavailable</h1><p role="alert">Unable to retrieve leads. Try again.</p></main>;
 return <main className="admin admin-shell"><h1>Early registrations</h1><p>{count||0} matching records. Marketing consent is shown separately; unsubscribed leads must not be contacted.</p>
 <form method="get" className="actions" style={{flexWrap:'wrap'}}><label>Email search<input name="q" defaultValue={q}/></label><label>Market code<input name="market" defaultValue={market} placeholder="Any market"/></label><label>Status<select name="status" defaultValue={status||''}><option value="">All</option>{['LEAD','CONVERTED','UNSUBSCRIBED'].map(s=><option key={s}>{s}</option>)}</select></label><button className="admin-primary">Search</button></form>
 <section className="panel admin-responsive-table"><table style={{width:'100%',textAlign:'left'}}><thead><tr>{['Lead','Market','Campaign','Status','Consent','Source','Registered'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{(data||[]).map((l:any)=><tr key={l.id}><td data-label="Lead"><div>{l.first_name||'—'}<br/>{l.email}</div></td><td data-label="Market"><div>{l.market_code}</div></td><td data-label="Campaign"><div>{(Array.isArray(l.campaigns)?l.campaigns[0]:l.campaigns)?.name||'—'}</div></td><td data-label="Status"><div>{l.status}</div></td><td data-label="Consent"><div>{l.marketing_consent?'Yes':'No'}</div></td><td data-label="Source"><div>{l.utm_source||'direct'} · {l.utm_campaign||'—'}</div></td><td data-label="Registered"><div>{new Date(l.created_at).toLocaleDateString()}</div></td></tr>)}</tbody></table>{!data?.length&&<p>No matching leads.</p>}</section>
 <div className="admin-pager">{page>1&&<a href={url(page-1)}>← Previous</a>}<span>Page {page}</span>{page*size<(count||0)&&<a href={url(page+1)}>Next →</a>}</div></main>;
}
