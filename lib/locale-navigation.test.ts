import {describe,it,expect} from 'vitest';
import {initialJoin,uiLanguage,dashboardPath,signinPath,safeReturnPath,signupFromNext,languageFromReturnPath,withReturnLanguage} from './locale-navigation';
describe('signup language and contextual sign-in',()=>{
 it('honors explicit Spanish even on an English browser before hydration',()=>{
  expect(initialJoin({lang:'es',campaign:'es-spain-v1',partnerCode:' ab123 '},'en-US')).toEqual({lang:'es',market:'ES',campaign:'es-spain-v1',partnerCode:'AB123'});
 });
 it('honors English on Spanish browsers and preserves selected market',()=>{
  expect(initialJoin({lang:'en',market:'ES'},'es-ES')).toMatchObject({lang:'en',market:'ES'});
 });
 it('falls back to Spanish on a Spanish browser or explicit Spain market',()=>{
  expect(uiLanguage(undefined,'es-ES,es;q=0.9')).toBe('es');
  expect(uiLanguage(undefined,'en-US','ES')).toBe('es');
 });
 it('keeps campaign and partner query across redirects without query injection',()=>{
  const next=dashboardPath('es-spain-v1','CODE&lang=en','es');
  const url=new URL(signinPath(next,'es'),'https://pairvoice.invalid');
  expect(url.pathname).toBe('/signin');
  expect(url.searchParams.get('next')).toBe(next);
  const result=new URL(url.searchParams.get('next')!,'https://pairvoice.invalid');
  expect(result.searchParams.get('campaign')).toBe('es-spain-v1');
  expect(result.searchParams.get('partnerCode')).toBe('CODE&lang=en');
  expect(result.searchParams.get('lang')).toBe('es');
  expect(signupFromNext(next,'es')).toBe('/join?campaign=es-spain-v1&partnerCode=CODE%26lang%3Den&lang=es&market=ES');
 });
 it('preserves return path and locale after a failed email confirmation',()=>{
  const next=dashboardPath('es-spain-v1','CODE','es');
  const url=new URL(signinPath(next,'es','failed'),'https://pairvoice.invalid');
  expect(url.searchParams.get('next')).toBe(next);
  expect(url.searchParams.get('auth')).toBe('failed');
  expect(languageFromReturnPath(next,undefined,'en-US')).toBe('es');
 });
 it.each(['https://evil.test','//evil.test','/a/..//evil.test','/a/%2e%2e//evil.test','/\\evil.test','/%2Fevil.test','/x\n','javascript:alert(1)',''])('blocks unsafe redirect %s',(value)=>expect(safeReturnPath(value)).toBe('/dashboard'));
 it('preserves explicit Spanish for sign-in without an existing return language',()=>expect(withReturnLanguage('/dashboard','es')).toBe('/dashboard?lang=es'));
 it('preserves a safe fragment and query',()=>expect(safeReturnPath('/dashboard?campaign=test#active-work')).toBe('/dashboard?campaign=test#active-work'));
});
