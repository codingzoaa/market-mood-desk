import test from 'node:test';import assert from 'node:assert/strict';
import {selectBriefingSectors,mergeBriefingIssues} from '../shared/briefing-structure.mjs';
test('thin themes stay in reference and cap filtering recomputes counts and amounts',()=>{
 const stock=(symbol,turnoverKRW,changePct)=>({symbol,turnoverKRW,changePct});
 const sectors=[{name:'단일 소형',leaders:[stock('A',580e8,20)]},{name:'확산',leaders:[stock('B',600e8,5),stock('C',700e8,3),stock('D',900e8,30)]},{name:'단일 대형',leaders:[stock('E',1500e8,4)]}];
 const result=selectBriefingSectors(sectors,new Map([['D',1999e8]]));assert.deepEqual(result.primary.map(s=>s.name),['확산','단일 대형']);assert.equal(result.primary[0].count,2);assert.equal(result.primary[0].turnover,1300e8);assert.equal(result.primary[0].change,4);assert.equal(result.reference[0].name,'단일 소형');assert.equal(selectBriefingSectors(sectors,new Map([['D',1999e8]]),false).primary[0].count,3);
});
test('same article across themes is one issue with every related theme and stock retained',()=>{
 const make=(id,theme,link,symbol)=>({id,theme,title:'반도체 공급계약 발표',firstPublished:'2026-12-09T08:00:00+09:00',materialStatus:'재료 구분 보류',articles:[{link,headline:'반도체 공급계약 발표',source:'테스트'}],related:[{symbol,name:symbol}]});
 const result=mergeBriefingIssues([make('a','반도체','https://example.com/a?utm_source=test','A'),make('b','AI','https://example.com/a','B')]);assert.equal(result.length,1);assert.equal(result[0].articles.length,1);assert.deepEqual(result[0].relatedThemes,['반도체','AI']);assert.deepEqual(result[0].related.map(s=>s.symbol),['A','B']);
});
