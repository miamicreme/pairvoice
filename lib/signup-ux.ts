import {isValidEmail,normalizePhone} from './validation';
import type {UiLanguage} from './locale-navigation';

export type SignupFields={firstName:string;email:string;phoneRaw:string;countryCode:string;requiresAge:boolean;age:boolean;consent:boolean;lang:UiLanguage};
export function signupFieldErrors(f:SignupFields):Record<string,string>{
 const es=f.lang==='es',errors:Record<string,string>={};
 if(!f.firstName.trim())errors.first_name=es?'Escribe tu nombre.':'Enter your first name.';
 if(!isValidEmail(f.email))errors.email=es?'Escribe un correo electrónico válido.':'Enter a valid email address.';
 if(!normalizePhone(f.phoneRaw,f.countryCode))errors.phone=es?'Escribe un número de teléfono válido para este país.':'Enter a valid phone number for this country.';
 if(f.requiresAge&&!f.age)errors.age=es?'Confirma que tienes 18 años o más.':'Confirm that you are 18 or older.';
 if(!f.consent)errors.consent=es?'Acepta las comunicaciones necesarias para tu cuenta y proyecto.':'Agree to the required account and gig communications.';
 return errors;
}
export function localizedOpportunityName(name:string,lang:UiLanguage){
 return lang==='es'?({'Spain Spanish Conversation Recording':'Grabación de conversaciones en español de España','U.S. English Conversation Recording':'Grabación de conversaciones en inglés de Estados Unidos','Paired Conversation Recording':'Grabación de conversaciones en pareja','Voice recording':'Grabación de voz'} as Record<string,string>)[name]||name:name;
}
export function signupEmailFailure(lang:UiLanguage,status:number,created:boolean){
 if(status===429)return lang==='es'?'Has solicitado demasiados enlaces. Vuelve a intentarlo en 15 minutos.':'Too many links requested. Try again in 15 minutes.';
 return lang==='es'?(created?'Tu cuenta está creada, pero no pudimos enviar el enlace. Inténtalo de nuevo aquí.':'No pudimos enviar el enlace. Inténtalo de nuevo aquí.'):(created?'Your account is created, but we could not email the link. Try again here.':'We could not email the link. Try again here.');
}
