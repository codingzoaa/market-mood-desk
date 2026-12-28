import {verifyAny,signingKeys} from './signing-keys.mjs';
import {ensureCalendarTables,tableMissing} from './calendar-schema.mjs';
import {addDays,briefingMeta,cleanEvent,displayDays,finished,materialChange,rank,regionsOf,zoneDay} from '../shared/calendar-model.mjs';
import {safeLink} from '../shared/market-briefing.mjs';

// 산업 행사·정부 정책 일정 저장과 월별 조회. 기존 시장 브리핑(state 표)과 따로 두어 한쪽이 실패해도 다른 쪽이 멈추지 않습니다.
export const CALENDAR_PATH='/internal/calendar-events',MAX_EVENTS=100,MAX_BYTES=300000;
const STATUS='calendar-source-status',REVIEW='calendar-review',NONCE='calendar-nonce:',encoder=new TextEncoder();
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const key=s=>crypto.subtle.importKey('raw',encoder.encode(s),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
const bytes=(time,nonce,body)=>encoder.encode('market-note/calendar-events/v1|POST|'+CALENDAR_PATH+'|'+time+'|'+nonce+'|'+body);
export async function calendarSignature(secret,time,nonce,body){return hex(await crypto.subtle.sign('HMAC',await key(secret),bytes(time,nonce,body)));}
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(s))).slice(0,32);
const state=async(env,id)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();try{return r?JSON.parse(r.payload):null;}catch{return null;}};
const putState=(env,id,v)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify(v));

const fromRow=r=>({eventId:r.event_id,category:r.category,title:r.title,series:r.series,edition:r.edition,phase:r.phase,startAt:r.start_at_utc,endAt:r.end_at_utc,localDate:r.local_date,localEndDate:r.local_end_date,dateOnly:!!r.date_only,timezone:r.timezone,countryCode:r.country_code,confidence:r.confidence,status:r.status,version:r.version,sourceId:r.source_id,evidenceDate:r.evidence_date});
const FIELDS=['eventId','category','title','series','edition','phase','startAt','endAt','localDate','localEndDate','dateOnly','timezone','from','to','countryCode','region','place','sectorsJson','aliasesJson','confidence','status','sourceId','sourceName','sourceUrl','evidenceDate'];
const COLUMNS=['event_id','category','title','series','edition','phase','start_at_utc','end_at_utc','local_date','local_end_date','date_only','timezone','from_day','to_day','country_code','region','place','sectors_json','aliases_json','confidence','status','source_id','source_name','source_url','evidence_date'];
const pick=FIELDS.map(f=>`json_extract(j.value,'$.${f}')`);
const pack=e=>{const d=displayDays(e);return {...e,dateOnly:e.dateOnly?1:0,from:d.from,to:d.to,region:regionsOf(e.countryCode).join(','),sectorsJson:JSON.stringify(e.sectors||[]),aliasesJson:JSON.stringify(e.aliases||[])};};

/**
 * 수집한 일정을 저장된 일정과 비교합니다.
 * - 같은 원문 키는 처음 정해진 event_id에 계속 붙습니다(날짜·주소가 바뀌어도 새 일정이 생기지 않음).
 * - 더 약한 근거나, 등급이 같은 다른 출처의 엇갈린 날짜는 덮어쓰지 않고 calendar_sources.conflict에 남깁니다.
 * - 바뀐 건은 이력 삽입과 버전 조건부 갱신을 한 batch(트랜잭션)로 처리합니다. 동시에 두 번 실행돼도 한 번만 반영됩니다.
 */
export async function applyCalendarEvents(env,incoming,now=new Date()){
 await ensureCalendarTables(env);
 const at=now.toISOString(),result={created:0,changed:0,unchanged:0,conflicts:0,ignored:0};if(!incoming.length)return result;
 const list=[...incoming].sort((a,b)=>rank(b.confidence)-rank(a.confidence));
 const known=(await env.DB.prepare("SELECT s.* FROM json_each(?) j JOIN calendar_sources s ON s.source_id=json_extract(j.value,'$[0]') AND s.source_key=json_extract(j.value,'$[1]')").bind(JSON.stringify(list.map(e=>[e.sourceId,e.sourceKey]))).all()).results;
 const alias=new Map(known.map(r=>[r.source_id+'|'+r.source_key,r]));
 for(const e of list){const k=alias.get(e.sourceId+'|'+e.sourceKey);if(k)e.eventId=k.event_id;}
 const rows=(await env.DB.prepare('SELECT * FROM calendar_events WHERE event_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify([...new Set(list.map(e=>e.eventId))])).all()).results;
 const saved=new Map(rows.map(r=>[r.event_id,fromRow(r)])),done=new Set(),create=[],change=[],touch=[],evidence=[];
 for(const e of list){
  const old=saved.get(e.eventId),prior=alias.get(e.sourceId+'|'+e.sourceKey);let conflict=null;
  if(!old){create.push(pack(e));saved.set(e.eventId,{...e,version:1});done.add(e.eventId);result.created++;}
  else{
   const diff=materialChange(old,e),own=old.sourceId===e.sourceId,stale=!!(own&&e.evidenceDate&&old.evidenceDate&&e.evidenceDate<old.evidenceDate);
   const wins=!done.has(e.eventId)&&!stale&&(own||rank(e.confidence)>rank(old.confidence));
   if(stale){result.ignored++;continue;}
   if(!wins){if(diff){conflict=JSON.stringify({localDate:e.localDate,startAt:e.startAt||null,status:e.status});result.conflicts++;}else result.unchanged++;}
   else if(diff){
    // 원문은 바뀐 날짜를 그냥 '예정'으로 적으므로, 저장할 때 '변경'으로 표시합니다.
    const status=['연기','취소'].includes(e.status)?e.status:'변경';
    change.push({...pack({...e,status}),version:old.version,reason:e.reason||{date:'날짜 변경',time:old.dateOnly&&!e.dateOnly?'시각 확정':'시각 변경',status:status==='변경'?'일정 재확정':status}[diff]});
    done.add(e.eventId);saved.set(e.eventId,{...e,status,version:old.version+1});result.changed++;
   }else{touch.push(pack({...e,status:old.status}));done.add(e.eventId);result.unchanged++;}
  }
  const hash=await sha(JSON.stringify([e.title,e.localDate,e.localEndDate,e.startAt,e.status]));
  evidence.push({s:e.sourceId,k:e.sourceKey,id:e.eventId,url:e.sourceUrl,hash,ev:e.evidenceDate,conflict,changed:prior&&prior.content_hash===hash?prior.changed_at:at});
 }
 const q=[];
 // 확인 시각은 이번 수집에서 실제로 확인한 시각(verifiedAt)만 씁니다.
 if(create.length)q.push(env.DB.prepare(`INSERT OR IGNORE INTO calendar_events(${COLUMNS.join(',')},version,verified_at,changed_at,updated_at) SELECT ${pick.join(',')},1,COALESCE(json_extract(j.value,'$.verifiedAt'),?2),?2,?2 FROM json_each(?1) j`).bind(JSON.stringify(create),at));
 if(change.length){const j=JSON.stringify(change);
  q.push(env.DB.prepare(`INSERT OR IGNORE INTO calendar_revisions(event_id,version,prev_date,prev_end_date,prev_start_at_utc,prev_status,new_date,new_end_date,new_start_at_utc,new_status,reason,source_name,source_url,confirmed_at)
   SELECT e.event_id,e.version+1,e.local_date,e.local_end_date,e.start_at_utc,e.status,json_extract(j.value,'$.localDate'),json_extract(j.value,'$.localEndDate'),json_extract(j.value,'$.startAt'),json_extract(j.value,'$.status'),json_extract(j.value,'$.reason'),json_extract(j.value,'$.sourceName'),json_extract(j.value,'$.sourceUrl'),?2
   FROM json_each(?1) j JOIN calendar_events e ON e.event_id=json_extract(j.value,'$.eventId') AND e.version=json_extract(j.value,'$.version')`).bind(j,at));
  q.push(env.DB.prepare(`UPDATE calendar_events SET ${COLUMNS.slice(1).map((c,i)=>`${c}=${pick[i+1]}`).join(',')},version=version+1,verified_at=COALESCE(json_extract(j.value,'$.verifiedAt'),?2),changed_at=?2,updated_at=?2 FROM json_each(?1) j WHERE calendar_events.event_id=json_extract(j.value,'$.eventId') AND calendar_events.version=json_extract(j.value,'$.version')`).bind(j,at));
  q.push(env.DB.prepare("UPDATE calendar_alert_logs SET status='superseded' WHERE status='retry' AND event_id IN (SELECT json_extract(value,'$.eventId') FROM json_each(?))").bind(j));
 }
 if(touch.length)q.push(env.DB.prepare(`UPDATE calendar_events SET ${['title','country_code','region','place','sectors_json','aliases_json','confidence','source_id','source_name','source_url','end_at_utc'].map(c=>`${c}=${pick[COLUMNS.indexOf(c)]}`).join(',')},evidence_date=COALESCE(json_extract(j.value,'$.evidenceDate'),evidence_date),verified_at=COALESCE(json_extract(j.value,'$.verifiedAt'),?2) FROM json_each(?1) j WHERE calendar_events.event_id=json_extract(j.value,'$.eventId')`).bind(JSON.stringify(touch),at));
 if(evidence.length)q.push(env.DB.prepare(`INSERT INTO calendar_sources(source_id,source_key,event_id,source_url,content_hash,evidence_date,last_success_at,changed_at,conflict) SELECT json_extract(j.value,'$.s'),json_extract(j.value,'$.k'),json_extract(j.value,'$.id'),json_extract(j.value,'$.url'),json_extract(j.value,'$.hash'),json_extract(j.value,'$.ev'),?2,json_extract(j.value,'$.changed'),json_extract(j.value,'$.conflict') FROM json_each(?1) j WHERE true
  ON CONFLICT(source_id,source_key) DO UPDATE SET source_url=excluded.source_url,content_hash=excluded.content_hash,evidence_date=COALESCE(excluded.evidence_date,evidence_date),last_success_at=excluded.last_success_at,changed_at=excluded.changed_at,conflict=excluded.conflict`).bind(JSON.stringify(evidence),at));
 if(q.length)await env.DB.batch(q);
 return result;
}

/** 출처별 상태. 실패는 마지막 성공 시각을 지우지 않고, 일정도 건드리지 않습니다(수집 실패는 취소가 아님). */
async function saveSources(env,sources,at){
 const old=await state(env,STATUS)||{},next={...old};
 for(const s of sources){const p=old[s.id]||{};next[s.id]={label:s.label,status:s.status,checkedAt:at,lastSuccessAt:s.status==='ready'?at:p.lastSuccessAt||null,error:s.status==='ready'?null:s.error||'SOURCE_UNAVAILABLE'};}
 const failed=sources.filter(s=>s.status==='delayed').map(s=>s.id),q=[putState(env,STATUS,next)];
 if(failed.length)q.push(env.DB.prepare('UPDATE calendar_sources SET last_failure_at=? WHERE source_id IN (SELECT value FROM json_each(?))').bind(at,JSON.stringify(failed)));
 await env.DB.batch(q);
}
const cleanSource=s=>s&&/^[a-z0-9-]{2,40}$/.test(s.id||'')&&typeof s.label==='string'&&s.label.length<=60&&['ready','delayed','unlinked'].includes(s.status)?{id:s.id,label:s.label,status:s.status,error:/^[A-Z0-9_]{2,40}$/.test(s.error||'')?s.error:null}:null;
const cleanCandidate=c=>c&&typeof c.headline==='string'&&c.headline.length<=240&&safeLink(c.link)&&/^[A-Z_]{3,40}$/.test(c.why||'')?{headline:c.headline,link:safeLink(c.link),published:Number.isFinite(Date.parse(c.published))?c.published:null,why:c.why}:null;

export async function handleCalendarEvents(request,env,now=new Date()){
 const reply=(d,status=200)=>Response.json(d,{status,headers:{'Cache-Control':'no-store'}});
 if(request.method!=='POST'||request.headers.has('Origin'))return reply({error:'METHOD_NOT_ALLOWED'},403);
 if(Number(request.headers.get('content-length')||0)>MAX_BYTES)return reply({error:'BODY_TOO_LARGE'},413);
 const time=request.headers.get('X-Market-Time'),nonce=request.headers.get('X-Market-Nonce'),signature=request.headers.get('X-Market-Signature'),body=await request.text();
 if(encoder.encode(body).length>MAX_BYTES)return reply({error:'BODY_TOO_LARGE'},413);
 if(!signingKeys(env).length||!/^\d{13}$/.test(time||'')||Math.abs(+now-Number(time))>300000||!/^[-a-f0-9]{36}$/.test(nonce||'')||!/^[a-f0-9]{64}$/.test(signature||''))return reply({error:'AUTH_REQUIRED'},401);
 if(!await verifyAny(env,k=>key(String(k).trim()),Uint8Array.from(signature.match(/../g).map(x=>parseInt(x,16))),bytes(time,nonce,body)))return reply({error:'AUTH_REQUIRED'},401);
 let data;try{data=JSON.parse(body);}catch{return reply({error:'INPUT'},400);}
 const today=zoneDay(now);
 if(data?.schemaVersion!==1||!Array.isArray(data.events)||data.events.length>MAX_EVENTS||!Array.isArray(data.sources)||data.sources.length>40||(data.candidates!==undefined&&(!Array.isArray(data.candidates)||data.candidates.length>50)))return reply({error:'INPUT'},400);
 const events=data.events.map(e=>cleanEvent(e,today)),bad=events.findIndex(e=>!e);if(bad>=0)return reply({error:'EVENT_INPUT',index:bad},400);
 const sources=data.sources.map(cleanSource),candidates=(data.candidates||[]).map(cleanCandidate);if(sources.includes(null)||candidates.includes(null))return reply({error:'SOURCE_INPUT'},400);
 try{
  // 같은 요청을 그대로 다시 보내면 처리하지 않습니다. 새 nonce로 같은 내용을 보내면 비교 결과가 같아 아무것도 바뀌지 않습니다.
  const lease=await env.DB.prepare('INSERT OR IGNORE INTO state(id,payload) VALUES(?,?)').bind(NONCE+nonce,JSON.stringify({at:now.toISOString()})).run();if(!lease.meta?.changes)return reply({error:'REPLAY'},409);
  const result=await applyCalendarEvents(env,events,now);
  await saveSources(env,sources,now.toISOString());
  const seen=candidates.length?(await state(env,REVIEW))?.items||[]:[];
  await env.DB.batch([env.DB.prepare("DELETE FROM state WHERE id>=? AND id<'calendar-nonce;' AND json_extract(payload,'$.at')<?").bind(NONCE,new Date(+now-3600000).toISOString()),
   ...(candidates.length?[putState(env,REVIEW,{updatedAt:now.toISOString(),items:[...new Map([...candidates,...seen].map(c=>[c.link,c])).values()].slice(0,100)})]:[])]);
  return reply({status:'stored',...result});
 }catch{return reply({error:'CALENDAR_STORAGE_UNAVAILABLE'},503);}
}

/** 기존 브리핑 일정 가운데 날짜와 무관한 고정 ID가 있는 것만 같은 비교·알림에 연결합니다. 이번에 확인한(verifiedAt) 건만 씁니다. */
export const stableBriefingId=id=>/^kind-listing-/.test(id||'')||/^issue-(?!ces)/.test(id||'');
export async function syncBriefingEvents(env,events,now=new Date()){
 const list=(events||[]).filter(e=>stableBriefingId(e?.id)&&Number.isFinite(Date.parse(e.at))&&Date.parse(e.verifiedAt)>+now-3600000&&safeLink(e.sourceUrl)).map(e=>{const m=briefingMeta(e),day=zoneDay(e.at);
  return {eventId:e.id,category:e.category,title:String(e.title).slice(0,150),series:null,edition:null,phase:e.category==='공모'?'상장':'개최',startAt:e.dateOnly?null:new Date(e.at).toISOString(),endAt:null,localDate:day,localEndDate:null,dateOnly:e.dateOnly===true,timezone:'Asia/Seoul',countryCode:m.countryCode,sectors:[],confidence:m.confidence,status:'예정',place:null,sourceId:'briefing',sourceKey:e.id,sourceName:String(e.source||'기존 일정').slice(0,60),sourceUrl:safeLink(e.sourceUrl),evidenceDate:null,reason:null,aliases:[],verifiedAt:new Date(e.verifiedAt).toISOString()};});
 return applyCalendarEvents(env,list,now);
}

const monthOf=d=>d.slice(0,7);
export function validMonth(month,now=new Date()){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month||''))return false;
 const n=m=>+m.slice(0,4)*12+ +m.slice(5),d=n(month)-n(monthOf(zoneDay(now)));return d>=-12&&d<=18;
}
export async function readCalendarEvents(env,month,now=new Date()){
 const from=month+'-01',to=addDays(new Date(Date.UTC(+month.slice(0,4),+month.slice(5),1)).toISOString().slice(0,10),-1),base={schemaVersion:1,month,generatedAt:now.toISOString()};
 let rows;
 try{rows=(await env.DB.prepare('SELECT * FROM calendar_events WHERE from_day<=? AND to_day>=? ORDER BY from_day,start_at_utc,event_id LIMIT 1000').bind(to,from).all()).results;}
 catch(e){if(tableMissing(e))return {...base,events:[],revisions:[],sources:[]};throw e;}
 const revisions=rows.some(r=>r.version>1)?(await env.DB.prepare('SELECT * FROM calendar_revisions WHERE event_id IN (SELECT value FROM json_each(?)) ORDER BY event_id,version').bind(JSON.stringify(rows.filter(r=>r.version>1).map(r=>r.event_id))).all()).results:[];
 const sources=await state(env,STATUS)||{},list=v=>{try{return JSON.parse(v);}catch{return [];}};
 return {...base,
  // 기존 브리핑에서 온 일정은 브리핑 응답에 이미 있으므로 이력만 내보냅니다.
  events:rows.filter(r=>r.source_id!=='briefing').map(r=>({eventId:r.event_id,category:r.category,title:r.title,series:r.series,edition:r.edition,phase:r.phase,startAt:r.start_at_utc,endAt:r.end_at_utc,localDate:r.local_date,localEndDate:r.local_end_date,dateOnly:!!r.date_only,timezone:r.timezone,fromDay:r.from_day,toDay:r.to_day,countryCode:r.country_code,regions:r.region.split(','),place:r.place,sectors:list(r.sectors_json),aliases:list(r.aliases_json),confidence:r.confidence,status:['연기','취소'].includes(r.status)||!finished(fromRow(r),now)?r.status:'완료',version:r.version,sourceId:r.source_id,source:r.source_name,sourceUrl:r.source_url,verifiedAt:r.verified_at})),
  revisions:revisions.map(r=>({eventId:r.event_id,version:r.version,prevDate:r.prev_date,prevEndDate:r.prev_end_date,prevStartAt:r.prev_start_at_utc,prevStatus:r.prev_status,newDate:r.new_date,newEndDate:r.new_end_date,newStartAt:r.new_start_at_utc,newStatus:r.new_status,reason:r.reason,source:r.source_name,sourceUrl:r.source_url,confirmedAt:r.confirmed_at})),
  sources:Object.entries(sources).map(([id,s])=>({id,label:s.label,status:s.status,checkedAt:s.checkedAt,lastSuccessAt:s.lastSuccessAt}))};
}
