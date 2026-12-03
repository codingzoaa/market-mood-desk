import {expandedLeaders} from '../shared/sector-leaders-expanded.mjs';
import {readExpandedSectorClose} from './sector-close-expanded.mjs';
import {compactSectorReport} from '../shared/sector-telegram-format.mjs';
import {fetchNaverBriefingNews} from './naver-briefing-news.mjs';
import {marketSession,minutes} from '../shared/market-session.mjs';
import {readSectorNews} from './sector-news-cache.mjs';
import catalog from '../src/data/stock-map.json' with {type:'json'};
import {kst} from './ls.mjs';

export const DELIVERY_CRONS=['*/5 7 * * MON-FRI','*/5 8-14 * * MON-FRI'];
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const num=n=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:2});
const valid=n=>typeof n==='number'&&Number.isFinite(n);
const dateLocal=s=>kst(new Date(s)).date;
const slotMinutes=s=>Number(s.slice(0,2))*60+Number(s.slice(2));
const sanitize=e=>String(e?.message||e).replace(/https?:\/\/\S+/g,'[source]').replace(/[A-Za-z0-9_-]{32,}/g,'[redacted]').slice(0,90);

export function allowedDelivery(event,now=new Date()){
 const k=kst(now);
 return DELIVERY_CRONS.includes(event.cron)&&!['Sat','Sun'].includes(k.weekday)&&['00','30'].includes(k.time.slice(2))&&slotMinutes(k.time)>=minutes(marketSession(k.date).briefingAt)&&slotMinutes(k.time)<=1170;
}
export function formatClose(date,d,integrated=null){
 assert(d?.date===date,'CLOSE_DATE_MISMATCH');
 assert(!d.errors?.KOSPI&&!d.errors?.KOSDAQ&&!d.errors?.flows&&!d.errors?.ls,'CLOSE_COLLECTION_ERROR');
 const i=d.indices||{},f=d.flows;
 assert(f?.unit==='억원'&&f.segments&&dateLocal(f.asOf)===date,'CLOSE_FLOWS_INVALID');
 assert(slotMinutes(kst(new Date(f.asOf)).time)>=minutes(marketSession(date).close),'CLOSE_FLOWS_PRE_CLOSE');
 for(const market of ['KOSPI','KOSDAQ']){
  const x=i[market];
  assert(x&&dateLocal(x.asOf)===date&&slotMinutes(kst(new Date(x.asOf)).time)>=minutes(marketSession(date).close),'CLOSE_INDEX_STALE');
  assert(['value','changePct','advances','unchanged','declines'].every(v=>valid(x[v])),'CLOSE_INDEX_INVALID');
 }
 for(const market of ['KOSPI','KOSDAQ','FUTURES','CALL','PUT'])
  assert(['individual','foreign','institution'].every(w=>valid(f.segments?.[market]?.[w])),'CLOSE_FLOW_MISSING_'+market);
 const integrationVerified=integrated?.status==='verified'&&integrated?.date===date&&integrated?.scope==='KRX+NXT'&&integrated?.unit==='억원'&&
  ['KOSPI','KOSDAQ'].every(m=>['individual','foreign','institution'].every(w=>valid(integrated.segments?.[m]?.[w])));
 const spot=(market)=>integrationVerified?integrated.segments[market]:f.segments[market];
 const index=k=>{const a=i[k];return k+' '+num(a.value)+' ('+(a.changePct>0?'+':'')+num(a.changePct)+'%) · 상승 '+a.advances+' / 보합 '+a.unchanged+' / 하락 '+a.declines;};
 const flow=k=>{const a=k==='KOSPI'||k==='KOSDAQ'?spot(k):f.segments[k];return k+' 개인 '+num(a.individual)+' / 외국인 '+num(a.foreign)+' / 기관 '+num(a.institution)+'억';};
 const foreignSpot=spot('KOSPI').foreign+spot('KOSDAQ').foreign,future=f.segments.FUTURES.foreign;
 const direction=foreignSpot>0&&future>0?'상방 우위':foreignSpot<0&&future<0?'하방 우위':'현물·선물 혼조';
 const oi=d.oi?.futures;
 const oiValid=oi?.source==='LS t2424'&&dateLocal(oi.asOf)===date&&slotMinutes(kst(new Date(oi.asOf)).time)>=minutes(marketSession(date).close)&&valid(oi.openInterest)&&Number.isInteger(oi.change)&&/^[A-Z0-9]{8}$/.test(oi.contract||'');
 return [
  date+' 국내 증시 장 마감·수급 브리핑','',
  index('KOSPI'),index('KOSDAQ'),'',
  '개인 / 외국인 / 기관 순매수 (억원)',
  integrationVerified?'현물: LS KRX+NXT 통합 · '+integrated.asOf+' 기준 잠정치 (NXT 장중)':'현물: LS KRX 전용 · NXT 통합 미검증',
  ...['KOSPI','KOSDAQ','FUTURES','CALL','PUT'].map(flow),'',
  '단기 방향: '+direction,
  '외국인 현물 '+num(foreignSpot)+'억 ('+(integrationVerified?'KRX+NXT':'KRX')+') · KOSPI200 선물 '+num(future)+'억',
  oiValid?'선물 근월물 '+oi.contract+' OI '+num(oi.openInterest)+'계약 (전일 대비 '+(oi.change>0?'+':'')+num(oi.change)+')':'선물 미결제약정(OI): 확인 불가',
  '※ 옵션 수급 및 OI만으로 신규 숏·숏커버 여부를 확정할 수 없음. ETF 제외.'
 ].join('\n');
}
const sectorMap=new Map(catalog.filter(x=>x?.sector&&/^\d{6}$/.test(x.symbol)).map(x=>[x.symbol,x.sector]));
export function sectorGroups(snapshot){
 assert(snapshot&&Array.isArray(snapshot.stocks),'SECTOR_SNAPSHOT_INVALID');
 const groups=new Map();
 for(const s of snapshot.stocks){
  if(!/^\d{6}$/.test(s.symbol)||!valid(s.changePct)||!valid(s.turnoverKRW)||/^(KODEX|TIGER|ACE|RISE|PLUS|SOL|HANARO|KOSEF)/i.test(s.name||''))continue;
  const sector=sectorMap.get(s.symbol);if(!sector)continue;
  if(!groups.has(sector))groups.set(sector,new Map());
  groups.get(sector).set(s.symbol,s);
 }
 return [...groups].map(([sector,map])=>{
  const stocks=[...map.values()],gainers=stocks.filter(s=>s.changePct>0);
  return {sector,stocks,gainers:gainers.length,avg:stocks.reduce((a,s)=>a+s.changePct,0)/stocks.length,turnover:stocks.reduce((a,s)=>a+s.turnoverKRW,0)};
 }).filter(x=>x.stocks.length>=2&&x.gainers>=2&&x.avg>0&&x.gainers/x.stocks.length>=0.6)
 .sort((a,b)=>b.avg-a.avg||b.gainers/b.stocks.length-a.gainers/a.stocks.length||b.turnover-a.turnover||a.sector.localeCompare(b.sector)).slice(0,5);
}
const extract=(text,key)=>{const match=text.match(new RegExp('<'+key+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+key+'>','i'));return match?match[1].replace(/<!\[CDATA\[|\]\]>/g,'').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').trim():'';};
const newsSource=/^(연합뉴스|뉴시스|뉴스핌|이데일리|한국경제|매일경제|서울경제|아시아경제|머니투데이|조선비즈|전자신문|파이낸셜뉴스)$/;
export function filterNews(xml,date){
 return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map(x=>{
  const x1=x[1],title=extract(x1,'title'),source=extract(x1,'source'),link=extract(x1,'link'),pubDate=extract(x1,'pubDate');
  return {title,source,link,pubDate};
 }).filter(x=>x.title.length>10&&newsSource.test(x.source)&&/^https:\/\//.test(x.link)&&Number.isFinite(Date.parse(x.pubDate))&&dateLocal(x.pubDate)===date).slice(0,4);
}
export function formatSector(date,snapshot,news){
 assert(snapshot?.date===date&&dateLocal(snapshot.asOf)===date&&slotMinutes(kst(new Date(snapshot.asOf)).time)>=minutes(marketSession(date).close),'SECTOR_NOT_CLOSED');
 assert(snapshot.stocks?.length>=10,'SECTOR_STOCKS_MISSING');
 assert(news.length>0,'SECTOR_NEWS_MISSING');
 const groups=snapshot.catalog?expandedLeaders(snapshot):sectorGroups(snapshot);
 const {text,evidence}=compactSectorReport(date,groups,news);
 const report=snapshot.catalog?text.replace('LS 거래대금 상위 표본','LS 등록 구성 종목 · 완전 확인된 테마만'):text;
 console.log('SECTOR_CATALYST_SOURCES '+JSON.stringify(evidence));
 assert(report.length<=3800,'SECTOR_REPORT_TOO_LONG');
 return report;
}
async function readPayload(env,kind,date,fetcher=fetch,verifiedNews=null,now=new Date()){
 if(kind==='close'){
  const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('details:'+date).first();
  assert(r?.payload,'CLOSE_STORED_DATA_MISSING');
  const venue=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('investor-flow-venue:'+date).first();
  return formatClose(date,JSON.parse(r.payload),venue?.payload?JSON.parse(venue.payload):null);
 }
 const r=await env.DB.prepare('SELECT payload FROM snapshots WHERE date=?').bind(date).first();
 assert(r?.payload,'SECTOR_STORED_DATA_MISSING');
 const snapshot=JSON.parse(r.payload);
 const expanded=await readExpandedSectorClose(env,date);
 // Require the expanded close for the new production reports; legacy fixture dates keep prior behavior.
 if(date>='2026-12-03'&&(!expanded||!['verified','partial'].includes(expanded.status)))throw Error('EXPANDED_CLOSE_NOT_READY');
 const selected=expanded&&['verified','partial'].includes(expanded.status)?expanded:snapshot;
 let news=verifiedNews||[];
 if(!verifiedNews){
  try{news=await readSectorNews(env,date,now);}catch{}
  const groups=selected.catalog?expandedLeaders(selected):sectorGroups(selected);
  const queries=groups.flatMap(g=>[g.sector+' 강세',...g.stocks.slice().sort((a,b)=>b.changePct-a.changePct).slice(0,2).map(s=>s.name+' 상승 이유')]);
  try{news=[...news,...await fetchNaverBriefingNews(date,queries.length?queries:['코스피 마감'],{env,request:fetcher,maxQueries:15,maxArticles:500})];}catch{}
 }
 return formatSector(date,selected,news);
}
async function transmit(env,message,fetcher=fetch){
 assert(env.TELEGRAM_BOT_TOKEN&&env.TELEGRAM_CHAT_ID,'TELEGRAM_SECRETS_MISSING');
 assert(message.length<=4000,'MESSAGE_TOO_LONG');
 const r=await fetcher('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/sendMessage',{
  method:'POST',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json'},
  body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text:message})
 });
 assert(r.ok,'TELEGRAM_HTTP_'+r.status);
 const data=await r.json();assert(data.ok===true&&Number.isInteger(data.result?.message_id),'TELEGRAM_API_NOT_ACCEPTED');
 return data.result.message_id;
}
async function write(env,id,obj){await env.DB.prepare('UPDATE state SET payload=? WHERE id=?').bind(JSON.stringify(obj),id).run();}
async function attempt(env,kind,date,now,dependencies={}){
 const id='telegram:v3:'+date+':'+kind,timestamp=now.getTime(),leaseUntil=timestamp+180000;
 await env.DB.prepare("INSERT OR IGNORE INTO state(id,payload) VALUES(?,?)").bind(id,JSON.stringify({status:'pending',attempts:0})).run();
 const claim=await env.DB.prepare("UPDATE state SET payload=json_set(payload,'$.leaseUntil',?,'$.status','sending') WHERE id=? AND json_extract(payload,'$.status')!='sent' AND COALESCE(json_extract(payload,'$.leaseUntil'),0)<? RETURNING payload").bind(leaseUntil,id,timestamp).first();
 if(!claim)return {kind,status:'already-sent-or-in-progress'};
 const attempts=Number(JSON.parse(claim.payload).attempts||0)+1;
 try{
  const message=await readPayload(env,kind,date,dependencies.fetcher,dependencies.sectorNews,now);
  const messageId=await transmit(env,message,dependencies.fetcher);
  await write(env,id,{status:'sent',attempts,at:new Date(timestamp).toISOString(),messageId});
  console.log('TELEGRAM_SENT',date,kind,messageId);
  return {kind,status:'sent'};
 }catch(error){
  const reason=sanitize(error);
  await write(env,id,{status:'failed',attempts,at:new Date(timestamp).toISOString(),error:reason});
  console.log('TELEGRAM_FAILED',date,kind,reason);
  return {kind,status:'failed',error:reason};
 }
}
export async function deliverScheduled(event,env,now=new Date(),dependencies={}){
 if(!allowedDelivery(event,now))return {status:'outside-window'};
 const k=kst(now),results=[];
 for(const kind of ['close','sector'])results.push(await attempt(env,kind,k.date,now,dependencies));
 if(slotMinutes(k.time)>=1170&&results.some(r=>r.status==='failed')){
  try{await transmit(env,'🚨 '+k.date+' 브리핑 최종 발송 실패: '+results.filter(r=>r.status==='failed').map(r=>r.kind==='close'?'장 마감·수급':'강세·이슈 섹터').join(', ')+'. Cloudflare D1 발송기록 확인.',dependencies.fetcher);}
  catch(error){console.log('TELEGRAM_FAILURE_ALERT_UNAVAILABLE',sanitize(error));}
 }
 return {date:k.date,results};
}

// Owner-requested same-day recovery uses the same D1 id/lease as the cron.
// It cannot re-send a successful briefing or affect the market-close briefing.
export async function recoverSectorDelivery(env,date,now=new Date(),dependencies={}){
 const k=kst(now);
 assert(date===k.date&&!['Sat','Sun'].includes(k.weekday)&&slotMinutes(k.time)>=minutes(marketSession(k.date).briefingAt),'SECTOR_RECOVERY_DATE_OR_TIME_INVALID');
 const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('telegram:v3:'+date+':sector').first();
 const previous=row?.payload?JSON.parse(row.payload):null;
 if(previous?.status==='sent')return {kind:'sector',status:'already-sent'};
 assert(previous?.status==='failed','SECTOR_RECOVERY_REQUIRES_FAILED_RECORD');
 return attempt(env,'sector',date,now,dependencies);
}

