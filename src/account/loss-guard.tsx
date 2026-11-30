import {accountFetch} from './auth-client.ts';
import PushSettings from './push-settings.tsx';
import AccountPerformance from './performance.tsx';
import React,{useEffect,useRef,useState} from 'react';
import {DEFAULT_GUARD} from './loss-guard.mjs';
const won=(n:any)=>typeof n==='number'?Math.round(n).toLocaleString('ko-KR')+'원':'—';
const stamp=(s:string)=>s?new Date(s).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'아직 조회하지 않음';
export default function LossGuard({apiBase=''}:{apiBase?:string}){
 const [data,setData]=useState<any>(null),[form,setForm]=useState<any>({...DEFAULT_GUARD}),[pending,setPending]=useState(false),[message,setMessage]=useState(''),[alerts,setAlerts]=useState<any[]>([]),[tick,setTick]=useState(Date.now());
 const lastAlert=useRef(''),serial=useRef(0);
 async function api(path='',body?:any){const r=await accountFetch(apiBase+'/api/lossguard'+path,{method:body===undefined?'GET':'POST',credentials:apiBase?'omit':'same-origin',redirect:'error',cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});const v=await r.json();if(!r.ok)throw Object.assign(Error(v.error==='GUARD_DEDICATED_KEY_REQUIRED'?'LS 공용 조회 연결을 준비하고 있습니다. 기존 시세 수집을 보호하기 위해 장중 조회를 잠시 보류합니다.':v.error==='GUARD_COLLECTION_FAILED'?'LS 조회 실패 · 마지막 정상 수치를 유지합니다.':r.status===401?'계좌 연결이 준비되지 않았습니다. 잠시 후 다시 확인하세요.':'요청을 처리하지 못했습니다. 연결과 설정을 확인하세요.'),{code:v.error});return v;}
 function announce(items:any[]){if(items.length)setAlerts(items);}
 async function load(){const id=serial.current;try{const v=await api();if(id!==serial.current)return;setData(v);if(v.settings)setForm(v.settings);if(v.state?.lastSampleAt!==lastAlert.current){lastAlert.current=v.state?.lastSampleAt;announce(v.state?.alerts||[]);}}catch(e){if(id===serial.current)setMessage((e as Error).message);}}
 useEffect(()=>{load();const timer=setInterval(()=>{setTick(Date.now());if(document.visibilityState!=='hidden')load();},60000);const visibility=()=>{if(document.visibilityState!=='hidden')load();};document.addEventListener('visibilitychange',visibility);const refresh=()=>load();window.addEventListener('market-note-account-refresh',refresh);return()=>{serial.current++;clearInterval(timer);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('market-note-account-refresh',refresh);};},[]);

 async function save(e:React.FormEvent){e.preventDefault();setPending(true);try{const v=await api('/settings',form);setForm(v.settings);setData((p:any)=>({...p,settings:v.settings}));setMessage('손실 감시 설정을 저장했습니다. 다음 조회부터 적용합니다.');}catch(e){setMessage((e as Error).message);}finally{setPending(false);}}
 const s=data?.state,outside=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(tick)<'08:00'||new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(tick)>'20:00',stale=!!s&&tick-Date.parse(s.lastSampleAt)>90000;
 const delayed=!outside&&(stale||!!data?.failure?.count||['WAITING_FOR_FRESH_DATA','COLLECTION_DELAYED','MONITOR_DELAYED'].includes(data?.monitor?.status));
 const number=(key:string,label:string,min:number,max:number,step=1)=><label key={key}>{label}<input type="number" min={min} max={max} step={step} required value={form[key]} onChange={e=>setForm({...form,[key]:e.target.value===''?'':Number(e.target.value)})}/></label>;
 return <section className="panel lossguard guard-simple" id="lossguard">
 <div className="section-heading guard-heading"><div className="guard-title"><h2>손실 감지기</h2><PushSettings apiBase={apiBase} compact/></div><span className={'guard-status '+(data&&!outside&&!delayed?'on':'')}>{!data?'연결 중':outside?'시간 외 대기':delayed?'조회 지연':!s?'첫 조회 대기':'자동조회 중'}</span></div>
 <p className="guard-schedule">08:00~20:00 · 1분마다 자동조회 · 화면을 닫아도 유지</p>
 {message&&<p className="notice" role="status">{message}</p>}
 <div className={'guard-amount '+(s?.ratio>=1?'danger':'')}><span>{data?.settings?.mode==='combined'?'실현 + 평가 변화':'오늘 실현손익'}</span><strong>{won(s?.pnlKRW)}</strong>
 <div className="guard-limit"><span>손실 한도 <b>{won(s?.limitKRW)}</b></span><span>{typeof s?.ratio==='number'?(s.ratio*100).toFixed(1)+'% 사용':'—'}</span></div>
 <progress max="100" value={Math.min(100,(s?.ratio||0)*100)} aria-label="손실 한도 소진율"/></div>
 <p className="guard-updated">마지막 조회 {stamp(s?.lastSampleAt)}{stale&&!outside?' · 갱신 지연':''}</p>
 <details className="guard-settings"><summary>손실 한도 설정</summary><form onSubmit={save}><div className="guard-form">
 <label>손익 기준<select value={form.mode} onChange={e=>setForm({...form,mode:e.target.value})}><option value="realized">오늘 실현손익</option><option value="combined">실현 + 평가손익 변화</option></select></label>
 <label>한도 방식<select value={form.limitKind} onChange={e=>setForm({...form,limitKind:e.target.value})}><option value="percent">최초 순자산 비율</option><option value="fixed">고정 금액</option></select></label>
 {form.limitKind==='percent'?number('limitPercent','손실 한도 (%)',.01,100,.01):number('fixedLimitKRW','손실 한도 (원)',1,1e12)}
 {number('warnPercent','사전 경고 (%)',1,99)}{number('repeatMinutes','반복 알림 (분 · 0은 끔)',0,1440)}
 </div><button className="primary" disabled={pending}>저장</button></form></details>
 <AccountPerformance history={data?.history||[]} state={s}/>
 {alerts.length>0&&<div className="guard-overlay"><div className="guard-dialog" role="alertdialog" aria-modal="true" aria-label="손실 감지 경고"><h2>계좌를 확인해 주세요</h2>{alerts.map((a:any,i:number)=><p key={i}>{a.message}</p>)}<button className="primary" autoFocus onClick={()=>setAlerts([])}>확인</button></div></div>}
 </section>;
}
