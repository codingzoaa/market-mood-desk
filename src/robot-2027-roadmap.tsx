import InfoDisclosure from './info-disclosure';
import roadmap from './data/robot-2027-roadmap.json';
type RoadmapEvent={id:string;name:string;when:string;status:string;detail:string;check:string;sources:string[]};
const eventId=(id:string)=>'robot-event-'+id;
export function RobotKeyDates(){
 const events=roadmap.quarters.flatMap(q=>q.events).filter(e=>e.priority);
 const reveal=(id:string)=>{const target=document.getElementById(eventId(id));target?.scrollIntoView?.({behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});target?.focus({preventScroll:true});};
 return <section className="panel robot-section robot-key-dates" aria-label="핵심 일정 5선"><h3>먼저 볼 핵심 일정</h3><p className="robot-note">제품 공개 · AI 플랫폼 · 기술 검증 · 양산 · 외부 인도를 중심으로 추렸습니다. 항목을 누르면 아래 상세 내용으로 이동합니다.</p><div className="robot-key-grid">{events.map(e=><button type="button" key={e.id} onClick={()=>reveal(e.id)} aria-controls={eventId(e.id)}><strong>{e.when}</strong><span>{e.name}</span><small>{e.status}</small></button>)}</div></section>;
}
function EventCard({event:e}:{event:RoadmapEvent}){return <article id={eventId(e.id)} tabIndex={-1} className="panel robot-roadmap"><div className="robot-card-top"><h4>{e.name}</h4><span className="robot-status">{e.status}</span></div><strong className="robot-date">{e.when}</strong><p>{e.detail}</p><p className="robot-check"><b>확인할 내용</b>{e.check}</p><div className="robot-links">{e.sources.length?e.sources.map(id=>{const s=roadmap.sources.find(s=>s.id===id)!;return <a key={id} href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a>;}):<span className="robot-note">사용자 제공 관찰 항목 · 공식 발표 확인 필요</span>}</div></article>;}
export default function Robot2027Roadmap(){
 return <section className="robot-year-roadmap" aria-label="2027 로봇 섹터 이벤트 로드맵"><header className="panel robot-section"><span className="eyebrow">2027 · ROBOTICS ROADMAP</span><h3>{roadmap.title}</h3><p>{roadmap.summary}</p><InfoDisclosure title="설명·계산 기준"><p className="robot-note">정리 기준일 {roadmap.asOf} · 기업별 공개·양산 계획을 분기별 일정에 통합했습니다. 공식 자료가 연결돼 있어도 예상 날짜나 모든 세부 내용이 확정된 것은 아닙니다.</p></InfoDisclosure></header>{roadmap.quarters.map(q=><section className="robot-quarter" key={q.id}><h3><span>{q.id}</span> {q.title}</h3><div className="robot-roadmaps">{q.events.map(e=><EventCard event={e} key={e.id}/>)}</div></section>)}<section className="robot-quarter robot-outlook" aria-label="2028년 이후 계획"><h3>2028년 이후 계획</h3><EventCard event={roadmap.outlook}/></section></section>;
}
