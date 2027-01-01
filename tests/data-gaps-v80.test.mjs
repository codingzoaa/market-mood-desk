import test from 'node:test';import assert from 'node:assert/strict';
import {breadthMaster,breadthUniverse,breadthBars,appendBreadthQuotes} from '../worker/breadth-close.mjs';
import {NEWS_CAP} from '../worker/stock-news.mjs';
test('alphanumeric stock codes (e.g. 0091L0) are part of the breadth universe',()=>{
 const k=Array.from({length:800},(_,i)=>({shcode:String(i).padStart(6,'0'),gubun:'1',etfgubun:'0',hname:'K'+i}));
 const q=Array.from({length:1000},(_,i)=>({shcode:String(100000+i),gubun:'2',etfgubun:'0',hname:'Q'+i}));
 const extra=[{shcode:'0091L0',gubun:'2',etfgubun:'0',hname:'엔키화이트햇'},{shcode:'0001A0',gubun:'1',etfgubun:'0',hname:'신규'},{shcode:'0099Z0',gubun:'2',etfgubun:'1',hname:'ETF'}];
 assert.equal(breadthMaster([...k,...extra]).length,801);
 const u=breadthUniverse([...k,...q,...extra]);assert.equal(u.markets['0091L0'],'KOSDAQ');assert.equal(u.names['0091L0'],'엔키화이트햇');assert.equal(u.markets['0099Z0'],undefined);});
test('daily bars keep high/low when the source has them',()=>{
 const b=breadthBars([{date:'20261216',close:'100',jdiff_vol:'5',high:'110',low:'95'},{date:'20261217',close:'101',jdiff_vol:'5'}],'2026-12-17');
 assert.deepEqual(b[0],{date:'20261216',close:100,volume:5,high:110,low:95});assert.equal(b[1].high,undefined);
 const a=appendBreadthQuotes({},[{shcode:'0091L0',price:'9950',volume:'10',high:'10200',low:'9500'}],['0091L0'],'2026-12-17',{'0091L0':'KOSDAQ'});
 assert.equal(a[0].bars[0].high,10200);assert.equal(a[0].market,'KOSDAQ');});
test('stock news keeps up to 4500 headlines a day',()=>assert.equal(NEWS_CAP,4500));
