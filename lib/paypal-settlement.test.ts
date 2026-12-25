import{describe,expect,it}from'vitest';
import{paypalItemSettlement,paypalItemAttemptId,paypalWebhookItemId,sandboxRecipientAllowed}from'./paypal-settlement';
const attemptId='87bed357-56a0-4f13-bb71-ef467c149f4a';
const expected={attemptId,itemId:'ITEM123',batchId:'BATCH123',recipient:'qa@example.test',amountCents:3000,currency:'USD'};
const item={payout_item_id:'ITEM123',payout_batch_id:'BATCH123',transaction_status:'SUCCESS',payout_item:{sender_item_id:attemptId,recipient_type:'EMAIL',receiver:'qa@example.test',amount:{value:'30.00',currency:'USD'}}};
describe('PayPal settlement identity',()=>{
 it('uses nested sender item id and verifies exact payout details',()=>{expect(paypalItemAttemptId(item)).toBe(attemptId);expect(paypalWebhookItemId({payout_item_id:'ITEM123'})).toBe('ITEM123');expect(paypalItemSettlement(item,expected)?.outcome).toBe('SUCCEEDED')});
 it('fails closed on altered amount, currency, recipient, batch or attempt',()=>{for(const mismatch of [{...expected,amountCents:2999},{...expected,currency:'EUR'},{...expected,recipient:'other@example.test'},{...expected,batchId:'OTHER'},{...expected,attemptId:'other'},{...expected,itemId:'OTHER'}])expect(paypalItemSettlement(item,mismatch)).toBeNull()});
 it('rejects malformed provider IDs and decimal formats',()=>{expect(paypalWebhookItemId({payout_item_id:'../../oauth'})).toBeNull();expect(paypalItemSettlement({...item,payout_item:{...item.payout_item,amount:{value:'30e0',currency:'USD'}}},expected)).toBeNull()});
 it('never settles pending, held, returned or refunded money as success',()=>{for(const transaction_status of ['PENDING','ONHOLD','UNCLAIMED','BLOCKED','RETURNED','REFUNDED','UNKNOWN'])expect(paypalItemSettlement({...item,transaction_status},expected)?.outcome).toBe('MANUAL_REVIEW')});
 it('negative provider outcome is distinct from success',()=>expect(paypalItemSettlement({...item,transaction_status:'FAILED'},expected)?.outcome).toBe('FAILED'));
 it('sandbox requires an explicit exact recipient allowlist',()=>{expect(sandboxRecipientAllowed('qa@example.test',{})).toBe(false);expect(sandboxRecipientAllowed('qa@example.test',{PAYPAL_MODE:'sandbox',PAYPAL_SANDBOX_RECIPIENT:'QA@example.test'})).toBe(true);expect(sandboxRecipientAllowed('other@example.test',{PAYPAL_MODE:'sandbox',PAYPAL_SANDBOX_RECIPIENT:'qa@example.test'})).toBe(false)});
});
