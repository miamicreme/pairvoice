import {describe,it,expect,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import type {ReactNode} from 'react';
import {nextGigs} from './participant-experience';
import type {PublicOpportunity} from './public-marketplace';
import PublicGuide from '../components/PublicGuide';
import CampaignConsentCard from '../components/CampaignConsentCard';
import ReturningGigCard from '../components/ReturningGigCard';
vi.mock('next/link',()=>({default:({href,children}:{href:string;children:ReactNode})=><a href={href}>{children}</a>}));
const item=(slug:string,countryCode='US',languageCode='en',requirements={})=>({slug,name:slug,countryCode,languageCode,requirements} as PublicOpportunity);
describe('repeat gig eligibility and public documentation',()=>{
 it('excludes enrolled campaigns, QA and mismatches',()=>{
  const items=[item('prior'),item('new'),item('qa-fixture'),item('hidden','US','en',{qa_only:true}),item('other','ES','es'),item('wrong-lang','US','es')];
  expect(nextGigs(items,'US','en',['prior'],true).map(o=>o.slug)).toEqual(['new']);
  expect(nextGigs(items,'US','en',[],false)).toEqual([]);
 });
 it.each(['en','es'] as const)('renders accessible public guides and all documented catalog fields in %s',lang=>{
  const guide=renderToStaticMarkup(<PublicGuide lang={lang} kind="participant"/>);
  const docs=renderToStaticMarkup(<PublicGuide lang={lang} kind="integration"/>);
  expect(guide).toContain('id="record"');expect(guide).toContain('id="recover"');expect(guide).toContain('id="return"');expect(guide).toContain('/dashboard?lang='+lang);
  expect(docs).toContain('GET /api/opportunities');expect(docs).toContain('participantPayoutCents');expect(docs).toContain('id="contract"');expect(docs).toContain('id="onboarding"');expect(docs).toContain('href="/api/opportunities"');
 });
 it('does not claim consent is unavailable while loading',()=>{
  const html=renderToStaticMarkup(<CampaignConsentCard campaignSlug="test" campaignName="Test" lang="en"/>);
  expect(html).toContain('Loading campaign documents');expect(html).not.toContain('not yet available');expect(html).not.toContain('Accept both documents');
 });
 it('requires separate explicit application before capture',()=>{
  const html=renderToStaticMarkup(<ReturningGigCard slug="new" name="New gig" sessionCount={7} lang="en"/>);
  expect(html).toContain('Apply for this gig');expect(html).not.toContain('Confirm application');
 });
});
