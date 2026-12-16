import {automaticVwmaAllowed} from './vwma-notification-policy.mjs';
import {vwmaStockLabel as name} from '../shared/vwma-format.mjs';
import {kst} from './ls.mjs';
import {classify,FRAMES,readVwmaScanner,matchesVwmaFrames,SERIES_POLICY} from './vwma-scanner.mjs';

const ROOT='vwma-digest:v1:',MAX_AGE=10*60000;
const TYPES=['상승 정렬','중기 전환','단기 전환','초기 반등','눌림목 회복','눌림목 관찰','하락 정렬','혼합'];
const read=async(env,key)=>{const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(key).first();return row?JSON.parse(row.payload):null;};
const save=(env,key,value)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(key,JSON.stringify(value)).run();
export function digestSlot(now=new Date()){
 const c=kst(now);if(['Sat','Sun'].includes(c.weekday)||c.time<'0900'||c.time>'2000'||c.time.slice(2)!=='00')return null;
 return {date:c.date,time:c.time,id:c.date+':'+c.time,at:new Date(c.date+'T'+c.time.slice(0,2)+':'+c.time.slice(2)+':00+09:00').toISOString()};
}
export function buildVwmaDigest(data,previous,events,now=new Date(),{observedAt=now}={}){
 const slot=digestSlot(now);if(!slot)throw Error('VWMA_DIGEST_OUTSIDE_SLOT');
 const groups=Object.fromEntries(TYPES.map(type=>[type,[]])),pending=[],rows=[],seen=new Set();
 const current=data?.date===slot.date&&!data.historicalBootstrap&&data.status==='collecting';
 for(const row of (current?data.rows||[]:[]).slice(0,50)){
  if(!/^\d{6}$/.test(row.symbol)||seen.has(row.symbol))continue;seen.add(row.symbol);
  const at=Date.parse(row.checkedAt),complete=row.fresh!==false&&FRAMES.every(f=>Number.isFinite(row.frames?.[f]?.gap)&&Number.isFinite(row.frames[f].vwma)&&row.frames[f].vwma>0&&Number.isFinite(Date.parse(row.frames[f].barAt)));
  const valid=(slot.time!=='2000'||at>=Date.parse(slot.at))&&Number.isFinite(at)&&at<=+observedAt&&+observedAt-at<=MAX_AGE&&kst(new Date(at)).date===slot.date&&complete;
  if(!valid){pending.push({...row,reason:!Number.isFinite(at)?'조회 대기':+observedAt-at>MAX_AGE?'조회 지연':'데이터 부족'});continue;}
  const pattern=classify(row.frames);if(!TYPES.includes(pattern)){pending.push({...row,reason:'데이터 부족'});continue;}
  const entry={symbol:row.symbol,name:row.name,changePct:row.changePct,pattern,checkedAt:row.checkedAt};groups[pattern].push(entry);rows.push(entry);
 }
 const previousHour=Date.parse(slot.at)-3600000,previousAt=Date.parse(previous?.at);
 const comparable=previous?.date===slot.date&&previous?.recovery!==true&&previous?.seriesPolicy===SERIES_POLICY&&(!previous?.frameSet||matchesVwmaFrames(previous.frameSet))&&Number.isFinite(previousAt)&&Math.floor(previousAt/3600000)*3600000===previousHour&&previousAt-previousHour<=15*60000;
 const prior=new Map((comparable?previous.rows:[]).map(row=>[row.symbol,row]));
 // Compare the two hourly snapshots only. Intermediate events never create extra rows.
 const changes=new Map();
 for(const row of rows){const old=prior.get(row.symbol);if(old&&TYPES.includes(old.pattern)&&old.pattern!==row.pattern)changes.set(row.symbol,{...row,from:old.pattern,to:row.pattern});}
 const fullReport=slot.time==='2000';
 const lines=[fullReport?'📊 거가중 추세전환 · 20시 전체 보고':'📊 거가중 추세전환 · 1시간 변경 보고',slot.date+' '+slot.time.slice(0,2)+':'+slot.time.slice(2)+' KST','거래대금 상위 50종목 · 확인 '+rows.length+'/'+(seen.size||'대기'),''];
 lines.push('🔄 유형 변경 · '+changes.size+'종목'+(comparable?' ('+kst(new Date(previousHour)).time.replace(/(..)(..)/,'$1:$2')+' → '+slot.time.replace(/(..)(..)/,'$1:$2')+' · 최종 유형)':' (직전 정각 비교 자료 없음)'));
 if(!changes.size)lines.push('없음');
 for(const event of changes.values())lines.push(name(event)+' · '+event.from+' → '+event.to);
 if(fullReport){
  lines.push('');
  for(const type of TYPES){lines.push('['+type+'] '+groups[type].length+'종목');lines.push(...(groups[type].length?groups[type].map(row=>name(row)):['없음']));lines.push('');}
  const added=rows.filter(row=>comparable&&!prior.has(row.symbol));
  if(added.length)lines.push('','[신규 편입·첫 확인]',...added.map(row=>name(row)+' · '+row.pattern));
  if(pending.length)lines.push('','[미확인] '+pending.length+'종목',...pending.map(row=>name(row)+' · '+row.reason));
 }else if(pending.length)lines.push('','※ 미확인 '+pending.length+'종목은 변경 판정에서 제외했습니다.');
 if(!current)lines.push('','당일 검색 결과 수집 대기 · 이전 거래일 유형은 재사용하지 않습니다.');
 lines.push('','※ 종목별 마지막 확인 결과입니다. 갱신 목표는 5~10분이며, 오류·대기 종목은 별도 표시합니다. 등락률은 저장된 당일 시세 기준입니다.','https://codingzoaa.github.io/market-mood-desk/#stocks');
 const chunks=[];let part='';for(const line of lines){if((part+'\n'+line).length>3000){chunks.push(part);part='';}part+=(part?'\n':'')+line;}if(part)chunks.push(part);
 const messages=chunks.map((text,i)=>chunks.length>1?'['+slot.time.slice(0,2)+':'+slot.time.slice(2)+' · '+(i+1)+'/'+chunks.length+']\n'+text:text);
 return {...slot,frameSet:FRAMES,seriesPolicy:SERIES_POLICY,reportKind:fullReport?'closing-full':'hourly-changes',rows,messages:!fullReport&&changes.size===0?[]:messages,changeCount:changes.size,pendingCount:pending.length};
}
export async function deliverVwmaDigest(env,{now=new Date(),fetcher=fetch}={}){
 if(env?.TELEGRAM_DELIVERY_PAUSED==='1')return {status:'telegram-paused'};
 const slot=digestSlot(now);if(!slot)return {status:'outside-schedule'};
 if(!automaticVwmaAllowed(env,slot.time))return {status:'hourly-disabled'};
 if(!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_CHAT_ID)return {status:'configuration-required'};
 const id=ROOT+slot.id;let report=await read(env,id);
 if(report)return {status:report.status,duplicate:true};
 const previous=await readHourlyBaseline(env,slot),data=await readVwmaScanner(env);
 report={...buildVwmaDigest(data,previous,[],now),status:'sending',acceptedParts:0};
 const claim=await env.DB.prepare('INSERT OR IGNORE INTO state(id,payload) VALUES(?,?)').bind(id,JSON.stringify(report)).run();
 if(!claim.meta?.changes)return {status:'already-claimed',duplicate:true};
 await saveHourlyBaseline(env,slot,report.rows,now);
 for(const text of report.messages){
  try{
   const response=await fetcher('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/sendMessage',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text,link_preview_options:{is_disabled:true}})});
   const result=await response.json();if(!response.ok||result.ok!==true||!Number.isInteger(result.result?.message_id)){report.status='failed';break;}
   report.acceptedParts++;await save(env,id,report);
  }catch{report.status='uncertain';break;}
 }
 if(!report.messages.length){report.status='no-change';}
 else if(report.acceptedParts===report.messages.length){report.status='sent';await save(env,ROOT+'last',{date:slot.date,at:now.toISOString(),rows:report.rows});}
 await save(env,id,report);
 const status={date:slot.date,time:slot.time,status:report.status,checkedAt:now.toISOString(),parts:report.messages.length,acceptedParts:report.acceptedParts,changeCount:report.changeCount,pendingCount:report.pendingCount};
 await save(env,ROOT+'status',status);return status;
}
export async function readVwmaDigestStatus(env){
 return {mode:'hourly-digest',timezone:'Asia/Seoul',start:'09:00',end:'20:00',intervalMinutes:60,comparison:'previous-hour-final',intraday:'changes-only',closingReportAt:'20:00',skipUnchanged:true,weekdaysOnly:true,latest:await read(env,ROOT+'status')};
}

const HOURLY='vwma-hourly:v3:';
export async function readHourlyBaseline(env,slot){
 const at=new Date(Date.parse(slot.at)-3600000),c=kst(at);
 if(c.date!==slot.date||c.time<'0900')return null;
 const id=c.date+':'+c.time;
 // During migration, an existing regular on-the-hour report is a valid snapshot.
 // Recovery messages and half-hour reports can never replace this reference.
 for(const key of [HOURLY+id,'vwma-relay:v1:'+id,ROOT+id]){
  const record=await read(env,key);if(!record||record.recovery||!matchesVwmaFrames(record.frameSet)||record.seriesPolicy!==SERIES_POLICY||record.date!==slot.date||!Array.isArray(record.rows))continue;
  const observedAt=Date.parse(record.observedAt||record.preparedAt||record.at);
  if(!Number.isFinite(observedAt)||observedAt<+at||observedAt-+at>15*60000)continue;
  const rows=record.rows.filter(r=>{const checked=Date.parse(r.checkedAt);return Number.isFinite(checked)&&checked<=observedAt&&observedAt-checked<=MAX_AGE;});
  return {date:slot.date,frameSet:FRAMES,seriesPolicy:SERIES_POLICY,at:at.toISOString(),observedAt:new Date(observedAt).toISOString(),rows};
 }
 return null;
}
export async function saveHourlyBaseline(env,slot,rows,observedAt){
 await env.DB.prepare('INSERT OR IGNORE INTO state(id,payload) VALUES(?,?)').bind(HOURLY+slot.id,JSON.stringify({date:slot.date,time:slot.time,frameSet:FRAMES,seriesPolicy:SERIES_POLICY,at:slot.at,observedAt:observedAt.toISOString(),rows})).run();
}
