import {krxDayStatus} from './krx-calendar.mjs';
import {marketSession,minutes} from './market-session.mjs';
import {fmtMarketTime} from './market-time.mjs';
export function sectorReviewState(date,{registered=false,pending=false,now=new Date()}={}){
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(now);
 if(registered&&date<=today)return '마감 확정';
 const day=krxDayStatus(date);if(day==='holiday'||day==='weekend')return '휴장';if(day==='unknown')return '휴장 일정 확인 필요';
 if(date>today)return '예정';
 if(date===today)return minutes(fmtMarketTime(now.toISOString(),'time').replace(':',''))>=minutes(marketSession(date).close)?'검증 대기':'리뷰 예정';
 return pending?'검증 대기':'자료 없음';
}
