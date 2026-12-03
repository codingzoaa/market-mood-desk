// Compact shared formatter for GitHub and Cloudflare sector deliveries.
const aliases={
 '사이버보안':['보안주','사이버보안','양자보안','양자암호','정보보안','PQC'],
 '사이버보안·양자보안':['보안주','사이버보안','양자보안','양자암호','PQC'],
 '전력기기':['전력기기','전력설비','변압기','전선주'],
 '연료전지':['연료전지','SOFC','블룸에너지'],
 '데이터센터':['데이터센터','데이터 센터'],
 '반도체':['반도체','HBM','메모리','반도체 장비'],
 '금융·보험':['금융주','보험주','보험사','은행주'],
 '금융·증권':['금융주','은행주','증권주'],
 '조선':['조선주','조선업','선박','조선기자재'],
 '방산':['방산주','방산업','방위산업'],
 '원전':['원전','원자력','SMR'],
 '2차전지':['2차전지','이차전지','배터리','양극재'],
 '제약·바이오':['제약주','바이오주','신약','바이오'],
 '로봇':['로봇주','로봇','자동화']
};
const clean=x=>String(x||'').replace(/<[^>]*>/g,'').replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'").replace(/\s+/g,' ').trim();
const day=x=>{try{return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(x));}catch{return '';}};
const termsFor=g=>[g.name||g.sector,...(aliases[g.name||g.sector]||[])].filter(Boolean);
const relevant=(text,terms)=>terms.some(t=>t.length>=2&&text.toLowerCase().includes(t.toLowerCase()));
const cause=/기대|수주|공급|계약|공시|증설|투자|실적|수출|해킹|정책|확대|승인|도입|금리|배당|수요|훈풍|반등/;
const market=/강세|급등|상승|상한가|반등|수혜|관련주|주가|특징주|株/;
export function sectorReason(date,g,news){
 const terms=termsFor(g),names=g.stocks.map(s=>s.name).filter(n=>n?.length>=2);
 const rows=(news||[]).flatMap(n=>{
  if((n.day||day(n.published||n.pubDate))!==date||!/^https:\/\//.test(n.link||''))return [];
  const headline=clean(n.headline||n.title),description=clean(n.description);
  if(/애프터마켓|시간외|장후/.test(headline))return [];
  if(/다이제스트|인버스|국고채 금리|목표가 상향|장관 표창/.test(headline))return [];
  if((g.name||g.sector)==='원전'&&/복합화력|복합발전|가스터빈|LNG발전/.test(headline)&&!/원전|원자력|SMR/.test(headline))return [];
  const sector=relevant(headline,terms),company=relevant(headline,names);
  if(!sector&&!company)return [];
  if(!market.test(headline)&&!(company&&cause.test(headline)))return [];
  const sentence=description.split(/(?<=[.!?])\s+/).find(s=>cause.test(s)&&(relevant(s,terms)||relevant(s,names)));
  const statement=sentence||headline.replace(/^\[[^\]]+\]\s*/,'').replace(/\s*[-–]\s*(연합뉴스|뉴시스|이데일리|뉴스핌|한국경제|매일경제)$/,'');
  if(!cause.test(statement))return [];
  const scope=sector&&market.test(headline)?'업종 관련 보도: ':'개별 종목 관련 보도: ';
  return [{reason:scope+statement.slice(0,145),link:n.link,score:(sector?10:0)+(sentence?5:0)+(company?2:0)}];
 }).sort((a,b)=>b.score-a.score);
 return rows[0]||{reason:'당일 관련 뉴스에서 직접 상승 촉매 확인 불가.',link:null};
}
export function compactSectorReport(date,groups,news){
 const parts=[date+' 강세 섹터',''];
 if(!groups.length)parts.push('동반 상승 조건을 충족한 섹터 없음.');
 const evidence=[];
 for(const [i,g] of groups.entries()){
  const stocks=[...g.stocks].filter(s=>s.changePct>0).sort((a,b)=>b.changePct-a.changePct).slice(0,3);
  const names=stocks.map(s=>s.name+' +'+s.changePct.toFixed(2).replace(/0+$/,'').replace(/\.$/,'')+'%').join(', ');
  const matched=sectorReason(date,g,news);
  parts.push((i+1)+'. '+(g.name||g.sector)+': '+names,'상승 이유: '+matched.reason,'');
  if(matched.link)evidence.push({sector:g.name||g.sector,url:matched.link});
 }
 parts.push('※ LS 거래대금 상위 표본 · 평균 상승률 순 · 거래소 공식 업종지수 등락률이 아님.');
 return {text:parts.join('\n'),evidence};
}
