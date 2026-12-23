import {shareClass} from '../shared/share-class.mjs';
import {marketSession,sessionRecoveryAllowed,minutes,timeOf} from '../shared/market-session.mjs';
const BASE = 'https://openapi.ls-sec.co.kr:8080';
const ROUTES = { t1444:'/stock/high-item', t1702:'/stock/frgr-itt', t1662:'/stock/program', t2424:'/futureoption/market-data', t8436:'/stock/etc', t8407:'/stock/market-data', t1617:'/stock/investor', t1665:'/stock/chart', t1904:'/stock/etf', t8429:'/indtp/chart', t1463:'/stock/high-item', t1511:'/indtp/market-data', t1532:'/stock/sector', t8410:'/stock/chart', t8412:'/stock/chart', t8451:'/stock/chart', t8452:'/stock/chart', t8409:'/indtp/chart', t1602:'/stock/investor', t1601:'/stock/investor', t8432:'/futureoption/market-data', t9943:'/futureoption/market-data', t2101:'/futureoption/market-data', t2209:'/futureoption/chart', t8415:'/futureoption/chart', t1404:'/stock/market-data', t1405:'/stock/market-data' };
export class LSFailure extends Error { constructor(code){ super(code); this.code=code; } }
export function networkFailure(error,phase='AUTH',secrets=[]) {
 const message=String(error?.message||'').toLowerCase();
 const kind=error?.name==='TimeoutError'||/timeout|timed out/.test(message)?'TIMEOUT':/ssl|tls|certificate/.test(message)?'TLS_FAILED':/port/.test(message)?'PORT_REJECTED':/dns|resolve|hostname/.test(message)?'DNS_FAILED':/connection/.test(message)?'CONNECTION_FAILED':/url|invalid|protocol/.test(message)?'REQUEST_REJECTED':/internal/.test(message)?'EDGE_INTERNAL':'NETWORK_FAILED';
 const result=new LSFailure('LS_'+phase+'_'+kind);
 let detail=String(error?.message||'');for(const secret of secrets){if(typeof secret==='string'&&secret)detail=detail.split(secret).join('[redacted]');}
 detail=detail.replace(/https?:\/\/[^\s]+/gi,'[upstream]').replace(/(?:appkey|appsecretkey|authorization|bearer)\s*[:=]\s*[^\s,;]+/gi,'[redacted]').slice(0,220);
 result.safeDetail=detail;return result;
}

async function json(response,secrets=[]) {
 if(response.status>=300&&response.status<400){const error=new LSFailure('LS_REDIRECT_REJECTED');let origin='unknown';try{origin=new URL(response.headers.get('location')).origin;}catch{}error.safeDetail='HTTP '+response.status+' redirect to '+origin;throw error;}
 if (!response.ok) {
  const error=new LSFailure(response.status===401||response.status===403?'LS_AUTH_FAILED':'LS_HTTP_'+response.status);
  let code='',notice='';try{const raw=await response.text();if(raw.length<100000){const data=JSON.parse(raw);const value=data.rsp_cd||data.error;if(typeof value==='string'&&(/^[A-Z]{2,8}[0-9]{3,8}$/.test(value)||/^[0-9]{4,6}$/.test(value)||['invalid_client','invalid_request','unauthorized_client','unsupported_grant_type','invalid_grant','temporarily_unavailable','server_error'].includes(value)))code=value;let noticeRaw=data.rsp_msg||data.error_description;if(typeof noticeRaw==='string'){for(const secret of secrets){if(typeof secret==='string'&&secret)noticeRaw=noticeRaw.split(secret).join('[redacted]');}notice=noticeRaw.replace(/[A-Za-z0-9_+\/=.-]{16,}/g,'[redacted]').replace(/\d{6,}/g,'#').replace(/[^가-힣ㄱ-ㅎㅏ-ㅣA-Za-z_\s.,()]/g,'').replace(/\s+/g,' ').trim().slice(0,160);}}}catch{}
  error.safeDetail='HTTP '+response.status+(code?' code='+code:'')+(notice?' 안내: '+notice:'');throw error;
 }
 const text=await response.text(); if(text.length>2000000) throw new LSFailure('LS_RESPONSE_INVALID');
 try { return JSON.parse(text); } catch { const error=new LSFailure('LS_RESPONSE_INVALID');error.safeDetail='Response JSON parse failed; content-type '+String(response.headers.get('content-type')||'missing').replace(/[^A-Za-z0-9_+;= .\/-]/g,'').slice(0,80)+'; starts-json '+/^\s*[\[{]/.test(text);throw error; }
}
export async function accessToken(env, fetcher=fetch, now=Date.now(), cache=true) {
 const row=cache?await env.DB.prepare("SELECT payload FROM state WHERE id='oauth'").first():null;
 if(row){const saved=JSON.parse(row.payload);if(saved.expires>now+120000)return saved.token;}
 const response=await fetcher(BASE+'/oauth2/token',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(30000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',appkey:env.LS_APP_KEY,appsecretkey:env.LS_APP_SECRET,scope:'oob'})}).catch(error=>{if(error instanceof LSFailure)throw error;throw networkFailure(error,'AUTH',[env.LS_APP_KEY,env.LS_APP_SECRET,env.DASHBOARD_TOKEN]);});
 const data=await json(response,[env.LS_APP_KEY,env.LS_APP_SECRET,env.DASHBOARD_TOKEN]),ttl=Number(data.expires_in);
 if(typeof data.access_token!=='string'||!data.access_token||!Number.isFinite(ttl)||ttl<=0)throw new LSFailure('LS_AUTH_FAILED');
 if(cache)await env.DB.prepare("INSERT INTO state(id,payload) VALUES('oauth',?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload").bind(JSON.stringify({token:data.access_token,expires:now+ttl*1000})).run();
 return data.access_token;
}
export async function tr(token,code,body,continuation={flag:'N',key:''},fetcher=fetch){
 if(!ROUTES[code])throw new LSFailure('TR_NOT_ALLOWED');
 const response=await fetcher(BASE+ROUTES[code],{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json; charset=utf-8',authorization:'Bearer '+token,tr_cd:code,tr_cont:continuation.flag,tr_cont_key:continuation.key},body:JSON.stringify({[code+'InBlock']:body})}).catch(error=>{if(error instanceof LSFailure)throw error;throw networkFailure(error,'TR');});
 let data;try{data=await json(response,[token]);}catch(error){if(error.safeDetail)error.safeDetail=code+' '+error.safeDetail;throw error;}
 if(typeof data.rsp_cd!=='string'||!/^0+$/.test(data.rsp_cd))throw new LSFailure('LS_TR_FAILED');
 return {data,continuation:{flag:response.headers.get('tr_cont')||'N',key:response.headers.get('tr_cont_key')||''}};
}
export function number(value,min=-1e15,max=1e15){
 if(typeof value!=='number'&&typeof value!=='string'||typeof value==='string'&&!value.trim())throw new LSFailure('LS_RESPONSE_INVALID');
 const n=Number(value);if(!Number.isFinite(n)||n<min||n>max)throw new LSFailure('LS_RESPONSE_INVALID');return n;
}
export function signed(value,sign){const n=number(value,-100,10000);if(['4','5'].includes(String(sign)))return -Math.abs(n);if(['1','2'].includes(String(sign)))return Math.abs(n);return n;}
/** Ask LS for KRX+NXT combined (exchgubun U); fall back to KRX-only (K) only when LS rejects U. */
export async function venueTR(request,code,body,continuation){
 try{return {...await request(code,{...body,exchgubun:'U'},continuation),venue:'U'};}
 catch(e){if(e?.code!=='LS_TR_FAILED')throw e;return {...await request(code,{...body,exchgubun:'K'},continuation),venue:'K'};}
}
export const VENUE_LABEL={U:'KRX+NXT 통합',K:'KRX'};
export const FUND_NAME=/^(?:1Q|KTOP|WOORI|KODEX|TIGER|ACE|KINDEX|RISE|KBSTAR|PLUS|ARIRANG|SOL|HANARO|KIWOOM|KOSEF|KOACT|TIMEFOLIO|TIME|WON|BNK|FOCUS|VITA|TREX|POWER|HK|ITF|MASTER|UNICORN|TRUSTON|DAISHIN343|마이티|에셋플러스|히어로즈|파워|마이다스)(?=\s|[0-9가-힣])|(ETF|ETN)/i;
export function normalizeStock(row,market,themes=[]){
 if(!/^[0-9A-Z]{6}$/.test(row.shcode)||typeof row.hname!=='string'||!row.hname.trim()||row.hname.length>80)throw new LSFailure('LS_RESPONSE_INVALID');
 return {symbol:row.shcode,name:row.hname.trim(),market,shareClass:shareClass(row.hname),themes:themes.slice(0,5),price:number(row.price,0,1e9),changePct:signed(row.diff,row.sign),turnoverKRW:number(row.value,0,1e9)*1000000};
}
export function kst(now=new Date()){return {date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(now),time:new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}).format(now).replace(':',''),weekday:new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',weekday:'short'}).format(now)};}
export function collectWindow(now=new Date()){const k=kst(now);return !['Sat','Sun'].includes(k.weekday)&&k.time>=marketSession(k.date).open&&k.time<=marketSession(k.date).collectEnd;}
export function verifySession(data,now=new Date()){
 const rows=data.t8410OutBlock1;if(!Array.isArray(rows)||!rows.length){const e=new LSFailure('LS_RESPONSE_INVALID');e.safeDetail='Chart rows are missing';throw e;}
 const latest=rows.map(x=>x.date).sort().at(-1);const k=kst(now);if(latest!==k.date.replaceAll('-',''))return false;
 const start=data.t8410OutBlock?.s_time;if(typeof start!=='string'||!/^\d{6}$/.test(start)){const e=new LSFailure('LS_RESPONSE_INVALID');e.safeDetail='Chart session start is not HHMMSS';throw e;}
 return k.time>=start.slice(0,4);
}

// 16:10 is the final collection minute; reject requests/responses from16:11.
export function assertCollectionWindow(now=new Date()){if(!collectWindow(now))throw new LSFailure('COLLECTION_WINDOW_CLOSED');}
export function collectionFetch(fetcher,clock=()=>new Date(),finalMinute='1610'){
 const allowed=now=>{const k=kst(now);return !['Sat','Sun'].includes(k.weekday)&&k.time>=marketSession(k.date).open&&k.time<=(finalMinute==='1610'?marketSession(k.date).collectEnd:finalMinute==='1615'?marketSession(k.date).flowEnd:finalMinute);};
 const assertAllowed=now=>{if(!allowed(now))throw new LSFailure('COLLECTION_WINDOW_CLOSED');};
 return async(url,options={})=>{
  const now=clock();assertAllowed(now);
  const hour=Number(finalMinute.slice(0,2)),minute=Number(finalMinute.slice(2))+1;
  const remaining=Date.parse(kst(now).date+'T'+String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0')+':00+09:00')-now.getTime();
  const deadline=AbortSignal.timeout(Math.max(1,remaining));
  let response;
  try{response=await fetcher(url,{...options,signal:options.signal?AbortSignal.any([options.signal,deadline]):deadline});}
  catch(error){if(!allowed(clock())||deadline.aborted)throw new LSFailure('COLLECTION_WINDOW_CLOSED');throw error;}
  assertAllowed(clock());return response;
 };
}



