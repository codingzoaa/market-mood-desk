import test from 'node:test';import assert from 'node:assert/strict';
import {calendarDayCounts} from '../shared/event-calendar.mjs';
const event=(id,at,extra={})=>({id,title:id,at,importance:'높음',category:'실적',sourceUrl:'https://example.com/'+id,...extra});
test('today distinguishes elapsed, upcoming and date-only events without changing the importance filter',()=>{
 const date='2026-12-09',events=[event('tlb',date+'T09:00:00+09:00'),event('next',date+'T12:00:00+09:00'),event('anytime',date+'T00:00:00+09:00',{dateOnly:true}),event('normal',date+'T09:00:00+09:00',{importance:'보통'}),event('tomorrow','2026-12-10T09:00:00+09:00')];
 const result=calendarDayCounts(events,date,Date.parse(date+'T10:00:00+09:00'));assert.equal(result.total,3);assert.equal(result.ended,1);assert.deepEqual(result.remaining.map(e=>e.id),['anytime','next']);
 const empty=calendarDayCounts([events[0]],date,Date.parse(date+'T10:00:00+09:00'));assert.equal(empty.total,1);assert.equal(empty.ended,1);assert.equal(empty.remaining.length,0);
});
