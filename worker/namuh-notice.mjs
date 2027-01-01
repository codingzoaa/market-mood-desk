import {token,getSecret,putSecret,kstDate,mask,namuhConfigured} from './namuh.mjs';
import {krxDayStatus} from '../shared/krx-calendar.mjs';

// 나무증권 실시간 체결통보(d2) 기록 — 조회 API에는 체결 시각이 없어서, 장이 열린 동안
// 체결통보를 받아 시각·가격·수량을 날짜별로 (암호화해) 남깁니다. 주문은 하지 않습니다.
// Durable Object 알람 한 번이 최대 13분 연결을 유지하고, 끝나면 곧바로 다음 연결을 엽니다.
// 연결과 연결 사이 1~2초 동안 온 통보는 놓칠 수 있습니다(그 체결은 시각 없이 평균가만 보입니다).
export const NOTICE_ID='namuh:notice:',STATUS_ID='namuh:notice-status';
const WS_URL='https://api.nhplug.com:7070/websocket',SESSION_MS=13*60000;
const kstClock=(now=new Date())=>{const p={};new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',hourCycle:'h23',hour:'2-digit',minute:'2-digit'}).formatToParts(now).forEach(x=>p[x.type]=x.value);return (+p.hour)*60+(+p.minute);};
/** 통보를 받을 시간: 거래일 07:50~20:10(KST, NXT 프리·애프터마켓 포함). */
export function noticeWindow(now=new Date()){const d=kstDate(now);if(krxDayStatus(d)!=='trading')return false;const m=kstClock(now);return m>=470&&m<1210;}
const num=v=>{const n=Number(String(v??'').replace(/,/g,''));return Number.isFinite(n)?n:0;};
const pick=(b,...k)=>{for(const x of k)if(b?.[x]!=null&&String(b[x]).trim()!=='')return String(b[x]).trim();return '';};
/** 체결통보 한 건 → 저장용. 체결 수량이 없거나 거부된 통보는 버립니다. */
export function normalizeNotice(msg,receivedAt){
 const h=msg?.header,b=msg?.body;if(!h||!b||h.tr_cd!=='d2'||'rsp_cd' in h||'tr_type' in h)return null;
 const qty=num(pick(b,'concqty','concgty','conc_qty')),price=num(pick(b,'concprc','conc_prc'));if(!qty||!price)return null;
 if(/^[1-9Y]$/.test(pick(b,'rejgb')))return null;
 const raw=pick(b,'conctime','conc_time').replace(/\D/g,''),t=raw.length>=6?`${raw.slice(0,2)}:${raw.slice(2,4)}:${raw.slice(4,6)}`:null;
 const at=new Date(receivedAt);
 return {no:pick(b,'orderno','ord_no').replace(/^0+/,''),code:pick(b,'issuecd').replace(/^A/,''),name:pick(b,'issue_nm'),side:pick(b,'slbygb'),qty,price,
  time:t&&/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(t)?t:new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(at),
  timeSource:t?'conctime':'received',acct:pick(b,'accountno')?mask(pick(b,'accountno').replace(/\D/g,'')):null,market:pick(b,'snd_mkt_cd','rmt_mkt_cd')||null,at:at.toISOString()};
}
export async function appendNotice(env,date,n){const id=NOTICE_ID+date,cur=await getSecret(env,id)||{list:[]};
 const key=x=>[x.no,x.time,x.qty,x.price].join('|');if(cur.list.some(x=>key(x)===key(n)))return;cur.list.push(n);await putSecret(env,id,cur);}
export async function noticeStatus(env,patch){const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(STATUS_ID).first();const cur=r?JSON.parse(r.payload):{};
 await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(STATUS_ID,JSON.stringify({...cur,...patch})).run();}
export async function readNoticeStatus(env){const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(STATUS_ID).first();return r?JSON.parse(r.payload):null;}
export async function readNotices(env,date){return (await getSecret(env,NOTICE_ID+date))?.list||[];}

/** 한 세션: 접속 → d2 등록 → 통보 저장 → 끝나면 해제·종료. */
export async function runNoticeSession(env,{open=defaultOpen,until=Date.now()+SESSION_MS,now=()=>Date.now()}={}){
 const tok=await token(env);let ws;
 try{ws=await open();}catch(e){await noticeStatus(env,{lastError:'CONNECT_'+String(e?.message||'FAILED').replace(/[^\w.-]/g,'_').slice(0,60),lastErrorAt:new Date().toISOString()});return {status:'connect-failed'};}
 let saved=0,acked=null;const tasks=[];
 const done=new Promise(resolve=>{
  const timer=setTimeout(resolve,Math.max(0,until-now()));
  ws.addEventListener('close',()=>{clearTimeout(timer);resolve();});
  ws.addEventListener('error',()=>{clearTimeout(timer);resolve();});
  ws.addEventListener('message',ev=>{let msg;try{msg=JSON.parse(typeof ev.data==='string'?ev.data:new TextDecoder().decode(ev.data));}catch{return;}
   const h=msg?.header||{};
   if('rsp_cd' in h||'tr_type' in h){acked=String(h.rsp_cd||'');tasks.push(noticeStatus(env,{lastAck:acked,lastAckMsg:String(h.rsp_msg||'').slice(0,80),lastAckAt:new Date().toISOString()}));return;}
   const n=normalizeNotice(msg,now());if(!n)return;saved++;
   tasks.push(appendNotice(env,kstDate(new Date(now())),n).then(()=>noticeStatus(env,{lastNoticeAt:new Date().toISOString()})));});
 });
 const sub=type=>JSON.stringify({header:{token:tok,tr_type:type},body:{tr_cd:'d2',tr_key:''}});
 ws.send(sub('1'));await noticeStatus(env,{connectedAt:new Date().toISOString(),lastError:null});
 await done;await Promise.allSettled(tasks);
 try{ws.send(sub('2'));}catch{}try{ws.close(1000,'bye');}catch{}
 return {status:'ok',saved,acked};
}
async function defaultOpen(){
 const r=await fetch(WS_URL,{headers:{Upgrade:'websocket'}});const ws=r.webSocket;if(!ws)throw Error('NO_WEBSOCKET_'+r.status);ws.accept();return ws;
}

/** 알람이 최대 13분씩 이어 가며 연결을 유지합니다. */
export class NamuhNotice{
 constructor(state,env){this.state=state;this.env=env;}
 async fetch(request){
  if(request.method!=='POST'||new URL(request.url).pathname!=='/wake')return new Response(null,{status:405});
  if(!namuhConfigured(this.env)||!noticeWindow()||String(this.env.NAMUH_VIA||'')==='relay')return new Response(null,{status:204});/* PC 중계 중에는 PC가 통보 연결을 맡습니다 */
  if(await this.state.storage.getAlarm()===null&&((await this.state.storage.get('active-until'))||0)<Date.now())await this.state.storage.setAlarm(Date.now()+100);
  return new Response(null,{status:202});
 }
 async alarm(){
  if(!namuhConfigured(this.env)||!noticeWindow()||String(this.env.NAMUH_VIA||'')==='relay')return;
  const until=Date.now()+SESSION_MS;await this.state.storage.put('active-until',until+30000);
  try{await runNoticeSession(this.env,{until});}
  catch(e){await noticeStatus(this.env,{lastError:String(e?.code||e?.message||'FAILED').replace(/[^\w.-]/g,'_').slice(0,60),lastErrorAt:new Date().toISOString()}).catch(()=>{});await this.state.storage.delete('active-until');if(noticeWindow())await this.state.storage.setAlarm(Date.now()+60000);return;}
  await this.state.storage.delete('active-until');
  if(noticeWindow())await this.state.storage.setAlarm(Date.now()+1000);
 }
}
