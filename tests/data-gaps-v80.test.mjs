import test from 'node:test';import assert from 'node:assert/strict';
import {breadthMaster,breadthUniverse,breadthBars,appendBreadthQuotes} from '../worker/breadth-close.mjs';
import {evaluateItem,verdict} from '../worker/personal-notes.mjs';
import {NEWS_CAP} from '../worker/stock-news.mjs';
const envOf=store=>({DB:{prepare:()=>({bind:id=>({first:async()=>store[id]?{payload:JSON.stringify(store[id])}:null})})}});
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
test('price-level items count intraday touches separately from closes',async()=>{
 const env=envOf({'breadth-prices:000660':{bars:[{date:'20261216',close:1200000},{date:'20261217',close:1240000,high:1265000,low:1210000}]}});
 const it={type:'level',symbols:['000660'],names:['SK하이닉스'],level:1260000,dir:'above',start:'2026-12-16',end:'2026-12-31',updates:[]};
 const M={date:'2026-12-17',by:{'000660':{changePct:3.33}},idx:{KOSPI:{changePct:2}}};
 const r=await evaluateItem(env,it,M,{});assert.match(r.text,/장중 고가 1,265,000원으로 1,260,000원을 넘었지만/);assert.equal(it.touch,1);assert.equal(it.hits,0);
 assert.match(verdict(it,r),/장중에는 1일 1,260,000원을 넘었습니다/);});
test('stock news keeps up to 2000 headlines a day',()=>assert.equal(NEWS_CAP,2000));
