// Provider directory, not a claim that every provider contributed to every value.
export const dataSources=Object.freeze({
 ls:{label:'LS증권',url:'https://openapi.ls-sec.co.kr/'},
 krx:{label:'KRX',url:'https://data.krx.co.kr/'},
 nxt:{label:'NXT',url:'https://www.nextrade.co.kr/'},
 kind:{label:'KIND',url:'https://kind.krx.co.kr/'},
 naver:{label:'네이버증권',url:'https://finance.naver.com/'},
 wise:{label:'WiseReport',url:'https://comp.wisereport.co.kr/wiseCalendar/EarningsReleaseMonthlyView.aspx'},
 bls:{label:'BLS',url:'https://www.bls.gov/schedule/'},
 bea:{label:'BEA',url:'https://www.bea.gov/news/schedule'},
 bok:{label:'한국은행',url:'https://www.bok.or.kr/'},
 yahoo:{label:'Yahoo Finance',url:'https://finance.yahoo.com/'}
});
const groups={overview:['ls','krx','nxt','naver'],briefing:['ls','krx','naver','kind','wise','bls','bea','bok','yahoo'],flows:['ls','krx','nxt'],events:['kind','wise','bls','bea','bok'],account:['ls']};
export function sourcesForView(view){return (groups[view]||['ls','krx','naver']).map(id=>({id,...dataSources[id]}));}
export function dataDeliveryNotice({demo=false,failed=false,asOf}={}){
 if(demo)return '가상 예시 · 실제 시세가 아닙니다';
 if(failed)return '연결 지연 · 마지막 정상 자료를 표시할 수 있습니다';
 if(!asOf||!Number.isFinite(Date.parse(asOf)))return '기준 시각 미확인 · 출처별 수집 상태를 확인하세요';
 return '출처별 수집 주기·지연이 다르며 실시간 시세를 보장하지 않습니다';
}
