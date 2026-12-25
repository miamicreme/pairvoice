import {redirect} from 'next/navigation';
import {headers} from 'next/headers';
import {createHash} from 'node:crypto';
import {signinPath,localPath,queryValue,uiLanguage,dashboardPath,type Query} from '../../lib/locale-navigation';
import {sessionClient,serviceClient} from '../../lib/supabase-server';
import WalletActions from '../../components/WalletActions';
import {participantCopy,participantMoney,ledgerLabel,payoutLabel} from '../../lib/participant-copy';
import {subsystemEnabled} from '../../lib/subsystem-controls';
import {parseWalletSummary,selectWalletCurrency} from '../../lib/wallet-summary';

export default async function WalletPage({searchParams}:{searchParams?:Promise<Query>}){
 const q=searchParams?await searchParams:{},lang=uiLanguage(queryValue(q.lang),(await headers()).get('accept-language')||'');
 const t=participantCopy(lang).wallet;
 const money=(cents:number,currency:string)=>participantMoney(cents,currency,lang);
 const top=<header className="walletTop"><a href={dashboardPath('','',lang)} aria-label={t.back}>←</a><div className="logo">PAIR<span>VOICE</span></div><span>{t.wallet}</span></header>;
 const unavailable=()=> <main className="walletApp" lang={lang}>{top}<section className="walletBalance"><p role="alert">{t.unavailable}</p></section></main>;
 const auth=await sessionClient(),{data}=await auth.auth.getUser();
 if(!data.user)redirect(signinPath(localPath('/wallet',{lang,currency:queryValue(q.currency)||undefined}),lang));
 const {data:p,error:participantError}=await auth.from('participants').select('id').eq('auth_user_id',data.user.id).maybeSingle();
 if(participantError)return unavailable();
 if(!p)redirect(localPath('/join',{lang}));
 // Only use service role after resolving the participant from the verified
 // session. No query parameter may choose the account whose wallet is read.
 try{
  const db=serviceClient();
  const {data:rawSummary,error:summaryError}=await db.rpc('participant_wallet_summary',{p_participant_id:p.id});
  const summaries=summaryError?null:parseWalletSummary(rawSummary);
  if(!summaries)return unavailable();
  const {selected,unavailable:currencyUnavailable}=selectWalletCurrency(summaries,queryValue(q.currency));
  if(!selected)return unavailable();
  const {currency,availableCents,earnedCents,paidCents,balanceRevision}=selected;
  const requestScope=createHash('sha256').update(JSON.stringify([p.id,currency,balanceRevision])).digest('hex');
  const payoutEnabled=await subsystemEnabled(db,'PAYOUT');
  const isStaging=process.env.PAIRVOICE_ENVIRONMENT==='staging'||(process.env.NEXT_PUBLIC_SITE_URL||'').startsWith('https://staging.pairvoice.com');
  const [ledger,payouts,methods]=await Promise.all([
   db.from('ledger_entries').select('id,entry_type,amount_cents,currency,created_at').eq('participant_id',p.id).eq('currency',currency).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(3),
   db.from('payouts').select('id,amount_cents,currency,state,created_at').eq('participant_id',p.id).eq('currency',currency).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(1),
   db.from('participant_payout_methods').select('id,provider,status,is_default').eq('participant_id',p.id).neq('status','DISABLED').order('created_at',{ascending:false})
  ]);
  const historyAvailable=!ledger.error&&!payouts.error&&Array.isArray(ledger.data)&&Array.isArray(payouts.data);
  const methodsAvailable=!methods.error&&Array.isArray(methods.data);
  const latestLedger=historyAvailable?ledger.data||[]:[],latestPayout=historyAvailable?payouts.data?.[0]:null;
  return <main className="walletApp" lang={lang}>
   {top}
   {isStaging&&<p role="status">{lang==='es'?'Entorno de pruebas: los saldos y pagos de prueba no representan dinero real.':'Test environment: test balances and payouts do not represent real money.'}</p>}
   <nav className="walletCurrency" aria-label={t.currency}><span>{t.currency}: </span>{summaries.map(row=><a key={row.currency} href={localPath('/wallet',{lang,currency:row.currency})} aria-current={row.currency===currency?'page':undefined} style={{marginRight:12}}>{row.currency}</a>)}</nav>
   {currencyUnavailable&&<p role="status">{t.currencyUnavailable} {currency}.</p>}
   <section className="walletBalance"><small>{t.available}</small><strong>{money(availableCents,currency)}</strong><p>{availableCents>0?t.ready:t.earn}</p></section>
   <section className="walletMiniStats"><div><small>{t.earned}</small><strong>{money(earnedCents,currency)}</strong></div><div><small>{t.paid}</small><strong>{money(paidCents,currency)}</strong></div></section>
   {methodsAvailable?<WalletActions availableCents={availableCents} currency={currency} methods={methods.data||[]} lang={lang} requestScope={requestScope} payoutPaused={!payoutEnabled}/>:<p role="alert">{t.methodUnavailable}</p>}
   <details className="walletDetails"><summary>{t.activity} <span>{t.view}</span></summary>
    {!historyAvailable?<p role="alert">{t.historyUnavailable}</p>:<div className="walletActivity">{latestLedger.length?latestLedger.map(x=><div key={x.id}><span>{ledgerLabel(x.entry_type,lang)}</span><strong>{money(x.amount_cents,x.currency)}</strong></div>):<p>{t.empty}</p>}</div>}
    {latestPayout&&<p className="walletLatestPayout">{t.latest}: {money(latestPayout.amount_cents,latestPayout.currency)} · {payoutLabel(latestPayout.state,lang)}</p>}
   </details>
  </main>;
 }catch{return unavailable()}
}
