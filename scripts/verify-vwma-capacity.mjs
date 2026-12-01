// Read stored public diagnostics only; never initiates LS requests or Telegram delivery.
const origin='https://market-note-ls-api.kby0991.workers.dev';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const read=async path=>{const response=await fetch(origin+path,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error('HTTP_'+response.status);return response.json();};
const samples=[];const started=Date.now();
for(let i=0;i<=20;i++){
 const results=await Promise.allSettled(['/api/vwma-scanner','/api/ls-capacity','/api/status'].map(read));
 const [scanner,usage,status]=results.map(r=>r.status==='fulfilled'?r.value:null),rows=scanner?.rows||[];
 const sample={at:new Date().toISOString(),elapsedSeconds:Math.round((Date.now()-started)/1000),cacheMode:scanner?.cacheMode||null,scannerAt:scanner?.asOf||null,candidates:rows.length,attempted:rows.filter(r=>r.lastAttemptAt).length,fresh:rows.filter(r=>r.fresh===true&&Date.now()-Date.parse(r.checkedAt)<=600000).length,quoted:rows.filter(r=>r.fetchedAt&&Date.now()-Date.parse(r.fetchedAt)<=600000).length,complete:rows.filter(r=>['15','60','240','D'].every(f=>r.frames?.[f])).length,errors:rows.filter(r=>Object.keys(r.errors||{}).length).length,errorCounts:Object.fromEntries([...new Set(rows.flatMap(r=>Object.values(r.errors||{})))].map(e=>[e,rows.filter(r=>Object.values(r.errors||{}).includes(e)).length])),lastPass:scanner?.lastPass||null,usage,market:{lastSuccessAt:status?.lastSuccessAt||null,checkedAt:status?.checkedAt||null,error:status?.error||null,stage:status?.stage||null},readErrors:results.map((r,n)=>r.status==='rejected'?{endpoint:n,error:r.reason.message}:null).filter(Boolean)};
 samples.push(sample);console.log('VWMA_CAPACITY_SAMPLE '+JSON.stringify(sample));
 if(i<20)await wait(30000);
}
const first=samples[0],last=samples.at(-1),summary={sampleCount:samples.length,elapsedSeconds:last.elapsedSeconds,firstFresh:first.fresh,lastFresh:last.fresh,maxFresh:Math.max(...samples.map(s=>s.fresh)),lastAttempted:last.attempted,lastQuoted:last.quoted,maxQuoted:Math.max(...samples.map(s=>s.quoted)),candidates:last.candidates,allFiftyQuoted:last.candidates===50&&last.quoted===50,allFiftyFresh:last.candidates===50&&last.fresh===50,marketAdvanced:!!last.market.lastSuccessAt&&last.market.lastSuccessAt!==first.market.lastSuccessAt,lastUsage:last.usage,errorCounts:last.errorCounts};
console.log('VWMA_CAPACITY_RESULT '+JSON.stringify(summary));
// Write measurable outcome. A partial rollout must never pass as full coverage.
if(last.cacheMode!=='incremental'||!summary.allFiftyQuoted||!summary.marketAdvanced)process.exitCode=1;
