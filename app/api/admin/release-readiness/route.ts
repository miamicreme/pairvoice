import {NextResponse} from 'next/server';
import {requireAdmin} from '../../../../lib/admin-server';
import {releaseReadiness} from '../../../../lib/admin-readiness';
export async function GET(){
 const admin=await requireAdmin();
 if(!admin)return NextResponse.json({error:'Forbidden'},{status:403});
 try{return NextResponse.json(await releaseReadiness(admin),{headers:{'Cache-Control':'private, no-store'}})}
 catch{return NextResponse.json({error:'Unable to calculate release readiness.'},{status:503})}
}
