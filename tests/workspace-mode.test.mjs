import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceMode,usClockPhase,zonedClock} from '../shared/workspace-mode.mjs';
const kst=s=>new Date(s+'+09:00');
test('KST boundaries and overnight US mode',()=>{
 for(const [time,mode] of [['06:59','us'],['07:00','pre'],['08:59','pre'],['09:00','live'],['15:29','live'],['15:30','after'],['19:59','after'],['20:00','us']]){
  assert.equal(workspaceMode(kst('2026-12-15T'+time+':00')),mode,time);
 }
});
test('weekends retain domestic review during daytime; explicit shifted session',()=>{
 assert.equal(workspaceMode(kst('2026-12-19T10:00:00')),'after');
 assert.equal(workspaceMode(kst('2026-12-19T20:00:00')),'us');
 assert.equal(workspaceMode(kst('2026-11-19T09:30:00')),'pre');
 assert.equal(workspaceMode(kst('2026-11-19T16:00:00')),'live');
});
test('New York DST and weekend',()=>{
 assert.equal(usClockPhase(kst('2026-12-15T23:29:00')),'pre');
 assert.equal(usClockPhase(kst('2026-12-15T23:30:00')),'regular');
 assert.equal(usClockPhase(kst('2026-07-15T22:29:00')),'pre');
 assert.equal(usClockPhase(kst('2026-07-15T22:30:00')),'regular');
 assert.equal(usClockPhase(kst('2026-12-16T06:00:00')),'post');
 assert.equal(usClockPhase(kst('2026-12-19T23:30:00')),'weekend');
 assert.equal(zonedClock(kst('2026-12-16T01:00:00'),'America/New_York').date,'2026-12-15');
});
