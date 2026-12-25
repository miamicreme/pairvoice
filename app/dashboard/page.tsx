import {redirect} from 'next/navigation';
import Link from 'next/link';
import {headers} from 'next/headers';
import {dashboardPath,signinPath,signupFromNext,uiLanguage,queryValue,localPath,type Query} from '../../lib/locale-navigation';
import {sessionClient,serviceClient} from '../../lib/supabase-server';
import PartnerPoolButton from '../../components/PartnerPoolButton';
import WorkAccessCard from '../../components/WorkAccessCard';
import FunCrowdGuidance from '../../components/FunCrowdGuidance';
import {isFunCrowd} from '../../lib/funcrowd-phase1';
import ExistingPartnerLink from '../../components/ExistingPartnerLink';
import CampaignConsentCard from '../../components/CampaignConsentCard';
import ReturningGigCard from '../../components/ReturningGigCard';
import {getPublicOpportunities} from '../../lib/public-marketplace';
import {completedPairStates,reviewPairStates,workPairStates,historyPairStates,experienceCopy,nextGigs} from '../../lib/participant-experience';
import {participantCopy,participantCampaignName,isPreparingPair,isConnectedPair} from '../../lib/participant-copy';

export default async function Dashboard({searchParams}:{searchParams?:Promise<Query>}){
 const q=searchParams?await searchParams:{},handoffCampaign=queryValue(q.campaign).trim(),handoffPartnerCode=queryValue(q.partnerCode).trim().toUpperCase();
 const h=await headers(),lang=uiLanguage(queryValue(q.lang),h.get('accept-language')||'');
 const next=dashboardPath(handoffCampaign,handoffPartnerCode,lang),t=participantCopy(lang).dashboard,x=experienceCopy(lang);
 const walletHref=localPath('/wallet',{lang});
 const auth=await sessionClient(),{data}=await auth.auth.getUser();
 if(!data.user)redirect(signinPath(next,lang));
 const db=auth;
 const {data:p}=await db.from('participants').select('id,first_name,email,country_code,primary_language_code,phone,phone_verified_at').eq('auth_user_id',data.user.id).maybeSingle();
 if(!p)redirect(signupFromNext(next,lang));
 const [{data:pool},{count:referrals}]=await Promise.all([
  db.from('partner_pool').select('status').eq('participant_id',p.id).maybeSingle(),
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
 const {data:enrollments,error:enrollmentError}=await db.from('campaign_enrollments').select('id,campaigns(slug)').eq('participant_id',p.id);
 const enrollmentIds=(enrollments||[]).map(e=>e.id);
 const {data:members,error:membersError}=enrollmentIds.length?await db.from('pair_members').select('pair_id').in('enrollment_id',enrollmentIds).eq('active',true):{data:[] as {pair_id:string}[],error:null};
 const pairIds=[...new Set((members||[]).map(m=>m.pair_id))];
 const {data:allActivePairs,error:pairsError}=pairIds.length?await db.from('pairs').select('id,public_code,state,campaigns(name,slug,provider)').in('id',pairIds):{data:[] as any[],error:null};
 const pairs=allActivePairs||[];
 const campaignOf=(row:any)=>Array.isArray(row.campaigns)?row.campaigns[0]:row.campaigns;
 const recordingPairs=pairs.filter((pair:any)=>workPairStates.includes(pair.state));
 const reviewPairs=pairs.filter((pair:any)=>reviewPairStates.includes(pair.state));
 const workPairs=[...recordingPairs,...reviewPairs];
 const partnerPairs=pairs.filter((pair:any)=>pair.state==='PARTNER_PENDING');
 const pairedPairs=pairs.filter((pair:any)=>isPreparingPair(pair.state));
 const pausedPairs=pairs.filter((pair:any)=>pair.state==='ON_HOLD');
 const historyPairs=pairs.filter((pair:any)=>historyPairStates.includes(pair.state));
 const approvedJobs=historyPairs.filter((pair:any)=>completedPairStates.includes(pair.state)).length;
 const hasOpen=Boolean(workPairs.length||partnerPairs.length||pairedPairs.length||pausedPairs.length);
 const historyAvailable=!enrollmentError&&!membersError&&!pairsError;
 const enrolledSlugs=[...(enrollments||[]),...pairs].map(campaignOf).map(c=>c?.slug).filter((slug):slug is string=>typeof slug==='string');
 const recommendations=historyAvailable&&!hasOpen?nextGigs(await getPublicOpportunities(h.get('host')),p.country_code,p.primary_language_code,enrolledSlugs,true):[];
 const rework=recordingPairs.some((pair:any)=>pair.state==='REWORK_REQUIRED');
 const nextAction=recordingPairs.length?(rework?x.rework:t.continue):reviewPairs.length?x.review:pairedPairs.length?t.getting:partnerPairs.length?t.connect:pausedPairs.length?x.paused:historyAvailable?x.returning:x.historyUnavailable;
 const nextCopy=recordingPairs.length?(rework?x.reworkCopy:t.continueCopy):reviewPairs.length?x.reviewCopy:pairedPairs.length?t.gettingCopy:partnerPairs.length?t.connectCopy:pausedPairs.length?x.pausedCopy:historyAvailable?x.returningCopy:'';
 const step2Done=pairs.some((pair:any)=>isConnectedPair(pair.state));
 const preparingCampaigns=[...new Map(pairedPairs.concat(partnerPairs).map((pair:any)=>campaignOf(pair)).filter(c=>c?.slug).map(c=>[c.slug,c] as const)).values()] as {slug:string;name:string}[];
 return <main id="top" className="appDashboard" lang={lang}>
  <header className="appTopbar"><div className="logo">PAIR<span>VOICE</span></div><Link className="walletPill" href={walletHref} prefetch>{t.wallet} →</Link></header>
  <section className="appHero">
   <p className="eyebrow">{t.your}</p>
   <h1>{t.hello} {p.first_name}.</h1>
   <p className="appPromise">{x.promise}</p>
   <div className="appSteps" aria-label={t.progress}><span className="done">1 {t.joined} ✓</span><span className={step2Done?'done':'active'}>2 {t.partner}{step2Done?' ✓':''}</span><span className={!hasOpen&&approvedJobs?'done':workPairs.length?'active':''}>3 {x.finish}</span></div>
  </section>
  {handoffErrorMessage&&<div className="error" role="alert"><p>{handoffErrorMessage}</p></div>}
  <section id="next-action" className="nextActionCard">
   <small>{t.next}</small><h2>{nextAction}</h2><p>{nextCopy}</p>
   {partnerPairs.length>0&&!pool&&<PartnerPoolButton lang={lang}/>}
   {pool?.status==='WAITING'&&partnerPairs.length>0&&<div className="matchActive">✓ {t.matchingOn}</div>}
   {partnerPairs.length>0&&<a className="primaryActionLink" href="#existing-partner">{t.invite} →</a>}
   {workPairs.length>0&&<a className="primaryActionLink" href="#active-work">{recordingPairs.length?t.continueGig:x.reviewLink} →</a>}
   {!workPairs.length&&pairedPairs.length>0&&preparingCampaigns.length>0&&<a className="primaryActionLink" href="#campaign-consent">{x.consent} →</a>}
   {!hasOpen&&historyAvailable&&<a className="primaryActionLink" href="#new-gigs">{x.browse} →</a>}
   <p><a className="experienceLink" href={localPath('/guide',{lang})}>{x.guide} →</a></p>
  </section>
  {partnerPairs.length>0&&<section id="existing-partner" className="taskSection taskSectionPriority"><div className="opportunityGrid">{partnerPairs.map((pair:any)=>{const campaign=Array.isArray(pair.campaigns)?pair.campaigns[0]:pair.campaigns;return campaign?.slug?<ExistingPartnerLink key={pair.id} campaignSlug={campaign.slug} campaignName={participantCampaignName(campaign.name,lang)} lang={lang}/>:null})}</div></section>}
  {workPairs.length>0&&<section id="active-work" className="taskSection taskSectionPriority"><div className="opportunityGrid">{workPairs.map((pair:any)=>{const campaign=Array.isArray(pair.campaigns)?pair.campaigns[0]:pair.campaigns;return <WorkAccessCard key={pair.id} pairId={pair.id} pairCode={pair.public_code} state={pair.state} provider={campaign?.provider} campaignName={participantCampaignName(campaign?.name,lang)} {...{lang}}/>})}</div></section>}
  {preparingCampaigns.length>0&&<section id="campaign-consent" className="taskSection"><h2>{x.consent}</h2><div className="opportunityGrid">{preparingCampaigns.map(c=><CampaignConsentCard key={c.slug} campaignSlug={c.slug} campaignName={participantCampaignName(c.name,lang)} lang={lang}/>)}</div></section>}
  {pairedPairs.concat(partnerPairs).filter((pair:any)=>isFunCrowd(campaignOf(pair)?.provider)).map((pair:any)=><FunCrowdGuidance key={'guide:'+pair.id} pairId={pair.id} lang={lang} standalone/>)}
  {pausedPairs.length>0&&<section className="taskSection"><h2>{x.paused}</h2><p>{x.pausedCopy}</p>{pausedPairs.map((pair:any)=><p key={pair.id}>{participantCampaignName(campaignOf(pair)?.name,lang)} · {x.onHold}</p>)}</section>}
  <section id="new-gigs" className="taskSection experienceSection"><h2>{x.newGigs}</h2><p>{x.newGigsCopy}</p>
   {!historyAvailable?<p role="alert">{x.historyUnavailable}</p>:hasOpen?<p>{x.finishFirst}</p>:recommendations.length?<div className="opportunityGrid">{recommendations.map(o=><ReturningGigCard key={o.slug} slug={o.slug} name={participantCampaignName(o.name,lang)} sessionCount={o.sessionCount} lang={lang}/>)}</div>:<p>{x.noGigs}</p>}
  </section>
  {historyPairs.length>0&&<section className="taskSection experienceSection"><h2>{x.history}</h2><ul className="experienceHistory">{historyPairs.map((pair:any)=><li key={pair.id}><span>{participantCampaignName(campaignOf(pair)?.name,lang)}</span><strong>{completedPairStates.includes(pair.state)?x.accepted:pair.state==='REJECTED'?x.rejected:x.cancelled}</strong></li>)}</ul></section>}
  <p className="experienceLinks"><a href={localPath('/guide',{lang})}>{x.guide}</a><a href={localPath('/integrations',{lang})}>{x.integration}</a></p>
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
   <a href={workPairs.length?"#active-work":"#new-gigs"}><span aria-hidden="true">●</span><b>{t.gig}</b></a>
   <Link href={walletHref} prefetch><span aria-hidden="true">$</span><b>{t.wallet}</b></Link>
  </nav>
 </main>;
}
