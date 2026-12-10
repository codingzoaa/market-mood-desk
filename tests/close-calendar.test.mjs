import {canonicalSector} from '../shared/sector-classification.mjs';
import {closeReviews,mockCloseReviewFetch,settleCloseReview} from './helpers/close-review-fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {build} from 'esbuild';

await build({entryPoints:['src/close-calendar.tsx'],bundle:true,platform:'node',format:'esm',outfile:'work/close-calendar.js',packages:'external',jsx:'automatic'});
const {default:Calendar}=await import('../work/close-calendar.js');

const newest=closeReviews.at(-1);
const rankedLatest=newest.sectors.filter(s=>canonicalSector(s.name)),pendingLatest=newest.sectors.filter(s=>!canonicalSector(s.name));
globalThis.fetch=mockCloseReviewFetch();

test('latest verified close review preserves TOP3 calendar and variable-size TOP5 detail toggle',async()=>{
 const dom=new JSDOM('<div id="root"></div>');
 for(const k of ['window','document','HTMLElement','MouseEvent'])globalThis[k]=dom.window[k];
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const React=await import('react'),{createRoot}=await import('react-dom/client');
 const root=createRoot(document.getElementById('root'));
 const click=async selector=>{await React.act(async()=>document.querySelector(selector).click());await settleCloseReview(React,document);};
 const showDate=async(date,suffix='장 마감 리뷰')=>{
  const selector='[aria-label="'+date+' '+suffix+'"]';
  for(let attempt=0;attempt<80&&!document.querySelector(selector);attempt++){
   const labels=[...document.querySelectorAll('.close-day[aria-label]')].map(x=>x.getAttribute('aria-label').slice(0,10)).sort();
   assert.ok(labels.length,'calendar must retain visible dated cells');
   await click('[aria-label="'+(date<labels[0]?'이전 4주':'다음 4주')+'"]');
  }
  assert.ok(document.querySelector(selector),'calendar date must be reachable: '+date);return selector;
 };
 const clickDate=async(date,suffix='장 마감 리뷰')=>click(await showDate(date,suffix));

 try{
  await React.act(async()=>root.render(React.createElement(Calendar)));await settleCloseReview(React,document);
  assert.match(document.querySelector('.close-calendar-grid-panel h2').textContent,/강세 섹터 캘린더/);
  assert.equal(document.querySelectorAll('.calendar-comparison table tbody tr').length>0,true);
  assert.equal(document.querySelector('.calendar-update-status'),null);
  assert.equal(document.querySelector('.operations-panel'),null);
  const card=document.querySelector('.close-sector');
  assert.ok(card.querySelector('.calendar-reason').textContent.length>0);
  assert.deepEqual([...card.querySelectorAll('dt')].map(n=>n.textContent),['대표 종목','동반 종목']);
  assert.ok(card.querySelector('.calendar-key-facts').compareDocumentPosition(card.querySelector('.calendar-news')) & 4);
  assert.match(document.querySelector('.close-review h2').textContent,new RegExp(newest.date));
  assert.equal(document.querySelectorAll('.close-sector').length,rankedLatest.length);if(pendingLatest.length)assert.ok(document.querySelector('.calendar-pending-classifications')?.textContent.includes(pendingLatest[0].leader));
  await showDate('2026-12-31','휴장');assert.match(document.querySelector('[aria-label="2026-12-31 휴장"]').textContent,/연말 휴장/);assert.match(document.querySelector('[aria-label="2027-01-01 휴장"]').textContent,/신정/);await React.act(async()=>[...document.querySelectorAll('button')].find(x=>x.textContent==='최신 리뷰').click());await settleCloseReview(React,document);

  assert.equal(new Set([...document.querySelectorAll('.close-sector h3')].map(x=>x.textContent)).size,document.querySelectorAll('.close-sector').length);
  for(const sector of newest.sectors.slice(0,3))assert.ok(document.querySelector('.close-review').textContent.includes(sector.leader));
  assert.equal(document.querySelector('.calendar-extra'),null);
  assert.ok(!document.querySelector('.close-review').textContent.includes('강도점수'));
  assert.equal(document.querySelectorAll('.close-score-grid').length,0);
  assert.equal(document.querySelector('textarea'),null);
  assert.equal(document.querySelector('.close-session'),null);
  assert.equal(document.querySelector('.close-market'),null);
  assert.equal(document.querySelector('.close-market'),null); // No index-summary header; provenance may mention the index.
  assert.equal(document.querySelector('.close-market-flow'),null); // No market-index summary above detail cards.
  assert.equal(document.querySelector('[aria-label="'+newest.date+' 장 마감 리뷰"]').querySelectorAll('.close-day-sector').length,Math.min(3,rankedLatest.length));
  await showDate('2026-11-04');
  assert.equal(document.querySelector('[aria-label="2026-11-04 장 마감 리뷰"]').querySelectorAll('.close-day-sector').length,3);
  await showDate('2026-11-02');
  assert.equal(document.querySelector('[aria-label="2026-11-02 장 마감 리뷰"]').querySelectorAll('.close-day-sector').length,3);
  await showDate('2026-10-30');
  assert.equal(document.querySelector('[aria-label="2026-10-30 장 마감 리뷰"]').querySelectorAll('.close-day-sector').length,2);
  await showDate('2026-10-29');
  assert.equal(document.querySelector('[aria-label="2026-10-29 장 마감 리뷰"]').querySelectorAll('.close-day-sector').length,1);
  await showDate('2026-10-28');
  assert.equal(document.querySelector('[aria-label="2026-10-28 장 마감 리뷰"]').querySelectorAll('.close-day-sector').length,3);
  await showDate('2026-10-27');
  assert.equal(document.querySelector('[aria-label="2026-10-27 장 마감 리뷰"]').querySelectorAll('.close-day-sector').length,3);
  await showDate('2026-10-26');
  assert.equal(document.querySelector('[aria-label="2026-10-26 장 마감 리뷰"]').querySelectorAll('.close-day-sector').length,2);
  await clickDate('2026-10-29','장 마감 리뷰');
  assert.equal(document.querySelectorAll('.close-sector').length,1);
  assert.ok(document.querySelector('.close-review').textContent.includes('NH투자증권 +2.52%'));
  await clickDate('2026-10-29','장 마감 리뷰');
  assert.equal(document.querySelector('.close-review'),null);
  assert.equal(document.querySelector('[aria-label="2026-10-29 장 마감 리뷰"]').getAttribute('aria-expanded'),'false');
  await clickDate('2026-10-29','장 마감 리뷰');
  assert.equal(document.querySelectorAll('.close-sector').length,1);
  await clickDate('2026-10-28','장 마감 리뷰');
  assert.equal(document.querySelectorAll('.close-sector').length,4);
  assert.ok(document.querySelector('.close-review').textContent.includes('SK하이닉스 +10.89%'));
  assert.ok(document.querySelector('.close-review').textContent.includes('삼성전자 +9.01%'));
  await clickDate('2026-10-27','장 마감 리뷰');
  assert.equal(document.querySelectorAll('.close-sector').length,5);
  await clickDate('2026-10-26','장 마감 리뷰');
  assert.equal(document.querySelectorAll('.close-sector').length,2);
  assert.match(document.querySelector('.close-review').textContent,/루닛 \+30.00%/);
  // The latest review can shift October 23 outside the rolling four-week page.
  await showDate('2026-10-23','장 마감 리뷰');
  await showDate('2026-10-23');
  assert.equal(document.querySelector('[aria-label="2026-10-23 장 마감 리뷰"]').querySelectorAll('.close-day-sector').length,3);
  await clickDate('2026-10-23','장 마감 리뷰');
  assert.equal(document.querySelectorAll('.close-sector').length,5);
  assert.match(document.querySelector('.close-review').textContent,/SK하이닉스 \+4.42%/);
  await showDate('2026-10-15','장 마감 리뷰');
  await clickDate('2026-10-15','장 마감 리뷰');
  assert.equal(document.querySelectorAll('.close-sector').length,1);
  assert.match(document.querySelector('.close-review').textContent,/확인 1개/);
  assert.equal(document.querySelectorAll('.close-day').length,20);
  assert.equal([...document.querySelectorAll('a')].every(x=>x.href.startsWith('https://') || x.getAttribute('href')?.startsWith('#sectors/detail/')),true);
  await showDate('2026-09-28','리뷰 미등록');
  await showDate('2026-10-09','휴장');
  assert.match(document.querySelector('[aria-label="2026-10-09 휴장"]').textContent,/휴장/);
  await clickDate('2026-09-28','리뷰 미등록');
  assert.equal(document.querySelectorAll('.close-sector').length,0);
  assert.match(document.querySelector('.close-review').textContent,/2026-09-28/);
  await React.act(async()=>[...document.querySelectorAll('button')].find(x=>x.textContent==='최신 리뷰').click());await settleCloseReview(React,document);
  assert.equal(document.querySelectorAll('.close-sector').length,rankedLatest.length);if(pendingLatest.length)assert.ok(document.querySelector('.calendar-pending-classifications')?.textContent.includes(pendingLatest[0].leader));
  assert.match(document.querySelector('.close-review').textContent,new RegExp(newest.date));
 }finally{await React.act(async()=>root.unmount());}
});
