export type WorkDevice='desktop'|'ios'|'android';
export type WorkDestination={providerKey?:string;launchUrl?:string|null;androidLaunchUrl?:string|null;iosLaunchUrl?:string|null};
export function workDevice(ua:string):WorkDevice{
 if(/iPhone|iPad|iPod/i.test(ua))return 'ios';
 if(/Android/i.test(ua))return 'android';
 return 'desktop';
}
function httpsDestination(value:string|null|undefined):URL|null{
 if(!value)return null;
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u:null;}catch{return null}
}
export function selectedWorkDestination(access:WorkDestination,device:WorkDevice,pairId:string):string|null{
 // Do not open an unrelated platform's app store from desktop or another OS.
 const raw=device==='ios'?(access.iosLaunchUrl||access.launchUrl):device==='android'?(access.androidLaunchUrl||access.launchUrl):access.launchUrl;
 const url=httpsDestination(raw);
 if(!url)return null;
 if(access.providerKey==='qa-mock-20261224'){
  if(url.origin!=='https://staging.pairvoice.com'||url.pathname!=='/qa/mock-work')return null;
  url.searchParams.set('pairId',pairId);
 }
 return url.toString();
}
