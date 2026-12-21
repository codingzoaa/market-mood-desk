import {collectGlobalQuotes} from '../shared/global-fetch.mjs';
import {globalQuoteSources} from '../shared/market-indicator-quotes.mjs';
import {marketIndicatorSignature} from '../worker/market-indicators.mjs';
const secret=(process.env.INTERNAL_SIGNING_KEY||process.env.TELEGRAM_BOT_TOKEN)?.trim();if(!secret)throw Error('MARKET_FEED_SECRET_REQUIRED');
const {rows,errors}=await collectGlobalQuotes();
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
if(!check.ok||!(Date.parse(verified.retrievedAt)>=Date.parse(retrievedAt))||!verified.rows?.length)throw Error('MARKET_READBACK_FAILED');
console.log('MARKET_INDICATOR_VERIFIED '+JSON.stringify({retrievedAt:verified.retrievedAt,available:verified.rows.length,provider:verified.provider,samples:verified.rows.map(r=>({id:r.id,asOf:r.asOf,points:r.series.length})),telegramSent:false}));
