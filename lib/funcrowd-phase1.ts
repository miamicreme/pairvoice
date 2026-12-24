// Phase 1 is an authorized manual handoff, not an assumed provider API.
export function isFunCrowd(provider:unknown):boolean{
 return typeof provider==='string'&&provider.trim().toUpperCase()==='FUNCROWD';
}
export function campaignDestinationPatch(body:Record<string,unknown>):Record<string,string|null>{
 const result:Record<string,string|null>={};
 for(const [key,column] of [['launchUrl','launch_url'],['iosLaunchUrl','ios_launch_url'],['androidLaunchUrl','android_launch_url']] as const){
  if(!Object.prototype.hasOwnProperty.call(body,key))continue;
  const value=body[key];
  if(value===null||value===''){result[column]=null;continue}
  if(typeof value!=='string')throw new Error(key+' must be an HTTPS URL or blank.');
  const trimmed=value.trim();if(!trimmed){result[column]=null;continue}
  let url:URL;
  try{url=new URL(trimmed)}catch{throw new Error(key+' must be an HTTPS URL or blank.')}
  if(url.protocol!=='https:'||url.username||url.password)throw new Error(key+' must be an HTTPS URL without credentials.');
  result[column]=url.toString();
 }
 return result;
}
export function clientApprovalEvidenceRequired(provider:unknown,stage:string,decision:string):boolean{
 return isFunCrowd(provider)&&stage==='CLIENT'&&decision==='APPROVED';
}
export function hasClientApprovalEvidence(reference:unknown,notes:unknown):boolean{
 return typeof reference==='string'&&reference.trim().length>0&&reference.trim().length<=500
  &&typeof notes==='string'&&notes.trim().length>0&&notes.trim().length<=4000;
}
