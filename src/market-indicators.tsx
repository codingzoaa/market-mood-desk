import {changeAria} from '../shared/change-display.mjs';
import {fmtMarketTime} from '../shared/market-time.mjs';
import {useEffect,useState} from 'react';
import {API_URL} from './live';
import type {Snapshot} from './market';
import type {Board} from './market-details';
import InfoDisclosure from './info-disclosure';
import supplement from './data/market-indicators.json';
import {indicatorRows,indicatorPrice,indicatorChange} from './market-indicator-data.mjs';
const stamp=(s:string)=>{const d=new Date(s);return Number.isFinite(+d)?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(d):'시각 미확인';};
function MiniLine({points}:{points:{value:number}[]}){
 if(points.length<2)return null;
 const values=points.map(p=>p.value),lo=Math.min(...values),span=Math.max(...values)-lo||1;
 return <svg className="indicator-spark" viewBox="0 0 72 24" aria-hidden="true"><polyline points={values.map((v,i)=>`${i/(values.length-1)*70+1},${22-(v-lo)/span*20}`).join(' ')} fill="none" stroke="currentColor" strokeWidth="1.25"/></svg>;
}
export default function MarketIndicators({snap,onHeatmap,compact=false,macroOnly=false}:{macroOnly?:boolean;compact?:boolean;snap?:Snapshot;onHeatmap:(board:Board)=>void}){
 const [now,setNow]=useState(Date.now());useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),60000);return()=>clearInterval(timer);},[]);
 const [automatic,setAutomatic]=useState<any>(null),[feedFailed,setFeedFailed]=useState(false);
 useEffect(()=>{
  if(!snap?.date||/가상|시뮬레이션|demo/i.test(snap.source))return;
  const controller=new AbortController();
  const refresh=async()=>{try{const r=await fetch(API_URL+'/api/market-indicators?date='+encodeURIComponent(snap.date),{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});if(!r.ok)throw Error('feed');const data=await r.json();if(data.schemaVersion!==1||data.observationDate!==snap.date||!Array.isArray(data.rows))throw Error('schema');if(!controller.signal.aborted){setAutomatic(data);setFeedFailed(false);}}catch{if(!controller.signal.aborted)setFeedFailed(true);}};
  void refresh();const timer=setInterval(refresh,300000);return()=>{controller.abort();clearInterval(timer);};
 },[snap?.date,snap?.source]);
 const rows=indicatorRows(snap,supplement,now,automatic),external=rows.filter(r=>r.status==='snapshot'||r.status==='automatic'),hasLive=rows.some(r=>r.status==='automatic'),hasSnapshot=rows.some(r=>r.status==='snapshot'),old=external.length>0&&now-Date.parse(supplement.retrievedAt)>30*60000;
 const primary=['kospi','kosdaq','nasdaqFutures','usdKrw'];
 const cards=rows.map(row=>{
   const sign=row.basisPoints?row.change:row.changePct,tone=sign>0?'rising':sign<0?'falling':'flat';
   const label=row.status==='automatic'?(row.collectionError||feedFailed?'갱신 지연':row.marketState==='closed'?'마감':now-Date.parse(row.asOf)>30*60000?'지연':''):row.status==='snapshot'?(row.providerKind==='closed'?'마감·확인':old?'이전 확인값':'확인값'):row.status==='missing'?'자료 없음':'';
   const title=row.status==='automatic'?`${row.name} · Yahoo Finance · 시세 ${stamp(row.asOf)} · 수집 ${stamp(row.collectedAt||row.retrievedAt)}${row.quoteDate?' · 거래일 '+row.quoteDate:''}${row.contractName?' · '+row.contractName:''}`:row.status==='snapshot'?`${row.name} · Investing.com · ${stamp(row.retrievedAt)} 확인 · 원문 시각 ${row.providerTime}${row.quoteDate?' · 거래일 '+row.quoteDate:''}${row.providerKind==='derived'?' · 파생 시세':''} · 자동갱신 미연결`:row.status==='native'?`${row.name} · ${row.source} · ${stamp(row.asOf)}`:row.name+' 자료 없음';
   const body=<><div className="indicator-name"><span>{row.name}</span>{label&&<small>{label}</small>}<MiniLine points={row.series}/></div><strong className="market-indicator-value index-value">{indicatorPrice(row)}</strong><div className="indicator-change"><b><span aria-label={changeAria(row.changePct)}>{indicatorChange(row)} {typeof row.changePct==='number'?(row.changePct>0?'▲':row.changePct<0?'▼':'–'):''}</span></b>{!row.basisPoints&&Number.isFinite(row.change)&&<span>{row.change>0?'+':''}{row.change.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}</span>}</div>{macroOnly&&<small className="macro-clock">{fmtMarketTime(row.asOf||row.retrievedAt)}</small>}</>;
   return row.board?<button className={'market-indicator-card '+tone} key={row.id} title={title} aria-label={row.name+' 섹터 히트맵 열기'} onClick={()=>onHeatmap(row.board)}>{body}</button>:row.sourceUrl?<a className={'market-indicator-card '+tone} key={row.id} href={row.sourceUrl} title={title} target="_blank" rel="noopener noreferrer">{body}</a>:<div className="market-indicator-card flat" key={row.id} title={title}>{body}</div>;
  });
 if(macroOnly)return <section className="market-macro-strip" aria-label="거시 지표"><div className="market-macro-row">{cards.filter((_,i)=>['usdKrw','nasdaqFutures','us10y'].includes(rows[i].id))}</div><p className="v2-caption">각 값의 출처·지연은 툴팁과 원문에서 확인 · VKOSPI는 수집 미연결</p></section>;
 return <section className="market-indicators" aria-label="시장 지표">
  <div className="indicator-heading"><h2>시장 지표</h2><small>{snap?'국내 '+stamp(snap.details?.indices?.KOSPI?.asOf||snap.asOf):'국내 수집 대기'}{external.length>0&&(' · 해외 '+stamp(hasLive?automatic.retrievedAt:supplement.retrievedAt)+(hasLive?' 수집 · 지연 포함':' 확인값'))}{hasLive&&feedFailed?' · 갱신 지연':''}</small></div>
  <div className="market-indicator-grid">{cards.filter((_,i)=>!compact||primary.includes(rows[i].id))}</div>
  {compact&&<InfoDisclosure title="전체 시장 지표 · 글로벌 12개 더 보기"><div className="market-indicator-grid v2-extra-indicators">{cards.filter((_,i)=>!primary.includes(rows[i].id))}</div></InfoDisclosure>}
  {external.length>0&&<InfoDisclosure title="지표 출처·갱신"><p className="footnote">국내 지수는 LS 자동 갱신 자료를 우선합니다. 해외 지표는 Yahoo Finance 시세를 약 15분 간격으로 갱신하며, 시세 제공 지연과 장 마감 값이 포함됩니다. 각 카드에서 실제 시세·수집 시각과 원문을 확인할 수 있습니다.{hasSnapshot&&' 일부 항목은 Investing.com '+stamp(supplement.retrievedAt)+' 공개 화면 확인값으로 보완했습니다.'} 미국채는 10년 수익률이며 변동은 bp, 원유·금·나스닥선물은 해당 선물 계약 기준입니다. 미니 차트는 실제 관측값만 표시합니다.</p></InfoDisclosure>}

 </section>;
}
