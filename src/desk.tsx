import {HomeLayout} from './home-layout';
import StrategyLab from './strategy4';
import Explorer from './explorer';
import MarketTemperature from './market-temperature';
import DayOverDay from './day-over-day';
import SectorDetail from './sector-detail';
import {sectorHref,sectorFromPath} from '../shared/sector-analysis.mjs';
import ChangePct from './change-pct';
import DataState from './data-state';
import SectorRotationPanel from './sector-rotation-panel';
import {getSector} from '../shared/sector-classification.mjs';
import DemoDataBadge from './demo-data-badge';
import DataDisclosure from './data-disclosure';
import {ObservationContext} from './observation-time';
import {fmtMarketTime,marketStateAt} from '../shared/market-time.mjs';
import {fmtPct as pct} from '../shared/format.mjs';
import DailyInvestorPanel from './investor-daily';
import {Radar,StockTabs} from './news4';
import SectorNewsCards from './sector-news-cards';
import WorkspaceTools from './v2-tools';
import {MarketHero,OverviewStocks,SectorWorkspace,WatchlistWorkspace,EventsWorkspace} from './v2-workspaces';
import FlowChart from './flow-chart';
import MarketBriefing from './market-briefing';
import USMarketOverview from './us-market-overview';
import {workspaceMode,zonedClock} from '../shared/workspace-mode.mjs';
import {krxDayStatus} from '../shared/krx-calendar.mjs';
import useWorkspaceLayout from './use-workspace-layout';
import WorkspaceNavigation,{workspaceRoute,type WorkspaceView} from './workspace-navigation';
import InfoDisclosure from './info-disclosure';
import AccountWorkspace from './account/workspace';
import OperationsPanel from './operations-panel';
import {marketSession} from '../shared/market-session.mjs';
import {useStockClassification} from './use-stock-classification';
import {classifyStocks} from './classification-sync.mjs';
import VwmaScanner from './vwma-scanner';
import DrawdownPanel from './drawdown-panel';
import PutKospiPanel from './put-kospi-panel';
import CloseCalendar from './close-calendar';
import LeadershipPanel from './leadership-panel';
import StockSectorMap from './stock-sector-map';
import {SectorEtfPanels} from './sector-etfs';
import Correlation from './correlation';
import MarketBreadthPanel from './market-breadth-panel';
import KospiPensionSignalPanel from './kospi-pension-signal-panel';
import FullscreenPanel from './fullscreen-panel';
import {MarketCards,HeatmapPanel,InvestorPanel} from './market-panels';
import {demoMarketDetails,type Board} from './market-details';
import Connection from './connection';
import { liveMarketDetails } from './live';
import { localApi as api } from './storage';
'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Layers3, Database, ArrowUpRight, ChevronLeft, ChevronRight, Search, Star, Upload, Download, X, ShieldCheck, LockKeyhole, RefreshCw, ArrowRight, Check, Clock3, WifiOff } from 'lucide-react';
import { dayKey, shiftDay, fourWeeks, gainers, turnoverLeaders, rankSectors, rotations, demoSnapshots, kodexEtfs, rankKodex, validateImport, parseCSV, type Snapshot, type Stock } from './market';
type View=WorkspaceView;
const views: {key:View;name:string;short?:string}[]=[{key:'briefing',name:'시장 브리핑'},{key:'flows',name:'투자자 수급'},{key:'events',name:'통합 일정'},{key:'watchlist',name:'관심종목'},{key:'overview',name:'오늘의 시장'},{key:'sectors',name:'주도 섹터'},{key:'leaders',name:'주도주 분석'},{key:'stocks',name:'거래대금'},{key:'calendar',name:'강세 섹터 캘린더',short:'섹터 캘린더'},{key:'stockmap',name:'종목 섹터맵',short:'섹터맵'},{key:'signals',name:'시장 신호'},{key:'drawdown',name:'종목 낙폭 분석',short:'낙폭 분석'},{key:'strategy',name:'전략 분석'},{key:'account',name:'계좌 분석'}];
const number=(v:number|null|undefined,d=0)=>v===undefined||v===null?'—':v.toLocaleString('ko-KR',{maximumFractionDigits:d});
const money=(v:number)=>number(v/1e8,1)+'억';

function DownloadFile(name:string,content:string,type='application/json'){const u=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
export default function Desk({initialSnapshots=[],initialView='overview',initialDemo=false}:{initialSnapshots?:Snapshot[];initialView?:View;initialDemo?:boolean}) {
 const classification=useStockClassification();
 const today=dayKey();const examples=useMemo(()=>demoSnapshots(today).map(s=>({...s,details:demoMarketDetails(s)})),[today]);
 const [snapshots,setSnapshots]=useState<Snapshot[]>(initialSnapshots),[demo,setDemo]=useState(initialDemo),[loading,setLoading]=useState(true),[view,setView]=useState<View>(initialView),[selected,setSelected]=useState(initialSnapshots.at(-1)?.date||examples.at(-1)?.date||today),[end,setEnd]=useState(today),[topN,setTopN]=useState(50),[market,setMarket]=useState('ALL'),[theme,setTheme]=useState('ALL'),[search,setSearch]=useState(''),[sort,setSort]=useState('turnover'),[watchOnly,setWatchOnly]=useState(false),[watchlist,setWatchlist]=useState<string[]>([]),[demoWatch,setDemoWatch]=useState<string[]>(['000660']),[toast,setToast]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[detail,setDetail]=useState<(Stock&{quoteDate?:string;quoteAsOf?:string})|null>(null),[preview,setPreview]=useState<Snapshot[]|null>(null),[overwrite,setOverwrite]=useState(false),[note,setNote]=useState(''),[connection,setConnection]=useState<any>(null),[feed,setFeed]=useState<any>(null),[clock,setClock]=useState(Date.now());
 const layout=useWorkspaceLayout();
 const [workspaceNow,setWorkspaceNow]=useState(Date.now());
 const [modeChoice,setModeChoice]=useState<'pre'|'live'|'after'|'us'|null>(null);
 const [showDomesticReview,setShowDomesticReview]=useState(false);
 useEffect(()=>{const tick=()=>setWorkspaceNow(Date.now());const timer=setInterval(tick,15000);window.addEventListener('focus',tick);document.addEventListener('visibilitychange',tick);return()=>{clearInterval(timer);window.removeEventListener('focus',tick);document.removeEventListener('visibilitychange',tick);};},[]);
 useEffect(()=>{setShowDomesticReview(false);},[selected]);
 const [marketDetail,setMarketDetail]=useState<{date:string;details:any;failed:boolean}|null>(null);
 useEffect(()=>{if(demo)return;const abort=new AbortController();liveMarketDetails(selected,abort.signal).then(details=>{if(!abort.signal.aborted)setMarketDetail({date:selected,details,failed:false});}).catch(()=>{if(!abort.signal.aborted)setMarketDetail(old=>old?.date===selected?{...old,failed:true}:{date:selected,details:null,failed:true});});return()=>abort.abort();},[demo,selected,clock]);

 const [expanded,setExpanded]=useState<'heatmap'|'flows'|null>(null),[stockMode,setStockMode]=useState<'all'|'strong'>('all');
 useEffect(()=>{if(expanded!=='heatmap'||demo)return;const abort=new AbortController();liveMarketDetails(selected,abort.signal).then(details=>{if(!abort.signal.aborted)setMarketDetail({date:selected,details,failed:false});}).catch(()=>{});return()=>abort.abort();},[expanded,demo,selected]);
 const [navPath,setNavPath]=useState<string>(initialView);
 const routeInfo=workspaceRoute(navPath);
 const [heatBoard,setHeatBoard]=useState<Board>('KOSPI');
 const file=useRef<HTMLInputElement>(null),toastTimer=useRef<ReturnType<typeof setTimeout>|null>(null),manualMode=useRef(false),activeImport=useRef(false),serverLatest=useRef(initialSnapshots.at(-1)?.date);
 const active=useMemo(()=>(demo?examples:snapshots).map(s=>({...s,stocks:classifyStocks(s.stocks,classification.registry)})),[demo,examples,snapshots,classification.registry]);const dates=active.map(s=>s.date).sort();const snap=active.find(s=>s.date===selected);const stocks=gainers(snap?.stocks||[],topN,market,snap?.etfs);const sectors=rankSectors(stocks);const stars=demo?demoWatch:watchlist;
 const panelSnap=snap&&marketDetail?.date===selected&&!demo?{...snap,...(marketDetail.details?{details:marketDetail.details}:{})}:snap;
 function notify(text:string){setToast(text);if(toastTimer.current)clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToast(''),4500);}
 async function reload(first=false){setLoading(true);setError('');try{const data=await api('/api/dashboard'+(end!==today?'?date='+encodeURIComponent(end):''));setSnapshots(data.snapshots);setWatchlist(data.watchlist);setFeed(data.feed);setClock(Date.now());const oldLatest=serverLatest.current,nextLatest=data.snapshots.map((s:Snapshot)=>s.date).sort().at(-1);if(!first&&nextLatest)setSelected(prev=>!oldLatest||prev===oldLatest?nextLatest:prev);serverLatest.current=nextLatest;if(first&&!manualMode.current){setDemo(initialDemo);setSelected(data.snapshots.map((s:Snapshot)=>s.date).sort().at(-1)||examples.at(-1)?.date||today);}}catch(e){setFeed((prev:any)=>({...prev,failed:true}));setError(e instanceof Error&& !/Failed to fetch|NetworkError|Load failed/i.test(e.message)?e.message:'시세 서버 연결이 지연되고 있습니다. 마지막 정상 기록을 확인하세요.');}finally{setLoading(false);}}
 useEffect(()=>{reload(true);api('/api/connection').then(setConnection).catch(()=>{});const change=()=>{manualMode.current=false;reload(true);};window.addEventListener('market-note-connection',change);const route=()=>applyRoute(location.hash.slice(1)||initialView);route();window.addEventListener('hashchange',route);return()=>{window.removeEventListener('hashchange',route);window.removeEventListener('market-note-connection',change);if(toastTimer.current)clearTimeout(toastTimer.current);};},[]);
 useEffect(()=>{if(demo)return;const refresh=()=>{if(document.visibilityState==='visible'&&!activeImport.current){setClock(Date.now());reload();api('/api/connection').then(setConnection).catch(()=>{});}};const timer=setInterval(refresh,300000);document.addEventListener('visibilitychange',refresh);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};},[demo,end]);
 useEffect(()=>{if(!demo&&end!==today)reload();},[end]);
 useEffect(()=>{setNote(snap?.note||'');},[selected,demo,snap?.note]);
 useEffect(()=>{setTheme('ALL');setSearch('');setDetail(null);},[selected,demo,classification.registry]);
 useEffect(()=>{if(!detail&&!preview)return;const handler=(e:KeyboardEvent)=>{if(e.key==='Escape'){setDetail(null);if(!activeImport.current)setPreview(null);}};const old=document.activeElement as HTMLElement|null;const dialog=document.querySelector<HTMLElement>('[role="dialog"]');dialog?.querySelector<HTMLElement>('button,input')?.focus();const trap=(e:KeyboardEvent)=>{if(e.key!=='Tab'||!dialog)return;const nodes=[...dialog.querySelectorAll<HTMLElement>('button:not(:disabled),a,input,select,textarea,[tabindex="0"]')];const first=nodes[0],last=nodes.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}};document.addEventListener('keydown',handler);document.addEventListener('keydown',trap);return()=>{document.removeEventListener('keydown',handler);document.removeEventListener('keydown',trap);old?.focus();};},[detail,preview]);
 function applyRoute(path:string){const next=workspaceRoute(path);setNavPath(path);setView(next.view);setExpanded('overlay' in next?next.overlay||null:null);}
 function navigate(path:string){applyRoute(path);location.hash=path;if(navPath===path)document.getElementById('main')?.scrollIntoView?.({block:'start'});}
 function go(key:View){navigate(key);}
 useEffect(()=>{document.getElementById('main')?.scrollIntoView?.({block:'start'});},[navPath]);
 function mode(isDemo:boolean){manualMode.current=true;setDemo(isDemo);const ds=(isDemo?examples:snapshots).map(s=>s.date).sort();setSelected(ds.at(-1)||today);setEnd(today);setTheme('ALL');setSearch('');setError('');}
 async function toggleStar(symbol:string){if(busy)return;const next=stars.includes(symbol)?stars.filter(s=>s!==symbol):[...stars,symbol];if(demo){setDemoWatch(next);notify('예시 공간의 관심종목을 변경했습니다.');return;}setBusy(true);try{await api('/api/watchlist',{symbols:next});setWatchlist(next);notify('관심종목을 저장했습니다.');}catch(e){notify((e as Error).message);}finally{setBusy(false);}}
 async function readFile(f:File){if(f.size>2e6){notify('파일은 2MB 이하로 업로드하세요.');return;}try{const content=await f.text();const list=f.name.toLowerCase().endsWith('.csv')?parseCSV(content,f.name):validateImport(JSON.parse(content));setPreview(list);setOverwrite(false);}catch(e){notify((e as Error).message);}finally{if(file.current)file.current.value='';}}
 async function saveImport(){if(!preview||busy)return;setBusy(true);activeImport.current=true;try{await api('/api/import',{schemaVersion:2,snapshots:preview,overwrite});const latest=preview.map(x=>x.date).sort().at(-1)!;const count=preview.length;manualMode.current=true;setPreview(null);await reload();setDemo(false);setSelected(latest);setEnd(today);setView('overview');location.hash='overview';notify(count+'개 날짜를 브라우저에 저장했습니다.');}catch(e){notify((e as Error).message);}finally{setBusy(false);activeImport.current=false;}}
 async function saveNote(){if(!snap||demo)return;setBusy(true);try{await api('/api/note',{date:selected,note});setSnapshots(prev=>prev.map(s=>s.date===selected?{...s,note}:s));notify('날짜별 메모를 저장했습니다.');}catch(e){notify((e as Error).message);}finally{setBusy(false);}}
 const turnoverPool=turnoverLeaders(snap?.stocks||[],topN,market,snap?.etfs);
 const filtered=(stockMode==='strong'?stocks:turnoverPool).filter(s=>(theme==='ALL'||s.themes.includes(theme))&&(!watchOnly||stars.includes(s.symbol))&&[s.name,s.symbol,...s.themes].join(' ').toLowerCase().includes(search.toLowerCase())).sort((a,b)=>sort==='change'?b.changePct-a.changePct:sort==='name'?a.name.localeCompare(b.name):b.turnoverKRW-a.turnoverKRW);
 const signalStamp=view==='signals'?snap?.details?.flows?.asOf:undefined;
 const headerAsOf=signalStamp||snap?.asOf;
 const asOf=headerAsOf?fmtMarketTime(headerAsOf):'';
 const lastDate=dates.at(-1);
 const isLatestSelection=selected===today||(end===today&&selected===lastDate);
 const autoMode=isLatestSelection?workspaceMode(workspaceNow):'after';
 const mode32=modeChoice||autoMode;
 const activeMarketDate=!demo&&isLatestSelection&&!['weekend','holiday'].includes(krxDayStatus(today))?today:selected;
 const koreanMinute=zonedClock(workspaceNow,'Asia/Seoul').minute;
 const embeddedSession=mode32==='pre'?'premarket':mode32==='live'?'intraday':'close';
 const showGlobalDate=!['data','data-status','calendar','stockmap','drawdown','account'].includes(view);
 const dateControl=<div className="header-date"><div className="date-control"><button className="icon-btn" aria-label="이전 저장일" disabled={!dates.some(d=>d<selected)} onClick={()=>setSelected(dates.filter(d=>d<selected).at(-1)!)}><ChevronLeft size={17}/></button><input type="date" aria-label="조회 기준일" value={selected} max={today} onChange={e=>{if(e.target.value){setSelected(e.target.value);if(e.target.value>end||e.target.value<shiftDay(end,-27))setEnd(e.target.value);}}}/><button className="icon-btn" aria-label="다음 저장일" disabled={!dates.some(d=>d>selected)} onClick={()=>setSelected(dates.find(d=>d>selected)!)}><ChevronRight size={17}/></button></div></div>;
 const Empty=({title='저장된 시세를 기다립니다.',description='평일 09:00–16:10에 5분마다 자동 수집합니다. 수집이 완료되면 자동으로 표시됩니다.'}:{title?:string;description?:string})=><div className="empty-state"><Database size={30}/><h3>{title}</h3><p>{description}</p></div>;
 function dayLeadersPanel(){return <section className="panel calendar-day-detail"><div className="section-title"><div><span className="eyebrow">SELECTED DAY</span><h2>{view==='overview'?'오늘의 주도주':selected.replaceAll('-','.')+'의 주도주'}</h2></div><span className="badge">{snap?stocks.length+'개 강세':'미등록'}</span></div>{snap?<><div className="day-sector-summary">{sectors.slice(0,3).map(s=><span key={s.name}>{s.name}<b><ChangePct value={s.changePct}/></b></span>)}</div><ol className="day-leaders">{stocks.slice(0,5).map(s=><li key={s.symbol}><button onClick={()=>setDetail(s)}><strong>{s.name}</strong><small>{s.themes.join(' · ')||s.market}</small></button><span className="positive"><ChangePct value={s.changePct}/></span><b>{money(s.turnoverKRW)}</b></li>)}</ol>{!stocks.length&&<DataState kind="empty">이 날짜에 +4% 조건에 맞는 종목이 없습니다.</DataState>}</>:<Empty/>}</section>;}
 function metricsRow(){return <MarketCards aside={layout==='desktop'?sectorPanel():undefined} snap={panelSnap} onHeatmap={board=>{setHeatBoard(board);setExpanded('heatmap');}} onFlows={()=>setExpanded('flows')}/>;}
 function etfPanels(){
  const pool=kodexEtfs(snap?.etfs);
  return <section className="etf-leaders" aria-label="KODEX ETF 상위 5개"><div className="etf-ranking-grid">{(['turnover','change'] as const).map(by=>{
   const items=rankKodex(pool,by);
   return <section key={by} className={'panel etf-panel '+by} aria-labelledby={'etf-'+by+'-title'}><div className="section-title"><div><span className="eyebrow">KODEX ETF LEADERS</span><h2 id={'etf-'+by+'-title'}>{by==='turnover'?'거래대금 TOP5':'상승률 TOP5'}</h2></div><span className="etf-sort-label">{by==='turnover'?'누적 대금순':'당일 등락률순'}</span></div>{items.length?<ol className="etf-list">{items.map((item,i)=><li className="etf-row" key={item.symbol}><span className="etf-rank">{String(i+1).padStart(2,'0')}</span><a className="etf-name" href={'https://finance.naver.com/item/main.naver?code='+encodeURIComponent(item.symbol)} target="_blank" rel="noopener noreferrer" title={item.name+' 종목 정보 (새 창)'}><strong>{item.name}</strong><small>{item.symbol} · {number(item.price)}원</small></a><div className="etf-values"><strong className={by==='change'?(item.changePct>0?'positive':item.changePct<0?'negative':''):''}>{by==='turnover'?money(item.turnoverKRW):<ChangePct value={item.changePct}/>}</strong><small className={by==='turnover'?(item.changePct>0?'positive':item.changePct<0?'negative':''):''}>{by==='turnover'?<ChangePct value={item.changePct}/>:money(item.turnoverKRW)}</small></div></li>)}</ol>:<div className="etf-empty"><Layers3 size={24}/><strong>ETF 데이터가 없습니다.</strong><p>이 날짜의 JSON에 etfs를 포함하면 KODEX 순위가 표시됩니다.</p><button className="text-link" onClick={()=>file.current?.click()}>ETF 데이터 가져오기 <Upload size={13}/></button></div>}<p className="footnote etf-footnote">{pool.length?'수집 KODEX '+pool.length+'개 중 상위 '+items.length+'개':'ETF 데이터는 일반 종목 데이터와 별도로 입력합니다.'} {demo?'가상 시세':''}</p></section>;
  })}</div></section>;
 }

 function sectorPanel(){return <SectorNewsCards snap={snap} topN={topN} market={market} onStock={setDetail} onAll={()=>go('sectors')}/>;}
 function stockTable(compact=false){const shown=compact?stocks.slice(0,5):filtered;return <section className="panel turnover-panel" aria-label={compact||stockMode==='strong'?'거래대금 상위 4% 강세 종목':'거래대금 상위 종목'}>{compact&&<div className="section-title"><div><span className="eyebrow">TURNOVER LEADERS</span><h2>{compact||stockMode==='strong'?'거래대금 상위 · +4%':'거래대금 상위'} <span className="count">{compact?stocks.length:filtered.length}</span></h2></div>{compact&&<button className="text-link" onClick={()=>{setTheme('ALL');go('stocks');}}>전체 보기 <ArrowRight size={15}/></button>}</div>}{!snap?<Empty/>:!shown.length?<Empty title="조건에 맞는 종목이 없습니다." description="검색어·테마·관심종목 필터를 확인하거나 상위 종목군을 넓혀보세요."/>:<><div className="turnover-columns" aria-hidden="true"><span>순위</span><span>종목 / 테마</span><span>현재가</span><span>등락률</span><span>거래대금</span><span>관심</span></div><ol className="turnover-list">{shown.map((s,i)=><li className="turnover-row" key={s.symbol}><span className="turnover-rank">{String(i+1).padStart(2,'0')}</span><button className="turnover-identity" onClick={()=>setDetail(s)} aria-label={s.name+' 종목 상세 보기'}><strong>{s.name}</strong><small>{s.symbol} · {s.market}</small><span className="turnover-themes">{(s.themes.length?s.themes:['미분류']).map(t=><span key={t}>{t}</span>)}</span></button><div className="turnover-metrics"><div className="turnover-price"><span className="turnover-mobile-label">현재가</span><strong>{number(s.price)}<small>원</small></strong></div><div className={'turnover-change '+(s.changePct>0?'positive':s.changePct<0?'negative':'')}><span className="turnover-mobile-label">등락률</span><strong><ChangePct value={s.changePct}/></strong></div><div className="turnover-amount"><span className="turnover-mobile-label">거래대금</span><strong>{money(s.turnoverKRW)}</strong></div></div><button aria-label={s.name+' 관심종목 '+(stars.includes(s.symbol)?'해제':'추가')} aria-pressed={stars.includes(s.symbol)} className={'star turnover-star '+(stars.includes(s.symbol)?'on':'')} disabled={busy} onClick={()=>toggleStar(s.symbol)}><Star size={16} fill={stars.includes(s.symbol)?'currentColor':'none'}/></button></li>)}</ol></>}<div className="footnote turnover-note">ETF·ETN·레버리지·인버스 제외 · 수집 {snap?.stocks.length||0}개 종목 내 거래대금 상위 {topN===3000?'전체':topN+'개'} {compact||stockMode==='strong'?'→ 등락률 ≥ 4%':'· 전체 등락률'} · 가격·대금 기준 {snap?.stockAsOf?fmtMarketTime(snap.stockAsOf):asOf||'미등록'}</div></section>;}

 function dataPage(){return <><OperationsPanel classification={classification} snapshots={active}/><InfoDisclosure title="자동 수집 연결 안내" panel><Connection/></InfoDisclosure><div className="data-grid"><section className="panel upload-panel"><div className="upload-icon"><Upload size={24}/></div><span className="eyebrow">YOUR MARKET DATA</span><h2>나의 시장 기록을 시작하세요</h2><p>CSV·JSON 파일을 가져오면 주도섹터, 강세 종목과 캘린더를 함께 확인할 수 있습니다. 데이터는 이 브라우저에 저장됩니다.</p><button className="btn primary" onClick={()=>file.current?.click()}><Upload size={16}/>CSV · JSON 가져오기</button><div className="template-buttons"><button className="text-link" onClick={()=>DownloadFile('market-note-template.csv','\uFEFFdate,asOf,symbol,name,market,themes,price,changePct,turnoverKRW\r\n','text/csv;charset=utf-8')}>CSV 양식 <Download size={14}/></button><button className="text-link" onClick={()=>DownloadFile('market-note-example.json',JSON.stringify({schemaVersion:2,snapshots:[examples.at(-1)]},null,2))}>JSON 구조 예시 <Download size={14}/></button></div><p className="footnote">구조 예시의 모든 숫자는 가상입니다. 실제 수치·날짜·출처로 바꾼 뒤 업로드하세요.</p></section><section className="panel"><div className="section-title"><h2>나의 데이터 보관함</h2><span className="badge amber">{'5분 자동 수집'}</span></div><div className="connection-card"><Database size={20}/><div><strong>이 브라우저의 개인 기록</strong><p>관심종목 · 날짜별 메모 · 업로드한 시세</p></div></div><p className="connection-description">서버에서 수집한 국내 시세를 자동 표시합니다. 관심종목과 메모는 이 브라우저에 저장됩니다.</p><div className="security-note"><ShieldCheck size={19}/><span>LS 앱키와 시크릿은 서버에만 보관합니다. 메모·관심종목은 브라우저에 보관합니다. 브라우저 데이터를 지우기 전에 백업하세요.</span></div><div className="saved-summary"><span>저장한 데이터</span><strong>{snapshots.length}일 · {snapshots.reduce((n,s)=>n+s.stocks.length,0)}개 종목 기록</strong></div><button className="btn" disabled={!snapshots.length} onClick={()=>DownloadFile('market-note-backup-'+today+'.json',JSON.stringify({schemaVersion:2,snapshots,watchlist},null,2))}><Download size={16}/>데이터 백업</button></section></div><InfoDisclosure title="파일 형식 안내" panel><section className="panel data-guide"><div className="section-title"><h2>파일 입력 기준</h2></div><div className="table-scroll"><table><thead><tr><th>필드</th><th>내용</th><th>입력 예</th></tr></thead><tbody>{[['date','한국 거래일','YYYY-MM-DD'],['asOf','같은 날짜의 시세 기준 시각','YYYY-MM-DDT15:30:00+09:00'],['symbol · name','6자리 종목코드 · 종목명','000660 · SK하이닉스'],['market','시장 구분','KOSPI / KOSDAQ'],['themes','테마 · CSV는 |로 구분','반도체|반도체 장비'],['price · changePct','현재가(원) · 등락률(%)','실제 관측값'],['turnoverKRW','누적 거래대금 · 원 단위','1억원 = 100000000'],['metrics','시장 지표 · JSON 전용','kospi · kosdaq · nasdaqFutures · usdKrw · SOX · 금리'],['etfs','ETF 별도 배열 · JSON 전용','symbol · name · price · changePct · turnoverKRW']].map(r=><tr key={r[0]}>{r.map((c,i)=><td key={i}>{c}</td>)}</tr>)}</tbody></table></div><p className="footnote">가격은 숫자, 종목코드는 문자열입니다. CSV 인코딩은 UTF-8, JSON은 schemaVersion: 2를 사용하세요. 2MB·60일 이하, 날짜당 최대 3,000종목·2,000 ETF. ETF 종목코드는 6자리 영문·숫자를 지원합니다. ETF 순위는 수집한 KODEX 안에서만 계산하며 종목용 +4% 필터와 시장 필터를 적용하지 않습니다. 이미 저장된 날짜는 명시적으로 교체를 선택해야 합니다. 예시 공간은 실제 기록과 분리됩니다. 백업은 날짜별 데이터용이며 관심종목은 이 브라우저에 별도로 유지됩니다.</p></section></InfoDisclosure><section className="panel"><div className="section-title"><h2>저장한 날짜</h2><button className="text-link" onClick={()=>reload()}>다시 읽기 <RefreshCw size={14}/></button></div>{snapshots.length?<InfoDisclosure title="저장 날짜 목록"><div className="saved-dates">{snapshots.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(s=><button className="saved-date" key={s.date} onClick={()=>{mode(false);setSelected(s.date);go('calendar');}}><span>{s.date}</span><strong>{s.stocks.length}종목</strong><small>{s.source}</small><ArrowUpRight size={15}/></button>)}</div></InfoDisclosure>:<p className="muted">아직 실제 데이터를 저장하지 않았습니다.</p>}</section></>;}
 return <ObservationContext.Provider value={headerAsOf}>
  <a className="skip" href="#main">본문 바로가기</a>
  <div className={`app-shell marketnote-v2 ${layout}-workspace`} data-layout={layout} inert={expanded!==null}>
   <header className="site-header">
    <div className={"topbar"+(showGlobalDate?" has-global-date":"")}>
     <a className="brand mobile-desk-brand" href="#overview" onClick={()=>go('overview')}><span className="brand-symbol">m</span><span>market<span className="brand-light">note</span></span></a><span className="v2-brand-caption">투자 관제실 / MARKET INTELLIGENCE</span>

     {showGlobalDate&&<div className="v2-global-date" aria-label="공통 조회 날짜">{dateControl}</div>}
     <div className="top-actions"><DemoDataBadge demo={demo}/><span className={'source-dot '+(demo?'demo':'')}/><span>{view==='account'?'LS 계좌':loading?'확인 중':demo?'예시':'KRX'}</span><button className="icon-btn" aria-label="저장 데이터 다시 읽기" title="저장 데이터 다시 읽기" disabled={loading} onClick={()=>view==='account'?window.dispatchEvent(new Event('market-note-account-refresh')):reload()}><RefreshCw size={16} className={loading?'spinning':''}/></button><button className={'icon-btn '+(view==='data'?'active':'')} aria-label="데이터 관리" title="데이터 관리 · 가져오기 및 백업" onClick={()=>go('data')}><Database size={17}/></button></div>
     <WorkspaceTools stocks={snap?.stocks||[]} registry={classification.registry} onStock={setDetail} onFindStock={symbol=>{setTopN(3000);setStockMode('all');setTheme('ALL');setSearch(symbol);navigate('stocks');}} onSector={sector=>{setTopN(3000);setStockMode('all');setTheme(sector);setSearch('');navigate('stocks');}} onNavigate={navigate} feed={feed} demo={demo}/>
    </div>
    <WorkspaceNavigation layout={layout} path={navPath} onNavigate={navigate}/>
   </header>
   <main id="main" data-workspace={view} tabIndex={-1}>
    <div className="v2-workspace-heading"><h1>{routeInfo.label}</h1><span className="workspace-asof" role="status"><time dateTime={headerAsOf}>{fmtMarketTime(headerAsOf)}</time><b>국내 {marketStateAt(headerAsOf,snap?.source)}</b></span></div>

    {view!=='calendar'&&view!=='drawdown'&&view!=='account'&&error&&<div role="alert" className="error-banner">{error}<button className="text-link" onClick={()=>reload()}>다시 시도</button></div>}
    {view!=='data'&&view!=='data-status'&&view!=='calendar'&&view!=='stockmap'&&view!=='drawdown'&&view!=='account'&&<>
     {['sectors','stocks'].includes(view)&&!sectorFromPath(navPath)&&routeInfo.path!=='stocks/vwma'&&<div className="shared-toolbar"><div className="filters"><select aria-label="시장 선택" value={market} onChange={e=>setMarket(e.target.value)}><option value="ALL">전체 시장</option><option value="KOSPI">코스피</option><option value="KOSDAQ">코스닥</option></select><select aria-label="거래대금 상위 범위" value={topN} onChange={e=>setTopN(Number(e.target.value))}><option value="30">대금 상위 30</option><option value="50">대금 상위 50</option><option value="100">대금 상위 100</option><option value="3000">수집 범위 전체</option></select></div></div>}

    </>}
    {view!=='calendar'&&view!=='stockmap'&&view!=='drawdown'&&view!=='account'&&!demo&&feed?.failed&&<div className="auto-market-note negative" role="status"><span>{feed.message||'연결 오류 · 마지막 정상 기록 유지'}</span></div>}
    {view==='overview'&&<section className="mn32-overview" data-market-mode={mode32}>
     <div className="mn32-mode-bar" role="group" aria-label="시장 시간대">
      {([['pre','장전'],['live','장중'],['after','장후·리뷰'],['us','미국']] as const).map(([key,label])=><button key={key} type="button" aria-pressed={mode32===key} onClick={()=>setModeChoice(key)}>{label}</button>)}
      <button type="button" aria-pressed={modeChoice===null} onClick={()=>setModeChoice(null)}>자동전환</button>
     </div>
     {mode32==='us'?<HomeLayout key='us' mode='us'>
      {isLatestSelection&&!demo&&koreanMinute>=1200&&koreanMinute<1230&&<OverviewStocks preview snapshots={active} registry={classification.registry} date={activeMarketDate} snap={snap} stars={stars} onStar={toggleStar} onStock={setDetail} onNavigate={navigate}/>}
      <USMarketOverview date={isLatestSelection?today:selected} demo={demo} now={workspaceNow}/>
      <section data-card="review" className="panel mn32-review"><h3>국내 시장 최종 리뷰</h3><p className="v2-caption">최근 국내 관측일 {selected} · 마감 검증 상태는 각 자료 기준</p><button className="btn" aria-expanded={showDomesticReview} onClick={()=>setShowDomesticReview(v=>!v)}>{showDomesticReview?'국내 리뷰 접기':'국내 리뷰 보기'}</button>{showDomesticReview&&<MarketBriefing hideHeading embeddedSession="close" details={panelSnap?.details} date={selected} snapshots={active} demo={demo} registry={classification.registry} onStock={setDetail}/>}</section>
      <section data-card="events" className="panel mn32-review"><h3>예정 일정</h3><button className="text-link" onClick={()=>go('events')}>경제지표·실적·종목 일정 보기 →</button></section>
     </HomeLayout>:<HomeLayout key={mode32} mode={mode32}>
       {mode32==='pre'&&<USMarketOverview compact date={isLatestSelection?today:selected} demo={demo} now={workspaceNow}/>}

       <div className="mn32-hero-slot"><MarketHero snap={panelSnap} demo={demo} onHeatmap={board=>{setHeatBoard(board);setExpanded('heatmap');}}/></div>
       <div className="mn32-flow-slot"><OverviewFold folded={layout==='mobile'&&mode32!=='live'} title="현물 수급 · 섹터 상세">{metricsRow()}{layout==='mobile'&&sectorPanel()}</OverviewFold></div>
       <div className="mn32-stock-slot"><OverviewFold folded={layout==='mobile'&&mode32==='after'} title="거래대금 TOP10 · 주도주"><OverviewStocks snapshots={active} registry={classification.registry} date={activeMarketDate} snap={snap} stars={stars} onStar={toggleStar} onStock={setDetail} onNavigate={navigate}/></OverviewFold></div>
       <div className="mn32-briefing-slot"><OverviewFold folded={layout==='mobile'&&mode32==='live'} title={mode32==='pre'?'장전 뉴스 · 관심 테마 · 일정':mode32==='after'?'장마감 브리핑 · 강세 섹터 · 일정':'장중 주도주 · 뉴스 · 일정'}><MarketBriefing hideHeading embeddedSession={embeddedSession} details={panelSnap?.details} date={activeMarketDate} snapshots={active} demo={demo} registry={classification.registry} onStock={setDetail}/></OverviewFold></div>
       <details className="panel mn32-context-slot"><summary>전일 대비 · 시장 온도 상세</summary><DayOverDay snapshots={active} current={panelSnap} demo={demo}/><MarketTemperature snapshots={active} current={panelSnap} demo={demo}/></details>
     </HomeLayout>}
    </section>}
    {view==='briefing'&&<MarketBriefing hideHeading details={panelSnap?.details} date={selected} snapshots={active} demo={demo} registry={classification.registry} onStock={setDetail}/>}
    {view==='flows'&&<DailyInvestorPanel date={selected}/>}
    {view==='events'&&<EventsWorkspace date={selected}/>}
    {view==='watchlist'&&<WatchlistWorkspace hideHeading snapshots={active} date={selected} stars={stars} onStar={toggleStar} onStock={setDetail} onNavigate={navigate}/>}
    {view==='account'&&<AccountWorkspace broker={routeInfo.path==='account/lossguard'?'lossguard':routeInfo.path==='account/toss'?'toss':undefined}/>}
    {view==='signals'&&<div className="signal-workspace">
  <MarketBreadthPanel url="./market-breadth.json" />
  <KospiPensionSignalPanel url="./kospi-pension-rsi.json" />
  <PutKospiPanel/>
  <Correlation/>
</div>}
    {view==='lab'&&<StrategyLab/>}
    {view==='strategy'&&<>{routeInfo.path==='strategy/performance'?<KospiPensionSignalPanel url="./kospi-pension-rsi.json"/>:<MarketBreadthPanel url="./market-breadth.json"/>}</>}
    {view==='sectors'&&<>{sectorFromPath(navPath)?<SectorDetail registry={classification.registry} name={sectorFromPath(navPath)} snapshots={active} date={selected} details={panelSnap?.details} demo={demo} onStock={setDetail}/>:routeInfo.path==='sectors/rotation'?<SectorRotationPanel snapshots={active} date={selected} topN={topN} market={market} onDateSelect={setSelected}/>:<>

     <SectorWorkspace hideHeading onHeatmap={board=>{setHeatBoard(board);setExpanded('heatmap');}} snapshots={active.map(s=>({...s,stocks:turnoverLeaders(s.stocks,topN,market,s.etfs)}))} date={selected} onSelect={sector=>navigate(sectorHref(sector).slice(1))}/><SectorEtfPanels date={selected} demo={demo}/>
    </>}</>}
    {view==='stocks'&&<>{routeInfo.path==='stocks/vwma'?<VwmaScanner hideHeading/>:<>
     <div className="stock-toolbar"><div className="stock-scope-tabs" aria-label="거래대금 종목 범위"><button className={stockMode==='all'?'active':''} aria-pressed={stockMode==='all'} onClick={()=>setStockMode('all')}>전체 종목</button><button className={stockMode==='strong'?'active':''} aria-pressed={stockMode==='strong'} onClick={()=>setStockMode('strong')}>+4% 강세</button><button className={watchOnly?'active':''} aria-pressed={watchOnly} onClick={()=>setWatchOnly(!watchOnly)}><Star size={13}/>관심종목</button></div><InfoDisclosure title="테마 필터"><div className="theme-pills"><button className={theme==='ALL'?'active':''} onClick={()=>setTheme('ALL')}>전체 테마</button>{sectors.map(s=><button key={s.name} className={theme===s.name?'active':''} onClick={()=>setTheme(s.name)}>{s.name}</button>)}</div></InfoDisclosure><div className="stock-search"><div className="search"><Search size={16}/><input aria-label="종목·테마 검색" placeholder="종목·코드·테마 검색" value={search} onChange={e=>setSearch(e.target.value)}/></div><select aria-label="종목 정렬" value={sort} onChange={e=>setSort(e.target.value)}><option value="turnover">거래대금 순</option><option value="change">등락률 순</option><option value="name">종목명 순</option></select></div></div>
     {stockTable()}<InfoDisclosure title="KODEX ETF 순위" panel>{etfPanels()}</InfoDisclosure>
    </>}</>}
    {view==='radar'&&<Radar date={selected} stocks={snap?.stocks||[]} demo={demo}/>}
    {view==='explorer'&&<Explorer snapshots={active} date={selected} stars={stars} onStock={setDetail} demo={demo}/>}
    {view==='leaders'&&<LeadershipPanel hideHeading snapshots={active} date={selected} demo={demo} onStock={setDetail}/>}
    {view==='calendar'&&<CloseCalendar hideHeading snapshots={active} registry={classification.registry} onSector={(sector,date)=>{setSelected(date);navigate(sectorHref(sector).slice(1));}}/>}
    {view==='stockmap'&&<StockSectorMap classification={classification} snapshots={active} date={selected} details={panelSnap?.details}/>}
    {view==='drawdown'&&<DrawdownPanel hideHeading/>}
    {view==='data-status'&&<OperationsPanel classification={classification} snapshots={active}/>}
    {view==='data'&&dataPage()}
    {view!=='overview'&&view!=='calendar'&&<footer><span>MARKETNOTE</span><span>{view==='account'?'LS 실현손익 · 기록된 날짜 기준 · KST':view==='drawdown'?'LS 수정종가 · 선택 기간 고점 기준':`KRX · 수급·시장 신호 ${marketSession(selected).flowEnd.slice(0,2)}:${marketSession(selected).flowEnd.slice(2)} 마감 · KST`}</span></footer>}
    <DataDisclosure view={view} demo={demo} failed={!!feed?.failed||marketDetail?.date===selected&&marketDetail.failed} asOf={headerAsOf}/>
   </main>
  </div>
  {expanded&&<FullscreenPanel title={expanded==='heatmap'?'업종 히트맵':'오늘의 시장'} onClose={()=>{setExpanded(null);if(navPath==='flows'||navPath==='heatmap')navigate('overview');}}>{!demo&&marketDetail?.date===selected&&marketDetail.failed&&<p className="feature-notice" role="status">시장 상세 연결 지연 · 마지막 정상 기록을 표시합니다.</p>}{expanded==='heatmap'?<HeatmapPanel snap={panelSnap} board={heatBoard} onBoard={setHeatBoard}/>:<InvestorPanel snap={panelSnap}/>}</FullscreenPanel>}
<input ref={file} type="file" accept=".json,.csv,application/json,text/csv" hidden onChange={e=>{if(e.target.files?.[0])readFile(e.target.files[0]);}}/>{detail&&<div className="modal-backdrop" onClick={()=>setDetail(null)}><section className="modal stock-modal" role="dialog" aria-modal="true" aria-labelledby="stock-title" onClick={e=>e.stopPropagation()}><div className="modal-top"><span className="eyebrow">STOCK SNAPSHOT</span><button className="icon-btn" aria-label="종목 상세 닫기" onClick={()=>setDetail(null)}><X size={21}/></button></div><h2 id="stock-title">{detail.name}</h2><p className="muted">{detail.symbol} · {detail.market} · {detail.quoteDate||selected}</p><div className="detail-price">{number(detail.price)}<small>원</small><span className={detail.changePct>=0?'positive':'negative'}><ChangePct value={detail.changePct}/></span></div><div className="data-line"><span>거래대금</span><strong>{money(detail.turnoverKRW)}</strong></div><div className="data-line"><span>테마</span><strong>{detail.themes.join(' · ')||'미분류'}</strong></div><p className="footnote">{demo?'가상 시세 · 예시입니다.':snap?.source} · {detail.quoteAsOf?fmtMarketTime(detail.quoteAsOf):asOf}<br/>거래대금은 해당 시점 누적값입니다.</p><StockTabs key={detail.symbol} stock={detail} snapshots={active} date={detail.quoteDate||selected} demo={demo}/><button className="btn primary" disabled={busy} onClick={()=>toggleStar(detail.symbol)}><Star size={16}/>{stars.includes(detail.symbol)?'관심종목 해제':'관심종목 추가'}</button></section></div>}{preview&&<div className="modal-backdrop"><section className="modal import-modal" role="dialog" aria-modal="true" aria-labelledby="import-title"><div className="modal-top"><span className="eyebrow">REVIEW BEFORE SAVING</span><button disabled={busy} className="icon-btn" aria-label="가져오기 취소" onClick={()=>setPreview(null)}><X size={21}/></button></div><h2 id="import-title">가져올 데이터를 확인하세요.</h2><p className="muted">{preview.length}일 · {preview.reduce((n,s)=>n+s.stocks.length,0)}개 종목 기록</p><div className="import-dates">{preview.map(s=><div key={s.date}><strong>{s.date}</strong><span>{s.stocks.length}종목 · {s.etfs?.length||0} ETF</span><small>{s.source}</small>{snapshots.some(x=>x.date===s.date)&&<b className="badge amber">기존 날짜</b>}</div>)}</div><label className="checkbox-label"><input type="checkbox" checked={overwrite} onChange={e=>setOverwrite(e.target.checked)}/>같은 날짜가 있으면 기존 시세·지표·메모를 교체합니다.</label><p className="footnote">업로드 값·출처를 확인하세요. 가상 시세가 포함된 파일은 실제 기록으로 저장할 수 없습니다.</p><div className="modal-actions"><button className="btn" disabled={busy} onClick={()=>setPreview(null)}>취소</button><button className="btn primary" disabled={busy||(!overwrite&&preview.some(s=>snapshots.some(x=>x.date===s.date)))} onClick={saveImport}>{busy?'저장 중…':'브라우저에 저장'}</button></div></section></div>}<div className={'toast '+(toast?'show':'')} role="status" aria-live="polite">{toast}</div></ObservationContext.Provider>;
}





function OverviewFold({folded,title,children}:{folded:boolean;title:string;children:React.ReactNode}){
 return folded?<details className="mn32-fold"><summary>{title}</summary>{children}</details>:<>{children}</>;
}
