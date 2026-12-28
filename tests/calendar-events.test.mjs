import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker from '../worker/index.mjs';
import {CALENDAR_SCHEMA} from '../worker/calendar-schema.mjs';
import {applyCalendarEvents,calendarSignature,handleCalendarEvents,readCalendarEvents,syncBriefingEvents,validMonth} from '../worker/calendar-events.mjs';
import {briefingSignature,handleMarketBriefing} from '../worker/market-briefing.mjs';
import {briefingMeta,cleanEvent,displayDays,regionsOf,zonedToUtc} from '../shared/calendar-model.mjs';
import {mergeCalendarEvents} from '../shared/event-calendar.mjs';
import {calendarEnv,event} from './helpers/calendar.mjs';
const NOW=new Date('2026-12-28T01:00:00Z'),row=(env,id='mwc:2027:show')=>env.DB.db.prepare('SELECT * FROM calendar_events WHERE event_id=?').get(id),count=(env,t)=>env.DB.db.prepare('SELECT COUNT(*) n FROM '+t).get().n;
const clean=o=>{const e=cleanEvent(event(o),'2026-12-28');assert.ok(e,'valid fixture');return e;};
async function post(env,body,{now=NOW,nonce=crypto.randomUUID(),secret='unit-signing-key',headers={},time=String(+now)}={}){const text=typeof body==='string'?body:JSON.stringify(body);
 return handleCalendarEvents(new Request('https://x/internal/calendar-events',{method:'POST',headers:{'X-Market-Time':time,'X-Market-Nonce':nonce,'X-Market-Signature':await calendarSignature(secret,time,nonce,text),...headers},body:text}),env,now);}
const payload=(events,sources=[{id:'mwc',label:'MWC 공식',status:'ready'}])=>({schemaVersion:1,events,sources});

test('migration file and runtime schema are identical and rollback keeps events and history',()=>{
 const sql=readFileSync('worker/migrations/0001_calendar_events.sql','utf8').split(';\n').map(s=>s.trim()).filter(Boolean);
 assert.deepEqual(sql,CALENDAR_SCHEMA);
 assert.doesNotMatch(readFileSync('worker/migrations/0001_calendar_events.rollback.sql','utf8'),/DROP TABLE IF EXISTS calendar_(events|sources|revisions)/);
});
test('new categories match before the regex and the Korean indicator limit is unchanged',()=>{
 const base={at:'2027-01-05T03:00:00Z',sourceUrl:'https://www.korea.kr/x',source:'산업통상부',importance:'보통'};
 const out=mergeCalendarEvents([{...base,id:'p',title:'국내 산업정책 발표',category:'정부 정책'},{...base,id:'i',title:'CES 2027',category:'산업 행사'},{...base,id:'cpi',title:'한국 소비자물가',category:'경제지표',importance:'높음'},{...base,id:'rate',title:'한국은행 기준금리 결정',category:'경제지표'},{...base,id:'old',title:'한국 정책 브리핑',category:'정책'}]);
 assert.deepEqual(Object.fromEntries(out.map(e=>[e.id,e.category])),{p:'정부 정책',i:'산업 행사',rate:'경제지표'});
});
test('regions: Europe is one filter, multi-jurisdiction joins both, unknown never becomes Korea',()=>{
 assert.deepEqual(['ES','GB','CH','CN','JP','BR',''].map(c=>regionsOf(c)[0]),['EUROPE','EUROPE','EUROPE','CN','JP','GLOBAL','UNKNOWN']);
 assert.deepEqual(regionsOf('KR,US'),['KR','US']);
 assert.equal(briefingMeta({source:'처음 보는 출처'}).region,'UNKNOWN');assert.equal(briefingMeta({source:'KRX KIND'}).region,'KR');assert.equal(briefingMeta({source:'미국 BEA'}).region,'US');
});
test('time zones: DST switch, KST day change, nonexistent time, leap day, date-only stays local',()=>{
 assert.equal(zonedToUtc('2027-03-13','08:30','America/New_York'),'2027-03-13T13:30:00.000Z');
 assert.equal(zonedToUtc('2027-03-15','08:30','America/New_York'),'2027-03-15T12:30:00.000Z');
 assert.equal(zonedToUtc('2027-03-14','02:30','America/New_York'),null);
 assert.equal(zonedToUtc('2028-02-29','09:00','Asia/Seoul'),'2028-02-29T00:00:00.000Z');assert.equal(zonedToUtc('2027-02-29','09:00','Asia/Seoul'),null);
 assert.deepEqual(displayDays({dateOnly:false,startAt:'2027-01-06T02:30:00Z',endAt:'2027-01-06T03:45:00Z'}),{from:'2027-01-06',to:'2027-01-06'});
 assert.deepEqual(displayDays({dateOnly:true,localDate:'2027-01-05'}),{from:'2027-01-05',to:'2027-01-05'});
 const e=event({eventId:'ces:2027:keynote:x',dateOnly:false,startAt:'2027-01-06T02:30:00Z',localDate:'2027-01-06',localEndDate:null,timezone:'America/Los_Angeles'});
 assert.equal(cleanEvent(e),null,'local date must match the zone');assert.ok(cleanEvent({...e,localDate:'2027-01-05'}));
});
test('date-only events are not completed until the local day ends',async()=>{
 const env=await calendarEnv();await applyCalendarEvents(env,[clean({eventId:'gtc:2026:x',localDate:'2026-12-27',localEndDate:null,timezone:'America/Los_Angeles'})],NOW);
 const at=async t=>(await readCalendarEvents(env,'2026-12',new Date(t))).events[0].status;
 assert.equal(await at('2026-12-28T01:00:00Z'),'예정');assert.equal(await at('2026-12-28T09:00:00Z'),'완료');
});
test('three identical collections then one date change: one ID, one revision, new URL keeps the ID',async()=>{
 const env=await calendarEnv(),e=clean();for(let i=0;i<3;i++)await applyCalendarEvents(env,[{...e,title:i?'MWC  바르셀로나 2027':e.title}],new Date(+NOW+i*60000));
 assert.equal(row(env).version,1);assert.equal(count(env,'calendar_revisions'),0);
 const moved={...clean({localDate:'2027-03-08',localEndDate:'2027-03-11',sourceUrl:'https://www.mwcbarcelona.com/new'}),eventId:'mwc:2027:other-id'};
 for(let i=0;i<3;i++)await applyCalendarEvents(env,[{...moved}],new Date(+NOW+3600000+i*60000));
 assert.equal(count(env,'calendar_events'),1);assert.equal(count(env,'calendar_revisions'),1);
 const r=row(env);assert.equal(r.version,2);assert.equal(r.status,'변경');assert.equal(r.from_day,'2027-03-08');
 const out=await readCalendarEvents(env,'2027-03',NOW);assert.equal(out.revisions[0].prevDate,'2027-03-01');assert.equal(out.revisions[0].newDate,'2027-03-08');
});
test('concurrent identical changes apply once',async()=>{
 const env=await calendarEnv();await applyCalendarEvents(env,[clean()],NOW);
 await Promise.all([1,2,3].map(()=>applyCalendarEvents(env,[clean({localDate:'2027-03-02'})],NOW)));
 assert.equal(row(env).version,2);assert.equal(count(env,'calendar_revisions'),1);
});
test('weaker or equal-rank conflicting evidence is kept for review and never overwrites; stronger evidence wins',async()=>{
 const env=await calendarEnv();await applyCalendarEvents(env,[clean({confidence:'언론 보도',sourceId:'news',sourceKey:'n1',localDate:'2027-03-02'})],NOW);
 assert.equal((await applyCalendarEvents(env,[clean()],NOW)).changed,1);
 const weak=await applyCalendarEvents(env,[clean({confidence:'언론 보도',sourceId:'news',sourceKey:'n1',status:'취소'})],NOW);assert.equal(weak.conflicts,1);
 const equal=await applyCalendarEvents(env,[clean({sourceId:'other',sourceKey:'o1',localDate:'2027-04-01',localEndDate:null})],NOW);assert.equal(equal.conflicts,1);
 const r=row(env);assert.equal(r.status,'변경');assert.equal(r.local_date,'2027-03-01');assert.equal(r.source_id,'mwc');
 assert.match(env.DB.db.prepare("SELECT conflict FROM calendar_sources WHERE source_id='other'").get().conflict,/2027-04-01/);
});
test('older evidence from the same source cannot revert a newer change',async()=>{
 const env=await calendarEnv(),p=o=>clean({category:'정부 정책',eventId:'korea:1:effective',sourceId:'korea-press',sourceKey:'1:시행',phase:'시행',localEndDate:null,timezone:'Asia/Seoul',countryCode:'KR',...o});
 await applyCalendarEvents(env,[p({localDate:'2027-01-10',evidenceDate:'2026-12-20'})],NOW);await applyCalendarEvents(env,[p({localDate:'2027-02-01',evidenceDate:'2026-12-27'})],NOW);
 assert.equal((await applyCalendarEvents(env,[p({localDate:'2027-01-10',evidenceDate:'2026-12-20'})],NOW)).ignored,1);assert.equal(row(env,'korea:1:effective').local_date,'2027-02-01');
});
test('postponed without a new date stays on the original day with its history',async()=>{
 const env=await calendarEnv();await applyCalendarEvents(env,[clean()],NOW);await applyCalendarEvents(env,[clean({status:'연기'})],NOW);await applyCalendarEvents(env,[clean({status:'연기'})],NOW);
 const out=await readCalendarEvents(env,'2027-03',NOW);assert.equal(out.events[0].status,'연기');assert.equal(out.events[0].localDate,'2027-03-01');assert.equal(out.revisions.length,1);
});
test('year-end multi-day events appear in both months; month input is validated',async()=>{
 const env=await calendarEnv();await applyCalendarEvents(env,[clean({localDate:'2026-12-30',localEndDate:'2027-01-02'})],NOW);
 for(const m of ['2026-12','2027-01'])assert.equal((await readCalendarEvents(env,m,NOW)).events.length,1,m);
 assert.equal((await readCalendarEvents(env,'2027-02',NOW)).events.length,0);
 assert.deepEqual(['2027-01','2025-12','2028-06','2028-07','2025-11','2027-13','2027-1','x'].map(m=>validMonth(m,NOW)),[true,true,true,false,false,false,false,false]);
});
test('signed upload: auth, replay, size, count, field allow-list and partial source failure',async()=>{
 const env=await calendarEnv(),ok=await post(env,payload([event({secret:'x',title:'<b>MWC</b>'})]));assert.equal(ok.status,200);
 assert.equal((await post(env,payload([]),{secret:'wrong'})).status,401);
 assert.equal((await post(env,payload([]),{headers:{Origin:'https://codingzoaa.github.io'}})).status,403);
 assert.equal((await post(env,payload([]),{time:String(+NOW-400000)})).status,401);
 const text=JSON.stringify(payload([])),t=String(+NOW),n=crypto.randomUUID(),other=await briefingSignature('unit-signing-key',t,n,text);
 assert.equal((await handleCalendarEvents(new Request('https://x/internal/calendar-events',{method:'POST',headers:{'X-Market-Time':t,'X-Market-Nonce':n,'X-Market-Signature':other},body:text}),env,NOW)).status,401,'a briefing signature is not accepted here');
 const nonce=crypto.randomUUID();assert.equal((await post(env,payload([]),{nonce})).status,200);assert.equal((await post(env,payload([]),{nonce})).status,409);
 assert.equal((await post(env,'x'.repeat(300001))).status,413);assert.equal((await post(env,payload(Array.from({length:101},(_,i)=>event({eventId:'mwc:'+i+':show'}))))).status,400);
 for(const bad of [{sourceUrl:'http://x.com'},{sourceUrl:'javascript:alert(1)'},{localDate:'2027-02-30'},{phase:'기타'},{confidence:'확실'},{timezone:'Mars/Base'},{category:'공모'},{startAt:'2027-03-01T00:00:00Z'}])assert.equal((await post(env,payload([event(bad)]))).status,400,JSON.stringify(bad));
 const fail=await post(env,payload([],[{id:'mwc',label:'MWC 공식',status:'delayed',error:'HTTP_403'}]));assert.equal(fail.status,200);
 const out=await readCalendarEvents(env,'2027-03',NOW);assert.equal(out.events.length,1);assert.equal(out.events[0].status,'예정');assert.equal('secret' in out.events[0],false);
 assert.equal(out.sources[0].status,'delayed');assert.ok(out.sources[0].lastSuccessAt,'last success survives a failure');
});
test('public route: works without tables, rejects writes and bad months, exposes no secrets or settings',async()=>{
 const {calendarDb}=await import('./helpers/calendar.mjs'),env={DB:calendarDb(),TELEGRAM_BOT_TOKEN:'tok-secret',TELEGRAM_CHAT_ID:'chat-secret'},month=new Date().toISOString().slice(0,7);
 const get=(p,o)=>worker.fetch(new Request('https://x'+p,o),env,{waitUntil(){}});
 const r=await get('/api/calendar-events?month='+month);assert.equal(r.status,200);const body=await r.text();assert.deepEqual(JSON.parse(body).events,[]);assert.doesNotMatch(body,/tok-secret|chat-secret/);
 assert.equal((await get('/api/calendar-events?month=1999-01')).status,400);assert.equal((await get('/api/calendar-events',{method:'POST'})).status,405);assert.equal((await get('/internal/calendar-events',{method:'POST',body:'{}'})).status,401);
});
test('300 briefing events plus one new event are both readable; the 300 limit and old payloads still work',async()=>{
 const env=await calendarEnv(),now=NOW,at=now.toISOString();
 const send=async n=>{const body=JSON.stringify({schemaVersion:1,date:'2026-12-28',retrievedAt:at,news:[],events:Array.from({length:n},(_,i)=>({id:'e'+i,title:'일정 '+i,at:'2027-01-05T03:00:00Z',category:'실적',source:'x',sourceUrl:'https://x.com/'+i,...(i===0?{region:'US',confidence:'공식 확정',verifiedAt:at}:i===1?{region:'MARS',confidence:'?'}:{})})),sourceStatus:{news:'delayed',events:'ready'}}),t=String(+now),nonce=crypto.randomUUID();
  return handleMarketBriefing(new Request('https://x/internal/market-briefing',{method:'POST',headers:{'X-Market-Time':t,'X-Market-Nonce':nonce,'X-Market-Signature':await briefingSignature('unit-signing-key',t,nonce,body)},body}),env,now);};
 assert.equal((await send(301)).status,400);assert.equal((await send(300)).status,200);assert.equal((await post(env,payload([event()]))).status,200);
 const saved=JSON.parse(env.DB.db.prepare("SELECT payload FROM state WHERE id='market-briefing:v1:news:2026-12-28'").get().payload).events;
 assert.equal(saved.length,300);assert.equal(saved[0].region,'US');assert.equal('region' in saved[1],false);assert.equal('confidence' in saved[2],false);
 assert.equal((await readCalendarEvents(env,'2027-03',now)).events.length,1);
});
test('stable briefing IDs share change tracking; carried rows are not treated as newly verified',async()=>{
 const env=await calendarEnv(),e=(day,verifiedAt=NOW.toISOString())=>({id:'kind-listing-가나다',title:'가나다 · 상장 예정',at:day+'T12:00:00+09:00',dateOnly:true,category:'공모',source:'KRX KIND',sourceUrl:'https://kind.krx.co.kr/x',verifiedAt});
 await syncBriefingEvents(env,[e('2027-01-05'),{...e('2027-01-05'),id:'us-earn-MU-20270105'}],NOW);assert.equal(count(env,'calendar_events'),1);
 assert.equal((await syncBriefingEvents(env,[e('2027-01-07','2026-12-26T00:00:00Z')],NOW)).changed,0);
 assert.equal((await syncBriefingEvents(env,[e('2027-01-07')],NOW)).changed,1);
 const out=await readCalendarEvents(env,'2027-01',NOW);assert.equal(out.events.length,0,'the briefing already lists it');assert.equal(out.revisions[0].eventId,'kind-listing-가나다');
});
