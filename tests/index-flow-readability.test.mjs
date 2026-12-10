import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {JSDOM} from 'jsdom';
await build({entryPoints:['src/market-panels.tsx'],bundle:true,platform:'node',format:'esm',outfile:'work/index-flow-readability.mjs',packages:'external',jsx:'automatic'});
const React=await import('react'),{renderToStaticMarkup}=await import('react-dom/server'),{DomesticIndices,FlowRows}=await import('../work/index-flow-readability.mjs');
const render=(C,props)=>new JSDOM(renderToStaticMarkup(React.createElement(C,props))).window.document;
test('individual flow labels follow actual sign and zero/missing does not imply safety',()=>{
 for(const [individual,phrase,cls]of [[2255,'조심해요','caution'],[-2255,'괜찮아요','okay']]){const d=render(FlowRows,{flow:{individual,foreign:0,institution:0},compact:true,individualSignal:true});assert.equal(d.querySelector('.individual-signal').textContent,phrase);assert.match(d.querySelector('.individual-signal').title,/개인 순매[수도] 우위.*투자 권유 아님/);assert.equal(d.querySelector('.individual-signal').getAttribute('aria-label'),d.querySelector('.individual-signal').title);assert.ok(d.querySelector('.individual-signal').classList.contains(cls));assert.ok(d.querySelector('[data-investor=individual]>strong').classList.contains(individual>0?'flow-positive':'individual-negative'));}
 for(const individual of [0,undefined]){const d=render(FlowRows,{flow:{individual,foreign:0,institution:0},individualSignal:true});assert.equal(d.querySelector('.individual-signal'),null);}
 assert.equal(render(FlowRows,{flow:{individual:10}}).querySelector('.individual-signal'),null);
});
test('index quote retains two decimals and inline signed point and percentage changes',()=>{
 const snap={metrics:{},details:{indices:{KOSPI:{value:5225.5,change:-16.1,changePct:-.31,series:[]},KOSDAQ:{value:707.86,change:3.5,changePct:.5,series:[]}}}};
 const d=render(DomesticIndices,{snap});const rows=d.querySelectorAll('.index-quote-line');assert.equal(rows[0].querySelector('strong').textContent,'5,225.50');assert.equal(rows[0].querySelector('.index-inline-change').textContent,'▼16.10(-0.31% ▼)');assert.equal(rows[1].querySelector('.index-inline-change').textContent,'▲3.50(+0.50% ▲)');assert.equal(d.querySelectorAll('[aria-label$="섹터 히트맵 열기"]').length,2);
});
