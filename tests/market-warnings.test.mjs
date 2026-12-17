import test from 'node:test';import assert from 'node:assert/strict';
import {warnRow,diffReleased,marketWarningsWindow} from '../worker/market-warnings.mjs';
test('시장경보 행을 정리하고 사라진 종목을 해제로 기록한다',()=>{
 const a=warnRow({shcode:'0091L0',hname:'엔키화이트햇',date:'20261201',edate:'',price:'81400'},'warning');
 assert.deepEqual(a,{symbol:'0091L0',name:'엔키화이트햇',kind:'warning',since:'2026-12-01',until:null,price:81400});
 assert.equal(warnRow({shcode:'12',hname:'x'},'warning'),null);
 const prev={lists:{warning:[a,{symbol:'000001',name:'가',kind:'warning',since:'2026-11-20'}],overheat:[]}};
 const r=diffReleased(prev,{warning:[a],risk:[],overheat:[]},'2026-12-17');
 assert.deepEqual(r,[{symbol:'000001',name:'가',kind:'warning',since:'2026-11-20',releasedOn:'2026-12-17'}]);
 assert.equal(marketWarningsWindow(new Date('2026-12-17T03:00:00Z')),true);
 assert.equal(marketWarningsWindow(new Date('2026-12-19T03:00:00Z')),false);
});
import {attachCloses} from '../worker/market-warnings.mjs';
test('시장경보 종목에 거래일 종가 21개를 붙인다',async()=>{
 const bars=Array.from({length:30},(_,i)=>({date:'202611'+String(i+1).padStart(2,'0'),close:1000+i,volume:1}));
 const env={DB:{prepare:()=>({bind:id=>({first:async()=>id==='breadth-prices-q:456010'?{payload:JSON.stringify({bars})}:null})})}};
 const v=await attachCloses(env,{lists:{warning:[{symbol:'456010'}],risk:[{symbol:'000001'}]}});
 assert.equal(v.lists.warning[0].closes.length,21);assert.deepEqual(v.lists.warning[0].closes.at(-1),['2026-11-30',1029]);assert.equal(v.lists.risk[0].closes,undefined);
});
