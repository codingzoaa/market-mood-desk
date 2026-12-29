// Korean macro series for the Pulse fear index: KTB yields (Bank of Korea ECOS)
// and margin-loan balances / investor deposits (KOFIA via data.go.kr).
// Keys are optional: without them the feed reports which key is missing.
const KEY='macro-kr:v1:last';
const ECOS='https://ecos.bok.or.kr/api/StatisticSearch';
const KOFIA='https://apis.data.go.kr/1160100/service/GetKofiaStatisticsInfoService';
export const ecosSeries=[{id:'ktb3',item:'010200000'},{id:'ktb10',item:'010210000'}];
export const kofiaSeries=[
 {id:'credit',op:'getGrantingOfCreditBalanceInfo',field:'crdTrFingWhl'},
 {id:'creditKospi',op:'getGrantingOfCreditBalanceInfo',field:'crdTrFingScrs'},
 {id:'creditKosdaq',op:'getGrantingOfCreditBalanceInfo',field:'crdTrFingKosdaq'},
 {id:'deposit',op:'getSecuritiesMarketTotalCapitalInfo',field:'invrDpsgAmt'},
 {id:'unsettled',op:'getSecuritiesMarketTotalCapitalInfo',field:'brkTrdUcolMny'},// 위탁매매 미수금
 {id:'forcedSale',op:'getSecuritiesMarketTotalCapitalInfo',field:'brkTrdUcolMnyVsOppsTrdAmt'}];// 미수금 대비 실제 반대매매금액
const INDEX=['https://apis.data.go.kr/1160100/GetMarketIndexInfoService_V2/getStockMarketIndex_V2','https://apis.data.go.kr/1160100/GetMarketIndexInfoService_V2/getStockMarketIndex','https://apis.data.go.kr/1160100/service/GetMarketIndexInfoService/getStockMarketIndex'];
// KRX 상장시가총액 of KOSPI (금융위원회_지수시세정보), 원 → 억원. Published after 13:00 KST next business day.
export function normalizeKospiCap(items){const m=new Map();for(const r of items){if(r?.idxNm!=='코스피')continue;const t=String(r.basDt||''),raw=Number(String(r.lstgMrktTotAmt??'').replace(/,/g,''));if(!/^\d{8}$/.test(t)||!(raw>0))continue;const won=raw>1e13?raw:raw*1e6;if(won<1e14||won>1e17)continue;m.set(iso(t),Math.round(won/1e8));}return sorted(m);}
// KRX 종가지수와 거래대금 (같은 지수시세정보 응답). 거래대금은 KRX 정규시장 기준이며 원 → 억원. 빈 값·비정상 값은 결측으로 둔다.
export const indexSeries=[{name:'코스피',idx:'kospiIdx',turn:'kospiTurn'},{name:'코스닥',idx:'kosdaqIdx',turn:'kosdaqTurn'}];
export function normalizeIndex(items,name){const idx=new Map(),turn=new Map(),num=v=>Number(String(v??'').replace(/,/g,'').trim());for(const r of items){const t=String(r?.basDt||'');if(r?.idxNm!==name||!/^\d{8}$/.test(t))continue;const c=num(r.clpr),w=num(r.trPrc);if(c>0&&c<1e5)idx.set(iso(t),c);if(w>=1e11&&w<1e15)turn.set(iso(t),Math.round(w/1e8));}return{idx:sorted(idx),turn:sorted(turn)};}
const DAYS=420,ymd=d=>d.toISOString().slice(0,10).replace(/-/g,''),iso=s=>s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8);
const code=e=>/^(HTTP_\d+|ECOS_[A-Z0-9_]+|KOFIA_[A-Z0-9_]+|TIMEOUT)$/.test(e?.message||'')?e.message:'SOURCE_UNAVAILABLE';
const clean=k=>{k=String(k||'').trim();try{if(/%[0-9A-Fa-f]{2}/.test(k))k=decodeURIComponent(k);}catch{}return k;};
const sorted=m=>[...m].sort((a,b)=>a[0]<b[0]?-1:1);
async function get(fetch,url){const r=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});const t=await r.text();if(!r.ok){const m=t.match(/returnAuthMsg>\s*([A-Z_]{3,40})|"resultMsg"\s*:\s*"([A-Z_]{3,40})"/);throw Error(m?'KOFIA_'+(m[1]||m[2]):'HTTP_'+r.status);}try{return JSON.parse(t);}catch{throw Error(/SERVICE_KEY|SERVICE KEY/i.test(t)?'KOFIA_KEY_INVALID':'KOFIA_NOT_JSON');}}
export function normalizeEcos(body){const rows=body?.StatisticSearch?.row;if(!Array.isArray(rows)){const c=String(body?.RESULT?.CODE||'').replace(/[^A-Z0-9]/g,'_');throw Error(c?'ECOS_'+c:'ECOS_SHAPE');}
 const m=new Map();for(const r of rows){const t=String(r?.TIME||''),v=Number(r?.DATA_VALUE);if(/^\d{8}$/.test(t)&&Number.isFinite(v)&&v>-5&&v<30)m.set(iso(t),Math.round(v*1000)/1000);}return sorted(m);}
export function kofiaItems(body){const h=body?.response?.header;if(h&&h.resultCode!=='00')throw Error('KOFIA_'+String(h.resultCode||'ERR').replace(/[^A-Z0-9]/gi,'').slice(0,10));const it=body?.response?.body?.items?.item;return Array.isArray(it)?it:it?[it]:[];}
export function normalizeKofia(items,field){const m=new Map();for(const r of items){const t=String(r?.basDt||''),raw=String(r?.[field]??'').replace(/,/g,'').trim(),v=Number(raw);if(/^\d{8}$/.test(t)&&raw!==''&&Number.isFinite(v)&&v>=0)m.set(iso(t),Math.round(v/1e8));}return sorted(m);}// 원 → 억원
export async function fetchMacroKR(env,fetch=globalThis.fetch,now=new Date()){
 const start=new Date(+now-DAYS*864e5),series={},errors=[],ecosKey=clean(env.ECOS_API_KEY),kofiaKey=clean(env.DATA_GO_KR_SERVICE_KEY),missing=[];
 if(!ecosKey)missing.push('ECOS_API_KEY');else for(const s of ecosSeries){try{const b=await get(fetch,`${ECOS}/${encodeURIComponent(ecosKey)}/json/kr/1/1000/817Y002/D/${ymd(start)}/${ymd(now)}/${s.item}`);series[s.id]=normalizeEcos(b);}catch(e){errors.push({id:s.id,error:code(e)});}}
 if(!kofiaKey)missing.push('DATA_GO_KR_SERVICE_KEY');else for(const op of [...new Set(kofiaSeries.map(s=>s.op))]){
  try{const items=[];for(let page=1;page<=4;page++){const q=new URLSearchParams({serviceKey:kofiaKey,numOfRows:'300',pageNo:String(page),resultType:'json',beginBasDt:ymd(start),endBasDt:ymd(new Date(+now+864e5))});const b=await get(fetch,`${KOFIA}/${op}?${q}`);const got=kofiaItems(b);items.push(...got);const total=Number(b?.response?.body?.totalCount)||0;if(got.length<300||items.length>=total)break;}
   for(const s of kofiaSeries.filter(s=>s.op===op))series[s.id]=normalizeKofia(items,s.field);}
  catch(e){for(const s of kofiaSeries.filter(s=>s.op===op))errors.push({id:s.id,error:code(e)});}}
 if(kofiaKey)for(const x of indexSeries){const tried=[],ids=[x.idx,x.turn].concat(x.name==='코스피'?'kospiCap':[]);let ok=false;for(const base of INDEX){try{const items=[];for(let page=1;page<=4;page++){const q=new URLSearchParams({serviceKey:kofiaKey,numOfRows:'300',pageNo:String(page),resultType:'json',idxNm:x.name,beginBasDt:ymd(start),endBasDt:ymd(new Date(+now+864e5))});const b=await get(fetch,`${base}?${q}`);const got=kofiaItems(b);items.push(...got);const total=Number(b?.response?.body?.totalCount)||0;if(got.length<300||items.length>=total)break;}
   const n=normalizeIndex(items,x.name);series[x.idx]=n.idx;series[x.turn]=n.turn;if(x.name==='코스피')series.kospiCap=normalizeKospiCap(items);ok=true;break;}catch(e){tried.push(code(e));}}if(!ok)for(const id of ids)errors.push({id,error:tried.join('/').slice(0,120)});}
 return {series,errors,missing};}
async function read(env){const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(KEY).first();return row?JSON.parse(row.payload):null;}
export async function storeMacroKR(env,data,now=new Date()){const old=await read(env),series={...(old?.series||{})},ids=[...ecosSeries,...kofiaSeries].map(s=>s.id).concat('kospiCap',indexSeries.flatMap(x=>[x.idx,x.turn]));
 for(const id of ids){const v=data.series[id];if(Array.isArray(v)&&v.length>=5)series[id]=v.slice(-300);}
 const ready=ids.filter(id=>series[id]?.length),fresh=ids.filter(id=>data.series[id]?.length>=5);
 const value={schemaVersion:1,provider:{ktb:'한국은행 ECOS 817Y002',credit:'금융투자협회 종합통계(공공데이터포털)',kospiCap:'금융위원회 지수시세정보 · KRX 상장시가총액',index:'금융위원회 지수시세정보 · KRX 종가와 거래대금'},retrievedAt:now.toISOString(),
  status:data.missing.length===2?'needs_key':fresh.length===ids.length?'ready':fresh.length?'partial':ready.length?'stale':'failed',
  missing:data.missing,errors:data.errors.slice(0,20),units:{ktb3:'%',ktb10:'%',credit:'억원',creditKospi:'억원',creditKosdaq:'억원',deposit:'억원',unsettled:'억원',forcedSale:'억원',kospiCap:'억원',kospiIdx:'pt',kosdaqIdx:'pt',kospiTurn:'억원',kosdaqTurn:'억원'},
  latest:Object.fromEntries(ready.map(id=>[id,series[id].at(-1)])),series};
 await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(KEY,JSON.stringify(value)).run();return value;}
// Runs from the 5-minute cron; refreshes every 3 hours (KOFIA publishes after 13:00 KST next business day).
export async function collectMacroKR(env,now=new Date(),fetch=globalThis.fetch){
 if(!env.DB||now.getUTCMinutes()%30!==20)return null;const old=await read(env);
 const keys=!!(env.ECOS_API_KEY||env.DATA_GO_KR_SERVICE_KEY),keyAdded=keys&&(old?.status==='needs_key'||!old?.series?.kospiCap?.length||!!env.DATA_GO_KR_SERVICE_KEY&&(!old?.series?.unsettled?.length||!old?.series?.kosdaqTurn?.length));if(old&&!keyAdded&&+now-Date.parse(old.retrievedAt)<(keys?3:6)*3600e3)return null;
 return storeMacroKR(env,await fetchMacroKR(env,fetch,now),now);}
export async function readMacroKR(env){return (await read(env))||{schemaVersion:1,status:env.ECOS_API_KEY||env.DATA_GO_KR_SERVICE_KEY?'waiting':'needs_key',series:{},latest:{}};}
