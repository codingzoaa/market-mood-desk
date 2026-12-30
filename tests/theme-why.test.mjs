import test from 'node:test';import assert from 'node:assert/strict';
import {offTheme,labelOf,tidyWhy,plain,whyPrompt,pulseClasses,pickThemes,themeNews,nameIn,withHome,parseWhy,collectThemeWhy,readThemeWhy,whyWindow} from '../worker/theme-why.mjs';
import {memD1} from './helpers/d1.mjs';
const now=new Date('2026-12-21T01:00:00Z'),day='2026-12-21';
const flow={date:day,stocks:{'053800':['안랩','Q','사이버보안'],'203650':['드림시큐리티','Q','사이버보안'],'005930':['삼성전자','K','반도체'],'069500':['KODEX 200','K','기타'],'012330':['현대모비스','K','자동차']},
 frames:[{t:'09:55',r:[['005930',178700,34,10000],['053800',363000,1169,3500],['203650',4450,2396,1000],['069500',1,100,9000],['012330',444000,-120,1500]]}]};
const news=[{headline:"[특징주] 금융권 잇단 해킹에 보안株 '드림시큐리티' 강세",published:'2026-12-21T09:10:00+09:00',symbols:['203650']},{headline:'드림시큐리티, 상한가 진입.. +29.94% ↑',published:'2026-12-21T09:19:00+09:00',symbols:['203650']},{headline:'안랩 2026년 3분기 실적 발표',published:'2026-12-21T08:00:00+09:00',symbols:[]}];
const put=async(env,id,v)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?)').bind(id,JSON.stringify(v)).run();
async function mk(run){const DB=memD1();await DB.prepare('CREATE TABLE IF NOT EXISTS state(id TEXT PRIMARY KEY,payload TEXT)').run();const env={DB,AI:{run}};await put(env,'theme-flow:v1:'+day,flow).catch(()=>{});await put(env,'stock-news:'+day,{items:news});return env;}
test('only rising sector themes, no funds or unclassified, news matched by stock name',()=>{const T=pickThemes(flow);assert.deepEqual(T.map(t=>t.n),['반도체','사이버보안']);assert.equal(themeNews(T[1],news).length,2);assert.equal(themeNews(T[0],news).length,0);});
test('interpretation must be Korean, not a copied headline, without Chinese or Japanese, and with no invented numbers',()=>{const list=[{n:'a',news:[{h:'금융권 해킹 잇따르자 드림시큐리티 +29.94% ↑'}]},{n:'b',news:[{h:'x'}]},{n:'c',news:[{h:'x'}]},{n:'d',news:[{h:'x'}]}];
 const out=parseWhy({themes:[{i:1,why:'금융권 해킹 잇따르며 보안주 29.94% 급등'},{i:2,why:'해킹 우려로 보안株 강세가 이어짐'},{i:3,why:'실적 30% 개선 기대에 강세'},{i:4,why:''}]},list);
 assert.equal(out.get(1).why,'금융권 해킹 잇따르며 보안주 29.94% 급등');assert.deepEqual(out.get(1).ids,[1]);assert.equal(out.has(2),false);assert.equal(out.has(3),false);assert.equal(out.get(4),null);});
test('collects once per 20 minutes, reuses unchanged news without calling the model, and stays inside market hours',async()=>{let calls=0;
 const env=await mk(async(m,inp)=>{calls++;assert.match(inp.messages[1].content,/사이버보안/);assert.doesNotMatch(inp.messages[1].content,/반도체 \(/);return {response:{themes:[{i:1,why:'금융권 잇단 해킹에 보안주 동반 강세'}]},usage:{prompt_tokens:600,completion_tokens:40}};});
 const {readThemeFlow}=await import('../worker/theme-flow.mjs');assert.equal((await readThemeFlow(env,day)).frames.length,1);
 assert.equal((await collectThemeWhy(env,now)).status,'ready');assert.equal(calls,1);
 const r=await readThemeWhy(env,day);assert.equal(r.themes['사이버보안'].why,'금융권 잇단 해킹에 보안주 동반 강세');assert.equal(r.themes['사이버보안'].news,2);assert.equal(r.themes['반도체'].why,null);
 assert.equal(await collectThemeWhy(env,new Date(+now+5*60000)),null);await collectThemeWhy(env,new Date(+now+21*60000));assert.equal(calls,1);
 assert.equal(whyWindow(new Date('2026-12-20T01:00:00Z')),false);assert.equal(whyWindow(new Date('2026-12-21T08:00:00Z')),false);});
test('briefing feature sectors outside the turnover list are interpreted under the same name',async()=>{let prompt='';const env=await mk(async(m,inp)=>{prompt=inp.messages[1].content;return {response:{themes:[{i:1,why:'금융권 잇단 해킹에 보안주 동반 강세'},{i:2,why:'통신사 요금 정책 기대에 통신주 강세'}]}};});
 await put(env,'market-briefing:v1:observation:'+day,{current:{sectors:[{name:'통신',change:4.4,turnover:5e10,leaders:[{name:'SK텔레콤',symbol:'017670',changePct:5.1}]}]}});await put(env,'stock-news:2026-12-18',{items:[{headline:'SK텔레콤, 요금 정책 개편 기대',published:'2026-12-18T10:00:00+09:00',symbols:['017670']}]});
 await collectThemeWhy(env,now);assert.match(prompt,/\[2\] 통신/);const r=await readThemeWhy(env,day);assert.equal(r.themes['통신'].why,'통신사 요금 정책 기대에 통신주 강세');assert.equal(r.themes['통신'].recent,true);});
test('flow-only reasons are dropped, reasons need a supporting headline, and the cited headlines are returned as sources',async()=>{
 const list=[{n:'a',news:[{h:'코나아이, 외국인·기관 동반 매수'}]},{n:'b',news:[{h:'AP위성, 위성 통신 단말 공급 계약 체결'},{h:'AP위성 주가 강세'}]},{n:'c',news:[{h:'효성중공업 국제표준 인증 획득'}]}];
 const out=parseWhy({themes:[{i:1,why:'외국인과 기관 순매수에 강세'},{i:2,why:'위성 통신 단말 공급 계약 체결로 우주항공주 강세',ids:[1,9]},{i:3,why:'방산 수출 기대에 관련주가 오름',ids:[1]}]},list);
 assert.equal(out.has(1),false);assert.deepEqual(out.get(2).ids,[1]);assert.equal(out.has(3),false);
 let prompt='';const env=await mk(async(m,inp)=>{prompt=inp.messages[1].content;return {response:{themes:[{i:1,why:'금융권 잇단 해킹에 보안주 동반 강세',ids:[1]}]}};});
 await collectThemeWhy(env,now);assert.match(prompt,/\(1\) \[특징주\]/);const r=await readThemeWhy(env,day);
 assert.equal(r.themes['사이버보안'].sources.length,1);assert.match(r.themes['사이버보안'].sources[0].headline,/금융권 잇단 해킹/);});
test('stocks listed within two weeks are left out of theme stocks and news matching',async()=>{
 const fresh=new Set(['드림시큐리티']);const T=pickThemes(flow,fresh);assert.deepEqual(T.find(t=>t.n==='사이버보안').st.map(x=>x.n),['안랩']);
 const {listedWithin}=await import('../worker/market-briefing.mjs');
 const ev=[{category:'공모',title:'데스틴파워 · 상장 예정',ipo:{name:'데스틴파워',listingDate:'2026-12-22'}},{category:'공모',title:'옛종목 · 신규 상장',ipo:{name:'옛종목',listingDate:'2026-12-01'}},{category:'공모',title:'미래 · 상장 예정',ipo:{name:'미래',listingDate:'2026-12-29'}},{category:'실적',title:'x'}];
 assert.deepEqual([...listedWithin(ev,'2026-12-22')],['데스틴파워']);assert.deepEqual([...listedWithin(ev,'2026-12-15')],['옛종목']);
 const {briefingSectors}=await import('../shared/market-briefing.mjs');assert.ok(briefingSectors);});
test('화면의 테마 분류로 묶고, 받지 못하면 서버 분류를 쓴다',async()=>{
 const env=await mk(async()=>({}));env.PULSE_CLASS_URL='https://example.test/c.json';const map=Object.fromEntries(Array.from({length:1600},(_,i)=>[String(100000+i),['로봇','f','','']]));map['053800']=['AI·소프트웨어','f','',''];map['203650']=['스팩','u','',''];
 const c=await pulseClasses(env,now,async()=>Response.json({etc:['스팩'],map}));assert.equal(c['053800'],'AI·소프트웨어');assert.equal(c['203650'],undefined);
 assert.deepEqual(pickThemes(flow,new Set(),c).map(t=>t.n),['반도체','AI·소프트웨어','사이버보안']);
 assert.equal((await pulseClasses(env,new Date(+now+2*3600000),async()=>{throw Error('x')}))['053800'],'AI·소프트웨어');
 assert.deepEqual(await pulseClasses({DB:env.DB},now),{});});
test('특징주 기사를 먼저 보고, 봉사·수급 기사는 이유로 쓰지 않는다',()=>{
 const t={n:'희토류·비철금속',st:[{s:'229640',n:'LS에코에너지',ch:20},{s:'066570',n:'LG전자',ch:-1}]},N=(h,sy,p)=>({headline:h,symbols:['000000',...sy],published:'2026-12-28T'+p+':00+09:00'});
 const L=themeNews(t,[N('LS에코에너지, 연말 봉사활동 진행',['229640'],'11:00'),N('[장중수급포착] LS에코에너지, 외국인/기관 동시 순매수',['229640'],'10:16'),N('LG전자, 신제품 공개',['066570'],'10:00'),N('LS에코에너지, 베트남 법인 매출 확대',['229640'],'12:00'),N('[특징주] 미중 반도체 갈등에 희토류株 들썩',['000910','229640'],'09:45')]);
 assert.deepEqual(L.map(x=>x.h),['[특징주] 미중 반도체 갈등에 희토류株 들썩','LS에코에너지, 베트남 법인 매출 확대']);
 const out=parseWhy({themes:[{i:1,why:'다양한 사회 공헌 활동으로 전자부품주 강세',ids:[1]},{i:2,why:'OCI홀딩스와 LS에코에너지의 수급',ids:[1]}]},[{n:'a',news:[{h:'LG전자 사회 공헌 활동'}]},{n:'b',news:[{h:'OCI홀딩스 수급'}]}]);assert.equal(out.size,0);});
test('제목의 한자 줄임말은 한글로 풀어 보내고, 답에 섞여도 풀어서 받는다',()=>{
 const h='[특징주] 美 반도체 규제에 희토류株, 장 초반 강세';assert.equal(plain(h),'[특징주] 미국 반도체 규제에 희토류주, 장 초반 강세');assert.equal(plain('美·中 갈등'),'미국·중국 갈등');
 assert.doesNotMatch(whyPrompt([{n:'희토류',st:[{n:'유니온'}],news:[{h}]}]),/[\u4e00-\u9fff]/);
 assert.equal(parseWhy({themes:[{i:1,why:'美 반도체 규제에 중국 보복 우려로 희토류株 상승',ids:[1]}]},[{n:'희토류',news:[{h}]}]).get(1).why,'미국 반도체 규제에 중국 보복 우려로 희토류주 상승');});
test('다른 테마의 강세 기사와 담보·계약 해지 공시는 이유로 쓰지 않는다',()=>{
 const names=['전력기기','희토류·비철금속','제약·바이오','바이오','사이버보안'],h='[특징주] 美 반도체 수출통제 강화에 희토류주 급등…LS에코에너지 16%↑',st=[{s:'229640',n:'LS에코에너지',ch:22}],N=h=>({headline:h,symbols:['229640'],published:'2026-12-28T09:11:00+09:00'});
 assert.deepEqual(themeNews({n:'전력기기',st},[N(h)],names),[]);assert.equal(themeNews({n:'희토류·비철금속',st},[N(h)],names).length,1);
 assert.equal(themeNews({n:'전력기기',st},[N('희토류주 급등에 전력기기주도 강세…LS에코에너지 상승')],names).length,1);assert.equal(themeNews({n:'전력기기',st},[N('LS에코에너지, 희토류 주요 공급 계약 체결')],names).length,1);
 assert.deepEqual(themeNews({n:'전력기기',st},[N('LS에코에너지, 15%대 급등…공매도 제한·희토류 부각')],names),[]);
 assert.equal(offTheme('바이오',names)('제약주 강세'),false);assert.equal(offTheme('사이버보안',names)('보안주 강세'),false);
 for(const x of ['LS에코에너지, 최대주주 변경 수반 주식 담보제공 계약 해제ㆍ취소','LS에코에너지, 자사주 취득 신탁계약 해지 결정','LS에코에너지, 전환사채 만기 전 취득 결정'])assert.deepEqual(themeNews({n:'전력기기',st},[N(x)],names),[]);});
test('테마 낱말이 들어간 사건 기사도 근거로 쓰고, 내리는 소식·모호한 문장은 버린다',()=>{
 const N=(h,sy=[],p='2026-12-28T09:00:00+09:00')=>({headline:h,symbols:sy,published:p}),t={n:'로봇',st:[{s:'108490',n:'로보티즈',ch:7}]};
 const L=themeNews(t,[N('테슬라 휴머노이드 양산 기대에 부품주 급등'),N('로보티즈, 신용등급 하향',['108490']),N('로보티즈 [투자주의]투자경고종목 지정예고',['108490']),N('증시 마감 시황')],['로봇'],['휴머노이드']);
 assert.deepEqual(L.map(x=>x.h),['테슬라 휴머노이드 양산 기대에 부품주 급등']);
 const list=[1,2,3].map(()=>({n:'로봇',news:[{h:'테슬라 휴머노이드 양산 기대에 로봇 관련 사업 신용등급 하향'}]}));
 const out=parseWhy({themes:[{i:1,why:'테슬라 휴머노이드 양산 기대에 로봇주 강세',ids:[1]},{i:2,why:'로봇 관련 사업 소식에 강세',ids:[1]},{i:3,why:'로봇 회사의 신용등급 하향',ids:[1]}]},list);assert.deepEqual([...out.keys()],[1]);});
test('이유가 비면 세 번까지 다시 묻고, 지난 기사만 근거면 최근으로 표시한다',async()=>{let calls=0;const env=await mk(async()=>{calls++;return {response:{themes:[{i:1,why:'',ids:[]}]}};});
 for(let i=0;i<5;i++)await collectThemeWhy(env,new Date(+now+i*11*60000));assert.equal(calls,3);
 assert.match(whyPrompt([{n:'a',st:[{n:'x'}],news:[{h:'제목',p:'2026-12-23T10:00:00+09:00',old:true}]}]),/\[12\.23\] 제목/);});
test('테마 이름을 통째로 붙인 말은 짧은 종목군 이름으로 바꾸고, 긴 문장은 꼬리를 떼고, 근거에 없는 내용은 버린다',()=>{
 assert.equal(labelOf('희토류·비철금속'),'희토류주');assert.equal(labelOf('조선'),'조선주');
 assert.equal(tidyWhy('중국 보복 우려에 희토류비철금속주 강세','희토류·비철금속'),'중국 보복 우려에 희토류주 강세');
 assert.equal(tidyWhy('셀트리온 혈액암 치료제 일본 허가와 루닛 이집트 국가 암 검진 사업 공급사 선정에 바이오주 강세','제약·바이오'),'셀트리온 혈액암 치료제 일본 허가와 루닛 이집트 국가 암 검진 사업 공급사 선정');
 const news=[{h:"삼성전자 주도 '제조 AX' 판 커진다"}];assert.equal(parseWhy({themes:[{i:1,why:'챗GPT와 신약 임상 성공 기대에 AI주 강세',ids:[1]}]},[{n:'AI·소프트웨어',news}]).size,0);
 assert.equal(parseWhy({themes:[{i:1,why:'삼성전자 제조 AX 확대 기대에 AI주 강세',ids:[1]}]},[{n:'AI·소프트웨어',news}]).size,1);});
test('막연하거나 오른 사실만 적은 문장은 버리고, 버린 까닭을 남긴다',()=>{
 const news=[{h:'잇단 해킹에 뜨는 보안주'},{h:'로보티즈, 장중 9%대 급등'}],d=new Map();
 const out=parseWhy({themes:[{i:1,why:'해킹에 보안주 강세',ids:[1]},{i:2,why:'로보티즈 급등에 로봇주 강세',ids:[2]}]},[{n:'사이버보안',news},{n:'로봇',news}],d);
 assert.equal(out.size,0);assert.match(d.get(1),/^막연함/);assert.match(d.get(2),/^막연함/);});
test('무료량이 모자라거나 모델이 멈추면 시도로 세지 않고 다시 묻는다',async()=>{let calls=0;const env=await mk(async()=>{calls++;if(calls<=4)throw Error('down');return {response:'```json\n{"themes":[{"i":1,"why":"금융권 잇단 해킹에 보안 투자 확대 기대로 보안주 강세","ids":[1]}]}\n```'};});
 for(let i=0;i<5;i++)await collectThemeWhy(env,new Date(+now+i*11*60000));assert.equal(calls,5);});
test('2차전지처럼 이름에 숫자가 든 테마도 문장을 쓸 수 있다',()=>{
 const news=[{h:'유럽, 中배터리 통제'},{h:'K배터리 3사 ESS 수주 순항'}],f=w=>parseWhy({themes:[{i:1,why:w,ids:[1,2]}]},[{n:'2차전지',news}]).size;
 assert.equal(f('유럽의 중국 배터리 통제와 K배터리 ESS 수주 순항에 2차전지주 강세'),1);assert.equal(f('유럽의 중국 배터리 통제와 ESS 수주 50% 증가에 2차전지주 강세'),0);});
test('이름이 비슷한 회사, 다른 사업, 다른 테마로 분류된 종목의 소식은 근거로 쓰지 않는다',()=>{
 for(const [h,n,ok] of [['두산로보틱스, CES서 로봇 공개','두산',0],['두산, 동박적층판 증설','두산',1],['두산로 몰린 기대','두산',1],['삼성, SK와 상용화 경쟁','SK',1],['LG전자에서도 채택','LG전자',1],['"서진시스템, 병목 해소 적임자"-SK','SK',0],['현대차그룹 로봇 투자','현대차',0],['카카오페이, 밸류에이션↑-현대차','현대차',0]])assert.equal(nameIn(h,n),!!ok,h);
 const N=(h,s)=>({headline:h,symbols:[s],published:'2026-12-29T09:00:00+09:00'}),hs=(t,...a)=>themeNews(t,a,['원전','태양광·풍력','희토류·비철금속','전력기기'],t.n==='원전'?['원전','체코']:[]).map(x=>x.h);
 const doosan={n:'원전',st:[{s:'034020',n:'두산에너빌리티',ch:1}]},D=h=>N(h,'034020');
 assert.deepEqual(hs(doosan,D('제주 바다로 가는 국산 10㎿ 터빈…두산에너빌리티 6195억 수주'),D('두산에너빌리티, 제주 해상풍력 시공 계약'),D('두산에너빌리티(주) 단일판매ㆍ공급계약체결')),[]);
 assert.equal(hs(doosan,D('체코 원전 EU 승인…두산에너빌리티 급등')).length,1);assert.equal(hs(doosan,D('두산에너빌리티, 원전·풍력 동시 수주')).length,1);
 const cls={'229640':'희토류·비철금속','298040':'전력설비·전선'},t=withHome({n:'전력기기',st:[{s:'229640',n:'LS에코에너지',ch:21},{s:'298040',n:'효성중공업',ch:2}]},cls),L=h=>N(h,'229640');
 assert.deepEqual(hs(t,L('[특징주] 中 희토류 수출 통제 우려에 LS에코에너지 급등')),[]);assert.equal(hs(t,L('LS에코에너지, 해저케이블 공급 계약')).length,1);assert.equal(hs(t,L('희토류 우려에도 LS에코에너지·효성중공업 수주 확대')).length,1);
 assert.equal(hs(withHome({n:'희토류·비철금속',st:[{s:'229640',n:'LS에코에너지',ch:21}]},cls),L('[특징주] 中 희토류 수출 통제 우려에 LS에코에너지 급등')).length,1);});
test('괄호째 옮긴 종목군 이름은 괄호를 벗기고, 코인 인기 검색 기사는 근거로 쓰지 않는다',()=>{
 assert.equal(tidyWhy('삼성에스디에스의 IT 서비스 수주에 (AI주) 강세','AI·소프트웨어'),'삼성에스디에스의 IT 서비스 수주에 AI주 강세');
 const t={n:'AI·소프트웨어',st:[{s:'018260',n:'삼성에스디에스',ch:9}]},N=h=>({headline:h,symbols:[],published:'2026-12-29T16:55:00+09:00'});
 assert.deepEqual(themeNews(t,[N('[인기 검색 코인 톱15] 비트코인 반등…임파서블클라우드 80% 급등')],[],['클라우드']),[]);assert.equal(themeNews(t,[N('클라우드 수요 확대에 관련주 급등')],[],['클라우드']).length,1);});
test('기사처럼 꾸민 광고 제목과 결함 소식은 근거로 쓰지 않는다',()=>{
 const t={n:'AI·소프트웨어',st:[{s:'018260',n:'삼성에스디에스',ch:9}]},N=h=>({headline:h,symbols:['018260'],published:'2026-12-30T10:00:00+09:00'});
 for(const h of ['◆◆수혜주 TOP Pick3◆◆ 스페이스X, 334조 규모 AI 투자 기대감! 소프트웨어 관련주 강세!','소프트웨어 공급 확대에 관련주 강세…매수자금 부족하다면','소프트웨어 해외 수주…투자 기회를 찾는다면?','삼성에스디에스, 소프트웨어 결함 합의'])assert.deepEqual(themeNews(t,[N(h)],[],['소프트웨어']),[],h);
 assert.equal(themeNews(t,[N('삼성에스디에스, 소프트웨어 공급 계약')],[],['소프트웨어']).length,1);});
