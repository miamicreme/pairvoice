import{NextRequest,NextResponse}from'next/server';import{createClient}from'@supabase/supabase-js';
import {mapPublicOpportunities,type RawOpportunity} from '../../../lib/public-marketplace';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return NextResponse.json({error:'Catalog is not configured.'},{status:503});
 const db=createClient(url,key,{auth:{persistSession:false}});
 const{data,error}=await db.rpc('public_opportunities');
 if(error){console.error(error);return NextResponse.json({error:'Unable to load opportunities.'},{status:500})}
 const opportunities=mapPublicOpportunities((data||[]) as RawOpportunity[],req.headers.get('host'));
 return NextResponse.json({opportunities},{headers:{'Cache-Control':'no-store'}});
}