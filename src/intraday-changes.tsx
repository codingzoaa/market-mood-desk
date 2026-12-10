import ChangePct from './change-pct';
import DataState from './data-state';
import {fmtPct as pct} from '../shared/format.mjs';
import {sectorLabel} from './sector-edits.mjs';
import type {ReactNode} from 'react';

const money=(n:number)=>Math.round(n/1e8).toLocaleString('ko-KR')+'억';
export default function IntradayChanges({changes,stockLink}:{changes:any;stockLink:(stock:any)=>ReactNode}){
 const groups=new Map<string,any[]>();for(const stock of changes.stocks.slice(0,10)){const sector=sectorLabel(stock.sector||stock.themes?.[0]),rows=groups.get(sector)||[];rows.push(stock);groups.set(sector,rows);}
 return <div className="intraday-compact"><div className="intraday-columns"><section><h3>주도주·거래대금 변화 <small>{changes.stocks.slice(0,10).length}종목</small></h3>{groups.size?<div className="intraday-table-scroll"><table className="intraday-stock-table"><thead><tr><th>섹터</th><th>종목</th><th>등락률</th><th>순위</th><th>대금 증가</th></tr></thead>{[...groups].map(([sector,stocks])=><tbody key={sector}>{stocks.map((s,i)=><tr key={s.symbol}>{i===0&&<th className="intraday-sector" rowSpan={stocks.length} scope="rowgroup">{sector}</th>}<td className="intraday-stock-name">{stockLink(s)}</td><td className={s.changePct>=0?'positive':'negative'}><ChangePct value={s.changePct}/></td><td className={s.previousRank===null?'intraday-new':''}>{s.previousRank===null?'NEW '+s.rank+'위':s.rankChange?`${s.previousRank}→${s.rank}위`:s.rank+'위 유지'}</td><td>{s.turnoverDelta===null?'직전 값 없음':(s.turnoverDelta>=0?'+':'')+money(s.turnoverDelta)}</td></tr>)}</tbody>)}</table></div>:<DataState kind="empty">확인된 변화 없음</DataState>}</section><section><h3>테마 순위 변화 <small>{changes.sectors.length}개</small></h3><ol className="intraday-theme-ranks">{changes.sectors.map(s=><li key={s.name}><strong>{s.name}</strong><span>{s.previousRank===null?'신규':s.previousRank+'위'} → {s.rank}위</span><b className={s.change>=0?'positive':'negative'}><ChangePct value={s.change}/></b></li>)}</ol>{!changes.sectors.length&&<p className="briefing-empty">테마 순위 유지</p>}</section></div></div>;
}


