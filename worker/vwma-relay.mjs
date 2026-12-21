import {verifyAny,signingKeys} from './signing-keys.mjs';
import {automaticVwmaAllowed,hourlyVwmaEnabled} from './vwma-notification-policy.mjs';
import {probeVwmaIntegrated} from './vwma-market-probe.mjs';
import {telegramSocket} from './telegram-socket.mjs';
import {digestSlot,buildVwmaDigest,readHourlyBaseline,saveHourlyBaseline} from './vwma-digest.mjs';
import {readVwmaScanner,matchesVwmaFrames,SERIES_POLICY} from './vwma-scanner.mjs';
import {kst} from './ls.mjs';
const PREFIX='vwma-relay:v1:',encoder=new TextEncoder();
const read=async(env,id)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();return r?JSON.parse(r.payload):null;};
const save=(env,id,d)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(d)).run();
const key=s=>crypto.subtle.importKey('raw',encoder.encode(s),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
const bytes=(time,nonce,body)=>encoder.encode('market-note/vwma-relay/v1|'+time+'|'+nonce+'|'+body);
export async function vwmaRelaySignature(secret,time,nonce,body){return [...new Uint8Array(await crypto.subtle.sign('HMAC',await key(secret),bytes(time,nonce,body)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
export function latestVwmaSlot(now){const d=new Date(now);d.setUTCMinutes(0,0,0);return digestSlot(d);}
async function prepare(env,slot,now,{recoveryId=null}={}){
 const id=PREFIX+(recoveryId?'recovery:'+recoveryId:slot.id),existing=await read(env,id);if(existing){if(!recoveryId&&matchesVwmaFrames(existing.frameSet)&&existing.seriesPolicy===SERIES_POLICY)await saveHourlyBaseline(env,slot,existing.rows,new Date(existing.preparedAt));return existing;}
 // Never automatically resend an old native transport's accepted or ambiguous transmission.
 if(!recoveryId&&await read(env,'vwma-digest:v1:'+slot.id))return null;
 const previous=await readHourlyBaseline(env,slot),data=await readVwmaScanner(env);
 if(['0900','2000'].includes(slot.time)&&+now<Date.parse(slot.at)+10*60000&&(!data.rows?.length||data.rows.some(r=>Date.parse(r.fetchedAt||r.checkedAt||'')<Date.parse(slot.at)||!Number.isFinite(Date.parse(r.fetchedAt||r.checkedAt||'')))))return {status:'awaiting-final-capture'};
 const built=buildVwmaDigest(data,previous,[],new Date(slot.at),{observedAt:now});
 const messages=built.messages.map((text,i)=>(recoveryId?'🔧 발송 복구 확인 · 현재 저장 결과\n자료 확인 '+kst(now).time.replace(/(..)(..)/,'$1:$2')+' KST\n':+now-Date.parse(slot.at)>90000?'⏱ 예약 보고 지연 발송 · 자료 확인 '+kst(now).time.replace(/(..)(..)/,'$1:$2')+' KST\n':'')+text);
 const report={...built,id,preparedAt:now.toISOString(),expiresAt:new Date(+now+25*60000).toISOString(),transport:'github-relay',recovery:!!recoveryId,status:messages.length?'queued':'no-change',messages,parts:messages.map(()=>({status:'queued',attempts:0})),acceptedParts:0};
 await env.DB.prepare('INSERT OR IGNORE INTO state(id,payload) VALUES(?,?)').bind(id,JSON.stringify(report)).run();const stored=await read(env,id);if(!recoveryId)await saveHourlyBaseline(env,slot,stored.rows,new Date(stored.preparedAt));if(stored.status==='no-change')await persistStatus(env,stored);return stored;
}
export async function enqueueVwmaRelay(env,{now=new Date(),clock=()=>new Date()}={}){
 const slot=digestSlot(now);if(!slot)return {status:'outside-schedule'};
 if(!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_CHAT_ID)return {status:'configuration-required'};
 if(!automaticVwmaAllowed(env,slot.time)){const at=clock(),data=await readVwmaScanner(env),previous=await readHourlyBaseline(env,slot),built=buildVwmaDigest(data,previous,[],new Date(slot.at),{observedAt:at});await saveHourlyBaseline(env,slot,built.rows,at);return {status:'hourly-disabled'};}
 const report=await prepare(env,slot,clock());return {status:report?.status||'legacy-protected',transport:'github-relay'};
}
const summary=r=>({date:r.date,time:r.time,status:r.status,checkedAt:r.preparedAt,transport:r.transport||'github-relay',parts:r.parts.length,acceptedParts:r.parts.filter(p=>p.status==='sent').length,changeCount:r.changeCount,pendingCount:r.pendingCount,recovery:r.recovery,frameSet:r.frameSet});
async function persistStatus(env,r){await save(env,'vwma-digest:v1:status',summary(r));}
export async function handleVwmaRelay(request,env,now=new Date()){
 const reply=(d,status=200)=>Response.json(d,{status,headers:{'Cache-Control':'no-store'}});
 if(request.method!=='POST'||request.headers.has('Origin'))return reply({error:'RELAY_NOT_ALLOWED'},403);
 const time=request.headers.get('X-Relay-Time'),nonce=request.headers.get('X-Relay-Nonce'),signature=request.headers.get('X-Relay-Signature');
 const body=await request.text();if(body.length>4000)return reply({error:'RELAY_BODY_TOO_LARGE'},413);
 if(!signingKeys(env).length||!/^\d{13}$/.test(time||'')||Math.abs(+now-Number(time))>300000||!/^[-a-zA-Z0-9]{20,80}$/.test(nonce||'')||!/^[a-f0-9]{64}$/.test(signature||''))return reply({error:'RELAY_AUTH_REQUIRED'},401);
 if(!await verifyAny(env,k=>key(String(k).trim()),Uint8Array.from(signature.match(/../g).map(x=>parseInt(x,16))),bytes(time,nonce,body)))return reply({error:'RELAY_AUTH_REQUIRED'},401);
 let input;try{input=JSON.parse(body);}catch{return reply({error:'RELAY_INPUT'},400);}
 if(!['market-probe','probe','diagnose','sync','claim','ack','recover','flush'].includes(input.action))return reply({error:'RELAY_INPUT'},400);
 const used=await env.DB.prepare('INSERT OR IGNORE INTO state(id,payload) VALUES(?,?)').bind(PREFIX+'nonce:'+nonce,JSON.stringify({at:now.toISOString()})).run();if(!used.meta?.changes)return reply({error:'RELAY_REPLAY'},409);
 if(input.action==='market-probe'){try{return reply(await probeVwmaIntegrated(env));}catch(e){return reply({error:/^[A-Z_0-9]+$/.test(e?.code||e?.message||'')?e.code||e.message:'MARKET_PROBE_FAILED'},e?.code==='LS_SESSION_BUSY'?409:503);}}
 if(input.action==='diagnose'){
  const token=String(env.TELEGRAM_BOT_TOKEN).trim();let result;
  try{const r=await fetch('https://api.telegram.org/bot'+token+'/getMe',{redirect:'error',signal:AbortSignal.timeout(8000)});const d=await r.json().catch(()=>null);result={http:r.status,ok:d?.ok===true,error:d===null?'NON_JSON_RESPONSE':d?.ok===false?'TELEGRAM_REJECTED':null};}catch(e){result={ok:false,error:e?.name==='TimeoutError'?'TELEGRAM_TIMEOUT':e?.name==='TypeError'?'TELEGRAM_CONNECTION_FAILED':'TELEGRAM_REQUEST_FAILED'};}
  let socketResult;try{const r=await telegramSocket(token,'getMe');const d=await r.json().catch(()=>null);socketResult={http:r.status,ok:d?.ok===true,error:d===null?'NON_JSON_RESPONSE':null};}catch(e){socketResult={ok:false,error:e.message,beforeTransmission:e.beforeTransmission===true};}
  return reply({workerTelegram:result,socketTelegram:socketResult,botSecretWhitespace:env.TELEGRAM_BOT_TOKEN!==token,chatSecretWhitespace:String(env.TELEGRAM_CHAT_ID||'')!==String(env.TELEGRAM_CHAT_ID||'').trim()});
 }
 if(input.action==='probe')return reply({protocol:'vwma-relay-v1',socketProbe:true,socketDelivery:true,hourlyEnabled:hourlyVwmaEnabled(env),finalReportEnabled:true,configured:!!env.TELEGRAM_CHAT_ID,latest:await read(env,'vwma-digest:v1:status')});
 if(input.action==='sync'){
  const slot=latestVwmaSlot(now);if(!slot||+now-Date.parse(slot.at)>15*60000)return reply({status:'outside-catchup-window'});
  if(!automaticVwmaAllowed(env,slot.time))return reply({status:'hourly-disabled'});
  const r=await prepare(env,slot,now);return reply({status:r?.status||'legacy-protected'});
 }
 if(input.action==='recover'){
  if(!/^vwma-recover-[a-f0-9-]{36}$/.test(input.requestId||''))return reply({error:'RELAY_INPUT'},400);
  const slot=latestVwmaSlot(now);if(!slot)return reply({error:'RELAY_OUTSIDE_SESSION'},409);
  const r=await prepare(env,slot,now,{recoveryId:input.requestId});return reply({status:r.status,id:r.id});
 }
 if(input.action==='flush'){if(typeof input.id!=='string'||!input.id.startsWith(PREFIX))return reply({error:'RELAY_INPUT'},400);return reply(await sendVwmaSocket(env,{onlyId:input.id,clock:()=>new Date()}));}
 if(input.action==='claim'){
  const date=kst(now).date;
  const list=await env.DB.prepare("SELECT id,payload FROM state WHERE ((id >= ? AND id < ?) OR (id >= ? AND id < ?)) AND json_extract(payload,'$.date')=? AND json_extract(payload,'$.status') IN ('queued','sending') ORDER BY json_extract(payload,'$.preparedAt') LIMIT 20").bind(PREFIX+date+':',PREFIX+date+';',PREFIX+'recovery:',PREFIX+'recovery;',date).all();
  for(const row of list.results||[]){
   if(input.onlyId&&row.id!==input.onlyId)continue;
   let r=JSON.parse(row.payload);if(!r.recovery&&!automaticVwmaAllowed(env,r.time)){r.status='cancelled';r.reason='HOURLY_NOTIFICATIONS_DISABLED';await save(env,row.id,r);continue;}if(!matchesVwmaFrames(r.frameSet)||r.seriesPolicy!==SERIES_POLICY||!r.recovery&&!/^\d{2}00$/.test(r.time||'')){r.status='cancelled';await save(env,row.id,r);continue;}if(Date.parse(r.expiresAt)<+now){r.status=r.parts.some(p=>p.status==='sending')?'uncertain':'expired';await save(env,row.id,r);await persistStatus(env,r);continue;}
   const part=r.parts.findIndex(p=>p.status!=='sent');if(part<0)continue;
   if(r.parts[part].status!=='queued'||Date.parse(r.parts[part].retryAt||'')>+now)continue;
   const attemptId=crypto.randomUUID(),path='$.parts['+part+']';
   const claimed=await env.DB.prepare("UPDATE state SET payload=json_set(payload,?,'sending',?,?,? , ?,?,?) WHERE id=? AND json_extract(payload,?)='queued' RETURNING payload").bind(path+'.status',path+'.attemptId',attemptId,path+'.claimedAt',now.toISOString(),path+'.attempts',r.parts[part].attempts+1,row.id,path+'.status').first();
   if(!claimed)continue;r=JSON.parse(claimed.payload);r.status='sending';await persistStatus(env,r);
   return reply({id:r.id,part,totalParts:r.parts.length,text:r.messages[part],attemptId,date:r.date,time:r.time,preparedAt:r.preparedAt,recovery:r.recovery,frameSet:r.frameSet});
  }
  return reply({status:'idle'});
 }
 if(typeof input.id!=='string'||!input.id.startsWith(PREFIX)||!Number.isInteger(input.part)||!/^[-a-f0-9]{36}$/.test(input.attemptId||'')||!['sent','failed','uncertain','retry'].includes(input.status))return reply({error:'RELAY_INPUT'},400);
 const r=await read(env,input.id),part=r?.parts?.[input.part];if(!part||part.attemptId!==input.attemptId)return reply({error:'RELAY_ATTEMPT_MISMATCH'},409);
 if(part.status==='sent'&&input.status==='sent')return reply({status:r.status,duplicate:true});
 if(part.status!=='sending')return reply({error:'RELAY_ALREADY_FINAL'},409);
 if(input.status==='sent'&&!Number.isInteger(input.messageId))return reply({error:'RELAY_MESSAGE_ID_REQUIRED'},400);
 const status=input.status==='retry'&&part.attempts<3?'queued':input.status==='retry'?'failed':input.status;
 r.parts[input.part]={...part,status,transport:input.transport==='worker-tls'?'worker-tls':'github-relay',at:now.toISOString(),...(status==='sent'?{messageId:input.messageId}:{}),...(status==='queued'?{retryAt:new Date(+now+Math.min(300,Math.max(5,Number(input.retryAfter)||30))*1000).toISOString()}:{}),...(input.error&&/^[A-Z_0-9]{1,60}$/.test(input.error)?{error:input.error}:{})};
 r.transport=r.parts.some(p=>p.status==='sent'&&p.transport==='worker-tls')?(r.parts.some(p=>p.status==='sent'&&p.transport==='github-relay')?'hybrid':'worker-tls'):'github-relay';
 r.acceptedParts=r.parts.filter(p=>p.status==='sent').length;r.status=r.acceptedParts===r.parts.length?'sent':['failed','uncertain'].includes(status)?status:'queued';
 // Conditional ack prevents a simultaneous late response from regressing an acknowledged part.
 const updated=await env.DB.prepare("UPDATE state SET payload=? WHERE id=? AND json_extract(payload,?)=? AND json_extract(payload,?)='sending'").bind(JSON.stringify(r),input.id,'$.parts['+input.part+'].attemptId',input.attemptId,'$.parts['+input.part+'].status').run();
 if(!updated.meta?.changes)return reply({error:'RELAY_ACK_CONFLICT'},409);
 if(r.status==='sent'){const old=await read(env,'vwma-digest:v1:last');if(!old||Date.parse(old.at)<=Date.parse(r.preparedAt))await save(env,'vwma-digest:v1:last',{date:r.date,at:r.preparedAt,rows:r.rows});}
 await persistStatus(env,r);return reply({...summary(r),messageId:status==='sent'?input.messageId:null});
}

// The hourly scheduled Worker owns the first attempt. GitHub can only claim still-queued parts.
export async function sendVwmaSocket(env,{onlyId,clock=()=>new Date(),send=telegramSocket}={}){
 if(env?.TELEGRAM_DELIVERY_PAUSED==='1')return {status:'telegram-paused'};
 const started=+clock(),secret=String(env.TELEGRAM_BOT_TOKEN||'').trim();let accepted=0,last=null;const messageIds=[];
 if(!secret||!env.TELEGRAM_CHAT_ID)return {status:'configuration-required'};
 if(onlyId){const prior=await read(env,onlyId);if(prior?.status==='sent')return {...summary(prior),acceptedParts:0,duplicate:true,messageIds:prior.parts.filter(p=>p.status==='sent').map(p=>p.messageId)};}
 const call=async data=>{const now=clock(),time=String(+now),nonce=crypto.randomUUID(),body=JSON.stringify(data),signature=await vwmaRelaySignature(secret,time,nonce,body);const response=await handleVwmaRelay(new Request('https://internal/internal/vwma-delivery',{method:'POST',headers:{'X-Relay-Time':time,'X-Relay-Nonce':nonce,'X-Relay-Signature':signature},body}),env,now);if(!response.ok)throw Error('TELEGRAM_RELAY_STATE_FAILED');return response.json();};
 for(let n=0;n<3&&+clock()-started<17000;n++){
  const item=await call({action:'claim',onlyId});if(item.status==='idle')break;
  let outcome;
  try{
   const response=await send(secret,'sendMessage',{chat_id:String(env.TELEGRAM_CHAT_ID).trim(),text:item.text,link_preview_options:{is_disabled:true}});
   const result=await response.json().catch(()=>null);
   if(response.ok&&result?.ok===true&&Number.isInteger(result.result?.message_id))outcome={status:'sent',messageId:result.result.message_id};
   else if(result?.ok===false&&(response.status===429||response.status>=500))outcome={status:'retry',error:'TELEGRAM_'+response.status,retryAfter:result.parameters?.retry_after||5};
   else if(result?.ok===false)outcome={status:'failed',error:'TELEGRAM_'+response.status};
   else outcome={status:'uncertain',error:'TELEGRAM_RESPONSE_UNCONFIRMED'};
  }catch(e){outcome={status:e?.beforeTransmission===true?'retry':'uncertain',error:e?.beforeTransmission===true?'TELEGRAM_CONNECT_FAILED':'TELEGRAM_TRANSMISSION_UNCONFIRMED',retryAfter:5};}
  last=await call({action:'ack',id:item.id,part:item.part,attemptId:item.attemptId,transport:'worker-tls',...outcome});
  if(outcome.status!=='sent')break;accepted++;messageIds.push(outcome.messageId);
 }
 return {status:last?.status||'idle',transport:'worker-tls',acceptedParts:accepted,messageIds};
}
export async function deliverVwmaScheduled(env,{now=new Date(),clock=()=>new Date(),send=telegramSocket}={}){
 if(env?.TELEGRAM_DELIVERY_PAUSED==='1')return {status:'telegram-paused'};
 const slot=digestSlot(now);if(!slot)return {status:'outside-schedule'};
 const queued=await enqueueVwmaRelay(env,{now,clock});if(['configuration-required','legacy-protected','no-change','awaiting-final-capture','hourly-disabled'].includes(queued.status))return queued;
 return sendVwmaSocket(env,{onlyId:PREFIX+slot.id,clock,send});
}
