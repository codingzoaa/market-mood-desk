import TurnoverRanking from './turnover-ranking';
import ObservationTime from './observation-time';
import LeaderSectorCards from './leader-sector-cards';
import {latestClosingSnapshot,closeStrongStocks} from './leader-card-model.mjs';
import {classifyStocks} from './classification-sync.mjs';
import {combinedStockMap,type StockMapEntry} from './stock-map';
import {tradingPhase} from '../shared/trading-phase.mjs';
import {rankingChanges} from '../shared/ranking-change.mjs';
import {useEffect,useState} from 'react';
import {API_URL} from './live';
import {dayKey,turnoverLeaders,eligibleStocks,validateImport,type Snapshot,type Stock} from './market';
const labels={pre:'프리장',regular:'장중',after:'애프터장'};
type Key=keyof typeof labels;
type Observation=Snapshot&{session:Key;previousStocks:Stock[]|null};
function decode(raw:any,date:string):Observation{if(raw.date!==date||!['pre','regular','after'].includes(raw.session)||raw.scope!==(raw.session==='pre'?'NXT':'KRX+NXT'))throw Error('SESSION_OBSERVATION_INVALID');const snapshot=validateImport({schemaVersion:2,snapshots:[raw]})[0];return {...snapshot,session:raw.session,previousStocks:Array.isArray(raw.previousStocks)?validateImport({schemaVersion:2,snapshots:[{...raw,stocks:raw.previousStocks}]})[0].stocks:null};}
export default function SessionTopStocks({preview=false,snap,date=snap?.date||dayKey(),onStock,onNavigate,snapshots=[],registry=combinedStockMap()}:{preview?:boolean;snapshots?:Snapshot[];registry?:StockMapEntry[];date?:string;snap?:Snapshot;stars:string[];onStar:(symbol:string)=>void;onStock:(s:Stock)=>void;onNavigate:(path:string)=>void}){
 const [selected,setSelected]=useState<Key>(tradingPhase),[sessions,setSessions]=useState<Partial<Record<Key,Observation>>>({}),[delayed,setDelayed]=useState(false),[leaderDay,setLeaderDay]=useState<'previous'|'today'>('previous');
 useEffect(()=>{setSessions({});setSelected(tradingPhase());const controller=new AbortController();const load=async()=>{try{const r=await fetch(API_URL+'/api/session-leaders?date='+date,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]),credentials:'omit',redirect:'error'});if(!r.ok)throw Error();const data=await r.json();if(data.date!==date)throw Error();const next:Partial<Record<Key,Observation>>={};for(const key of ['pre','regular','after'] as Key[]){const raw=data.sessions?.[key];if(raw){const value=decode(raw,date);if(value.session!==key)throw Error();next[key]=value;}}if(!controller.signal.aborted){setSessions(next);setDelayed(false);}}catch{if(!controller.signal.aborted)setDelayed(true);}};void load();const timer=setInterval(load,60000);return()=>{controller.abort();clearInterval(timer);};},[date]);
 useEffect(()=>{if(date!==dayKey())return;let previous=tradingPhase();setSelected(previous);const sync=()=>{const next=tradingPhase();if(next!==previous){setSelected(next);previous=next;}};const timer=setInterval(sync,1000);window.addEventListener('focus',sync);document.addEventListener('visibilitychange',sync);return()=>{clearInterval(timer);window.removeEventListener('focus',sync);document.removeEventListener('visibilitychange',sync);};},[date]);
 const observation=sessions[preview?'after':selected],rows=turnoverLeaders(classifyStocks(observation?.stocks||[],registry),10);
 const history=snapshots.length?snapshots:snap?[snap]:[],closing=latestClosingSnapshot(history.filter(row=>row.date<date),date),current=history.find(row=>row.date===date),leaderSnapshot=leaderDay==='previous'?closing:current;
 const changes=rankingChanges(rows,observation?.previousStocks),strong=closeStrongStocks(eligibleStocks(classifyStocks(leaderSnapshot?.stocks||[],registry),leaderSnapshot?.etfs));
 const leaderTime=leaderSnapshot?.stockAsOf||leaderSnapshot?.asOf;
 const leaderLabel=leaderDay==='previous'?'전일 주도주':'당일 주도주';
 if(preview)return <section className="panel mn32-opening"><h3>국내 애프터장 · 거래대금 상위 3종목</h3><ObservationTime at={observation?.asOf}/><TurnoverRanking rows={rows.slice(0,3)} changes={changes} onStock={stock=>onStock({...stock,quoteDate:observation?.date,quoteAsOf:observation?.asOf} as Stock)} empty="애프터장 자료 없음"/></section>;
 return <section className="session-leader-pair"  aria-label="거래대금과 전일 주도주"><section className="panel v2-overview-stocks session-leader-panel"><div className="section-title"><h2>거래대금 TOP10</h2><div className="v2-segment" aria-label="거래 시간대">{(['pre','regular','after'] as Key[]).map(key=><button key={key} aria-pressed={selected===key} onClick={()=>setSelected(key)}>{labels[key]}</button>)}</div><button className="text-link" onClick={()=>onNavigate('stocks')}>전체 보기 →</button></div>
 <p className="v2-caption">선택 시간대의 거래대금 전체 순위 · 섹터는 종목 옆에 표시</p><ObservationTime at={observation?.asOf}/><TurnoverRanking rows={rows} changes={changes} onStock={stock=>onStock({...stock,quoteDate:observation?.date,quoteAsOf:observation?.asOf} as Stock)} empty={delayed?'시세 갱신이 지연되고 있습니다.':date===dayKey()?'현재 시간대 종목을 수집하고 있습니다.':'저장된 시간대 자료가 없습니다.'}/></section>
 <section className="panel session-strong-panel" aria-label="주도주"><div className="section-title"><h2>{leaderLabel}</h2><ObservationTime at={leaderTime}/></div>
 <div className="v2-segment leader-day-segment" aria-label="주도주 기준일">{(['previous','today'] as const).map(day=><button type="button" key={day} aria-pressed={leaderDay===day} onClick={()=>setLeaderDay(day)}>{day==='previous'?'전일 주도주':'당일 주도주'}</button>)}</div>
 <p className="close-strong-criteria">거래대금 1,500억 이상 · {leaderDay==='previous'?'종가':'현재'} 등락률 +4% 이상</p><LeaderSectorCards rows={strong} onStock={stock=>onStock({...stock,quoteDate:leaderSnapshot?.date,quoteAsOf:leaderTime} as Stock)} empty={leaderSnapshot?'조건에 맞는 종목이 없습니다.':leaderDay==='previous'?'이전 거래일 마감 자료를 기다리고 있습니다.':'당일 종목 시세를 수집하고 있습니다.'}/></section></section>;
}
