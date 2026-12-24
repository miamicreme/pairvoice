import type {Metadata} from 'next';
export const metadata:Metadata={robots:{index:false,follow:false},referrer:'no-referrer'};
import {redirect} from 'next/navigation';
import {headers} from 'next/headers';
import {safeReturnPath,languageFromReturnPath,signinPath,queryValue,type Query} from '../../../lib/locale-navigation';
export default async function ConfirmPage({searchParams}:{searchParams:Promise<Query>}){
 const [q,h]=await Promise.all([searchParams,headers()]),token=queryValue(q.token_hash),next=safeReturnPath(queryValue(q.next)),type=q.type==='signup'?'signup':'magiclink';
 const lang=languageFromReturnPath(next,queryValue(q.lang),h.get('accept-language')||''),es=lang==='es';
 if(!token)redirect(signinPath(next,lang,'invalid'));
 return <main className="authShell" lang={lang}><section className="authCard">
  <div className="eyebrow">{es?'SEGURIDAD DE PAIRVOICE':'PAIRVOICE SECURITY'}</div>
  <h1>{es?'Confirma tu acceso':'Confirm your access'}</h1>
  <p>{es?'Este paso adicional protege tu enlace de acceso de un solo uso frente a los sistemas de análisis de correo y las vistas previas de enlaces.':'This extra tap protects your one-time sign-in from email scanners and link previews.'}</p>
  <form method="post" action="/auth/confirm/complete">
   <input type="hidden" name="token_hash" value={token}/>
   <input type="hidden" name="type" value={type}/>
   <input type="hidden" name="next" value={next}/>
   <input type="hidden" name="lang" value={lang}/>
   <button type="submit">{es?'Continuar a PairVoice →':'Continue to PairVoice →'}</button>
  </form>
  <small>{es?'Pulsa Continuar solo si solicitaste este correo de PairVoice.':'Only press Continue if you requested this PairVoice email.'}</small>
 </section></main>;
}
