import {briefingStocks} from '../shared/market-briefing.mjs';
const num=v=>{const n=Number(String(v??'').replaceAll(',',''));return Number.isFinite(n)&&n>0?n:null;};
export function highlightFromSources(symbol,basic,integration,xml,date){
 if(basic.itemCode!==symbol||integration.itemCode!==symbol||String(basic.localTradedAt).slice(0,10)!==date)return null;
 const info=new Map((integration.totalInfos||[]).map(x=>[x.code,num(x.value)])),high=info.get('highPrice'),high52=info.get('highPriceOf52Weeks'),price=num(basic.closePrice);
 if(!price)return null;
 const rows=[...xml.matchAll(/<item\s+data="([^"]+)"/g)].map(m=>m[1].split('|')).filter(r=>/^\d{8}$/.test(r[0])&&num(r[2]));
 const history=rows.filter(r=>r[0]<=date.replaceAll('-','')),full=rows.length>0&&rows.length<1000&&history.length===rows.length&&history.at(-1)?.[0]===date.replaceAll('-','');
 const highest=full?Math.max(...history.map(r=>num(r[2]))):null;
 return {symbol,date,price,isClosing52WeekHigh:!!high52&&price>=high52,isClosingAllTimeHigh:!!highest&&price>=highest,closingVerified:String(basic.localTradedAt).slice(11,16)>='15:30',isLimitUp:String(basic.compareToPreviousPrice?.code)==='1',is52WeekHigh:!!high&&!!high52&&high>=high52,isAllTimeHigh:!!high&&!!highest&&high>=highest,historyFrom:full?history[0][0]:'',historyTo:full?history.at(-1)[0]:'',source:'네이버증권 · KRX · 신고가는 장중 고가 기준',sourceUrl:'https://stock.naver.com/domestic/stock/'+symbol+'/total'};
}
export async function collectStockHighlights(date,{fetchImpl=fetch}={}){
 async function get(url,json=true){const r=await fetchImpl(url,{signal:AbortSignal.timeout(12000),headers:{'User-Agent':'MarketNote read-only collector'}});if(!r.ok)throw Error('HIGHLIGHT_HTTP');return json?r.json():new TextDecoder('euc-kr').decode(await r.arrayBuffer());}
 const dashboard=await get('https://market-note-ls-api.kby0991.workers.dev/api/dashboard?date='+date);const snap=dashboard.snapshots?.find(s=>s.date===date);if(!snap)return [];
 const eligible=briefingStocks(snap),badgeTargets=eligible.filter(s=>s.changePct>0).sort((a,b)=>b.changePct-a.changePct||b.turnoverKRW-a.turnoverKRW).slice(0,100);
 const targets=[...new Map([...eligible.filter(s=>s.turnoverKRW>=100e8),...badgeTargets].map(s=>[s.symbol,s])).values()],result=[];
 for(let i=0;i<targets.length;i+=4)await Promise.allSettled(targets.slice(i,i+4).map(async s=>{const symbol=s.symbol;try{const [basic,integration,xml]=await Promise.all([get('https://m.stock.naver.com/api/stock/'+symbol+'/basic'),get('https://m.stock.naver.com/api/stock/'+symbol+'/integration'),get('https://fchart.stock.naver.com/sise.nhn?symbol='+symbol+'&timeframe=month&count=1000&requestType=0',false).catch(()=>'')]);const row=highlightFromSources(symbol,basic,integration,xml,date);if(row)result.push(row);}catch{/* No unverified high or price-limit labels. */}}));
 return result;
}

