import {canonicalSector} from '../shared/sector-classification.mjs';
import {reviewSectorMetrics} from '../shared/sector-review-metrics.mjs';
export function sectorFrequency(reviews,end,days,snapshots=[]){
 const shift=(date,n)=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
 const start=shift(end,1-days),previousEnd=shift(start,-1),previousStart=shift(start,-days),byDate=new Map(snapshots.map(s=>[s.date,s]));
 const count=(from,to)=>{
  const map=new Map();for(const review of reviews.filter(r=>r.date>=from&&r.date<=to))for(const name of new Set(review.sectors.map(s=>canonicalSector(s.name)).filter(Boolean))){
   const row=map.get(name)||{name,count:0,changes:[],shares:[]};row.count++;const metric=reviewSectorMetrics(byDate.get(review.date),name);if(Number.isFinite(metric.change))row.changes.push(metric.change);if(Number.isFinite(metric.share))row.shares.push(metric.share);map.set(name,row);
  }
  const avg=values=>values.length?values.reduce((n,v)=>n+v,0)/values.length:null;
  return [...map.values()].map(row=>({name:row.name,count:row.count,averageChange:avg(row.changes),averageShare:avg(row.shares),metricDays:row.changes.length,shareDays:row.shares.length})).sort((a,b)=>b.count-a.count||(b.averageChange??-Infinity)-(a.averageChange??-Infinity)||(b.averageShare??-Infinity)-(a.averageShare??-Infinity)||a.name.localeCompare(b.name,'ko'));
 };
 const old=count(previousStart,previousEnd),now=count(start,end),equal=(a,b)=>a.count===b.count&&a.averageChange===b.averageChange&&a.averageShare===b.averageShare;
 const rank=(rows,name)=>{const item=rows.find(x=>x.name===name);return item?rows.findIndex(x=>equal(x,item))+1:null;};
 return {start,end,previousStart,previousEnd,reviewDays:reviews.filter(r=>r.date>=start&&r.date<=end).length,rows:now.map(row=>({...row,rank:rank(now,row.name),previousRank:rank(old,row.name),previousCount:old.find(x=>x.name===row.name)?.count||0}))};
}
