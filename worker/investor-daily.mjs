import {rawFlows} from './details.mjs';
import {createCoordinatedSession} from './ls-session.mjs';
import {accessToken,tr,kst} from './ls.mjs';
const detailSQL="SELECT json_object('date',substr(id,9),'flows',json_extract(payload,'$.flows'),'indices',json_object('KOSPI',json_object('value',json_extract(payload,'$.indices.KOSPI.value')),'KOSDAQ',json_object('value',json_extract(payload,'$.indices.KOSDAQ.value'))),'errors',json_extract(payload,'$.errors')) AS payload FROM state WHERE id >= 'details:' AND id < 'details;'";
const day=v=>/^\d{8}$/.test(String(v))?String(v).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):null;
const val=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v):null;
const put=(env,id,v)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(v)).run();
export function dailyReference(details,board){return details.flatMap(d=>{const f=d.flows?.segments?.[board],q=d.indices?.[board];return f&&q&&[f.individual,f.foreign,f.institution,q.value].every(Number.isFinite)&&!d.errors?.flows?[{date:d.date,index:q.value,individual:f.individual,foreign:f.foreign,institution:f.institution,asOf:d.flows.asOf,source:'LS증권 KRX · 일별 관측'}]:[];});}
export function normalizeDailyInvestor(rows,prices,references){
 if(!Array.isArray(rows)||!rows.length||!Array.isArray(prices)||!prices.length)throw Error('DAILY_HISTORY_EMPTY');
 const refs=new Map(references.map(r=>[r.date,r])),quotes=new Map(prices.map(p=>[day(p.date),val(p.close)])),groups=[['sa_08','individual'],['sa_17','foreign'],['sa_18','institution']];
 const overlap=rows.filter(r=>refs.has(day(r.date))&&groups.every(([k])=>val(r[k])!==null));
 const matches=factor=>overlap.filter(r=>groups.every(([k,key])=>Math.abs(val(r[k])*factor-refs.get(day(r.date))[key])<=Math.max(5,Math.abs(refs.get(day(r.date))[key])*.003)));
 const need=Math.min(2,overlap.length);if(!need)throw Error('DAILY_UNIT_REFERENCE_MISSING');
 const factors=[1,.01,.0001].filter(f=>matches(f).length>=need&&matches(f).some(r=>Math.abs(val(r.sa_08)*f)>10));if(factors.length!==1){const error=Error('DAILY_UNIT_UNVERIFIED');error.evidence=overlap.slice(-3).map(r=>({date:day(r.date),raw:groups.map(([k])=>val(r[k])),reference:groups.map(([,k])=>refs.get(day(r.date))[k])}));throw error;}
 const factor=factors[0],seen=new Set(),points=[];
 for(const r of rows){const date=day(r.date),index=quotes.get(date);if(!date||seen.has(date)||!index||!groups.every(([k])=>val(r[k])!==null))continue;seen.add(date);points.push({date,index,individual:val(r.sa_08)*factor,foreign:val(r.sa_17)*factor,institution:val(r.sa_18)*factor,source:'LS증권 KRX · t1665/t1617·t8429'});}
 if(!points.length)throw Error('DAILY_INDEX_MISSING');return {points:points.sort((a,b)=>a.date.localeCompare(b.date)),factor,referenceDates:matches(factor).map(r=>day(r.date))};
}
export async function readDailyInvestor(env,to){
 const saved=await env.DB.prepare("SELECT payload FROM state WHERE id='investor-daily:v1'").first(),cache=saved?JSON.parse(saved.payload):{};
 const raw=await env.DB.prepare(detailSQL+' AND id<=? ORDER BY id DESC LIMIT 260').bind('details:'+to).all();const details=raw.results.flatMap(r=>{try{return [JSON.parse(r.payload)];}catch{return [];}});
 const markets={};for(const board of ['KOSPI','KOSDAQ']){const map=new Map((cache.markets?.[board]?.points||[]).filter(p=>p.date<=to).map(p=>[p.date,p]));for(const p of dailyReference(details,board))if(!map.has(p.date)||(p.date===kst().date&&Date.parse(p.asOf)>Date.parse(cache.updatedAt||'')))map.set(p.date,p);markets[board]=[...map.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-120);}
 return {date:to,unit:'억원',scope:'KRX',markets,status:cache.status||'collecting',errors:cache.errors||{},diagnostics:cache.diagnostics||{},history:Object.fromEntries(['KOSPI','KOSDAQ'].map(b=>[b,{count:cache.markets?.[b]?.points?.length||0,referenceDates:cache.markets?.[b]?.referenceDates||[]}])),updatedAt:cache.updatedAt||null};
}
export async function collectDailyInvestor(env,{now=new Date(),openSession=createCoordinatedSession}={}){
 if(!env.LS_APP_KEY||!env.LS_APP_SECRET)return;
 const saved=await env.DB.prepare("SELECT payload FROM state WHERE id='investor-daily:v1'").first(),old=saved?JSON.parse(saved.payload):{};
 const stamp=Date.parse(old.checkedAt);if(old.revision===2&&Number.isFinite(stamp)&&+now-stamp<(old.status==='ready'?6*3600000:600000))return;
 const lease=String(+now+120000);await env.DB.prepare("INSERT OR IGNORE INTO state(id,payload) VALUES('investor-daily-lease','0')").run();if(!await env.DB.prepare("UPDATE state SET payload=? WHERE id='investor-daily-lease' AND CAST(payload AS INTEGER)<? RETURNING id").bind(lease,+now).first())return;
 let session;try{
  const raw=await env.DB.prepare(detailSQL+' ORDER BY id DESC LIMIT 30').all(),details=raw.results.map(r=>JSON.parse(r.payload));
  session=await openSession(env);const token=await accessToken(env,session.fetch,+now,false),request=async(code,input,continuation)=>{await new Promise(r=>setTimeout(r,1100));return tr(token,code,input,continuation,session.fetch);};
  let direct;try{direct=rawFlows((await request('t1601',{gubun1:'2',gubun2:'2',gubun3:'',gubun4:'2',exchgubun:'K'})).data);}catch{}
  const to=kst(now).date,from=new Date(+now-260*86400000).toISOString().slice(0,10),markets={...old.markets},errors={},diagnostics={};
  for(const [board,market,code]of [['KOSPI','1','001'],['KOSDAQ','2','301']]){try{
   let rows=(await request('t1665',{market,upcode:code,gubun2:'1',gubun3:'1',from_date:from.replaceAll('-',''),to_date:to.replaceAll('-',''),exchgubun:'K'})).data.t1665OutBlock1;
   if(!rows?.length){const data=new Map();let cts_date=' ',cts_time=' ',continuation;for(let i=0;i<8;i++){const r=await request('t1617',{gubun1:market,gubun2:'2',gubun3:'2',cts_date,cts_time,exchgubun:'K'},continuation);const list=r.data.t1617OutBlock1||[];for(const p of list)if(day(p.date)>=from)data.set(p.date,{date:p.date,sa_08:p.sv_08,sa_17:p.sv_17,sa_18:p.sv_18});const head=r.data.t1617OutBlock;if(data.size>=130||!list.length||day(list.at(-1)?.date)<from||!head?.cts_date)break;if(cts_date===head.cts_date&&cts_time===head.cts_time)break;cts_date=head.cts_date;cts_time=head.cts_time||' ';continuation=r.continuation;}rows=[...data.values()];}
   const prices=(await request('t8429',{shcode:code,gubun:'2',qrycnt:500,sdate:from.replaceAll('-',''),edate:to.replaceAll('-',''),cts_date:'',comp_yn:'N'})).data.t8429OutBlock1;
   markets[board]=normalizeDailyInvestor(rows,prices,direct?.[board]?[{date:to,...direct[board]}]:dailyReference(details,board));
  }catch(e){if(e.evidence)diagnostics[board]=e.evidence;errors[board]=/^[A-Z0-9_]+$/.test(e.message)?e.message:'DAILY_HISTORY_DELAYED';}}
  await put(env,'investor-daily:v1',{revision:2,markets,errors,diagnostics,status:Object.keys(errors).length?'partial':'ready',checkedAt:now.toISOString(),updatedAt:new Date().toISOString()});
 }catch(e){if(e?.code!=='LS_SESSION_BUSY')await put(env,'investor-daily:v1',{...old,status:'delayed',checkedAt:now.toISOString()});}finally{if(session)await session.close();await env.DB.prepare("UPDATE state SET payload='0' WHERE id='investor-daily-lease' AND payload=?").bind(lease).run();}
}
