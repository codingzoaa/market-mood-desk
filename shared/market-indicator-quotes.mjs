import {nqKrSessions} from './nq-kr-session.mjs';
export const globalQuoteSources=[
 ['kospi','^KS11'],['kosdaq','^KQ11'],['nasdaqFutures','NQ=F'],['us10y','^TNX'],['wti','CL=F'],['gold','GC=F'],['usdKrw','KRW=X'],['bitcoin','BTC-USD'],['nasdaq','^IXIC'],['sp500','^GSPC'],['dow','^DJI'],['sox','^SOX'],['nikkei','^N225'],['hangseng','^HSI'],['shanghai','000001.SS'],['taiwan','^TWII']
].map(([id,symbol])=>({id,symbol,sourceUrl:'https://finance.yahoo.com/quote/'+encodeURIComponent(symbol)+'/'}));
export function normalizeGlobalChart(body,source,retrievedAt=new Date().toISOString()){
 const q=body?.chart?.result?.[0],m=q?.meta,now=Date.parse(retrievedAt);
 if(body?.chart?.error||!m||m.symbol!==source.symbol)throw Error('QUOTE_IDENTITY');
 const nq=source.id==='nasdaqFutures';
 // 나스닥 선물만 여러 날치를 받으므로 chartPreviousClose(조회 구간 직전 종가)는 전일 기준이 아닙니다.
 let previous=nq?m.previousClose??m.chartPreviousClose:m.chartPreviousClose??m.previousClose;
 const value=m.regularMarketPrice,at=m.regularMarketTime*1000;
 if(![value,previous,at,now].every(Number.isFinite)||value<=0||previous<=0||at>now+120000||now-at>8*86400000)throw Error('QUOTE_VALUES');
 if(source.id==='us10y'&&value>30)throw Error('YIELD_UNIT');
 const closes=q.indicators?.quote?.[0]?.close||[],points=new Map();
 for(let i=0;i<(q.timestamp||[]).length;i++){const time=q.timestamp[i]*1000,v=closes[i];if(Number.isFinite(time)&&time<=now&&Number.isFinite(v)&&v>0)points.set(time,{at:time,value:v});}
 let series=[...points.values()].sort((a,b)=>a.at-b.at),krSessions;
 if(nq){
  const kr=nqKrSessions(series,at,previous);
  previous=kr.previousClose??previous;krSessions=kr.krSessions;
  // 일반 시세선은 전처럼 뉴욕 날짜 하루치만 둡니다.
  series=series.filter(p=>p.at>=kr.dayStart);
 }
 series=series.slice(-300);
 const change=value-previous,changePct=change/previous*100,period=m.currentTradingPeriod?.regular;
 const marketState=period&&Number.isFinite(period.start)&&Number.isFinite(period.end)?now>=period.start*1000&&now<period.end*1000?'open':'closed':'unknown';
 let quoteDate=null;try{quoteDate=new Intl.DateTimeFormat('sv-SE',{timeZone:m.exchangeTimezoneName,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));}catch{}
 return {...source,value,change,changePct,previousClose:previous,asOf:new Date(at).toISOString(),collectedAt:retrievedAt,quoteDate,marketState,providerKind:m.instrumentType==='FUTURE'?'futures':source.id==='us10y'?'yield':'market',currency:m.currency||null,contractName:source.id==='nasdaqFutures'||source.id==='wti'||source.id==='gold'?m.shortName||null:null,series,...(krSessions?{krSessions}:{}),source:'Yahoo Finance'};
}
