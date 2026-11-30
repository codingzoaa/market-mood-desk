import {importTossSnapshot,readTossSnapshot} from './toss-import.mjs';
import {readTossAccount} from './toss.mjs';
import {passkeyFetch,validSession} from './passkey.mjs';
import {handlePush} from './push.mjs';
import {removeLegacyAccount} from './maintenance.mjs';
import {guardStatus,guardSave,guardReset,pollGuard} from './loss-guard.mjs';
import {privateHeaders} from './security.mjs';
export const publicAccountMode=env=>env.ACCOUNT_ACCESS_MODE==='PUBLIC_LOSS_GUARD';
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...privateHeaders,'Content-Type':'application/json; charset=utf-8'}});
async function validTossUploadKey(request,env){
 const key=env.TOSS_PC_SYNC_KEY;
 const supplied=request.headers.get('Authorization')||'';
 if(!/^[a-f0-9]{64}$/.test(key||'')||!/^Bearer [a-f0-9]{64}$/.test(supplied))return false;
 const encoder=new TextEncoder();
 const hmac=await crypto.subtle.importKey('raw',encoder.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 const message=encoder.encode('marketnote/toss-upload/v1');
 const candidate=await crypto.subtle.importKey('raw',encoder.encode(supplied.slice(7)),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return crypto.subtle.verify('HMAC',hmac,await crypto.subtle.sign('HMAC',candidate,message),message);
}
// Account reads and browser actions are protected by the owner passkey.
export async function publicAccountFetch(request,env,sessionFactory){
 const url=new URL(request.url);
 if(url.pathname==='/api/toss-pc-sync'){
  if(request.method!=='POST'||request.headers.has('Origin'))return reply({error:'REQUEST_REJECTED'},403);
  if(!await validTossUploadKey(request,env))return reply({error:'AUTHENTICATION_REQUIRED'},401);
  if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return reply({error:'REQUEST_REJECTED'},415);
  try{await importTossSnapshot(request,env);return reply({saved:true});}
  catch{return reply({error:'TOSS_SNAPSHOT_UNAVAILABLE'},400);}
 }
 if(url.pathname.startsWith('/api/auth/'))return passkeyFetch(request,env);
 if(url.pathname.startsWith('/api/lossguard')||url.pathname==='/api/toss-account'){try{if(!await validSession(request,env))return reply({error:'AUTHENTICATION_REQUIRED'},401);}catch{return reply({error:'AUTHENTICATION_REQUIRED'},401);}}
 if(url.pathname==='/api/toss-account'){
  try{
   if(request.method==='GET')return reply(await readTossSnapshot(env)||await readTossAccount(env));
   if(request.method!=='POST')return reply({error:'METHOD_NOT_ALLOWED'},405);
   const origin=request.headers.get('Origin');
   if(![url.origin,'https://codingzoaa.github.io'].includes(origin)||
      request.headers.get('Content-Type')!=='application/json')return reply({error:'REQUEST_REJECTED'},403);
   return reply(await importTossSnapshot(request,env));
  }catch{return reply({error:'TOSS_SNAPSHOT_UNAVAILABLE'},request.method==='POST'?400:503);}
 }
 if(request.method==='GET'){
  if(url.pathname==='/api/lossguard/push/key')try{return reply(await handlePush(request,env));}catch{return reply({error:'PUSH_SETUP_UNAVAILABLE'},503);}
  if(url.pathname==='/api/lossguard')try{return reply({...await guardStatus(env),accessMode:'passkey',legacyDataRemoved:true});}catch{return reply({error:'GUARD_DATA_UNAVAILABLE'},503);}
  if(url.pathname.startsWith('/api/'))return reply({error:'LEGACY_ACCOUNT_REMOVED'},410);
  if(!['/','/index.html','/app.js','/app.css'].includes(url.pathname))return reply({error:'NOT_FOUND'},404);
  const asset=await env.ASSETS.fetch(request),headers=new Headers(asset.headers);for(const[k,v]of Object.entries(privateHeaders))headers.set(k,v);return new Response(asset.body,{status:asset.status,headers});
 }
 if(request.method!=='POST')return reply({error:'METHOD_NOT_ALLOWED'},405);
 if(!['/api/lossguard/poll','/api/lossguard/settings','/api/lossguard/reset','/api/lossguard/push/subscribe','/api/lossguard/push/status','/api/lossguard/push/unsubscribe','/api/lossguard/push/test'].includes(url.pathname))return reply({error:'LEGACY_ACCOUNT_REMOVED'},410);
 const origin=request.headers.get('Origin'),embedded=origin==='https://codingzoaa.github.io';
 if((origin!==url.origin&&!embedded)||(request.headers.get('Sec-Fetch-Site')==='cross-site'&&!embedded)||request.headers.get('Content-Type')!=='application/json')return reply({error:'REQUEST_REJECTED'},403);
 try{
  if(Number(request.headers.get('Content-Length')||0)>4096)return reply({error:'REQUEST_TOO_LARGE'},413);
  if(url.pathname.startsWith('/api/lossguard/push/'))return reply(await handlePush(request,env));
  const text=await request.text();if(text.length>4096)return reply({error:'REQUEST_TOO_LARGE'},413);const input=JSON.parse(text);
  if(url.pathname==='/api/lossguard/settings')return reply({settings:await guardSave(env,input)});
  if(url.pathname==='/api/lossguard/reset')return reply(await guardReset(env));
  const result=await pollGuard(env,sessionFactory);return reply(result,result.error?503:200);
 }catch(e){const code=typeof e?.message==='string'&&/^PUSH_[A-Z_]+$/.test(e.message)?e.message:'GUARD_REQUEST_FAILED';return reply({error:code},code==='PUSH_BUSY'?409:code==='PUSH_DEVICE_REJECTED'?403:400);}
}
