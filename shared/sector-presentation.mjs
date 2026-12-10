export const LOW_ETF_TURNOVER_KRW=5e8;
export const ROTATION_ROW_LIMIT=20;
const percentile=(rows,key,value)=>rows.length?100*(rows.filter(r=>r[key]<value).length+.5*rows.filter(r=>r[key]===value).length)/rows.length:0;
export function sortSectorPerformance(rows,by='change'){
 const scored=rows.map(row=>({...row,composite:(percentile(rows,'change',row.change)+percentile(rows,'turnover',row.turnover))/2}));
 const key=by==='turnover'?'turnover':by==='composite'?'composite':'change';
 return scored.sort((a,b)=>b[key]-a[key]||b.change-a.change||b.turnover-a.turnover||a.name.localeCompare(b.name,'ko'));
}
export function sectorObservationCount(snapshots,date){return snapshots.some(s=>s.date===date)?new Set(snapshots.filter(s=>s.date<=date).map(s=>s.date)).size:0;}
export const rotationOpacity=value=>.12+.78*Math.sqrt(Math.max(0,Math.min(100,value))/100);
