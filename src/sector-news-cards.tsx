import ChangePct from './change-pct';
import DataState from './data-state';
import {fmtPct as pct} from '../shared/format.mjs';
import ObservationTime from './observation-time';
import {rankSectors,turnoverLeaders,type Snapshot,type Stock} from './market';
import useSectorEntries from './use-sector-entries';

export default function SectorNewsCards({snap,topN,market,onStock,onAll}:{snap?:Snapshot;topN:number;market:string;onStock:(stock:Stock)=>void;onAll:()=>void}){
 const sectors=rankSectors(turnoverLeaders(snap?.stocks||[],topN,market,snap?.etfs)).slice(0,6);
 const fresh=useSectorEntries((snap?.date||'')+':'+topN+':'+market,snap?.stockAsOf||snap?.asOf||'',sectors.flatMap(sector=>sector.leaders.slice(0,5).map(stock=>sector.name+':'+stock.symbol)));
 return <section className="panel sector-panel sector-news-panel" aria-label="돈이 모이는 섹터"><div className="section-title"><h2>돈이 모이는 섹터</h2><ObservationTime at={snap?.stockAsOf||snap?.asOf}/><button className="text-link" onClick={onAll}>전체 보기 →</button></div>
 <div className="sector-news-grid">{sectors.map((sector,index)=>{

 return <article className="sector-news-card" key={sector.name}><header><h3><i/>{sector.name}{index===0&&<span>대금 1위</span>}</h3></header><ul>{sector.leaders.slice(0,5).map(stock=><li key={stock.symbol} className={fresh.has(sector.name+':'+stock.symbol)?"ranking-new":""}><button onClick={()=>onStock(stock)} aria-label={stock.name+' 종목 상세 보기'}><span>{stock.name}{fresh.has(sector.name+':'+stock.symbol)&&<b className="entry-badge">NEW</b>}</span><strong className={stock.changePct>0?'positive':stock.changePct<0?'negative':''}><ChangePct value={stock.changePct}/></strong></button></li>)}{Array.from({length:Math.max(0,5-sector.leaders.length)},(_,slot)=><li className="sector-empty-slot" aria-hidden="true" key={'empty-'+slot}/>)}</ul><footer>{sector.count}종목 · {(sector.turnoverKRW/1e8).toLocaleString('ko-KR',{maximumFractionDigits:0})}억원</footer></article>;
 })}</div>{!sectors.length&&<DataState kind="empty">선택한 날짜의 종목 데이터를 기다리고 있습니다.</DataState>}<p className="footnote">당일 수집 표본의 섹터 거래대금 합계 순 · 주도주는 상승률 조건으로 별도 선정 · 카드당 대금 상위 5종목 · NEW는 이 브라우저의 직전 관측 대비 카드 신규 진입 · 첫 관측 제외</p></section>;
}
