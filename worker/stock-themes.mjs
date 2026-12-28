import {kst,accessToken,tr} from './ls.mjs';
import {createCoordinatedSession} from './ls-session.mjs';
import {readNaverHeatmap} from './naver-heatmap.mjs';
import {investorTopWindow} from './investor-top.mjs';

// Theme membership (LS t1532) for every listed common stock worth at least 1,000억 원.
// Membership changes slowly, so one full pass is kept for a week. Each 5-minute tick
// after the close reads a slice, and only after the investor TOP5 run has finished.
const SLICE=40,KEEP_DAYS=7,RESULT='stock-themes:v1',RUN='stock-themes-run:v1';
const put=(env,id,value)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(value)).run();
const get=async(env,id)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();return r?JSON.parse(r.payload):null;};
const SKIP=/관리종목|투자주의|투자경고|거래정지|상승률|하락률|거래량|급등주|신규상장|우선주|스팩|코스피200|코스닥150|KRX300/;
export function themeUniverse(stocks){
 return (stocks||[]).filter(s=>/^\d[0-9A-Z]{4}0$/.test(s.symbol||'')&&['KOSPI','KOSDAQ'].includes(s.market)&&s.marketCap>=1e11&&typeof s.name==='string'&&!/스팩|ETN|ETF/.test(s.name)&&!/(\d?우[A-C]?|우\(전환\))$/.test(s.name))
  .sort((a,b)=>b.marketCap-a.marketCap).map(s=>({symbol:s.symbol,name:s.name.slice(0,40)}));
}
export function cleanThemes(rows){
 return [...new Set((rows||[]).map(r=>typeof r?.tmname==='string'?r.tmname.trim():'').filter(t=>t&&t.length<=40&&!SKIP.test(t)))].slice(0,12);
}
export async function collectStockThemes(env,{now=new Date(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 if(!investorTopWindow(now)||!env.LS_APP_KEY||!env.LS_APP_SECRET||!env.DB)return;
 const date=kst(now).date,top=await get(env,'investor-top:'+date);
 if(!top||top.version!==3)return; // let the investor ranking finish first
 const last=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(RESULT).first();
 const prev=last?JSON.parse(last.payload):null;
 if(prev&&Date.parse(date)-Date.parse(prev.date)<KEEP_DAYS*86400000)return;
 let run=await get(env,RUN);
 if(!run||run.list.every(s=>run.done[s.symbol]!==undefined)&&run.date!==date){const heat=await readNaverHeatmap(env,date);const list=themeUniverse(heat?.stocks);if(list.length<300)return;run={date,list,done:{},errors:0};await put(env,RUN,run);}
 if(run.errors>=60)return;
 let session;
 try{
  const pending=run.list.filter(s=>run.done[s.symbol]===undefined);
  if(pending.length){
   session=await createCoordinatedSession(env,{attempts:10});const token=await accessToken(env,session.fetch);
   for(const s of pending.slice(0,SLICE)){await pause(1100);try{const r=await tr(token,'t1532',{shcode:s.symbol},undefined,session.fetch);run.done[s.symbol]=cleanThemes(r.data.t1532OutBlock);}catch{run.errors++;run.done[s.symbol]=null;}}
   run.checkedAt=new Date().toISOString();await put(env,RUN,run);
  }
  if(run.list.some(s=>run.done[s.symbol]===undefined))return;
  const map={};for(const s of run.list){const t=run.done[s.symbol];if(Array.isArray(t)&&t.length)map[s.symbol]=t;}
  if(Object.keys(map).length<run.list.length*0.6)throw Error('THEMES_INCOMPLETE');
  await put(env,RESULT,{version:1,date,asOf:new Date().toISOString(),source:'LS증권 t1532 종목별 테마',universe:'코스피·코스닥 보통주 시가총액 1,000억 원 이상',count:Object.keys(map).length,map});
 }catch(e){run.errors++;run.lastError=String(e?.message||'FAILED').slice(0,60);await put(env,RUN,run).catch(()=>{});}
 finally{if(session)await session.close();}
}
export async function readStockThemes(env){
 const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(RESULT).first();
 if(row)return JSON.parse(row.payload);
 const run=await get(env,RUN);
 return {status:'waiting',run:run?{date:run.date,listed:run.list.length,done:Object.keys(run.done).length,errors:run.errors,lastError:run.lastError||null}:null};
}
