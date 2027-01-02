/** Shared client-side safeguards for the admin workspace. Server APIs remain authoritative. */
export function lastAdminPage(total:number,size=50){return Math.max(1,Math.ceil(Math.max(0,total)/size))}
export function needsPageCorrection(page:number,total:number,size=50){return page>lastAdminPage(total,size)}
export function canStartPayout(enabled:unknown,state:string){return enabled===true&&['REQUESTED','FAILED'].includes(state)}
export async function adminJson<T=any>(url:string,options:RequestInit={}):Promise<T>{
 const response=await fetch(url,{...options,cache:'no-store'});
 const data=await response.json().catch(()=>null);
 if(!response.ok){
  if(response.status===401)throw Error('Your administrator session expired. Sign in again, then refresh.');
  if(response.status===403)throw Error('Your administrator role does not permit this action.');
  throw Error(typeof data?.error==='string'?data.error:'The request could not be completed. Refresh before retrying.');
 }
 if(data===null)throw Error('The server returned an unexpected response. Refresh before retrying.');
 return data as T;
}
export function adminPost(body:unknown,method='POST'):RequestInit{return {method,headers:{'content-type':'application/json'},body:JSON.stringify(body)}}
export function displayAdminState(state:string){return state.replaceAll('_',' ').toLowerCase().replace(/^./,s=>s.toUpperCase())}
