import test from 'node:test';import assert from 'node:assert/strict';
import {parseNasdaqEarnings,parseFomc} from '../scripts/event-sources.mjs';
test('Nasdaq earnings keep large caps with session and EPS estimate',()=>{
 const e=parseNasdaqEarnings({data:{rows:[{symbol:'MU',name:'Micron Technology, Inc.',marketCap:'$120,000,000,000',time:'time-after-hours',epsForecast:'$1.95'},{symbol:'TINY',marketCap:'$1,000',time:'time-pre-market'}]}},'2026-12-17');
 assert.equal(e.length,1);assert.equal(e[0].title,'미국 실적 · 마이크론 (MU) · 장 마감 후 · EPS 예상 $1.95');assert.equal(e[0].at,'2026-12-17T21:05:00.000Z');assert.equal(e[0].category,'실적');
});
test('FOMC dates resolve split months and 2pm Eastern statements',()=>{
 const h='<h4>2026 FOMC Meetings</h4><div class="fomc-meeting__month"><strong>Apr/May</strong></div><div class="fomc-meeting__date">30-1</div><div class="fomc-meeting__month"><strong>December</strong></div><div class="fomc-meeting__date">8-9*</div><h4>2025 FOMC Meetings</h4><div class="fomc-meeting__month"><strong>January</strong></div><div class="fomc-meeting__date">28-29</div>';
 assert.deepEqual(parseFomc(h,2026).map(e=>e.at),['2026-05-01T18:00:00.000Z','2026-12-09T19:00:00.000Z']);
});

test('koProfile turns Nasdaq sector and industry into a short Korean line',async()=>{
 const {koProfile}=await import('../scripts/event-sources.mjs');
 assert.equal(koProfile({sector:'Technology',industry:'Semiconductors'}).ko,'반도체 · 기술 섹터');
 assert.equal(koProfile({sector:'Consumer Discretionary',industry:'Shoe Manufacturing'}).ko,'의류·신발 · 경기소비재 섹터');
});
test('Nasdaq earnings carry EPS previous, estimate and actual as metrics',async()=>{
 const {epsNum,usEarnDates}=await import('../scripts/event-sources.mjs');
 const e=parseNasdaqEarnings({data:{rows:[{symbol:'CCL',name:'Carnival Corporation',marketCap:'$40,000,000,000',time:'time-pre-market',epsForecast:'$0.23',lastYearEPS:'$0.14',eps:'$0.34'}]}},'2026-12-18');
 assert.equal(e[0].metrics[0].previous,null);assert.match(e[0].metrics[0].name,/전분기/);
 const {prevQuarterEps}=await import('../scripts/event-sources.mjs');
 const t={data:{earningsSurpriseTable:{rows:[{dateReported:'12/18/2026',eps:'0.34'},{dateReported:'9/29/2026',eps:'1.43'},{dateReported:'6/24/2026',eps:'0.35'}]}}};
 assert.equal(prevQuarterEps(t,'2026-12-18'),1.43);assert.equal(prevQuarterEps(t,'2026-12-19'),0.34);assert.equal(prevQuarterEps({},'2026-12-18'),null);assert.equal(e[0].metrics[0].forecast,0.23);assert.equal(e[0].metrics[0].actual,0.34);
 assert.equal(epsNum('($0.05)'),-0.05);assert.equal(epsNum('N/A'),null);
 assert.equal(parseNasdaqEarnings({data:{rows:[{symbol:'MU',marketCap:'$120,000,000,000'}]}},'2026-12-17')[0].metrics,undefined);
 assert.deepEqual(usEarnDates({now:new Date('2026-12-18T02:00:00Z'),from:-1,days:2}),['2026-12-17','2026-12-18']);
});
