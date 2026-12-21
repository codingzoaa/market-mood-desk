import {vwmaRelaySignature} from '../worker/vwma-relay.mjs';
import {readFile} from 'node:fs/promises';
const origin='https://market-note-ls-api.kby0991.workers.dev';
const secret=process.env.TELEGRAM_BOT_TOKEN?.trim(),chat=process.env.TELEGRAM_CHAT_ID?.trim();
if(!secret||!chat)throw Error('VWMA_RELAY_NOT_CONFIGURED');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function call(input){
 const body=JSON.stringify(input),time=String(Date.now()),nonce=crypto.randomUUID(),signature=await vwmaRelaySignature(((process.env.INTERNAL_SIGNING_KEY||process.env.TELEGRAM_BOT_TOKEN)).trim(),time,nonce,body);
 const response=await fetch(origin+'/internal/vwma-delivery',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json','X-Relay-Time':time,'X-Relay-Nonce':nonce,'X-Relay-Signature':signature},body});
 const d=await response.json().catch(()=>({}));if(!response.ok)throw Error('VWMA_RELAY_'+response.status+'_'+(d.error||'UNAVAILABLE'));return d;
}
// Diagnose the prior native transport before changing its status. Never log tokens or chat IDs.
try{const r=await fetch(origin+'/api/vwma-scanner',{redirect:'error',signal:AbortSignal.timeout(20000)});if(r.ok){const d=await r.json();console.log('VWMA_PREVIOUS_DELIVERY '+JSON.stringify(d.alerts?.digest?.latest||null));}}catch{console.log('VWMA_PREVIOUS_DELIVERY_UNAVAILABLE');}
let ready=false;for(let i=0;i<10;i++){try{const d=await call({action:'probe'});if(d.protocol==='vwma-relay-v1'&&d.socketProbe===true&&d.socketDelivery===true&&d.configured){ready=true;console.log('VWMA_RELAY_READY');break;}}catch{}if(i<9)await delay(15000);}
if(!ready)throw Error('VWMA_RELAY_DEPLOYMENT_NOT_READY');
try{console.log('VWMA_NATIVE_TELEGRAM_DIAG '+JSON.stringify(await call({action:'diagnose'})));}catch{console.log('VWMA_NATIVE_TELEGRAM_DIAG_UNAVAILABLE');}
// getMe verifies credentials without sending an extra test message.
let authOK=false;try{const check=await fetch('https://api.telegram.org/bot'+secret+'/getMe',{redirect:'error',signal:AbortSignal.timeout(20000)});const bot=await check.json();authOK=check.ok&&bot.ok===true;}catch{}if(!authOK)throw Error('VWMA_TELEGRAM_AUTH_FAILED');console.log('VWMA_TELEGRAM_AUTH_OK');
if(process.env.VWMA_RECOVER==='true'){
 if(process.env.GITHUB_RUN_ATTEMPT!=='1')throw Error('VWMA_RECOVERY_ALREADY_ATTEMPTED');
 const request=JSON.parse(await readFile('.github/vwma-delivery-request.json','utf8'));
 if(request.purpose!=='RECOVER_VWMA_DELIVERY'||!/^vwma-recover-[a-f0-9-]{36}$/.test(request.id||'')||!Number.isFinite(Date.parse(request.requestedAt))||Date.now()-Date.parse(request.requestedAt)>15*60000||Date.parse(request.requestedAt)>Date.now()+60000)throw Error('VWMA_RECOVERY_REQUEST_INVALID');
 const recovery=await call({action:'recover',requestId:request.id});console.log('VWMA_RECOVERY_PREPARED '+JSON.stringify(recovery));
 if(request.verifyTransport==='socket-delivery'){const sent=await call({action:'flush',id:recovery.id});console.log('VWMA_WORKER_SOCKET_DELIVERY '+JSON.stringify(sent));if(sent.status!=='sent')throw Error('VWMA_WORKER_SOCKET_DELIVERY_NOT_CONFIRMED');}
}
console.log('VWMA_SLOT_SYNC '+JSON.stringify(await call({action:'sync'})));
let accepted=0;
for(let i=0;i<12;i++){
 const item=await call({action:'claim'});if(item.status==='idle')break;
 let outcome;
 try{
  const response=await fetch('https://api.telegram.org/bot'+secret+'/sendMessage',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text:item.text,link_preview_options:{is_disabled:true}})});
  const result=await response.json().catch(()=>null);
  if(response.ok&&result?.ok===true&&Number.isInteger(result.result?.message_id))outcome={status:'sent',messageId:result.result.message_id};
  else if(result?.ok===false&&(response.status===429||response.status>=500))outcome={status:'retry',error:'TELEGRAM_'+response.status,retryAfter:result.parameters?.retry_after||30};
  else if(result?.ok===false)outcome={status:'failed',error:'TELEGRAM_'+response.status};
  else outcome={status:'uncertain',error:'TELEGRAM_RESPONSE_UNCONFIRMED'};
 }catch{outcome={status:'uncertain',error:'TELEGRAM_NETWORK_UNCONFIRMED'};}
 const ack={action:'ack',id:item.id,part:item.part,attemptId:item.attemptId,transport:'github-relay',...outcome};
 // Only the acknowledgment is retryable after a successful send, never the Telegram call.
 let saved=false;for(let n=0;n<3;n++){try{await call(ack);saved=true;break;}catch{if(n<2)await delay(2000);}}
 console.log('VWMA_TELEGRAM_DELIVERY '+JSON.stringify({id:item.id,part:item.part+1,totalParts:item.totalParts,status:outcome.status,messageId:outcome.messageId||null,acknowledged:saved,recovery:item.recovery,scheduledSlot:item.date+' '+item.time,preparedAt:item.preparedAt}));
 if(!saved||outcome.status!=='sent')throw Error(!saved?'VWMA_DELIVERY_ACK_UNCONFIRMED':outcome.error);
 accepted++;await delay(1100);
}
console.log('VWMA_RELAY_COMPLETE '+JSON.stringify({acceptedParts:accepted,finishedAt:new Date().toISOString()}));
