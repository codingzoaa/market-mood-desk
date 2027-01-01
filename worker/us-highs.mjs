// 종가 기준 신고가: 시가총액 300억 달러 이상 미국 상장 종목 가운데 그날 종가가 최근 52주(또는 상장 이후 전체) 종가를 모두 넘은 종목입니다.
// 일봉 종가는 Yahoo가 액면분할을 반영한 값이며 배당은 반영하지 않습니다.
import {NEWS_SYMBOLS} from './us-companies.mjs';
export const HIGH_CAP=30e9,HIGH_MAX=80;
const NY=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}),day=t=>NY.format(new Date(t*1000)),ySym=s=>s.replace(/[./]/g,'-'),MIN_BARS=20;
const bars=(ts,cs)=>{const m=new Map();(ts||[]).forEach((t,i)=>{const c=cs?.[i];if(Number.isFinite(t)&&c>0)m.set(day(t),c);});return [...m].sort((a,b)=>a[0]<b[0]?-1:1);};
/** 그날 종가와, 그 전(from부터)의 최고 종가. 그날 봉이나 충분한 기록이 없으면 null입니다. */
export function highOf(ts,cs,date,from=''){const B=bars(ts,cs),i=B.findIndex(b=>b[0]===date),P=i<0?[]:B.slice(0,i).filter(b=>b[0]>=from);if(P.length<MIN_BARS)return null;return {close:B[i][1],prev:B[i-1][1],max:Math.max(...P.map(b=>b[1])),since:B[0][0]};}
const yearBefore=d=>(+d.slice(0,4)-1)+d.slice(4),beats=h=>h.close>h.max*(1+1e-6);
/** 그날과 직전 거래일 종가의 등락률(%). */
export function dayChange(ts,cs,date){const B=bars(ts,cs),i=B.findIndex(b=>b[0]===date);return i<1?null:Math.round((B[i][1]/B[i-1][1]-1)*1e4)/100;}
/** chg는 뉴스 옆에 붙일 그날 등락률입니다(신고가 대상 종목 + NEWS_SYMBOLS, 키는 Yahoo 표기).
 * universe: [{symbol,name,price,cap,ko}] (시가총액은 price 기준). 마감 한 시간 뒤 값으로 확정합니다. */
export async function fetchUSHighs(fetch,now,etf,old,loadUniverse){if(!etf?.final||!/^\d{4}-\d{2}-\d{2}$/.test(etf.date||''))return null;const date=etf.date;if(old?.date===date&&old.final&&old.chg)return null;
 const json=async path=>{let err;for(const h of ['query1','query2']){const r=await fetch('https://'+h+'.finance.yahoo.com'+path,{redirect:'error',signal:AbortSignal.timeout(20000)});if(r.ok)return r.json();err=Error(r.status===429?'RATE_LIMIT':'HTTP_'+r.status);}throw err;};
 const U=(await loadUniverse()).filter(u=>!/\.WS$/.test(u.symbol)&&u.cap>=HIGH_CAP*.8),from=yearBefore(date),cand=[],chg={},have=new Set(U.map(u=>ySym(u.symbol))),total=U.length;let seen=0;
 for(const s of new Set(NEWS_SYMBOLS))if(!have.has(ySym(s)))U.push({symbol:s,extra:true});
 for(let i=0;i<U.length;i+=60){const part=await Promise.allSettled([0,20,40].map(k=>U.slice(i+k,i+k+20)).filter(g=>g.length).map(async g=>[g,await json('/v8/finance/spark?symbols='+g.map(u=>encodeURIComponent(ySym(u.symbol))).join(',')+'&range=1y&interval=1d')]));
  for(const x of part){if(x.status==='rejected'){if(x.reason?.message==='RATE_LIMIT')throw x.reason;continue;}const [g,b]=x.value;for(const u of g){const q=b?.[ySym(u.symbol)],c=q?dayChange(q.timestamp,q.close,date):null;if(c!==null)chg[ySym(u.symbol)]=c;if(u.extra)continue;const h=q&&highOf(q.timestamp,q.close,date,from);if(!q||!bars(q.timestamp,q.close).some(b=>b[0]===date))continue;seen++;if(!h)continue;/* 상장한 지 얼마 안 된 종목 */const cap=u.price>0?u.cap*h.close/u.price:u.cap;if(cap>=HIGH_CAP&&beats(h))cand.push({...u,cap,h});}}}
 if(seen<total*.85)throw Error('HIGHS_SHORT');
 const rows=[],p2=Math.floor(+now/1000);let lost=0;
 for(let i=0;i<cand.length;i+=4)await Promise.all(cand.slice(i,i+4).map(async u=>{let ath=null;try{const s=ySym(u.symbol),q=(await json('/v8/finance/chart/'+encodeURIComponent(s)+'?interval=1d&period1=0&period2='+p2))?.chart?.result?.[0];if(q?.meta?.symbol!==s||q.meta.dataGranularity!=='1d')throw Error('QUOTE_IDENTITY');const h=highOf(q.timestamp,q.indicators?.quote?.[0]?.close,date);if(h)ath=beats(h);}catch(e){if(e?.message==='RATE_LIMIT')throw e;}if(ath===null)lost++;
  rows.push({symbol:u.symbol,name:u.name,close:Math.round(u.h.close*1e4)/1e4,changePct:Math.round((u.h.close/u.h.prev-1)*1e4)/100,cap:Math.round(u.cap),ko:u.ko||null,ath});}));
 // 같은 회사의 다른 주식(GOOG·GOOGL 등)은 시가총액이 큰 쪽 하나만 남깁니다.
 rows.sort((a,b)=>b.cap-a.cap||(a.symbol<b.symbol?-1:1));const names=new Set(),out=rows.filter(r=>!names.has(r.name)&&names.add(r.name));
 return {date,fetchedAt:now.toISOString(),final:!lost&&+now>=Date.parse(etf.end)+36e5,count:seen,total:out.length,rows:out.slice(0,HIGH_MAX),chg};}
export function okUSHighs(v){if(!v||!/^\d{4}-\d{2}-\d{2}$/.test(v.date||'')||!Number.isFinite(Date.parse(v.fetchedAt))||!Number.isInteger(v.count)||!Number.isInteger(v.total)||!Array.isArray(v.rows)||v.rows.length>HIGH_MAX||v.total<v.rows.length)return null;
 const rows=v.rows.map(r=>/^[A-Z][A-Z.\/-]{0,7}$/.test(r?.symbol||'')&&[r.close,r.changePct,r.cap].every(Number.isFinite)&&r.close>0&&r.cap>0?{symbol:r.symbol,name:String(r.name||'').slice(0,40),close:r.close,changePct:r.changePct,cap:r.cap,ko:typeof r.ko==='string'?r.ko.slice(0,40):null,ath:typeof r.ath==='boolean'?r.ath:null}:null);if(rows.some(r=>!r))return null;
 const chg=v.chg&&typeof v.chg==='object'?Object.entries(v.chg).filter(([k,c])=>/^[A-Z][A-Z-]{0,7}$/.test(k)&&Number.isFinite(c)&&Math.abs(c)<1000).slice(0,1200):[];
 return {date:v.date,fetchedAt:new Date(v.fetchedAt).toISOString(),final:v.final===true,count:v.count,total:v.total,rows,...(chg.length?{chg:Object.fromEntries(chg)}:{})};}
export const mergeUSHighs=(old,nv)=>!nv||old&&(old.date>nv.date||old.date===nv.date&&old.final&&!nv.final)?old||null:nv;
