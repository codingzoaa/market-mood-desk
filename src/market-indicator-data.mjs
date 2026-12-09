import {fmtPct} from '../shared/format.mjs';
export const indicatorCatalog=[
 {id:'kospi',name:'코스피',board:'KOSPI',decimals:2},
 {id:'kosdaq',name:'코스닥',board:'KOSDAQ',decimals:2},
 {id:'nasdaqFutures',name:'나스닥선물',decimals:2},
 {id:'us10y',name:'미국채10년',decimals:3,suffix:'%',basisPoints:true},
 {id:'wti',name:'WTI 유가',decimals:2,prefix:'$'},
 {id:'gold',name:'금',decimals:2,prefix:'$'},
 {id:'usdKrw',name:'원/달러',decimals:2},
 {id:'bitcoin',name:'비트코인',decimals:0,prefix:'$'},
 {id:'nasdaq',name:'나스닥',decimals:2},
 {id:'sp500',name:'S&P500',decimals:2},
 {id:'dow',name:'다우',decimals:2},
 {id:'sox',name:'SOX 반도체',decimals:2},
 {id:'nikkei',name:'닛케이225',decimals:2},
 {id:'hangseng',name:'항셍',decimals:2},
 {id:'shanghai',name:'상해종합',decimals:2},
 {id:'taiwan',name:'대만가권',decimals:2},
];
const positive=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
const finite=n=>typeof n==='number'&&Number.isFinite(n);
export function indicatorRows(snap,supplement,now=Date.now(),automatic=null){
 const sample=/가상|시뮬레이션|demo/i.test(snap?.source||'');
 const valid=supplement?.schemaVersion===1&&supplement.observationDate===snap?.date&&!sample&&Number.isFinite(Date.parse(supplement.retrievedAt))&&Date.parse(supplement.retrievedAt)<=now;
 const extras=new Map((valid?supplement.rows||[]:[]).filter(r=>positive(r.value)&&finite(r.change)&&finite(r.changePct)&&r.changePct>=-100&&r.changePct<=10000&&/^https:\/\/(?:www\.|kr\.)?investing\.com\//.test(r.sourceUrl||'')).map(r=>[r.id,r]));
 const autoValid=automatic?.schemaVersion===1&&automatic.automatic===true&&automatic.observationDate===snap?.date&&!sample&&Number.isFinite(Date.parse(automatic.retrievedAt))&&Date.parse(automatic.retrievedAt)<=now+120000;
 const live=new Map((autoValid?automatic.rows||[]:[]).filter(r=>positive(r.value)&&finite(r.change)&&finite(r.changePct)&&r.changePct>=-100&&r.changePct<=10000&&Number.isFinite(Date.parse(r.asOf))&&Date.parse(r.asOf)<=now+120000&&/^https:\/\/finance\.yahoo\.com\/quote\//.test(r.sourceUrl||'')).map(r=>[r.id,r]));
 return indicatorCatalog.map(item=>{
  const q=item.board?snap?.details?.indices?.[item.board]:null;
  const nativeValue=positive(q?.value)?q.value:snap?.metrics?.[item.id];
  if(item.board&&positive(nativeValue))return {...item,value:nativeValue,change:finite(q?.change)?q.change:null,changePct:finite(q?.changePct)?q.changePct:finite(snap?.metrics?.[item.id+'ChangePct'])?snap.metrics[item.id+'ChangePct']:null,source:sample?'가상 예시':'LS증권',asOf:q?.asOf||snap.asOf,status:'native',series:(q?.series||[]).filter(p=>positive(p.value))};
  const auto=live.get(item.id);
  if(auto)return {...item,...auto,source:'Yahoo Finance',status:'automatic',retrievedAt:automatic.retrievedAt,series:(auto.series||[]).filter(p=>positive(p.value)&&finite(p.at)&&p.at<=now)};
  const extra=extras.get(item.id);
  if(extra)return {...item,...extra,source:'Investing.com',asOf:null,retrievedAt:supplement.retrievedAt,status:'snapshot',series:[]};
  return {...item,value:null,change:null,changePct:null,status:'missing',series:[]};
 });
}
export function indicatorPrice(row){return positive(row.value)?(row.prefix||'')+row.value.toLocaleString('en-US',{minimumFractionDigits:row.decimals,maximumFractionDigits:row.decimals})+(row.suffix||''):'—';}
export function indicatorChange(row){
 const n=row.basisPoints?(finite(row.change)?row.change*100:null):row.changePct;
 if(!finite(n))return '—';
 return row.basisPoints?(n>0?'▲':n<0?'▼':'')+Math.abs(n).toFixed(1)+'bp':fmtPct(n);
}
