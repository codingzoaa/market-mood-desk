import {krxDayStatus} from '../shared/krx-calendar.mjs';
import {kst,accessToken,tr,number} from './ls.mjs';
import {createCoordinatedSession} from './ls-session.mjs';

// 시장경보(투자경고·투자위험·단기과열)와 투자주의환기·매매정지 목록.
// LS t1405(jongchk 1 투자경고, 2 매매정지, 5 투자위험, 7 단기과열지정), t1404(jongchk 4 투자주의환기).
// 평일 08:00~19:00(KST)에 3시간마다 한 번만 받습니다(하루 약 4회, 회당 TR 5~10건).
export const KINDS={warning:['t1405','1','투자경고'],risk:['t1405','5','투자위험'],overheat:['t1405','7','단기과열'],halt:['t1405','2','매매정지'],hwangi:['t1404','4','투자주의환기']};
const ID='market-warnings:last',GAP=3*3600e3,KEEP_RELEASED=15;
const put=(env,id,value)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(value)).run();
const get=async(env,id)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();return r?JSON.parse(r.payload):null;};
const ymd=v=>{const s=String(v||'').trim();return /^\d{8}$/.test(s)&&s!=='00000000'?s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6):null;};
export const marketWarningsWindow=(now=new Date())=>{const k=kst(now);return !['weekend','holiday'].includes(krxDayStatus(k.date))&&k.time>='0800'&&k.time<='1900';};

/** One LS row → compact record. */
export function warnRow(r,kind){
 const symbol=String(r?.shcode||'').trim().toUpperCase();if(!/^[0-9A-Z]{6}$/.test(symbol))return null;
 const name=String(r?.hname||'').trim().slice(0,40);if(!name)return null;
 const out={symbol,name,kind,since:ymd(r.date),until:ymd(r.edate),price:Number.isFinite(+r.price)?+r.price:null};
 if(r.reason!==undefined)out.reason=String(r.reason||'').trim().slice(0,60);
 return out;
}
const KIND='https://kind.krx.co.kr',strip=s=>s.replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
/** KIND 목록 표에서 종목명 열만 뽑습니다. */
export const kindNames=(html,col)=>{const body=(String(html).match(/<tbody[\s\S]*?<\/tbody>/i)||[''])[0];return [...new Set([...body.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map(m=>[...m[0].matchAll(/<td[\s\S]*?<\/td>/gi)].map(c=>strip(c[0]))[col]).filter(Boolean))].slice(0,1000);};
/** KRX KIND 투자주의환기·매매거래정지 종목명(LS 목록에 없는 코넥스 등까지 포함). */
export async function fetchKindFlags(fetcher=globalThis.fetch,now=new Date()){
 const list=async(path,method,forward,col,extra)=>{const r=await fetcher(KIND+path,{method:'POST',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'Mozilla/5.0','Referer':KIND+path+'?method='+method.replace('Sub','Main')},body:new URLSearchParams({method,forward,currentPageSize:'3000',pageIndex:'1',searchCorpName:'',repIsuSrtCd:'',...extra}).toString(),signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error('KIND_HTTP_'+r.status);const cs=/euc-kr/i.test(r.headers.get('content-type')||'')?'euc-kr':'utf-8';return kindNames(new TextDecoder(cs).decode(await r.arrayBuffer()),col);};
 const hwangi=await list('/investwarn/hwangiissue.do','searchHwangiIssueSub','hwangiissue_sub',0,{orderMode:'1',orderStat:'D'}),halt=await list('/investwarn/tradinghaltissue.do','searchTradingHaltIssueSub','tradinghaltissue_sub',1,{marketType:'0'});
 if(!hwangi.length||!halt.length)throw Error('KIND_EMPTY');return {asOf:now.toISOString(),hwangi,halt};
}
/** Compare with the previous list: who left since last time (= 해제). */
export function diffReleased(prev,cur,date){
 const out=[];
 for(const kind of ['warning','risk','overheat']){
  const now=new Set((cur[kind]||[]).map(x=>x.symbol));
  for(const x of prev?.lists?.[kind]||[])if(!now.has(x.symbol))out.push({symbol:x.symbol,name:x.name,kind,since:x.since,releasedOn:date});
 }
 return out;
}
async function pages(token,fetcher,pause,code,jongchk){
 const rows=[];let cts=' ',continuation;
 for(let p=0;p<8;p++){
  await pause(1100);
  const r=await tr(token,code,{gubun:'0',jongchk,cts_shcode:cts},continuation,fetcher);
  const b=r.data?.[code+'OutBlock1'];if(!Array.isArray(b))throw Error('MARKET_WARNINGS_SHAPE');
  rows.push(...b);const next=String(r.data?.[code+'OutBlock']?.cts_shcode||'').trim();
  if(!b.length||!next||next===cts.trim()||r.continuation?.flag!=='Y')break;cts=next;continuation=r.continuation;
 }
 return rows;
}
export async function collectMarketWarnings(env,{now=new Date(),force=false,kindFetch=globalThis.fetch,pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 if(!env.LS_APP_KEY||!env.LS_APP_SECRET||!env.DB)return {status:'not_configured'};
 if(!force&&!marketWarningsWindow(now))return {status:'outside_window'};
 const prev=await get(env,ID),date=kst(now).date;
 if(!force&&prev&&prev.date===date&&+now-Date.parse(prev.asOf)<GAP)return {status:'fresh'};
 let session;
 try{
  session=await createCoordinatedSession(env,{attempts:20});const token=await accessToken(env,session.fetch);
  const lists={},sample={},errors={};
  for(const [kind,[code,jongchk]] of Object.entries(KINDS)){
   let rows;try{rows=await pages(token,session.fetch,pause,code,jongchk);}catch(e){errors[kind]=String(e?.code||e?.message||'FAILED').replace(/[^A-Z0-9_]/gi,'').slice(0,40);lists[kind]=prev?.lists?.[kind]||[];continue;}
   if(rows[0])sample[kind]=Object.keys(rows[0]).slice(0,20);
   const seen=new Set();lists[kind]=rows.map(r=>warnRow(r,kind)).filter(x=>x&&!seen.has(x.symbol)&&seen.add(x.symbol));
  }
  const total=Object.values(lists).reduce((a,l)=>a+l.length,0);if(!total||errors.warning)throw Error('MARKET_WARNINGS_'+(errors.warning||'EMPTY'));
  const fresh=Object.fromEntries(Object.keys(lists).filter(k=>!errors[k]).map(k=>[k,lists[k]])),released=[...diffReleased(prev?{lists:Object.fromEntries(Object.entries(prev.lists||{}).filter(([k])=>fresh[k]))}:null,fresh,date),...(prev?.released||[])].filter((x,i,a)=>a.findIndex(y=>y.symbol===x.symbol&&y.kind===x.kind&&y.releasedOn===x.releasedOn)===i).filter(x=>Date.parse(date)-Date.parse(x.releasedOn)<=KEEP_RELEASED*86400e3).slice(0,200);
  let kind=prev?.kind||null;try{kind=await fetchKindFlags(kindFetch);}catch(e){errors.kind=String(e?.message||'FAILED').replace(/[^A-Z0-9_]/gi,'').slice(0,40);}
  const value={version:1,date,asOf:new Date().toISOString(),source:'LS증권 t1405 투자경고/매매정지/투자위험/단기과열 · t1404 투자주의환기',lists,...(kind?{kind}:{}),released,errors,fields:sample};
  await put(env,ID,value);
  return {status:'collected',counts:Object.fromEntries(Object.entries(lists).map(([k,l])=>[k,l.length])),released:released.length};
 }catch(e){const err=String(e?.code||e?.message||'FAILED').replace(/[^A-Z0-9_]/gi,'').slice(0,60);await put(env,'market-warnings:error',{at:new Date().toISOString(),error:err}).catch(()=>{});return {status:'failed',error:err};}
 finally{if(session)await session.close();}
}
/** Attach the last 21 daily closes (KRX raw, trading days only) from the breadth price store. */
export async function attachCloses(env,v){
 const rows=[...(v.lists?.warning||[]),...(v.lists?.risk||[])];
 await Promise.all(rows.map(async x=>{
  const r=await get(env,'breadth-prices:'+x.symbol).catch(()=>null)||await get(env,'breadth-prices-q:'+x.symbol).catch(()=>null);
  const bars=Array.isArray(r?.bars)?r.bars.filter(b=>b&&/^\d{8}$/.test(b.date)&&b.close>0):[];
  if(bars.length)x.closes=bars.slice(-21).map(b=>[b.date.slice(0,4)+'-'+b.date.slice(4,6)+'-'+b.date.slice(6),b.close]);
 }));
 return v;
}
export async function readMarketWarnings(env){
 const v=await get(env,ID);if(v)return attachCloses(env,v);
 const e=await get(env,'market-warnings:error');return {status:'waiting',error:e?.error||null,at:e?.at||null};
}
