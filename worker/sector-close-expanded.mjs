import curated from '../src/data/stock-map.json' with {type:'json'};
import {readStockRegistry} from './stock-registry.mjs';
import {createCoordinatedSession} from './ls-session.mjs';
import {accessToken,tr,normalizeStock,kst,verifySession} from './ls.mjs';
import {marketSession} from '../shared/market-session.mjs';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const key=date=>'sector-close-expanded:v1:'+date;
const validCode=s=>/^\d{6}$/.test(s||'');
const excluded=s=>/^(?:KODEX|TIGER|ACE|RISE|PLUS|SOL|HANARO|KOSEF|ARIRANG|KBSTAR|KINDEX|TIMEFOLIO|ETF|ETN)/i.test(s||'');
const canonical=s=>String(s||'').replace(/\s/g,'').toLowerCase();
export function sectorCatalog(registry,date){
 const entries=new Map([...curated,...(registry?.entries||[]).filter(x=>x.verification?.status==='verified'&&!x.reviewRequired)].filter(x=>validCode(x.symbol)&&['KOSPI','KOSDAQ'].includes(x.market)&&!excluded(x.name)&&(!x.updatedAt||x.updatedAt<=date)&&!(/분류 대기|미분류|검토/.test(x.sector||''))).map(x=>[x.symbol,x]));
 return [...entries.values()];
}
export async function collectGainers(request,wait=pause){
 const result=[];
 for(const [gubun1,market] of [['1','KOSPI'],['2','KOSDAQ']]){
  let idx=0,continuation={flag:'N',key:''};const seen=new Set();let last=Infinity;
  for(let p=0;p<10&&seen.size<100;p++){
   await wait(1100);
   const response=await request('t1441',{gubun1,gubun2:'0',gubun3:'0',jc_num:0,sprice:0,eprice:0,volume:0,idx,jc_num2:0,exchgubun:'K'},continuation);
   const rows=response.data.t1441OutBlock1;if(!Array.isArray(rows)||!rows.length)throw Error('GAINERS_ROWS_MISSING');
   for(const row of rows){
    if(seen.size>=100)break;
    if(seen.has(row.shcode))throw Error('GAINERS_DUPLICATE');
    seen.add(row.shcode);
    if(!validCode(row.shcode)||excluded(row.hname))continue;
    const q=normalizeStock(row,market);
    if(q.changePct>last+0.01||q.changePct<0)throw Error('GAINERS_SORT_OR_DIRECTION_INVALID');
    last=q.changePct;
    if(q.price>0&&q.changePct<=30.01)result.push(q);
   }
   if(seen.size>=100)break;
   const next=Number(response.data.t1441OutBlock?.idx);
   if(!Number.isFinite(next)||next===0||next===idx)break;
   idx=next;continuation=response.continuation;
  }
  if(seen.size<100)throw Error('GAINERS_TOP100_INCOMPLETE_'+market);
 }
 return result;
}
export async function quoteRegistered(request,catalog,wait=pause){
 const result=[],missing=[];
 for(let i=0;i<catalog.length;i+=50){
  const batch=catalog.slice(i,i+50),byCode=new Map(batch.map(x=>[x.symbol,x]));await wait(250);
  const response=await request('t8407',{nrec:batch.length,shcode:batch.map(x=>x.symbol).join('')});
  const rows=response.data.t8407OutBlock1;if(!Array.isArray(rows))throw Error('REGISTERED_QUOTES_INVALID');
  const accepted=new Set();
  for(const row of rows){const entry=byCode.get(row.shcode);if(!entry||accepted.has(row.shcode)||canonical(entry.name)!==canonical(row.hname))continue;
   const q=normalizeStock(row,entry.market);
   if(q.price<=0||Math.abs(q.changePct)>30.01)continue;
   accepted.add(row.shcode);result.push(q);
  }
  missing.push(...batch.filter(x=>!accepted.has(x.symbol)).map(x=>x.symbol));
 }
 return {stocks:result,missing};
}
export async function readExpandedSectorClose(env,date){
 const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(key(date)).first();
 return row?JSON.parse(row.payload):null;
}
export async function collectExpandedSectorClose(env,{now=new Date(),open=createCoordinatedSession,wait=pause}={}){
 const k=kst(now);
 if(['Sat','Sun'].includes(k.weekday)||k.time<marketSession(k.date).flowEnd||k.time>'2330')return {status:'outside-window'};
 const prior=await readExpandedSectorClose(env,k.date);
 if(prior?.status==='verified')return prior;
 let session;
 try{
  const baseRow=await env.DB.prepare('SELECT payload FROM snapshots WHERE date=?').bind(k.date).first();
  const base=baseRow?.payload?JSON.parse(baseRow.payload):null;
  if(!base||base.date!==k.date||!String(base.source).startsWith('LS증권 KRX')||kst(new Date(base.stockAsOf||base.asOf)).date!==k.date||kst(new Date(base.stockAsOf||base.asOf)).time<marketSession(k.date).close)throw Error('TURNOVER_CLOSE_MISSING');
  const catalog=sectorCatalog(await readStockRegistry(env),k.date);
  if(catalog.length<100)throw Error('REGISTERED_CATALOG_INCOMPLETE');
  session=await open(env);
  const token=await accessToken(env,session.fetch,Date.now(),false);
  const request=(code,body,c)=>tr(token,code,body,c,session.fetch);
  const chart=await request('t8410',{shcode:'005930',gubun:'2',qrycnt:2,sdate:'',edate:'99999999',cts_date:'',comp_yn:'N',sujung:'N'});
  if(!verifySession(chart.data,now))throw Error('TRADING_DATE_NOT_CONFIRMED');
  const gainers=await collectGainers(request,wait);
  const registered=await quoteRegistered(request,catalog,wait);
  if(kst().date!==k.date)throw Error('COLLECTION_DAY_CHANGED');
  const oldQuotes=new Map(base.stocks.map(s=>[s.symbol,s]));
  const comparable=registered.stocks.filter(s=>oldQuotes.has(s.symbol));
  if(comparable.length<10||comparable.some(s=>{const old=oldQuotes.get(s.symbol);return old.price!==s.price||Math.abs(old.changePct-s.changePct)>.05;}))throw Error('CLOSE_SCOPE_MISMATCH');
  const stocks=[...new Map([...base.stocks,...gainers,...registered.stocks].filter(s=>validCode(s.symbol)&&!excluded(s.name)&&Number.isFinite(s.changePct)&&Math.abs(s.changePct)<=30.01&&Number.isFinite(s.turnoverKRW)&&s.turnoverKRW>=0).map(s=>[s.symbol,s])).values()];
  // Preserve missing constituents for denominators: no complete-universe rank when they are absent.
  const missing=catalog.filter(x=>!stocks.some(s=>s.symbol===x.symbol&&canonical(s.name)===canonical(x.name))).map(x=>x.symbol);
  const data={date:k.date,asOf:new Date().toISOString(),stockAsOf:new Date().toISOString(),source:'LS증권 KRX · 거래대금 상위 + 상승률 상위 + 등록 종목',status:missing.length?'partial':'verified',stocks,catalog,missing,coverage:{turnover:base.stocks.length,gainers:gainers.length,registered:catalog.length,registeredQuoted:registered.stocks.length,union:stocks.length}};
  await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(key(k.date),JSON.stringify(data)).run();
  return data;
 }catch(e){console.log('SECTOR_EXPANDED_COLLECTION_FAILED',String(e?.code||e?.message||'UNKNOWN').slice(0,100));return {date:k.date,status:'pending',error:String(e?.code||e?.message||'UNKNOWN').slice(0,100)};}
 finally{if(session)await session.close();}
}
