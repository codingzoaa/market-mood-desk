import {verifyAny,signingKeys} from './signing-keys.mjs';
import {rawFlows} from './details.mjs';
import {spotFromT1601,reconcileVenues} from './flow-venue-probe.mjs';
import {createCoordinatedSession} from './ls-session.mjs';
import {accessToken,tr,kst} from './ls.mjs';
const detailSQL="SELECT json_object('date',substr(id,9),'flows',json_extract(payload,'$.flows'),'flowsIntegrated',json_extract(payload,'$.flowsIntegrated'),'indices',json_object('KOSPI',json_object('value',json_extract(payload,'$.indices.KOSPI.value')),'KOSDAQ',json_object('value',json_extract(payload,'$.indices.KOSDAQ.value'))),'errors',json_extract(payload,'$.errors')) AS payload FROM state WHERE id >= 'details:' AND id < 'details;'";
const day=v=>/^\d{8}$/.test(String(v))?String(v).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):null;
const val=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v):null;
const put=(env,id,v)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(v)).run();
export function dailyReference(details,board){return details.flatMap(d=>{const f=d.flows?.segments?.[board],q=d.indices?.[board];return f&&q&&[f.individual,f.foreign,f.institution,q.value].every(Number.isFinite)&&!d.errors?.flows?[{date:d.date,index:q.value,individual:f.individual,foreign:f.foreign,institution:f.institution,asOf:d.flows.asOf,source:'LS증권 KRX · 일별 관측'}]:[];});}
export function normalizeDailyInvestor(rows,prices,references){
 if(!Array.isArray(rows)||!rows.length||!Array.isArray(prices)||!prices.length)throw Error('DAILY_HISTORY_EMPTY');
 const refs=new Map(references.map(r=>[r.date,r])),quotes=new Map(prices.map(p=>[day(p.date),val(p.close)])),turn=new Map(prices.map(p=>[day(p.date),val(p.value)])),groups=[['sa_08','individual'],['sa_17','foreign'],['sa_18','institution']];
 const overlap=rows.filter(r=>refs.has(day(r.date))&&groups.every(([k])=>val(r[k])!==null));
 const matches=factor=>overlap.filter(r=>groups.every(([k,key])=>Math.abs(val(r[k])*factor-refs.get(day(r.date))[key])<=Math.max(5,Math.abs(refs.get(day(r.date))[key])*.003)));
 const need=Math.min(2,overlap.length);if(!need)throw Error('DAILY_UNIT_REFERENCE_MISSING');
 const factors=[1,.01,.0001].filter(f=>matches(f).length>=need&&matches(f).some(r=>Math.abs(val(r.sa_08)*f)>10));if(factors.length!==1){const error=Error('DAILY_UNIT_UNVERIFIED');error.evidence=overlap.slice(-3).map(r=>({date:day(r.date),raw:groups.map(([k])=>val(r[k])),reference:groups.map(([,k])=>refs.get(day(r.date))[k])}));throw error;}
 const factor=factors[0],seen=new Set(),points=[];
 for(const r of rows){const date=day(r.date),index=quotes.get(date);if(!date||seen.has(date)||!index||!groups.every(([k])=>val(r[k])!==null))continue;seen.add(date);points.push({date,index,individual:val(r.sa_08)*factor,foreign:val(r.sa_17)*factor,institution:val(r.sa_18)*factor,...(val(r.sa_06)!==null?{pension:val(r.sa_06)*factor}:{}),...(turn.get(date)>0?{turnoverEok:Math.round(turn.get(date)/100)}:{}),source:'LS증권 KRX · t1665/t1617·t8429'});}
 if(!points.length)throw Error('DAILY_INDEX_MISSING');return {points:points.sort((a,b)=>a.date.localeCompare(b.date)),factor,referenceDates:matches(factor).map(r=>day(r.date))};
}
const INTEGRATED_KEY='investor-daily:integrated:v1';
const parties=['individual','foreign','institution'];
export function integratedDailyReference(details,board){return details.flatMap(d=>{const f=d.flowsIntegrated,q=d.indices?.[board],row=f?.segments?.[board];return f?.status==='verified'&&f.scope==='KRX+NXT'&&f.unit==='억원'&&f.date===d.date&&row&&q&&[...parties.map(k=>row[k]),q.value].every(Number.isFinite)?[{date:d.date,index:q.value,...row,asOf:f.asOf,scope:'KRX+NXT',verified:true,source:'LS t1601 K+N=U 검증 일별 관측'}]:[];});}
export function normalizeIntegratedInvestor(venues,prices,reference){
 const k=normalizeDailyInvestor(venues.K,prices,[reference.K]),u=normalizeDailyInvestor(venues.U,prices,[reference.U]);
 if(k.factor!==u.factor)throw Error('INTEGRATED_HISTORY_UNIT_MISMATCH');
 const nRows=new Map((venues.N||[]).map(r=>[day(r.date),r])),kRows=new Map(k.points.map(r=>[r.date,r]));
 const latest=nRows.get(reference.N.date),groups={individual:'sa_08',foreign:'sa_17',institution:'sa_18'};
 if(!latest||!parties.every(key=>val(latest[groups[key]])!==null&&Math.abs(val(latest[groups[key]])*u.factor-reference.N[key])<=Math.max(5,Math.abs(reference.N[key])*.003)))throw Error('NXT_HISTORY_REFERENCE_MISMATCH');
 const points=[];let distinct=false;
 for(const p of u.points){const a=kRows.get(p.date),b=nRows.get(p.date);if(!a||!b||!parties.every(key=>val(b[groups[key]])!==null))continue;
  const nxt=Object.fromEntries(parties.map(key=>[key,val(b[groups[key]])*u.factor]));
  if(!parties.every(key=>Math.abs(p[key]-a[key]-nxt[key])<=Math.max(5,Math.min(20,.003*(Math.abs(p[key])+Math.abs(a[key])+Math.abs(nxt[key]))))))continue;
  if(parties.some(key=>Math.abs(nxt[key])>=2))distinct=true;
  points.push({...p,scope:'KRX+NXT',verified:true,source:'LS t1665/t1617 K+N=U 일별 검증 · t8429 KRX 지수'});
 }
 if(!distinct||!points.length)throw Error('INTEGRATED_HISTORY_UNVERIFIED');
 return {points,factor:u.factor,referenceDates:u.referenceDates,verification:'K_PLUS_N_EQUALS_U'};
}
export async function readDailyInvestor(env,to){
 const saved=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(INTEGRATED_KEY).first(),cache=saved?JSON.parse(saved.payload):{};
 const raw=await env.DB.prepare(detailSQL+' AND substr(id,9)<=? ORDER BY id DESC LIMIT 260').bind(to).all();
 const details=raw.results.flatMap(r=>{try{return [JSON.parse(r.payload)];}catch{return [];}});
 const venue=await env.DB.prepare("SELECT payload FROM state WHERE id >= 'investor-flow-venue:' AND id < 'investor-flow-venue;' AND substr(id,21)<=? ORDER BY id DESC LIMIT 260").bind(to).all();
 const observations=venue.results.flatMap(r=>{try{const f=JSON.parse(r.payload);return [{date:f.date,flowsIntegrated:f,indices:details.find(d=>d.date===f.date)?.indices}];}catch{return [];}});
 const markets={};for(const board of ['KOSPI','KOSDAQ']){
  const map=new Map((cache.markets?.[board]?.points||[]).filter(p=>p.date<=to&&p.scope==='KRX+NXT'&&p.verified===true).map(p=>[p.date,p]));
  for(const p of integratedDailyReference([...details,...observations],board)){const old=map.get(p.date);if(!old||p.date===kst().date&&Date.parse(p.asOf)>Date.parse(cache.updatedAt||''))map.set(p.date,p);}
  markets[board]=[...map.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-120);
 }
 return {date:to,unit:'억원',scope:'KRX+NXT',indexScope:'KRX',markets,status:cache.status||'collecting',errors:cache.errors||{},updatedAt:cache.updatedAt||null,history:Object.fromEntries(['KOSPI','KOSDAQ'].map(b=>[b,{count:markets[b].length,referenceDates:cache.markets?.[b]?.referenceDates||[]}]))};
}
export async function collectDailyInvestor(env,{now=new Date(),openSession=createCoordinatedSession,pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 if(!env.LS_APP_KEY||!env.LS_APP_SECRET)return;
 const saved=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(INTEGRATED_KEY).first(),old=saved?JSON.parse(saved.payload):{};
 const stamp=Date.parse(old.checkedAt),clock=kst(now),finalized=old.status==='ready'&&old.updatedAt&&kst(new Date(old.updatedAt)).date===clock.date&&kst(new Date(old.updatedAt)).time>='2000';if(old.revision===1&&Number.isFinite(stamp)&&+now-stamp<(finalized?6*3600000:old.status==='ready'?300000:600000))return;
 const lease=String(+now+180000);await env.DB.prepare("INSERT OR IGNORE INTO state(id,payload) VALUES('investor-daily-lease','0')").run();if(!await env.DB.prepare("UPDATE state SET payload=? WHERE id='investor-daily-lease' AND CAST(payload AS INTEGER)<? RETURNING id").bind(lease,+now).first())return;
 let session;try{
  session=await openSession(env);const token=await accessToken(env,session.fetch,+now,false),request=async(code,input,continuation)=>{await pause(1100);return tr(token,code,input,continuation,session.fetch);};
  const spot={};for(const flag of ['K','N','U'])spot[flag]=spotFromT1601((await request('t1601',{gubun1:'2',gubun2:'2',gubun3:'',gubun4:'2',exchgubun:flag})).data);
  reconcileVenues(spot.K,spot.N,spot.U);
  const to=kst(now).date,from=new Date(+now-260*86400000).toISOString().slice(0,10),markets={...old.markets},errors={};
  for(const [board,market,code]of [['KOSPI','1','001'],['KOSDAQ','2','301']]){try{
   const prices=(await request('t8429',{shcode:code,gubun:'2',qrycnt:500,sdate:from.replaceAll('-',''),edate:to.replaceAll('-',''),cts_date:'',comp_yn:'N'})).data.t8429OutBlock1;
   const reference=Object.fromEntries(['K','N','U'].map(flag=>[flag,{date:to,...spot[flag][board]}]));
   const venues={};for(const flag of ['K','N','U']){try{venues[flag]=(await request('t1665',{market,upcode:code,gubun2:'1',gubun3:'1',from_date:from.replaceAll('-',''),to_date:to.replaceAll('-',''),exchgubun:flag})).data.t1665OutBlock1;}catch{venues[flag]=[];}}
   try{markets[board]=normalizeIntegratedInvestor(venues,prices,reference);}catch{
    for(const flag of ['K','N','U']){const data=new Map();let cts_date=' ',cts_time=' ',continuation;
     for(let i=0;i<8;i++){const r=await request('t1617',{gubun1:market,gubun2:'2',gubun3:'2',cts_date,cts_time,exchgubun:flag},continuation),list=r.data.t1617OutBlock1||[];for(const p of list)if(day(p.date)>=from)data.set(p.date,{date:p.date,sa_08:p.sv_08,sa_17:p.sv_17,sa_18:p.sv_18,sa_06:p.sv_06});const head=r.data.t1617OutBlock;if(data.size>=130||!list.length||day(list.at(-1)?.date)<from||!head?.cts_date||cts_date===head.cts_date&&cts_time===head.cts_time)break;cts_date=head.cts_date;cts_time=head.cts_time||' ';continuation=r.continuation;}venues[flag]=[...data.values()];
    }
    markets[board]=normalizeIntegratedInvestor(venues,prices,reference);
   }
  }catch(e){errors[board]=/^[A-Z0-9_]+$/.test(e.message)?e.message:'INTEGRATED_HISTORY_DELAYED';}}
  await put(env,INTEGRATED_KEY,{revision:1,scope:'KRX+NXT',markets,errors,status:Object.keys(errors).length?'partial':'ready',checkedAt:now.toISOString(),updatedAt:new Date().toISOString()});
 }catch(e){if(e?.code!=='LS_SESSION_BUSY')await put(env,INTEGRATED_KEY,{...old,status:'delayed',errors:{collection:/^[A-Z0-9_]+$/.test(e?.message||'')?e.message:'INTEGRATED_HISTORY_DELAYED'},checkedAt:now.toISOString()});}finally{if(session)await session.close();await env.DB.prepare("UPDATE state SET payload='0' WHERE id='investor-daily-lease' AND payload=?").bind(lease).run();}
}
const encoder=new TextEncoder();
const signKey=secret=>crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
export async function investorDailySignature(secret,time){return [...new Uint8Array(await crypto.subtle.sign('HMAC',await signKey(secret),encoder.encode('market-note/investor-daily/v1|POST|'+time)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
export async function handleCollectDailyInvestor(request,env){
 const time=request.headers.get('X-Investor-Time'),signature=request.headers.get('X-Investor-Signature');
 if(request.method!=='POST'||request.headers.has('Origin')||!signingKeys(env).length||!/^\d{13}$/.test(time||'')||Math.abs(Date.now()-Number(time))>300000||!/^[a-f0-9]{64}$/.test(signature||'')||!await verifyAny(env,k=>signKey(String(k).trim()),Uint8Array.from(signature.match(/../g).map(x=>parseInt(x,16))),encoder.encode('market-note/investor-daily/v1|POST|'+time)))return Response.json({error:'AUTH_REQUIRED'},{status:401});
 await collectDailyInvestor(env);const feed=await readDailyInvestor(env,kst().date);
 return Response.json({scope:feed.scope,status:feed.status,counts:Object.fromEntries(Object.entries(feed.markets).map(([k,v])=>[k,v.length])),errors:feed.errors});
}
