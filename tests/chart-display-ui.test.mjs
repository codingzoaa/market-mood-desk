import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {JSDOM} from 'jsdom';
import {investorColors,intradayInvestorColors} from '../shared/investor-colors.mjs';
await build({entryPoints:['src/flow-chart.tsx'],bundle:true,platform:'node',format:'esm',outfile:'work/chart-display-ui.mjs',packages:'external',jsx:'automatic'});
const React=await import('react'),{renderToStaticMarkup}=await import('react-dom/server'),{default:FlowChart}=await import('../work/chart-display-ui.mjs');
test('intraday chart uses the same teal foreign category as the daily chart, preserving orange and purple',()=>{
 const details={date:'2026-12-08',flowHistory:['0920','0925'].map(time=>({time,markets:{KOSPI:{individual:10,foreign:-5,institution:2,changePct:1}}}))};
 const d=new JSDOM(renderToStaticMarkup(React.createElement(FlowChart,{details,alwaysOpen:true,focusChart:'flow'}))).window.document;
 assert.ok(d.querySelector('line[stroke="'+investorColors.foreign+'"]'));assert.equal(d.querySelectorAll('line[stroke="#3275d6"]').length,0);
 assert.equal(intradayInvestorColors.individual,'#df8250');assert.equal(intradayInvestorColors.institution,'#8b5cf6');assert.equal(investorColors.foreign,intradayInvestorColors.foreign);
});

test('normal program readout hides technical seconds; debug opt-in exposes them',()=>{
 const details={date:'2026-12-08',programFlow:{markets:{KOSPI:[{time:'1555',sourceTime:'155400',sourceAgeSeconds:60,netBuy:2,changePct:1}]}}};
 const render=()=>new JSDOM(renderToStaticMarkup(React.createElement(FlowChart,{details,alwaysOpen:true,focusChart:'program'}))).window.document;
 const d=render();assert.match(d.querySelector('.flow-chart-readout').textContent,/15:55 기준 · 1분 지연/);assert.doesNotMatch(d.querySelector('.flow-chart-readout').textContent,/원본|60초/);assert.match(d.querySelector('.program-observation').title,/원본 15:54:00 · 60초 전/);
 const old=globalThis.window;try{globalThis.window={location:{search:'?debug=1'}};assert.match(render().querySelector('.program-debug-source').textContent,/원본 15:54:00 · 60초 전/);}finally{if(old===undefined)delete globalThis.window;else globalThis.window=old;}
});

test('clean amount labels increase upward and the domain ends on the final observation',()=>{
 const details={date:'2026-12-08',flowHistory:['1550','1555'].map(time=>({time,markets:{KOSPI:{individual:10000,foreign:-5000,institution:2000,changePct:1}}}))};
 const d=new JSDOM(renderToStaticMarkup(React.createElement(FlowChart,{details,alwaysOpen:true,focusChart:'flow'}))).window.document;
 const svg=d.querySelector('svg'),groups=[...svg.children].filter(n=>n.tagName.toLowerCase()==='g'&&n.querySelector('text'));
 const labels=groups.map(g=>g.querySelector('text'));assert.ok(labels.length>=3);
 assert.ok(Number(labels[0].getAttribute('y'))>Number(labels.at(-1).getAttribute('y')));
 assert.ok(Number(labels[0].textContent.replaceAll(',',''))<Number(labels.at(-1).textContent.replaceAll(',','')));
 assert.match(svg.textContent,/15:55/);assert.doesNotMatch(svg.textContent,/16:15/);
});
