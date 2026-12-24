import {redirect} from 'next/navigation';
import {headers} from 'next/headers';
import {languageFromReturnPath,queryValue,signinPath,safeReturnPath,type Query} from '../../lib/locale-navigation';
export default async function LoginPage({searchParams}:{searchParams:Promise<Query>}){
 const [query,h]=await Promise.all([searchParams,headers()]);
 const next=safeReturnPath(queryValue(query.next)),lang=languageFromReturnPath(next,queryValue(query.lang),h.get('accept-language')||'');
 redirect(signinPath(next,lang,queryValue(query.auth)));
}
