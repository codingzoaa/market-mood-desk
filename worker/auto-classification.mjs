import {verifyAny,signingKeys} from './signing-keys.mjs';
import {classifyLsThemes,loadLsThemes,canUseLsThemes} from './ls-theme-classification.mjs';
import catalog from '../src/data/stock-map.json' with {type:'json'};
import {readStockRegistry} from './stock-registry.mjs';
import {KIND_SOURCE,parseKindCompanies,resolveListedIssuer,verifyKindIdentity} from './stock-verification.mjs';
import {classificationQueue,CLASSIFICATION_INTERVAL} from './auto-classification-model.mjs';
const DATA='stock-map:auto-classified',STATUS='stock-map:auto-classification-status',LEASE='stock-map:auto-classification-lease';
const get=async(env,key)=>{const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(key).first();return row?JSON.parse(row.payload):null;};
const put=(env,key,value)=>env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(key,JSON.stringify(value)).run();
export function decodeKindListing(bytes){
 const data=new Uint8Array(bytes);try{return new TextDecoder('utf-8',{fatal:true}).decode(data);}catch{}
 // CP949 adds euro and registered-sign cells absent from some ICU EUC-KR
 // tables. Preserve those valid source characters as HTML entities.
 const out=[];for(let i=0;i<data.length;i++){const b=data[i],next=data[i+1];if(b===0xa2&&(next===0xe6||next===0xe7)){out.push(...new TextEncoder().encode(next===0xe6?'&#8364;':'&#174;'));i++;}else{out.push(b);if(b>=0x81&&b<=0xfe&&i+1<data.length)out.push(data[++i]);}}
 return new TextDecoder('euc-kr',{fatal:true}).decode(new Uint8Array(out));
}
export async function readAutoClassificationStatus(env){return {...(await get(env,STATUS)||{status:'waiting',intervalSeconds:CLASSIFICATION_INTERVAL/1000}),lsThemeVersion:2};}
async function currentQuotes(env){const latest=await env.DB.prepare('SELECT payload FROM snapshots ORDER BY date DESC LIMIT 1').first();const prefix='session-leaders:'+new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());const sessions=await env.DB.prepare('SELECT payload FROM state WHERE id >= ? AND id < ?').bind(prefix+':',prefix+';').all();return [...(latest?JSON.parse(latest.payload).stocks:[]),...sessions.results.flatMap(row=>JSON.parse(row.payload).stocks||[])];}
export async function autoClassifyPending(env,{now=new Date(),fetcher=fetch,readRegistry=readStockRegistry,quotes=currentQuotes,minRows=2000,force=false,themeLookup=loadLsThemes}={}){
 const stamp=now.getTime(),slot=Math.floor(stamp/CLASSIFICATION_INTERVAL),checkedAt=now.toISOString();
 const acquired=await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload WHERE CAST(state.payload AS INTEGER) < ? RETURNING id').bind(LEASE,String(stamp+120000),stamp).first();if(!acquired)return {status:'busy'};
 let stage='LOAD';
 try{
 const last=await get(env,STATUS);if(!force&&last?.slot===slot)return {status:'already_checked'};
 const saved=await get(env,DATA)||{entries:[]},registry=await readRegistry(env),queue=classificationQueue(registry.entries,await quotes(env),saved.entries,catalog.map(row=>row.symbol));
 const base={slot,checkedAt,intervalSeconds:CLASSIFICATION_INTERVAL/1000,nextCheckAt:new Date((slot+1)*CLASSIFICATION_INTERVAL).toISOString(),pending:queue.length,sourceUrl:KIND_SOURCE,classificationSource:'LS t1532 · KIND 회사 식별 대조'};
 if(!queue.length){await put(env,STATUS,{...base,status:'idle',examined:0,classified:0});return {status:'idle'};}
 await put(env,STATUS,{...base,status:'checking',examined:0,classified:0});
 stage='FETCH_LISTING';
 const response=await fetcher(KIND_SOURCE,{redirect:'error',signal:AbortSignal.timeout(20000),headers:{Accept:'text/html'}});if(!response.ok)throw Error('OFFICIAL_LISTING_HTTP_'+response.status);
 if(Number(response.headers.get('content-length'))>6000000)throw Error('OFFICIAL_LISTING_TOO_LARGE');const bytes=await response.arrayBuffer();if(bytes.byteLength>6000000)throw Error('OFFICIAL_LISTING_TOO_LARGE');stage='DECODE_LISTING';const html=decodeKindListing(bytes);
 stage='VERIFY_LISTING';
 const issuers=parseKindCompanies(html,{minRows}),byCode=new Map(issuers.map(row=>[row.symbol,row])),batch=queue.slice(0,10),entries=new Map(saved.entries.map(row=>[row.symbol,row]));let classified=0;
 const verified=batch.map(stock=>verifyKindIdentity(stock,resolveListedIssuer(stock,byCode),checkedAt));
 const lsTargets=verified.filter(canUseLsThemes).sort((a,b)=>Date.parse(entries.get(a.symbol)?.lsAttemptAt||0)-Date.parse(entries.get(b.symbol)?.lsAttemptAt||0)||a.symbol.localeCompare(b.symbol)).slice(0,10);
 let lsThemes=new Map(),lsError=null;try{lsThemes=await themeLookup(env,lsTargets);}catch(e){lsError=/^[A-Z0-9_]+$/.test(String(e?.code||e?.message))?String(e.code||e.message):'LS_THEME_UNAVAILABLE';}
 const lsTried=new Set(lsTargets.map(row=>row.symbol));
 for(const row of verified){const result=classifyLsThemes(row,lsThemes.get(row.symbol),checkedAt);if(result.verification.status==='verified')classified++;entries.set(row.symbol,{...result,...(entries.get(row.symbol)?.lsAttemptAt?{lsAttemptAt:entries.get(row.symbol).lsAttemptAt}:{}),...(lsTried.has(row.symbol)?{lsAttemptAt:checkedAt}:{}),lastAttemptAt:checkedAt,nextRetryAt:new Date(stamp+CLASSIFICATION_INTERVAL).toISOString()});}
 stage='STORE_CLASSIFICATIONS';
 await put(env,DATA,{version:1,checkedAt,entries:[...entries.values()].slice(-5000)});await put(env,STATUS,{...base,status:'ready',examined:batch.length,classified,pending:queue.length-classified,lsExamined:lsTargets.length,lsReceived:lsThemes.size,lsError,listingCount:issuers.length});return {status:'ready',examined:batch.length,classified};
 }catch(e){await put(env,STATUS,{slot,checkedAt,status:'delayed',stage,errorType:['TypeError','RangeError','Error','AbortError','TimeoutError'].includes(e?.name)?e.name:'Error',intervalSeconds:CLASSIFICATION_INTERVAL/1000,nextCheckAt:new Date((slot+1)*CLASSIFICATION_INTERVAL).toISOString(),error:/^[A-Z0-9_]+$/.test(String(e?.message))?e.message:'OFFICIAL_CLASSIFICATION_FAILED'});return {status:'delayed'};
 }finally{await env.DB.prepare('UPDATE state SET payload=? WHERE id=? AND payload=?').bind('0',LEASE,String(stamp+120000)).run();}
}
const authInput=time=>new TextEncoder().encode('market-note/auto-classification/v1|POST|'+time);
export async function handleAutoClassification(request,env,now=new Date()){
 const reply=(body,status)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 if(request.method!=='POST'||request.headers.has('origin'))return reply({error:'NOT_ALLOWED'},403);
 const time=request.headers.get('X-Classification-Time'),signature=request.headers.get('X-Classification-Signature');
 if(!signingKeys(env).length||!/^\d{13}$/.test(time||'')||Math.abs(now.getTime()-Number(time))>300000||!/^[a-f0-9]{64}$/.test(signature||''))return reply({error:'AUTH_REQUIRED'},401);
  if(!await verifyAny(env,k=>crypto.subtle.importKey('raw',new TextEncoder().encode(k),{name:'HMAC',hash:'SHA-256'},false,['verify']),Uint8Array.from(signature.match(/../g).map(pair=>parseInt(pair,16))),authInput(time)))return reply({error:'AUTH_REQUIRED'},401);
 const result=await autoClassifyPending(env,{now,force:true});return reply({...result,state:await readAutoClassificationStatus(env)},result.status==='delayed'?503:200);
}


