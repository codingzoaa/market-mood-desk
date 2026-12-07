import test from 'node:test';import assert from 'node:assert/strict';
import {calendarCategory,mergeCalendarEvents,calendarSummary} from '../shared/event-calendar.mjs';
import {parseBok,parseBea,parseIpo,parseIrPopup,easternTime} from '../scripts/event-sources.mjs';
const e=(id,at,extra={})=>({id,title:id,at,category:'종목',importance:'높음',sourceUrl:'https://example.com/'+id,...extra});
test('summary retains unknown-time events all day, excludes elapsed timed events, and ends Sunday KST',()=>{
 const rows=[e('past','2026-12-07T09:00:00+09:00'),e('unknown','2026-12-07T12:00:00+09:00',{dateOnly:true}),e('fri','2026-12-11T09:00:00+09:00'),e('sun','2026-12-13T21:00:00+09:00'),e('next','2026-12-14T09:00:00+09:00'),e('ordinary','2026-12-08T09:00:00+09:00',{importance:'보통'})];const now=Date.parse('2026-12-07T15:00:00+09:00');
 assert.deepEqual(calendarSummary(rows,'2026-12-07','today',now).map(x=>x.id),['unknown']);assert.deepEqual(calendarSummary(rows,'2026-12-07','week',now).map(x=>x.id),['unknown','fri','sun']);
});
test('merged events prefer new schedule with same ID and preserve separate companies at same time',()=>{const old=e('ir','2026-12-07T12:00:00+09:00'),updated={...old,at:'2026-12-08T12:00:00+09:00'};const all=mergeCalendarEvents([updated],[old,e('other',updated.at)]);assert.equal(all.length,2);assert.equal(all.find(x=>x.id==='ir').at,updated.at);assert.equal(calendarCategory({category:'통화정책'}),'경제지표');});
test('official parsers only accept structured dates and preserve unknown IPO times',()=>{
 const bok=parseBok('<table><tr><td>2026-12-08</td><td>8:00</td><td>국제수지</td></tr></table>');assert.equal(bok[0].at,'2026-12-08T08:00:00+09:00');assert.deepEqual(parseBok('<html>수집 실패</html>'),[]);
 const ipo=parseIpo('<table><tbody><tr><td>회사</td><td>2026-11-01</td><td>2026-12-01 ~ 2026-12-02</td><td>2026-12-07 ~ 2026-12-08</td><td>2026-12-10</td><td>-</td><td>-</td><td>2026-12-15</td><td>증권사</td></tr></tbody></table>');assert.equal(ipo.length,6);assert.ok(ipo.every(x=>x.dateOnly));assert.equal(new Set(ipo.map(x=>x.id)).size,6);
 const ir=parseIrPopup('<table><tr><th>회사명</th><td>회사</td><th>일자</th><td>2026-12-09</td></tr><tr><th>제목</th><td>분기 경영실적 설명</td></tr></table>','123');assert.equal(ir.category,'실적');assert.equal(ir.dateOnly,true);assert.equal(parseIrPopup('잘못된 자료','123'),null);
});
test('BEA eastern time converts winter and daylight saving time to Korean clock correctly',()=>{
 assert.equal(easternTime(2026,11,23,8,30),'2026-12-23T13:30:00.000Z');assert.equal(easternTime(2026,6,1,8,30),'2026-07-01T12:30:00.000Z');
 const bea=parseBea('<table><thead><tr><th>Year 2026</th></tr></thead><tr><td class="scheduled-date"><div class="release-date">December 23</div><small>8:30 AM</small></td><td class="release-title">Personal Income and Outlays, November 2026</td></tr></table>');assert.equal(bea[0].importance,'높음');assert.equal(bea[0].at,'2026-12-23T13:30:00.000Z');
});
