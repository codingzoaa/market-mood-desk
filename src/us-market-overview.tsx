import {sectorFunds,usExtras} from '../shared/us-market.mjs';
import {fmtPct} from '../shared/format.mjs';
import {useEffect,useState} from 'react';
import {API_URL} from './live';
import DataState from './data-state';
import {fmtMarketTime} from '../shared/market-time.mjs';
import {indicatorRows,indicatorPrice,indicatorChange} from './market-indicator-data.mjs';
import {usClockPhase} from '../shared/workspace-mode.mjs';
import supplement from './data/market-indicators.json';
const groups=[
 {title:'미국 주요 지수',ids:['sp500','nasdaq','dow','sox']},
 {title:'선물 · 글로벌 주요 지표',ids:['nasdaqFutures','us10y','usdKrw','wti','gold']},
];
export default function USMarketOverview({date,demo,now,compact=false}:{compact?:boolean;date:string;demo:boolean;now:number}){
 const [feed,setFeed]=useState<any>(null),[failed,setFailed]=useState(false);
 useEffect(()=>{
  setFeed(null);setFailed(false);if(demo)return;
  const controller=new AbortController();let pending=false;
  const refresh=async()=>{
   if(pending||document.visibilityState==='hidden')return;pending=true;
   try{
    const response=await fetch(API_URL+'/api/market-indicators?date='+encodeURIComponent(date),{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
    if(!response.ok)throw Error('US_INDICATORS_HTTP');
    const next=await response.json();
    if(next.schemaVersion!==1||next.observationDate!==date||!Array.isArray(next.rows))throw Error('US_INDICATORS_SCHEMA');
    if(!controller.signal.aborted){setFeed(next);setFailed(false);}
   }catch{if(!controller.signal.aborted)setFailed(true);}finally{pending=false;}
  };
  void refresh();const timer=setInterval(refresh,300000);
  document.addEventListener('visibilitychange',refresh);
  return()=>{controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
 },[date,demo]);
 const rows:any[]=indicatorRows({date,source:demo?'demo':'해외 관측'},supplement,now,demo||feed?.observationDate!==date?null:feed);
 const phase=usClockPhase(now);
 const quote=(id:string)=>{
  const row=rows.find(r=>r.id===id);
  if(!row)return null;
  const state=row.status==='missing'?'수집 대기':row.status==='snapshot'?'이전 확인값':row.collectionError||failed?'갱신 지연':row.marketState==='closed'?'마감 관측':now-Date.parse(row.asOf)>30*60000?'지연 관측':'최근 관측';
  const source=row.sourceUrl;
  return <article className="mn32-us-quote" key={id}><small>{row.name}</small><strong>{indicatorPrice(row)}</strong><b className={row.changePct>0?'positive':row.changePct<0?'negative':''}>{indicatorChange(row)}</b><small>{state} · {row.asOf?fmtMarketTime(row.asOf):row.retrievedAt?fmtMarketTime(row.retrievedAt):'시각 미확인'}</small>{source&&<a href={source} target="_blank" rel="noopener noreferrer">{row.source} 원문 ↗</a>}</article>;
 };
 const close=!demo&&feed?.observationDate===date?feed.usClose:null;
 const instruments=(names:Record<string,string>)=>Object.entries(names).map(([id,label])=>{
 const q=close?.rows?.find((r:any)=>r.symbol===id);
 return <li key={id}><span>{label} · {id}</span><b title={q?fmtMarketTime(q.asOf):undefined}>{q?(id in usExtras?q.value.toLocaleString('ko-KR')+' ':'')+fmtPct(q.changePct):'미확인'}</b></li>
 });
 const ordered=phase==='pre'?[groups[1],groups[0]]:groups;
 const pending=!demo&&!failed&&feed?.observationDate!==date;
 const collected=feed?.observationDate===date?feed.retrievedAt:null;
 const status=pending?'해외 지표 확인 중…':!collected?'수집 기록 없음':(now-Date.parse(collected)>30*60000?'수집 지연 · ':'')+'최근 수집 '+fmtMarketTime(collected);
 if(compact)return <section className="panel mn32-opening"><h3>미국 주요 지수 · 환율</h3><small>{status}</small><div className="mn32-us-quotes">{!pending&&['sp500','nasdaq','dow','usdKrw'].map(quote)}</div></section>;
 return <section className="mn32-us" aria-label="미국 시장">
  <header className="mn32-us-heading"><h2>미국 시장</h2><p>뉴욕 시각 기준 {phase==='pre'?'개장 전 구간':phase==='regular'?'정규장 시간 구간':phase==='post'?'마감 후 구간':phase==='holiday'?'휴장일':phase==='earlyClose'?'조기 마감 후':phase==='weekend'?'주말':'거래일 미확인'} · 실제 개장 여부는 시세 상태 확인</p></header>
  {!demo&&<p role="status">{status}</p>}
  {failed&&!demo&&<DataState kind="empty">해외 시세 연결 지연 · 마지막 확인 자료만 표시합니다.</DataState>}
  <div className="mn32-us-grid">
   {ordered.map(group=><section key={group.title} className="panel"><h3>{group.title}</h3><div className="mn32-us-quotes">{!pending&&group.ids.map(quote)}</div></section>)}
   <section className="panel"><h3>미국 11개 섹터 · ETF 기준</h3><small>{close?close.date+' 뉴욕 종가 · '+close.provider:'제공 계약 대기 · 미확인'}</small><ul className="mn32-us-sectors">{instruments(sectorFunds)}</ul></section>
   <section className="panel"><h3>변동성 · 금리 · 원자재</h3><ul className="mn4-macro">{instruments(usExtras)}</ul></section>
   <section className="panel"><h3>미국 거래대금 TOP10</h3><p>NYSE · 나스닥 보통주 / ETF 제외 / 정규장 USD</p>{close?.rows.some((r:any)=>Number.isFinite(r.turnoverUSD)&&r.turnoverUSD>0)?close.rows.filter((r:any)=>Number.isFinite(r.turnoverUSD)&&r.turnoverUSD>0).sort((a:any,b:any)=>b.turnoverUSD-a.turnoverUSD).slice(0,10).map((r:any)=><p key={r.symbol}>{r.symbol} · {fmtPct(r.changePct)} · ${r.turnoverUSD.toLocaleString()} · {fmtMarketTime(r.asOf)}</p>):'거래대금 미연동'}</section>
  </div>
  <p className="v2-caption">지연 시세 포함 · ETF 등락률은 섹터 지수와 다를 수 있습니다. 미국 거래일은 2026~2027 NYSE 정규장 기준입니다.</p>
 </section>;
}
