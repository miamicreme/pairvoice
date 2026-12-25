import{describe,it,expect,vi,afterEach}from'vitest';
import{campaignVisible,isQaCampaign,isStagingQaHost}from'./qa-campaign';
import{mapPublicOpportunities,type RawOpportunity}from'./public-marketplace';
import{paypalBaseUrl,paypalPayoutsConfigured}from'./paypal';

const staging={PAIRVOICE_ENVIRONMENT:'staging',NEXT_PUBLIC_SITE_URL:'https://staging.pairvoice.com'};
const production={PAIRVOICE_ENVIRONMENT:'production',NEXT_PUBLIC_SITE_URL:'https://pairvoice.com'};
const fixture='qa-mock-20261224';
afterEach(()=>vi.unstubAllEnvs());
describe('staging-only QA boundaries',()=>{
 it('fails closed when production, config or host is missing or mismatched',()=>{
  for(const host of ['pairvoice.com','www.pairvoice.com','staging.pairvoice.com.evil.test',null]){
   expect(campaignVisible(fixture,{},host,staging)).toBe(false);
  }
  expect(campaignVisible(fixture,{},'staging.pairvoice.com',production)).toBe(false);
  expect(campaignVisible(fixture,{},'staging.pairvoice.com',{})).toBe(false);
  expect(isStagingQaHost('staging.pairvoice.com',staging)).toBe(true);
 });
 it('recognizes explicitly tagged, simulated and no-real-payment fixtures regardless of slug',()=>{
  for(const key of ['qa_only','simulated','no_real_payout']){
   expect(isQaCampaign('other-fixture',{[key]:true})).toBe(true);
   expect(campaignVisible('other-fixture',{[key]:'true'},'pairvoice.com',production)).toBe(false);
  }
  expect(campaignVisible('us-english-v1',{},'pairvoice.com',production)).toBe(true);
 });
 it('uses the same mapping for production catalog and signup picker',()=>{
  vi.stubEnv('PAIRVOICE_ENVIRONMENT','staging');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL','https://staging.pairvoice.com');
  const row={name:'Campaign',country_code:'US',language_code:'en',locale:'en-US',accent_target:null,participant_count:2,sessions_required:7,target_seconds_min:1260,target_seconds_max:1320,device_requirement:null,pair_compensation_cents:6000,currency:'USD',job_family:null,recording_mode:null,requires_pair:true,rules:{}} as Omit<RawOpportunity,'slug'>;
  const rows=[{...row,slug:'us-english-v1'},{...row,slug:fixture},{...row,slug:'other-fixture',rules:{qa_only:true}}];
  expect(mapPublicOpportunities(rows,'pairvoice.com').map(r=>r.slug)).toEqual(['us-english-v1']);
  expect(mapPublicOpportunities(rows,'staging.pairvoice.com')).toHaveLength(3);
  vi.stubEnv('PAIRVOICE_ENVIRONMENT','production');
  expect(mapPublicOpportunities(rows,'staging.pairvoice.com')).toHaveLength(1);
 });
 it('blocks a live PayPal endpoint unless the environment and site are production',()=>{
  expect(paypalBaseUrl({...staging,PAYPAL_MODE:'sandbox'})).toBe('https://api-m.sandbox.paypal.com');
  expect(()=>paypalBaseUrl({...staging,PAYPAL_MODE:'live'})).toThrow('paypal_live_mode_requires_production');
  expect(()=>paypalBaseUrl({PAYPAL_MODE:'live'})).toThrow();
  expect(paypalBaseUrl({...production,PAYPAL_MODE:'live'})).toBe('https://api-m.paypal.com');
  expect(paypalPayoutsConfigured({...staging,PAYPAL_MODE:'sandbox'})).toBe(false);
  const credentials={PAYPAL_CLIENT_ID:'test-only',PAYPAL_CLIENT_SECRET:'test-only',PAYPAL_WEBHOOK_ID:'test-only'};
  expect(paypalPayoutsConfigured({...staging,...credentials,PAYPAL_MODE:'sandbox'})).toBe(true);
  expect(paypalPayoutsConfigured({...staging,...credentials,PAYPAL_MODE:'live'})).toBe(false);
 });
});
