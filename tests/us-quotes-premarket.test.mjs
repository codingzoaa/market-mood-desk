import test from 'node:test';import assert from 'node:assert/strict';
import {fetchPremarket,okPremarket,parsePreInfo} from '../worker/us-quotes.mjs';
const now=new Date('2026-12-24T13:00:00Z');// 뉴욕 08:00
const sym=i=>'S'+String.fromCharCode(65+i%26)+String.fromCharCode(65+Math.floor(i/26));
const rows=[...Array.from({length:60},(_,i)=>({symbol:sym(i),name:'Name '+i+' Inc. Common Stock',lastsale:'$100',pctchange:'1%',volume:'1000',marketCap:'40000000000'})),
 {symbol:'NVDA',name:'NVIDIA Corporation Common Stock',lastsale:'$140.81',pctchange:'4.358%',volume:'200505583',marketCap:'3379440000000'},
 {symbol:'EHGO',name:'Eshallgo Inc.',lastsale:'$2.81',pctchange:'1%',volume:'1000',marketCap:'30000000'},
 ...Array.from({length:150},(_,i)=>({symbol:'T'+sym(i),name:'Small',lastsale:'$5',pctchange:'1%',volume:'10',marketCap:'1000'}))];
// 2026-12-24 08:00 ET 실제 응답 모양: watchlist는 전날 거래량(2억 주)과 전전날 종가(134.93)를 준다.
const watch={NVDA:{lastSalePrice:'$140.30',previousClosePrice:134.93,volume:'200,505,583'},[sym(1)]:{lastSalePrice:'$110'},[sym(3)]:{lastSalePrice:'$130'},[sym(2)]:{lastSalePrice:'$150',lastTradeTimestampDateTime:'2026-12-23T18:00:00-05:00'}};
const info=(s,price,close,volume,stamp='Closed at Dec 23, 2026 4:00 PM ET')=>({data:{symbol:s,primaryData:{lastSalePrice:'$'+price,volume},secondaryData:{lastSalePrice:'$'+close,lastTradeTimestamp:stamp}}});
const net=(bad=()=>false)=>{const calls=[],J=x=>new Response(JSON.stringify(x));return {calls,f:async u=>{calls.push(u);if(u.includes('screener'))return J({data:{rows}});if(u.includes('marketmovers'))return J({data:{STOCKS:{MostActiveByDollarVolume:{table:{rows:[{symbol:'EHGO'},{symbol:sym(50)}]}}}}});
 const m=u.match(/quote\/([^/]+)\/info/);if(m){if(bad(m[1]))return new Response('',{status:500});return J(m[1]==='NVDA'?info('NVDA','140.33','140.81','5,116,654.29'):m[1]===sym(1)?info(m[1],'110','100','20,000'):info(m[1],m[1]===sym(3)?'130':'101','100',m[1]===sym(50)?'90,000':m[1]===sym(3)?'10':'10,000'));}
 return J({data:[...u.matchAll(/symbol=([^&]+?)%7cstocks/g)].map(m=>{const s=decodeURIComponent(m[1]).toUpperCase();return {symbol:s,lastSalePrice:'$101',previousClosePrice:90,volume:'1,000',lastTradeTimestampDateTime:'2026-12-24T08:00:00-05:00',...watch[s]};})});}};};
test('premarket: change is against the last regular close and value uses premarket volume only',async()=>{const {f,calls}=net(),p=await fetchPremarket(f,now),n=p.value[0];
 assert.equal(n.symbol,'NVDA');assert.equal(n.changePct,-.341);assert.equal(n.close,140.81);assert.equal(n.volume,5116654);assert.equal(n.value,Math.round(140.33*5116654.29));assert.equal(p.value[1].symbol,sym(50));
 assert.equal(p.gainers[0].symbol,sym(1));assert.equal(p.gainers[0].changePct,10);assert.equal(p.gainers.length,10);assert.ok(!p.gainers.some(x=>x.symbol===sym(3)),'거래대금 100만 달러 미만은 상승률에서 제외');
 assert.ok(!calls.some(u=>/ehgo/i.test(u)),'시가총액 300억 달러 미만 제외');assert.ok(!calls.some(u=>u.includes(sym(2)+'/info')),'전날 장후 체결 제외');assert.equal(p.asOf,now.toISOString());assert.deepEqual(okPremarket(JSON.parse(JSON.stringify(p))),p);});
test('premarket: too many failed quotes keep the last stored list instead of a wrong ranking',async()=>{const {f}=net(s=>s!=='NVDA');await assert.rejects(fetchPremarket(f,now),/PRE_INFO_SHORT_1/);});
test('premarket: a quote without a closing price line is not used',()=>{assert.throws(()=>parsePreInfo(info('NVDA','141','140','10','Dec 24, 2026 9:31 AM ET'),'NVDA'),/PRE_CLOSE/);assert.throws(()=>parsePreInfo(info('AMD','141','140','10'),'NVDA'),/PRE_IDENTITY/);});
test('premarket: nothing is fetched outside 04:00~09:30 ET, and the old list shape is rejected',async()=>{const {f,calls}=net();assert.equal(await fetchPremarket(f,new Date('2026-12-24T14:30:00Z')),null);assert.equal(await fetchPremarket(f,new Date('2026-12-26T12:40:00Z')),null);assert.equal(calls.length,0);
 assert.equal(okPremarket({date:'2026-12-24',asOf:now.toISOString(),volume:[],value:[]}),null);});
