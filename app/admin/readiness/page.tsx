import {requireAdmin} from '../../../lib/admin-server';
import {releaseReadiness} from '../../../lib/admin-readiness';
export default async function ReleaseReadiness(){
 const admin=await requireAdmin();if(!admin)return null;
 try{
  const result=await releaseReadiness(admin),failed=result.checks.filter(c=>!c.pass).sort((a,b)=>Number(b.blocking)-Number(a.blocking)),passed=result.checks.filter(c=>c.pass);
  return <main className="admin admin-shell"><h1>Release readiness</h1><div className={result.ready?'panel':'admin-notice'}><strong>{result.ready?'Configuration gates clear':result.blockingFailures+' blocking checks'}</strong><p>{passed.length} of {result.checks.length} checks passed. External provider, payout and migration rehearsal require separate verification.</p></div>
   {failed.length>0&&<section className="panel"><h2>Needs attention</h2><div className="admin-attention">{failed.map(c=><div className="ops-row" key={c.key}><div><strong>{c.label}</strong><span>{c.detail}</span></div><small>{c.blocking?'Blocker':'Watch'}</small></div>)}</div></section>}
   <details className="admin-disclosure"><summary>{passed.length} passed checks</summary><div className="admin-attention">{passed.map(c=><div className="ops-row" key={c.key}><div><strong>{c.label}</strong><span>{c.detail}</span></div><small>Passed</small></div>)}</div></details>
  </main>;
 }catch{return <main className="admin"><h1>Readiness unavailable</h1><p role="alert">Configuration could not be verified. Do not promote.</p></main>}
}
