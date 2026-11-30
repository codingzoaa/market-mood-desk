export function vwmaChange(value){
 return Number.isFinite(value)?(value>0?'+':'')+value.toFixed(2)+'%':'—';
}
export function vwmaStockLabel(row){
 return String(row.name||row.symbol).replace(/[\r\n\t]/g,' ').slice(0,40)+' ('+row.symbol+') '+vwmaChange(row.changePct);
}
