// 장 막판 강한 ETF: 거래가 많은 대표 ETF의 정규장 마지막 30분 등락률입니다.
// 값은 Yahoo spark(5분봉, 한 번에 20종목)로 받고, 서머타임과 조기 폐장은 Yahoo가 주는 그날 정규장 종료 시각을 따릅니다.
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
/** 어느 날의 막판을 볼지 고릅니다. 오늘 정규장이 막판 5분을 지났으면 오늘, 아니면 직전 거래일입니다. */
export function closeSession(day5,day1,now){const nowS=+now/1000,B=bars(day5),dates=[...new Set(B.map(b=>nyDate(b[0])))].sort(),end1=Number(day1?.end),cur=Number.isFinite(end1)?nyDate(end1):null;
 if(cur&&dates.includes(cur)&&nowS>=end1-(WINDOW_MIN-5)*60)return {date:cur,end:end1,final:nowS>=end1+600};
 const past=dates.filter(d=>!cur||d<cur).at(-1);if(!past)return null;
 return {date:past,end:B.filter(b=>nyDate(b[0])===past).at(-1)[0]+300,final:true};}
/** 막판 시작 시점의 가격은 그 시각에 끝난 5분봉의 종가입니다. 그 무렵(15분 이내)이나 막판에 체결이 없으면 뺍니다. */
export function closeRow(q,id,ses){const s=BY.get(id);if(!s||q?.symbol!==id)return null;const B=bars(q),from=ses.end-WINDOW_MIN*60,today=B.filter(b=>nyDate(b[0])===ses.date&&b[0]<=ses.end),prev=B.filter(b=>nyDate(b[0])<ses.date).at(-1);
 const ref=today.filter(b=>b[0]+300<=from).at(-1),last=today.at(-1);if(!ref||!prev||ref[0]+300<from-900||last[0]<from)return null;
 return {id,name:s.name,cat:s.cat,price:Math.round(last[1]*1e4)/1e4,late:r2((last[1]/ref[1]-1)*100),day:r2((last[1]/prev[1]-1)*100),at:last[0]};}
export async function fetchEtfClose(fetch,now=new Date(),old=null){const [d5,d1]=await Promise.all([spark(fetch,['SPY'],'5d'),spark(fetch,['SPY'],'1d')]),ses=closeSession(d5?.SPY,d1?.SPY,now);
 if(!ses)throw Error('ETF_SESSION');if(old?.etfClose?.date===ses.date&&old.etfClose.final)return null;
 const ids=etfCloseSources.map(s=>s.id),rows=[];
 for(let i=0;i<ids.length;i+=20){const g=ids.slice(i,i+20),b=await spark(fetch,g,'5d');for(const id of g){const r=closeRow(b?.[id],id,ses);if(r)rows.push(r);}}
 if(rows.length<ids.length*.7||!rows.some(r=>r.id==='SPY'))throw Error('ETF_SHORT');
 return {date:ses.date,final:ses.final,window:WINDOW_MIN,end:new Date(ses.end*1000).toISOString(),asOf:new Date(Math.min(ses.end,Math.max(...rows.map(r=>r.at)))*1000).toISOString(),count:rows.length,rows:rows.map(({at,...r})=>r).sort((a,b)=>b.late-a.late)};}
export function okEtfClose(v){if(!v||!/^\d{4}-\d{2}-\d{2}$/.test(v.date||'')||![v.asOf,v.end].every(x=>Number.isFinite(Date.parse(x)))||!Array.isArray(v.rows)||v.rows.length<etfCloseSources.length*.7||v.rows.length>etfCloseSources.length)return null;
 const rows=v.rows.map(r=>{const s=BY.get(r?.id);return s&&[r.price,r.late,r.day].every(Number.isFinite)&&r.price>0&&Math.abs(r.late)<100&&Math.abs(r.day)<300?{id:s.id,name:s.name,cat:s.cat,price:r.price,late:r.late,day:r.day}:null;});if(rows.some(r=>!r)||new Set(rows.map(r=>r.id)).size!==rows.length)return null;
 return {date:v.date,final:v.final===true,window:WINDOW_MIN,end:new Date(v.end).toISOString(),asOf:new Date(v.asOf).toISOString(),count:rows.length,rows};}
/** 더 이른 날짜나, 같은 날의 확정 값을 덮는 잠정 값은 받지 않습니다. */
export const mergeEtfClose=(old,nv)=>!nv?old||null:old&&(old.date>nv.date||old.date===nv.date&&old.final&&!nv.final)?old:nv;
