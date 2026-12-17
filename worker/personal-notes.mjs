import {krxDayStatus,previousKrxTradingDay} from '../shared/krx-calendar.mjs';
import {kst,FUND_NAME} from './ls.mjs';
import {readNaverHeatmap} from './naver-heatmap.mjs';
import {readMarketWarnings} from './market-warnings.mjs';
import {readStockThemes} from './stock-themes.mjs';

// 개인 노트: 본인만 여는 비밀키로 잠근 노트 저장소 + 노트에서 뽑은 관찰 포인트를 거래일마다 확인해 날짜별 코멘트를 쌓습니다.
// 규칙 기반이며 외부 AI 서비스로 아무것도 보내지 않습니다. 장 마감 뒤(16:35)와 저녁(20:15)에 저장된 시장 자료만 읽습니다.
const ID='pnote:data',OWNER='pnote:owner',MAX_BYTES=300000,MAX_NOTES=600,MAX_ITEMS=400;
const put=(env,id,value)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(value)).run();
const get=async(env,id)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();return r?JSON.parse(r.payload):null;};
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
export async function keyHash(key){return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('pnote:'+key)));}
const sameHash=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
const keyOf=request=>{const m=/^Bearer\s+([A-Za-z0-9_-]{32,128})$/.exec(request.headers.get('authorization')||'');return m?m[1]:null;};

/* ---------- 날짜 ---------- */
const addDays=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
const isTrading=d=>krxDayStatus(d)==='trading';
export function addTradingDays(d,n){let x=d,k=0;while(k<n){x=addDays(x,1);if(isTrading(x))k++;}return x;}
export function tradingDaysBetween(a,b){let n=0,x=a;while(x<b){x=addDays(x,1);if(isTrading(x))n++;}return n;}
const fmd=d=>`${+d.slice(5,7)}/${+d.slice(8,10)}`;
const pct=(v,f=1)=>Number.isFinite(v)?(v>=0?'+':'')+v.toFixed(f)+'%':'-';
const won=v=>Number.isFinite(v)?Math.round(v).toLocaleString('ko-KR')+'원':'-';

/* ---------- 노트 → 관찰 포인트 ---------- */
const THEME_KW=[['양자','양자'],['보안','보안주'],['반도체','반도체'],['2차전지','2차전지'],['배터리','2차전지'],['로봇','로봇'],['휴머노이드','휴머노이드'],['원전','원자력'],['원자력','원자력'],['방산','방위산업'],['조선','조선'],['바이오','바이오'],['제약','제약'],['전력','전력'],['우주','우주'],['화장품','화장품'],['게임','게임'],['엔터','엔터'],['AI','AI'],['인공지능','AI'],['데이터센터','데이터센터'],['스테이블코인','스테이블코인'],['가상화폐','가상화폐']];
const nameIn=(h,n)=>{if(!n||n.length<2)return false;let i=h.indexOf(n);while(i>=0){const c=h[i+n.length]||' ',p=h[i-1]||' ';if((!/[가-힣A-Za-z0-9]/.test(c)||/[은는이가의을를도와과에로만랑처보까쪽]/.test(c))&&!/[가-힣A-Za-z]/.test(p))return true;i=h.indexOf(n,i+1);}return false;};
function findStocks(line,stocks){const out=[];for(const x of stocks){if(out.length>=6)break;if(nameIn(line,x.name)&&!out.some(o=>o.name.includes(x.name)))out.push(x);}return out;}
function horizon(line,start,def){
 const md=/(\d{1,2})\s*\/\s*(\d{1,2})(?!\d)/.exec(line)||/(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(line);
 if(md){let y=+start.slice(0,4);const m=+md[1],d=+md[2];if(m>=1&&m<=12&&d>=1&&d<=31){let s=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;if(s<start)s=`${y+1}${s.slice(4)}`;return{end:s,date:s};}}
 const wd=new Date(start+'T12:00:00Z').getUTCDay(),fri=addDays(start,(5-wd+7)%7);
 if(/다음\s*주/.test(line))return{end:addDays(fri,7)};
 if(/이번\s*주/.test(line))return{end:fri};
 if(/내일/.test(line))return{end:addTradingDays(start,1)};
 if(/당분간|한동안|연말/.test(line))return{end:addTradingDays(start,10)};
 return{end:addTradingDays(start,def)};
}
function priceLevel(line){const m=/(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(만\s*원|만|원)/.exec(line);if(!m)return null;const v=parseFloat(m[1].replace(/,/g,''))*(/만/.test(m[2])?1e4:1);return v>=100?v:null;}
const hashId=s=>{let h=2166136261;for(const c of s){h^=c.codePointAt(0);h=Math.imul(h,16777619);}return(h>>>0).toString(36);};
/** stocks: [{symbol,name}] sorted by name length desc. themeNames: all LS theme names. */
export function extractItems(note,stocks,themeNames=[]){
 const start=note.d,items=[],seen=new Set(),lines=(note.b||[]).flatMap(p=>String(p).split(/(?<=[.!?])\s+|\n/)).map(s=>s.trim()).filter(Boolean);
 const add=(it,line)=>{const key=it.type+':'+(it.symbols||[]).join(',')+':'+(it.level||'')+':'+(it.theme||'')+':'+(it.market||'');if(seen.has(key))return;seen.add(key);items.push({id:note.id+':'+hashId(key),noteId:note.id,start,line:line.slice(0,140),status:'active',updates:[],...it});};
 for(const line of lines){if(line.replace(/^\s*\d+[.)]\s*/,'').length<6)continue;
  const st=findStocks(line,stocks),warn=/투자\s*(경고|위험)|단기\s*과열|과열\s*종목/.test(line),lvl=priceLevel(line);
  if(st.length===1&&lvl&&!warn){const h=horizon(line,start,10);add({type:'level',symbols:[st[0].symbol],names:[st[0].name],level:lvl,dir:/깨|이탈|밑|아래|무너/.test(line)?'below':'above',...h},line);}
  if(warn)st.forEach(x=>{const h=horizon(line,start,20);add({type:'warn',symbols:[x.symbol],names:[x.name],hold:/버티|버텨|안\s*빠|빠지지|지키|유지/.test(line),...h},line);});
  if(st.length>=2&&/같이|함께|동반|같은\s*방향|따라|짝/.test(line)){const h=horizon(line,start,10);add({type:'pair',symbols:st.slice(0,2).map(x=>x.symbol),names:st.slice(0,2).map(x=>x.name),...h},line);}
  const kws=[...new Set(THEME_KW.filter(([k])=>line.includes(k)).map(([,t])=>t))];
  if(kws.includes('양자')&&!/(^|[^자])보안/.test(line.replace(/양자\s*보안/g,'')))kws.splice(kws.indexOf('보안주'),kws.indexOf('보안주')>=0?1:0);
  kws.forEach(k=>{const th=themeNames.filter(t=>t.includes(k)).slice(0,4);if(th.length){const h=horizon(line,start,10);add({type:'theme',theme:{'보안주':'보안','양자':'양자암호·양자컴퓨팅','원자력':'원전','방위산업':'방산'}[k]||k,themes:th,...h},line);}});
  if(/지수|코스피|코스닥|시장/.test(line)&&!st.length&&!kws.length){const h=horizon(line,start,10);add({type:'index',market:/코스닥/.test(line)?'KOSDAQ':'KOSPI',...h},line);}
  st.forEach(x=>{if(!items.some(i=>i.symbols&&i.symbols.includes(x.symbol))){const h=horizon(line,start,5);add({type:'stock',symbols:[x.symbol],names:[x.name],...h},line);}});
 }
 return items;
}

/* ---------- 거래일 자료 ---------- */
async function marketFor(env,date){
 const det=await get(env,'details:'+date);const heat=await readNaverHeatmap(env,date).catch(()=>null);
 const H=Array.isArray(heat?.stocks)?heat.stocks.filter(x=>x&&x.name&&Number.isFinite(x.changePct)):[];
 if(!H.length&&!det?.indices)return null;
 const by={};H.forEach(x=>by[x.symbol]=x);
 return{date,idx:det?.indices||{},by,stocks:H};
}
async function barsOf(env,sym){const r=await get(env,'breadth-prices:'+sym).catch(()=>null)||await get(env,'breadth-prices-q:'+sym).catch(()=>null);return(r?.bars||[]).map(b=>({d:String(b.date).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'),c:+b.close,h:+b.high||null,l:+b.low||null})).filter(b=>b.c>0);}
function closeOn(bars,date,chg){const b=bars.find(x=>x.d===date);if(b)return b.c;const prev=[...bars].filter(x=>x.d<date).at(-1);return prev&&Number.isFinite(chg)?prev.c*(1+chg/100):null;}
const corr=(a,b)=>{const n=Math.min(a.length,b.length);if(n<5)return null;const x=a.slice(-n),y=b.slice(-n),mx=x.reduce((s,v)=>s+v,0)/n,my=y.reduce((s,v)=>s+v,0)/n;let sxy=0,sxx=0,syy=0;for(let i=0;i<n;i++){sxy+=(x[i]-mx)*(y[i]-my);sxx+=(x[i]-mx)**2;syy+=(y[i]-my)**2;}return sxx&&syy?sxy/Math.sqrt(sxx*syy):null;};
const rets=bars=>bars.slice(1).map((b,i)=>({d:b.d,r:(b.c/bars[i].c-1)*100}));

/* ---------- 관찰 포인트 하루 확인 ---------- */
export function mwStatus(sym,W){
 for(const k of ['risk','warning','overheat']){const x=(W?.lists?.[k]||[]).find(y=>y.symbol===sym);if(x)return{k,x};}
 const r=(W?.released||[]).find(y=>y.symbol===sym);return r?{k:'released',x:r}:null;
}
const KL={warning:'투자경고',risk:'투자위험',overheat:'단기과열'};
export function mwCond(x){const K=Array.isArray(x?.closes)?x.closes.filter(r=>Array.isArray(r)&&r[1]>0):[];if(K.length<16)return null;const P=K.map(r=>r[1]),c=P.at(-1),r5=(c/P.at(-6)-1)*100,r15=(c/P.at(-16)-1)*100,hi=c>=Math.max(...P.slice(-15));return{r5,r15,hi,ok:r5<60&&r15<100&&!hi};}
export async function evaluateItem(env,it,M,ctx){
 const D=M.date,out=[];let data={};
 const ix=M.idx[it.market||'KOSPI']||M.idx.KOSPI;const kc=Number.isFinite(ix?.changePct)?ix.changePct:null;
 if(it.type==='index'){const v=ix?.value;if(!Number.isFinite(v))return null;if(!it.base){if(D===it.start)it.base={v,d:D};else{const o=await get(env,'details:'+it.start).catch(()=>null),ov=o?.indices?.[it.market||'KOSPI']?.value;it.base={v:Number.isFinite(ov)?ov:v/(1+(kc||0)/100),d:it.start};}}const cum=(v/it.base.v-1)*100;data={v,cum};
  out.push(`${it.market==='KOSDAQ'?'코스닥':'코스피'} ${pct(kc,2)} (${v.toLocaleString('ko-KR',{maximumFractionDigits:2})})`);if(D>it.start)out.push(`노트 뒤 누적 ${pct(cum)}`);}
 if(it.type==='stock'||it.type==='level'||it.type==='warn'){const s=it.symbols[0],h=M.by[s],chg=h?.changePct;const bars=await barsOf(env,s);const c=closeOn(bars,D,chg);
  if(!h&&c==null)return null;it.base??={c:D===it.start?c:closeOn(bars,it.start,null)??c,d:it.start};const cum=c&&it.base.c?(c/it.base.c-1)*100:null;data={chg,c,cum};
  out.push(`${it.names[0]} ${pct(chg)}${Number.isFinite(kc)&&Number.isFinite(chg)?` (코스피보다 ${chg-kc>=0?'강함':'약함'})`:''}${c?` · 종가 약 ${won(c)}`:''}${D>it.start&&Number.isFinite(cum)?` · 노트 뒤 누적 ${pct(cum)}`:''}`);
  if(it.type==='level'&&c){const gap=(c/it.level-1)*100,above=c>=it.level,bar=bars.find(x=>x.d===D),hi=bar?.h,lo=bar?.l;it.best=Math.max(it.best||0,c);it.hits=(it.hits||0)+(above?1:0);data.gap=gap;
   // 장중 고가·저가가 있으면 종가와 따로 '장중 도달'을 셉니다.
   if(hi){it.hiMax=Math.max(it.hiMax||0,hi);data.hi=hi;}if(lo){it.loMin=Math.min(it.loMin||Infinity,lo);data.lo=lo;}
   const touch=it.dir==='below'?lo&&lo<=it.level&&above:hi&&hi>=it.level&&!above;if(touch)it.touch=(it.touch||0)+1;
   out.push(above?(touch?`종가는 ${won(it.level)} 위(${it.hits}일째)지만 장중 ${won(lo)}까지 밀렸습니다`:`${won(it.level)} 위에서 마감(${it.hits}일째)`):touch?`장중 고가 ${won(hi)}으로 ${won(it.level)}을 넘었지만 종가는 ${pct(-gap)} 아래`:`${won(it.level)}까지 ${pct(-gap)} 남음${hi?` · 장중 고가 ${won(hi)}`:''}`);}
  if(it.type==='warn'){const st=mwStatus(s,ctx.warn);
   if(!st)out.push('시장경보(투자경고·위험·단기과열) 목록에 없습니다');
   else if(st.k==='released'){out.push(`${KL[st.x.kind]||'시장경보'} 해제 확인(${fmd(st.x.releasedOn)})`);it.released=st.x.releasedOn;}
   else{const cd=mwCond(st.x);out.push(`${KL[st.k]} 중${st.x.since?`(지정 ${fmd(st.x.since)})`:''}`+(cd?` · 해제 조건 점검: 5거래일 전 대비 ${pct(cd.r5)}(60% 미만 ${cd.r5<60?'충족':'미충족'}), 15거래일 전 대비 ${pct(cd.r15)}(100% 미만 ${cd.r15<100?'충족':'미충족'}), 15일 최고가 ${cd.hi?'맞음(미충족)':'아님(충족)'}`:''));data.cond=cd;}
   if(it.date&&D<it.date)out.push(`${fmd(it.date)}까지 ${tradingDaysBetween(D,it.date)}거래일`);}}
 if(it.type==='pair'){const [a,b]=it.symbols,ha=M.by[a],hb=M.by[b];if(!ha||!hb)return null;const same=Math.sign(ha.changePct)===Math.sign(hb.changePct);
  if(D>it.start){it.n=(it.n||0)+1;it.same=(it.same||0)+(same?1:0);}
  const [ba,bb]=await Promise.all([barsOf(env,a),barsOf(env,b)]),ra=rets(ba),rb=rets(bb),common=ra.filter(x=>rb.some(y=>y.d===x.d)).slice(-20),r=corr(common.map(x=>x.r),common.map(x=>rb.find(y=>y.d===x.d).r));
  data={a:ha.changePct,b:hb.changePct,same,r};
  out.push(`${it.names[0]} ${pct(ha.changePct)} · ${it.names[1]} ${pct(hb.changePct)} → ${same?'같은 방향':'반대 방향'}`);
  if(it.n)out.push(`노트 뒤 ${it.n}거래일 중 ${it.same}일 같은 방향`);if(r!=null)out.push(`최근 20거래일 일간 등락 상관 ${r.toFixed(2)}`);}
 if(it.type==='theme'){const set=new Set(it.themes),mem=Object.entries(ctx.themes||{}).filter(([,t])=>t.some(x=>set.has(x))).map(([s])=>M.by[s]).filter(Boolean).sort((x,y)=>(y.marketCap||0)-(x.marketCap||0)).slice(0,30);
  if(mem.length<2)return null;const avg=mem.reduce((s,x)=>s+x.changePct,0)/mem.length,up=mem.filter(x=>x.changePct>0).length,top=[...mem].sort((x,y)=>y.changePct-x.changePct).slice(0,2);
  if(D>it.start)it.cum=((1+(it.cum||0)/100)*(1+avg/100)-1)*100;data={avg,up,n:mem.length};
  out.push(`${it.theme} 관련 ${mem.length}종목 평균 ${pct(avg)} · ${up}종목 상승${Number.isFinite(kc)?` (코스피보다 ${avg-kc>=0?'강함':'약함'})`:''} · 강한 종목 ${top.map(x=>`${x.name} ${pct(x.changePct)}`).join(', ')}`);
  if(D>it.start)out.push(`노트 뒤 누적 약 ${pct(it.cum)}`);}
 return{date:D,text:out.join(' · '),data};
}
export function verdict(it,last){
 const d=last?.data||{};
 if(it.type==='level')return it.dir==='below'?((it.hits||0)<tradingDaysBetween(it.start,it.end)?`기한 동안 ${won(it.level)} 아래로 마감한 날이 있었습니다.`:it.touch?`종가로는 ${won(it.level)}을 지켰지만 장중에는 ${it.touch}일 그 아래로 밀렸습니다(장중 최저 ${won(it.loMin)}).`:`기한 동안 ${won(it.level)}을 지켰습니다.`):it.hits?`기한 동안 ${won(it.level)} 위 마감 ${it.hits}일 · 종가 최고 ${won(it.best)}. 돌파는 확인됐습니다.`:it.touch?`종가 돌파는 없었지만 장중에는 ${it.touch}일 ${won(it.level)}을 넘었습니다(장중 최고 ${won(it.hiMax)}, 종가 최고 ${won(it.best)}).`:`기한 동안 종가 최고 ${won(it.best)}로 ${won(it.level)} 돌파는 확인되지 않았습니다.`;
 if(it.type==='warn')return it.released?`${fmd(it.released)} 해제됐고, 노트 뒤 누적 ${pct(d.cum)}입니다.`:it.hold?`노트 뒤 누적 ${pct(d.cum)}로 ${d.cum>=-5?'잘 버텼습니다':'밀렸습니다'}.`:`노트 뒤 누적 ${pct(d.cum)}입니다.`;
 if(it.type==='pair')return it.n?`${it.n}거래일 중 ${it.same}일 같은 방향(${Math.round(it.same/it.n*100)}%)으로 ${it.same/it.n>=.7?'같이 움직였습니다':it.same/it.n<=.4?'따로 움직였습니다':'반반이었습니다'}.`:'비교할 거래일이 없었습니다.';
 if(it.type==='theme')return`기한 동안 테마 누적 약 ${pct(it.cum)}로 ${it.cum>0?'강세가 이어졌습니다':'강세가 이어지지 않았습니다'}.`;
 if(it.type==='index')return`기한 동안 누적 ${pct(d.cum)}로 ${d.cum>=0?'나쁘지 않았습니다':'밀렸습니다'}.`;
 return`노트 뒤 누적 ${pct(d.cum)}입니다.`;
}

/* ---------- 저장 ---------- */
function cleanNotes(list){if(!Array.isArray(list))throw Error('NOTES_SHAPE');return list.slice(0,MAX_NOTES).map(n=>({id:String(n?.id||'').slice(0,40),d:/^\d{4}-\d{2}-\d{2}$/.test(n?.d)?n.d:null,m:['up','flat','down'].includes(n?.m)?n.m:'',g:Array.isArray(n?.g)?n.g.slice(0,6).map(x=>String(x).slice(0,30)):[],b:Array.isArray(n?.b)?n.b.slice(0,60).map(x=>String(x).slice(0,1000)):[],at:Number.isFinite(+n?.at)?+n.at:0,del:n?.del===true})).filter(n=>/^[A-Za-z0-9_-]{2,40}$/.test(n.id)&&(n.del||n.d&&n.b.length));}
async function stockList(env){const date=kst().date;let h=await readNaverHeatmap(env,date).catch(()=>null);if(!h?.stocks?.length)h=await readNaverHeatmap(env,previousKrxTradingDay(date)).catch(()=>null);return(h?.stocks||[]).filter(x=>x&&x.name&&/^[0-9A-Z]{6}$/.test(x.symbol)&&!FUND_NAME.test(x.name)&&!/스팩/.test(x.name)).map(x=>({symbol:x.symbol,name:x.name})).sort((a,b)=>b.name.length-a.name.length);}
export function mergeItems(oldItems,fresh){const by=new Map((oldItems||[]).map(i=>[i.id,i]));return fresh.map(f=>{const o=by.get(f.id);return o?{...f,status:o.status,updates:o.updates,base:o.base,best:o.best,hits:o.hits,n:o.n,same:o.same,cum:o.cum,released:o.released,verdict:o.verdict}:f;}).slice(0,MAX_ITEMS);}
export async function runPersonalNotes(env,{date=null,itemsOnly=null}={}){
 const v=await get(env,ID);if(!v||!v.items?.length)return{status:'empty'};
 let D=date||kst().date;if(!isTrading(D)||(!date&&kst().time<'1535'))D=previousKrxTradingDay(D);
 const M=await marketFor(env,D);if(!M)return{status:'no-market',date:D};
 const [warn,th]=await Promise.all([readMarketWarnings(env).catch(()=>null),readStockThemes(env).catch(()=>null)]);const ctx={warn,themes:th?.map||{}};
 let n=0;
 for(const it of v.items){if(itemsOnly&&!itemsOnly.has(it.id))continue;if(it.status!=='active'||D<it.start)continue;
  try{const u=await evaluateItem(env,it,M,ctx);if(!u)continue;it.updates=(it.updates||[]).filter(x=>x.date!==D);it.updates.push(u);it.updates=it.updates.slice(-40);n++;
   if(D>=it.end||(it.type==='warn'&&it.released&&!it.date)){it.status='done';it.verdict=verdict(it,u);}}catch(e){console.warn('PNOTE_ITEM',e?.message);}}
 v.evaluatedAt=new Date().toISOString();v.evaluatedFor=D;await put(env,ID,v);return{status:'ok',date:D,updated:n};
}
export function pnotesWindow(now=new Date()){const k=kst(now);return isTrading(k.date)&&['1635','2015'].includes(k.time);}

export async function handlePersonalNotes(request,env,reply){
 const key=keyOf(request);if(!key)return reply({error:'NOTE_KEY_REQUIRED'},401);
 const h=await keyHash(key),owner=await get(env,OWNER);
 if(request.method==='GET'){if(!owner)return reply({claimed:false,notes:[],items:[]});if(!sameHash(owner.hash,h))return reply({error:'NOTE_KEY_MISMATCH'},403);const v=await get(env,ID)||{notes:[],items:[]};return reply({claimed:true,notes:v.notes||[],items:v.items||[],evaluatedFor:v.evaluatedFor||null,evaluatedAt:v.evaluatedAt||null});}
 if(request.method!=='PUT')return reply({error:'METHOD_NOT_ALLOWED'},405);
 if(owner&&!sameHash(owner.hash,h))return reply({error:'NOTE_KEY_MISMATCH'},403);
 const raw=await request.text();if(raw.length>MAX_BYTES)return reply({error:'NOTES_TOO_LARGE'},413);
 let notes;try{notes=cleanNotes(JSON.parse(raw).notes);}catch{return reply({error:'NOTES_SHAPE'},400);}
 if(!owner)await put(env,OWNER,{hash:h,at:new Date().toISOString()});
 const prev=await get(env,ID)||{items:[]};const [stocks,th]=await Promise.all([stockList(env),readStockThemes(env).catch(()=>null)]);
 const names=[...new Set(Object.values(th?.map||{}).flat())];
 const fresh=notes.filter(n=>!n.del).flatMap(n=>extractItems(n,stocks,names));
 const items=mergeItems(prev.items,fresh),known=new Set((prev.items||[]).map(i=>i.id)),added=new Set(items.filter(i=>!known.has(i.id)).map(i=>i.id));
 await put(env,ID,{...prev,notes,items,savedAt:new Date().toISOString()});
 if(added.size)await runPersonalNotes(env,{itemsOnly:added}).catch(()=>null);
 const v=await get(env,ID);return reply({claimed:true,notes:v.notes,items:v.items,evaluatedFor:v.evaluatedFor||null});
}

/* ---------- 텔레그램 하루 정리 (개인 노트 전용, 다른 텔레그램 발송 멈춤과 별개) ---------- */
const PN_ML={up:'낙관',flat:'중립',down:'비관'};
const PN_UP=/오를|상승|반등|매수|좋아|기대|돌파|강세|낙관|바닥|저점|기회|달릴|광기|나쁘지 않/g,PN_DN=/떨어|하락|빠질|조정|매도|손절|불안|걱정|무섭|위험|고점|과열|비싸|약세|비관|거품|폭락|경계|메리트는 없|매리트는 없/g;
const moodOf=n=>n.m||(()=>{const t=(n.b||[]).join(' '),u=(t.match(PN_UP)||[]).length,d=(t.match(PN_DN)||[]).length;return u>d?'up':d>u?'down':'flat';})();
export function pnoteTitle(i){return i.type==='index'?`${i.market==='KOSDAQ'?'코스닥':'코스피'} 흐름`:i.type==='level'?`${i.names[0]} ${won(i.level)} ${i.dir==='below'?'지지':'돌파'}`:i.type==='warn'?`${i.names[0]} 시장경보 해제${i.hold?'까지 버티는지':''}${i.date?` (${fmd(i.date)})`:''}`:i.type==='pair'?`${i.names.join('·')} 같이 움직이는지`:i.type==='theme'?`${i.theme} 테마 강세 지속`:`${i.names[0]} 흐름`;}
export function pnoteDigest(v,D,idx={}){
 const k=idx.KOSPI?.changePct,q=idx.KOSDAQ?.changePct,wd=['일','월','화','수','목','금','토'][new Date(D+'T12:00:00Z').getUTCDay()];
 const L=[`📒 마킨뷰 개인 노트 · ${fmd(D)}(${wd}) 마감 정리`,`코스피 ${pct(k,2)} · 코스닥 ${pct(q,2)}`];
 const notes=(v.notes||[]).filter(n=>!n.del&&n.d===D);
 if(notes.length){L.push('','[오늘 쓴 노트]');notes.forEach(n=>{const m=moodOf(n);const dir=Number.isFinite(k)?(m==='up'?(k>=.5?'생각한 방향과 시장이 같았습니다':k<=-.5?'낙관했지만 시장은 밀렸습니다':'시장은 크게 움직이지 않았습니다'):m==='down'?(k<=-.5?'걱정한 대로 시장이 밀렸습니다':k>=.5?'걱정과 달리 시장은 올랐습니다':'시장은 크게 흔들리지 않았습니다'):''):'';L.push(`• ${PN_ML[m]} · “${String(n.b[0]||'').slice(0,60)}”${dir?` → ${dir}`:''}`);});}
 const today=(v.items||[]).map(i=>({i,u:(i.updates||[]).find(u=>u.date===D)})).filter(x=>x.u);
 const act=today.filter(x=>!(x.i.status==='done'&&x.i.verdict)),fin=today.filter(x=>x.i.status==='done'&&x.i.verdict);
 if(act.length){L.push('','[관찰 포인트 업데이트]');act.slice(0,15).forEach(({i,u})=>{L.push(`• ${pnoteTitle(i)} (~${fmd(i.end)})`,`  ${u.text}`);});}
 if(fin.length){L.push('','[기한 종료 · 판정]');fin.forEach(({i})=>{L.push(`• ${pnoteTitle(i)}`,`  ${i.verdict}`);});}
 const rec=(v.notes||[]).filter(n=>!n.del&&n.d).sort((a,b)=>b.d.localeCompare(a.d)).slice(0,10);
 if(rec.length>=3){const c={up:0,flat:0,down:0};rec.forEach(n=>c[moodOf(n)]++);L.push('',`[내 생각 흐름] 최근 노트 ${rec.length}개 · 낙관 ${c.up} · 중립 ${c.flat} · 비관 ${c.down}`);}
 const live=(v.items||[]).filter(i=>i.status==='active').length;L.push('',`추적 중 ${live}개 · 규칙에 따라 자동으로 쓴 정리이며 투자 권유가 아닙니다.`);
 let t=L.join('\n');if(t.length>3900)t=t.slice(0,3880)+'\n…(이하 생략, 사이트 개인 노트에서 확인)';return t;
}
export async function sendPnoteDigest(env,{fetcher=fetch}={}){
 if(env?.PNOTE_TELEGRAM!=='1'||!env.TELEGRAM_BOT_TOKEN||!env.PNOTE_CHAT_ID&&!env.TELEGRAM_CHAT_ID)return{status:'off'};
 const v=await get(env,ID);const D=v?.evaluatedFor;if(!v||!D||v.sentFor===D)return{status:'skip'};
 const hasToday=(v.notes||[]).some(n=>!n.del&&n.d===D)||(v.items||[]).some(i=>(i.updates||[]).some(u=>u.date===D));if(!hasToday)return{status:'nothing'};
 const det=await get(env,'details:'+D);const text=pnoteDigest(v,D,det?.indices||{});
 const r=await fetcher('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:env.PNOTE_CHAT_ID||env.TELEGRAM_CHAT_ID,text,disable_web_page_preview:true})});
 const ok=r.ok&&(await r.json().catch(()=>({}))).ok===true;if(!ok)return{status:'failed',http:r.status};
 const w=await get(env,ID);w.sentFor=D;w.sentAt=new Date().toISOString();await put(env,ID,w);return{status:'sent',date:D};
}
