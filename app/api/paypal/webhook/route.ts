import {NextRequest,NextResponse} from 'next/server';
import {serviceClient} from '../../../../lib/supabase-server';
import {verifyPayPalWebhook,fetchPayPalPayoutItem} from '../../../../lib/paypal';
import {paypalItemSettlement,paypalItemAttemptId,paypalWebhookItemId} from '../../../../lib/paypal-settlement';
import {resolvePayPalRecipient} from '../../../../lib/payout-recipient';

type PayPalEvent={id?:string;event_type?:string;resource?:Record<string,unknown>};
export async function POST(req:NextRequest){
 let event:PayPalEvent;
 try{event=await req.json();if(!event||typeof event!=='object')throw new Error('invalid_event')}catch{return NextResponse.json({error:'Invalid PayPal event.'},{status:400})}
 const valid=await verifyPayPalWebhook(req.headers,event).catch(()=>false);
 if(!valid)return NextResponse.json({error:'Invalid PayPal webhook signature.'},{status:400});
 const type=String(event.event_type||'');
 if(!type.startsWith('PAYMENT.PAYOUTS-ITEM.'))return NextResponse.json({ok:true,ignored:true});
 const itemId=paypalWebhookItemId(event.resource||{});
 if(!itemId)return NextResponse.json({error:'Missing or invalid payout item ID.'},{status:400});
 try{
  // Fetch from the configured provider origin, not from a URL supplied in the event.
  const item=await fetchPayPalPayoutItem(itemId);
  const attemptId=paypalItemAttemptId(item);
  if(!attemptId)return NextResponse.json({ok:true,ignored:true,reason:'unrelated_item'});
  const db=serviceClient();
  const {data:attempt,error:attemptError}=await db.from('provider_payout_attempts').select('id,state,payout_id,provider_reference,submit_claimed_at,result_metadata').eq('id',attemptId).eq('provider','paypal-payouts').maybeSingle();
  if(attemptError)throw new Error('attempt_lookup_failed');
  if(!attempt)return NextResponse.json({ok:true,ignored:true,reason:'attempt_not_found'});
  if(!attempt.submit_claimed_at)return NextResponse.json({error:'Payout was not claimed for submission.'},{status:409});
  const {data:payout,error:payoutError}=await db.from('payouts').select('participant_id,amount_cents,currency,payout_method_id').eq('id',attempt.payout_id).single();
  if(payoutError||!payout)throw new Error('payout_lookup_failed');
  const {data:method,error:methodError}=await db.from('participant_payout_methods').select('provider,provider_recipient_reference').eq('id',payout.payout_method_id).eq('participant_id',payout.participant_id).single();
  if(methodError||!method||method.provider!=='PAYPAL')throw new Error('frozen_payout_method_lookup_failed');
  const recipient=resolvePayPalRecipient(method.provider_recipient_reference);
  const settlement=paypalItemSettlement(item,{attemptId,itemId,batchId:attempt.result_metadata?.paypal_batch_id||(attempt.state==='PROCESSING'?attempt.provider_reference:null),recipient,amountCents:Number(payout.amount_cents),currency:String(payout.currency)});
  if(!settlement)return NextResponse.json({error:'PayPal payout details do not match the stored request.'},{status:409});
  if(attempt.state==='SUCCEEDED'||attempt.state==='FAILED'){
   // Contradictory later provider outcomes must be escalated, not silently re-debited.
   if(settlement.outcome!==attempt.state){console.error('PAYOUT_TERMINAL_OUTCOME_REVIEW_REQUIRED',attemptId,settlement.status);return NextResponse.json({error:'Terminal payout outcome requires review.'},{status:409})}
   return NextResponse.json({ok:true,duplicate:true});
  }
  const {data:resolution,error}=await db.rpc('reconcile_verified_paypal_attempt',{
   p_attempt_id:attemptId,p_outcome:settlement.outcome,p_provider_reference:settlement.itemId,
   p_result_metadata:{paypal_event_id:event.id||null,paypal_event_type:type,paypal_item_id:settlement.itemId,paypal_batch_id:settlement.batchId,transaction_status:settlement.status},
   p_last_error:settlement.outcome==='SUCCEEDED'?null:settlement.status,
   p_actor_label:'SYSTEM:PAYPAL_WEBHOOK',p_reason:'Verified PayPal item details and signed webhook'
  });
  if(error)throw new Error('payout_reconcile_failed');
  if(resolution?.conflict)return NextResponse.json({error:'Terminal payout outcome requires review.'},{status:409});
  return NextResponse.json({ok:true,duplicate:resolution?.duplicate===true});
 }catch(e){console.error('PAYPAL_RECONCILIATION_ERROR',e instanceof Error?e.message:'unknown');return NextResponse.json({error:'Unable to reconcile payout webhook.'},{status:503})}
}
