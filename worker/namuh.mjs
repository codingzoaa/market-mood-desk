import {HTTPReader} from './tls.mjs';
import {keyHash} from './personal-notes.mjs';
import {krxDayStatus} from '../shared/krx-calendar.mjs';
import {relayOn,relayIo,relayStatus} from './namuh-relay.mjs';

// 나무증권(NH투자증권) PLUG Open API — 본인 매매일지 전용.
// - 앱키·시크릿은 Worker Secret(NHPLUG_APP_KEY·NHPLUG_APP_SECRET)에만 있고 브라우저로 나가지 않습니다.
// - 호출은 개인 노트 소유 키(Bearer)와 같은 키를 가진 요청만 받습니다. 소유 키가 없으면 아무것도 조회하지 않습니다.
// - 주문 API는 쓰지 않습니다. 조회(일별주문체결·기간별시세·계좌목록)만 합니다.
// - 토큰 재발급은 계좌주에게 보안 알림이 가므로 24시간 토큰을 암호화해 D1에 보관하고, 만료·401일 때만 다시 받습니다.
const HOST='api.nhplug.com',PORT=8443,ORIGIN=`https://${HOST}:${PORT}`;
export const PATHS=new Set(['/oauth2/token','/n2/acctinfo','/krstock/inquiry/v1/dailyOrderExecution','/krstock/quote/v1/period','/common/inquiry/v1/periodPnlDetail']);
const TOKEN_ID='namuh:token',ACCT_ID='namuh:accounts',FILLS='namuh:fills3:',MAX_DAYS=31,GAP_MS=260;
const enc=new TextEncoder(),dec=new TextDecoder();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ymd=d=>d.replace(/-/g,'');
const addDays=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
export const kstDate=(now=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
export const namuhConfigured=env=>typeof env?.NHPLUG_APP_KEY==='string'&&!!env.NHPLUG_APP_KEY.trim()&&typeof env?.NHPLUG_APP_SECRET==='string'&&!!env.NHPLUG_APP_SECRET.trim();
export class NamuhError extends Error{constructor(code,status=502,detail){super(code);this.code=code;this.status=status;this.detail=detail;}}

/* ---------- 저장(암호화) ---------- */
async function cryptoKey(env){const raw=await crypto.subtle.digest('SHA-256',enc.encode('markinview/namuh-cache/v1|'+env.NHPLUG_APP_SECRET.trim()));return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);}
const b64=u=>btoa(String.fromCharCode(...u)),unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export async function putSecret(env,id,value){const iv=crypto.getRandomValues(new Uint8Array(12)),ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await cryptoKey(env),enc.encode(JSON.stringify(value))));
 await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify({v:1,iv:b64(iv),ct:b64(ct)})).run();}
export async function getSecret(env,id){const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();if(!r)return null;
 try{const p=JSON.parse(r.payload);const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(p.iv)},await cryptoKey(env),unb64(p.ct));return JSON.parse(dec.decode(pt));}catch{return null;}}

/* ---------- 전송: 검증된 TLS 소켓(8443) ---------- */
// Workers fetch는 비표준 포트를 보장하지 않아 LS 연동과 같은 방식(cloudflare:sockets, 인증서 검증)으로 보냅니다.
export async function nhRequest(path,{query,body,headers={},connector}={}){
 if(!PATHS.has(path))throw new NamuhError('NAMUH_PATH_REJECTED',500);
 const connect=connector||(await import('cloudflare:sockets')).connect;
 const socket=connect({hostname:HOST,port:PORT},{secureTransport:'on',allowHalfOpen:true});socket.closed?.catch?.(()=>{});
 let timer;
 try{
  await socket.opened;const writer=socket.writable.getWriter(),reader=new HTTPReader(socket.readable.getReader(),['cts','cts_flag']);
  const data=enc.encode(body==null?'':typeof body==='string'?body:JSON.stringify(body));
  const h=new Headers(headers);h.set('Host',HOST);h.set('Connection','close');h.set('Accept','application/json');h.set('Accept-Encoding','identity');h.set('User-Agent','MarkInView/1.0');h.set('Content-Length',String(data.length));
  let head=`POST ${path}${query?'?'+new URLSearchParams(query):''} HTTP/1.1\r\n`;for(const [k,v] of h)head+=`${k}: ${v}\r\n`;head+='\r\n';
  const req=new Uint8Array(enc.encode(head).length+data.length);req.set(enc.encode(head));req.set(data,enc.encode(head).length);
  await writer.write(req);
  const res=await Promise.race([reader.response(),new Promise((_,rej)=>{timer=setTimeout(()=>rej(new NamuhError('NAMUH_TIMEOUT',504)),15000);})]);
  const text=await res.text();let json=null;try{json=JSON.parse(text);}catch{}
  return {status:res.status,cts:res.headers.get('cts')||null,ctsFlag:res.headers.get('cts_flag')||null,json,text};
 }finally{clearTimeout(timer);try{await socket.close();}catch{}}
}

/* ---------- 토큰 ---------- */
async function issueToken(env,io){
 const r=await io('/oauth2/token',{query:{appkey:env.NHPLUG_APP_KEY.trim(),appsecretkey:env.NHPLUG_APP_SECRET.trim(),grant_type:'client_credentials',scope:'oob'},headers:{'Content-Type':'application/x-www-form-urlencoded'}});
 const t=r.json?.access_token;if(r.status!==200||typeof t!=='string'||!t)throw new NamuhError('NAMUH_TOKEN_FAILED',502,safeMsg(r.json));
 const tok={token:t,exp:Date.now()+Math.max(600,Number(r.json.expires_in)||86400)*1000-300000};await putSecret(env,TOKEN_ID,tok);return tok.token;
}
/** 나무로 보내는 전송: PC 중계가 켜져 있으면(NAMUH_VIA=relay) PC를 거치고, 아니면 Worker가 직접 접속합니다. */
export const nhVia=env=>relayOn(env)?relayIo(env):nhRequest;
export async function token(env,io,force=false){io??=nhVia(env);if(!force){const c=await getSecret(env,TOKEN_ID);if(c?.token&&c.exp>Date.now())return c.token;}return issueToken(env,io);}
const safeMsg=j=>j&&typeof j==='object'?String(j.rsp_msg||j.error_description||j.error||'').replace(/[^\p{L}\p{N} .,:()_-]/gu,'').slice(0,120):'';

/** 한 요청 안에서 쓰는 호출기: 토큰·401 재발급 1회·초당 4회 이하. */
export function createClient(env,{io=nhVia(env),now=()=>Date.now(),wait=sleep}={}){
 let last=0,tok=null;
 /* 나무 호출 한도(실측 초당 5회 안팎, 429 IGW42902)는 계정 단위라 화면·차트·서버 저장이 함께 씁니다.
    한도에 걸리면 조금씩 더 기다렸다가 세 번까지 다시 부릅니다(응답의 retry_after가 있으면 그만큼). */
 const call=async(path,input,{cts,ctsFlag}={})=>{
  let busy=0;
  for(let attempt=0;attempt<2;attempt++){
   tok=tok&&attempt===0?tok:await token(env,io,attempt>0);
   const gap=last+GAP_MS-now();if(gap>0)await wait(gap);last=now();
   const r=await io(path,{body:{Input_0:input||{}},headers:{Authorization:'Bearer '+tok,'Content-Type':'application/json; charset=UTF-8',...(cts?{cts}:{}),...(cts&&ctsFlag?{cts_flag:ctsFlag}:{})}});
   if(r.status===401||/IGW40043|유효하지\s*않은\s*token/i.test(r.text||'')){tok=null;if(attempt===0)continue;}
   if(r.status===429){if(busy<3){const ra=Number(r.json?.retry_after_ms||r.json?.retryAfterMs)||0;await wait(Math.max(ra,[700,1500,2500][busy])+Math.floor(Math.random()*300));busy++;attempt--;continue;}throw new NamuhError('NAMUH_RATE_LIMITED',429);}
   if(r.status!==200)throw new NamuhError('NAMUH_HTTP_'+r.status,502,safeMsg(r.json));
   return r;
  }
  throw new NamuhError('NAMUH_AUTH_FAILED',502);
 };
 return {call};
}

/* ---------- 계좌 ---------- */
export const mask=a=>String(a).replace(/\d(?=\d{4})/g,'*');
async function accounts(env,client){
 const fixed=String(env.NHPLUG_ACCOUNT_NO||'').replace(/\D/g,'');if(fixed)return [fixed];
 const c=await getSecret(env,ACCT_ID);if(c?.list?.length&&c.at>Date.now()-7*864e5)return c.list;
 const r=await client.call('/n2/acctinfo',{});
 const list=(Array.isArray(r.json?.Output_0)?r.json.Output_0:[]).filter(a=>['01','02'].includes(String(a.acct_type))).map(a=>String(a.acct_no||'').replace(/\D/g,'')).filter(Boolean);
 if(!list.length)throw new NamuhError('NAMUH_NO_ACCOUNT',404,safeMsg(r.json));
 await putSecret(env,ACCT_ID,{list,at:Date.now()});return list;
}

/* ---------- 체결 ---------- */
const num=v=>{const n=Number(String(v??'').replace(/,/g,''));return Number.isFinite(n)?n:0;};
export function normalizeFill(row,date,acct){
 const qty=num(row.tot_cns_qty),side=/매도/.test(row.sby_dit_cd_nm||'')?'sell':/매수/.test(row.sby_dit_cd_nm||'')?'buy':null;
 if(!qty||!side)return null;
 const code=String(row.iem_cd||'').trim().replace(/^A/,'');
 return {date,no:String(row.itg_orr_no||'').trim(),org:String(row.org_itg_orr_no||'').trim()||null,code,name:String(row.iem_nm||'').trim()||code,side,kind:String(row.sby_dit_cd_nm||'').trim(),
  qty,price:num(row.cns_avg_uit_pr),amount:num(row.cns_amt)||Math.round(num(row.cns_avg_uit_pr)*qty),count:num(row.cns_cnt)||null,credit:String(row.cfd_lon_cd||'00')!=='00',market:String(row.rmt_mkt_cd||row.orr_mkt_cd_nm||'').trim()||null,acct:mask(acct)};
}
/* 진단: 종목명·수량·가격 없이 응답 코드·쪽수·행 수·버린 이유만 남깁니다(소유 키로만 조회). */
export let lastFillsDiag=null;
async function fillsOfDay(env,client,accts,date){
 const out=[],diag={date,at:new Date().toISOString(),accts:accts.length,pages:[],dropped:{}};lastFillsDiag=diag;
 /* 시장 '전체(00)'만 물으면 일부 시장 주문이 빠지는 것으로 보여(코스닥만 온 사례), 전체·거래소(01)·코스닥(02)을 각각 묻고 합칩니다.
    체결 구분은 '체결(1)'. 다음 쪽은 cts가 오고 행이 있으면 flag가 N이 아닌 한 계속 묻습니다(같은 cts면 멈춤, 최대 20쪽). */
 for(const acct of accts)for(const mkt of ['00','01','02']){
  let cts=null;const seen=new Set();
  for(let page=0;page<20;page++){
   const r=await client.call('/krstock/inquiry/v1/dailyOrderExecution',{orr_dt:ymd(date),act_no:acct,orr_mkt_cd:mkt,ost_cns_dit:'1'},{cts});
   const rows=Array.isArray(r.json?.Output_0)?r.json.Output_0:[];let kept=0;
   rows.forEach(x=>{const f=normalizeFill(x,date,acct);if(f){out.push(f);kept++;}else{const why=!num(x.tot_cns_qty)?'미체결':'구분:'+String(x.sby_dit_cd_nm||'없음').trim().slice(0,12);diag.dropped[why]=(diag.dropped[why]||0)+1;}});
   const sides={};rows.forEach(x=>{const k=String(x.sby_dit_cd_nm||'?').trim().slice(0,12);sides[k]=(sides[k]||0)+1;});
   diag.pages.push({mkt,rsp:String(r.json?.rsp_cd||''),msg:safeMsg(r.json)||null,rows:rows.length,kept,sides,cts:!!r.cts,flag:r.ctsFlag||null});
   const more=r.cts&&rows.length&&String(r.ctsFlag||'').toUpperCase()!=='N';
   if(!more||seen.has(r.cts))break;seen.add(r.cts);cts=r.cts;
  }
 }
 /* 같은 행이 연속조회로 두 번 오면 하나만 남기고, 같은 주문번호가 시장별(SOR로 KRX·NXT에 나뉜 체결 등)로 따로 오면 한 주문으로 합칩니다.
    예전에는 주문번호만으로 중복을 지워 나뉜 체결의 한쪽이 빠질 수 있었습니다. */
 const rows=new Map();out.forEach(f=>rows.set([f.acct,f.no,f.market,f.side,f.qty,f.price,f.amount].join('|'),f));
 const byNo=new Map();
 for(const f of rows.values()){const k=f.acct+'|'+f.no,x=byNo.get(k);
  if(!x){byNo.set(k,{...f});continue;}
  const qty=x.qty+f.qty,amount=(x.amount||x.price*x.qty)+(f.amount||f.price*f.qty);
  Object.assign(x,{qty,amount,price:Math.round(amount/qty*100)/100,count:(x.count||1)+(f.count||1),market:[...new Set([x.market,f.market].filter(Boolean))].join('+')||null,parts:(x.parts||1)+1});}
 diag.orders=byNo.size;diag.markets=[...new Set([...byNo.values()].map(f=>f.market||'?'))];
 return [...byNo.values()].sort((a,b)=>a.no.localeCompare(b.no,undefined,{numeric:true}));
}
/** 지난날 조회 결과에 장중 저장본에만 있는 주문(같은 계좌·주문번호가 없는 것)을 더합니다. */
export function withLive(f,live){if(!Array.isArray(live)||!live.length)return f||[];const have=new Set((f||[]).map(x=>x.acct+'|'+x.no));return [...(f||[]),...live.filter(x=>!have.has(x.acct+'|'+x.no))];}
export async function readFills(env,from,to,{client=createClient(env),today=kstDate()}={}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)throw new NamuhError('DATE',400);
 if(to>today)to=today;if(from<addDays(today,-365))throw new NamuhError('DATE_TOO_OLD',400);
 const days=[];for(let d=from;d<=to;d=addDays(d,1))if(krxDayStatus(d)==='trading')days.push(d);
 if(days.length>MAX_DAYS)throw new NamuhError('RANGE_TOO_LONG',400);
 let accts=null;const fills=[];let fetched=0;
 for(const d of days){
  const notes=(await getSecret(env,'namuh:notice:'+d))?.list;
  const cached=d<today?await getSecret(env,FILLS+d):null,live=d<today?(await getSecret(env,'namuh:fills-live:'+d))?.fills:null;
  /* 지난날: 나무가 지난날을 비우거나 일부만 주면 장중 저장본(fills-live)에만 있는 주문을 더하고, 체결통보로도 채웁니다.
     빈 캐시는 장중 저장본이 있으면 믿지 않습니다. */
  if(cached?.fills&&(cached.fills.length||!live?.length)){const f=withLive(cached.fills,live);fills.push(...attachTimes(f,notes),...fromNotices(f,notes,d));continue;}
  accts??=await accounts(env,client);
  let f;try{f=await fillsOfDay(env,client,accts,d);}catch(e){if(!live?.length)throw e;fills.push(...attachTimes(live,notes),...fromNotices(live,notes,d));continue;}
  fetched++;f=withLive(f,live);const sup=fromNotices(f,notes,d);fills.push(...attachTimes(f,notes),...sup);
  if(d===today&&lastFillsDiag){lastFillsDiag.notices=(notes||[]).length;lastFillsDiag.supplemented=sup.length;await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind('namuh:fills-diag',JSON.stringify(lastFillsDiag)).run().catch(()=>{});}
  if(d<today)await putSecret(env,FILLS+d,{fills:f,at:new Date().toISOString()});
 }
 return {from,to,days:days.length,fetched,fills,asOf:new Date().toISOString(),source:'NH투자증권 나무 PLUG · 주식일별주문체결조회'};
}

/* 체결 자동 저장: 거래일 08:00~20:00(KST) 30분마다 그날 체결을 받아 암호화해 둡니다(5분 크론 중 :00·:30 칸에서만).
   장중 저장본은 하루가 끝나기 전 값이라 지난날 캐시(namuh:fills3:)로 쓰지 않고 따로(namuh:fills-live:) 둡니다. */
export function fillSyncSlot(now=new Date()){
 const k=new Date(now.getTime()+9*3600e3),date=k.toISOString().slice(0,10),hm=k.getUTCHours()*60+k.getUTCMinutes();
 if(krxDayStatus(date)!=='trading'||hm<8*60||hm>20*60+4||hm%30>4)return null;
 return {date,slot:String(k.getUTCHours()).padStart(2,'0')+(hm%60<30?'00':'30')};
}
export async function syncFills(env,{now=new Date(),client=createClient(env)}={}){
 const s=fillSyncSlot(now);if(!s||!namuhConfigured(env))return null;
 const key='namuh:fills-live:'+s.date,prev=await getSecret(env,key);if(prev?.slot===s.slot)return prev;
 const accts=await accounts(env,client),fills=await fillsOfDay(env,client,accts,s.date);
 const v={fills,slot:s.slot,at:new Date().toISOString()};await putSecret(env,key,v);
 if(lastFillsDiag)await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind('namuh:fills-diag',JSON.stringify({...lastFillsDiag,via:'sync'})).run().catch(()=>{});
 await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind('namuh:fills-sync',JSON.stringify({date:s.date,slot:s.slot,count:fills.length,at:v.at})).run();
 return v;
}

/* 체결내역 조회에 없는 체결을 실시간 체결통보로 채웁니다. 주문번호 체계가 달라 겹칠 수 있으므로,
   같은 종목·같은 방향의 통보 수량이 조회 수량보다 많을 때 그 모자란 만큼만 최근 통보부터 주문 단위로 더합니다. */
export function fromNotices(fills,notices,date){
 if(!notices?.length)return [];
 const nos=new Set(fills.map(f=>String(f.no).replace(/^0+/,''))),acct=[...new Set(fills.map(f=>f.acct))].length===1?fills[0].acct:null,out=[];
 const keyOf=(c,s)=>c+'|'+s,fq={},nq={};
 fills.forEach(f=>{const k=keyOf(f.code,f.side);fq[k]=(fq[k]||0)+f.qty;});
 notices.forEach(n=>{const s=sideOf(n.side);if(s){const k=keyOf(n.code,s);nq[k]=(nq[k]||0)+n.qty;}});
 for(const k of Object.keys(nq)){let short=nq[k]-(fq[k]||0);if(short<=0)continue;const [code,side]=k.split('|');
  const groups=new Map();notices.filter(n=>n.code===code&&sideOf(n.side)===side&&!nos.has(n.no)).forEach(n=>{const g=groups.get(n.no)||[];g.push(n);groups.set(n.no,g);});
  const order=[...groups.entries()].sort((a,b)=>b[1].at(-1).time.localeCompare(a[1].at(-1).time));
  for(const [no,ns] of order){if(short<=0)break;const qty=ns.reduce((a,n)=>a+n.qty,0),amount=ns.reduce((a,n)=>a+n.qty*n.price,0);
   out.push({date,no:no||('n'+ns[0].time.replace(/:/g,'')),org:null,code,name:ns[0].name||code,side,kind:side==='buy'?'매수(체결통보)':'매도(체결통보)',qty,price:Math.round(amount/qty*100)/100,amount,count:ns.length,credit:false,market:ns[0].market||null,acct:acct||ns[0].acct,src:'notice',
    times:ns.map(n=>({t:n.time,q:n.qty,p:n.price,src:n.timeSource})).sort((a,b)=>a.t.localeCompare(b.t))});short-=qty;}
 }
 return out;
}

/* 실시간 체결통보(namuh-notice.mjs)로 남긴 시각을 붙입니다. 주문번호가 같으면 그 주문, 아니면 그날 같은 종목·같은 방향 체결 하나뿐일 때만 붙입니다. */
const sideOf=s=>/매도|^1$|^S/i.test(s)?'sell':/매수|^2$|^B/i.test(s)?'buy':null;
export function attachTimes(fills,notices){
 if(!notices?.length)return fills;
 return fills.map(f=>{const no=String(f.no).replace(/^0+/,'');let hit=notices.filter(n=>n.no&&n.no===no);
  if(!hit.length){const same=fills.filter(x=>x.code===f.code&&x.side===f.side);const ns=notices.filter(n=>n.code===f.code&&(!sideOf(n.side)||sideOf(n.side)===f.side));if(same.length===1)hit=ns;}
  if(!hit.length)return f;
  const times=hit.map(n=>({t:n.time,q:n.qty,p:n.price,src:n.timeSource})).sort((a,b)=>a.t.localeCompare(b.t));
  return {...f,times};});
}

/* ---------- 차트 ---------- */
export function normalizeBars(rows){
 return (Array.isArray(rows)?rows:[]).map(r=>({d:String(r.bsop_date||''),t:String(r.bsop_time||'').padStart(6,'0'),o:num(r.stck_oprc),h:num(r.stck_hgpr),l:num(r.stck_lwpr),c:num(r.stck_prpr||r.stck_clpr),v:num(r.vol||r.acml_vol)}))
  .filter(b=>/^\d{8}$/.test(b.d)&&b.c>0&&b.h>0&&b.l>0).map(b=>({...b,o:b.o||b.c})).sort((a,b)=>(a.d+a.t).localeCompare(b.d+b.t));
}
/* 시세 기준: KRX 정규장(기본) 또는 UNT 통합(KRX+NXT) 전체장(08:00~20:00). UNT 정규장 자료는 2026-09-14 이후만 있다고 안내돼 있어,
   분봉 UNT 조회가 비면 KRX 정규장으로 되돌리고 그 사실을 basis로 알린다. 분봉 시각은 봉이 끝나는 시각이다. */
const BASIS={KRX:'KRX 정규장',UNT:'KRX+NXT 통합 · 08:00~20:00'};
/* 연속조회키는 응답 헤더(cts)가 정본이고, 없으면 본문 Output_*의 ctsz* 를 씁니다(구 명세 하위호환). 다음 쪽 요청에는 cts_flag도 함께 보냅니다. */
const bodyCts=j=>{let f=null;for(const[k,b]of Object.entries(j||{}))if(k.startsWith('Output'))for(const row of(Array.isArray(b)?b:[b]))if(row&&typeof row==='object')for(const[x,v]of Object.entries(row))if(/^cts(?:z\d+)?$/i.test(x)&&String(v??'').trim())f=String(v).trim();return f;};
async function periodBars(client,input,{day,pages=1}){
 let cts=null,flag=null,bars=[],o={},full=!day;const seen=new Set();
 for(let p=0;p<pages;p++){
  const r=await client.call('/krstock/quote/v1/period',input,{cts,ctsFlag:flag});
  if(r.json?.Output_0&&!Array.isArray(r.json.Output_0))o=r.json.Output_0;
  const got=normalizeBars(r.json?.Output_1);bars=[...got,...bars];
  if(!day||!got.length||got[0].d<day){full=true;break;}/* 그날 첫 봉까지 받았으면 멈춘다 */
  const key=r.cts||bodyCts(r.json),more=key&&String(r.ctsFlag||'Y').toUpperCase()!=='N';if(!more||seen.has(key))break;seen.add(key);cts=key;flag=r.ctsFlag||'Y';
 }
 const m=new Map(bars.map(b=>[b.d+b.t,b]));return {o,full,bars:[...m.values()].sort((a,b)=>(a.d+a.t).localeCompare(b.d+b.t))};
}
export async function readChart(env,{code,tf='D',end,mkt='KRX'},{client=createClient(env),today=kstDate()}={}){
 if(!/^[0-9A-Z]{6}$/.test(code=String(code||'').trim().toUpperCase()))throw new NamuhError('CODE',400);
 if(end&&!/^\d{4}-\d{2}-\d{2}$/.test(end))throw new NamuhError('DATE',400);
 if(!['KRX','UNT'].includes(mkt))throw new NamuhError('MARKET',400);
 const minute=/^(1|3|5|10|15|30|60)m$/.exec(tf);if(!minute&&!['D','W'].includes(tf))throw new NamuhError('TF',400);
 const day=minute&&end?ymd(end):null;
 const ask=async m=>{const input={market_cd:m,iem_cd:code,view_main_yn:m==='UNT'?'N':'Y',gubun:minute?'5':tf==='W'?'2':'1',edate:ymd(end&&end<today?end:today),array_cnt:minute?'400':'250'};
  if(minute){input.xtick=minute[1];input.today_cls_code='0';input.fake_tick='1';}
  const r=await periodBars(client,input,{day,pages:minute?3:1});return {...r,bars:day?r.bars.filter(b=>b.d===day):r.bars};};
 let basis=minute?mkt:'KRX',r;
 if(basis==='UNT'){try{r=await ask('UNT');}catch(e){if(e instanceof NamuhError&&['NAMUH_RATE_LIMITED','NAMUH_TIMEOUT','NAMUH_TOKEN_FAILED'].includes(e.code))throw e;r=null;}if(!r||!r.bars.length){basis='KRX';r=null;}}
 r??=await ask(basis);
 return {code,name:String(r.o.iem_nm||'').trim()||null,tf,end:end||today,basis,bars:r.bars,full:r.full!==false,asOf:new Date().toISOString(),source:`NH투자증권 나무 PLUG · 국내주식기간별시세(${BASIS[basis]})`};
}

/* 실현손익: 나무 기간손익 상세(HTS 8224, /common/inquiry/v1/periodPnlDetail)를 날짜마다 묻고, 매도 행을 계좌·종목별로 합칩니다.
   나무가 수수료율을 가정해 계산한 값이라 실제와 조금 다를 수 있습니다(명세 문구). 지난날은 암호화해 캐시합니다. */
const PNL='namuh:pnl:';
export function normalizePnlRows(rows,date,acct){
 const m=new Map();
 for(const x of Array.isArray(rows)?rows:[]){
  if(!/매도/.test(String(x.sby_dit_cd_nm||'')))continue;
  const code=String(x.iem_cd||'').trim().replace(/^A/,'');if(!code)continue;
  const k=code,o=m.get(k)||{date,code,name:String(x.iem_nm||'').trim()||code,acct:mask(acct),qty:0,amount:0,fee:0,tax:0,cost:0,pnl:0,buy:0};
  o.qty+=num(x.dcp_cns_qty);o.amount+=num(x.fc_sby_cns_amt);o.fee+=num(x.fc_sby_fee);o.tax+=num(x.fc_sby_trd_tax);o.cost+=num(x.sdr_xps1);o.pnl+=num(x.rzt_pls_amt);o.buy+=num(x.fc_phs_amt);m.set(k,o);
 }
 return [...m.values()];
}
async function pnlOfDay(client,accts,date){
 const out=[];
 for(const acct of accts){let cts=null;const seen=new Set(),rows=[];
  for(let page=0;page<10;page++){
   const r=await client.call('/common/inquiry/v1/periodPnlDetail',{act_no:acct,bnc_tp_cd:'0',iqr_dit:'2',orr_dt:ymd(date),fc_sec_trd_nat_cd:'000',cur_cd:'KRW'},{cts,ctsFlag:cts?'Y':null});
   const got=Array.isArray(r.json?.Output_0)?r.json.Output_0:[];rows.push(...got);
   const more=r.cts&&got.length&&String(r.ctsFlag||'').toUpperCase()==='Y';if(!more||seen.has(r.cts))break;seen.add(r.cts);cts=r.cts;
  }
  out.push(...normalizePnlRows(rows,date,acct));}
 return out;
}
export async function readPnl(env,from,to,{client=createClient(env),today=kstDate()}={}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)throw new NamuhError('DATE',400);
 if(to>today)to=today;if(from<addDays(today,-365))throw new NamuhError('DATE_TOO_OLD',400);
 const days=[];for(let d=from;d<=to;d=addDays(d,1))if(krxDayStatus(d)==='trading')days.push(d);
 if(days.length>MAX_DAYS)throw new NamuhError('RANGE_TOO_LONG',400);
 let accts=null,fetched=0;const rows=[];
 for(const d of days){
  const cached=d<today?await getSecret(env,PNL+d):null;if(cached?.rows){rows.push(...cached.rows);continue;}
  accts??=await accounts(env,client);const r=await pnlOfDay(client,accts,d);fetched++;rows.push(...r);
  if(d<today)await putSecret(env,PNL+d,{rows:r,at:new Date().toISOString()});
 }
 return {from,to,days:days.length,fetched,rows,asOf:new Date().toISOString(),source:'NH투자증권 나무 PLUG · 기간손익 상세(HTS 8224) · 나무가 수수료·세금을 반영해 계산한 실현손익'};
}

/* ---------- 라우트 ---------- */
const bearer=request=>{const m=/^Bearer\s+([A-Za-z0-9_-]{32,128})$/.exec(request.headers.get('authorization')||'');return m?m[1]:null;};
const same=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
export async function ownerOk(request,env){
 const key=bearer(request);if(!key)return 'NOTE_KEY_REQUIRED';
 const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('pnote:owner').first();
 if(!r)return 'OWNER_NOT_SET';
 const owner=JSON.parse(r.payload);return same(owner.hash,await keyHash(key))?true:'NOTE_KEY_MISMATCH';
}
export async function handleNamuh(request,env,reply,deps={}){
 if(request.method!=='GET')return reply({error:'METHOD_NOT_ALLOWED'},405);
 const auth=await ownerOk(request,env);if(auth!==true)return reply({error:auth},auth==='NOTE_KEY_REQUIRED'?401:403);
 const url=new URL(request.url),q=url.searchParams;
 if(url.pathname==='/api/namuh/status'){const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('namuh:notice-status').first(),y=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('namuh:fills-sync').first(),g=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind('namuh:fills-diag').first();return reply({configured:namuhConfigured(env),notice:r?JSON.parse(r.payload):null,fillSync:y?JSON.parse(y.payload):null,fillsDiag:g?JSON.parse(g.payload):null,...(relayOn(env)?{relay:await relayStatus(env)}:{})});}
 if(!namuhConfigured(env))return reply({error:'NAMUH_NOT_CONFIGURED'},503);
 try{
  if(url.pathname==='/api/namuh/fills')return reply(await readFills(env,q.get('from')||'',q.get('to')||'',deps));
  if(url.pathname==='/api/namuh/pnl')return reply(await readPnl(env,q.get('from')||'',q.get('to')||'',deps));
  if(url.pathname==='/api/namuh/chart')return reply(await readChart(env,{code:q.get('code'),tf:q.get('tf')||'D',end:q.get('end')||undefined,mkt:q.get('mkt')||'KRX'},deps));
  return reply({error:'NOT_FOUND'},404);
 }catch(e){
  if(e instanceof NamuhError)return reply({error:e.code,...(e.detail?{detail:e.detail}:{})},e.status);
  return reply({error:'NAMUH_UNAVAILABLE'},502);
 }
}
