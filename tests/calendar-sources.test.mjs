import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as p from '../scripts/calendar-sources.mjs';
import {collect,due,politeFetch} from '../scripts/collect-calendar-events.mjs';
import {cleanEvent} from '../shared/calendar-model.mjs';
const config=JSON.parse(readFileSync('src/data/calendar-sources.json','utf8')),src=id=>config.sources.find(s=>s.id===id),valid=l=>l.every(e=>cleanEvent(e,'2026-12-28'));
const CES=`<body><h1>CES 2027</h1><table><tr><td></td><td>C SPACE</td><td>EXHIBITS</td></tr><tr><td>TUESDAY, JAN 5</td><td>9 AM - 6 PM</td><td>Closed</td></tr><tr><td>WEDNESDAY, JAN 6</td><td>9 AM-6 PM</td><td>10 AM-6 PM</td></tr><tr><td>SATURDAY, JAN 9</td><td>Closed</td><td>9 AM-4 PM</td></tr></table></body>`;
const KEY=`<body><p>CES 2027</p><a href="/schedule/waymo-keynote/">배너</a><section><h2>Tuesday, Jan. 5</h2><div><p>Keynote</p><h3>Waymo Keynote</h3><p>6:30 PM-7:45 PM</p><a href="/schedule/waymo-keynote/"></a></div></section><section><h2>Wednesday, Jan. 6</h2><div><h3>State of the Industry</h3><p>11:00-12:10 PM</p><a href="https://www.ces.tech/schedule/cta-keynote/"></a></div></section></body>`;
const LIST=`<ul><li><a href="/briefing/pressReleaseView.do?newsId=156795461&call_from="><strong>전기차 보조금 개편</strong><span>2026.12.28</span><span>재정경제부</span></a></li><li><a href="/briefing/pressReleaseView.do?newsId=156795462"><strong>반도체 간담회</strong><span>2026.12.28</span><span>문화체육관광부</span></a></li></ul>`;

test('date ranges, clocks and Korean dates',()=>{
 assert.deepEqual(p.parseRange('March 15–18, 2027'),{from:'2027-03-15',to:'2027-03-18'});assert.deepEqual(p.parseRange('1 - 4 March 2027'),{from:'2027-03-01',to:'2027-03-04'});
 assert.deepEqual(p.parseRange('December 30 - January 2, 2027'),{from:'2026-12-30',to:'2027-01-02'});assert.equal(p.parseRange('March 2027'),null);assert.equal(p.parseRange('February 30, 2027'),null);
 assert.deepEqual(['12 AM','12:30 pm','6:05 PM','13 PM'].map(p.clock),['00:00','12:30','18:05',null]);
 const k=(s,d='2026-12-28')=>p.koreanDates(s,d).map(x=>x.date);
 assert.deepEqual(k("2027년 1월 1일부터"),['2027-01-01']);assert.deepEqual(k('오는 1월 5일 시행'),['2027-01-05']);assert.deepEqual(k("'27.2.1.부터"),['2027-02-01']);assert.deepEqual(k('내일 발표'),['2026-12-29']);assert.deepEqual(k('내년 3월 2일'),['2027-03-02']);assert.deepEqual(k('내년 상반기'),[]);
});
test('CES: exhibit days only, weekday must match the year, keynotes in Las Vegas time',()=>{
 const [e]=p.parseCesDates(CES,src('ces'));assert.deepEqual([e.eventId,e.localDate,e.localEndDate,e.dateOnly,e.aliases[0]],['ces:2027:show','2027-01-06','2027-01-09',true,'issue-ces2027']);
 assert.throws(()=>p.parseCesDates(CES.replace('CES 2027','CES 2028'),src('ces')),/CES_WEEKDAY/);
 const k=p.parseCesKeynotes(KEY,src('ces'));assert.deepEqual(k.map(x=>[x.startAt,x.endAt]),[['2027-01-06T02:30:00.000Z','2027-01-06T03:45:00.000Z'],['2027-01-06T19:00:00.000Z','2027-01-06T20:10:00.000Z']]);assert.ok(valid([e,...k]));
});
test('GTC regions and keynote, MWC, ASCO',()=>{
 const g=p.parseGtcEvents(`<div><div><h3>GTC Summit São Paulo</h3><p>January 28, 2027</p><p>São Paulo, Brazil</p><a href="https://register.nvidia.com/flow/nvidia/gtcssp27/reg/">x</a></div><div><h3>GTC 2027</h3><p>March 15–18, 2027</p><p>San Jose, CA</p></div><div><h3>GTC Berlin 2026</h3><a href="#">Watch</a></div></div>`,src('gtc'));
 assert.deepEqual(g.map(x=>[x.eventId,x.localDate,x.countryCode]),[['gtc:2027:gtc-summit-sao-paulo','2027-01-28','BR'],['gtc:2027:show','2027-03-15','US']]);
 const [k]=p.parseGtcKeynote('<p>March 15–18, 2027 | Keynote March 15 | Workshops March 14</p>',src('gtc'));assert.equal(k.localDate,'2027-03-15');assert.equal(k.dateOnly,true);
 const [m]=p.parseMwc('<p>1 - 4 March 2027 | Fira Gran Via, Barcelona</p>',src('mwc'));assert.equal(m.countryCode,'ES');assert.equal(m.localEndDate,'2027-03-04');
 const a=p.parseAsco('<p>2027 ASCO Annual Meeting | June 4-8, 2027 | McCormick Place, Chicago. Regular abstracts will be released May 20, 2027 at 5:00 PM ET.</p>',src('asco'),'https://www.asco.org/annual-meeting');
 assert.deepEqual(a.map(x=>[x.phase,x.localDate,x.startAt]),[['개최','2027-06-04',null],['초록 공개','2027-05-20','2027-05-20T21:00:00.000Z']]);assert.ok(valid([...g,k,m,...a]));
});
test('Federal Register uses effective_on, never the publication date, and skips routine duty orders',()=>{
 const base={type:'Rule',document_number:'2026-20001',html_url:'https://www.federalregister.gov/d/1',publication_date:'2026-12-20',effective_on:'2027-01-15',agencies:[{slug:'industry-and-security-bureau'}],title:'Export Controls on Items'};
 const out=p.parseFederalRegister({count:4,results:[base,{...base,document_number:'2026-20002',effective_on:null},{...base,document_number:'2026-20003',title:'Antidumping Duty Order'},{...base,document_number:'2026-20004',agencies:[{slug:'fish-and-wildlife-service'}]}]},src('federal-register'),'2026-12-28');
 assert.equal(out.length,1);assert.equal(out[0].localDate,'2027-01-15');assert.ok(valid(out));assert.throws(()=>p.parseFederalRegister({error:1},src('federal-register'),'2026-12-28'));
});
test('MOTIR list: immutable article number and its own date',()=>{const l=p.parseMotirList('<ul><li><a href="/kor/article/ATCL3f49a5a8c/172585/view?mno="><strong>14차 최고가격 동결, 정유사 손실보전</strong></a><span>2026-12-24</span></li></ul>',src('motir'));assert.deepEqual([l[0].id,l[0].published],['172585','2026-12-24']);});
test('Korean releases: relevant ministries, future dates with a phase only, tentative wording lowers confidence',()=>{
 const list=p.parseKoreaList(LIST,src('korea-press'));assert.equal(list.length,2);assert.deepEqual(list.filter(p.koreaRelevant).map(x=>x.id),['156795461']);
 const run=t=>p.parseKoreaRelease(`<div class="article_body"><p>${t}</p></div>`,list[0],src('korea-press')).map(e=>[e.phase,e.localDate,e.confidence]);
 assert.deepEqual(run('개편안은 2027년 1월 1일부터 시행된다.'),[['시행','2027-01-01','공식 확정']]);assert.deepEqual(run('개정안을 2027년 2월 1일부터 시행할 예정이다.'),[['시행','2027-02-01','잠정']]);
 for(const t of ['12월 28일 보도자료를 배포했다.','1월 5일부터 신청을 접수하고 시행한다.','2025년 1월 1일부터 시행된 제도다.','내년 상반기 시행할 예정이다.'])assert.deepEqual(run(t),[],t);
});
test('news titles: exact date, subject and phase become press events, the rest go to review',()=>{
 const n=(headline,published='2026-12-28T01:00:00Z')=>({headline,published,link:'https://n.news.naver.com/'+encodeURIComponent(headline),source:'연합뉴스'});
 const r=p.newsEvents([n('트럼프 "반도체 관세 1월 15일부터 시행"'),n('美 반도체 관세 1월 15일부터 시행 확정'),n('정부, 전기차 보조금 개정안 내년 상반기 시행'),n('배터리 규제 2월 1일 시행'),n('CES 2027 1월 6일 개막'),n('코스피 상승 마감')]);
 assert.deepEqual(r.events.map(e=>[e.confidence,e.countryCode,e.localDate]),[['언론 보도','US','2027-01-15'],['언론 보도','','2027-01-06']]);assert.deepEqual(r.candidates.map(c=>c.why),['DATE_AMBIGUOUS','JURISDICTION_UNKNOWN']);assert.ok(valid(r.events));
 const again=p.newsEvents([n('트럼프 반도체 관세 2월 1일부터 시행으로 연기')],r.events);assert.equal(again.events[0].eventId,r.events[0].eventId);
});
test('one failing source never blocks others or produces cancellations',async()=>{
 const fetchImpl=async url=>{const u=String(url),h=new URL(u).hostname,ok=t=>new Response(t.padEnd(60));if(h==='www.ces.tech')return new Response('no',{status:403});if(h==='www.mwcbarcelona.com')return ok('<p>1 - 4 March 2027 | Fira Gran Via, Barcelona</p>');if(h==='www.nvidia.com')return ok('<p>changed layout</p>');if(h==='www.asco.org')return new Response('');if(h==='www.federalregister.gov')return ok('{"count":0,"results":[]}');throw Error('down');};
 const r=await collect({now:new Date('2026-12-28T01:00:00Z'),config,fetchImpl,force:true,sleep:async()=>{}}),by=Object.fromEntries(r.sources.map(s=>[s.id,s]));
 assert.deepEqual(r.events.map(e=>e.eventId),['mwc:2027:show']);assert.equal(by.ces.error,'HTTP_403');assert.equal(by.gtc.error,'GTC_EVENTS');assert.equal(by.asco.status,'unlinked');assert.equal(by['motir'].error,'NETWORK');assert.equal(by['federal-register'].status,'ready');assert.equal(by['korea-press'].status,'unlinked');
});
test('fetch guard: allowed hosts, one 429 back-off, size limit; schedule per source group',async()=>{
 const s=src('mwc'),slept=[];let n=0;const get=politeFetch(s,{sleep:async ms=>slept.push(ms),fetchImpl:async()=>n++?new Response('x'.repeat(50)):new Response('',{status:429,headers:{'retry-after':'7'}})});
 assert.equal((await get(s.urls.main)).length,50);assert.ok(slept.includes(7000));await assert.rejects(get('https://evil.example/'),/HOST_NOT_ALLOWED/);
 await assert.rejects(politeFetch(s,{max:100,fetchImpl:async()=>new Response('x'.repeat(200))})(s.urls.main),/TOO_LARGE/);
 const now=new Date('2027-02-25T12:00:00Z'),ago=h=>({lastSuccessAt:new Date(+now-h*36e5).toISOString()}),soon=[{sourceId:'mwc',fromDay:'2027-03-01',toDay:'2027-03-04'}];
 assert.deepEqual([due(s,ago(5),[],now),due(s,ago(24),[],now),due(s,ago(3),soon,now),due(s,ago(2),soon,now),due({id:'x',group:'policy'},ago(1),[],now),due(s,null,[],now)],[false,true,true,false,true,true]);
});

test('MOTIR wording seen in real releases: bracketed effective date and midnight start',()=>{
 const s=src('motir'),one=(body,published)=>p.parseKoreaRelease(`<div class="detail-cont"><p>${body}</p></div>`,{id:'1',published,title:'제도 정비',ministry:'산업통상부',url:'https://www.motir.go.kr/kor/article/ATCL3f49a5a8c/1/view'},s).map(e=>[e.localDate,e.phase]);
 assert.deepEqual(one('이번 공청회는 지난 9월 15일 개정·공포된 계량법의 시</span><span>행(‘27.9.16.)을 앞두고 의견을 수렴하고자 개최되었다.','2026-12-18'),[['2027-09-16','시행']]);
 assert.deepEqual(one('산업부는 </span><span>12</span><span>월 25일</span><span>(금) 00</span><span>시부터 적용될 14차 석유 최고가격을 동결한다.','2026-12-24'),[['2026-12-25','시행']]);
 assert.deepEqual(one('12월 31일까지 의견을 제출하면 된다.','2026-12-18'),[]);
});
