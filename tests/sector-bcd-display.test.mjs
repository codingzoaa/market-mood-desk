import test from 'node:test';
import assert from 'node:assert/strict';
import {sortSectorPerformance,sectorObservationCount,rotationOpacity,LOW_ETF_TURNOVER_KRW} from '../shared/sector-presentation.mjs';
import {krxDayStatus,krxHolidayName,previousKrxTradingDay} from '../shared/krx-calendar.mjs';
import {sectorReviewState} from '../shared/sector-review-state.mjs';
import {reviewTargetDate,main as publish} from '../scripts/publish-sector-calendar.mjs';
import {previousTradingDay} from '../src/calendar-continuity.mjs';
import {reviewSectorMetrics,sectorReportReason} from '../shared/sector-review-metrics.mjs';
import {sectorFrequency} from '../src/calendar-summary.mjs';
import {rotations} from '../src/market.ts';
const stock=(symbol,sector,changePct,turnoverKRW)=>({symbol,name:'기업'+symbol,market:'KOSPI',sector,subSector:sector,themes:[],price:100,changePct,turnoverKRW});
const snapshot=(date,stocks)=>({date,stocks,metrics:{},etfs:[]});
test('three sector ordering modes have an explicit 50:50 composite and do not mutate inputs',()=>{
 const rows=[{name:'A',change:10,turnover:100},{name:'B',change:6,turnover:1000},{name:'C',change:0,turnover:500}],original=JSON.stringify(rows);
 assert.deepEqual(sortSectorPerformance(rows,'change').map(r=>r.name),['A','B','C']);assert.deepEqual(sortSectorPerformance(rows,'turnover').map(r=>r.name),['B','C','A']);assert.deepEqual(sortSectorPerformance(rows,'composite').map(r=>r.name),['B','A','C']);assert.equal(JSON.stringify(rows),original);
});
test('observation availability counts unique past days and requires the selected date',()=>{const rows=[{date:'2026-12-01'},{date:'2026-12-01'},{date:'2026-12-02'},{date:'2026-12-10'}];assert.equal(sectorObservationCount(rows,'2026-12-02'),2);assert.equal(sectorObservationCount(rows,'2026-12-03'),0);});
test('rotation row membership is independent of top-N and market filters; zero is not missing',()=>{
 const rows=[snapshot('2026-12-08',[stock('000001','로봇',5,100),{...stock('000002','반도체',6,80),market:'KOSDAQ'}]),snapshot('2026-12-09',[stock('000001','로봇',2,100)])];
 const full=rotations(rows,'2026-12-09',50),narrow=rotations(rows,'2026-12-09',1,'KOSPI');assert.deepEqual(full.rows.map(r=>r.name),narrow.rows.map(r=>r.name));assert.equal(narrow.rows.find(r=>r.name==='반도체').values[0],0);assert.equal(narrow.rows.find(r=>r.name==='반도체').values[1],null);assert.equal(narrow.rows.find(r=>r.name==='로봇').values[0],100);
});
test('sqrt heatmap opacity separates small shares and clamps invalid endpoints; low ETF threshold is explicit',()=>{assert.ok(rotationOpacity(15)>rotationOpacity(5));assert.ok(rotationOpacity(5)-rotationOpacity(0)>.1);assert.equal(rotationOpacity(-10),rotationOpacity(0));assert.equal(rotationOpacity(120),rotationOpacity(100));assert.equal(LOW_ETF_TURNOVER_KRW,5e8);});
test('shared calendar covers Christmas, year-end and 2027 substitutes without assuming unknown years are open',()=>{
 for(const date of ['2026-06-03','2026-07-17','2026-12-25','2026-12-31','2027-02-09','2027-05-03','2027-07-19','2027-12-27','2027-12-31']){assert.equal(krxDayStatus(date),'holiday',date);assert.ok(krxHolidayName(date));}
 assert.equal(krxDayStatus('2027-01-02'),'weekend');assert.equal(krxDayStatus('2028-01-03'),'unknown');assert.throws(()=>krxDayStatus('2026-02-30'));
});
test('calendar continuity and publisher both skip holidays across the new-year boundary',()=>{
 assert.equal(previousTradingDay('2027-01-04'),'2026-12-30');assert.equal(previousKrxTradingDay('2027-01-04'),'2026-12-30');assert.equal(previousTradingDay('2026-01-02'),'2025-12-30');assert.equal(reviewTargetDate('2027-01-01T08:00:00Z'),'2026-12-30');
});
test('review publisher skips a known holiday before reading quotes or requesting news',async()=>{let requests=0;const fail=()=>{requests++;throw Error('Unexpected request');};const result=await publish({date:'2026-10-09',readData:fail,readNews:fail,readNaver:fail});assert.equal(result.status,'market_closed');assert.equal(requests,0);});
test('holiday and unreviewed-year statuses cannot look like missing ordinary trading reviews',()=>{assert.equal(sectorReviewState('2026-12-25',{now:new Date('2026-12-09T07:00:00Z')}),'휴장');assert.equal(sectorReviewState('2028-01-03',{now:new Date('2026-12-09T07:00:00Z')}),'휴장 일정 확인 필요');});
test('sector metrics use the observed ordinary-stock sample, excluding pending turnover and absent observations',()=>{
 const snap=snapshot('2026-12-09',[stock('000001','로봇',5,100),stock('000002','반도체',-1,300),stock('000003','기타',50,900)]);assert.deepEqual(reviewSectorMetrics(snap,'로봇'),{change:5,share:25,turnover:100,count:1});assert.deepEqual(reviewSectorMetrics(null,'로봇'),{change:null,share:null,turnover:null,count:0});
});
test('frequency ties use observed mean change and share, with partial coverage disclosed rather than zero filled',()=>{
 const reviews=['2026-12-08','2026-12-09'].map(date=>({date,sectors:[{name:'로봇'},{name:'반도체'}]}));
 const snap=snapshot('2026-12-09',[stock('000001','로봇',5,100),stock('000002','반도체',10,300)]),result=sectorFrequency(reviews,'2026-12-09',7,[snap]);
 assert.deepEqual(result.rows.map(r=>r.name),['반도체','로봇']);assert.equal(result.rows[0].rank,1);assert.equal(result.rows[1].rank,2);assert.equal(result.rows[0].averageChange,10);assert.equal(result.rows[0].metricDays,1);assert.equal(result.rows[0].shareDays,1);assert.equal(result.rows[0].count,2);
 assert.equal(sectorFrequency(reviews,'2026-12-09',7).rows[0].averageChange,null);
});
test('a report about another company is labeled sector-related rather than the displayed leader catalyst',()=>{
 const sector={leader:'에스피소프트 +29.95%',companions:'솔트룩스 +27.01%',sourceIds:[0],reason:'관련 보도: 삼성에스디에스 목표가 상향'},sources=[{title:'삼성에스디에스 보안 테마 수혜'}];assert.match(sectorReportReason(sector,sources),/^섹터 연관 보도/);const direct={...sector,reason:'관련 보도: 에스피소프트 공급계약'};assert.equal(sectorReportReason(direct,sources),direct.reason);
});
