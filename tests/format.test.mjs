import test from 'node:test';import assert from 'node:assert/strict';
import {fmtPct} from '../shared/format.mjs';
test('percentage changes have a sign and exactly two decimal places',()=>{
 for(const [value,text] of [[2,'+2.00%'],[3.15,'+3.15%'],[-2,'-2.00%'],[0,'0.00%'],[-0,'0.00%'],[0.001,'0.00%'],[-0.001,'0.00%'],[2.126,'+2.13%'],[1234.5,'+1,234.50%']])assert.equal(fmtPct(value),text);
 for(const value of [undefined,null,NaN,Infinity,-Infinity,'2'])assert.equal(fmtPct(value),'—');
});
