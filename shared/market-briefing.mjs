import {getSector} from './sector-classification.mjs';
const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'});
export const briefingDay=value=>dayFormat.format(new Date(value));
const stamp=value=>Number.isFinite(Date.parse(value))?Date.parse(value):0;
export const safeLink=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}};
const fund=/^(?:KODEX|TIGER|ACE|RISE|PLUS|SOL|HANARO|KIWOOM|KOSEF|TIMEFOLIO|1Q|WOORI|HK|BNK)|ETF|ETN|스팩|SPAC|레버리지|인버스/i;
export function briefingStocks(snap){const funds=new Set((snap?.etfs||[]).map(s=>s.symbol));return (snap?.stocks||[]).filter(s=>/^[0-9A-Z]{6}$/.test(s.symbol)&&!funds.has(s.symbol)&&!['ETF','ETN'].includes(s.instrumentType)&&!fund.test(s.name)&&!/(?:우|우B|우C|우선주)$/.test(s.name)&&Number.isFinite(s.changePct)&&Number.isFinite(s.turnoverKRW)&&s.turnoverKRW>=0);}
// 상장 2주(14일) 안 종목(snap.newListed: 이름 목록)은 원래 섹터 합계·등락률에 넣지 않습니다. 화면에서는 '신규상장'으로 따로 묶습니다.
export function briefingSectors(snap){
 const fresh=new Set(snap?.newListed||[]),groups=new Map();for(const stock of briefingStocks(snap)){if(fresh.has(stock.name))continue;const name=getSector(stock);if(!name)continue;const g=groups.get(name)||[];g.push(stock);groups.set(name,g);}
 return [...groups].map(([name,items])=>({name,count:items.length,change:items.reduce((n,s)=>n+s.changePct,0)/items.length,turnover:items.reduce((n,s)=>n+s.turnoverKRW,0),leaders:items.sort((a,b)=>b.turnoverKRW-a.turnoverKRW).slice(0,3)})).sort((a,b)=>b.change-a.change||b.turnover-a.turnover).map((s,i)=>({...s,rank:i+1}));
}
export function briefingObservation(snap){if(!snap||!stamp(snap.stockAsOf||snap.asOf))return null;return {date:snap.date,asOf:snap.stockAsOf||snap.asOf,metrics:Object.fromEntries(['kospi','kosdaq','kospiChangePct','kosdaqChangePct'].filter(k=>typeof snap.metrics?.[k]==='number'&&Number.isFinite(snap.metrics[k])).map(k=>[k,snap.metrics[k]])),leaders:briefingStocks(snap).sort((a,b)=>b.turnoverKRW-a.turnoverKRW).slice(0,10),sectors:briefingSectors(snap).slice(0,10)};}
export function observationChanges(previous,current){
 if(!previous||!current||previous.date!==current.date||stamp(previous.asOf)>=stamp(current.asOf))return null;
 const old=new Map(previous.leaders.map((s,i)=>[s.symbol,{...s,rank:i+1}]));const priorSectors=new Map(previous.sectors.map(s=>[s.name,s]));
 return {from:previous.asOf,to:current.asOf,minutes:Math.round((stamp(current.asOf)-stamp(previous.asOf))/60000),stocks:current.leaders.map((s,i)=>{const p=old.get(s.symbol);return {...s,rank:i+1,previousRank:p?.rank??null,rankChange:p?p.rank-i-1:null,turnoverDelta:p&&s.turnoverKRW>=p.turnoverKRW?s.turnoverKRW-p.turnoverKRW:null};}).filter(s=>s.previousRank===null||s.rankChange!==0||s.turnoverDelta>0),sectors:current.sectors.map(s=>({...s,previousRank:priorSectors.get(s.name)?.rank??null})).filter(s=>s.rank!==s.previousRank)};
}
export const marketNewsRelevant=row=>/증시|코스피|코스닥|주가|증권|상장|공시|실적|반도체|엔비디아|하이닉스|삼성전자|테슬라|알리바바|텐센트|샤오미|뉴욕|월가|금리|국채|채권|인플레이션|환율|데이터센터|전력|방산|배터리|로봇|수주.{0,15}계약|공급계약|ETF|FOMC|CPI|PPI|고용보고서|나스닥|S&P|다우|관세|원유|LNG운반선|AI주/i.test(row?.headline||'');
const headlineText=s=>String(s||'').replace(/&(?:amp;)?quot;/g,'\"').replace(/&(?:amp;)?apos;|&#39;|&#x27;/g,"'").replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/<[^>]*>/g,'').trim();
const tokens=s=>new Set(s.toLowerCase().replace(/\[[^\]]*\]/g,' ').replace(/[^a-z0-9가-힣]+/g,' ').split(' ').filter(t=>t.length>1));
const similarity=(a,b)=>{const x=tokens(a),y=tokens(b);const intersection=[...x].filter(t=>y.has(t)).length;return intersection/(x.size+y.size-intersection||1);};
const themes=[['전력·에너지',/전력|전선|원전|에너지|태양광|ESS|LNG/i],['반도체',/반도체|HBM|메모리|엔비디아|하이닉스|삼성전자|MLCC/i],['AI·데이터센터',/인공지능|데이터센터|AI\b/i],['로봇',/로봇|휴머노이드/i],['방산',/방산|방위|미사일/i],['바이오',/바이오|임상|신약|제약/i],['정책·수급',/코스피|코스닥|증시|금리|관세|정책/i]];
export function groupBriefingNews(rows,{date,cutoff,registry=[]}={}){
 const end=stamp(cutoff||date+'T23:59:59+09:00'),start=end-4*86400000,groups=[];
 for(const raw of [...rows].filter(Boolean).sort((a,b)=>stamp(b.published)-stamp(a.published))){
  const row={...raw,headline:headlineText(raw.headline)};
  if(!marketNewsRelevant(row)||!row||typeof row.headline!=='string'||row.headline.length<9||row.headline.length>240||!safeLink(row.link)||!stamp(row.published)||stamp(row.published)>end||stamp(row.published)<start)continue;
  const old=groups.find(g=>g.articles.some(n=>n.link===row.link||similarity(n.headline,row.headline)>=.55));if(old){if(!old.articles.some(n=>n.link===row.link))old.articles.push(row);if(stamp(row.published)<stamp(old.firstPublished))old.firstPublished=row.published;continue;}
  const text=row.headline+' '+(row.description||''),matched=registry.filter(s=>s.name?.length>=2&&text.toLowerCase().includes(s.name.toLowerCase()));
  groups.push({id:row.link,title:row.headline,theme:matched[0]?.sector||themes.find(([,re])=>re.test(text))?.[0]||'시장·기업',firstPublished:row.published,articles:[row],related:matched.slice(0,5).map(s=>({symbol:s.symbol,name:s.name,sector:s.sector})),materialStatus:'재료 구분 보류'});
 }
 return groups.slice(0,30);
}
export function upcomingEvents(events,date,now=Date.now()){
 return events.filter(e=>e&&safeLink(e.sourceUrl)&&typeof e.title==='string'&&stamp(e.at)&&briefingDay(e.at)>=date&&stamp(e.at)>=Math.max(Date.parse(date+'T00:00:00+09:00'),date===briefingDay(now)?+now:0)&&stamp(e.at)<Date.parse(date+'T00:00:00+09:00')+31*86400000).sort((a,b)=>stamp(a.at)-stamp(b.at)).map(e=>({...e,days:Math.round((Date.parse(briefingDay(e.at)+'T00:00:00Z')-Date.parse(date+'T00:00:00Z'))/86400000)}));
}
export function closingCandidates(snap){return briefingStocks(snap).filter(s=>s.turnoverKRW>=2000e8&&s.changePct>=4).sort((a,b)=>(a.sector||'').localeCompare(b.sector||'')||b.turnoverKRW-a.turnoverKRW);}
export function parseBlsCalendar(text){
 const unfolded=String(text).replace(/\r?\n[ \t]/g,'');if(!unfolded.includes('BEGIN:VCALENDAR'))throw Error('BLS_CALENDAR_FORMAT');const events=[];
 for(const block of unfolded.split('BEGIN:VEVENT').slice(1)){const title=block.match(/\nSUMMARY:(.+)/)?.[1]?.trim(),date=block.match(/\nDTSTART(?:;TZID=([^:\r\n]+))?:(\d{8})T(\d{6})(Z?)/);if(!title||!date)continue;const topic=[[/Employment Situation/i,'미국 고용보고서','금리·성장주'],[/Consumer Price Index/i,'미국 소비자물가(CPI)','금리·성장주'],[/Producer Price Index/i,'미국 생산자물가(PPI)','금리·원가'],[/Job Openings/i,'미국 구인·이직(JOLTS)','금리·고용']].find(([re])=>re.test(title));if(!topic)continue;
  const y=+date[2].slice(0,4),m=+date[2].slice(4,6)-1,d=+date[2].slice(6,8),h=+date[3].slice(0,2),min=+date[3].slice(2,4);let utc=Date.UTC(y,m,d,h,min);if(!date[4]){if(date[1]!=='America/New_York'&&date[1]!=='US/Eastern'&&date[1]!=='US-Eastern')continue;for(let i=0;i<2;i++){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',hourCycle:'h23',timeZoneName:'shortOffset'}).formatToParts(new Date(utc)).map(p=>[p.type,p.value]));const offset=Number(parts.timeZoneName.replace('GMT',''));utc=Date.UTC(y,m,d,h-offset,min);}}
  events.push({id:'bls-'+topic[1]+'-'+date[2],title:topic[1],at:new Date(utc).toISOString(),category:'경제지표',sectors:topic[2],importance:'높음',source:'미국 BLS',sourceUrl:'https://www.bls.gov/schedule/news_release/bls.ics'});
 }return events;
}

// Retain the sampling cadence, but compare against an hour-old observation.
export function hourlyBriefingChanges(history,current){
 if(!current)return null;
 const at=stamp(current.asOf),target=at-60*60000;
 const previous=history.filter(p=>p?.date===current.date&&stamp(p.asOf)>0&&stamp(p.asOf)<=target&&at-stamp(p.asOf)<=65*60000).sort((a,b)=>stamp(b.asOf)-stamp(a.asOf))[0];
 return previous?observationChanges(previous,current):null;
}


// Fixed KST :00/:30 slots. Never borrow future or more than five-minute-old data.
export function halfHourlyBriefingChanges(history,current){
 if(!current)return null;
 const end=Math.floor(stamp(current.asOf)/1800000)*1800000,start=end-1800000;
 const samples=[...(history||[]),current].filter(p=>p?.date===current.date&&stamp(p.asOf)>0);
 const pick=target=>samples.filter(p=>stamp(p.asOf)<=target&&target-stamp(p.asOf)<=300000).sort((a,b)=>stamp(b.asOf)-stamp(a.asOf))[0];
 const before=pick(start),after=pick(end);
 if(!before||!after||briefingDay(start)!==current.date)return null;
 const result=observationChanges(before,after);
 return result?{...result,from:new Date(start).toISOString(),to:new Date(end).toISOString(),minutes:30,observedFrom:before.asOf,observedTo:after.asOf}:null;
}


export function intradayBriefingCandidates(snap){
 return briefingStocks(snap).filter(s=>s.turnoverKRW>=1500e8&&s.changePct>=4).sort((a,b)=>(a.sector||a.themes?.[0]||'미분류').localeCompare(b.sector||b.themes?.[0]||'미분류','ko')||b.turnoverKRW-a.turnoverKRW);
}
export function closingHighCandidates(snap,highlights=[]){
 const verified=new Map(highlights.filter(h=>h.date===snap?.date&&safeLink(h.sourceUrl)&&h.closingVerified===true&&(h.isClosing52WeekHigh===true||h.isClosingAllTimeHigh===true||h.isLimitUp===true)).map(h=>[h.symbol,h]));
 return briefingStocks(snap).filter(s=>s.turnoverKRW>=100e8&&verified.has(s.symbol)).map(s=>{const h=verified.get(s.symbol);return {...s,is52WeekHigh:h.isClosing52WeekHigh===true,isAllTimeHigh:h.isClosingAllTimeHigh===true,isLimitUp:h.isLimitUp===true,highSourceUrl:h.sourceUrl};}).sort((a,b)=>(a.sector||a.themes?.[0]||'미분류').localeCompare(b.sector||b.themes?.[0]||'미분류','ko')||b.turnoverKRW-a.turnoverKRW);
}
