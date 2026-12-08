import test from 'node:test';import assert from 'node:assert/strict';
import {SQLiteD1} from './helpers/sqlite-d1.mjs';
import {digestSlot,buildVwmaDigest,deliverVwmaDigest} from '../worker/vwma-digest.mjs';
import {deliverVwmaAlerts} from '../worker/vwma-alerts.mjs';
const date='2026-11-30',at=time=>new Date(date+'T'+time+':00+09:00');
const row=(symbol,bits,time='09:55',name='테스트주')=>({symbol,name,checkedAt:at(time).toISOString(),frames:Object.fromEntries(['15','60','240','D'].map((f,i)=>[f,{gap:bits[i]==='1'?1:-1,vwma:100,barAt:at(time).toISOString()}]))});
const data=rows=>({date,status:'collecting',rows});
function fixture(rows){const db=new SQLiteD1();db.sqlite.exec('CREATE TABLE state(id TEXT PRIMARY KEY,payload TEXT)');db.sqlite.prepare('INSERT INTO state VALUES(?,?)').run('vwma-scanner:v7',JSON.stringify(data(rows)));return {db,env:{DB:db,VWMA_HOURLY_TELEGRAM_ENABLED:'true',TELEGRAM_BOT_TOKEN:'synthetic-secret',TELEGRAM_CHAT_ID:'synthetic-chat'}};}
test('hourly schedule has twelve weekday hourly slots from 09:00 through 20:00',()=>{
 let count=0;for(let m=0;m<1440;m++){const time=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');if(digestSlot(at(time)))count++;}
 assert.equal(count,12);for(const t of ['09:00','10:00','15:00'])assert.ok(digestSlot(at(t)));
 for(const t of ['08:00','09:30','15:30','20:30','21:00'])assert.equal(digestSlot(at(t)),null);
 assert.equal(digestSlot(new Date('2026-12-05T09:00:00+09:00')),null);
});
test('report lists only stock names and codes and splits large change lists within Telegram limit',()=>{
 const rows=Array.from({length:50},(_,i)=>row(String(100000+i),i%2?'1111':'0000','09:55','종목'.repeat(20)+i));
 const previous={seriesPolicy:"LS_U_COMPLETED_V1",date,at:at('09:00').toISOString(),rows:rows.map(r=>({symbol:r.symbol,pattern:'중기 전환'}))};
 const report=buildVwmaDigest(data(rows),previous,[],at('10:00'));
 assert.doesNotMatch(report.messages.join('\n'),/ · 09:25/);assert.equal(report.rows.length,50);assert.ok(report.messages.length>1);assert.ok(report.messages.every(m=>m.length<3500));
 for(const r of rows)assert.match(report.messages.join('\n'),new RegExp(r.symbol));
 assert.doesNotMatch(report.messages.join('\n'),/\[상승 정렬\]/);
});
test('changes compare hourly endpoints and exclude A to B to A round trips',()=>{
 const previous={seriesPolicy:"LS_U_COMPLETED_V1",date,at:at('09:00').toISOString(),rows:[{symbol:'005930',pattern:'단기 전환'}]};
 const events=[{date,symbol:'005930',name:'삼성전자',from:'단기 전환',to:'상승 정렬',checkedAt:at('09:10').toISOString()},{date,symbol:'005930',name:'삼성전자',from:'상승 정렬',to:'단기 전환',checkedAt:at('09:20').toISOString()}];
 const report=buildVwmaDigest(data([row('005930','1100')]),previous,events,at('10:00'));
 assert.equal(report.changeCount,0);assert.doesNotMatch(report.messages.join('\n'),/단기 전환 → 상승 정렬|상승 정렬 → 단기 전환/);
 assert.equal(buildVwmaDigest(data([row('005930','1110')]),previous,[],at('10:00')).changeCount,1);
});
test('first report, invalid frames, stale samples and prior-day data do not invent transitions',()=>{
 const stale=row('005930','1111','09:00'),invalid={...row('000660','1111'),frames:{}};
 const report=buildVwmaDigest(data([stale,invalid]),null,[],at('11:00'));
 assert.equal(report.rows.length,0);assert.equal(report.pendingCount,2);assert.equal(report.changeCount,0);
 assert.deepEqual(report.messages,[]);
 const old=buildVwmaDigest({...data([row('005930','1111')]),date:'2026-11-27'},null,[],at('09:00'));
 assert.equal(old.rows.length,0);assert.deepEqual(old.messages,[]);
});
test('delivery persists successful baseline and deduplicates concurrent invocations',async()=>{
 const {db,env}=fixture([row('005930','1100')]);let count=0;const fetcher=async()=>{count++;return Response.json({ok:true,result:{message_id:count}});};
 try{db.sqlite.prepare('INSERT INTO state VALUES(?,?)').run('vwma-hourly:v3:'+date+':0900',JSON.stringify({date,frameSet:['15','60','240','D'],seriesPolicy:'LS_U_COMPLETED_V1',at:at('09:00').toISOString(),rows:[{symbol:'005930',pattern:'초기 반등',checkedAt:at('08:55').toISOString()}]}));const results=await Promise.all([deliverVwmaDigest(env,{now:at('10:00'),fetcher}),deliverVwmaDigest(env,{now:at('10:00'),fetcher})]);assert.equal(count,1);assert.ok(results.some(r=>r.status==='sent'));await deliverVwmaDigest(env,{now:at('10:00'),fetcher});assert.equal(count,1);assert.ok(db.sqlite.prepare("SELECT payload FROM state WHERE id='vwma-digest:v1:last'").get());}finally{db.close();}
});
test('unconfigured delivery and outside hours never send; timeout is not retried or counted successful',async()=>{
 const {db,env}=fixture([]);let calls=0;const fetcher=async()=>{calls++;throw Error('synthetic-secret');};
 try{assert.equal((await deliverVwmaDigest(env,{now:at('21:00'),fetcher})).status,'outside-schedule');assert.equal(calls,0);delete env.TELEGRAM_CHAT_ID;assert.equal((await deliverVwmaDigest(env,{now:at('10:00'),fetcher})).status,'configuration-required');env.TELEGRAM_CHAT_ID='synthetic-chat';assert.equal((await deliverVwmaDigest(env,{now:at('20:00'),fetcher})).status,'uncertain');await deliverVwmaDigest(env,{now:at('20:00'),fetcher});assert.equal(calls,1);assert.equal(db.sqlite.prepare("SELECT payload FROM state WHERE id='vwma-digest:v1:last'").get(),undefined);}finally{db.close();}
});
test('collector records transitions for digest without individual Telegram sends',async()=>{
 const {db,env}=fixture([row('005930','1100','09:00')]);let calls=0;const fetcher=async()=>{calls++;throw Error('must not send');};
 try{await deliverVwmaAlerts(env,{now:at('09:00'),fetcher,recordOnly:true});db.sqlite.prepare('UPDATE state SET payload=? WHERE id=?').run(JSON.stringify(data([row('005930','1110','09:05')])),'vwma-scanner:v7');await deliverVwmaAlerts(env,{now:at('09:05'),fetcher,recordOnly:true});assert.equal(calls,0);const records=db.sqlite.prepare("SELECT payload FROM state WHERE id LIKE 'vwma-alert:v1:event:%'").all();assert.equal(records.length,1);assert.equal(JSON.parse(records[0].payload).status,'recorded');}finally{db.close();}
});
test('both normal groups and changed names include current stored percentage without observation times',()=>{
 const r={...row('030530','1111'),name:'원익홀딩스',changePct:-2.34};
 const previous={seriesPolicy:"LS_U_COMPLETED_V1",date,at:at('09:00').toISOString(),rows:[{symbol:r.symbol,pattern:'단기 전환'}]};
 const event={date,symbol:r.symbol,name:r.name,from:'단기 전환',to:'상승 정렬',changePct:99,checkedAt:at('09:20').toISOString()};
 const text=buildVwmaDigest(data([r]),previous,[event],at('10:00')).messages.join('\n');
 assert.match(text,/원익홀딩스 \(030530\) -2\.34%/);
 assert.match(text,/원익홀딩스 \(030530\) -2\.34% · 단기 전환 → 상승 정렬/);
 assert.doesNotMatch(text,/99\.00%|09:25|09:20/);
});
test('failed retained results and results older than ten minutes stay outside fresh type groups',()=>{const failed={...row('005930','1111'),fresh:false};const delayed={...row('000660','1111','09:19'),fresh:true};const report=buildVwmaDigest(data([failed,delayed]),null,[],at('10:00'));assert.equal(report.rows.length,0);assert.equal(report.pendingCount,2);assert.deepEqual(report.messages,[]);});
test('user example produces two final changes, one line per stock, and omits restored LG and SPG types',()=>{
 const previous={seriesPolicy:"LS_U_COMPLETED_V1",date,at:at('12:00').toISOString(),rows:[{symbol:'068270',pattern:'상승 정렬'},{symbol:'066570',pattern:'단기 전환'},{symbol:'005380',pattern:'단기 전환'},{symbol:'058610',pattern:'상승 정렬'}]};
 const rows=[{...row('068270','0111','12:55','셀트리온'),changePct:-.45},{...row('066570','1100','12:55','LG전자'),changePct:-.65},{...row('005380','1010','12:55','현대차'),changePct:-.8},{...row('058610','1111','12:55','에스피지'),changePct:2.9}];
 const events=[{symbol:'066570',from:'단기 전환',to:'혼합'},{symbol:'066570',from:'혼합',to:'단기 전환'},{symbol:'058610',from:'상승 정렬',to:'눌림목 관찰'},{symbol:'058610',from:'눌림목 관찰',to:'상승 정렬'}].map(e=>({...e,date,checkedAt:at('12:30').toISOString()}));
 const report=buildVwmaDigest(data(rows),previous,events,at('13:00')),text=report.messages.join('\n'),changed=text.slice(text.indexOf('🔄'));
 assert.equal(report.changeCount,2);assert.match(changed,/유형 변경 · 2종목/);assert.match(changed,/12:00 → 13:00 · 최종 유형/);assert.match(changed,/셀트리온 \(068270\) -0.45% · 상승 정렬 → 눌림목 관찰/);assert.match(changed,/현대차 \(005380\) -0.80% · 단기 전환 → 혼합/);assert.doesNotMatch(changed,/LG전자|에스피지/);assert.equal(changed.split('\n').filter(l=>/\) .* · .* → /.test(l)).length,2);
});
test('multiple intermediate changes collapse to the previous-hour type and current final type only',()=>{const previous={seriesPolicy:"LS_U_COMPLETED_V1",date,at:at('12:00').toISOString(),rows:[{symbol:'005930',pattern:'초기 반등'}]};const events=[{date,symbol:'005930',from:'초기 반등',to:'단기 전환',checkedAt:at('12:10').toISOString()},{date,symbol:'005930',from:'단기 전환',to:'중기 전환',checkedAt:at('12:30').toISOString()}];const r=buildVwmaDigest(data([row('005930','1111','12:55')]),previous,events,at('13:00'));const text=r.messages.join('\n');assert.equal(r.changeCount,1);assert.match(text,/초기 반등 → 상승 정렬/);assert.doesNotMatch(text,/초기 반등 → 단기 전환|단기 전환 → 중기 전환/);});
test('a missing previous hour, half-hour baseline or recovery never invents a one-hour transition',()=>{for(const previous of [{date,at:at('11:00').toISOString(),rows:[{symbol:'005930',pattern:'단기 전환'}]},{date,at:at('12:30').toISOString(),rows:[{symbol:'005930',pattern:'단기 전환'}]},{date,at:at('12:00').toISOString(),recovery:true,rows:[{symbol:'005930',pattern:'단기 전환'}]}]){const r=buildVwmaDigest(data([row('005930','1111','12:55')]),previous,[],at('13:00'));assert.equal(r.changeCount,0);assert.deepEqual(r.messages,[]);}});
