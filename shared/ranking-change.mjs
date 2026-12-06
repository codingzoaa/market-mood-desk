export function rankingChanges(current,previous){
 const ranks=new Map((previous||[]).map((stock,i)=>[stock.symbol,i+1]));
 return new Map(current.map((stock,i)=>{const before=ranks.get(stock.symbol);return [stock.symbol,{rank:i+1,previousRank:before??null,isNew:Array.isArray(previous)&&!before,change:before?before-i-1:null}];}));
}
