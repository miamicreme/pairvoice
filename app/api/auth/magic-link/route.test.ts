import {beforeEach,describe,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
const mocks=vi.hoisted(()=>({participant:vi.fn(),rpc:vi.fn(),generateLink:vi.fn(),send:vi.fn()}));
vi.mock('../../../../lib/supabase-server',()=>({serviceClient:()=>({
 from:()=>({select:()=>({eq:()=>({maybeSingle:mocks.participant})})}),
 rpc:mocks.rpc,auth:{admin:{generateLink:mocks.generateLink}}
})}));
vi.mock('../../../../lib/email',()=>({sendAuthConfirmationEmail:mocks.send}));
import {POST} from './route';
function request(intent='signup',lang='en'){
 return new NextRequest('https://pairvoice.com/api/auth/magic-link',{method:'POST',body:JSON.stringify({email:'qa@example.com',intent,lang,next:'/dashboard?lang='+lang})});
}
const generated={data:{properties:{hashed_token:'fake-test-token',action_link:'https://provider.invalid/verify'}},error:null};
beforeEach(()=>{
 vi.resetAllMocks();
 vi.stubEnv('NEXT_PUBLIC_SITE_URL','https://pairvoice.com');
 mocks.participant.mockResolvedValue({data:{id:'test',auth_user_id:null},error:null});
 mocks.rpc.mockResolvedValue({data:true,error:null});
 mocks.generateLink.mockResolvedValue(generated);
 mocks.send.mockResolvedValue(undefined);
});
describe('passwordless production signup email',()=>{
 it('generates a signup link with a unique strong password, but delivers only a scanner-safe confirmation URL',async()=>{
  const res=await POST(request());
  expect(res.status).toBe(200);
  const input=mocks.generateLink.mock.calls[0][0];
  expect(input).toMatchObject({type:'signup',email:'qa@example.com',options:{redirectTo:'https://pairvoice.com/dashboard'}});
  expect(input.password).toMatch(/^Aa1![a-f0-9]{64}$/);
  const mail=mocks.send.mock.calls[0][0];
  const url=new URL(mail.confirmUrl);
  expect(url.origin+url.pathname).toBe('https://pairvoice.com/auth/confirm');
  expect(url.searchParams.get('type')).toBe('signup');
  expect(url.searchParams.get('token_hash')).toBe('fake-test-token');
  expect(mail.confirmUrl).not.toContain(input.password);
  expect(await res.json()).toEqual({ok:true,redirectHost:'https://pairvoice.com',scannerSafe:true});
  await POST(request());
  expect(mocks.generateLink.mock.calls[1][0].password).not.toEqual(input.password);
 });
 it('uses a passwordless magic link for an existing linked user',async()=>{
  mocks.participant.mockResolvedValue({data:{id:'test',auth_user_id:'auth-test'},error:null});
  expect((await POST(request('recover-existing'))).status).toBe(200);
  expect(mocks.generateLink.mock.calls[0][0]).toEqual({type:'magiclink',email:'qa@example.com',options:{redirectTo:'https://pairvoice.com/dashboard'}});
 });
 it('recovers a preexisting auth user and preserves Spanish language',async()=>{
  mocks.generateLink.mockResolvedValueOnce({data:null,error:{message:'User already registered'}});
  expect((await POST(request('recover-existing','es'))).status).toBe(200);
  expect(mocks.generateLink.mock.calls[1][0]).toEqual({type:'magiclink',email:'qa@example.com',options:{redirectTo:'https://pairvoice.com/dashboard'}});
  const mail=mocks.send.mock.calls[0][0];expect(mail.language).toBe('es');
  expect(new URL(mail.confirmUrl).searchParams.get('type')).toBe('magiclink');
  expect(new URL(mail.confirmUrl).searchParams.get('lang')).toBe('es');
 });
 it('reports mail failure truthfully and permits a successful retry',async()=>{
  const spy=vi.spyOn(console,'error').mockImplementation(()=>{});
  try{
   mocks.send.mockRejectedValueOnce(new Error('synthetic mail failure'));
   expect((await POST(request())).status).toBe(500);
   expect((await POST(request('recover-existing'))).status).toBe(200);
   expect(mocks.send).toHaveBeenCalledTimes(2);
  }finally{spy.mockRestore();}
 });
 it('does not generate a link when the rate limit is reached',async()=>{
  mocks.rpc.mockResolvedValue({data:false,error:null});
  expect((await POST(request())).status).toBe(429);
  expect(mocks.generateLink).not.toHaveBeenCalled();
 });
});
