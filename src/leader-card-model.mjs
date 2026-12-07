import {marketSession} from '../shared/market-session.mjs';
export function latestClosingSnapshot(snapshots,date,now=Date.now()){
 return snapshots.filter(s=>{const raw=s.stockAsOf||s.asOf,stamp=Date.parse(raw);if(s.date>date||!Number.isFinite(stamp)||stamp>now)return false;const local=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(stamp));return local.slice(0,10)===s.date&&local.slice(11,16).replace(':','')>=marketSession(s.date).close;}).sort((a,b)=>b.date.localeCompare(a.date)).at(0);
}
export function closeStrongStocks(stocks){return stocks.filter(s=>s.turnoverKRW>=2000e8&&s.changePct>=4).sort((a,b)=>b.turnoverKRW-a.turnoverKRW);}
