import test from 'node:test';
import assert from 'node:assert/strict';
import {stockNewsPriority,sortStockNews} from '../shared/stock-news-priority.mjs';
test('price catalysts precede newer ranking roundups and generic headlines',()=>{
 const input=[{headline:'인기검색 20종목',published:'2026-12-07T14:00:00+09:00'},{headline:'기업 임원 인터뷰',published:'2026-12-07T13:00:00+09:00'},{headline:'공급계약 체결 소식에 강세',published:'2026-12-07T09:00:00+09:00'},{headline:'실적 악화 우려에 급락',published:'2026-12-07T10:00:00+09:00'}];
 assert.deepEqual(sortStockNews(input).map(n=>n.headline),['실적 악화 우려에 급락','공급계약 체결 소식에 강세','기업 임원 인터뷰','인기검색 20종목']);assert.equal(input[0].headline,'인기검색 20종목');
});
test('negative and positive catalysts receive equal priority; rankings stay last',()=>{
 assert.equal(stockNewsPriority('실적 개선 기대에 상승'),stockNewsPriority('실적 악화 우려에 하락'));
 assert.equal(stockNewsPriority('급등 종목 거래대금 상위'),0);
 assert.ok(stockNewsPriority('대규모 수주 계약 체결')>stockNewsPriority('오늘의 기업 인터뷰'));
});
