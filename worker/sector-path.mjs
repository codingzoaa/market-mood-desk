// Intraday sector-strength path for the Pulse closing briefing. Every complete
// Naver KRX industry map adds one point: the market-cap-weighted change of each
// industry from the previous close. Points after 15:30 KST replace the close point.
import {kst} from './ls.mjs';
import {marketSession} from '../shared/market-session.mjs';
const KEY='sector-path:',MIN=3,MAX_POINTS=90;
const hm=t=>t.slice(0,2)+':'+t.slice(2,4);
export function sectorSnapshot(stocks){const g=new Map();
 for(const x of stocks||[]){if(!x||typeof x.sector!=='string'||!(x.marketCap>0)||!Number.isFinite(x.changePct))continue;const o=g.get(x.sector)||{cap:0,w:0,n:0};o.cap+=x.marketCap;o.w+=x.changePct*x.marketCap;o.n++;g.set(x.sector,o);}
 return [...g].filter(([,o])=>o.n>=MIN).map(([name,o])=>({name,cap:o.cap,n:o.n,c:Math.round(o.w/o.cap*100)/100}));}
// Naver's KRX quote moves again in the 16:00-18:00 single-price session, so only maps before 16:00 count.
export function addSectorPoint(old,heatmap){const t=kst(new Date(heatmap.asOf)).time;if(t<'0900'||t>='1600')return old;
 const date=heatmap.date,snap=sectorSnapshot(heatmap.stocks);if(!snap.length)return old;
 const path=old?.date===date&&Array.isArray(old.sectors)?structuredClone(old):{schemaVersion:1,date,source:'네이버 증권 KRX · 네이버 업종 · 업종별 시가총액 가중 등락률',sectors:[],points:[]};
 const idx=new Map(path.sectors.map((s,i)=>[s.name,i]));
 for(const s of snap){if(!idx.has(s.name)){idx.set(s.name,path.sectors.length);path.sectors.push({name:s.name});}const o=path.sectors[idx.get(s.name)];o.cap=s.cap;o.n=s.n;}
 const v=path.sectors.map(s=>{const x=snap.find(y=>y.name===s.name);return x?x.c:null});
 const close=t>='1530',point={t:close?'15:30':hm(t),at:heatmap.asOf,v,...(close?{close:true}:{})};
 const last=path.points.at(-1);if(last&&(last.t===point.t||last.close))path.points[path.points.length-1]=point;else path.points.push(point);
 if(path.points.length>MAX_POINTS)path.points.splice(1,path.points.length-MAX_POINTS);
 path.points.forEach(p=>{while(p.v.length<path.sectors.length)p.v.push(null)});path.updatedAt=heatmap.asOf;return path;}
// KRX closing change of every stock, frozen from the last complete map between the close and 16:00.
export async function recordKrxCloseChange(env,heatmap){const t=kst(new Date(heatmap.asOf));if(t.date!==heatmap.date||t.time<marketSession(heatmap.date).close||t.time>='1600')return null;
 const value={date:heatmap.date,asOf:heatmap.asOf,source:'네이버 증권 KRX 업종 지도 · 15:30~16:00 마감 등락률',ch:Object.fromEntries((heatmap.stocks||[]).filter(x=>Number.isFinite(x.changePct)).map(x=>[x.symbol,x.changePct]))};
 await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind('krx-close-change:'+heatmap.date,JSON.stringify(value)).run();return value;}
export async function readKrxCloseChange(env,date){const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('krx-close-change:'+date).first();return row?JSON.parse(row.payload):null;}
export async function recordSectorPath(env,heatmap){const key=KEY+heatmap.date,row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(key).first();
 const old=row?JSON.parse(row.payload):null,next=addSectorPoint(old,heatmap);if(next===old)return old;
 await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(key,JSON.stringify(next)).run();return next;}
export async function readSectorPath(env,date){const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(KEY+date).first();return row?JSON.parse(row.payload):{schemaVersion:1,date,status:'waiting',sectors:[],points:[]};}
