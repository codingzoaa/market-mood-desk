import fs from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {calendarSignature} from '../worker/calendar-events.mjs';
import {addDays,cleanEvent,zoneDay} from '../shared/calendar-model.mjs';
import * as parse from './calendar-sources.mjs';

// 산업 행사·정부 정책 수집. 기존 시장 브리핑 수집과 완전히 따로 돌며, 한 출처가 실패해도 나머지는 저장합니다.
// 사용: node scripts/collect-calendar-events.mjs [--dry-run] [--force] [--only=ces,gtc]
const API='https://market-note-ls-api.kby0991.workers.dev',HOUR=3600000,UA='MarketNote official calendar collector';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
/** 허용 도메인·크기·시간 제한, 429 백오프(한 번), 같은 출처 요청 간격을 지키는 fetch. */
export function politeFetch(source,{fetchImpl=fetch,gap=1500,sleep=wait,max=3_000_000}={}){
 let last=0;
 return async(url,type='text')=>{let retried=false;
  if(!source.hosts.includes(new URL(url).hostname))throw Error('HOST_NOT_ALLOWED');
  for(let attempt=0;;attempt++){
   const pause=last+gap-Date.now();if(last&&pause>0)await sleep(pause);last=Date.now();
   let r;try{r=await fetchImpl(url,{redirect:'follow',signal:AbortSignal.timeout(25000),headers:{'User-Agent':UA,Accept:type==='json'?'application/json':'text/html,application/xhtml+xml','Accept-Language':'en,ko;q=0.8'}});}catch{if(!retried){retried=true;await sleep(3000);continue;}throw Error('NETWORK');}
   if(r.url&&!source.hosts.includes(new URL(r.url).hostname))throw Error('REDIRECT_HOST');
   if(r.status===429&&attempt<1){await sleep(Math.min(60,Math.max(5,Number(r.headers.get('retry-after'))||20))*1000);continue;}
   if(!r.ok)throw Error('HTTP_'+r.status);if(Number(r.headers.get('content-length')||0)>max)throw Error('TOO_LARGE');
   const text=await r.text();if(text.length>max)throw Error('TOO_LARGE');if(text.length<40)throw Error('EMPTY');
   if(type!=='json')return text;try{return JSON.parse(text);}catch{throw Error('NOT_JSON');}
  }
 };
}
/** 여러 쪽 가운데 하나라도 성공하면 그만큼 저장하되, 실패한 쪽이 있으면 오류 코드를 함께 남깁니다. */
async function pages(jobs){const events=[],errors=[];for(const job of jobs){try{events.push(...await job());}catch(e){errors.push(e.message);}}if(!events.length)throw Error(errors[0]||'EMPTY');return {events,partial:errors[0]||null};}
async function releases(s,get,parseList){
 const list=[];for(let page=1;page<=3;page++){try{list.push(...parseList(await get(s.urls.list+'?pageIndex='+page),s));}catch(e){if(page===1)throw e;}}
 const picked=[...new Map(list.filter(parse.koreaRelevant).map(r=>[r.id,r])).values()].slice(0,25),events=[];let failed=0;
 for(const item of picked){try{events.push(...parse.parseKoreaRelease(await get(item.url),item,s));}catch{failed++;}}
 if(picked.length&&failed===picked.length)throw Error('DETAIL_UNAVAILABLE');return {events,emptyOk:true,partial:failed?'DETAIL_PARTIAL':null};
}
export const COLLECTORS={
 ces:(s,get)=>pages([async()=>parse.parseCesDates(await get(s.urls.dates),s),async()=>parse.parseCesKeynotes(await get(s.urls.keynotes),s)]),
 gtc:(s,get)=>pages([async()=>parse.parseGtcEvents(await get(s.urls.events),s),async()=>parse.parseGtcKeynote(await get(s.urls.main),s)]),
 mwc:async(s,get)=>({events:parse.parseMwc(await get(s.urls.main),s)}),
 asco:async(s,get)=>{let error;for(const url of [s.urls.dates,s.urls.main]){try{return {events:parse.parseAsco(await get(url),s,url)};}catch(e){error??=e;}}throw error;},
 'federal-register':async(s,get,{today})=>{const events=new Map();for(const term of ['tariff','"export controls"','"duties"'])for(const e of parse.parseFederalRegister(await get(parse.federalRegisterUrl(s.urls.api,term,today),'json'),s,today))events.set(e.sourceKey,e);return {events:[...events.values()],emptyOk:true};},
 'korea-press':(s,get)=>releases(s,get,parse.parseKoreaList),
 motir:(s,get)=>releases(s,get,parse.parseMotirList)
};
/** 산업 공식 일정은 하루 1회(7일 안 행사는 3시간마다), 정책은 1시간마다. 시작 시각이 조금 밀려도 건너뛰지 않게 여유를 둡니다. */
export function due(source,status,events,now){
 const last=Date.parse(status?.lastSuccessAt||''),age=Number.isFinite(last)?+now-last:Infinity;if(source.group==='policy')return age>=50*60000;
 const today=zoneDay(now),soon=events.some(e=>e.sourceId===source.id&&(e.toDay||e.localDate)>=today&&(e.fromDay||e.localDate)<=addDays(today,7));
 return age>=(soon?2.8:23)*HOUR;
}
export async function collect({now=new Date(),fetchImpl=fetch,config,stored={events:[],sources:[]},news=[],force=false,only=null,sleep=wait}={}){
 const today=zoneDay(now),events=[],sources=[],log={};
 await Promise.all(config.sources.map(async s=>{
  if(only&&!only.includes(s.id))return;
  if(!s.enabled){sources.push({id:s.id,label:s.label,status:'unlinked',error:s.error||null});return;}
  if(!force&&!due(s,stored.sources.find(x=>x.id===s.id),stored.events,now)){log[s.id]='not-due';return;}
  try{const r=await COLLECTORS[s.id](s,politeFetch(s,{fetchImpl,sleep}),{today,now}),good=r.events.filter(e=>cleanEvent(e,today));
   if(!good.length&&!r.emptyOk)throw Error('NO_VALID_EVENTS');events.push(...good);sources.push({id:s.id,label:s.label,status:'ready',error:null});log[s.id]=good.length+(r.partial?' partial:'+r.partial:'');}
  catch(e){const error=/^[A-Z0-9_]{2,40}$/.test(e.message)?e.message:'PARSER_FAILED';sources.push({id:s.id,label:s.label,status:'delayed',error});log[s.id]='failed:'+error;}
 }));
 const press=!only||only.includes('news')?parse.newsEvents(news,stored.events):{events:[],candidates:[]};
 const newsGood=press.events.filter(e=>cleanEvent(e,today));if(!only)log.news=newsGood.length+' review:'+press.candidates.length;
 return {events:[...events,...newsGood],sources,candidates:press.candidates,log};
}
export async function upload(payload,{secret,fetchImpl=fetch,sleep=wait}){
 const {events,sources,candidates}=payload,results=[];
 for(let i=0;i===0||i<events.length;i+=100){
  const body=JSON.stringify({schemaVersion:1,events:events.slice(i,i+100),sources:i===0?sources:[],candidates:i===0?candidates:[]});
  for(let attempt=0;;attempt++){const time=String(Date.now()),nonce=crypto.randomUUID(),r=await fetchImpl(API+'/internal/calendar-events',{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),headers:{'Content-Type':'application/json','X-Market-Time':time,'X-Market-Nonce':nonce,'X-Market-Signature':await calendarSignature(secret,time,nonce,body)},body});
   if(r.ok){results.push(await r.json());break;}if(r.status!==503||attempt>=3)throw Error('CALENDAR_STORE_'+r.status);await sleep(5000);}
 }
 return results;
}
async function main(){
 const flag=n=>process.argv.includes('--'+n),only=process.argv.find(a=>a.startsWith('--only='))?.slice(7).split(',')||null,dry=flag('dry-run'),now=new Date();
 const config=JSON.parse(fs.readFileSync(new URL('../src/data/calendar-sources.json',import.meta.url),'utf8'));
 const read=async p=>{try{const r=await fetch(API+p,{signal:AbortSignal.timeout(15000)});return r.ok?await r.json():null;}catch{return null;}};
 const month=zoneDay(now).slice(0,7),next=addDays(month+'-28',7).slice(0,7),[a,b,brief]=await Promise.all([read('/api/calendar-events?month='+month),read('/api/calendar-events?month='+next),read('/api/market-briefing')]);
 const stored={events:[...(a?.events||[]),...(b?.events||[])],sources:a?.sources||[]};
 const payload=await collect({now,config,stored,news:brief?.news||[],force:flag('force')||dry,only});
 console.log('CALENDAR_SOURCES '+JSON.stringify(payload.log));
 if(dry){console.log(JSON.stringify({events:payload.events,candidates:payload.candidates,sources:payload.sources},null,1));return;}
 const secret=String(process.env.INTERNAL_SIGNING_KEY||process.env.TELEGRAM_BOT_TOKEN||'').trim();if(!secret)throw Error('CALENDAR_SIGNING_KEY_MISSING');
 console.log('CALENDAR_STORED '+JSON.stringify(await upload(payload,{secret})));
 const tried=payload.sources.filter(s=>s.status!=='unlinked');if(tried.length&&tried.every(s=>s.status==='delayed'))throw Error('ALL_CALENDAR_SOURCES_UNAVAILABLE');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
