import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';
import {keyHash,handlePersonalNotes,purgeOldNotes} from '../worker/personal-notes.mjs';
const KEY='k'.repeat(43),reply=(body,status=200)=>({body,status});
function setup(rows={}){const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE state(id TEXT PRIMARY KEY,payload TEXT)');for(const [k,v] of Object.entries(rows))db.prepare('INSERT INTO state VALUES(?,?)').run(k,JSON.stringify(v));
 const ids=()=>db.prepare('SELECT id FROM state ORDER BY id').all().map(r=>r.id);
 return{ids,env:{DB:{prepare:q=>({bind:(...a)=>({first:async()=>db.prepare(q).get(...a)??null,run:async()=>db.prepare(q).run(...a)})})}}};}
const call=(env,method,key,body)=>handlePersonalNotes(new Request('https://x/api/pnotes',{method,headers:key?{authorization:'Bearer '+key}:{},body}),env,reply);
test('key hash is stable hex',async()=>{const h=await keyHash('a'.repeat(40));assert.match(h,/^[0-9a-f]{64}$/);assert.equal(h,await keyHash('a'.repeat(40)));});
test('예전 노트만 지우고 소유자 키와 다른 자료는 남긴다',async()=>{const s=setup({'pnote:data':{notes:[{id:'u1'}]},'pnote:owner':{hash:await keyHash(KEY)},'details:x':1});
 assert.equal((await call(s.env,'GET')).body.oldNotesStored,true);await purgeOldNotes(s.env);await purgeOldNotes(s.env);assert.deepEqual(s.ids(),['details:x','pnote:owner']);
 assert.equal((await call(s.env,'GET')).body.oldNotesStored,false);assert.equal((await call(s.env,'GET',KEY)).body.claimed,true);});
test('옛 화면이 노트를 보내도 저장하지 않는다',async()=>{const s=setup({'pnote:owner':{hash:await keyHash(KEY)}});const r=await call(s.env,'PUT',KEY,JSON.stringify({notes:[{id:'u1',d:'2026-12-30',b:['본문']}]}));
 assert.equal(r.status,200);assert.deepEqual(r.body.notes,[]);assert.deepEqual(s.ids(),['pnote:owner']);});
test('첫 키만 소유자로 등록한다',async()=>{const s=setup();assert.equal((await call(s.env,'GET',KEY)).body.claimed,false);assert.equal((await call(s.env,'PUT',KEY,'{"notes":[]}')).status,200);
 assert.equal((await call(s.env,'PUT','z'.repeat(43),'{"notes":[]}')).status,403);assert.equal((await call(s.env,'GET',KEY)).body.claimed,true);});
test('노트 텔레그램 발송과 추적 작업이 남아 있지 않다',()=>{for(const f of ['index.mjs','personal-notes.mjs','wrangler.jsonc'])assert.doesNotMatch(readFileSync(new URL('../worker/'+f,import.meta.url),'utf8'),/PNOTE_TELEGRAM|sendPnoteDigest|runPersonalNotes/);});
