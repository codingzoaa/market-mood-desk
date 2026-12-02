import test from 'node:test';
import assert from 'node:assert/strict';
import {selectLeaders} from '../scripts/telegram-sector-briefing.mjs';
const map=Array.from({length:6},(_,i)=>({symbol:String(100000+i),sector:i<3?'A':'B'}));
const snapshot={date:'2026-12-02',stocks:map.map((x,i)=>({symbol:x.symbol,name:'기업'+i,changePct:[20,19,-1,3,2,1][i],turnoverKRW:i<3?100:1000000000}))};
test('average return outranks breadth and turnover; co-rise remains a filter',()=>{
 const ranked=selectLeaders(snapshot,map,{coRise:true});
 assert.deepEqual(ranked.map(x=>x.name),['A','B']);
 assert.ok(ranked[0].avg>ranked[1].avg);
 assert.ok(ranked[0].turnover<ranked[1].turnover);
});
test('equal average uses breadth before turnover',()=>{
 const equal={...snapshot,stocks:snapshot.stocks.map((x,i)=>({...x,changePct:[4,4,-2,2,2,2][i],turnoverKRW:i<3?1000000000:100}))};
 assert.deepEqual(selectLeaders(equal,map,{coRise:true}).map(x=>x.name),['B','A']);
});
