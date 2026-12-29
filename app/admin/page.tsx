import {requireAdmin} from '../../lib/admin-server';
import Link from 'next/link';
import {permittedSections} from '../../lib/admin-console';

const money=(c:number,currency:string)=>new Intl.NumberFormat('en-US',{style:'currency',currency}).format(c/100);
export default async function MissionControl(){
 const admin=await requireAdmin();
 if(!admin)return null;
 const canSeeMetrics=['SUPER_ADMIN','OPERATIONS','PAYMENTS'].includes(admin.role);
 const canSeeFinance=['SUPER_ADMIN','PAYMENTS'].includes(admin.role);
 const result=canSeeMetrics?await admin.db.rpc('admin_mission_metrics'):null;
 const stats=result?.data;
 const {data:controls,error:controlError}=await admin.db.from('subsystem_controls').select('subsystem,enabled').order('subsystem');
 return <main className="admin admin-shell">
  <header className="admin-head"><h1>Mission Control</h1><div className="admin-quick-actions">{permittedSections(admin.role).filter(s=>['/admin/qa','/admin/campaigns','/admin/payments'].includes(s.path)).map(s=><Link className="admin-quick-link" key={s.path} href={s.path}>{s.label}</Link>)}</div></header>
  {controlError?<p role="alert" className="error">Unable to verify subsystem status.</p>:<section className="panel"><h2>System status</h2><div className="health-grid">{(controls||[]).map(c=><span className="health-pill" data-enabled={c.enabled} key={c.subsystem}>{c.subsystem}: {c.enabled?'Enabled':'PAUSED'}</span>)}</div></section>}
  {result?.error&&<p role="alert" className="error">Business metrics unavailable. Do not use this screen for launch decisions until refreshed.</p>}
  {stats&&<><section className="mission-card"><div><h2>{stats.approvedPairs} / {stats.launchTarget} real approved pairs</h2><p>{stats.qaApprovedPairs} mock approvals excluded.</p></div><strong>{stats.launchProgress}%</strong></section>
   <section className="kpi-grid"><article><span>Active real pairs</span><b>{stats.activePairs}</b></article><article><span>Leads</span><b>{stats.leads}</b></article><article><span>Converted leads</span><b>{stats.converted}</b></article><article><span>Approval rate</span><b>{stats.approvalRate==null?'—':stats.approvalRate+'%'}</b></article><article><span>QA fixture pairs</span><b>{stats.qaPairs}</b></article></section>
   {canSeeFinance&&<section className="panel"><h2>Approved business economics by currency</h2><p>Recorded campaign revenue, not collected cash. Unknown client prices are excluded, and unallocated referral adjustments require separate reconciliation.</p><div className="opportunityGrid">{stats.financials.map((f:any)=><article key={f.currency} className="opportunityCard"><h3>{f.currency}</h3><p>Approved revenue: {money(f.approvedRevenueCents,f.currency)}</p><p>Participant cost: {money(f.participantCostCents,f.currency)}</p><p>Referral cost: {money(f.referralCostCents,f.currency)}</p><p>Acquisition spend: {money(f.acquisitionSpendCents,f.currency)}</p><strong>Recorded contribution: {money(f.contributionCents,f.currency)}</strong>{f.unknownRevenuePairs>0&&<p role="alert">{f.unknownRevenuePairs} approved pairs lack a client price.</p>}</article>)}</div></section>}
   <section className="panel"><h2>Real pair pipeline</h2><div className="admin-pipeline">{stats.pipeline.map((p:any)=><div key={p.state}><small>{p.state.replaceAll('_',' ')}</small><b>{p.count}</b></div>)}</div></section>
  </>}
  <section className="panel"><h2>Workspaces</h2><div className="opportunityGrid">{permittedSections(admin.role).filter(s=>s.path!='/admin').map(s=><a className="opportunityCard" key={s.path} href={s.path}><h3>{s.label} →</h3></a>)}</div></section>
 </main>;
}
