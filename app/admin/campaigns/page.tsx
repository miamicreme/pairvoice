import {requireAdmin} from '../../../lib/admin-server';
import CampaignConsole from './console';
export default async function CampaignsPage(){
 const admin=await requireAdmin(['SUPER_ADMIN','OPERATIONS']);
 if(!admin)return <main className="admin"><h1>Access denied</h1></main>;
 return <CampaignConsole/>;
}
