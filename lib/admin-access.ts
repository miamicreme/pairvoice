export const adminRoles=['SUPER_ADMIN','OPERATIONS','QA_REVIEWER','PAYMENTS','SUPPORT','VIEW_ONLY'] as const;
export type AdminRole=typeof adminRoles[number];
export function isAdminRole(value:unknown):value is AdminRole{
 return typeof value==='string'&&(adminRoles as readonly string[]).includes(value);
}
export function isAuthorizedAdmin(membership:{role?:unknown;active?:unknown}|null|undefined,allowed?:readonly AdminRole[]):membership is {role:AdminRole;active:true}{
 return membership?.active===true&&isAdminRole(membership.role)&&(!allowed||allowed.includes(membership.role));
}
export function adminRoute(pathname:string):'page'|'api'|null{
 if(pathname==='/admin'||pathname.startsWith('/admin/'))return 'page';
 if(pathname==='/api/admin'||pathname.startsWith('/api/admin/'))return 'api';
 return null;
}
export function isAdminPageReturn(next:string){
 return adminRoute(new URL(next,'https://pairvoice.invalid').pathname)==='page';
}

/** This identifies the configured owner only; it never grants a role. */
export function isConfiguredOwnerEmail(email:unknown,configured:unknown){
 return typeof email==='string'&&typeof configured==='string'&&configured.trim().length>0&&email.trim().toLowerCase()===configured.trim().toLowerCase();
}
