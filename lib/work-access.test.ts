import {describe,it,expect} from 'vitest';
import {selectedWorkDestination,workDevice} from './work-access';

describe('work destination',()=>{
 const mobile={iosLaunchUrl:'https://apps.apple.com/example',androidLaunchUrl:'https://play.google.com/example'};
 it('detects the platform and never sends desktop to a mobile store',()=>{
  expect(workDevice('iPhone')).toBe('ios');expect(workDevice('Android')).toBe('android');expect(workDevice('Linux')).toBe('desktop');
  expect(selectedWorkDestination(mobile,'desktop','id')).toBeNull();
  expect(selectedWorkDestination(mobile,'ios','id')).toBe(mobile.iosLaunchUrl);
  expect(selectedWorkDestination(mobile,'android','id')).toBe(mobile.androidLaunchUrl);
 });
 it('rejects non-HTTPS and credential-bearing destinations',()=>{
  expect(selectedWorkDestination({launchUrl:'javascript:alert(1)'},'desktop','id')).toBeNull();
  expect(selectedWorkDestination({launchUrl:'https://user:password@not-valid.example'},'desktop','id')).toBeNull();
 });
 it('uses an isolated QA destination with pair context only',()=>{
  expect(selectedWorkDestination({providerKey:'qa-mock-20261224',launchUrl:'https://staging.pairvoice.com/qa/mock-work'},'desktop','pair-id')).toBe('https://staging.pairvoice.com/qa/mock-work?pairId=pair-id');
  expect(selectedWorkDestination({providerKey:'qa-mock-20261224',launchUrl:'https://pairvoice.com/qa/mock-work'},'desktop','pair-id')).toBeNull();
 });
});
