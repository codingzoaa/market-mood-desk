import {wakeMonitor} from './push.mjs';
import {publicAccountMode,publicAccountFetch} from './public-app.mjs';
import {guardStatus,guardSave,guardReset,pollGuard} from './loss-guard.mjs';
import {journalHistory} from './journal-history.mjs';
import {priorJournalOnce} from './prior-once.mjs';
import {visibleJournal} from './t0150.mjs';
import {ordinaryLedgerToTrade,ORDINARY_MAPPING_VERSION} from './ordinary-trades.mjs';
import {loadLedger} from './ledger-store.mjs';
import {readLedgerRules,ledgerToTrade} from './cdpcq04700.mjs';
import {authenticate,browserLogin,check,privateHeaders} from './security.mjs';
import {loadTrades,readState} from './store.mjs';
import {reviewedContract} from './provider.mjs';
import {runScheduledAccountSync,accountSyncWindow} from './sync.mjs';
import {checkAccountConnection} from './connection.mjs';
import {analyzeAccount} from '../../src/account/analysis.ts';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...privateHeaders,'Content-Type':'application/json; charset=utf-8'}});
export function accountWorker({sessionFactory,verify=authenticate}={}){return {
 async fetch(request,env,ctx){
  if(publicAccountMode(env))return publicAccountFetch(request,env,sessionFactory);
  try{await verify(request,env,fetch,Date.now(),ctx);}catch(error){
   const reason=['AUTH_NOT_CONFIGURED','AUTH_APPLICATION_MISMATCH','AUTH_OWNER_MISMATCH','AUTH_UNAVAILABLE'].includes(error?.message)?error.message:'AUTH_TOKEN_REJECTED';
   return browserLogin(request,env)||json({error:'AUTHENTICATION_REQUIRED',reason},401);
  }
  const url=new URL(request.url);
  if(request.method==='POST'){
   if(!['/api/sync','/api/connection-test','/api/journal-previous','/api/lossguard/poll','/api/lossguard/settings','/api/lossguard/reset'].includes(url.pathname))return json({error:'NOT_FOUND'},404);
   if(request.headers.get('Origin')!==url.origin||request.headers.get('Sec-Fetch-Site')==='cross-site'||request.headers.get('Content-Type')!=='application/json')return json({error:'REQUEST_REJECTED'},403);
   if(url.pathname.startsWith('/api/lossguard/')){
    try{
     const body=await request.text();if(body.length>4096)return json({error:'REQUEST_TOO_LARGE'},413);const input=JSON.parse(body);
     if(url.pathname==='/api/lossguard/settings')return json({settings:await guardSave(env,input)});
     if(url.pathname==='/api/lossguard/reset')return json(await guardReset(env));
     const result=await pollGuard(env,sessionFactory);return json(result,result.error?503:200);
    }catch{return json({error:'GUARD_REQUEST_FAILED'},400);}
   }
   if(url.pathname==='/api/journal-previous'){
    if(env.ENABLE_T0150!=='true'||!env.JOURNAL_BACKFILL_DATE)return json({error:'JOURNAL_DISABLED'},409);
    ctx.waitUntil(priorJournalOnce({...env,ACCOUNT_PRIOR_ONCE_DATE:env.JOURNAL_BACKFILL_DATE,ACCOUNT_PRIOR_ONCE_EXPIRES:new Date(Date.now()+300000).toISOString()},sessionFactory).catch(()=>{}));return json({accepted:true},202);
   }
   if(url.pathname==='/api/connection-test'){
    try{const result=await checkAccountConnection(env,sessionFactory);return json(result,result.ok?200:409);}catch{return json({ok:false,error:'ACCOUNT_CONNECTION_UNAVAILABLE'},503);}
   }
   if(env.ENABLE_ACCOUNT_SYNC!=='true')return json({error:'SYNC_DISABLED'},409);
   if(!accountSyncWindow(env))return json({error:'ACCOUNT_SYNC_WINDOW_CLOSED'},409);
   try{reviewedContract(env);}catch{return json({error:'LS_CONTRACT_REQUIRED'},409);}
   ctx.waitUntil(runScheduledAccountSync(env,sessionFactory).catch(()=>{}));return json({accepted:true},202);
  }
  if(request.method!=='GET')return json({error:'METHOD_NOT_ALLOWED'},405);
  try{
   if(url.pathname==='/api/lossguard')return json(await guardStatus(env));
   if(url.pathname==='/api/account'){
    const contract=reviewedContract(env),ledgerMode=contract.mode==='CDPCQ04700_LEDGER_V1',ledger=ledgerMode?await loadLedger(env):[];
    let rules=null,rulesError=false;try{rules=readLedgerRules(env);}catch{rulesError=true;}
    const mapped=ledger.map(row=>({row,...(rules?ledgerToTrade(row,rules):rulesError?{issue:'INVALID_LEDGER_RULES'}:ordinaryLedgerToTrade(row))})),trades=ledgerMode?mapped.flatMap(x=>x.trade?[x.trade]:[]):await loadTrades(env),summary=analyzeAccount(trades),selected=url.searchParams.get('date');
    if(ledger.length){const dates=ledger.map(r=>r.date).sort();summary.from=dates[0];summary.to=dates.at(-1);}
    const blocked=mapped.filter(x=>x.issue),blockedAnalysis=blocked.length>0;
    if(blockedAnalysis)Object.assign(summary,{realizedKRW:null,feesKRW:null,buyKRW:null,sellKRW:null,winRate:null,complete:false,daily:[],holdings:[]});
    if(!blockedAnalysis&&summary.unknownSells>0&&summary.knownSells===0){summary.realizedKRW=null;summary.daily=[];}
    const reviewGroups=[...new Map(blocked.map(x=>{const f=x.row.fields,key=JSON.stringify([f.TpCodeNm,f.SmryNo,f.SmryNm,f.CancTpNm,f.CrcyCode,x.issue]);return [key,{type:f.TpCodeNm||'',summaryCode:f.SmryNo||'',summary:f.SmryNm||'',cancellation:f.CancTpNm||'',currency:f.CrcyCode||'',issue:x.issue}];})).values()].slice(0,100);
    const ledgerStatus={mode:ledgerMode?'LEDGER':'CUSTOM_MAPPING',records:ledger.length,cashMovements:mapped.filter(x=>x.cashMovement).length,blockedRecords:blocked.length,analysisBlocked:blockedAnalysis,rulesReady:!rulesError,rulesError,mappingVersion:rules?.version||ORDINARY_MAPPING_VERSION,mappedTrades:trades.length,buyTrades:trades.filter(t=>t.side==='BUY').length,sellTrades:trades.filter(t=>t.side==='SELL').length,reviewGroups};
    check(!selected||/^\d{4}-\d{2}-\d{2}$/.test(selected),'INVALID_DATE');
    const visible=trades.filter(t=>!selected||t.date===selected).sort((a,b)=>b.date.localeCompare(a.date)||b.time.localeCompare(a.time)||b.id.localeCompare(a.id));
    const recentTrades=visible.slice(0,200).map(({date,time,symbol,name,side,quantity,price,grossKRW,feeKRW,taxKRW,orderingBasis})=>({date,time,symbol,name,side,quantity,price,grossKRW,feeKRW,taxKRW,timeBasis:orderingBasis==='LEDGER_SEQUENCE'?'PROCESSING':'EXECUTION'}));
    const sync=await readState(env,'sync'),error=await readState(env,'lastError');let ready=true;try{reviewedContract(env);}catch{ready=false;}
    const ledgerRecords=mapped.filter(x=>!selected||x.row.date===selected).sort((a,b)=>b.row.date.localeCompare(a.row.date)||Number(b.row.id)-Number(a.row.id)).slice(0,200).map(x=>({date:x.row.date,name:x.row.fields.IsuNm||'',type:x.row.fields.TpCodeNm||'',summary:x.row.fields.SmryNm||'',status:x.issue?'REVIEW_REQUIRED':'MAPPED'}));
    const history=await journalHistory(env,url.searchParams.get('journalDate'));
    return json({journalArchive:{...history,entry:visibleJournal(history.entry)},journalPrevious:visibleJournal(await readState(env,'journalPrevious')),journalPreviousError:await readState(env,'journalPreviousError'),journal:visibleJournal(await readState(env,'journal')),journalError:await readState(env,'journalError'),summary,ledgerStatus,ledgerRecords,recentTrades,matchedTrades:visible.length,connection:await readState(env,'connectionCheck'),sync:{enabled:env.ENABLE_ACCOUNT_SYNC==='true',contractReady:ready,lastSuccessAt:sync?.lastSuccessAt||null,through:sync?.through||null,more:!!sync?.job,error:error?.code||null}});
   }
   if(url.pathname.startsWith('/api/'))return json({error:'NOT_FOUND'},404);
   if(!['/','/index.html','/app.js','/app.css'].includes(url.pathname))return json({error:'NOT_FOUND'},404);
   const asset=await env.ASSETS.fetch(request),headers=new Headers(asset.headers);for(const [k,v] of Object.entries(privateHeaders))headers.set(k,v);return new Response(asset.body,{status:asset.status,headers});
  }catch{return json({error:'ACCOUNT_DATA_UNAVAILABLE'},503);}
 },
 async scheduled(event,env,ctx){if(publicAccountMode(env)){ctx.waitUntil(wakeMonitor(env));return;}ctx.waitUntil((env.ACCOUNT_PRIOR_ONCE_CRON===event.cron?priorJournalOnce(env,sessionFactory):runScheduledAccountSync(env,sessionFactory)).catch(()=>{}));}
};}
