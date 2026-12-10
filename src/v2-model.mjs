import {getSector} from '../shared/sector-classification.mjs';
import {briefingStocks} from '../shared/market-briefing.mjs';
export function sectorPerformance(snapshots,date,observations=1){
 const history=snapshots.filter(s=>s.date<=date).sort((a,b)=>a.date.localeCompare(b.date)).slice(-observations),latest=history.at(-1);if(!latest||latest.date!==date||history.length<observations)return {rows:[],available:history.length,required:observations};
 const maps=history.map(s=>new Map(briefingStocks(s).map(x=>[x.symbol,x]))),groups=new Map();
 for(const stock of briefingStocks(latest)){const sector=getSector(stock);if(!sector||maps.some(map=>!map.has(stock.symbol)))continue;const change=(maps.reduce((v,map)=>v*(1+map.get(stock.symbol).changePct/100),1)-1)*100;if(!Number.isFinite(change))continue;const row={...stock,periodChange:change};const list=groups.get(sector)||[];list.push(row);groups.set(sector,list);}
 const rows=[...groups].map(([name,stocks])=>({name,change:stocks.reduce((n,s)=>n+s.periodChange,0)/stocks.length,turnover:stocks.reduce((n,s)=>n+s.turnoverKRW,0),count:stocks.length,up:stocks.filter(s=>s.periodChange>0).length,leaders:stocks.sort((a,b)=>b.turnoverKRW-a.turnoverKRW).slice(0,3)})).sort((a,b)=>b.change-a.change||b.turnover-a.turnover);
 return {rows,available:history.length,required:observations,from:history[0].date,to:latest.date};
}
export function marketSummary(snap){
 const indices=Object.values(snap?.details?.indices||{}).filter(Boolean);let advances=0,declines=0,unchanged=0;for(const q of indices){if([q.advances,q.declines,q.unchanged].every(Number.isFinite)){advances+=q.advances;declines+=q.declines;unchanged+=q.unchanged;}}
 const integrated=snap?.details?.flowsIntegrated,segments=integrated?.status==='verified'?integrated.segments:snap?.details?.flows?.segments;const foreign=segments&&Number.isFinite(segments.KOSPI?.foreign)&&Number.isFinite(segments.KOSDAQ?.foreign)?segments.KOSPI.foreign+segments.KOSDAQ.foreign:null;
 const kospi=snap?.details?.indices?.KOSPI?.changePct??snap?.metrics?.kospiChangePct,kosdaq=snap?.details?.indices?.KOSDAQ?.changePct??snap?.metrics?.kosdaqChangePct;
 const title=Number.isFinite(kospi)&&Number.isFinite(kosdaq)?(kospi>0&&kosdaq>0?'양대 지수 상승':kospi<0&&kosdaq<0?'양대 지수 하락':'양대 지수 혼조'):'시장 자료 확인 중';
 return {title,foreign,scope:integrated?.status==='verified'?'KRX+NXT 통합':'KRX',advances,declines,unchanged,total:advances+declines+unchanged,kospi,kosdaq};
}
export const JOURNAL_KEY='market-note:watch-journal:v2';
export function readJournal(storage){try{const data=JSON.parse(storage.getItem(JOURNAL_KEY)||'{}');return data&&typeof data==='object'&&!Array.isArray(data)?data:{};}catch{return {};}}
export function writeJournal(storage,journal,symbol,patch){if(!/^\d{6}$/.test(symbol)||patch.note!==undefined&&(typeof patch.note!=='string'||patch.note.length>3000)||patch.group!==undefined&&!['관찰','실적','섹터','기타'].includes(patch.group))throw Error('관심종목 메모를 확인하세요.');const next={...journal,[symbol]:{...journal[symbol],...patch}};storage.setItem(JOURNAL_KEY,JSON.stringify(next));return next;}
