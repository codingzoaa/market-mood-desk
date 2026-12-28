import test from 'node:test';import assert from 'node:assert/strict';
import {buildCatalysts,typeOf,NOISE} from '../worker/catalysts.mjs';
import {NEWS_SKIP} from '../worker/stock-news.mjs';
const it=(h,s,t,id)=>({id:id||h,headline:h,symbols:['000000',...s],published:'2026-12-18T'+t+':00+09:00'});
const names=new Map([['100840','SNT에너지'],['418620','E8'],['005930','삼성전자']]),sectors=new Map([['100840','전력기기'],['418620','AI·데이터센터']]);
test('catalyst headlines are typed and machine notices are dropped',()=>{
 assert.equal(typeOf('SNT에너지, 648억 규모 LNG 복합화력 발전설비 공급계약'),'수주·계약');
 assert.equal(typeOf('[리포트 브리핑]삼성전기, 목표가 1,900,000원'),'리포트');
 assert.equal(typeOf('KLPGA 선수들, 연말 나눔'),null);
 assert.ok(NOISE.test('미래에셋증권(주) 상장지수증권 괴리율 초과 발생'));
 assert.ok(NEWS_SKIP.test('삼성증권(주) 상장지수증권 투자유의 안내(삼성 인버스 2X)'));
 assert.ok(!NEWS_SKIP.test('삼성전자, 엔비디아 지포스 나우에 HDR10+ 첫 적용'));
});
test('same stock and type merge into one item with fresh/continued/expanded tags',()=>{
 const L=buildCatalysts([it('SNT에너지(주) 단일판매ㆍ공급계약체결',['100840'],'08:51','a'),it('SNT에너지, 648.17억원 규모 공급계약 체결',['100840'],'08:52','b'),it('SNT에너지, 한국남동발전과 648억원 규모 공급계약',['100840'],'08:54','c'),
  it('E8, 강원 GPU 팜 구축 사업 수주',['418620'],'08:51'),it('미상기업 공급계약',['999999'],'09:00'),it('삼성전자, 엔비디아와 협력 확대',['005930'],'10:00')],{prev:new Set(['418620']),names,sectors});
 const snt=L.find(x=>x.s==='100840');assert.equal(snt.n,3);assert.equal(snt.t,'2026-12-18T08:51:00+09:00');assert.match(snt.h,/648억원 규모 공급계약/);assert.deepEqual(snt.tags,['신선','확장']);assert.equal(snt.sec,'전력기기');
 assert.deepEqual(L.find(x=>x.s==='418620').tags,['연속']);
 assert.deepEqual(L.find(x=>x.s==='005930').tags,['신선','확장']);assert.equal(L.find(x=>x.s==='005930').sec,'기타');
 assert.ok(!L.some(x=>x.s==='999999'));assert.equal(L[0].s,'005930');
});
test('특징주 기사는 함께 걸린 종목 모두의 재료이고, 시황·광고·순위는 재료가 아니다',()=>{
 const N=new Map([['229640','LS에코에너지'],['047400','유니온머티리얼'],['000910','유니온'],['0091L0','엔키화이트햇']]);
 const L=buildCatalysts([it('[특징주] 미중 반도체 갈등에 희토류株 들썩',['000910','047400','229640'],'09:45'),it('LS에코에너지, 15%대 급등…공매도 제한·희토류 부각',['229640'],'09:48'),
  it('◆TOP PICK 수혜주◆ 美 탈중국 공급망 확대? 희토류株 주목!',['229640'],'10:00'),it('오전장 기술적 분석 특징주 A(코스피)',['229640'],'10:38'),it('코스피, 희토류 관련주 강세에도 하락',['229640'],'11:00'),
  it('엔키화이트햇, 해외 보안업체와 19억원 규모 계약',[],'16:09')],{names:N});
 assert.deepEqual(L.filter(x=>x.type==='특징주').map(x=>[x.s,x.n]).sort(),[['000910',1],['047400',1],['229640',2]]);
 assert.equal(L.find(x=>x.s==='0091L0').type,'수주·계약');assert.equal(L.length,4);
});
