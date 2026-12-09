import test from 'node:test';import assert from 'node:assert/strict';import {highlightFromSources} from '../scripts/stock-highlights.mjs';
const basic={itemCode:'000660',localTradedAt:'2026-12-07T15:30:00+09:00',closePrice:'130',compareToPreviousPrice:{code:'2'}},info={itemCode:'000660',totalInfos:[{code:'highPrice',value:'140'},{code:'highPriceOf52Weeks',value:'140'}]},xml='<item data="20000131|100|120|80|100|100"/><item data="20261207|110|140|100|130|100"/>';
test('confirmed highs use intraday high, limit-up uses official status rather than a percent guess',()=>{const r=highlightFromSources('000660',basic,info,xml,'2026-12-07');assert.equal(r.is52WeekHigh,true);assert.equal(r.isAllTimeHigh,true);assert.equal(r.isLimitUp,false);assert.equal(highlightFromSources('000660',{...basic,compareToPreviousPrice:{code:'1'}},info,xml,'2026-12-07').isLimitUp,true);});
test('stale quotes, missing price, truncated or stale history cannot create high labels',()=>{assert.equal(highlightFromSources('000660',{...basic,localTradedAt:'2026-12-04T15:30:00+09:00'},info,xml,'2026-12-07'),null);assert.equal(highlightFromSources('000660',{...basic,closePrice:'N/A'},info,xml,'2026-12-07'),null);assert.equal(highlightFromSources('000660',basic,info,'','2026-12-07').isAllTimeHigh,false);assert.equal(highlightFromSources('000660',basic,info,xml.replace('20261207','20261130'),'2026-12-07').isAllTimeHigh,false);});

test('high collector covers negative closes and more than one hundred qualifying turnover stocks',async()=>{
 const {collectStockHighlights}=await import('../scripts/stock-highlights.mjs');
 const stocks=Array.from({length:102},(_,i)=>({symbol:String(i).padStart(6,'0'),name:'일반종목'+i,changePct:-1,turnoverKRW:100e8}));
 const fetchImpl=async url=>{if(url.includes('/api/dashboard'))return Response.json({snapshots:[{date:'2026-12-07',stocks}]});const symbol=url.match(/stock\/(\d{6})/)?.[1];if(url.endsWith('/basic'))return Response.json({...basic,itemCode:symbol});if(url.endsWith('/integration'))return Response.json({...info,itemCode:symbol});return new Response(xml);};
 const result=await collectStockHighlights('2026-12-07',{fetchImpl});assert.equal(result.length,102);assert.ok(result.every(s=>s.is52WeekHigh&&s.isAllTimeHigh&&!s.isClosing52WeekHigh&&!s.isClosingAllTimeHigh&&s.closingVerified));
});

test('closing highs reject an intraday touch and require the closing price to reach the reference high',()=>{
 const touch=highlightFromSources('000660',basic,info,xml,'2026-12-07');assert.equal(touch.is52WeekHigh,true);assert.equal(touch.isClosing52WeekHigh,false);assert.equal(touch.isClosingAllTimeHigh,false);assert.equal(touch.closingVerified,true);
 const closing=highlightFromSources('000660',{...basic,closePrice:'140'},info,xml,'2026-12-07');assert.equal(closing.isClosing52WeekHigh,true);assert.equal(closing.isClosingAllTimeHigh,true);
 assert.equal(highlightFromSources('000660',{...basic,localTradedAt:'2026-12-07T15:25:00+09:00'},info,xml,'2026-12-07').closingVerified,false);
 assert.equal(highlightFromSources('000660',{...basic,closePrice:'140'},info,'','2026-12-07').isClosingAllTimeHigh,false);
});
