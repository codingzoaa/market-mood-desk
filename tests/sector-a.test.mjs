import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {getSector,canonicalSector,MIN_SECTOR_STOCKS,splitSectorSamples,separatePendingReviewSectors} from '../shared/sector-classification.mjs';
import {classificationInventory} from '../shared/classification-inventory.mjs';
import {sectorReviewState} from '../shared/sector-review-state.mjs';
import {sectorFrequency} from '../src/calendar-summary.mjs';
import {classifyReviews} from '../src/classification-sync.mjs';
import {sectorPerformance} from '../src/v2-model.mjs';
import {buildLeadership} from '../src/leadership-model.mjs';
import {rankSectors,rotations} from '../src/market.ts';
const stock=(symbol,sector)=>({symbol,name:'종목'+symbol,sector,subSector:sector,market:'KOSPI',price:100,changePct:5,turnoverKRW:1e10,themes:[]});
const robotNames=['로봇','피지컬 AI/휴머노이드 로봇','지능형로봇/인공지능(AI)'];
test('one resolver collapses explicit aliases, respects a pending classification and preserves raw tags',()=>{
 for(const name of robotNames)assert.equal(getSector({sector:name}),'로봇');
 for(const name of ['보안주(정보)','사이버보안'])assert.equal(getSector({themes:[name]}),'사이버보안');
 for(const name of ['2차전지','2차전지(소재/부품)','2차전지 소재'])assert.equal(canonicalSector(name),'2차전지');
 assert.equal(getSector({sector:'기타',themes:['로봇']}),null);
 assert.equal(getSector({themes:['등록되지 않은 이벤트']}),null);assert.equal(getSector({sector:'미등록 LS 테마',verification:{classificationMethod:'LS_T1532_THEME_V1'}}),null);
 assert.equal(getSector({sector:'사용자 확정 분류',themes:['로봇']}),'사용자 확정 분류');
 const row={themes:['보안주(정보)','급등']};getSector(row);assert.deepEqual(row.themes,['보안주(정보)','급등']);
});
test('rank, rotation, leadership and stock-average calculations use the same single sector and exclude pending',()=>{
 const stocks=robotNames.map((name,i)=>stock(String(i).padStart(6,'0'),name));stocks.push(stock('999999','기타'));
 const snap={date:'2026-12-09',stocks,metrics:{kospiChangePct:0},etfs:[]};
 const sectorRows=rankSectors(stocks);assert.equal(sectorRows.length,1);assert.equal(sectorRows[0].count,3);assert.equal(sectorRows[0].turnoverKRW,3e10);
 assert.deepEqual(rotations([snap],snap.date).rows.map(r=>r.name),['로봇']);
 const leadership=buildLeadership([snap],snap.date);assert.deepEqual(leadership.sectors.map(r=>[r.name,r.count]),[['로봇',3]]);assert.equal(leadership.sectors.reduce((n,s)=>n+s.share,0),100);
 assert.deepEqual(sectorPerformance([snap],snap.date).rows.map(r=>[r.name,r.count]),[['로봇',3]]);
});
test('three-stock threshold splits insufficient samples without discarding them',()=>{
 const rows=[{name:'한종목',count:1},{name:'두종목',count:2},{name:'세종목',count:3}];
 assert.equal(MIN_SECTOR_STOCKS,3);const parts=splitSectorSamples(rows);assert.deepEqual(parts.ranked,[rows[2]]);assert.deepEqual(parts.insufficient,rows.slice(0,2));assert.equal(splitSectorSamples(rows,2).ranked.length,2);
});
test('historical other evidence stays available outside rankings even when the current registry changes',()=>{
 const review=JSON.parse(readFileSync('public/close-reviews/2026-12-08.json','utf8')),before=JSON.stringify(review);
 const projected=classifyReviews([review],[{symbol:'042000',name:'카페24',market:'KOSDAQ',sector:'IT서비스',subSector:'플랫폼',themes:[],verification:{status:'verified'}}]);
 const [display]=separatePendingReviewSectors(projected);
 assert.ok(display.pendingSectors.some(s=>s.leader.includes('카페24')));assert.ok(!display.sectors.some(s=>s.name==='기타'));
 assert.ok(display.pendingSectors[0].reason);assert.ok(display.pendingSectors[0].sourceIds.length);
 assert.equal(sectorFrequency(projected,review.date,7).rows.some(s=>s.name==='기타'),false);assert.equal(JSON.stringify(review),before);
});
test('daily frequency merges aliases once per day and never counts pending names',()=>{
 const rows=sectorFrequency([{date:'2026-12-09',sectors:robotNames.concat('기타','미분류').map(name=>({name}))}],'2026-12-09',7).rows;
 assert.deepEqual(rows.map(r=>[r.name,r.count]),[['로봇',1]]);
});
test('inventory exhaustively reconciles 539 stocks including one manual record without verification metadata',()=>{
 const original=Array.from({length:145},(_,i)=>stock(String(i).padStart(6,'0'),'반도체'));
 const verified=Array.from({length:393},(_,i)=>({...stock(String(i+145).padStart(6,'0'),'로봇'),verification:{status:'verified'}}));
 const manual={...stock('999999','IT서비스'),manualEditedAt:'2026-12-09T00:00:00Z'};
 const out=classificationInventory([...original,...verified,manual],original);
 assert.deepEqual(out.counts,{original:145,verified:393,manual:1,unverified:0,pending:0});assert.equal(out.total,539);assert.equal(out.sum,539);
 const dup=classificationInventory([...original,...verified,manual,manual],original);assert.equal(dup.total,539);assert.equal(dup.duplicates,1);
});
test('inventory gives pending records one bucket, preserves unverified records and never double counts curated verified records',()=>{
 const base=stock('000001','반도체'),rows=[{...base,verification:{status:'verified'}},{...stock('000002','기타'),verification:{status:'verified'}},stock('000003','로봇')];
 assert.deepEqual(classificationInventory(rows,[base]).counts,{original:1,verified:0,manual:0,unverified:1,pending:1});
});
test('review status follows KST midnight and close time, not the execution host date',()=>{
 const now=new Date('2026-12-09T07:00:00Z');assert.equal(sectorReviewState('2026-12-10',{now}),'예정');assert.equal(sectorReviewState('2026-12-09',{now}),'검증 대기');assert.equal(sectorReviewState('2026-12-09',{now,registered:true}),'마감 확정');assert.equal(sectorReviewState('2026-12-08',{now}),'자료 없음');
 assert.equal(sectorReviewState('2026-12-09',{now:new Date('2026-12-09T06:29:00Z')}),'리뷰 예정');assert.equal(sectorReviewState('2026-12-09',{now:new Date('2026-12-09T06:30:00Z')}),'검증 대기');assert.equal(sectorReviewState('2026-12-10',{now:new Date('2026-12-09T15:00:00Z')}),'리뷰 예정');
});
