import test from 'node:test';import assert from 'node:assert/strict';
import {SQLiteD1} from './helpers/sqlite-d1.mjs';
import {digestSlot,buildVwmaDigest,deliverVwmaDigest} from '../worker/vwma-digest.mjs';
import {deliverVwmaAlerts} from '../worker/vwma-alerts.mjs';
const date='2026-11-30',at=time=>new Date(date+'T'+time+':00+09:00');
const row=(symbol,bits,time='09:25',name='테스트주')=>({symbol,name,checkedAt:at(time).toISOString(),frames:Object.fromEntries(['5','60','240','D'].map((f,i)=>[f,{gap:bits[i]==='1'?1:-1,vwma:100,barAt:at(time).toISOString()}]))});
const data=rows=>({date,status:'collecting',rows});
function fixture(rows){const db=new SQLiteD1();db.sqlite.exec('CREATE TABLE state(id TEXT PRIMARY KEY,payload TEXT)');db.sqlite.prepare('INSERT INTO state VALUES(?,?)').run('vwma-scanner:v5',JSON.stringify(data(rows)));return {db,env:{DB:db,TELEGRAM_BOT_TOKEN:'synthetic-secret',TELEGRAM_CHAT_ID:'synthetic-chat'}};}
test('exact schedule includes 09:00 and 15:30 and has fourteen weekday slots',()=>{
 let count=0;for(let m=0;m<1440;m++){const time=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');if(digestSlot(at(time)))count++;}
 assert.equal(count,14);for(const t of ['09:00','09:30','15:30'])assert.ok(digestSlot(at(t)));
 for(const t of ['08:30','09:05','15:35','16:00'])assert.equal(digestSlot(at(t)),null);
 assert.equal(digestSlot(new Date('2026-12-05T09:00:00+09:00')),null);
});
test('report lists only stock names and codes and splits large change lists within Telegram limit',()=>{
 const rows=Array.from({length:50},(_,i)=>row(String(100000+i),i%2?'1111':'0000','09:25','종목'.repeat(20)+i));
 const previous={date,at:at('09:00').toISOString(),rows:rows.map(r=>({symbol:r.symbol,pattern:'중기 전환'}))};
 const report=buildVwmaDigest(data(rows),previous,[],at('09:30'));
 assert.doesNotMatch(report.messages.join('\n'),/ · 09:25/);assert.equal(report.rows.length,50);assert.ok(report.messages.length>1);assert.ok(report.messages.every(m=>m.length<3500));
 for(const r of rows)assert.match(report.messages.join('\n'),new RegExp(r.symbol));
 assert.match(report.messages.join('\n'),/상승 정렬.*25종목/);
});
test('changes compare previous report and retain intermediate A to B to A observations',()=>{
 const previous={date,at:at('09:00').toISOString(),rows:[{symbol:'005930',pattern:'단기 전환'}]};
 const events=[{date,symbol:'005930',name:'삼성전자',from:'단기 전환',to:'상승 정렬',checkedAt:at('09:10').toISOString()},{date,symbol:'005930',name:'삼성전자',from:'상승 정렬',to:'단기 전환',checkedAt:at('09:20').toISOString()}];
 const report=buildVwmaDigest(data([row('005930','1100')]),previous,events,at('09:30'));
 assert.equal(report.changeCount,1);assert.match(report.messages.join('\n'),/단기 전환 → 상승 정렬/);assert.match(report.messages.join('\n'),/상승 정렬 → 단기 전환/);
 assert.equal(buildVwmaDigest(data([row('005930','1110')]),previous,[],at('09:30')).changeCount,1);
});
test('first report, invalid frames, stale samples and prior-day data do not invent transitions',()=>{
 const stale=row('005930','1111','09:00'),invalid={...row('000660','1111'),frames:{}};
 const report=buildVwmaDigest(data([stale,invalid]),null,[],at('10:30'));
 assert.equal(report.rows.length,0);assert.equal(report.pendingCount,2);assert.equal(report.changeCount,0);
 assert.match(report.messages.join('\n'),/조회 지연/);
 const old=buildVwmaDigest({...data([row('005930','1111')]),date:'2026-11-27'},null,[],at('09:00'));
 assert.equal(old.rows.length,0);assert.match(old.messages[0],/당일 검색 결과 수집 대기/);
});
test('delivery persists successful baseline and deduplicates concurrent invocations',async()=>{
 const {db,env}=fixture([row('005930','1100')]);let count=0;const fetcher=async()=>{count++;return Response.json({ok:true,result:{message_id:count}});};
 try{const results=await Promise.all([deliverVwmaDigest(env,{now:at('09:30'),fetcher}),deliverVwmaDigest(env,{now:at('09:30'),fetcher})]);assert.equal(count,1);assert.ok(results.some(r=>r.status==='sent'));await deliverVwmaDigest(env,{now:at('09:30'),fetcher});assert.equal(count,1);assert.ok(db.sqlite.prepare("SELECT payload FROM state WHERE id='vwma-digest:v1:last'").get());}finally{db.close();}
});
test('unconfigured delivery and outside hours never send; timeout is not retried or counted successful',async()=>{
 const {db,env}=fixture([]);let calls=0;const fetcher=async()=>{calls++;throw Error('synthetic-secret');};
 try{assert.equal((await deliverVwmaDigest(env,{now:at('16:00'),fetcher})).status,'outside-schedule');assert.equal(calls,0);delete env.TELEGRAM_CHAT_ID;assert.equal((await deliverVwmaDigest(env,{now:at('09:30'),fetcher})).status,'configuration-required');env.TELEGRAM_CHAT_ID='synthetic-chat';assert.equal((await deliverVwmaDigest(env,{now:at('09:30'),fetcher})).status,'uncertain');await deliverVwmaDigest(env,{now:at('09:30'),fetcher});assert.equal(calls,1);assert.equal(db.sqlite.prepare("SELECT payload FROM state WHERE id='vwma-digest:v1:last'").get(),undefined);}finally{db.close();}
});
test('collector records transitions for digest without individual Telegram sends',async()=>{
 const {db,env}=fixture([row('005930','1100','09:00')]);let calls=0;const fetcher=async()=>{calls++;throw Error('must not send');};
 try{await deliverVwmaAlerts(env,{now:at('09:00'),fetcher,recordOnly:true});db.sqlite.prepare('UPDATE state SET payload=? WHERE id=?').run(JSON.stringify(data([row('005930','1110','09:05')])),'vwma-scanner:v5');await deliverVwmaAlerts(env,{now:at('09:05'),fetcher,recordOnly:true});assert.equal(calls,0);const records=db.sqlite.prepare("SELECT payload FROM state WHERE id LIKE 'vwma-alert:v1:event:%'").all();assert.equal(records.length,1);assert.equal(JSON.parse(records[0].payload).status,'recorded');}finally{db.close();}
});
test('both normal groups and changed names include current stored percentage without observation times',()=>{
 const r={...row('030530','1111'),name:'원익홀딩스',changePct:-2.34};
 const previous={date,at:at('09:00').toISOString(),rows:[{symbol:r.symbol,pattern:'단기 전환'}]};
 const event={date,symbol:r.symbol,name:r.name,from:'단기 전환',to:'상승 정렬',changePct:99,checkedAt:at('09:20').toISOString()};
 const text=buildVwmaDigest(data([r]),previous,[event],at('09:30')).messages.join('\n');
 assert.match(text,/원익홀딩스 \(030530\) -2\.34%/);
 assert.match(text,/원익홀딩스 \(030530\) -2\.34% · 단기 전환 → 상승 정렬/);
 assert.doesNotMatch(text,/99\.00%|09:25|09:20/);
});
test('failed retained results and results older than ten minutes stay outside fresh type groups',()=>{const failed={...row('005930','1111'),fresh:false};const delayed={...row('000660','1111','09:19'),fresh:true};const report=buildVwmaDigest(data([failed,delayed]),null,[],at('09:30'));assert.equal(report.rows.length,0);assert.equal(report.pendingCount,2);assert.match(report.messages.join('\n'),/조회 지연/);});
