import {NextResponse} from 'next/server';
import {requireAdmin} from '../../../../lib/admin-server';
export async function GET(){
 const admin=await requireAdmin(['SUPER_ADMIN','OPERATIONS']);if(!admin)return NextResponse.json({error:'Forbidden'},{status:403});
 const db=admin.db;
 const [campaigns,access]=await Promise.all([db.from('campaigns').select('id,slug,name,active,provider,campaign_versions(id,status,country_code,language_code,sessions_required,target_seconds_min,target_seconds_max,pair_compensation_cents,client_revenue_cents,currency)').order('name').order('id'),db.from('campaign_access').select('campaign_id,provider,invitation_code,launch_url,android_launch_url,ios_launch_url,reveal_state')]);
 if(campaigns.error||access.error)return NextResponse.json({error:'Unable to load catalog.'},{status:503});
 const map=new Map((access.data||[]).map(a=>[a.campaign_id,a]));
 return NextResponse.json({campaigns:(campaigns.data||[]).map(c=>({...c,access:map.get(c.id)||null}))},{headers:{'Cache-Control':'private, no-store'}});
}
