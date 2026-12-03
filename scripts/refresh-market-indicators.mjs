import {globalQuoteSources,normalizeGlobalChart} from '../shared/market-indicator-quotes.mjs';
import {marketIndicatorSignature} from '../worker/market-indicators.mjs';
const secret=process.env.TELEGRAM_BOT_TOKEN?.trim();if(!secret)throw Error('MARKET_FEED_SECRET_REQUIRED');
const rows=[],errors=[];let rateLimited=false;
for(let offset=0;offset<globalQuoteSources.length;offset+=3){
 const results=await Promise.allSettled(globalQuoteSources.slice(offset,offset+3).map(async source=>{
  if(rateLimited)throw Error('RATE_LIMIT');const r=await fetch('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(source.symbol)+'?interval=5m&range=1d',{redirect:'error',signal:AbortSignal.timeout(18000)});
  if(r.status===429){rateLimited=true;throw Error('RATE_LIMIT');}if(!r.ok)throw Error('HTTP_'+r.status);
  return normalizeGlobalChart(await r.json(),source);
 }));
 for(let i=0;i<results.length;i++){const r=results[i],id=globalQuoteSources[offset+i].id;if(r.status==='fulfilled')rows.push(r.value);else errors.push({id,error:/^(HTTP_\d+|RATE_LIMIT|QUOTE_[A-Z_]+|YIELD_UNIT)$/.test(r.reason?.message||'')?r.reason.message:'SOURCE_UNAVAILABLE'});}
}
const retrievedAt=new Date().toISOString(),observationDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date(retrievedAt));
console.log('MARKET_INDICATOR_FETCH '+JSON.stringify({observationDate,fetched:rows.length,total:globalQuoteSources.length,errors}));
const body=JSON.stringify({schemaVersion:1,observationDate,retrievedAt,rows});let accepted=false;
for(let attempt=0;attempt<20;attempt++){
 const time=String(Date.now()),nonce=crypto.randomUUID(),signature=await marketIndicatorSignature(secret,time,nonce,body);
 const r=await fetch('https://market-note-ls-api.kby0991.workers.dev/internal/market-indicators',{method:'POST',headers:{'Content-Type':'application/json','X-Market-Time':time,'X-Market-Nonce':nonce,'X-Market-Signature':signature},body,redirect:'error',signal:AbortSignal.timeout(20000)});
 const d=await r.json().catch(()=>({}));if(r.ok){console.log('MARKET_INDICATOR_STORED '+JSON.stringify(d));accepted=true;break;}if(![404,405,503].includes(r.status))throw Error('MARKET_STORE_'+r.status+'_'+(d.error||'FAILED'));await new Promise(r=>setTimeout(r,5000));
}
if(!accepted)throw Error('MARKET_FEED_NOT_DEPLOYED');if(!rows.length)throw Error('ALL_MARKET_SOURCES_UNAVAILABLE');
const check=await fetch('https://market-note-ls-api.kby0991.workers.dev/api/market-indicators?date='+observationDate,{redirect:'error',signal:AbortSignal.timeout(15000)});const verified=await check.json();
if(!check.ok||verified.retrievedAt!==retrievedAt||!verified.rows?.length)throw Error('MARKET_READBACK_FAILED');
console.log('MARKET_INDICATOR_VERIFIED '+JSON.stringify({retrievedAt:verified.retrievedAt,available:verified.rows.length,provider:verified.provider,samples:verified.rows.map(r=>({id:r.id,asOf:r.asOf,points:r.series.length})),telegramSent:false}));
