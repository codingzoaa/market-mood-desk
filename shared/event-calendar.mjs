import {NEW_CATEGORIES} from './calendar-model.mjs';
import {briefingDay,safeLink} from './market-briefing.mjs';
export const calendarCategories=['전체','종목이슈','공모','경제지표','실적'];
export function calendarCategory(e){if(NEW_CATEGORIES.includes(e.category))return e.category;return /실적|earnings/i.test(e.category)?'실적':/공모|청약|IPO/.test(e.category)?'공모':/경제|통화|금리|정책/.test(e.category)?'경제지표':'종목이슈';}
export function calendarEventAllowed(e){
 if(calendarCategory(e)!=='경제지표')return true;
 const korean=/한국|KRX|KOSIS|국가데이터처/i.test(e.source||'')||/한국|국내/.test(e.title||'')||/bok\.or\.kr|kosis\.kr|krx\.co\.kr/.test(e.sourceUrl||'');
 if(korean)return /기준금리|금리결정|통화정책방향/.test(e.title||'');
 return e.importance==='높음';
}
export function mergeCalendarEvents(...lists){const map=new Map();for(const e of lists.flat()){if(!e||!calendarEventAllowed(e)||!safeLink(e.sourceUrl)||!Number.isFinite(Date.parse(e.at))||typeof e.title!=='string')continue;const key=e.id||e.title+'|'+e.at;if(!map.has(key))map.set(key,{...e,category:calendarCategory(e)});}return [...map.values()].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||a.title.localeCompare(b.title));}
export function calendarSummary(events,date,mode='today',now=Date.now()){
 const start=Date.parse(date+'T00:00:00+09:00'),weekday=new Date(date+'T12:00:00Z').getUTCDay(),end=mode==='today'?start+86400000:start+((7-weekday)%7+1)*86400000;
 return mergeCalendarEvents(events).filter(e=>e.importance==='높음'&&Date.parse(e.at)>=start&&Date.parse(e.at)<end&&(e.dateOnly||date!==briefingDay(now)||Date.parse(e.at)>=+now)).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
}

/** Same important-event scope as calendarSummary; date-only events never expire by time. */
export function calendarDayCounts(events, date, now = Date.now()) {
  const all = calendarSummary(events, date, 'today', Date.parse(date + 'T00:00:00+09:00'));
  const remaining = calendarSummary(events, date, 'today', now);
  const remainingIds = new Set(remaining.map(e => e.id || e.title + '|' + e.at));
  return { total: all.length, ended: all.filter(e => !remainingIds.has(e.id || e.title + '|' + e.at)).length, remaining };
}
