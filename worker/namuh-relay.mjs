import {NamuhError,PATHS,token,namuhConfigured,kstDate} from './namuh.mjs';
import {normalizeNotice,noticeWindow,appendNotice,noticeStatus} from './namuh-notice.mjs';

// 나무 PC 중계: 나무가 앱키마다 등록한 IP에서 온 요청만 받기 때문에(2026-12 말부터, 'IGW'403 허용되지 않은 IP접근),
// IP가 고정되지 않은 Cloudflare Worker 대신 박사장님 PC가 나무에 접속합니다.
// 서버는 보낼 요청을 이 Durable Object 줄에 넣고, PC 프로그램(namuh-relay.ps1)이 긴 폴링으로 받아 나무에 보낸 뒤 결과를 돌려줍니다.
// PC가 꺼져 있으면 곧바로 NAMUH_RELAY_OFFLINE 으로 답합니다. 주문 경로는 허용 목록(PATHS)에 없어 중계되지 않습니다.
// 서명: X-Relay-Ts(밀리초) · X-Relay-Sig = hex HMAC-SHA256(relayKey, ts \n method \n path \n body),
//       relayKey = hex HMAC-SHA256(NHPLUG_APP_SECRET, 'markinview-namuh-relay-v1')  (새 비밀값 없이 PC와 서버가 같은 키를 만듭니다)
const enc=new TextEncoder();
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function hmac(key,msg){const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,enc.encode(msg)));}
export async function relayKey(env){const s=String(env.NAMUH_RELAY_SECRET||env.NHPLUG_APP_SECRET||'').trim();if(s.length<8)return null;return hmac(s,'markinview-namuh-relay-v1');}
export async function relaySign(key,ts,method,path,body){return hmac(key,`${ts}\n${method}\n${path}\n${body}`);}
const same=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
export const relayOn=env=>!!env.NAMUH_RELAY&&String(env.NAMUH_VIA||'')==='relay';
const stub=env=>env.NAMUH_RELAY.get(env.NAMUH_RELAY.idFromName('namuh-relay-v1'));
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});

/** nhRequest 와 같은 모양으로 답하는 중계 전송. */
export async function relayRequest(env,path,{query,body,headers={}}={}){
 if(!PATHS.has(path))throw new NamuhError('NAMUH_PATH_REJECTED',500);
 const job={path,query:query||null,headers,body:body==null?'':typeof body==='string'?body:JSON.stringify(body)};
 const res=await stub(env).fetch('https://relay/call',{method:'POST',body:JSON.stringify(job)});
 const v=await res.json().catch(()=>({}));
 if(v.error==='RELAY_OFFLINE')throw new NamuhError('NAMUH_RELAY_OFFLINE',503);
 if(v.error)throw new NamuhError('NAMUH_RELAY_TIMEOUT',504);
 if(v.neterr)throw new NamuhError('NAMUH_RELAY_NETWORK',502);
 const text=String(v.text??'');let j=null;try{j=JSON.parse(text);}catch{}
 return {status:Number(v.status)||0,cts:v.cts||null,ctsFlag:v.ctsFlag||null,json:j,text};
}
export const relayIo=env=>(path,o)=>relayRequest(env,path,o);
export async function relayStatus(env){if(!env.NAMUH_RELAY)return null;try{return await (await stub(env).fetch('https://relay/status')).json();}catch{return null;}}

/** PC → 서버: /internal/namuh-relay/{poll,result,token,notice} */
export async function handleRelay(request,env,{now=()=>Date.now()}={}){
 const url=new URL(request.url),path=url.pathname;
 if(!relayOn(env)||!namuhConfigured(env))return json({error:'RELAY_NOT_ENABLED'},503);
 const key=await relayKey(env);if(!key)return json({error:'RELAY_NOT_CONFIGURED'},503);
 const ts=request.headers.get('x-relay-ts')||'',sig=request.headers.get('x-relay-sig')||'';
 if(!/^\d{10,16}$/.test(ts)||Math.abs(now()-Number(ts))>300000)return json({error:'RELAY_CLOCK'},401);
 const body=request.method==='POST'?await request.text():'';if(body.length>2_000_000)return json({error:'TOO_LARGE'},413);
 if(!same(sig,await relaySign(key,ts,request.method,path,body)))return json({error:'RELAY_SIGNATURE'},401);
 if(path==='/internal/namuh-relay/poll'&&request.method==='GET')return stub(env).fetch('https://relay/poll');
 if(path==='/internal/namuh-relay/result'&&request.method==='POST')return stub(env).fetch('https://relay/result',{method:'POST',body});
 if(path==='/internal/namuh-relay/token'&&request.method==='GET'){
  const w=noticeWindow(new Date(now()));if(!w)return json({window:false});
  try{return json({window:true,token:await token(env,relayIo(env))});}catch(e){return json({window:true,error:String(e?.code||'TOKEN_FAILED')},502);}
 }
 if(path==='/internal/namuh-relay/notice'&&request.method==='POST'){
  let v;try{v=JSON.parse(body);}catch{return json({error:'BAD_JSON'},400);}
  const at=now();
  if(v.event){await noticeStatus(env,v.event==='connected'?{connectedAt:new Date(at).toISOString(),lastError:null,via:'pc'}:{lastError:String(v.detail||v.event).replace(/[^\w.-]/g,'_').slice(0,60),lastErrorAt:new Date(at).toISOString(),via:'pc'});return json({ok:true});}
  let msg;try{msg=typeof v.raw==='string'?JSON.parse(v.raw):v.raw;}catch{return json({ok:false});}
  const h=msg?.header||{};
  if('rsp_cd' in h||'tr_type' in h){await noticeStatus(env,{lastAck:String(h.rsp_cd||''),lastAckMsg:String(h.rsp_msg||'').slice(0,80),lastAckAt:new Date(at).toISOString(),via:'pc'});return json({ok:true,ack:true});}
  const n=normalizeNotice(msg,at);if(!n)return json({ok:true,saved:false});
  await appendNotice(env,kstDate(new Date(at)),n);await noticeStatus(env,{lastNoticeAt:new Date(at).toISOString(),via:'pc'});return json({ok:true,saved:true});
 }
 return json({error:'NOT_FOUND'},404);
}

/** 요청 줄: 서버의 /call 은 PC가 결과를 돌려줄 때까지(최대 25초) 기다립니다. */
export class NamuhRelay{
 constructor(state,env,{now=()=>Date.now(),callMs=25000,pollMs=20000,offlineMs=90000}={}){Object.assign(this,{state,env,now,callMs,pollMs,offlineMs});this.q=[];this.wait=new Map();this.pollers=[];this.lastPoll=0;this.saved=0;}
 kick(){const p=this.pollers.splice(0);p.forEach(f=>f());}
 async fetch(request){
  const p=new URL(request.url).pathname;
  if(p==='/call'){
   if(this.now()-this.lastPoll>this.offlineMs)return json({error:'RELAY_OFFLINE'},503);
   const job={id:crypto.randomUUID(),...await request.json()};
   const got=new Promise(res=>{const t=setTimeout(()=>{this.wait.delete(job.id);res(null);},this.callMs);this.wait.set(job.id,v=>{clearTimeout(t);res(v);});});
   this.q.push(job);this.kick();
   const v=await got;if(!v){this.q=this.q.filter(j=>j.id!==job.id);return json({error:'RELAY_TIMEOUT'},504);}
   return json(v);
  }
  if(p==='/poll'){
   this.seen();
   if(!this.q.length)await new Promise(res=>{const g=()=>{clearTimeout(t);res();};const t=setTimeout(()=>{this.pollers=this.pollers.filter(f=>f!==g);res();},this.pollMs);this.pollers.push(g);});
   this.seen();return json({jobs:this.q.splice(0)});
  }
  if(p==='/result'){const v=await request.json().catch(()=>({}));const f=this.wait.get(v.id);if(f){this.wait.delete(v.id);f(v);}return json({ok:!!f});}
  if(p==='/status'){const last=this.lastPoll||(await this.state.storage?.get('lastPoll'))||0;return json({lastPoll:last?new Date(last).toISOString():null,online:this.now()-this.lastPoll<=this.offlineMs,queued:this.q.length});}
  return json({error:'NOT_FOUND'},404);
 }
 seen(){this.lastPoll=this.now();if(this.lastPoll-this.saved>60000){this.saved=this.lastPoll;this.state.storage?.put('lastPoll',this.lastPoll).catch?.(()=>{});}}
}
