import test from 'node:test';import assert from 'node:assert/strict';
import {sumRows,rankTop} from '../worker/investor-top.mjs';
test('sums the latest 20 days in 억원',()=>{const rows=Array.from({length:25},(_,i)=>({date:'202612'+String(i+1).padStart(2,'0'),tjj0016:'100',tjj0018:'-50',tjj0006:'10'}));const s=sumRows(rows);assert.equal(s.days,20);assert.equal(s.foreign,20);assert.equal(s.institution,-10);assert.equal(s.pension,2);assert.equal(s.to,'20261225');assert.equal(s.foreign5,5);});
test('flags new entries against the previous day',()=>{const st=[{symbol:'A',name:'가',foreign:9},{symbol:'B',name:'나',foreign:8},{symbol:'C',name:'다',foreign:7}];
 const prev={groups:{foreign:{top:[{symbol:'A',name:'가'},{symbol:'D',name:'라'}]}}};
 const g=rankTop(st,prev).foreign;assert.deepEqual(g.top.map(x=>x.isNew),[false,true,true]);assert.match(g.comment,/나, 다 새로 진입 · 라 이탈/);});
test('funds are left out of the ranking',async()=>{const {rankTop:r}=await import('../worker/investor-top.mjs');const g=r([{symbol:'069500',name:'KODEX 200',pension:99},{symbol:'005930',name:'삼성전자',pension:5}],null).pension;assert.deepEqual(g.top.map(x=>x.name),['삼성전자']);});
