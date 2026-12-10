import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
await build({entryPoints:['src/close-calendar.tsx'],bundle:true,platform:'node',format:'esm',outfile:'work/close-calendar-empty.mjs',packages:'external',jsx:'automatic',plugins:[{name:'empty-review-index',setup(builder){builder.onLoad({filter:/\/close-review-index\.json$/},()=>({contents:JSON.stringify({schemaVersion:1,reviews:[]}),loader:'json'}));}}]});
const {default:Calendar}=await import('../work/close-calendar-empty.mjs');
test('an empty review archive renders an honest empty state and never dereferences the missing latest record',async()=>{
 const dom=new JSDOM('<div id="root"></div>');for(const key of ['window','document','HTMLElement','MouseEvent'])globalThis[key]=dom.window[key];globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const old=globalThis.fetch;globalThis.fetch=async()=>Response.json({});const React=await import('react'),{createRoot}=await import('react-dom/client'),root=createRoot(document.getElementById('root'));
 try{await React.act(async()=>root.render(React.createElement(Calendar)));assert.equal(document.querySelectorAll('.close-day').length,20);assert.match(document.body.textContent,/등록된 리뷰 없음/);assert.equal(document.querySelectorAll('.close-sector').length,0);assert.equal([...document.querySelectorAll('button')].find(b=>b.textContent==='최신 리뷰').disabled,true);}finally{await React.act(async()=>root.unmount());globalThis.fetch=old;}
});
