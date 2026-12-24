import {describe,it,expect,vi,beforeEach} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import type {ReactNode} from 'react';
import {participantCopy,participantCampaignName,participantInvitePath,participantError,isPreparingPair,isConnectedPair,ledgerLabel,payoutLabel,participantMoney} from './participant-copy';
import WalletActions from '../components/WalletActions';
import PartnerPoolButton from '../components/PartnerPoolButton';
import ExistingPartnerLink from '../components/ExistingPartnerLink';
import Dashboard from '../app/dashboard/page';
import WalletPage from '../app/wallet/page';

const state=vi.hoisted(()=>({user:{id:'verified-session-user'} as {id:string}|null,acceptLanguage:'en-US',pairState:'READINESS_PENDING',serviceRpc:vi.fn(),sessionRpc:vi.fn(),participant: {id:'authenticated-participant',first_name:'QA',email:'qa@example.test'}}));
vi.mock('next/headers',()=>({headers:async()=>({get:()=>state.acceptLanguage})}));
vi.mock('next/navigation',()=>({redirect:(path:string)=>{throw new Error('redirect:'+path)}}));
vi.mock('next/link',()=>({default:({href,children,...props}:{href:string;children:ReactNode;className?:string;prefetch?:boolean})=><a href={href} className={props.className}>{children}</a>}));
vi.mock('../components/WorkAccessCard',()=>({default:({lang,campaignName}:{lang:string;campaignName:string})=><article data-work-lang={lang}>{campaignName}</article>}));
vi.mock('./supabase-server',()=>{
 function from(table:string){
  const rows:Record<string,any>={
   participants:{data:state.participant},partner_pool:{data:null},pair_members:{data:[{pair_id:'pair'}],count:0},
   referral_relationships:{count:1},campaign_enrollments:{data:[{id:'enrollment'}]},
   pairs:{data:[{id:'pair',public_code:'QA123',state:state.pairState,campaigns:{name:'Spain Spanish Conversation Recording',slug:'es-spain-v1'}}]},
   ledger_entries:{data:[{id:'earn',entry_type:'CAMPAIGN_EARNING',amount_cents:3000,currency:'USD'}]},
   payouts:{data:[{id:'payout',amount_cents:1000,currency:'USD',state:'PAID'}]},
   participant_payout_methods:{data:[]}
  };
  const result=rows[table]||{data:[]};
  const chain:any={};
  for(const method of ['select','eq','neq','order','limit','in'])chain[method]=()=>chain;
  chain.maybeSingle=async()=>result;
  chain.then=(resolve:Function,reject:Function)=>Promise.resolve(result).then(resolve as any,reject as any);
  return chain;
 }
 return {sessionClient:async()=>({auth:{getUser:async()=>({data:{user:state.user}})},from,rpc:state.sessionRpc}),serviceClient:()=>({rpc:state.serviceRpc})};
});

beforeEach(()=>{
 state.user={id:'verified-session-user'};state.acceptLanguage='en-US';state.pairState='READINESS_PENDING';
 state.serviceRpc.mockReset().mockResolvedValue({data:'request',error:null});state.sessionRpc.mockReset().mockResolvedValue({data:2000,error:null});
});
const render=renderToStaticMarkup;

describe('localized participant labels and paths',()=>{
 it('provides identical copy keys in English and Spanish',()=>{
  const en=participantCopy('en'),es=participantCopy('es');
  for(const group of Object.keys(en) as Array<keyof typeof en>)expect(Object.keys(es[group]).sort()).toEqual(Object.keys(en[group]).sort());
 });
 it('preserves and encodes share context and chosen language',()=>{
  const path=participantInvitePath('es-spain-v1','QA&lang=en','es');
  const url=new URL(path,'https://pairvoice.invalid');
  expect(url.pathname).toBe('/join');expect(url.searchParams.get('campaign')).toBe('es-spain-v1');
  expect(url.searchParams.get('partnerCode')).toBe('QA&lang=en');expect(url.searchParams.get('lang')).toBe('es');
 });
 it('uses the pending readiness state as paired, not matching',()=>{
  expect(isPreparingPair('READINESS_PENDING')).toBe(true);expect(isConnectedPair('READINESS_PENDING')).toBe(true);
  expect(isConnectedPair('PARTNER_PENDING')).toBe(false);expect(isPreparingPair('READY')).toBe(false);
 });
 it('localizes money, published campaign names, ledger, payout and known errors',()=>{
  expect(participantCampaignName('Spain Spanish Conversation Recording','es')).toBe('Grabación de conversaciones en español de España');
  expect(participantCampaignName('QA mock','es')).toBe('QA mock');
  expect(ledgerLabel('CAMPAIGN_EARNING','es')).toBe('Ganancia del proyecto');
  expect(payoutLabel('PAID','es')).toBe('Pagado');
  expect(participantMoney(3000,'USD','en')).toBe('$30.00');
  expect(participantMoney(3000,'USD','es')).toContain('30,00');
  expect(participantError('Unable to prepare work access.','es','Error')).toBe('No se pudo preparar el acceso al trabajo.');
  expect(participantError('arbitrary server message','es','Error')).toBe('Error');
 });
});
describe('server and participant component markup without external database',()=>{
 it('renders a Spanish signed-in readiness dashboard and preserves both wallet links',async()=>{
  const html=render(await Dashboard({searchParams:Promise.resolve({lang:'es'})}));
  expect(html).toContain('lang="es"');expect(html).toContain('Preparando tu proyecto');
  expect(html).toContain('Hola QA');expect(html.match(/href="\/wallet\?lang=es"/g)).toHaveLength(2);
  expect(html).not.toContain('Find a partner');expect(html).not.toContain('YOUR PAIRVOICE');
 });
 it('passes Spanish to active work card and localizes the campaign name',async()=>{
  state.pairState='RECORDING';
  const html=render(await Dashboard({searchParams:Promise.resolve({lang:'es'})}));
  expect(html).toContain('data-work-lang="es"');expect(html).toContain('Grabación de conversaciones en español de España');expect(html).toContain('Continúa tu proyecto activo');
 });
 it('uses server verified participant ID for partner-handoff RPC only after auth',async()=>{
  const params={lang:'es',campaign:'es-spain-v1',partnerCode:'qa123',requester:'untrusted-query'};
  await Dashboard({searchParams:Promise.resolve(params)});
  expect(state.serviceRpc).toHaveBeenCalledWith('request_existing_partner',{p_requester_id:'authenticated-participant',p_target_public_code:'QA123',p_campaign_slug:'es-spain-v1'});
  expect(state.sessionRpc).not.toHaveBeenCalled();
  state.serviceRpc.mockClear();state.user=null;
  await expect(Dashboard({searchParams:Promise.resolve(params)})).rejects.toThrow('redirect:/signin');
  expect(state.serviceRpc).not.toHaveBeenCalled();
 });
 it('renders Spanish wallet, translated activity labels and return language',async()=>{
  const html=render(await WalletPage({searchParams:Promise.resolve({lang:'es'})}));
  expect(html).toContain('lang="es"');expect(html).toContain('href="/dashboard?lang=es"');expect(html).toContain('SALDO DISPONIBLE PARA COBRAR');
  expect(html).toContain('Ganancia del proyecto');expect(html).toContain('Pagado');expect(html).toContain('Configurar cobros');expect(html).not.toContain('Set up payouts');
 });
 it('keeps explicit English on a Spanish browser in both authenticated pages',async()=>{
  state.acceptLanguage='es-ES';
  const d=render(await Dashboard({searchParams:Promise.resolve({lang:'en'})}));
  const w=render(await WalletPage({searchParams:Promise.resolve({lang:'en'})}));
  expect(d).toContain('Getting your gig ready');expect(d).toContain('href="/wallet?lang=en"');
  expect(w).toContain('Set up payouts');expect(w).toContain('href="/dashboard?lang=en"');
 });
 it('renders Spanish partner, matching, and wallet action states without English controls',()=>{
  expect(render(<PartnerPoolButton lang="es"/>)).toContain('Buscar a mi compañero');
  const partner=render(<ExistingPartnerLink lang="es" campaignName="QA" campaignSlug="qa"/>);
  expect(partner).toContain('Copiar código');expect(partner).toContain('Buscar por correo electrónico');expect(partner).not.toContain('Find by email');
  const method={id:'method',provider:'PAYPAL',label:null,status:'VERIFIED',is_default:true};
  const wallet=render(<WalletActions lang="es" availableCents={3000} currency="USD" methods={[method]}/>);
  expect(wallet).toContain('Solicitar saldo disponible');expect(wallet).toContain('Verificado');expect(wallet).not.toContain('Request available balance');
  const waiting=render(<WalletActions lang="es" availableCents={0} currency="USD" methods={[{...method,status:'PENDING'}]}/>);
  expect(waiting).toContain('Verificación en curso');
 });
});