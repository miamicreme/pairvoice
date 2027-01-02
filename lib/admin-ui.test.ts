import {afterEach,describe,expect,it,vi} from 'vitest';
import {adminJson,adminPost,canStartPayout,lastAdminPage,needsPageCorrection} from './admin-ui';
import {isConfiguredOwnerEmail,isAuthorizedAdmin} from './admin-access';
afterEach(()=>vi.unstubAllGlobals());
describe('admin operator failure and safety states',()=>{
 it('never starts payout without explicit enabled state and eligible request',()=>{
  for(const v of [undefined,null,false,'true',1])expect(canStartPayout(v,'REQUESTED')).toBe(false);
  expect(canStartPayout(true,'REQUESTED')).toBe(true);expect(canStartPayout(true,'FAILED')).toBe(true);
  for(const s of ['PROCESSING','PAID','CANCELLED'])expect(canStartPayout(true,s)).toBe(false);
 });
 it('corrects emptied last pages without announcing a false empty queue',()=>{
  expect(lastAdminPage(0)).toBe(1);expect(lastAdminPage(51)).toBe(2);
  expect(needsPageCorrection(2,50)).toBe(true);expect(needsPageCorrection(2,51)).toBe(false);
 });
 it('recognizes only a nonempty exact configured owner, not domain or substring',()=>{
  expect(isConfiguredOwnerEmail(' OWNER@example.test ','owner@example.test')).toBe(true);
  for(const e of ['','owner@else.test','other-owner@example.test',null])expect(isConfiguredOwnerEmail(e,'owner@example.test')).toBe(false);
  expect(isConfiguredOwnerEmail('','')).toBe(false);
  expect(isAuthorizedAdmin(null)).toBe(false);
 });
 it('handles session expiration, denied role, and non-JSON server responses',async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(new Response('',{status:401})).mockResolvedValueOnce(new Response('',{status:403})).mockResolvedValueOnce(new Response('<html>',{status:502})).mockResolvedValueOnce(new Response('invalid',{status:200}));
  vi.stubGlobal('fetch',fetch);
  await expect(adminJson('/api/admin/qa')).rejects.toThrow('session expired');
  await expect(adminJson('/api/admin/qa')).rejects.toThrow('role');
  await expect(adminJson('/api/admin/qa')).rejects.toThrow('Refresh');
  await expect(adminJson('/api/admin/qa')).rejects.toThrow('unexpected response');
 });
 it('keeps admin reads uncached and writes JSON only with the selected method',async()=>{
  const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({ok:true}),{status:200}));vi.stubGlobal('fetch',fetch);
  await expect(adminJson('/api/admin/controls',adminPost({enabled:false},'PATCH'))).resolves.toEqual({ok:true});
  expect(fetch).toHaveBeenCalledWith('/api/admin/controls',expect.objectContaining({method:'PATCH',cache:'no-store',body:'{"enabled":false}'}));
 });
});
