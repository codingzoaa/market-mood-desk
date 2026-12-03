import test from 'node:test';
import assert from 'node:assert/strict';
import {compactSectorReport} from '../shared/sector-telegram-format.mjs';
const date='2026-12-02';
const groups=[{name:'전력기기',stocks:[{name:'산일전기',changePct:9.87},{name:'LS ELECTRIC',changePct:7.29}]},{name:'원전',stocks:[{name:'두산에너빌리티',changePct:4},{name:'우리기술',changePct:3}]}];
const news=[{day:date,headline:'국고채 금리 상승',link:'https://example.com/rates'},{day:date,headline:'전력기기株 강세, AI 데이터센터 전력 수요 확대 기대',link:'https://example.com/power'},{day:date,headline:'두산에너빌리티 복합화력발전 수주',link:'https://example.com/gas'},{day:'2026-12-01',headline:'원전 수요 확대에 원전주 강세',link:'https://example.com/stale'}];
test('compact report matches sector catalysts and excludes irrelevant and stale news',()=>{
 const r=compactSectorReport(date,groups,news);
 assert.match(r.text,/1\. 전력기기: 산일전기 \+9\.87%, LS ELECTRIC \+7\.29%/);
 assert.match(r.text,/상승 이유: .*AI 데이터센터 전력 수요 확대 기대/);
 assert.match(r.text,/직접 상승 촉매 확인 불가/);
 assert.doesNotMatch(r.text,/국고채|복합화력|https:\/\//);
 assert.deepEqual(r.evidence,[{sector:'전력기기',url:'https://example.com/power'}]);
});
