import {createCoordinatedSession} from './ls-session.mjs';
import {accessToken,tr,kst} from './ls.mjs';
import {breadthBars,buildStockStats} from './breadth-close.mjs';

// 수정주가 보정: 일봉 저장소(breadth-prices)는 무수정 종가 그대로 두고, LS t8410 수정주가(sujung=Y)와 다른 날만 따로 보관합니다.
// 낙폭·RS·신고가 통계(stock-stats)는 이 값을 덮어 계산합니다. 새 권리락 종목은 그날 바로, 나머지는 매일 오래된 순으로 다시 받습니다.
const HIST=300,DAILY=140,PER_PASS=15,PREFIX='price-adj:',RUN='price-adjust:progress',STATS_V=2,LEASE='price-adjust:lease';
const get=async(env,id)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();return r?JSON.parse(r.payload):null;};
const put=(env,id,value)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(value)).run();
const wait=()=>new Promise(r=>setTimeout(r,1150));
const code=e=>String(e?.code||e?.message||'FAILED').replace(/[^A-Z0-9_]/g,'').slice(0,80);

/** 무수정 종가와 0.5% 넘게 다른 날의 수정 종가만 남깁니다(원 단위 반올림 차이는 버림). */
export function adjustmentDiff(raw,adjusted){const by=new Map(raw.filter(b=>b.close>0).map(b=>[b.date,b.close])),out={};
 for(const b of adjusted){const c=by.get(b.date);if(c>0&&b.close>0&&Math.abs(b.close/c-1)>.005)out[b.date]=b.close;}
 return out;}
/** 마지막 권리락 직전 날짜. 권리락이 있으면 그 전날까지는 거의 매일 다르고 그 뒤로는 같습니다.
 *  t8410은 최근 며칠 종가가 장 마감 시세(t8407)와 조금씩 다르므로, 권리락 뒤의 드문드문한 차이는 보정으로 보지 않습니다. */
export function lastAdjustedDate(bars,closes){const days=bars.filter(b=>b.close>0);let cost=days.filter(b=>closes[b.date]>0).length,best=cost,at=null;
 for(const b of days){cost+=closes[b.date]>0?-1:1;if(cost<best){best=cost;at=b.date;}}return at;}
export function applyAdjustment(record,closes){const end=closes&&lastAdjustedDate(record.bars,closes);if(!end)return record;
 return {...record,bars:record.bars.map(b=>b.date<=end&&closes[b.date]>0?{...b,close:closes[b.date]}:b)};}
export async function readAdjustments(env){const rows=await env.DB.prepare("SELECT payload FROM state WHERE id >= 'price-adj:' AND id < 'price-adj;'").all(),out=new Map();
 for(const r of rows.results){try{const x=JSON.parse(r.payload);out.set(x.symbol,x.closes||{});}catch{}}return out;}
/** 새 권리락 → 아직 없는 종목 → 가장 오래전에 받은 종목 순서. */
export function adjustQueue(symbols,ages,exRights=[],daily=DAILY){const known=new Set(symbols),first=exRights.filter(s=>known.has(s)),missing=symbols.filter(s=>!ages.has(s));
 const oldest=symbols.filter(s=>ages.has(s)).sort((a,b)=>ages.get(a)<ages.get(b)?-1:ages.get(a)>ages.get(b)?1:0).slice(0,daily);
 return [...new Set([...first,...missing,...oldest])];}
/** 장중 수집과 겹치지 않게 주말, 평일 새벽, 그리고 그날 일봉 마감 처리가 끝난 뒤에만 돕니다. */
export function priceAdjustWindow(now=new Date(),breadth=null){const k=kst(now);if(['Sat','Sun'].includes(k.weekday)||k.time<'0600')return true;
 return k.time>='1640'&&breadth?.date===k.date&&['COMPLETE','MARKET_CLOSED'].includes(breadth.status);}
export async function priceAdjustPending(env,now=new Date()){
 if(!env.LS_APP_KEY||!env.LS_APP_SECRET||!priceAdjustWindow(now,await get(env,'breadth-close:progress')))return false;
 const last=await get(env,'breadth-close:last'),run=await get(env,RUN);
 if(!last?.date||run?.base===last.date&&run.status==='COMPLETE'&&run.v===STATS_V)return false;
 return !(run?.status==='FAILED'&&+now-Date.parse(run.checkedAt)<10*60000);}
/** 한 번에 15종목. 남은 일이 있으면 다음 실행까지의 간격(ms), 없으면 0. */
export async function collectPriceAdjust(env,{now=new Date(),connect=createCoordinatedSession,authorize=accessToken,request=tr,pause=wait}={}){
 if(!await priceAdjustPending(env,now))return 0;
 const at=+now,lease=String(at+150000);await env.DB.prepare('INSERT OR IGNORE INTO state(id,payload) VALUES(?,?)').bind(LEASE,'0').run();
 if(!await env.DB.prepare('UPDATE state SET payload=? WHERE id=? AND CAST(payload AS INTEGER)<? RETURNING id').bind(lease,LEASE,at).first())return 20000;
 let session,run=await get(env,RUN);
 try{
  const last=await get(env,'breadth-close:last');
  if(run?.base!==last.date){
   const rows=await env.DB.prepare("SELECT substr(id,11) AS symbol,json_extract(payload,'$.at') AS at FROM state WHERE id >= 'price-adj:' AND id < 'price-adj;'").all();
   const queue=adjustQueue(last.symbols,new Map(rows.results.map(r=>[r.symbol,String(r.at||'')])),last.exRights||[]);
   run={base:last.date,queue,next:0,total:queue.length,failed:0,startedAt:now.toISOString()};}
  // 받아 둔 수정주가는 그대로 두고 계산 방법만 바뀐 경우: 통계만 다시 만듭니다.
  if(run.status==='COMPLETE'){await buildStockStats(env,last);run={...run,v:STATS_V,checkedAt:new Date().toISOString()};await put(env,RUN,run);return 0;}
  run.status='RUNNING';delete run.code;
  session=await connect(env);const token=await authorize(env,session.fetch,Date.now(),false);let streak=0;
  for(let j=0;j<PER_PASS&&run.next<run.total;j++){
   const symbol=run.queue[run.next],prefix=last.markets?.[symbol]==='KOSDAQ'?'breadth-prices-q:':'breadth-prices:',raw=await get(env,prefix+symbol);
   if(raw?.bars?.length){await pause();
    try{const day=last.date.replaceAll('-',''),result=await request(token,'t8410',{shcode:symbol,gubun:'2',qrycnt:HIST,sdate:'',edate:day,cts_date:'',comp_yn:'N',sujung:'Y'},undefined,session.fetch);
     const bars=breadthBars(result.data.t8410OutBlock1,last.date);if(!bars.length)throw Error('ADJUST_EMPTY');
     await put(env,PREFIX+symbol,{symbol,at:new Date().toISOString(),closes:adjustmentDiff(raw.bars,bars)});streak=0;
    }catch(e){if(/TIMEOUT|NETWORK_FAILED|CONNECTION_FAILED|SESSION_BUSY/.test(code(e))||++streak>=5)throw e;run.failed++;}}
   run.next++;}
  if(run.next>=run.total){await buildStockStats(env,last);run.status='COMPLETE';run.v=STATS_V;run.queue=[];}
  run.checkedAt=new Date().toISOString();await put(env,RUN,run);return run.status==='COMPLETE'?0:1000;
 }catch(e){const c=code(e),soft=/TIMEOUT|NETWORK_FAILED|CONNECTION_FAILED|SESSION_BUSY/.test(c);await put(env,RUN,{...run,status:soft?'RUNNING':'FAILED',checkedAt:new Date().toISOString(),code:c});return soft?20000:0;}
 finally{if(session)await session.close();await env.DB.prepare("UPDATE state SET payload='0' WHERE id=? AND payload=?").bind(LEASE,lease).run();}
}
export async function priceAdjustStatus(env){const r=await get(env,RUN);return r?{base:r.base,status:r.status,done:r.next,total:r.total,failed:r.failed,checkedAt:r.checkedAt||null,code:r.code||null}:{status:'PENDING'};}
