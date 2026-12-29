import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {dueBrief,runCloseBriefs,krCaption,usCaption} from '../worker/close-briefs.mjs';

const D='2026-12-29',asOf=D+'T07:10:00.000Z',idx={KOSPI:{value:5238.44,changePct:1.93,asOf},KOSDAQ:{value:761.8,changePct:3.27,asOf}};
const details={date:D,indices:idx,flows:{segments:{KOSPI:{foreign:-4039,institution:-654,individual:5212},KOSDAQ:{foreign:2053,institution:486,individual:-2282}}}};
const us={etfClose:{date:'2026-12-28',final:true,end:'2026-12-28T21:00:00.000Z'},usClose:{date:'2026-12-28',rows:[{id:'^GSPC',value:7418.97,prev:7430.93}]},highs:{date:'2026-12-28'}};
function setup(rows={},{capture,telegram=()=>Response.json({ok:true,result:[]})}={}){
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE state(id TEXT PRIMARY KEY,payload TEXT)');for(const [k,v] of Object.entries(rows))db.prepare('INSERT INTO state VALUES(?,?)').run(k,JSON.stringify(v));
 const shots=[],sent=[],env={CLOSE_BRIEFS_PAUSED:'0',TELEGRAM_BOT_TOKEN:'t',TELEGRAM_CHAT_ID:'c',
  DB:{prepare:q=>({bind:(...a)=>({first:async()=>db.prepare(q).get(...a)||null,run:async()=>db.prepare(q).run(...a)})})},
  BROWSER:{quickAction:async(_,o)=>{shots.push(o);return capture?capture(shots.length):new Response(new Uint8Array(6000),{headers:{'content-type':'image/png'}});}}};
 const opt={sleep:async()=>{},quotes:async()=>us,fetcher:async(url,init)=>{sent.push({method:url.split('/').at(-1),body:init.body});return telegram();}};
 return {env,opt,shots,sent};
}
const kr={['details:'+D]:details,'stock-stats:last':{date:D}},at=t=>new Date(`${D}T${t}:00+09:00`);

test('국내 브리핑은 신고가 집계가 끝나야 보내고, 18:30부터는 기다리지 않는다',async()=>{
 const wait=setup({['details:'+D]:details,'stock-stats:last':{date:'2026-12-28'}});
 assert.equal(await dueBrief(wait.env,at('17:30')),null);assert.equal((await dueBrief(wait.env,at('18:30'))).kind,'kr');
 const ok=setup(kr);assert.equal(await dueBrief(ok.env,at('16:55')),null);assert.equal((await dueBrief(ok.env,at('17:30'))).date,D);
 const live=setup({...kr,['details:'+D]:{...details,indices:{...idx,KOSPI:{...idx.KOSPI,asOf:D+'T05:00:00Z'}}}});assert.equal(await dueBrief(live.env,at('18:30')),null);
 const off=setup({'details:2026-12-25':details});assert.equal(await dueBrief(off.env,new Date('2026-12-25T18:30:00+09:00')),null);
});
test('미국 브리핑은 07시부터 확정된 최근 마감만 보낸다',async()=>{
 const {env,opt}=setup();assert.equal(await dueBrief(env,at('06:55'),opt),null);assert.equal((await dueBrief(env,at('07:00'),opt)).date,'2026-12-28');
 const noHigh={quotes:async()=>({...us,highs:null})};assert.equal(await dueBrief(env,at('07:55'),noHigh),null);assert.ok(await dueBrief(env,at('08:00'),noHigh));
 assert.equal(await dueBrief(env,new Date('2026-12-31T08:00:00+09:00'),opt),null);
});
test('카드 5장을 앨범 하나로 한 번만 보낸다',async()=>{
 const {env,opt,shots,sent}=setup(kr),r=await runCloseBriefs(env,at('17:30'),opt);
 assert.equal(r.status,'sent');assert.equal(shots.length,5);assert.match(shots[4].selector,/nth-child\(5\)/);assert.match(shots[0].url,/brief=kr&d=2026-12-29$/);
 assert.equal(sent.length,1);assert.equal(sent[0].method,'sendMediaGroup');const m=JSON.parse(sent[0].body.get('media'));
 assert.equal(m.length,5);assert.match(m[0].caption,/코스피 5,238\.44 \(\+1\.93%\)/);assert.equal(m[1].caption,undefined);assert.equal(sent[0].body.get('c5').size,6000);
 assert.equal((await runCloseBriefs(env,at('17:35'),opt)).status,'already');assert.equal(sent.length,1);
});
test('미국 카드는 8장이다',async()=>{const {env,opt,shots}=setup();assert.equal((await runCloseBriefs(env,at('07:00'),opt)).status,'sent');assert.equal(shots.length,8);});
test('그림을 세 번 못 만들면 요약 글로 대신 보낸다',async()=>{
 const {env,opt,sent}=setup(kr,{capture:()=>new Response('{}',{status:422})});
 assert.equal((await runCloseBriefs(env,at('17:30'),opt)).status,'retry');assert.equal((await runCloseBriefs(env,at('17:35'),opt)).status,'already');
 assert.equal((await runCloseBriefs(env,at('17:40'),opt)).status,'retry');assert.equal(sent.length,0);
 const r=await runCloseBriefs(env,at('17:50'),opt);assert.deepEqual([r.status,r.mode],['sent','text']);assert.equal(sent[0].method,'sendMessage');
 assert.equal((await runCloseBriefs(env,at('18:00'),opt)).status,'already');
});
test('텔레그램 응답을 못 받으면 두 번 보내지 않는다',async()=>{
 const {env,opt,sent}=setup(kr,{telegram:()=>{throw Error('timeout');}});
 assert.equal((await runCloseBriefs(env,at('17:30'),opt)).status,'unknown');assert.equal((await runCloseBriefs(env,at('18:00'),opt)).status,'already');assert.equal(sent.length,1);
});
test('일시중지 값이 0이 아니면 아무것도 하지 않는다',async()=>{const {env,opt,sent}=setup(kr);env.CLOSE_BRIEFS_PAUSED='1';assert.equal((await runCloseBriefs(env,at('17:30'),opt)).status,'off');assert.equal(sent.length,0);});
test('설명 글은 앨범 설명 길이 안이다',()=>{assert.ok(krCaption(D,details).length<1024);assert.match(usCaption('2026-12-28',us.usClose),/S&P 500 7,418\.97 \(-0\.16%\)/);assert.equal(usCaption('2026-12-28',null),'📊 미국 증시 마감 브리핑 · 뉴욕 12/28(월)');for(const t of [krCaption(D,details),usCaption('2026-12-28',us.usClose)])assert.doesNotMatch(t,/https?:|github\.io/);});
test('예외로 정한 날짜만 밤에도 국내 브리핑을 한 번 보낸다',async()=>{
 const {env,opt,sent}=setup(kr);assert.equal(await dueBrief(env,at('23:05')),null);env.CLOSE_BRIEF_ONCE='2026-12-28';assert.equal(await dueBrief(env,at('23:05')),null);
 env.CLOSE_BRIEF_ONCE=D;assert.equal((await runCloseBriefs(env,at('23:05'),opt)).status,'sent');assert.equal((await runCloseBriefs(env,at('23:10'),opt)).status,'already');assert.equal(sent.length,1);
});
