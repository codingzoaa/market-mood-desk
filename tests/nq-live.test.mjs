import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {handleNqIngest,readNqLive} from '../worker/nq-live.mjs';
const db=()=>{const m=new Map();return {prepare:q=>({bind:(...a)=>({run:async()=>{m.set('nq-live',a[0])}}),first:async()=>m.has('nq-live')?{payload:m.get('nq-live')}:null})};};
const secret='s'.repeat(32),now=Date.parse('2026-12-23T03:00:00Z');
const req=(body,sig)=>new Request('https://x/internal/nq-live',{method:'POST',body,headers:{'X-NQ-Signature':sig}});
test('nq ingest accepts a signed fresh payload and rejects bad signatures',async()=>{
  const env={NQ_INGEST_SECRET:secret,DB:db()};
  const body=JSON.stringify({at:new Date(now-10000).toISOString(),symbol:'NQH27',rsp:'00000',out:{price:'21500.25',time:'125900','bad key':1}});
  const good=createHmac('sha256',secret).update(body).digest('hex');
  assert.equal((await handleNqIngest(req(body,'00'),env,now)).status,401);
  assert.equal((await handleNqIngest(req(body,good),env,now)).status,200);
  const v=await readNqLive(env);assert.equal(v.symbol,'NQH27');assert.deepEqual(v.out,{price:'21500.25',time:'125900'});
  const old=JSON.stringify({at:new Date(now-600000).toISOString(),symbol:'NQH27',out:{p:1}});
  assert.equal((await handleNqIngest(req(old,createHmac('sha256',secret).update(old).digest('hex')),env,now)).status,400);
});
