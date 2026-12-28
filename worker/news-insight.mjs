// 뉴스 AI 해석: 국내(네이버 헤드라인)·미국(외신 헤드라인)을 이슈별로 묶고 국장 투자자 관점의 한두 문장 해석을 붙입니다.
// Cloudflare Workers AI(env.AI)를 씁니다. 기사 본문은 보내지 않고 제목·출처만 보냅니다.
// 시장마다 활동 시간대에 60분에 한 번, 헤드라인이 바뀌었을 때만 호출합니다 (하루 25회 안팎, 무료 한도 안).
export const INSIGHT_MODEL='@cf/meta/llama-3.3-70b-instruct-fp8-fast';
import {reserve,settle,usageOf,neurons} from './ai-budget.mjs';
import {legacyItems} from './us-live.mjs';
const KEY=m=>'news-insight:v1:'+m;
const TONES=['강세','약세','혼조','중립'];
const kstParts=now=>{const f=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));return {date:f.year+'-'+f.month+'-'+f.day,wd:f.weekday,t:+f.hour*60+ +f.minute};};
const etParts=now=>{const f=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));return {wd:f.weekday,t:+f.hour*60+ +f.minute};};
const weekday=wd=>!['Sat','Sun'].includes(wd);
/** 국내는 KST 07~20시, 미국은 ET 06~18시(평일)만 돌립니다. */
export const insightWindow=(m,now)=>{if(m==='kr'){const k=kstParts(now);return weekday(k.wd)&&k.t>=420&&k.t<1200;}const e=etParts(now);return weekday(e.wd)&&e.t>=360&&e.t<1080;};
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(16);};
const read=async(env,id)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();return r?JSON.parse(r.payload):null;};
const write=(env,id,v)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(v)).run();
/** 최근 24시간 헤드라인 최대 40건 (최신순, 같은 제목 제외). */
// 시장 의미가 작은 기사(ETF 홍보·분배금, 칼럼·사설, 포토·인사·부고, 이벤트·세미나)는 AI에 보내기 전에 거릅니다.
export const NEWS_JUNK=/(분배금|ETF[^\n]{0,20}(수익률|출시|상장|순자산|분배|돌파)|(수익률|순자산)[^\n]{0,20}ETF|\[(칼럼|사설|기고|오피니언|포토|인사|부고|게시판|운세|광고)\]|운세|이벤트|사은품|할인 ?행사|세미나|웨비나|설명회 개최|\b(sponsored|advertorial)\b)/i;
export function pickHeadlines(rows,now=new Date(),max=40){const seen=new Set(),out=[];
 for(const r of [...(rows||[])].filter(r=>r&&typeof r.headline==='string'&&Number.isFinite(Date.parse(r.published))).sort((a,b)=>Date.parse(b.published)-Date.parse(a.published))){
  const t=Date.parse(r.published);if(+now-t>24*36e5||t>+now+6e5)continue;if(NEWS_JUNK.test(r.headline))continue;const k=r.headline.replace(/\s+/g,'').toLowerCase();if(seen.has(k))continue;seen.add(k);
  out.push({headline:r.headline.slice(0,200),source:String(r.source||'').slice(0,40),link:r.link,published:new Date(t).toISOString()});if(out.length>=max)break;}
 return out;}
const SYSTEM='너는 한국 주식 투자자를 돕는 시장 뉴스 편집자다. 주어진 뉴스 제목만 근거로 삼고, 제목에 없는 사실이나 숫자를 지어내지 않는다. 투자 권유나 매수·매도 지시는 하지 않는다. 반드시 한국어로, 지정한 JSON만 출력한다.';
export function insightPrompt(m,items){
 const list=items.map((x,i)=>`${i+1}. ${x.headline} (${x.source})`).join('\n');
 return `${m==='us'?'미국 시장 관련 외신':'한국 시장 관련 국내'} 뉴스 제목 ${items.length}건이다.\n${list}\n\n`+
 '같은 사건을 다룬 기사는 표현이 달라도 반드시 한 묶음으로 묶어라(예: 같은 날 뉴욕증시 상승과 산타랠리 기대는 한 사건). 시장에 중요한 순서로 최대 6개 묶음을 만들어라. 시장 조사 보고서 광고, 보도자료, 개별 종목 투자 칼럼, 개인 재테크 상담처럼 시장에 의미가 작은 기사는 빼라. "시장 동향"처럼 막연한 묶음은 만들지 말고, 특정 사건이나 지표·기업·정책을 중심으로 묶어라. 묶을 만한 기사가 적으면 묶음 수를 줄여라.\n'+
 '각 묶음: issue=무슨 일인지 드러나는 구체적인 이슈 이름(한국어 14자 이내), sector=관련 섹터(한국어 10자 이내, 없으면 "시장 전체"), tone=강세|약세|혼조|중립 중 하나, '+
 'line=묶음의 여러 제목을 종합해 새로 쓴 핵심 사실 한 줄(어느 한 제목을 그대로 베끼지 말고, 한국어 20~45자, 주어와 결과가 드러나게, 숫자는 제목에 있는 것만, 전망·영향·"~할 수 있다" 같은 추측은 쓰지 마라), '+
 'em=line 안에서 가장 중요한 구절을 line에서 그대로 복사(16자 이내), tags=제목에 나온 기업·섹터 이름 최대 3개(제목에 있는 글자 그대로), ids=묶음에 속한 기사 번호 배열.\n'+
 '출력 형식: {"groups":[{"issue":"","sector":"","tone":"","line":"","em":"","tags":[],"ids":[1,2]}]}';}
const SCHEMA={type:'object',properties:{groups:{type:'array',items:{type:'object',properties:{issue:{type:'string'},sector:{type:'string'},tone:{type:'string',enum:TONES},line:{type:'string'},em:{type:'string'},tags:{type:'array',items:{type:'string'}},ids:{type:'array',items:{type:'integer'}}},required:['issue','sector','tone','line','em','tags','ids']}}},required:['groups']};
/** 모델 답을 검사해 묶음 목록으로 바꿉니다. 형식이 틀리면 INSIGHT_SHAPE 오류. */
export function parseInsight(raw,items){let j=raw;
 if(typeof j==='string'){const s=j.indexOf('{'),e=j.lastIndexOf('}');if(s<0||e<s)throw Error('INSIGHT_SHAPE');try{j=JSON.parse(j.slice(s,e+1));}catch{throw Error('INSIGHT_SHAPE');}}
 if(!j||!Array.isArray(j.groups))throw Error('INSIGHT_SHAPE');const used=new Set(),out=[];
 for(const g of j.groups.slice(0,8)){if(!g||typeof g.issue!=='string'||typeof (g.line??g.take)!=='string'||!Array.isArray(g.ids))continue;
  const ids=[...new Set(g.ids.map(Number))].filter(n=>Number.isInteger(n)&&n>=1&&n<=items.length&&!used.has(n));if(!ids.length)continue;
  const clean=v=>String(v||'').replace(/\s+/g,' ').trim(),wd=t=>String(t).replace(/[^가-힣A-Za-z0-9]/g,' ').split(/\s+/).filter(w=>w.length>=2);
  // AI가 묶음에 엉뚱한 기사 번호를 넣는 일이 있어, 한국어 제목 중 이슈·한 줄과 낱말이 하나도 겹치지 않는 기사는 뺍니다(영문 제목은 그대로).
  const key=new Set([...wd(g.issue),...wd(g.line??g.take),...(Array.isArray(g.tags)?g.tags.flatMap(wd):[])].map(w=>w.slice(0,2)));
  const its=ids.map(n=>items[n-1]).filter(x=>!/[가-힣]/.test(x.headline)||wd(x.headline).some(w=>key.has(w.slice(0,2))));if(!its.length)continue;
  const text=its.map(x=>x.headline).join(' ');
  const line=clean(g.line??g.take).slice(0,80),issue=clean(g.issue).slice(0,24);
  // 한 줄 검사: 한글이어야 하고, 한자·일본어(株 등)가 없고, 숫자는 제목에 있는 것만, 추측 표현 금지.
  const nums=line.match(/\d+(?:[.,]\d+)?/g)||[];
  if(!issue||line.length<8||!/[가-힣]/.test(line)||/[\u3040-\u30ff\u4e00-\u9fff]/.test(line+issue)||nums.some(n=>!text.includes(n))||/(수 있|전망이다|보인다|예상된다|압력이 형성)/.test(line))continue;
  ids.filter(n=>its.includes(items[n-1])).forEach(n=>used.add(n));
  const em=clean(g.em);const tags=[...new Set((Array.isArray(g.tags)?g.tags:[]).map(clean).filter(t=>t&&t.length<=14&&text.includes(t)))].slice(0,3);
  const srcs=new Set(its.map(x=>x.source).filter(Boolean)).size;
  const score=srcs*2+its.length+(/(정책|금리|실적|수주|계약|공시|인수|합병|허가|승인|규제|관세|수출)/.test(text)?2:0);
  out.push({issue,sector:clean(g.sector)&&!/[\u4e00-\u9fff]/.test(g.sector)?clean(g.sector).slice(0,20):'시장 전체',tone:TONES.includes(g.tone)?g.tone:'중립',line,em:em&&em.length<=20&&line.includes(em)?em:null,tags,take:line,sources:srcs,score,items:its});}
 // 같은 사건이 둘로 나뉘면 합칩니다: 섹터가 같고 제목에 나온 태그가 겹칠 때.
 const GEN=new Set(['코스피','코스닥','증시','국내 증시','주식','시장','한국','미국']);
 const same=(a,b)=>a.sector===b.sector&&a.tags.some(t=>!GEN.has(t)&&b.tags.includes(t));
 for(let i=0;i<out.length;i++)for(let j=out.length-1;j>i;j--){if(!same(out[i],out[j]))continue;const [k,o]=out[i].score>=out[j].score?[out[i],out[j]]:[out[j],out[i]];
  const its=[...k.items,...o.items.filter(x=>!k.items.includes(x))];out[i]={...k,tags:[...new Set([...k.tags,...o.tags])].slice(0,3),items:its,sources:new Set(its.map(x=>x.source).filter(Boolean)).size,score:k.score+o.score};out.splice(j,1);}
 out.sort((a,b)=>b.score-a.score);out.splice(6);
 if(!out.length)throw Error('INSIGHT_SHAPE');return out;}
async function sourceRows(env,m,now){
 if(m==='us'){const L=await legacyItems(env,now).catch(()=>[]);if(L.length)return L;const v=await read(env,'us-news:v1');return v?.items||[];}
 const v=await read(env,'market-briefing:v1:news:'+kstParts(now).date);return v?.news||[];}
/** 한 시장의 해석을 (필요하면) 새로 만듭니다. */
export async function buildInsight(env,m,now=new Date(),{force=false}={}){
 if(!env.DB||!env.AI)return null;if(!force&&!insightWindow(m,now))return null;
 const old=await read(env,KEY(m));if(!force&&old&&+now-Date.parse(old.checkedAt||old.asOf)<60*60000-30000)return null;
 const items=pickHeadlines(await sourceRows(env,m,now),now);if(items.length<5)return null;
 const sig=hash(items.map(x=>x.headline).join('|'));
 if(!force&&old&&old.sig===sig){await write(env,KEY(m),{...old,checkedAt:now.toISOString()});return null;}
 const prompt=insightPrompt(m,items),max=neurons(INSIGHT_MODEL,Math.ceil((SYSTEM.length+prompt.length)/2)+80,1400),res=await reserve(env,'news-insight',max,0,now).catch(()=>null);
 if(!res){await write(env,KEY(m),{...(old||{market:m,groups:[]}),checkedAt:now.toISOString(),error:'BUDGET'});return {status:'budget'};}
 let groups;try{const r=await env.AI.run(INSIGHT_MODEL,{messages:[{role:'system',content:SYSTEM},{role:'user',content:prompt}],max_tokens:1400,temperature:0.2,response_format:{type:'json_schema',json_schema:SCHEMA}});const u=usageOf(r);await settle(env,res,u?neurons(INSIGHT_MODEL,u.in,u.out):max,0);groups=parseInsight(r?.response??r,items);}
 catch(e){if(!/^INSIGHT_/.test(e?.message||''))await settle(env,res,0,0).catch(()=>{});await write(env,KEY(m),{...(old||{market:m,groups:[]}),checkedAt:now.toISOString(),error:/^INSIGHT_[A-Z]+$/.test(e?.message||'')?e.message:'AI_UNAVAILABLE'});return {status:'failed'};}
 const value={schemaVersion:2,market:m,model:INSIGHT_MODEL,asOf:now.toISOString(),checkedAt:now.toISOString(),sig,count:items.length,groups};
 await write(env,KEY(m),value);return {status:'ready',groups:groups.length};}
// 미국 묶음은 화면이 속보 브리핑(us-live)으로 바뀐 뒤 쓰이지 않아 만들지 않습니다. 아낀 AI 사용량은 국내 속보 브리핑(kr-live)이 씁니다.
export async function collectNewsInsight(env,now=new Date()){const out={};for(const m of ['kr'])out[m]=await buildInsight(env,m,now).catch(()=>null);return out;}
export async function readNewsInsight(env,m){if(!['kr','us'].includes(m))throw Error('MARKET');const v=await read(env,KEY(m));
 return v?{market:m,asOf:v.asOf||null,model:v.model||INSIGHT_MODEL,count:v.count||0,groups:v.groups||[],error:v.error||null}:{market:m,asOf:null,model:INSIGHT_MODEL,count:0,groups:[],error:null};}
