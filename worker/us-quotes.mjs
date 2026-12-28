import {verifyAny,signingKeys} from './signing-keys.mjs';
import {normalizeGlobalChart} from '../shared/market-indicator-quotes.mjs';
import {koProfile} from '../shared/us-profile.mjs';
import {fetchEtfClose,okEtfClose,mergeEtfClose} from './etf-close.mjs';
import {fetchUSClose,okUSClose,mergeUSClose} from './us-close.mjs';
import {fetchUSHighs,okUSHighs,mergeUSHighs,HIGH_CAP} from './us-highs.mjs';
// Extra Yahoo quotes for the Pulse US view: kept apart from the verified 16-row
// market-indicators feed so existing dashboards and its completeness rules stay unchanged.
export const usQuoteSources=[
 ['NVDA','엔비디아','bigtech'],['AAPL','애플','bigtech'],['MSFT','마이크로소프트','bigtech'],['GOOGL','알파벳','bigtech'],['AMZN','아마존','bigtech'],['META','메타','bigtech'],['TSLA','테슬라','bigtech'],
 ['XLK','기술','sector'],['XLC','커뮤니케이션','sector'],['XLY','임의소비재','sector'],['XLF','금융','sector'],['XLV','헬스케어','sector'],['XLI','산업재','sector'],['XLE','에너지','sector'],['XLP','필수소비재','sector'],['XLU','유틸리티','sector'],['XLB','소재','sector'],['XLRE','부동산','sector'],
 ['^VIX','VIX','volatility'],
 ['^RUT','러셀 2000','global'],['^GDAXI','독일 DAX','global'],['^FTSE','영국 FTSE 100','global'],['^STOXX50E','유로 스톡스 50','global'],
 ['DX-Y.NYB','달러인덱스','global'],['JPY=X','달러/엔','global'],['NG=F','천연가스','global'],['SI=F','은','global'],['HG=F','구리','global'],['ETH-USD','이더리움','global']
].map(([symbol,name,group])=>({id:symbol,symbol,name,group,sourceUrl:'https://finance.yahoo.com/quote/'+encodeURIComponent(symbol)+'/'}));
export const dailySources=[{id:'usdKrw',symbol:'KRW=X'},{id:'vix',symbol:'^VIX'},{id:'ktbEtf',symbol:'114260.KS'},...['XLK','XLC','XLY','XLF','XLV','XLI','XLE','XLP','XLU','XLB','XLRE'].map(x=>({id:x,symbol:x,range:'1y'}))];// sector ETFs: one year, enough for the 200-day average// ktbEtf: KODEX 국고채3년, for the Pulse stock-vs-bond component
const KEY='us-quotes:v1:last';
const read=async env=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(KEY).first();return r?JSON.parse(r.payload):null;};
const day=now=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(now);
export function normalizeDaily(body,source){const q=body?.chart?.result?.[0];if(body?.chart?.error||q?.meta?.symbol!==source.symbol)throw Error('QUOTE_IDENTITY');const c=q.indicators?.quote?.[0]?.close||[],out=new Map();
 for(let i=0;i<(q.timestamp||[]).length;i++){const v=c[i],t=q.timestamp[i]*1000;if(Number.isFinite(v)&&v>0&&Number.isFinite(t))out.set(new Date(t).toISOString().slice(0,10),{date:new Date(t).toISOString().slice(0,10),close:Math.round(v*1e4)/1e4});}
 const rows=[...out.values()].sort((a,b)=>a.date.localeCompare(b.date));if(rows.length<120)throw Error('DAILY_SHORT');return rows;}
async function batch(list,fn){const ok=[],errors=[];let limited=false;for(let i=0;i<list.length;i+=3){const r=await Promise.allSettled(list.slice(i,i+3).map(async s=>{if(limited)throw Error('RATE_LIMIT');return await fn(s);}));r.forEach((x,k)=>{if(x.status==='fulfilled')ok.push(x.value);else{if(x.reason?.message==='RATE_LIMIT')limited=true;errors.push({id:list[i+k].id,error:/^(HTTP_\d+|RATE_LIMIT|QUOTE_[A-Z_]+|DAILY_SHORT)$/.test(x.reason?.message||'')?x.reason.message:'SOURCE_UNAVAILABLE'});}});}return {ok,errors};}
const get1=(fetch,host,symbol,q)=>fetch('https://'+host+'/v8/finance/chart/'+encodeURIComponent(symbol)+q,{redirect:'error',signal:AbortSignal.timeout(18000)}).then(async r=>{if(r.status===429)throw Error('RATE_LIMIT');if(!r.ok)throw Error('HTTP_'+r.status);return r.json();});
// query2 serves the same chart API; it is tried once when query1 refuses or rate-limits.
const get=(fetch,symbol,q)=>get1(fetch,'query1.finance.yahoo.com',symbol,q).catch(e=>/^(RATE_LIMIT|HTTP_\d+)$/.test(e?.message||'')?get1(fetch,'query2.finance.yahoo.com',symbol,q):Promise.reject(e));
/** VIX chart meta sometimes reports the new session base as the previous close (change 0); the daily close series is the reference then. */
/** Nasdaq screener (caps of $10B+): top 10 by % change and by dollar value among caps of at least minCap. */
export const MOVERS_URL='https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=5000&download=true&marketcap=mega%7Clarge';
const num=v=>{const n=Number(String(v??'').replace(/[$,%\s]/g,''));return Number.isFinite(n)?n:NaN;};
const SUFFIX=/,?\s+(Inc\.?|Corporation|Corp\.?|Company|Co\.?|Ltd\.?|plc|N\.V\.|S\.A\.|Holdings?|Group|Incorporated|Limited|AG|SE)$/i;
export const shortName=n=>String(n||'').replace(/\s+(Common Stock|Ordinary Shares|American Depositary Shares|Class [A-C]( Common Stock| Ordinary Shares| Capital Stock)?|Capital Stock|Common Shares|Sponsored ADR).*$/i,'').replace(SUFFIX,'').replace(SUFFIX,'').replace(/\s*\(The\)$/i,'').trim().slice(0,40);
export function parseMovers(body,{minCap=30e9,max=10}={}){const rows=body?.data?.rows||body?.data?.table?.rows;if(!Array.isArray(rows)||rows.length<200)throw Error('MOVERS_SHAPE');
 const L=rows.map(r=>({symbol:String(r.symbol||'').trim().toUpperCase(),name:shortName(r.name),price:num(r.lastsale),pct:num(r.pctchange),volume:num(r.volume),cap:num(r.marketCap),p:koProfile({sector:r.sector,industry:r.industry})})).filter(r=>/^[A-Z][A-Z.\/-]{0,7}$/.test(r.symbol)&&r.cap>=minCap&&r.price>0&&r.volume>0&&Number.isFinite(r.pct)).map(r=>({symbol:r.symbol,name:r.name,price:r.price,changePct:Math.round(r.pct*1000)/1000,value:Math.round(r.price*r.volume),cap:r.cap,ko:r.p?.ko||null}));
 if(L.length<50)throw Error('MOVERS_SHORT');const top=k=>[...L].sort((a,b)=>b[k]-a[k]).slice(0,max);return {count:L.length,gainers:top('changePct'),value:top('value'),all:L};}
/** Regular-session path (09:30-16:00 ET, 5-minute slots 0-78) as % change from the previous close, from the same chart response. */
export function sectorIntra(series,previousClose,quoteDate){if(!Array.isArray(series)||!(previousClose>0))return null;const out=new Map();
 for(const p of series){if(!Number.isFinite(p?.at)||!(p.value>0))continue;const e=etParts(new Date(p.at));if(quoteDate&&e.date!==quoteDate)continue;const k=Math.floor((e.t-570)/5);if(k<0||k>78)continue;out.set(k,Math.round((p.value/previousClose-1)*1e4)/100);}
 const v=[...out.entries()].sort((a,b)=>a[0]-b[0]);return v.length>=2?v:null;}
const etParts=now=>{const f=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));return {date:f.year+'-'+f.month+'-'+f.day,wd:f.weekday,t:+f.hour*60+ +f.minute};};
/** Fetches once per run while the US session (ET 09:25~17:00 on weekdays) is on, or when nothing is stored yet. */
/** The screener carries the previous close only; live price and volume come from Nasdaq's quote watchlist (20 symbols a call). */
export const WATCH_URL='https://api.nasdaq.com/api/quote/watchlist?';
/** 장 마감 뒤와 휴장일에는 Nasdaq이 날짜만(자정) 줍니다. 그대로 읽으면 뉴욕 기준 하루 전이 되므로 그날 16시(뉴욕)로 봅니다. */
const watchAt=v=>Date.parse(String(v||'').replace(/^(\d{4}-\d{2}-\d{2})T00:00:00(\.0+)?$/,'$1T21:00:00Z'));
export function applyWatchlist(universe,quotes){const by=new Map();for(const q of quotes||[]){const sym=String(q?.symbol||'').toUpperCase(),price=num(q?.lastSalePrice),prev=Number(q?.previousClosePrice),vol=num(q?.volume),at=watchAt(q?.lastTradeTimestampDateTime);
  if(sym&&price>0&&prev>0&&vol>=0&&Number.isFinite(at))by.set(sym,{price,prev,vol,at});}
 return universe.map(u=>{const q=by.get(u.symbol.replace('/','.'));if(!q)return null;return {...u,price:q.price,changePct:Math.round((q.price/q.prev-1)*1e5)/1e3,value:Math.round(q.price*q.vol),at:q.at};}).filter(Boolean);}
/** Live quotes for the whole universe, 20 symbols a call and four calls at a time; failed calls are skipped. */
async function watchQuotes(fetch,universe,H){const quotes=[];
 for(let i=0;i<universe.length;i+=80){const part=await Promise.allSettled([0,20,40,60].map(k=>universe.slice(i+k,i+k+20)).filter(x=>x.length).map(async g=>{const w=await fetch(WATCH_URL+g.map(u=>'symbol='+encodeURIComponent(u.symbol.replace('/','.').toLowerCase())+'%7cstocks').join('&'),{...H,signal:AbortSignal.timeout(20000)});if(!w.ok)throw Error('HTTP_'+w.status);return (await w.json())?.data||[];}));part.forEach(x=>{if(x.status==='fulfilled'&&Array.isArray(x.value))quotes.push(...x.value);});}
 return quotes;}
export async function fetchMovers(fetch,now=new Date(),old=null,{minCap=30e9,max=10}={}){const e=etParts(now);if(old?.movers&&(['Sat','Sun'].includes(e.wd)||e.t<565||e.t>1195||old.movers.final&&old.movers.date===e.date))return null;
 const H={headers:{'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) MarketNote quotes','Accept':'application/json'},redirect:'error',signal:AbortSignal.timeout(25000)};
 const r=await fetch(MOVERS_URL,H);if(!r.ok)throw Error('HTTP_'+r.status);const base=parseMovers(await r.json(),{minCap,max:100000});
 const universe=base.all.filter(u=>!/\.WS$/.test(u.symbol)),quotes=await watchQuotes(fetch,universe,H);
 const L=applyWatchlist(universe,quotes);if(L.length<universe.length*.8)throw Error('MOVERS_LIVE_SHORT');
 const last=Math.max(...L.map(x=>x.at)),date=etParts(new Date(last)).date,top=k=>[...L].sort((a,b)=>b[k]-a[k]).slice(0,max).map(({at,...x})=>x);
 /* Nasdaq's previousClosePrice can lag a day for some symbols: check the leaders against Yahoo's previous close, once per symbol per session. */
 const yp=old?.movers?.yprev?.date===date&&old.movers.yprev.v===YPREV_V?{...old.movers.yprev.map}:{},cand=[...new Set([...top('value'),...top('changePct')].slice(0,2*max).map(x=>x.symbol))].slice(0,20),need=cand.filter(x=>!(yp[x]>0));
 const got=await batch(need.map(x=>({id:x,symbol:x.replace('/','-')})),async q=>({id:q.id,prev:yPrevFromChart(await get(fetch,q.symbol,'?interval=1d&range=1d'),q.symbol,date)}));
 got.ok.forEach(x=>{yp[x.id]=x.prev;});
 /* 정규장이 끝났으면(조기 폐장 포함) Nasdaq 현재가는 시간외 값이므로, 상위 후보는 야후의 정규장 종가로 바꿔 확정합니다. */
 const session=await get(fetch,cand[0].replace('/','-'),'?interval=1d&range=1d').then(b=>regularClose(b,cand[0].replace('/','-'),date)).catch(()=>null);
 const over=session?+now>=session.end:e.t>=960,closes={};
 if(over){const wide=k=>[...L].sort((a,b)=>b[k]-a[k]).slice(0,2*max).map(x=>x.symbol),ends=[...new Set([...cand,...wide('value'),...wide('changePct')])];const c=await batch(ends.map(x=>({id:x,symbol:x.replace('/','-')})),async q=>({id:q.id,...regularClose(await get(fetch,q.symbol,'?interval=1d&range=1d'),q.symbol,date)}));c.ok.forEach(x=>{closes[x.id]=x;yp[x.id]=x.prev;});if(c.ok.length<ends.length*.9)throw Error('MOVERS_CLOSE_SHORT');}
 const fix=over?L.filter(x=>closes[x.symbol]).map(x=>({...x,price:closes[x.symbol].close,changePct:Math.round((closes[x.symbol].close/closes[x.symbol].prev-1)*1e5)/1e3,value:Math.round(x.value/x.price*closes[x.symbol].close)})):yPrevFix(L,yp);
 const top2=k=>[...fix].sort((a,b)=>b[k]-a[k]).slice(0,max).map(({at,...x})=>x);
 return {date,asOf:new Date(over&&session?session.end:last).toISOString(),count:L.length,gainers:top2('changePct'),value:top2('value'),...(over?{final:true}:{}),yprev:{date,v:YPREV_V,map:yp}};}
/** 같은 세션 1일 차트의 정규장 종가·전일 종가·정규장 종료 시각. */
export function regularClose(body,symbol,date){const prev=yPrevFromChart(body,symbol,date),m=body.chart.result[0].meta,close=Number(m.regularMarketPrice),end=Number(m.currentTradingPeriod?.regular?.end)*1000;if(!(close>0)||!(end>0))throw Error('QUOTE_VALUES');return {close,prev,end};}
/* v2: 5일 일봉의 '세션 전날 종가'는 직전 거래일 종가가 비어 있으면 이틀 전 값이 잡혔다. 같은 세션 날짜의 1일 차트 meta.chartPreviousClose만 쓴다. */
export const YPREV_V=2;
export function yPrevFromChart(body,symbol,date){const m=body?.chart?.result?.[0]?.meta;if(m?.symbol!==symbol)throw Error('QUOTE_IDENTITY');
 const at=Number(m.regularMarketTime)*1000,prev=Number(m.chartPreviousClose??m.previousClose);if(!Number.isFinite(at)||etParts(new Date(at)).date!==date)throw Error('QUOTE_SESSION');if(!(prev>0))throw Error('QUOTE_VALUES');return prev;}
/** Replaces the change % with one against Yahoo's previous close where the two sources disagree by more than 0.3%p. */
export const yPrevFix=(L,yp)=>L.map(x=>{const p=yp[x.symbol];if(!(p>0))return x;const c=Math.round((x.price/p-1)*1e5)/1e3;return Math.abs(c-x.changePct)>.3?{...x,changePct:c,prevFixed:true}:x;});
/** 프리장(뉴욕 04:00~09:30) 거래대금·상승률 상위 10. 정규장 TOP10과 같은 시가총액 300억 달러 이상 종목이 대상입니다.
 *  watchlist의 volume과 previousClosePrice는 프리장에도 전날 정규장의 거래량과 그 전날 종가입니다. 그래서 watchlist는 현재가와 후보 고르기에만 쓰고,
 *  프리장 거래량과 직전 정규장 종가("Closed at ... 4:00 PM ET")는 종목별 info에서 받습니다. */
export const PRE_V=2;
export const PRE_URL='https://api.nasdaq.com/api/marketmovers?assetclass=stocks&limit=100';
export const infoUrl=symbol=>'https://api.nasdaq.com/api/quote/'+encodeURIComponent(symbol.replace('/','.'))+'/info?assetclass=stocks';
const PRE_OPEN=240,REG_OPEN=570;
const preRate=(price,close)=>Math.round((price/close-1)*1e5)/1e3;
/** 프리장 현재가·누적 거래량과 직전 정규장 종가. 종가 표시가 없으면(정규장 중 등) 쓰지 않습니다. */
export function parsePreInfo(body,symbol){const d=body?.data,p=d?.primaryData,c=d?.secondaryData;if(String(d?.symbol||'').toUpperCase()!==symbol.replace('/','.'))throw Error('PRE_IDENTITY');
 if(!/^Closed at /.test(c?.lastTradeTimestamp||''))throw Error('PRE_CLOSE');const price=num(p?.lastSalePrice),close=num(c.lastSalePrice),volume=num(p?.volume);if(!(price>0&&close>0&&volume>0))throw Error('PRE_VALUES');return {price,close,volume};}
export async function fetchPremarket(fetch,now=new Date(),{minCap=30e9,max=10,minValue=1e6}={}){const e=etParts(now);if(['Sat','Sun'].includes(e.wd)||e.t<PRE_OPEN||e.t>=REG_OPEN)return null;
 const H={headers:{'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) MarketNote quotes','Accept':'application/json'},redirect:'error',signal:AbortSignal.timeout(25000)},json=async u=>{const r=await fetch(u,{...H,signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('HTTP_'+r.status);return r.json();};
 const universe=parseMovers(await json(MOVERS_URL),{minCap,max:100000}).all.filter(u=>!/\.WS$/.test(u.symbol)),byName=new Map(universe.map(u=>[u.symbol,u]));
 // 오늘 프리장에서 체결된 종목만 남깁니다(전날 장후 시세 제외). 스크리너의 price는 직전 정규장 종가입니다.
 const live=applyWatchlist(universe,await watchQuotes(fetch,universe,H)).filter(x=>{const t=etParts(new Date(x.at));return t.date===e.date&&t.t>=PRE_OPEN&&t.t<REG_OPEN;}).map(x=>({...x,changePct:preRate(x.price,byName.get(x.symbol).price)}));
 if(live.length<max)throw Error('PRE_SHORT_'+live.length);
 // 거래대금 후보: Nasdaq 프리장 거래대금·거래량 상위 목록 + 전날 거래대금 상위 30. 상승률 후보: 상위 60.
 // 몇 주만 체결돼 튄 값이 순위에 오르지 않도록 상승률은 프리장 거래대금 100만 달러 이상만 봅니다.
 const lists=await json(PRE_URL).then(b=>['MostActiveByDollarVolume','MostActiveByShareVolume'].flatMap(k=>(b?.data?.STOCKS?.[k]?.table?.rows||[]).map(r=>String(r?.symbol||'').toUpperCase().replace('.','/')))).catch(()=>[]);
 const top=(L,k,n)=>[...L].sort((a,b)=>b[k]-a[k]).slice(0,n),cand=new Set([...lists,...top(universe,'value',30).map(x=>x.symbol),...top(live,'changePct',6*max).map(x=>x.symbol)]),need=live.filter(x=>cand.has(x.symbol)),rows=[];
 for(let i=0;i<need.length;i+=5){const r=await Promise.allSettled(need.slice(i,i+5).map(async x=>{const q=parsePreInfo(await json(infoUrl(x.symbol)),x.symbol);return {symbol:x.symbol,name:x.name,price:q.price,close:q.close,changePct:preRate(q.price,q.close),volume:Math.round(q.volume),value:Math.round(q.price*q.volume),cap:x.cap,ko:x.ko};}));r.forEach(x=>{if(x.status==='fulfilled')rows.push(x.value);});}
 if(rows.length<Math.max(max,need.length*.8))throw Error('PRE_INFO_SHORT_'+rows.length);
 return {v:PRE_V,date:e.date,asOf:new Date(Math.max(...live.map(x=>x.at))).toISOString(),count:live.length,gainers:top(rows.filter(x=>x.value>=minValue),'changePct',max),value:top(rows,'value',max)};}
const okPre1=m=>{const x=okMover(m);return x&&m.close>0&&Number.isFinite(m.close)&&m.volume>0&&Number.isFinite(m.volume)?{...x,close:m.close,volume:m.volume}:null;};
export const okPremarket=p=>{if(!p||p.v!==PRE_V||!/^\d{4}-\d{2}-\d{2}$/.test(p.date||'')||!Number.isFinite(Date.parse(p.asOf))||!Array.isArray(p.gainers)||!Array.isArray(p.value))return null;const g=p.gainers.slice(0,10).map(okPre1),v=p.value.slice(0,10).map(okPre1);if(g.some(x=>!x)||v.some(x=>!x)||!v.length)return null;
 return {v:PRE_V,date:p.date,asOf:new Date(Date.parse(p.asOf)).toISOString(),count:Number.isFinite(p.count)?p.count:null,gainers:g,value:v};};
export function fixPrevFromDaily(rows,series){const v=series?.vix;if(!Array.isArray(v))return rows;return rows.map(r=>{if(r.id!=='^VIX'||!r.quoteDate||Math.abs(r.change)>1e-9)return r;const p=v.filter(d=>d.date<r.quoteDate).at(-1);if(!p||!(p.close>0)||p.close===r.previousClose)return r;const change=Math.round((r.value-p.close)*1e4)/1e4;return {...r,previousClose:p.close,change,changePct:change/p.close*100};});}
const encoder=new TextEncoder(),hkey=x=>crypto.subtle.importKey('raw',encoder.encode(x),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']),hbytes=(t,n,b)=>encoder.encode('market-note/us-quotes/v1|'+t+'|'+n+'|'+b);
export async function usQuotesSignature(secret,time,nonce,body){return [...new Uint8Array(await crypto.subtle.sign('HMAC',await hkey(secret),hbytes(time,nonce,body)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
/** Fetches quotes (5-minute chart meta) and, once per KST day, two years of daily closes. */
/** CNN Fear & Greed (미장 공탐지수)와 그 구성 지표인 풋/콜 비율(5일 평균). 25분에 한 번만 받고, 실패하면 이전 값을 유지합니다. */
export const FNG_URL='https://production.dataviz.cnn.io/index/fearandgreed/graphdata';
// CNN은 너무 오래된 시작일에는 오류(500)를 냅니다. 처음 한 번만 오래된 날짜부터 차례로 시도해 받히는 가장 긴 과거치를 쌓고,
// 모두 실패해도 다시 시도하지 않도록 backfillAt을 남깁니다. 평소에는 1년 남짓만 받습니다(하루 한 점).
export const FNG_BACKFILL_FROM=['2020-01-01','2021-01-01','2022-01-01','2023-01-01','2024-01-01'];
// backfillAt은 예전 코드(2020-01-01 한 번만 시도)의 표시라, 새 시도는 backfill2At으로 따로 셉니다.
export const fngNeedsBackfill=old=>!old?.fng?.backfill2At;
const fngUrl=(now,from)=>FNG_URL+'/'+(from||new Date(+now-370*864e5).toISOString().slice(0,10));
const r1=(v,d=1)=>Math.round(v*10**d)/10**d,rate=x=>String(x||'').replace(/[^a-z ]/gi,'').trim().slice(0,20)||null;
export function parseFng(b){const f=b?.fear_and_greed,sc=Number(f?.score),at=Date.parse(f?.timestamp);if(!Number.isFinite(sc)||sc<0||sc>100||!Number.isFinite(at))throw Error('FNG_SHAPE');
 const o=x=>{const n=Number(x);return Number.isFinite(n)&&n>=0&&n<=100?r1(n):null;},p=b?.put_call_options,pd=Array.isArray(p?.data)?p.data.filter(d=>Number.isFinite(d?.x)&&Number.isFinite(d?.y)&&d.y>0&&d.y<5).at(-1):null;
 return {score:r1(sc),rating:rate(f.rating),prev:o(f.previous_close),week:o(f.previous_1_week),month:o(f.previous_1_month),asOf:new Date(at).toISOString(),
  putCall:pd?{value:r1(pd.y,3),score:o(p.score),rating:rate(p.rating),asOf:new Date(pd.x).toISOString()}:null,
  hist:{fg:fngDaily(b?.fear_and_greed_historical?.data,v=>v>=0&&v<=100,1),pc:fngDaily(p?.data,v=>v>0&&v<5,3)}};}
const fngDaily=(d,ok,k)=>{const m=new Map();for(const x of Array.isArray(d)?d:[]){if(!Number.isFinite(x?.x)||!Number.isFinite(x?.y)||!ok(x.y))continue;m.set(new Date(x.x).toISOString().slice(0,10),r1(x.y,k));}return [...m].sort((a,b)=>a[0]<b[0]?-1:1).slice(-3650);};
const okHist=(h,ok)=>Array.isArray(h)?h.filter(x=>Array.isArray(x)&&/^\d{4}-\d{2}-\d{2}$/.test(x[0])&&Number.isFinite(x[1])&&ok(x[1])).slice(-3650).map(x=>[x[0],x[1]]):[];
export async function fetchFng(fetch,now=new Date(),old=null){if(old?.fng?.hist?.fg?.length&&+now-Date.parse(old.fng.fetchedAt)<25*60000)return null;
 const H=()=>({headers:{Accept:'application/json','User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',Referer:'https://edition.cnn.com/'},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(fngNeedsBackfill(old)){for(const from of FNG_BACKFILL_FROM){try{const r=await fetch(fngUrl(now,from),H());if(r.ok)return {...parseFng(await r.json()),fetchedAt:now.toISOString(),backfill2At:now.toISOString(),backfillFrom:from};}catch{}}}
 const r=await fetch(fngUrl(now),H());
 if(!r.ok)throw Error('HTTP_'+r.status);return {...parseFng(await r.json()),fetchedAt:now.toISOString(),...(fngNeedsBackfill(old)?{backfill2At:now.toISOString(),backfillFrom:null}:{})};}
export const okFng=f=>{if(!f||!Number.isFinite(f.score)||f.score<0||f.score>100||!Number.isFinite(Date.parse(f.asOf))||!Number.isFinite(Date.parse(f.fetchedAt)))return null;const n=x=>Number.isFinite(x)&&x>=0&&x<=100?x:null,pc=f.putCall;
 return {score:f.score,rating:rate(f.rating),prev:n(f.prev),week:n(f.week),month:n(f.month),asOf:new Date(Date.parse(f.asOf)).toISOString(),fetchedAt:new Date(Date.parse(f.fetchedAt)).toISOString(),
  putCall:pc&&Number.isFinite(pc.value)&&pc.value>0&&pc.value<5&&Number.isFinite(Date.parse(pc.asOf))?{value:pc.value,score:n(pc.score),rating:rate(pc.rating),asOf:new Date(Date.parse(pc.asOf)).toISOString()}:null,
  ...Object.fromEntries(['backfillAt','backfill2At'].filter(k=>Number.isFinite(Date.parse(f[k]))).map(k=>[k,new Date(Date.parse(f[k])).toISOString()])),...(/^\d{4}-\d{2}-\d{2}$/.test(f.backfillFrom||'')?{backfillFrom:f.backfillFrom}:{}),
  hist:{fg:okHist(f.hist?.fg,v=>v>=0&&v<=100),pc:okHist(f.hist?.pc,v=>v>0&&v<5)}};};
async function screenerUniverse(fetch,minCap){const r=await fetch(MOVERS_URL,{headers:{'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) MarketNote quotes','Accept':'application/json'},redirect:'error',signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('HTTP_'+r.status);return parseMovers(await r.json(),{minCap,max:1}).all;}
export async function fetchUSQuotes(fetch=globalThis.fetch,now=new Date(),old=null,{premarket:withPre=true}={}){const retrievedAt=now.toISOString();
 const {ok,errors}=await batch(usQuoteSources,async s=>{const r=normalizeGlobalChart(await get(fetch,s.symbol,'?interval=5m&range=1d'),s,retrievedAt);return {id:s.id,value:r.value,change:r.change,changePct:r.changePct,previousClose:r.previousClose,asOf:r.asOf,quoteDate:r.quoteDate,marketState:r.marketState,currency:r.currency,...(s.group==='sector'?{intra:sectorIntra(r.series,r.previousClose,r.quoteDate)}:{})};});
 let daily=null;if(old?.daily?.date!==day(now)||dailySources.some(s=>!old.daily.series?.[s.id])){const d=await batch(dailySources,async s=>({id:s.id,rows:normalizeDaily(await get(fetch,s.symbol,'?interval=1d&range='+(s.range||'2y')),s)}));errors.push(...d.errors);if(d.ok.length)daily={date:day(now),series:Object.fromEntries(d.ok.map(x=>[x.id,x.rows]))};}
 let movers=null;try{movers=await fetchMovers(fetch,now,old);}catch(e){errors.push({id:'MOVERS',error:/^(HTTP_\d+|MOVERS_[A-Z_]+)$/.test(e?.message||'')?e.message:'SOURCE_UNAVAILABLE'});}
 let premarket=null;try{if(withPre)premarket=await fetchPremarket(fetch,now);}catch(e){errors.push({id:'PREMARKET',error:/^(HTTP_\d+|PRE_[A-Z0-9_]+|MOVERS_[A-Z_]+)$/.test(e?.message||'')?e.message:'SOURCE_UNAVAILABLE'});}
 let fng=null;try{fng=await fetchFng(fetch,now,old);}catch(e){errors.push({id:'FNG',error:/^(HTTP_\d+|FNG_[A-Z_]+)$/.test(e?.message||'')?e.message:'SOURCE_UNAVAILABLE'});}
 let etfClose=null;try{if(withPre)etfClose=await fetchEtfClose(fetch,now,old);}catch(e){errors.push({id:'ETF_CLOSE',error:/^(HTTP_\d+|RATE_LIMIT|ETF_[A-Z_]+)$/.test(e?.message||'')?e.message:'SOURCE_UNAVAILABLE'});}
 let usClose=null;try{if(withPre)usClose=await fetchUSClose((symbol,q)=>get(fetch,symbol,q),now,etfClose||old?.etfClose,old?.usClose);}catch(e){errors.push({id:'US_CLOSE',error:/^(HTTP_\d+|RATE_LIMIT|CLOSE_[A-Z_]+)$/.test(e?.message||'')?e.message:'SOURCE_UNAVAILABLE'});}
 let highs=null;try{if(withPre)highs=await fetchUSHighs(fetch,now,etfClose||old?.etfClose,old?.highs,()=>screenerUniverse(fetch,HIGH_CAP*.8));}catch(e){errors.push({id:'US_HIGHS',error:/^(HTTP_\d+|RATE_LIMIT|HIGHS_[A-Z_]+|MOVERS_[A-Z_]+)$/.test(e?.message||'')?e.message:'SOURCE_UNAVAILABLE'});}
 return {schemaVersion:1,retrievedAt,rows:fixPrevFromDaily(ok,{...(old?.daily?.series||{}),...(daily?.series||{})}),daily,movers,premarket,fng,etfClose,usClose,highs,errors};}
const okRow=r=>{const s=usQuoteSources.find(x=>x.id===r?.id);if(!s||![r.value,r.change,r.changePct,r.previousClose].every(Number.isFinite)||r.value<=0||r.previousClose<=0||Math.abs(r.value-r.previousClose-r.change)>Math.max(.001,r.value*1e-8)||!Number.isFinite(Date.parse(r.asOf)))return null;
 return {id:s.id,symbol:s.symbol,name:s.name,group:s.group,sourceUrl:s.sourceUrl,value:r.value,change:r.change,changePct:r.changePct,previousClose:r.previousClose,asOf:new Date(Date.parse(r.asOf)).toISOString(),quoteDate:/^\d{4}-\d{2}-\d{2}$/.test(r.quoteDate||'')?r.quoteDate:null,marketState:['open','closed','unknown'].includes(r.marketState)?r.marketState:'unknown',currency:typeof r.currency==='string'?r.currency.slice(0,6):null,...(okIntra(r.intra)?{intra:r.intra.map(x=>[x[0],x[1]])}:{})};};
const okIntra=v=>Array.isArray(v)&&v.length>=2&&v.length<=79&&v.every(x=>Array.isArray(x)&&Number.isInteger(x[0])&&x[0]>=0&&x[0]<=78&&Number.isFinite(x[1])&&Math.abs(x[1])<50);
const okMover=m=>m&&/^[A-Z][A-Z.\/-]{0,7}$/.test(m.symbol||'')&&[m.price,m.changePct,m.value,m.cap].every(Number.isFinite)?{symbol:m.symbol,name:String(m.name||'').slice(0,40),price:m.price,changePct:m.changePct,value:m.value,cap:m.cap,ko:typeof m.ko==='string'?m.ko.slice(0,40):null}:null;
export const okMovers=m=>{if(!m||!/^\d{4}-\d{2}-\d{2}$/.test(m.date||'')||!Number.isFinite(Date.parse(m.asOf))||!Array.isArray(m.gainers)||!Array.isArray(m.value))return null;const g=m.gainers.slice(0,10).map(okMover),v=m.value.slice(0,10).map(okMover);if(g.some(x=>!x)||v.some(x=>!x)||!g.length)return null;const yp=m.yprev&&/^\d{4}-\d{2}-\d{2}$/.test(m.yprev.date||'')&&m.yprev.map&&typeof m.yprev.map==='object'?{date:m.yprev.date,...(m.yprev.v?{v:m.yprev.v}:{}),map:Object.fromEntries(Object.entries(m.yprev.map).filter(([k,v])=>/^[A-Z][A-Z.\/-]{0,7}$/.test(k)&&Number.isFinite(v)&&v>0).slice(0,60))}:null;return {date:m.date,asOf:new Date(Date.parse(m.asOf)).toISOString(),count:Number.isFinite(m.count)?m.count:null,gainers:g,value:v,...(m.final===true?{final:true}:{}),...(yp?{yprev:yp}:{})};};
/** Keeps the previous US session's final lists, for rank changes. */
export function mergeMovers(old,nm){if(!nm||old&&nm.date<old.date)return old||null;const prev=old&&old.date!==nm.date?{date:old.date,gainers:old.gainers.map(x=>x.symbol),value:old.value.map(x=>x.symbol)}:old?.prev||null;return {...nm,prev};}
const okDaily=d=>{if(!d||!/^\d{4}-\d{2}-\d{2}$/.test(d.date||'')||!d.series)return null;const series={};for(const s of dailySources){const rows=d.series[s.id];if(!Array.isArray(rows))continue;const v=rows.filter(r=>/^\d{4}-\d{2}-\d{2}$/.test(r?.date||'')&&Number.isFinite(r.close)&&r.close>0).map(r=>({date:r.date,close:r.close}));if(v.length>=120&&v.length<=800)series[s.id]=v;}return Object.keys(series).length?{date:d.date,series}:null;};
/** Validates and merges a snapshot; keeps the last good quote of any symbol that failed this time. */
/** 차트 데이터 보관: CNN이 주는 1년치에 그치지 않도록, 저장된 일별 값과 새로 받은 값을 날짜로 합쳐 최대 10년(3,650일)까지 쌓습니다. 같은 날은 새 값이 이깁니다. */
const mergeHist=(a,b)=>{const m=new Map();for(const x of Array.isArray(a)?a:[])m.set(x[0],x[1]);for(const x of Array.isArray(b)?b:[])m.set(x[0],x[1]);return [...m].sort((x,y)=>x[0]<y[0]?-1:1).slice(-3650);};
// 예전 수집 코드는 2020년 요청이 실패하면 계속 다시 시도해 공탐지수 갱신이 멈춥니다. 실패가 오면 backfillAt을 남겨 그 코드도 1년치 요청으로 돌아가게 합니다.
export const fngMark=(f,errors,now)=>f&&!f.backfillAt&&Array.isArray(errors)&&errors.some(e=>e?.id==='FNG')?{...f,backfillAt:new Date(now).toISOString()}:f;
export const mergeFng=(old,nf)=>{if(!nf)return old||null;const oh=old?.hist||{},nh=nf.hist||{};const keep=Object.fromEntries(['backfillAt','backfill2At','backfillFrom'].map(k=>[k,nf[k]||old?.[k]]).filter(x=>x[1]));return {...nf,...keep,hist:{fg:mergeHist(oh.fg,nh.fg),pc:mergeHist(oh.pc,nh.pc)}};};
export async function storeUSQuotes(env,data,now=new Date()){const retrieved=Date.parse(data?.retrievedAt);if(data?.schemaVersion!==1||!Number.isFinite(retrieved)||retrieved>+now+120000||+now-retrieved>30*60000||!Array.isArray(data.rows)||data.rows.length>usQuoteSources.length)throw Error('US_QUOTES_INPUT');
 const rows=data.rows.map(okRow);if(rows.some(r=>!r))throw Error('US_QUOTES_ROW');const old=await read(env);if(old&&Date.parse(old.retrievedAt)>=retrieved)return old;
 const merged=new Map((old?.rows||[]).map(r=>[r.id,{...r,stale:true}]));rows.forEach(r=>{const o=merged.get(r.id);if(o?.src==='finnhub'&&Date.parse(o.asOf)>Date.parse(r.asOf))return;merged.set(r.id,r);});/* a newer Finnhub quote wins over an older Yahoo one */const nd=okDaily(data.daily),daily=nd?{date:nd.date,series:{...(old?.daily?.series||{}),...nd.series}}:old?.daily||null;
 const movers=mergeMovers(old?.movers,okMovers(data.movers)),premarket=okPremarket(data.premarket)||old?.premarket||null,finnhubAt=old?.finnhubAt,etfClose=mergeEtfClose(old?.etfClose,okEtfClose(data.etfClose)),usClose=mergeUSClose(old?.usClose,okUSClose(data.usClose)),highs=mergeUSHighs(old?.highs,okUSHighs(data.highs)),fng=fngMark(mergeFng(old?.fng,okFng(data.fng)),data.errors,now);
 const value={schemaVersion:1,provider:'Yahoo Finance',retrievedAt:new Date(retrieved).toISOString(),status:rows.length===usQuoteSources.length?'ready':rows.length?'partial':'failed',errors:(Array.isArray(data.errors)?data.errors:[]).slice(0,30).map(e=>({id:String(e?.id||'').slice(0,12),error:String(e?.error||'').replace(/[^A-Z0-9_]/g,'').slice(0,30)})),rows:usQuoteSources.map(s=>merged.get(s.id)).filter(Boolean),daily,movers,...(premarket?{premarket}:{}),...(fng?{fng}:{}),...(etfClose?{etfClose}:{}),...(usClose?{usClose}:{}),...(highs?{highs}:{}),...(finnhubAt?{finnhubAt}:{})};
 await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(KEY,JSON.stringify(value)).run();return value;}
export async function handleUSQuotes(request,env,now=new Date()){const reply=(d,status=200)=>Response.json(d,{status,headers:{'Cache-Control':'no-store'}});
 if(request.method!=='POST'||request.headers.has('Origin'))return reply({error:'METHOD_NOT_ALLOWED'},403);
 const time=request.headers.get('X-Market-Time'),nonce=request.headers.get('X-Market-Nonce'),signature=request.headers.get('X-Market-Signature'),body=await request.text();
 if(body.length>400000)return reply({error:'BODY_TOO_LARGE'},413);
 if(!signingKeys(env).length||!/^\d{13}$/.test(time||'')||Math.abs(+now-Number(time))>300000||!/^[-a-f0-9]{36}$/.test(nonce||'')||!/^[a-f0-9]{64}$/.test(signature||''))return reply({error:'AUTH_REQUIRED'},401);
 if(!await verifyAny(env,k=>hkey(String(k).trim()),Uint8Array.from(signature.match(/../g).map(x=>parseInt(x,16))),hbytes(time,nonce,body)))return reply({error:'AUTH_REQUIRED'},401);
 const lease=await env.DB.prepare('INSERT OR IGNORE INTO state(id,payload) VALUES(?,?)').bind('us-quotes:nonce:'+nonce,JSON.stringify({at:now.toISOString()})).run();if(!lease.meta?.changes)return reply({error:'REPLAY'},409);
 let data;try{data=JSON.parse(body);}catch{return reply({error:'INPUT'},400);}
 try{const v=await storeUSQuotes(env,data,now);return reply({status:v.status,available:v.rows.length,retrievedAt:v.retrievedAt,daily:!!v.daily});}catch(e){return reply({error:/^US_QUOTES_[A-Z]+$/.test(e.message)?e.message:'INPUT'},400);}}
// Fallback only: Yahoo often rate-limits Cloudflare egress, so the GitHub job is the main path.
export async function collectUSQuotes(env,now=new Date(),fetch=globalThis.fetch){
 if(!env.DB||now.getUTCMinutes()%30!==5)return null;const old=await read(env);if(old&&+now-Date.parse(old.retrievedAt)<40*60000)return null;
 // 프리장 목록은 요청이 100건을 넘어 Worker 한 번의 요청 한도에 걸릴 수 있어 GitHub 작업에서만 받습니다.
 const data=await fetchUSQuotes(fetch,now,old,{premarket:false});if(!data.rows.length&&!data.daily)return null;return storeUSQuotes(env,data,now);}
export async function readUSQuotes(env){return (await read(env))||{schemaVersion:1,status:'waiting',rows:[],daily:null};}

/** Finnhub (free key, FINNHUB_API_KEY): big tech and sector ETF quotes every 5 minutes during the US session, from the Worker cron. */
export const FINNHUB_IDS=usQuoteSources.filter(s=>['bigtech','sector'].includes(s.group)).map(s=>s.id);
export const usSession=now=>{const e=etParts(now);return !['Sat','Sun'].includes(e.wd)&&e.t>=570&&e.t<=980;};// ET 09:30~16:20
export function finnhubRow(id,q,now=new Date()){const s=usQuoteSources.find(x=>x.id===id&&['bigtech','sector'].includes(x.group));if(!s||!q||![q.c,q.d,q.dp,q.pc,q.t].every(Number.isFinite)||q.c<=0||q.pc<=0||q.t<=0)return null;const at=new Date(q.t*1000);if(+at>+now+120000)return null;
 const change=Math.round((q.c-q.pc)*1e4)/1e4;return {id:s.id,symbol:s.symbol,name:s.name,group:s.group,sourceUrl:s.sourceUrl,value:q.c,change,changePct:change/q.pc*100,previousClose:q.pc,asOf:at.toISOString(),quoteDate:etParts(at).date,marketState:usSession(now)?'open':'closed',currency:'USD',src:'finnhub'};}
export async function collectFinnhub(env,now=new Date(),fetch=globalThis.fetch){const key=String(env.FINNHUB_API_KEY||'').trim();if(!env.DB||!key||!usSession(now))return null;
 const got=[];for(let i=0;i<FINNHUB_IDS.length;i+=6){const r=await Promise.allSettled(FINNHUB_IDS.slice(i,i+6).map(async id=>{const res=await fetch('https://finnhub.io/api/v1/quote?symbol='+encodeURIComponent(id),{headers:{'X-Finnhub-Token':key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});if(!res.ok)throw Error('HTTP_'+res.status);return finnhubRow(id,await res.json(),now);}));r.forEach(x=>{if(x.status==='fulfilled'&&x.value)got.push(x.value);});}
 if(!got.length)return {status:'failed',count:0};const old=await read(env);if(!old)return {status:'waiting',count:0};
 const m=new Map(old.rows.map(r=>[r.id,r]));let n=0;got.forEach(r=>{const o=m.get(r.id);if(o&&Date.parse(o.asOf)>=Date.parse(r.asOf))return;m.set(r.id,r);n++;});
 const value={...old,rows:usQuoteSources.map(s=>m.get(s.id)).filter(Boolean),finnhubAt:now.toISOString()};
 await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(KEY,JSON.stringify(value)).run();return {status:'ready',count:n};}
