import type {UiLanguage} from '../lib/locale-navigation';
export default function FunCrowdTroubleshooting({lang}:{lang:UiLanguage}){
 const es=lang==='es',tr=(en:string,sp:string)=>es?sp:en;
 const steps=[
  {problem:tr('Verification email missing','No llega el correo de verificación'),path:tr('Email → Send → Spam','Correo → Send → Spam'),action:tr('Check the exact account email; ask operations if the organizer issued the account.','Comprueba el correo exacto; consulta a operaciones si el organizador creó la cuenta.')},
  {problem:tr('Project is missing or already joined','El proyecto no aparece o ya está unido'),path:'Project → Available / Processing',action:tr('Check current invitation scope and membership. Do not repeatedly join or create accounts.','Comprueba la invitación y el acceso actuales. No repitas la inscripción ni crees cuentas nuevas.')},
  {problem:tr('Cannot hear or record','No puedes oír o grabar'),path:tr('Phone settings → FunCrowd → Microphone','Ajustes → FunCrowd → Micrófono'),action:tr('Enable microphone permission; verify both connections and consult the organizer.','Permite el micrófono; verifica ambas conexiones y consulta al organizador.')},
  {problem:tr('Partner cannot participate','El compañero no puede participar'),path:tr('Partner → exact email → organizer','Partner → correo exacto → organizador'),action:tr('Verify both accounts, project membership and prior-participation rules.','Verifica ambas cuentas, el acceso al proyecto y las reglas de participación previa.')},
  {problem:tr('Upload paused or recording ended','Se pausó la carga o terminó la grabación'),path:'Upload list → One-click upload → Uploaded',action:tr('Keep the screen unlocked and app visible; confirm status. Ask whether an interrupted file needs replacement.','Deja la pantalla desbloqueada y la aplicación visible; verifica el estado. Consulta si hay que reemplazar un archivo interrumpido.')},
  {problem:tr('Playback or restart?','¿Reproducir o reiniciar?'),path:tr('Playback ✓ / Restart ⚠','Reproducir ✓ / Reiniciar ⚠'),action:tr('Playback checks the recording. Restart can delete it. Only restart the topic when instructed.','Reproducir comprueba la grabación. Reiniciar puede borrarla. Reinicia solo el tema indicado.')}
 ];
 return <div className="fcHelpDiagram" aria-label={tr('FunCrowd troubleshooting paths','Rutas para resolver problemas de FunCrowd')}>
  <h3>{tr('Find the failing step','Identifica el paso que falla')}</h3>
  <p>{tr('Illustrated navigation paths, not live FunCrowd screenshots. Exact labels can change.','Rutas de navegación ilustradas, no capturas actuales de FunCrowd. Las etiquetas pueden cambiar.')}</p>
  {steps.map(step=><div className="fcHelpPath" key={step.problem}><strong>{step.problem}</strong><div className="fcHelpRoute">{step.path.split(' → ').map((part,i)=><span className="fcHelpNode" key={part}>{i>0&&<span aria-hidden="true" className="fcHelpArrow">→ </span>}{part}</span>)}</div><p>{step.action}</p></div>)}
 </div>;
}
