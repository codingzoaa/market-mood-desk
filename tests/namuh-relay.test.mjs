import {test} from 'node:test';
import assert from 'node:assert/strict';
import {NamuhRelay,handleRelay,relayKey,relaySign,relayRequest} from '../worker/namuh-relay.mjs';
import {createClient} from '../worker/namuh.mjs';

const fakeDB=()=>{const m=new Map();return {prepare(sql){return {bind(...a){return {async first(){const v=m.get(a[0]);return v?{payload:v}:null},async run(){if(/INSERT/.test(sql))m.set(a[0],a[1]);return {}}}}}}}};
const mkEnv=relay=>({DB:fakeDB(),NHPLUG_APP_KEY:'test-app-key',NHPLUG_APP_SECRET:'test-app-secret',NAMUH_VIA:'relay',NAMUH_RELAY:{idFromName:()=>'x',get:()=>({fetch:(u,o)=>relay.fetch(new Request(u,o))})}});

test('PC 중계: 서버 요청이 줄에 들어가고, PC가 받아 결과를 돌려주면 nhRequest 모양으로 답한다',async()=>{
 const relay=new NamuhRelay({storage:{put:async()=>{},get:async()=>0}},{},{callMs:2000,pollMs:200});const env=mkEnv(relay);
 await assert.rejects(relayRequest(env,'/n2/acctinfo',{body:{Input_0:{}}}),/RELAY_OFFLINE/);
 await relay.fetch(new Request('https://relay/poll'));/* PC가 한 번 폴링함 */
 const pc=(async()=>{const r=await (await relay.fetch(new Request('https://relay/poll'))).json();assert.equal(r.jobs.length,1);const j=r.jobs[0];
  assert.equal(j.path,'/n2/acctinfo');assert.equal(j.headers.Authorization,'Bearer t');assert.equal(JSON.parse(j.body).Input_0.x,1);
  await relay.fetch(new Request('https://relay/result',{method:'POST',body:JSON.stringify({id:j.id,status:200,cts:'c1',ctsFlag:'Y',text:'{"Output_0":[{"acct_no":"1"}]}'})}));})();
 const r=await relayRequest(env,'/n2/acctinfo',{body:{Input_0:{x:1}},headers:{Authorization:'Bearer t'}});await pc;
 assert.deepEqual([r.status,r.cts,r.ctsFlag,r.json.Output_0[0].acct_no],[200,'c1','Y','1']);
 await assert.rejects(relayRequest(env,'/krstock/order/v1/cashBuy',{}),/PATH_REJECTED/);
});

test('PC 중계: 서명·시각이 맞아야 하고, 켜져 있으면 나무 호출이 중계로 간다',async()=>{
 const relay=new NamuhRelay({storage:{put:async()=>{},get:async()=>0}},{},{callMs:2000,pollMs:100});const env=mkEnv(relay);
 const key=await relayKey(env),now=Date.now();
 const signed=async(method,path,body='',ts=String(now))=>new Request('https://w'+path,{method,body:method==='POST'?body:undefined,headers:{'x-relay-ts':ts,'x-relay-sig':await relaySign(key,ts,method,path,body)}});
 assert.equal((await handleRelay(new Request('https://w/internal/namuh-relay/poll'),env)).status,401);
 assert.equal((await handleRelay(await signed('GET','/internal/namuh-relay/poll','',String(now-600000)),env)).status,401);
 const bad=await signed('GET','/internal/namuh-relay/poll');bad.headers.set('x-relay-sig','0'.repeat(64));assert.equal((await handleRelay(bad,env)).status,401);
 assert.deepEqual(await (await handleRelay(await signed('GET','/internal/namuh-relay/poll'),env)).json(),{jobs:[]});
 /* PC 흉내: 줄을 받아 나무 대신 답함 */
 let served=0;const pc=(async()=>{for(let i=0;i<4&&served<2;i++){const r=await (await handleRelay(await signed('GET','/internal/namuh-relay/poll'),env)).json();
  for(const j of r.jobs){served++;const text=j.path==='/oauth2/token'?'{"access_token":"tk","expires_in":86400}':'{"Output_0":[]}';
   const b=JSON.stringify({id:j.id,status:200,text});await handleRelay(await signed('POST','/internal/namuh-relay/result',b),env);}}})();
 const c=createClient(env,{wait:async()=>{}});const r=await c.call('/n2/acctinfo',{});await pc;
 assert.equal(r.status,200);assert.equal(served,2,'토큰 발급과 조회 모두 PC를 거칩니다');
 const s=await (await relay.fetch(new Request('https://relay/status'))).json();assert.equal(s.online,true);
});
