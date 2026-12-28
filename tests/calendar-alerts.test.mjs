import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.mjs';
import {applyCalendarEvents} from '../worker/calendar-events.mjs';
import {cleanSettings,defaultSettings,handleCalendarAlerts,readSettings,runCalendarAlerts,splitMessages} from '../worker/calendar-alerts.mjs';
import {keyHash} from '../worker/personal-notes.mjs';
import {cleanEvent} from '../shared/calendar-model.mjs';
import {calendarEnv,event} from './helpers/calendar.mjs';
const KEY='k'.repeat(40),T=s=>new Date(s+'+09:00'),SETUP=T('2026-12-20T12:00:00');
const clean=o=>{const e=cleanEvent(event(o));assert.ok(e);return e;};
const reply=(d,status=200)=>new Response(JSON.stringify(d),{status});
// 가짜 텔레그램: 실제 api.telegram.org에는 접속하지 않습니다.
function telegram(plan=[]){const calls=[];const f=async(url,o)=>{calls.push(JSON.parse(o.body).text);const p=plan.shift();if(p==='timeout')throw new DOMException('t','TimeoutError');if(p)return new Response(JSON.stringify({ok:false,parameters:{retry_after:p.after}}),{status:p.status});return new Response(JSON.stringify({ok:true,result:{message_id:1}}));};return {calls,f};}
async function setup(extra={},settings={}){
 const env=await calendarEnv({TELEGRAM_BOT_TOKEN:'tok-secret',TELEGRAM_CHAT_ID:'chat-secret',...extra});
 env.DB.db.prepare('INSERT INTO state VALUES(?,?)').run('pnote:owner',JSON.stringify({hash:await keyHash(KEY)}));
 const r=await put(env,{...defaultSettings(),enabled:true,...settings},SETUP);assert.equal(r.status,200);return env;
}
const call=(env,o,now)=>handleCalendarAlerts(new Request('https://x/api/calendar-alerts',o),env,reply,now),put=(env,b,now,key=KEY)=>call(env,{method:'PUT',headers:{Authorization:'Bearer '+key},body:JSON.stringify(b)},now);
const run=(env,at,t)=>runCalendarAlerts(env,T(at),{fetcher:t.f}),logs=env=>env.DB.db.prepare('SELECT stage,status,version FROM calendar_alert_logs ORDER BY claimed_at,stage').all().map(r=>({...r}));

test('settings need the owner key, never claim ownership and never reveal token or chat id',async()=>{
 const env=await setup();assert.equal((await call(env,{method:'GET'})).status,401);assert.equal((await put(env,defaultSettings(),SETUP,'z'.repeat(40))).status,403);
 const text=await (await call(env,{headers:{Authorization:'Bearer '+KEY}})).text();assert.doesNotMatch(text,/tok-secret|chat-secret|chat_id/);assert.equal(JSON.parse(text).enabled,true);
 for(const bad of [{...defaultSettings(),stages:[]},{...defaultSettings(),categories:['실적']},{...defaultSettings(),enabled:'1'},{...defaultSettings(),stages:defaultSettings().stages.map(s=>({...s,time:'07:03'}))}])assert.equal((await put(env,bad,SETUP)).status,400);
 const fresh=await calendarEnv();assert.equal((await put(fresh,defaultSettings(),SETUP)).status,403);assert.equal(fresh.DB.db.prepare("SELECT COUNT(*) n FROM state").get().n,0);
 const preflight=await worker.fetch(new Request('https://x/api/calendar-alerts',{method:'OPTIONS',headers:{Origin:'https://codingzoaa.github.io'}}),env,{waitUntil(){}});assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),'https://codingzoaa.github.io');assert.match(preflight.headers.get('Access-Control-Allow-Methods'),/PUT/);
});
test('off by default, off when paused, env fallback uses recommended defaults',async()=>{
 const env=await calendarEnv({TELEGRAM_BOT_TOKEN:'a',TELEGRAM_CHAT_ID:'b'}),t=telegram();await applyCalendarEvents(env,[clean()],SETUP);
 assert.equal((await run(env,'2027-02-28T07:00:00',t)).status,'disabled');env.CALENDAR_ALERTS_DEFAULT_ON='1';env.CALENDAR_ALERTS_PAUSED='1';assert.equal((await run(env,'2027-02-28T07:00:00',t)).status,'off');
 assert.equal(t.calls.length,0);env.CALENDAR_ALERTS_PAUSED='0';await run(env,'2027-02-28T07:00:00',t);assert.equal(t.calls.length,1);
});
test('D-7, D-3, D-1 and same day at 07:00 KST incl. weekends, start day only for multi-day events',async()=>{
 const env=await setup(),t=telegram();await applyCalendarEvents(env,[clean({localDate:'2026-12-30',localEndDate:'2027-01-02'})],SETUP);
 for(let d=Date.parse('2026-12-21T00:00:00Z');d<=Date.parse('2027-01-03T00:00:00Z');d+=864e5)for(const h of ['06:55','07:00','07:05','12:00'])await run(env,new Date(d).toISOString().slice(0,10)+'T'+h+':00',t);
 assert.deepEqual(t.calls.map(c=>c.split('\n')[0]),['📅 마킨뷰 일정 D-7 · 12/30(수)','📅 마킨뷰 일정 D-3 · 12/30(수)','📅 마킨뷰 일정 D-1 · 12/30(수)','📅 마킨뷰 일정 당일 · 12/30(수)']);
 assert.match(t.calls[0],/12\/30\(수\)~1\/2\(토\) 시간 미정/);assert.match(t.calls[0],/https:\/\/codingzoaa\.github\.io\/pulse\/#calendar$/);
});
test('an event before 07:00 is announced the day before with its exact time and left out of the morning list',async()=>{
 const env=await setup(),t=telegram();await applyCalendarEvents(env,[clean({eventId:'gtc:2027:keynote',dateOnly:false,startAt:'2027-01-09T18:30:00Z',localDate:'2027-01-09',localEndDate:null,timezone:'America/New_York'})],SETUP);
 await run(env,'2027-01-09T07:00:00',t);await run(env,'2027-01-10T07:00:00',t);assert.equal(t.calls.length,1);assert.match(t.calls[0],/1\/10\(일\) 03:30 KST/);
});
test('past stages are not sent retroactively for late events, late activation or edited settings',async()=>{
 const env=await setup(),t=telegram();await applyCalendarEvents(env,[clean({localDate:'2027-01-04',localEndDate:null})],T('2027-01-03T07:10:00'));await run(env,'2027-01-03T07:15:00',t);assert.equal(t.calls.length,0);
 const late=await setup();await applyCalendarEvents(late,[clean({localDate:'2027-01-04',localEndDate:null})],SETUP);await put(late,{...defaultSettings(),enabled:true},T('2027-01-03T07:20:00'));await run(late,'2027-01-03T07:25:00',t);assert.equal(t.calls.length,0);
});
test('parallel cron runs claim once',async()=>{
 const env=await setup(),t=telegram();await applyCalendarEvents(env,[clean({localDate:'2027-01-04',localEndDate:null})],SETUP);await Promise.all([1,2,3].map(()=>run(env,'2027-01-03T07:00:00',t)));assert.equal(t.calls.length,1);
});
test('429 waits retry_after then sends once; timeout and 5xx are never resent; 4xx is final',async()=>{
 const seed=async()=>{const env=await setup();await applyCalendarEvents(env,[clean({localDate:'2027-01-04',localEndDate:null})],SETUP);return env;};
 let env=await seed(),t=telegram([{status:429,after:400}]);await run(env,'2027-01-03T07:00:00',t);await run(env,'2027-01-03T07:05:00',t);assert.equal(t.calls.length,1);await run(env,'2027-01-03T07:10:00',t);await run(env,'2027-01-03T07:15:00',t);assert.equal(t.calls.length,2);assert.equal(logs(env)[0].status,'sent');
 for(const [p,status] of [['timeout','unknown'],[{status:502},'unknown'],[{status:400},'failed']]){env=await seed();t=telegram([p]);for(const m of ['00','05','30'])await run(env,'2027-01-03T07:'+m+':00',t);assert.equal(t.calls.length,1);assert.equal(logs(env)[0].status,status);}
});
test('a change supersedes the old schedule, sends one change notice and no duplicate regular notice that day',async()=>{
 const env=await setup({},{changesEnabled:true}),t=telegram([{status:429,after:600}]);await applyCalendarEvents(env,[clean({localDate:'2027-01-04',localEndDate:null})],SETUP);
 await run(env,'2027-01-01T07:00:00',t);assert.equal(logs(env)[0].status,'retry');
 await applyCalendarEvents(env,[clean({localDate:'2027-01-08',localEndDate:null})],T('2027-01-01T06:58:00'));assert.equal(logs(env)[0].status,'superseded');
 await run(env,'2027-01-01T07:15:00',t);await run(env,'2027-01-01T07:20:00',t);assert.equal(t.calls.length,2);assert.match(t.calls[1],/\[변경\][\s\S]*1\/4\(월\) 시간 미정 → 1\/8\(금\) 시간 미정/);
 const n=t.calls.length;await run(env,'2027-01-03T07:00:00',t);await run(env,'2027-01-04T07:00:00',t);assert.equal(t.calls.length,n,'nothing for the old date');await run(env,'2027-01-05T07:00:00',t);assert.equal(t.calls.length,n+1);
 const same=await setup({},{changesEnabled:true}),s=telegram();await applyCalendarEvents(same,[clean({localDate:'2027-01-04',localEndDate:null})],SETUP);await applyCalendarEvents(same,[clean({localDate:'2027-01-08',localEndDate:null})],T('2027-01-01T06:50:00'));
 await run(same,'2027-01-01T06:55:00',s);await run(same,'2027-01-01T07:00:00',s);assert.equal(s.calls.length,1,'D-7 on the change day is not repeated');
});
test('postponed or cancelled events get no regular notice; cancellation notice only when enabled',async()=>{
 for(const [changes,want] of [[false,0],[true,1]]){const env=await setup({},{changesEnabled:changes}),t=telegram();await applyCalendarEvents(env,[clean({localDate:'2027-01-04',localEndDate:null})],SETUP);await applyCalendarEvents(env,[clean({localDate:'2027-01-04',localEndDate:null,status:'취소'})],T('2027-01-02T10:00:00'));
  for(const d of ['02T10:05','03T07:00','04T07:00'])await run(env,'2027-01-'+d+':00',t);assert.equal(t.calls.length,want);if(want)assert.match(t.calls[0],/\[취소\]/);}
});
test('turning alerts off or changing the event just before sending stops the message',async()=>{
 const env=await setup();await applyCalendarEvents(env,[clean({localDate:'2027-01-04',localEndDate:null})],SETUP);const t=telegram(),prepare=env.DB.prepare;
 env.DB.prepare=sql=>{const q=prepare(sql);if(/INSERT INTO calendar_alert_logs/.test(sql))env.DB.db.exec("UPDATE calendar_events SET status='취소',version=2");return q;};
 await run(env,'2027-01-03T07:00:00',t);assert.equal(t.calls.length,0);assert.equal(logs(env)[0].status,'skipped');
});
test('filters by category and confidence; per-stage time; long lists are split under the limit',async()=>{
 const stages=defaultSettings().stages.map(s=>s.offset===1?{...s,time:'21:30'}:s),env=await setup({},{stages}),t=telegram();
 await applyCalendarEvents(env,Array.from({length:60},(_,i)=>clean({eventId:'ev:2027:n'+i,title:'행사 '+i+' '+'가'.repeat(100),localDate:'2027-01-04',localEndDate:null})),SETUP);
 await applyCalendarEvents(env,[clean({eventId:'news:x:1',title:'언론만',confidence:'언론 보도',sourceId:'news',sourceKey:'x',localDate:'2027-01-04',localEndDate:null})],SETUP);
 await run(env,'2027-01-03T07:00:00',t);assert.equal(t.calls.length,0);await run(env,'2027-01-03T21:30:00',t);assert.ok(t.calls.length>1);assert.ok(t.calls.every(c=>c.length<=4000));assert.equal(t.calls.join('').match(/• /g).length,60);assert.doesNotMatch(t.calls.join(''),/언론만/);
 assert.equal(splitMessages('h',[],String).length,0);assert.ok(cleanSettings(await readSettings(env)));
});
test('only the general five-minute cron runs calendar alerts',async()=>{
 const src=(await import('node:fs')).readFileSync('worker/index.mjs','utf8');assert.ok(src.includes("if(env.CALENDAR_ALERTS_PAUSED!=='1'&&event.cron==='*/5 * * * *')ctx.waitUntil(runCalendarAlerts"));
 const d=(await import('../worker/telegram-delivery.mjs')).DELIVERY_CRONS;assert.deepEqual(d,['*/5 7 * * MON-FRI','*/5 8-14 * * MON-FRI']);
});
