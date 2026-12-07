// Headline relevance only: a high score is not proof of the cause of a price move.
const ROUNDUP=/인기검색|검색\s*(?:상위|순위)|(?:매수|매도)체결\s*상위|거래(?:량|대금)\s*상위|(?:상승률|하락률|등락률)\s*(?:상위|순위)|특징종목\s*요약/;
const CATALYST=/실적|영업이익|순이익|매출|흑자|적자|수주|공급\s*계약|공급계약|계약\s*체결|특허|승인|허가|임상|인수|합병|투자\s*유치|투자유치|유상증자|무상증자|자사주|배당|소각|상장폐지|거래정지|횡령|배임|소송|리콜|규제|관세|정책|수출|증설|감산|생산|출시|개발|협력|공시|공급|수요/;
const MOVE=/특징주|급등|급락|상한가|하한가|강세|약세|상승|하락|반등|신고가|신저가/;
const LINK=/영향|기대|우려|수혜|악재|호재|여파|때문|소식|따라|힘입|덕분|부각|전망/;
export function stockNewsPriority(headline){
 const title=String(headline||'');if(ROUNDUP.test(title))return 0;
 const catalyst=CATALYST.test(title),move=MOVE.test(title),link=LINK.test(title);
 return catalyst&&(move||link)?4:catalyst?3:move&&link?2:1;
}
export function sortStockNews(items){return [...items].sort((a,b)=>stockNewsPriority(b.headline)-stockNewsPriority(a.headline)||(Date.parse(b.published)||0)-(Date.parse(a.published)||0));}
const DISCLOSURE=/공시|잠정\s*실적|결정\s*공시|주요사항보고서|사업보고서|분기보고서|반기보고서|단일판매|공급계약\s*체결|자기주식|유상증자|무상증자|현금.*배당|조회공시/;
export function stockNewsRelevance(article,{symbol,name}){
 const title=String(article.headline||'');if(ROUNDUP.test(title))return 0;
 const named=!!name&&title.toLocaleLowerCase().includes(name.toLocaleLowerCase());
 const codes=Array.isArray(article.symbols)?[...new Set(article.symbols)]:[];
 const single=codes.length===1&&codes[0]===symbol;
 if(!named&&!single)return 0;
 return (named?100:50)+(DISCLOSURE.test(title)?20:0)+stockNewsPriority(title);
}
export function stockNewsKind(article){return DISCLOSURE.test(article.headline)?'공시 관련':stockNewsPriority(article.headline)>=2?'주요 이슈':'관련 기사';}
export function relevantStockNews(items,stock){return items.filter(n=>stockNewsRelevance(n,stock)>0).sort((a,b)=>stockNewsRelevance(b,stock)-stockNewsRelevance(a,stock)||(Date.parse(b.published)||0)-(Date.parse(a.published)||0));}
