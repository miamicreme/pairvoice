import {NextRequest,NextResponse} from 'next/server';
import {requireAdmin} from '../../../../lib/admin-server';
export async function GET(req:NextRequest){
 const admin=await requireAdmin();
 if(!admin)return NextResponse.json({error:'Forbidden'},{status:403});
 const value=Number(req.nextUrl.searchParams.get('days')||30);
 const days=[7,30,90,365].includes(value)?value:30;
 const {data,error}=await admin.db.rpc('admin_growth_funnel',{p_days:days});
 if(error||!data)return NextResponse.json({error:'Unable to calculate growth funnel.'},{status:503});
 return NextResponse.json(data,{headers:{'Cache-Control':'private, no-store'}});
}
