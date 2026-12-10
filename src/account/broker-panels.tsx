import DataState from '../data-state';
import React, {useEffect, useState} from 'react';
import LossGuard from './loss-guard.tsx';
import {accountFetch} from './auth-client';

type Holding = {symbol:string; name:string; quantity:string; currency:string; averagePurchasePrice:string};
type Fill = {symbol:string; side:string; quantity:string; currency:string; price:string; at?:string};
type PaperFill = {symbol:string; at:number; reason:string; trigger:string; bid:string; fill:string; quantity:string; fee:string; currency:string};
type Snapshot = {status:string; source?:string; asOf?:string; holdings?:Holding[]; fills?:Fill[]; hasMore?:boolean; monitor?:{blocked:string[]; paper:PaperFill[]}};
const statusText: Record<string,string> = {
 'setup-required':'토스증권 API 연결 설정이 필요합니다.',
 'account-selection-required':'조회할 계좌를 서버에서 지정해야 합니다.',
 'no-account':'조회 가능한 계좌가 없습니다.',
 'ip-not-allowed':'토스증권이 서버의 접속을 거부했습니다. 허용 IP 설정을 확인해 주세요.',
 'credentials-rejected':'토스증권 인증에 실패했습니다.',
 unavailable:'토스증권 데이터를 불러오지 못했습니다.'
};

function TossAccount({apiBase}: {apiBase:string}) {
 const [result,setResult]=useState<Snapshot>();
 const [refresh,setRefresh]=useState(0);
 const [uploading,setUploading]=useState(false);
 const [uploadError,setUploadError]=useState('');
 async function upload(file?:File){
  if(!file)return;
  if(file.size>131072){setUploadError('파일 크기가 128KB를 넘습니다.');return;}
  setUploading(true);setUploadError('');
  try{
   const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
   const response=await accountFetch(apiBase+'/api/toss-account',{
    method:'POST',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
   });
   if(!response.ok)throw Error();
   setResult(await response.json());
  }catch{setUploadError('계좌 자료를 저장하지 못했습니다. 마켓노트 토스 조회 파일인지 확인해 주세요.');}
  finally{setUploading(false);}
 }
 useEffect(()=>{
  const abort=new AbortController();
  const load=()=>accountFetch(apiBase+'/api/toss-account',{cache:'no-store',redirect:'error',signal:abort.signal})
    .then(response=>response.ok?response.json():{status:'unavailable'})
    .then(value=>{if(!abort.signal.aborted)setResult(value);})
    .catch(()=>{if(!abort.signal.aborted)setResult({status:'unavailable'});});
  void load();
  const timer=window.setInterval(load,60000);
  return ()=>{window.clearInterval(timer);abort.abort();};
 },[apiBase,refresh]);
 return <div className="lossguard">
  <div className="section-heading"><span className="eyebrow">토스증권 · 읽기 전용</span>
   <button className="btn" disabled={!result} onClick={()=>{setResult(undefined);setRefresh(value=>value+1);}}>계좌 다시 조회</button>
  </div>
  <label>내 PC 조회 파일 가져오기 <input type="file" accept=".json,application/json" disabled={uploading||!result}
   onChange={event=>{void upload(event.currentTarget.files?.[0]);event.currentTarget.value='';}}/></label>
  {uploadError&&<p role="alert">{uploadError}</p>}
  {result?.source==='home-pc'&&<p className="muted">집 PC에서 조회해 가져온 자료</p>}
  {!result?<p role="status">계좌 조회 중…</p>:result.status!=='connected'?<p role="status">{statusText[result.status]||statusText.unavailable}</p>:<>
   <p className="muted">조회 {new Date(result.asOf!).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} KST</p>
   <h3>보유 종목</h3>
   {result.holdings?.length?<ul>{result.holdings.map((row,index)=><li key={index}><strong>{row.name} ({row.symbol})</strong> · {row.quantity}주 · 평균 매입단가 {row.averagePurchasePrice ?? '—'} {row.currency}</li>)}</ul>:<DataState kind="empty">보유 종목이 없습니다.</DataState>}
   {result.monitor&&<section>
    <h3>보유 종목 감시 · 손절·익절 모의매매</h3>
    <p className="muted">집 PC가 마지막으로 보낸 감시 결과입니다.</p>
    {!!result.monitor.blocked.length&&<p>미체결 주문으로 판정 보류 · {result.monitor.blocked.join(', ')}</p>}
    {result.monitor.paper.length?<ul>{result.monitor.paper.map((row,index)=><li key={index}>
     <strong>{row.symbol} · 모의 {row.reason==='stop'?'손절':'익절'}</strong> · {row.quantity}주
     <br/>기준가 {row.trigger} · 매수호가 {row.bid} · 모의 체결가 {row.fill} · 수수료 {row.fee} {row.currency}
     <br/><small>{new Date(row.at*1000).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} KST</small>
    </li>)}</ul>:<DataState kind="empty">기록된 모의 체결이 없습니다.</DataState>}
   </section>}
   <h3>최근 체결 내역 (종료 주문 기준)</h3>
   {result.fills?.length?<ul>{result.fills.map((row,index)=><li key={index}><strong>{row.symbol}</strong> · {row.side==='BUY'?'매수':row.side==='SELL'?'매도':row.side} {row.quantity}주 · 평균 체결가 {row.price} {row.currency}{row.at?' · '+new Date(row.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):''}</li>)}</ul>:<DataState kind="empty">조회 범위에 체결 내역이 없습니다.</DataState>}
   {result.hasMore&&<p className="muted">최근 종료 주문 30건의 체결을 표시합니다.</p>}
  </>}
 </div>;
}

export default function BrokerPanels({apiBase='',focusBroker}: {apiBase?:string;focusBroker?:'lossguard'|'toss'}) {
 const [lossOpened,setLossOpened]=useState(false);
 const [tossOpened,setTossOpened]=useState(false);
 useEffect(()=>{if(focusBroker==='lossguard')setLossOpened(true);if(focusBroker==='toss')setTossOpened(true);},[focusBroker]);
 return <div className="broker-panels">
  {focusBroker!=='toss'&&<details open={focusBroker==='lossguard'?true:undefined} className="panel broker-panel" onToggle={event=>{if(event.currentTarget.open)setLossOpened(true);}}>
   <summary>LS증권 손실감지기</summary>
   {lossOpened&&<LossGuard apiBase={apiBase}/>}
  </details>}
  {focusBroker!=='lossguard'&&<details open={focusBroker==='toss'?true:undefined} className="panel broker-panel" onToggle={event=>setTossOpened(event.currentTarget.open)}>
   <summary>토스증권 계좌 조회</summary>
   {tossOpened&&<TossAccount apiBase={apiBase}/>}
  </details>}
 </div>;
}
