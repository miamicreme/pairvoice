import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {NextRequest} from 'next/server';
const mocks=vi.hoisted(()=>({getUser:vi.fn(),createServerClient:vi.fn()}));
vi.mock('@supabase/ssr',()=>({createServerClient:mocks.createServerClient}));
import {middleware} from '../middleware';
describe('admin middleware uses verified session rather than Basic auth',()=>{
 beforeEach(()=>{
  vi.clearAllMocks();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','https://test.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY','public-test-key');
  mocks.getUser.mockResolvedValue({data:{user:null},error:null});
  mocks.createServerClient.mockReturnValue({auth:{getUser:mocks.getUser}});
 });
 afterEach(()=>vi.unstubAllEnvs());
 it('redirects unsigned-in admin page to contextual passwordless sign-in',async()=>{
  const result=await middleware(new NextRequest('https://stage.example.test/admin/qa?lang=es'));
  const target=new URL(result.headers.get('location')!);
  expect(target.pathname).toBe('/signin');
  expect(target.searchParams.get('next')).toBe('/admin/qa?lang=es');
  expect(target.searchParams.get('lang')).toBe('es');
 });
 it('returns 401 instead of Basic challenge to unsigned-in API callers',async()=>{
  const result=await middleware(new NextRequest('https://stage.example.test/api/admin/payouts',{headers:{Authorization:'Basic ZmFrZTpmYWtl'}}));
  expect(result.status).toBe(401);
  expect(result.headers.get('WWW-Authenticate')).toBeNull();
 });
 it('lets a verified session reach the server layout/API RBAC check without a Basic password',async()=>{
  mocks.getUser.mockResolvedValue({data:{user:{id:'verified'}},error:null});
  const result=await middleware(new NextRequest('https://stage.example.test/api/admin/qa'));
  expect(result.status).toBe(200);
  expect(result.headers.get('x-middleware-next')).toBe('1');
 });
 it('forwards a refreshed cookie to downstream server components and the browser',async()=>{
  mocks.createServerClient.mockImplementation((_u,_k,opts)=>({auth:{getUser:async()=>{opts.cookies.setAll([{name:'test-session',value:'refreshed',options:{path:'/',httpOnly:true}}]);return {data:{user:{id:'verified'}},error:null}}}}));
  const result=await middleware(new NextRequest('https://stage.example.test/admin',{headers:{cookie:'test-session=stale'}}));
  expect(result.cookies.get('test-session')?.value).toBe('refreshed');
  expect(result.headers.get('x-middleware-request-cookie')).toContain('test-session=refreshed');
 });
 it('fails closed for admin routes without public authentication config',async()=>{
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','');
  expect((await middleware(new NextRequest('https://stage.example.test/admin'))).status).toBe(503);
 });
});
