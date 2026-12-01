import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCanonicalReview,readCanonicalReview,syncCanonicalReview,formatCanonicalSector} from '../worker/canonical-sector-review.mjs';
const date='2026-12-01';
const payload={schemaVersion:1,date,review:{date,summary:'표본 1개',coverageNote:'독립 KRX 교차검증 전',sources:[{title:'당일 마감 기사',url:'https://example.com/news'}],sectors:[{name:'보험',status:'NEW',leader:'미래에셋생명 +30.00%',companions:'삼성생명 +4.97%',reason:'기대감 보도',sourceIds:[0]}]}};
function mockEnv(){const store=new Map();return {DB:{prepare(sql){return {bind(...args){return {async first(){return store.has(args[0])?{payload:store.get(args[0])}:null;},async run(){store.set(args[0],args[1]);return {success:true};}};}};}}};}
test('canonical D1 sync only accepts matching dated evidence and is idempotent',async()=>{
 const env=mockEnv();
 const fetcher=async url=>{assert.match(url,/codingzoaa\.github\.io\/market-mood-desk\/sector-reviews\/2026-12-01\.json$/);return new Response(JSON.stringify(payload));};
 const first=await syncCanonicalReview(env,date,fetcher);
 assert.deepEqual((await readCanonicalReview(env,date)).review,payload.review);
 assert.equal((await syncCanonicalReview(env,date,fetcher)).storedAt,first.storedAt);
 assert.match(formatCanonicalSector(first,date),/미래에셋생명/);
 assert.throws(()=>validateCanonicalReview(payload,'2026-11-30'),/DATE_MISMATCH/);
 assert.throws(()=>validateCanonicalReview({...payload,review:{...payload.review,sectors:[{...payload.review.sectors[0],sourceIds:[8]}]}},date),/EVIDENCE_MISSING/);
 await assert.rejects(syncCanonicalReview(env,date,async()=>new Response('',{status:404})),/HTTP_404/);
 assert.deepEqual((await readCanonicalReview(env,date)).review,payload.review);
});
