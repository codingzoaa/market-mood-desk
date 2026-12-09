import {marketSession,minutes} from './market-session.mjs';
export function fmtMarketTime(value,mode='datetime'){
 if(!value||!Number.isFinite(Date.parse(value)))return '수집 대기';
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value)).map(p=>[p.type,p.value]));
 const date=`${parts.month}.${parts.day}`,time=`${parts.hour}:${parts.minute}`;
 return mode==='time'?time:mode==='date'?date:`${date} ${time} KST`;
}
export function marketStateAt(value,source=''){
 if(!value||!Number.isFinite(Date.parse(value)))return '시각 미확인';
 const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value)),session=marketSession(date),minute=minutes(fmtMarketTime(value,'time').replace(':',''));
 if(minute<minutes(session.open))return '장전';
 if(minute<minutes(session.close))return '장중';
 if(/NXT|통합/i.test(source)&&minute>=16*60&&minute<20*60)return '애프터';
 return '마감';
}
export function sameObservationMinute(a,b){return !!a&&!!b&&Number.isFinite(Date.parse(a))&&Number.isFinite(Date.parse(b))&&Math.floor(Date.parse(a)/60000)===Math.floor(Date.parse(b)/60000);}
