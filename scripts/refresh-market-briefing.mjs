import {collectMacroValues} from './macro-values.mjs';
import {collectCalendarSpec} from './calendar-spec.mjs';
import {collectStockHighlights} from './stock-highlights.mjs';
import {collectBlsMonths,collectOfficialEvents,usEarnDates} from './event-sources.mjs';
import {briefingMeta} from '../shared/calendar-model.mjs';
import {mergeCalendarEvents} from '../shared/event-calendar.mjs';
import {selectMorningHeadlines} from '../shared/briefing-selection.mjs';
import fs from 'node:fs';
import {parseNaverNews,mergeSectorNews} from '../shared/naver-news.mjs';
import {briefingDay,parseBlsCalendar,marketNewsRelevant} from '../shared/market-briefing.mjs';
import {briefingSignature} from '../worker/market-briefing.mjs';
const now=new Date(),date=briefingDay(now),yesterday=briefingDay(+now-86400000),seed=JSON.parse(fs.readFileSync('src/data/market-events.json','utf8'));
const sourceStatus={news:'delayed',events:'delayed'},rows=[];let successful=0;
const id=String(process.env.NAVER_CLIENT_ID||'').trim(),secret=String(process.env.NAVER_CLIENT_SECRET||'').trim();
if(id&&secret){for(const query of ['뉴욕증시 마감','미국 증시 반도체 엔비디아','미국 연준 금리 국채','미국 주요 기업 실적','장전 공시','공급계약 공시','기업 실적 공시','특징주','수주 계약','증시 개장','국내증시']){try{const url=new URL('https://openapi.naver.com/v1/search/news.xml');url.searchParams.set('query',query);url.searchParams.set('display','100');url.searchParams.set('sort','date');const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{'X-Naver-Client-Id':id,'X-Naver-Client-Secret':secret}});if(!r.ok)continue;const xml=await r.text();for(let back=0;back<4;back++)rows.push(...parseNaverNews(xml,briefingDay(+now-back*86400000)));successful++;}catch{/* Preserve last verified feed; never log credentials or responses. */}}}
if(successful)sourceStatus.news='ready';
let events=[...seed.events];
try{const r=await fetch('https://www.bls.gov/schedule/news_release/bls.ics',{redirect:'error',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('BLS_HTTP');const parsed=parseBlsCalendar(await r.text());if(!parsed.length)throw Error('BLS_EMPTY');events=[...parsed,...events.filter(e=>!e.id.startsWith('bls-'))];sourceStatus.events='ready';}catch{/* Official verified seed events remain dated and expire from the interface. */}
const blsMonths=await collectBlsMonths({now});events=mergeCalendarEvents(blsMonths.events,events.filter(e=>!(e.source==='미국 BLS'&&blsMonths.status[e.at.slice(0,7)]==='ready')));console.log('BLS_MONTH_SOURCES '+JSON.stringify(blsMonths.status));
let prior;try{const r=await fetch('https://market-note-ls-api.kby0991.workers.dev/api/market-briefing?date='+date,{signal:AbortSignal.timeout(12000)});if(r.ok)prior=await r.json();}catch{}
const profiles=new Map((prior?.events||[]).filter(e=>e.id.startsWith('us-earn-')&&e.profile).map(e=>[e.id.split('-')[2],e.profile]));// First run without past US earnings: read back to the 1st of last month once, so results already announced stay on the calendar.
const pastUS=(prior?.events||[]).some(e=>e.id.startsWith('us-earn-')&&Date.parse(e.at)<+now-2*86400000),usFrom=pastUS?-1:-Math.ceil((+now-Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1))/86400000),usFresh=new Set(usEarnDates({now,from:usFrom}));
const prevQ=new Map((prior?.events||[]).filter(e=>e.id.startsWith('us-earn-')&&/전분기/.test(e.metrics?.[0]?.name||'')&&Number.isFinite(e.metrics[0].previous)).map(e=>[e.id,e.metrics[0].previous]));
const official=await collectOfficialEvents({now,profiles,usFrom,prevQ});const keepFallback=e=>!((e.id.startsWith('bok-')&&official.status.bok==='ready')||(e.id.startsWith('bea-')&&official.status.bea==='ready')||(e.id.startsWith('kind-ipo-')&&official.status.ipo==='ready')||(e.id.startsWith('kind-ir-')&&official.status.ir==='ready')||(e.id.startsWith('us-earn-')&&official.status.usEarnings==='ready'&&usFresh.has(e.id.split('-').at(-1).replace(/(\d{4})(\d{2})(\d{2})/,'$1-$2-$3'))));events=mergeCalendarEvents(official.events.filter(e=>['경제지표','실적'].includes(e.category)),events.filter(keepFallback).filter(e=>e.category!=='종목'&&(e.category!=='공모'||e.id.startsWith('kind-listing-'))));
const spec=await collectCalendarSpec({now});for(const e of spec.events){const cached=events.find(x=>x.id===e.id&&x.at===e.at);if(e.ipo&&cached?.ipo&&e.ipo.floatRatio==null&&Number.isFinite(cached.ipo.floatRatio)){for(const k of ['floatRatio','listedShares','floatShares','floatBasis'])if(cached.ipo[k]!==undefined)e.ipo[k]=cached.ipo[k];}}events=mergeCalendarEvents(spec.events,events.filter(e=>!(e.id.startsWith('wise-earnings-')&&spec.status['wise-'+e.at.slice(0,7).replace('-','')]==='ready')&&!(e.category==='공모'&&spec.status.ipo==='ready')));console.log('CALENDAR_SPEC '+JSON.stringify(spec.status));if(official.events.length)sourceStatus.events='ready';console.log('OFFICIAL_EVENT_SOURCES '+JSON.stringify(official.status));
const retrievedAt=new Date().toISOString(),news=mergeSectorNews(rows).filter(marketNewsRelevant).sort((a,b)=>Date.parse(b.published)-Date.parse(a.published));
// Preserve early headlines across refreshes so an afternoon update cannot erase the morning brief.
if(prior?.events)events=mergeCalendarEvents(events,prior.events.filter(e=>!(e.source==='미국 BLS'&&blsMonths.status[e.at.slice(0,7)]==='ready')&&e.category!=='종목'&&!(e.category==='공모'&&spec.status.ipo==='ready')&&!(e.id.startsWith('wise-earnings-')&&spec.status['wise-'+e.at.slice(0,7).replace('-','')]==='ready')&&keepFallback(e)&&!spec.events.some(n=>n.id===e.id)&&!official.events.some(n=>n.id===e.id)));
events=events.filter(e=>!e.id.startsWith('kind-ir-'));
events=events.map(e=>e.metrics?e:{...e,...(prior?.events?.find(p=>p.id===e.id)?.metrics?{metrics:prior.events.find(p=>p.id===e.id).metrics}:{})});
const macroValues=await collectMacroValues(events,{now:new Date()});events=macroValues.events;console.log('MACRO_VALUES '+macroValues.status);
// 지역·신뢰도와 '이번에 실제로 확인한 시각'. 직전 저장분에서 넘어온 일정은 예전 확인 시각을 그대로 둡니다.
const freshIds=new Set([...blsMonths.events,...official.events,...spec.events].map(e=>e.id)),checkedAt=new Date().toISOString();
events=events.map(e=>{const {region,confidence}=briefingMeta(e),verifiedAt=freshIds.has(e.id)?checkedAt:prior?.events?.find(p=>p.id===e.id)?.verifiedAt;return {...e,region,confidence,...(verifiedAt?{verifiedAt}:{})};});
const morning=selectMorningHeadlines([...news,...(prior?.news||[])],date);
const morningLinks=new Set(morning.map(n=>n.link));
const merged=[...morning,...news.filter(n=>!morningLinks.has(n.link))].slice(0,80);if(sourceStatus.events!=='ready'&&events.some(e=>Date.parse(e.at)>=+now))sourceStatus.events='ready';
const stockHighlights=await collectStockHighlights(date);
// 국내 속보 브리핑용: 최근 24시간 기사를 소개문과 함께 보냅니다.
const articles=news.filter(n=>+now-Date.parse(n.published)<24*3600000).slice(0,200).map(n=>({headline:n.headline,published:n.published,link:n.link,source:n.source,description:String(n.description||'').slice(0,400)}));
const body=JSON.stringify({schemaVersion:1,articles,date,retrievedAt:new Date().toISOString(),stockHighlights,news:merged,events:events.filter(e=>Date.parse(e.at)>=Date.parse(new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1)).toISOString())&&Date.parse(e.at)<=+now+60*86400000).slice(0,300),sourceStatus});
const token=String((process.env.INTERNAL_SIGNING_KEY||process.env.TELEGRAM_BOT_TOKEN)||'').trim();if(!token)throw Error('BRIEFING_SIGNING_KEY_MISSING');let stored=false;
for(let attempt=0;attempt<18;attempt++){const time=String(Date.now()),nonce=crypto.randomUUID(),signature=await briefingSignature(token,time,nonce,body);const r=await fetch('https://market-note-ls-api.kby0991.workers.dev/internal/market-briefing',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json','X-Market-Time':time,'X-Market-Nonce':nonce,'X-Market-Signature':signature},body});if(r.ok){console.log('MARKET_BRIEFING_STORED '+JSON.stringify(await r.json()));stored=true;break;}if(![404,405,503].includes(r.status))throw Error('BRIEFING_STORE_'+r.status);await new Promise(r=>setTimeout(r,5000));}
if(!stored)throw Error('BRIEFING_NOT_DEPLOYED');
const check=await fetch('https://market-note-ls-api.kby0991.workers.dev/api/market-briefing?date='+date,{signal:AbortSignal.timeout(15000)});const verified=await check.json();if(!check.ok||verified.date!==date||verified.schemaVersion!==1)throw Error('BRIEFING_READBACK');console.log('MARKET_BRIEFING_VERIFIED '+JSON.stringify({date,news:verified.news.length,events:verified.events.length,sourceStatus,telegramSent:false}));
if(!successful)throw Error('NAVER_NEWS_UNAVAILABLE_LAST_VERIFIED_RETAINED');
