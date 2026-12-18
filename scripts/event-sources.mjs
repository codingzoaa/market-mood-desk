import {JSDOM} from 'jsdom';
const txt=e=>e?.textContent?.replace(/\s+/g,' ').trim()||'';
const doc=s=>new JSDOM(s).window.document;
const dateRE=/\b20\d{2}-\d{2}-\d{2}\b/g;
export const eventSources={bok:'https://www.bok.or.kr/portal/stats/statsPublictSchdul/listCldr.do?menuNo=200775',bea:'https://www.bea.gov/news/schedule',ipo:'https://kind.krx.co.kr/listinvstg/pubofrprogcom.do?method=searchPubofrProgComMain',ir:'https://kind.krx.co.kr/corpgeneral/irschedule.do?method=searchIRScheduleMain'};
function make(id,title,at,category,source,sourceUrl,dateOnly=false,importance='보통'){return {id,title:title.slice(0,150),at,category,source,sourceUrl,dateOnly,importance,sectors:category==='경제지표'?'금리·환율·시장 전체':'관련 종목'};}
export function parseBok(text){return [...doc(text).querySelectorAll('tr')].flatMap(row=>{const cells=[...row.querySelectorAll('td')].map(txt);if(!/^20\d{2}-\d{2}-\d{2}$/.test(cells[0]||'')||!/^\d{1,2}:\d{2}$/.test(cells[1]||'')||!cells[2])return [];const at=cells[0]+'T'+cells[1].padStart(5,'0')+':00+09:00';return [make('bok-'+cells[0]+'-'+cells[2],cells[2],at,'경제지표','한국은행',eventSources.bok,false,/GDP|국내총생산|물가|국민소득/.test(cells[2])?'높음':'보통')];});}
export function easternTime(year,month,day,hour,minute){let utc=Date.UTC(year,month,day,hour,minute);for(let i=0;i<3;i++){const offset=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',timeZoneName:'shortOffset'}).formatToParts(new Date(utc)).find(p=>p.type==='timeZoneName').value;utc=Date.UTC(year,month,day,hour-Number(offset.replace('GMT','')),minute);}return new Date(utc).toISOString();}
export function parseBea(text){const d=doc(text),year=Number(txt(d.querySelector('th')).match(/20\d{2}/)?.[0]),months=['January','February','March','April','May','June','July','August','September','October','November','December'];if(!year)return [];return [...d.querySelectorAll('tr')].flatMap(row=>{const day=txt(row.querySelector('.release-date')).match(/(\w+) (\d+)/),clock=txt(row.querySelector('.scheduled-date small')).match(/(\d+):(\d+)\s*(AM|PM)/),title=txt(row.querySelector('.release-title'));if(!day||!clock||!title||months.indexOf(day[1])<0)return [];const at=easternTime(year,months.indexOf(day[1]),+day[2],+clock[1]%12+(clock[3]==='PM'?12:0),+clock[2]);return [make('bea-'+at+'-'+title,/^GDP/.test(title)?'미국 GDP · '+title.replace(/^GDP,?\s*/, ''):/^Personal Income and Outlays/.test(title)?'미국 개인소비지출(PCE) · '+title.replace('Personal Income and Outlays, ',''):title,at,'경제지표','미국 BEA',eventSources.bea,false,/^GDP|^Personal Income and Outlays/.test(title)?'높음':'보통')];});}
export function parseIpo(text){return [...doc(text).querySelectorAll('tbody tr')].flatMap(row=>{const cells=[...row.querySelectorAll('td')];if(cells.length<9)return [];const company=txt(cells[0]);const events=[];for(const [col,kind]of [[2,'수요예측'],[3,'공모청약'],[4,'납입'],[7,'상장 예정']]){const dates=txt(cells[col]).match(dateRE)||[];dates.forEach((date,i)=>{const label=dates.length>1?(i===0?' 시작':' 종료'):'';events.push(make('kind-ipo-'+company+'-'+kind+'-'+i,company+' · '+kind+label,date+'T12:00:00+09:00','공모','KRX KIND',eventSources.ipo,true,/청약|상장/.test(kind)?'높음':'보통'));});}return events;});}
export function parseIrPopup(text,id){const d=doc(text),fields=new Map([...d.querySelectorAll('th')].map(th=>[txt(th),txt(th.nextElementSibling)])),name=fields.get('회사명'),date=fields.get('일자'),clock=fields.get('시작시간')?.match(/(\d{1,2})\s*:\s*(\d{2})/),content=(fields.get('제목')||'')+' '+(fields.get('내용')||'');if(!name||!/^20\d{2}-\d{2}-\d{2}$/.test(date||''))return null;const earnings=/실적|결산|earnings/i.test(content),category=earnings?'실적':'종목';return make('kind-ir-'+id,name+' · '+(earnings?'실적 설명회':'기업 IR')+' · '+(fields.get('제목')||''),date+'T'+(clock?clock[1].padStart(2,'0')+':'+clock[2]:'12:00')+':00+09:00',category,'KRX KIND','https://kind.krx.co.kr/corpgeneral/irschedule.do?method=searchIRSchedulePopup&irSeq='+id,!clock,earnings?'높음':'보통');}

// US earnings (large caps) from Nasdaq's public earnings calendar, and FOMC decisions from the Federal Reserve calendar.
const KO_US={NVDA:'엔비디아',AAPL:'애플',MSFT:'마이크로소프트',GOOGL:'알파벳',GOOG:'알파벳',AMZN:'아마존',META:'메타',TSLA:'테슬라',AVGO:'브로드컴',ORCL:'오라클',MU:'마이크론',AMD:'AMD',INTC:'인텔',NFLX:'넷플릭스',COST:'코스트코',WMT:'월마트',ADBE:'어도비',CRM:'세일즈포스',NKE:'나이키',FDX:'페덱스',JPM:'JP모건',GS:'골드만삭스',MS:'모건스탠리',BAC:'뱅크오브아메리카',QCOM:'퀄컴',PLTR:'팔란티어',LLY:'일라이릴리',ACN:'액센츄어',GIS:'제너럴밀스',KMX:'카맥스',CCL:'카니발',PAYX:'페이첵스',LEN:'레나',TSM:'TSMC'};
export function parseNasdaqEarnings(body,date,{minCap=30e9,max=12}={}){
 const rows=body?.data?.rows;if(!Array.isArray(rows))throw Error('EARNINGS_SHAPE');
 const [y,m,d]=date.split('-').map(Number);
 return rows.map(r=>({...r,cap:Number(String(r.marketCap||'').replace(/[^0-9.]/g,''))})).filter(r=>/^[A-Z.]{1,6}$/.test(r.symbol||'')&&r.cap>=minCap).sort((a,b)=>b.cap-a.cap).slice(0,max).map(r=>{
  const pre=r.time==='time-pre-market',post=r.time==='time-after-hours',name=KO_US[r.symbol]||String(r.name||r.symbol).replace(/,? (Inc|Corp|Corporation|Ltd|plc|Co)\.?$/i,'').slice(0,40);
  const eps=/^\(?\$?-?[0-9.]+\)?$/.test(String(r.epsForecast||'').trim())?' · EPS 예상 '+String(r.epsForecast).trim():'';
  const at=easternTime(y,m-1,d,pre?8:post?16:12,pre?0:post?5:0);
  const fc=epsNum(r.epsForecast),act=epsNum(r.eps??r.epsActual),metrics=[fc,act].some(v=>v!=null)?[{name:EPS_NAME,previous:null,forecast:fc,actual:act,unit:null,source:'Nasdaq 실적 일정'}]:null;
  return withMetrics(metrics,make('us-earn-'+r.symbol+'-'+date.replaceAll('-',''),'미국 실적 · '+name+' ('+r.symbol+') · '+(pre?'장 시작 전':post?'장 마감 후':'시각 미정')+eps,at,'실적','Nasdaq 실적 일정','https://www.nasdaq.com/market-activity/stocks/'+r.symbol.toLowerCase()+'/earnings',!(pre||post),r.cap>=200e9?'높음':'보통'));});}
// "$1.23" / "($0.05)" -> number; anything else -> null
export function epsNum(v){const t=String(v??'').trim();if(!/^\(?-?\$?-?[0-9]*\.?[0-9]+\)?$/.test(t))return null;const n=Number(t.replace(/[()$]/g,''));return Number.isFinite(n)?(/^\(/.test(t)?-Math.abs(n):n):null;}
function withMetrics(metrics,e){return metrics?{...e,metrics}:e;}
export const EPS_NAME='EPS (달러, 이전=전분기)';
// Latest quarter reported before `date` (YYYY-MM-DD) from Nasdaq's earnings-surprise table.
export function prevQuarterEps(body,date){const rows=body?.data?.earningsSurpriseTable?.rows;if(!Array.isArray(rows))return null;
 const iso=v=>{const m=String(v||'').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);return m?m[3]+'-'+m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0'):null};
 const r=rows.map(x=>({d:iso(x.dateReported),v:epsNum(x.eps)})).filter(x=>x.d&&x.d<date&&x.v!=null).sort((a,b)=>b.d.localeCompare(a.d))[0];return r?r.v:null;}
// Dates (Eastern, YYYY-MM-DD) that a run re-reads from Nasdaq; earlier US earnings are kept from the previous briefing.
export function usEarnDates({now=new Date(),from=-1,days=8}={}){const out=[];for(let i=from;i<days;i++){const date=new Date(+now+i*86400000).toISOString().slice(0,10),wd=new Date(date+'T12:00:00Z').getUTCDay();if(wd!==0&&wd!==6)out.push(date);}return out;}
import {koProfile} from '../shared/us-profile.mjs';
export {koProfile};
export async function collectUSEarnings({now=new Date(),fetchImpl=fetch,days=8,from=-1,profiles=new Map(),prevQ=new Map()}={}){
 const events=[];let ok=0;
 for(const date of usEarnDates({now,from,days})){
  try{const r=await fetchImpl('https://api.nasdaq.com/api/calendar/earnings?date='+date,{headers:{'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) MarketNote calendar','Accept':'application/json'},signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('HTTP');events.push(...parseNasdaqEarnings(await r.json(),date));ok++;}catch{}}
 const syms=[...new Set(events.map(e=>e.id.split('-')[2]))],need=syms.filter(x=>!profiles.has(x));
 for(let i=0;i<need.length;i+=4)await Promise.allSettled(need.slice(i,i+4).map(async sym=>{try{const r=await fetchImpl('https://api.nasdaq.com/api/company/'+sym+'/company-profile',{headers:{'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) MarketNote calendar','Accept':'application/json'},signal:AbortSignal.timeout(15000)});if(!r.ok)return;const d=(await r.json())?.data;const p=koProfile({sector:d?.Sector?.value,industry:d?.Industry?.value});if(p?.ko)profiles.set(sym,p);}catch{}}));
 for(const e of events){const p=profiles.get(e.id.split('-')[2]);if(p)e.profile=p.industry||p.sector?koProfile(p):p;}
 // Previous-quarter EPS: one request per symbol, only for dates this run re-reads and only once per event (kept from the last briefing after that).
 const fresh=new Set(usEarnDates({now,from:-1,days})),day=e=>e.id.split('-').at(-1).replace(/(\d{4})(\d{2})(\d{2})/,'$1-$2-$3'),sym=e=>e.id.split('-')[2],sur=new Map();
 const needQ=[...new Set(events.filter(e=>fresh.has(day(e))&&!prevQ.has(e.id)).map(sym))];
 for(let i=0;i<needQ.length;i+=4)await Promise.allSettled(needQ.slice(i,i+4).map(async s=>{try{const r=await fetchImpl('https://api.nasdaq.com/api/company/'+s+'/earnings-surprise',{headers:{'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) MarketNote calendar','Accept':'application/json'},signal:AbortSignal.timeout(15000)});if(r.ok)sur.set(s,await r.json());}catch{}}));
 for(const e of events){const q=prevQ.has(e.id)?prevQ.get(e.id):sur.has(sym(e))?prevQuarterEps(sur.get(sym(e)),day(e)):null;if(q==null)continue;if(e.metrics)e.metrics[0].previous=q;else e.metrics=[{name:EPS_NAME,previous:q,forecast:null,actual:null,unit:null,source:'Nasdaq 실적 일정'}];}
 return {events,status:ok?'ready':'delayed'};}
export function parseFomc(text,year){
 const out=[],re=new RegExp(year+' FOMC Meetings([\\s\\S]*?)(?:'+(year-1)+' FOMC Meetings|$)'),blk=(text.match(re)||[])[1]||'';
 const months=['january','february','march','april','may','june','july','august','september','october','november','december'];
 for(const m of blk.matchAll(/fomc-meeting__month[^>]*>\s*<strong>([A-Za-z\/]+)<\/strong>[\s\S]*?fomc-meeting__date[^>]*>\s*([0-9]+)(?:-([0-9]+))?/g)){
  const ms=m[1].toLowerCase().split('/'),mon=m[3]&&+m[3]<+m[2]?ms.at(-1):ms[0],mi=months.findIndex(x=>x.startsWith(mon.slice(0,3))),day=+(m[3]||m[2]);if(mi<0||!day)continue;
  const at=easternTime(year,mi,day,14,0);out.push(make('fomc-'+year+String(mi+1).padStart(2,'0')+String(day).padStart(2,'0'),'미국 FOMC 금리 결정',at,'경제지표','미 연준(FOMC)','https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm',false,'높음'));}
 return out;}
export async function collectOfficialEvents({now=new Date(),fetchImpl=fetch,profiles=new Map(),usFrom=-1,prevQ=new Map()}={}){
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(now),month=day.slice(0,7),events=[],status={};
 async function get(url){const r=await fetchImpl(url,{headers:{'User-Agent':'MarketNote official calendar collector'},signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('EVENT_SOURCE_HTTP');const text=await r.text();if(text.length>2500000)throw Error('EVENT_SOURCE_SIZE');return text;}
 try{const html=await get('https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm'),y=+day.slice(0,4),rows=[...parseFomc(html,y),...parseFomc(html,y+1)].filter(e=>Date.parse(e.at)>+now-60*86400000&&Date.parse(e.at)<+now+200*86400000);if(!rows.length)throw Error('EMPTY');events.push(...rows);status.fomc='ready';}catch{status.fomc='delayed';}
 {const us=await collectUSEarnings({now,fetchImpl,profiles,from:usFrom,prevQ});events.push(...us.events);status.usEarnings=us.status;}
 await Promise.allSettled([['bea',eventSources.bea,parseBea],['ipo','https://kind.krx.co.kr/listinvstg/pubofrprogcom.do?'+new URLSearchParams({method:'searchPubofrProgComSub',forward:'pubofrprogcom_sub',currentPageSize:'100',pageIndex:'1',fromDate:new Date(+now-100*86400000).toISOString().slice(0,10),toDate:day}),parseIpo]].map(async([id,url,parse])=>{try{const rows=parse(await get(url));if(!rows.length)throw Error('EMPTY');events.push(...rows);status[id]='ready';}catch{status[id]='delayed';}}));
 // KIND IR(실적 설명회) 일정은 통합일정에서 제외합니다.
 return {events:events.filter(e=>Number.isFinite(Date.parse(e.at))&&(e.at.slice(0,10)>=day||e.id.startsWith('us-earn-'))&&Date.parse(e.at)<+now+60*86400000),status};
}

export function parseBlsMonth(text,year,month){
 const topics=[[/^Employment Situation/i,'미국 고용보고서','금리·성장주'],[/^Consumer Price Index/i,'미국 소비자물가(CPI)','금리·성장주'],[/^Producer Price Index/i,'미국 생산자물가(PPI)','금리·원가'],[/^Job Openings/i,'미국 구인·이직(JOLTS)','금리·고용']];
 return [...doc(text).querySelectorAll('tr')].flatMap(row=>{const date=txt(row.querySelector('.date-cell')),clock=txt(row.querySelector('.time-cell')).match(/(\d+):(\d+)\s*(AM|PM)/),title=txt(row.querySelector('.desc-cell')),topic=topics.find(([re])=>re.test(title));const parsed=new Date(date+' 12:00:00 GMT');if(!clock||!topic||!Number.isFinite(+parsed)||parsed.getUTCFullYear()!==year||parsed.getUTCMonth()+1!==month)return [];const dateKey=parsed.toISOString().slice(0,10).replaceAll('-','');return [make('bls-'+topic[1]+'-'+dateKey,topic[1],easternTime(year,month-1,parsed.getUTCDate(),+clock[1]%12+(clock[3]==='PM'?12:0),+clock[2]),'경제지표','미국 BLS','https://www.bls.gov/schedule/'+year+'/'+String(month).padStart(2,'0')+'_sched_list.htm',false,'높음')];});
}
export async function collectBlsMonths({now=new Date(),fetchImpl=fetch}={}){const events=[],status={};await Promise.allSettled([0,1].map(async delta=>{const d=new Date(now);d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+delta);const y=d.getUTCFullYear(),m=d.getUTCMonth()+1,key=y+'-'+String(m).padStart(2,'0');try{const r=await fetchImpl('https://www.bls.gov/schedule/'+y+'/'+String(m).padStart(2,'0')+'_sched_list.htm',{signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error();const rows=parseBlsMonth(await r.text(),y,m);if(!rows.length)throw Error();events.push(...rows);status[key]='ready';}catch{status[key]='delayed';}}));return {events,status};}
