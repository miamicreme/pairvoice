import {beforeEach,describe,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {POST as review} from '../app/api/admin/qa/route';
import {POST as approve} from '../app/api/admin/approve/route';
import {PATCH as patch} from '../app/api/admin/campaigns/[slug]/access/route';
const state=vi.hoisted(()=>({provider:'FUNCROWD',authorized:true,rpc:vi.fn(),update:vi.fn(),insert:vi.fn()}));
vi.mock('./admin-server',()=>({requireAdmin:async()=>state.authorized?{user:{id:'operator'},role:'OPERATIONS',db:{
 rpc:state.rpc,from:(table:string)=>{
  const result=table==='pairs'?{campaign_id:'campaign'}:table==='campaigns'?{id:'campaign',provider:state.provider}: {campaign_id:'campaign'};
  const chain:any={};
  for(const method of ['select','eq'])chain[method]=()=>chain;
  chain.maybeSingle=async()=>({data:result,error:null});
  chain.update=(row:unknown)=>{state.update(row);return chain};
  chain.insert=(row:unknown)=>{state.insert(row);return chain};
  chain.single=async()=>({data:{provider:state.provider,invitation_code:'existing',launch_url:null,ios_launch_url:'https://apps.apple.com/example',android_launch_url:'https://play.google.com/example'},error:null});
  chain.then=(resolve:Function,reject:Function)=>Promise.resolve({data:result,error:null}).then(resolve as any,reject as any);
  return chain;
 }
}}:null}));
const request=(body:object,method='POST')=>new NextRequest('https://staging.pairvoice.com/api/qa',{method,headers:{'content-type':'application/json'},body:JSON.stringify(body)});
const base={pairId:'pair',stage:'CLIENT',decision:'APPROVED',idempotencyKey:'approval-key'};
beforeEach(()=>{state.authorized=true;state.provider='FUNCROWD';state.rpc.mockReset().mockResolvedValue({data:{ok:true},error:null});state.update.mockClear();state.insert.mockClear()});
describe('manual provider review boundaries',()=>{
 it('rejects unauthenticated and unverified FunCrowd approvals without calling the financial RPC',async()=>{
  state.authorized=false;expect((await review(request(base))).status).toBe(403);
  state.authorized=true;expect((await review(request(base))).status).toBe(400);
  expect((await review(request({...base,externalReference:'   ',notes:'review'}))).status).toBe(400);expect(state.rpc).not.toHaveBeenCalled();
 });
 it('passes recorded evidence to the dedicated review operation',async()=>{
  expect((await review(request({...base,externalReference:'test-acceptance',notes:'Controlled verification'}))).status).toBe(200);
  expect(state.rpc).toHaveBeenCalledWith('record_pair_review',expect.objectContaining({p_external_reference:'test-acceptance',p_notes:'Controlled verification',p_stage:'CLIENT'}));
 });
 it('blocks the direct approval route for FunCrowd and preserves isolated mock QA',async()=>{
  expect((await approve(request(base))).status).toBe(409);expect(state.rpc).not.toHaveBeenCalled();
  state.provider='QA_MOCK';expect((await review(request(base))).status).toBe(200);
 });
 it('omits absent launch destinations from the database patch and rejects invalid URLs',async()=>{
  const params={params:Promise.resolve({slug:'us-english-v1'})};
  expect((await patch(request({provider:'FUNCROWD',invitationCode:'CODE'},'PATCH'),params)).status).toBe(200);
  const row=state.update.mock.calls[0][0];expect(row).not.toHaveProperty('ios_launch_url');expect(row).not.toHaveProperty('android_launch_url');
  state.update.mockClear();
  expect((await patch(request({provider:'FUNCROWD',iosLaunchUrl:'https://u:p@example.test'},'PATCH'),params)).status).toBe(400);
  expect(state.update).not.toHaveBeenCalled();
 });
});
