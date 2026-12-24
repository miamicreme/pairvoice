export type WalletCurrencySummary={
 currency:string;earnedCents:number;paidCents:number;availableCents:number;balanceRevision:string;
};
function safeInteger(value:unknown):number|null{
 if(typeof value==='string'&&!/^-?\d+$/.test(value))return null;
 if(typeof value!=='number'&&typeof value!=='string')return null;
 const parsed=Number(value);
 return Number.isSafeInteger(parsed)?parsed:null;
}
// PostgREST may serialize aggregate bigint as a string or number. Reject
// missing, malformed, duplicate or unsafe values rather than fabricating zero.
export function parseWalletSummary(data:unknown):WalletCurrencySummary[]|null{
 if(!Array.isArray(data)||!data.length)return null;
 const result:WalletCurrencySummary[]=[],seen=new Set<string>();
 for(const candidate of data){
  if(!candidate||typeof candidate!=='object')return null;
  const row=candidate as Record<string,unknown>,currency=row.currency;
  if(typeof currency!=='string'||!(/^[A-Z]{3}$/).test(currency)||seen.has(currency))return null;
  const earnedCents=safeInteger(row.earned_cents),paidCents=safeInteger(row.paid_cents),availableCents=safeInteger(row.available_cents);
  if(earnedCents===null||paidCents===null||availableCents===null||paidCents<0||typeof row.balance_revision!=='string'||!row.balance_revision)return null;
  result.push({currency,earnedCents,paidCents,availableCents,balanceRevision:row.balance_revision});seen.add(currency);
 }
 return result;
}
export function selectWalletCurrency(rows:WalletCurrencySummary[],requested:string){
 const normalized=requested.trim().toUpperCase(),match=rows.find(row=>row.currency===normalized);
 const selected=match||rows.find(row=>row.currency==='USD')||rows[0];
 return {selected,unavailable:!!normalized&&!match};
}
// Caller passes a server-created opaque digest scoped to the verified account
// and this currency's ledger/payout revision. Do not share old keys across
// accounts or carry an uncertain old request into a new balance snapshot.
export function walletStorageKey(scope:string,currency:string,amount:number):string|null{
 if(!/^[a-f0-9]{64}$/.test(scope)||!(/^[A-Z]{3}$/).test(currency)||!Number.isSafeInteger(amount)||amount<=0)return null;
 return 'pairvoice:payout:v2:'+scope+':'+currency+':'+String(amount);
}
