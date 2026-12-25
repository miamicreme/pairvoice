import Link from 'next/link';
import {localPath,type UiLanguage} from '../lib/locale-navigation';
import {publicGuide,catalogFields,catalogFieldsEs,catalogExample} from '../lib/public-guide';
import FunCrowdTroubleshooting from './FunCrowdTroubleshooting';
export default function PublicGuide({lang,kind}:{lang:UiLanguage;kind:'participant'|'integration'}){
 const t=publicGuide(lang),integration=kind==='integration',sections=integration?t.integrationSections:t.participantSections,path=integration?'/integrations':'/guide',title=integration?t.integrationTitle:t.participantTitle;
 return <main className="pvDocs" lang={lang}>
  <header className="docsHeader"><Link className="logo" href={localPath('/',{lang})}>PAIR<span>VOICE</span></Link><div><Link href={localPath('/',{lang})}>{t.home}</Link><Link href={localPath('/dashboard',{lang})}>{t.dashboard}</Link><Link href={localPath(path,{lang:lang==='es'?'en':'es'})}>{t.language}</Link></div></header>
  <section className="docsHero"><p className="eyebrow">PAIRVOICE</p><h1>{title}</h1><p>{integration?t.integrationIntro:t.participantIntro}</p><small>{t.updated}</small></section>
  <div className="docsLayout"><aside className="docsContents"><strong>{t.contents}</strong>{sections.map(s=><a key={s.id} href={'#'+s.id}>{s.title}</a>)}{integration&&<a href="#reference">{t.api}</a>}</aside>
  <div className="docsBody">{sections.map(s=><section key={s.id} id={s.id}><h2>{s.title}</h2><p>{s.body}</p>{s.steps&&<ol>{s.steps.map(step=><li key={step}>{step}</li>)}</ol>}{!integration&&s.id==='recover'&&<FunCrowdTroubleshooting lang={lang}/>}</section>)}
  {integration&&<section id="reference"><h2>{t.api}</h2><h3>{t.request}</h3><pre><code>GET /api/opportunities</code></pre><p><a href="/api/opportunities">{lang==='es'?'Abrir catálogo de este entorno':'Open this environment’s catalog'}</a></p>
   <h3>{t.response}</h3><p>{t.example}</p><pre><code>{catalogExample}</code></pre>
   <div className="docsTable"><table><thead><tr><th>{t.field}</th><th>{t.type}</th><th>{t.description}</th></tr></thead><tbody>{(lang==='es'?catalogFieldsEs:catalogFields).map(([field,type,description])=><tr key={field}><td><code>{field}</code></td><td>{type}</td><td>{description}</td></tr>)}</tbody></table></div>
   <h3>{t.status}</h3><ul><li>200 — {lang==='es'?'Catálogo, incluida una lista vacía.':'Catalog, including an empty list.'}</li><li>500 — {lang==='es'?'No se pudo cargar el catálogo.':'Unable to load catalog.'}</li><li>503 — {lang==='es'?'Catálogo no configurado.':'Catalog not configured.'}</li></ul>
  </section>}
  <div className="docsActions"><Link className="primary" href={localPath(integration?'/guide':'/dashboard',{lang})}>{integration?t.participant:t.dashboard} →</Link><Link href={localPath(integration?'/':'/integrations',{lang})}>{integration?t.home:t.other} →</Link></div></div></div>
  <footer><Link href={localPath('/terms',{lang})}>{t.legal}</Link><Link href={localPath('/privacy',{lang})}>{t.privacy}</Link></footer>
 </main>;
}
