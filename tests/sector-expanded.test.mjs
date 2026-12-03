import test from 'node:test';
import assert from 'node:assert/strict';
import {expandedLeaders} from '../shared/sector-leaders-expanded.mjs';
import {collectGainers,quoteRegistered} from '../worker/sector-close-expanded.mjs';
const catalog=[{symbol:'250060',name:'모비스',sector:'산업기기',themes:['핵융합']},{symbol:'042370',name:'비츠로테크',sector:'우주항공',themes:['핵융합']},{symbol:'294630',name:'서남',sector:'첨단소재',themes:['핵융합']},{symbol:'111111',name:'A',sector:'방산'},{symbol:'111112',name:'B',sector:'방산'},{symbol:'222222',name:'C',sector:'전력기기'},{symbol:'222223',name:'D',sector:'전력기기'}];
const stocks=catalog.map((x,i)=>({...x,price:10000,changePct:[20,18,-3,2,2,5,5][i],turnoverKRW:i>4?1e12:1e7}));
test('registered universe: include losers in theme average; rank ahead of higher turnover; require two +4% stocks',()=>{
 const groups=expandedLeaders({catalog,stocks});
 assert.equal(groups[0].name,'핵융합');assert.ok(Math.abs(groups[0].avg-35/3)<1e-10);
 assert.equal(groups[1].name,'전력기기');assert.ok(!groups.some(g=>g.name==='방산'));
 assert.ok(!expandedLeaders({catalog,stocks:stocks.filter(s=>s.symbol!=='294630')}).some(g=>g.name==='핵융합'));
});
test('registered batch queries use exact six-digit concatenation and reject mismatched identities',async()=>{
 const cat=[{symbol:'250060',name:'모비스',market:'KOSDAQ'}];
 const result=await quoteRegistered(async(code,body)=>{assert.equal(code,'t8407');assert.equal(body.shcode,'250060');return {data:{t8407OutBlock1:[{shcode:'250060',hname:'다른 기업',price:10000,diff:10,sign:'2',value:10}]}}},cat,async()=>{});
 assert.equal(result.stocks.length,0);assert.deepEqual(result.missing,['250060']);
});
test('gainers rank refuses incomplete or wrong-direction data',async()=>{
 await assert.rejects(()=>collectGainers(async()=>({data:{t1441OutBlock1:[{shcode:'250060',hname:'모비스',price:10000,diff:4,sign:'5',value:10}],t1441OutBlock:{idx:0}}}),async()=>{}),/SORT_OR_DIRECTION/);
});
