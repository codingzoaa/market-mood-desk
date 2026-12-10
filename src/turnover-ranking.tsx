import ChangePct from './change-pct';
import {fmtPct} from '../shared/format.mjs';
import {sectorLabel} from './sector-edits.mjs';
import type {Stock} from './market';
type Movement={rank:number;isNew:boolean;change:number|null};
const money=(value:number)=>(value/1e8).toLocaleString('ko-KR',{maximumFractionDigits:0})+'억';
export default function TurnoverRanking({rows,changes,onStock,empty}:{rows:Stock[];changes?:Map<string,Movement>;onStock:(stock:Stock)=>void;empty:string}){
 const sectors=new Map<string,Stock[]>();
 for(const stock of rows){const name=sectorLabel(stock.sector||stock.themes?.[0]);sectors.set(name,[...(sectors.get(name)||[]),stock]);}
 if(!rows.length)return <p className="leader-cards-empty" role="status">{empty}</p>;
 return <div className="turnover-ranking"><div className="table-scroll"><table aria-label="전체 거래대금 순위"><thead><tr><th>순위</th><th>종목 · 섹터</th><th>등락률</th><th>거래대금</th><th>변동</th></tr></thead><tbody>{rows.map((stock,index)=>{const move=changes?.get(stock.symbol);return <tr key={stock.symbol} className={move?.isNew?'ranking-new':''}><td>{index+1}</td><td><button className="ranking-stock" onClick={()=>onStock(stock)}>{stock.name}<small>{stock.symbol}</small></button><span className="ranking-sector-chip">{sectorLabel(stock.sector||stock.themes?.[0])}</span></td><td className={stock.changePct>0?'positive':stock.changePct<0?'negative':''}><ChangePct value={stock.changePct}/></td><td>{money(stock.turnoverKRW)}</td><td title={move?.isNew?'직전 관측 대비 신규 진입':move?.change==null?'이전 순위 미확인':'직전 관측 대비 순위 변동'}>{move?.isNew?<b className="entry-badge">NEW</b>:move?.change?`${move.change>0?'▲':'▼'}${Math.abs(move.change)}`:'—'}</td></tr>;})}</tbody></table></div><details className="ranking-sector-summary"><summary>TOP{rows.length} 합계 {money(rows.reduce((sum,s)=>sum+s.turnoverKRW,0))} · 섹터별 집계</summary>{[...sectors].map(([name,stocks])=><span key={name}>{name} {stocks.length}종목 · {money(stocks.reduce((sum,s)=>sum+s.turnoverKRW,0))}</span>)}</details></div>;
}
