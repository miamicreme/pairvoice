import {headers} from 'next/headers';
import type {Metadata} from 'next';
import {queryValue,uiLanguage,type Query} from '../../lib/locale-navigation';
import PublicGuide from '../../components/PublicGuide';
export const metadata:Metadata={title:'Integration documentation | PairVoice',description:'PairVoice workflow, requirements, recovery, and integration reference.'};
export default async function Page({searchParams}:{searchParams?:Promise<Query>}){
 const q=searchParams?await searchParams:{},h=await headers();
 return <PublicGuide lang={uiLanguage(queryValue(q.lang),h.get('accept-language')||'')} kind="integration"/>;
}
