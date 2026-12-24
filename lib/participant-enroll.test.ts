import {describe,it,expect,vi,beforeEach} from 'vitest';
import {NextRequest} from 'next/server';
import {POST} from '../app/api/participant/enroll/route';
const s=vi.hoisted(()=>({user:{id:'verified'} as {id:string}|null,profile:{id:'p1',first_name:'Test',email:'verified@example.test',phone:'+13055550123',country_code:'US',primary_language_code:'en'},campaign:{id:'c1',slug:'new',campaign_versions:[{status:'PUBLISHED',country_code:'US',language_code:'en',rules:{}}]},rpc:vi.fn()}));
vi.mock('./supabase-server',()=>{function query(data:unknown){const chain:any={select:()=>chain,eq:()=>chain,maybeSingle:async()=>({data,error:null})};return chain}return {sessionClient:async()=>({auth:{getUser:async()=>({data:{user:s.user},error:null})},from:()=>query(s.profile)}),serviceClient:()=>({from:()=>query(s.campaign),rpc:s.rpc})}});
const req=(body:Record<string,unknown>)=>new NextRequest('https://staging.pairvoice.com/api/participant/enroll',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
const valid={campaign:'new',is18Plus:true,consent:true};
beforeEach(()=>{s.user={id:'verified'};s.campaign.campaign_versions[0].country_code='US';s.rpc.mockReset().mockResolvedValue({data:{ok:true},error:null})});
describe('authenticated returning enrollment',()=>{
 it('requires verified authentication and explicit consent',async()=>{
  s.user=null;expect((await POST(req(valid))).status).toBe(401);s.user={id:'verified'};expect((await POST(req({...valid,consent:false}))).status).toBe(400);expect(s.rpc).not.toHaveBeenCalled();
 });
 it('uses verified profile even if caller supplies other identity',async()=>{
  expect((await POST(req({...valid,email:'attacker@example.test',phone:'bad',countryCode:'ES',participantId:'other'}))).status).toBe(200);
  expect(s.rpc).toHaveBeenCalledWith('register_campaign_participant',expect.objectContaining({p_email:'verified@example.test',p_phone:'+13055550123',p_country_code:'US',p_marketing_consent:false,p_consent:true}));
 });
 it('rejects incompatible and QA campaigns without registration',async()=>{
  s.campaign.campaign_versions[0].country_code='ES';expect((await POST(req(valid))).status).toBe(400);
  s.campaign.campaign_versions[0].country_code='US';expect((await POST(req({...valid,campaign:'qa-fixture'}))).status).toBe(400);expect(s.rpc).not.toHaveBeenCalled();
 });
 it('reports existing enrollment without creating a second account',async()=>{
  s.rpc.mockResolvedValue({data:null,error:{message:'already_enrolled_in_campaign'}});expect((await POST(req(valid))).status).toBe(409);
 });
});
