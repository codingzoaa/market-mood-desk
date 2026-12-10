import DataState from './data-state';
import InvestorDailyTable from './investor-daily-table';
import {investorCoverage} from '../shared/investor-export.mjs';
import {useEffect,useId,useRef,useState} from 'react';
import {API_URL} from './live';
import {investorDailyPoints} from '../shared/investor-daily.mjs';
import {investorColors as colors,niceFiveTicks,fiveDayTicks} from '../shared/investor-chart.mjs';
const fields=['individual','foreign','institution','index'] as const;
const names={individual:'개인',foreign:'외국인',institution:'기관',index:'지수'};
const amount=(n:number)=>n.toLocaleString('ko-KR',{maximumFractionDigits:0});
const indexValue=(n:number)=>n.toLocaleString('ko-KR',{maximumFractionDigits:2});
export default function DailyInvestorPanel({date}:{date:string}){
 const patternId=useId().replace(/:/g,'');
 const [board,setBoard]=useState('KOSPI'),[period,setPeriod]=useState(20),[mode,setMode]=useState('cumulative'),[feed,setFeed]=useState<any>(null),[error,setError]=useState(false),[hover,setHover]=useState<number|null>(null),[visible,setVisible]=useState({individual:true,foreign:true,institution:true,index:true});
 const svgRef=useRef<SVGSVGElement>(null),[width,setWidth]=useState(1000);
 useEffect(()=>{const c=new AbortController();setFeed(null);setError(false);async function load(){try{const r=await fetch(API_URL+'/api/investor-daily?date='+date,{signal:AbortSignal.any([c.signal,AbortSignal.timeout(20000)]),credentials:'omit'});if(!r.ok)throw Error();const d=await r.json();if(d.date!==date||d.unit!=='억원'||d.scope!=='KRX+NXT'||!d.markets)throw Error();if(!c.signal.aborted){setFeed(d);setError(false);}}catch{if(!c.signal.aborted)setError(true);}}void load();const t=setInterval(()=>void load(),300000);return()=>{c.abort();clearInterval(t);};},[date]);
 const points=investorDailyPoints(feed?.markets?.[board]||[],period,mode),label=board==='KOSPI'?'코스피':'코스닥';
 useEffect(()=>{const node=svgRef.current;if(!node)return;const measure=()=>{const w=node.getBoundingClientRect().width;if(w>0)setWidth(w);};measure();const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(measure):null;observer?.observe(node);window.addEventListener('resize',measure);return()=>{observer?.disconnect();window.removeEventListener('resize',measure);};},[points.length,period]);
 const picked=points[hover===null?points.length-1:Math.min(hover,points.length-1)],flowFields=fields.filter(k=>k!=='index'&&visible[k]);
 const flowTicks=niceFiveTicks(points.flatMap(p=>flowFields.map(k=>p[k])),{includeZero:true}),indexTicks=niceFiveTicks(points.map(p=>p.index),{minStep:.01});
 const left=86,right=82,top=46,bottom=350,plot=Math.max(1,width-left-right),x=(i:number)=>left+(i+.5)*plot/Math.max(1,points.length);
 const y=(v:number,ticks:number[]=flowTicks)=>bottom-(v-ticks[0])/(ticks.at(-1)!-ticks[0])*(bottom-top),ticks=fiveDayTicks(points.length);
 const chipValue=(k:typeof fields[number])=>picked?(k==='index'?indexValue(picked[k])+' pt':amount(picked[k])+'억'):'—';
 return <section className="panel daily-investor-panel" aria-label="투자자 수급 추이">
  <div className="section-title"><h2>코스피·코스닥 수급동향</h2><span className="muted">단위: 억원 · 지수: 포인트</span></div>
  <div className="daily-flow-controls">
   <div className="v2-segment" role="group" aria-label="수급 시장">{['KOSPI','KOSDAQ'].map(b=><button key={b} aria-pressed={board===b} onClick={()=>{setBoard(b);setHover(null);}}>{b==='KOSPI'?'코스피':'코스닥'}</button>)}</div>
   <div className="v2-segment" role="group" aria-label="수급 집계 방식">{['cumulative','daily'].map(m=><button key={m} aria-pressed={mode===m} onClick={()=>{setMode(m);setHover(null);}}>{m==='cumulative'?'누적순매수':'당일순매수'}</button>)}</div>
   <div className="v2-segment" role="group" aria-label="수급 조회 기간">{[5,20,60,120].map(n=><button key={n} aria-pressed={period===n} onClick={()=>{setPeriod(n);setHover(null);}}>{n}일</button>)}</div>
  </div>
  <div className="daily-flow-legend" aria-label="차트 범례">{fields.map(k=><button key={k} className="daily-legend-chip" aria-pressed={visible[k]} aria-label={`${k==='index'?label:names[k]} 그래프 ${visible[k]?'끄기':'켜기'}`} title="누르면 그래프 표시를 전환합니다" onClick={()=>setVisible(v=>({...v,[k]:!v[k]}))} style={{color:colors[k],borderColor:visible[k]?colors[k]:undefined}}><i className={k==='index'?'index-chip-line':''} style={{background:colors[k]}}/><span>{k==='index'?label:names[k]}</span><b>{chipValue(k)}</b></button>)}<span className="daily-picked-date">{picked?.date||'자료 연결 중'}</span></div>
  <p className="investor-coverage" role="note">{investorCoverage} · 세 주체 합계가 0이 아닐 수 있습니다. 다른 투자자 순매수로 역산하지 않습니다.</p>
  {points.length?<div className="daily-chart-scroll"><div className="daily-chart-canvas" style={{minWidth:period>=120?900:period>=60?650:420}}>
   <svg ref={svgRef} className="daily-flow-svg" viewBox={`0 0 ${width} 410`} role="group" aria-label={`${label} ${period}일 ${mode==='cumulative'?'누적순매수':'당일순매수'}와 지수 차트`} onMouseLeave={()=>setHover(null)}>
    <defs>{['individual','foreign','institution'].map(key=><pattern key={key} id={patternId+'-flow-sell-pattern-'+key} width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill={colors[key]}/><path d="M0 6L6 0" stroke="white" strokeWidth="1.5"/></pattern>)}</defs><text className="daily-axis-title" x={left} y="22">순매수(억원) · 공통축</text><text className="daily-index-axis" x={width-right} y="22" textAnchor="end" style={{fill:colors.index}}>{label}(pt)</text>
    {flowTicks.map((value,i)=>{const rowY=bottom-i*(bottom-top)/(flowTicks.length-1);return <g className="daily-axis-grid" key={i}><line x1={left} x2={width-right} y1={rowY} y2={rowY} stroke={value===0?'#afbeb6':'#e1e8e4'} strokeDasharray={value===0?undefined:'3 4'}/><text className="daily-flow-tick" x={left-12} y={rowY+4} textAnchor="end">{amount(value)}</text><text className="daily-index-axis" x={width-right+12} y={rowY+4} style={{fill:colors.index}}>{indexValue(indexTicks[0]+i*(indexTicks[4]-indexTicks[0])/(flowTicks.length-1))}</text></g>;})}
    {flowTicks[0]<0&&flowTicks.at(-1)!>0&&!flowTicks.includes(0)&&<line className="daily-zero-line" x1={left} x2={width-right} y1={y(0)} y2={y(0)} stroke="#afbeb6"><title>순매수 0</title></line>}
    {fields.filter(k=>visible[k]).map(k=>k==='index'||mode==='cumulative'?<path data-series={k} key={k} d={points.map((p,i)=>(i?'L':'M')+x(i)+','+y(p[k],k==='index'?indexTicks:flowTicks)).join(' ')} fill="none" stroke={colors[k]} strokeWidth={k==='index'?2.8:2.2} strokeDasharray={k==='index'?'6 4':undefined}/>:<g data-series={k} key={k}>{points.map((p,i)=><rect key={p.date} x={x(i)+(fields.indexOf(k)-1.5)*Math.min(9,plot/points.length/3.5)} y={Math.min(y(0,flowTicks),y(p[k],flowTicks))} width={Math.max(1,Math.min(8,plot/points.length/3.5))} height={Math.max(1,Math.abs(y(0,flowTicks)-y(p[k],flowTicks)))} fill={p[k]<0?'url(#'+patternId+'-flow-sell-pattern-'+k+')':colors[k]} aria-label={names[k]+' '+(p[k]>0?'순매수':p[k]<0?'순매도':'보합')+' '+amount(p[k])+'억원'} opacity=".8"/>)}</g>)}
    {hover!==null&&<line x1={x(hover)} x2={x(hover)} y1={top} y2={bottom} stroke="#90a49a" strokeDasharray="3 3"/>}
    {ticks.map(i=><text className="daily-date-tick" key={i} x={x(i)} y="376" textAnchor="middle">{points[i].date.slice(5)}</text>)}
    {points.map((p,i)=><rect key={p.date} x={left+i*plot/points.length} y={top} width={plot/points.length} height={bottom-top} fill="transparent" tabIndex={0} role="button" aria-describedby={hover===i?'daily-investor-tooltip':undefined} aria-label={`${p.date} ${label} ${p.index} 개인 ${amount(p.individual)}억 외국인 ${amount(p.foreign)}억 기관 ${amount(p.institution)}억`} onMouseEnter={()=>setHover(i)} onFocus={()=>setHover(i)} onBlur={()=>setHover(null)} onClick={()=>setHover(i)}><title>{p.date} · {label} {indexValue(p.index)} · 개인 {amount(p.individual)}억 · 외국인 {amount(p.foreign)}억 · 기관 {amount(p.institution)}억</title></rect>)}
   </svg>
   {hover!==null&&picked&&<div id="daily-investor-tooltip" className="daily-flow-tooltip" role="tooltip" style={{left:Math.max(8,Math.min(width-242,x(hover)+(x(hover)>width/2?-238:14))),top:50}}><strong>{picked.date}</strong><small>{label} · {mode==='cumulative'?'기간 누적순매수':'당일순매수'}</small>{fields.map(k=><div key={k}><span style={{color:colors[k]}}>{k==='index'?label:names[k]}{!visible[k]?' (숨김)':''}</span><b>{chipValue(k)}</b></div>)}</div>}
  </div></div>:<DataState kind={error?'error':'pending'}>{error?'수급 자료 연결이 지연되고 있습니다.':'KRX+NXT 통합 수급을 수집·검증하고 있습니다. KRX 전용 이력은 통합 누적값에 포함하지 않습니다.'}</DataState>}
  <p className="v2-caption">{points.length?`${points[0].date} ~ ${points.at(-1).date} · ${points.length}거래일`:'수집된 실제 관측 자료 기준'}{points.length>0&&points.length<period?` · 요청 ${period}일 중 확보한 기간 표시`:''} · KRX+NXT 통합 수급 · 지수는 KRX · {mode==='cumulative'?'선택 기간 첫날부터 일별 순매수 합산':'각 거래일의 순매수'} · 당일 막대: 순매수 채움 / 순매도 빗금 · 날짜 눈금은 5거래일 간격 · 통합 확인 자료만 합산 · 당일 자료는 NXT 마감 전 변경될 수 있습니다.{error?' · 갱신 지연 · 마지막 정상 자료 표시':''}</p>
  <InvestorDailyTable rows={feed?.markets?.[board]||[]} period={period} board={board} date={date}/>
 </section>;
}
