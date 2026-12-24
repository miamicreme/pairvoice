export function publicSignupResponse(value:unknown,partnerLinkStatus?:'PENDING'|'NEEDS_RETRY'){
 const result=value&&typeof value==='object'?value as Record<string,unknown>:{};
 const code=(name:string)=>typeof result[name]==='string'?result[name]:undefined;
 return {ok:result.ok===true,participantCode:code('participantCode'),pairCode:code('pairCode'),inviteCode:code('inviteCode'),...(partnerLinkStatus?{partnerLinkStatus}:{})};
}
