import type {AdminRole} from './admin-access';

export const adminSections = [
 {path:'/admin',label:'Overview',roles:null},
 {path:'/admin/leads',label:'Leads',roles:['SUPER_ADMIN','OPERATIONS','SUPPORT']},
 {path:'/admin/participants',label:'Participants',roles:['SUPER_ADMIN','OPERATIONS','SUPPORT']},
 {path:'/admin/campaigns',label:'Campaigns & access',roles:['SUPER_ADMIN','OPERATIONS']},
 {path:'/admin/qa',label:'QA queue',roles:['SUPER_ADMIN','OPERATIONS','QA_REVIEWER']},
 {path:'/admin/payments',label:'Payments',roles:['SUPER_ADMIN','PAYMENTS']},
 {path:'/admin/funnel',label:'Growth funnel',roles:null},
 {path:'/admin/operations',label:'Operations',roles:['SUPER_ADMIN','OPERATIONS','PAYMENTS','SUPPORT']},
 {path:'/admin/readiness',label:'Release readiness',roles:null},
 {path:'/admin/legal',label:'Legal documents',roles:['SUPER_ADMIN']},
 {path:'/admin/team',label:'Team & audit',roles:['SUPER_ADMIN']},
] as const;
export function permittedSections(role:AdminRole){
 return adminSections.filter(s=>!s.roles||(s.roles as readonly AdminRole[]).includes(role));
}
export function pageWindow(value:string|null, size=50){
 const requested=Number(value||1);
 const page=Number.isSafeInteger(requested)&&requested>0&&requested<=100000?requested:1;
 const from=(page-1)*size;
 return {page,size,from,to:from+size-1};
}
export const qaStates=['SUBMITTED','INTERNAL_QA','CLIENT_QA','REWORK_REQUIRED'] as const;
export function searchTerm(value:string|null){
 // Used only with ilike/equality filters, never interpolated in a raw PostgREST OR.
 return (value||'').trim().slice(0,100).replace(/[%_*]/g,'');
}
export function isMobileDestinationConfigured(access:{launch_url?:string|null,android_launch_url?:string|null,ios_launch_url?:string|null}|null|undefined){
 return Boolean(access?.launch_url||(access?.android_launch_url&&access?.ios_launch_url));
}
