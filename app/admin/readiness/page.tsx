import {requireAdmin} from '../../../lib/admin-server';
import {releaseReadiness} from '../../../lib/admin-readiness';
export default async function ReleaseReadiness(){
 const admin=await requireAdmin();
 if(!admin)return null;
 try{
  const result=await releaseReadiness(admin);
  return <main className="admin admin-shell"><h1>{result.ready?'Configuration gates clear':'Launch blockers remain'}</h1><p>{result.blockingFailures} blocking configuration checks. This is not an end-to-end certification; verify external provider, automated payouts and migration rehearsal separately.</p><div className="opportunityGrid">{[...result.checks].sort((a,b)=>Number(a.pass)-Number(b.pass)||Number(b.blocking)-Number(a.blocking)).map(c=><article className="opportunityCard" key={c.key}><small>{c.blocking?'RELEASE GATE':'WATCH'}</small><h3>{c.pass?'✓':'✕'} {c.label}</h3><p>{c.detail}</p></article>)}</div></main>
 }catch{return <main className="admin"><h1>Readiness unavailable</h1><p role="alert">Configuration could not be verified. Do not promote.</p></main>}
}
