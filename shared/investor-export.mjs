import {investorDailyPoints} from './investor-daily.mjs';
export const investorCoverage='KRX+NXT 통합 확인 자료 · 개인·외국인·기관 3주체 · 기타법인 등은 별도 미표시 · 기관 세부 유형은 분리하지 않음';
export function investorDailyTable(rows,period){
 const daily=investorDailyPoints(rows,period,'daily'),cumulative=investorDailyPoints(rows,period,'cumulative');
 return daily.map((point,index)=>({...point,threePartyTotal:point.individual+point.foreign+point.institution,cumulative:{individual:cumulative[index].individual,foreign:cumulative[index].foreign,institution:cumulative[index].institution}}));
}
export function investorDailyCsv(rows,period,board){
 const header=['날짜','시장','지수(pt)','개인 당일(억원)','외국인 당일(억원)','기관 당일(억원)','3주체 합계(억원)','개인 기간누적(억원)','외국인 기간누적(억원)','기관 기간누적(억원)','집계 범위'];
 const records=investorDailyTable(rows,period).map(p=>[p.date,board==='KOSDAQ'?'코스닥':'코스피',p.index,p.individual,p.foreign,p.institution,p.threePartyTotal,p.cumulative.individual,p.cumulative.foreign,p.cumulative.institution,investorCoverage]);
 return '\uFEFF'+[header,...records].map(row=>row.map(value=>'"'+String(value).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
}
