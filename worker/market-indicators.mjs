import {verifyAny,signingKeys} from './signing-keys.mjs';
import {validateUSClose} from '../shared/us-market.mjs';
import {collectGlobalQuotes,YAHOO_HEADERS} from '../shared/global-fetch.mjs';
import {recordDataHealth} from './data-health.mjs';
import {globalQuoteSources,normalizeGlobalChart} from '../shared/market-indicator-quotes.mjs';
import {cleanKrSessions,mergeKrSessions} from '../shared/nq-kr-session.mjs';
const PREFIX='market-indicators:v1:',NQ_PREFIX='nq-kr-session:v1:',encoder=new TextEncoder();
const read=async(env,key)=>{const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(key).first();return row?JSON.parse(row.payload):null;};
const key=s=>crypto.subtle.importKey('raw',encoder.encode(s),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
const bytes=(time,nonce,body)=>encoder.encode('market-note/market-indicators/v1|'+time+'|'+nonce+'|'+body);
export async function marketIndicatorSignature(secret,time,nonce,body){return [...new Uint8Array(await crypto.subtle.sign('HMAC',await key(secret),bytes(time,nonce,body)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
const readBase=async(env,date)=>await read(env,PREFIX+date)||{schemaVersion:1,observationDate:date,automatic:true,provider:'Yahoo Finance',targetIntervalMinutes:15,status:'waiting',rows:[]};
/** 서버가 직접 받은 나스닥 선물이 더 새로우면 그 값을 씁니다. */
export async function readMarketIndicators(env,date){
 const base=await readBase(env,date),nq=await read(env,NQ_PREFIX+date).catch(()=>null);if(!nq)return base;
 const old=base.rows.find(r=>r.id==='nasdaqFutures'),newer=!old||Date.parse(nq.asOf)>Date.parse(old.asOf);
 const row={...(newer?nq:old),krSessions:newer?mergeKrSessions(nq.krSessions,old?.krSessions):mergeKrSessions(old.krSessions,nq.krSessions)};
 return {...base,rows:old?base.rows.map(r=>r===old?row:r):[...base.rows,row]};
}
export async function handleMarketIndicators(request,env,now=new Date()){
 const reply=(d,status=200)=>Response.json(d,{status,headers:{'Cache-Control':'no-store'}});
 if(request.method!=='POST'||request.headers.has('Origin'))return reply({error:'METHOD_NOT_ALLOWED'},403);
 const time=request.headers.get('X-Market-Time'),nonce=request.headers.get('X-Market-Nonce'),signature=request.headers.get('X-Market-Signature'),body=await request.text();
 if(body.length>500000)return reply({error:'BODY_TOO_LARGE'},413);
 if(!signingKeys(env).length||!/^\d{13}$/.test(time||'')||Math.abs(+now-Number(time))>300000||!/^[-a-f0-9]{36}$/.test(nonce||'')||!/^[a-f0-9]{64}$/.test(signature||''))return reply({error:'AUTH_REQUIRED'},401);
 if(!await verifyAny(env,k=>key(String(k).trim()),Uint8Array.from(signature.match(/../g).map(x=>parseInt(x,16))),bytes(time,nonce,body)))return reply({error:'AUTH_REQUIRED'},401);
 let data;try{data=JSON.parse(body);}catch{return reply({error:'INPUT'},400);}
 return storeIndicators(env,data,now,reply,async()=>{
 const lease=await env.DB.prepare('INSERT OR IGNORE INTO state(id,payload) VALUES(?,?)').bind(PREFIX+'nonce:'+nonce,JSON.stringify({at:now.toISOString()})).run();if(!lease.meta?.changes)return false;
 return true;
 });
}
async function storeIndicators(env,data,now,reply,reserve){
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(now),retrieved=Date.parse(data.retrievedAt);
 if(data.schemaVersion!==1||data.observationDate!==today||!Number.isFinite(retrieved)||retrieved>+now+120000||+now-retrieved>30*60000||!Array.isArray(data.rows)||data.rows.length>globalQuoteSources.length)return reply({error:'INPUT'},400);
 const rows=[],seen=new Set();
 for(const r of data.rows){
  const s=globalQuoteSources.find(s=>s.id===r.id),at=Date.parse(r.asOf);
  if(!s||seen.has(r.id)||r.symbol!==s.symbol||r.sourceUrl!==s.sourceUrl||![r.value,r.change,r.changePct,r.previousClose].every(Number.isFinite)||r.value<=0||r.previousClose<=0||r.changePct< -100||r.changePct>10000||!Number.isFinite(at)||at>retrieved+120000||retrieved-at>8*86400000||Math.abs(r.value-r.previousClose-r.change)>Math.max(.001,r.value*1e-8)||Math.abs(r.change/r.previousClose*100-r.changePct)>1e-6||r.id==='us10y'&&r.value>30)return reply({error:'QUOTE_INPUT'},400);
  const series=(Array.isArray(r.series)?r.series:[]).filter(p=>Number.isFinite(p.at)&&p.at<=retrieved&&p.at>=retrieved-8*86400000&&Number.isFinite(p.value)&&p.value>0).sort((a,b)=>a.at-b.at).slice(-300);
  const krSessions=r.id==='nasdaqFutures'?cleanKrSessions(r.krSessions,retrieved):null;
  rows.push({...s,value:r.value,change:r.change,changePct:r.changePct,previousClose:r.previousClose,asOf:new Date(at).toISOString(),collectedAt:data.retrievedAt,quoteDate:/^\d{4}-\d{2}-\d{2}$/.test(r.quoteDate||'')?r.quoteDate:null,marketState:['open','closed','unknown'].includes(r.marketState)?r.marketState:'unknown',currency:typeof r.currency==='string'?r.currency.slice(0,6):null,contractName:typeof r.contractName==='string'?r.contractName.slice(0,80):null,source:'Yahoo Finance',series,...(krSessions?{krSessions}:{})});seen.add(r.id);
 }
 let usClose;
 if(data.usClose!=null){
  try{usClose=validateUSClose(data.usClose,env.US_CLOSE_LICENSED_PROVIDER,now)}
  catch{return reply({error:'US_CLOSE_INVALID'},400)}
 }
 if(reserve&&!await reserve())return reply({error:"REPLAY"},409);
 const id=PREFIX+today,old=await read(env,id);if(old&&Date.parse(old.retrievedAt)>=retrieved)return reply({status:'already-newer'});
 const merged=new Map((old?.rows||[]).map(r=>[r.id,{...r,collectionError:true}]));for(const r of rows){const prior=merged.get(r.id);merged.set(r.id,prior&&Date.parse(prior.asOf)>Date.parse(r.asOf)?{...prior,collectionError:false}:prior?.krSessions?{...r,krSessions:mergeKrSessions(r.krSessions,prior.krSessions)}:r);}
 const value={usClose:usClose||old?.usClose,schemaVersion:1,observationDate:today,retrievedAt:new Date(retrieved).toISOString(),provider:'Yahoo Finance',automatic:true,targetIntervalMinutes:15,status:rows.length===globalQuoteSources.length?'ready':'partial',rows:[...merged.values()]};
 await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload WHERE json_extract(state.payload,\'$.retrievedAt\')<json_extract(excluded.payload,\'$.retrievedAt\')').bind(id,JSON.stringify(value)).run();
 await recordDataHealth(env,'global',rows.length===globalQuoteSources.length?'success':'failure','PARTIAL_DATA');
 return reply({status:value.status,observationDate:today,fetched:rows.length,available:value.rows.length,retrievedAt:value.retrievedAt});
}

// One fallback opportunity per 15 minutes, independent of Actions scheduling.
export async function recoverGlobalFeed(env,now=new Date(),collect=collectGlobalQuotes){
 if(!env.DB||now.getUTCMinutes()%15!==0)return;
 const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(now);
 const last=await readBase(env,date);
 if(Date.parse(last.retrievedAt)>+now-15*60000)return;
 const {rows}=await collect();
 if(!rows.length){
  await recordDataHealth(env,'global','failure','PARTIAL_DATA');
  return;
 }
 const response=await storeIndicators(env,{schemaVersion:1,observationDate:date,retrievedAt:now.toISOString(),rows},now,Response.json.bind(Response));
 if(!response.ok)throw Error('GLOBAL_RECOVERY_INVALID');
}

// 국내 정규장 동안 나스닥 선물만 서버가 직접 받습니다. GitHub 예약 실행이 밀려도 선이 끊기지 않습니다.
// 1분 크론에서 부르고, 방금 받았으면 쉬므로 약 2분 간격입니다. 실패하면 다음 1분에 다시 시도합니다.
export async function collectNqKrSession(env,now=new Date(),fetch=globalThis.fetch){
 const local=new Date(+now+9*3600000),minute=local.getUTCHours()*60+local.getUTCMinutes(),date=local.toISOString().slice(0,10);
 if(!env.DB||minute<540||minute>950)return 'closed';
 const id=NQ_PREFIX+date,old=await read(env,id);if(old&&+now-Date.parse(old.collectedAt)<100000)return 'fresh';
 const source=globalQuoteSources.find(s=>s.id==='nasdaqFutures');let r;
 for(const host of ['query1','query2']){
  r=await fetch('https://'+host+'.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(source.symbol)+'?interval=5m&range=5d',{headers:YAHOO_HEADERS,redirect:'error',signal:AbortSignal.timeout(12000)}).catch(()=>null);
  if(r?.ok)break;
 }
 if(!r?.ok)throw Error('NQ_HTTP_'+(r?.status||'FAILED'));
 const row=normalizeGlobalChart(await r.json(),source,now.toISOString());if(old&&Date.parse(old.asOf)>Date.parse(row.asOf))return 'older';
 // 미국 단축 거래일처럼 5분봉이 비는 때는 현재가로 잇습니다.
 const today=row.krSessions?.[date];
 if(today)row.krSessions[date]=mergeKrSessions({[date]:today},{[date]:{series:[{at:Date.parse(row.asOf),value:row.value}]}})[date];
 row.krSessions=cleanKrSessions(mergeKrSessions(row.krSessions,old?.krSessions),+now);
 await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(row)).run();
 return 'saved';
}
