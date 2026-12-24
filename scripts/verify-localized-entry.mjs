// Run after npm run build. No real account, email, database or payout operations.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
const listen=async(server)=>{server.listen(0,'127.0.0.1');await once(server,'listening');return server.address().port};
const fixture=createServer((req,res)=>{
 res.setHeader('content-type','application/json');
 if(req.method==='POST'&&req.url.includes('/rpc/public_opportunities')){
  res.end(JSON.stringify([{slug:'es-spain-v1',name:'Spain Spanish Conversation Recording',job_family:'Paired Conversation Recording',country_code:'ES',language_code:'es',locale:'es-ES',participant_count:2,pair_compensation_cents:5000,currency:'USD',requires_pair:true},{slug:'us-english-v1',name:'U.S. English Conversation Recording',job_family:'Paired Conversation Recording',country_code:'US',language_code:'en',locale:'en-US',participant_count:2,pair_compensation_cents:6000,currency:'USD',requires_pair:true}]));
 }else if(req.method==='GET'&&req.url.includes('/rest/v1/legal_documents')){
  res.end(JSON.stringify([{title:'Términos de prueba',body_text:'Documento de prueba local.',locale:'es',version:1,published_at:'2026-01-01'}]));
 }else{res.statusCode=403;res.end('{}')}
});
const dbPort=await listen(fixture);
const reserve=createServer(),port=await listen(reserve);
await new Promise(resolve=>reserve.close(resolve));
const base='http://127.0.0.1:'+port;
const app=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{
 env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:'+dbPort,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'local-test-only',SUPABASE_SERVICE_ROLE_KEY:'local-test-only',NEXT_PUBLIC_SITE_URL:base,RESEND_API_KEY:'',PAIRVOICE_INTERNAL_SECRET:'',CRON_SECRET:'',PAYPAL_MODE:'sandbox',PAYPAL_CLIENT_ID:'',PAYPAL_CLIENT_SECRET:''},stdio:'inherit'
});
const get=async(path,language='en-US')=>{
 const res=await fetch(new URL(path,base),{redirect:'manual',headers:{'accept-language':language},signal:AbortSignal.timeout(5000)});
 const html=await res.text();
 const visible=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'').replace(/<[^>]+>/g,'');
 return {status:res.status,location:res.headers.get('location'),html,visible};
};
try{
 let ready=false;
 for(let n=0;n<30;n++){try{if((await get('/api/health')).status===200){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,500))}
 assert(ready,'Local candidate did not start');
 let r=await get('/?lang=es');assert.equal(r.status,200);assert.match(r.visible,/España/);assert.match(r.visible,/Estados Unidos/);assert.match(r.visible,/Grabación de conversaciones en español de España/);assert.match(r.visible,/Grabación de conversaciones en inglés de Estados Unidos/);assert.match(r.visible,/Grabación de conversaciones en pareja/);assert.match(r.visible,/PROCESO DE PAIRVOICE/);assert.match(r.visible,/PREGUNTAS FRECUENTES/);assert.doesNotMatch(r.visible,/PAIRVOICE FLOW|United States|Spain Spanish Conversation Recording|Paired Conversation Recording|FAQ/);assert.match(r.visible,/\$50/);assert.match(r.visible,/\$60/);assert.match(r.html,/lang="es"/);
 r=await get('/?lang=en','es-ES');assert.equal(r.status,200);assert.match(r.visible,/Spain Spanish Conversation Recording/);assert.match(r.visible,/U.S. English Conversation Recording/);assert.match(r.visible,/PAIRVOICE FLOW/);assert.match(r.visible,/FAQ/);
 r=await get('/join?lang=es&campaign=es-spain-v1&partnerCode=PVTEST');
 assert.equal(r.status,200);assert.match(r.visible,/Correo electrónico/);assert.match(r.visible,/Acepto recibir comunicaciones/);assert.doesNotMatch(r.visible,/Email address/);assert.match(r.html,/href="\/terms\?lang=es"/);assert.match(r.html,/href="\/privacy\?lang=es"/);
 r=await get('/join?lang=en&market=ES','es-ES');assert.equal(r.status,200);assert.match(r.visible,/Email address/);assert.doesNotMatch(r.visible,/Correo electrónico/);
 r=await get('/dashboard?campaign=es-spain-v1&partnerCode=PVTEST&lang=es');assert.equal(r.status,307);
 const signin=new URL(r.location,base),next=signin.searchParams.get('next');assert.equal(signin.pathname,'/signin');assert.equal(signin.searchParams.get('lang'),'es');assert.deepEqual(Object.fromEntries(new URL(next,base).searchParams),{campaign:'es-spain-v1',partnerCode:'PVTEST',lang:'es'});
 r=await get(signin.pathname+signin.search);assert.equal(r.status,200);assert.match(r.visible,/Correo electrónico/);assert.match(r.html,/\/join\?campaign=es-spain-v1&amp;partnerCode=PVTEST&amp;lang=es/);
 r=await get('/wallet?lang=es');assert.equal(r.status,307);assert.equal(new URL(r.location,base).pathname,'/signin');assert.equal(new URL(new URL(r.location,base).searchParams.get('next'),base).pathname,'/wallet');
 r=await get('/auth/confirm?token_hash=fake-local-only&type=signup&lang=es&next='+encodeURIComponent(next));assert.equal(r.status,200);assert.match(r.visible,/Confirma tu acceso/);
 r=await get('/terms?lang=es');assert.equal(r.status,200);assert.match(r.visible,/Términos de prueba/);
 console.log('PASS: all 9 localized entry smoke checks (isolated fixture, no real accounts).');
}finally{app.kill('SIGTERM');fixture.close();}
