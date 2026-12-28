// 나스닥100 선물을 국내 정규장(한국시각 09:00~15:30)에 맞춥니다.
// 야후의 하루치 자료는 뉴욕 자정(한국 13시·14시)에 새로 시작하므로, 여러 날치 5분봉에서 한국 날짜별로 잘라 냅니다.
// 등락 기준은 그날 국내 장이 열리기 전에 끝난 마지막 뉴욕 거래일의 종가로, 장중에 바뀌지 않습니다.
const BAR=300000,DAY=86400000,KST=9*3600000,OPEN=9*3600000,CLOSE=15.5*3600000,LEAD=600000,KEEP_DAYS=4,SETTLE_GAP=.003;
const etFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
const et=at=>{const p={};for(const x of etFormat.formatToParts(at))p[x.type]=x.value;return {date:p.year+'-'+p.month+'-'+p.day,minute:Number(p.hour)*60+Number(p.minute)};};
const nextDay=date=>new Date(Date.parse(date+'T00:00:00Z')+DAY).toISOString().slice(0,10);
/** points: 봉 시작 시각 기준 [{at,value}] 오름차순. 뉴욕 16시 전 마지막 값이 그 거래일의 종가 근사값입니다. */
export function nqKrSessions(points,marketAt,settlement){
 const days=new Map(),kr={},quote=et(marketAt);let dayStart=Infinity;
 for(const p of points){
  const e=et(p.at);if(e.minute<960)days.set(e.date,p.value);
  if(e.date===quote.date)dayStart=Math.min(dayStart,p.at);
  // 5분봉 값은 봉이 끝날 때의 가격이라 끝나는 시각에 둡니다. 진행 중인 봉은 실제 체결 시각을 씁니다.
  const at=p.at%BAR===0?Math.min(p.at+BAR,Math.max(p.at,marketAt)):p.at,local=at+KST,clock=local%DAY;
  if(clock<OPEN-LEAD||clock>CLOSE)continue;
  const date=new Date(local).toISOString().slice(0,10);(kr[date]??=new Map()).set(at,{at,value:p.value});
 }
 const sessions=[...days].map(([date,close])=>({date,close}));
 // 공식 정산가는 가장 가까운 최근 거래일에만 붙입니다. 월물 교체처럼 크게 어긋나면 5분봉 종가를 씁니다.
 const done=sessions.filter(s=>s.date<quote.date||s.date===quote.date&&quote.minute>=960).slice(-2);
 const gap=s=>Math.abs(settlement/s.close-1),nearest=settlement>0?done.sort((a,b)=>gap(a)-gap(b))[0]:null;
 if(nearest&&gap(nearest)<=SETTLE_GAP)nearest.close=settlement;
 const baseBefore=date=>sessions.findLast(s=>s.date<date)||null;
 const krSessions={};
 for(const date of Object.keys(kr).sort().slice(-KEEP_DAYS)){
  const base=baseBefore(date);if(base)krSessions[date]={previousClose:base.close,baseDate:base.date,series:[...kr[date].values()]};
 }
 // 뉴욕 17시 이후의 시세는 다음 거래일 몫이므로 방금 끝난 거래일이 기준입니다.
 return {krSessions,previousClose:baseBefore(quote.minute>=1020?nextDay(quote.date):quote.date)?.close??null,dayStart};
}
/** 저장 전 검사: 날짜·시각·가격이 맞는 자료만 남깁니다. */
export function cleanKrSessions(input,retrieved){
 const out={};if(!input||typeof input!=='object'||Array.isArray(input))return null;
 for(const date of Object.keys(input).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).sort().slice(-KEEP_DAYS)){
  const s=input[date],midnight=Date.parse(date+'T00:00:00+09:00');
  if(!Number.isFinite(midnight)||!(Number.isFinite(s?.previousClose)&&s.previousClose>0)||!/^\d{4}-\d{2}-\d{2}$/.test(s.baseDate||'')||s.baseDate>=date||!Array.isArray(s.series))continue;
  const series=s.series.filter(p=>Number.isFinite(p?.at)&&p.at>=midnight+OPEN-LEAD&&p.at<=midnight+CLOSE&&p.at<=retrieved&&Number.isFinite(p.value)&&p.value>0).map(p=>({at:p.at,value:p.value})).sort((a,b)=>a.at-b.at).slice(0,90);
  if(series.length)out[date]={previousClose:s.previousClose,baseDate:s.baseDate,series};
 }
 return Object.keys(out).length?out:null;
}
/** 야후는 같은 요청에도 중간 5분봉이 빠진 자료를 줄 때가 있습니다. 새 자료를 우선하고, 빈 시각만 앞서 받은 값으로 메웁니다. */
export function mergeKrSessions(fresh,prior){
 if(!fresh||!prior)return fresh||prior||null;
 const out={...prior,...fresh};
 for(const date of Object.keys(fresh))if(prior[date]){
  const series=[...fresh[date].series];
  for(const p of prior[date].series)if(series.every(q=>Math.abs(q.at-p.at)>=BAR))series.push(p);
  out[date]={...fresh[date],series:series.sort((a,b)=>a.at-b.at)};
 }
 return Object.fromEntries(Object.entries(out).sort(([a],[b])=>a<b?-1:1).slice(-KEEP_DAYS));
}
