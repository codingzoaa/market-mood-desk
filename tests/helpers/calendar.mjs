// D1 대역: batch를 실제 D1처럼 한 트랜잭션으로 묶습니다(동시 실행 검사용).
import {memD1} from './d1.mjs';
import {ensureCalendarTables} from '../../worker/calendar-schema.mjs';
export function calendarDb(){
 const m=memD1(),db=m.db;
 const st=(sql,args=[])=>({sql,args,bind:(...a)=>st(sql,a),first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})});
 return {db,prepare:sql=>st(sql),batch:async list=>{db.exec('BEGIN');try{const out=list.map(q=>({meta:{changes:Number(db.prepare(q.sql).run(...q.args).changes)}}));db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}};
}
export async function calendarEnv(extra={}){const env={DB:calendarDb(),INTERNAL_SIGNING_KEY:'unit-signing-key',...extra};await ensureCalendarTables(env);return env;}
export const event=(o={})=>({eventId:'mwc:2027:show',category:'산업 행사',title:'MWC 바르셀로나 2027',series:'MWC',edition:'2027',phase:'개최',startAt:null,endAt:null,localDate:'2027-03-01',localEndDate:'2027-03-04',dateOnly:true,timezone:'Europe/Madrid',countryCode:'ES',sectors:['통신'],confidence:'공식 확정',status:'예정',place:'바르셀로나',sourceId:'mwc',sourceKey:o.eventId||'mwc:2027:show',sourceName:'MWC 공식',sourceUrl:'https://www.mwcbarcelona.com/',evidenceDate:null,aliases:[],...o});
