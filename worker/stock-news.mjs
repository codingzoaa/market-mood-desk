import {recordDataHealth} from './data-health.mjs';
import {createCoordinatedSession} from './ls-session.mjs';
import {accessToken} from './ls.mjs';
const ENDPOINT='wss://openapi.ls-sec.co.kr:9443/websocket',API='https://market-note-ls-api.kby0991.workers.dev/api/sector-stock-news';
const parts=now=>Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));
export function stockNewsWindow(now=new Date()){const p=parts(now),t=p.hour+p.minute;return ![0,6].includes(new Date(p.year+'-'+p.month+'-'+p.day).getUTCDay())&&t>='0700'&&t<='2000';}// 평일 07:00~20:00 KST (토큰만 세션 잠금을 잠깐 쓰고, 뉴스 수신 웹소켓은 잠금을 잡지 않습니다)
export function parseLSHeadline(message,date,receivedAt=new Date().toISOString()){
 let v;try{v=typeof message==='string'?JSON.parse(message):message;}catch{return null;}
 if(v?.header?.tr_cd!=='NWS'||!v.body)return null;const b=v.body,id=String(b.realkey||''),headline=String(b.title||'').replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim(),rawDate=String(b.date||date.replaceAll('-',''));
 if(!/^[a-zA-Z0-9]{24}$/.test(id)||headline.length<9||headline.length>240||rawDate!==date.replaceAll('-','')||!/^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(String(b.time||'')))return null;
 const time=String(b.time),published=date+'T'+time.slice(0,2)+':'+time.slice(2,4)+':'+time.slice(4,6)+'+09:00';if(Date.parse(published)>Date.parse(receivedAt)+60000)return null;
 return {id,headline,day:date,published,source:'LS증권',provider:'LS증권 종목뉴스',symbols:[...new Set(String(b.code||'').match(/\d{6}/g)||[])],link:API+'?date='+date+'&id='+id};
}
const TOKEN_KEY='oauth:stock-news',NEWS_ERRORS=new Set(['LS_SESSION_BUSY','LS_SESSION_COORDINATOR_UNAVAILABLE','LS_SESSION_COORDINATOR_NOT_CONFIGURED','LS_AUTH_FAILED','LS_NEWS_SUBSCRIPTION_REJECTED','LS_NEWS_CONNECTION_FAILED','LS_NEWS_STORAGE_FAILED']);
// Only fixed codes are stored publicly; raw errors may hold provider text.
export const newsErrorCode=e=>NEWS_ERRORS.has(e?.code)?e.code:NEWS_ERRORS.has(e?.message)?e.message:/^LS_[A-Z_]+$/.test(String(e?.code||''))?'LS_OTHER':'UNKNOWN';
const read=async(env,key)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(key).first();return r?JSON.parse(r.payload):null;};
const write=(env,key,value)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(key,JSON.stringify(value)).run();
export async function readStockNews(env,date,id){const row=await read(env,'stock-news:'+date);const items=row?.items||[];return {date,provider:'LS증권 종목뉴스',coverage:'실시간 수신 표본 · 연결 공백 및 수집 시작 전 기사는 포함하지 않음',status:row?.status||'not_collected',error:row?.error||null,checkedAt:row?.checkedAt||null,items:id?items.filter(x=>x.id===id):items};}
// since(HH:MM)를 주면 그 시각 이후에 나온 기사만 돌려줍니다. 화면이 1분마다 새 기사만 받아 갑니다.
export const newsSince=(news,since)=>since?{...news,since,items:news.items.filter(x=>String(x.published).slice(11,16)>=since)}:news;
// Over the cap, drop the oldest item that names no listed stock first, so stock-tagged headlines survive the whole day.
// 하루 보관 한도. 넘치면 종목이 안 걸린 오래된 뉴스부터 지웁니다.
export const NEWS_CAP=3000;
// ETF·ETN 괴리율/투자유의 같은 기계 공시는 저장하지 않습니다(하루 한도를 종목 재료 기사에 씁니다).
export const NEWS_SKIP=/괴리율 초과|투자유의 안내|상장지수(?:증권|투자신탁)/;
export const evictKey=items=>{for(const [k,v] of items)if(!(v?.symbols||[]).some(s=>s&&s!=='000000'))return k;return items.keys().next().value;};
// Dedicated alarm: OAuth uses the shared gate briefly; the read-only NWS socket
// never blocks price/account sessions, subscribes to orders, or exposes a token.
export async function collectStockNews(env,{now=new Date(),open=createCoordinatedSession,Socket=WebSocket,duration=285000,openAttempts=20,tokenTtl=6*3600000}={}){
 const p=parts(now),date=p.year+'-'+p.month+'-'+p.day,key='stock-news:'+date;if(!stockNewsWindow(now)||!env.LS_APP_KEY||!env.LS_APP_SECRET)return;
 let transport,token,socket,chain=Promise.resolve();const previous=await readStockNews(env,date),items=new Map(previous.items.map(x=>[x.id,x]));let accepted=false;
 try{
  const cached=await read(env,TOKEN_KEY);if(cached?.token&&cached.expires>Date.now()+600000)token=cached.token;
  else{transport=await open(env,{attempts:openAttempts});token=await accessToken(env,transport.fetch,Date.now(),false);await transport.close();transport=null;await write(env,TOKEN_KEY,{token,expires:Date.now()+tokenTtl});}
  await new Promise((resolve,reject)=>{let settled=false;const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);try{socket?.close(1000,'window completed');}catch{}error?reject(error):resolve();};const timer=setTimeout(()=>finish(),duration);
   socket=new Socket(ENDPOINT);socket.addEventListener('open',()=>socket.send(JSON.stringify({header:{token,tr_type:'3'},body:{tr_cd:'NWS',tr_key:'NWS001'}})));
   socket.addEventListener('message',event=>{let payload;try{payload=JSON.parse(event.data);}catch{return;}if(payload?.header?.rsp_cd&&payload.header.rsp_cd!=='00000'&&payload.header.rsp_cd!=='0000'){finish(Object.assign(Error('LS_NEWS_SUBSCRIPTION_REJECTED'),{code:'LS_NEWS_SUBSCRIPTION_REJECTED'}));return;}
    const item=parseLSHeadline(payload,date);if(!item||NEWS_SKIP.test(item.headline))return;accepted=true;items.set(item.id,item);while(items.size>NEWS_CAP)items.delete(evictKey(items));chain=chain.then(()=>write(env,key,{date,status:'receiving',checkedAt:new Date().toISOString(),items:[...items.values()]}));chain.catch(()=>finish(Object.assign(Error('LS_NEWS_STORAGE_FAILED'),{code:'LS_NEWS_STORAGE_FAILED'})));
   });socket.addEventListener('error',()=>finish(Object.assign(Error('LS_NEWS_CONNECTION_FAILED'),{code:'LS_NEWS_CONNECTION_FAILED'})));socket.addEventListener('close',()=>finish());
  });
  await chain;await write(env,key,{date,status:accepted?'received':'no_verified_messages',checkedAt:new Date().toISOString(),items:[...items.values()]});await recordDataHealth(env,'news','success');
 }catch(e){const error=newsErrorCode(e);if(error!=='LS_SESSION_BUSY')await write(env,TOKEN_KEY,{token:null,expires:0}).catch(()=>{});await recordDataHealth(env,'news','failure','SOURCE_UNAVAILABLE');await chain.catch(()=>{});await write(env,key,{date,status:'unavailable',error,checkedAt:new Date().toISOString(),items:[...items.values()]});}
 finally{await transport?.close();try{socket?.close();}catch{}token=null;}
}
