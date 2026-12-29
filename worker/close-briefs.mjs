import {kst} from './ls.mjs';
import {marketSession,minutes} from '../shared/market-session.mjs';
import {krxDayStatus} from '../shared/krx-calendar.mjs';
import {readUSQuotes} from './us-quotes.mjs';

// 마감 브리핑 카드뉴스 텔레그램 발송. 마킨뷰(pulse)의 ?brief=kr|us 화면을 Cloudflare 브라우저로 카드마다 찍어 앨범 하나로 보냅니다.
// 예전 글 브리핑(telegram-delivery.mjs, TELEGRAM_DELIVERY_PAUSED)과는 별개이며, 끄려면 CLOSE_BRIEFS_PAUSED를 "1"로 둡니다.
// 무료 한도: 브라우저 하루 10분, 캡처 10초에 1번. 공개 API 한도(1분 120번)도 있어 캡처 사이를 20초 이상 띄웁니다.
export const PAGE='https://codingzoaa.github.io/pulse/';
const KINDS={kr:{cards:5,title:'국내 증시 마감 브리핑'},us:{cards:8,title:'미국 증시 마감 브리핑'}};
const GAP=20000,LEASE=14*60000,RETRY=10*60000,MAX_TRIES=3;
const valid=n=>typeof n==='number'&&Number.isFinite(n);
const num=(n,d=2)=>n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const pct=n=>(n>0?'+':'')+num(n)+'%';
const eok=n=>(n>0?'+':'')+num(n,0)+'억';
const day=d=>`${+d.slice(5,7)}/${+d.slice(8,10)}(${'일월화수목금토'[new Date(d+'T00:00:00Z').getUTCDay()]})`;
const read=async(env,id)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();return r?.payload?JSON.parse(r.payload):null;};

/** 보낼 때가 된 브리핑과 날짜. 국내는 신고가 집계(17:30쯤)가 끝나면, 늦어도 18:30부터. 미국은 07:00부터, 늦어도 08:00부터 일부 자료가 없어도 보냅니다. */
export async function dueBrief(env,now=new Date(),{quotes=readUSQuotes}={}){
 const k=kst(now);
 // CLOSE_BRIEF_ONCE: 이 날짜의 국내 브리핑만 밤 23:50까지 보냅니다(첫날 예외 발송). 중복 방지는 평소와 같습니다.
 if(k.time>='1700'&&k.time<(env.CLOSE_BRIEF_ONCE===k.date?'2350':'2000')&&krxDayStatus(k.date)==='trading'){
  const d=await read(env,'details:'+k.date),close=minutes(marketSession(k.date).close);
  const closed=['KOSPI','KOSDAQ'].every(m=>{const x=d?.indices?.[m],t=x?.asOf&&kst(new Date(x.asOf));return x&&valid(x.value)&&valid(x.changePct)&&t.date===k.date&&minutes(t.time)>=close;});
  if(!closed)return null;
  if(k.time<'1830'&&(await read(env,'stock-stats:last'))?.date!==k.date)return null;
  return {kind:'kr',date:k.date,caption:krCaption(k.date,d)};
 }
 if(k.time>='0700'&&k.time<'1000'){
  const q=await quotes(env),e=q?.etfClose,age=+now-Date.parse(e?.end);
  if(!e?.final||!(age>=0&&age<30*36e5))return null;
  const c=q.usClose?.date===e.date?q.usClose:null;
  if(k.time<'0800'&&!(c&&q.highs?.date===e.date))return null;
  return {kind:'us',date:e.date,caption:usCaption(e.date,c)};
 }
 return null;
}
export function krCaption(date,d){
 const L=[`📊 국내 증시 마감 브리핑 · ${day(date)}`,''];
 for(const [m,n] of [['KOSPI','코스피'],['KOSDAQ','코스닥']]){
  const x=d.indices[m],f=d.flows?.segments?.[m];L.push(`${n} ${num(x.value)} (${pct(x.changePct)})`);
  if(f&&[f.foreign,f.institution,f.individual].every(valid))L.push(`  외국인 ${eok(f.foreign)} · 기관 ${eok(f.institution)} · 개인 ${eok(f.individual)}`);
 }
 return [...L,'',PAGE].join('\n');
}
export function usCaption(date,c){
 const L=[`📊 미국 증시 마감 브리핑 · 뉴욕 ${day(date)}`,''],by=new Map((c?.rows||[]).map(r=>[r.id,r]));
 for(const [id,n] of [['^GSPC','S&P 500'],['^DJI','다우존스'],['^NDX','나스닥100'],['^SOX','필라델피아 반도체']]){const r=by.get(id);if(r)L.push(`${n} ${num(r.value)} (${pct((r.value/r.prev-1)*100)})`);}
 const t=by.get('^TNX');if(t)L.push(`미 국채 10년 ${num(t.value)}%`);
 return [...L,...(L.length>2?['']:[]),PAGE].join('\n');
}
async function shoot(env,{kind,date},i){
 const r=await env.BROWSER.quickAction('screenshot',{url:`${PAGE}?brief=${kind}&d=${date}`,selector:`.uctr>.ucc:nth-child(${i})`,viewport:{width:480,height:900,deviceScaleFactor:2},
  gotoOptions:{waitUntil:'domcontentloaded',timeout:30000},waitForSelector:{selector:'html[data-bf=ready]',timeout:45000},screenshotOptions:{type:'png'}});
 if(!r.ok||!/^image\/png/.test(r.headers.get('content-type')||'')){await r.body?.cancel();throw Error('CAPTURE_'+kind+i+'_HTTP_'+r.status);}
 const b=await r.arrayBuffer();if(b.byteLength<5000)throw Error('CAPTURE_'+kind+i+'_EMPTY');return b;
}
export async function captureCards(env,brief,{sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 if(!env.BROWSER)throw Error('BROWSER_BINDING_MISSING');
 const out=[];for(let i=1;i<=KINDS[brief.kind].cards;i++){if(i>1)await sleep(GAP);out.push(await shoot(env,brief,i));}return out;
}
/** sent | failed(전달 안 됨이 확실, 다시 시도) | unknown(응답을 못 받음, 두 번 가지 않게 다시 보내지 않음) */
async function telegram(env,method,init,fetcher){
 let r;try{r=await fetcher('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/'+method,{method:'POST',signal:AbortSignal.timeout(60000),...init});}catch{return {status:'unknown',error:'TELEGRAM_NO_RESPONSE'};}
 const d=await r.json().catch(()=>null);
 if(r.ok&&d?.ok===true)return {status:'sent'};
 return {status:r.ok||r.status>=500?'unknown':'failed',error:'TELEGRAM_HTTP_'+r.status};
}
export function sendAlbum(env,caption,images,fetcher=fetch){
 const form=new FormData();form.set('chat_id',env.TELEGRAM_CHAT_ID);
 form.set('media',JSON.stringify(images.map((_,i)=>({type:'photo',media:'attach://c'+(i+1),...(i?{}:{caption:caption.slice(0,1024)})}))));
 images.forEach((b,i)=>form.set('c'+(i+1),new Blob([b],{type:'image/png'}),`card${i+1}.png`));
 return telegram(env,'sendMediaGroup',{body:form},fetcher);
}
const sendText=(env,text,fetcher)=>telegram(env,'sendMessage',{headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text,disable_web_page_preview:true})},fetcher);

/** 5분 크론마다 부릅니다. 날짜·종류마다 한 번만 보내고, 그림을 3번 못 만들면 숫자 요약 글로 대신합니다. */
export async function runCloseBriefs(env,now=new Date(),{fetcher=fetch,quotes,sleep}={}){
 if(env.CLOSE_BRIEFS_PAUSED!=='0'||!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_CHAT_ID)return {status:'off'};
 const brief=await dueBrief(env,now,quotes?{quotes}:{});if(!brief)return {status:'not-due'};
 const id=`close-brief:v1:${brief.date}:${brief.kind}`,at=+now,done=(status,x={})=>env.DB.prepare('UPDATE state SET payload=? WHERE id=?').bind(JSON.stringify({status,at:now.toISOString(),...x}),id).run();
 await env.DB.prepare('INSERT OR IGNORE INTO state(id,payload) VALUES(?,?)').bind(id,JSON.stringify({status:'pending',tries:0})).run();
 const claim=await env.DB.prepare("UPDATE state SET payload=json_set(payload,'$.status','sending','$.until',?) WHERE id=? AND json_extract(payload,'$.status') IN ('pending','sending','retry') AND COALESCE(json_extract(payload,'$.until'),0)<=? RETURNING payload").bind(at+LEASE,id,at).first();
 if(!claim)return {status:'already'};
 const tries=Number(JSON.parse(claim.payload).tries||0)+1;let res;
 // 실행이 중간에 끊겨도 시도 횟수가 남도록 찍기 전에 먼저 적습니다.
 await done('sending',{tries,until:at+LEASE});
 if(tries<=MAX_TRIES)try{res=await sendAlbum(env,brief.caption,await captureCards(env,brief,sleep?{sleep}:{}),fetcher);}
 catch(e){res={status:'failed',error:/^(CAPTURE_\w+|BROWSER_BINDING_MISSING)$/.test(e?.message)?e.message:'CAPTURE_FAILED'};}
 let mode='album';
 if(!res||res.status==='failed'&&tries>=MAX_TRIES){mode='text';const why=res?.error;res=await sendText(env,brief.caption+'\n\n(카드 그림을 만들지 못해 요약만 보냅니다)',fetcher);if(why)res.error=[why,res.error].filter(Boolean).join(' / ');}
 const status=res.status==='failed'?(tries>MAX_TRIES?'failed':'retry'):res.status;
 await done(status,{tries,mode,...(res.error?{error:res.error}:{}),...(status==='retry'?{until:at+RETRY}:{})});
 console.log('CLOSE_BRIEF',brief.date,brief.kind,mode,status,res.error||'');
 return {status,kind:brief.kind,date:brief.date,mode,tries};
}
