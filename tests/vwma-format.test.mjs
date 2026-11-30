import test from 'node:test';import assert from 'node:assert/strict';import {vwmaChange,vwmaStockLabel} from '../shared/vwma-format.mjs';
test('signed change preserves real zero and never turns unavailable changes into zero',()=>{
 assert.equal(vwmaChange(2.1),'+2.10%');assert.equal(vwmaChange(-2.1),'-2.10%');assert.equal(vwmaChange(0),'0.00%');
 for(const x of [null,undefined,NaN,Infinity,'2'])assert.equal(vwmaChange(x),'—');
 assert.equal(vwmaStockLabel({name:'원익홀딩스',symbol:'030530',changePct:2.1}),'원익홀딩스 (030530) +2.10%');
});
