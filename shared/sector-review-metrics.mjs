import {getSector,canonicalSector} from './sector-classification.mjs';
import {briefingStocks} from './market-briefing.mjs';
export function reviewSectorMetrics(snapshot,sector){
 if(!snapshot)return {change:null,share:null,turnover:null,count:0};
 const stocks=briefingStocks(snapshot).filter(s=>getSector(s)),members=stocks.filter(s=>getSector(s)===canonicalSector(sector)),total=stocks.reduce((n,s)=>n+s.turnoverKRW,0);
 if(!members.length)return {change:null,share:null,turnover:null,count:0};
 const turnover=members.reduce((n,s)=>n+s.turnoverKRW,0);
 return {change:members.reduce((n,s)=>n+s.changePct,0)/members.length,share:total>0?100*turnover/total:null,turnover,count:members.length};
}
const stockNames=sector=>[sector.leader,sector.companions].flatMap(text=>String(text||'').split(' · ')).map(text=>text.match(/^(.+?)\s+[+-]?[\d,.]+%/)?.[1]).filter(Boolean);
export function sectorReportReason(sector,sources=[]){
 const text=[sector.reason,...(sector.sourceIds||[]).map(id=>sources[id]?.title||'')].join(' ');
 const directlyLinked=stockNames(sector).some(name=>name.length>=2&&text.includes(name));
 if(directlyLinked)return sector.reason;
 return '섹터 연관 보도 · '+String(sector.reason||'').replace(/^(관련 보도|보도 요약):\s*/, '');
}
