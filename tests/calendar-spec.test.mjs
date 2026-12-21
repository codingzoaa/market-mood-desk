import test from 'node:test';import assert from 'node:assert/strict';
import {parseWiseCalendar,parseListingIpos,parseIpoDetail} from '../scripts/calendar-spec.mjs';
test('earnings counts distinct stocks on a day and orders known caps before unknown ones',()=>{
const rows=[['000003','미확보'],['000001','작은회사'],['000002','큰회사'],['000002','큰회사']].map(([cmp_cd,cmp_nm_kor])=>({cmp_cd,cmp_nm_kor,dt:'2026-11-09'}));rows.push({cmp_cd:'000004',cmp_nm_kor:'다른달',dt:'2026-12-09'});
const [e]=parseWiseCalendar({jsonData:rows},'202611',new Map([['000001',1e10],['000002',2e10]]),'2026-12-07T12:00:00Z');assert.equal(e.title,'실적발표 3종목');assert.deepEqual(e.companies.map(x=>x.symbol),['000002','000001','000003']);assert.equal(e.companies[2].marketCapKRW,null);assert.equal(e.dateOnly,true);assert.match(e.source,/발표기록/);
});
test('IPO calendar includes upcoming listings only and never treats missing float as zero',()=>{
const row=(name,date)=>`<tr onclick="fnDetailView('202612070001')"><td>${name}</td><td>2026-10-01</td><td>2026-11-01</td><td>2026-11-10</td><td>2026-11-15</td><td>16,500</td><td>-</td><td>${date}</td><td>증권사</td></tr>`;
const events=parseListingIpos('<table><tbody>'+row('예정','2026-12-09')+row('과거','2026-12-01')+row('오래전','2026-11-20')+row('미정','-')+'</tbody></table>','2026-12-07');assert.equal(events.length,2);assert.equal(events[1].title,'과거 · 신규 상장');assert.equal(events[1].ipo.listingDate,'2026-12-01');assert.equal(events[0].title,'예정 · 상장 예정');assert.equal(events[0].ipo.finalPrice,16500);assert.equal(events[0].ipo.floatRatio,null);
const detail=parseIpoDetail('<table><tr><th>희망공모가격</th><td>13,000원 ~ 16,500원</td></tr><tr><th>유통가능비율</th><td>23.12%</td></tr></table>',events[0].ipo);assert.deepEqual([detail.priceLow,detail.priceHigh,detail.floatRatio],[13000,16500,23.12]);assert.equal(parseIpoDetail('빈 페이지',events[0].ipo).floatRatio,null);
});
test('KIND float ratio uses the share-count column and excludes lockups',()=>{
const html='<table><tbody>'+[['상장주식수','10,598,414'],['의무보유','6,112,639'],['유통가능주식수','3,111,664']].map(([label,n])=>`<tr><th>${label}</th><td>보통주</td><td>${n}&nbsp;</td><td>2026-12-11</td></tr>`).join('')+'</tbody></table>';
const ipo=parseIpoDetail(html,{});assert.equal(ipo.listedShares,10598414);assert.equal(ipo.floatShares,3111664);assert.equal(ipo.floatRatio.toFixed(2),'29.36');assert.equal(parseIpoDetail(html.replace('10,598,414','0'),{}).floatRatio,undefined);assert.equal(parseIpoDetail(html.replace('3,111,664','0'),{}).floatRatio,0);
});

test('KIND IPO detail: company type and lockup releases within six months',()=>{
 const html=`<table><tbody><tr><th>기업구분</th><td>이노비즈&amp;벤처</td></tr><tr><th>상장(예정)일</th><td>2026-12-11</td></tr><tr><th>희망공모가격</th><td>13,000 ~ 16,500 원</td></tr></tbody></table>
 <table><thead><tr><th>구분</th></tr></thead><tbody>
 <tr><th>상장주식수</th><td>보통주</td><td>10,000,000</td><td></td><td></td></tr>
 <tr><th>의무보유</th><td>보통주</td><td>5,000,000</td><td></td><td></td></tr>
 <tr><th>우리사주</th><td>보통주</td><td>10,000</td><td>2026-12-11</td><td>2027-12-10</td></tr>
 <tr><th>의무확약</th><td>보통주</td><td>300,000</td><td>2026-12-11</td><td>2026-12-26</td></tr>
 <tr><th>자발적의무보유</th><td>보통주</td><td>100,000</td><td>2026-12-11</td><td>2027-01-10</td></tr>
 <tr><th>의무확약</th><td>보통주</td><td>100,000</td><td>2026-12-11</td><td>2027-01-10</td></tr>
 <tr><th>의무확약</th><td>보통주</td><td>200,000</td><td>2026-12-11</td><td>2027-06-10</td></tr>
 <tr><th>유통가능주식수</th><td>보통주</td><td>3,000,000</td><td></td><td></td></tr></tbody></table>`;
 const r=parseIpoDetail(html,{name:'x'});
 assert.equal(r.companyType,'이노비즈&벤처');assert.equal(r.floatRatio,30);assert.equal(r.listingDate,'2026-12-11');
 assert.deepEqual(r.lockups.map(l=>[l.date,l.shares]),[['2026-12-27',300000],['2027-01-11',200000],['2027-06-11',200000]]);
 assert.equal(r.lockups.at(-1).cumRatio,37);
});
