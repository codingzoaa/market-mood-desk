import ChangePct from './change-pct';
import {fmtPct} from '../shared/format.mjs';
import {vwmaChange} from '../shared/vwma-format.mjs';
import InfoDisclosure from './info-disclosure';
import {useEffect,useState} from 'react';
import {API_URL} from './live';
const frames=['15','60','240','D'];
const labels=['15분','60분','240분','일봉'];
const colors=['#c64b50','#e6b454','#91c9a5','#25865e'];
const patterns=['전체','초기 반등','단기 전환','중기 전환','상승 정렬','눌림목 회복','눌림목 관찰','하락 정렬','혼합','데이터 부족','조회 대기'];
const format=(t?:string)=>t?new Date(t).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):'—';
export default function VwmaScanner({hideHeading=false}:{hideHeading?:boolean}){
 const [data,setData]=useState<any>(null),[capacity,setCapacity]=useState<any>(null),[error,setError]=useState(''),[mode,setMode]=useState('전체'),[minimum,setMinimum]=useState(0),[fresh,setFresh]=useState(false),[recentMinutes,setRecentMinutes]=useState(30),[tick,setTick]=useState(Date.now());
 useEffect(()=>{let active=true;let controller:AbortController|undefined;
  async function load(){setTick(Date.now());controller?.abort();controller=new AbortController();try{const r=await fetch(API_URL+'/api/vwma-scanner',{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]),credentials:'omit',redirect:'error',cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();if(!Array.isArray(d.rows)||d.rows.length>50||!Array.isArray(d.frames)||d.frames.join(',')!==frames.join(','))throw Error('형식 오류');if(active){setData(d);setError('');setTick(Date.now());}}catch(e){if(active)setError('검색기 연결 실패 · 마지막 저장값은 실시간 신호가 아닙니다.');}}
  async function usage(){try{const r=await fetch(API_URL+'/api/ls-capacity',{signal:AbortSignal.timeout(8000),credentials:'omit',redirect:'error',cache:'no-store'});if(r.ok){const d=await r.json();if(active)setCapacity(d);}}catch{}}
  load();usage();const id=setInterval(()=>{load();usage();},60000);return()=>{active=false;controller?.abort();clearInterval(id);};
 },[]);
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(tick));
 const recent=(row:any)=>{const t=Date.parse(row.frames?.['15']?.crossAt||'');return row.fresh!==false&&!error&&data?.date===today&&Number.isFinite(t)&&tick>=t&&tick-t<recentMinutes*60000;};
 const rows=(data?.rows||[]).filter((r:any)=>r.turnoverKRW>=minimum*1e8&&(mode==='전체'||r.pattern===mode)&&(!fresh||recent(r)));
 return <section className="panel vwma-scanner" aria-label="거가중 100선 검색기">
  <div className="section-title"><div>{!hideHeading&&<><span className="eyebrow">MTF VWMA 100</span><h2>거가중 추세 전환 검색기</h2></>}</div><span className="muted">{format(data?.asOf)} KST</span></div>
  <p className="footnote">거래대금 상위 50종목 · 5~10분 갱신 목표 · 오류 발생 시 마지막 정상 결과 표시</p>
  <div className="filters" style={{display:'flex',flexWrap:'wrap',gap:8}}>
   <select aria-label="추세 유형" value={mode} onChange={e=>setMode(e.target.value)}>{patterns.map(x=><option key={x}>{x}</option>)}</select>
   <select aria-label="최소 거래대금" value={minimum} onChange={e=>setMinimum(Number(e.target.value))}>{[0,100,500,1000].map(x=><option key={x} value={x}>{x?x+'억원 이상':'거래대금 전체'}</option>)}</select>
   <label><input type="checkbox" checked={fresh} onChange={e=>setFresh(e.target.checked)}/> 최근 15분봉 상향 돌파만 표시</label>
   <select aria-label="15분봉 돌파 탐색 시간" value={recentMinutes} onChange={e=>setRecentMinutes(Number(e.target.value))}>{[5,15,30,60].map(x=><option key={x} value={x}>최근 {x}분 이내</option>)}</select>
  </div>
  {data?.migrating&&<p role="status" className="muted">15분봉 기준 데이터를 수집하고 있습니다.</p>}
  {error&&<p role="alert" className="negative">{error}</p>}
  {data?.date&&data.date!==today&&<p role="status" className="muted">지난 거래일 저장값 ({data.date}) · 실시간 아님</p>}
  <p className="footnote">10분 이내 정상 {data?.rows?.filter((r:any)=>r.fresh!==false&&r.checkedAt&&tick-Date.parse(r.checkedAt)<=600000).length||0}/{data?.candidateCount||0} · 표시 {rows.length}종목 · 진초록 상회/확대 · 연초록 상회/축소 · 노랑 하회/회복 · 빨강 하회/약화 · 회색 미확인</p>
  {data?.alerts&&<p className="footnote">텔레그램 전환 알림: {data.alerts.enabled?(data.notificationPolicy?.hourlyEnabled?'매시간 변경 보고 사용 중 · 20시 유형별 전체 보고':'매시간 발송 중단 · 검색기 조회 유지 · 20시 최종 보고 유지'):'서버 설정 필요'} · 검색기 조회 대상 50종목 기준</p>}
  <div className="vwma-table"><table><thead><tr><th>종목 / 거래대금</th>{labels.map(x=><th key={x}>{x}</th>)}<th>유형</th><th>조회 시각</th></tr></thead><tbody>
   {rows.map((r:any)=><tr key={r.symbol}><td className="vwma-stock"><a href={'https://finance.naver.com/item/main.naver?code='+r.symbol} target="_blank" rel="noopener noreferrer">{r.name}</a><div className="vwma-stock-meta"><span>{r.symbol}</span><span className={'vwma-change '+(r.changePct>0?'positive':r.changePct<0?'negative':'')}>{vwmaChange(r.changePct)}</span></div><small>{r.sector} · {Math.round(r.turnoverKRW/1e8).toLocaleString()}억</small></td>
   {frames.map(f=>{const v=r.frames?.[f];return <td key={f} data-label={labels[frames.indexOf(f)]}><span title={v?'봉 시각 '+format(v.barAt)+' · VWMA '+v.vwma.toFixed(2):r.errors?.[f]||'조회 대기'} style={{display:'inline-block',minWidth:52,padding:'5px 6px',borderRadius:4,textAlign:'center',background:v?colors[v.state]:'#e5e7eb',color:v&&(v.state===0||v.state===3)?'white':'#17202a'}}>{v?<ChangePct value={v.gap}/>:'—'}</span></td>;})}
   <td className="vwma-pattern" data-label="유형">{r.pattern}</td><td className="vwma-checked" data-label="조회 시각">{format(r.checkedAt)}{(r.fresh===false||r.checkedAt&&tick-Date.parse(r.checkedAt)>600000)&&<small> · 지연</small>}</td></tr>)}
   {!rows.length&&<tr><td colSpan={7}>{data?'조건에 맞는 저장 결과 없음':'첫 검색 데이터 대기'}</td></tr>}
  </tbody></table></div>
  <InfoDisclosure title="수집 상태"><p className="footnote">10분 이내 시세 갱신 {data?.rows?.filter((r:any)=>r.fetchedAt&&tick-Date.parse(r.fetchedAt)<=600000).length||0}/{data?.candidateCount||0} · 최근 조회 시도 {data?.rows?.filter((r:any)=>r.lastAttemptAt).length||0}/{data?.candidateCount||0} · 오류·대기 {data?.rows?.filter((r:any)=>r.fresh===false||!r.checkedAt).length||0}종목{data?.lastPass&&<> · 마지막 묶음 {data.lastPass.requests}회 요청 / {(data.lastPass.durationMs/1000).toFixed(1)}초</>}</p>{capacity?.asOf&&<p className="footnote">같은 앱키 공통 연결 · 최근 {Math.floor(capacity.observedMinutes||0)}분 관측 · API 요청 {capacity.requests||0}회 · 연결 대기 {capacity.blocked||0}회 · {capacity.active?'연결 사용 중':'연결 대기 중'}</p>}</InfoDisclosure>
  <InfoDisclosure title="설명·계산 기준"><p className="footnote">KRX·NXT 통합 차트의 완성 봉으로 계산합니다. 일봉은 20시에 당일 봉을 반영합니다. 각 셀은 해당 봉 종가와 거래량 가중 100봉 평균의 차이입니다. 회색은 미확인이며, 수정비율이 확인된 가격은 검토 전까지 제외합니다.</p></InfoDisclosure>
 </section>;
}
