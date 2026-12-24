import {redirect} from 'next/navigation';
import Link from 'next/link';
import {headers} from 'next/headers';
import {dashboardPath,signinPath,signupFromNext,uiLanguage,queryValue,localPath,type Query} from '../../lib/locale-navigation';
import {sessionClient,serviceClient} from '../../lib/supabase-server';
import PartnerPoolButton from '../../components/PartnerPoolButton';
import WorkAccessCard from '../../components/WorkAccessCard';
import ExistingPartnerLink from '../../components/ExistingPartnerLink';
import {participantCopy,participantCampaignName,isPreparingPair,isConnectedPair} from '../../lib/participant-copy';

export default async function Dashboard({searchParams}:{searchParams?:Promise<Query>}){
 const q=searchParams?await searchParams:{},handoffCampaign=queryValue(q.campaign).trim(),handoffPartnerCode=queryValue(q.partnerCode).trim().toUpperCase();
 const lang=uiLanguage(queryValue(q.lang),(await headers()).get('accept-language')||'');
 const next=dashboardPath(handoffCampaign,handoffPartnerCode,lang),t=participantCopy(lang).dashboard;
 const walletHref=localPath('/wallet',{lang});
 const auth=await sessionClient(),{data}=await auth.auth.getUser();
 if(!data.user)redirect(signinPath(next,lang));
 const db=auth;
 const {data:p}=await db.from('participants').select('id,first_name,email,country_code,primary_language_code,phone,phone_verified_at').eq('auth_user_id',data.user.id).maybeSingle();
 if(!p)redirect(signupFromNext(next,lang));
 const [{data:pool},{count:approvedJobs},{count:referrals}]=await Promise.all([
  db.from('partner_pool').select('status').eq('participant_id',p.id).maybeSingle(),
  db.from('pair_members').select('pair_id,pairs!inner(state)',{count:'exact',head:true}).eq('pairs.state','APPROVED'),
  db.from('referral_relationships').select('id',{count:'exact',head:true}).eq('referrer_participant_id',p.id)
 ]);
 let handoffErrorMessage='';
 if(handoffCampaign&&handoffPartnerCode){
  // p.id is derived from the authenticated session and bound to auth_user_id above.
  // Never accept a caller-supplied requester ID. This RPC is service-role-only.
  try{
   const {error:handoffError}=await serviceClient().rpc('request_existing_partner',{p_requester_id:p.id,p_target_public_code:handoffPartnerCode,p_campaign_slug:handoffCampaign});
   if(handoffError){console.error('partner invite recovery failed',handoffError.message);handoffErrorMessage=t.handoffError;}
  }catch{handoffErrorMessage=t.handoffError;}
 }
 const {data:enrollments}=await db.from('campaign_enrollments').select('id').eq('participant_id',p.id);
 const enrollmentIds=(enrollments||[]).map(e=>e.id);
 const {data:members}=enrollmentIds.length?await db.from('pair_members').select('pair_id').in('enrollment_id',enrollmentIds).eq('active',true):{data:[] as {pair_id:string}[]};
 const pairIds=[...new Set((members||[]).map(m=>m.pair_id))];
 const {data:allActivePairs}=pairIds.length?await db.from('pairs').select('id,public_code,state,campaigns(name,slug)').in('id',pairIds):{data:[] as any[]};
 const workPairs=(allActivePairs||[]).filter((pair:any)=>['READY','RECORDING','REWORK_REQUIRED','SUBMITTED','INTERNAL_QA','CLIENT_QA'].includes(pair.state));
 const pendingPairs=(allActivePairs||[]).filter((pair:any)=>pair.state==='PARTNER_PENDING');
 const partnerPairs=(allActivePairs||[]).filter((pair:any)=>pair.state==='PARTNER_PENDING');
 const pairedPairs=(allActivePairs||[]).filter((pair:any)=>isPreparingPair(pair.state));
 const nextAction=pendingPairs.length?t.connect:workPairs.length?t.continue:pairedPairs.length?t.getting:!pool?t.find:t.matching;
 const nextCopy=pendingPairs.length?t.connectCopy:workPairs.length?t.continueCopy:pairedPairs.length?t.gettingCopy:!pool?t.findCopy:t.matchingCopy;
 const step2Done=(allActivePairs||[]).some((pair:any)=>isConnectedPair(pair.state));
 return <main id="top" className="appDashboard" lang={lang}>
  <header className="appTopbar"><div className="logo">PAIR<span>VOICE</span></div><Link className="walletPill" href={walletHref} prefetch>{t.wallet} →</Link></header>
  <section className="appHero">
   <p className="eyebrow">{t.your}</p>
   <h1>{t.hello} {p.first_name}.</h1>
   <p className="appPromise">{t.promise}</p>
   <div className="appSteps" aria-label={t.progress}><span className="done">1 {t.joined} ✓</span><span className={step2Done?'done':'active'}>2 {t.partner}{step2Done?' ✓':''}</span><span className={workPairs.length?'active':''}>3 {t.getPaid}</span></div>
  </section>
  {handoffErrorMessage&&<div className="error" role="alert"><p>{handoffErrorMessage}</p></div>}
  <section id="next-action" className="nextActionCard">
   <small>{t.next}</small><h2>{nextAction}</h2><p>{nextCopy}</p>
   {!pool&&!pairedPairs.length&&!workPairs.length&&<PartnerPoolButton lang={lang}/>}
   {pool?.status==='WAITING'&&!pairedPairs.length&&!workPairs.length&&<div className="matchActive">✓ {t.matchingOn}</div>}
   {partnerPairs.length>0&&<a className="primaryActionLink" href="#existing-partner">{t.invite} →</a>}
   {workPairs.length>0&&<a className="primaryActionLink" href="#active-work">{t.continueGig} →</a>}
  </section>
  {partnerPairs.length>0&&<section id="existing-partner" className="taskSection taskSectionPriority"><div className="opportunityGrid">{partnerPairs.map((pair:any)=>{const campaign=Array.isArray(pair.campaigns)?pair.campaigns[0]:pair.campaigns;return campaign?.slug?<ExistingPartnerLink key={pair.id} campaignSlug={campaign.slug} campaignName={participantCampaignName(campaign.name,lang)} lang={lang}/>:null})}</div></section>}
  {workPairs.length>0&&<section id="active-work" className="taskSection taskSectionPriority"><div className="opportunityGrid">{workPairs.map((pair:any)=>{const campaign=Array.isArray(pair.campaigns)?pair.campaigns[0]:pair.campaigns;return <WorkAccessCard key={pair.id} pairId={pair.id} pairCode={pair.public_code} state={pair.state} campaignName={participantCampaignName(campaign?.name,lang)} {...{lang}}/>})}</div></section>}
  <details className="appDetails dashboardDetails">
   <summary>{t.account} <span aria-hidden="true">+</span></summary>
   <div className="compactDetails">
    <span>{p.email}</span>
    <span>{approvedJobs||0} {approvedJobs===1?t.approvedGig:t.approvedGigs} · {referrals||0} {referrals===1?t.referral:t.referrals}</span>
    <span>{t.history}</span>
   </div>
  </details>
  <nav className="appBottomNav" aria-label={t.shortcuts}>
   <a className="active" href="#top"><span aria-hidden="true">⌂</span><b>{t.home}</b></a>
   <a href={partnerPairs.length?"#existing-partner":"#next-action"}><span aria-hidden="true">👥</span><b>{t.partner}</b></a>
   <a href={workPairs.length?"#active-work":"#next-action"}><span aria-hidden="true">●</span><b>{t.gig}</b></a>
   <Link href={walletHref} prefetch><span aria-hidden="true">$</span><b>{t.wallet}</b></Link>
  </nav>
 </main>;
}
