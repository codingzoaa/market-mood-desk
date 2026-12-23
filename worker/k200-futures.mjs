// KOSPI200 선물(정규, 최근월물) 5분봉 수집 (2단계).
// TR(LS OPEN API 현행 문서 기준): t9943/t8467 지수선물마스터, t2111 선물/옵션현재가(전일종가·최종거래일), t8465 선물/옵션차트(N분), 대체 t2216 틱분별체결차트.
export const K200F_TR_VERSION=2;
// 수급 수집(collectDetails)·비차익(collectProgramFlow)과 별도의 잠금과 저장소를 쓴다. 실패해도 다른 수집을 멈추지 않는다.
import {marketSession} from '../shared/market-session.mjs';
import {accessToken,tr,kst,collectionFetch,LSFailure} from './ls.mjs';
import {createCoordinatedSession as createSession} from './ls-session.mjs';

export const K200F_TABLE='CREATE TABLE IF NOT EXISTS k200f_bar(date TEXT NOT NULL,code TEXT NOT NULL,time TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(date,code,time)) WITHOUT ROWID';
const ready=new WeakSet();
export async function ensureK200Table(env){if(ready.has(env.DB))return;await env.DB.prepare(K200F_TABLE).run();ready.add(env.DB);}
const pause=()=>new Promise(r=>setTimeout(r,1100));
const DAY_OPEN='0845',DAY_CLOSE='1545';
const toSec=t=>Number(t.slice(0,2))*3600+Number(t.slice(2,4))*60+Number(t.slice(4,6)||0);
const hm=s=>String(Math.floor(s/3600)).padStart(2,'0')+String(Math.floor(s%3600/60)).padStart(2,'0');
const num=v=>{if(v===''||v===null||v===undefined)return NaN;const n=Number(String(v).replaceAll(',',''));return Number.isFinite(n)?n:NaN;};
const kstIso=ms=>new Date(ms+9*3600000).toISOString().slice(0,19)+'+09:00';

/** t9943·t8467 응답에서 정규 KOSPI200 선물 최근월물을 고른다. 미니·스프레드는 제외. */
export function pickNearMonth(rows){
 if(!Array.isArray(rows))throw Error('K200F_MASTER_SHAPE');
 const c=rows.filter(r=>typeof r?.shcode==='string'&&/^[0-9A-Z]{8}$/.test(r.shcode)&&typeof r.hname==='string'&&!/미니|스프레드|SP/i.test(r.hname));
 if(!c.length)throw Error('K200F_MASTER_EMPTY');
 const r=c[0],previous=num(r.jnilclose);
 return {code:r.shcode,name:r.hname.trim(),previous:previous>0?previous:null,previousType:previous>0?'close':null};
}

/**
 * t8465·t2216 분봉 시각이 봉의 시작인지 끝인지를 실제 응답으로 판별한다.
 * 수신 시각보다 늦은 시각의 봉이 있으면 끝 시각 표기, 가장 최근 봉이 수신 시각 이전 5분 안에서 시작하면 시작 표기.
 */
export function detectLabel(rows,receivedSec,n=5){
 const ts=rows.map(r=>toSec(r.time)).filter(Number.isFinite);if(!ts.length)return null;const last=Math.max(...ts);
 if(last>receivedSec+5)return 'end';
 if(receivedSec-last<n*60)return 'start';
 return null;
}

/** 봉을 끝 시각(HHmm)으로 정규화한다. 다른 날짜·야간·미래·비정상 OHLC·중복은 거부한다. */
export function normalizeBars(rows,{date,receivedAt,label,n=5}){
 if(!Array.isArray(rows))throw Error('K200F_CHART_SHAPE');if(label!=='start'&&label!=='end')throw Error('K200F_LABEL_UNKNOWN');
 const ymd=date.replaceAll('-',''),recv=Date.parse(receivedAt),k=new Date(recv+9*3600000),recvSec=k.getUTCHours()*3600+k.getUTCMinutes()*60+k.getUTCSeconds();
 const out=new Map();
 for(const r of rows){
  if(String(r?.date)!==ymd||!/^\d{6}/.test(String(r?.time)))continue;
  const t=toSec(String(r.time)),endSec=label==='end'?t:t+n*60,startSec=endSec-n*60;
  if(startSec<toSec(DAY_OPEN+'00')||endSec>toSec(DAY_CLOSE+'00'))continue;
  const o=num(r.open),h=num(r.high),l=num(r.low),c=num(r.close),v=num(r.jdiff_vol);
  if(![o,h,l,c].every(x=>x>0)||h<Math.max(o,c,l)||l>Math.min(o,c,h))continue;
  if(startSec>recvSec)continue;// 미래 봉
  const time=hm(endSec);if(out.has(time))throw Error('K200F_DUPLICATE_BAR');
  out.set(time,{time,open:o,high:h,low:l,close:c,volume:Number.isFinite(v)?v:null,final:endSec<=recvSec,receivedAt:kstIso(recv),sourceTime:String(r.time)});
 }
 return [...out.values()].sort((a,b)=>a.time.localeCompare(b.time));
}

export function k200Window(now=new Date()){const d=kst(now);return !['Sat','Sun'].includes(d.weekday)&&d.time>=DAY_OPEN&&d.time<=marketSession(d.date).flowEnd;}

export async function saveBars(env,date,code,bars){
 await ensureK200Table(env);
 // 확정 봉을 미완성 봉으로 덮지 않는다.
 for(const b of bars)await env.DB.prepare("INSERT INTO k200f_bar(date,code,time,payload) VALUES(?,?,?,?) ON CONFLICT(date,code,time) DO UPDATE SET payload=excluded.payload WHERE NOT (json_extract(k200f_bar.payload,'$.final')=1 AND json_extract(excluded.payload,'$.final')=0)")
  .bind(date,code,b.time,JSON.stringify(b)).run();
}

export async function collectK200Futures(env,{now=new Date()}={}){
 if(!env.LS_APP_KEY||!env.LS_APP_SECRET||env.K200F_DISABLED==='1'||!k200Window(now))return {status:'skipped'};
 const day=kst(now),bucket=day.time.slice(0,2)+String(Math.floor(Number(day.time.slice(2))/5)*5).padStart(2,'0'),id='k200f:'+day.date;
 const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();let meta;try{meta=JSON.parse(row?.payload||'null');}catch{}
 // TR 구성이 바뀌면 예전 실패 상태만 지우고(월물·정상 데이터는 유지) 새 TR로 다시 시도한다.
 if(meta&&meta.trVersion!==K200F_TR_VERSION){for(const k of ['unavailable','quoteTried','quoteError','quoteFields','chartTried','chartTr','chartFields','lastRaw','masterTried','labelObserved'])delete meta[k];meta.errors={};meta.bucket=null;meta.trVersion=K200F_TR_VERSION;}
 if(meta?.bucket===bucket&&!meta?.errors?.chart)return {status:'fresh'};
 // 이 앱키에 선물·옵션 시세 TR 권한이 없으면(IGW00215) 그날은 더 호출하지 않는다(불필요한 요청 방지).
 if(meta?.unavailable&&env.K200F_RETRY!=='1')return {status:'unavailable'};
 await env.DB.prepare("INSERT OR IGNORE INTO state(id,payload) VALUES('k200f-lease','0')").run();const t0=Date.now(),lease=String(t0+180000);
 if(!await env.DB.prepare("UPDATE state SET payload=? WHERE id='k200f-lease' AND CAST(payload AS INTEGER) < ? RETURNING id").bind(lease,t0).first())return {status:'locked'};
 const next={date:day.date,session:'day',...(meta||{}),source:'LS증권 t9943·t2111·t8465 (5분)',trVersion:K200F_TR_VERSION,bucket,checkedAt:new Date().toISOString(),errors:{}};
 let session,bars=null;
 try{
  // 다른 LS 수집이 세션을 쓰는 중이면 잠시 기다렸다 다시 시도한다(최대 약 70초).
  for(let i=0;;i++){try{session=await createSession(env);break;}catch(e){if(e?.code!=='LS_SESSION_BUSY'||i>=6)throw e;await new Promise(r=>setTimeout(r,10000));}}
  const fetcher=collectionFetch(session.fetch,()=>new Date(),'1615'),token=await accessToken(env,fetcher,Date.now(),false),request=(c,b,cont)=>tr(token,c,b,cont,fetcher);
  // 월물은 하루 동안 고정한다(장중 접합 금지).
  if(!next.code){
   // 종목 마스터: t9943 우선, 실패 시 t8467(구분 F = 코스피200). 시도 결과를 기록한다.
   let rows=null;next.masterTried=[];
   for(const [code,gubun] of [['t9943',''],['t8467','F']]){
    try{const d=(await request(code,{gubun})).data,r=d[code+'OutBlock'];next.masterTried.push(code+':'+JSON.stringify(gubun)+':'+(Array.isArray(r)?r.length:'none'));if(Array.isArray(r)&&r.length){rows=r;next.masterTr=code;next.masterGubun=gubun;break;}}
    catch(e){next.masterTried.push(code+':'+JSON.stringify(gubun)+':'+(e instanceof LSFailure?e.code+(e.safeDetail?' '+String(e.safeDetail).slice(0,80):''):String(e.message).slice(0,40)));}
    await pause();
   }
   if(!rows)throw Error('K200F_MASTER_UNAVAILABLE');
   next.masterFields=Array.isArray(rows)&&rows[0]?Object.keys(rows[0]).slice(0,40):[];
   next.masterHead=Array.isArray(rows)?rows.slice(0,4).map(r=>({shcode:r.shcode,hname:r.hname,jnilclose:r.jnilclose})):[];
   Object.assign(next,pickNearMonth(rows),{expiry:null,pickedAt:new Date().toISOString()});
   await pause();
  }
  // 같은 월물의 전일 종가·최종거래일: t2111(하루 1회).
  if(next.previous==null&&!next.quoteTried){next.quoteTried=true;try{await pause();const q=(await request('t2111',{focode:next.code})).data.t2111OutBlock||{};const pc=num(q.jnilclose);
   if(String(q.focode||next.code)===next.code&&pc>0){next.previous=pc;next.previousType='close';}const lm=String(q.lastmonth||'');if(/^\d{8}$/.test(lm))next.expiry=lm.slice(0,4)+'-'+lm.slice(4,6)+'-'+lm.slice(6);next.quoteFields={jnilclose:q.jnilclose,recprice:q.recprice,lastmonth:q.lastmonth,jandatecnt:q.jandatecnt};}
   catch(e){next.quoteError=e instanceof LSFailure?e.code+(e.safeDetail?' '+String(e.safeDetail).slice(0,80):''):String(e.message).slice(0,60);}}
  const ymd=day.date.replaceAll('-','');let rows=null,receivedAt;next.chartTried=[];
  // 분봉: t8465(N분, ncnt=5) 우선, 실패 시 t2216(cgubun B, bgubun 5).
  for(const [code,body] of [['t8465',{shcode:next.code,ncnt:5,qrycnt:100,nday:'0',sdate:ymd,stime:'',edate:ymd,etime:'',cts_date:'',cts_time:'',comp_yn:'N'}],['t2216',{focode:next.code,cgubun:'B',bgubun:5,cnt:100}]]){
   if(next.chartTr&&next.chartTr!==code)continue;
   try{await pause();receivedAt=new Date().toISOString();const d=(await request(code,body)).data,r=d[code+'OutBlock1'];next.chartTried.push(code+':'+(Array.isArray(r)?r.length:'none'));
    if(Array.isArray(r)){rows=code==='t2216'?r.map(x=>({date:ymd,time:String(x.chetime||''),open:x.open,high:x.high,low:x.low,close:x.price,jdiff_vol:x.cvolume})):r;next.chartTr=code;next.chartFields=r[0]?Object.keys(r[0]).slice(0,30):[];next.lastRaw=r.slice(0,2).concat(r.slice(-2)).map(x=>({date:x.date,time:x.time||x.chetime,close:x.close||x.price}));break;}}
   catch(e){next.chartTried.push(code+':'+(e instanceof LSFailure?e.code+(e.safeDetail?' '+String(e.safeDetail).slice(0,80):''):String(e.message).slice(0,40)));}
  }
  if(!rows){if(next.chartTried.length&&next.chartTried.every(x=>x.includes('IGW00215')))next.unavailable='IGW00215';throw Error('K200F_CHART_UNAVAILABLE');}
  const k=new Date(Date.parse(receivedAt)+9*3600000),recvSec=k.getUTCHours()*3600+k.getUTCMinutes()*60+k.getUTCSeconds();
  const today=rows.filter(r=>String(r.date)===ymd);
  const label=env.K200F_BAR_LABEL==='start'||env.K200F_BAR_LABEL==='end'?env.K200F_BAR_LABEL:detectLabel(today,recvSec);
  next.labelObserved=detectLabel(today,recvSec);
  if(!label)throw Error('K200F_LABEL_UNKNOWN');next.barLabel=label;
  bars=normalizeBars(rows,{date:day.date,receivedAt,label});next.receivedAt=receivedAt;next.barCount=bars.length;
 }catch(e){if(e?.code==='LS_SESSION_BUSY'){await env.DB.prepare("UPDATE state SET payload='0' WHERE id='k200f-lease' AND payload=?").bind(lease).run();await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind('k200f-status',JSON.stringify({at:new Date().toISOString(),status:'busy'})).run();return {status:'busy'};}next.errors.chart=e instanceof LSFailure?e.code+(e.safeDetail?' '+String(e.safeDetail).slice(0,80):''):String(e.message).slice(0,80);}
 finally{if(session)await session.close();}
 try{
  if(bars&&bars.length&&next.code)await saveBars(env,day.date,next.code,bars);
  await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(next)).run();
 }finally{await env.DB.prepare("UPDATE state SET payload='0' WHERE id='k200f-lease' AND payload=?").bind(lease).run();}
 return {status:next.errors.chart?'error':'ok',bars:bars?.length||0};
}

/** API 노출: 당일 메타 + 봉. 원본 응답 전문·토큰은 포함하지 않는다. */
export async function readK200Futures(env,date){
 try{
  const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('k200f:'+date).first();if(!row)return null;const m=JSON.parse(row.payload);
  let bars=[];if(m.code){await ensureK200Table(env);const r=await env.DB.prepare('SELECT payload FROM k200f_bar WHERE date=? AND code=? ORDER BY time').bind(date,m.code).all();bars=(r.results||[]).map(x=>JSON.parse(x.payload));}
  return {code:m.code||null,name:m.name||null,unavailable:m.unavailable||null,expiry:m.expiry??null,previous:m.previous??null,previousType:m.previousType??null,session:'day',barLabel:m.barLabel||null,checkedAt:m.checkedAt||null,source:m.source,errors:m.errors||{},bars};
 }catch(e){return {error:String(e?.message||e).slice(0,120)};}
}
