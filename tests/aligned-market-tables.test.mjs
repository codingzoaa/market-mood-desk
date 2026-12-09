import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {tradingPhase} from '../shared/trading-phase.mjs';
test('automatic phases follow Korean 09:00 and 16:00 boundaries',()=>{
 for(const [at,phase] of [['2026-12-06T23:59:59Z','pre'],['2026-12-07T00:00:00Z','regular'],['2026-12-07T06:59:59Z','regular'],['2026-12-07T07:00:00Z','after']])assert.equal(tradingPhase(new Date(at)),phase);
});
test('uneven sector samples reserve five identical row slots per card',async()=>{
 await build({entryPoints:['src/sector-news-cards.tsx'],outfile:'work/aligned-sector-test.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic'});
 const {default:Cards}=await import('../work/aligned-sector-test.mjs'),React=await import('react'),{renderToStaticMarkup}=await import('react-dom/server');
 const stocks=[['000001','한 종목','섹터A'],['000002','다른 종목','섹터B'],['000003','긴 이름 종목','섹터B']].map(([symbol,name,sector])=>({symbol,name,sector,themes:[sector],market:'KOSPI',price:1000,changePct:1,turnoverKRW:1e9}));
 const html=renderToStaticMarkup(React.createElement(Cards,{snap:{date:'2026-12-07',asOf:'2026-12-07T09:00:00+09:00',stocks},topN:50,market:'ALL',onStock:()=>{},onAll:()=>{}}));
 const doc=new JSDOM(html).window.document;for(const card of doc.querySelectorAll('.sector-news-card')){assert.equal(card.querySelectorAll('ul>li').length,5);assert.ok(card.querySelector('footer'));}assert.equal(doc.querySelectorAll('li button').length,3);
});
test('TOP10 keeps one ranking with sector chips, preserves leader-day controls and resumes automatic phases',async()=>{
 await build({entryPoints:['src/session-top-stocks.tsx'],outfile:'work/aligned-top10-test.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic'});
 const dom=new JSDOM('<main id="root"></main>',{url:'https://example.com'}),oldDate=globalThis.Date,oldFetch=globalThis.fetch;let now='2026-12-07T08:59:00+09:00';
 globalThis.Date=class extends oldDate{constructor(...args){super(...(args.length?args:[now]));}static now(){return +new oldDate(now);}};
 for(const key of ['window','document','HTMLElement','MouseEvent'])globalThis[key]=dom.window[key];globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const React=await import('react'),{act}=React,{createRoot}=await import('react-dom/client'),{default:Top10}=await import('../work/aligned-top10-test.mjs');
 const stock=(symbol,sector)=>({symbol,name:'종목'+symbol,market:'KOSPI',themes:[sector],price:1000,changePct:2,turnoverKRW:1e9});
 const raw={date:'2026-12-07',asOf:'2026-12-07T08:55:00+09:00',source:'LS test',stocks:[stock('000001','반도체'),stock('000002','반도체'),stock('000003','로봇')],metrics:{},note:'',session:'pre',scope:'NXT'};
 globalThis.fetch=async()=>Response.json({date:raw.date,sessions:{pre:raw},history:[]});const root=createRoot(document.getElementById('root'));
 try{await act(async()=>root.render(React.createElement(Top10,{date:raw.date,stars:[],onStar:()=>{},onStock:()=>{},onNavigate:()=>{}})));
  const active=()=>document.querySelector('[aria-label="거래 시간대"] [aria-pressed="true"]').textContent;
  assert.equal(active(),'프리장');assert.equal(document.querySelectorAll('.session-leader-panel table').length,1);assert.equal(document.querySelectorAll('.session-leader-panel tbody tr').length,3);assert.equal(document.querySelectorAll('.session-leader-panel .ranking-sector-chip').length,3);assert.equal(document.querySelectorAll('.session-leader-panel .ranking-sector-summary>span').length,2);assert.equal(document.querySelector('.session-auto-toggle'),null);assert.equal(document.querySelector('.hourly-leader-picker'),null);assert.ok(document.querySelector('.session-strong-panel'));
  const past={date:'2026-12-04',asOf:'2026-12-04T16:00:00+09:00',stocks:[{...stock('799997','전일섹터'),name:'전일주도',turnoverKRW:3000e8,changePct:5}],metrics:{},note:'',source:'LS test'};
  let current={...past,date:raw.date,asOf:'2026-12-07T08:55:00+09:00',stocks:[{...stock('799998','당일섹터'),name:'당일주도',turnoverKRW:2000e8,changePct:4}]};
  const props=()=>({date:raw.date,snap:current,snapshots:[past,current],stars:[],onStar:()=>{},onStock:()=>{},onNavigate:()=>{}});
  await act(async()=>root.render(React.createElement(Top10,props())));assert.match(document.querySelector('.session-strong-panel').textContent,/전일주도/);assert.doesNotMatch(document.querySelector('.session-strong-panel').textContent,/당일주도/);
  const today=document.querySelector('[aria-label="주도주 기준일"] button:last-child');await act(async()=>today.dispatchEvent(new MouseEvent('click',{bubbles:true})));assert.match(document.querySelector('.session-strong-panel').textContent,/当日|당일주도/);assert.match(document.querySelector('.close-strong-criteria').textContent,/현재 등락률/);
  current={...current,asOf:'2026-12-07T09:00:00+09:00',stocks:[{...current.stocks[0],changePct:3.99}]};await act(async()=>root.render(React.createElement(Top10,props())));assert.match(document.querySelector('.session-strong-panel').textContent,/조건에 맞는 종목이 없습니다/);
  now='2026-12-07T09:00:00+09:00';await act(async()=>document.dispatchEvent(new window.Event('visibilitychange')));assert.equal(active(),'장중');
  now='2026-12-07T16:00:00+09:00';await act(async()=>window.dispatchEvent(new window.Event('focus')));assert.equal(active(),'애프터장');
 }finally{await act(async()=>root.unmount());globalThis.Date=oldDate;globalThis.fetch=oldFetch;dom.window.close();}
});
