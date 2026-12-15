import {SECTOR_ETFS} from '../shared/sector-etfs.mjs';
// Run the production build in Chrome with fixed read-only fixtures, never live APIs.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,mkdir,access,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {JSDOM} from 'jsdom';
import {build} from 'esbuild';
const exec=promisify(execFile),directory=resolve('work/browser-check');
await mkdir(directory,{recursive:true});
let chrome=process.env.CHROME_PATH;
if(!chrome)for(const path of ['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium']){try{await access(path);chrome=path;break;}catch{}}
assert.ok(chrome,'Chrome executable required (CHROME_PATH)');
const original=await readFile('dist/index.html','utf8');
const fixture=(sectorEtfs)=>{
 const date='2026-12-10',asOf=date+'T15:55:00+09:00'; // Explicit fixed test data, never live quotes.
 const snapshots=[{date,asOf,stockAsOf:asOf,source:'LS증권 KRX · browser fixture',stocks:[{symbol:'000660',name:'SK하이닉스',market:'KOSPI',themes:['반도체'],price:100000,changePct:4,turnoverKRW:200000000000},{symbol:'005930',name:'삼성전자',market:'KOSPI',themes:['반도체'],price:70000,changePct:2,turnoverKRW:180000000000},{symbol:'009150',name:'삼성전기',market:'KOSPI',themes:['반도체'],price:50000,changePct:5,turnoverKRW:150000000000},{symbol:'090710',name:'휴림로봇',market:'KOSDAQ',themes:['로봇'],price:5000,changePct:6,turnoverKRW:100000000000},{symbol:'277810',name:'레인보우로보틱스',market:'KOSDAQ',themes:['로봇'],price:100000,changePct:7,turnoverKRW:80000000000},{symbol:'108490',name:'로보티즈',market:'KOSDAQ',themes:['로봇'],price:50000,changePct:5,turnoverKRW:60000000000}],etfs:[],metrics:{kospi:5223.94,kospiChangePct:2,kosdaq:707.27,kosdaqChangePct:-.58},note:''}];
 window.addEventListener('error',e=>document.documentElement.dataset.browserError=String(e.message));
 window.addEventListener('unhandledrejection',e=>document.documentElement.dataset.browserError=String(e.reason));
 if(new URL(location.href).searchParams.has('grayscale')){const style=document.createElement('style');style.textContent='html{filter:grayscale(1)}';document.head.append(style);}
 let dailySelected=false,modeSelected=false;
 const nativeFetch=window.fetch.bind(window);
 window.fetch=async(input,options)=>{
  const url=new URL(typeof input==='string'?input:input.url,location.href);if(url.origin===location.origin&&/^\/close-reviews\//.test(url.pathname))return nativeFetch(input,options);let value={};
  if(url.pathname==='/api/dashboard')value={schemaVersion:2,snapshots,feed:{failed:false}};
  if(url.pathname==='/api/market-details')value={date,details:{date,asOf,errors:{},indices:{KOSPI:{value:5223.94,change:102.43,changePct:2,advances:400,unchanged:20,declines:100,asOf,series:[{time:'090000',value:5200},{time:'153000',value:5223.94}]},KOSDAQ:{value:707.27,change:-4.12,changePct:-.58,advances:100,unchanged:20,declines:300,asOf,series:[{time:'090000',value:710},{time:'153000',value:707.27}]}},flowsIntegrated:{date,asOf,status:'verified',scope:'KRX+NXT',unit:'억원',segments:{KOSPI:{individual:300,foreign:-200,institution:-100},KOSDAQ:{individual:300,foreign:-200,institution:-100}}},flowHistory:['0900','0905'].map((time,i)=>({time,asOf:date+'T09:0'+(i*5)+':00+09:00',markets:{KOSPI:{individual:0,foreign:i?20:-10,institution:0,changePct:2},KOSDAQ:{individual:0,foreign:0,institution:0,changePct:-.58}}}))}};
  if(url.pathname==='/api/stock-map')value={version:1,entries:[]};
  if(url.pathname==='/api/market-indicators'){const requested=url.searchParams.get('date');value={schemaVersion:1,automatic:true,observationDate:requested,retrievedAt:new Date().toISOString(),rows:[{id:'sp500',value:6000,change:60,changePct:1,asOf,date:requested,marketState:'closed',sourceUrl:'https://finance.yahoo.com/quote/%5EGSPC/',series:[]}]};}
  if(url.pathname==='/api/market-briefing')value={schemaVersion:1,date,news:[],events:[],sourceStatus:{events:'ready'},observations:['09:00','09:05'].map((time,i)=>({date,asOf:date+'T'+time+':00+09:00',metrics:{kospiChangePct:i+1,kosdaqChangePct:-.58},leaders:snapshots[0].stocks,sectors:[{name:'반도체',change:4,count:3,rank:1}]}))};
  if(url.pathname==='/api/sector-etfs')value={methodology:'sector-etf-rs-v1',total:20,benchmark:{symbol:'101'},date,lastAttemptAt:asOf,rows:sectorEtfs.map((row,i)=>({...row,status:'READY',todayChangePct:4-i/5,return5:2,return20:4,return60:6,rs5:i-10,rs20:10-i,rs60:1,rsComposite:1,avgTurnover20:i===0?1e8:10e8}))};
  if(url.pathname==='/api/investor-daily')value={date,unit:'억원',scope:'KRX+NXT',markets:{KOSPI:[{date,index:5223.94,individual:300,foreign:-200,institution:-100}],KOSDAQ:[]}};
  if(url.pathname==='/api/data-health')value={version:1,observedAt:asOf,observations:{count:1,first:date,last:date,expected:[date],missing:[],calendarComplete:false},sources:[{id:'ls',label:'LS증권 · 국내 시세',firstObservedAt:asOf,lastSuccessAt:asOf,lastAttemptAt:asOf,kind:null,failureCount:0,historyComplete:false},{id:'news',label:'LS증권 · 종목 뉴스',kind:'pending',failureCount:null,historyComplete:false}]};
  return new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
 };
 setInterval(()=>{
  if(location.hash==='#overview'&&!modeSelected){const mode=new URL(location.href).searchParams.get('marketmode')||'live';const index={pre:1,live:2,after:3,us:4}[mode];const button=document.querySelector('.mn32-mode-bar button:nth-child('+index+')');if(button){button.click();modeSelected=true;}}
  if(new URL(location.href).searchParams.has('grayscale')&&location.hash==='#flows'&&!dailySelected){const button=[...document.querySelectorAll('button')].find(x=>x.textContent==='당일순매수');if(button){button.click();dailySelected=true;}}
  const footer=document.querySelector('.data-disclosure');
  document.documentElement.dataset.browserCheck=JSON.stringify({sectorReturnDisplay:(()=>{const el=document.querySelector('.sector-detail table thead th:nth-child(2)');return el?getComputedStyle(el).display:null;})(),footerDisplay:footer&&getComputedStyle(footer).display,sourceDirection:footer&&getComputedStyle(footer.querySelector('nav')).flexDirection,sourceHeight:footer?.querySelector('nav').getBoundingClientRect().height,layout:document.querySelector('.app-shell')?.getAttribute('data-layout'),width:innerWidth,debug:[...document.querySelectorAll('summary')].some(x=>x.textContent==='시간 테스트')});
 },250);
};
const inject='<script>('+fixture.toString()+')('+JSON.stringify(SECTOR_ETFS)+');</script>';
const demo=await build({stdin:{contents:"import {createRoot} from 'react-dom/client';import Desk from './src/desk';createRoot(document.getElementById('root')).render(<Desk initialDemo={true}/>);",resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',minify:true,define:{'process.env.NODE_ENV':'"production"'}});
const demoJs=demo.outputFiles[0].text.replace(/<\/(script|body|head)/gi,(_,tag)=>'<\\/'+tag);
const server=createServer(async(request,response)=>{
 const archive=request.url.match(/^\/close-reviews\/(\d{4}-\d{2}-\d{2})\.json(?:\?.*)?$/);
 if(archive){try{response.setHeader('content-type','application/json;charset=utf-8');response.end(await readFile('dist/close-reviews/'+archive[1]+'.json'));}catch{response.statusCode=404;response.end('not found');}return;}
 response.setHeader('content-type','text/html;charset=utf-8');
 let html=request.url.startsWith('/demo')?original.replace(/<script>[\s\S]*<\/script>/,()=>'<script>'+demoJs+'</script>'):original;
 response.end(html.replace('<head>','<head>'+inject));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,results=[];
try{
 for(const width of [1440,390])for(const [route,title] of [['explorer','통합 종목 탐색기'],['radar','뉴스 레이더'],['lab','전략 백테스트'],['overview','오늘의 시장'],['briefing','시장 브리핑'],['flows','투자자 수급'],['events','통합 일정'],['calendar','강세 섹터 캘린더'],['sectors','주도 섹터'],['sectors/rotation','섹터 순환매'],['stockmap','종목 섹터맵'],['stockmap/treemap','종목 섹터맵'],['leaders','주도주 분석'],['data-status','데이터 상태'],['sectors/detail/'+encodeURIComponent('로봇'),'로봇 · 섹터 상세'],['sectors/detail/'+encodeURIComponent('피지컬 AI/휴머노이드 로봇'),'로봇 · 섹터 상세'],['sectors/detail/'+encodeURIComponent('없는섹터'),'없는섹터 · 섹터 상세']]){
  const name=route.replaceAll('/','-')+'-'+width;
  const {stdout}=await exec(chrome,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--no-proxy-server','--disable-background-networking','--user-data-dir='+resolve(directory,name+'-profile'),'--virtual-time-budget=6000','--window-size='+width+',1000','--screenshot='+resolve(directory,name+'.png'),'--dump-dom',origin+'/#'+route],{timeout:45000,maxBuffer:8000000});
  const doc=new JSDOM(stdout).window.document,checks=JSON.parse(doc.documentElement.dataset.browserCheck||'{}');
  assert.equal(doc.documentElement.dataset.browserError,undefined,name+' JavaScript error');
  assert.equal(doc.querySelector('main h1')?.textContent,title,name+' route');
  assert.match(doc.querySelector('.data-disclosure')?.textContent||'',/투자 권유가 아닙니다/,name+' disclosure');
  assert.notEqual(checks.footerDisplay,'none',name+' footer CSS');assert.ok(checks.footerDisplay,name+' loaded');
  assert.equal(checks.sourceDirection,'row',name+' compact source links');if(width>=1024)assert.ok(checks.sourceHeight<=32,name+' footer source row height');
  assert.equal(checks.layout,width>=1024?'desktop':'mobile',name+' layout');assert.equal(checks.debug,false,name+' debug hidden');
  if(route==='overview'){assert.equal(doc.querySelector('.mn32-overview')?.dataset.marketMode,'live',name+' fixed live mode');assert.ok(doc.querySelector('.market-temperature meter'),name+' evidence based temperature gauge');assert.match(doc.querySelector('.market-temperature').textContent,/3\/4개 요소/);assert.ok(doc.querySelector('.mn32-briefing-slot .market-briefing'),name+' integrated briefing');assert.equal(doc.querySelectorAll('.mn32-bottom-nav a').length,width<1024?4:0,name+' device navigation');}
  if(route==='briefing'){assert.ok(doc.querySelector('.day-narrative'),name+' time ordered narrative');assert.match(doc.querySelector('.day-narrative').textContent,/코스피/);}
  if(route==='explorer'){assert.ok(doc.querySelector('.mn4-scroll tbody button'),name+' stock action');assert.ok(doc.querySelector('.mn4-stock-subtitle'),name+' stock identity');assert.ok(doc.querySelector('.mn4-explorer-controls button'),name+' reset filter action');assert.equal(doc.querySelector('.mn4-explorer-scroll').getAttribute('aria-label'),'종목 탐색 결과');}
  if(width>=1024){assert.equal(doc.querySelector('.mn4-quick'),null,name+' no duplicated quick navigation');assert.ok(doc.querySelector('.mn4-utility-nav a[href="#data-status"]'),name+' data status access');}
  if(route==='radar')assert.equal(doc.querySelectorAll('.mn4-quads article').length,4,name+' quadrants');
  if(route==='lab')assert.ok(doc.querySelector('[aria-label="실험 규칙"]'),name+' strategy selection');
  if(route==='calendar')assert.ok(doc.querySelector('.close-sector-list'),name+' selected archive loaded');
  if(route==='sectors'){
   assert.ok(doc.querySelector('[aria-label="섹터 정렬"]'),name+' sorting controls');assert.ok(doc.querySelector('[aria-label="섹터 순위"] .v2-sector-tile'),name+' qualified sector');assert.equal(doc.querySelectorAll('.sector-rs-legend span').length,4,name+' scatter legend');assert.ok(doc.querySelector('.sector-rs-chart'),name+' ETF chart');assert.ok(doc.querySelector('.low-liquidity-badge'),name+' low liquidity badge');
  }
  if(route==='sectors/rotation'){assert.ok(doc.querySelector('.rotation-matrix button'),name+' composition matrix');assert.match(doc.querySelector('.rotation-definition').textContent,/구성비/);assert.match(doc.querySelector('.rotation-panel').textContent,/현재 공통 분류/);}
  if(route.startsWith('sectors/detail/')){assert.ok(doc.querySelector(title.startsWith('로봇')?'.data-state-pending':'.data-state-empty'),name+' evidence-aware empty state');if(title.startsWith('로봇')){assert.ok(doc.querySelector('.sector-detail table tbody tr'),name+' constituent rows');assert.equal(checks.sectorReturnDisplay,'table-cell',name+' return column visible including mobile');assert.match(doc.querySelector('.sector-detail').textContent,/참고용 · 투자 권유 아님/);assert.equal(doc.querySelector('.workspace-subnav a.active')?.getAttribute('href'),'#sectors',name+' sector navigation stays active');assert.ok(doc.querySelector('.sector-ladder li'),name+' ladder members');assert.ok(doc.querySelector('.value-chain-member'),name+' registry bound value chain');}}
  if(route==='data-status'){assert.ok(doc.querySelector('.data-status-kpis'),name+' classification coverage');assert.equal(doc.querySelectorAll('.data-status-table tbody tr').length,2,name+' safe source statuses');assert.ok(doc.querySelector('.data-state-examples'),name+' six state examples');assert.equal(doc.querySelector('.connection-panel'),null,name+' no admin panel');}
  if(route==='leaders'){assert.equal(doc.querySelectorAll('.leadership-rank-desktop th').length,5,name+' five default columns');assert.ok(doc.querySelector('.leadership-settings'),name+' weight settings');}
  if(route==='stockmap/treemap'){assert.ok(doc.querySelector('.sector-treemap svg rect'),name+' real treemap rectangles');assert.ok(doc.querySelector('svg a[href^="#stockmap/"]'),name+' sector detail links');}
  if(route==='stockmap'){assert.ok(doc.querySelector('.sector-map-table tbody tr'),name+' stock map');const inventory=doc.querySelector('.sector-map-page [role="status"]').textContent.match(/합계 (\d+)\/(\d+)종목/);assert.ok(inventory,name+' inventory ledger');assert.equal(inventory[1],inventory[2],name+' inventory totals');}
  results.push({name,...checks});
 }
 for(const width of [1440,390])for(const mode of ['pre','after','us']){
  const name='market-'+mode+'-'+width;
  const {stdout}=await exec(chrome,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--no-proxy-server','--disable-background-networking','--user-data-dir='+resolve(directory,name+'-profile'),'--virtual-time-budget=6000','--window-size='+width+',1000','--screenshot='+resolve(directory,name+'.png'),'--dump-dom',origin+'/?marketmode='+mode+'#overview'],{timeout:45000,maxBuffer:8000000});
  const doc=new JSDOM(stdout).window.document;
  assert.equal(doc.documentElement.dataset.browserError,undefined,name+' runtime');
  assert.equal(doc.querySelector('.mn32-overview')?.dataset.marketMode,mode,name+' selected mode');
  if(mode==='pre')assert.ok(doc.querySelector('.mn32-opening'),name+' premarket global summary');
  if(mode==='after')assert.equal(!!doc.querySelector('.mn32-stock-slot .mn32-fold'),width<1024,name+' mobile secondary stocks');
  assert.equal(doc.querySelectorAll('.mn32-bottom-nav a').length,width<1024?4:0,name+' device navigation');
  if(mode==='us'){assert.ok(doc.querySelector('.mn32-us'),name+' US workspace');assert.equal(doc.querySelectorAll('.mn32-us-sectors li').length,11,name+' sector availability');assert.match(doc.querySelector('.mn32-us').textContent,/6,000\.00/,name+' sourced fixture quote');assert.equal(doc.querySelector('.market-summary'),null,name+' domestic panels hidden');assert.ok(doc.querySelector('.mn32-review button'),name+' domestic review access');}
  else{assert.ok(doc.querySelector('.mn32-briefing-slot .market-briefing'),name+' embedded briefing');assert.equal(doc.querySelector('.mn32-briefing-slot .briefing-summary-bar'),null,name+' duplicate summary removed');}
  results.push({name,mode,width});
 }
 for(const route of ['overview','flows','stockmap/treemap']){
  const name='grayscale-'+route.replaceAll('/','-');
  const {stdout}=await exec(chrome,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-proxy-server','--user-data-dir='+resolve(directory,name+'-profile'),'--virtual-time-budget=6000','--window-size=1440,1000','--screenshot='+resolve(directory,name+'.png'),'--dump-dom',origin+'/?grayscale=1#'+route],{timeout:45000,maxBuffer:8000000});
  const doc=new JSDOM(stdout).window.document;
  assert.equal(doc.documentElement.dataset.browserError,undefined,name+' runtime');
  assert.ok(doc.querySelector('style').textContent.includes('grayscale'),name+' monochrome capture');
  if(route==='overview')assert.ok(doc.querySelector('[aria-label="상승 2.00%"]')&&doc.querySelector('[aria-label="하락 0.58%"]'),name+' non-colour direction labels');
  if(route==='flows')assert.ok(doc.querySelector('rect[fill^="url(#"][aria-label*="순매도"]'),name+' patterned negative flow bars');
  if(route==='stockmap/treemap')assert.ok(doc.querySelector('svg text'),name+' readable heatmap labels');
  results.push({name,monochrome:true});
 }
 const {stdout}=await exec(chrome,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--no-proxy-server','--user-data-dir='+resolve(directory,'demo-profile'),'--virtual-time-budget=6000','--window-size=390,1000','--screenshot='+resolve(directory,'demo-mobile.png'),'--dump-dom',origin+'/demo#overview'],{timeout:45000,maxBuffer:8000000});
 const doc=new JSDOM(stdout).window.document;
 assert.equal(doc.documentElement.dataset.browserError,undefined,'demo runtime');
 assert.equal(doc.querySelector('.demo-data-badge')?.textContent,'가상 데이터');
 await writeFile(resolve(directory,'results.json'),JSON.stringify({fixtureOnly:true,results,demoBadge:true},null,2));
 console.log('Chrome: 17 routes × 2 viewports + 6 market-mode screens + 3 grayscale screens + demo header passed');
}finally{server.close();}
