import {JSDOM} from 'jsdom';
import {addDays,dayDiff,validDay,zoneDay,zonedToUtc} from '../shared/calendar-model.mjs';

// 산업 행사·정부 정책 원문 파서. 원문에서 날짜를 확인하지 못하면 추측하지 않고 오류를 냅니다(출처 상태만 '지연'이 되고 저장된 일정은 그대로).
const MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const MON='(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?';
const monthNo=s=>MONTHS.indexOf(s.slice(0,3).toLowerCase())+1,pad=n=>String(n).padStart(2,'0');
const day=(y,m,d)=>{const s=`${y}-${pad(m)}-${pad(d)}`;return validDay(s)?s:null;};
const weekday=d=>['sun','mon','tue','wed','thu','fri','sat'][new Date(d+'T00:00:00Z').getUTCDay()];
export const dom=html=>new JSDOM(html).window.document;
/** 화면에 보이는 글자를 요소 단위로 끊어 줄로 만듭니다. */
export function lines(root){
 const out=[],walk=n=>{for(const c of n.childNodes){if(c.nodeType===3){const t=c.textContent.replace(/\s+/g,' ').trim();if(t)out.push(t);}else if(c.nodeType===1&&!/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG)$/i.test(c.tagName))walk(c);}};
 walk(root);return out;
}
/** "March 15–18, 2027" · "1 - 4 March 2027" · "June 4-8, 2027" · "January 28, 2027" */
export function parseRange(s){
 const t=String(s).replace(/[–—−]/g,'-').replace(/\s+/g,' ');let m;
 if((m=t.match(new RegExp(`\\b(${MON}) (\\d{1,2})(?: ?- ?(?:(${MON}) )?(\\d{1,2}))?,? (20\\d{2})\\b`,'i')))){const y=+m[5],a=monthNo(m[1]),b=m[3]?monthNo(m[3]):a,from=day(b<a?y-1:y,a,+m[2]),to=m[4]?day(y,b,+m[4]):from;if(from&&to&&to>=from&&dayDiff(from,to)<=31)return {from,to};}
 if((m=t.match(new RegExp(`\\b(\\d{1,2})(?: (${MON}))?(?: ?- ?(\\d{1,2}))? (${MON}),? (20\\d{2})\\b`,'i')))){const y=+m[5],b=monthNo(m[4]),a=m[2]?monthNo(m[2]):b,from=day(a>b?y-1:y,a,+m[1]),to=m[3]?day(y,b,+m[3]):from;if(from&&to&&to>=from&&dayDiff(from,to)<=31)return {from,to};}
 return null;
}
export function clock(s){const m=String(s).match(/\b(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\b/i);if(!m||+m[1]<1||+m[1]>12)return null;return pad(+m[1]%12+(/pm/i.test(m[3])?12:0))+':'+(m[2]||'00');}
const slug=s=>s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60);
const make=(src,o)=>({category:'산업 행사',startAt:null,endAt:null,localEndDate:null,dateOnly:true,sectors:[],confidence:'공식 확정',status:'예정',place:null,evidenceDate:null,aliases:[],sourceId:src.id,sourceName:src.label,...o,sourceKey:o.sourceKey||o.eventId});
/** 원문이 명시한 연기·취소만 상태로 씁니다. 연습·환불 안내 문구에 걸리지 않게 행사명과 가까운 문장으로 한정합니다. */
const eventStatus=(text,name)=>{const re=new RegExp(`${name}[^.|\\n]{0,60}\\b(?:has been|is|was|will be)\\s+(postponed|cancell?ed)\\b`,'i'),m=text.match(re);return !m?'예정':/postponed/i.test(m[1])?'연기':'취소';};

/* ---------- CES ---------- */
export function parseCesDates(html,src){
 const d=dom(html),text=lines(d.body).join('\n'),year=+(text.match(/\bCES (20\d{2})\b/)?.[1]||0);if(!year)throw Error('CES_YEAR');
 // 표는 연도 없이 "WEDNESDAY, JAN 6"으로 적혀 있어, 요일이 CES 연도와 맞는지 확인한 뒤에만 씁니다.
 let days=null;
 for(const table of d.querySelectorAll('table')){
  const rows=[...table.querySelectorAll('tr')].map(tr=>[...tr.children].map(c=>lines(c).join(' '))),col=(rows.find(r=>r.some(c=>/^exhibits$/i.test(c)))||[]).findIndex(c=>/^exhibits$/i.test(c));if(col<0)continue;
  // 전시가 열리는 날만 개최 기간으로 셉니다(미디어 데이 제외).
  days=[];for(const cells of rows){const date=cesDay(cells[0],year);if(date===false)throw Error('CES_WEEKDAY');if(date&&clock(cells[col]))days.push(date);}
  break;
 }
 if(!days?.length)throw Error('CES_DATES');days.sort();
 return [make(src,{eventId:`ces:${year}:show`,title:`CES ${year}`,series:'CES',edition:String(year),phase:'개최',localDate:days[0],localEndDate:days.at(-1),timezone:'America/Los_Angeles',countryCode:'US',place:'미국 라스베이거스',sectors:['IT·가전','AI','로봇'],sourceUrl:src.urls.dates,aliases:['issue-ces'+year],status:eventStatus(text,'CES(?: '+year+')?')})];
}
const CES_DAY=new RegExp(`\\b(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day,?\\s+(${MON})\\s+(\\d{1,2})\\b`,'i');
/** 날짜 문구가 없으면 null, 있는데 요일이 그 해와 맞지 않으면 false */
function cesDay(text,year){const m=String(text||'').match(CES_DAY);if(!m)return null;const d=day(year,monthNo(m[2]),+m[3]);return d&&weekday(d)===m[1].slice(0,3).toLowerCase()?d:false;}
export function parseCesKeynotes(html,src){
 const d=dom(html),text=lines(d.body).join('\n'),year=+(text.match(/\bCES (20\d{2})\b/)?.[1]||0);if(!year)throw Error('CES_YEAR');
 const keyOf=a=>{try{const u=new URL(a.getAttribute('href'),src.urls.keynotes);return src.hosts.includes(u.hostname)?u.pathname.match(/^\/schedule\/([a-z0-9-]*keynote[a-z0-9-]*)\/?$/)?.[1]||null:null;}catch{return null;}};
 const links=[...d.querySelectorAll('a[href*="/schedule/"]')].filter(keyOf),out=new Map(),tz='America/Los_Angeles';
 // 연설 카드에는 시각만 있고 날짜는 위쪽 제목에 있으므로, 카드 바로 앞에 나온 날짜 제목을 씁니다.
 const heads=[...d.querySelectorAll('h1,h2,h3,h4,h5,h6,p,strong,span,div,button')].filter(e=>{const t=lines(e).join(' ');return t.length<40&&CES_DAY.test(t);});
 for(const a of links){
  const key=keyOf(a);if(out.has(key))continue;
  let box=a,L=null;for(let i=0;i<7&&box;i++,box=box.parentElement){if(links.some(x=>box.contains(x)&&keyOf(x)!==key))break;const t=lines(box);if(t.some(x=>clock(x))){L=t;break;}}
  if(!L)continue;// 여러 연설이 섞인 상자는 짝을 확신할 수 없어 건너뜁니다.
  const own=cesDay(L.join(' '),year),prior=heads.filter(h=>h.compareDocumentPosition(box)&4).at(-1),date=own??(prior?cesDay(lines(prior).join(' '),year):null);if(!date)continue;
  const tm=L.join(' ').replace(/[–—−]/g,'-').match(/(\d{1,2}(?::\d{2})?)\s*(AM|PM)?\s*-\s*(\d{1,2}(?::\d{2})?)\s*(AM|PM)/i);if(!tm)continue;
  let from=clock(tm[1]+' '+(tm[2]||tm[4]));const to=clock(tm[3]+' '+tm[4]);if(!tm[2]&&from>to)from=clock(tm[1]+' AM');
  const startAt=zonedToUtc(date,from,tz),endAt=zonedToUtc(date,to,tz);if(!startAt)continue;
  const name=L.find(x=>x.length>9&&!clock(x)&&!CES_DAY.test(x))||key.replace(/-/g,' ');
  out.set(key,make(src,{eventId:`ces:${year}:keynote:${key}`,title:`CES ${year} 기조연설 · ${name}`.slice(0,150),series:'CES',edition:String(year),phase:'기조연설',startAt,endAt:endAt>startAt?endAt:null,dateOnly:false,localDate:date,timezone:tz,countryCode:'US',place:'미국 라스베이거스',sectors:['IT·가전','AI'],sourceUrl:'https://www.ces.tech/schedule/'+key+'/'}));
 }
 if(!out.size)throw Error('CES_KEYNOTES');return [...out.values()];
}
/* ---------- NVIDIA GTC ---------- */
const CITY=[[/San Jose|Washington,? D\.?C\.?|, (?:CA|DC)\b/i,'US','America/Los_Angeles'],[/S[aã]o Paulo|Brazil/i,'BR','America/Sao_Paulo'],[/Taipei|Taiwan/i,'TW','Asia/Taipei'],[/Paris|France/i,'FR','Europe/Paris'],[/Berlin|Munich|Germany/i,'DE','Europe/Berlin'],[/London|United Kingdom/i,'GB','Europe/London'],[/Seoul|Korea/i,'KR','Asia/Seoul'],[/Tokyo|Japan/i,'JP','Asia/Tokyo'],[/Beijing|Shanghai|Shenzhen/i,'CN','Asia/Shanghai'],[/Mumbai|Bengaluru|India/i,'IN','Asia/Kolkata']];
export function parseGtcEvents(html,src){
 const d=dom(html),out=new Map();
 for(const h of d.querySelectorAll('h1,h2,h3,h4,h5')){
  const name=lines(h).join(' ');if(!/\bGTC\b/.test(name)||name.length>80)continue;
  let box=h,t='',r=null;for(let i=0;i<5&&box;i++,box=box.parentElement){t=lines(box).join(' ');if(t.length>1500)break;if((r=parseRange(t)))break;}
  if(!r||[...box.querySelectorAll('h1,h2,h3,h4,h5')].filter(x=>/\bGTC\b/.test(x.textContent)).length>1)continue;
  const city=CITY.find(([re])=>re.test(name+' '+t)),reg=[...box.querySelectorAll('a[href]')].map(a=>a.getAttribute('href').match(/register\.nvidia\.com\/flow\/nvidia\/([a-z]+?)(\d{2})\//i)).find(Boolean);
  const year=name.match(/\b(20\d{2})\b/)?.[1]||(reg?'20'+reg[2]:r.from.slice(0,4)),base=slug(name.replace(/\b20\d{2}\b/,'').replace(/^NVIDIA\s+/i,''))||'gtc';
  const id=`gtc:${year}:${base==='gtc'||base==='gtc-san-jose'?'show':base}`;if(out.has(id))continue;
  out.set(id,make(src,{eventId:id,title:/20\d{2}/.test(name)?name:`${name} ${year}`,series:'GTC',edition:year,phase:'개최',localDate:r.from,localEndDate:r.to>r.from?r.to:null,timezone:city?.[2]||'UTC',countryCode:city?.[1]||'',place:(t.match(/San Jose, CA|S[aã]o Paulo, Brazil|Taipei|Paris|Berlin|Washington, D\.C\.|Seoul|Tokyo/)||[])[0]||null,sectors:['AI','반도체'],sourceUrl:src.urls.events,status:eventStatus(t,'GTC')}));
 }
 if(!out.size)throw Error('GTC_EVENTS');return [...out.values()];
}
export function parseGtcKeynote(html,src){
 const t=lines(dom(html).body).join(' ').replace(/[–—−]/g,'-'),r=parseRange(t.match(new RegExp(`${MON} \\d{1,2} ?- ?\\d{1,2}, 20\\d{2}`,'i'))?.[0]||''),k=t.match(new RegExp(`\\bKeynote:? (${MON}) (\\d{1,2})\\b`,'i'));
 if(!r||!k)throw Error('GTC_KEYNOTE');const date=day(+r.from.slice(0,4),monthNo(k[1]),+k[2]);if(!date||date<addDays(r.from,-2)||date>r.to)throw Error('GTC_KEYNOTE');
 const y=r.from.slice(0,4);return [make(src,{eventId:`gtc:${y}:keynote`,title:`GTC ${y} 기조연설`,series:'GTC',edition:y,phase:'기조연설',localDate:date,timezone:'America/Los_Angeles',countryCode:'US',place:'San Jose, CA',sectors:['AI','반도체'],sourceUrl:src.urls.main})];
}
/* ---------- MWC · ASCO ---------- */
export function parseMwc(html,src){
 const L=lines(dom(html).body),t=L.join(' ').replace(/[–—−]/g,'-'),m=t.match(new RegExp(`\\d{1,2}(?: ${MON})? ?- ?\\d{1,2} ${MON},? 20\\d{2}|${MON} \\d{1,2} ?- ?(?:${MON} )?\\d{1,2},? 20\\d{2}`,'i')),r=m&&parseRange(m[0]);
 if(!r||!/Barcelona/i.test(t))throw Error('MWC_DATES');const y=r.from.slice(0,4);
 return [make(src,{eventId:`mwc:${y}:show`,title:`MWC 바르셀로나 ${y}`,series:'MWC',edition:y,phase:'개최',localDate:r.from,localEndDate:r.to,timezone:'Europe/Madrid',countryCode:'ES',place:/Fira Gran Via/i.test(t)?'스페인 바르셀로나 Fira Gran Via':'스페인 바르셀로나',sectors:['통신','모바일','AI'],sourceUrl:src.urls.main,status:eventStatus(t,'MWC(?:\\s?\\d{2,4})?(?: Barcelona)?')})];
}
export function parseAsco(html,src,url){
 const t=lines(dom(html).body).join(' ').replace(/[–—−]/g,'-'),out=[];
 // 다른 학회 날짜와 섞이지 않게 "Annual Meeting" 앞뒤 160자에 있는 기간(3~6일)만 봅니다.
 let r=null;for(const m of t.matchAll(new RegExp(`${MON} \\d{1,2} ?- ?(?:${MON} )?\\d{1,2}, 20\\d{2}`,'gi'))){const x=parseRange(m[0]),n=x?dayDiff(x.from,x.to):0,near=t.slice(Math.max(0,m.index-160),m.index+m[0].length+160);if(n>=3&&n<=6&&/Annual Meeting/i.test(near)&&/Chicago|McCormick/i.test(t)){r=x;break;}}
 if(r){const y=r.from.slice(0,4);out.push(make(src,{eventId:`asco:${y}:meeting`,title:`ASCO ${y} 연례 학술대회`,series:'ASCO',edition:y,phase:'개최',localDate:r.from,localEndDate:r.to,timezone:'America/Chicago',countryCode:'US',place:'미국 시카고',sectors:['바이오','제약'],sourceUrl:url,status:eventStatus(t,'Annual Meeting')}));
  const a=t.match(new RegExp(`(?:regular abstracts?|abstracts?)[^.]{0,80}?(?:released?|available|published)[^.]{0,60}?(${MON} \\d{1,2}, ${y})(?:[^.]{0,20}?(\\d{1,2}(?::\\d{2})? ?(?:AM|PM)) ?\\(?(E[SD]?T))?`,'i')),dd=a&&parseRange(a[1])?.from;
  if(dd&&dd<=r.to&&dd>=addDays(r.from,-60)){const tm=a[2]&&clock(a[2]),at=tm&&zonedToUtc(dd,tm,'America/New_York');out.push(make(src,{eventId:`asco:${y}:abstracts`,title:`ASCO ${y} 초록 공개`,series:'ASCO',edition:y,phase:'초록 공개',localDate:dd,dateOnly:!at,startAt:at||null,timezone:'America/New_York',countryCode:'US',sectors:['바이오','제약'],sourceUrl:url}));}
 }
 if(!out.length)throw Error('ASCO_DATES');return out;
}
/* ---------- 미국 연방관보 ---------- */
const AGENCY=['trade-representative-office-of-united-states','industry-and-security-bureau','international-trade-administration','u-s-customs-and-border-protection','executive-office-of-the-president'];
export function federalRegisterUrl(base,term,from){const u=new URL(base);u.searchParams.set('per_page','100');u.searchParams.set('order','newest');u.searchParams.set('conditions[term]',term);u.searchParams.set('conditions[effective_date][gte]',from);
 for(const f of ['title','type','document_number','html_url','publication_date','effective_on','agencies','action'])u.searchParams.append('fields[]',f);return u.href;}
export function parseFederalRegister(json,src,today){
 if(!json||typeof json!=='object'||!('count' in json))throw Error('FR_SHAPE');const out=[];
 for(const r of json.results||[]){
  const d=r.effective_on;if(!validDay(d)||!validDay(r.publication_date)||d<addDays(today,-30)||d<r.publication_date||!/^[\w-]{5,20}$/.test(r.document_number||''))continue;
  const ag=(r.agencies||[]).map(a=>a.slug);if(!ag.some(a=>AGENCY.includes(a))||!/tariff|dut(?:y|ies)|section (?:122|201|232|301)|export (?:control|administration)|entity list|import|harmonized/i.test(r.title||''))continue;
  // 반덤핑 개별 심사 결과는 하루에도 여러 건이라 시장 일정으로 쓰지 않습니다.
  if(/antidumping|countervailing/i.test(r.title))continue;
  out.push(make(src,{category:'정부 정책',eventId:'fr:'+r.document_number.toLowerCase()+':effective',sourceKey:r.document_number,title:('미국 '+(/export|entity list/i.test(r.title)?'수출통제':'관세·통상')+' 시행 · '+r.title).slice(0,150),phase:'시행',localDate:d,timezone:'America/New_York',countryCode:'US',sectors:['통상'],sourceUrl:r.html_url,evidenceDate:r.publication_date}));
 }
 return out;
}
/* ---------- 정책브리핑 보도자료 ---------- */
// 산업통상부 자료는 부처 누리집(motir)에서 직접 받으므로 여기서는 겹치지 않게 뺍니다.
export const MINISTRIES=/^(재정경제부|기획예산처|과학기술정보통신부|기후에너지환경부|금융위원회|금융감독원|공정거래위원회|중소벤처기업부|국토교통부|보건복지부|식품의약품안전처|관세청|방위사업청|국무조정실|외교부|우주항공청|해양수산부|농림축산식품부|지식재산처)$/;
const MARKET=/산업|수출|통상|관세|세제|세금|세율|부가세|투자|반도체|배터리|이차전지|전기차|자율주행|로봇|인공지능|AI|원전|전력|에너지|신약|의약|의료기기|바이오|금융|증시|자본시장|주식|공매도|가상자산|보조금|규제|공급망|방산|조선|철강|석유|가스|수소|건설|주택|부동산|대출|플랫폼|데이터|통신|우주|전기요금|배출권|탄소|수입|덤핑|유류세|화장품|최고가격|계량/;
const KPHASE=[['시행',/시행(?:된다|한다|될|할|하|되|에\s*들어|\s*예정|$|[).,\s])|발효|적용(?:된다|한다|될)/],['공포',/공포(?:된다|한다|될|하|되|\s*예정)/],['표결',/표결/],['발표',/발표(?:할|될)\s*(?:예정|계획)|공개(?:할|될)\s*예정/]];
/** 문장에서 '날짜 + 부터/에/자로'와 단계가 함께 나온 경우만 뽑습니다. 상대일은 발행 현지 날짜 기준입니다. */
export function koreanDates(sentence,published){
 const out=[],[py,pm]=published.split('-').map(Number);
 // 앞의 따옴표 두 자리 연도('27.1.1.)와 괄호 요일을 함께 처리합니다.
 for(const m of sentence.matchAll(/(?:(20\d{2})\s*년\s*|(내년)(?:\(\s*20\d{2}년?\s*\))?\s*|(오는|올해)\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일|['’‘](\d{2})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?|(20\d{2})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?|(오는|이달)\s*(\d{1,2})\s*일|(오늘|내일|모레)/g)){
  let d=null;
  if(m[4]){const mo=+m[4];d=day(m[1]?+m[1]:m[2]?py+1:mo<pm-6?py+1:py,mo,+m[5]);}
  else if(m[6])d=day(2000+ +m[6],+m[7],+m[8]);else if(m[9])d=day(+m[9],+m[10],+m[11]);
  else if(m[13])d=day(py,pm,+m[13]);else if(m[14])d=addDays(published,{오늘:0,내일:1,모레:2}[m[14]]);
  if(d)out.push({date:d,index:m.index,end:m.index+m[0].length});
 }
 return out;
}
export function parseKoreaList(html,src){
 const out=[];for(const a of dom(html).querySelectorAll('a[href*="pressReleaseView.do"]')){
  const id=a.getAttribute('href').match(/newsId=(\d{6,12})/)?.[1];if(!id||out.some(x=>x.id===id))continue;
  let box=a,t='';for(let i=0;i<4&&box;i++,box=box.parentElement){t=lines(box).join(' | ');if(/20\d{2}\.\d{2}\.\d{2}/.test(t))break;}
  const date=t.match(/(20\d{2})\.(\d{2})\.(\d{2})/),ministry=t.split(' | ').find(x=>MINISTRIES.test(x)),title=lines(a.querySelector('strong,.tit,.title')||a)[0];
  if(date&&title)out.push({id,title:title.slice(0,120),published:date.slice(1).join('-'),ministry:ministry||null,url:'https://www.korea.kr/briefing/pressReleaseView.do?newsId='+id});}
 if(!out.length)throw Error('KOREA_LIST');return out;
}
export function parseMotirList(html,src){
 const out=[];for(const a of dom(html).querySelectorAll('a[href*="/article/ATCL3f49a5a8c/"]')){
  const id=a.getAttribute('href').match(/\/ATCL3f49a5a8c\/(\d{4,9})\/view/)?.[1];if(!id||out.some(x=>x.id===id))continue;
  const title=(a.getAttribute('title')||'').trim()||lines(a).find(x=>x.length>8&&!/^20\d{2}\./.test(x));let box=a,date=null;
  for(let i=0;i<4&&box&&!date;i++,box=box.parentElement){const d=[...new Set(lines(box).join(' ').match(/20\d{2}[.-]\d{2}[.-]\d{2}/g)||[])];if(d.length>1)break;date=d[0]||null;}
  if(title&&date)out.push({id,title:title.slice(0,120),published:date.replace(/\./g,'-'),ministry:'산업통상부',url:`https://www.motir.go.kr/kor/article/ATCL3f49a5a8c/${id}/view`});}
 if(!out.length)throw Error('MOTIR_LIST');return out;
}
export const koreaRelevant=r=>!!r.ministry&&MARKET.test(r.title);
/** 보도자료 본문은 글자마다 태그가 나뉘어 있어, 문단이 바뀔 때만 띄웁니다. */
const prose=el=>{const c=el.cloneNode(true);c.querySelectorAll('script,style').forEach(x=>x.remove());c.querySelectorAll('p,div,li,td,th,tr,br,h1,h2,h3,h4').forEach(x=>x.after(' \n '));return c.textContent.replace(/\s+/g,' ').trim();};
export function parseKoreaRelease(html,item,src){
 const d=dom(html),body=d.querySelector('.detail-cont,.article_body,.view_cont,.article-content,#articleBody,.viewer')||d.body,out=new Map();
 const sentences=prose(body).split(/(?<=[다요음임됨함])\.\s+|(?<=[다])\s*[□○ㅇ▪*-]\s+|\s[□○▶]\s/).filter(s=>s.length<600);
 for(const s of sentences){
  // 공고·접수·의견수렴 기간, 지난 일은 정책 시행일이 아닙니다. 다만 '시행(‘27.9.16.)'처럼 시행일을 괄호로 못 박은 경우는 씁니다.
  const skip=/접수|신청|모집|공모|입법예고|의견(?:을)?\s*(?:수렴|제출)|개정(?:된|했)|했던|행사|기념/.test(s)||/시행\s*(?:된(?!다)|했|하였|중)/.test(s);
  for(const x of koreanDates(s,item.published)){
   const tail=s.slice(x.end,x.end+60),noted=/시행(?:일)?\s*[(:]\s*$/.test(s.slice(0,x.index)),p=noted?KPHASE[0]:/^\s*(?:\(\s*[^)]{1,6}\)\s*)?(?:0{1,2}\s*시\s*)?(?:부터|에|자로|시행|발효|,)/.test(tail)&&KPHASE.find(([,re])=>re.test(tail));
   if(!p||skip&&!noted||x.date<=item.published||dayDiff(item.published,x.date)>500||out.has(p[0]))continue;
   const tentative=/예정|계획|목표|추진|잠정|전망/.test(tail);
   out.set(p[0],make(src,{category:'정부 정책',eventId:`${src.id==='motir'?'motir':'korea'}:${item.id}:${{시행:'effective',공포:'promulgation',표결:'vote',발표:'announce'}[p[0]]}`,sourceKey:item.id+':'+p[0],title:`${item.title} · ${p[0]}`.slice(0,150),phase:p[0],localDate:x.date,timezone:'Asia/Seoul',countryCode:'KR',confidence:tentative?'잠정':'공식 확정',sectors:[item.ministry],sourceName:src.id==='motir'?'산업통상부 보도자료':item.ministry+' · 정책브리핑',sourceUrl:item.url,evidenceDate:item.published}));
  }
 }
 return [...out.values()];
}
/* ---------- 기존 뉴스 제목 재사용 ---------- */
const SERIES=[[/\bCES\s?(20\d{2}|\d{2})?\b/i,'ces','show'],[/\bGTC\s?(20\d{2}|\d{2})?\b/i,'gtc','show'],[/\bMWC\s?(20\d{2}|\d{2})?\b/i,'mwc','show'],[/\bASCO\s?(20\d{2}|\d{2})?\b/i,'asco','meeting']];
const POLICY=/관세|수출\s?통제|규제|법안|개정안|정책|세제|보조금|금지령|덤핑/,NPHASE=[['시행',/시행|발효|적용/],['표결',/표결/],['공포',/공포/],['발표',/발표|공개/]];
const COUNTRY=[[/美|미국|트럼프|백악관|USTR/,'US'],[/中|중국/,'CN'],[/日|일본/,'JP'],[/EU|유럽/,'EU'],[/정부|국회|산업부|산업통상부|재경부|금융위|한국/,'KR']];
const words=s=>new Set(s.replace(/\[[^\]]*\]|[“”"'‘’…·,.()]/g,' ').replace(/\d{1,2}\s*[월일]|시행|발효|적용|표결|공포|발표|공개|부터|오는|내년|연기|취소/g,' ').split(/\s+/).filter(w=>w.length>1));
const alike=(a,b)=>{const x=words(a),y=words(b),n=[...x].filter(w=>y.has(w)).length;return n/(x.size+y.size-n||1);};
const hash=s=>{let h=2166136261;for(const c of s){h^=c.codePointAt(0);h=Math.imul(h,16777619);}return (h>>>0).toString(36);};
/** 제목에 정확한 날짜·대상·단계가 모두 있을 때만 '언론 보도' 일정으로, 아니면 검토 후보로 돌립니다. saved: 이미 저장된 언론 보도 일정(같은 건의 ID 재사용). */
export function newsEvents(news,saved=[]){
 const src={id:'news',label:'언론 보도'},events=[],candidates=[],review=(n,why)=>candidates.push({headline:n.headline,link:n.link,published:n.published,why});
 for(const n of news||[]){
  const h=String(n?.headline||''),pub=Number.isFinite(Date.parse(n?.published))?zoneDay(n.published):null;if(!pub||!/^https:\/\//.test(n.link||''))continue;
  const series=SERIES.find(([re])=>re.test(h)),policy=POLICY.test(h),phase=NPHASE.find(([,re])=>re.test(h));
  if(!series&&!policy)continue;const status=/연기/.test(h)?'연기':/취소|철회/.test(h)?'취소':'예정',dates=koreanDates(h,pub).filter(d=>d.date>=pub);
  const at={evidenceDate:pub,sourceName:String(n.source||'언론').slice(0,50)+' 보도',sourceUrl:n.link,confidence:'언론 보도',status};
  if(series&&(/개최|개막|열린|열려/.test(h)||status!=='예정')){const y=h.match(series[0])?.[1];if(!y||dates.length!==1){review(n,'EVENT_AMBIGUOUS');continue;}
   const ed=y.length===2?'20'+y:y,id=`${series[1]}:${ed}:${series[2]}`;events.push(make(src,{...at,eventId:id,sourceKey:id,title:`${series[1].toUpperCase()} ${ed}`,series:series[1].toUpperCase(),edition:ed,phase:'개최',localDate:dates[0].date,timezone:'UTC',countryCode:''}));continue;}
  if(!policy||!phase&&status==='예정')continue;
  if(dates.length!==1||dates[0].date===pub||!phase){if(/\d{1,2}\s*월|분기|상반기|하반기|내년/.test(h))review(n,'DATE_AMBIGUOUS');continue;}
  const country=COUNTRY.find(([re])=>re.test(h));if(!country){review(n,'JURISDICTION_UNKNOWN');continue;}
  const same=[...saved,...events].find(e=>e.sourceId==='news'&&e.category==='정부 정책'&&e.phase===phase[0]&&e.countryCode===country[1]&&alike(e.title,h)>=.5);if(same&&events.includes(same))continue;
  const id=same?.eventId||`news:${pub.replaceAll('-','')}:${hash(h)}`;
  events.push(make(src,{...at,category:'정부 정책',eventId:id,sourceKey:id,title:h.slice(0,150),phase:phase[0],localDate:dates[0].date,timezone:country[1]==='US'?'America/New_York':country[1]==='EU'?'Europe/Brussels':country[1]==='CN'?'Asia/Shanghai':country[1]==='JP'?'Asia/Tokyo':'Asia/Seoul',countryCode:country[1]}));
 }
 return {events,candidates:candidates.slice(0,50)};
}
