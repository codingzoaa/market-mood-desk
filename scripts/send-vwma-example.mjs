import fs from 'node:fs/promises';
import {buildVwmaDigest} from '../worker/vwma-digest.mjs';

const request=JSON.parse(await fs.readFile('.github/vwma-example-request.json','utf8'));
if(request.purpose==='SEND_ONE_STORED_VWMA_REPORT'){await import('./send-vwma-stored.mjs');}else{
if(request.purpose!=='SEND_ONE_SYNTHETIC_VWMA_EXAMPLE'||!/^vwma-example-[a-f0-9-]+$/.test(request.id)||!Number.isFinite(Date.parse(request.requestedAt))||Date.now()-Date.parse(request.requestedAt)>15*60000||Date.parse(request.requestedAt)>Date.now()+60000)throw Error('EXAMPLE_REQUEST_EXPIRED_OR_INVALID');
if(process.env.GITHUB_RUN_ATTEMPT!=='1')throw Error('EXAMPLE_ALREADY_ATTEMPTED');
const token=process.env.TELEGRAM_BOT_TOKEN?.trim(),chat=process.env.TELEGRAM_CHAT_ID?.trim();
if(!token||!chat)throw Error('EXAMPLE_TELEGRAM_NOT_CONFIGURED');
const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(request.requestedAt));
const now=new Date(date+'T10:00:00+09:00');
const bits=['1111','1110','1100','1000','1011','0111','0000','0101'];
const labels=['상승 정렬','중기 전환','단기 전환','초기 반등','눌림목 회복','눌림목 관찰','하락 정렬','혼합'];
const rows=bits.map((value,i)=>({symbol:String(900001+i),name:'예시종목'+String.fromCharCode(65+i),checkedAt:date+'T09:55:00+09:00',frames:Object.fromEntries(['15','60','240','D'].map((f,j)=>[f,{gap:value[j]==='1'?1:-1,vwma:100,barAt:date+'T09:55:00+09:00'}]))}));
const previous={date,at:date+'T09:30:00+09:00',rows:rows.map((r,i)=>({symbol:r.symbol,name:r.name,pattern:i===0?'단기 전환':i===1?'초기 반등':labels[i]}))};
const report=buildVwmaDigest({date,status:'collecting',rows},previous,[],now);
const message='🧪 예시 · 가상 데이터\n실제 종목·시세·유형 전환이 아닙니다. 시각도 예시입니다.\n유형별 1종목씩, 총 8종목으로 형식을 보여드립니다.\n\n'+report.messages.join('\n\n');
if(message.length>4000)throw Error('EXAMPLE_MESSAGE_TOO_LONG');
try{
 const response=await fetch('https://api.telegram.org/bot'+token+'/sendMessage',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text:message,link_preview_options:{is_disabled:true}})});
 const result=await response.json();
 if(!response.ok||result.ok!==true||!Number.isInteger(result.result?.message_id))throw Error('EXAMPLE_TELEGRAM_REJECTED');
 console.log(JSON.stringify({requestId:request.id,telegramAccepted:true,messageId:result.result.message_id,synthetic:true,exampleStocks:8,changes:report.changeCount,sentAt:new Date().toISOString()}));
}catch(error){throw Error(error?.message==='EXAMPLE_TELEGRAM_REJECTED'?'EXAMPLE_TELEGRAM_REJECTED':'EXAMPLE_DELIVERY_UNCONFIRMED_DO_NOT_RETRY');}

}
