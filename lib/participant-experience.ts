import type {PublicOpportunity} from './public-marketplace';
import {isQaCampaign} from './qa-campaign';
import type {UiLanguage} from './locale-navigation';

export const completedPairStates=['APPROVED','PAYABLE','PAID','PAYMENT_FAILED'];
export const reviewPairStates=['SUBMITTED','INTERNAL_QA','CLIENT_QA'];
export const workPairStates=['READY','RECORDING','REWORK_REQUIRED'];
export const pausedPairStates=['ON_HOLD'];
export const historyPairStates=[...completedPairStates,'REJECTED','CANCELLED'];

export function nextGigs(opportunities:PublicOpportunity[],country:string,language:string,enrolledSlugs:readonly string[],historyAvailable:boolean){
 if(!historyAvailable||!country||!language)return [];
 const enrolled=new Set(enrolledSlugs);
 return opportunities.filter(o=>!isQaCampaign(o.slug,o.requirements)&&!enrolled.has(o.slug)&&o.countryCode.toUpperCase()===country.toUpperCase()&&o.languageCode.toLowerCase()===language.toLowerCase());
}
export function experienceCopy(lang:UiLanguage){
 return lang==='es'?{
  promise:'Completa tus proyectos con confianza y vuelve para encontrar nuevas oportunidades compatibles.',
  finish:'Completar',review:'Tu proyecto está en revisión',reviewCopy:'Ya notificaste el envío. Espera la revisión; no vuelvas a grabar a menos que se solicite una corrección.',
  rework:'Corrige tu proyecto',reworkCopy:'Abre las instrucciones de corrección antes de volver a grabar o enviar.',
  paused:'Tu proyecto está en pausa',pausedCopy:'No grabes ni envíes archivos hasta que PairVoice confirme el siguiente paso.',
  returning:'Encuentra tu próximo proyecto',returningCopy:'Tu cuenta y tu historial siguen aquí. Explora nuevos proyectos para los que podrías cumplir los requisitos.',
  newGigs:'Nuevos proyectos compatibles',newGigsCopy:'Usa tu cuenta existente. Cada proyecto tiene sus propios requisitos y aprobación; la disponibilidad puede cambiar.',
  finishFirst:'Termina o resuelve tu proyecto actual primero. Luego consulta nuevas oportunidades.',
  noGigs:'No hay nuevos proyectos compatibles publicados en este momento. Vuelve a consultar más adelante.',
  historyUnavailable:'No se pudo verificar tu historial. Recarga la página antes de solicitar otro proyecto.',
  consent:'Revisar los requisitos',guide:'Guía del participante',integration:'Documentación de integración',history:'Historial de proyectos',
  accepted:'Trabajo aprobado',rejected:'No aprobado',cancelled:'Cancelado',onHold:'En pausa',reviewLink:'Ver estado',browse:'Ver nuevos proyectos',
  join:'Solicitar este proyecto',age:'Confirmo que tengo 18 años o más.',consentText:'Acepto recibir comunicaciones de cuenta y de este proyecto por correo electrónico, SMS y WhatsApp con mis datos registrados.',
  consentFine:'Pueden aplicarse tarifas de mensajes y datos. La frecuencia varía. Responde STOP a un SMS para dejar de recibir SMS. El marketing requiere consentimiento separado.',
  apply:'Confirmar solicitud',applying:'Guardando…',applyFailed:'No se pudo procesar la solicitud. Comprueba los requisitos e inténtalo de nuevo.',already:'Ya estás inscrito. Recarga tu panel.',refresh:'Recargar panel',
  complete:'Proyecto completado',sessions:'sesiones',guidePrompt:'Consulta la guía antes de grabar o si necesitas ayuda.'
 }:{
  promise:'Complete gigs with confidence and come back for new matching opportunities.',
  finish:'Complete gig',review:'Your gig is in review',reviewCopy:'You reported your submission. Wait for review; do not record again unless rework is requested.',
  rework:'Make the requested correction',reworkCopy:'Open the rework instructions before recording or submitting again.',
  paused:'Your gig is on hold',pausedCopy:'Do not record or submit until PairVoice confirms the next step.',
  returning:'Find your next gig',returningCopy:'Your account and history are here. Explore new gigs you may qualify for.',
  newGigs:'New matching gigs',newGigsCopy:'Use your existing account. Each gig has its own requirements and approval; availability can change.',
  finishFirst:'Finish or resolve your current gig first, then check back for new opportunities.',
  noGigs:'No new matching gigs are published right now. Check back for the next opportunity.',
  historyUnavailable:'We could not verify your history. Reload before requesting another gig.',
  consent:'Review requirements',guide:'Participant guide',integration:'Integration documentation',history:'Gig history',
  accepted:'Work approved',rejected:'Not approved',cancelled:'Cancelled',onHold:'On hold',reviewLink:'View status',browse:'See new gigs',
  join:'Apply for this gig',age:'I confirm I am 18 or older.',consentText:'I agree to receive account- and gig-related communications by email, SMS and WhatsApp using my registered contact information.',
  consentFine:'Message and data rates may apply. Message frequency varies. Reply STOP to an SMS to opt out of SMS. Marketing requires separate consent.',
  apply:'Confirm application',applying:'Saving…',applyFailed:'Unable to process this application. Check the requirements and try again.',already:'You are already enrolled. Reload your dashboard.',refresh:'Reload dashboard',
  complete:'Gig completed',sessions:'sessions',guidePrompt:'Read the guide before recording or if you need help.'
 };
}
