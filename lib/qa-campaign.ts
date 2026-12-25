// Test fixtures are permitted only on the explicitly configured staging origin.
// Require the server configuration AND request host: a forged query flag cannot
// enable QA in production; missing/incorrect config always denies the fixture.
export function isStagingQaHost(host:string|null|undefined,env:Record<string,string|undefined>=process.env){
 return env.PAIRVOICE_ENVIRONMENT==='staging'
  && (env.NEXT_PUBLIC_SITE_URL||'').replace(/\/$/,'')==='https://staging.pairvoice.com'
  && host?.toLowerCase()==='staging.pairvoice.com';
}
export function isQaCampaign(slug:string,rules:Record<string,unknown>|null|undefined){
 const flagged=(key:string)=>rules?.[key]===true||rules?.[key]==='true';
 return /^qa(?:-|_)/i.test(slug.trim())||flagged('qa_only')||flagged('simulated')||flagged('no_real_payout');
}
export function campaignVisible(slug:string,rules:Record<string,unknown>|null|undefined,host:string|null|undefined,env:Record<string,string|undefined>=process.env){
 return !isQaCampaign(slug,rules)||isStagingQaHost(host,env);
}
