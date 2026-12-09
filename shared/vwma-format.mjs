import {fmtPct} from './format.mjs';
export function vwmaChange(value){
 return fmtPct(value);
}
export function vwmaStockLabel(row){
 return String(row.name||row.symbol).replace(/[\r\n\t]/g,' ').slice(0,40)+' ('+row.symbol+') '+vwmaChange(row.changePct);
}
