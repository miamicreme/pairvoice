import {sessionClient,serviceClient} from './supabase-server';
import {isAuthorizedAdmin,type AdminRole} from './admin-access';
export type {AdminRole} from './admin-access';

export async function requireAdmin(allowed?:AdminRole[]){
 try{
  const auth=await sessionClient();
  const {data,error}=await auth.auth.getUser();
  if(error||!data.user)return null;
  const db=serviceClient();
  const {data:membership,error:membershipError}=await db.from('admin_memberships').select('role,active').eq('user_id',data.user.id).maybeSingle();
  if(membershipError||!isAuthorizedAdmin(membership,allowed))return null;
  return {user:data.user,role:membership.role,db};
 }catch(e){
  console.error('Admin identity or role verification unavailable');
  return null;
 }
}
