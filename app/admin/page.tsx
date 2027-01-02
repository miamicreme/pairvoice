import {requireAdmin} from '../../lib/admin-server';
import Link from 'next/link';
import {permittedSections,qaStates} from '../../lib/admin-console';
import {displayAdminState} from '../../lib/admin-ui';

const money=(c:number,currency:string)=>new Intl.NumberFormat('en-US',{style:'currency',currency}).format(c/100);
export default async function MissionControl(){
 const admin=await requireAdmin();if(!admin)return null;
 const sections=permittedSections(admin.role),allows=(path:string)=>sections.some(s=>s.path===path);
 const canSeeMetrics=['SUPER_ADMIN','OPERATIONS','PAYMENTS'].includes(admin.role);
 const canSeeFinance=allows('/admin/payments');
 const db=admin.db;
 const [result,controls,qa,payouts,messages]=await Promise.all([
  canSeeMetrics?db.rpc('admin_mission_metrics'):null,
  db.from('subsystem_controls').select('subsystem,enabled').order('subsystem'),
  allows('/admin/qa')?db.from('pairs').select('id',{count:'exact',head:true}).in('state',qaStates.filter(s=>s!=='REWORK_REQUIRED')):null,
  canSeeFinance?db.from('payouts').select('id',{count:'exact',head:true}).in('state',['REQUESTED','PROCESSING','FAILED']):null,
  allows('/admin/operations')?db.from('outbox_events').select('id',{count:'exact',head:true}).in('status',['FAILED','DEAD_LETTER']):null
 ]);
 const stats=result?.data;
 const systems=['MATCHING','WORK','MESSAGING','REFERRAL','PAYOUT'].map(key=>({key,enabled:controls.data?.find(c=>c.subsystem===key)?.enabled??null}));
 const actions=[{path:'/admin/qa',label:'Reviews to complete',query:qa},{path:'/admin/payments',label:'Payouts to review',query:payouts},{path:'/admin/operations',label:'Messaging exceptions',query:messages}].filter(a=>a.query!==null);
 return <main className="admin admin-shell" id="admin-content">
  <header className="admin-head"><div><h1>Mission Control</h1><p>Daily operations at a glance</p></div><Link className="admin-secondary-link" href="/admin/readiness">Release readiness →</Link></header>
  {actions.length>0&&<section className="panel"><h2>Needs attention</h2><div className="admin-attention">{actions.map(a=><Link className="admin-attention-row" key={a.path} href={a.path}><span>{a.label}</span><b data-attention={Boolean(a.query&&!a.query.error&&(a.query.count??0)>0)}>{a.query?.error||a.query?.count==null?'Unavailable':a.query.count}</b><span aria-hidden="true">›</span></Link>)}</div><small>Operational queues include staging test records.</small></section>}
  {result?.error&&<p role="alert" className="error">Business metrics unavailable. Do not use this screen for launch decisions until refreshed.</p>}
  {stats&&<><section className="mission-card"><div><h2>{stats.approvedPairs} / {stats.launchTarget} approved real pairs</h2><p>{stats.qaApprovedPairs} mock approvals excluded.</p><progress aria-label="Real approval target progress" max={100} value={Math.min(100,Math.max(0,Number(stats.launchProgress)||0))}/></div><strong>{stats.launchProgress}%</strong></section>
   <section className="kpi-grid" aria-label="Business metrics"><article><span>Active real pairs</span><b>{stats.activePairs}</b></article><article><span>Leads</span><b>{stats.leads}</b></article><article><span>Converted</span><b>{stats.converted}</b></article><article><span>Approval rate</span><b>{stats.approvalRate==null?'—':stats.approvalRate+'%'}</b></article><article><span>QA fixture pairs</span><b>{stats.qaPairs}</b></article></section>
  </>}
  <section className="panel"><div className="admin-section-heading"><h2>System status</h2>{allows('/admin/operations')&&<Link href="/admin/operations">Manage →</Link>}</div>{controls.error&&<p role="alert" className="error">Unable to verify subsystem status.</p>}<div className="health-grid">{systems.map(c=><span className="health-pill" data-enabled={c.enabled===null?'unknown':c.enabled} key={c.key}>{displayAdminState(c.key)}: {c.enabled===null?'Unknown':c.enabled?'Enabled':'Paused'}</span>)}</div></section>
  {stats&&<>{canSeeFinance&&<section className="panel"><h2>Approved business economics</h2><p>Recorded revenue, not collected cash. Unknown client prices and unallocated referral adjustments need reconciliation.</p><div className="opportunityGrid">{stats.financials.map((f:any)=><article key={f.currency} className="opportunityCard"><h3>{f.currency}</h3><dl className="admin-finance"><dt>Approved revenue</dt><dd>{money(f.approvedRevenueCents,f.currency)}</dd><dt>Participant cost</dt><dd>{money(f.participantCostCents,f.currency)}</dd><dt>Referral cost</dt><dd>{money(f.referralCostCents,f.currency)}</dd><dt>Acquisition spend</dt><dd>{money(f.acquisitionSpendCents,f.currency)}</dd><dt>Recorded contribution</dt><dd>{money(f.contributionCents,f.currency)}</dd></dl>{f.unknownRevenuePairs>0&&<p role="alert">{f.unknownRevenuePairs} approved pairs lack a client price.</p>}</article>)}</div></section>}
   <section className="panel"><div className="admin-section-heading"><h2>Real pair pipeline</h2>{allows('/admin/campaigns')&&<Link href="/admin/campaigns">Manage pairs →</Link>}</div><div className="admin-pipeline">{stats.pipeline.map((p:any)=><div key={p.state}><small>{displayAdminState(p.state)}</small><b>{p.count}</b></div>)}</div></section></>}
 </main>;
}
