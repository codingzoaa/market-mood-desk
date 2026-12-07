import test from 'node:test';import assert from 'node:assert/strict';
import {parseWiseCalendar,parseListingIpos,parseIpoDetail} from '../scripts/calendar-spec.mjs';
test('earnings counts distinct stocks on a day and orders known caps before unknown ones',()=>{
const rows=[['000003','미확보'],['000001','작은회사'],['000002','큰회사'],['000002','큰회사']].map(([cmp_cd,cmp_nm_kor])=>({cmp_cd,cmp_nm_kor,dt:'2026-11-09'}));rows.push({cmp_cd:'000004',cmp_nm_kor:'다른달',dt:'2026-12-09'});
const [e]=parseWiseCalendar({jsonData:rows},'202611',new Map([['000001',1e10],['000002',2e10]]),'2026-12-07T12:00:00Z');assert.equal(e.title,'실적발표 3종목');assert.deepEqual(e.companies.map(x=>x.symbol),['000002','000001','000003']);assert.equal(e.companies[2].marketCapKRW,null);assert.equal(e.dateOnly,true);assert.match(e.source,/발표기록/);
});
test('IPO calendar includes upcoming listings only and never treats missing float as zero',()=>{
const row=(name,date)=>`<tr onclick="fnDetailView('202612070001')"><td>${name}</td><td>2026-10-01</td><td>2026-11-01</td><td>2026-11-10</td><td>2026-11-15</td><td>16,500</td><td>-</td><td>${date}</td><td>증권사</td></tr>`;
const events=parseListingIpos('<table><tbody>'+row('예정','2026-12-09')+row('과거','2026-12-01')+row('미정','-')+'</tbody></table>','2026-12-07');assert.equal(events.length,1);assert.equal(events[0].ipo.finalPrice,16500);assert.equal(events[0].ipo.floatRatio,null);
const detail=parseIpoDetail('<table><tr><th>희망공모가격</th><td>13,000원 ~ 16,500원</td></tr><tr><th>유통가능비율</th><td>23.12%</td></tr></table>',events[0].ipo);assert.deepEqual([detail.priceLow,detail.priceHigh,detail.floatRatio],[13000,16500,23.12]);assert.equal(parseIpoDetail('빈 페이지',events[0].ipo).floatRatio,null);
});
test('KIND float ratio uses the share-count column and excludes lockups',()=>{
const html='<table><tbody>'+[['상장주식수','10,598,414'],['의무보유','6,112,639'],['유통가능주식수','3,111,664']].map(([label,n])=>`<tr><th>${label}</th><td>보통주</td><td>${n}&nbsp;</td><td>2026-12-11</td></tr>`).join('')+'</tbody></table>';
const ipo=parseIpoDetail(html,{});assert.equal(ipo.listedShares,10598414);assert.equal(ipo.floatShares,3111664);assert.equal(ipo.floatRatio.toFixed(2),'29.36');assert.equal(parseIpoDetail(html.replace('10,598,414','0'),{}).floatRatio,undefined);assert.equal(parseIpoDetail(html.replace('3,111,664','0'),{}).floatRatio,0);
});
