import {beforeEach,describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import type {AdminRole} from './admin-access';
const data=vi.hoisted(()=>({role:'OPERATIONS' as AdminRole,fail:false,queries:[] as string[]}));
vi.mock('./admin-server',()=>({requireAdmin:async()=>({role:data.role,db:{
 rpc:async()=>({data:{approvedPairs:2,launchTarget:20,qaApprovedPairs:1,launchProgress:10,activePairs:3,leads:7,converted:4,approvalRate:50,qaPairs:8,financials:[{currency:'USD',approvedRevenueCents:100,participantCostCents:20,referralCostCents:10,acquisitionSpendCents:0,contributionCents:70,unknownRevenuePairs:0}],pipeline:[{state:'READY',count:3}]},error:null}),
 from:(table:string)=>{data.queries.push(table);const c:any={};for(const m of ['select','order','in'])c[m]=()=>c;c.then=(res:any,rej:any)=>Promise.resolve(table==='subsystem_controls'?{data:[{subsystem:'PAYOUT',enabled:false}],error:null}:{data:null,count:data.fail?null:2,error:data.fail?{message:'failed'}:null}).then(res,rej);return c}
}})}));
import MissionControl from '../app/admin/page';
beforeEach(()=>{data.role='OPERATIONS';data.fail=false;data.queries=[]});
describe('mission control operator dashboard',()=>{
 it('renders one attention section, no duplicate workspace directory; no operations financial data',async()=>{
  const html=renderToStaticMarkup(await MissionControl());expect(html).toContain('Needs attention');expect(html).toContain('Reviews to complete');expect(html).not.toContain('Workspaces');expect(html).not.toContain('Approved business economics');expect(data.queries).not.toContain('payouts');expect(html).toContain('Payout: Paused');expect(html).toContain('Matching: Unknown');
 });
 it('shows finance only to a payment role and excludes restricted QA links',async()=>{
  data.role='PAYMENTS';const html=renderToStaticMarkup(await MissionControl());expect(html).toContain('Payouts to review');expect(html).toContain('Approved business economics');expect(html).not.toContain('Reviews to complete');expect(data.queries).not.toContain('pairs');
 });
 it('displays unavailable rather than zero when a queue query fails',async()=>{
  data.fail=true;const html=renderToStaticMarkup(await MissionControl());expect(html).toContain('Unavailable');expect(html).not.toContain('>0</b>');
 });
 it('does not request financial or operational queue data for a read-only role',async()=>{
  data.role='VIEW_ONLY';const html=renderToStaticMarkup(await MissionControl());expect(html).not.toContain('Needs attention');expect(html).not.toContain('Approved business economics');expect(data.queries).toEqual(['subsystem_controls']);
 });
});
