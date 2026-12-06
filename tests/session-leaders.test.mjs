import {test} from 'node:test';
import assert from 'node:assert/strict';
import {leaderSession,readSessionLeaders} from '../worker/session-leaders.mjs';
test('session boundaries use Korean time and preserve the 15–16 break',()=>{
 for(const [time,expected] of [['07:59',null],['08:00','pre'],['08:59','pre'],['09:00','regular'],['14:59','regular'],['15:00',null],['15:59',null],['16:00','after'],['20:00','after'],['20:01',null]])assert.equal(leaderSession(new Date('2026-12-07T'+time+':00+09:00')),expected,time);
 assert.equal(leaderSession(new Date('2026-12-06T08:30:00+09:00')),null);
});
test('a missing session stays absent rather than reusing another venue or day',async()=>{
 const keys=[];const env={DB:{prepare:()=>({bind:key=>({first:async()=>{keys.push(key);return key.endsWith(':pre')?{payload:JSON.stringify({date:'2026-12-07',scope:'NXT',stocks:[]})}:null;}})})}};
 const result=await readSessionLeaders(env,'2026-12-07');assert.deepEqual(Object.keys(result.sessions),['pre']);assert.deepEqual(keys,[...['pre','regular','after'].map(s=>'session-leaders:2026-12-07:'+s),'session-leaders-status:2026-12-07']);
});
