import test from 'node:test';import assert from 'node:assert/strict';
import {normalizeStock,FUND_NAME} from '../worker/ls.mjs';
test('2024년 이후 신규 상장 영숫자 종목코드를 종목으로 받는다',()=>{
 const s=normalizeStock({shcode:'0091L0',hname:'엔키화이트햇',price:'25000',diff:'27.36',sign:'2',value:'150000'},'KOSDAQ');
 assert.equal(s.symbol,'0091L0');assert.equal(s.changePct,27.36);assert.equal(s.turnoverKRW,150000*1e6);
 assert.equal(FUND_NAME.test('엔키화이트햇'),false);assert.equal(FUND_NAME.test('KODEX 미국반도체'),true);assert.equal(FUND_NAME.test('TIGER 200'),true);assert.equal(FUND_NAME.test('신한 레버리지 ETN'),true);
 assert.throws(()=>normalizeStock({shcode:'12AB',hname:'x',price:'1',diff:'0',sign:'3',value:'1'},'KOSPI'));
});
