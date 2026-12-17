import test from 'node:test';import assert from 'node:assert/strict';
import {venueTR} from '../worker/ls.mjs';
import {unifiedFlows} from '../worker/details.mjs';
const blk=(f,i,p,fin)=>({svolume_17:f,svolume_18:i,svolume_08:p,svolume_01:fin});
test('KRX+NXT 통합(U)을 먼저 쓰고 LS가 거부할 때만 KRX(K)로 돌아간다',async()=>{
 const calls=[];const ok=await venueTR(async(c,b)=>{calls.push(b.exchgubun);return {data:{x:1}};},'t1662',{gubun:'0'});assert.equal(ok.venue,'U');
 const fb=await venueTR(async(c,b)=>{calls.push(b.exchgubun);if(b.exchgubun==='U'){const e=Error('x');e.code='LS_TR_FAILED';throw e;}return {data:{}};},'t1662',{});assert.equal(fb.venue,'K');
 await assert.rejects(venueTR(async()=>{const e=Error('net');e.code='LS_NETWORK';throw e;},'t1662',{}));
 assert.deepEqual(calls,['U','U','K']);
});
test('현물은 통합, 선물·옵션은 U 응답이 비면 KRX로 채운다',async()=>{
 const U={t1601OutBlock1:blk(10,20,-30,1),t1601OutBlock2:blk(1,2,-3,0)};
 const K={...U,t1601OutBlock1:blk(9,19,-28,1),t1601OutBlock3:blk(100,-90,-10,-90),t1601OutBlock4:blk(1,1,-2,0),t1601OutBlock5:blk(-1,0,1,0)};
 const r=await unifiedFlows(async(c,b)=>({data:b.exchgubun==='U'?U:K}));
 assert.equal(r.venue,'U');assert.equal(r.derivativesVenue,'K');assert.equal(r.segments.KOSPI.foreign,10);assert.equal(r.segments.FUTURES.foreign,100);
 const full={...K,t1601OutBlock1:blk(11,0,0,0)};const r2=await unifiedFlows(async()=>({data:full}));assert.equal(r2.derivativesVenue,undefined);assert.equal(r2.segments.KOSPI.foreign,11);
});
