import {describe,it,expect,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import type {ReactNode} from 'react';
import FunCrowdGuidance from '../components/FunCrowdGuidance';
import PublicGuide from '../components/PublicGuide';
import {allUploaded,blankSessions,blankSetup,cleanSetup,cleanSessions,correctionTopics,durationValid,intro,type CampaignRules,type SessionEntry} from './funcrowd-guidance';
vi.mock('next/link',()=>({default:({href,children}:{href:string;children:ReactNode})=><a href={href}>{children}</a>}));
const rules:CampaignRules={country:'US',language:'en',sessions:7,targetMin:1260,targetMax:1320,hardMin:1201,hardMax:1439,openingPhrase:null};
const full=():SessionEntry[]=>Array.from({length:7},(_,i)=>({topic:'Topic '+i,approved:true,durationSeconds:1260,status:'UPLOADED'}));
describe('FunCrowd guided participant operations',()=>{
 it('requires distinct, in-range, approved, saved upload reports',()=>{
  const valid=full();expect(allUploaded(valid,rules)).toBe(true);expect(cleanSessions(valid,rules)).toEqual(valid);
  expect(allUploaded(valid.slice(1),rules)).toBe(false);expect(cleanSessions(valid.slice(1),rules)).toBeNull();
  valid[0].topic=' Topic 1 ';expect(cleanSessions(valid,rules)).toBeNull();expect(allUploaded(valid,rules)).toBe(false);
  expect(cleanSessions(full().map((s,i)=>i?s:{...s,durationSeconds:1200}),rules)).toBeNull();
  expect(cleanSessions(full().map((s,i)=>i?s:{...s,status:'RECORDED',durationSeconds:1200}),rules)).not.toBeNull();
  expect(cleanSessions(full().map((s,i)=>i?s:{...s,approved:false}),rules)).toBeNull();
 });
 it('enforces exact seconds within version limits, not rounded targets',()=>{
  expect(durationValid(1200,rules)).toBe(false);expect(durationValid(1201,rules)).toBe(true);expect(durationValid(1439,rules)).toBe(true);expect(durationValid(1440,rules)).toBe(false);
 });
 it('preserves prior attempt names and unaffected durations, never upload certification',()=>{
  const prior=full(),newAttempt=blankSessions(7,prior,{topics:[2,5],instructions:'Correct'});
  expect(newAttempt[1]).toMatchObject({topic:'Topic 1',durationSeconds:0,status:'CORRECTION_REQUIRED'});
  expect(newAttempt[0]).toMatchObject({topic:'Topic 0',durationSeconds:1260,status:'PLANNED'});
  expect(allUploaded(newAttempt,rules)).toBe(false);expect(prior.every(s=>s.status==='UPLOADED')).toBe(true);
 });
 it('requires valid explicit email sharing and discards extra credential fields',()=>{
  expect(cleanSetup({...blankSetup,shareEmail:true})).toBeNull();
  expect(cleanSetup({...blankSetup,providerEmail:' not email '})).toBeNull();
  expect(cleanSetup({...blankSetup,providerEmail:' guide@example.invalid ',shareEmail:true,password:'secret'})).toEqual({...blankSetup,providerEmail:'guide@example.invalid',shareEmail:true});
  expect(cleanSetup(blankSetup)).toEqual(blankSetup);
 });
 it('only accepts valid, distinct rework topic indexes',()=>{
  expect(correctionTopics([5,2],7)).toEqual([2,5]);expect(correctionTopics([1,1],7)).toBeNull();expect(correctionTopics([8],7)).toBeNull();expect(correctionTopics([],7)).toBeNull();
 });
 it('keeps market-specific introduction wording and historical instructions distinct',()=>{
  expect(intro(rules,1,'en')).toContain('I am recorder 1');
  expect(intro({...rules,country:'ES',openingPhrase:'MagicData sound recording'},2,'es')).toBe('MagicData sound recording');
 });
 it.each(['en','es'] as const)('renders guidance loading and both expanded public docs in %s',lang=>{
  const card=renderToStaticMarkup(<FunCrowdGuidance pairId="test" lang={lang}/>);
  expect(card).toContain('role="status"');
  const guide=renderToStaticMarkup(<PublicGuide lang={lang} kind="participant"/>);
  const integration=renderToStaticMarkup(<PublicGuide lang={lang} kind="integration"/>);
  expect(guide).toContain('id="funcrowd-setup"');expect(guide).toContain('id="funcrowd-topics"');expect(guide).toContain('id="funcrowd-corrections"');expect(guide).toContain('One-click upload');expect(guide).toContain('fcHelpDiagram');
  expect(integration).toContain('id="guidance"');expect(integration).toContain('GET /api/opportunities');
 });
});
