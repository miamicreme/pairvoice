import type {UiLanguage} from './locale-navigation';
export type SessionStatus='PLANNED'|'RECORDED'|'UPLOADED'|'CORRECTION_REQUIRED';
export type SessionEntry={topic:string;approved:boolean;durationSeconds:number;status:SessionStatus};
export type Setup={profile:boolean;project:boolean;partner:boolean;device:boolean;consent:boolean;providerEmail:string;shareEmail:boolean};
export type CampaignRules={country:string;language:string;sessions:number;targetMin:number|null;targetMax:number|null;hardMin:number|null;hardMax:number|null;openingPhrase:string|null};
export type Saved<T>={payload:T;revision:number};
export type Guidance={pairState:string;gates:Record<string,string>;campaign:CampaignRules;setup:Saved<Setup>|null;current:Saved<{sessions:SessionEntry[]}>|null;previous:Saved<{sessions:SessionEntry[]}>|null;partnerEmail:string|null;correction:{topics:number[];instructions:string}|null;run:{id:string;attempt:number;state:string}|null};
export const statuses=['PLANNED','RECORDED','UPLOADED','CORRECTION_REQUIRED'] as const;
export const setupKeys=['device','profile','project','partner','consent'] as const;
export const blankSetup:Setup={profile:false,project:false,partner:false,device:false,consent:false,providerEmail:'',shareEmail:false};
export const setupEditable=(state:string)=>['PARTNER_PENDING','PAIRED','READINESS_PENDING','READY','RECORDING','REWORK_REQUIRED'].includes(state);
export const attemptEditable=(g:Guidance)=>['READY','RECORDING','REWORK_REQUIRED'].includes(g.pairState)&&!!g.run&&['READY','LAUNCHING','IN_PROGRESS','REWORK_REQUIRED'].includes(g.run.state);
export function blankSessions(count:number,previous?:SessionEntry[],correction?:Guidance['correction']):SessionEntry[]{
 if(!Number.isInteger(count)||count<1||count>50)return [];
 return Array.from({length:count},(_,i):SessionEntry=>{
  const p=previous?.[i];
  // Prior reports never become current upload certifications automatically.
  // Preserve names, topic approval claims, and unaffected durations for rechecking.
  const target=!!correction?.topics.includes(i+1);
  return {topic:p?.topic||'',approved:p?.approved===true,durationSeconds:target?0:p?.durationSeconds||0,status:target?'CORRECTION_REQUIRED':'PLANNED'};
 });
}
export function durationValid(seconds:number,r:CampaignRules){
 return Number.isInteger(seconds)&&seconds>0&&seconds<=86400&&(r.hardMin===null||seconds>=r.hardMin)&&(r.hardMax===null||seconds<=r.hardMax);
}
export function allUploaded(sessions:SessionEntry[],rules:CampaignRules){
 return rules.sessions>0&&rules.sessions<=50&&sessions.length===rules.sessions&&sessions.every(s=>s.approved&&s.topic.trim()&&s.status==='UPLOADED'&&durationValid(s.durationSeconds,rules))&&new Set(sessions.map(s=>s.topic.trim().toLowerCase())).size===sessions.length;
}
export function cleanSetup(value:unknown):Setup|null {
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const o=value as Record<string,unknown>;
 if(!setupKeys.every(k=>typeof o[k]==='boolean')||typeof o.providerEmail!=='string'||typeof o.shareEmail!=='boolean')return null;
 const email=o.providerEmail.trim();
 if(email.length>254||(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))||(o.shareEmail&&!email))return null;
 return {device:o.device as boolean,profile:o.profile as boolean,project:o.project as boolean,partner:o.partner as boolean,consent:o.consent as boolean,providerEmail:email,shareEmail:o.shareEmail};
}
export function cleanSessions(value:unknown,rules:CampaignRules):SessionEntry[]|null{
 if(!Array.isArray(value)||value.length!==rules.sessions||rules.sessions<1||rules.sessions>50)return null;
 const seen=new Set<string>(),out:SessionEntry[]=[];
 for(const entry of value){
  if(!entry||typeof entry!=='object'||typeof entry.topic!=='string'||typeof entry.approved!=='boolean'||typeof entry.durationSeconds!=='number'||!Number.isInteger(entry.durationSeconds)||entry.durationSeconds<0||entry.durationSeconds>86400||!statuses.includes(entry.status))return null;
  const topic=entry.topic.trim().replace(/\s+/g,' '),key=topic.toLowerCase();
  if(topic.length>120||(key&&seen.has(key))||(!topic&&entry.approved)||entry.status==='UPLOADED'&&(!entry.approved||!durationValid(entry.durationSeconds,rules)))return null;
  if(key)seen.add(key);
  out.push({topic,approved:entry.approved,durationSeconds:entry.durationSeconds,status:entry.status});
 }
 return out;
}
export function correctionTopics(value:unknown,count:number):number[]|null{
 if(!Array.isArray(value)||!value.length||value.length>count||value.some(v=>!Number.isInteger(v)||v<1||v>count)||new Set(value).size!==value.length)return null;
 return [...value].sort((a,b)=>a-b);
}
export function formatDuration(seconds:number){return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')}
export function intro(r:CampaignRules,recorder:1|2,lang:UiLanguage){
 const phrase=r.openingPhrase||'Magic Data Sound Recording';
 if(r.country==='ES')return phrase;
 return lang==='es'?phrase+'. I am recorder '+recorder+', and the topic is [topic name].':phrase+', I am recorder '+recorder+', and the topic is [topic name].';
}
