import DataState from './data-state';
import {investorCoverage,investorDailyTable,investorDailyCsv} from '../shared/investor-export.mjs';
const amount=(n:number)=>n.toLocaleString('ko-KR',{maximumFractionDigits:1});
export default function InvestorDailyTable({rows,period,board,date}:{rows:any[];period:number;board:string;date:string}){
 const points=investorDailyTable(rows,period);
 function download(){
  const url=URL.createObjectURL(new Blob([investorDailyCsv(rows,period,board)],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download=`marketnote-${board}-${date}-${period}days.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <details className="investor-daily-table"><summary>일별 수급표 · {points.length}거래일</summary><div className="investor-table-tools"><p className="v2-caption">{investorCoverage} · 누적은 선택 기간 첫 관측일부터 계산</p><button className="btn" disabled={!points.length} onClick={download}>CSV 다운로드</button></div><div className="table-scroll investor-table-scroll"><table aria-label="일별 투자자 순매수"><thead><tr><th>날짜</th><th>지수</th><th>개인</th><th>외국인</th><th>기관</th><th>3주체 합계</th></tr></thead><tbody>{points.map(p=><tr key={p.date}><th>{p.date}</th><td>{amount(p.index)}</td>{(['individual','foreign','institution'] as const).map(k=><td key={k}>{amount(p[k])}</td>)}<td>{amount(p.threePartyTotal)}</td></tr>)}</tbody></table></div>{!points.length&&<DataState kind="empty">내보낼 통합 수급 자료가 없습니다.</DataState>}<p className="v2-caption">표는 일별 순매수(억원) · CSV에는 선택 기간 누적도 함께 포함 · 합계 차이를 기타 투자자로 역산하지 않습니다.</p></details>;
}
