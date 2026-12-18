import {useEffect,useRef} from 'react';
import {House,TrendingUp,Star,Menu} from 'lucide-react';
import {sectorFromPath} from '../shared/sector-analysis.mjs';
export type WorkspaceView='lab'|'radar'|'explorer'|'leaders'|'overview'|'sectors'|'stocks'|'calendar'|'stockmap'|'signals'|'drawdown'|'strategy'|'account'|'data'|'briefing'|'events'|'watchlist'|'flows'|'data-status';
type Item={path:string;label:string;view:WorkspaceView;target?:string;overlay?:'flows';broker?:string};
type Group={key:string;label:string;items:Item[]};
export const workspaceGroups:Group[]=[
 {key:'market',label:'시장',items:[{path:'overview',label:'오늘의 시장',view:'overview'},{path:'briefing',label:'시장 브리핑',view:'briefing'},{path:'flows',label:'투자자 수급',view:'flows'},{path:'events',label:'통합 일정',view:'events'}]},
 {key:'sector',label:'섹터',items:[{path:'sectors',label:'주도 섹터',view:'sectors'},{path:'sectors/rotation',label:'섹터 순환매',view:'sectors',target:'.rotation-panel'},{path:'calendar',label:'강세 섹터 캘린더',view:'calendar'},{path:'stockmap',label:'종목 섹터맵',view:'stockmap'},{path:'explorer',label:'통합 종목 탐색기',view:'explorer'},{path:'radar',label:'뉴스 레이더',view:'radar'}]},
 {key:'stock',label:'종목',items:[{path:'stocks',label:'거래대금',view:'stocks'},{path:'leaders',label:'주도주 분석',view:'leaders'},{path:'watchlist',label:'관심종목',view:'watchlist'},{path:'stocks/vwma',label:'거가중 추세 검색기',view:'stocks',target:'.vwma-scanner'},{path:'drawdown',label:'종목 낙폭 분석',view:'drawdown'}]},
 {key:'strategy',label:'전략',items:[{path:'signals',label:'시장 신호',view:'signals'},{path:'lab',label:'전략 백테스트',view:'lab'},{path:'strategy',label:'전략 검증',view:'strategy'},{path:'strategy/performance',label:'RSI·연기금 성과',view:'strategy'}]},
 {key:'account',label:'계좌',items:[{path:'account',label:'계좌 분석',view:'account'},{path:'account/lossguard',label:'손실 감지기',view:'account',broker:'LS증권 손실감지기'},{path:'account/toss',label:'토스증권 조회',view:'account',broker:'토스증권 계좌 조회'}]},
];
export function workspaceRoute(path:string){
 const raw=path.replace(/^#/,'');
 const aliases:Record<string,string>={turnover:'stocks',rotation:'sectors/rotation',backtest:'strategy',risk:'account/lossguard'};
 const key=aliases[raw]||raw;
 for(const group of workspaceGroups){const item=group.items.find(i=>i.path===key);if(item)return {...item,group:group.key};}
 const sector=sectorFromPath(key);
 if(sector)return {path:'sectors/detail/'+encodeURIComponent(sector),label:sector+' · 섹터 상세',view:'sectors' as WorkspaceView,group:'sector'};
 if(key.startsWith('stockmap/'))return {...workspaceGroups[1].items[3],group:'sector'};
 if(key==='heatmap')return {path:key,label:'업종 히트맵',view:'overview' as WorkspaceView,group:'market',overlay:'heatmap' as const};
 if(key==='data-status')return {path:key,label:'데이터 상태',view:'data-status' as WorkspaceView,group:null};
 if(key==='data')return {path:key,label:'데이터 관리',view:'data' as WorkspaceView,group:null};
 return {...workspaceGroups[0].items[0],group:'market'};
}
export default function WorkspaceNavigation({path,onNavigate,layout='mobile'}:{path:string;onNavigate:(path:string)=>void;layout?:'mobile'|'desktop'}){
 const current=workspaceRoute(path);
 const mobileSubnav=useRef<HTMLElement|null>(null);
 useEffect(()=>{if(layout!=='mobile')return;const nav=mobileSubnav.current,active=nav?.querySelector<HTMLElement>('[aria-current="page"]');if(nav&&active){const bounds=nav.getBoundingClientRect(),item=active.getBoundingClientRect();if(item.left<bounds.left)nav.scrollLeft+=item.left-bounds.left-8;else if(item.right>bounds.right)nav.scrollLeft+=item.right-bounds.right+8;}},[layout,current.path]);
 const subnav=(selected:Group)=><nav ref={layout==='mobile'?mobileSubnav:undefined} id={'workspace-subnav-'+selected.key} className="workspace-subnav" aria-label={selected.label+' 세부 메뉴'}>{selected.items.filter(item=>item.path!=='briefing').map(item=><a key={item.path} href={'#'+item.path} className={(current.path===item.path||(item.path==='sectors'&&current.path.startsWith('sectors/detail/')))?'active':''} aria-current={(current.path===item.path||(item.path==='sectors'&&current.path.startsWith('sectors/detail/')))?'page':undefined} onClick={e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();onNavigate(item.path);}}>{item.label}</a>)}</nav>;
 const groupLink=(g:Group)=><a href={'#'+g.items[0].path} aria-label={g.label} className={'workspace-group-link'+(g.key===current.group?' active':'')} aria-current={g.key===current.group?'true':undefined} aria-expanded={layout==='desktop'?g.key===current.group:undefined} aria-controls={layout==='desktop'&&g.key===current.group?'workspace-subnav-'+g.key:undefined} onClick={e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();onNavigate(g.items[0].path);}}>{g.label}</a>;
 const mobileKey=current.view==='overview'||current.view==='briefing'?'market':current.view==='watchlist'?'watch':current.group==='sector'||['stocks','leaders'].includes(current.view)&&current.path!=='stocks/vwma'?'leaders':'more';
 if(layout==='mobile'){
  const tabs=[{key:'market',label:'시장',path:'overview',Icon:House},{key:'leaders',label:'주도주',path:'sectors',Icon:TrendingUp},{key:'watch',label:'관심종목',path:'watchlist',Icon:Star},{key:'more',label:'더보기',path:'flows',Icon:Menu}];
  const leaderItems=[...workspaceGroups[1].items,...workspaceGroups[2].items.filter(i=>['stocks','leaders'].includes(i.path))];
  const moreItems=[...workspaceGroups[0].items.filter(i=>['flows','events'].includes(i.path)),...workspaceGroups[2].items.filter(i=>['stocks/vwma','drawdown'].includes(i.path)),...workspaceGroups[3].items,...workspaceGroups[4].items,{path:'data-status',label:'데이터 상태',view:'data-status' as const},{path:'data',label:'데이터 관리',view:'data' as const}];
  return <div className="workspace-navigation mobile-navigation mn32-mobile-nav">
   {mobileKey==='leaders'&&subnav({key:'leaders-mobile',label:'섹터·주도주',items:leaderItems})}
   {mobileKey==='more'&&subnav({key:'more-mobile',label:'더보기',items:moreItems})}
   <nav className="mn32-bottom-nav" aria-label="모바일 주요 메뉴">{tabs.map(({key,label,path,Icon})=><a key={key} href={'#'+path} aria-current={mobileKey===key?'true':undefined} className={mobileKey===key?'active':''} onClick={e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();onNavigate(path);}}><Icon size={21} aria-hidden="true"/><span>{label}</span></a>)}</nav>
  </div>;
 }
 return <div className={`workspace-navigation ${layout}-navigation`}>
  <div className="mn4-nav-brand">MARKETNOTE <b>4.0</b></div>
  <nav className="workspace-nav workspace-groups" aria-label="주요 메뉴">{workspaceGroups.map(g=><div key={g.key} className={'desktop-menu-group'+(g.key===current.group?' is-current':'')}>{groupLink(g)}{g.key===current.group&&subnav(g)}</div>)}</nav>
  <nav className="mn4-utility-nav" aria-label="데이터 관리 메뉴">{[{path:'data-status',label:'데이터 상태'},{path:'data',label:'데이터 관리'}].map(item=><a key={item.path} href={'#'+item.path} aria-current={current.path===item.path?'page':undefined} onClick={e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();onNavigate(item.path);}}>{item.label}</a>)}</nav>
 </div>;
}
