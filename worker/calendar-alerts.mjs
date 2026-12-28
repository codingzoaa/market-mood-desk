import {ownerOk} from './namuh.mjs';
import {ensureCalendarTables,tableMissing} from './calendar-schema.mjs';
import {addDays,kstTime,zoneDay,zonedToUtc} from '../shared/calendar-model.mjs';

// 통합 일정 사전 알림. 5분 cron마다 '지금 보낼 단계'를 저장된 최신 일정으로 다시 계산하므로 미리 만들어 둔 예약이 남지 않습니다.
// 봇 토큰·채팅 ID는 전송 요청에만 쓰고 응답·로그·D1에는 남기지 않습니다. 받는 사람은 항상 서버 비밀값(TELEGRAM_CHAT_ID)입니다.
export const ALERT_LINK='https://codingzoaa.github.io/pulse/#calendar';
export const ALERT_CATEGORIES=['산업 행사','정부 정책','공모','종목이슈'],ALERT_CONFIDENCES=['공식 확정','잠정','언론 보도','추정'];
const OFFSETS=[7,3,1,0],RECIPIENT='owner',GRACE=3600000,CHANGE_WINDOW=86400000,MAX_TEXT=3800,MAX_ATTEMPTS=5;
export const defaultSettings=()=>({enabled:false,stages:OFFSETS.map(offset=>({offset,on:true,time:'07:00'})),categories:['산업 행사','정부 정책'],confidences:['공식 확정','잠정'],changesEnabled:false});
const stageName=n=>n?'D-'+n:'당일';
const parse=(v,d)=>{try{return JSON.parse(v);}catch{return d;}};
export function cleanSettings(raw){
 if(!raw||typeof raw.enabled!=='boolean'||typeof raw.changesEnabled!=='boolean')return null;
 if(!Array.isArray(raw.stages)||raw.stages.length!==OFFSETS.length||!Array.isArray(raw.categories)||!Array.isArray(raw.confidences))return null;
 const stages=OFFSETS.map(o=>raw.stages.find(s=>s?.offset===o));
 if(stages.some(s=>!s||typeof s.on!=='boolean'||!/^([01]\d|2[0-3]):[0-5][05]$/.test(s.time||'')))return null;
 const ok=(list,all)=>list.every(x=>all.includes(x))&&new Set(list).size===list.length;
 if(!ok(raw.categories,ALERT_CATEGORIES)||!ok(raw.confidences,ALERT_CONFIDENCES))return null;
 return {enabled:raw.enabled,changesEnabled:raw.changesEnabled,stages:stages.map(s=>({offset:s.offset,on:s.on,time:s.time})),categories:raw.categories,confidences:raw.confidences};
}
export async function readSettings(env){
 let r=null;try{r=await env.DB.prepare('SELECT * FROM calendar_alert_settings WHERE owner=?').bind(RECIPIENT).first();}catch(e){if(!tableMissing(e))throw e;}
 if(r)return {enabled:!!r.enabled,changesEnabled:!!r.changes_enabled,stages:parse(r.stages_json,[]),categories:parse(r.categories_json,[]),confidences:parse(r.confidences_json,[]),enabledAt:r.enabled_at,changesEnabledAt:r.changes_enabled_at,updatedAt:r.updated_at,saved:true};
 // 화면 인증을 못 쓰는 경우 서버 환경 설정으로만 켤 수 있습니다(CALENDAR_ALERTS_DEFAULT_ON="1", 권장 초기값 적용).
 return {...defaultSettings(),enabled:env.CALENDAR_ALERTS_DEFAULT_ON==='1',enabledAt:null,changesEnabledAt:null,saved:false};
}
const publicSettings=(s,env)=>({enabled:s.enabled,changesEnabled:s.changesEnabled,stages:s.stages,categories:s.categories,confidences:s.confidences,paused:env.CALENDAR_ALERTS_PAUSED==='1',telegramReady:Boolean(env.TELEGRAM_BOT_TOKEN&&env.TELEGRAM_CHAT_ID)});
/** GET·PUT /api/calendar-alerts — 둘 다 소유자 키가 있어야 합니다. 발송 대상 변경이나 즉시 전송 기능은 없습니다. */
export async function handleCalendarAlerts(request,env,reply,now=new Date()){
 const auth=await ownerOk(request,env);if(auth!==true)return reply({error:auth},auth==='NOTE_KEY_REQUIRED'?401:403);// 여기서는 소유자를 새로 등록하지 않습니다.
 if(request.method==='GET')return reply(publicSettings(await readSettings(env),env));
 if(request.method!=='PUT')return reply({error:'METHOD_NOT_ALLOWED'},405);
 const raw=await request.text();if(raw.length>4000)return reply({error:'BODY_TOO_LARGE'},413);
 const next=cleanSettings(parse(raw,null));if(!next)return reply({error:'SETTINGS_INPUT'},400);
 await ensureCalendarTables(env);
 const old=await readSettings(env),at=now.toISOString(),on=(is,was,when)=>is?(was&&when?when:at):null;
 await env.DB.prepare('INSERT INTO calendar_alert_settings(owner,enabled,stages_json,categories_json,confidences_json,changes_enabled,enabled_at,changes_enabled_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET enabled=excluded.enabled,stages_json=excluded.stages_json,categories_json=excluded.categories_json,confidences_json=excluded.confidences_json,changes_enabled=excluded.changes_enabled,enabled_at=excluded.enabled_at,changes_enabled_at=excluded.changes_enabled_at,updated_at=excluded.updated_at')
  .bind(RECIPIENT,+next.enabled,JSON.stringify(next.stages),JSON.stringify(next.categories),JSON.stringify(next.confidences),+next.changesEnabled,on(next.enabled,old.enabled,old.enabledAt),on(next.enabled&&next.changesEnabled,old.enabled&&old.changesEnabled,old.changesEnabledAt),at).run();
 return reply(publicSettings(await readSettings(env),env));
}

const wd=d=>'일월화수목금토'[new Date(d+'T00:00:00Z').getUTCDay()],md=d=>`${+d.slice(5,7)}/${+d.slice(8,10)}(${wd(d)})`;
const when=(day,end,start)=>start?`${md(zoneDay(start))} ${kstTime(start)} KST`:md(day)+(end&&end!==day?'~'+md(end):'')+' 시간 미정';
const line=e=>`• ${e.title}\n  ${when(e.local_date,e.local_end_date,e.start_at_utc)} · ${e.confidence} · ${e.source_name}`;
const changeLine=e=>`• [${e.new_status}] ${e.title}\n  ${when(e.prev_date,e.prev_end_date,e.prev_start_at_utc)} → ${e.new_status==='취소'?'취소':e.new_status==='연기'&&e.prev_date===e.new_date?'새 날짜 미정':when(e.new_date,e.new_end_date,e.new_start_at_utc)}\n  ${e.confidence} · ${e.source_name}`;
/** 길이 제한에 맞춰 일정 단위로 나눕니다. */
export function splitMessages(head,items,render){
 const out=[];let cur=null;const foot='\n\n'+ALERT_LINK;
 for(const e of items){const t=render(e).slice(0,600);if(!cur||(head+'\n\n'+cur.lines.join('\n')+'\n'+t+foot).length>MAX_TEXT){cur={lines:[],events:[]};out.push(cur);}cur.lines.push(t);cur.events.push(e);}
 return out.map((c,i)=>({events:c.events,text:head+(out.length>1?` (${i+1}/${out.length})`:'')+'\n\n'+c.lines.join('\n')+foot}));
}
/** 결과: sent | retry(429) | failed(4xx, 전달 안 됨이 확실) | unknown(타임아웃·5xx, 다시 보내지 않음) */
async function transmit(env,text,fetcher){
 let r;try{r=await fetcher('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/sendMessage',{method:'POST',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text,disable_web_page_preview:true})});}
 catch{return {status:'unknown',error:'TELEGRAM_NO_RESPONSE'};}
 const d=await r.json().catch(()=>null);
 if(r.ok)return d?.ok===true?{status:'sent'}:{status:'unknown',error:'TELEGRAM_UNREADABLE'};
 if(r.status===429)return {status:'retry',wait:Math.min(3600,Math.max(1,Number(d?.parameters?.retry_after)||60)),error:'TELEGRAM_HTTP_429'};
 return {status:r.status<500?'failed':'unknown',error:'TELEGRAM_HTTP_'+r.status};
}
async function deliver(env,stage,head,events,render,settings,now,fetcher){
 if(!events.length)return 0;
 const at=now.toISOString(),pack=list=>JSON.stringify(list.map(e=>({id:e.event_id,v:e.version})));
 // 선점: UNIQUE(받는 사람, 일정, 버전, 단계). 같은 cron이 두 번 돌아도 한쪽만 행을 돌려받습니다.
 const claimed=(await env.DB.prepare(`INSERT INTO calendar_alert_logs(recipient,event_id,version,stage,status,claimed_at) SELECT ?1,json_extract(value,'$.id'),json_extract(value,'$.v'),?2,'claimed',?3 FROM json_each(?4) WHERE true
  ON CONFLICT(recipient,event_id,version,stage) DO UPDATE SET status='claimed',claimed_at=excluded.claimed_at,attempts=attempts+1,retry_at=NULL WHERE calendar_alert_logs.status='retry' AND calendar_alert_logs.retry_at<=excluded.claimed_at RETURNING event_id,attempts`).bind(RECIPIENT,stage,at,pack(events)).all()).results;
 const mine=new Map(claimed.map(r=>[r.event_id,r.attempts]));
 const mark=(list,status,extra={})=>list.length?env.DB.prepare("UPDATE calendar_alert_logs SET status=?1,sent_at=?2,retry_at=?3,error=?4 WHERE recipient=?5 AND stage=?6 AND status='claimed' AND EXISTS(SELECT 1 FROM json_each(?7) j WHERE json_extract(j.value,'$.id')=event_id AND json_extract(j.value,'$.v')=version)").bind(status,status==='sent'?at:null,extra.retryAt||null,extra.error||null,RECIPIENT,stage,pack(list)).run():null;
 let sent=0,blocked=null;const parts=splitMessages(head,events.filter(e=>mine.has(e.event_id)),render);
 for(const part of parts){
  if(blocked){await mark(part.events,'retry',blocked);continue;}
  // 전송 직전 재확인: 버전이 바뀌었거나 취소됐거나 그사이 설정을 끈 건은 보내지 않습니다.
  const cur=await readSettings(env),live=new Map((await env.DB.prepare('SELECT event_id,version,status,category,confidence FROM calendar_events WHERE event_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(part.events.map(e=>e.event_id))).all()).results.map(r=>[r.event_id,r]));
  const allowed=cur.enabled&&(stage==='change'?cur.changesEnabled:cur.stages.some(s=>s.on&&stageName(s.offset)===stage));
  const good=allowed?part.events.filter(e=>{const l=live.get(e.event_id);return l&&l.version===e.version&&cur.categories.includes(l.category)&&cur.confidences.includes(l.confidence)&&(stage==='change'||!['연기','취소'].includes(l.status));}):[];
  await mark(part.events.filter(e=>!good.includes(e)),'skipped');if(!good.length)continue;
  const res=await transmit(env,good.length===part.events.length?part.text:splitMessages(head,good,render)[0].text,fetcher);
  if(res.status==='retry'){const over=good.some(e=>mine.get(e.event_id)>=MAX_ATTEMPTS);blocked={retryAt:new Date(+now+res.wait*1000).toISOString(),error:res.error};await mark(good,over?'failed':'retry',blocked);continue;}
  await mark(good,res.status,{error:res.error});if(res.status==='sent')sent+=good.length;
  console.log('CALENDAR_ALERT',stage,res.status,good.length);
 }
 return sent;
}
export async function runCalendarAlerts(env,now=new Date(),{fetcher=fetch}={}){
 if(env.CALENDAR_ALERTS_PAUSED==='1'||!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_CHAT_ID)return {status:'off'};
 const s=await readSettings(env);if(!s.enabled)return {status:'disabled'};
 if(!s.saved)await ensureCalendarTables(env);
 const today=zoneDay(now),filter=[JSON.stringify(s.categories),JSON.stringify(s.confidences)],out={status:'ok',changes:0,stages:{}};
 const inFilter="e.category IN (SELECT value FROM json_each(?1)) AND e.confidence IN (SELECT value FROM json_each(?2))";
 if(s.changesEnabled&&s.changesEnabledAt){
  const since=new Date(Math.max(+now-CHANGE_WINDOW,Date.parse(s.changesEnabledAt))).toISOString();
  const rows=(await env.DB.prepare(`SELECT e.*,r.prev_date,r.prev_end_date,r.prev_start_at_utc,r.new_date,r.new_end_date,r.new_start_at_utc,r.new_status FROM calendar_revisions r JOIN calendar_events e ON e.event_id=r.event_id AND e.version=r.version WHERE ${inFilter} AND r.confirmed_at>?3 AND (e.to_day>=?4 OR COALESCE(r.prev_end_date,r.prev_date)>=?4) ORDER BY r.confirmed_at LIMIT 100`).bind(...filter,since,today).all()).results;
  out.changes=await deliver(env,'change','🔔 마킨뷰 일정 변경',rows,changeLine,s,now,fetcher);
 }
 for(const st of s.stages){
  if(!st.on)continue;const slot=Date.parse(zonedToUtc(today,st.time,'Asia/Seoul'));
  // 발송 시각부터 1시간 안에서만(429 재시도 포함) 보냅니다. 설정을 켜거나 바꾸기 전·일정이 생기거나 바뀌기 전의 지난 단계는 소급하지 않습니다.
  if(+now<slot||+now>=slot+GRACE||(s.updatedAt&&Date.parse(s.updatedAt)>slot))continue;
  const day=addDays(today,st.offset);
  const rows=(await env.DB.prepare(`SELECT e.* FROM calendar_events e WHERE ${inFilter} AND e.from_day=?3 AND e.status IN ('예정','변경') AND e.changed_at<=?4 AND (e.start_at_utc IS NULL OR e.start_at_utc>?5)
   AND NOT EXISTS(SELECT 1 FROM calendar_alert_logs l WHERE l.recipient=?6 AND l.event_id=e.event_id AND l.version=e.version AND l.stage='change' AND l.status IN ('sent','unknown','claimed','retry') AND l.claimed_at>=?7) ORDER BY e.start_at_utc IS NULL,e.start_at_utc,e.title LIMIT 200`)
   .bind(...filter,day,new Date(slot).toISOString(),now.toISOString(),RECIPIENT,zonedToUtc(today,'00:00','Asia/Seoul')).all()).results;
  const name=stageName(st.offset);out.stages[name]=await deliver(env,name,`📅 마킨뷰 일정 ${name} · ${md(day)}`,rows,line,s,now,fetcher);
 }
 return out;
}
