import test from 'node:test';import assert from 'node:assert/strict';
import {parseMovers,shortName,okMovers,mergeMovers,dailySources} from '../worker/us-quotes.mjs';
const row=(i,o={})=>({symbol:'S'+String.fromCharCode(65+i%26)+String.fromCharCode(65+Math.floor(i/26)%26),name:'Name '+i+' Inc. Common Stock',lastsale:'$'+(10+i),pctchange:(i%7-3)+'.5%',volume:String(1000*(i+1)),marketCap:String((i<100?40e9:12e9)+i),sector:'Technology',industry:'Semiconductors',...o});
test('movers keep caps of $30B+ and rank by change and dollar value',()=>{
 const rows=Array.from({length:300},(_,i)=>row(i));rows[5]=row(5,{pctchange:'25%'});rows[150]=row(150,{pctchange:'90%'});
 const m=parseMovers({data:{rows}});assert.equal(m.count,100);assert.equal(m.gainers.length,10);assert.equal(m.gainers[0].changePct,25);assert.ok(!m.gainers.some(x=>x.changePct===90));
 assert.equal(m.value[0].value,(10+99)*100000);assert.equal(m.gainers[0].ko,'반도체 · 기술 섹터');
 assert.throws(()=>parseMovers({data:{rows:rows.slice(0,10)}}),/MOVERS_SHAPE/);});
test('company names drop share-class suffixes',()=>{assert.equal(shortName('Apple Inc. Common Stock'),'Apple');assert.equal(shortName('Alphabet Inc. Class A Common Stock'),'Alphabet');assert.equal(shortName('Taiwan Semiconductor Manufacturing Company Ltd.'),'Taiwan Semiconductor Manufacturing');});
test('previous session lists are kept for rank changes',()=>{const a=okMovers({date:'2026-12-15',asOf:'2026-12-15T21:00:00Z',gainers:[{symbol:'AA',name:'a',price:1,changePct:2,value:3,cap:4e10}],value:[{symbol:'BB',name:'b',price:1,changePct:2,value:3,cap:4e10}]});
 const b={...a,date:'2026-12-16'};const m1=mergeMovers(null,a),m2=mergeMovers(m1,b);assert.equal(m1.prev,null);assert.deepEqual(m2.prev,{date:'2026-12-15',gainers:['AA'],value:['BB']});assert.deepEqual(mergeMovers(m2,{...b}).prev,m2.prev);assert.equal(mergeMovers(m2,null),m2);
 assert.equal(okMovers({...a,gainers:[{symbol:'<x>'}]}),null);});
test('sector ETFs get one year of daily closes',()=>{assert.equal(dailySources.filter(s=>s.range==='1y').length,11);});
import {fetchMovers,applyWatchlist} from '../worker/us-quotes.mjs';
test('movers use live watchlist prices, not the screener previous close',async()=>{
 const rows=Array.from({length:120},(_,i)=>row(i));rows.push(row(200,{symbol:'BRK/B',marketCap:'900000000000'}),row(201,{symbol:'OXY.WS',marketCap:'90000000000'}));
 const calls=[];const fetch=async u=>{calls.push(u);if(u.includes('screener'))return new Response(JSON.stringify({data:{rows:[...rows,...Array.from({length:100},(_,i)=>row(300+i,{marketCap:'1000'}))]}}));
  const syms=[...u.matchAll(/symbol=([^&]+?)%7cstocks/g)].map(m=>decodeURIComponent(m[1]).toUpperCase());
  return new Response(JSON.stringify({data:syms.map((s,k)=>({symbol:s,lastSalePrice:'$'+(s==='BRK.B'?110:100),previousClosePrice:100,volume:s==='BRK.B'?'1,000,000':'1,000',lastTradeTimestampDateTime:'2026-12-16T10:45:14-05:00'}))}));};
 const m=await fetchMovers(fetch,new Date('2026-12-16T15:50:00Z'),null);
 assert.equal(m.count,101);assert.equal(m.gainers[0].symbol,'BRK/B');assert.equal(m.gainers[0].changePct,10);assert.equal(m.value[0].value,110e6);assert.equal(m.date,'2026-12-16');assert.equal(m.asOf,'2026-12-16T15:45:14.000Z');
 assert.ok(!calls.some(u=>u.includes('oxy.ws')));assert.ok(calls.filter(u=>u.includes('watchlist')).every(u=>(u.match(/symbol=/g)||[]).length<=20));
 assert.equal(applyWatchlist([{symbol:'AA'}],[{symbol:'AA',lastSalePrice:'$0'}]).length,0);});
