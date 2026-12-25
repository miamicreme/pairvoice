import {describe,it,expect} from 'vitest';
import {campaignDestinationPatch,clientApprovalEvidenceRequired,hasClientApprovalEvidence} from './funcrowd-phase1';
describe('FunCrowd Phase 1 operations',()=>{
 it('preserves destinations omitted from a patch',()=>{
  expect(campaignDestinationPatch({invitationCode:'CODE'})).toEqual({});
  expect(campaignDestinationPatch({launchUrl:'https://example.test/work'})).toEqual({launch_url:'https://example.test/work'});
 });
 it('supports deliberate clearing and validated per-device destinations',()=>{
  expect(campaignDestinationPatch({launchUrl:'',iosLaunchUrl:'https://apps.apple.com/us/app/funcrowd/id1574837524',androidLaunchUrl:null})).toEqual({launch_url:null,ios_launch_url:'https://apps.apple.com/us/app/funcrowd/id1574837524',android_launch_url:null});
 });
 it('rejects unsafe, malformed, or credential-bearing URLs',()=>{
  for(const launchUrl of ['javascript:alert(1)','http://example.test','https://user:password@example.test','not a URL',123])expect(()=>campaignDestinationPatch({launchUrl})).toThrow();
 });
 it('requires evidence for FunCrowd client approval only',()=>{
  expect(clientApprovalEvidenceRequired('funcrowd','CLIENT','APPROVED')).toBe(true);
  expect(clientApprovalEvidenceRequired('FUNCROWD','INTERNAL','APPROVED')).toBe(false);
  expect(clientApprovalEvidenceRequired('FUNCROWD','CLIENT','REWORK_REQUIRED')).toBe(false);
  expect(clientApprovalEvidenceRequired('QA_MOCK','CLIENT','APPROVED')).toBe(false);
 });
 it('rejects missing, blank, non-string or oversized approval evidence',()=>{
  expect(hasClientApprovalEvidence('review-123','Verified buyer acceptance of current attempt')).toBe(true);
  for(const value of [null,undefined,'','  ',12,'x'.repeat(501)])expect(hasClientApprovalEvidence(value,'Verified')).toBe(false);
  expect(hasClientApprovalEvidence('review-123','')).toBe(false);
  expect(hasClientApprovalEvidence('review-123','x'.repeat(4001))).toBe(false);
 });
});
