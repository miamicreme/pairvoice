export type UiLanguage='en'|'es';
export type Query=Record<string,string|string[]|undefined>;

export function queryValue(value:Query[string]):string{
 return typeof value==='string'?value:'';
}
export function uiLanguage(explicit:unknown,acceptLanguage='',market:unknown=''):UiLanguage{
 if(explicit==='en'||explicit==='es')return explicit;
 if(market==='ES')return'es';
 return /^es(?:[-_,;]|$)/i.test(acceptLanguage.trim())?'es':'en';
}
export function safeReturnPath(value:unknown,fallback='/dashboard'):string{
 if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||/[\\\u0000-\u001f\u007f]/.test(value))return fallback;
 try{
  const target=new URL(value,'https://pairvoice.invalid');
  if(target.origin!=='https://pairvoice.invalid'||target.pathname.startsWith('//')||/^\/(?:%2f|%5c)/i.test(target.pathname))return fallback;
  return target.pathname+target.search+target.hash;
 }catch{return fallback}
}
export function localPath(path:string,query:Record<string,string|undefined>={}):string{
 const p=new URLSearchParams();
 for(const [key,value] of Object.entries(query))if(value)p.set(key,value);
 return path+(p.size?'?'+p.toString():'');
}
export function dashboardPath(campaign:string,partnerCode:string,lang:UiLanguage):string{
 return localPath('/dashboard',{campaign,partnerCode,lang});
}
export function withReturnLanguage(next:unknown,lang:UiLanguage):string{
 const url=new URL(safeReturnPath(next),'https://pairvoice.invalid');
 if(url.pathname==='/dashboard'||url.pathname==='/wallet')url.searchParams.set('lang',lang);
 return url.pathname+url.search+url.hash;
}
export function signinPath(next:unknown,lang:UiLanguage,auth?:string):string{
 return localPath('/signin',{next:withReturnLanguage(next,lang),lang,auth});
}
export function initialJoin(q:Query,acceptLanguage:string){
 const market=queryValue(q.market),lang=uiLanguage(queryValue(q.lang),acceptLanguage,market);
 return {campaign:queryValue(q.campaign),partnerCode:queryValue(q.partnerCode).trim().toUpperCase(),market:market==='ES'||(!market&&lang==='es')?'ES' as const:'US' as const,lang};
}
export function signupFromNext(next:string,lang:UiLanguage):string{
 const url=new URL(safeReturnPath(next),'https://pairvoice.invalid');
 return localPath('/join',{campaign:url.pathname==='/dashboard'?url.searchParams.get('campaign')||undefined:undefined,partnerCode:url.pathname==='/dashboard'?url.searchParams.get('partnerCode')||undefined:undefined,lang,market:lang==='es'?'ES':'US'});
}
export function languageFromReturnPath(next:string,explicit:unknown,acceptLanguage=''):UiLanguage{
 const lang=new URL(safeReturnPath(next),'https://pairvoice.invalid').searchParams.get('lang');
 return uiLanguage(explicit==='en'||explicit==='es'?explicit:lang,acceptLanguage);
}
