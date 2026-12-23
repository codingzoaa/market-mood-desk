// 외국인 통합 수급 원시 이력 (1단계).
// 기존 collectDetails가 받은 t1601 응답만 재사용한다. 추가 LS 호출은 없다.
// flowHistory(현물+지수)와 완전히 분리된 테이블에 저장하므로 여기서 실패해도 기존 저장은 영향을 받지 않는다.
import {marketSession} from '../shared/market-session.mjs';

export const FOREIGN_FLOW_TABLE='CREATE TABLE IF NOT EXISTS foreign_flow(date TEXT NOT NULL,time TEXT NOT NULL,observed_at TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(date,time)) WITHOUT ROWID';
const ready=new WeakSet();
export async function ensureForeignFlowTable(env){if(ready.has(env.DB))return;await env.DB.prepare(FOREIGN_FLOW_TABLE).run();ready.add(env.DB);}

const fin=v=>typeof v==='number'&&Number.isFinite(v);
const kstParts=iso=>{const t=Date.parse(iso);if(!Number.isFinite(t))return null;const k=new Date(t+9*3600000);return {date:k.toISOString().slice(0,10),minutes:k.getUTCHours()*60+k.getUTCMinutes(),iso:k.toISOString().slice(0,19)+'+09:00'};};
const hm=m=>String(Math.floor(m/60)).padStart(2,'0')+String(m%60).padStart(2,'0');
const toMin=t=>Number(t.slice(0,2))*60+Number(t.slice(2,4));

/**
 * 한 번의 실측 t1601 응답에서 외국인 현물·선물·콜·풋 원시 장 누적 순매수(억원)를 만든다.
 * meta.derivativesReal: 파생 블록이 실제 응답에서 파싱되었는지(ZERO 대체 객체가 아님).
 * 값이 하나라도 확인되지 않으면 null을 돌려 저장하지 않는다(0으로 채우지 않음).
 */
export function foreignFlowPoint(details,meta={}){
 if(!details||details.errors?.ls||details.errors?.flows||!details.flows||details.flows.asOf!==details.asOf)return null;
 if(meta.derivativesReal!==true)return null;
 const k=kstParts(details.asOf);if(!k||k.date!==details.date)return null;
 const s=marketSession(details.date),start=toMin('0845'),end=toMin(s.flowEnd);
 if(k.minutes<start||k.minutes>end)return null;
 const seg=details.flows.segments||{},spot=seg.KOSPI?.foreign,futures=seg.FUTURES?.foreign,call=seg.CALL?.foreign,put=seg.PUT?.foreign;
 if(![spot,futures,call,put].every(fin))return null;
 return {date:details.date,time:hm(Math.floor(k.minutes/5)*5),observedAt:k.iso,unit:'억원',
  spotScope:meta.spotVenue==='U'?'KRX+NXT':'KRX',derivativesVenue:meta.derivativesVenue||meta.spotVenue||'K',
  spot,futures,call,put,source:'t1601',quality:'observed'};
}

/** 같은 슬롯은 더 늦게 관측된 정상값만 덮어쓴다(오래된 관측·null로 덮지 않음). */
export async function saveForeignFlow(env,point){
 if(!point)return false;await ensureForeignFlowTable(env);
 const r=await env.DB.prepare('INSERT INTO foreign_flow(date,time,observed_at,payload) VALUES(?,?,?,?) ON CONFLICT(date,time) DO UPDATE SET observed_at=excluded.observed_at,payload=excluded.payload WHERE excluded.observed_at>foreign_flow.observed_at')
  .bind(point.date,point.time,point.observedAt,JSON.stringify(point)).run();
 return !!(r?.meta?.changes??1);
}

export async function readForeignFlow(env,date){
 try{await ensureForeignFlowTable(env);const r=await env.DB.prepare('SELECT payload FROM foreign_flow WHERE date=? ORDER BY time').bind(date).all();
  return (r.results||[]).map(x=>{try{return JSON.parse(x.payload);}catch{return null;}}).filter(Boolean);}catch{return [];}
}
