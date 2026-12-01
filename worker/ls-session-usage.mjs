// Aggregate app-key occupancy only. Never return keys, owners, account data or orders.
export async function readLSSessionUsage(env){
 const ns=env.LS_SESSION_COORDINATOR||env.COLLECTOR,key=env.LS_APP_KEY||env.LS_ACCOUNT_APP_KEY;
 if(!ns||!key)return {status:'unavailable'};
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key)))].map(n=>n.toString(16).padStart(2,'0')).join('');
 const response=await ns.get(ns.idFromName('ls-session-v1:'+hash)).fetch('https://ls-session.internal/ls-session/stats',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner:crypto.randomUUID()})});
 if(!response.ok)return {status:'unavailable'};
 const usage=await response.json();return {...usage,status:usage.observedMinutes>=10?'observed':'collecting'};
}
