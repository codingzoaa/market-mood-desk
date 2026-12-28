// 미국 증시 마감 브리핑용 종가: 지수·국채금리·달러·원자재의 그날 값과 직전 거래일 값입니다.
// 5분봉 차트의 meta 전일 종가는 장이 끝나면 새 기준으로 바뀌어 등락률이 0이 되므로, 일봉 두 개로 계산합니다.
const LIST='^GSPC S&P 500|^DJI 다우존스|^NDX 나스닥100|^SOX 필라델피아 반도체|^VIX VIX|^FVX 미 국채 5년|^TNX 미 국채 10년|^TYX 미 국채 30년|DX-Y.NYB 달러인덱스|GC=F 금|CL=F WTI 유가|NG=F 천연가스';
export const usCloseSources=LIST.split('|').map(x=>{const i=x.indexOf(' ');return {id:x.slice(0,i),name:x.slice(i+1)};});
const BY=new Map(usCloseSources.map(s=>[s.id,s])),EXCH={'GC=F':'CMX','CL=F':'NYM','NG=F':'NYM'};
const NY=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}),NYT=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),r4=v=>Math.round(v*1e4)/1e4;
const nyMin=d=>{const p=Object.fromEntries(NYT.formatToParts(d).map(x=>[x.type,x.value]));return +p.hour*60+ +p.minute;};
/** 그날 봉과 직전 거래일 봉의 종가. 휴장일·일요일의 빈 봉(VIX, 달러인덱스)은 건너뛰고, 직전 거래일(days: S&P 500 일봉 날짜) 값이 없으면 더 앞날과 비교하게 되므로 쓰지 않습니다. 저녁에 열린 다음 세션 봉이 같은 날짜로 오면 먼저 나온 봉이 그날 봉입니다. */
export const barDays=body=>[...new Set((body?.chart?.result?.[0]?.timestamp||[]).map(x=>NY.format(new Date(x*1000))))].sort();
export function closePair(body,symbol,date,days){const q=body?.chart?.result?.[0];if(q?.meta?.symbol!==symbol)throw Error('QUOTE_IDENTITY');const c=q.indicators?.quote?.[0]?.close||[],t=q.timestamp||[],D=t.map(x=>NY.format(new Date(x*1000))),i=D.indexOf(date),last=days?.filter(d=>d<date).at(-1);let j=i-1;if(days)while(j>=0&&!(c[j]>0)&&!days.includes(D[j]))j--;
 if(i<1||j<0||!(c[i]>0)||!(c[j]>0)||last&&D[j]<last)throw Error('QUOTE_VALUES');return {value:r4(c[i]),prev:r4(c[j])};}
/** 연속 선물(GC=F 등)의 표시 월물 이름("Gold Feb 27")으로 실제 월물 기호를 만듭니다. 월물이 바뀌는 날 다른 월물끼리 비교하지 않기 위해서입니다. */
export function contractOf(id,shortName){const m=/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{2})$/.exec(String(shortName||'').trim());if(!EXCH[id]||!m)return null;const k='JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[1])/3;return {symbol:id.slice(0,2)+'FGHJKMNQUVXZ'[k]+m[2]+'.'+EXCH[id],month:k+1};}
async function one(get,s,date,days){const q='?interval=1d&range=10d',body=await get(s.id,q),c=contractOf(s.id,body?.chart?.result?.[0]?.meta?.shortName);
 if(c)try{return {id:s.id,...closePair(await get(c.symbol,q),c.symbol,date,days),month:c.month};}catch{}
 return {id:s.id,...closePair(body,s.id,date,days)};}
/** 정규장 마감이 확정된 뒤에만 받습니다. 금리·선물·달러는 주식보다 늦게 끝나므로 뉴욕 18:05까지 다시 받고, 그 뒤 모두 채워지면 확정합니다. */
export async function fetchUSClose(get,now,etf,old=null){if(!etf?.final||!/^\d{4}-\d{2}-\d{2}$/.test(etf.date||''))return null;const date=etf.date;if(old?.date===date&&old.final)return null;
 const days=barDays(await get('^GSPC','?interval=1d&range=10d')),rows=[];for(let i=0;i<usCloseSources.length;i+=3){const r=await Promise.allSettled(usCloseSources.slice(i,i+3).map(s=>one(get,s,date,days)));r.forEach(x=>{if(x.status==='fulfilled')rows.push(x.value);});}
 if(!rows.some(r=>r.id==='^GSPC'))throw Error('CLOSE_SHORT');const past=NY.format(now)>date;
 return {date,end:etf.end,fetchedAt:now.toISOString(),final:(past||nyMin(now)>=1085)&&(rows.length===usCloseSources.length||+now-Date.parse(etf.end)>12*36e5),rows};}
export function okUSClose(v){if(!v||!/^\d{4}-\d{2}-\d{2}$/.test(v.date||'')||![v.end,v.fetchedAt].every(x=>Number.isFinite(Date.parse(x)))||!Array.isArray(v.rows)||!v.rows.length||v.rows.length>usCloseSources.length)return null;
 const rows=v.rows.map(r=>{const s=BY.get(r?.id);return s&&[r.value,r.prev].every(x=>Number.isFinite(x)&&x>0)?{id:s.id,name:s.name,value:r.value,prev:r.prev,...(Number.isInteger(r.month)&&r.month>=1&&r.month<=12?{month:r.month}:{})}:null;});
 if(rows.some(r=>!r)||new Set(rows.map(r=>r.id)).size!==rows.length)return null;return {date:v.date,end:new Date(v.end).toISOString(),fetchedAt:new Date(v.fetchedAt).toISOString(),final:v.final===true,rows};}
/** 같은 날에는 새로 받은 값이 이기고, 이번에 빠진 항목은 앞서 받은 값을 지킵니다. */
export function mergeUSClose(old,nv){if(!nv||old&&(old.date>nv.date||old.date===nv.date&&old.final&&!nv.final))return old||null;if(old?.date!==nv.date)return nv;const m=new Map([...old.rows,...nv.rows].map(r=>[r.id,r]));return {...nv,rows:usCloseSources.map(s=>m.get(s.id)).filter(Boolean)};}
