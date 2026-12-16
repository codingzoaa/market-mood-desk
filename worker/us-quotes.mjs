import {normalizeGlobalChart} from '../shared/market-indicator-quotes.mjs';
// Extra Yahoo quotes for the Pulse US view: kept apart from the verified 16-row
// market-indicators feed so existing dashboards and its completeness rules stay unchanged.
export const usQuoteSources=[
 ['NVDA','엔비디아','bigtech'],['AAPL','애플','bigtech'],['MSFT','마이크로소프트','bigtech'],['GOOGL','알파벳','bigtech'],['AMZN','아마존','bigtech'],['META','메타','bigtech'],['TSLA','테슬라','bigtech'],
 ['XLK','기술','sector'],['XLC','커뮤니케이션','sector'],['XLY','임의소비재','sector'],['XLF','금융','sector'],['XLV','헬스케어','sector'],['XLI','산업재','sector'],['XLE','에너지','sector'],['XLP','필수소비재','sector'],['XLU','유틸리티','sector'],['XLB','소재','sector'],['XLRE','부동산','sector'],
 ['^VIX','VIX','volatility']
].map(([symbol,name,group])=>({id:symbol,symbol,name,group,sourceUrl:'https://finance.yahoo.com/quote/'+encodeURIComponent(symbol)+'/'}));
export const dailySources=[{id:'usdKrw',symbol:'KRW=X'},{id:'vix',symbol:'^VIX'}];
const KEY='us-quotes:v1:last';
const read=async env=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(KEY).first();return r?JSON.parse(r.payload):null;};
const day=now=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(now);
export function normalizeDaily(body,source){const q=body?.chart?.result?.[0];if(body?.chart?.error||q?.meta?.symbol!==source.symbol)throw Error('QUOTE_IDENTITY');const c=q.indicators?.quote?.[0]?.close||[],out=new Map();
 for(let i=0;i<(q.timestamp||[]).length;i++){const v=c[i],t=q.timestamp[i]*1000;if(Number.isFinite(v)&&v>0&&Number.isFinite(t))out.set(new Date(t).toISOString().slice(0,10),{date:new Date(t).toISOString().slice(0,10),close:Math.round(v*1e4)/1e4});}
 const rows=[...out.values()].sort((a,b)=>a.date.localeCompare(b.date));if(rows.length<120)throw Error('DAILY_SHORT');return rows;}
async function batch(list,fn){const ok=[],errors=[];let limited=false;for(let i=0;i<list.length;i+=3){const r=await Promise.allSettled(list.slice(i,i+3).map(async s=>{if(limited)throw Error('RATE_LIMIT');return await fn(s);}));r.forEach((x,k)=>{if(x.status==='fulfilled')ok.push(x.value);else{if(x.reason?.message==='RATE_LIMIT')limited=true;errors.push({id:list[i+k].id,error:/^(HTTP_\d+|RATE_LIMIT|QUOTE_[A-Z_]+|DAILY_SHORT)$/.test(x.reason?.message||'')?x.reason.message:'SOURCE_UNAVAILABLE'});}});}return {ok,errors};}
const get=(fetch,symbol,q)=>fetch('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(symbol)+q,{redirect:'error',signal:AbortSignal.timeout(18000)}).then(async r=>{if(r.status===429)throw Error('RATE_LIMIT');if(!r.ok)throw Error('HTTP_'+r.status);return r.json();});
export async function collectUSQuotes(env,now=new Date(),fetch=globalThis.fetch){
 if(!env.DB||now.getUTCMinutes()%15!==5)return null;const old=await read(env),retrievedAt=now.toISOString();
 const {ok,errors}=await batch(usQuoteSources,async s=>{const r=normalizeGlobalChart(await get(fetch,s.symbol,'?interval=5m&range=1d'),s,retrievedAt);return {id:s.id,symbol:s.symbol,name:s.name,group:s.group,sourceUrl:s.sourceUrl,value:r.value,change:r.change,changePct:r.changePct,previousClose:r.previousClose,asOf:r.asOf,quoteDate:r.quoteDate,marketState:r.marketState,currency:r.currency};});
 let daily=old?.daily||null;if(daily?.date!==day(now)){const d=await batch(dailySources,async s=>({id:s.id,symbol:s.symbol,rows:normalizeDaily(await get(fetch,s.symbol,'?interval=1d&range=2y'),s)}));if(d.ok.length)daily={date:day(now),series:Object.fromEntries([...(daily?.series?Object.entries(daily.series):[]),...d.ok.map(x=>[x.id,x.rows])])};errors.push(...d.errors);}
 const merged=new Map((old?.rows||[]).map(r=>[r.id,{...r,stale:true}]));ok.forEach(r=>merged.set(r.id,r));
 const value={schemaVersion:1,provider:'Yahoo Finance',retrievedAt,status:ok.length===usQuoteSources.length?'ready':ok.length?'partial':'failed',errors:errors.slice(0,30),rows:usQuoteSources.map(s=>merged.get(s.id)).filter(Boolean),daily};
 await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(KEY,JSON.stringify(value)).run();return value;}
export async function readUSQuotes(env){return (await read(env))||{schemaVersion:1,status:'waiting',rows:[],daily:null};}
