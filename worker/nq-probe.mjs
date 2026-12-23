import {accessToken,tr} from './ls.mjs';
/** One-off check that the LS key can read CME Nasdaq 100 futures (o3105). Calls LS at most once per 30 minutes. */
const clip=v=>typeof v==='string'?v.slice(0,40):typeof v==='number'?v:null;
const keep=o=>o&&typeof o==='object'?Object.fromEntries(Object.entries(o).slice(0,80).map(([k,v])=>[k.slice(0,30),clip(v)])):null;
export async function nqProbe(env,now=Date.now()){
 const row=await env.DB.prepare("SELECT payload FROM state WHERE id='nq-probe2'").first();
 if(row){const s=JSON.parse(row.payload);if(now-s.at<30*60000)return s;}
 const out={at:now,checkedAt:new Date(now).toISOString(),tries:[]};
 try{const fut=!!(env.LS_FUT_APP_KEY&&env.LS_FUT_APP_SECRET);out.key=fut?'LS_FUT':'LS';const token=fut?await accessToken({DB:env.DB,DASHBOARD_TOKEN:env.DASHBOARD_TOKEN,LS_APP_KEY:env.LS_FUT_APP_KEY.trim(),LS_APP_SECRET:env.LS_FUT_APP_SECRET.trim()},fetch,Date.now(),false):await accessToken(env);
  for(const symbol of ['NQH27','NQZ26']){try{const {data}=await tr(token,'o3105',{symbol});out.tries.push({symbol,rsp_cd:clip(data.rsp_cd),rsp_msg:clip(data.rsp_msg),out:keep(data.o3105OutBlock)});if(data.o3105OutBlock)break;}catch(e){out.tries.push({symbol,error:String(e?.code||e?.message||'ERR').slice(0,60),detail:String(e?.safeDetail||'').slice(0,200)});}}
  if(!out.tries.some(t=>t.out)){try{const {data}=await tr(token,'o3101',{gubun:''});const L=(data.o3101OutBlock||[]).filter(x=>/^NQ/.test(String(x?.Symbol||x?.symbol||'')));out.master={rsp_cd:clip(data.rsp_cd),rsp_msg:clip(data.rsp_msg),count:(data.o3101OutBlock||[]).length,nq:L.slice(0,6).map(keep)};}catch(e){out.master={error:String(e?.code||e?.message||'ERR').slice(0,60),detail:String(e?.safeDetail||'').slice(0,200)};}}
 }catch(e){out.error=String(e?.code||e?.message||'ERR').slice(0,60);out.detail=String(e?.safeDetail||'').slice(0,200);}
 await env.DB.prepare("INSERT INTO state(id,payload) VALUES('nq-probe2',?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload").bind(JSON.stringify(out)).run();
 return out;}
