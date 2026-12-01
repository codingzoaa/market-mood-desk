import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {JSDOM} from 'jsdom';import React,{act} from 'react';import {createRoot} from 'react-dom/client';
await build({entryPoints:['src/vwma-scanner.tsx'],bundle:true,platform:'node',format:'esm',outfile:'work/vwma-scanner-ui.mjs',packages:'external',jsx:'automatic'});
const {default:Scanner}=await import('../work/vwma-scanner-ui.mjs');
test('scanner shows stock code beside signed daily change and omits the breakout-time column',async()=>{
 const keys=['window','document','HTMLElement','Event','IS_REACT_ACT_ENVIRONMENT'],previous=new Map(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)])),fetcher=globalThis.fetch;
 const dom=new JSDOM('<div id="root"></div>',{url:'https://example.test/'});for(const k of keys.filter(k=>k!=='IS_REACT_ACT_ENVIRONMENT'))globalThis[k]=dom.window[k];globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot(document.getElementById('root'));globalThis.fetch=async()=>Response.json({date:'2026-11-30',frames:['5','60','240','D'],rows:[{symbol:'030530',name:'원익홀딩스',changePct:3.21,turnoverKRW:1e11,frames:{},fresh:false,pattern:'조회 대기'}]});
 try{await act(async()=>root.render(React.createElement(Scanner)));assert.match(document.querySelector('.vwma-checked').textContent,/지연/);assert.match(document.querySelector('.vwma-stock-meta').textContent,/030530\+3\.21%/);assert.equal(document.querySelector('.vwma-cross'),null);assert.equal(document.querySelectorAll('thead th').length,7);assert.equal(document.querySelectorAll('tbody tr:first-child td').length,7);assert.equal(document.querySelector('.vwma-change').classList.contains('positive'),true);}
 finally{await act(async()=>root.unmount());globalThis.fetch=fetcher;for(const[k,d]of previous){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}dom.window.close();}
});
