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
export function pickHeadlines(rows,now=new Date(),max=40){const seen=new Set(),out=[];
 for(const r of [...(rows||[])].filter(r=>r&&typeof r.headline==='string'&&Number.isFinite(Date.parse(r.published))).sort((a,b)=>Date.parse(b.published)-Date.parse(a.published))){
  const t=Date.parse(r.published);if(+now-t>24*36e5||t>+now+6e5)continue;const k=r.headline.replace(/\s+/g,'').toLowerCase();if(seen.has(k))continue;seen.add(k);
  out.push({headline:r.headline.slice(0,200),source:String(r.source||'').slice(0,40),link:r.link,published:new Date(t).toISOString()});if(out.length>=max)break;}
 return out;}
const SYSTEM='너는 한국 주식 투자자를 돕는 시장 뉴스 편집자다. 주어진 뉴스 제목만 근거로 삼고, 제목에 없는 사실이나 숫자를 지어내지 않는다. 투자 권유나 매수·매도 지시는 하지 않는다. 반드시 한국어로, 지정한 JSON만 출력한다.';
export function insightPrompt(m,items){
 const list=items.map((x,i)=>`${i+1}. ${x.headline} (${x.source})`).join('\n');
 return `${m==='us'?'미국 시장 관련 외신':'한국 시장 관련 국내'} 뉴스 제목 ${items.length}건이다.\n${list}\n\n`+
 '같은 섹터나 같은 이슈끼리 묶어 시장에 중요한 순서로 최대 6개 묶음을 만들어라. 시장 조사 보고서 광고, 보도자료, 개별 종목 투자 칼럼, 개인 재테크 상담처럼 시장에 의미가 작은 기사는 빼라. "시장 동향"처럼 막연한 묶음은 만들지 말고, 특정 사건이나 지표·기업·정책을 중심으로 묶어라. 묶을 만한 기사가 적으면 묶음 수를 줄여라.\n'+
 '각 묶음: issue=무슨 일인지 드러나는 구체적인 이슈 이름(한국어 14자 이내, 예: "마이크론 실적 쇼크", "연준 금리 동결"), sector=관련 섹터(한국어 10자 이내, 없으면 "시장 전체"), tone=강세|약세|혼조|중립 중 하나, '+
 `take=두 문장. 첫 문장은 제목들이 말하는 사실을 요약하고, 둘째 문장은 ${m==='us'?'이것이 미국 증시와 한국 증시의 관련 섹터(예: 반도체, 2차전지, 자동차)에 어떤 의미인지':'이것이 한국 증시와 관련 섹터에 어떤 의미인지'} 구체적인 방향(유리/불리, 오를/내릴 압력)으로 설명하라. "영향을 줄 수 있다" 같은 막연한 표현은 쓰지 마라(합쳐서 60~120자), ids=묶음에 속한 기사 번호 배열.\n`+
 '출력 형식: {"groups":[{"issue":"","sector":"","tone":"","take":"","ids":[1,2]}]}';}
const SCHEMA={type:'object',properties:{groups:{type:'array',items:{type:'object',properties:{issue:{type:'string'},sector:{type:'string'},tone:{type:'string',enum:TONES},take:{type:'string'},ids:{type:'array',items:{type:'integer'}}},required:['issue','sector','tone','take','ids']}}},required:['groups']};
/** 모델 답을 검사해 묶음 목록으로 바꿉니다. 형식이 틀리면 INSIGHT_SHAPE 오류. */
export function parseInsight(raw,items){let j=raw;
 if(typeof j==='string'){const s=j.indexOf('{'),e=j.lastIndexOf('}');if(s<0||e<s)throw Error('INSIGHT_SHAPE');try{j=JSON.parse(j.slice(s,e+1));}catch{throw Error('INSIGHT_SHAPE');}}
 if(!j||!Array.isArray(j.groups))throw Error('INSIGHT_SHAPE');const used=new Set(),out=[];
 for(const g of j.groups.slice(0,8)){if(!g||typeof g.issue!=='string'||typeof g.take!=='string'||!Array.isArray(g.ids))continue;
  const ids=[...new Set(g.ids.map(Number))].filter(n=>Number.isInteger(n)&&n>=1&&n<=items.length&&!used.has(n));if(!ids.length)continue;ids.forEach(n=>used.add(n));
  const take=g.take.replace(/\s+/g,' ').trim().slice(0,200),issue=g.issue.replace(/\s+/g,' ').trim().slice(0,24);if(!take||!issue)continue;
  out.push({issue,sector:typeof g.sector==='string'&&g.sector.trim()?g.sector.trim().slice(0,20):'시장 전체',tone:TONES.includes(g.tone)?g.tone:'중립',take,items:ids.map(n=>items[n-1])});
  if(out.length>=6)break;}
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
 const value={schemaVersion:1,market:m,model:INSIGHT_MODEL,asOf:now.toISOString(),checkedAt:now.toISOString(),sig,count:items.length,groups};
 await write(env,KEY(m),value);return {status:'ready',groups:groups.length};}
export async function collectNewsInsight(env,now=new Date()){const out={};for(const m of ['kr','us'])out[m]=await buildInsight(env,m,now).catch(()=>null);return out;}
export async function readNewsInsight(env,m){if(!['kr','us'].includes(m))throw Error('MARKET');const v=await read(env,KEY(m));
 return v?{market:m,asOf:v.asOf||null,model:v.model||INSIGHT_MODEL,count:v.count||0,groups:v.groups||[],error:v.error||null}:{market:m,asOf:null,model:INSIGHT_MODEL,count:0,groups:[],error:null};}
