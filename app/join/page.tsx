import type {Metadata} from 'next';
import {headers} from 'next/headers';
import {initialJoin,type Query} from '../../lib/locale-navigation';
import {getPublicOpportunities} from '../../lib/public-marketplace';
import JoinForm from './JoinForm';
export async function generateMetadata({searchParams}:{searchParams:Promise<Query>}):Promise<Metadata>{
 const [query,h]=await Promise.all([searchParams,headers()]);
 const {lang}=initialJoin(query,h.get('accept-language')||'');
 return {title:lang==='es'?'Registro gratuito | PairVoice':'Free signup | PairVoice'};
}
export default async function JoinPage({searchParams}:{searchParams:Promise<Query>}){
 const [query,h]=await Promise.all([searchParams,headers()]);
 const initial=initialJoin(query,h.get('accept-language')||'');
 const initialOpportunity=initial.campaign?(await getPublicOpportunities()).find(gig=>gig.slug===initial.campaign)||null:null;
 return <JoinForm initial={initial} initialOpportunity={initialOpportunity}/>;
}
