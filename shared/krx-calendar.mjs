import calendar from './krx-calendar.json' with {type:'json'};
export const krxCalendar=calendar;
export function krxHolidayName(date){return calendar.years[date.slice(0,4)]?.holidays[date]||calendar.closureExceptions?.[date]||null;}
export function krxDayStatus(date){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T12:00:00Z'))||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date)throw Error('INVALID_KRX_CALENDAR_DATE');
 if([0,6].includes(new Date(date+'T12:00:00Z').getUTCDay()))return 'weekend';
 if(krxHolidayName(date))return 'holiday';
 return calendar.coverageYears.includes(Number(date.slice(0,4)))?'trading':'unknown';
}
export function previousKrxTradingDay(date){let d=date;do{d=new Date(Date.parse(d+'T12:00:00Z')-86400000).toISOString().slice(0,10);}while(['holiday','weekend'].includes(krxDayStatus(d)));return d;}
