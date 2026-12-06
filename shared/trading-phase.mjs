export function tradingPhase(now=new Date()){
 const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',hour12:false}).format(now));
 return hour<9?'pre':hour<16?'regular':'after';
}
