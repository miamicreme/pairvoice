export type HealthEnv = Pick<NodeJS.ProcessEnv, string>;
export async function healthStatus(env:HealthEnv, probe:(url:string,key:string,signal:AbortSignal)=>Promise<boolean>){
 const url=env.NEXT_PUBLIC_SUPABASE_URL,key=env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 const configured=Boolean(url&&key);
 const environment=env.PAIRVOICE_ENVIRONMENT || (env.RENDER_SERVICE_NAME?.includes('staging')?'staging':env.RENDER_SERVICE_NAME==='pairvoice'?'production':'unknown');
 let databaseReachable=false;
 if(url&&key){
  const controller=new AbortController();
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
   databaseReachable=await Promise.race([probe(url,key,controller.signal),new Promise<boolean>(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(false)},3000)})]);
  }catch{databaseReachable=false}
  finally{if(timer)clearTimeout(timer)}
 }
 return {ok:configured&&databaseReachable,service:'pairvoice',environment,databaseConfigured:configured,databaseReachable,commit:env.RENDER_GIT_COMMIT||null};
}
