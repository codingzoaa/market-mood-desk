import ChangePct from './change-pct';
import {fmtPct} from '../shared/format.mjs';
import {sectorLabel} from './sector-edits.mjs';
import type {ReactNode} from 'react';
const money=(n:number)=>Math.round(n/1e8).toLocaleString('ko-KR')+'억';
export default function BriefingSectorStocks({stocks,stockLink,highs=false}:{stocks:any[];stockLink:(stock:any)=>ReactNode;highs?:boolean}){
 const groups=new Map<string,any[]>();for(const s of stocks){const sector=sectorLabel(s.sector||s.themes?.[0]);const rows=groups.get(sector)||[];rows.push(s);groups.set(sector,rows);}
 return <div className="briefing-qualified-grid">{[...groups].map(([sector,rows])=><section className="briefing-qualified-sector" key={sector} aria-label={sector+(highs?' 신고가·상한가 종목':' 주도 종목')}><header><h3>{sector}</h3><small>{rows.length}종목 · 합계 {money(rows.reduce((n,s)=>n+s.turnoverKRW,0))}</small></header><table><thead><tr><th>종목</th><th>{highs?'종가 등락률':'등락률'}</th><th>거래대금</th></tr></thead><tbody>{rows.map(s=><tr key={s.symbol}><td>{stockLink(s)}{highs&&<span className="briefing-high-tags">{s.isAllTimeHigh&&<small className="record-high-tag" title="네이버 제공 월봉 전기간 최고가 이상">역사적 신고가</small>}{s.is52WeekHigh&&<small className="year-high-tag" title="52주 최고가 이상">52주 신고가</small>}{s.isLimitUp&&<small className="limit-up-tag" title="거래소 상한가 확인">상한가</small>}</span>}</td><td className={s.changePct>=0?'positive':'negative'}><ChangePct value={s.changePct}/></td><td>{money(s.turnoverKRW)}</td></tr>)}</tbody></table></section>)}</div>;
}

