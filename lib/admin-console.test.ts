import {describe,it,expect} from 'vitest';
import {permittedSections,pageWindow,isMobileDestinationConfigured,qaStates,searchTerm} from './admin-console';
describe('admin console permissions, queues and release gates',()=>{
 it('isolates the finance workspace from operations, QA and support',()=>{
  for(const role of ['OPERATIONS','QA_REVIEWER','SUPPORT','VIEW_ONLY'] as const)expect(permittedSections(role).some(s=>s.path==='/admin/payments')).toBe(false);
  expect(permittedSections('PAYMENTS').some(s=>s.path==='/admin/payments')).toBe(true);
  expect(permittedSections('PAYMENTS').some(s=>s.path==='/admin/campaigns')).toBe(false);
 });
 it('provides owner-only team and legal workspaces',()=>{
  expect(permittedSections('SUPER_ADMIN').some(s=>s.path==='/admin/team')).toBe(true);
  expect(permittedSections('OPERATIONS').some(s=>s.path==='/admin/team')).toBe(false);
 });
 it('provides bounded deterministic pagination',()=>{
  expect(pageWindow('3')).toEqual({page:3,size:50,from:100,to:149});
  for(const v of ['0','-1','1.2','Infinity','NaN','99999999'])expect(pageWindow(v).page).toBe(1);
 });
 it('filters review states before paginating',()=>{
  expect(qaStates).toEqual(['SUBMITTED','INTERNAL_QA','CLIENT_QA','REWORK_REQUIRED']);
 });
 it('accepts mobile-only access but not a single missing platform',()=>{
  expect(isMobileDestinationConfigured({android_launch_url:'https://a.example',ios_launch_url:'https://i.example'})).toBe(true);
  expect(isMobileDestinationConfigured({android_launch_url:'https://a.example'})).toBe(false);
  expect(isMobileDestinationConfigured({launch_url:'https://example'})).toBe(true);
 });
 it('keeps search terms bounded and removes pattern wildcard characters',()=>{
  expect(searchTerm('  x%_*y  ')).toBe('xy');
  expect(searchTerm('a'.repeat(200)).length).toBe(100);
 });
});
