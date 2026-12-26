import{describe,it,expect}from'vitest';
import{signupFieldErrors,localizedOpportunityName,signupEmailFailure,type SignupFields}from'./signup-ux';
const good:SignupFields={firstName:'QA',email:'qa@example.invalid',phoneRaw:'2025550199',countryCode:'US',requiresAge:true,age:true,consent:true,lang:'en'};
describe('low-friction signup preserves safeguards',()=>{
 it('accepts valid US phone and confirmed required fields',()=>expect(signupFieldErrors(good)).toEqual({}));
 it('accepts Spain local numbers without a +34 prefix',()=>expect(signupFieldErrors({...good,lang:'es',countryCode:'ES',phoneRaw:'612345678'})).toEqual({}));
 it('rejects missing fields and unchecked age and consent in order',()=>expect(Object.keys(signupFieldErrors({...good,firstName:' ',email:'',phoneRaw:'',age:false,consent:false}))).toEqual(['first_name','email','phone','age','consent']));
 it('localizes field errors rather than relying on browser locale',()=>expect(signupFieldErrors({...good,lang:'es',email:'wrong',age:false,consent:false})).toMatchObject({email:'Escribe un correo electrónico válido.',age:'Confirma que tienes 18 años o más.',consent:'Acepta las comunicaciones necesarias para tu cuenta y proyecto.'}));
 it('does not impose an age confirmation on the existing lead-only path',()=>expect(signupFieldErrors({...good,requiresAge:false,age:false})).toEqual({}));
 it('still requires explicit operational consent for leads',()=>expect(signupFieldErrors({...good,requiresAge:false,consent:false})).toHaveProperty('consent'));
 it('preserves campaign names in EN and localizes known ES names',()=>{expect(localizedOpportunityName('Spain Spanish Conversation Recording','es')).toContain('España');expect(localizedOpportunityName('U.S. English Conversation Recording','en')).toBe('U.S. English Conversation Recording')});
 it('does not invent a translation for unknown campaigns',()=>expect(localizedOpportunityName('New campaign','es')).toBe('New campaign'));
 it('gives clear saved-account recovery guidance following email failure',()=>{expect(signupEmailFailure('en',500,true)).toContain('account is created');expect(signupEmailFailure('es',500,true)).toContain('cuenta está creada')});
 it('honors rate-limit messages in both languages',()=>{expect(signupEmailFailure('en',429,false)).toContain('15 minutes');expect(signupEmailFailure('es',429,false)).toContain('15 minutos')});
});
