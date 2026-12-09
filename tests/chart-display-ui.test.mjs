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
