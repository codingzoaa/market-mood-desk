import test from 'node:test';
import assert from 'node:assert/strict';
import {foreignFlowPoint,saveForeignFlow} from '../worker/foreign-flow.mjs';
import {pickNearMonth,detectLabel,normalizeBars} from '../worker/k200-futures.mjs';

const seg=(f,fu,c,p)=>({KOSPI:{foreign:f,individual:0,institution:0},KOSDAQ:{foreign:0},FUTURES:{foreign:fu},CALL:{foreign:c},PUT:{foreign:p}});
const det=(asOf,s,extra={})=>({date:'2026-12-23',asOf,flows:{asOf,unit:'억원',segments:s},errors:{},...extra});

test('t1601 응답에서 외국인 현물·선물·콜·풋 원시 누적을 슬롯과 실제 관측 시각으로 저장', ()=>{
 const p=foreignFlowPoint(det('2026-12-23T00:04:30.000Z',seg(500,-80,7,-2)),{spotVenue:'U',derivativesVenue:'K',derivativesReal:true});
 assert.deepEqual([p.time,p.observedAt,p.spot,p.futures,p.call,p.put,p.spotScope,p.derivativesVenue,p.quality],['0900','2026-12-23T09:04:30+09:00',500,-80,7,-2,'KRX+NXT','K','observed']);
});
test('콜 0은 정상값, 누락(null)·ZERO 대체·오류·다른 응답 시각은 저장하지 않음', ()=>{
 const ok={spotVenue:'K',derivativesReal:true};
 assert.equal(foreignFlowPoint(det('2026-12-23T01:00:00Z',seg(1,2,0,3)),ok).call,0);
 assert.equal(foreignFlowPoint(det('2026-12-23T01:00:00Z',seg(1,2,null,3)),ok),null);
 assert.equal(foreignFlowPoint(det('2026-12-23T01:00:00Z',seg(1,2,0,3)),{derivativesReal:false}),null);
 assert.equal(foreignFlowPoint(det('2026-12-23T01:00:00Z',seg(1,2,0,3),{errors:{flows:'X'}}),ok),null);
 const d=det('2026-12-23T01:00:00Z',seg(1,2,0,3));d.flows.asOf='2026-12-23T00:55:00Z';
 assert.equal(foreignFlowPoint(d,ok),null);
 assert.equal(foreignFlowPoint(det('2026-12-22T23:30:00Z',seg(1,2,0,3)),ok),null,'08:30은 범위 밖');
});
test('같은 슬롯은 더 늦은 관측만 덮어쓰는 원자적 upsert', async()=>{
 const sql=[];const env={DB:{prepare:q=>({bind:(...a)=>({run:async()=>{sql.push([q,a]);return {meta:{changes:1}};}}),run:async()=>{sql.push([q]);return {};}})}};
 const p=foreignFlowPoint(det('2026-12-23T00:30:08Z',seg(420,-110,4,-3)),{spotVenue:'U',derivativesVenue:'K',derivativesReal:true});
 await saveForeignFlow(env,p);await saveForeignFlow(env,null);
 const ins=sql.filter(x=>/INSERT INTO foreign_flow/.test(x[0]));
 assert.equal(ins.length,1);assert.match(ins[0][0],/WHERE excluded\.observed_at>foreign_flow\.observed_at/);
 assert.deepEqual(ins[0][1].slice(0,3),['2026-12-23','0930','2026-12-23T09:30:08+09:00']);
});
test('t9943·t8467 최근월물: 미니·스프레드 제외, 전일 종가', ()=>{
 const r=pickNearMonth([{shcode:'A05S3000',hname:'미니 F 202601',jnilclose:'780'},{shcode:'A0163000',hname:'F 202603',jnilclose:'785.45'},{shcode:'A0166000',hname:'F 202606',jnilclose:'790'}]);
 assert.deepEqual([r.code,r.previous,r.previousType],['A0163000',785.45,'close']);
 assert.throws(()=>pickNearMonth([]),/EMPTY/);
});
test('t8465 봉 시각 표기 판별과 끝 시각 정규화', ()=>{
 const rows=[{date:'20261223',time:'140000',open:'1',high:'2',low:'1',close:'2'},{date:'20261223',time:'140500',open:'2',high:'2',low:'1',close:'1'}];
 assert.equal(detectLabel(rows,14*3600+3*60),'end');
 assert.equal(detectLabel(rows,14*3600+7*60),'start');
 const b=normalizeBars([...rows,{date:'20261222',time:'140000',open:'1',high:'1',low:'1',close:'1'},{date:'20261223',time:'190000',open:'1',high:'1',low:'1',close:'1'},{date:'20261223',time:'135500',open:'1',high:'0.5',low:'1',close:'1'}],{date:'2026-12-23',receivedAt:'2026-12-23T05:07:00Z',label:'start'});
 assert.deepEqual(b.map(x=>[x.time,x.final]),[['1405',true],['1410',false]]);
 const e=normalizeBars(rows,{date:'2026-12-23',receivedAt:'2026-12-23T05:03:00Z',label:'end'});
 assert.deepEqual(e.map(x=>[x.time,x.final]),[['1400',true],['1405',false]]);
 assert.throws(()=>normalizeBars([rows[0],rows[0]],{date:'2026-12-23',receivedAt:'2026-12-23T05:07:00Z',label:'start'}),/DUPLICATE/);
 assert.throws(()=>normalizeBars(rows,{date:'2026-12-23',receivedAt:'2026-12-23T05:07:00Z',label:null}),/LABEL/);
});
test('t8465 시각 필드가 10자리여도 앞 6자리(HHMMSS)로 처리', ()=>{
 const b=normalizeBars([{date:'20261223',time:'1400000000',open:'1',high:'2',low:'1',close:'2'}],{date:'2026-12-23',receivedAt:'2026-12-23T05:07:00Z',label:'start'});
 assert.deepEqual(b.map(x=>[x.time,x.final]),[['1405',true]]);
});
