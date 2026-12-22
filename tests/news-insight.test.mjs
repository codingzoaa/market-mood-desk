import test from 'node:test';import {memD1} from './helpers/d1.mjs';import assert from 'node:assert/strict';
import {pickHeadlines,parseInsight,insightWindow,buildInsight,readNewsInsight,insightPrompt} from '../worker/news-insight.mjs';
const now=new Date('2026-12-18T15:00:00Z');// ET 10:00 Fri, KST 00:00 Sat
const rows=Array.from({length:8},(_,i)=>({headline:'Headline number '+i+' about stocks',source:'Reuters',link:'https://a/'+i,published:new Date(+now-i*6e5).toISOString()}));
test('pickHeadlines keeps recent unique items',()=>{const r=pickHeadlines([...rows,{...rows[0]},{headline:'old',published:'2026-12-10T00:00:00Z'}],now);assert.equal(r.length,8);});
test('parseInsight validates ids, tone and text',()=>{const it=pickHeadlines(rows,now);
 const g=parseInsight('```json {"groups":[{"issue":"연준","sector":"시장 전체","tone":"강세","take":"연준이 금리 인하 기대를 키움","ids":[1,2,99]},{"issue":"중복","sector":"","tone":"x","take":"t","ids":[2]},{"issue":"반도체","sector":"반도체","tone":"이상","take":"AI 반도체 수요가 계속 늘어남","ids":[3]}]} ```',it);
 assert.equal(g.length,2);assert.deepEqual(g[0].items.map(x=>x.link),['https://a/0','https://a/1']);assert.equal(g[1].tone,'중립');
 assert.throws(()=>parseInsight('nope',it),/INSIGHT_SHAPE/);});
test('windows',()=>{assert.equal(insightWindow('us',now),true);assert.equal(insightWindow('kr',now),false);});
test('prompt lists headlines',()=>assert.match(insightPrompt('us',pickHeadlines(rows,now)),/1\. Headline number 0/));
test('build calls AI once per hour and only when headlines change',async()=>{const DB=memD1();await DB.prepare('INSERT INTO state VALUES(?,?)').bind('us-news:v1',JSON.stringify({items:rows})).run();let calls=0;
 const env={DB,AI:{run:async(model,inp)=>{calls++;assert.match(inp.messages[1].content,/Headline number/);return {response:{groups:[{issue:'증시',sector:'시장 전체',tone:'강세',take:'투자자들의 위험 선호가 커짐',ids:[1,2,3]}]},usage:{prompt_tokens:900,completion_tokens:200}};}}};
 assert.equal((await buildInsight(env,'us',now)).status,'ready');assert.equal(await buildInsight(env,'us',new Date(+now+30*6e4)),null);
 assert.equal(await buildInsight(env,'us',new Date(+now+61*6e4)),null);assert.equal(calls,1);
 const v=await readNewsInsight(env,'us');assert.equal(v.groups[0].items.length,3);assert.equal(v.groups[0].take,'투자자들의 위험 선호가 커짐');});

test('kr one-line card: drops guesses, foreign characters and invented numbers; ranks by outlets; filters ETF promos',()=>{
 const it=[{headline:'삼성전자, 4분기 영업이익 10조 돌파',source:'연합뉴스'},{headline:'삼성전자 실적 서프라이즈…영업익 10조',source:'한국경제'},{headline:'반도체株 강세 이어져',source:'뉴시스'},{headline:'KODEX ETF 분배금 하루 당겨 받는다',source:'파이낸셜뉴스'},{headline:'정부, 전력망 특별법 시행령 의결',source:'매일경제'}];
 const g=parseInsight({groups:[
  {issue:'반도체 강세',sector:'반도체',tone:'강세',line:'반도체株가 강세를 이어감',em:'강세',tags:['반도체'],ids:[3]},
  {issue:'전력망 특별법',sector:'전력기기',tone:'강세',line:'정부가 전력망 특별법 시행령을 의결',em:'시행령을 의결',tags:['전력망','없는회사'],ids:[5]},
  {issue:'삼성전자 실적',sector:'반도체',tone:'강세',line:'삼성전자 4분기 영업이익이 10조를 넘음',em:'영업이익이 10조',tags:['삼성전자'],ids:[1,2]},
  {issue:'추측',sector:'시장 전체',tone:'중립',line:'관련주가 오를 압력이 형성될 수 있음',em:'',tags:[],ids:[4]},
  {issue:'숫자',sector:'시장 전체',tone:'중립',line:'코스피가 3% 넘게 오른 것으로 집계됨',em:'',tags:[],ids:[4]}]},it);
 assert.deepEqual(g.map(x=>x.issue),['삼성전자 실적','전력망 특별법']);
 assert.equal(g[0].em,'영업이익이 10조');assert.deepEqual(g[0].tags,['삼성전자']);assert.equal(g[0].sources,2);assert.deepEqual(g[1].tags,['전력망']);
});
test('pickHeadlines drops ETF promos and columns before the AI sees them',async()=>{const {NEWS_JUNK}=await import('../worker/news-insight.mjs');
 for(const t of ['KODEX ETF 분배금 하루 당겨 받는다','수익률 마이너스 사태 속 살아남은 ETF','[칼럼] 금리의 시간','[포토] 개장 시황'])assert.ok(NEWS_JUNK.test(t),t);
 for(const t of ['삼성전자 4분기 영업이익 10조','뉴욕증시, 기술주 강세에 나흘 연속 상승'])assert.equal(NEWS_JUNK.test(t),false,t);});
test('kr cards: two groups about the same event are merged into one',()=>{
 const it=[{headline:'뉴욕증시, 기술주 강세에 나흘 연속 상승',source:'연합뉴스'},{headline:'뉴욕증시 기술주 강세 나흘째 상승 마감',source:'한국경제'},{headline:'산타랠리 기대 키우나…기술주 반등에 나흘째 상승',source:'뉴스핌'},{headline:'데스틴파워 상장 첫날 183% 급등',source:'매일경제'}];
 const g=parseInsight({groups:[
  {issue:'뉴욕증시 상승',sector:'시장 전체',tone:'강세',line:'뉴욕증시가 기술주 강세로 나흘 연속 올랐음',em:'나흘 연속',tags:['뉴욕증시','기술주'],ids:[1,2]},
  {issue:'산타랠리',sector:'시장 전체',tone:'강세',line:'기술주 반등에 산타랠리 기대가 커짐',em:'산타랠리',tags:['산타랠리','기술주'],ids:[3]},
  {issue:'데스틴파워 상장',sector:'코스닥',tone:'강세',line:'데스틴파워가 상장 첫날 183% 급등함',em:'183% 급등',tags:['데스틴파워'],ids:[4]}]},it);
 assert.deepEqual(g.map(x=>x.issue),['뉴욕증시 상승','데스틴파워 상장']);assert.equal(g[0].items.length,3);assert.equal(g[0].sources,3);assert.deepEqual(g[0].tags,['뉴욕증시','기술주','산타랠리']);});
test('kr cards: a headline that has nothing to do with the issue is dropped from the group',()=>{
 const it=[{headline:'[특징주] 데스틴파워, 코스닥 상장 첫날 공모가 대비 170% 급등',source:'A'},{headline:'동화약품, 실적 개선 발판 삼아 기업가치 제고 나선다',source:'B'},{headline:'데스틴파워 코스닥 입성 첫날 160%대 급등',source:'C'}];
 const g=parseInsight({groups:[{issue:'데스틴파워 상장',sector:'코스닥',tone:'강세',line:'데스틴파워가 코스닥 상장 첫날 170% 급등',em:'170% 급등',tags:['데스틴파워'],ids:[1,2,3]}]},it);
 assert.deepEqual(g[0].items.map(x=>x.source),['A','C']);});
