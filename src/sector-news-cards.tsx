import {rankSectors,turnoverLeaders,type Snapshot,type Stock} from './market';
import {closeReviews} from './close-reviews';
const pct=(v:number)=>(v>0?'+':'')+v.toFixed(2)+'%';
export default function SectorNewsCards({snap,topN,market,onStock,onAll}:{snap?:Snapshot;topN:number;market:string;onStock:(stock:Stock)=>void;onAll:()=>void}){
 const sectors=rankSectors(turnoverLeaders(snap?.stocks||[],topN,market,snap?.etfs)).slice(0,6);
 const review=closeReviews.find(r=>r.date===snap?.date);
 return <section className="panel sector-panel sector-news-panel" aria-label="돈이 모이는 섹터"><div className="section-title"><h2>돈이 모이는 섹터</h2><button className="text-link" onClick={onAll}>전체 보기 →</button></div>
 <div className="sector-news-grid">{sectors.map((sector,index)=>{
 const note=review?.sectors.find(s=>s.name===sector.name),source=note&&review?.sources[note.sourceIds[0]];
 return <article className="sector-news-card" key={sector.name}><header><h3><i/>{sector.name}{index===0&&<span>대금 1위</span>}</h3><p>{note?.reason||'확인된 관련 재료가 없습니다.'}</p>{source&&<a href={source.url} target="_blank" rel="noopener noreferrer">근거 기사 ↗</a>}</header><ul>{sector.leaders.slice(0,5).map(stock=><li key={stock.symbol}><button onClick={()=>onStock(stock)} aria-label={stock.name+' 종목 상세 보기'}><span>{stock.name}</span><strong className={stock.changePct>0?'positive':stock.changePct<0?'negative':''}>{pct(stock.changePct)}</strong></button></li>)}</ul><footer>{sector.count}종목 · {(sector.turnoverKRW/1e8).toLocaleString('ko-KR',{maximumFractionDigits:0})}억원</footer></article>;
 })}</div>{!sectors.length&&<p className="muted">선택한 날짜의 종목 데이터를 기다리고 있습니다.</p>}<p className="footnote">수집 종목 내 거래대금 순 · 카드당 대금 상위 5종목 · 재료는 선택일의 검증 리뷰 기준</p></section>;
}
