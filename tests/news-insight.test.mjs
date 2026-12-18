import test from 'node:test';import {memD1} from './helpers/d1.mjs';import assert from 'node:assert/strict';
import {pickHeadlines,parseInsight,insightWindow,buildInsight,readNewsInsight,insightPrompt} from '../worker/news-insight.mjs';
const now=new Date('2026-12-18T15:00:00Z');// ET 10:00 Fri, KST 00:00 Sat
const rows=Array.from({length:8},(_,i)=>({headline:'Headline number '+i+' about stocks',source:'Reuters',link:'https://a/'+i,published:new Date(+now-i*6e5).toISOString()}));
test('pickHeadlines keeps recent unique items',()=>{const r=pickHeadlines([...rows,{...rows[0]},{headline:'old',published:'2026-12-10T00:00:00Z'}],now);assert.equal(r.length,8);});
test('parseInsight validates ids, tone and text',()=>{const it=pickHeadlines(rows,now);
 const g=parseInsight('```json {"groups":[{"issue":"연준","sector":"시장 전체","tone":"강세","take":"금리 인하 기대.","ids":[1,2,99]},{"issue":"중복","sector":"","tone":"x","take":"t","ids":[2]},{"issue":"반도체","sector":"반도체","tone":"이상","take":"AI 수요.","ids":[3]}]} ```',it);
 assert.equal(g.length,2);assert.deepEqual(g[0].items.map(x=>x.link),['https://a/0','https://a/1']);assert.equal(g[1].tone,'중립');
 assert.throws(()=>parseInsight('nope',it),/INSIGHT_SHAPE/);});
test('windows',()=>{assert.equal(insightWindow('us',now),true);assert.equal(insightWindow('kr',now),false);});
test('prompt lists headlines',()=>assert.match(insightPrompt('us',pickHeadlines(rows,now)),/1\. Headline number 0/));
test('build calls AI once per hour and only when headlines change',async()=>{const DB=memD1();await DB.prepare('INSERT INTO state VALUES(?,?)').bind('us-news:v1',JSON.stringify({items:rows})).run();let calls=0;
 const env={DB,AI:{run:async(model,inp)=>{calls++;assert.match(inp.messages[1].content,/Headline number/);return {response:{groups:[{issue:'증시',sector:'시장 전체',tone:'강세',take:'위험 선호.',ids:[1,2,3]}]},usage:{prompt_tokens:900,completion_tokens:200}};}}};
 assert.equal((await buildInsight(env,'us',now)).status,'ready');assert.equal(await buildInsight(env,'us',new Date(+now+30*6e4)),null);
 assert.equal(await buildInsight(env,'us',new Date(+now+61*6e4)),null);assert.equal(calls,1);
 const v=await readNewsInsight(env,'us');assert.equal(v.groups[0].items.length,3);assert.equal(v.groups[0].take,'위험 선호.');});
