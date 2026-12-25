import {createCoordinatedSession as createSession} from './ls-session.mjs';
import {accessToken,tr,number,kst} from './ls.mjs';
import {readAdjustments,applyAdjustment} from './price-adjust.mjs';
const HIST=300,FEED=65,METHOD='LS_KRX_DAILY_RAW_CLOSE_V2_300D',QP='breadth-prices-q:',pref=m=>m==='KOSDAQ'?QP:'breadth-prices:';
const key='breadth-close:progress',pause=()=>new Promise(r=>setTimeout(r,1150));
const put=(env,id,value)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(value)).run();
const get=async(env,id)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();return r?JSON.parse(r.payload):null;};
export function breadthCloseWindow(now=new Date()){const d=kst(now);return !['Sat','Sun'].includes(d.weekday)&&d.time>='1640'&&d.time<='2355';}
export function breadthMaster(rows){if(!Array.isArray(rows))throw Error('BREADTH_MASTER_SHAPE');const seen=new Set();const symbols=[];for(const r of rows){const code=String(r.shcode||'');if(String(r.gubun)!=='1'||String(r.etfgubun)!=='0'||!/^[0-9A-Z]{6}$/.test(code))continue;if(seen.has(code))throw Error('BREADTH_MASTER_DUPLICATE');seen.add(code);symbols.push(code);}if(symbols.length<700||symbols.length>1500)throw Error('BREADTH_MASTER_COVERAGE');return symbols.sort();}
// KOSPI keeps the original filter; KOSDAQ is added with its own coverage bounds.
export function breadthUniverse(rows){if(!Array.isArray(rows))throw Error('BREADTH_MASTER_SHAPE');const kospi=breadthMaster(rows),seen=new Set(kospi),kosdaq=[],names={};
 for(const r of rows){const code=String(r.shcode||'');if(/^[0-9A-Z]{6}$/.test(code)&&typeof r.hname==='string')names[code]=r.hname.trim().slice(0,40);if(String(r.gubun)!=='2'||String(r.etfgubun)!=='0'||String(r.spac_gubun||'N')==='Y'||!/^[0-9A-Z]{6}$/.test(code))continue;if(seen.has(code))throw Error('BREADTH_MASTER_DUPLICATE');seen.add(code);kosdaq.push(code);}
 if(kosdaq.length<900||kosdaq.length>2400)throw Error('BREADTH_MASTER_COVERAGE_KOSDAQ');const markets={};kospi.forEach(c=>markets[c]='KOSPI');kosdaq.sort().forEach(c=>markets[c]='KOSDAQ');return {symbols:[...kospi,...kosdaq.sort()],markets,names};}
/** 권리락(액면분할·무상증자 등)이 난 종목: LS 기준가(현재가에서 전일대비를 뺀 값)가 저장된 직전 종가와 다르면 수정주가를 다시 받아야 합니다. */
export function exRightsSymbols(previous,rows,date){const day=date.replaceAll('-',''),out=[];for(const r of rows){const price=Number(r.price),diff=Math.abs(Number(r.change)),sign=String(r.sign??'');if(!(price>0)||r.change==null||!Number.isFinite(diff)||!/^[1-5]$/.test(sign))continue;
  const base=price+(sign<='2'?-diff:sign>='4'?diff:0),last=(previous[r.shcode]?.bars||[]).filter(b=>b.date<day&&b.close>0).at(-1);if(base>0&&last&&Math.abs(base/last.close-1)>.005)out.push(r.shcode);}return out;}
const optPx=v=>{const n=Number(v);return Number.isFinite(n)&&n>0&&n<1e9?n:null;};
// 고가·저가는 있으면 함께 보관합니다(개인 노트의 장중 도달 확인용). 없으면 종가만 둡니다.
const withHL=(bar,r)=>{const h=optPx(r?.high),l=optPx(r?.low);if(h)bar.high=h;if(l)bar.low=l;return bar;};
export function breadthBars(rows,date){if(!Array.isArray(rows))throw Error('BREADTH_HISTORY_SHAPE');const seen=new Set();return rows.map(r=>{const d=String(r.date||'');if(!/^\d{8}$/.test(d)||d>date.replaceAll('-','')||!Number.isFinite(Date.parse(d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6)+'T00:00:00Z'))||new Date(d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6)+'T00:00:00Z').toISOString().slice(0,10).replaceAll('-','')!==d||seen.has(d))throw Error('BREADTH_HISTORY_DATE');seen.add(d);const close=number(r.close,0,1e9),volume=number(r.jdiff_vol,0,1e14);if(volume>0&&close<=0)throw Error('BREADTH_HISTORY_PRICE');return withHL({date:d,close,volume},r);}).sort((a,b)=>a.date.localeCompare(b.date)).slice(-HIST);}
export function appendBreadthQuotes(previous,rows,symbols,date,markets={}){if(!Array.isArray(rows)||rows.length!==symbols.length)throw Error('BREADTH_BULK_COVERAGE');const wanted=new Set(symbols),out=[];for(const r of rows){if(!wanted.delete(r.shcode))throw Error('BREADTH_BULK_SYMBOL');const close=number(r.price,0,1e9),volume=number(r.volume,0,1e14);if(close<=0&&volume>0)throw Error('BREADTH_BULK_PRICE');const map=new Map((previous[r.shcode]?.bars||[]).map(p=>[p.date,p]));map.set(date.replaceAll('-',''),withHL({date:date.replaceAll('-',''),close,volume},r));out.push({symbol:r.shcode,market:markets[r.shcode]||previous[r.shcode]?.market||'KOSPI',collectedFor:date,bars:[...map.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-HIST)});}return out;}
export async function collectBreadthClose(env){
 if(!breadthCloseWindow()||!env.LS_APP_KEY||!env.LS_APP_SECRET)return 0;const date=kst().date;let p=await get(env,key);if(p?.date!==date)p=null;if(p?.date===date&&['COMPLETE','MARKET_CLOSED'].includes(p.status))return 0;
 const now=Date.now(),lease=String(now+150000);await env.DB.prepare("INSERT OR IGNORE INTO state(id,payload) VALUES('breadth-close:lease','0')").run();const lock=await env.DB.prepare("UPDATE state SET payload=? WHERE id='breadth-close:lease' AND CAST(payload AS INTEGER)<? RETURNING id").bind(lease,now).first();if(!lock)return 20000;
 let session,stage='AUTH';try{
  session=await createSession(env);const token=await accessToken(env,session.fetch,Date.now(),false),request=async(code,input)=>{await pause();return tr(token,code,input,undefined,session.fetch);};
  if(p?.date!==date||!Array.isArray(p?.symbols)||!Array.isArray(p?.indices)){
   stage='TRADING_DATE';const sample=await request('t8410',{shcode:'005930',gubun:'2',qrycnt:2,sdate:'',edate:date.replaceAll('-',''),cts_date:'',comp_yn:'N',sujung:'N'});
   if(sample.data.t8410OutBlock1?.map(r=>r.date).sort().at(-1)!==date.replaceAll('-','')){await put(env,key,{date,status:'MARKET_CLOSED',checkedAt:new Date().toISOString()});return 0;}
   stage='INDEX';const index=await request('t8429',{shcode:'001',gubun:'2',qrycnt:HIST,sdate:'',edate:date.replaceAll('-',''),cts_date:'',comp_yn:'N'});const indices=(index.data.t8429OutBlock1||[]).map(r=>({date:String(r.date),close:number(r.close,1,1e7)})).sort((a,b)=>a.date.localeCompare(b.date));if(indices.at(-1)?.date!==date.replaceAll('-',''))throw Error('BREADTH_INDEX_DATE');
   const quote=(await request('t1511',{upcode:'001'})).data.t1511OutBlock;const close=number(quote?.pricejisu,1,1e7);if(Math.abs(close-indices.at(-1).close)>.011)throw Error('BREADTH_INDEX_MISMATCH');const indexVerification={method:'T8429_VS_T1511_AFTER_CLOSE',date,close,observedAt:new Date().toISOString()};
   stage='INDEX_KOSDAQ';const qIndex=await request('t8429',{shcode:'301',gubun:'2',qrycnt:HIST,sdate:'',edate:date.replaceAll('-',''),cts_date:'',comp_yn:'N'});const kosdaqIndices=(qIndex.data.t8429OutBlock1||[]).map(r=>({date:String(r.date),close:number(r.close,1,1e7)})).sort((a,b)=>a.date.localeCompare(b.date));if(kosdaqIndices.at(-1)?.date!==date.replaceAll('-',''))throw Error('BREADTH_KOSDAQ_INDEX_DATE');
   stage='MASTER';const master=await request('t8436',{gubun:'0'}),{symbols,markets,names}=breadthUniverse(master.data.t8436OutBlock),last=await get(env,'breadth-close:last');
   p={date,status:'RUNNING',mode:last?.method===METHOD&&last?.date?.replaceAll('-','')===indices.at(-2)?.date?'bulk':'seed',symbols,markets,names,next:0,total:symbols.length,indices,kosdaqIndices,indexVerification,startedAt:new Date().toISOString(),checkedAt:new Date().toISOString(),method:METHOD};await put(env,key,p);
  }
  p.status='RUNNING';delete p.code;stage=p.mode==='seed'?'SEED_HISTORY':'BULK_CLOSE';
  if(p.mode==='seed'){
   for(let j=0;j<15&&p.next<p.total;j++){
    const symbol=p.symbols[p.next],market=p.markets?.[symbol]||'KOSPI',old=await get(env,pref(market)+symbol);
    if(old?.collectedFor!==date||(old.bars?.length||0)<Math.min(HIST,200)){const result=await request('t8410',{shcode:symbol,gubun:'2',qrycnt:HIST,sdate:'',edate:date.replaceAll('-',''),cts_date:'',comp_yn:'N',sujung:'N'});const bars=breadthBars(result.data.t8410OutBlock1,date);await put(env,pref(market)+symbol,{symbol,market,collectedFor:date,bars});}
    p.next++;if(p.next%5===0)await put(env,key,{...p,checkedAt:new Date().toISOString()});
   }
  }else{
   for(let j=0;j<5&&p.next<p.total;j++){
    const symbols=p.symbols.slice(p.next,p.next+50),previous={},mk=s_=>p.markets?.[s_]||'KOSPI';const saved=await env.DB.prepare('SELECT payload FROM state WHERE id IN ('+symbols.map(()=>'?').join(',')+')').bind(...symbols.map(symbol=>pref(mk(symbol))+symbol)).all();for(const row of saved.results){const value=JSON.parse(row.payload);previous[value.symbol]=value;}
    const result=await request('t8407',{nrec:symbols.length,shcode:symbols.join('')}),items=appendBreadthQuotes(previous,result.data.t8407OutBlock1,symbols,date,p.markets||{});p.exRights=[...(p.exRights||[]),...exRightsSymbols(previous,result.data.t8407OutBlock1,date)].slice(0,400);
    // 새로 들어온 종목(영문 섞인 코드 등)은 일봉 이력이 없으므로 마지막에 따로 채웁니다.
    p.fill=p.fill||[];for(const it of items)if(it.bars.length<20&&!p.fill.includes(it.symbol)&&p.fill.length<400)p.fill.push(it.symbol);await env.DB.prepare('INSERT INTO state(id,payload) VALUES '+items.map(()=>'(?,?)').join(',')+' ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(...items.flatMap(item=>[pref(item.market)+item.symbol,JSON.stringify(item)])).run();p.next+=symbols.length;await put(env,key,{...p,checkedAt:new Date().toISOString()});
   }
  }
  if(kst().date!==date)throw Error('BREADTH_DAY_CHANGED');p.checkedAt=new Date().toISOString();
  if(p.next===p.total&&p.fill?.length){stage='BACKFILL';
   for(let j=0;j<15&&p.fill.length;j++){const symbol=p.fill[0],market=p.markets?.[symbol]||'KOSPI';
    try{const result=await request('t8410',{shcode:symbol,gubun:'2',qrycnt:HIST,sdate:'',edate:date.replaceAll('-',''),cts_date:'',comp_yn:'N',sujung:'N'});const bars=breadthBars(result.data.t8410OutBlock1,date);if(bars.length)await put(env,pref(market)+symbol,{symbol,market,collectedFor:date,bars});}catch(e){if(/TIMEOUT|NETWORK_FAILED|CONNECTION_FAILED/.test(String(e.code||e.message)))throw e;}
    p.fill.shift();}
   await put(env,key,{...p,checkedAt:new Date().toISOString()});if(p.fill.length)return 1000;}
  if(p.next===p.total){stage='STATS';await buildStockStats(env,p);p.status='COMPLETE';p.completedAt=p.checkedAt;await put(env,'breadth-close:last',p);}
  await put(env,key,p);return p.status==='COMPLETE'?0:1000;
 }catch(e){await put(env,key,{...p,date,status:'FAILED',stage,checkedAt:new Date().toISOString(),code:String(e.code||e.message).replace(/[^A-Z0-9_]/g,'').slice(0,80)});return /TIMEOUT|NETWORK_FAILED|CONNECTION_FAILED/.test(String(e.code||e.message))?10000:60000;}
 finally{if(session)await session.close();await env.DB.prepare("UPDATE state SET payload='0' WHERE id='breadth-close:lease' AND payload=?").bind(lease).run();}
}
export async function breadthCloseFeed(env){
 const p=await get(env,key),last=await get(env,'breadth-close:last');const progress=p?{date:p.date,status:p.status,mode:p.mode,received:p.next||0,total:p.total||0,checkedAt:p.checkedAt,stage:p.stage,code:p.code}:{status:'PENDING'};
 if(!last)return {progress,record:null};const rows=await env.DB.prepare("SELECT payload FROM state WHERE id >= 'breadth-prices:' AND id < 'breadth-prices;' ORDER BY id").all(),allowed=new Set(last.symbols),kospi=new Set(last.symbols.filter(s_=>(last.markets?.[s_]||'KOSPI')==='KOSPI')),records=rows.results.flatMap(r=>{try{const x=JSON.parse(r.payload);const ld=last.date.replaceAll('-',''),bars=(x.bars||[]).filter(b=>String(b.date).replaceAll('-','')<=ld);return allowed.has(x.symbol)&&kospi.has(x.symbol)&&x.collectedFor>=last.date&&String(bars.at(-1)?.date||'').replaceAll('-','')===ld?[{...x,collectedFor:last.date,bars:bars.slice(-FEED)}]:[];}catch{return [];}});
 if(records.length!==kospi.size)return {progress,record:null};return {progress,record:{date:last.date,status:'COMPLETE',method:last.method,mode:last.mode,unit:'KRW',source:'LS증권 KRX · t8436 시장 전체 · t8410 무수정 일봉 / t8407 마감 시세 · t8429 코스피',observedAt:last.completedAt,expected:kospi.size,indexVerification:last.indexVerification,indices:(last.indices||[]).slice(-90),stocks:records}};
}

// 20-day-high drawdown, rebound from the 52-week low, worst peak-to-trough fall in 52 weeks, and a 60-day path (every 3rd close).
export function closeShape(c){const w=c.slice(-250),last=c.at(-1),h20=Math.max(...c.slice(-20)),lo=Math.min(...w);let pk=0,mdd=0;for(const v of w){pk=Math.max(pk,v);mdd=Math.min(mdd,v/pk-1)}const t=c.slice(-60);return{dd20:r2((last/h20-1)*100),reb:r2((last/lo-1)*100),mdd:r2(mdd*100),p:t.filter((_,i)=>(t.length-1-i)%3===0)}}
const ret=(c,n)=>c.length>n&&c[c.length-1-n]>0?(c.at(-1)/c[c.length-1-n]-1)*100:null,r2=v=>v==null?null:Math.round(v*100)/100;
/** Pure: per-stock 52-week/RS statistics and daily market-wide breadth series from raw daily bars. */
export function stockStats(records,{date,indices=[],kosdaqIndices=[],names={},adjusted=false}={}){
 const ix={KOSPI:indices.map(x=>x.close),KOSDAQ:kosdaqIndices.map(x=>x.close)},stocks=[],agg={KOSPI:{},KOSDAQ:{}};
 for(const x of records){const b=(x.bars||[]).filter(q=>q&&q.close>0);if(b.length<21)continue;const c=b.map(q=>q.close),m=x.market==='KOSDAQ'?'KOSDAQ':'KOSPI',A=agg[m],I=ix[m];
  const w=c.slice(-250),hi=Math.max(...w),lo=Math.min(...w),last=c.at(-1),ma20=c.slice(-20).reduce((a,v)=>a+v,0)/20,full=c.length>=250,shape=closeShape(c);
  const rs=n=>{const a=ret(c,n),k=ret(I,n);return a==null||k==null?null:r2(a-k)};
  stocks.push({s:x.symbol,n:names[x.symbol]||null,m:m==='KOSDAQ'?'Q':'K',c:last,r1:r2(ret(c,1)),r5:r2(ret(c,5)),r20:r2(ret(c,20)),r60:r2(ret(c,60)),r120:r2(ret(c,120)),rs5:rs(5),rs20:rs(20),rs60:rs(60),hi:hi,lo:lo,dd:r2((last/hi-1)*100),...shape,nh:full&&last>=hi?1:0,nl:full&&last<=lo?1:0,a20:last>ma20?1:0,days:c.length});
  for(let i=1;i<b.length;i++){const d=b[i].date,o=A[d]??={n:0,up:0,dn:0,uv:0,dv:0,tv:0,a20:0,n20:0,nh:0,nl:0,n52:0};if(!(b[i].volume>0))continue;o.n++;const ch=b[i].close-b[i-1].close;if(ch>0){o.up++;o.uv+=b[i].volume}else if(ch<0){o.dn++;o.dv+=b[i].volume}o.tv+=b[i].volume;
   if(i>=19){let t=0;for(let j=i-19;j<=i;j++)t+=b[j].close;o.n20++;if(b[i].close>t/20)o.a20++}
   if(i>=249){let h=0,l=Infinity;for(let j=i-249;j<=i;j++){h=Math.max(h,b[j].close);l=Math.min(l,b[j].close)}o.n52++;if(b[i].close>=h)o.nh++;if(b[i].close<=l)o.nl++}}}
 const series={};for(const m of ['KOSPI','KOSDAQ']){const A=agg[m];series[m]=Object.keys(A).sort().filter(d=>A[d].n>=200).map(d=>{const o=A[d];return{date:d,n:o.n,up:o.up,dn:o.dn,advVolPct:o.tv?r2((o.uv-o.dv)/o.tv*100):null,above20Pct:o.n20>=200?r2(o.a20/o.n20*100):null,newHigh:o.n52>=200?o.nh:null,newLow:o.n52>=200?o.nl:null,n52:o.n52}})}
 const idxRet=I=>I.length>=21?{r5:r2(ret(I,5)),r20:r2(ret(I,20)),r60:r2(ret(I,60)),c:I.at(-1),dd:r2((I.at(-1)/Math.max(...I.slice(-250))-1)*100),...closeShape(I)}:null;
 return {date,method:adjusted?'LS_KRX_DAILY_ADJUSTED_CLOSE_STATS_V2':'LS_KRX_DAILY_RAW_CLOSE_STATS_V1',unadjusted:!adjusted,count:stocks.length,index:{KOSPI:idxRet(ix.KOSPI),KOSDAQ:idxRet(ix.KOSDAQ)},series,stocks};
}
export async function buildStockStats(env,p){const adj=await readAdjustments(env);const records=[];for(let i=0;i<p.symbols.length;i+=100){const part=p.symbols.slice(i,i+100),rows=await env.DB.prepare('SELECT payload FROM state WHERE id IN ('+part.map(()=>'?').join(',')+')').bind(...part.map(s_=>pref(p.markets?.[s_]||'KOSPI')+s_)).all();for(const r of rows.results){try{const x=JSON.parse(r.payload);if(x.collectedFor===p.date)records.push(applyAdjustment(x,adj.get(x.symbol)))}catch{}}}
 const stats=stockStats(records,{date:p.date,indices:p.indices,kosdaqIndices:p.kosdaqIndices||[],names:p.names||{},adjusted:adj.size>=p.symbols.length*.9});stats.adjustedCount=adj.size;stats.observedAt=new Date().toISOString();stats.expected=p.total;await put(env,'stock-stats:last',stats);}
export async function stockStatsFeed(env){return (await get(env,'stock-stats:last'))||{status:'PENDING'};}
