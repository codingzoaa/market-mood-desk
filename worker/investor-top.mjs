import {krxDayStatus} from '../shared/krx-calendar.mjs';
import {kst,accessToken,tr,number} from './ls.mjs';
import {createCoordinatedSession} from './ls-session.mjs';

// LS t1702 fields (verified on 005930): tjj0008 개인, tjj0016 외국인계, tjj0018 기관계, tjj0006 기금(연기금), tjj0017 기타법인; amounts in 백만원.
// 20-trading-day cumulative net buying by foreigners, institutions and pension funds.
// After the 16:00 close, each 5-minute tick reads LS t1702 for a slice of the market-cap
// leaders (KOSPI 150 + KOSDAQ 100), then ranks the top 5 for each investor group.
export const INVESTORS={foreign:{field:'tjj0016',name:'외국인'},institution:{field:'tjj0018',name:'기관'},pension:{field:'tjj0006',name:'연기금'}};
const UNIVERSE={KOSPI:['001',150],KOSDAQ:['301',100]},SLICE=40,DAYS=20;
const put=(env,id,value)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(value)).run();
const get=async(env,id)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();return r?JSON.parse(r.payload):null;};
export const investorTopWindow=(now=new Date())=>{const k=kst(now);return !['weekend','holiday'].includes(krxDayStatus(k.date))&&k.time>='1610'&&k.time<='2350';};

/** Sum the latest 20 daily rows (LS 백만원 → 억원). */
export function sumRows(rows,days=DAYS){
 const daily=(Array.isArray(rows)?rows:[]).filter(r=>/^\d{8}$/.test(String(r?.date||''))).sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,days);
 if(daily.length<Math.min(days,5))return null;
 const out={days:daily.length,from:daily.at(-1).date,to:daily[0].date};
 for(const [k,{field}] of Object.entries(INVESTORS)){out[k]=Math.round(daily.reduce((a,r)=>a+number(r[field],-1e9,1e9),0))/100;out[k+'5']=Math.round(daily.slice(0,5).reduce((a,r)=>a+number(r[field],-1e9,1e9),0))/100;}
 return out;
}
/** Top 5 net buyers per investor, compared with the previous day's list. */
export const isFund=name=>/^(?:KODEX|TIGER|ACE|RISE|KBSTAR|PLUS|SOL|HANARO|ARIRANG|KOSEF|KIWOOM|TIMEFOLIO|1Q|KoAct|KOACT|WON|BNK|FOCUS|TREX|HK|ITF|마이다스|에셋플러스|파워|히어로즈|UNICORN|TRUSTON)(?=\s|[0-9가-힣A-Z])/i.test(String(name||''))||/(ETF|ETN|리츠|스팩|SPAC)/i.test(String(name||''));
export function rankTop(stocks,prev,suffix='',key='groups'+suffix){stocks=stocks.filter(s=>!isFund(s.name));
 const groups={};
 for(const k of Object.keys(INVESTORS)){
  const ptop=prev?.[key]?.[k]?.top||[],before=ptop.map(x=>x.symbol);
  const f=k+suffix,top=stocks.filter(s=>Number.isFinite(s[f])&&s[f]>0).sort((a,b)=>b[f]-a[f]).slice(0,5).map((s,i)=>{const p=before.indexOf(s.symbol);return {rank:i+1,symbol:s.symbol,name:s.name,market:s.market,amountEok:s[f],isNew:!!prev?.[key]&&p<0,prevRank:p<0?null:p+1};});
  const added=top.filter(x=>x.isNew).map(x=>x.name),dropped=ptop.length?before.filter(sym=>!top.some(x=>x.symbol===sym)).map(sym=>(ptop.find(x=>x.symbol===sym)||{}).name).filter(Boolean):[];
  const lead=top[0];
  const comment=!top.length?'순매수 종목이 없습니다.':!prev?.[key]?`1위 ${lead.name}.`:added.length?`${added.join(', ')} 새로 진입${dropped.length?` · ${dropped.join(', ')} 이탈`:''}.`:top.every((x,i)=>x.prevRank===i+1)?'전일과 순위가 같습니다.':'구성은 전일과 같고 순위만 바뀌었습니다.';
  groups[k]={name:INVESTORS[k].name,top,comment};
 }
 return groups;
}
/** 코스피·코스닥 따로: groupsKOSPI, groups5KOSPI, groupsKOSDAQ, groups5KOSDAQ */
export function byMarket(stocks,prev){const o={};for(const m of Object.keys(UNIVERSE)){const L=stocks.filter(s=>s.market===m);o['groups'+m]=rankTop(L,prev,'','groups'+m);o['groups5'+m]=rankTop(L,prev,'5','groups5'+m);}return o;}
async function universe(token,fetcher,pause){
 const out=[];
 for(const [market,[upcode,limit]] of Object.entries(UNIVERSE)){
  let idx=0,continuation;const seen=new Set();
  for(let page=0;page<6&&seen.size<limit;page++){
   await pause(1100);const r=await tr(token,'t1444',{upcode,idx},continuation,fetcher);const rows=r.data.t1444OutBlock1;if(!Array.isArray(rows))throw Error('INVESTOR_TOP_UNIVERSE');
   for(const row of rows){if(/^[0-9A-Z]{6}$/.test(row.shcode)&&!seen.has(row.shcode)&&seen.size<limit&&!isFund(row.hname)){seen.add(row.shcode);out.push({symbol:row.shcode,name:String(row.hname||'').trim().slice(0,40),market});}}
   const next=Number(r.data.t1444OutBlock?.idx);if(!rows.length||!next||next===idx)break;idx=next;continuation=r.continuation;
  }
 }
 if(out.length<100)throw Error('INVESTOR_TOP_UNIVERSE_SHORT');
 return out;
}
export async function collectInvestorTop(env,{now=new Date(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 if(!investorTopWindow(now)||!env.LS_APP_KEY||!env.LS_APP_SECRET||!env.DB)return;
 const date=kst(now).date,id='investor-top:'+date,runId='investor-top-run3:'+date;
 const done=await get(env,id);if(done&&done.version===3)return; // finished for today: no more LS calls
 let run=await get(env,runId)||{date,startedAt:now.toISOString(),list:null,done:{},sample:null,errors:0};
 if(run.errors>=40)return;
 const complete=!!run.list&&run.list.every(s=>run.done[s.symbol]!==undefined);
 let session;if(!complete){run.tickAt=new Date().toISOString();run.phase='session';await put(env,runId,run);}
 try{
  if(!complete){session=await createCoordinatedSession(env,{attempts:30});run.phase='collect';const token=await accessToken(env,session.fetch);
  if(!run.list){run.list=await universe(token,session.fetch,pause);await put(env,runId,run);}
  const from=new Date(Date.parse(date+'T00:00:00Z')-40*86400000).toISOString().slice(0,10).replaceAll('-',''),to=date.replaceAll('-','');
  let n=0;
  for(const s of run.list){
   if(run.done[s.symbol]!==undefined)continue;if(n++>=SLICE)break;
   await pause(1100);
   try{const r=await tr(token,'t1702',{shcode:s.symbol,fromdt:from,todt:to,volvalgb:'0',msmdgb:'0',gubun:'0',exchgubun:'U'},undefined,session.fetch);const rows=r.data.t1702OutBlock1;
    if(!run.sample&&Array.isArray(rows)&&rows[0])run.sample={symbol:s.symbol,row:rows[0]};
    run.done[s.symbol]=sumRows(rows);}
   catch(e){run.errors++;run.done[s.symbol]=null;}
  }
  const remaining=run.list.filter(s=>run.done[s.symbol]===undefined).length;
  run.checkedAt=new Date().toISOString();run.remaining=remaining;await put(env,runId,run);
  if(remaining)return;}
  const stocks=run.list.map(s=>({...s,...(run.done[s.symbol]||{})})).filter(s=>s.days);
  if(stocks.length<run.list.length*0.8)throw Error('INVESTOR_TOP_INCOMPLETE');
  const prevRow=await env.DB.prepare('SELECT payload FROM state WHERE id >= ? AND id < ? ORDER BY id DESC LIMIT 1').bind('investor-top:','investor-top:'+date).first();
  const prev=prevRow?JSON.parse(prevRow.payload):null;
  await put(env,id,{version:3,date,asOf:new Date().toISOString(),scope:'KRX+NXT',unit:'억원',days:DAYS,universe:'코스피 시가총액 상위 150 + 코스닥 상위 100',source:'LS증권 t1702 외인기관종목별동향 · t1444 시가총액상위',previousDate:prev?.date||null,groups:rankTop(stocks,prev),groups5:rankTop(stocks,prev,'5'),...byMarket(stocks,prev),covered:stocks.length});
 }catch(e){run.errors++;run.lastError=String(e?.code||e?.message||'FAILED').replace(/[^A-Z0-9_]/gi,'').slice(0,60);await put(env,runId,run).catch(()=>{});}
 finally{if(session)await session.close();}
}
/* 시장별 묶음이 생기기 전에 저장된 날은 그날 수집 기록(종목별 누적값)으로 바로 계산합니다. */
async function withMarkets(env,row){if(!row?.groups||row.groupsKOSPI)return row;const run=await get(env,'investor-top-run3:'+row.date).catch(()=>null);if(!run?.list||!run.done)return row;
 const stocks=run.list.map(s=>({...s,...(run.done[s.symbol]||{})})).filter(s=>s.days);return stocks.length?{...row,...byMarket(stocks,null)}:row;}
export async function readInvestorTop(env,date){
 const row=date?await get(env,'investor-top:'+date):null;
 if(row)return withMarkets(env,row);
 const last=await env.DB.prepare('SELECT payload FROM state WHERE id >= ? AND id < ? ORDER BY id DESC LIMIT 1').bind('investor-top:','investor-top;').first();
 const run=date?await get(env,'investor-top-run3:'+date):null;
 return last?{...(await withMarkets(env,JSON.parse(last.payload))),pending:run?{remaining:run.remaining??null,checkedAt:run.checkedAt||null,lastError:run.lastError||null}:null}:{status:'waiting',run:run?{remaining:run.remaining??null,errors:run.errors,phase:run.phase||null,tickAt:run.tickAt||null,listed:run.list?run.list.length:0,lastError:run.lastError||null,sample:run.sample||null}:null};
}
