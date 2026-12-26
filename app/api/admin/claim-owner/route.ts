import {NextResponse} from 'next/server';
import {sessionClient,serviceClient} from '../../../../lib/supabase-server';
export async function POST(){
 const configured=String(process.env.PAIRVOICE_OWNER_EMAIL||'').trim().toLowerCase();
 if(!configured)return NextResponse.json({error:'Owner bootstrap is not configured.'},{status:503});
 const auth=await sessionClient(),{data,error}=await auth.auth.getUser();
 if(error||!data.user?.email||!data.user.email_confirmed_at)return NextResponse.json({error:'Verified sign-in required.'},{status:401});
 if(data.user.email.toLowerCase()!==configured)return NextResponse.json({error:'This account is not the configured PairVoice owner.'},{status:403});
 const {data:result,error:claimError}=await serviceClient().rpc('admin_claim_verified_owner',{p_user:data.user.id});
 if(claimError)return NextResponse.json({error:'Owner bootstrap is unavailable or an active owner already exists.'},{status:409});
 return NextResponse.json(result);
}
