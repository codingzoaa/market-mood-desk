import {briefingDay} from './market-briefing.mjs';
export function ipoStage(event){if(event.category!=='공모')return null;return /청약/.test(event.title)?'청약':event.ipo||/상장/.test(event.title)?'상장':'공모';}
export function isImportantEvent(event){return event.importance==='높음';}
export function usEasternEventTime(event){
 const text=(event.title||'')+' '+(event.source||'');
 if(event.category!=='경제지표'||/한국|한국은행/.test(text)||!/미국|FOMC|BLS|BEA|연준/i.test(text))return null;
 if(event.dateOnly)return '미 동부 시각 미정 · 원문 날짜 확인';
 if(!Number.isFinite(Date.parse(event.at)))return null;
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'short'}).formatToParts(new Date(event.at)).map(p=>[p.type,p.value]));
 return `미 동부 ${parts.month}.${parts.day} ${parts.hour}:${parts.minute} ${parts.timeZoneName}`;
}
export function agendaDays(events,month){const groups=new Map();for(const e of events){const date=briefingDay(e.at);if(!date.startsWith(month+'-'))continue;groups.set(date,[...(groups.get(date)||[]),e]);}return [...groups].sort(([a],[b])=>a.localeCompare(b)).map(([date,rows])=>({date,rows:[...rows].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at))}));}
