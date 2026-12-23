/** Nasdaq 100 futures relayed from the owner's home PC (LS o3105 needs a registered IP, which Workers do not have).
 *  POST /internal/nq-live  body JSON {at,symbol,out}, header X-NQ-Signature: hex HMAC-SHA256(NQ_INGEST_SECRET, body). */
const enc=new TextEncoder();
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function sign(secret,body){const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,enc.encode(body)));}
const same=(a,b)=>{if(typeof a!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
const clip=v=>typeof v==='string'?v.slice(0,40):typeof v==='number'&&Number.isFinite(v)?v:null;
export const cleanOut=o=>o&&typeof o==='object'&&!Array.isArray(o)?Object.fromEntries(Object.entries(o).slice(0,80).filter(([k])=>/^[A-Za-z0-9_]{1,30}$/.test(k)).map(([k,v])=>[k,clip(v)])):null;
export async function handleNqIngest(request,env,now=Date.now()){
 const res=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{'Content-Type':'application/json'}});
 if(request.method!=='POST')return res({error:'METHOD'},405);
 const secret=(env.NQ_INGEST_SECRET||'').trim();if(secret.length<24)return res({error:'NOT_CONFIGURED'},503);
 const body=await request.text();if(body.length>20000)return res({error:'TOO_LARGE'},413);
 if(!same(String(request.headers.get('x-nq-signature')||'').toLowerCase(),await sign(secret,body)))return res({error:'SIGNATURE'},401);
 let d;try{d=JSON.parse(body);}catch{return res({error:'JSON'},400);}
 const at=Date.parse(d?.at);if(!Number.isFinite(at)||Math.abs(now-at)>5*60000)return res({error:'STALE'},400);
 const out=cleanOut(d.out);if(!out||!/^[A-Z0-9]{2,12}$/.test(String(d.symbol||'')))return res({error:'SHAPE'},400);
 const row=await env.DB.prepare("SELECT payload FROM state WHERE id='nq-live'").first();const old=row?JSON.parse(row.payload):null;
 if(old&&Date.parse(old.at)>=at)return res({ok:true,kept:true});
 const v={at:new Date(at).toISOString(),receivedAt:new Date(now).toISOString(),symbol:d.symbol,rsp:clip(d.rsp),out,source:'LS증권 o3105 (집 PC 중계)'};
 await env.DB.prepare("INSERT INTO state(id,payload) VALUES('nq-live',?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload").bind(JSON.stringify(v)).run();
 return res({ok:true});}
export async function readNqLive(env){const row=await env.DB.prepare("SELECT payload FROM state WHERE id='nq-live'").first();return row?JSON.parse(row.payload):{error:'NO_DATA'};}
