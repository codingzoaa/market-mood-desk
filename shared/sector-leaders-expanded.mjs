// A registered-universe rank is different from a rank of top gainers only.
const normalize=s=>String(s||'').replace(/\s/g,'').toLowerCase();
const blocked=s=>!s||/분류\s*대기|미분류|검토|기타|^ETF$/.test(s);
const aliases={'반도체장비':'반도체 소부장','반도체 장비':'반도체 소부장','반도체·디스플레이 장비':'반도체 소부장','고체산화물 연료전지':'SOFC','고체산화물연료전지':'SOFC','액침 냉각':'액침냉각','핵융합에너지':'핵융합','양자암호':'양자보안','AI데이터센터':'데이터센터','AI 데이터센터':'데이터센터'};
const focus=new Set(['핵융합','SOFC','액침냉각','양자보안','데이터센터','반도체 소부장','전선','초전도','ESS','HBM','전력망','연료전지']);
export function labels(entry){
 const result=new Set();
 if(!blocked(entry.sector))result.add(entry.sector);
 const raw=[entry.subSector,...(entry.themes||[])];
 for(const item of raw){if(typeof item!=='string'||blocked(item))continue;const t=aliases[item]||item;if(focus.has(t))result.add(t);}
 // Use specific verified product/theme tags rather than assigning the entire parent sector to a theme.
 const products=String(entry.verification?.products||'');
 for(const [pattern,label] of [[/고체산화물.{0,5}연료전지|SOFC/i,'SOFC'],[/핵융합/,'핵융합'],[/액침냉각|액침 냉각/,'액침냉각'],[/양자암호|양자내성암호/,'양자보안'],[/연료전지/,'연료전지']])if(pattern.test(products))result.add(label);
 return [...result];
}
export function expandedLeaders(snapshot,{limit=5,minChange=4,minBreadth=.6}={}){
 if(!snapshot||!Array.isArray(snapshot.catalog)||!Array.isArray(snapshot.stocks))throw Error('EXPANDED_UNIVERSE_MISSING');
 const q=new Map(snapshot.stocks.filter(x=>/^\d{6}$/.test(x.symbol)&&Number.isFinite(x.changePct)&&Math.abs(x.changePct)<=30.01&&Number.isFinite(x.turnoverKRW)&&x.turnoverKRW>=0&&x.price>0).map(x=>[x.symbol,x]));
 const grouped=new Map();
 for(const entry of snapshot.catalog){
  if(!/^\d{6}$/.test(entry.symbol))continue;
  for(const name of labels(entry)){if(!grouped.has(name))grouped.set(name,new Map());grouped.get(name).set(entry.symbol,entry);}
 }
 const candidates=[];
 for(const [name,members] of grouped){
  const stocks=[...members.values()].flatMap(e=>{const s=q.get(e.symbol);return s&&normalize(e.name)===normalize(s.name)?[s]:[];});
  // Exclude incomplete groups instead of inflating the mean from winners only.
  if(stocks.length!==members.size||stocks.length<2)continue;
  const gainers=stocks.filter(s=>s.changePct>0).length,strong=stocks.filter(s=>s.changePct>=minChange).length,avg=stocks.reduce((a,s)=>a+s.changePct,0)/stocks.length;
  if(strong<2||gainers/stocks.length<minBreadth||avg<=0)continue;
  candidates.push({name,sector:name,stocks,avg,gainers,strong,turnover:stocks.reduce((a,s)=>a+s.turnoverKRW,0)});
 }
 candidates.sort((a,b)=>b.avg-a.avg||b.gainers/b.stocks.length-a.gainers/a.stocks.length||b.turnover-a.turnover||a.name.localeCompare(b.name));
 const result=[];
 for(const g of candidates){
  const set=new Set(g.stocks.map(s=>s.symbol));
  // Suppress substantially identical themes; keep the higher ranked group.
  if(result.some(x=>{const overlap=x.stocks.filter(s=>set.has(s.symbol)).length;return overlap/Math.min(x.stocks.length,g.stocks.length)>=.8;}))continue;
  result.push(g);if(result.length>=limit)break;
 }
 return result;
}
