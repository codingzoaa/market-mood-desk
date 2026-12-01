import {accessToken,tr,kst,collectionFetch} from './ls.mjs';
import {createCoordinatedSession} from './ls-session.mjs';
import {marketSession} from '../shared/market-session.mjs';
import {sectorCandidate} from './stock-verification.mjs';

export const FRAMES=['15','60','240','D'];
export const matchesVwmaFrames=value=>Array.isArray(value)&&value.join(',')===FRAMES.join(',');
export const SERIES_POLICY='LS_U_COMPLETED_V1';
export function vwmaCollectionWindow(now=new Date()){const k=kst(now);return !['Sat','Sun'].includes(k.weekday)&&k.time>='0900'&&k.time<='2009';}
const KEY='vwma-scanner:v7', LENGTH=100, LIMIT=50, BATCH=5;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const read=async(env,key)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(key).first();return r?JSON.parse(r.payload):null;};
const save=(env,key,value)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(key,JSON.stringify(value)).run();
export function scannerCandidates(snap){
 const etfs=new Set((snap?.etfs||[]).map(s=>s.symbol));
 return (snap?.stocks||[]).filter(s=>sectorCandidate(s)&&!etfs.has(s.symbol)&&Number.isFinite(s.turnoverKRW)).sort((a,b)=>b.turnoverKRW-a.turnoverKRW||a.symbol.localeCompare(b.symbol)).slice(0,LIMIT);
}
export function normalizeBars(rows,frame,now){
 if(!Array.isArray(rows))throw Error('CHART_SHAPE');
 const k=kst(now), today=k.date.replaceAll('-',''), by=new Map();
 for(const r of rows){
  const d=String(r.date), t=frame==='D'?'153000':String(r.time);
  if(!/^\d{8}$/.test(d)||!/^\d{6}$/.test(t)||d>today||Number(t.slice(0,2))>23||Number(t.slice(2,4))>59||Number(t.slice(4))>59)throw Error('CHART_TIMESTAMP');
  const iso=d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6,8);
  if(frame==='D'&&d===today)continue; // use prior daily close throughout the session
  const clock=frame==='D'?marketSession(iso).close+'00':t;
  if(frame!=='D'&&(clock.slice(0,4)<marketSession(iso).open||clock.slice(0,4)>marketSession(iso).close))continue;
  const at=Date.parse(iso+'T'+clock.slice(0,2)+':'+clock.slice(2,4)+':'+clock.slice(4,6)+'+09:00');
  if(new Date(Date.parse(iso+'T00:00:00Z')).toISOString().slice(0,10)!==iso)throw Error('CHART_TIMESTAMP');
  if(!Number.isFinite(at)||at>now.getTime())continue;
  const p=Number(r.close),v=Number(r.jdiff_vol);
  if(r.close==null||r.jdiff_vol==null||String(r.close).trim()===''||String(r.jdiff_vol).trim()===''||!Number.isFinite(p)||p<=0||!Number.isFinite(v)||v<0)throw Error('CHART_VALUES');
  if(by.has(at))throw Error('CHART_DUPLICATE');
  by.set(at,{at,p,v,day:d,adjustmentRate:Number(r.rate||0)});
 }
 const sorted=[...by.values()].sort((a,b)=>a.at-b.at);
 // LS minute timestamp convention and partial-bar status must be live-verified.
 // Conservatively discard the newest same-day intraday bar.
 if(frame!=='D'&&sorted.at(-1)?.day===today)sorted.pop();
 if(frame!=='D'){const step=Number(frame)*60000,gaps=[];for(let i=1;i<sorted.length;i++){const a=sorted[i-1],b=sorted[i];if(a.day!==b.day)continue;const close=marketSession(b.day.slice(0,4)+'-'+b.day.slice(4,6)+'-'+b.day.slice(6)).close+'00';const label=new Date(b.at+9*3600000).toISOString().slice(11,19).replaceAll(':','');if(label!==close)gaps.push(b.at-a.at);}gaps.sort((a,b)=>a-b);const median=gaps[Math.floor(gaps.length/2)];if(gaps.length>=3&&median!==step){const error=Error('CHART_INTERVAL_MISMATCH');error.detail={requestedMinutes:Number(frame),medianMinutes:median/60000,pairs:gaps.length};throw error;}}
 return sorted;
}
// Integrated LS timestamps label candle ends, including partial candles with future ends.
export function normalizeIntegratedBars(rows,frame,now){
 if(!Array.isArray(rows))throw Error('CHART_SHAPE');
 const by=new Map(),today=kst(now).date.replaceAll('-','');
 for(const r of rows){
  const d=String(r.date),t=frame==='D'?'200000':String(r.time);
  if(!/^\d{8}$/.test(d)||!/^\d{6}$/.test(t)||Number(t.slice(0,2))>23||Number(t.slice(2,4))>59||Number(t.slice(4))>59)throw Error('CHART_TIMESTAMP');
  const date=d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6),at=Date.parse(date+'T'+t.slice(0,2)+':'+t.slice(2,4)+':'+t.slice(4)+'+09:00');
  if(!Number.isFinite(at)||new Date(at+9*3600000).toISOString().slice(0,10)!==date)throw Error('CHART_TIMESTAMP');
  if(d>today||at>+now||t<'080000'||t>'200000')continue;
  const p=Number(r.close),v=Number(r.jdiff_vol);
  if(r.close==null||r.jdiff_vol==null||!Number.isFinite(p)||p<=0||!Number.isFinite(v)||v<0)throw Error('CHART_VALUES');
  if(by.has(at))throw Error('CHART_DUPLICATE');
  by.set(at,{at,p,v,day:d,adjustmentRate:Number(r.rate||0)});
 }
 const bars=[...by.values()].sort((a,b)=>a.at-b.at);
 if(frame!=='D'){const gaps=[];for(let i=1;i<bars.length;i++){const a=bars[i-1],b=bars[i],label=x=>new Date(x.at+9*3600000).toISOString().slice(11,16).replace(':',''),date=b.day.slice(0,4)+'-'+b.day.slice(4,6)+'-'+b.day.slice(6),session=marketSession(date);if(a.day===b.day&&label(a)>=session.open&&label(b)<session.close)gaps.push(b.at-a.at);}gaps.sort((a,b)=>a-b);if(gaps.length>=3&&gaps[Math.floor(gaps.length/2)]!==Number(frame)*60000)throw Error('CHART_INTERVAL_MISMATCH');}
 return bars;
}
export function resampleSession(bars,date,frame){
 const m=marketSession(date),start=Date.parse(date+'T'+m.open.slice(0,2)+':'+m.open.slice(2)+'+09:00'),end=Date.parse(date+'T'+m.close.slice(0,2)+':'+m.close.slice(2)+'+09:00'),step=Number(frame)*60000,rows=bars.filter(b=>b.day===date.replaceAll('-','')).sort((a,b)=>a.at-b.at);
 if(!rows.length||rows[0].at>start+300000||rows.at(-1).at!==end)throw Error('CHART_SPECIAL_SESSION_INCOMPLETE');
 const groups=new Map();for(const b of rows){const n=Math.max(0,Math.ceil((b.at-start)/step)-1),at=Math.min(start+(n+1)*step,end),old=groups.get(at);groups.set(at,{...b,at,v:(old?.v||0)+b.v,adjustmentRate:old?.adjustmentRate||b.adjustmentRate||0});}return [...groups.values()];
}
export async function loadSessionBars(first,date,now,next){
 const wanted=date.replaceAll('-',''),unique=new Map(),seen=new Set();let page=first;
 for(let n=0;n<4;n++){
  for(const row of page?.data?.t8412OutBlock1||[]){if(row.date!==wanted)continue;const id=row.date+':'+row.time,old=unique.get(id);if(old&&(Number(old.close)!==Number(row.close)||Number(old.jdiff_vol)!==Number(row.jdiff_vol)))throw Error('CHART_DUPLICATE_CONFLICT');unique.set(id,row);}
  const bars=normalizeBars([...unique.values()],'5',now);
  try{resampleSession(bars,date,'240');return {bars,pages:n+1};}catch(error){if(error.message!=='CHART_SPECIAL_SESSION_INCOMPLETE')throw error;}
  const block=page?.data?.t8412OutBlock,dateCursor=String(block?.cts_date||'').trim(),timeCursor=String(block?.cts_time||'').trim(),cursor=dateCursor+':'+timeCursor;
  if(!/^\d{8}$/.test(dateCursor)||!timeCursor||seen.has(cursor))break;seen.add(cursor);page=await next(dateCursor,timeCursor,page.continuation);
 }
 throw Error('CHART_SPECIAL_SESSION_INCOMPLETE');
}
export function regularDailyBars(bars,now,{partialFirstDay=false}={}){
 const today=kst(now).date.replaceAll('-',''),groups=new Map();
 for(const b of bars){if(b.day===today)continue;const a=groups.get(b.day)||[];a.push(b);groups.set(b.day,a);}
 const out=[];
 for(const [day,values]of groups){const rows=values.sort((a,b)=>a.at-b.at),date=day.slice(0,4)+'-'+day.slice(4,6)+'-'+day.slice(6),m=marketSession(date),firstEnd=Number(m.open.slice(0,2))*60+Number(m.open.slice(2))+240,expectedFirst=String(Math.floor(firstEnd/60)).padStart(2,'0')+String(firstEnd%60).padStart(2,'0');
  const label=b=>new Date(b.at+9*3600000).toISOString().slice(11,16).replace(':','');
  // t8412 labels observed from LS: regular 240m bars end at 13:00 and
  // 15:30 (14:00 / 16:30 on the delayed session). Require the complete pair.
  if(partialFirstDay&&day===bars[0]?.day)continue;
  const labels=rows.map(label),complete=labels.length===2&&labels[0]===expectedFirst&&labels[1]===m.close||labels.length===3&&labels[0]===m.open&&labels[1]===expectedFirst&&labels[2]===m.close;if(!complete)continue;
  out.push({at:rows.at(-1).at,p:rows.at(-1).p,v:rows.reduce((a,b)=>a+b.v,0),day,adjustmentRate:rows.some(b=>b.adjustmentRate!==0)?1:0});
 }
 return out.sort((a,b)=>a.at-b.at);
}
export function summarize(bars,length=LENGTH){
 if(bars.length<length+1)return null;
 if(bars.slice(-length-1).some(b=>Number.isFinite(b.adjustmentRate)&&b.adjustmentRate!==0))throw Error('CORPORATE_ACTION_REVIEW');
 const gaps=[];
 for(let i=length-1;i<bars.length;i++){
  let pv=0,v=0;
  for(const b of bars.slice(i-length+1,i+1)){pv+=b.p*b.v;v+=b.v;}
  const vw=v>0?pv/v:null;
  gaps.push({at:bars[i].at,vw,gap:vw>0?(bars[i].p/vw-1)*100:null});
 }
 const last=gaps.at(-1),prev=gaps.at(-2);
 if(last.gap===null||prev.gap===null)return null;
 let crossAt=null;
 if(last.gap>=0)for(let i=gaps.length-1;i>0;i--){
  if(i<gaps.length-1&&gaps[i].gap<0)break;
  if(gaps[i].gap===null||gaps[i-1].gap===null)break;
  if(gaps[i].gap>=0&&gaps[i-1].gap<0){crossAt=new Date(gaps[i].at).toISOString();break;}
 }
 return {gap:last.gap,vwma:last.vw,state:last.gap>=0?(last.gap>prev.gap?3:2):(last.gap>prev.gap?1:0),barAt:new Date(last.at).toISOString(),crossAt};
}
export function classify(frames){
 if(FRAMES.some(f=>!frames[f]))return '데이터 부족';
 const key=FRAMES.map(f=>frames[f].gap>=0?'1':'0').join('');
 return ({'1000':'초기 반등','1100':'단기 전환','1110':'중기 전환','1111':'상승 정렬','1011':'눌림목 회복','0111':'눌림목 관찰','0000':'하락 정렬'})[key]||'혼합';
}
export async function readVwmaScanner(env){
 const data=await read(env,KEY);if(data)return data;
 return {date:null,asOf:null,frames:FRAMES,seriesPolicy:SERIES_POLICY,rows:[],status:'not_ready',source:'LS증권 통합 · VWMA 100'};
}

export async function collectVwmaScanner(env,{now=new Date(),clock=()=>new Date(),open=createCoordinatedSession,delay=wait,bootstrap=null}={}){
 const k=kst(now),date=bootstrap?.date||k.date,market=marketSession(k.date);
 if(bootstrap&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>k.date||!(Number.isInteger(bootstrap.offset)&&bootstrap.offset>=0&&bootstrap.offset<LIMIT&&bootstrap.offset%BATCH===0)))throw Error('BOOTSTRAP_INPUT');
 if(!env.LS_APP_KEY||!env.LS_APP_SECRET)return;
 if(!bootstrap&&!vwmaCollectionWindow(now))return;
 if(bootstrap&&!['Sat','Sun'].includes(k.weekday)&&k.time>=market.open&&k.time<=market.flowEnd)throw Error('BOOTSTRAP_OUTSIDE_SESSION_ONLY');
 const slot=Math.floor(now.getTime()/300000),inSlot=now.getTime()%300000;
 // Leave the clock-aligned quote/flow collectors a clear window on the shared key.
 if(!bootstrap&&(inSlot<15000||inSlot>=295000))return;
 let old=await readVwmaScanner(env);
 // A durable alarm makes several short passes within each five-minute slot.

 const record=await env.DB.prepare('SELECT payload FROM snapshots WHERE date=?').bind(date).first();
 if(!record)return;const snap=JSON.parse(record.payload);
 if(!String(snap.source).startsWith('LS증권 KRX'))return;
 const candidates=scannerCandidates(snap);
 if(!candidates.length)return;
 const rows=new Map((old.rows||[]).map(r=>[r.symbol,{...r,fresh:old.date===date&&r.fresh===true}]));
 const eligible=candidates.filter(s=>{const r=rows.get(s.symbol);return !r||((Date.parse(r.retryAt||'')||0)<=+now&&(r.fresh===false||Math.floor((Date.parse(r.checkedAt||'')||0)/300000)!==slot));});
 const selected=bootstrap?candidates.slice(bootstrap.offset,bootstrap.offset+BATCH):eligible.sort((a,b)=>(Date.parse(rows.get(a.symbol)?.lastAttemptAt||'')||0)-(Date.parse(rows.get(b.symbol)?.lastAttemptAt||'')||0)).slice(0,BATCH);
 if(!selected.length)return;
 let session,fetcher,token,broken=false,requestCount=0;
 const started=clock().getTime(),budget=bootstrap?90000:Math.min(25000,295000-inSlot);
 try{
  session=await open(env,{attempts:1});
  const nativeFetch=bootstrap?session.fetch:collectionFetch(session.fetch,clock,'2010');
  fetcher=(url,options={})=>{requestCount++;const remaining=budget-(clock().getTime()-started);if(remaining<250)throw Error('PASS_BUDGET');const signal=AbortSignal.timeout(Math.max(1,Math.min(8000,remaining)));return nativeFetch(url,{...options,signal:options.signal?AbortSignal.any([options.signal,signal]):signal});};
  token=await accessToken(env,fetcher,now.getTime(),false);
  const publish=async()=>save(env,KEY,{date,asOf:clock().toISOString(),slot:bootstrap?null:slot,frames:FRAMES,frameSet:FRAMES,seriesPolicy:SERIES_POLICY,status:bootstrap?'historical':'collecting',source:'LS증권 KRX·NXT 통합 · VWMA 100 · 완성 봉',historicalBootstrap:!!bootstrap,candidateCount:candidates.length,candidateLimit:LIMIT,targetIntervalMinutes:5,maxTargetMinutes:10,cacheMode:'incremental',lastPass:{at:clock().toISOString(),requests:requestCount,durationMs:clock().getTime()-started},coverage:{fresh:candidates.filter(s=>{const r=rows.get(s.symbol);return r?.fresh&&+clock()-Date.parse(r.checkedAt)<=600000;}).length,total:candidates.length},rows:candidates.map(s=>({...rows.get(s.symbol),symbol:s.symbol,name:s.name,market:s.market,turnoverKRW:s.turnoverKRW,changePct:rows.get(s.symbol)?.changePct??s.changePct,sector:s.themes?.[0]||'',frames:rows.get(s.symbol)?.frames||{},pattern:rows.get(s.symbol)?.pattern||'조회 대기'}))});
  await publish();
  for(const s of selected){
   if(broken||clock().getTime()-started>budget-2000||!bootstrap&&!vwmaCollectionWindow(clock()))break;
   const previous=rows.get(s.symbol),frames={...previous?.frames},errors={},diagnostics={};
   for(const f of FRAMES){
    if(broken||clock().getTime()-started>budget-1500||!bootstrap&&!vwmaCollectionWindow(clock())){errors[f]='PASS_BUDGET';break;}
    try{
     const cacheKey='vwma-bars:integrated:v1:'+s.symbol+':'+f,cached=await read(env,cacheKey);
     const checkpoint=kst(now).time>='2000'?'close':kst(now).time>='1530'?'after':'regular';
     const frameSlot=date+':'+checkpoint+':'+(f==='D'?'daily':Math.floor(+now/(Number(f)*60000)));
     if(!bootstrap&&cached?.date===date&&cached.slot===frameSlot&&(!cached.expiresAt||Date.parse(cached.expiresAt)>+now)&&Array.isArray(cached.bars)){const value=summarize(cached.bars);if(value)frames[f]={...value,samples:cached.bars.length};else errors[f]='INSUFFICIENT_BARS';diagnostics[f]={cache:true,count:cached.bars.length};continue;}
     const queryCount=f==='D'?120:cached?.bars?.length>=101&&+now-Date.parse(cached.savedAt)<86400000?Math.min(500,Math.max(20,Math.ceil((+now-Date.parse(cached.savedAt))/(Number(f)*60000))+4)):500;
     await delay(1100);
     const code=f==='D'?'t8451':'t8452';
     const body=f==='D'?{shcode:s.symbol,gubun:'2',qrycnt:120,sdate:'',edate:date.replaceAll('-',''),cts_date:'',comp_yn:'N',sujung:'N',exchgubun:'U'}:{shcode:s.symbol,ncnt:Number(f),qrycnt:queryCount,nday:'0',sdate:'',stime:'',edate:date.replaceAll('-',''),etime:'',cts_date:'',cts_time:'',comp_yn:'N',exchgubun:'U'};
     const response=await tr(token,code,body,undefined,fetcher),raw=response.data[code+'OutBlock1'],meta=response.data[code+'OutBlock'];
     diagnostics[f]={received:raw?.length,market:'U',session:meta?.s_time};
     let bars=normalizeIntegratedBars(raw,f,clock());
     if(f!=='D'&&queryCount<500&&cached?.bars){const merged=new Map(cached.bars.map(b=>[b.at,b]));for(const b of bars)merged.set(b.at,b);bars=[...merged.values()].sort((a,b)=>a.at-b.at).slice(-500);}
     const future=(raw||[]).map(r=>{const d=String(r.date),t=f==='D'?'200000':String(r.time);return Date.parse(d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6)+'T'+t.slice(0,2)+':'+t.slice(2,4)+':'+t.slice(4)+'+09:00');}).filter(at=>Number.isFinite(at)&&at>+clock()).sort((a,b)=>a-b);
     await save(env,cacheKey,{date,slot:frameSlot,savedAt:clock().toISOString(),expiresAt:future.length?new Date(future[0]).toISOString():null,bars});
     const value=summarize(bars);if(value)frames[f]={...value,samples:bars.length};else errors[f]='INSUFFICIENT_BARS';
     if(Number(meta?.jiclose)>0&&Number(meta?.diclose)>0)diagnostics[f].changePct=(Number(meta.diclose)/Number(meta.jiclose)-1)*100;
    }catch(e){if(e?.detail)diagnostics[f]={...diagnostics[f],validation:e.detail};errors[f]=/^[A-Z_0-9]+$/.test(e?.code||'')?e.code:/^(?:CHART_[A-Z_]+|CORPORATE_ACTION_REVIEW)$/.test(e?.message||'')?e.message:'CHART_UNAVAILABLE';if(/LS_TR_(?:TIMEOUT|NETWORK_FAILED|CONNECTION_FAILED|TLS_FAILED|DNS_FAILED|EDGE_INTERNAL|PORT_REJECTED|REQUEST_REJECTED)|LS_SESSION_|LS_TLS_|PASS_BUDGET/.test(e?.code||e?.message||'')){broken=true;break;}}
   }
   const success=FRAMES.every(f=>frames[f])&&!Object.keys(errors).length;
   const fetched=FRAMES.every(f=>diagnostics[f])&&Object.values(errors).every(e=>e==='INSUFFICIENT_BARS'||e==='INSUFFICIENT_REGULAR_DAYS');
   const failures=success?0:(previous?.failures||0)+1;
   rows.set(s.symbol,{changePct:FRAMES.map(f=>diagnostics[f]?.changePct).find(Number.isFinite)??previous?.changePct??s.changePct,frames,errors,diagnostics,fresh:success,fetchedAt:fetched?clock().toISOString():previous?.fetchedAt||null,checkedAt:success?clock().toISOString():previous?.checkedAt||null,lastAttemptAt:clock().toISOString(),retryAt:success?null:new Date(fetched?(Math.floor(+clock()/300000)+1)*300000:+clock()+Math.min(120000,30000*failures)).toISOString(),failures,pattern:classify(frames)});
   await publish();
  }
 }finally{if(session)await session.close();}
}
