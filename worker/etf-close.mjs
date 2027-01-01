// 장 막판 강한 ETF: 정규장 마지막 30분 등락률입니다. 장중(개장 35분 뒤~막판 전)에는 최근 30분 등락률이고 live로 표시합니다.
// 값은 Yahoo spark(5분봉, 한 번에 20종목)로 받고, 서머타임과 조기 폐장은 Yahoo가 주는 그날 정규장 종료 시각을 따릅니다.
import {overlapDups} from './etf-overlap.mjs';
export const WINDOW_MIN=30;
const LIST={
 index:'SPY S&P500|QQQ 나스닥100|VOO S&P500|IVV S&P500|VTI 미국 전체|DIA 다우30|IWM 러셀2000 중소형|RSP S&P500 동일비중|QQQM 나스닥100|MDY 미국 중형주|IJR 미국 소형주|VUG 미국 성장주|VTV 미국 가치주',
 lev:'TQQQ 나스닥100 3배|SOXL 반도체 3배|SPXL S&P500 3배|UPRO S&P500 3배|QLD 나스닥100 2배|SSO S&P500 2배|TNA 러셀2000 3배|TECL 기술 3배|FAS 금융 3배|LABU 바이오 3배|NVDL 엔비디아 2배|TSLL 테슬라 2배|KORU 한국 3배|YINN 중국 3배|TMF 장기 국채 3배|SQQQ 나스닥100 인버스 3배|SOXS 반도체 인버스 3배|SPXU S&P500 인버스 3배|TZA 러셀2000 인버스 3배|UVXY VIX 선물 1.5배',
 sector:'XLK 기술|XLC 커뮤니케이션|XLY 임의소비재|XLF 금융|XLV 헬스케어|XLI 산업재|XLE 에너지|XLP 필수소비재|XLU 유틸리티|XLB 소재|XLRE 부동산|SMH 반도체|SOXX 반도체|DRAM 메모리 반도체|IGV 소프트웨어|CIBR 사이버보안|XBI 바이오|IBB 바이오 대형주|KRE 지역은행|XHB 주택건설|XRT 소매|ITA 방산·항공우주|JETS 항공사|IYT 운송|XOP 석유·가스 개발|URA 우라늄|TAN 태양광|ICLN 청정에너지|LIT 2차전지·리튬|PAVE 인프라|GRID 전력망|ARKK 혁신기업|BOTZ 로봇·AI|AIQ 인공지능|REMX 희토류|XME 금속·광산|COPX 구리 광산|MAGS 매그니피센트7|QTUM 양자컴퓨터',
 cc:'JEPI S&P500 커버드콜|JEPQ 나스닥 커버드콜|QYLD 나스닥100 커버드콜|XYLD S&P500 커버드콜|SPYI S&P500 커버드콜|QQQI 나스닥100 커버드콜|GPIX S&P500 커버드콜|GPIQ 나스닥100 커버드콜|DIVO 배당주 커버드콜|TLTW 장기 국채 커버드콜',
 div:'SCHD 미국 배당주|VYM 고배당|VIG 배당 성장|DGRO 배당 성장|HDV 고배당 우량주|DVY 고배당|SDY 배당 귀족|NOBL 배당 귀족|SPHD 저변동 고배당|SPYD S&P500 고배당',
 gold:'GLD 금 현물|IAU 금 현물|GLDM 금 현물|SGOL 금 현물|GDX 금 광산|GDXJ 중소형 금 광산',
 cmd:'SLV 은 현물|USO WTI 원유|BNO 브렌트유|UNG 천연가스|DBC 원자재 종합|PDBC 원자재 종합|DBA 농산물|CPER 구리|PPLT 백금|PALL 팔라듐|SIL 은 광산',
 bond:'TLT 미국 장기 국채|IEF 미국 중기 국채|SHY 미국 단기 국채|AGG 미국 종합 채권|BND 미국 종합 채권|LQD 투자등급 회사채|HYG 하이일드 채권|JNK 하이일드 채권|SGOV 초단기 국채|BIL 초단기 국채|TIP 물가연동 국채|EMB 신흥국 채권|MUB 지방채',
 intl:'EWY 한국|FLKR 한국|EWJ 일본|DXJ 일본 환헤지|FXI 중국 대형주|KWEB 중국 인터넷|MCHI 중국|ASHR 중국 본토|EWT 대만|INDA 인도|EWZ 브라질|EWW 멕시코|EWG 독일|EWU 영국|VGK 유럽|EZU 유로존|VEA 선진국|EFA 선진국|VWO 신흥국|EEM 신흥국|VXUS 미국 제외 전세계',
 coin:'IBIT 비트코인|FBTC 비트코인|GBTC 비트코인|BITB 비트코인|BITO 비트코인 선물|ETHA 이더리움|FETH 이더리움|ETHE 이더리움|BSOL 솔라나|XRP 리플'};
export const etfCloseSources=Object.entries(LIST).flatMap(([cat,s])=>s.split('|').map(x=>{const i=x.indexOf(' ');return {id:x.slice(0,i),name:x.slice(i+1),cat};}));
const BY=new Map(etfCloseSources.map(s=>[s.id,s]));
const NY=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}),nyDate=sec=>NY.format(new Date(sec*1000)),r2=v=>Math.round(v*100)/100;
const bars=q=>{const c=q?.close||[],out=[];(q?.timestamp||[]).forEach((t,i)=>{if(Number.isFinite(t)&&Number.isFinite(c[i])&&c[i]>0)out.push([t,c[i]]);});return out.sort((a,b)=>a[0]-b[0]);};
const spark=async(fetch,symbols,range)=>{const q='/v8/finance/spark?symbols='+symbols.join(',')+'&range='+range+'&interval=5m';let err;
 for(const host of ['query1','query2']){const r=await fetch('https://'+host+'.finance.yahoo.com'+q,{redirect:'error',signal:AbortSignal.timeout(18000)});if(r.ok)return r.json();err=Error(r.status===429?'RATE_LIMIT':'HTTP_'+r.status);}
 throw err;};
/** 거래대금(누적 거래량 × 현재가): 거래량 상위 1,500개 ETF를 6번에 나눠 받습니다. 그날 값이 아니면 쓰지 않습니다. */
export async function fetchEtfValues(fetch,date){const out=new Map(),pages=await Promise.all([0,250,500,750,1000,1250].map(async o=>{const r=await fetch('https://query1.finance.yahoo.com/v1/finance/screener/predefined/saved?scrIds=most_actives_etfs&count=250&start='+o,{redirect:'error',signal:AbortSignal.timeout(18000)});if(!r.ok)throw Error('HTTP_'+r.status);return (await r.json())?.finance?.result?.[0]?.quotes||[];}));
 for(const q of pages.flat()){const v=q?.regularMarketVolume*q?.regularMarketPrice;if(v>0&&Number.isFinite(v)&&q.regularMarketTime>0&&nyDate(q.regularMarketTime)===date)out.set(q.symbol,Math.round(v));}
 if(!out.has('SPY'))throw Error('ETF_VALUE');return out;}
/** 어느 구간을 볼지 고릅니다. 오늘 막판 5분을 지났으면 오늘 막판, 개장 35분이 지난 장중이면 최근 30분(live), 아니면 직전 거래일 막판입니다. */
export function closeSession(day5,day1,now){const nowS=+now/1000,B=bars(day5),dates=[...new Set(B.map(b=>nyDate(b[0])))].sort(),end1=Number(day1?.end),cur=Number.isFinite(end1)?nyDate(end1):null;
 if(cur&&dates.includes(cur)&&nowS>=end1-(WINDOW_MIN-5)*60)return {date:cur,end:end1,final:nowS>=end1+600};
 const start1=Number(day1?.start);if(cur&&dates.includes(cur)&&start1>0&&nowS>=start1+(WINDOW_MIN+5)*60&&nowS<end1)return {date:cur,end:Math.floor(nowS/60)*60,final:false,live:true};
 const past=dates.filter(d=>!cur||d<cur).at(-1);if(!past)return null;
 return {date:past,end:B.filter(b=>nyDate(b[0])===past).at(-1)[0]+300,final:true};}
/** 막판 시작 시점의 가격은 그 시각에 끝난 5분봉의 종가입니다. 그 무렵(15분 이내)이나 막판에 체결이 없으면 뺍니다. */
export function closeRow(q,id,ses,s=BY.get(id)){if(!s||q?.symbol!==id)return null;const B=bars(q),from=ses.end-WINDOW_MIN*60,today=B.filter(b=>nyDate(b[0])===ses.date&&b[0]<=ses.end),prev=B.filter(b=>nyDate(b[0])<ses.date).at(-1);
 const ref=today.filter(b=>b[0]+300<=from).at(-1),last=today.at(-1);if(!ref||!prev||ref[0]+300<from-900||last[0]<from)return null;
 return {id,name:s.name,...(s.cat?{cat:s.cat}:{}),price:Math.round(last[1]*1e4)/1e4,late:r2((last[1]/ref[1]-1)*100),day:r2((last[1]/prev[1]-1)*100),at:last[0]};}
export async function fetchEtfClose(fetch,now=new Date(),old=null){const [d5,d1]=await Promise.all([spark(fetch,['SPY'],'5d'),spark(fetch,['SPY'],'1d')]),ses=closeSession(d5?.SPY,d1?.SPY,now);
 if(!ses)throw Error('ETF_SESSION');const same=old?.etfClose?.date===ses.date?old.etfClose:null;if(same?.final&&same.all?.final&&same.all.minKrw===MIN_KRW)return null;
 const ids=etfCloseSources.map(s=>s.id),rows=[];
 for(let i=0;i<ids.length;i+=20){const g=ids.slice(i,i+20),b=await spark(fetch,g,'5d');for(const id of g){const r=closeRow(b?.[id],id,ses);if(r)rows.push(r);}}
 if(rows.length<ids.length*.7||!rows.some(r=>r.id==='SPY'))throw Error('ETF_SHORT');
 const vol=await fetchEtfValues(fetch,ses.date).catch(()=>new Map());for(const r of rows){const v=vol.get(r.id);if(v)r.value=v;}
 const dups=overlapDups(rows.map(r=>r.id),id=>vol.get(id)),lev=new Map();for(const r of rows.filter(r=>r.cat==='lev').sort((a,b)=>(b.value||0)-(a.value||0)))if(lev.has(r.name))dups.add(r.id);else lev.set(r.name,r.id);for(const r of rows)if(dups.has(r.id))r.dup=true;
 // 전 종목 조회는 요청이 300건쯤이라 장중과 막판에는 14분에 한 번(막판이 시작되면 바로 한 번), 마감 뒤에는 확정될 때까지만 합니다. 실패하면 유형별 순위만 저장하고 다음 수집에서 다시 합니다.
 let all=null,allError=null;if(ses.final||!same?.all||same.all.minKrw!==MIN_KRW||same.all.live&&!ses.live||+now-Date.parse(same.all.scannedAt)>=14*60000)try{all=await fetchEtfAll(fetch,ses,now,{vol,krw:old?.daily?.series?.usdKrw?.at(-1)?.close});}catch(e){allError=/^(HTTP_\d+|RATE_LIMIT|ETF_[A-Z_]+)$/.test(e?.message||'')?e.message:'SOURCE_UNAVAILABLE';}
 return {...(all?{all}:{}),...(allError?{allError}:{}),date:ses.date,final:ses.final,...(ses.live?{live:true}:{}),window:WINDOW_MIN,end:new Date(ses.end*1000).toISOString(),asOf:new Date(Math.min(ses.end,Math.max(...rows.map(r=>r.at)))*1000).toISOString(),count:rows.length,rows:rows.map(({at,...r})=>r).sort((a,b)=>b.late-a.late)};}
// ---- 전체 순위: 레버리지를 뺀 미국 상장 ETF 전 종목 ----
export const ETF_LIST_URL='https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqtraded.txt';
export const MIN_KRW=5e9,TOP=10;// 그날 거래대금이 50억 원을 넘는 ETF만 순위에 올립니다.
const minValue=krw=>MIN_KRW/(krw>500&&krw<5000?krw:1350);// 환율을 못 받았을 때만 1,350원으로 계산합니다.
/** 이름으로 배수 상품(1배 초과, 인버스 배수 포함)을 가려냅니다. 1배 인버스와 초단기채(Ultra Short Bond 등)는 레버리지가 아닙니다. */
export const isLeveraged=n=>[...String(n).matchAll(/(?:^|[^\d.])(\d(?:\.\d+)?)\s?x\b/gi)].some(m=>+m[1]>1)||/\bultrapro\b|\bproshares ultra(short)?\b(?![- ]short)|\bleveraged\b(?! loan)|\bleverage etf\b|\bmicrosectors .*-?[23]\W* (long|short|inverse|leveraged)\b|\bweeklypay\b|\b100% .+ and 100%/i.test(n);
export function parseEtfList(text){const L=String(text||'').split(/\r?\n/),h=L[0].split('|'),k=n=>h.indexOf(n),S=k('Symbol'),N=k('Security Name'),E=k('ETF'),T=k('Test Issue');if([S,N,E,T].some(i=>i<0))throw Error('ETF_LIST');
 const out=L.slice(1).map(x=>x.split('|')).filter(c=>c[E]==='Y'&&c[T]==='N'&&/^[A-Z]{1,5}$/.test(c[S])).map(c=>({id:c[S],name:c[N].replace(/\s+/g,' ').trim().slice(0,90)}));if(out.length<3000)throw Error('ETF_LIST');return out;}
/** 순위 후보 하나를 5분봉 거래량까지 확인합니다. 막판 6개 봉 중 3개 이상에 체결이 있어야 하고, 거래대금은 known(그날 전체 거래량 기준)이 있으면 그것을, 없으면 5분봉 합계를 씁니다. 하루 등락률은 Yahoo 전일 종가로 다시 계산합니다. */
export function checkRow(body,row,ses,past,min=minValue(),known=0){const q=body?.chart?.result?.[0],y=q?.indicators?.quote?.[0];if(q?.meta?.symbol!==row.id||!y)return null;let value=0,n=0;
 (q.timestamp||[]).forEach((t,i)=>{const c=y.close?.[i],v=y.volume?.[i];if(!(c>0&&v>0)||nyDate(t)!==ses.date||t>ses.end)return;value+=c*v;if(t>=ses.end-WINDOW_MIN*60&&t<ses.end)n++;});
 value=known||value;if(!(value>min)||n<(ses.final||ses.live?3:1))return null;const prev=Number(q.meta.chartPreviousClose);return {...row,...(!past&&prev>0?{day:r2((row.price/prev-1)*100)}:{}),value:Math.round(value)};}
export async function fetchEtfAll(fetch,ses,now=new Date(),{budget=150000,vol=new Map(),krw=0}={}){const began=Date.now(),late=()=>{if(Date.now()-began>budget)throw Error('ETF_TIMEOUT');},past=nyDate(+now/1000)!==ses.date,range=past?'5d':'1d';
 const res=await fetch(ETF_LIST_URL,{redirect:'error',signal:AbortSignal.timeout(20000)});if(!res.ok)throw Error('HTTP_'+res.status);
 const list=parseEtfList(await res.text()).filter(x=>BY.get(x.id)?.cat!=='lev'&&!isLeveraged(x.name)).map(x=>({...x,name:BY.get(x.id)?.name||x.name})),groups=[],rows=[];for(let i=0;i<list.length;i+=20)groups.push(list.slice(i,i+20));let bad=0;
 for(let i=0;i<groups.length;i+=4){late();const part=await Promise.allSettled(groups.slice(i,i+4).map(async g=>[g,await spark(fetch,g.map(x=>x.id),range)]));
  for(const x of part){if(x.status==='rejected'){if(x.reason?.message==='RATE_LIMIT')throw x.reason;bad++;continue;}const [g,b]=x.value;for(const e of g){const q=b?.[e.id],pc=Number(q?.previousClose);
   // 1일 응답에는 전날 봉이 없어 previousClose를 전날 값으로 넣습니다.
   const w=!past&&pc>0&&q?.timestamp?.length?{...q,timestamp:[q.timestamp[0]-86400,...q.timestamp],close:[pc,...q.close]}:q,r=closeRow(w,e.id,ses,e);if(r)rows.push(r);}}}
 if(bad>groups.length*.05||rows.length<1000)throw Error('ETF_ALL_SHORT');
 // 거래대금을 이미 아는 ETF는 먼저 거르고, 겹치는 묶음은 대표만 남깁니다.
 const min=minValue(krw),dups=overlapDups(rows.map(r=>r.id),id=>vol.get(id)),pool=rows.filter(r=>!dups.has(r.id)&&(!vol.has(r.id)||vol.get(r.id)>min));
 const done=new Map(),rank=async k=>{const L=[...pool].sort((a,b)=>b[k]-a[k]).slice(0,120),out=[];for(let i=0;i<L.length&&out.length<TOP;i+=5){late();const part=L.slice(i,i+5);
   await Promise.all(part.filter(r=>!done.has(r.id)).map(async r=>{const x=await fetch('https://query1.finance.yahoo.com/v8/finance/chart/'+r.id+'?interval=5m&range='+range,{redirect:'error',signal:AbortSignal.timeout(18000)});if(x.status===429)throw Error('RATE_LIMIT');done.set(r.id,x.ok?checkRow(await x.json(),r,ses,past,min,vol.get(r.id)):null);}));
   part.forEach(r=>{const v=done.get(r.id);if(v)out.push(v);});}
  return out.sort((a,b)=>b[k]-a[k]).slice(0,TOP).map(({at,...x})=>x);};
 const L=await rank('late'),D=await rank('day'),V=pool.filter(r=>vol.has(r.id)).map(({at,...r})=>({...r,value:vol.get(r.id)})).sort((a,b)=>b.value-a.value).slice(0,TOP);if(!L.length||!D.length)throw Error('ETF_ALL_SHORT');
 return {final:ses.final,...(ses.live?{live:true}:{}),end:new Date(ses.end*1000).toISOString(),scannedAt:now.toISOString(),asOf:new Date(Math.min(ses.end,Math.max(...rows.map(r=>r.at)))*1000).toISOString(),listed:list.length,count:rows.length,noLev:true,minKrw:MIN_KRW,late:L,day:D,...(V.length===TOP?{value:V}:{})};}
const okAllRow=r=>r&&/^[A-Z]{1,5}$/.test(r.id||'')&&[r.price,r.late,r.day,r.value].every(Number.isFinite)&&r.price>0&&r.value>0&&Math.abs(r.late)<1000&&Math.abs(r.day)<1000?{id:r.id,name:String(r.name||'').slice(0,90),price:r.price,late:r.late,day:r.day,value:r.value}:null;
export function okEtfAll(a){if(!a||![a.scannedAt,a.asOf].every(x=>Number.isFinite(Date.parse(x)))||![a.listed,a.count].every(Number.isInteger)||![a.late,a.day].every(x=>Array.isArray(x)&&x.length&&x.length<=TOP))return null;const late=a.late.map(okAllRow),day=a.day.map(okAllRow),value=Array.isArray(a.value)&&a.value.length&&a.value.length<=TOP?a.value.map(okAllRow):[];if([...late,...day,...value].some(x=>!x))return null;
 return {final:a.final===true,...(a.live===true?{live:true}:{}),...(Number.isFinite(Date.parse(a.end))?{end:new Date(a.end).toISOString()}:{}),scannedAt:new Date(a.scannedAt).toISOString(),asOf:new Date(a.asOf).toISOString(),listed:a.listed,count:a.count,...(a.noLev===true?{noLev:true}:{}),...(a.minKrw>0&&Number.isFinite(a.minKrw)?{minKrw:a.minKrw}:{}),late,day,...(value.length?{value}:{})};}
export function okEtfClose(v){if(!v||!/^\d{4}-\d{2}-\d{2}$/.test(v.date||'')||![v.asOf,v.end].every(x=>Number.isFinite(Date.parse(x)))||!Array.isArray(v.rows)||v.rows.length<etfCloseSources.length*.7||v.rows.length>etfCloseSources.length)return null;
 const rows=v.rows.map(r=>{const s=BY.get(r?.id);return s&&[r.price,r.late,r.day].every(Number.isFinite)&&r.price>0&&Math.abs(r.late)<100&&Math.abs(r.day)<300?{id:s.id,name:s.name,cat:s.cat,price:r.price,late:r.late,day:r.day,...(Number.isFinite(r.value)&&r.value>0?{value:r.value}:{}),...(r.dup===true?{dup:true}:{})}:null;});if(rows.some(r=>!r)||new Set(rows.map(r=>r.id)).size!==rows.length)return null;
 return {date:v.date,final:v.final===true,...(v.live===true?{live:true}:{}),window:WINDOW_MIN,end:new Date(v.end).toISOString(),asOf:new Date(v.asOf).toISOString(),count:rows.length,rows,...(okEtfAll(v.all)?{all:okEtfAll(v.all)}:{}),...(/^[A-Z0-9_]{1,30}$/.test(v.allError||'')?{allError:v.allError}:{})};}
/** 더 이른 날짜나, 같은 날의 확정 값을 덮는 잠정 값은 받지 않습니다. */
export const mergeEtfClose=(old,nv)=>!nv?old||null:old&&(old.date>nv.date||old.date===nv.date&&old.final&&!nv.final)?old:old&&old.date===nv.date&&old.all&&(!nv.all||old.all.final&&!nv.all.final)?{...nv,all:old.all}:nv;
