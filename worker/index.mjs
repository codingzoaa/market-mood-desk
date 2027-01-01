import {dedicatedSigningKey} from './signing-keys.mjs';
import {handleNqIngest,readNqLive} from './nq-live.mjs';
import {recordRadar,getRadar} from './radar.mjs';
import {recordThemeFlow,readThemeFlow} from './theme-flow.mjs';
import {collectThemeMinute,MINUTE_CRON} from './theme-flow-minute.mjs';
import {readCatalysts} from './catalysts.mjs';
import {readUSNews} from './us-news.mjs';
import {runUsLive,readUsLive,legacyItems} from './us-live.mjs';
import {collectNewsInsight,readNewsInsight} from './news-insight.mjs';
import {collectKrNews,runKrLive,readKrLive} from './kr-live.mjs';
import {collectThemeWhy,readThemeWhy} from './theme-why.mjs';
import {recordDataHealth,readDataHealth} from './data-health.mjs';
import {readDailyInvestor,collectDailyInvestor,handleCollectDailyInvestor} from './investor-daily.mjs';
import {autoClassifyPending,readAutoClassificationStatus,handleAutoClassification} from './auto-classification.mjs';
import {collectSessionLeaders,readSessionLeaders} from './session-leaders.mjs';
import {collectInvestorTop,readInvestorTop} from './investor-top.mjs';
import {collectMarketWarnings,readMarketWarnings} from './market-warnings.mjs';
import {collectStockThemes,readStockThemes} from './stock-themes.mjs';
import {readMarketBriefing,handleMarketBriefing,persistBriefingObservation} from './market-briefing.mjs';
import {handleCalendarEvents,readCalendarEvents,syncBriefingEvents,validMonth} from './calendar-events.mjs';
import {handleCalendarAlerts,runCalendarAlerts} from './calendar-alerts.mjs';
import {recoverGlobalFeed,collectNqKrSession,readMarketIndicators,handleMarketIndicators} from './market-indicators.mjs';
import {collectUSQuotes,readUSQuotes,handleUSQuotes,collectFinnhub} from './us-quotes.mjs';
import {collectMacroKR,readMacroKR} from './macro-kr.mjs';
import {readSectorPath} from './sector-path.mjs';
import {readLSSessionUsage} from './ls-session-usage.mjs';
import {stockNewsWindow,collectStockNews,readStockNews,newsSince} from './stock-news.mjs';
import {handleLSSessionLock} from './ls-session-lock.mjs';
import {recoverPreviousIntraday} from './previous-intraday-recovery.mjs';
import {handleSessionRecovery} from './session-recovery.mjs';
import {marketSession,sessionRecoveryAllowed,minutes,timeOf} from '../shared/market-session.mjs';
import {relayNewsStatus} from './sector-news-cache.mjs';
import {handleSectorRecovery} from './sector-recovery.mjs';
import {stockSearch,drawdownFeed,collectDrawdown,validSymbol} from './drawdown.mjs';
import {collectProgramFlow,programWindow} from './program-flow.mjs';
import {probeVenueFlows} from './flow-venue-probe.mjs';
import {deliverScheduled,DELIVERY_CRONS} from './telegram-delivery.mjs';
import {runCloseBriefs} from './close-briefs.mjs';
import {safeCollectNaverHeatmap,readNaverHeatmap,naverHeatmapWindow} from './naver-heatmap.mjs';
import {collectPriceAdjust,priceAdjustPending,priceAdjustStatus} from './price-adjust.mjs';
import {collectBreadthClose,breadthCloseFeed,breadthCloseWindow,stockStatsFeed} from './breadth-close.mjs';
import {recoverPutHistory} from './put-history.mjs';
import {putDailyFeed} from './put-daily.mjs';
import {readStockRegistry,syncStockRegistry,attachStockSectors} from './stock-registry.mjs';
import {safeCollectSectorEtfs,sectorEtfPayload,etfHoldingsPayload} from './sector-etfs.mjs';
import {validOHLC,archivedIndexCandles,attachIndexCandles} from './index-ohlc.mjs';
import {mergeCorrelationHistory} from './correlation-history.mjs';
import {collectClosingFlows} from './closing-flows.mjs';
import {collectDetails,enrichDetails} from './details.mjs';
import {readForeignFlow} from './foreign-flow.mjs';
import {collectK200Futures,readK200Futures} from './k200-futures.mjs';
import {recoverIntradayFlows} from './intraday-recovery.mjs';
import {pensionDailyFeed} from './pension-signal.mjs';
import {recoverPensionAfterClose,composeRecoveredPension} from './pension-evening-recovery.mjs';
import {createCoordinatedSession as createSession} from './ls-session.mjs';
import {accessToken,tr,normalizeStock,signed,number,kst,collectWindow,assertCollectionWindow,collectionFetch,verifySession,LSFailure,FUND_NAME} from './ls.mjs';
import {handlePersonalNotes,runPersonalNotes,pnotesWindow,sendPnoteDigest} from './personal-notes.mjs';
import {handleNamuh,syncFills,fillSyncSlot} from './namuh.mjs';
import {NamuhNotice,noticeWindow} from './namuh-notice.mjs';
export {NamuhNotice};
import {NamuhRelay,handleRelay} from './namuh-relay.mjs';
export {NamuhRelay};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const READY=env=>!!(env.LS_APP_KEY&&env.LS_APP_SECRET);
async function state(env,id,value){await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(value)).run();}
export async function collect(env){
 if(!READY(env)||!collectWindow()&&!sessionRecoveryAllowed(env))return;
 const now=Date.now();
 const lease=await env.DB.prepare("UPDATE state SET payload=? WHERE id='lease' AND CAST(payload AS INTEGER) < ? RETURNING id").bind(String(now+300000),now).first();
 if(!lease)return;
 let session,stage='TLS_CONNECT';
 try{
  await state(env,'progress',{stage:'AUTH',startedAt:new Date(now).toISOString()});
  session=await createSession(env);
  stage='AUTH';
  const fetcher=sessionRecoveryAllowed(env)?session.fetch:collectionFetch(session.fetch);
  const token=await accessToken(env,fetcher,Date.now(),false);
  const requestTR=(code,body,continuation)=>tr(token,code,body,continuation,fetcher);
  stage='CHART';
  const chart=(await requestTR('t8410',{shcode:'005930',gubun:'2',qrycnt:2,sdate:'',edate:'99999999',cts_date:'',comp_yn:'N',sujung:'N'})).data;
  stage='CHART_VALIDATE';
  if(!verifySession(chart)){await state(env,'sync',{checkedAt:new Date().toISOString(),error:null,message:'휴장·개장 전 · 기존 저장 기록 유지'});return;}
  await state(env,'progress',{stage:'RANKING',startedAt:new Date(now).toISOString()});
  const stocks=[],etfs=[],seen=new Set();
  for(const [gubun,market] of [['1','KOSPI'],['2','KOSDAQ']]){
   let idx=0,continuation={flag:'N',key:''},count=0;
   for(let page=0;page<5&&count<100;page++){
    await wait(1100);
    stage='RANK_'+market+'_PAGE_'+page;
    const response=await requestTR('t1463',{gubun,jnilgubun:'0',jc_num:0,sprice:0,eprice:0,volume:0,idx,jc_num2:0,exchgubun:'U'},continuation);
    const rows=response.data.t1463OutBlock1;if(!Array.isArray(rows))throw new LSFailure('LS_RESPONSE_INVALID');
    for(const row of rows){if(count>=100)break;if(seen.has(row.shcode))throw new LSFailure('LS_RESPONSE_INVALID');seen.add(row.shcode);count++;
     stage='RANK_NORMALIZE_'+market;
     if(/^[0-9A-Z]{6}$/.test(row.shcode)&&!/^\d{6}$/.test(row.shcode)&&(typeof row.hname!=='string'||FUND_NAME.test(row.hname))){if(typeof row.hname==='string'&&/^KODEX/i.test(row.hname))etfs.push({symbol:row.shcode,name:row.hname,price:number(row.price,0,1e9),changePct:signed(row.diff,row.sign),turnoverKRW:number(row.value,0,1e9)*1000000});continue;}
     const item=normalizeStock(row,market,[]);stocks.push(item);if(/^KODEX/i.test(item.name))etfs.push({symbol:item.symbol,name:item.name,price:item.price,changePct:item.changePct,turnoverKRW:item.turnoverKRW});
    }
    stage='RANK_CURSOR_'+market;
    const next=response.data.t1463OutBlock?.idx;if(next===undefined)throw new LSFailure('LS_RESPONSE_INVALID');
    if(!rows.length||next===0||next==='0')break;
    if(next===idx)throw new LSFailure('LS_RESPONSE_INVALID');idx=next;continuation=response.continuation;
   }
  }
  if(!stocks.length)throw new LSFailure('LS_RESPONSE_INVALID');
  await state(env,'progress',{stage:'INDICES',startedAt:new Date(now).toISOString()});
  const metrics={};
  for(const [upcode,key] of [['001','kospi'],['301','kosdaq']]){stage='INDEX_'+key;const data=(await requestTR('t1511',{upcode})).data;const row=data.t1511OutBlock;if(!row)throw new LSFailure('LS_RESPONSE_INVALID');metrics[key]=number(row.pricejisu,0,1e7);metrics[key+'ChangePct']=signed(row.diffjisu,row.sign);}
  // Persist only if collection started and ended on the same verified trading day.
  const end=kst();if(end.date!==kst(new Date(now)).date)throw new LSFailure('COLLECTION_DAY_CHANGED');
  if(!sessionRecoveryAllowed(env))assertCollectionWindow();
  stage='STORE';
  const asOf=new Date(now).toISOString();
  const registry=await readStockRegistry(env).catch(()=>({entries:[]}));
  const snapshot=attachStockSectors({date:end.date,asOf,source:'LS증권 KRX+NXT 통합 · 시장별 거래대금 최대100개 수집 · 섹터맵 분류 연결',stocks,etfs,metrics,note:''},registry);
  await env.DB.batch([env.DB.prepare('INSERT INTO snapshots(date,payload,updated_at) VALUES(?,?,?) ON CONFLICT(date) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at').bind(snapshot.date,JSON.stringify(snapshot),new Date().toISOString()),env.DB.prepare("DELETE FROM snapshots WHERE date < date('now','-365 day')")]);
  try{await persistBriefingObservation(env,snapshot);}catch{/* Briefing failure never interrupts quote collection. */}
  try{await recordRadar(env,snapshot)}catch{console.warn("RADAR_SAMPLE_UNAVAILABLE")}
  try{await recordThemeFlow(env,snapshot)}catch{console.warn("THEME_FLOW_UNAVAILABLE")}
  await state(env,'sync',{checkedAt:new Date().toISOString(),lastSuccessAt:new Date().toISOString(),error:null,message:'LS증권 KRX · 5분 수집 · 16:10까지 수집 · 시장별 최대100개'});
  await recordDataHealth(env,'ls','success');
  // Non-destructive LS top-100 registry enrichment. Failed classification never rolls back verified quotes.
  try{await syncStockRegistry(env,snapshot,requestTR,wait);}catch{/* Retain source snapshot and retry on next collector cycle. */}
  await state(env,'progress',{stage:'DONE',completedAt:new Date().toISOString()});
 }catch(error){
  if(error?.code==='LS_SESSION_BUSY'){await env.DB.prepare("UPDATE state SET payload='0' WHERE id='lease' AND payload=?").bind(String(now+300000)).run();await state(env,'progress',{stage:'WAITING_FOR_LS_SESSION',checkedAt:new Date().toISOString()});return;}
  if(error instanceof LSFailure&&error.code==='COLLECTION_WINDOW_CLOSED'){await state(env,'progress',{stage:'MARKET_CLOSED',checkedAt:new Date().toISOString()});return;}
  await state(env,'diagnostic',{code:error instanceof LSFailure?error.code:'COLLECTION_FAILED',stage,message:error instanceof LSFailure&&error.safeDetail?error.safeDetail:'Response shape validation failed',checkedAt:new Date().toISOString()});
  if(error instanceof LSFailure&&error.code==='LS_AUTH_FAILED')await env.DB.prepare("DELETE FROM state WHERE id='oauth'").run();
  const prev=await env.DB.prepare("SELECT payload FROM state WHERE id='sync'").first();const old=prev?JSON.parse(prev.payload):{};
  await state(env,'sync',{...old,checkedAt:new Date().toISOString(),error:error instanceof LSFailure?error.code:'COLLECTION_FAILED',stage,message:'LS 수집 실패 · 마지막 정상 기록 유지'});
  await recordDataHealth(env,'ls','failure','COLLECTION_FAILED');
 }finally{if(session)await session.close();}
}
// Normal observations must be post-close and no later than16:15. A verified
// one-off recovery may be later; preserve its real observation timestamp.
export function closingPoints(rows,now=new Date()){
 const current=kst(now),seen=new Set();
 const recovered=p=>{
  if(p.recoveryMethod!=='LS_KRX_CLOSING_RECOVERY_V1'||p.recoveryDate!==p.date||typeof p.recoveryAt!=='string'||!Number.isFinite(Date.parse(p.recoveryAt))||Date.parse(p.recoveryAt)>now.getTime())return false;
  const at=kst(new Date(p.recoveryAt));return at.date===p.date&&at.time>marketSession(p.date).flowEnd;
 };
 const closing=(value,p)=>{
  if(typeof value!=='string'||!Number.isFinite(Date.parse(value))||Date.parse(value)>now.getTime())return false;
  const t=kst(new Date(value));return t.date===p.date&&t.time>=marketSession(p.date).close&&(t.time<=marketSession(p.date).flowEnd||recovered(p)&&Date.parse(value)<=Date.parse(p.recoveryAt));
 };
 return rows.filter(p=>{if(!p||typeof p.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(p.date)||seen.has(p.date)||p.date>current.date||(p.date===current.date&&current.time<=marketSession(p.date).close)||!closing(p.indexAt,p)||!closing(p.flowAt,p)||typeof p.kospi!=='number'||!Number.isFinite(p.kospi)||p.kospi<=0||p.kospi>1e7||typeof p.changePct!=='number'||!Number.isFinite(p.changePct)||Math.abs(p.changePct)>100||typeof p.individual!=='number'||!Number.isFinite(p.individual)||Math.abs(p.individual)>1e10)return false;seen.add(p.date);return true;}).map(p=>({date:p.date,kospi:p.kospi,changePct:p.changePct,individual:p.individual,...(validOHLC(p.ohlc,p.kospi)?{ohlc:validOHLC(p.ohlc,p.kospi),ohlcSource:'LS증권 t1511 · KRX',ohlcAsOf:p.indexAt}:{}),...(recovered(p)?{recoveredAt:p.recoveryAt}:{})})).sort((a,b)=>a.date.localeCompare(b.date)).slice(-365);
}
// 공개 API 남용 방지: 같은 IP는 Cloudflare 위치별 1분에 API_LIMIT(wrangler.jsonc)번까지. 바인딩이 없거나 오류면 막지 않습니다.
export async function overLimit(request,env){if(!env.API_LIMIT)return false;const ip=request.headers.get('cf-connecting-ip');if(!ip)return false;try{return !(await env.API_LIMIT.limit({key:'ip:'+ip})).success;}catch{return false;}}
export default {
 async fetch(request,env,ctx){
  if(new URL(request.url).pathname.startsWith('/internal/namuh-relay/')){try{return await handleRelay(request,env);}catch{return Response.json({error:'RELAY_UNAVAILABLE'},{status:503});}}
  if(env.MARKET_COLLECTION_PAUSED==='1'&&new URL(request.url).pathname.startsWith('/internal/'))return Response.json({error:'MARKET_COLLECTION_PAUSED'},{status:503});
  if(new URL(request.url).pathname==='/internal/auto-classification')return handleAutoClassification(request,env);
  if(new URL(request.url).pathname==='/internal/investor-daily')return handleCollectDailyInvestor(request,env);
  if(new URL(request.url).pathname==='/internal/market-briefing'){const result=await handleMarketBriefing(request,env);if(result.ok){ctx.waitUntil(collectDailyInvestor(env));ctx.waitUntil(readMarketBriefing(env,kst().date).then(b=>b.eventsCarried?null:syncBriefingEvents(env,b.events)).catch(()=>null));}return result;}
  if(new URL(request.url).pathname==='/internal/calendar-events')return handleCalendarEvents(request,env);
  if(new URL(request.url).pathname==='/internal/market-indicators')return handleMarketIndicators(request,env);
  if(new URL(request.url).pathname==='/internal/us-quotes')return handleUSQuotes(request,env);
  if(new URL(request.url).pathname==='/internal/nq-live')return handleNqIngest(request,env);
  if(new URL(request.url).pathname==='/internal/session-recovery')return handleSessionRecovery(request,env,{collect,enrichDetails,collectClosingFlows,recoverIntradayFlows,collectProgramFlow,safeCollectSectorEtfs,probeVenueFlows});
  if(new URL(request.url).pathname==='/internal/sector-recovery')return handleSectorRecovery(request,env);
  const origin=request.headers.get('origin');const allowed=env.ALLOWED_ORIGIN||'https://codingzoaa.github.io';
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'};
  if(origin===allowed){headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Headers']='Authorization, Content-Type';headers['Access-Control-Allow-Methods']='GET, PUT, OPTIONS';}
  const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
  if(origin&&origin!==allowed)return reply({error:'ORIGIN_NOT_ALLOWED'},403);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(await overLimit(request,env))return reply({error:'RATE_LIMITED'},429);
  if(new URL(request.url).pathname==='/api/pnotes'){try{return await handlePersonalNotes(request,env,reply);}catch{return reply({error:'NOTES_STORAGE_UNAVAILABLE'},503);}}
  if(new URL(request.url).pathname.startsWith('/api/namuh/')){try{return await handleNamuh(request,env,reply);}catch{return reply({error:'NAMUH_UNAVAILABLE'},503);}}
  if(new URL(request.url).pathname==='/api/calendar-alerts'){try{return await handleCalendarAlerts(request,env,reply);}catch{return reply({error:'ALERTS_UNAVAILABLE'},503);}}
  if(request.method!=='GET')return reply({error:'METHOD_NOT_ALLOWED'},405);
  const path=new URL(request.url).pathname;
  if(path==='/api/collection-status')return reply({paused:env.MARKET_COLLECTION_PAUSED==='1'});
  if(path==='/api/data-health'){try{return reply(await readDataHealth(env));}catch(e){return reply({error:'HEALTH_UNAVAILABLE',detail:String(e?.message||'').replace(/[^\w .:,-]/g,'').slice(0,160)},503);}}
  if(path==='/api/auto-classification-status')return reply(await readAutoClassificationStatus(env));
  if(path==='/api/session-leaders'){const date=new URL(request.url).searchParams.get('date')||kst().date;if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>kst().date)return reply({error:'DATE'},400);return reply(await readSessionLeaders(env,date));}
  if(path==='/api/session-recovery-status'){const date=new URL(request.url).searchParams.get('date');if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return reply({error:'DATE'},400);const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('session-recovery:'+date).first();return reply(row?JSON.parse(row.payload):{date,status:'not_attempted'});}
  if(path==='/api/intraday-backfill-status'){const date=new URL(request.url).searchParams.get('date')||kst().date;if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>kst().date)return reply({error:'DATE'},400);const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('previous-intraday-recovery:'+date).first();return reply(row?JSON.parse(row.payload):{checkedOn:date,status:'NOT_ATTEMPTED'});}
  if(path==='/api/investor-daily'){const date=new URL(request.url).searchParams.get('date')||kst().date;if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>kst().date)return reply({error:'DATE'},400);try{return reply(await readDailyInvestor(env,date));}catch{return reply({error:'DAILY_FLOW_UNAVAILABLE'},503);}}
  if(path==='/api/catalysts'){const date=new URL(request.url).searchParams.get('date')||kst().date;if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>kst().date)return reply({error:'DATE'},400);try{return reply(await readCatalysts(env,date));}catch{return reply({error:'CATALYSTS_UNAVAILABLE'},503);}}
  if(path==='/api/theme-flow'){const q=new URL(request.url).searchParams,date=q.get('date')||kst().date,since=q.get('since');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>kst().date)return reply({error:'DATE'},400);try{return reply(await readThemeFlow(env,date,/^\d{2}:\d{2}$/.test(since||'')?since:null));}catch{return reply({error:'THEME_FLOW_UNAVAILABLE'},503);}}
  if(path==='/api/radar'){const date=new URL(request.url).searchParams.get('date');if(!date||date>kst().date)return reply({error:'DATE'},400);try{return reply(await getRadar(env,date))}catch{return reply({error:'RADAR_UNAVAILABLE'},503)}}
  if(path==='/api/market-briefing'){const date=new URL(request.url).searchParams.get('date')||kst().date;if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>kst().date)return reply({error:'DATE'},400);try{return reply(await readMarketBriefing(env,date,new URL(request.url).searchParams.get('history')==='1'));}catch{return reply({error:'BRIEFING_UNAVAILABLE'},503);}}
  if(path==='/api/calendar-events'){const month=new URL(request.url).searchParams.get('month')||kst().date.slice(0,7);if(!validMonth(month))return reply({error:'MONTH'},400);try{return reply(await readCalendarEvents(env,month));}catch{return reply({error:'CALENDAR_UNAVAILABLE'},503);}}
  if(path==='/api/market-indicators'){const date=new URL(request.url).searchParams.get('date')||kst().date;if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>kst().date)return reply({error:'DATE'},400);try{return reply(await readMarketIndicators(env,date));}catch{return reply({error:'MARKET_FEED_UNAVAILABLE'},503);}}
  if(path==='/api/sector-path'){const date=new URL(request.url).searchParams.get('date')||kst().date;if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>kst().date)return reply({error:'DATE'},400);try{return reply(await readSectorPath(env,date));}catch{return reply({error:'SECTOR_PATH_UNAVAILABLE'},503);}}
  if(path==='/api/stock-themes'){try{return reply(await readStockThemes(env));}catch{return reply({error:'STOCK_THEMES_UNAVAILABLE'},503);}}
  if(path==='/api/market-warnings'){try{return reply(await readMarketWarnings(env));}catch{return reply({error:'MARKET_WARNINGS_UNAVAILABLE'},503);}}
  if(path==='/api/investor-top'){const date=new URL(request.url).searchParams.get('date')||kst().date;if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return reply({error:'DATE'},400);try{return reply(await readInvestorTop(env,date));}catch{return reply({error:'INVESTOR_TOP_UNAVAILABLE'},503);}}
  if(path==='/api/macro-kr'){try{return reply(await readMacroKR(env));}catch{return reply({error:'MACRO_KR_UNAVAILABLE'},503);}}
  if(path==='/api/theme-why'){const date=new URL(request.url).searchParams.get('date')||kst().date;if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>kst().date)return reply({error:'DATE'},400);try{return reply(await readThemeWhy(env,date));}catch{return reply({error:'THEME_WHY_UNAVAILABLE'},503);}}
  if(path==='/api/news-insight'){const m=new URL(request.url).searchParams.get('m')||'us';if(!['kr','us'].includes(m))return reply({error:'MARKET'},400);try{return reply(await readNewsInsight(env,m));}catch{return reply({error:'NEWS_INSIGHT_UNAVAILABLE'},503);}}
  if(path==='/api/kr-news'){try{return reply(await readKrLive(env));}catch{return reply({error:'KR_NEWS_UNAVAILABLE'},503);}}
  if(path==='/api/us-news'){try{if(new URL(request.url).searchParams.get('live')==='1')return reply(await readUsLive(env));const items=await legacyItems(env);if(items.length)return reply({updatedAt:new Date().toISOString(),sources:['CNBC','MarketWatch','Yahoo Finance','Google News'],errors:[],items});return reply(await readUSNews(env));}catch{return reply({error:'US_NEWS_UNAVAILABLE'},503);}}
  if(path==='/api/nq-live'){try{return reply(await readNqLive(env));}catch{return reply({error:'NQ_LIVE_UNAVAILABLE'},503);}}
  if(path==='/api/us-quotes'){try{return reply(await readUSQuotes(env));}catch{return reply({error:'US_QUOTES_UNAVAILABLE'},503);}}
  if(path==='/api/ls-capacity'){try{return reply(await readLSSessionUsage(env));}catch{return reply({status:'unavailable'},503);}}
  if(path==='/health')return reply({service:'market-note-ls',status:READY(env)?'configured':'setup_required'});
  if(path==='/api/sector-stock-news'){const date=new URL(request.url).searchParams.get('date'),id=new URL(request.url).searchParams.get('id'),since=new URL(request.url).searchParams.get('since');if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||(since&&!/^\d{2}:\d{2}$/.test(since))||(id&&!/^[a-zA-Z0-9]{24}$/.test(id)))return reply({error:'INVALID_NEWS_QUERY'},400);try{return reply(newsSince(await readStockNews(env,date,id),since));}catch{return reply({error:'NEWS_STORAGE_UNAVAILABLE'},503);}}
  if(!['/api/drawdown','/api/stock-search','/api/breadth-close','/api/stock-stats','/api/put-kospi-daily','/api/stock-map','/api/dashboard','/api/sector-stock-news','/api/status','/api/market-details','/api/correlation','/api/sector-etfs','/api/etf-holdings','/api/pension-kospi-daily','/api/telegram-delivery-status','/api/investor-flow-venues'].includes(path))return reply({error:'NOT_FOUND'},404);
  if(!READY(env))return reply({error:'LS_KEYS_REQUIRED'},503);
  try{
   const row=await env.DB.prepare("SELECT payload FROM state WHERE id='sync'").first();const sync=row?JSON.parse(row.payload):{};
   if(path==='/api/stock-search'){const q=new URL(request.url).searchParams.get('q')||'';return reply({results:await stockSearch(env,q)});}
   if(path==='/api/drawdown'){const result=await drawdownFeed(env,new URL(request.url).searchParams.get('symbol'));const {http,...body}=result;return reply(body,http);}
   if(path==='/api/status')return reply({configured:true,...sync});
   if(path==='/api/investor-flow-venues'){
    const date=new URL(request.url).searchParams.get('date')||kst().date;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>kst().date)return reply({error:'INVALID_DATE'},400);
    const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('investor-flow-venue:'+date).first();
    const result=row?.payload?JSON.parse(row.payload):null;
    // Expose only source-confirmed, reconciled investor summaries and safe error codes.
    return reply(result?{date,status:result.status,scope:result.status==='verified'?'KRX+NXT':'unverified',asOf:result.asOf||result.checkedAt||null,unit:result.unit||null,segments:result.status==='verified'?result.segments:null,components:result.status==='verified'?result.components:null,error:result.error||null}:{date,status:'not_checked'});
   }
   if(path==='/api/telegram-delivery-status'){
    const date=new URL(request.url).searchParams.get('date')||kst().date;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>kst().date)return reply({error:'INVALID_DATE'},400);
    const reports={};
    for(const kind of ['close','sector']){
     const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('telegram:v3:'+date+':'+kind).first();
     const state=row?.payload?JSON.parse(row.payload):null;
     reports[kind]=state?{status:state.status,attempts:state.attempts||0,at:state.at||null,error:state.error||null}:{status:'not_attempted',attempts:0,at:null,error:null};
    }
    const closeBriefs={};for(const kind of ['kr','us']){const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('close-brief:v2:'+date+':'+kind).first(),s=row?.payload?JSON.parse(row.payload):null;closeBriefs[kind]=s?{status:s.status,mode:s.mode||null,tries:s.tries||0,at:s.at||null,error:s.error||null}:{status:'not_attempted'};}
    return reply({date,reports,closeBriefs,sectorNews:{provider:'NAVER_NEWS_SEARCH_XML',mode:'GITHUB_RELAY',configured:Boolean(env.NAVER_CLIENT_ID&&env.NAVER_CLIENT_SECRET),relay:await relayNewsStatus(env,date)},internalSigning:{dedicatedKey:dedicatedSigningKey(env)},source:'Cloudflare D1 / Telegram API'});
   }
   if(path==='/api/breadth-close')return reply(await breadthCloseFeed(env));
   if(path==='/api/stock-stats')return reply({...await stockStatsFeed(env),adjustRun:await priceAdjustStatus(env)});
   if(path==='/api/put-kospi-daily')return reply(await putDailyFeed(env));
   if(path==='/api/stock-map')return reply(await readStockRegistry(env));
   if(path==='/api/pension-kospi-daily'){
    const stored=await env.DB.prepare("SELECT payload FROM state WHERE id >= 'details:' AND id < 'details;' ORDER BY id DESC LIMIT 1").first();
    const detail=stored?.payload?JSON.parse(stored.payload):null;
    const direct=pensionDailyFeed(detail);
    if(direct)return reply(direct);
    const recovered=detail?.date?await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('pension-recovery:'+detail.date).first():null;
    const recovery=recovered?.payload?JSON.parse(recovered.payload):null;
    const merged=composeRecoveredPension(detail,recovery);
    const payload=pensionDailyFeed(merged||detail);
    if(payload)return reply(payload);
    const failed=detail?.date?await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('pension-recovery-status:'+detail.date).first():null;
    const status=failed?.payload?JSON.parse(failed.payload):null;
    return reply({error:'PENSION_KOSPI_DAILY_NOT_READY',latestDate:detail?.date||null,recoveryStatus:status?.status||'NOT_ATTEMPTED',recoveryCode:status?.code||null},503);
   }
   if(path==='/api/correlation'){
    const rows=await env.DB.prepare(`SELECT substr(id,9) AS date,
     json_extract(payload,'$.indices.KOSPI.value') AS kospi,
     json_extract(payload,'$.indices.KOSPI.changePct') AS changePct,
     json_extract(payload,'$.indices.KOSPI.ohlc') AS ohlcJSON,
     json_extract(payload,'$.indices.KOSPI.asOf') AS indexAt,
     json_extract(payload,'$.flows.segments.KOSPI.individual') AS individual,
     json_extract(payload,'$.flows.asOf') AS flowAt,
     json_extract(payload,'$.closingRecovery.method') AS recoveryMethod,
     json_extract(payload,'$.closingRecovery.tradeDate') AS recoveryDate,
     json_extract(payload,'$.closingRecovery.observedAt') AS recoveryAt
     FROM state WHERE id >= ('details:' || date('now','-365 day')) AND id < 'details;' ORDER BY id DESC LIMIT 365`).all();
    const history=await env.DB.prepare("SELECT payload FROM state WHERE id >= 'correlation-history:' AND id < 'correlation-history;' AND id LIKE 'correlation-history:%:KOSPI:%' ORDER BY id DESC LIMIT 365").all();
    const records=history.results.flatMap(row=>{try{return [JSON.parse(row.payload)];}catch{return [];}});
    let candles=[];
    try{const archives=await env.DB.prepare("SELECT payload FROM state WHERE id >= 'correlation-backfill-probe:LS:' AND id < 'correlation-backfill-probe:LS;' ORDER BY id DESC LIMIT 12").all();
     candles=archives.results.flatMap(r=>{try{return archivedIndexCandles(JSON.parse(r.payload));}catch{return [];}});
    }catch{/* Archive enrichment is optional; existing close/flow points remain available. */}
    const observed=rows.results.map(r=>{try{return {...r,ohlc:JSON.parse(r.ohlcJSON||'null')};}catch{return r;}});
    return reply({points:attachIndexCandles(mergeCorrelationHistory(closingPoints(observed),records),candles),unit:'억원',market:'KOSPI'});
   }
   if(path==='/api/etf-holdings'){const symbol=new URL(request.url).searchParams.get('symbol');const data=await etfHoldingsPayload(env,symbol);return data?reply(data):reply({error:'INVALID_ETF_SYMBOL'},400);}
   const to=new URL(request.url).searchParams.get('date')||kst().date;
   if(!/^\d{4}-\d{2}-\d{2}$/.test(to)||!Number.isFinite(Date.parse(to+'T12:00:00Z'))||new Date(to+'T12:00:00Z').toISOString().slice(0,10)!==to||to>kst().date)return reply({error:'INVALID_DATE'},400);
   if(path==='/api/sector-etfs')return reply(await sectorEtfPayload(env,to));
   if(path==='/api/market-details'){
    const detail=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('details:'+to).first();
    const naver=await readNaverHeatmap(env,to);
    const value=detail?JSON.parse(detail.payload):naver?{date:to,asOf:naver.asOf,indices:{},errors:{}}:null;
    if(value){
     const program=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('program-flow:'+to).first();if(program)value.programFlow=JSON.parse(program.payload);
     if(naver){value.heatmap=naver;if(value.errors)delete value.errors.heatmap;}
     const venueRow=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('investor-flow-venue:'+to).first();
     if(venueRow?.payload){const venue=JSON.parse(venueRow.payload);value.flowsIntegrated=venue.status==='verified'?{date:to,asOf:venue.asOf,scope:'KRX+NXT',status:'verified',unit:'억원',segments:venue.segments}: {date:to,status:'unverified'};}
     const heatStatus=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('naver-heatmap-status').first();
     const status=heatStatus?JSON.parse(heatStatus.payload):null;
     if(status?.date===to&&['github-verified-v1','naver-live-v1'].includes(status.pipeline)&&status.error&&(!naver||Date.parse(status.asOf)>Date.parse(naver.asOf)+600000))value.errors={...value.errors,heatmap:status.error};
     const recovery=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('intraday-recovery:'+to).first();if(recovery)value.intradayRecovery=JSON.parse(recovery.payload);
     if(env.FOREIGN_FLOW_DISABLED!=='1'){const diag={};for(const k of ['foreign-flow-status','k200f-status','k200f:'+to]){const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(k).first();if(r)diag[k]=JSON.parse(r.payload);}value.foreignFlowDiag=diag;const ff=await readForeignFlow(env,to);if(ff.length)value.foreignFlowHistory=ff;const kf=await readK200Futures(env,to);if(kf)value.kospi200Futures=kf;}
    }
    return reply({details:value});
   }
   const from=new Date(Date.parse(to+'T12:00:00Z')-27*86400000).toISOString().slice(0,10);
   const rows=await env.DB.prepare('SELECT payload FROM snapshots WHERE date>=? AND date<=? ORDER BY date').bind(from,to).all();
   const registry=await readStockRegistry(env).catch(()=>({entries:[]}));
   return reply({schemaVersion:2,snapshots:rows.results.map(x=>attachStockSectors(JSON.parse(x.payload),registry)),feed:{configured:true,failed:!!sync.error,lastSuccessAt:sync.lastSuccessAt||null,checkedAt:sync.checkedAt||null,error:sync.error||null,message:sync.message||'첫 시세 수집 대기 · 평일 장중 최대5분 간격'}});
  }catch{return reply({error:'STORAGE_UNAVAILABLE'},503);}
 },
 scheduled(event,env,ctx){
  // 1분 크론은 실시간 주도 테마 시세와 나스닥 선물만 받습니다. 아래의 5분·발송 작업은 건드리지 않습니다.
  if(event.cron===MINUTE_CRON){if(env.MARKET_COLLECTION_PAUSED!=='1'){ctx.waitUntil(collectNqKrSession(env,new Date(event.scheduledTime||Date.now())).catch(e=>console.warn('NQ_KR_SESSION_FAILED',e?.message)));ctx.waitUntil(collectThemeMinute(env,{now:new Date(event.scheduledTime||Date.now())}).catch(e=>console.warn('THEME_MINUTE_FAILED',e?.code||'COLLECTION_FAILED')));}return;}
  if(env.NAMUH_NOTICE&&event.cron==='*/5 * * * *'&&noticeWindow(new Date(event.scheduledTime||Date.now())))ctx.waitUntil(env.NAMUH_NOTICE.get(env.NAMUH_NOTICE.idFromName('namuh-notice-v1')).fetch('https://namuh.internal/wake',{method:'POST'}).catch(()=>null));
  if(event.cron==='*/5 * * * *'&&fillSyncSlot(new Date(event.scheduledTime||Date.now())))ctx.waitUntil(syncFills(env,{now:new Date(event.scheduledTime||Date.now())}).catch(()=>null));
  // 통합 일정 사전 알림: 주말·휴일에도 돌고, 평일 장후 브리핑 발송(DELIVERY_CRONS)과는 별개입니다.
  if(env.CALENDAR_ALERTS_PAUSED!=='1'&&event.cron==='*/5 * * * *')ctx.waitUntil(runCalendarAlerts(env,new Date(event.scheduledTime||Date.now())).catch(()=>console.warn('CALENDAR_ALERTS_UNAVAILABLE')));
  // 마감 브리핑 카드뉴스(국내 17:30쯤, 미국 07:00쯤). 보낼 때가 아니면 바로 끝납니다.
  if(env.CLOSE_BRIEFS_PAUSED==='0'&&event.cron==='*/5 * * * *')ctx.waitUntil(runCloseBriefs(env,new Date(event.scheduledTime||Date.now())).catch(()=>console.warn('CLOSE_BRIEFS_UNAVAILABLE')));
  if(env.MARKET_COLLECTION_PAUSED==='1')return;
  ctx.waitUntil(autoClassifyPending(env));
  if(event.cron!=='*/5 * * * *'&&pnotesWindow(new Date(event.scheduledTime||Date.now())))ctx.waitUntil(runPersonalNotes(env).catch(()=>null).then(()=>sendPnoteDigest(env)).catch(()=>null));
  if(event.cron==='*/5 * * * *'){ctx.waitUntil(recoverGlobalFeed(env,new Date(event.scheduledTime||Date.now())));ctx.waitUntil(collectUSQuotes(env,new Date(event.scheduledTime||Date.now())).catch(()=>null));ctx.waitUntil(runUsLive(env,new Date(event.scheduledTime||Date.now())).catch(()=>null).then(()=>collectKrNews(env,new Date(event.scheduledTime||Date.now()))).catch(()=>null).then(()=>runKrLive(env,new Date(event.scheduledTime||Date.now()))).catch(()=>null).then(()=>collectNewsInsight(env,new Date(event.scheduledTime||Date.now()))).catch(()=>null).then(()=>collectThemeWhy(env,new Date(event.scheduledTime||Date.now()))).catch(()=>null));ctx.waitUntil(collectFinnhub(env,new Date(event.scheduledTime||Date.now())).catch(()=>null));ctx.waitUntil(collectMacroKR(env,new Date(event.scheduledTime||Date.now())).catch(()=>null));}
  ctx.waitUntil(collectDailyInvestor(env));
  if(event.cron==='*/5 * * * *'&&env.COLLECTOR)ctx.waitUntil(priceAdjustPending(env).then(due=>due?env.COLLECTOR.get(env.COLLECTOR.idFromName('price-adjust-v1')).fetch('https://collector.internal/price-adjust',{method:'POST'}):null).catch(()=>null));
  if(event.cron==='*/5 * * * *')ctx.waitUntil(collectInvestorTop(env,{now:new Date(event.scheduledTime||Date.now())}).catch(()=>null).then(()=>collectMarketWarnings(env,{now:new Date(event.scheduledTime||Date.now())})).catch(()=>null).then(()=>collectStockThemes(env,{now:new Date(event.scheduledTime||Date.now())})).catch(()=>null));
  // The all-day classification tick only reuses the former 08–15 quote slots.
  // Existing briefing cron strings and market collectors retain their schedule.
  if(event.cron==='*/5 * * * *'){const clock=kst(new Date(event.scheduledTime||Date.now()));if(['Sat','Sun'].includes(clock.weekday)||clock.time<'0800'||clock.time>='1600')return;}

  ctx.waitUntil(collectSessionLeaders(env));
  ctx.waitUntil((async()=>{
  if(env.COLLECTOR&&stockNewsWindow()){const id=env.COLLECTOR.idFromName('stock-news-nws-v1');await env.COLLECTOR.get(id).fetch('https://collector.internal/stock-news',{method:'POST'});}
  // Share existing 5-minute collection Cron slots; no additional Cloudflare Cron triggers needed.
  // Telegram sends in a separate waitUntil so market data collection retains its existing path.
  if(DELIVERY_CRONS.includes(event.cron))ctx.waitUntil(deliverScheduled(event,env));
  if(env.COLLECTOR&&programWindow()){const id=env.COLLECTOR.idFromName('non-arbitrage-flow-v1');await env.COLLECTOR.get(id).fetch('https://collector.internal/program',{method:'POST'});}
  await collectClosingFlows(env);
  // Independent one-time late-close venue verification; never delays LS collectors.
  if(event.cron==='*/5 7 * * MON-FRI'&&['1620','1625','1630','1635','1640','1700'].includes(kst().time))ctx.waitUntil(probeVenueFlows(env));
  // Reuse existing cron slots; the Naver-only coordinator never starts LS work.
  if(env.COLLECTOR&&naverHeatmapWindow()){const id=env.COLLECTOR.idFromName('naver-heatmap-v2');await env.COLLECTOR.get(id).fetch('https://collector.internal/naver',{method:'POST'});}
  if(event.cron==='*/5 8-14 * * MON-FRI'&&!collectWindow()){if(kst().time>='2100'&&kst().time<='2159')await recoverPensionAfterClose(env);if(env.COLLECTOR&&breadthCloseWindow()){const id=env.COLLECTOR.idFromName('breadth-close-v1');await env.COLLECTOR.get(id).fetch('https://collector.internal/breadth',{method:'POST'});}return;}
  if(event.cron==='*/5 12 * * MON-FRI'){await recoverPensionAfterClose(env);return;}
  await collectDetails(env);
  // Cron performs the short, clock-aligned flow sample immediately. Long stock,
  // historical recovery and heatmap work runs in the durable alarm instead.
  if(env.COLLECTOR&&collectWindow()){const id=env.COLLECTOR.idFromName('clock-aligned-flow-v5');await env.COLLECTOR.get(id).fetch('https://collector.internal/wake',{method:'POST'});return;}
  await recoverIntradayFlows(env);await collect(env);const detailsPending=await enrichDetails(env);const etfsPending=await safeCollectSectorEtfs(env);if((detailsPending||etfsPending)&&env.COLLECTOR&&collectWindow()){const id=env.COLLECTOR.idFromName('clock-aligned-flow-v5');await env.COLLECTOR.get(id).fetch('https://collector.internal/wake',{method:'POST'});}})());}
};

// The coordinator stores only alarm scheduling. Quote data and both leases stay in D1.
// A versioned coordinator starts the new collector without replacing any quote records.
// An alarm invocation outlives the HTTP request's 30-second waitUntil window.
// LS calls still pass through the same D1 five-minute lease as Cron Triggers.
export class CollectorAlarm {
 constructor(state,env){this.state=state;this.env=env;}
 async fetch(request,now=new Date()){
  if(this.env.MARKET_COLLECTION_PAUSED==='1')return new Response(null,{status:503});
  if(new URL(request.url).pathname.startsWith('/ls-session/'))return handleLSSessionLock(request,this.state,now.getTime());
  if(request.method==='POST'&&new URL(request.url).pathname==='/stock-news'){if(!stockNewsWindow(now))return new Response(null,{status:204});if((await this.state.storage.get('stock-news-active-until')||0)>now.getTime())return new Response(null,{status:202});await this.state.storage.put('stock-news-only',true);if(await this.state.storage.getAlarm()===null)await this.state.storage.setAlarm(Date.now()+100);return new Response(null,{status:202});}
  if(request.method==='POST'&&new URL(request.url).pathname==='/drawdown'){const symbol=new URL(request.url).searchParams.get('symbol');if(!validSymbol(symbol))return new Response(null,{status:400});await this.state.storage.put('drawdown-symbol',symbol);if(await this.state.storage.getAlarm()===null)await this.state.storage.setAlarm(Date.now()+100);return new Response(null,{status:202});}
  if(request.method==='POST'&&new URL(request.url).pathname==='/program'){if(!programWindow(now))return new Response(null,{status:204});await this.state.storage.put('program-only',true);if(await this.state.storage.getAlarm()===null)await this.state.storage.setAlarm(Date.now()+100);return new Response(null,{status:202});}
  if(request.method==='POST'&&new URL(request.url).pathname==='/naver'){if(!naverHeatmapWindow(now))return new Response(null,{status:204});await this.state.storage.put('naver-only',true);if(await this.state.storage.getAlarm()===null)await this.state.storage.setAlarm(Date.now()+100);return new Response(null,{status:202});}
  if(request.method==='POST'&&new URL(request.url).pathname==='/price-adjust'){await this.state.storage.put('price-adjust-only',true);if(await this.state.storage.getAlarm()===null)await this.state.storage.setAlarm(Date.now()+100);return new Response(null,{status:202});}
  if(request.method==='POST'&&new URL(request.url).pathname==='/breadth'){if(!breadthCloseWindow(now))return new Response(null,{status:204});await this.state.storage.put('breadth-only',true);if(await this.state.storage.getAlarm()===null)await this.state.storage.setAlarm(Date.now()+100);return new Response(null,{status:202});}
  if(request.method!=='POST'||new URL(request.url).pathname!=='/wake')return new Response(null,{status:405});
  if(!collectWindow(now))return new Response(null,{status:204});
  if(await this.state.storage.getAlarm()===null)await this.state.storage.setAlarm(Date.now()+100);
  return new Response(null,{status:202});
 }
 async alarm(){if(this.env.MARKET_COLLECTION_PAUSED==='1')return;
  // 없앤 VWMA 검색기가 남긴 예약: 지우고 끝냅니다(아래 일반 수집으로 넘어가지 않게).
  if(this.state.storage.get)for(const k of ['vwma-final-report','vwma-fast-only','vwma-bootstrap-job'])if(await this.state.storage.get(k)){await this.state.storage.delete(k);return;}
  if(this.state.storage.get&&await this.state.storage.get('price-adjust-only')){const delay=await collectPriceAdjust(this.env);if(delay)await this.state.storage.setAlarm(Date.now()+delay);return;}
  if(this.state.storage.get&&await this.state.storage.get('stock-news-only')){await this.state.storage.put('stock-news-active-until',Date.now()+300000);try{await collectStockNews(this.env);}finally{await this.state.storage.delete('stock-news-active-until');}return;}const drawdownSymbol=this.state.storage.get&&await this.state.storage.get('drawdown-symbol');if(drawdownSymbol){await collectDrawdown(this.env,drawdownSymbol);return;}if(this.state.storage.get&&await this.state.storage.get('program-only')){await collectProgramFlow(this.env);try{await collectK200Futures(this.env);}catch(e){/* 선물 가격 수집 실패는 비차익·수급과 무관 */try{await this.env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind('k200f-status',JSON.stringify({at:new Date().toISOString(),status:'error',error:String(e?.message||e).slice(0,120)})).run();}catch{}}return;}if(this.state.storage.get&&await this.state.storage.get('naver-only')){const pending=await safeCollectNaverHeatmap(this.env);if(pending&&naverHeatmapWindow())await this.state.storage.setAlarm(Date.now()+1500);return;}if(this.state.storage.get&&await this.state.storage.get('breadth-only')){const delay=await collectBreadthClose(this.env);if(delay&&breadthCloseWindow())await this.state.storage.setAlarm(Date.now()+delay);return;}if(!collectWindow())return;const next=(Math.floor(Date.now()/300000)+1)*300000;if(collectWindow(new Date(next)))await this.state.storage.setAlarm(next);await collectDetails(this.env);await collect(this.env);await collectProgramFlow(this.env);await recoverPreviousIntraday(this.env);await recoverPutHistory(this.env);await recoverIntradayFlows(this.env);const detailsPending=await enrichDetails(this.env);const etfsPending=await safeCollectSectorEtfs(this.env);if((detailsPending||etfsPending)&&collectWindow()){const retry=Date.now()+1500,scheduled=await this.state.storage.getAlarm();if(scheduled===null||retry<scheduled)await this.state.storage.setAlarm(retry);}}
}


