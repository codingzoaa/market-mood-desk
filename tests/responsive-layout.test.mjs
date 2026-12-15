import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {JSDOM} from 'jsdom';
await build({entryPoints:['src/use-workspace-layout.ts','src/workspace-navigation.tsx'],bundle:true,platform:'node',format:'esm',outdir:'work/responsive',packages:'external',jsx:'automatic'});
const dom=new JSDOM('<div id="root"></div>',{url:'https://market-note.test/#stocks/vwma'});globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const React=await import('react'),{createRoot}=await import('react-dom/client'),{default:useLayout}=await import('../work/responsive/use-workspace-layout.js'),{default:Navigation}=await import('../work/responsive/workspace-navigation.js');
test('phone and desktop navigation change without discarding route, input, or disclosure state',async()=>{
 window.innerWidth=390;const root=createRoot(document.getElementById('root'));
 function App(){const layout=useLayout(),[path,setPath]=React.useState('stocks/vwma');return React.createElement('div',{'data-layout':layout},React.createElement(Navigation,{layout,path,onNavigate:setPath}),React.createElement('input',{defaultValue:'삼성전자'}),React.createElement('details',{open:true},React.createElement('summary',null,'필터')));}
 await React.act(async()=>root.render(React.createElement(App)));assert.equal(document.querySelector('[data-layout]').dataset.layout,'mobile');const input=document.querySelector('input'),details=document.querySelector('details');input.value='SK하이닉스';details.open=false;
 for(const width of [1440,1024,1023,390]){await React.act(async()=>{window.innerWidth=width;window.dispatchEvent(new window.Event('resize'));});assert.equal(document.querySelector('[data-layout]').dataset.layout,width>=1024?'desktop':'mobile');assert.equal(document.querySelector('input'),input);assert.equal(input.value,'SK하이닉스');assert.equal(details.open,false);assert.equal(document.querySelector('[aria-current="page"]').getAttribute('href'),'#stocks/vwma');if(width>=1024){assert.equal(document.querySelectorAll('[aria-label="주요 메뉴"] a.workspace-group-link').length,5);assert.equal(document.querySelector('.mn32-bottom-nav'),null);}else{assert.deepEqual([...document.querySelectorAll('.mn32-bottom-nav a')].map(a=>a.textContent),['시장','주도주','관심종목','더보기']);assert.equal(document.querySelector('.mn32-bottom-nav a[aria-current="true"]').textContent,'더보기');}}
 await React.act(async()=>root.unmount());
});
test('each desktop category places its submenu directly below its own heading and nested routes remain selected',async()=>{
 const root=createRoot(document.getElementById('root'));
 function App(){const [path,setPath]=React.useState('stocks/vwma');return React.createElement(Navigation,{layout:'desktop',path,onNavigate:setPath});}
 await React.act(async()=>root.render(React.createElement(App)));
 assert.equal(document.querySelector('[aria-current="page"]').getAttribute('href'),'#stocks/vwma');
 for(const label of ['시장','섹터','종목','전략','계좌']){const link=[...document.querySelectorAll('.workspace-group-link')].find(a=>a.textContent===label);await React.act(async()=>link.dispatchEvent(new window.MouseEvent('click',{bubbles:true,cancelable:true})));const group=link.closest('.desktop-menu-group'),submenu=group.querySelector('.workspace-subnav');assert.ok(submenu);assert.equal(link.nextElementSibling,submenu);assert.equal(link.getAttribute('aria-expanded'),'true');assert.equal(submenu.id,link.getAttribute('aria-controls'));assert.equal(document.querySelectorAll('.workspace-subnav').length,1);assert.equal(document.querySelectorAll('.desktop-menu-group:not(.is-current) .workspace-subnav').length,0);assert.ok(submenu.querySelector('[aria-current="page"]'));}
 await React.act(async()=>root.unmount());
});

test('desktop uses one navigation hierarchy and mobile does not duplicate the market briefing',async()=>{
 const root=createRoot(document.getElementById('root'));
 const mount=async(layout,path)=>React.act(async()=>root.render(React.createElement(Navigation,{layout,path,onNavigate:()=>{}})));
 await mount('desktop','explorer');
 assert.equal(document.querySelector('.mn4-quick'),null);
 assert.equal(document.querySelectorAll('a[href="#explorer"]').length,1);
 assert.ok(document.querySelector('.mn4-utility-nav a[href="#data-status"]'));
 assert.ok(document.querySelector('.mn4-utility-nav a[href="#data"]'));
 await mount('mobile','flows');
 assert.equal(document.querySelector('.workspace-subnav a[href="#briefing"]'),null);
 assert.ok(document.querySelector('.workspace-subnav a[href="#events"]'));
 await mount('mobile','explorer');
 assert.equal(document.querySelector('.mn32-bottom-nav a[aria-current="true"]').textContent,'주도주');
 assert.equal(document.querySelector('.workspace-subnav a[aria-current="page"]').getAttribute('href'),'#explorer');
 await React.act(async()=>root.unmount());
});
