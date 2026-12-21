import {createHmac} from 'node:crypto';
const root='https://market-note-ls-api.kby0991.workers.dev';
const time=String(Date.now()),signature=createHmac('sha256',(process.env.INTERNAL_SIGNING_KEY||process.env.TELEGRAM_BOT_TOKEN).trim()).update('market-note/investor-daily/v1|POST|'+time).digest('hex');
const r=await fetch(root+'/internal/investor-daily',{method:'POST',headers:{'X-Investor-Time':time,'X-Investor-Signature':signature},signal:AbortSignal.timeout(150000)});
if(!r.ok)throw Error('INTEGRATED_INVESTOR_INITIALIZATION_'+r.status);
const data=await r.json();console.log('INTEGRATED_INVESTOR_VERIFICATION '+JSON.stringify(data));
if(data.scope!=='KRX+NXT')throw Error('INTEGRATED_SCOPE_MISSING');
if(!data.counts?.KOSPI||!data.counts?.KOSDAQ)console.log('INTEGRATED_HISTORY_WAITING: unverified KRX records remain excluded');
