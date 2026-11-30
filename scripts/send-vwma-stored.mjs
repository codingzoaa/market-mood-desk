import fs from 'node:fs/promises';
import {classify,FRAMES} from '../worker/vwma-scanner.mjs';
const request=JSON.parse(await fs.readFile('.github/vwma-example-request.json','utf8'));
if(request.purpose!=='SEND_ONE_STORED_VWMA_REPORT'||!/^vwma-example-[a-f0-9-]+$/.test(request.id)||!Number.isFinite(Date.parse(request.requestedAt))||Date.now()-Date.parse(request.requestedAt)>15*60000||Date.parse(request.requestedAt)>Date.now()+60000||process.env.GITHUB_RUN_ATTEMPT!=='1')throw Error('STORED_REPORT_REQUEST_INVALID_OR_ALREADY_ATTEMPTED');
const token=process.env.TELEGRAM_BOT_TOKEN?.trim(),chat=process.env.TELEGRAM_CHAT_ID?.trim();
if(!token||!chat)throw Error('STORED_REPORT_TELEGRAM_NOT_CONFIGURED');
const response=await fetch('https://market-note-ls-api.kby0991.workers.dev/api/vwma-scanner',{redirect:'error',signal:AbortSignal.timeout(15000)});
if(!response.ok)throw Error('STORED_REPORT_SOURCE_UNAVAILABLE');
const text=await response.text();if(text.length>2000000)throw Error('STORED_REPORT_SOURCE_TOO_LARGE');
const data=JSON.parse(text);
if(!/^\d{4}-\d{2}-\d{2}$/.test(data.date||'')||!Array.isArray(data.rows)||data.rows.length>50||!Number.isFinite(Date.parse(data.asOf)))throw Error('STORED_REPORT_SOURCE_INVALID');
const stamp=value=>Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'미확인';
const types=['상승 정렬','중기 전환','단기 전환','초기 반등','눌림목 회복','눌림목 관찰','하락 정렬','혼합'];
const groups=Object.fromEntries(types.map(t=>[t,[]])),pending=[],seen=new Set();
const entry=r=>String(r.name||r.symbol).replace(/[\r\n\t]/g,' ').slice(0,40)+' ('+r.symbol+') · 조회 '+stamp(r.checkedAt)+' · 5분봉 '+stamp(r.frames?.['5']?.barAt);
for(const r of data.rows){
 if(!/^\d{6}$/.test(r.symbol)||seen.has(r.symbol))throw Error('STORED_REPORT_SYMBOL_INVALID');seen.add(r.symbol);
 const valid=Number.isFinite(Date.parse(r.checkedAt))&&FRAMES.every(f=>Number.isFinite(r.frames?.[f]?.gap)&&Number.isFinite(r.frames[f].vwma)&&r.frames[f].vwma>0&&Number.isFinite(Date.parse(r.frames[f].barAt)));
 const type=valid?classify(r.frames):null;if(!types.includes(type)){pending.push(entry(r));continue;}groups[type].push(entry(r));
}
const lines=['📊 거가중 추세전환 · 실제 최신 저장 결과','수동 요청 보고 · 실시간 신호가 아닙니다.','자료 기준일 '+data.date,'마지막 저장 '+stamp(data.asOf)+' KST','발송 '+stamp(new Date().toISOString())+' KST','거래대금 상위 '+data.rows.length+'종목 · 판정 가능 '+(data.rows.length-pending.length)+' · 미확인 '+pending.length,''];
for(const t of types)lines.push('['+t+'] '+groups[t].length+'종목',...(groups[t].length?groups[t]:['없음']),'');
lines.push('[유형 변경]',data.alerts?.digest?.latest?'수동 보고에서는 이전 유형 비교를 수행하지 않습니다. 정기 보고에서 직전 보고와 비교합니다.':'이전 실제 정기 보고가 없어 비교 기준이 없습니다. 가상 예시와 비교하지 않았습니다.');
if(pending.length)lines.push('','[데이터 부족·미확인]',...pending);
lines.push('','※ 장 마감 후 보충 조회와 장중 저장값이 섞여 있습니다. 종목별 조회 시각과 5분봉 시각을 확인하세요. 일봉은 당일 봉을 제외한 확정 봉입니다.','https://codingzoaa.github.io/market-mood-desk/#stocks');
const chunks=[];let part='';for(const line of lines){if((part+'\n'+line).length>3000){chunks.push(part);part='';}part+=(part?'\n':'')+line;}if(part)chunks.push(part);
let accepted=0;
for(let i=0;i<chunks.length;i++){
 try{const sent=await fetch('https://api.telegram.org/bot'+token+'/sendMessage',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text:(chunks.length>1?'📊 실제 저장 결과 ['+(i+1)+'/'+chunks.length+']\n':'')+chunks[i],link_preview_options:{is_disabled:true}})});const result=await sent.json();if(!sent.ok||result.ok!==true||!Number.isInteger(result.result?.message_id))throw Error('STORED_REPORT_TELEGRAM_REJECTED');accepted++;console.log(JSON.stringify({requestId:request.id,part:i+1,totalParts:chunks.length,telegramAccepted:true,messageId:result.result.message_id}));}catch{throw Error('STORED_REPORT_DELIVERY_NOT_CONFIRMED_DO_NOT_RETRY');}
}
console.log(JSON.stringify({requestId:request.id,telegramAccepted:true,acceptedParts:accepted,date:data.date,sourceAsOf:data.asOf,totalStocks:data.rows.length,classified:data.rows.length-pending.length,unconfirmed:pending.length,synthetic:false,sentAt:new Date().toISOString()}));
