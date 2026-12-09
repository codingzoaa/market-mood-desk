import {smallMarketCap} from './briefing-layout.mjs';
export function selectBriefingSectors(sectors,marketCaps=new Map(),excludeSmall=true){
 const rows=sectors.map(sector=>{
  const stocks=sector.leaders.filter(stock=>!excludeSmall||!smallMarketCap(marketCaps.get(stock.symbol)));
  const turnover=stocks.reduce((sum,s)=>sum+s.turnoverKRW,0),change=stocks.length?stocks.reduce((sum,s)=>sum+s.changePct,0)/stocks.length:0;
  return {...sector,leaders:stocks,count:stocks.length,turnover,change,eligible:stocks.length>=2||turnover>=1500e8};
 });
 return {primary:rows.filter(s=>s.eligible&&s.count),reference:rows.filter(s=>!s.eligible||!s.count)};
}
const canonical=value=>{try{const u=new URL(value);for(const key of [...u.searchParams.keys()])if(/^utm_|^(fbclid|gclid)$/.test(key))u.searchParams.delete(key);u.hash='';return u.href;}catch{return value;}};
const titleKey=value=>String(value||'').normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
export function mergeBriefingIssues(issues){
 const groups=[];
 for(const issue of issues){
  const urls=new Set(issue.articles.map(a=>canonical(a.link))),titles=new Set([titleKey(issue.title)]);
  const matches=groups.filter(g=>g.articles.some(a=>urls.has(canonical(a.link)))||g.titles.some(t=>titles.has(titleKey(t))));
  const combined=[...matches,issue],articles=new Map(),related=new Map();
  for(const row of combined){for(const a of row.articles)if(!articles.has(canonical(a.link)))articles.set(canonical(a.link),a);for(const stock of row.related||[])related.set(stock.symbol,stock);}
  const themes=[...new Set(combined.flatMap(g=>g.relatedThemes||[g.theme]))],allTitles=[...new Set(combined.flatMap(g=>g.titles||[g.title]))];
  const first=combined.reduce((a,b)=>Date.parse(a.firstPublished)<=Date.parse(b.firstPublished)?a:b);
  const result={...first,relatedThemes:themes,titles:allTitles,articles:[...articles.values()],related:[...related.values()],materialStatuses:[...new Set(combined.flatMap(g=>g.materialStatuses||[g.materialStatus]).filter(Boolean))]};
  for(const match of matches)groups.splice(groups.indexOf(match),1);groups.push(result);
 }
 return groups;
}
