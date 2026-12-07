export const briefingSessions=['premarket','intraday','close'];
export function briefingClock(now=Date.now(),simulation='') {
 if(/^([01]\d|2[0-3]):[0-5]\d$/.test(simulation))return simulation;
 return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(now));
}
export function briefingSession(clock){return clock<'09:00'?'premarket':clock<'15:30'?'intraday':'close';}
export function briefingOrder(clock){const active=briefingSession(clock);return [active,...briefingSessions.filter(s=>s!==active).reverse()];}
export function smallMarketCap(cap){return Number.isFinite(cap)&&cap>0&&cap<2000e8;}
