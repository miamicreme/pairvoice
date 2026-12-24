import {describe,it,expect,vi,beforeEach} from 'vitest';
import {adminRoute,isAdminPageReturn,isAuthorizedAdmin} from './admin-access';
const mocks=vi.hoisted(()=>({
 getUser:vi.fn(),maybeSingle:vi.fn(),eq:vi.fn(),select:vi.fn(),from:vi.fn(),serviceClient:vi.fn(),sessionClient:vi.fn()
}));
vi.mock('./supabase-server',()=>({sessionClient:mocks.sessionClient,serviceClient:mocks.serviceClient}));
import {requireAdmin} from './admin-server';
describe('admin route boundaries',()=>{
 it('protects pages and APIs without matching unrelated prefixes',()=>{
  expect(adminRoute('/admin')).toBe('page');
  expect(adminRoute('/admin/qa')).toBe('page');
  expect(adminRoute('/api/admin')).toBe('api');
  expect(adminRoute('/api/admin/payouts')).toBe('api');
  expect(adminRoute('/administrator')).toBe(null);
  expect(adminRoute('/api/administer')).toBe(null);
  expect(isAdminPageReturn('/admin/qa?lang=es')).toBe(true);
  expect(isAdminPageReturn('/api/admin/payouts')).toBe(false);
 });
 it('does not infer financial privileges from any other role',()=>{
  expect(isAuthorizedAdmin({active:true,role:'OPERATIONS'},['SUPER_ADMIN','PAYMENTS'])).toBe(false);
  expect(isAuthorizedAdmin({active:true,role:'PAYMENTS'},['SUPER_ADMIN','QA_REVIEWER','OPERATIONS'])).toBe(false);
  expect(isAuthorizedAdmin({active:false,role:'SUPER_ADMIN'})).toBe(false);
  expect(isAuthorizedAdmin({active:true,role:'EXTERNAL'})).toBe(false);
 });
});
describe('secure admin session and permission check',()=>{
 beforeEach(()=>{
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({data:{user:{id:'verified-user'}},error:null});
  mocks.maybeSingle.mockResolvedValue({data:{role:'OPERATIONS',active:true},error:null});
  mocks.eq.mockReturnValue({maybeSingle:mocks.maybeSingle});
  mocks.select.mockReturnValue({eq:mocks.eq});
  mocks.from.mockReturnValue({select:mocks.select});
  mocks.serviceClient.mockReturnValue({from:mocks.from});
  mocks.sessionClient.mockResolvedValue({auth:{getUser:mocks.getUser}});
 });
 it('rejects an unauthenticated request before accessing service-role data',async()=>{
  mocks.getUser.mockResolvedValue({data:{user:null},error:null});
  expect(await requireAdmin()).toBeNull();
  expect(mocks.serviceClient).not.toHaveBeenCalled();
 });
 it('rejects an auth provider error, even with a user-shaped result',async()=>{
  mocks.getUser.mockResolvedValue({data:{user:{id:'unverified'}},error:new Error('auth unavailable')});
  expect(await requireAdmin()).toBeNull();
  expect(mocks.serviceClient).not.toHaveBeenCalled();
 });
 it('binds membership lookup to the verified user and grants their authorized role',async()=>{
  const result=await requireAdmin(['OPERATIONS']);
  expect(result?.role).toBe('OPERATIONS');
  expect(mocks.eq).toHaveBeenCalledWith('user_id','verified-user');
 });
 it('denies signed-in participants without admin membership and inactive members',async()=>{
  mocks.maybeSingle.mockResolvedValue({data:null,error:null});
  expect(await requireAdmin()).toBeNull();
  mocks.maybeSingle.mockResolvedValue({data:{role:'SUPER_ADMIN',active:false},error:null});
  expect(await requireAdmin()).toBeNull();
 });
 it('denies wrong roles, including an OPERATIONS admin requesting payments',async()=>{
  expect(await requireAdmin(['SUPER_ADMIN','PAYMENTS'])).toBeNull();
  expect(await requireAdmin(['OPERATIONS'])).not.toBeNull();
 });
 it('fails closed if membership verification fails',async()=>{
  mocks.maybeSingle.mockResolvedValue({data:{role:'SUPER_ADMIN',active:true},error:new Error('db unavailable')});
  expect(await requireAdmin()).toBeNull();
 });
});
