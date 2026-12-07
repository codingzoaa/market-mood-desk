import test from 'node:test';import assert from 'node:assert/strict';
import {selectMorningHeadlines,closingBriefingSnapshot,closingThemeSelection} from '../shared/briefing-selection.mjs';
test('morning selection keeps overnight catalysts and excludes post-open and ranking news',()=>{
 const rows=[['미국 연준 금리 발표','2026-12-07T06:00:00+09:00'],['일반 증시 소식','2026-12-07T08:59:00+09:00'],['기업 공급계약 공시','2026-12-07T08:00:00+09:00'],['미국 실적 발표','2026-12-07T09:01:00+09:00'],['인기검색 종목 순위','2026-12-07T08:50:00+09:00']].map(([headline,published],i)=>({headline,published,link:'https://example.com/'+i}));
 assert.deepEqual(selectMorningHeadlines(rows,'2026-12-07').map(n=>n.headline),[rows[0].headline,rows[2].headline,rows[1].headline]);assert.equal(selectMorningHeadlines([...rows,rows[0]],'2026-12-07').length,3);
});
test('current day intraday never replaces previous close; switch when closing quote arrives',()=>{
 const prev={date:'2026-12-04',stockAsOf:'2026-12-04T15:35:00+09:00',stocks:[]},today={date:'2026-12-07',stockAsOf:'2026-12-07T15:25:00+09:00',stocks:[]};assert.equal(closingBriefingSnapshot([prev,today],today.date),prev);const closed={...today,stockAsOf:'2026-12-07T15:35:00+09:00'};assert.equal(closingBriefingSnapshot([prev,closed],today.date),closed);
});
test('strong themes remain visible even without a 2000 billion won candidate',()=>{
 const snap={stocks:[{symbol:'123456',name:'테스트',sector:'로봇',changePct:12,turnoverKRW:1000e8}]};const result=closingThemeSelection(snap);assert.equal(result[0].name,'로봇');assert.equal(result[0].qualified.length,0);
});
