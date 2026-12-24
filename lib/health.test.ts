import {describe,it,expect,vi} from 'vitest';
import {healthStatus} from './health';
const env={NEXT_PUBLIC_SUPABASE_URL:'https://example.test',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'test',PAIRVOICE_ENVIRONMENT:'staging',RENDER_GIT_COMMIT:'abc'};
describe('health readiness',()=>{
 it('does not claim healthy when configuration is absent',async()=>{const probe=vi.fn();expect(await healthStatus({},probe)).toMatchObject({ok:false,databaseConfigured:false,databaseReachable:false,environment:'unknown'});expect(probe).not.toHaveBeenCalled()});
 it('checks reachability and deployment identity',async()=>expect(await healthStatus(env,async()=>true)).toMatchObject({ok:true,databaseReachable:true,environment:'staging',commit:'abc'}));
 it('fails closed on a database error',async()=>expect(await healthStatus(env,async()=>{throw new Error('unavailable')})).toMatchObject({ok:false,databaseConfigured:true,databaseReachable:false}));
 it('bounds an unresponsive probe',async()=>{vi.useFakeTimers();try{const result=healthStatus(env,()=>new Promise(()=>{}));await vi.advanceTimersByTimeAsync(3000);expect(await result).toMatchObject({ok:false,databaseReachable:false})}finally{vi.useRealTimers()}});
});
