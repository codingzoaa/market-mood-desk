import {test} from 'node:test';
import assert from 'node:assert/strict';
import {leaderSession,readSessionLeaders,archiveSessionLeader,withKrxClose} from '../worker/session-leaders.mjs';
test('session boundaries use Korean time and retain closing observations until the after session',()=>{
 for(const [time,expected] of [['07:59',null],['08:00','pre'],['08:59','pre'],['09:00','regular'],['14:59','regular'],['15:00','regular'],['15:30','regular'],['15:55','regular'],['15:59','regular'],['16:00','after'],['20:00','after'],['20:01',null]])assert.equal(leaderSession(new Date('2026-12-07T'+time+':00+09:00')),expected,time);
 assert.equal(leaderSession(new Date('2026-12-25T15:30:00+09:00')),null);
 assert.equal(leaderSession(new Date('2026-12-06T08:30:00+09:00')),null);
});
test('a missing session stays absent rather than reusing another venue or day',async()=>{
 const keys=[];const env={DB:{prepare:()=>({bind:key=>({first:async()=>{keys.push(key);return key.endsWith(':pre')?{payload:JSON.stringify({date:'2026-12-07',scope:'NXT',stocks:[]})}:null;},all:async()=>({results:[]})})})}};
 const result=await readSessionLeaders(env,'2026-12-07');assert.deepEqual(Object.keys(result.sessions),['pre']);assert.deepEqual(keys,[...['pre','regular','after'].map(s=>'session-leaders:2026-12-07:'+s),'session-leaders-status:2026-12-07']);
});

test('hourly archive keeps the first actual observation and does not fabricate missing hours',async()=>{
 const records=new Map();const env={DB:{prepare:sql=>({bind:(key,value)=>({run:async()=>{assert.match(sql,/ON CONFLICT\(id\) DO NOTHING/);if(!records.has(key))records.set(key,JSON.parse(value));}})})}};
 const payload={date:'2026-12-07',session:'regular',asOf:'2026-12-07T09:05:00+09:00',stocks:[{symbol:'000001'}]};
 await archiveSessionLeader(env,payload);await archiveSessionLeader(env,{...payload,asOf:'2026-12-07T09:10:00+09:00',stocks:[{symbol:'000002'}]});await archiveSessionLeader(env,{...payload,asOf:'2026-12-07T10:00:00+09:00'});
 assert.equal(records.size,2);assert.equal(records.get('session-leaders-hour:2026-12-07:regular:09').asOf,payload.asOf);assert.equal(records.get('session-leaders-hour:2026-12-07:regular:09').stocks[0].symbol,'000001');assert.ok(records.has('session-leaders-hour:2026-12-07:regular:10'));assert.ok(!records.has('session-leaders-hour:2026-12-07:regular:08'));
 await assert.rejects(()=>archiveSessionLeader(env,{...payload,date:'2026-12-06'}),/SESSION_ARCHIVE_INVALID/);
});

test('after-market change uses only a KRX snapshot taken after today\'s close',()=>{
 const pay=()=>({stocks:[{symbol:'000660',price:1188000,changePct:2.9},{symbol:'005930',price:70000,changePct:1}]});
 const snap={date:'2026-12-16',asOf:'2026-12-16T07:10:24Z',stocks:[{symbol:'000660',price:1174000}]};
 const p=withKrxClose(pay(),snap,'2026-12-16');assert.equal(p.stocks[0].krxClose,1174000);assert.equal(p.stocks[0].afterChangePct,1.19);assert.equal(p.stocks[1].afterChangePct,undefined);
 assert.equal(withKrxClose(pay(),{...snap,asOf:'2026-12-16T05:00:00Z'},'2026-12-16').stocks[0].afterChangePct,undefined,'an intraday snapshot is not a close');
 assert.equal(withKrxClose(pay(),{...snap,date:'2026-12-15'},'2026-12-16').stocks[0].afterChangePct,undefined);});

test('stocks missing from the KRX snapshot get their close from Naver KRX change and the previous close, on the KRX tick',()=>{
 const p=withKrxClose({stocks:[{symbol:'111111',price:7310,prevClose:5920,changePct:23.48},{symbol:'222222',price:100,changePct:1}]},null,'2026-12-16',{date:'2026-12-16',asOf:'2026-12-16T06:45:00Z',ch:{'111111':14.70,'222222':0}});
 assert.equal(p.stocks[0].krxClose,6790);assert.equal(p.stocks[0].afterChangePct,7.66);assert.equal(p.stocks[1].afterChangePct,undefined,'no previous close, no change');assert.match(p.krxCloseSource,/네이버/);
 assert.equal(withKrxClose({stocks:[{symbol:'111111',price:7310,prevClose:5920}]},null,'2026-12-16',{date:'2026-12-16',asOf:'2026-12-16T05:00:00Z',ch:{'111111':14.7}}).stocks[0].afterChangePct,undefined);
 assert.equal(withKrxClose({stocks:[{symbol:'111111',price:7310,prevClose:5920}]},null,'2026-12-16',{date:'2026-12-16',asOf:'2026-12-16T07:30:00Z',ch:{'111111':14.7}}).stocks[0].afterChangePct,undefined,'after 16:00 the map carries single-price trades');});
