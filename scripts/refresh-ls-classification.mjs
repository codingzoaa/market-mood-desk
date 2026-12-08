import {createHmac} from 'node:crypto';
const token=String(process.env.TELEGRAM_BOT_TOKEN||'').trim();if(!token)throw Error('CLASSIFICATION_SIGNING_KEY_MISSING');
const base='https://market-note-ls-api.kby0991.workers.dev';
let ready=false;for(let i=0;i<30;i++){try{const r=await fetch(base+'/api/auto-classification-status',{signal:AbortSignal.timeout(12000)});if(r.ok&&(await r.json()).lsThemeVersion===1){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,5000));}if(!ready)throw Error('LS_CLASSIFICATION_DEPLOY_NOT_READY');
for(let batch=0;batch<8;batch++){
 const time=String(Date.now()),signature=createHmac('sha256',token).update('market-note/auto-classification/v1|POST|'+time).digest('hex');
 const r=await fetch(base+'/internal/auto-classification',{method:'POST',headers:{'X-Classification-Time':time,'X-Classification-Signature':signature},signal:AbortSignal.timeout(60000)}),d=await r.json();
 if(!r.ok)throw Error('CLASSIFICATION_BATCH_'+r.status);const s=d.state||{};
 console.log('LS_CLASSIFICATION_BATCH '+JSON.stringify({batch:batch+1,status:d.status,examined:s.examined,classified:s.classified,pending:s.pending,lsExamined:s.lsExamined,lsReceived:s.lsReceived}));
 if(d.status==='idle'||s.pending===0)break;if(d.status==='busy'){await new Promise(r=>setTimeout(r,5000));continue;}if(s.lsExamined>0&&!s.lsReceived)throw Error('LS_CLASSIFICATION_NO_THEME_RESPONSE');
}
