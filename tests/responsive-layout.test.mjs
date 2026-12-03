import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {JSDOM} from 'jsdom';
await build({entryPoints:['src/use-workspace-layout.ts','src/workspace-navigation.tsx'],bundle:true,platform:'node',format:'esm',outdir:'work/responsive',packages:'external',jsx:'automatic'});
const dom=new JSDOM('<div id="root"></div>',{url:'https://market-note.test/#stocks/vwma'});globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const React=await import('react'),{createRoot}=await import('react-dom/client'),{default:useLayout}=await import('../work/responsive/use-workspace-layout.js'),{default:Navigation}=await import('../work/responsive/workspace-navigation.js');
test('phone and desktop navigation change without discarding route, input, or disclosure state',async()=>{
 window.innerWidth=390;const root=createRoot(document.getElementById('root'));
 function App(){const layout=useLayout(),[path,setPath]=React.useState('stocks/vwma');return React.createElement('div',{'data-layout':layout},React.createElement(Navigation,{layout,path,onNavigate:setPath}),React.createElement('input',{defaultValue:'삼성전자'}),React.createElement('details',{open:true},React.createElement('summary',null,'필터')));}
 await React.act(async()=>root.render(React.createElement(App)));assert.equal(document.querySelector('[data-layout]').dataset.layout,'mobile');const input=document.querySelector('input'),details=document.querySelector('details');input.value='SK하이닉스';details.open=false;
 for(const width of [1440,1024,1023,390]){await React.act(async()=>{window.innerWidth=width;window.dispatchEvent(new window.Event('resize'));});assert.equal(document.querySelector('[data-layout]').dataset.layout,width>=1024?'desktop':'mobile');assert.equal(document.querySelector('input'),input);assert.equal(input.value,'SK하이닉스');assert.equal(details.open,false);assert.equal(document.querySelector('[aria-current="page"]').getAttribute('href'),'#stocks/vwma');assert.equal(document.querySelectorAll('[aria-label="주요 메뉴"] a').length,5);}
 await React.act(async()=>root.unmount());
});
