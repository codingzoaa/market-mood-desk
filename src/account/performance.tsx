import DataState from '../data-state';
import React,{useState} from 'react';
import {performanceDays,performanceMonths} from './performance.mjs';
const money=(n:number)=>Math.round(n).toLocaleString('ko-KR')+'원';
export default function AccountPerformance({history=[],state=null}:{history?:any[];state?:any}){
 const [view,setView]=useState<'daily'|'cumulative'|'monthly'>('daily'),[selected,setSelected]=useState('');
 const daily=performanceDays(history,state),rows:any[]=view==='monthly'?performanceMonths(history,state):daily,cumulative=view==='cumulative',title=view==='monthly'?'월별 손익':cumulative?'누적손익':'일별 손익';
 const point=rows.find(r=>r.date===selected)||rows.at(-1);
 function chart(){const key=cumulative?'cumulativeKRW':'realizedKRW',values=rows.map(r=>r[key]),lo=Math.min(0,...values),hi=Math.max(0,...values),span=hi-lo||1,pad=Math.max(1,span*.12),min=lo-pad,max=hi+pad;
 const y=(v:number)=>30+(max-v)/(max-min)*160,x=(i:number)=>64+(rows.length===1?250:i/(rows.length-1)*500),zero=y(0),barWidth=Math.min(34,400/Math.max(rows.length,1));
 return <div className="account-performance-chart">{rows.length?<svg viewBox="0 0 600 235" role="img" aria-label={title+' 그래프'}>
 {[min,(min+max)/2,max].map((v,i)=><g key={i}><line x1="60" x2="570" y1={y(v)} y2={y(v)} className="account-chart-grid"/><text x="52" y={y(v)+4} textAnchor="end">{Math.round(v).toLocaleString('ko-KR')}</text></g>)}<line x1="60" x2="570" y1={zero} y2={zero} className="account-chart-zero"/>
 {cumulative&&rows.length>1&&<path d={rows.map((r,i)=>(i?'L':'M')+x(i)+','+y(r[key])).join(' ')} fill="none" stroke="#25765b" strokeWidth="2.4"/>}
 {rows.map((r,i)=><g key={r.date} role="button" tabIndex={0} aria-label={r.date+' '+(view==='monthly'?'월별 ':cumulative?'누적 ':'실현 ')+money(r[key])} onClick={()=>setSelected(r.date)} onFocus={()=>setSelected(r.date)} onMouseEnter={()=>setSelected(r.date)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(r.date);}}}>
 <rect x={x(i)-Math.max(8,barWidth)/2} y="25" width={Math.max(16,barWidth)} height="170" fill="transparent"/>{cumulative?<circle cx={x(i)} cy={y(r[key])} r={point?.date===r.date?5:rows.length===1?4:2.8} fill={r[key]<0?'#3977dd':'#25765b'}/>:<rect x={x(i)-barWidth/2} y={Math.min(zero,y(r[key]))} width={barWidth} height={Math.max(2,Math.abs(zero-y(r[key])))} rx="2" fill={r[key]<0?'#3977dd':'#e96a56'} opacity={point?.date===r.date?1:.7}/>}
 <title>{r.date} · {money(r[key])}</title></g>)}<text x="64" y="223">{rows[0].date}</text>{rows.length>1&&<text x="564" y="223" textAnchor="end">{rows.at(-1)?.date}</text>}
 </svg>:<div className="empty-state account-chart-empty"><DataState kind="empty">기록된 손익이 없습니다.</DataState><small>자동조회로 수집한 손익부터 표시됩니다.</small></div>}</div>;
 }
 return <section className="account-performance guard-performance">
 <div className="guard-performance-tabs" role="group" aria-label="손익 보기">{([['daily','일별 손익'],['cumulative','누적손익'],['monthly','월별 손익']] as const).map(([key,label])=><button type="button" key={key} aria-pressed={view===key} onClick={()=>{setView(key);setSelected('');}}>{label}</button>)}</div>
 <div className="guard-performance-value"><span>{point?.date||title}</span><strong className={point&&(cumulative?point.cumulativeKRW:point.realizedKRW)<0?'negative':'positive'}>{point?money(cumulative?point.cumulativeKRW:point.realizedKRW):'—'}</strong></div>
 {chart()}
 <p className="footnote">기록된 날짜의 실현손익 기준 · 최대 90일{view==='monthly'?' · 월별 합계는 수집된 날짜만 포함합니다.':cumulative?' · 누적손익은 표시된 기록의 합계입니다.':' · 장중 손익은 잠정치입니다.'}</p>
 </section>;
}
