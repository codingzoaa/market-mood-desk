import test from 'node:test';import assert from 'node:assert/strict';
import {memD1} from './helpers/d1.mjs';
import {parseLive,text,eventKey,sectorOf,checkKo,parseLiveAI,runUsLive,readUsLive,translateBatch,fetchFeed,LIVE_FEEDS,LIVE_MODEL,legacyItems,koUnits,livePrompt,briefBatch,parseBrief,sameStory,lineBatch,parseLines,companiesIn,OPINION,tidyLine,claimsOk} from '../worker/us-live.mjs';
import {reserve,settle,budgetStatus,ALL_CAP,neurons} from '../worker/ai-budget.mjs';
const now=new Date('2026-12-18T16:00:00Z');
const rss=items=>`<?xml version="1.0"?><rss version="2.0"><channel>${items.map(([t,l,p,d])=>`<item><title><![CDATA[${t}]]></title><link>${l}</link><guid>${l}</guid><pubDate>${p}</pubDate>${d?`<description>${d}</description>`:''}</item>`).join('')}</channel></rss>`;
const FEED=rss([['Micron&#x2019;s shares sink 7% after guidance cut','https://www.cnbc.com/a?utm_source=x','Fri, 18 Dec 2026 15:30:00 GMT','Micron said fiscal second-quarter revenue would be $9.1 billion, below the $9.4 billion analysts expected.'],
 ['Wall Street faces record $7.6T options expiration','https://www.cnbc.com/b','Fri, 18 Dec 2026 15:10:00 GMT'],
 ['I retired at 45 with $5 million. Why can&apos;t I splurge?','https://www.cnbc.com/c','Fri, 18 Dec 2026 15:00:00 GMT'],
 ['Old story from two days ago about stocks','https://www.cnbc.com/d','Wed, 16 Dec 2026 10:00:00 GMT'],
 ['No timezone headline about the market today','https://www.cnbc.com/e','Fri, 18 Dec 2026 15:00:00'],
 ['Micron stock falls after weak guidance, Wall Street reacts','https://www.cnbc.com/f','Fri, 18 Dec 2026 15:40:00 GMT']]);
const cnbc=LIVE_FEEDS.find(f=>f.id==='cnbc');
test('parser decodes entities, drops life advice, stale and timezone-less items, strips tracking',()=>{const r=parseLive(FEED,cnbc,now);
 assert.deepEqual(r.map(x=>x.title),['Micron’s shares sink 7% after guidance cut','Wall Street faces record $7.6T options expiration','Micron stock falls after weak guidance, Wall Street reacts']);
 assert.equal(r[0].link,'https://www.cnbc.com/a');assert.match(r[0].excerpt,/\$9\.1 billion/);assert.equal(text('A &amp;amp; B &lt;b&gt;'),'A & B');
 assert.throws(()=>parseLive('<!DOCTYPE x [<!ENTITY a "b">]><rss></rss>',cnbc,now),/LIVE_UNSAFE_XML/);});
test('event key groups same company + same event + same day only',()=>{const p='2026-12-18T15:00:00.000Z';
 assert.equal(eventKey('Micron shares sink after guidance cut',p),eventKey('Micron stock falls after weak guidance',p));
 assert.notEqual(eventKey('Nvidia unveils new AI chip',p),eventKey('AMD unveils new AI chip',p));
 assert.notEqual(eventKey('Micron guidance cut',p),eventKey('Micron sued in patent lawsuit',p));assert.equal(sectorOf('Micron guidance'),'반도체');});
test('translation check keeps numbers and Korean',()=>{assert.equal(checkKo('Shares sink 7% on $9.1 billion outlook','주가 7% 급락, 매출 전망 $9.1 billion'),null);
 assert.equal(checkKo('Shares sink 7%','주가 8% 급락'),'NUMBER_MISMATCH');assert.equal(checkKo('Shares sink','Shares sink'),'NO_KOREAN');
 assert.equal(checkKo('Dow Closes Above 50,000 as Nvidia Rebounds','다우, 엔비디아 반등에 5만 선 돌파 마감'),null);
 assert.equal(checkKo('Report Uncovers $512 Million in Deals','보고서, 5억1200만 달러 거래 확인'),null);assert.equal(checkKo('Report Uncovers $512 Million in Deals','보고서, 51억 달러 거래 확인'),'NUMBER_MISMATCH');
 assert.equal(checkKo('Fed Chair Kevin Warsh Just Took a 7-Word Jab at President Donald Trump Over Interest Rates, and Wall Street Would Be Wise to Pay Attention','금리 관련 발언'),'TOO_SHORT');
 assert.equal(checkKo('Stock Market Today, Dec. 23: Dow Tops 50,000 as Oil Falls','다우, 유가 하락에 5만 선 돌파'),null);assert.equal(checkKo('Wow, it’s the Dow back above 50K','다우, 5만 선 회복'),null);
 assert.equal(checkKo('Applied Digital Soars 8% on Deal','어플라이드디지털, 계약 소식에 급등'),'NUMBER_DROPPED');assert.equal(checkKo('Stocks rise on truce','무역 휴전에 증시 25% 상승'),'NUMBER_MISMATCH');
 assert.equal(checkKo('Fund buys 1,234,500 shares','펀드, 123만4500주 매수'),null);assert.equal(checkKo('Startup valued at $50 million','스타트업 기업가치 5천만 달러'),null);
 const it=[{title:'Shares sink 7%'},{title:'Oil rises 3%'},{title:'Gold steady today'}];
 const m=parseLiveAI('<think>x</think>1|주가 7% 급락\n2|유가 4% 상승\n3',it);assert.equal(m.get(1).ko,'주가 7% 급락');assert.equal(m.get(2).error,'NUMBER_MISMATCH');assert.equal(m.has(3),false);
 assert.throws(()=>parseLiveAI('{"items":[]}',it),/LIVE_AI_SHAPE/);});
test('large amounts are converted to Korean units in code, not by the model',()=>{
 for(const [a,b] of [['$45 Million Film','4500만 달러 Film'],['$7.6T options','7조6000억 달러 options'],['$171.6M','1억7160만 달러'],['Over $520B, But','Over 5200억 달러, But'],['$6.5-$7 billion','65억~70억 달러'],['512 million shares','5억1200만 shares'],['C$5 billion','C$50억'],['$400 target','$400 target'],['$20 Meta plan','$20 Meta plan']])assert.equal(koUnits(a),b);});
const mkEnv=(ai)=>({DB:memD1(),AI:ai});
const okAI=calls=>({run:async(model,inp)=>{calls.push(model);const items=inp.messages[1].content.split('\n').slice(2).map(l=>l.split('|'));return {response:items.map(([i,t])=>i+'|번역: '+t.replace(/[A-Za-z’' ,]+/g,' ').trim()+' 기사 제목을 그대로 옮긴 문장').join('\n'),usage:{prompt_tokens:700,completion_tokens:300}};}});
test('scheduled run without visitors collects, translates, and same article twice is stored once',async()=>{const calls=[],env=mkEnv(okAI(calls));let hits=0;
 const fetch=async(u,o)=>{hits++;return new Response(u.includes('cnbc')?FEED:rss([]),{status:200,headers:{ETag:'"v1"'}});};
 const r1=await runUsLive(env,now,fetch);assert.equal(r1.fetched.length,2);assert.equal(r1.translate.status,'ready');
 await runUsLive(env,new Date(+now+5*6e4),fetch);await runUsLive(env,new Date(+now+11*6e4),fetch);
 const n=(await env.DB.prepare('SELECT COUNT(*) n FROM us_live_news').first()).n;assert.equal(n,3);
 const v=await readUsLive(env,new Date(+now+12*6e4));const mu=v.groups.find(g=>g.key.startsWith('MU:'));assert.equal(mu.count,2);
 assert.match(v.groups[0].items[0].headlineKo,/[가-힣]/);assert.ok(v.checkedAt);assert.ok(v.budget.used['us-live'].neurons>0);assert.equal(calls[0],LIVE_MODEL);
 assert.equal((await legacyItems(env,new Date(+now+12*6e4))).length,3);});
test('304 keeps state, 429 waits for Retry-After, 5xx backs off',async()=>{const env=mkEnv(null);let sent=null;
 const f304=async(u,o)=>{sent=o.headers;return new Response(null,{status:304});};
 await fetchFeed(env,cnbc,now,async()=>new Response(FEED,{status:200,headers:{ETag:'"e1"','Last-Modified':'Fri, 18 Dec 2026 15:40:00 GMT'}}));
 assert.equal((await fetchFeed(env,cnbc,new Date(+now+6e5),f304)).status,'not-modified');assert.equal(sent['If-None-Match'],'"e1"');
 assert.equal((await fetchFeed(env,cnbc,new Date(+now+12e5),async()=>new Response('',{status:429,headers:{'Retry-After':'3600'}}))).status,'HTTP_429');
 let hit=false;const r=await runUsLive(env,new Date(+now+18e5),async u=>{if(u.includes('cnbc'))hit=true;return new Response(rss([]),{status:200});});assert.equal(hit,false);
 const s=await fetchFeed(env,cnbc,new Date(+now+5*36e5),async()=>new Response('',{status:503}));assert.equal(s.status,'HTTP_503');});
test('model failure refunds the budget and keeps items pending; wrong numbers are not shown',async()=>{const env=mkEnv({run:async()=>{throw Error('down')}});
 await fetchFeed(env,cnbc,now,async()=>new Response(FEED,{status:200}));assert.equal((await translateBatch(env,now)).status,'ai-failed');
 assert.equal((await budgetStatus(env,now)).used.all.neurons,0);
 env.AI={run:async(m,inp)=>({response:'1|마이크론 주가 9% 급락\n2|마이크론 주가 9% 급락',usage:{prompt_tokens:500,completion_tokens:50}})};
 await translateBatch(env,new Date(+now+6e4));const rows=(await env.DB.prepare("SELECT status,title_ko,error FROM us_live_news ORDER BY published DESC").all()).results;
 assert.ok(rows.every(r=>r.title_ko===null));assert.ok(rows.every(r=>r.error!=='AI_UNAVAILABLE'));});
test('free allowance: cap is enforced atomically and exhausted budget skips the model',async()=>{const env=mkEnv(null);
 const a=await reserve(env,'us-live',2900,8,now);assert.ok(a);assert.equal(await reserve(env,'us-live',200,8,now),null);
 const r=await Promise.all([reserve(env,'news-insight',3000,0,now),reserve(env,'news-insight',3000,0,now)]);assert.equal(r.filter(Boolean).length,1);
 assert.equal((await budgetStatus(env,now)).used.all.neurons,5900);await settle(env,a,100);assert.equal((await budgetStatus(env,now)).used['us-live'].neurons,100);
 let called=false;env.AI={run:async()=>{called=true;}};await fetchFeed(env,cnbc,now,async()=>new Response(FEED,{status:200}));
 await reserve(env,'us-live',2899,0,now);assert.ok(['budget','paced'].includes((await translateBatch(env,now)).status));assert.equal(called,false);
 assert.ok(ALL_CAP<10000);assert.ok(neurons(LIVE_MODEL,1000,1000)<40);});
test('cadence: 10 minutes 20-06 KST, 30 minutes otherwise',async()=>{const {everyAt}=await import('../worker/us-live.mjs');
 assert.equal(everyAt(new Date('2026-12-18T11:00:00Z')),6e5);assert.equal(everyAt(new Date('2026-12-18T20:59:00Z')),6e5);assert.equal(everyAt(new Date('2026-12-18T21:00:00Z')),18e5);assert.equal(everyAt(new Date('2026-12-18T05:00:00Z')),18e5);});
test('rejects Japanese/Chinese characters, clickbait and unrelated same-company items',async()=>{const m=await import('../worker/us-live.mjs');
 assert.equal(m.checkKo('Jim Cramer on Nvidia','ジム 크라머, 엔비디아'),'FOREIGN_SCRIPT');assert.equal(m.checkKo('Procter & Gamble','프로ク터 앤 갬블'),'FOREIGN_SCRIPT');
 for(const t of ['Could These 4 Letters Destroy Nvidia?','What Moved Robinhood Stock?',"Alphabet Stock: What Is Behind Thursday's Move?",'Jim Cramer has a new verdict on SpaceX, Nvidia and Micron stocks'])assert.ok(m.CLICK.test(t),t);
 assert.ok(!m.CLICK.test('Wells Fargo Sets $650 AMD Stock Target on AI Chip Growth'));
 const p='2026-12-18T15:00:00.000Z';assert.notEqual(m.eventKey('Nvidia shares slip in late trading',p),m.eventKey('Nvidia CEO speaks at conference about robots',p));});
test('thinking model that returns no body: thinking is turned off, items keep their tries, and the fallback takes over for an hour',async()=>{const seen=[];const env=mkEnv({run:async(m,inp)=>{seen.push([m,inp.chat_template_kwargs]);return {choices:[{message:{content:null,reasoning_content:'long thought'},finish_reason:'length'}],usage:{prompt_tokens:500,completion_tokens:900}}}});
 await fetchFeed(env,cnbc,now,async()=>new Response(FEED,{status:200}));const r=await translateBatch(env,now);assert.equal(r.status,'shape');assert.equal(r.shape.finish,'length');assert.equal(r.shape.reasoning,true);
 assert.equal(seen[0][0],LIVE_MODEL);assert.deepEqual(seen[0][1],{enable_thinking:false});
 const rows=(await env.DB.prepare("SELECT status,tries FROM us_live_news").all()).results;assert.ok(rows.every(x=>x.status==='pending'&&x.tries===0));
 env.AI={run:async(m,inp)=>{seen.push([m,inp.chat_template_kwargs]);return {response:'{"items":[]}',usage:{prompt_tokens:500,completion_tokens:50}}}};
 await translateBatch(env,new Date(+now+6e4));assert.notEqual(seen.at(-1)[0],LIVE_MODEL);assert.equal(seen.at(-1)[1],undefined);});
test('company label comes from the English title only and the shortened line is never shown',async()=>{const {cardOf,CLICK}=await import('../worker/us-live.mjs');
 assert.deepEqual(cardOf('Micron shares jump 6% after hours on strong guidance'),{kind:'company',tk:'MU',co:'마이크론',tag:null,line:null,em:null});assert.equal(cardOf('Stocks rise as metals rally').kind,'macro');
 for(const t of ['A Once-in-a-Decade Opportunity: 1 Dividend King Trading at Its Lowest','Nvidia Stock Is Down 48%. Is It a No-Brainer Buy at $125 or a Value Trap?'])assert.ok(CLICK.test(t),t);assert.equal(CLICK.test('Micron shares jump after earnings'),false);});
test('old summary-style translations stay visible until replaced, and new articles go first',async()=>{const prompts=[];const env=mkEnv(null);
 await fetchFeed(env,cnbc,now,async()=>new Response(FEED,{status:200}));
 await env.DB.prepare("UPDATE us_live_news SET status='done',title_ko='옵션 만기 $7.6T',card='{\"line\":\"옵션 만기\"}' WHERE title LIKE 'Wall Street faces%'").run();
 env.AI={run:async(m,inp)=>{prompts.push(inp.messages[1].content);return {response:'1|마이크론 9% 급락',usage:{prompt_tokens:500,completion_tokens:50}}}};
 await translateBatch(env,now);const lines=prompts[0].split('\n').slice(2);assert.match(lines[0],/Micron/);assert.match(lines.at(-1),/7조6000억 달러/);
 const v=await readUsLive(env,now),x=v.groups.flatMap(g=>g.items).find(x=>x.headline.startsWith('Wall Street faces'));assert.equal(x.headlineKo,'옵션 만기 $7.6T');assert.equal(x.card.line,null);assert.equal(v.pending,1);});
test('percentages must be percentages in the source, and company names are given in Korean',()=>{
 assert.equal(checkKo('He Trusts Self-Driving at 66','그는 자율주행을 66% 신뢰'),'NUMBER_MISMATCH');assert.equal(checkKo('He Trusts Self-Driving at 66','66세 남성, 자율주행 신뢰'),null);
 assert.equal(checkKo('Yields rise 3-5% this year','올해 수익률 3%~5% 상승'),null);assert.equal(checkKo('Sales up 12 percent','매출 12% 증가'),null);
 const p=livePrompt([{title:'Singapore To Charge Nvidia Customer Megaspeed'},{title:'Anthropic Rises As Analysts Hike Price Target'}]);assert.match(p,/Nvidia=엔비디아/);assert.match(p,/Anthropic=앤트로픽/);assert.ok(!p.includes('타깃'));assert.equal(p.split('\n').slice(2).length,2);});
test('a price target is not the company Target, and Google stays Google',async()=>{const {cardOf}=await import('../worker/us-live.mjs');
 assert.equal(cardOf('NVDA Stock Sees Price Target Cut').co,null);assert.equal(cardOf('Target Cuts Prices Before Holidays').tk,'TGT');
 const p=livePrompt([{title:'Google Tackles a Hidden Threat'}]);assert.match(p,/Google=구글/);assert.ok(!p.includes('알파벳'));});
test('briefing keeps only sentences whose numbers are in the source, and SKIP is respected',()=>{
 const L=[[{title:'Meta ordered to halt smart glasses in Netherlands',excerpt:'A Dutch court cited privacy; the fine risk is $10.7 million.'}],[{title:'Opinion piece about stocks'}]];
 const o=parseBrief('1|메타, 네덜란드 스마트 안경 판매 중단 명령|네덜란드 법원이 개인정보 우려를 이유로 판매 중단을 명령했습니다. 벌금 위험은 1070만 달러입니다. 주가는 7% 하락했습니다.\n2|SKIP',L);
 assert.equal(o.get(1).body,'네덜란드 법원이 개인정보 우려를 이유로 판매 중단을 명령했습니다. 벌금 위험은 1070만 달러입니다.');assert.equal(o.get(2).skip,true);
 assert.ok(sameStory('Stocks rise on US-China trade truce extension','US and China extend trade truce'));assert.ok(!sameStory('Nvidia unveils new chip','Tesla delivers first Cybercab'));});
test('briefing is written once per event, similar articles are attached as sources, and readers get it without a model call',async()=>{let n=0,seen='';
 const env=mkEnv({run:async(m,inp)=>{n++;seen=inp.messages[1].content;return {response:'1|마이크론, 가이던스 하향에 주가 급락|마이크론 주가가 가이던스 하향 이후 하락했습니다. 2분기 매출 전망은 91억 달러로, 시장 예상치 94억 달러를 밑돌았습니다.',usage:{prompt_tokens:900,completion_tokens:120}}}});
 await fetchFeed(env,cnbc,now,async()=>new Response(FEED,{status:200}));
 const r=await briefBatch(env,now);assert.equal(r.status,'ready');assert.equal(r.ok,1);assert.match(seen,/91억 달러/);
 const v=await readUsLive(env,now);assert.equal(v.briefs.length,1);assert.equal(v.briefs[0].sources.length,2);assert.equal(v.briefs[0].tk,'MU');assert.match(v.briefs[0].body,/94억 달러/);
 const again=await briefBatch(env,new Date(+now+3e5));assert.equal(again.status,'idle');assert.equal(n,1);
 await fetchFeed(env,cnbc,new Date(+now+6e5),async()=>new Response(rss([['Micron stock slides after weak guidance as Wall Street reacts to outlook','https://www.cnbc.com/z','Fri, 18 Dec 2026 16:05:00 GMT'],['Nvidia wins approval to export chips to China','https://www.cnbc.com/y','Fri, 18 Dec 2026 16:06:00 GMT']]),{status:200}));
 env.AI={run:async()=>({response:'nothing useful',usage:{prompt_tokens:1,completion_tokens:1}})};
 assert.equal((await briefBatch(env,new Date(+now+9e5))).status,'shape');assert.equal((await briefBatch(env,new Date(+now+12e5))).status,'wait');assert.equal((await readUsLive(env,new Date(+now+12e5))).briefs.length,1);});

test('company line: only companies named in the article, no stock-move numbers, no numbers missing from the source',()=>{
 const x=t=>({src:[{title:t,excerpt:null}],cos:companiesIn(t)}),L=[x('Super Micro lawsuit alleges $2.5 billion China smuggling of Nvidia chips'),x('The Fed lists AI risk, and Nvidia Stock Is Down 27%'),x('Anthropic CEO vows stronger security after hack attempt'),x('Tom Lee has a new favorite stock, not Tesla'),x('Kratos wins $40 million drone order')];
 assert.deepEqual(L.map(l=>l.cos.map(c=>c.id)),[['NVDA','SMCI'],['NVDA'],['ANT'],['TSLA'],['KTOS']]);assert.deepEqual(companiesIn('NVDA price target cut; advisories and a visa rule'),[]);
 const o=parseLines('1|SMCI|주주들, 25억 달러 중국 밀수 의혹 제소\n2|NVDA|연준 AI 리스크 지목에 주가 27% 하락\n3|ANT=앤트로픽|CEO "해킹 시도 이후 보안 대폭 강화할 것"\n4|SKIP\n5|KTOS|9000만 달러 규모 드론 수주',L);
 assert.deepEqual(o.get(1),{cos:[{tk:'SMCI',ko:'슈퍼마이크로'}],line:'주주들, 25억 달러 중국 밀수 의혹 제소'});assert.equal(o.get(2).error,true);assert.equal(o.get(3).cos[0].tk,'ANT');assert.equal(o.get(4).skip,true);assert.equal(o.get(5).error,true);
 assert.equal(parseLines('1|AAPL|애플 이야기를 지어낸 한 줄',L).get(1).error,true);
 assert.ok(parseLines('1|SMCI|분기 매출 25% 상승 발표',[x('Super Micro revenue rises 25%')]).get(1).line);});
test('company lines are written once per briefing and reach readers',async()=>{let n=0;
 const env=mkEnv({run:async(m,inp)=>{n++;return /company news/.test(inp.messages[0].content)?{response:'1|MU|2분기 매출 전망 91억 달러로 하향',usage:{prompt_tokens:500,completion_tokens:30}}:{response:'1|마이크론, 가이던스 하향에 주가 급락|마이크론 주가가 가이던스 하향 이후 하락했습니다.',usage:{prompt_tokens:900,completion_tokens:120}};}});
 await fetchFeed(env,cnbc,now,async()=>new Response(FEED,{status:200}));await briefBatch(env,now);
 assert.equal('news' in (await readUsLive(env,now)).briefs[0],false);
 const r=await lineBatch(env,now);assert.equal(r.status,'ready');assert.equal(r.ok,1);
 assert.deepEqual((await readUsLive(env,now)).briefs[0].news,{cos:[{tk:'MU',ko:'마이크론'}],line:'2분기 매출 전망 91억 달러로 하향'});
 const c=n;assert.equal((await lineBatch(env,now)).status,'idle');assert.equal(n,c);});

test('stock recaps and pick columns are left out by their headline; real company events are kept',()=>{
 for(const t of ['Anthropic Stock Loses $144 Billion Amid Claude Privacy Scandal','Wall Street veteran warns Anthropic stock investors about Nvidia','Tom Lee Has a New Favorite Magnificent 7 Stock for 2027','Tesla Stock Has Fallen 16% From Its High','Dan Ives Sees Microsoft Stock Reaching $700 as AI Demand Grows','Inflation-Protected Treasuries Now Yield More Than IBM and Qualcomm'])assert.ok(OPINION.test(t),t);
 for(const t of ['China just handed Tesla a battery problem','Anthropic stock sinks as CEO prioritizes security and Musk releases Grok 5 beta','SpaceX Faces Questions Over $120.5 Billion Anthropic Deal','Super Micro Lawsuit Lifts Lid On Alleged $2.5 Billion China Smuggling Scheme','Bad Timing for Tesla: Its Door Handle Probe Now Covers 3.7 Million Vehicles','Broadcom, not Nvidia, is financing Oracle\'s $15.7 billion AI chip deal: Report','Jensen Huang makes a $126 million move with his Nvidia stock'])assert.ok(!OPINION.test(t),t);
 const x={src:[{title:'China just handed Tesla a battery problem',excerpt:null}],cos:companiesIn('Tesla')};assert.equal(parseLines('1|TSLA|중국 세금 변경에 따른 배터리 문제 발생',[x]).get(1).error,true);});

test('a sued company is never shown as the one suing',()=>{const t='Super Micro lawsuit by shareholders alleges $2.5 billion China smuggling scheme',L=[{src:[{title:t,excerpt:null}],cos:companiesIn(t)}],p=l=>parseLines('1|SMCI|'+l,L).get(1);
 assert.equal(p('슈퍼마이크로, 25억 달러 규모 중국 밀수 의혹 제소').error,true);assert.ok(p('25억 달러 규모 중국 밀수 의혹으로 주주들에게 피소').line);assert.ok(p('주주들, 25억 달러 중국 밀수 의혹 제소').line);});

test('the company name printed beside the line is not repeated',()=>{const a=[{tk:'ANT',ko:'앤트로픽'}];
 assert.equal(tidyLine('앤트로픽 CEO "보안 우선순위 높일 것" (Anthropic)',a),'CEO "보안 우선순위 높일 것"');assert.equal(tidyLine('AMD, 수출 규제로 170억 달러 AI 기회 제동 (AMD)',[{tk:'AMD',ko:'AMD'}]),'수출 규제로 170억 달러 AI 기회 제동');
 assert.equal(tidyLine('앤트로픽의 보안 계획 발표',a),'앤트로픽의 보안 계획 발표');assert.equal(tidyLine('스페이스X, 앤트로픽과 1205억 달러 거래',[{ko:'스페이스X'},a[0]]),'스페이스X, 앤트로픽과 1205억 달러 거래');});

test('probe, lawsuit and deal words need the same claim in the source',()=>{const t='SpaceX Faces Questions Over $120.5 Billion Anthropic Deal';
 assert.ok(!claimsOk('앤트로픽과 1205억 달러 규모 계약 관련 스페이스X 조사',t));assert.ok(claimsOk('1205억 달러 거래에 의문 제기',t));assert.ok(claimsOk('도어 핸들 조사 대상 370만 대로 확대','Its Door Handle Probe Now Covers 3.7 Million'));assert.ok(!claimsOk('25억 달러 소송 제기','Company issued guidance'));assert.ok(claimsOk('주주들, 밀수 의혹 소송 제기','Super Micro Lawsuit Lifts Lid'));});
