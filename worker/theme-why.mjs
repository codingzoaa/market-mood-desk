// 테마 강세 이유 AI 해석: 거래대금 상위 테마마다 관련 종목 뉴스 제목 여러 건을 모아 "왜 강한지"를 한 문장으로 풀어 씁니다.
// 입력은 서버에 이미 쌓인 theme-flow(5분 기록)와 LS증권 종목뉴스뿐이고, 기사 본문은 보내지 않습니다.
// 장중(평일 KST 08:30~16:00) 20분에 한 번, 뉴스가 바뀐 테마만 한 번의 호출로 묶어 보냅니다. 무료 한도(ai-budget)를 넘으면 멈춥니다.
import {reserve,settle,usageOf,neurons} from './ai-budget.mjs';
import {readThemeFlow} from './theme-flow.mjs';
import {recentListings} from './market-briefing.mjs';
import {featured} from './catalysts.mjs';
export const WHY_MODEL='@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const KEY=d=>'theme-why:v4:'+d,OLD_KEY=d=>'theme-why:v2:'+d,EVERY=20*60000,MAX_THEMES=12,MAX_AI=12;
const FUND=/^(KODEX|TIGER|KBSTAR|RISE|ACE|SOL|HANARO|KOSEF|ARIRANG|PLUS|KIWOOM|1Q|TIME|WON|BNK|KoAct|TRUSTON|UNICORN|FOCUS|마이티|에셋플러스|히어로즈|파워|TREX|VITA|KTOP|SMART|N2|QV|TRUE)\s|ETN|ETF|레버리지|인버스|선물/;
const PRICE_LIST=/[+-]\d+(\.\d+)?%.*[,·]/,NOISE=/상위|하위|가격제한폭|순매수,도|순위|특징주 모음|체결(?:강도|량|가)|주식선물|괴리율|신용잔고|(?:외국인|외인|기관|개인)\S{0,6}\s?(?:순매수|순매도|매수세|매도세)|거래량 급증|\(\d{6}\)\s?\S*\s?(?:상승세|하락세|급등세|급락세|강세|약세)|\d+거래일 연속 (?:상승|하락)|수급포착|신고가 경신|상한가 진입|인기검색|봉사|기부|나눔|나눴|후원|성금|사회 ?공헌|장학|김장|연탄/;
export const CJK=/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff66-\uff9f]/;
// 주가가 오른 까닭으로 보기 어려운 공시: 담보제공, 계약 해제·해지, 사채 만기 전 취득, 조회공시 등
const NOT_REASON=/담보 ?제공|계약 ?(?:의 )?(?:해제|해지|취소)|만기 ?전 ?(?:사채 ?)?취득|조회공시|설 부인|불성실공시|횡령|배임|장내 ?매[도수]|온정|자원봉사/;
const wordsOf=n=>String(n).split(/[·\/ ]/).filter(k=>k.length>=2);
/** '희토류주 급등'처럼 다른 테마의 강세를 적은 제목인지 가려냅니다. names는 알려진 테마 이름 전체입니다. */
export function offTheme(name,names){const mine=wordsOf(name),own=new Set(mine),other=new Set();for(const n of names){const w=wordsOf(n);if(w.some(k=>mine.includes(k)))w.forEach(k=>own.add(k));}
 for(const n of names)for(const k of wordsOf(n))if(!own.has(k))other.add(k);if(!other.size)return ()=>false;
 const re=new RegExp('(?:'+[...other].map(k=>k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+') ?(?:관련 ?주|테마주|株|부각|주(?![가-힣A-Za-z0-9]))'),keep=[...own];
 return h=>re.test(h)&&!keep.some(k=>h.includes(k));}
const kstParts=now=>{const f=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));return {date:f.year+'-'+f.month+'-'+f.day,wd:f.weekday,t:+f.hour*60+ +f.minute};};
export const whyWindow=now=>{const k=kstParts(now);return !['Sat','Sun'].includes(k.wd)&&k.t>=510&&k.t<960;};
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(16);};
const read=async(env,id)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();return r?JSON.parse(r.payload):null;};
const write=(env,id,v)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(v)).run();
const nums=s=>(String(s).match(/\d+(?:[.,]\d+)?/g)||[]).map(n=>n.replace(/,/g,''));
const nameIn=(h,n)=>{if(!n||n.length<2)return false;let i=h.indexOf(n);while(i>=0){const a=h[i-1]||' ',c=h[i+n.length]||' ';if(!/[가-힣A-Za-z0-9]/.test(a)&&(!/[가-힣A-Za-z0-9]/.test(c)||/[은는이가의을를도와과에로만]/.test(c)))return true;i=h.indexOf(n,i+1);}return false;};
const CLASS_KEY='pulse-class:v1',CLASS_EVERY=60*60000;
/** 마킨뷰 화면이 쓰는 종목 분류(테마맵 기준). 한 시간마다 새로 받고, 못 받으면 지난번 것을 씁니다. 주소가 설정되지 않았으면 서버 분류를 그대로 씁니다. */
export async function pulseClasses(env,now=new Date(),get=fetch){
 if(!env.PULSE_CLASS_URL)return {};const old=await read(env,CLASS_KEY).catch(()=>null);if(old&&+now-Date.parse(old.at)<CLASS_EVERY)return old.map;
 try{const r=await get(env.PULSE_CLASS_URL,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('PULSE_CLASS');const j=await r.json(),etc=new Set(j.etc||[]),map={};
  for(const [s,v] of Object.entries(j.map||{}))if(/^\d[0-9A-Z]{5}$/.test(s)&&typeof v?.[0]==='string'&&v[0].length<=20&&!etc.has(v[0]))map[s]=v[0];
  if(Object.keys(map).length<1500)throw Error('PULSE_CLASS');await write(env,CLASS_KEY,{at:now.toISOString(),map});return map;}catch{return old?.map||{};}}
/** 최신 5분 기록에서 오르는 테마(섹터) 상위 12개: 대금 순. */
export function pickThemes(flow,fresh=new Set(),cls={}){const f=flow?.frames?.at(-1),S=flow?.stocks||{};if(!f)return [];const T=new Map();
 for(const [s,px,ch100,amt] of f.r||[]){const m=S[s];if(!m||FUND.test(m[0])||fresh.has(m[0]))continue;const th=cls[s]||m[2];if(!th||th==='기타')continue;
  const t=T.get(th)||{n:th,amt:0,w:0,st:[]};t.amt+=amt;t.w+=ch100/100*amt;t.st.push({s,n:m[0],ch:ch100/100,amt});T.set(th,t);}
 return [...T.values()].map(t=>({n:t.n,amt:t.amt,ch:t.amt?t.w/t.amt:0,st:t.st.sort((a,b)=>b.amt-a.amt).slice(0,6)})).filter(t=>t.ch>0).sort((a,b)=>b.amt-a.amt).slice(0,MAX_THEMES);}
/** 오른 이유를 적은 특징주·관련주 기사가 먼저, 그다음 테마 종목 이름이 제목에 따로 들어간 뉴스, 없으면 종목코드가 걸리고 테마 이름이 들어간 뉴스. 최신 6건. */
export function themeNews(t,items,names=[]){const off=offTheme(t.n,names),up=t.st.filter(x=>x.ch>0),st=up.length?up:t.st,sy=new Set(st.map(x=>x.s)),kw=String(t.n).split(/[·\/ ]/).filter(k=>k.length>=2),seen=new Set(),out=[];
 const sc=x=>{const h=x?.headline;if(!h||PRICE_LIST.test(h)||NOISE.test(h)||NOT_REASON.test(h)||off(h))return 0;const hit=(x.symbols||[]).filter(c=>c!=='000000'),me=hit.some(c=>sy.has(c));if(featured(h)&&(st.some(s=>nameIn(h,s.n))||me&&hit.length<=6&&kw.some(k=>h.includes(k))))return 3;if(st.some(s=>nameIn(h,s.n)))return 2;return me&&kw.some(k=>h.includes(k))?1:0;};
 for(const [k,x] of (items||[]).map(x=>[sc(x),x]).filter(a=>a[0]).sort((a,b)=>b[0]-a[0]||String(b[1].published).localeCompare(String(a[1].published)))){
  const key=x.headline.replace(/\s+/g,'').slice(0,18);if(seen.has(key))continue;seen.add(key);out.push({h:x.headline.slice(0,160),p:String(x.published||''),id:String(x.id||''),src:String(x.source||'')});if(out.length>=6)break;}
 return out;}
const SYSTEM='너는 한국 주식 시장 해설가다. 주어진 뉴스 제목만 근거로 테마가 왜 강한지 한국어로 설명한다. 제목에 없는 사실, 숫자, 회사를 지어내지 않는다. 투자 권유나 매수·매도 지시는 하지 않는다. 한자나 일본어를 쓰지 않는다. 지정한 JSON만 출력한다.';
// 기사 제목의 한자 줄임말을 한글로 풉니다. 모델이 한자를 그대로 옮기면 답 검사에서 버려져 이유가 비기 때문입니다.
const HANJA={美:'미국 ',中:'중국 ',日:'일본 ',韓:'한국 ',北:'북한 ',英:'영국 ',獨:'독일 ',佛:'프랑스 ',亞:'아시아 ',株:'주',證:'증권',車:'차',與:'여당 ',野:'야당 ',靑:'청와대 ',新:'신',反:'반',對:'대',前:'전 ',故:'고 ',銀:'은행',藥:'약',社:'사'};
export const plain=h=>String(h).replace(/[\u4e00-\u9fff]/g,c=>HANJA[c]??'').replace(/\s+(?=[·,.…'’”"\]])/g,'').replace(/\s+/g,' ').trim();
export function whyPrompt(list){return '오늘 국내 증시에서 오르는 테마와 관련 종목 뉴스 제목이다.\n\n'+list.map((t,i)=>`[${i+1}] ${t.n} (대표 종목: ${t.st.slice(0,3).map(x=>x.n).join(', ')})\n${t.news.map((x,j)=>`- (${j+1}) `+plain(x.h)).join('\n')}`).join('\n\n')+
 '\n\n테마마다 why를 써라: 제목 여러 개를 종합해 이 테마가 오늘 강한 이유를 한 문장(25~60자)으로. 뉴스 제목을 그대로 옮기지 말고, 제목들에 나온 원인과 흐름을 "무엇 때문에 어떤 종목군이 오르는지" 형태로 해석하라. 제목에 나오지 않은 사건은 쓰지 마라. 제목끼리 관계가 없으면 가장 많이 반복되는 이슈를 고르라. 외국인·기관 순매수 같은 수급만으로는 이유가 되지 않는다. 봉사·기부 소식도 이유가 되지 않는다. [특징주]나 관련주 기사에 적힌 이유가 있으면 그것을 먼저 써라. 제목 가운데 하나라도 구체적인 사건(계약, 수주, 정책, 규제, 실적, 허가, 인증, 상장 등)이 있으면 그 사건으로 쓰고, 하나도 없을 때만 why를 빈 문자열로 둬라. ids에는 why의 근거가 된 제목 번호를 1~3개 적어라.\n출력 형식: {"themes":[{"i":1,"why":"","ids":[1]}]}';}
const SCHEMA={type:'object',properties:{themes:{type:'array',items:{type:'object',properties:{i:{type:'integer'},why:{type:'string'},ids:{type:'array',items:{type:'integer'}}},required:['i','why','ids']}}},required:['themes']};
/** 모델 답 검사: 한국어 문장, 한자·일본어 없음, 숫자는 제목에 있는 것만. */
const NOT_WHY=/봉사|기부|나눔|사회 ?공헌|후원|(?:외국인|기관|외인|개인|의|동반) ?수급/;
const FLOW_ONLY=/^[^,]*(?:외국인|기관|외인)[^,]*(?:순매수|매수세)[^,]*$/;
const words=s=>String(s).replace(/[^가-힣A-Za-z0-9]+/g,' ').split(' ').filter(x=>x.length>=2).map(x=>x.slice(0,2));
/** 이유 문장과 제목이 두 글자 이상 낱말(앞 두 글자 기준)을 하나 이상 함께 쓰는지 */
export const overlap=(w,h)=>{const a=new Set(words(h));return words(w).some(x=>a.has(x));};
export function parseWhy(raw,list){let j=raw;if(typeof j==='string'){const s=j.indexOf('{'),e=j.lastIndexOf('}');if(s<0||e<s)throw Error('WHY_SHAPE');try{j=JSON.parse(j.slice(s,e+1));}catch{throw Error('WHY_SHAPE');}}
 if(!j||!Array.isArray(j.themes))throw Error('WHY_SHAPE');const out=new Map();
 for(const r of j.themes){const i=Number(r?.i);if(!Number.isInteger(i)||i<1||i>list.length||out.has(i))continue;const w=plain(r.why||'').replace(/\s+/g,' ').replace(/^["“]|["”]$/g,'').trim();
  if(!w){out.set(i,null);continue;}const src=new Set(nums(list[i-1].news.map(x=>x.h).join(' ')));
  if(w.length<8||w.length>90||!/[가-힣]/.test(w)||CJK.test(w)||/[<>]/.test(w)||!nums(w).every(n=>src.has(n))||list[i-1].news.some(x=>x.h.includes(w))||FLOW_ONLY.test(w)||NOT_WHY.test(w))continue;
  const N=list[i-1].news,ids=[...new Set((Array.isArray(r.ids)?r.ids:[]).map(Number).filter(k=>Number.isInteger(k)&&k>=1&&k<=N.length))].slice(0,3);
  // 근거 번호가 없거나 틀리면, 이유 문장과 낱말이 겹치는 제목을 근거로 씁니다. 하나도 겹치지 않으면 버립니다.
  const sup=(ids.length?ids:N.map((_,k)=>k+1)).filter(k=>overlap(w,plain(N[k-1].h)));if(!sup.length)continue;out.set(i,{why:w,ids:sup.slice(0,3)});}
 return out;}
/** 장중 20분마다: 뉴스가 바뀐 테마만 다시 해석합니다. */
export async function collectThemeWhy(env,now=new Date(),{force=false}={}){
 if(!env.DB||!env.AI)return null;if(!force&&!whyWindow(now))return null;const day=kstParts(now).date,old=await read(env,KEY(day));
 if(!force&&old&&+now-Date.parse(old.checkedAt)<EVERY-30000)return null;
 const fresh=await recentListings(env,day).catch(()=>new Set()),flow=await readThemeFlow(env,day),cls=await pulseClasses(env,now),themes=pickThemes(flow,fresh,cls);
 // 오늘의 시장 '특징 테마'(브리핑 관측 섹터)도 같은 이름으로 해석해 둡니다
 const ob=(await read(env,'market-briefing:v1:observation:'+day))?.current;for(const q of (ob?.sectors||[]).slice(0,6)){if(!q?.name||themes.some(t=>t.n===q.name)||!(q.change>0))continue;const st=(q.leaders||[]).filter(l=>l?.name&&!fresh.has(l.name)).slice(0,6).map(l=>({s:String(l.symbol||''),n:l.name,ch:+l.changePct||0,amt:0}));if(st.length)themes.push({n:q.name,amt:+q.turnover||0,ch:+q.change,st});}
 if(!themes.length)return null;
 const today=(await read(env,'stock-news:'+day))?.items||[];let prev=null;
 const prevItems=async()=>{if(prev)return prev;prev=[];const d0=Date.parse(day+'T00:00:00Z');for(let o=1,n=0;n<3&&o<8;o++){const d=new Date(d0-o*864e5),w=d.getUTCDay();if(!w||w===6)continue;n++;prev.push(...(((await read(env,'stock-news:'+d.toISOString().slice(0,10)))?.items)||[]));}return prev;};
 const keep=old?.themes||{},next={},ask=[],names=[...new Set([...Object.values(cls),...themes.map(t=>t.n)])];
 for(const t of themes){let news=themeNews(t,today,names),recent=false;if(!news.length){news=themeNews(t,await prevItems(),names);recent=news.length>0;}
  const sig=hash(news.map(x=>x.h).join('|')),o=keep[t.n];
  if(o&&o.sig===sig){next[t.n]=o;continue;}
  next[t.n]={why:null,sig,n:news.length,recent,at:null,news};if(news.length&&ask.length<MAX_AI)ask.push({...t,news});}
 let model=null,error=null;
 if(ask.length){const prompt=whyPrompt(ask),outMax=70*ask.length+80,max=neurons(WHY_MODEL,Math.ceil((SYSTEM.length+prompt.length)/2)+80,outMax),res=await reserve(env,'theme-why',max,ask.length,now).catch(()=>null);
  if(!res){error='BUDGET';for(const t of ask)if(keep[t.n]?.why)next[t.n]={...keep[t.n],stale:true};}
  else{try{const r=await env.AI.run(WHY_MODEL,{messages:[{role:'system',content:SYSTEM},{role:'user',content:prompt}],max_tokens:outMax,temperature:0.2,response_format:{type:'json_schema',json_schema:SCHEMA}});
    const u=usageOf(r),got=parseWhy(r?.response??r?.choices?.[0]?.message?.content??r,ask);let ok=0;
    ask.forEach((t,i)=>{const w=got.get(i+1);if(w){ok++;next[t.n]={...next[t.n],why:w.why,ids:w.ids,at:now.toISOString()};}else if(keep[t.n]?.why&&!got.has(i+1))next[t.n]={...keep[t.n],stale:true};else next[t.n]={...next[t.n],done:true};});
    await settle(env,res,u?neurons(WHY_MODEL,u.in,u.out):max,ok);model=WHY_MODEL;}
   catch(e){error=/^WHY_/.test(e?.message||'')?e.message:'AI_UNAVAILABLE';if(error==='AI_UNAVAILABLE')await settle(env,res,0,0).catch(()=>{});for(const t of ask)if(keep[t.n]?.why)next[t.n]={...keep[t.n],stale:true};}}}
 for(const [n,v] of Object.entries(keep))if(!next[n]&&v.why)next[n]=v;// 순위에서 잠시 빠진 테마의 해석은 그날 유지
 const value={schemaVersion:1,date:day,model:model||old?.model||WHY_MODEL,asOf:ask.length&&!error?now.toISOString():old?.asOf||null,checkedAt:now.toISOString(),error,themes:next};
 await write(env,KEY(day),value);return {status:error?'failed':'ready',asked:ask.length,error};}
export async function readThemeWhy(env,date){const v=await read(env,KEY(date))||await read(env,OLD_KEY(date));
 return {date,model:v?.model||WHY_MODEL,asOf:v?.asOf||null,checkedAt:v?.checkedAt||null,error:v?.error||null,themes:Object.fromEntries(Object.entries(v?.themes||{}).map(([n,t])=>[n,{why:t.why||null,news:t.n||0,recent:!!t.recent,at:t.at||null,noReason:!t.why&&!!t.done,sources:t.why?(t.ids||[]).map(k=>t.news?.[k-1]).filter(Boolean).map(x=>({headline:x.h,published:x.p,source:x.src||'LS증권',id:x.id})):[]}]))};}
