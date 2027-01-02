import {NextRequest,NextResponse} from 'next/server';
import {createServerClient} from '@supabase/ssr';
import {adminRoute} from './lib/admin-access';
import {languageFromReturnPath,signinPath} from './lib/locale-navigation';

export async function middleware(req:NextRequest){
 const route=adminRoute(req.nextUrl.pathname);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return route?new NextResponse('Admin authentication unavailable.',{status:503,headers:{'Cache-Control':'private, no-store'}}):NextResponse.next();
 let response=NextResponse.next({request:req});
 const supabase=createServerClient(url,key,{cookies:{
  getAll:()=>req.cookies.getAll(),
  setAll(items: Array<{name:string;value:string;options?:Record<string, unknown>}>){items.forEach(({name,value})=>req.cookies.set(name,value));
   // Rebuild forwarded request headers after refresh so server components receive
   // the same current session that is being written to the browser.
   const previous=response.cookies.getAll();
   response=NextResponse.next({request:req});
   for(const cookie of previous)response.cookies.set(cookie);
   items.forEach(({name,value,options})=>response.cookies.set(name,value,options as never));}
 }});
 // The verified Supabase identity is necessary but not sufficient for admin
 // access. Each admin API checks requireAdmin and pages check their server layout.
 const {data,error}=await supabase.auth.getUser();
 if(route&&(error||!data.user)){
  const next=req.nextUrl.pathname+req.nextUrl.search;
  const lang=languageFromReturnPath(next,req.nextUrl.searchParams.get('lang'),req.headers.get('accept-language')||'');
  const denied=route==='api'?NextResponse.json({error:'Sign in required.'},{status:401}):NextResponse.redirect(new URL(signinPath(next,lang),req.url));
  for(const cookie of response.cookies.getAll())denied.cookies.set(cookie);
  denied.headers.set('Cache-Control','private, no-store');
  return denied;
 }
 response.headers.set('Cache-Control','private, no-store');
 return response;
}
export const config={matcher:['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)']};
