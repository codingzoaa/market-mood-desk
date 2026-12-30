// 테마 강세 이유 AI 해석: 거래대금 상위 테마마다 관련 종목 뉴스 제목 여러 건을 모아 "왜 강한지"를 한 문장으로 풀어 씁니다.
// 입력은 서버에 이미 쌓인 theme-flow(5분 기록)와 LS증권 종목뉴스뿐이고, 기사 본문은 보내지 않습니다.
// 장중(평일 KST 08:30~16:00) 10분마다 보되, 이유가 아직 없거나 뉴스가 바뀐 지 40분이 지난 테마만 한 번의 호출로 묶어 보냅니다. 무료 한도(ai-budget)를 넘으면 멈춥니다.
import {reserve,settle,usageOf,neurons} from './ai-budget.mjs';
import {readThemeFlow} from './theme-flow.mjs';
import {recentListings} from './market-briefing.mjs';
import {featured} from './catalysts.mjs';
// 국내 뉴스 브리핑(kr-live)과 같은 모델입니다. 70B 모델보다 같은 일에 드는 무료량이 5분의 1쯤이라 장중 내내 새로 쓸 수 있습니다.
export const WHY_MODEL='@cf/google/gemma-4-26b-a4b-it';
const KEY=d=>'theme-why:v10:'+d,OLD_KEYS=[d=>'theme-why:v9:'+d,d=>'theme-why:v8:'+d,d=>'theme-why:v5:'+d,d=>'theme-why:v2:'+d],EVERY=10*60000,REDO=40*60000,TRIES=3,MAX_THEMES=14,MAX_AI=14;
const FUND=/^(KODEX|TIGER|KBSTAR|RISE|ACE|SOL|HANARO|KOSEF|ARIRANG|PLUS|KIWOOM|1Q|TIME|WON|BNK|KoAct|TRUSTON|UNICORN|FOCUS|마이티|에셋플러스|히어로즈|파워|TREX|VITA|KTOP|SMART|N2|QV|TRUE)\s|ETN|ETF|레버리지|인버스|선물/;
const PRICE_LIST=/[+-]\d+(\.\d+)?%.*[,·]/,NOISE=/다면\s*\??$|(?:매수|투자) ?자금|보유주식 활용|TOP ?Pick|인기 ?검색|코인 ?톱|상위|하위|가격제한폭|순매수,도|순위|특징주 모음|체결(?:강도|량|가)|주식선물|괴리율|신용잔고|(?:외국인|외인|기관|개인)\S{0,6}\s?(?:순매수|순매도|매수세|매도세)|거래량 급증|\(\d{6}\)\s?\S*\s?(?:상승세|하락세|급등세|급락세|강세|약세)|\d+거래일 연속 (?:상승|하락)|수급포착|신고가 경신|상한가 진입|인기검색|급등세 기록|이 ?사람\]|인터뷰|투자처|TOP ?PICK|유럽 증시|추가상장|상승폭 확대|봉사|기부|나눔|나눴|후원|성금|사회 ?공헌|장학|김장|연탄|\[포토\]|잠실벌|프로야구|농구|배구/;
// NOISE 앞쪽(…다면?, 매수자금, TOP Pick)은 기사처럼 꾸민 대출·추천주 광고 제목입니다.
export const CJK=/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff66-\uff9f]/;
// 주가가 오른 까닭으로 보기 어려운 공시: 담보제공, 계약 해제·해지, 사채 만기 전 취득, 조회공시 등
const NOT_REASON=/담보 ?제공|계약 ?(?:의 )?(?:해제|해지|취소)|만기 ?전 ?(?:사채 ?)?취득|조회공시|설 부인|불성실공시|횡령|배임|지분 ?[\d.]+%|신규 ?보유|대량 ?보유|소유주식수|(?:자사주|자기주식) 처분|투자주의|투자경고|단기과열|지정 ?예고|기업설명회|주주명부|기준일|의혹|압수수색|기술유출|장내 ?매[도수]|온정|자원봉사/;
const COMMON=new Set(['부품','장비','서비스','콘텐츠','기기']);// 여러 테마에 두루 쓰여 테마를 가리키지 못하는 낱말
const wordsOf=n=>String(n).split(/[·\/ ]/).filter(k=>k.length>=2&&!COMMON.has(k));
/** '희토류주 급등'처럼 다른 테마의 강세를 적은 제목인지 가려냅니다. names는 알려진 테마 이름 전체입니다. */
export function offTheme(name,names){const mine=wordsOf(name),own=new Set(mine),other=new Set();for(const n of names){const w=wordsOf(n);if(w.some(k=>mine.includes(k)))w.forEach(k=>own.add(k));}
 for(const n of names)for(const k of wordsOf(n))if(!own.has(k))other.add(k);if(!other.size)return ()=>false;
 const re=new RegExp('(?:'+[...other].map(k=>k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+') ?(?:관련 ?주|테마주|株|부각|주(?![가-힣A-Za-z0-9]))'),keep=[...own];
 return h=>re.test(h)&&!keep.some(k=>h.includes(k));}
// 한 회사가 여러 사업을 해서 자주 섞이는 소식: 원전 회사의 풍력·태양광 수주와, 내용이 없는 계약 공시 제목
const MIXED={'원전':/풍력|태양광|(?:바다|해상|㎿|MW).*터빈|단일판매\S?\s?공급계약 ?체결\s*$/};
/** 종목마다 화면 분류(cls)가 이 테마와 다르면 그 분류의 낱말을 home에 적어 둡니다. 전력기기에 든 LS에코에너지(희토류)의 희토류 기사를 가려내는 데 씁니다. */
export function withHome(t,cls={},kwMap={}){const mine=wordsOf(t.n);return {...t,st:t.st.map(x=>{const c=cls[x.s],w=c&&c!==t.n?wordsOf(c):[];return !w.length||w.some(k=>mine.includes(k))?x:{...x,home:[...new Set([...w,...(kwMap[c]||[])])]};})};}
const kstParts=now=>{const f=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));return {date:f.year+'-'+f.month+'-'+f.day,wd:f.weekday,t:+f.hour*60+ +f.minute};};
export const whyWindow=now=>{const k=kstParts(now);return !['Sat','Sun'].includes(k.wd)&&k.t>=510&&k.t<960;};
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(16);};
const read=async(env,id)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();return r?JSON.parse(r.payload):null;};
const write=(env,id,v)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(v)).run();
const nums=s=>(String(s).match(/\d+(?:[.,]\d+)?/g)||[]).map(n=>n.replace(/,/g,''));
// 이름 바로 뒤에는 조사만 올 수 있습니다. '두산로보틱스'의 '로'를 조사로 보아 두산 기사로 세지 않도록 조사 뒤도 봅니다.
const JOSA=/^(?:(?:에서|에게|으로|까지|부터|보다|처럼|마저|조차|이나|이랑|랑|은|는|이|가|의|을|를|도|와|과|에|로|만){1,2})?(?![가-힣A-Za-z0-9])/;
export const nameIn=(h,n)=>{if(!n||n.length<2)return false;h=h.replace(/\s?[-–]\s?[A-Za-z가-힣&]+$/,'');// 끝의 '"…"-SK', '밸류에이션↑-현대차'는 보고서를 낸 증권사
 let i=h.indexOf(n);while(i>=0){if(!/[가-힣A-Za-z0-9]/.test(h[i-1]||' ')&&JOSA.test(h.slice(i+n.length)))return true;i=h.indexOf(n,i+1);}return false;};
const CLASS_KEY='pulse-class:v1',CLASS_EVERY=60*60000;
/** 마킨뷰 화면이 쓰는 종목 분류(테마맵 기준). 한 시간마다 새로 받고, 못 받으면 지난번 것을 씁니다. 주소가 설정되지 않았으면 서버 분류를 그대로 씁니다. */
export async function pulseClasses(env,now=new Date(),get=fetch){
 if(!env.PULSE_CLASS_URL)return {};const old=await read(env,CLASS_KEY).catch(()=>null);if(old&&+now-Date.parse(old.at)<CLASS_EVERY)return old.map;
 try{const r=await get(env.PULSE_CLASS_URL,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('PULSE_CLASS');const j=await r.json(),etc=new Set(j.etc||[]),map={};
  for(const [s,v] of Object.entries(j.map||{}))if(/^\d[0-9A-Z]{5}$/.test(s)&&typeof v?.[0]==='string'&&v[0].length<=20&&!etc.has(v[0]))map[s]=v[0];
  if(Object.keys(map).length<1500)throw Error('PULSE_CLASS');await write(env,CLASS_KEY,{at:now.toISOString(),map});return map;}catch{return old?.map||{};}}
const KW_KEY='pulse-theme-kw:v1';
/** 테마맵의 테마별 낱말(로봇: 휴머노이드·감속기 …). 분류 파일과 같은 곳에서 한 시간마다 받고, 못 받으면 지난번 것을 씁니다. */
export async function pulseWords(env,now=new Date(),get=fetch){
 if(!env.PULSE_CLASS_URL)return {};const old=await read(env,KW_KEY).catch(()=>null);if(old&&+now-Date.parse(old.at)<CLASS_EVERY)return old.map;
 try{const r=await get(env.PULSE_CLASS_URL.replace(/[^/]*$/,'theme-map.json'),{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('PULSE_WORDS');const map={};
  for(const t of (await r.json()).themes||[])if(typeof t?.n==='string'&&!t.ipo)map[t.n]=(t.kw||[]).filter(k=>typeof k==='string'&&k.length>=2&&k.length<=20).slice(0,40);
  if(Object.keys(map).length<20)throw Error('PULSE_WORDS');await write(env,KW_KEY,{at:now.toISOString(),map});return map;}catch{return old?.map||{};}}
/** 최신 5분 기록에서 오르는 테마(섹터) 상위 14개: 대금 순. */
export function pickThemes(flow,fresh=new Set(),cls={}){const f=flow?.frames?.at(-1),S=flow?.stocks||{};if(!f)return [];const T=new Map();
 for(const [s,px,ch100,amt] of f.r||[]){const m=S[s];if(!m||FUND.test(m[0])||fresh.has(m[0]))continue;const th=cls[s]||m[2];if(!th||th==='기타')continue;
  const t=T.get(th)||{n:th,amt:0,w:0,st:[]};t.amt+=amt;t.w+=ch100/100*amt;t.st.push({s,n:m[0],ch:ch100/100,amt});T.set(th,t);}
 return [...T.values()].map(t=>({n:t.n,amt:t.amt,ch:t.amt?t.w/t.amt:0,st:t.st.sort((a,b)=>b.amt-a.amt).slice(0,6)})).filter(t=>t.ch>0).sort((a,b)=>b.amt-a.amt).slice(0,MAX_THEMES);}
// 사건이나 까닭이 담긴 제목인지, 내리는 소식인지 봅니다.
const EVENT=/수주|계약|납품|공급|실적|영업익|영업이익|매출|흑자|수출|임상|허가|승인|FDA|인증|특허|기술이전|국산화|세계 최초|국내 최초|상용화|협약|협력|맞손|파트너|제휴|공동개발|투자|증설|공장|양산|착공|인수|합병|자사주|배당|출시|공개|신제품|정부|정책|제도|규제|통제|법안|예산|수혜|탑재|선정|개발|진출|확대|발사|상장|부각|관세|해킹|기대|우려|효과|호재|훈풍|급등|강세|CES/;
const BAD=/결함|리콜|하향|강등|급락|폭락|약세|하락|내림|신저가|적자|손실|소송|제재|유상증자|파업|부채|빚투|반납/,GOOD=/급등|강세|상한가|상승|반등|수혜|급반등/;
/** 테마마다 이유가 될 만한 제목을 고릅니다. 특징주·관련주 기사, 테마 종목의 사건 기사, 테마 낱말(kws)이 들어간 사건 기사, 종목 이름만 나온 기사 순이고 같은 순위면 최신이 먼저입니다. */
export function themeNews(t,items,names=[],kws=[],max=8){const off=offTheme(t.n,names),up=t.st.filter(x=>x.ch>0),st=up.length?up:t.st,sy=new Set(st.map(x=>x.s)),kw=wordsOf(t.n),all=[...new Set([...kw,...kws])],group=new RegExp('(?:'+all.map(k=>k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+') ?(?:관련 ?주|테마주|株|주(?![가-힣A-Za-z0-9]))'),seen=new Set(),picked=[],out=[];
 const has=(h,strict)=>all.some(k=>strict&&/^[A-Za-z]{2}$/.test(k)?false:/^[\x20-\x7e]+$/.test(k)?new RegExp('(?<![A-Za-z0-9])'+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![A-Za-z0-9])').test(h):h.includes(k));
 const sc=x=>{const h=x?.headline;if(!h||PRICE_LIST.test(h)||NOISE.test(h)||NOT_REASON.test(h)||BAD.test(h)&&!GOOD.test(h)||off(h)||MIXED[t.n]?.test(h)&&!has(h))return 0;
  const hit=(x.symbols||[]).filter(c=>c!=='000000'),me=hit.some(c=>sy.has(c)),k=has(h),who=st.filter(s=>nameIn(h,s.n)),named=who.length>0,ev=EVENT.test(h),wide=k&&!has(h,1);
  if(named&&!k&&who.every(s=>s.home?.some(v=>h.includes(v))))return 0;// 이름이 나온 종목이 모두 다른 테마 소식으로 실린 기사
  if(featured(h)&&(named||me&&hit.length<=6&&k))return 5;if(named&&ev)return 4;if(wide)return named?1:0;if(k&&ev&&me&&hit.length<=8)return 3;if(k&&ev&&GOOD.test(h)&&(!hit.length||group.test(h)))return 2;return named||me&&k?1:0;};
 for(const [,x] of (items||[]).map(x=>[sc(x),x]).filter(a=>a[0]).sort((a,b)=>b[0]-a[0]||String(b[1].published).localeCompare(String(a[1].published)))){
  const key=x.headline.replace(/\s+/g,'').slice(0,18);if(seen.has(key))continue;const ws=[...new Set(words(plain(x.headline)))];if(picked.some(p=>ws.filter(v=>p.has(v)).length>=Math.min(ws.length,p.size)*.6))continue;// 같은 소식을 되풀이한 제목은 하나만
  seen.add(key);picked.push(new Set(ws));out.push({h:x.headline.slice(0,160),p:String(x.published||''),id:String(x.id||''),src:String(x.source||'')});if(out.length>=max)break;}
 return out;}
// 문장 끝에 쓰는 종목군 이름. 적어 두지 않은 테마는 이름의 첫 낱말을 씁니다(조선 → 조선주).
const LABELS={'사이버보안':'보안주','희토류·비철금속':'희토류주','제약·바이오':'바이오주','AI·소프트웨어':'AI주','의료AI·원격진료':'원격의료주','디스플레이·폴더블':'디스플레이주','엔터·콘텐츠':'엔터주','스마트폰 부품':'스마트폰 부품주','광통신·통신장비':'통신장비주','전력설비·전선':'전력설비주','신규상장':'새내기주'};
export const labelOf=n=>LABELS[n]||String(n).split(/[·\/(]/)[0].trim().replace(/주$/,'')+'주';
const LONG=40;
/** 테마 이름을 통째로 붙인 말(희토류비철금속주)을 짧은 이름으로 바꾸고, 긴 문장은 끝의 'OO주 강세'를 떼어 두 줄 안에 들어가게 합니다. */
export function tidyWhy(w,name){const full=String(name).replace(/[·\/\s]/g,''),lb=labelOf(name),e=x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 // 종목군 이름을 물음의 괄호째 옮긴 '(AI주) 강세'는 괄호를 벗깁니다.
 w=w.split('('+lb+')').join(lb).replace(new RegExp('(?:'+e(String(name))+'|'+e(full)+')(?:주|株)','g'),lb).replace(/[.。]$/,'').trim();
 return w.length>LONG?w.replace(/(?:에|으로|로)\s+\S*(?:\s?부품)?주(?:가|들이)?\s?(?:동반 )?(?:강세|상승|급등|오름세)$/,''):w;}
const SYSTEM='너는 한국 주식 시장 해설가다. 주어진 뉴스 제목만 근거로 테마가 왜 강한지 한국어로 설명한다. 제목에 없는 사실, 숫자, 회사를 지어내지 않는다. 투자 권유나 매수·매도 지시는 하지 않는다. 한자나 일본어를 쓰지 않는다. 지정한 JSON만 출력한다.';
// 기사 제목의 한자 줄임말을 한글로 풉니다. 모델이 한자를 그대로 옮기면 답 검사에서 버려져 이유가 비기 때문입니다.
const HANJA={美:'미국 ',中:'중국 ',日:'일본 ',韓:'한국 ',北:'북한 ',英:'영국 ',獨:'독일 ',佛:'프랑스 ',亞:'아시아 ',株:'주',證:'증권',車:'차',與:'여당 ',野:'야당 ',靑:'청와대 ',新:'신',反:'반',對:'대',前:'전 ',故:'고 ',銀:'은행',藥:'약',社:'사'};
export const plain=h=>String(h).replace(/[\u4e00-\u9fff]/g,c=>HANJA[c]??'').replace(/\s+(?=[·,.…'’”"\]])/g,'').replace(/\s+/g,' ').trim();
export function whyPrompt(list){return '오늘 국내 증시에서 오르는 테마와 관련 종목 뉴스 제목이다.\n\n'+list.map((t,i)=>`[${i+1}] ${t.n} (종목군 이름: ${labelOf(t.n)}, 대표 종목: ${t.st.slice(0,3).map(x=>x.n).join(', ')})\n${t.news.map((x,j)=>`- (${j+1}) ${x.old?`[${x.p.slice(5,7)}.${x.p.slice(8,10)}] `:''}`+plain(x.h)).join('\n')}`).join('\n\n')+
 '\n\n테마마다 why를 써라: 제목 여러 개를 종합해 이 테마가 오늘 강한 이유를 한 줄(25~45자)로. 서로 다른 구체적 재료를 한두 개 골라 "A와 B 기대에 ○○주 강세"처럼 이어 써라. ○○주 자리에는 괄호에 적힌 종목군 이름을 괄호 없이 쓴다. 마침표와 존댓말은 쓰지 않는다. 누가 무엇을 했는지 알 수 있게 회사·나라·제품 이름을 넣어라. 뉴스 제목을 그대로 옮기지 마라.\n좋은 예(형식만 참고하고 내용은 쓰지 마라): "대형 수주 공시와 선박 가격 상승 기대에 조선주 강세", "신약 임상 성공과 기술수출 기대감에 바이오주 급등"\n나쁜 예: "바이오 관련 허가와 사업"(무슨 일인지 알 수 없음), "해킹에 보안주 강세"(재료가 하나뿐이고 막연함), "로보티즈 급등에 로봇주 강세"(오른 것은 이유가 아님), "신용등급 하향"(내리는 소식은 강세 이유가 아님)\n앞에 [월.일]이 붙은 제목은 지난 기사이니, 오늘 제목에 재료가 있으면 오늘 것을 먼저 써라. 제목에 나오지 않은 사건은 쓰지 마라. 제목끼리 관계가 없으면 가장 많이 반복되는 이슈를 고르라. 외국인·기관 순매수 같은 수급만으로는 이유가 되지 않는다. 봉사·기부 소식도 이유가 되지 않는다. [특징주]나 관련주 기사에 적힌 이유가 있으면 그것을 먼저 써라. 제목 가운데 하나라도 구체적인 사건(계약, 수주, 정책, 규제, 실적, 허가, 인증, 상장 등)이 있으면 그 사건으로 쓰고, 하나도 없을 때만 why를 빈 문자열로 둬라. ids에는 why의 근거가 된 제목 번호를 1~3개 적어라.\n출력 형식: {"themes":[{"i":1,"why":"","ids":[1]}]}';}
/** 모델 답 검사: 한국어 문장, 한자·일본어 없음, 숫자는 제목에 있는 것만. */
const VAGUE=/관련 (?:허가|사업|이슈|소식|뉴스|기대감?)|다양한|여러 (?:이슈|소식|재료)/;
const NOT_WHY=/봉사|기부|나눔|사회 ?공헌|후원|(?:외국인|기관|외인|개인|의|동반) ?수급/;
const FLOW_ONLY=/^[^,]*(?:외국인|기관|외인)[^,]*(?:순매수|매수세)[^,]*$/;
const words=s=>String(s).replace(/[^가-힣A-Za-z0-9]+/g,' ').split(' ').filter(x=>x.length>=2).map(x=>x.slice(0,2));
const FILL=new Set(['강세','상승','급등','기대','따른','대한','인한','관련','동반','소식','부각','수혜','전망','우려','효과','분야','체결']);
/** 이유 문장의 낱말 가운데 기사 제목에 실제로 나온 비율. 종목군 이름과 '기대·강세' 같은 말은 세지 않습니다. */
const facts=(w,name)=>{const lb=new Set(words(name+' '+labelOf(name)));return [...new Set(words(w))].filter(x=>!FILL.has(x)&&!lb.has(x)&&!/주$/.test(x));};
export const grounded=(w,news,name='')=>{const a=new Set(news.flatMap(x=>words(plain(x.h)))),L=facts(w,name);return L.length?L.filter(x=>a.has(x)).length/L.length:0;};
/** 이유 문장과 제목이 두 글자 이상 낱말(앞 두 글자 기준)을 하나 이상 함께 쓰는지 */
export const overlap=(w,h)=>{const a=new Set(words(h));return words(w).some(x=>a.has(x));};
export function parseWhy(raw,list,drops=null){let j=raw;if(typeof j==='string'){const s=j.indexOf('{'),e=j.lastIndexOf('}');if(s<0||e<s)throw Error('WHY_SHAPE');try{j=JSON.parse(j.slice(s,e+1));}catch{throw Error('WHY_SHAPE');}}
 if(!j||!Array.isArray(j.themes))throw Error('WHY_SHAPE');const out=new Map();
 for(const r of j.themes){const i=Number(r?.i);if(!Number.isInteger(i)||i<1||i>list.length||out.has(i))continue;const w=tidyWhy(plain(r.why||'').replace(/\s+/g,' ').replace(/^["“]|["”]$/g,'').trim(),list[i-1].n);
  if(!w){out.set(i,null);continue;}const src=new Set(nums(list[i-1].news.map(x=>x.h).join(' ')));
  const T=list[i-1],bad=w.length<8||w.length>90||!/[가-힣]/.test(w)||CJK.test(w)||/[<>]/.test(w)?'모양':!nums(w.split(labelOf(T.n)).join(' ').split(T.n).join(' ')).every(n=>src.has(n))?'없는 숫자':T.news.some(x=>x.h.includes(w))?'제목 그대로':FLOW_ONLY.test(w)||NOT_WHY.test(w)?'수급·봉사':VAGUE.test(w)||facts(w,T.n).length<2?'막연함':BAD.test(w)&&!GOOD.test(w)?'내리는 소식':grounded(w,T.news,T.n)<.6?'근거에 없음':null;
  if(bad){drops?.set(i,bad+': '+w.slice(0,90));continue;}
  const N=list[i-1].news,ids=[...new Set((Array.isArray(r.ids)?r.ids:[]).map(Number).filter(k=>Number.isInteger(k)&&k>=1&&k<=N.length))].slice(0,3);
  // 근거 번호가 없거나 틀리면, 이유 문장과 낱말이 겹치는 제목을 근거로 씁니다. 하나도 겹치지 않으면 버립니다.
  const sup=(ids.length?ids:N.map((_,k)=>k+1)).filter(k=>overlap(w,plain(N[k-1].h)));if(!sup.length){drops?.set(i,'근거에 없음: '+w.slice(0,90));continue;}out.set(i,{why:w,ids:sup.slice(0,3)});}
 return out;}
/** 장중 10분마다: 이유가 없거나 뉴스가 바뀐 테마만 다시 해석합니다. */
export async function collectThemeWhy(env,now=new Date(),{force=false}={}){
 if(!env.DB||!env.AI)return null;if(!force&&!whyWindow(now))return null;const day=kstParts(now).date,old=await read(env,KEY(day));
 if(!force&&old&&+now-Date.parse(old.checkedAt)<EVERY-30000)return null;
 const fresh=await recentListings(env,day).catch(()=>new Set()),flow=await readThemeFlow(env,day),cls=await pulseClasses(env,now),kwMap=await pulseWords(env,now),themes=pickThemes(flow,fresh,cls);
 // 오늘의 시장 '특징 테마'(브리핑 관측 섹터)도 같은 이름으로 해석해 둡니다
 const ob=(await read(env,'market-briefing:v1:observation:'+day))?.current;for(const q of (ob?.sectors||[]).slice(0,6)){if(!q?.name||themes.some(t=>t.n===q.name)||!(q.change>0))continue;const st=(q.leaders||[]).filter(l=>l?.name&&!fresh.has(l.name)).slice(0,6).map(l=>({s:String(l.symbol||''),n:l.name,ch:+l.changePct||0,amt:0}));if(st.length)themes.push({n:q.name,amt:+q.turnover||0,ch:+q.change,st});}
 if(!themes.length)return null;
 const today=(await read(env,'stock-news:'+day))?.items||[];let prev=null;
 const prevItems=async()=>{if(prev)return prev;prev=[];const d0=Date.parse(day+'T00:00:00Z');for(let o=1,n=0;n<3&&o<8;o++){const d=new Date(d0-o*864e5),w=d.getUTCDay();if(!w||w===6)continue;n++;prev.push(...(((await read(env,'stock-news:'+d.toISOString().slice(0,10)))?.items)||[]));}return prev;};
 const keep=old?.themes||{},next={},ask=[],names=[...new Set([...Object.values(cls),...themes.map(t=>t.n)])];
 for(const t0 of themes){const t=withHome(t0,cls,kwMap),kw=kwMap[t.n]||[],news=themeNews(t,today,names,kw);const recent=!news.length;if(news.length<4)news.push(...themeNews(t,await prevItems(),names,kw,6-news.length).map(x=>({...x,old:true})));
  const sig=hash(news.map(x=>x.h).join('|')),o=keep[t.n];
  if(o&&(o.sig===sig?o.why||(o.tries||0)>=TRIES:o.why&&+now-Date.parse(o.at)<REDO)){next[t.n]=o;continue;}
  next[t.n]={why:null,sig,n:news.length,recent:recent&&news.length>0,at:null,news,tries:(o?.sig===sig?o.tries||0:0)+1};if(news.length&&ask.length<MAX_AI)ask.push({...t,news});}
 let model=null,error=null;
 if(ask.length){const prompt=whyPrompt(ask),outMax=90*ask.length+80,max=neurons(WHY_MODEL,Math.ceil((SYSTEM.length+prompt.length)/1.3)+50,outMax),res=await reserve(env,'theme-why',max,ask.length,now).catch(()=>null);
  const undo=()=>{for(const t of ask)next[t.n]={...next[t.n],tries:next[t.n].tries-1};};// 한도나 장애로 묻지 못한 것은 시도로 세지 않습니다
  if(!res){error='BUDGET';undo();for(const t of ask)if(keep[t.n]?.why)next[t.n]={...keep[t.n],stale:true};}
  else{try{const r=await env.AI.run(WHY_MODEL,{messages:[{role:'system',content:SYSTEM},{role:'user',content:prompt}],max_tokens:outMax,temperature:0.2,chat_template_kwargs:{enable_thinking:false}});
    const u=usageOf(r),drops=new Map(),got=parseWhy(r?.response??r?.choices?.[0]?.message?.content??r,ask,drops);let ok=0;
    ask.forEach((t,i)=>{const w=got.get(i+1);if(w){ok++;next[t.n]={...next[t.n],why:w.why,ids:w.ids,recent:w.ids.every(k=>t.news[k-1]?.old),at:now.toISOString()};}else if(keep[t.n]?.why&&!got.has(i+1))next[t.n]={...keep[t.n],stale:true};else next[t.n]={...next[t.n],done:true,drop:drops.get(i+1)||(got.has(i+1)?'빈 답':'답 없음')};});
    await settle(env,res,u?neurons(WHY_MODEL,u.in,u.out):max,ok);model=WHY_MODEL;}
   catch(e){error=/^WHY_/.test(e?.message||'')?e.message:'AI_UNAVAILABLE';if(error==='AI_UNAVAILABLE'){undo();await settle(env,res,0,0).catch(()=>{});}for(const t of ask)if(keep[t.n]?.why)next[t.n]={...keep[t.n],stale:true};}}}
 for(const [n,v] of Object.entries(keep))if(!next[n]&&v.why)next[n]=v;// 순위에서 잠시 빠진 테마의 해석은 그날 유지
 const value={schemaVersion:1,date:day,model:model||old?.model||WHY_MODEL,asOf:ask.length&&!error?now.toISOString():old?.asOf||null,checkedAt:now.toISOString(),error,themes:next};
 await write(env,KEY(day),value);return {status:error?'failed':'ready',asked:ask.length,error};}
export async function readThemeWhy(env,date){let v=null;for(const k of [KEY,...OLD_KEYS])if(v=await read(env,k(date)))break;
 return {date,model:v?.model||WHY_MODEL,asOf:v?.asOf||null,checkedAt:v?.checkedAt||null,error:v?.error||null,themes:Object.fromEntries(Object.entries(v?.themes||{}).map(([n,t])=>[n,{why:t.why||null,news:t.n||0,recent:!!t.recent,at:t.at||null,noReason:!t.why&&!!t.done,...(!t.why&&t.drop?{drop:t.drop}:{}),sources:t.why?(t.ids||[]).map(k=>t.news?.[k-1]).filter(Boolean).map(x=>({headline:x.h,published:x.p,source:x.src||'LS증권',id:x.id})):[]}]))};}
