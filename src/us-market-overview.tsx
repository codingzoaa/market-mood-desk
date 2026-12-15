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
const sectors=['기술','통신서비스','경기소비재','필수소비재','금융','산업재','헬스케어','에너지','소재','유틸리티','부동산'];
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
 const ordered=groups;
 const pending=!demo&&!failed&&feed?.observationDate!==date;
 const collected=feed?.observationDate===date?feed.retrievedAt:null;
 const status=pending?'해외 지표 확인 중…':!collected?'수집 기록 없음':(now-Date.parse(collected)>30*60000?'수집 지연 · ':'')+'최근 수집 '+fmtMarketTime(collected);
 if(compact)return <section className="panel mn32-opening"><h3>미국 주요 지수 · 환율</h3><small>{status}</small><div className="mn32-us-quotes">{!pending&&['sp500','nasdaq','dow','usdKrw'].map(quote)}</div></section>;
 return <section className="mn32-us" aria-label="미국 시장">
  <header className="mn32-us-heading"><h2>미국 시장</h2><p>뉴욕 시각 기준 {phase==='pre'?'개장 전 구간':phase==='regular'?'정규장 시간 구간':phase==='post'?'마감 후 구간':'주말'} · 실제 개장 여부는 시세 상태 확인</p></header>
  {!demo&&<p role="status">{status}</p>}
  {failed&&!demo&&<DataState kind="empty">해외 시세 연결 지연 · 마지막 확인 자료만 표시합니다.</DataState>}
  <div className="mn32-us-grid">
   {ordered.map(group=><section key={group.title} className="panel"><h3>{group.title}</h3><div className="mn32-us-quotes">{!pending&&group.ids.map(quote)}</div></section>)}
   <details className="panel"><summary>미국 11개 섹터 · 미연동</summary><p className="v2-caption">현재 제공 API에 미연결 · 실제 등락률을 수집하기 전까지 미확인으로 표시</p><ul className="mn32-us-sectors">{sectors.map(s=><li key={s}><span>{s}</span><span>—</span></li>)}</ul></details>
  </div>
  <p className="v2-caption">해외 지표는 제공 시세의 지연·마감 값 포함. 미국 공휴일·조기 마감은 시계만으로 확정하지 않습니다. VIX·미국채 2년·구리·미국 개별 종목은 신규 데이터 연동 필요.</p>
 </section>;
}
