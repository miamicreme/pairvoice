import {headers} from 'next/headers';
import {languageFromReturnPath,queryValue,safeReturnPath,withReturnLanguage,type Query} from '../../lib/locale-navigation';
import SignInForm from './SignInForm';
export default async function SignInPage({searchParams}:{searchParams:Promise<Query>}){
 const [query,h]=await Promise.all([searchParams,headers()]);
 const next=safeReturnPath(queryValue(query.next)),lang=languageFromReturnPath(next,queryValue(query.lang),h.get('accept-language')||'');
 return <SignInForm next={withReturnLanguage(next,lang)} lang={lang} authError={queryValue(query.auth)}/>;
}
