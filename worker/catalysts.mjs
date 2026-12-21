// 오늘의 재료: LS증권 종목뉴스(실시간 수신분)에서 종목 재료 기사만 골라 종목·재료 종류별로 묶고,
// 직전 거래일 기사와 비교해 신선/연속/확장 꼬리표를 붙입니다. 새 외부 요청은 없습니다(D1 읽기만).
import {readStockRegistry} from './stock-registry.mjs';
import {readStockThemes} from './stock-themes.mjs';
import {pendingSector} from './stock-verification.mjs';
import catalog from '../src/data/stock-map.json' with {type:'json'};

export const NOISE=/괴리율|투자유의|상장지수|ETN|ETF|\(정정\)|\[카드\]|부고|\[인사\]|인사\]|나눔|봉사|기부|후원|시황|특징주 모음|상위 \d|하위 \d|순매수|순매도|체결강도|가격제한폭|주식선물|신고가 종목|신저가 종목|기업설명회 개최|IR 개최|주주총회 소집|대표이사 변경|감사보고서 제출|임원ㆍ주요주주|소유상황보고|최대주주등소유주식변동|변경상장|가액의 조정|가액ㆍ|만기전 취득|노하우 공유/;
export const TYPES=[
 // 리포트는 제목에 실적·수주 단어가 섞여도 리포트로 봅니다
 ['리포트',/목표가|리포트 브리핑|최선호주|커버리지 개시|투자의견/],
 ['수주·계약',/수주|공급계약|단일판매|납품|공급 ?계약|계약 ?체결|계약액|낙찰/],
 ['실적',/실적|영업이익|매출액?|흑자|적자 ?축소|어닝|분기 ?최대|사상 최대/],
 ['임상·허가',/임상|허가|(?:품목|시판|판매|임상|사용) ?승인|승인 ?획득|FDA|품목|식약처|인증 ?획득|CE ?인증|희귀의약품/],
 ['기술·특허',/특허|기술이전|라이선스|개발 ?성공|국산화|세계 ?최초|국내 ?최초|상용화/],
 ['협력·MOU',/MOU|양해각서|업무협약|협약|협력|파트너십|제휴|공동개발|동맹/],
 ['투자·증설',/투자 ?유치|증설|공장|양산|설비 ?투자|착공|준공|생산능력/],
 ['지분·M&A',/인수|합병|M&A|지분 ?취득|최대주주 ?변경|매각|유상증자|무상증자|전환사채|교환사채|자회사 ?편입/],
 ['주주환원',/자사주|자기주식|배당|소각|주주환원|밸류업/],
 ['신제품',/출시|공개|론칭|선보여|선보인|신제품/],
 ['정책',/정부|정책|규제|법안|예산|국회|수혜 ?기대/],
];
export const EXPAND=/확대|증액|추가|확장|증설|연장|누적|잇단|연이어|또 /;
// 같은 재료면 공시 제목보다 금액·내용이 들어간 기사 제목을 대표로 씁니다
export const score=h=>(/\d[\d,.]*\s*(억|조|만|%|달러)/.test(h)?2:0)+(/\(주\)|주식회사|결정$|체결$|\(자회사의 주요경영사항\)/.test(h)?0:1);
export const typeOf=h=>(TYPES.find(([,re])=>re.test(h))||[])[0]||null;

// items: one day's LS stock news; prev: Set of symbols that had a catalyst on earlier days.
export function buildCatalysts(items,{prev=new Set(),names=new Map(),sectors=new Map()}={}){
 const groups=new Map();
 for(const x of items||[]){
  const h=String(x?.headline||'');if(!h||NOISE.test(h))continue;
  const syms=(x.symbols||[]).filter(s=>/^\d{6}$/.test(s)&&s!=='000000');if(!syms.length||syms.length>3)continue;
  const s=syms[0];if(!names.has(s))continue;
  const type=typeOf(h);if(!type)continue;
  const k=s+'|'+type,g=groups.get(k);
  if(g){g.n++;if(x.published<g.t)g.t=x.published;if(score(h)>score(g.h)){g.h=h;g.id=x.id}g.all.push(h);continue}
  groups.set(k,{s,name:names.get(s),sec:sectors.get(s)||'기타',type,h,t:x.published,id:x.id,n:1,all:[h]});
 }
 return [...groups.values()].map(({all,...g})=>{const tags=[prev.has(g.s)?'연속':'신선'];if(g.n>=3||all.some(h=>EXPAND.test(h)))tags.push('확장');return{...g,tags}})
  .sort((a,b)=>b.t.localeCompare(a.t));
}

const read=async(env,id)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();return r?JSON.parse(r.payload):null};
const prevDays=(date,n)=>{const out=[];let t=Date.parse(date+'T12:00:00Z');while(out.length<n){t-=86400000;const d=new Date(t),w=d.getUTCDay();if(w&&w<6)out.push(d.toISOString().slice(0,10))}return out};

export async function readCatalysts(env,date,now=Date.now()){
 const key='catalysts:v1:'+date,cached=await read(env,key);
 if(cached&&(cached.final||now-Date.parse(cached.computedAt)<5*60000))return cached;
 const day=await read(env,'stock-news:'+date),items=day?.items||[];
 const names=new Map(),sectors=new Map();
 const reg=await readStockRegistry(env).catch(()=>({entries:[]}));
 for(const e of reg.entries||[]){if(/^\d{6}$/.test(e.symbol)&&e.name){names.set(e.symbol,e.name);if(!pendingSector(e.sector))sectors.set(e.symbol,e.sector)}}
 for(const e of catalog){names.set(e.symbol,e.name);sectors.set(e.symbol,e.sector)}
 const th=await readStockThemes(env).catch(()=>null),tm=th?.map||{};
 for(const [s,L] of Object.entries(tm))if(!sectors.has(s)&&Array.isArray(L)&&L[0])sectors.set(s,String(L[0]).replace(/\(.*?\)/g,'').trim());
 const prev=new Set(),days=prevDays(date,3);
 for(const d of days){const p=await read(env,'stock-news:'+d);for(const x of p?.items||[]){const h=String(x.headline||'');if(NOISE.test(h)||!typeOf(h))continue;for(const s of x.symbols||[])if(s!=='000000')prev.add(s)}}
 const list=buildCatalysts(items,{prev,names,sectors});
 const out={date,computedAt:new Date(now).toISOString(),source:'LS증권 종목뉴스 실시간 수신분',compareDays:days,status:day?.status||'not_collected',count:list.length,items:list.slice(0,400),final:Date.parse(date+'T20:10:00+09:00')<now};
 const old='catalysts:v1:'+new Date(Date.parse(date+'T00:00:00Z')-15*86400000).toISOString().slice(0,10);
 await env.DB.batch([env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(key,JSON.stringify(out)),env.DB.prepare('DELETE FROM state WHERE id LIKE ? AND id < ?').bind('catalysts:v1:%',old)]);
 return out;
}
