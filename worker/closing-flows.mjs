import {marketSession,sessionRecoveryAllowed,minutes,timeOf} from '../shared/market-session.mjs';
import {accessToken,tr,kst,collectionFetch} from './ls.mjs';
import {archivePutClose} from './put-daily.mjs';
import {appendFlowHistory} from './flow-history.mjs';
import {rawFlows,indexQuote,unifiedFlows} from './details.mjs';
import {createCoordinatedSession as createSession} from './ls-session.mjs';

// Capture the final flow/index sample; today alone can recover a missed closing sample.
export function closingFlowRecoveryWindow(now=new Date()){
 const k=kst(now);return ['2026-11-13','2026-11-19'].includes(k.date)&&k.time>marketSession(k.date).flowEnd&&k.time<='2359';
}
export function closingFlowWindow(now=new Date()){
 const k=kst(now);return !['Sat','Sun'].includes(k.weekday)&&k.time===marketSession(k.date).flowEnd;
}
export async function collectClosingFlows(env,{clock=()=>new Date(),openSession=createSession}={}){
 if(!env.LS_APP_KEY||!env.LS_APP_SECRET||!(closingFlowWindow(clock())||closingFlowRecoveryWindow(clock())))return;
 const date=kst(clock()).date,id='details:'+date;
 const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();
 if(!row)return;
 const old=JSON.parse(row.payload);
 const recovery=closingFlowRecoveryWindow(clock());
 if(recovery&&old.closingRecovery?.tradeDate===date)return;
 if(old.flows?.asOf&&kst(new Date(old.flows.asOf)).date===date&&kst(new Date(old.flows.asOf)).time===marketSession(date).flowEnd)return;
 await env.DB.prepare("INSERT OR IGNORE INTO state(id,payload) VALUES('closing-flow-lease','0')").run();
 const now=clock().getTime(),lease=String(now+60000);
 if(!await env.DB.prepare("UPDATE state SET payload=? WHERE id='closing-flow-lease' AND CAST(payload AS INTEGER) < ? RETURNING id").bind(lease,now).first())return;
 let session;
 try{
  session=await openSession(env);const fetcher=recovery?session.fetch:collectionFetch(session.fetch,clock,'1615');
  const token=await accessToken(env,fetcher,clock().getTime(),false);
  const daily=(await tr(token,'t8410',{shcode:'005930',gubun:'2',qrycnt:2,sdate:'',edate:date.replaceAll('-',''),cts_date:'',comp_yn:'N',sujung:'N'},undefined,fetcher)).data;
  if(daily.t8410OutBlock1?.map(r=>r.date).sort().at(-1)!==date.replaceAll('-',''))throw Error('TRADE_DATE');
  const unified=await unifiedFlows((c,b)=>tr(token,c,b,undefined,fetcher));
  const indices={};
  const observedAt=clock().toISOString();
  for(const [code,market] of [['001','KOSPI'],['301','KOSDAQ']]){
   if(market==='KOSDAQ')await new Promise(resolve=>setTimeout(resolve,1100));
   const quote=indexQuote((await tr(token,'t1511',{upcode:code},undefined,fetcher)).data.t1511OutBlock);
   indices[market]={...old.indices?.[market],...quote,asOf:observedAt};
  }
  if(kst(clock()).date!==date||!(closingFlowWindow(clock())||closingFlowRecoveryWindow(clock())))return;
  const flows={asOf:observedAt,unit:'억원',scope:unified.venue==='U'?'KRX+NXT 통합':'KRX',source:'LS증권 '+(unified.venue==='U'?'KRX+NXT 통합':'KRX')+' · t1601 금액 순매수'+(unified.derivativesVenue?' (선물·옵션은 KRX)':'')+(recovery?' · 마감 후 재조회':''),segments:unified.segments};
  const merged={...old,asOf:flows.asOf,checkedAt:flows.asOf,flows,indices,errors:{...old.errors}};
  for(const key of ['flows','ls','KOSPI','KOSDAQ'])delete merged.errors[key];
  if(recovery)merged.closingRecovery={method:'LS_KRX_CLOSING_RECOVERY_V1',tradeDate:date,observedAt:flows.asOf,targetClose:marketSession(date).flowEnd.slice(0,2)+':'+marketSession(date).flowEnd.slice(2)+' KST',note:'마감 이후 재조회 · 실제 관측 시각 보존'};
  else merged.flowHistory=appendFlowHistory(old.flowHistory,merged);
  // JSON patch preserves independently enriched charts and history on a late recovery.
  const patch={asOf:merged.asOf,checkedAt:merged.checkedAt,flows,indices,errors:{flows:null,ls:null,KOSPI:null,KOSDAQ:null},...(recovery?{closingRecovery:merged.closingRecovery}:{flowHistory:merged.flowHistory})};
  await env.DB.prepare("UPDATE state SET payload=json_patch(payload,json(?)) WHERE id=?").bind(JSON.stringify(patch),id).run();
  await archivePutClose(env,merged,clock());
 }catch(e){
  await env.DB.prepare("INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload").bind('closing-flow-attempt:'+date,JSON.stringify({date,checkedAt:clock().toISOString(),error:e.code||'CLOSING_FLOW_FAILED'})).run();
 }finally{
  if(session)await session.close();
  await env.DB.prepare("UPDATE state SET payload='0' WHERE id='closing-flow-lease' AND payload=?").bind(lease).run();
 }
}

