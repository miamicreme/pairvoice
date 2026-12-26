import {requireAdmin} from '../../../lib/admin-server';
const stages=['landing_view','campaign_view','signup_started','signup_completed','partner_invite_accepted','pair_created','pair_qualified','gig_started','submission_completed','submission_approved','earning_available','payout_completed'];
export default async function AdminFunnelPage({searchParams}:{searchParams:Promise<{days?:string}>}){
 const admin=await requireAdmin();if(!admin)return null;
 const params=await searchParams,value=Number(params.days||30),days=[7,30,90,365].includes(value)?value:30;
 const {data,error}=await admin.db.rpc('admin_growth_funnel',{p_days:days});
 if(error||!data)return <main className="admin"><h1>Growth data unavailable</h1><p role="alert">Refresh before relying on these metrics.</p></main>;
 return <main className="admin admin-shell"><h1>Growth funnel</h1>
 <form method="get" className="actions"><label>Period <select name="days" defaultValue={String(days)}>{[7,30,90,365].map(d=><option key={d} value={d}>{d} days</option>)}</select></label><button>Apply</button></form>
 <p>Acquisition telemetry includes anonymous and test browsing in this environment. Authoritative campaign workflow events exclude QA campaigns and events without a campaign or pair reference. Event counts are not a matched user-cohort conversion rate.</p>
 <section className="panel"><h2>{data.uniqueSessions} tracked sessions</h2><div className="opportunityGrid">{stages.map(s=><article key={s} className="opportunityCard"><small>{s.replaceAll('_',' ')}</small><h3>{data.client[s]??data.business[s]??0}</h3></article>)}</div></section>
 <section className="panel"><h2>Top sources</h2><div style={{overflowX:'auto'}}><table style={{width:'100%'}}><thead><tr><th>Source</th><th>Events</th><th>Signups</th></tr></thead><tbody>{data.sources.map((s:any)=><tr key={s.source}><td>{s.source}</td><td>{s.events}</td><td>{s.signups}</td></tr>)}</tbody></table></div></section>
 </main>;
}
