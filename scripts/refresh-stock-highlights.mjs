import {collectStockHighlights} from './stock-highlights.mjs';
import {briefingDay} from '../shared/market-briefing.mjs';
import {briefingSignature} from '../worker/market-briefing.mjs';
const now=new Date(),date=briefingDay(now),token=String((process.env.INTERNAL_SIGNING_KEY||process.env.TELEGRAM_BOT_TOKEN)||'').trim();
if(!token)throw Error('HIGHLIGHT_SIGNING_KEY_MISSING');
let ready=false;
for(let attempt=0;attempt<24;attempt++){
 try{const check=await fetch('https://market-note-ls-api.kby0991.workers.dev/api/market-briefing?date='+date,{signal:AbortSignal.timeout(12000)});if(check.ok&&(await check.json()).closingHighlightVersion===1){ready=true;break;}}catch{}
 await new Promise(resolve=>setTimeout(resolve,5000));
}
if(!ready)throw Error('HIGHLIGHT_DEPLOYMENT_NOT_READY');
const stockHighlights=await collectStockHighlights(date);if(!stockHighlights.length)throw Error('HIGHLIGHTS_NO_VERIFIED_QUOTES');
const body=JSON.stringify({schemaVersion:1,kind:'stock-highlights',date,retrievedAt:new Date().toISOString(),stockHighlights,news:[],events:[]});
const time=String(Date.now()),nonce=crypto.randomUUID(),signature=await briefingSignature(token,time,nonce,body);
const r=await fetch('https://market-note-ls-api.kby0991.workers.dev/internal/market-briefing',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json','X-Market-Time':time,'X-Market-Nonce':nonce,'X-Market-Signature':signature},body});
if(!r.ok)throw Error('HIGHLIGHT_STORE_'+r.status);console.log('STOCK_HIGHLIGHTS_STORED '+JSON.stringify(await r.json()));
const check=await fetch('https://market-note-ls-api.kby0991.workers.dev/api/market-briefing?date='+date,{signal:AbortSignal.timeout(15000)}),verified=await check.json();
if(!check.ok||verified.date!==date||!verified.stockHighlightsUpdatedAt||Date.parse(verified.stockHighlightsUpdatedAt)<Date.parse(JSON.parse(body).retrievedAt))throw Error('HIGHLIGHT_READBACK');
console.log('STOCK_HIGHLIGHTS_VERIFIED '+JSON.stringify({date,labels:verified.stockHighlights.length,telegramSent:false}));
