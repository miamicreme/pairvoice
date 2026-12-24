import {redirect} from 'next/navigation';
import {headers} from 'next/headers';
import {signinPath,localPath,queryValue,uiLanguage,dashboardPath,type Query} from '../../lib/locale-navigation';
import {sessionClient} from '../../lib/supabase-server';
import WalletActions from '../../components/WalletActions';

import {participantCopy,participantMoney,ledgerLabel,payoutLabel} from '../../lib/participant-copy';

export default async function WalletPage({searchParams}:{searchParams?:Promise<Query>}){
 const q=searchParams?await searchParams:{},lang=uiLanguage(queryValue(q.lang),(await headers()).get('accept-language')||'');
 const t=participantCopy(lang).wallet;
 const money=(cents:number,currency:string)=>participantMoney(cents,currency,lang);
 const auth=await sessionClient(),{data}=await auth.auth.getUser();
 if(!data.user)redirect(signinPath(localPath('/wallet',{lang}),lang));
 const db=auth;
 const {data:p}=await db.from('participants').select('id,first_name').eq('auth_user_id',data.user.id).maybeSingle();
 if(!p)redirect(localPath('/join',{lang}));
 const [{data:ledger},{data:payouts},{data:methods}]=await Promise.all([
  db.from('ledger_entries').select('id,entry_type,amount_cents,currency,created_at').eq('participant_id',p.id).order('created_at',{ascending:false}).limit(20),
  db.from('payouts').select('id,amount_cents,currency,state,provider,created_at').eq('participant_id',p.id).order('created_at',{ascending:false}).limit(10),
  db.from('participant_payout_methods').select('id,provider,label,status,is_default').eq('participant_id',p.id).neq('status','DISABLED').order('created_at',{ascending:false})
 ]);
 const currencies=[...new Set((ledger||[]).map(x=>x.currency))],currency=currencies[0]||'USD';
 const {data:available}=await db.rpc('participant_available_balance',{p_participant_id:p.id,p_currency:currency});
 const availableCents=Number(available||0);
 const totalEarned=(ledger||[]).filter(x=>x.amount_cents>0).reduce((s,x)=>s+x.amount_cents,0);
 const paid=(payouts||[]).filter(x=>x.state==='PAID').reduce((s,x)=>s+x.amount_cents,0);
 const latestLedger=(ledger||[]).slice(0,3),latestPayout=(payouts||[])[0];
 return <main className="walletApp" lang={lang}>
  <header className="walletTop"><a href={dashboardPath('','',lang)} aria-label={t.back}>←</a><div className="logo">PAIR<span>VOICE</span></div><span>{t.wallet}</span></header>
  <section className="walletBalance"><small>{t.available}</small><strong>{money(availableCents,currency)}</strong><p>{availableCents>0?t.ready:t.earn}</p></section>
  <section className="walletMiniStats"><div><small>{t.earned}</small><strong>{money(totalEarned,currency)}</strong></div><div><small>{t.paid}</small><strong>{money(paid,currency)}</strong></div></section>
  <WalletActions availableCents={availableCents} currency={currency} methods={methods||[]} lang={lang}/>
  <details className="walletDetails"><summary>{t.activity} <span>{t.view}</span></summary>
   <div className="walletActivity">{latestLedger.length?latestLedger.map(x=><div key={x.id}><span>{ledgerLabel(x.entry_type,lang)}</span><strong>{money(x.amount_cents,x.currency)}</strong></div>):<p>{t.empty}</p>}</div>
   {latestPayout&&<p className="walletLatestPayout">{t.latest}: {money(latestPayout.amount_cents,latestPayout.currency)} · {payoutLabel(latestPayout.state,lang)}</p>}
  </details>
 </main>;
}
