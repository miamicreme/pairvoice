import {NextResponse} from 'next/server';
import {requireAdmin} from '../../../../lib/admin-server';
export async function GET(){
 const admin=await requireAdmin(['SUPER_ADMIN','OPERATIONS','PAYMENTS']);
 if(!admin)return NextResponse.json({error:'Forbidden'},{status:403});
 const {data,error}=await admin.db.rpc('admin_mission_metrics');
 if(error||!data)return NextResponse.json({error:'Unable to calculate business metrics.'},{status:503});
 // Finance is not exposed to Operations. Operational measures remain accessible.
 if(admin.role==='OPERATIONS'){
  const {financials,...operational}=data;
  return NextResponse.json(operational,{headers:{'Cache-Control':'private, no-store'}});
 }
 return NextResponse.json(data,{headers:{'Cache-Control':'private, no-store'}});
}
