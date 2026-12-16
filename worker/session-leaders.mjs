import {marketSession} from '../shared/market-session.mjs';
import {krxDayStatus} from '../shared/krx-calendar.mjs';
import {kst,accessToken,tr,normalizeStock} from './ls.mjs';
import {createCoordinatedSession} from './ls-session.mjs';
import {attachStockSectors,readStockRegistry} from './stock-registry.mjs';
export function leaderSession(now=new Date()){
 const k=kst(now);if(['weekend','holiday'].includes(krxDayStatus(k.date)))return null;
 const {open,close}=marketSession(k.date);
 return k.time>='0800'&&k.time<open?'pre':k.time>=open&&(k.time<'1600'||k.time<=close)?'regular':k.time>='1600'&&k.time<='2000'?'after':null;
}
export async function readSessionLeaders(env,date){const sessions={};for(const key of ['pre','regular','after']){const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('session-leaders:'+date+':'+key).first();if(row)sessions[key]=JSON.parse(row.payload);}const status=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('session-leaders-status:'+date).first();const saved=await env.DB.prepare('SELECT payload FROM state WHERE id LIKE ? ORDER BY id').bind('session-leaders-hour:'+date+':%').all();return {date,sessions,history:saved.results.map(row=>JSON.parse(row.payload)).sort((a,b)=>a.asOf.localeCompare(b.asOf)),collection:status?JSON.parse(status.payload):null};}
// After-market change is shown against today's KRX close. The KRX close comes from
// today's closing dashboard snapshot (LS KRX, taken after 15:30); stocks without one keep only prior-close change.
export function withKrxClose(payload,snapshot,date){const close=marketSession(date).close,t=snapshot?.asOf?kst(new Date(snapshot.asOf)):null;
 const px=snapshot?.date===date&&t?.date===date&&t.time>=close?Object.fromEntries((snapshot.stocks||[]).filter(x=>x.price>0).map(x=>[x.symbol,x.price])):{};
 payload.stocks=payload.stocks.map(x=>{const c=px[x.symbol];return c&&x.price>0?{...x,krxClose:c,afterChangePct:Math.round((x.price/c-1)*10000)/100}:x});
 payload.krxCloseSource=Object.keys(px).length?'LS KRX 마감 스냅샷 '+snapshot.asOf:null;return payload;}
async function attachKrxClose(env,payload,date){try{const row=await env.DB.prepare('SELECT payload FROM snapshots WHERE date=?').bind(date).first();withKrxClose(payload,row?JSON.parse(row.payload):null,date);}catch{}}
export async function archiveSessionLeader(env,payload){
 const at=kst(new Date(payload.asOf));if(at.date!==payload.date||!['pre','regular','after'].includes(payload.session))throw Error('SESSION_ARCHIVE_INVALID');
 await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO NOTHING').bind('session-leaders-hour:'+payload.date+':'+payload.session+':'+at.time.slice(0,2),JSON.stringify(payload)).run();
}
export async function collectSessionLeaders(env,{now=new Date(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const key=leaderSession(now),date=kst(now).date,LIMIT=key==='pre'?40:60;if(!key||!env.LS_APP_KEY||!env.LS_APP_SECRET)return;
 const status=async value=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind('session-leaders-status:'+date,JSON.stringify({session:key,checkedAt:new Date().toISOString(),...value})).run();
 let session;try{
 await status({status:'collecting'});
 session=await createCoordinatedSession(env,{attempts:15});const token=await accessToken(env,session.fetch),stocks=[];
 for(const [gubun,market] of [['1','KOSPI'],['2','KOSDAQ']]){
 let idx=0,continuation,accepted=0;const seen=new Set();
 for(let page=0;page<8&&accepted<LIMIT;page++){
 await pause(1100);const r=await tr(token,'t1463',{gubun,jnilgubun:'0',jc_num:0,sprice:0,eprice:0,volume:0,idx,jc_num2:0,exchgubun:key==='pre'?'N':'U'},continuation,session.fetch);
 const rows=r.data.t1463OutBlock1;if(!Array.isArray(rows))throw Error('SESSION_RANK_INVALID');
 for(const row of rows){if(!/^\d{6}$/.test(row.shcode)||seen.has(row.shcode))continue;seen.add(row.shcode);if(/^(?:1Q|KTOP|WOORI|KODEX|TIGER|ACE|KINDEX|RISE|KBSTAR|PLUS|ARIRANG|SOL|HANARO|KIWOOM|KOSEF|KOACT|TIMEFOLIO|TIME|WON|BNK|FOCUS|VITA|TREX|POWER|HK|ITF|MASTER|UNICORN|TRUSTON|마이티|에셋플러스|히어로즈|파워|마이다스)(?=\s|[0-9가-힣])/i.test(row.hname)||/(ETF|ETN|레버리지|인버스|LEVERAGE|INVERSE)/i.test(row.hname))continue;stocks.push(normalizeStock(row,market,[]));accepted++;}
 const next=Number(r.data.t1463OutBlock?.idx);if(!rows.length||!next)break;if(next===idx)throw Error('SESSION_CURSOR_INVALID');idx=next;continuation=r.continuation;
 }
 }
 if(!stocks.length||leaderSession(new Date())!==key||kst().date!==date)return;
 const registry=await readStockRegistry(env),payload=attachStockSectors({date,session:key,scope:key==='pre'?'NXT':'KRX+NXT',asOf:new Date().toISOString(),source:'LS t1463 · '+(key==='pre'?'NXT':'KRX+NXT')+' · 당일 누적 거래대금',stocks:stocks.sort((a,b)=>b.turnoverKRW-a.turnoverKRW).slice(0,LIMIT*2),metrics:{},note:''},registry);
 if(key==='after')await attachKrxClose(env,payload,date);
 const prior=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('session-leaders:'+date+':'+key).first();
 payload.previousStocks=prior?JSON.parse(prior.payload).stocks:null;
 await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind('session-leaders:'+date+':'+key,JSON.stringify(payload)).run();
 await archiveSessionLeader(env,payload);
 await status({status:'ready',count:payload.stocks.length});
 }catch(e){await status({status:'delayed',error:typeof e?.code==='string'?e.code:'COLLECTION_FAILED'}).catch(()=>{});if(e?.code!=='LS_SESSION_BUSY')console.warn('SESSION_LEADERS_FAILED',e?.code||'COLLECTION_FAILED');}finally{if(session)await session.close();}
}
