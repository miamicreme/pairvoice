import {serviceClient} from './supabase-server';
import {fetchPayPalPayoutBatch,fetchPayPalPayoutItem} from './paypal';
import {paypalRecoveryItemId,paypalItemSettlement,sandboxRecipientAllowed} from './paypal-settlement';
import {resolvePayPalRecipient} from './payout-recipient';
type Db=ReturnType<typeof serviceClient>;
const validId=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9]{1,30}$/.test(value);
export function storedRecoveryBatch(attempt:{state:string;provider_reference?:unknown;result_metadata?:unknown}){
 const metadata=attempt.result_metadata as {paypal_batch_id?:unknown}|null;
 const ref=metadata?.paypal_batch_id||(attempt.state==='PROCESSING'?attempt.provider_reference:null);
 return validId(ref)?ref:null;
}
// Read-only provider lookups followed by an idempotent ledger reconciliation.
// This function never creates/transmits a payout or releases an ambiguous hold.
export async function recoverPayPalAttempt(db:Db,attemptId:string,explicitBatch?:string){
 const {data:attempt,error}=await db.from('provider_payout_attempts').select('id,state,payout_id,provider_reference,submit_claimed_at,result_metadata').eq('id',attemptId).eq('provider','paypal-payouts').maybeSingle();
 if(error)throw new Error('recovery_attempt_lookup_failed');
 if(!attempt||!attempt.submit_claimed_at)return 'unclaimed' as const;
 const stored=storedRecoveryBatch(attempt);
 if(explicitBatch&&(!validId(explicitBatch)||(stored&&explicitBatch!==stored)))return 'mismatch' as const;
 const batchId=explicitBatch||stored;
 if(!batchId)return 'missing_batch' as const;
 if(attempt.state==='FAILED')return 'terminal_review' as const;
 const {data:payout,error:payoutError}=await db.from('payouts').select('participant_id,amount_cents,currency,payout_method_id').eq('id',attempt.payout_id).single();
 if(payoutError||!payout)throw new Error('recovery_payout_lookup_failed');
 const {data:method,error:methodError}=await db.from('participant_payout_methods').select('provider,provider_recipient_reference').eq('id',payout.payout_method_id).eq('participant_id',payout.participant_id).single();
 if(methodError||!method||method.provider!=='PAYPAL')throw new Error('recovery_method_lookup_failed');
 const recipient=resolvePayPalRecipient(method.provider_recipient_reference);
 if(!sandboxRecipientAllowed(recipient))return 'not_allowlisted' as const;
 const batch=await fetchPayPalPayoutBatch(batchId);
 const itemId=paypalRecoveryItemId(batch,batchId,attemptId);
 if(!itemId)return 'mismatch' as const;
 const item=await fetchPayPalPayoutItem(itemId);
 const settlement=paypalItemSettlement(item,{attemptId,itemId,batchId,recipient,amountCents:Number(payout.amount_cents),currency:String(payout.currency)});
 if(!settlement)return 'mismatch' as const;
 if(settlement.outcome!=='SUCCEEDED')return 'held_for_review' as const;
 if(attempt.state==='SUCCEEDED')return 'already_settled' as const;
 const {data:resolution,error:reconcileError}=await db.rpc('reconcile_verified_paypal_attempt',{
  p_attempt_id:attemptId,p_outcome:'SUCCEEDED',p_provider_reference:itemId,
  p_result_metadata:{paypal_item_id:itemId,paypal_batch_id:batchId,transaction_status:settlement.status,recovery_source:'provider_poll'},p_last_error:null,
  p_actor_label:'SYSTEM:PAYPAL_RECOVERY',p_reason:'Verified PayPal batch and item after interrupted callback'
 });
 if(reconcileError)throw new Error('recovery_reconcile_failed');
 if(resolution?.conflict)return 'terminal_review' as const;
 if(resolution?.duplicate)return 'already_settled' as const;
 return 'reconciled' as const;
}
export async function recoverKnownPayPalPayouts(db:Db){
 const {data,error}=await db.from('provider_payout_attempts').select('id,state,provider_reference,result_metadata').eq('provider','paypal-payouts').in('state',['PROCESSING','UNKNOWN','MANUAL_REVIEW']).not('submit_claimed_at','is',null).order('created_at',{ascending:true}).limit(25);
 if(error)throw new Error('recovery_queue_lookup_failed');
 let checked=0,reconciled=0,held=0,errors=0;
 for(const attempt of data||[]){
  if(!storedRecoveryBatch(attempt)){held++;continue;}
  checked++;
  try{const result=await recoverPayPalAttempt(db,attempt.id);if(result==='reconciled'||result==='already_settled')reconciled++;else held++;}
  catch(e){errors++;console.error('PAYPAL_RECOVERY_REQUIRED',attempt.id,e instanceof Error?e.message:'unknown');}
 }
 return {checked,reconciled,held,errors};
}
