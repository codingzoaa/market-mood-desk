import test from 'node:test';
import assert from 'node:assert/strict';
import {amountAxisTicks,observedChartEnd} from '../shared/flow-chart-layout.mjs';
test('amount grid covers signed data, has zero and avoids symmetric empty space',()=>{for(const values of [[-130952,4000],[-100000,300000],[-12764,6382],[0],[],[12,36]]){const t=amountAxisTicks(values);assert.ok(t.includes(0));assert.ok(t[0]<=Math.min(0,...values));assert.ok(t.at(-1)>=Math.max(0,...values));assert.ok(t.length<=8);if(values.length>1){const step=t[1]-t[0];assert.ok(t.at(-1)-Math.max(0,...values)<step+.001);if(step>=5000)assert.equal(step%5000,0);}}});
test('intraday domain ends at the last observation rather than empty 16:15',()=>{assert.equal(observedChartEnd([{time:'1555'}],'0900','1615'),'1555');assert.equal(observedChartEnd([],'0900','1615'),'1615');});
