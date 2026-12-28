// 통합 일정 확장(산업 행사·정부 정책)의 공통 규칙. 수집기·Worker·테스트가 같은 정의를 씁니다. 외부 접근 없음.
export const NEW_CATEGORIES=['산업 행사','정부 정책'];
export const CONFIDENCES=['공식 확정','잠정','언론 보도','추정','미확인'];
export const STATUSES=['예정','변경','연기','취소'];// '완료'는 저장하지 않고 읽을 때 날짜로 판단합니다.
export const PHASES=['개최','기조연설','초록 공개','발표','심사','표결','공포','시행','유예 종료','정상회담'];
export const REGIONS=['KR','US','CN','JP','EUROPE','GLOBAL','UNKNOWN'];
const EUROPE=new Set('AD AL AT BA BE BG BY CH CY CZ DE DK EE ES EU FI FR GB GR HR HU IE IS IT LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SK SM UA VA XK'.split(' '));
export const regionOf=code=>['KR','US','CN','JP'].includes(code)?code:EUROPE.has(code)?'EUROPE':/^[A-Z]{2}$/.test(code||'')?'GLOBAL':'UNKNOWN';
/** 여러 관할(정상회담 등)은 국가 코드를 쉼표로 잇고, 지역도 겹치지 않게 잇습니다. */
export const regionsOf=codes=>{const out=[...new Set(String(codes||'').split(',').filter(Boolean).map(regionOf))];return out.length?out:['UNKNOWN'];};
const DAY=/^(\d{4})-(\d{2})-(\d{2})$/;
export const validDay=d=>{const m=DAY.exec(d||'');return !!m&&new Date(Date.UTC(+m[1],m[2]-1,+m[3])).toISOString().slice(0,10)===d;};
export const addDays=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export const dayDiff=(a,b)=>Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000);
const dayFormats=new Map(),dayFormat=tz=>{if(!dayFormats.has(tz))dayFormats.set(tz,new Intl.DateTimeFormat('sv-SE',{timeZone:tz}));return dayFormats.get(tz);};
export const zoneDay=(at,tz='Asia/Seoul')=>dayFormat(tz).format(new Date(at));
export const kstTime=at=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(at));
/** 현지 날짜·시각(IANA 시간대)을 UTC로. 서머타임으로 존재하지 않는 시각은 null. */
export function zonedToUtc(day,time,tz){
 if(!validDay(day)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time||''))return null;
 const want=Date.parse(day+'T'+time+':00Z');let f;
 try{f=new Intl.DateTimeFormat('en-US',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});}catch{return null;}
 const wall=ms=>{const p=Object.fromEntries(f.formatToParts(new Date(ms)).map(x=>[x.type,x.value]));return Date.UTC(+p.year,p.month-1,+p.day,+p.hour,+p.minute,+p.second);};
 let utc=want;for(let i=0;i<3;i++)utc+=want-wall(utc);
 return wall(utc)===want?new Date(utc).toISOString():null;
}
/** 달력에 놓을 날짜 구간. 시각이 있으면 한국 날짜, 날짜만 있으면 현지 달력 날짜 그대로. */
export function displayDays(e){
 if(e.dateOnly)return {from:e.localDate,to:e.localEndDate||e.localDate};
 const from=zoneDay(e.startAt);
 return {from,to:e.endAt?zoneDay(Date.parse(e.endAt)-1):from};
}
const link=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=600?u.href:null;}catch{return null;}};
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
const text=(v,max)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';
const zoneOk=tz=>{try{dayFormat(tz);return typeof tz==='string'&&tz.length<=40;}catch{return false;}};
/** 허용 필드만 남긴 일정. 규칙을 어기면 null(호출한 쪽이 요청 전체를 거부). */
export function cleanEvent(raw,today=null){
 if(!raw||typeof raw!=='object')return null;
 const e={eventId:text(raw.eventId,160),category:raw.category,title:text(raw.title,150),series:text(raw.series,40)||null,edition:text(raw.edition,40)||null,phase:raw.phase,
  startAt:raw.startAt==null?null:iso(raw.startAt),endAt:raw.endAt==null?null:iso(raw.endAt),localDate:raw.localDate,localEndDate:raw.localEndDate||null,dateOnly:raw.dateOnly===true,timezone:raw.timezone,
  countryCode:raw.countryCode==null?'':String(raw.countryCode),sectors:Array.isArray(raw.sectors)?raw.sectors.map(s=>text(s,30)).filter(Boolean).slice(0,8):[],confidence:raw.confidence,status:raw.status||'예정',
  place:text(raw.place,80)||null,sourceId:text(raw.sourceId,40),sourceKey:text(raw.sourceKey,200),sourceName:text(raw.sourceName,60),sourceUrl:link(raw.sourceUrl),evidenceDate:raw.evidenceDate||null,reason:text(raw.reason,120)||null,
  aliases:Array.isArray(raw.aliases)?raw.aliases.map(a=>text(a,160)).filter(Boolean).slice(0,5):[]};
 if(!/^[a-z0-9가-힣][a-z0-9가-힣:._-]{3,159}$/.test(e.eventId)||!/^[a-z0-9-]{2,40}$/.test(e.sourceId)||!e.sourceKey||!e.sourceName||!e.sourceUrl||!e.title)return null;
 if(!NEW_CATEGORIES.includes(e.category)||!PHASES.includes(e.phase)||!CONFIDENCES.includes(e.confidence)||!STATUSES.includes(e.status))return null;
 if(e.countryCode&&!/^[A-Z]{2}(,[A-Z]{2}){0,3}$/.test(e.countryCode))return null;
 if(!zoneOk(e.timezone)||!validDay(e.localDate)||(e.localEndDate&&(!validDay(e.localEndDate)||e.localEndDate<e.localDate||dayDiff(e.localDate,e.localEndDate)>31)))return null;
 if(e.evidenceDate&&!validDay(e.evidenceDate))return null;
 if(e.dateOnly){if(raw.startAt!=null||raw.endAt!=null)return null;}
 else{if(!e.startAt||(raw.endAt!=null&&!e.endAt)||zoneDay(e.startAt,e.timezone)!==e.localDate||(e.endAt&&(e.endAt<=e.startAt||Date.parse(e.endAt)-Date.parse(e.startAt)>31*86400000)))return null;}
 if(today&&(e.localDate<addDays(today,-400)||e.localDate>addDays(today,800)))return null;
 return e;
}
export const rank=c=>({'공식 확정':4,'잠정':3,'언론 보도':2,'추정':1}[c]||0);
/** 알림을 다시 만들 만한 변경만 참: 날짜·시각·연기·취소. 제목 공백·확인 시각·끝 시각 표기만 바뀐 것은 아닙니다. */
export function materialChange(old,next){
 const off=s=>s==='연기'||s==='취소'?s:'예정';
 if(old.localDate!==next.localDate||(old.localEndDate||old.localDate)!==(next.localEndDate||next.localDate))return 'date';
 if(old.dateOnly!==next.dateOnly||(!next.dateOnly&&Date.parse(old.startAt)!==Date.parse(next.startAt)))return 'time';
 return off(old.status)!==off(next.status)?'status':null;
}
export const finished=(e,now=Date.now())=>e.dateOnly?(e.localEndDate||e.localDate)<zoneDay(now,e.timezone||'Asia/Seoul'):Date.parse(e.endAt||e.startAt)<=+now;
/* ---------- 기존 브리핑 일정에 붙이는 지역·신뢰도 ---------- */
const BRIEFING=[[/^미국 BLS$|^미국 BEA$|^미 연준|^미국 연준|^Cboe$|^CES 공식$|^JP모건 공식$/,'US','공식 확정'],[/^KRX KIND$|^한국은행$/,'KR','공식 확정'],[/^WiseReport/,'KR','미확인'],[/^Nasdaq 실적/,'US','미확인']];
/** 모르는 출처는 한국으로 넘겨짚지 않고 미분류(UNKNOWN)로 둡니다. */
export function briefingMeta(e){const m=BRIEFING.find(([re])=>re.test(e?.source||''));return {countryCode:m?m[1]:'',region:m?m[1]:'UNKNOWN',confidence:m?m[2]:'미확인'};}
