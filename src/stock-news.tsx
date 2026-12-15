import DataState from './data-state';
import {relevantStockNews,stockNewsKind} from '../shared/stock-news-priority.mjs';
import {useEffect,useState} from 'react';
import {API_URL} from './live';
type Article={headline:string;published:string;source:string;link:string;symbols?:string[]};
export default function StockNews({symbol,name,date}:{symbol:string;name:string;date:string}){
 const [result,setResult]=useState<{key:string;items:Article[];failed:boolean}|null>(null),key=date+':'+symbol;
 useEffect(()=>{const controller=new AbortController();let active=true;
 async function load(){if(document.hidden)return;const dates=Array.from({length:7},(_,i)=>new Date(Date.parse(date+'T12:00:00Z')-i*86400000).toISOString().slice(0,10));const urls=[...dates.map(d=>'/api/sector-stock-news?date='+d),'/api/market-briefing?date='+date];const responses=await Promise.allSettled(urls.map(readNews));
 const items:Article[]=[],seen=new Set<string>();for(const response of responses){if(response.status!=='fulfilled')continue;const data=response.value;for(const n of (data.items||data.news||[])){if(typeof n.headline!=='string'||!(Array.isArray(n.symbols)&&n.symbols.includes(symbol)||n.headline.includes(name)))continue;let url:URL;try{url=new URL(n.link);}catch{continue;}if(url.protocol!=='https:'||url.username||url.password||seen.has(n.headline)||!Number.isFinite(Date.parse(n.published))||String(n.published).slice(0,10)>date)continue;seen.add(n.headline);items.push({headline:n.headline,published:n.published,source:typeof n.source==='string'?n.source:'뉴스',link:url.href,symbols:Array.isArray(n.symbols)?n.symbols:[]});}}
 const ranked=relevantStockNews(items,{symbol,name});if(active)setResult({key,items:ranked.slice(0,8),failed:responses.every(r=>r.status==='rejected')});}
 void load();const timer=setInterval(()=>void load(),300000);return()=>{active=false;controller.abort();clearInterval(timer);};},[symbol,name,date,key]);
 const current=result?.key===key?result:null;
 return <section className="stock-related-news" aria-label="종목 관련 뉴스"><div className="section-title"><h3>종목 이슈·공시·기사</h3><a href={'https://search.naver.com/search.naver?where=news&query='+encodeURIComponent(name+' 주식')} target="_blank" rel="noopener noreferrer">네이버 뉴스 더보기 ↗</a></div>{!current?<p role="status" className="muted">뉴스를 불러오는 중…</p>:current.items.length?<ul>{current.items.map(n=><li key={n.link+n.headline}><a href={n.link} target="_blank" rel="noopener noreferrer">{n.headline}</a><small>{stockNewsKind(n)} · {n.source} · {new Date(n.published).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})}</small></li>)}</ul>:<DataState kind={current.failed?'error':'empty'}>{current.failed?'뉴스 연결을 확인하지 못했습니다.':'최근 7일 수집 자료에 이 종목과 직접 관련된 이슈·공시·기사가 없습니다.'}</DataState>}<p className="footnote">{date}까지 최근 7일 · 종목 직접 관련성 우선 · 5분 갱신<br/>공시 관련은 수집된 보도 기준이며, 전체 공시 목록은 아닙니다.</p></section>;
}

// Date-scoped public news responses only. Never cache authenticated requests.
const requests=new Map<string,{until:number;result:Promise<any>}>();
function readNews(path:string){
 const now=Date.now();
 for(const [key,entry] of requests)if(entry.until<=now)requests.delete(key);
 const cached=requests.get(path);
 if(cached)return cached.result;
 const result=fetch(API_URL+path,{credentials:'omit',signal:AbortSignal.timeout(12000),redirect:'error'}).then(r=>{if(!r.ok)throw Error('NEWS_UNAVAILABLE');return r.json()}).catch(e=>{requests.delete(path);throw e});
 requests.set(path,{until:now+60000,result});
 return result;
}
