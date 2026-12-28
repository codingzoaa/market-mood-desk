import {storeKrNews} from './kr-live.mjs';
import {verifyAny,signingKeys} from './signing-keys.mjs';
import {publicDayObservation,NARRATIVE_RULES} from '../shared/day-narrative.mjs';
import {recordDataHealth} from './data-health.mjs';
import {CONFIDENCES,REGIONS} from '../shared/calendar-model.mjs';
import {briefingObservation,halfHourlyBriefingChanges,briefingDay,safeLink} from '../shared/market-briefing.mjs';
const PREFIX='market-briefing:v1:',encoder=new TextEncoder();
const read=async(env,key)=>{const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(key).first();return row?JSON.parse(row.payload):null;};
const save=(env,key,value)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload WHERE COALESCE(json_extract(state.payload,\'$.updatedAt\'),\'\')<json_extract(excluded.payload,\'$.updatedAt\')').bind(key,JSON.stringify(value)).run();
const key=s=>crypto.subtle.importKey('raw',encoder.encode(s),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
const bytes=(time,nonce,body)=>encoder.encode('market-note/market-briefing/v1|'+time+'|'+nonce+'|'+body);
export async function briefingSignature(secret,time,nonce,body){return [...new Uint8Array(await crypto.subtle.sign('HMAC',await key(secret),bytes(time,nonce,body)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
/** 거래소 공모 일정(KIND)에서 상장일이 date 기준 14일 안(당일 포함)인 종목 이름. */
export function listedWithin(events,date,days=14){const from=dayBefore(date,days),out=new Set();for(const e of events||[]){const d=e?.category==='공모'&&e.ipo?.listingDate;if(typeof d==='string'&&d>=from&&d<=date){const n=String(e.ipo.name||String(e.title||'').split(' · ')[0]).trim();if(n)out.add(n);}}return out;}
export async function recentListings(env,date){const row=await read(env,PREFIX+'news:'+date);const ev=row?.events?.length?row.events:(await carriedEvents(env,date))?.events;return listedWithin(ev,date);}
export async function persistBriefingObservation(env,snapshot){
 const fresh=await recentListings(env,snapshot?.date).catch(()=>new Set());if(fresh.size)snapshot={...snapshot,newListed:[...fresh]};
 const observation=briefingObservation(snapshot);if(!observation||briefingDay(observation.asOf)!==snapshot.date)return;
 const id=PREFIX+'observation:'+snapshot.date,old=await read(env,id);if(old&&Date.parse(old.current.asOf)>=Date.parse(observation.asOf))return;
 const current=observation,previous=old?.current||null;
 const history=[...new Map([...(old?.history||[]),old?.previous,previous,current].filter(p=>p?.date===current.date&&Number.isFinite(Date.parse(p.asOf))&&Date.parse(p.asOf)<=Date.parse(current.asOf)).map(p=>[p.asOf,p])).values()].sort((a,b)=>Date.parse(a.asOf)-Date.parse(b.asOf)).slice(-NARRATIVE_RULES.maxObservations);
 await save(env,id,{updatedAt:current.asOf,current,previous,history,comparisonMinutes:30,changes:halfHourlyBriefingChanges(history,current)});
}
const dayBefore=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')-n*86400000).toISOString().slice(0,10);
/* 주말·수집 누락으로 그날 일정이 없으면 최근 7일 안의 직전 저장분을 그대로 넘깁니다(일정은 앞뒤 몇 달 치를 통째로 받습니다). */
export async function carriedEvents(env,date,maxDays=7){for(let i=1;i<=maxDays;i++){const d=dayBefore(date,i),row=await read(env,PREFIX+'news:'+d);if(row?.events?.length)return {date:d,events:row.events,eventsUpdatedAt:row.eventsUpdatedAt||row.updatedAt||null};}return null;}
export async function readMarketBriefing(env,date,includeHistory=false){
 const [news,observation]=await Promise.all([read(env,PREFIX+'news:'+date),read(env,PREFIX+'observation:'+date)]);
 const carry=news?.events?.length?null:await carriedEvents(env,date);
 return {eventsDate:carry?carry.date:news?.events?.length?date:null,eventsCarried:!!carry,schemaVersion:1,highlightCapacity:3000,closingHighlightVersion:1,date,news:news?.news||[],stockHighlights:news?.stockHighlights||[],stockHighlightsUpdatedAt:news?.stockHighlightsUpdatedAt||null,newsUpdatedAt:news?.newsUpdatedAt||null,events:carry?carry.events:news?.events||[],eventsUpdatedAt:carry?carry.eventsUpdatedAt:news?.eventsUpdatedAt||null,sourceStatus:news?.sourceStatus||{news:'waiting',events:'waiting'},observation:observation?.current||null,...(includeHistory?{observations:[...new Map([...(observation?.history||[]),observation?.current].map(publicDayObservation).filter(p=>p?.date===date).map(p=>[p.asOf,p])).values()].sort((a,b)=>Date.parse(a.asOf)-Date.parse(b.asOf)).slice(-NARRATIVE_RULES.maxObservations)}:{}),observationRetention:'same-day-max-192',comparisonMinutes:30,changes:halfHourlyBriefingChanges(observation?.history||[],observation?.current)};
}
export async function handleMarketBriefing(request,env,now=new Date()){
 const reply=(d,status=200)=>Response.json(d,{status,headers:{'Cache-Control':'no-store'}});
 if(request.method!=='POST'||request.headers.has('Origin'))return reply({error:'METHOD_NOT_ALLOWED'},403);
 const time=request.headers.get('X-Market-Time'),nonce=request.headers.get('X-Market-Nonce'),signature=request.headers.get('X-Market-Signature'),body=await request.text();
 if(body.length>1500000)return reply({error:'BODY_TOO_LARGE'},413);
 if(!signingKeys(env).length||!/^\d{13}$/.test(time||'')||Math.abs(+now-Number(time))>300000||!/^[-a-f0-9]{36}$/.test(nonce||'')||!/^[a-f0-9]{64}$/.test(signature||''))return reply({error:'AUTH_REQUIRED'},401);
 if(!await verifyAny(env,k=>key(String(k).trim()),Uint8Array.from(signature.match(/../g).map(x=>parseInt(x,16))),bytes(time,nonce,body)))return reply({error:'AUTH_REQUIRED'},401);
 let data;try{data=JSON.parse(body);}catch{return reply({error:'INPUT'},400);}
 const today=briefingDay(now),at=Date.parse(data.retrievedAt);
 if(data.schemaVersion!==1||data.date!==today||!Number.isFinite(at)||at>+now+120000||+now-at>1800000||!Array.isArray(data.news)||data.news.length>80||!Array.isArray(data.events)||data.events.length>300)return reply({error:'INPUT'},400);
 if(data.news.some(n=>!n||typeof n.headline!=='string'||n.headline.length>240||!safeLink(n.link)||!Number.isFinite(Date.parse(n.published))||Date.parse(n.published)>at+60000||at-Date.parse(n.published)>4*86400000||typeof n.source!=='string'||n.source.length>80)||data.events.some(e=>!e||typeof e.title!=='string'||e.title.length>150||!safeLink(e.sourceUrl)||!Number.isFinite(Date.parse(e.at))))return reply({error:'INPUT'},400);
 if(data.stockHighlights!==undefined&&(!Array.isArray(data.stockHighlights)||data.stockHighlights.length>3000||data.stockHighlights.some(x=>!x||!/^[0-9A-Z]{6}$/.test(x.symbol)||x.date!==today||!Number.isFinite(x.price)||x.price<=0||!['isLimitUp','is52WeekHigh','isAllTimeHigh'].every(k=>typeof x[k]==='boolean')||!safeLink(x.sourceUrl)||['isClosing52WeekHigh','isClosingAllTimeHigh','closingVerified'].some(k=>x[k]!==undefined&&typeof x[k]!=='boolean'))))return reply({error:'HIGHLIGHT_INPUT'},400);
 if(data.events.some(e=>(e.companies!==undefined&&(!Array.isArray(e.companies)||e.companies.length>3000||e.companies.some(c=>!c||!/^[0-9A-Z]{6}$/.test(c.symbol)||typeof c.name!=='string'||c.name.length>80||(c.marketCapKRW!==null&&(!Number.isFinite(c.marketCapKRW)||c.marketCapKRW<0||c.marketCapKRW>1e17)))))||(e.ipo!==undefined&&(!e.ipo||typeof e.ipo.name!=='string'||e.ipo.name.length>80||['priceLow','priceHigh','finalPrice','floatRatio'].some(k=>e.ipo[k]!==null&&(!Number.isFinite(e.ipo[k])||e.ipo[k]<0))||(e.ipo.floatRatio!==null&&e.ipo.floatRatio>100)))))return reply({error:'EVENT_DETAIL_INPUT'},400);
 if(data.articles!==undefined&&(!Array.isArray(data.articles)||data.articles.length>200||data.articles.some(n=>!n||typeof n.headline!=='string'||n.headline.length>240||!safeLink(n.link)||!Number.isFinite(Date.parse(n.published))||typeof n.source!=='string'||n.source.length>80||(n.description!==undefined&&(typeof n.description!=='string'||n.description.length>400)))))return reply({error:'ARTICLE_INPUT'},400);
 const lease=await env.DB.prepare('INSERT OR IGNORE INTO state(id,payload) VALUES(?,?)').bind(PREFIX+'nonce:'+nonce,JSON.stringify({at:now.toISOString()})).run();if(!lease.meta?.changes)return reply({error:'REPLAY'},409);
 const id=PREFIX+'news:'+today,old=await read(env,id);if(old&&Date.parse(old.updatedAt)>=at)return reply({status:'already-newer'});
 if(data.kind==='stock-highlights'){
  if(!Array.isArray(data.stockHighlights)||!data.stockHighlights.length)return reply({error:'HIGHLIGHTS_EMPTY'},400);
  await save(env,id,{...(old||{}),updatedAt:data.retrievedAt,stockHighlights:data.stockHighlights,stockHighlightsUpdatedAt:data.retrievedAt});
  return reply({date:today,status:'stored',highlights:data.stockHighlights.length,telegramSent:false});
 }
 const newsOk=data.sourceStatus?.news==='ready',eventsOk=data.sourceStatus?.events==='ready';
 const news=newsOk?data.news.map(n=>({headline:n.headline,published:n.published,link:safeLink(n.link),source:n.source,provider:'네이버 뉴스'})):old?.news||[];
 const events=eventsOk?data.events.map(e=>({id:String(e.id||e.title).slice(0,200),title:e.title,at:e.at,dateOnly:e.dateOnly===true,category:String(e.category||'일정').slice(0,30),sectors:String(e.sectors||'시장 전체').slice(0,80),importance:['높음','보통'].includes(e.importance)?e.importance:'보통',source:String(e.source||'공식 일정').slice(0,80),sourceUrl:safeLink(e.sourceUrl),...(REGIONS.includes(e.region)?{region:e.region}:{}),...(CONFIDENCES.includes(e.confidence)?{confidence:e.confidence}:{}),...(typeof e.verifiedAt==='string'&&Number.isFinite(Date.parse(e.verifiedAt))?{verifiedAt:new Date(e.verifiedAt).toISOString()}:{}),...(Array.isArray(e.companies)?{companies:e.companies,marketCapAsOf:typeof e.marketCapAsOf==='string'?e.marketCapAsOf:null}:{}),...(e.ipo?{ipo:e.ipo}:{}),...(e.profile&&typeof e.profile.ko==='string'?{profile:{ko:e.profile.ko.slice(0,80),sector:typeof e.profile.sector==='string'?e.profile.sector.slice(0,60):null,industry:typeof e.profile.industry==='string'?e.profile.industry.slice(0,80):null}}:{}),...(Array.isArray(e.metrics)?{metrics:e.metrics.slice(0,10)}:{}),...(Array.isArray(e.relatedStocks)?{relatedStocks:e.relatedStocks.filter(s=>s&&/^[0-9A-Z]{6}$/.test(s.symbol)&&typeof s.name==='string'&&typeof s.reason==='string'&&safeLink(s.sourceUrl)).slice(0,12)}:{})})):old?.events||[];
 const value={updatedAt:data.retrievedAt,newsUpdatedAt:newsOk?data.retrievedAt:old?.newsUpdatedAt||null,eventsUpdatedAt:eventsOk?data.retrievedAt:old?.eventsUpdatedAt||null,news,events,stockHighlightsUpdatedAt:Array.isArray(data.stockHighlights)&&data.stockHighlights.length?data.retrievedAt:old?.stockHighlightsUpdatedAt||null,stockHighlights:Array.isArray(data.stockHighlights)&&data.stockHighlights.length?data.stockHighlights:old?.stockHighlights||[],sourceStatus:{news:newsOk?'ready':'delayed',events:eventsOk?'ready':'delayed'}};
 if(newsOk&&data.articles?.length)await storeKrNews(env,data.articles.map(n=>({...n,link:safeLink(n.link)})),now).catch(()=>null);// 국내 속보 브리핑 재료. 실패해도 기존 저장은 그대로 합니다.
 await save(env,id,value);await recordDataHealth(env,'briefing',newsOk?'success':'failure','SOURCE_UNAVAILABLE');await recordDataHealth(env,'events',eventsOk?'success':'failure','SOURCE_UNAVAILABLE');return reply({date:today,status:'stored',news:news.length,events:events.length,telegramSent:false});
}


