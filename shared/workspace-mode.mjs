import {krxDayStatus} from './krx-calendar.mjs';
import {marketSession,minutes} from './market-session.mjs';

export const workspaceModes=['pre','live','after','us'];
export function zonedClock(now, zone){
 const date=new Date(now);
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));
 return {date:parts.year+'-'+parts.month+'-'+parts.day, minute:Number(parts.hour)*60+Number(parts.minute), weekday:parts.weekday};
}
export function workspaceMode(now=Date.now()){
 const kst=zonedClock(now,'Asia/Seoul');
 if(kst.minute>=1200||kst.minute<420)return 'us';
 if(['weekend','holiday'].includes(krxDayStatus(kst.date)))return 'after';
 const hours=marketSession(kst.date);
 return kst.minute<minutes(hours.open)?'pre':kst.minute<minutes(hours.close)?'live':'after';
}
// A clock phase, not a verified exchange-open status. US holidays/early closes
// require provider marketState and actual quote timestamps.
export function usClockPhase(now=Date.now()){
 const ny=zonedClock(now,'America/New_York');
 if(['Sat','Sun'].includes(ny.weekday))return 'weekend';
 return ny.minute<570?'pre':ny.minute<960?'regular':'post';
}
