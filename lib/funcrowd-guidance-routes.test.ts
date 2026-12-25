import {beforeEach,describe,it,expect,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {GET,POST} from '../app/api/work/funcrowd/route';
const id='f0000000-0000-4000-8000-000000000001',run='f0000000-0000-4000-8000-000000000002';
const {state}=vi.hoisted(()=>({state:{user:true,provider:'FUNCROWD',rpc:vi.fn()}}));
vi.mock('./supabase-server',()=>({
 sessionClient:async()=>({auth:{getUser:async()=>({data:{user:state.user?{id:'verified-user'}:null},error:null})}}),
 serviceClient:()=>({rpc:state.rpc,from:(table:string)=>{
  const data=table==='pairs'?{campaign_id:'c',campaign_version_id:'v'}:table==='campaigns'?{slug:'us-english-v1',provider:state.provider}:{rules:{}};
  const chain:any={};chain.select=()=>chain;chain.eq=()=>chain;chain.maybeSingle=async()=>({data,error:null});return chain;
 }})
}));
const snapshot={run:{id:run,attempt:2,state:'REWORK_REQUIRED'},campaign:{sessions:7,hardMin:1201,hardMax:1439}};
const sessions=Array.from({length:7},(_,i)=>({topic:'Topic '+i,approved:true,durationSeconds:1260,status:'UPLOADED'}));
const request=(body?:object)=>new NextRequest('https://staging.pairvoice.com/api/work/funcrowd?pairId='+id,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:undefined);
beforeEach(()=>{state.user=true;state.provider='FUNCROWD';state.rpc.mockReset().mockImplementation(async(name:string)=>name==='read_funcrowd_guidance'?{data:snapshot,error:null}:{data:{revision:1,payload:{sessions}},error:null})});
describe('guide API authorization and attempt integrity',()=>{
 it('rejects anonymous and non-FunCrowd requests before RPC',async()=>{
  state.user=false;expect((await GET(request())).status).toBe(403);
  state.user=true;state.provider='QA_MOCK';expect((await GET(request())).status).toBe(403);expect(state.rpc).not.toHaveBeenCalled();
 });
 it('uses authenticated user ID, not client-supplied identity',async()=>{
  const r=await POST(request({pairId:id,phase:'attempt',revision:0,runId:run,attempt:2,payload:{sessions},participantId:'other',authUserId:'forged'}));
  expect(r.status).toBe(200);
  expect(state.rpc).toHaveBeenLastCalledWith('save_funcrowd_guidance',expect.objectContaining({p_auth_user_id:'verified-user',p_pair_id:id,p_attempt:2,p_expected_revision:0,p_payload:{sessions}}));
 });
 it('does not save stale or invalid upload reports',async()=>{
  const stale=await POST(request({pairId:id,phase:'attempt',revision:0,runId:run,attempt:1,payload:{sessions}}));expect(stale.status).toBe(409);expect(state.rpc).toHaveBeenCalledTimes(1);
  state.rpc.mockClear();
  const invalid=await POST(request({pairId:id,phase:'attempt',revision:0,runId:run,attempt:2,payload:{sessions:sessions.map((s,i)=>i?s:{...s,durationSeconds:1200})}}));
  expect(invalid.status).toBe(400);expect(state.rpc).toHaveBeenCalledTimes(1);
 });
 it('does not expose data when database rejects membership',async()=>{
  state.rpc.mockResolvedValueOnce({data:null,error:{message:'guidance_forbidden'}});
  const r=await GET(request());expect(r.status).toBe(403);expect(await r.json()).toEqual({code:'guidance_forbidden'});
 });
});
