import {NextRequest,NextResponse} from 'next/server';
import {requireAdmin} from '../../../../lib/admin-server';
import {isAdminRole} from '../../../../lib/admin-access';
export async function POST(req:NextRequest){
 const admin=await requireAdmin(['SUPER_ADMIN']);
 if(!admin)return NextResponse.json({error:'Forbidden'},{status:403});
 try{
 const b=await req.json(),target=String(b.userId||''),role=b.role,reason=String(b.reason||'').trim();
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target)||!isAdminRole(role)||typeof b.active!=='boolean'||reason.length<5||target===admin.user.id)return NextResponse.json({error:'Existing user ID, role, active status and reason required; self changes are not allowed.'},{status:400});
 const {data:identity,error:identityError}=await admin.db.auth.admin.getUserById(target);
 if(identityError||!identity.user?.email_confirmed_at)return NextResponse.json({error:'Target must be an existing, email-verified account.'},{status:409});
 const {data,error}=await admin.db.rpc('admin_update_membership',{p_actor:admin.user.id,p_target:target,p_role:role,p_active:b.active,p_reason:reason});
 if(error)return NextResponse.json({error:'Membership change rejected.'},{status:409});
 return NextResponse.json(data);
 }catch{return NextResponse.json({error:'Unable to change membership.'},{status:503})}
}
