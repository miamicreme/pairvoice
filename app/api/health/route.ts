import {NextResponse} from 'next/server';
import {createClient} from '@supabase/supabase-js';
import {healthStatus} from '../../../lib/health';

export const dynamic='force-dynamic';

export async function GET(){
 const status=await healthStatus(process.env,async(url,key,signal)=>{
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {error}=await db.rpc('public_opportunities').abortSignal(signal);
  return !error;
 });
 return NextResponse.json(status,{status:status.ok?200:503,headers:{'Cache-Control':'no-store'}});
}
