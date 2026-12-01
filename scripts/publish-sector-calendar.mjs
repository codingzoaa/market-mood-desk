import {marketSession,sessionRecoveryAllowed,minutes,timeOf} from '../shared/market-session.mjs';
import {applySharedSectorEdits} from '../src/shared-sector-edits.mjs';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {collectNaverSectorNews,mergeSectorNews} from './naver-sector-news.mjs';
import {parseNews,selectLeaders} from './telegram-sector-briefing.mjs';

const API='https://market-note-ls-api.kby0991.workers.dev/api/dashboard';
const root=new URL('../',import.meta.url);
const path=p=>new URL(p,root);
const iso=/^\d{4}-\d{2}-\d{2}$/;
const dateParts=v=>Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(v)).map(p=>[p.type,p.value]));
const day=v=>{const p=dateParts(v);return p.year+'-'+p.month+'-'+p.day;};
const currentDay=()=>day(new Date());
// A delayed 17:00 KST run can start after midnight. Until the next 17:00,
// keep the previous business day's review instead of advancing to tomorrow.
export function reviewTargetDate(now=new Date()){
 const parsed=new Date(now);if(!Number.isFinite(+parsed))throw Error('INVALID_REVIEW_CLOCK');
 let date=day(new Date(+parsed-17*3600000));
 while([0,6].includes(new Date(date+'T00:00:00Z').getUTCDay()))date=new Date(Date.parse(date+'T00:00:00Z')-86400000).toISOString().slice(0,10);
 return date;
}
export function reviewNewsUrl(date){
 if(!iso.test(date))throw Error('INVALID_CLOSE_DATE');
 const next=new Date(Date.parse(date+'T00:00:00Z')+86400000).toISOString().slice(0,10);
 const u=new URL('https://news.google.com/rss/search');
 u.searchParams.set('q','(코스피 OR 코스닥 OR 반도체 OR 바이오 OR 조선 OR 방산 OR 화장품 OR 로봇 OR 배터리 OR 은행 OR 보험 OR 음식료) (상승 OR 강세 OR 특징주 OR 실적) after:'+date+' before:'+next);
 u.searchParams.set('hl','ko');u.searchParams.set('gl','KR');u.searchParams.set('ceid','KR:ko');return u.href;
}

const checkedTime=(value,date)=>{if(!value||Number.isNaN(Date.parse(value))||day(value)!==date)return false;const p=dateParts(value);return p.hour+p.minute>=marketSession(date).close;};
const normalize=s=>String(s||'').replace(/\s+/g,' ').trim().slice(0,240);
const aliases={
 '엔터·콘텐츠':['엔터','엔터테인먼트','K팝','K-팝'],
 '반도체':['반도체','메모리','HBM','패키징','마이크론'],
 '2차전지':['이차전지','2차전지','배터리','양극재'],
 '제약·바이오':['바이오','신약','제약','임상'],
 '금융·증권':['금융','증권','은행'],
 '조선':['조선','선박','해운'],
 '방산':['방산','무기','방위'],
 '화장품':['화장품','K뷰티','뷰티','ODM'],
 '원전':['원전','원자력'],
 '우주항공':['우주','항공우주','위성','발사체','스페이스X'],
 '전력기기':['전력','변압기','전선','전력기기'],
 '자동차':['자동차','완성차','전기차','모빌리티'],
 '로봇':['로봇','자동화'],
 '사이버보안':['보안','사이버'],
 '건설·EPC':['건설','플랜트','EPC']
};
export const validHeadline=(story,group)=>{
 // A report's broker byline is not evidence that financial stocks rose.
 const h=normalize(story.headline).replace(/\s*[-–]\s*[^-–]*투자증권(?:\s*[-–].*)?$/,'').toLowerCase();
 const stocks=group.stocks.filter(s=>s.name.length>=3).map(s=>s.name.toLowerCase());
 const direct=stocks.some(name=>h.includes(name));
 const marketContext=/주가|주식|증시|코스피|코스닥|특징주|종목|상한가|급등|강세|동반.{0,8}상승|관련주|수혜주/.test(h);
 const companyCatalyst=direct&&/실적|수주|공급|계약|공시|증설|매출|영업이익/.test(h);
 if(!marketContext&&!companyCatalyst)return false;
 if(/애프터마켓|시간외|장후|장\s*마감\s*후/.test(h))return false;
 if(!/강세|급등|상한가|동반.{0,8}상승|반등|회복|호조|훈풍|수혜/.test(h)&&!companyCatalyst)return false;
 // Foreign stock-market features do not establish a catalyst for Korean peers.
 if(/\[(?:[^\]]*(?:인도|유럽|미국|중국|일본|홍콩))[^\]]*특징주\]/.test(h)&&!direct)return false;
 const terms=[group.name,...(aliases[group.name]||[])];
 const sectorMention=terms.some(w=>w.length>=2&&new RegExp('(^|[^가-힣a-z])'+w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?=$|[^가-힣a-z]|주|株|업종)').test(h));
 // A single-company contract or unrelated technology cannot prove a whole-sector catalyst.
 if(group.name==='원전'&&/복합화력|가스터빈|lng.{0,12}발전/.test(h)&&!/(원전|원자력)/.test(h))return false;
 return sectorMention||direct;
};
export function briefReason(story,group){
 const clean=value=>String(value||'').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/\s+/g,' ').trim();
 const headline=clean(story.headline).replace(/^\[[^\]]+\]\s*/,'').replace(/\s*[-–]\s*[^-–]+$/,'');
 const text=clean(story.description),sentences=text.split(/(?<=[다요])\.\s+/);
 const sentence=sentences.find(x=>validHeadline({...story,headline:x},group)&&/기대|수주|공급|계약|실적|수출|해킹|정책|확대|승인/.test(x));
 const excerpt=(sentence||headline).slice(0,150).replace(/\.\.\.$/,'…');
 return (sentence?'보도 요약: ':'관련 보도: ')+excerpt;
}
const pct=n=>(n>0?'+':'')+n.toFixed(2)+'%';
const shortStock=s=>s.name+' '+pct(s.changePct)+' (거래대금 '+(Math.round(s.turnoverKRW/1e8*100)/100).toLocaleString('ko-KR')+'억원)';
const validQuote=s=>s&&/^\d{6}$/.test(s.symbol)&&typeof s.name==='string'&&s.name.trim()&&typeof s.price==='number'&&Number.isFinite(s.price)&&s.price>0&&typeof s.changePct==='number'&&Number.isFinite(s.changePct)&&Math.abs(s.changePct)<=30.01&&typeof s.turnoverKRW==='number'&&Number.isFinite(s.turnoverKRW)&&s.turnoverKRW>=0;

export function prepareEditorial(date,snapshot,headlines,catalog){
 if(!iso.test(date))throw Error('INVALID_CLOSE_DATE');
 if(!snapshot||snapshot.date!==date||!/^LS증권 KRX/.test(snapshot.source||''))throw Error('LS_SAME_DAY_SNAPSHOT_REQUIRED');
 if(!checkedTime(snapshot.stockAsOf||snapshot.asOf,date))throw Error('REGULAR_CLOSE_NOT_CONFIRMED');
 if(!Array.isArray(snapshot.stocks)||snapshot.stocks.length<10)throw Error('LS_STOCK_SAMPLE_INSUFFICIENT');
 if(!Array.isArray(catalog)||catalog.length<50)throw Error('STOCK_TAXONOMY_MISSING');
 const validStocks=snapshot.stocks.filter(validQuote);
 if(validStocks.length<10)throw Error('LS_VALID_CLOSE_SAMPLE_INSUFFICIENT');
 const candidates=selectLeaders({...snapshot,stocks:validStocks},catalog,{coRise:true,limit:20});
 const sources=[],sectors=[];
 for(const group of candidates){
  const matches=headlines.filter(n=>validHeadline(n,group)&&n.day===date&&/^https:\/\//.test(n.link));
  if(!matches.length)continue;
  const relevance=n=>{const h=normalize(n.headline).toLowerCase();const direct=group.stocks.some(s=>s.name.length>=3&&h.includes(s.name.toLowerCase()));const terms=[group.name,...(aliases[group.name]||[])];return (direct?10:0)+terms.filter(t=>h.includes(t.toLowerCase())).length;};
  const story=matches.sort((a,b)=>relevance(b)-relevance(a))[0];
  const sourceId=sources.length;
  sources.push({title:normalize(story.source)+(story.provider?' · '+story.provider:'')+' · '+(story.published&&Number.isFinite(Date.parse(story.published))?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(story.published))+' KST':date+' · 보도시각 미확인')+' · '+normalize(story.headline),url:story.link});
  const gainers=group.stocks.filter(s=>s.changePct>0).sort((a,b)=>b.turnoverKRW-a.turnoverKRW||a.symbol.localeCompare(b.symbol));
  if(gainers.length<2)continue;
  const leader=gainers[0],companions=gainers.slice(1,5);
  const headline=normalize(story.headline);
  const reason=briefReason(story,group);
  const headlineMentionsGroup=[group.name,...(aliases[group.name]||[])].some(t=>headline.toLowerCase().includes(t.toLowerCase()));
  const scopedReason=headlineMentionsGroup?reason:'개별 기업 관련 보도(업종 전체 촉매 미확인): '+reason;
  sectors.push({
   name:group.name,status:'NEW',kind:'정규장 LS 표본 + 당일 매체 기사 · NEW 잠정',
   leaderSymbol:leader.symbol,leader:shortStock(leader),
   companions:companions.map(shortStock).join(' · '),
   reason:scopedReason,outlook:'LS 거래대금 상위 표본에서 '+gainers.length+'/'+group.stocks.length+'개 종목 상승. 섹터 전체 종목 전수·기관/외국인 수급·신고가와 재료 지속성은 추가 확인이 필요합니다.',
   change:'직전 거래일 동일 구성종목·거래대금 비교 미확인. NEW는 당일 편집 선정의 잠정 분류이며 신규 추세 확정을 뜻하지 않습니다.',
   sourceIds:[sourceId]
  });
  if(sectors.length>=5)break;
 }
 return {date,session:'KRX 정규장 마감 · LS 저장 종목 검증',summary:'거래대금 상위 LS 표본·당일 신뢰매체 기사로 교차확인한 강세 섹터 '+sectors.length+'개',coverageNote:'정규장 종가 확인, LS 표본에서 동반 상승한 종목에 한해 당일 매체 기사와 교차검증. 상승 종목 2개 이상·상승 비율 60% 이상·표본 평균 양수 조건이며, 상승 비율·평균등락률·거래대금 순으로 선정합니다. KRX 공식 섹터 TOP5 순위가 아닙니다. 당일 시가총액·섹터 전체 Breadth·대표종목 기관/외국인 수급·확정 지속일 등 미확인 값은 강도점수 미산출. 기사 제목만으로 인과관계를 확정하지 않음. 검증 가능한 '+sectors.length+'개만 등록.',marketFlow:'종목별 수급 원자료 미확인 · 섹터 수급 점수 미산출',sources,sectors};
}

export function updateIndex(original,date){
 const identifier='review'+date.replaceAll('-','');
 const importLine="import {"+identifier+"} from './close-review-"+date+"';";
 if(original.includes(identifier))return original;
 const importAnchor="import type {ScoreInput} from './close-score';";
 if(!original.includes(importAnchor))throw Error('CLOSE_REVIEW_IMPORT_ANCHOR_MISSING');
 const match=original.match(/const records=\[([^\n]*)\];/);
 if(!match)throw Error('CLOSE_REVIEW_RECORDS_ANCHOR_MISSING');
 return original.replace(importAnchor,importAnchor+'\n'+importLine).replace(match[0],match[0].replace(/\];$/ ,','+identifier+'];'));
}
export function nextState(date,review,reason,news=[]){
 if(review?.sectors?.length||review?.emptyReason)return {date,status:'published',checkedAt:new Date().toISOString(),reason:review.sectors.length+'개 강세 섹터 LS 표본·당일 기사 대조. Pages 배포는 별도 검증. KRX 독립 교차검증 및 기사 원문 인과관계는 미확인 가능',sources:review.sources.map(s=>s.url).slice(0,5)};
 return {date,status:'pending',checkedAt:new Date().toISOString(),reason:'검증 보류: '+reason+'. 당일 정규장 종가·동반 상승·섹터 관련 기사 등 확인되지 않은 항목은 등록하지 않았습니다.',sources:news.filter(n=>/^https:\/\//.test(n.link)).slice(0,3).map(n=>n.link)};
}
async function checkedFetch(url,mode='json'){
 const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(18000)});
 if(!res.ok)throw Error('SOURCE_HTTP_'+res.status);
 const text=await res.text();if(text.length>5000000)throw Error('SOURCE_TOO_LARGE');
 return mode==='text'?text:JSON.parse(text);
}
export async function main({date=reviewTargetDate(),readData=checkedFetch,readNews=checkedFetch,readNaver=collectNaverSectorNews,rebuild=process.env.REVIEW_REBUILD==='true'}={}){
 if(!iso.test(date)||date>currentDay())throw Error('INVALID_OR_FUTURE_DATE');
 const clock=dateParts(new Date()),time=clock.hour+clock.minute;
 if(process.env.GITHUB_EVENT_NAME==='workflow_run'&&time>='0900'&&time<marketSession(currentDay()).reviewAt)return {status:'not_due',date,changed:false,reason:'17:00 KST 검증 시작 전 · 다음 완료 이벤트에서 재확인'};
 const indexPath=path('src/close-reviews.ts'),index=readFileSync(indexPath,'utf8');
 const reviewPath=path('src/close-review-'+date+'.ts');
 const registered=index.includes('review'+date.replaceAll('-',''));
 const previousDates=[...index.matchAll(/review(\d{8})\b/g)].map(m=>m[1]).filter(d=>d<date.replaceAll('-','')).sort();
 const priorDate=previousDates.at(-1)?.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
 const readReview=key=>{try{const source=readFileSync(path('src/close-review-'+key+'.ts'),'utf8');return JSON.parse(source.slice(source.indexOf('=',source.indexOf('export const'))+1).trim().replace(/;\s*$/,''));}catch{return null;}};
 const prior=priorDate?readReview(priorDate):null;
 let priorWeekday=new Date(date+'T00:00:00Z');do{priorWeekday=new Date(+priorWeekday-86400000);}while([0,6].includes(priorWeekday.getUTCDay()));
 const previousTradingCandidate=priorWeekday.toISOString().slice(0,10);
 let previous=null;
 if(registered&&existsSync(reviewPath)){
  try{const source=readFileSync(reviewPath,'utf8');const body=source.slice(source.indexOf('=',source.indexOf('export const'))+1).trim().replace(/;\s*$/,'');previous=JSON.parse(body);}catch{}
 }
 // Retry partially populated automated records; preserve legacy/manual records and full reviews.
 if(registered&&!rebuild&&(!previous||previous.summary?.includes('충족 섹터 없음'))){console.log('SECTOR_ALREADY_PUBLISHED '+date);return {status:'already_published',date};}
 let review=null,headlines=[],reason='당일 종가 또는 기사 검증에 필요한 자료 부족';
 try{
  const dashboard=await readData(API+'?date='+date);
  const snapshot=dashboard?.snapshots?.find(s=>s.date===date);
  if(!snapshot)throw Error('LS_SAME_DAY_SNAPSHOT_MISSING');
  const curated=JSON.parse(readFileSync(path('src/data/stock-map.json'),'utf8'));
  const reviewed=JSON.parse(readFileSync(path('src/data/stock-sector-reviews.json'),'utf8'));
  const verified=JSON.parse(readFileSync(path('src/data/stock-map-verified.json'),'utf8'));
  const shared=JSON.parse(readFileSync(path('src/data/stock-sector-overrides.json'),'utf8'));
  const entries=new Map([...verified.entries,...reviewed,...curated].map(row=>[row.symbol,row]));
  const catalog=applySharedSectorEdits([...entries.values()],shared.entries);
  let google=[];
  try{google=parseNews(await readNews(reviewNewsUrl(date),'text'),date);}catch{console.log('GOOGLE_SECTOR_NEWS_UNAVAILABLE');}
  const candidates=selectLeaders(snapshot,catalog,{coRise:true,limit:20});
  const queries=[...candidates.map(g=>g.name),...candidates.slice(0,10).map(g=>g.stocks.slice().sort((a,b)=>b.turnoverKRW-a.turnoverKRW)[0].name)];
  let naver={status:'unavailable',items:[]};try{naver=await readNaver(date,queries);}catch{console.log('NAVER_SECTOR_NEWS_UNAVAILABLE');}
  console.log('NAVER_SECTOR_NEWS status='+naver.status+' count='+naver.items.length);
  let ls=[];try{const data=await readData('https://market-note-ls-api.kby0991.workers.dev/api/sector-stock-news?date='+date);ls=(data.items||[]).filter(n=>n.provider==='LS증권 종목뉴스'&&n.day===date&&typeof n.id==='string');}catch{console.log('LS_STOCK_NEWS_UNAVAILABLE');}
  headlines=mergeSectorNews(naver.items,ls,google);
  if(!headlines.length)throw Error('TRUSTED_SAME_DAY_NEWS_MISSING');
  const candidate=prepareEditorial(date,snapshot,headlines,catalog);
  for(const sector of candidate.sectors){if(priorDate===previousTradingCandidate&&prior?.sectors?.some(s=>s.name===sector.name)){sector.status='HOT';sector.kind='정규장 LS 표본 + 당일 매체 기사 · 직전 평일 연속 선정';sector.change=priorDate+' 및 '+date+' 연속 선정. 동일 구성종목 수급·거래대금 증감률은 미확인.';}else if(priorDate===previousTradingCandidate&&prior&&!prior.sectors?.some(s=>s.name===sector.name)&&previousDates.slice(-20).some(d=>readReview(d.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'))?.sectors?.some(s=>s.name===sector.name))){sector.status='RE';sector.change='과거 캘린더 선정 이력 있음. 직전 등록 거래일 미선정 후 재부각(정량 비교 미확인).';}}
  if(candidate.sectors.length)review=candidate;
  else if(!candidates.length)review={...candidate,emptyReason:'마감 후 LS 표본에서 동반 강세 조건을 충족한 섹터 없음',summary:'검증 완료 · 표본 내 동반 강세 조건 충족 섹터 없음'};
  else reason='LS 표본 동반 상승과 당일 신뢰매체 기사를 동시에 충족한 섹터 없음';
 }catch(e){reason=e instanceof Error?e.message:'EDITORIAL_VERIFICATION_FAILED';}
 // A transient failure or fewer validated sectors must never overwrite a published review.
 if(registered&&previous&&(!review||review.sectors.length<previous.sectors.length||JSON.stringify(review)===JSON.stringify(previous))){
  console.log('SECTOR_ALREADY_PUBLISHED '+date+'; no safe improvement');
  return {status:'already_published',date};
 }
 const status=nextState(date,review,reason,headlines);
 const statusPath=path('public/sector-review-status.json');
 // Pending reviews are not treated as published; reruns may strengthen evidence.
 if(review){
  if(existsSync(reviewPath)&&!rebuild&&!registered)throw Error('REVIEW_FILE_EXISTS_WITHOUT_INDEX');
  writeFileSync(reviewPath,"import type {CloseReview} from './close-reviews';\n// Verified same-day LS quote sample + dated news headlines; missing measurements are not inferred.\nexport const review"+date.replaceAll('-','')+":CloseReview="+JSON.stringify(review,null,2)+";\n");
  writeFileSync(indexPath,updateIndex(index,date));
 }
 // Stable pending records do not cause repeated commits at each retry.
 const old=existsSync(statusPath)?JSON.parse(readFileSync(statusPath,'utf8')):null;
 if(!review&&old?.date===date&&old?.status==='pending'&&old?.reason===status.reason){
  console.log('SECTOR_NO_CHANGE '+date);return {status:'pending',date,reason:status.reason,changed:false};
 }
 writeFileSync(statusPath,JSON.stringify(status,null,2)+'\n');
 console.log('SECTOR_REVIEW_RESULT '+JSON.stringify({date,status:status.status,sectors:review?.sectors?.length||0,reason:status.reason}));
 return {status:status.status,date,reason:status.reason,changed:true};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])main({date:process.env.REVIEW_DATE||reviewTargetDate()}).then(result=>{
 mkdirSync(path('work/'),{recursive:true});
 writeFileSync(path('work/sector-calendar-result.json'),JSON.stringify({...result,invokedAt:new Date().toISOString()},null,2)+'\n');
 console.log('SECTOR_RUN_OUTCOME '+JSON.stringify(result));
}).catch(e=>{console.error('SECTOR_REVIEW_PIPELINE_FAILED',e.message);process.exitCode=1;});



