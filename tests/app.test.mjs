import {mockCloseReviewFetch,settleCloseReview} from './helpers/close-review-fixtures.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
mkdirSync('work', { recursive: true });
await build({ entryPoints: ['src/desk.tsx', 'src/storage.ts', 'src/market.ts', 'src/market-details.ts'], bundle: true, platform: 'node', format: 'esm', outdir: 'work', packages: 'external', jsx: 'automatic' });
const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'https://market-note.test/' });
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Event', 'MouseEvent', 'KeyboardEvent', 'File', 'location', 'localStorage']) globalThis[key] = dom.window[key];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = await import('react');
const { createRoot } = await import('react-dom/client');
const { act } = React;
const { default: Desk } = await import('../work/desk.js');
const { localApi } = await import('../work/storage.js');
const {demoMarketDetails}=await import('../work/market-details.js');
const { dayKey, demoSnapshots } = await import('../work/market.js');
const click = async el => { assert.ok(el, 'click target exists'); await act(async () => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable:true }))); await settleCloseReview(React,document); };
const button = text => [...document.querySelectorAll('button')].find(b => b.textContent.includes(text));

const routeGroup={briefing:'시장',flows:'시장',events:'시장',watchlist:'종목',overview:'시장',signals:'전략',sectors:'섹터',calendar:'섹터',stockmap:'섹터',leaders:'종목',stocks:'종목',drawdown:'종목',account:'계좌',strategy:'전략'};
const navigate=async path=>{if(path==='briefing'){await act(async()=>{location.hash='briefing';window.dispatchEvent(new Event('hashchange'));});return;}const group=routeGroup[path];await click([...document.querySelectorAll('nav[aria-label="주요 메뉴"] a.workspace-group-link')].find(a=>a.textContent===group));const link=document.querySelector('.workspace-subnav a[href="#'+path+'"]');if(link)await click(link);};
test('automatic live data, header date and intraday flows, workspace separation and fullscreen restoration',async()=>{
 localStorage.clear();const previous=globalThis.fetch;const record={...demoSnapshots('2026-11-18').at(-1),source:'LS증권 KRX · 테스트',note:''};
 record.details=demoMarketDetails(record);
 record.details.flowHistory=['0900','0905','0910'].map((time,i)=>({time,asOf:record.date+'T09:'+String(i*5).padStart(2,'0')+':00+09:00',markets:{KOSPI:{individual:i*100,foreign:-i*80,changePct:i*.1},KOSDAQ:{individual:i*10,foreign:-i*8,changePct:-i*.2}}}));
 globalThis.fetch=mockCloseReviewFetch(async url=>Response.json(String(url).includes('market-details')?{details:record.details}:{schemaVersion:2,snapshots:[record],feed:{}}));
 let root=createRoot(document.getElementById('root'));
 try{
  await act(async()=>root.render(React.createElement(Desk)));
  assert.equal(document.querySelector('.mode-banner'),null);
  await click(document.querySelector('.mn32-mode-bar button:nth-child(2)'));
  assert.equal(document.querySelector('.mn32-overview').dataset.marketMode,'live');
  assert.deepEqual([...document.querySelectorAll('nav[aria-label="주요 메뉴"] a.workspace-group-link')].map(a=>a.textContent),['시장','섹터','종목','전략','계좌']);assert.ok(document.querySelector('header.site-header nav.workspace-nav'));assert.equal(document.querySelectorAll('nav[aria-label="주요 메뉴"] svg').length,0);
  assert.deepEqual([...document.querySelectorAll('.workspace-subnav a')].map(a=>a.textContent),['오늘의 시장','투자자 수급','통합 일정']);assert.equal(document.querySelector('iframe'),null);
  assert.ok(document.querySelector('.topbar [aria-label="조회 기준일"]'));
  assert.equal(document.querySelector('.page-heading'),null);assert.equal(document.querySelector('.provenance'),null);assert.equal(document.querySelector('h1').textContent,'오늘의 시장');assert.equal(document.querySelectorAll('.market-indicator-card').length,2);assert.equal(document.querySelectorAll('.v2-hero .v2-domestic-index').length,2);assert.equal(document.querySelector('.market-indicators'),null);assert.equal(document.querySelector('.v2-regime-steps'),null);assert.ok(document.querySelector('.v2-market-brief'));assert.equal(document.querySelectorAll('.market-briefing').length,1);assert.equal(document.querySelector('.market-briefing .briefing-summary-bar'),null);assert.equal(document.querySelector('.market-briefing .briefing-session-tabs'),null);assert.equal(document.querySelectorAll('.sector-etf-dashboard').length,0);assert.equal(document.querySelector('.breadth-labels'),null);
  const flow=document.querySelector('details[aria-label="수급과 지수 흐름"]'),program=document.querySelector('details[aria-label="비차익 프로그램 흐름"]');assert.ok(flow&&program);assert.equal(flow.open,true);assert.equal(program.open,true);assert.equal(flow.parentElement,program.parentElement);await click(flow.querySelector('summary'));assert.equal(flow.open,true);await click(program.querySelector('summary'));assert.equal(program.open,true);assert.match(document.querySelector('.flow-chart-readout').textContent,/개인.*200억/);
  await click(button('5분 변화량'));assert.match(document.querySelector('.flow-chart-readout').textContent,/개인.*100억/);
  await click([...document.querySelectorAll('.flow-chart-tabs button')].find(b=>b.textContent==='코스닥'));assert.match(document.querySelector('.flow-chart-readout').textContent,/개인.*10억/);
  const enlarge=flow.querySelector('.chart-enlarge');enlarge.focus();await click(enlarge);
  const chartWindow=document.querySelector('.chart-window[role="dialog"]');assert.ok(chartWindow);assert.equal(chartWindow.querySelector('.program-flow'),null);assert.equal(chartWindow.querySelector('[aria-label="수급과 지수 시장"] button[aria-pressed="true"]').textContent,'코스닥');assert.match(chartWindow.textContent,/개인.*10억/);
  await act(async()=>document.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true})));assert.equal(document.querySelector('.chart-window'),null);assert.equal(document.activeElement,enlarge);
  assert.equal(document.querySelector('.shared-toolbar'),null);
  assert.doesNotMatch(document.body.textContent,/접속 코드|실시간 시세 연결 없음/);
  assert.equal(document.querySelector('.error-banner')?.textContent,undefined);assert.notEqual(document.querySelector('.index-value').textContent,'—');
  assert.ok(document.querySelector('.v2-overview-stocks'));assert.equal(document.querySelector('.correlation-panel'),null);
  assert.ok(document.querySelector('.v2-hero'));assert.ok(document.querySelector('.sector-panel'));
  const card=document.querySelector('[aria-label="코스피 섹터 히트맵 열기"]');card.focus();await click(card);
  assert.ok(document.querySelector('[role="dialog"].fullscreen-panel'));assert.equal(document.body.style.overflow,'hidden');
  const canvas=document.querySelector('.heatmap-scroll');canvas.getBoundingClientRect=()=>({width:360,height:520});await act(async()=>window.dispatchEvent(new Event('resize')));
  assert.equal(document.querySelector('.sector-heatmap').getAttribute('viewBox'),'0 0 360 520');
  await click(document.querySelector('.fullscreen-close'));assert.equal(document.activeElement,card);assert.equal(document.body.style.overflow,'');
  await click(document.querySelector('.mn32-mode-bar button:nth-child(4)'));assert.ok(document.querySelector('.mn32-us'));assert.equal(document.querySelector('.market-summary'),null);await click(button('국내 리뷰 보기'));assert.ok(document.querySelector('.mn32-review .market-briefing'));await click(button('국내 리뷰 접기'));assert.equal(document.querySelector('.mn32-review .market-briefing'),null);await click(document.querySelector('.mn32-mode-bar button:nth-child(2)'));assert.ok(document.querySelector('.market-summary'));
  await navigate('sectors');assert.equal(document.querySelectorAll('.rotation-panel').length,0);assert.equal(document.querySelector('.market-summary'),null);
  await navigate('stocks');assert.equal(document.querySelectorAll('.etf-panel').length,2);assert.equal(document.querySelector('.etf-panel').closest('details').open,false);
  await navigate('calendar');assert.equal(document.querySelectorAll('.close-days .close-day').length,20);
  assert.equal(document.querySelector('.day-leaders'),null);assert.equal(document.querySelector('.note-panel'),null);assert.ok(document.querySelectorAll('.close-sector').length>=1&&document.querySelectorAll('.close-sector').length<=5);assert.equal(document.querySelector('.correlation-panel'),null);
  await navigate('stockmap');assert.equal(document.querySelector('h1').textContent,'종목 섹터맵');assert.ok(document.querySelector('.sector-map-page'));assert.ok(document.querySelector('.sector-map-table'));assert.ok(document.querySelectorAll('.sector-map-table tbody tr').length<=50);await act(async()=>{const input=document.querySelector('[aria-label="섹터맵 검색"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'SK하이닉스');input.dispatchEvent(new Event('input',{bubbles:true}));});assert.match(document.querySelector('.sector-map-table tbody').textContent,/SK하이닉스/);
  await act(async()=>{const input=document.querySelector('[aria-label="섹터맵 검색"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'');input.dispatchEvent(new Event('input',{bubbles:true}));});await click(button('섹터별 보기'));assert.ok(document.querySelector('.sector-group-list'));assert.match(document.querySelector('.sector-group-list').textContent,/반도체/);
  assert.doesNotMatch(document.querySelector('.sector-map-page').textContent,/Breadth|제외/);
  const major=document.querySelector('[aria-label="2차전지 대분류 펼치기"]');assert.ok(major);assert.equal(document.querySelector('.sector-member-grid'),null);await click(major);const majorPanel=document.getElementById(major.getAttribute('aria-controls'));
  let minor=document.querySelector('[aria-label="2차전지 2차전지 셀 세부섹터 접기"]');assert.ok(minor);let minorPanel=document.getElementById(minor.getAttribute('aria-controls'));
  await click(minor);assert.equal(minor.getAttribute('aria-expanded'),'false');assert.equal(minorPanel.hidden,true);assert.equal(majorPanel.hidden,false);
  await click(major);assert.equal(majorPanel.hidden,true);await click(major);assert.equal(majorPanel.hidden,false);minor=document.querySelector('[aria-label="2차전지 2차전지 셀 세부섹터 펼치기"]');minorPanel=document.getElementById(minor.getAttribute('aria-controls'));assert.equal(minorPanel.hidden,true);
  await click(minor);assert.equal(minorPanel.hidden,false);

  await navigate('leaders');assert.equal(document.querySelector('h1').textContent,'주도주 분석');assert.ok(document.querySelector('.leadership-page'));assert.ok(document.querySelectorAll('.leadership-mobile-list>li').length>0);const methodology=[...document.querySelectorAll('.leadership-page details')].find(d=>d.querySelector('summary')?.textContent==='표본·점수 계산 기준');assert.equal(methodology.open,false);const stockMetrics=document.querySelector('.leadership-stock-detail');assert.equal(stockMetrics.open,false);await click(stockMetrics.querySelector('summary'));assert.equal(stockMetrics.open,true);const leaderButton=document.querySelector('.leadership-mobile-list .text-link'),leaderName=leaderButton.textContent;await click(leaderButton);assert.match(document.querySelector('[role="dialog"] #stock-title').textContent,new RegExp(leaderName));await click(document.querySelector('[aria-label="종목 상세 닫기"]'));assert.ok(document.querySelector('.leadership-page'));

  await navigate('signals');assert.equal(document.querySelector('h1').textContent,'시장 신호');assert.ok(document.querySelector('.correlation-panel'));assert.equal(document.querySelector('.calendar-day-detail'),null);
  await navigate('strategy');assert.equal(document.querySelector('main').dataset.workspace,'strategy');assert.ok(document.querySelector('[aria-controls="kospi-market-breadth-content"]'));await click(document.querySelector('.workspace-subnav a[href="#strategy/performance"]'));assert.ok(document.querySelector('[aria-controls="kospi-pension-rsi-panel"]'));assert.equal(document.querySelector('nav[aria-label="주요 메뉴"] [aria-current="true"]').textContent,'전략');
  await act(async()=>{location.hash='leaders';window.dispatchEvent(new Event('hashchange'));});assert.equal(document.querySelector('h1').textContent,'주도주 분석');assert.equal(document.querySelector('nav[aria-label="주요 메뉴"] [aria-current="true"]').textContent,'종목');
  await navigate('sectors');await click(document.querySelector('.workspace-subnav a[href="#sectors/rotation"]'));assert.equal(document.querySelector('.rotation-panel').closest('details'),null);assert.equal(document.querySelector('.v2-sector-workspace'),null);assert.equal(document.querySelector('h1').textContent,'섹터 순환매');await navigate('stocks');await click(document.querySelector('.workspace-subnav a[href="#stocks/vwma"]'));assert.ok(document.querySelector('.vwma-scanner'));assert.equal(document.querySelector('h1').textContent,'거가중 추세 검색기');assert.equal(document.querySelector('.turnover-panel'),null);
  await navigate('account');assert.equal(document.querySelector('h1').textContent,'계좌 분석');assert.ok(document.querySelector('.account-workspace'));assert.ok(document.querySelector('.lossguard'));assert.equal(document.querySelector('iframe'),null);assert.equal(location.origin,'https://market-note.test');assert.equal(document.querySelector('.workspace-subnav a[href="#account"]').getAttribute('aria-current'),'page');
  await navigate('flows');assert.equal(document.querySelector('h1').textContent,'투자자 수급');assert.ok(document.querySelector('.daily-investor-panel'));assert.equal(document.querySelector('.investor-panel'),null);assert.ok(document.querySelector('[aria-label="수급 조회 기간"]'));assert.equal(document.querySelector('.v2-hero'),null);
  await navigate('briefing');assert.equal(document.querySelector('h1').textContent,'시장 브리핑');assert.ok(document.querySelector('.market-briefing'));assert.equal(document.querySelector('.briefing-heading'),null);assert.equal(document.querySelectorAll('h1').length,1);assert.equal(document.querySelector('.v2-workspace-heading p'),null);assert.doesNotMatch(document.querySelector('main').textContent,/LS 관측 자료/);assert.equal(document.querySelector('.investor-panel'),null);assert.equal(document.querySelectorAll('.market-summary,.session-leader-pair,.sector-etf-dashboard').length,0);
  await navigate('events');assert.equal(document.querySelector('h1').textContent,'통합 일정');assert.ok(document.querySelector('.v2-events-workspace'));
  await navigate('watchlist');assert.equal(document.querySelector('h1').textContent,'관심종목');assert.ok(document.querySelector('.v2-watchlist'));
  await navigate('account');await click(document.querySelector('.workspace-subnav a[href="#account/lossguard"]'));assert.equal(document.querySelector('h1').textContent,'손실 감지기');await click(document.querySelector('.workspace-subnav a[href="#account/toss"]'));assert.equal(document.querySelector('h1').textContent,'토스증권 조회');
  await click(document.querySelector('[aria-label="데이터 관리"]'));assert.match(document.body.textContent,/5分|5분/);assert.equal(document.querySelector('input[type=password]'),null);
 }finally{await act(async()=>root.unmount());globalThis.fetch=previous;}
 // Keep file import validation independent of the automatic quote feed.
 localStorage.removeItem('market-note:ls-cache');globalThis.fetch=async()=>{throw Error('offline');};
 await localApi('/api/import',{schemaVersion:2,snapshots:[{...record,source:'사용자가 확인한 파일'}]});
});

test('duplicate dates require explicit overwrite; invalid and demo imports preserve records', async () => {
  const before = localStorage.getItem('market-note:v1');
  const saved = JSON.parse(localStorage.getItem('market-note:v1')).snapshots[0];
  await assert.rejects(localApi('/api/import', { schemaVersion: 2, snapshots: [saved] }), /同じ|같은 날짜/);
  await assert.rejects(localApi('/api/import', { schemaVersion: 2, snapshots: [demoSnapshots().at(-1)] }), /가상 시세/);
  await assert.rejects(localApi('/api/import', { schemaVersion: 2, snapshots: [{ ...saved, stocks: [{ ...saved.stocks[0], price: -1 }] }] }), /가격/);
  assert.equal(localStorage.getItem('market-note:v1'), before);
  await localApi('/api/import', { schemaVersion: 2, snapshots: [{ ...saved, note: '교체한 메모' }], overwrite: true });
  assert.equal((await localApi('/api/dashboard')).snapshots[0].note, '교체한 메모');
});


