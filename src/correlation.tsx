import {fmtChange} from '../shared/change-display.mjs';
import ChangePct from './change-pct';
import DataState from './data-state';
import {fmtPct} from '../shared/format.mjs';
import InfoDisclosure from './info-disclosure';
import DataQuality from './data-quality';
import ChartControls from './chart-controls';
import {navigateRange} from './chart-navigation.mjs';
import {SignalPanel,SignalPeriods,signalChartStyle} from './signal-panel';
import {periodStartIndex} from './kospi-pension-signal-data.mjs';
import {useEffect,useRef,useState} from 'react';
import {validOHLC} from '../worker/index-ohlc.mjs';
import {API_URL} from './live';
export type IndexOHLC={open:number;high:number;low:number;close:number};
export type ClosePoint={ohlc?:IndexOHLC;ohlcSource?:string;ohlcAsOf?:string;date:string;kospi:number;changePct:number;individual:number;recoveredAt?:string;source?:'NAVER'|'LS_HISTORY'};
export function validateClosePoints(raw:any):ClosePoint[]{
 if(!Array.isArray(raw)||raw.length>365)throw Error('상관관계 데이터 형식 오류');
 const seen=new Set<string>();return raw.map(p=>{if(!p||!/^\d{4}-\d{2}-\d{2}$/.test(p.date)||seen.has(p.date)||!Number.isFinite(Date.parse(p.date+'T00:00:00Z'))||new Date(p.date+'T00:00:00Z').toISOString().slice(0,10)!==p.date||typeof p.kospi!=='number'||!Number.isFinite(p.kospi)||p.kospi<=0||p.kospi>1e7||typeof p.changePct!=='number'||!Number.isFinite(p.changePct)||Math.abs(p.changePct)>100||typeof p.individual!=='number'||!Number.isFinite(p.individual)||Math.abs(p.individual)>1e10)throw Error('상관관계 수치 오류');seen.add(p.date);if(p.recoveredAt!==undefined&&(typeof p.recoveredAt!=='string'||!Number.isFinite(Date.parse(p.recoveredAt))||new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date(p.recoveredAt))!==p.date))throw Error('상관관계 보충 시각 오류');const ohlc=validOHLC(p.ohlc,p.kospi);return {...(ohlc?{ohlc,...(typeof p.ohlcSource==='string'?{ohlcSource:p.ohlcSource.slice(0,150)}:{}),...(typeof p.ohlcAsOf==='string'&&Number.isFinite(Date.parse(p.ohlcAsOf))?{ohlcAsOf:p.ohlcAsOf}:{})}:{}),date:p.date,kospi:p.kospi,changePct:p.changePct,individual:p.individual,...(p.recoveredAt?{recoveredAt:p.recoveredAt}:{}),...(['NAVER','LS_HISTORY'].includes(p.source)?{source:p.source as 'NAVER'|'LS_HISTORY'}:{})};}).sort((a,b)=>a.date.localeCompare(b.date));
}
export function correlationStats(points:ClosePoint[]){
 const n=points.length;if(n<2)return null;const mx=points.reduce((s,p)=>s+p.changePct,0)/n,my=points.reduce((s,p)=>s+p.individual/10000,0)/n;let xx=0,yy=0,xy=0;for(const p of points){const x=p.changePct-mx,y=p.individual/10000-my;xx+=x*x;yy+=y*y;xy+=x*y;}return xx>0&&yy>0?{r:xy/Math.sqrt(xx*yy),slope:xy/xx,intercept:my-xy/xx*mx}:null;
}
export function residualExtremes(points:ClosePoint[],stats=correlationStats(points)){
 if(!stats)return [];
 const residuals=points.map(p=>({point:p,residual:p.individual/10000-(stats.intercept+stats.slope*p.changePct)}));
 const pick=(quadrant:1|3)=>residuals.filter(({point:p,residual})=>Math.abs(residual)>1e-9&&(quadrant===1?p.changePct>0&&p.individual>0:p.changePct<0&&p.individual<0)).sort((a,b)=>Math.abs(b.residual)-Math.abs(a.residual)||a.point.date.localeCompare(b.point.date))[0];
 return ([1,3] as const).flatMap(quadrant=>{const p=pick(quadrant);return p?[{...p,quadrant,side:p.residual>0?'above' as const:'below' as const}]:[];});
}
export function residualRadii(points:ClosePoint[],stats=correlationStats(points)){
 const distance=(p:ClosePoint)=>stats&&((p.changePct>0&&p.individual>0)||(p.changePct<0&&p.individual<0))?Math.abs(p.individual/10000-(stats.intercept+stats.slope*p.changePct)):0;
 const max=Math.max(0,...points.map(distance));
 // Bubble area, rather than radius, scales with the regression distance.
 return new Map(points.map(p=>[p.date,max>1e-9?Math.sqrt(16+128*Math.min(1,distance(p)/max)):4]));
}
const signed=(n:number,d=2)=>(n>0?'+':'')+n.toLocaleString('ko-KR',{maximumFractionDigits:d});
const short=(date:string)=>date.slice(5).replace('-','/');
export function CorrelationCharts({points:history}:{points:ClosePoint[]}){
 const [period,setPeriod]=useState('1Y'),[layout,setLayout]=useState({width:760,height:520}),host=useRef<SVGSVGElement|null>(null),priceHost=useRef<SVGSVGElement|null>(null);
 useEffect(()=>{if(!host.current)return;const resize=()=>{const box=host.current?.getBoundingClientRect();if(box&&box.width>0&&box.height>0)setLayout(v=>v.width===box.width&&v.height===box.height?v:{width:box.width,height:box.height});};resize();const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(resize):null;observer?.observe(host.current);window.addEventListener('resize',resize);return()=>{observer?.disconnect();window.removeEventListener('resize',resize);};},[history.length]);
 const [windowRange,setWindowRange]=useState({start:0,end:100});
 useEffect(()=>setWindowRange({start:0,end:100}),[period]);
 useEffect(()=>{const root=host.current?.parentElement;if(!root)return;let dragging=false,lastX=0,startX=0;const svg=(event:Event)=>(event.target as Element)?.closest?.('.correlation-svg');
 const wheel=(event:WheelEvent)=>{if(!svg(event))return;event.preventDefault();setWindowRange(v=>navigateRange(v.start,v.end,event.deltaY<0?'in':'out'));};
 const down=(event:PointerEvent)=>{const target=svg(event) as SVGSVGElement|null;if(!target)return;dragging=true;lastX=event.clientX;startX=event.clientX;};
 const move=(event:PointerEvent)=>{if(!dragging)return;const target=svg(event);if(!target)return;if(Math.abs(event.clientX-startX)<4)return;(target as SVGSVGElement).setPointerCapture?.(event.pointerId);const distance=event.clientX-lastX;lastX=event.clientX;setWindowRange(v=>{const span=v.end-v.start,left=Math.max(0,Math.min(100-span,v.start-distance/Math.max(1,target.getBoundingClientRect().width)*span));return {start:left,end:left+span};});};
 const up=()=>{dragging=false;};root.addEventListener('wheel',wheel,{passive:false});root.addEventListener('pointerdown',down);root.addEventListener('pointermove',move);root.addEventListener('pointerup',up);root.addEventListener('pointercancel',up);return()=>{root.removeEventListener('wheel',wheel);root.removeEventListener('pointerdown',down);root.removeEventListener('pointermove',move);root.removeEventListener('pointerup',up);root.removeEventListener('pointercancel',up);};},[history.length]);
 const scope=history.slice(periodStartIndex(history,period));
 const points=scope.slice(Math.floor(windowRange.start/100*Math.max(0,scope.length-1)),Math.ceil(windowRange.end/100*Math.max(0,scope.length-1))+1);
 const [picked,setPicked]=useState<string|null>(null);const selected=points.find(p=>p.date===picked)||points.at(-1);if(!selected)return <DataState kind="empty">아직 장 마감 데이터가 없습니다. 장 마감 후 확인한 코스피 지수와 개인 수급이 함께 있는 날짜부터 점이 쌓입니다.</DataState>;
 const stats=correlationStats(points),W=layout.width,H=layout.height,L=62,R=22,T=24,B=48,pw=W-L-R,ph=H-T-B;
 const xr=Math.max(1,...points.map(p=>Math.abs(p.changePct)))*1.15,yr=Math.max(.1,...points.map(p=>Math.abs(p.individual/10000)))*1.15;
 const sx=(v:number)=>L+(v+xr)/(2*xr)*pw,sy=(v:number)=>T+(yr-v)/(2*yr)*ph;
 const showLine=period!=='1M',extremes=residualExtremes(points,stats),pointRadii=residualRadii(points,stats);
 const candleCount=points.filter(p=>p.ohlc).length;
 const min=Math.min(...points.map(p=>showLine?p.kospi:(p.ohlc?.low??p.kospi))),max=Math.max(...points.map(p=>showLine?p.kospi:(p.ohlc?.high??p.kospi))),pad=Math.max((max-min)*.12,max*.005),low=min-pad,high=max+pad;
 const tx=(i:number)=>L+(i+.5)/points.length*pw,ty=(v:number)=>T+(high-v)/(high-low)*ph;
 const candleWidth=Math.max(1,Math.min(22,pw/points.length*.6));
 const selectedIndex=points.indexOf(selected);const color=(p:ClosePoint)=>p.changePct>0&&p.individual>0?'#e7863a':p.changePct<0&&p.individual<0?'#e8b518':'#899db7';
 const choose=(p:ClosePoint,reveal=false)=>{setPicked(p.date);if(reveal)priceHost.current?.scrollIntoView?.({behavior:'smooth',block:'nearest'});};
 return <><DataQuality rows={history} field="individual" source="LS증권·네이버 금융 마감 관측" scope="산점도는 표시 구간의 동일 거래일 표본"/><ChartControls onCommand={command=>{if(command==='reset'){setPeriod('ALL');setWindowRange({start:0,end:100});}else setWindowRange(v=>navigateRange(v.start,v.end,command));}}/><div style={{display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:10,margin:'4px 12px 6px'}}><SignalPeriods value={period} onChange={value=>{setPeriod(value);setPicked(null);}}/></div><div className="correlation-meta" style={{margin:'0 12px 8px',fontSize:11,color:'#748077'}}><span>최근 {points.length}거래일 · 코스피 개인 수급</span><strong>{stats?'상관계수 r = '+stats.r.toFixed(2):'상관계수: 표본 부족'}</strong></div><p className="correlation-help">점을 누르면 아래 코스피 차트에서 같은 날짜를 보여줍니다.</p>
 <svg ref={host} style={signalChartStyle} viewBox={`0 0 ${W} ${H}`} className="correlation-svg" role="group" aria-label="개인 순매수와 코스피 일간 등락률 산점도">
 <defs><clipPath id="correlation-plot"><rect x={L} y={T} width={pw} height={ph}/></clipPath></defs>
 {[0,1,2,3,4].map(i=>{const x=-xr+i*xr/2,y=-yr+i*yr/2;return <g key={i}><line x1={sx(x)} x2={sx(x)} y1={T} y2={H-B} stroke="#e6ebef"/><line x1={L} x2={W-R} y1={sy(y)} y2={sy(y)} stroke="#e6ebef"/><text x={sx(x)} y={H-B+19} textAnchor="middle">{fmtPct(x).replace('%','')}</text><text x={L-8} y={sy(y)+4} textAnchor="end">{signed(y,2)}</text></g>;})}
 <line x1={sx(0)} x2={sx(0)} y1={T} y2={H-B} stroke="#919da9"/><line x1={L} x2={W-R} y1={sy(0)} y2={sy(0)} stroke="#919da9"/>
 <text x={L} y={14}>개인 순매수 (조원)</text><text x={W-R} y={H-7} textAnchor="end">코스피 일간 등락률 (%)</text>
 {stats&&<line clipPath="url(#correlation-plot)" x1={sx(-xr)} x2={sx(xr)} y1={sy(stats.intercept-stats.slope*xr)} y2={sy(stats.intercept+stats.slope*xr)} stroke="#3977e8" strokeWidth="2" strokeDasharray="3 4"/>}
 {points.map(p=><g key={p.date} role="button" tabIndex={0} aria-label={`${p.date} 코스피 ${fmtPct(p.changePct)}, 개인 ${signed(p.individual,0)}억원`} aria-pressed={p.date===selected.date} onClick={()=>choose(p,true)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(p,true);}}}><title>{p.date} · {fmtChange(p.changePct)} · {signed(p.individual,0)}억원</title><circle cx={sx(p.changePct)} cy={sy(p.individual/10000)} r={Math.max(12,(pointRadii.get(p.date)||4)+3)} fill="transparent"/><circle cx={sx(p.changePct)} cy={sy(p.individual/10000)} r={pointRadii.get(p.date)||4} data-residual-radius={pointRadii.get(p.date)||4} fill={color(p)} stroke={p.date===selected.date?'#172f46':'#62798e'} strokeWidth={p.date===selected.date?2:1}/></g>)}
 {extremes.map(({point:p,side,residual,quadrant})=><text key={p.date} data-residual-side={side} data-quadrant={quadrant} data-date={p.date} x={Math.max(L+22,Math.min(W-R-22,sx(p.changePct)))} y={Math.max(T+12,Math.min(H-B-5,sy(p.individual/10000)+(side==='above'?-(pointRadii.get(p.date)||4)-7:(pointRadii.get(p.date)||4)+13)))} textAnchor="middle" style={{fontSize:10,fill:'#62798e',paintOrder:'stroke',stroke:'#fff',strokeWidth:3,pointerEvents:'none'}}><title>{p.date} · {quadrant}사분면 · 회귀선 {side==='above'?'위':'아래'} 최대 이탈 · {signed(residual,2)}조원</title>{short(p.date)}</text>)}
 {!extremes.some(p=>p.point.date===selected.date)&&<text x={Math.max(L+22,Math.min(W-R-22,sx(selected.changePct)))} y={Math.max(T+12,sy(selected.individual/10000)-(pointRadii.get(selected.date)||4)-8)} textAnchor="middle" className="correlation-selected-label">{short(selected.date)}</text>}
 </svg>
 <div className="correlation-selection" role="status"><strong>{selected.date}</strong><span>코스피 {selected.kospi.toLocaleString('ko-KR',{maximumFractionDigits:2})} <b className={selected.changePct>=0?'flow-positive':'flow-negative'}><ChangePct value={selected.changePct}/></b></span><span>개인 {signed(selected.individual,0)}억원</span><span>출처: {selected.source==='NAVER'?'네이버 금융':selected.source==='LS_HISTORY'?'LS증권 · 과거 조회':'LS증권'}</span>{selected.ohlc&&<span className="correlation-ohlc">시가 {selected.ohlc.open.toLocaleString('ko-KR')} · 고가 {selected.ohlc.high.toLocaleString('ko-KR')} · 저가 {selected.ohlc.low.toLocaleString('ko-KR')} · 종가 {selected.ohlc.close.toLocaleString('ko-KR')}</span>}{selected.ohlcSource&&<span>일봉 출처: {selected.ohlcSource}</span>}{!selected.ohlc&&<span>시가·고가·저가 미확보 · 종가만 표시</span>}{selected.recoveredAt&&<span>마감 후 보충 · {new Date(selected.recoveredAt).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit'})} 조회</span>}</div>
 <svg ref={priceHost} style={signalChartStyle} viewBox={`0 0 ${W} ${H}`} className="correlation-svg kospi-history" role="group" aria-label={showLine?"선택 날짜가 표시된 코스피 종가 선차트":"선택 날짜가 표시된 코스피 일봉·종가 차트"}>
 <text x={L} y={14}>{showLine?"코스피 종가":"코스피 일봉 · 종가"}</text>
 {showLine&&<path className="kospi-close-line" d={points.map((p,i)=>(i?'L':'M')+tx(i)+','+ty(p.kospi)).join(' ')} fill="none" stroke="#26876d" strokeWidth="2" strokeLinejoin="round"/>}
 {[0,1,2,3,4].map(i=>{const v=low+(high-low)*i/4;return <g key={i}><line x1={L} x2={W-R} y1={ty(v)} y2={ty(v)} stroke="#e6ebef"/><text x={L-8} y={ty(v)+4} textAnchor="end">{Math.round(v).toLocaleString('ko-KR')}</text></g>;})}
 <line x1={tx(selectedIndex)} x2={tx(selectedIndex)} y1={T} y2={H-B} stroke="#26876d" strokeDasharray="4 4"/>
 {points.map((p,i)=>{const c=p.ohlc,active=p.date===selected.date,tone=c?(c.close>c.open?'#eb4052':c.close<c.open?'#326fe4':'#64748b'):'#8998a6';return <g key={p.date} data-date={p.date} data-candle={!showLine&&c?'true':'false'} role="button" tabIndex={0} aria-label={`${p.date} 코스피 종가 ${p.kospi}${c?`, 시가 ${c.open}, 고가 ${c.high}, 저가 ${c.low}`:', OHLC 미확보'}`} aria-pressed={active} onClick={()=>choose(p)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(p);}}}>
 <title>{p.date} · 종가 {p.kospi}{c?` · 시가 ${c.open} · 고가 ${c.high} · 저가 ${c.low}`:' · 종가만 확보'}</title>
 {active&&<rect x={tx(i)-candleWidth/2-4} y={T} width={candleWidth+8} height={ph} fill="#26876d" opacity="0.09"/>}
 {!showLine&&c?<><line className="candle-wick" x1={tx(i)} x2={tx(i)} y1={ty(c.high)} y2={ty(c.low)} stroke={tone} strokeWidth={active?2.5:1.5}/><rect className="candle-body" x={tx(i)-candleWidth/2} y={Math.min(ty(c.open),ty(c.close))} width={candleWidth} height={Math.max(1.5,Math.abs(ty(c.open)-ty(c.close)))} fill={tone} stroke="none"/></>:<circle data-date={p.date} cx={tx(i)} cy={ty(p.kospi)} r={active?6:showLine?1.8:3} fill={showLine?'#26876d':tone} stroke="none"/>}
 <rect x={tx(i)-Math.max(12,candleWidth/2)} y={T} width={Math.max(24,candleWidth)} height={ph} fill="transparent"/>
 </g>;})}
 {[0,Math.floor((points.length-1)/2),points.length-1].filter((v,i,a)=>a.indexOf(v)===i).map(i=><text key={i} x={tx(i)} y={H-B+20} textAnchor="middle">{short(points[i].date)}</text>)}
 </svg><p className="correlation-help">{showLine?'3개월 이상은 표시 구간의 코스피 종가를 선으로 연결합니다.':`일봉 ${candleCount}일 · 종가만 ${points.length-candleCount}일. 빨강은 시가 대비 상승, 파랑은 하락, 회색은 보합입니다. OHLC가 없는 날은 종가 점으로 표시합니다.`} 1·3사분면은 회귀선에서 멀수록 점이 커지며, 최대 이탈일의 날짜를 각각 표시합니다.</p><div className="correlation-legend"><span><i style={{background:'#e7863a'}}/>상승 · 개인 순매수</span><span><i style={{background:'#e8b518'}}/>하락 · 개인 순매도</span><span><i style={{background:'#899db7'}}/>그 외</span></div><InfoDisclosure title="설명·계산 기준"><p className="footnote">KRX 정규장 마감 기록과 검증된 과거 일봉을 표시합니다. 점 하나는 한 거래일이며 개인 수급은 코스피 현물 기준입니다. 점선은 선형 추세선입니다. 상관관계는 인과관계를 뜻하지 않습니다.</p></InfoDisclosure></>;
}
export default function Correlation(){
 const [open,setOpen]=useState(false),[points,setPoints]=useState<ClosePoint[]>([]),[status,setStatus]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{if(!open)return;const abort=new AbortController();const load=async()=>{setStatus('장 마감 기록을 불러오는 중…');try{const response=await fetch(API_URL+'/api/correlation',{credentials:'omit',signal:AbortSignal.any([abort.signal,AbortSignal.timeout(12000)]),redirect:'error'});if(!response.ok)throw Error();const text=await response.text();if(text.length>150000)throw Error();const raw=JSON.parse(text);const data=validateClosePoints(raw.points);if(!abort.signal.aborted){setPoints(data);setStatus('');}}catch{if(!abort.signal.aborted)setStatus('장 마감 기록을 불러오지 못했습니다.');}};load();const timer=setInterval(load,300000);return()=>{abort.abort();clearInterval(timer);};},[open,retry]);
 return <SignalPanel className="correlation-panel" headerClassName="correlation-toggle" title="개인 수급과 코스피 등락률 상관관계" id="individual-correlation" open={open} onToggle={()=>setOpen(v=>!v)}>{status&&<p role="status" className="muted">{status}{status.includes('못했습니다')&&<button className="text-link" onClick={()=>setRetry(v=>v+1)}>다시 시도</button>}</p>}{(!status||points.length>0)&&<CorrelationCharts points={points}/>}</SignalPanel>;
}
