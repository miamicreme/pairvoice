// Provider item details, not a batch status or a webhook's event name, govern settlement.
type Item={payout_item_id?:unknown;payout_batch_id?:unknown;transaction_status?:unknown;payout_item?:{sender_item_id?:unknown;recipient_type?:unknown;receiver?:unknown;amount?:{value?:unknown;currency?:unknown}}};
type Expected={attemptId:string;itemId:string;batchId?:string|null;recipient:string;amountCents:number;currency:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const providerId=/^[A-Za-z0-9]{1,30}$/;
export function paypalWebhookItemId(resource:Record<string,unknown>){const id=String(resource.payout_item_id||'');return providerId.test(id)?id:null}
export function paypalItemAttemptId(item:Item){const id=String(item.payout_item?.sender_item_id||'');return uuid.test(id)?id:null}
export function paypalItemSettlement(item:Item,expected:Expected){
 const details=item.payout_item,amount=details?.amount,value=String(amount?.value??'');
 const cents=/^\d+(?:\.\d{1,2})?$/.test(value)?Number(value.split('.')[0])*100+Number((value.split('.')[1]||'').padEnd(2,'0')):NaN;
 const batch=String(item.payout_batch_id||'');
 if(item.payout_item_id!==expected.itemId||!providerId.test(batch)||
  (expected.batchId&&batch!==expected.batchId)||paypalItemAttemptId(item)!==expected.attemptId||
  details?.recipient_type!=='EMAIL'||String(details?.receiver||'').trim().toLowerCase()!==expected.recipient.trim().toLowerCase()||
  !Number.isSafeInteger(cents)||cents!==expected.amountCents||amount?.currency!==expected.currency)return null;
 const status=String(item.transaction_status||'');
 // BLOCKED/RETURNED/REFUNDED need finance review. Never release funds or automatically
 // reverse an already-settled ledger debit solely on the basis of a later event.
 const outcome=status==='SUCCESS'?'SUCCEEDED':status==='FAILED'||status==='CANCELED'?'FAILED':'MANUAL_REVIEW';
 return {outcome,status,batchId:batch,itemId:expected.itemId};
}
export function sandboxRecipientAllowed(recipient:string,env:Record<string,string|undefined>=process.env){
 if((env.PAYPAL_MODE||'sandbox').toLowerCase()==='live')return true; // paypalBaseUrl independently enforces production.
 const allowed=(env.PAYPAL_SANDBOX_RECIPIENT||'').trim().toLowerCase();
 return Boolean(allowed&&recipient.trim().toLowerCase()===allowed);
}

// PairVoice creates one item per batch. Require full batch identity and exactly one
// matching item; no provider-supplied URL is followed and batch status is not proof.
export function paypalRecoveryItemId(batch:unknown,batchId:string,attemptId:string):string|null{
 const b=batch as {batch_header?:{payout_batch_id?:unknown;sender_batch_header?:{sender_batch_id?:unknown}};items?:Item[];total_items?:unknown;total_pages?:unknown}|null;
 if(!uuid.test(attemptId)||!providerId.test(batchId)||b?.batch_header?.payout_batch_id!==batchId||b.batch_header.sender_batch_header?.sender_batch_id!==`pairvoice-${attemptId}`||!Array.isArray(b.items)||b.items.length!==1||(b.total_items!==undefined&&b.total_items!==1)||(b.total_pages!==undefined&&b.total_pages!==1))return null;
 const item=b.items[0];
 if(paypalItemAttemptId(item)!==attemptId||item.payout_batch_id!==batchId)return null;
 const id=String(item.payout_item_id||'');return providerId.test(id)?id:null;
}
