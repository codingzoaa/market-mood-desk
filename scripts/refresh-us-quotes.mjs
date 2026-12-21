import {fetchUSQuotes,usQuotesSignature,usQuoteSources} from '../worker/us-quotes.mjs';
// Pulse US view: big tech, S&P sector ETFs, VIX and daily USD/KRW + VIX history. No notifications.
const secret=(process.env.INTERNAL_SIGNING_KEY||process.env.TELEGRAM_BOT_TOKEN)?.trim();if(!secret)throw Error('MARKET_FEED_SECRET_REQUIRED');
const API='https://market-note-ls-api.kby0991.workers.dev';
const old=await fetch(API+'/api/us-quotes',{redirect:'error',signal:AbortSignal.timeout(15000)}).then(r=>r.ok?r.json():null).catch(()=>null);
const data=await fetchUSQuotes(globalThis.fetch,new Date(),old);
console.log('US_QUOTES_FETCH '+JSON.stringify({fetched:data.rows.length,total:usQuoteSources.length,daily:!!data.daily,errors:data.errors}));
if(!data.rows.length&&!data.daily)throw Error('ALL_US_SOURCES_UNAVAILABLE');
const body=JSON.stringify(data);let ok=false;
for(let attempt=0;attempt<40;attempt++){const time=String(Date.now()),nonce=crypto.randomUUID(),signature=await usQuotesSignature(secret,time,nonce,body);
 const r=await fetch(API+'/internal/us-quotes',{method:'POST',headers:{'Content-Type':'application/json','X-Market-Time':time,'X-Market-Nonce':nonce,'X-Market-Signature':signature},body,redirect:'error',signal:AbortSignal.timeout(20000)});
 const d=await r.json().catch(()=>({}));if(r.ok){console.log('US_QUOTES_STORED '+JSON.stringify(d));ok=true;break;}if(![404,405,503].includes(r.status))throw Error('US_QUOTES_STORE_'+r.status+'_'+(d.error||'FAILED'));await new Promise(r=>setTimeout(r,5000));}
if(!ok)throw Error('US_QUOTES_NOT_DEPLOYED');
