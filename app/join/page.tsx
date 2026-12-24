import {headers} from 'next/headers';
import {initialJoin,type Query} from '../../lib/locale-navigation';
import JoinForm from './JoinForm';
export default async function JoinPage({searchParams}:{searchParams:Promise<Query>}){
 const [query,h]=await Promise.all([searchParams,headers()]);
 return <JoinForm initial={initialJoin(query,h.get('accept-language')||'')}/>;
}
