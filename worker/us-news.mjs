// 미국 시장 뉴스: 외신 원문 헤드라인을 Google News RSS(검색), Yahoo Finance·CNBC·MarketWatch 공개 RSS에서 받습니다.
// 키나 가입이 필요 없는 공개 RSS만 씁니다. 미국 장 전후(ET 06~18시, 평일)는 20분, 그 밖에는 60분에 한 번만 받습니다.
const KEY='us-news:v1';
const UA={headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',Accept:'application/rss+xml,application/xml,text/xml'},redirect:'follow'};
export const US_NEWS_FEEDS=[
 {id:'google',url:'https://news.google.com/rss/search?q='+encodeURIComponent('(stocks OR "stock market" OR "Wall Street" OR Nasdaq OR "S&P 500" OR "Dow Jones" OR "Federal Reserve" OR Treasury yields) when:1d')+'&hl=en-US&gl=US&ceid=US:en'},
 {id:'yahoo',url:'https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EGSPC,%5EIXIC,%5EDJI,NVDA,AAPL,MSFT,TSLA&region=US&lang=en-US'},
 {id:'cnbc',url:'https://www.cnbc.com/id/20910258/device/rss/rss.html'},
 {id:'marketwatch',url:'https://feeds.content.dowjones.io/public/rss/mw_marketpulse'}];
// 이름이 알려진 외신만 남깁니다 (Google News 검색 결과에는 블로그·보도자료도 섞입니다).
export const US_OUTLETS=['Reuters','Bloomberg','CNBC','The Wall Street Journal','WSJ','Financial Times','MarketWatch',"Barron's",'Yahoo Finance','Associated Press','AP News','The New York Times','Fox Business','CNN','Business Insider','Axios','Forbes','Investopedia','The Economist','Fortune','Politico','The Washington Post','Investor\'s Business Daily','Morningstar','Nasdaq','Zacks','Motley Fool','The Motley Fool','Benzinga','Seeking Alpha','Kiplinger','Al Jazeera','BBC','The Guardian'];
const clean=s=>String(s??'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;|&#39;|&#x27;/g,"'").replace(/&#x([0-9a-f]+);/gi,(_,h)=>String.fromCodePoint(parseInt(h,16))).replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(+d)).replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
const tag=(s,n)=>s.match(new RegExp('<'+n+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+n+'>','i'))?.[1]||'';
const outlet=n=>{const v=String(n||'').trim();return US_OUTLETS.find(o=>o.toLowerCase()===v.toLowerCase())||null;};
// 시장 조사 보고서 광고, 보도자료, 낚시성 투자 칼럼은 뺍니다.
export const US_JUNK=/(market (report|research|size|opportunit)|business report|industry (report|analysis)|forecast (to|through) 20\d\d|\b20\d\d-20\d\d\b|to showcase|own share|announces|press release|webinar|conference call|retire|\bRMDs?\b|social security|401\(k\)|\bmy (wife|husband|son|daughter|mother|father|parents)\b|\bI['’]m\b|\bI (retired|wish)|^(prediction|opinion):|^(why|is|are|should you|what could|buying|can)\b|^\d+ (stocks?|reasons|investing|things)\b|\bis (it|nvidia|\w+ stock) a buy\b|\$\d[\d,]* investment)/i;
const DEFSRC={yahoo:'Yahoo Finance',cnbc:'CNBC',marketwatch:'MarketWatch'};
const okLink=u=>{try{const x=new URL(u);return x.protocol==='https:'&&!x.username&&!x.password?x.href:null;}catch{return null;}};
/** RSS 한 개를 {headline, published, source, provider, link} 목록으로 바꿉니다. */
export function parseUSFeed(xml,id){
 if(typeof xml!=='string'||xml.length>5e6||!/<rss[\s>]/i.test(xml))throw Error('US_NEWS_INVALID_RSS');
 const out=[];
 for(const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)){
  const it=m[1];let headline=clean(tag(it,'title')),published=clean(tag(it,'pubDate')),link=okLink(clean(tag(it,'link')));
  if(!headline||!link||!Number.isFinite(Date.parse(published)))continue;
  let source;
  if(id==='google'){source=outlet(clean(tag(it,'source')));if(!source)continue;headline=headline.replace(new RegExp('\\s+-\\s+'+source.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$','i'),'');}
  else source=outlet(clean(tag(it,'source')))||DEFSRC[id]||'Yahoo Finance';
  if(headline.length<12||US_JUNK.test(headline))continue;
  out.push({headline:headline.slice(0,300),published:new Date(Date.parse(published)).toISOString(),source,provider:id==='google'?'Google News':DEFSRC[id],link});
 }
 return out;
}
const norm=t=>t.toLowerCase().replace(/[^a-z0-9]+/g,'');
/** 새 기사와 저장된 기사를 합칩니다: 같은 링크·같은 제목은 하나로, 36시간 지난 기사는 버리고 최신 200건만 둡니다. */
export function mergeUSNews(old,fresh,now=new Date()){
 const seen=new Set(),out=[];
 for(const r of [...fresh,...(old||[])].sort((a,b)=>Date.parse(b.published)-Date.parse(a.published))){
  if(US_JUNK.test(r.headline))continue;const t=Date.parse(r.published);if(!(t>+now-36*36e5&&t<+now+10*60000))continue;
  const k=norm(r.headline);if(seen.has(k)||seen.has(r.link))continue;seen.add(k);seen.add(r.link);out.push(r);
 }
 return out.slice(0,200);
}
const etParts=now=>{const f=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));return {wd:f.weekday,t:+f.hour*60+ +f.minute};};
export const usNewsDue=(now,last)=>{const e=etParts(now),busy=!['Sat','Sun'].includes(e.wd)&&e.t>=360&&e.t<1080;return !last||+now-Date.parse(last)>=(busy?20:60)*60000-30000;};
const read=async env=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(KEY).first();return r?JSON.parse(r.payload):null;};
export async function collectUSNews(env,now=new Date(),fetch=globalThis.fetch){
 if(!env.DB)return null;const old=await read(env);if(!usNewsDue(now,old?.fetchedAt))return null;
 const got=[],errors=[];
 for(const f of US_NEWS_FEEDS){try{const r=await fetch(f.url,{...UA,signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HTTP_'+r.status);got.push(...parseUSFeed(await r.text(),f.id));}catch(e){errors.push({id:f.id,error:/^(HTTP_\d+|US_NEWS_[A-Z_]+)$/.test(e?.message||'')?e.message:'SOURCE_UNAVAILABLE'});}}
 const items=mergeUSNews(old?.items,got,now);
 const value={schemaVersion:1,fetchedAt:now.toISOString(),updatedAt:got.length?now.toISOString():old?.updatedAt||null,sources:['Google News','Yahoo Finance','CNBC','MarketWatch'],errors,items};
 await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(KEY,JSON.stringify(value)).run();
 return {count:got.length,errors};
}
export async function readUSNews(env){const v=await read(env);return v?{updatedAt:v.updatedAt,sources:v.sources,errors:v.errors,items:v.items}:{updatedAt:null,sources:['Google News','Yahoo Finance'],errors:[],items:[]};}
