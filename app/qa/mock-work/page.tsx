import {notFound,redirect} from 'next/navigation';
import {headers} from 'next/headers';
import Link from 'next/link';
import {sessionClient,serviceClient} from '../../../lib/supabase-server';
import {signinPath,uiLanguage,queryValue,type Query,localPath} from '../../../lib/locale-navigation';

export const dynamic='force-dynamic';
export default async function MockWork({searchParams}:{searchParams?:Promise<Query>}){
 const q=searchParams?await searchParams:{},pairId=queryValue(q.pairId),h=await headers();
 const configuredSite=(process.env.NEXT_PUBLIC_SITE_URL||'').replace(/\/$/,'');
 // Only the staging origin and known fixture are allowed. No provider calls,
 // recording, real work, or payout operations exist on this page.
 if(process.env.PAIRVOICE_ENVIRONMENT!=='staging'||configuredSite!=='https://staging.pairvoice.com'||h.get('host')!=='staging.pairvoice.com'||!/^[0-9a-f-]{36}$/i.test(pairId))notFound();
 const lang=uiLanguage(queryValue(q.lang),h.get('accept-language')||'');
 const auth=await sessionClient(),{data}=await auth.auth.getUser();
 if(!data.user)redirect(signinPath(localPath('/qa/mock-work',{pairId,lang}),lang));
 const db=serviceClient();
 const {data:participant}=await db.from('participants').select('id').eq('auth_user_id',data.user.id).eq('status','ACTIVE').maybeSingle();
 if(!participant)notFound();
 const {data:pair}=await db.from('pairs').select('id,campaign_id,state').eq('id',pairId).eq('state','RECORDING').maybeSingle();
 if(!pair)notFound();
 const {data:campaign}=await db.from('campaigns').select('slug').eq('id',pair.campaign_id).eq('slug','qa-mock-20261224').maybeSingle();
 if(!campaign)notFound();
 const {data:enrollments}=await db.from('campaign_enrollments').select('id').eq('participant_id',participant.id).eq('campaign_id',pair.campaign_id).eq('state','QUALIFIED');
 const ids=(enrollments||[]).map(e=>e.id);
 if(!ids.length)notFound();
 const {data:membership}=await db.from('pair_members').select('id').eq('pair_id',pairId).in('enrollment_id',ids).eq('active',true).maybeSingle();
 if(!membership)notFound();
 const es=lang==='es';
 return <main lang={lang} className="appDashboard"><div className="logo">PAIR<span>VOICE</span></div><section className="opportunityCard">
  <small>{es?'SOLO PRUEBAS · SIN PAGO REAL':'STAGING QA ONLY · NO REAL PAYMENT'}</small>
  <h1>{es?'Simulación de trabajo':'Mock work simulation'}</h1>
  <p>{es?'Esta página comprueba el acceso al proveedor. No se graba ni se envía audio. Regresa al panel para enviar esta prueba.':'This page confirms the mock provider opened. No audio is recorded or sent. Return to the dashboard to submit this test attempt.'}</p>
  <Link href={localPath('/dashboard',{lang})}>{es?'Volver al panel':'Return to dashboard'} →</Link>
 </section></main>;
}
