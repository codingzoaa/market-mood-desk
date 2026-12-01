// Shared by the existing CollectorAlarm Durable Object. Stores leases only, never credentials or balances.
export const LS_SESSION_COORDINATOR_VERSION='LS_SESSION_COORDINATOR_V1';
export async function handleLSSessionLock(request,state,now=Date.now()){
 const path=new URL(request.url).pathname,reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 if(request.method!=='POST'||!['/ls-session/acquire','/ls-session/renew','/ls-session/release','/ls-session/stats'].includes(path))return reply({error:'METHOD_NOT_ALLOWED'},405);
 let d;try{const text=await request.text();if(text.length>256)throw Error();d=JSON.parse(text);}catch{return reply({error:'INVALID_REQUEST'},400);}
 if(typeof d.owner!=='string'||!/^[-a-zA-Z0-9]{20,80}$/.test(d.owner))return reply({error:'INVALID_OWNER'},400);
 return state.storage.transaction(async tx=>{
  const lease=await tx.get('ls-session-lease');
  const minute=Math.floor(now/60000),stored=await tx.get('ls-session-usage')||{since:now,buckets:[]};
  stored.buckets=stored.buckets.filter(b=>b.minute>minute-60);
  let bucket=stored.buckets.find(b=>b.minute===minute);if(!bucket){bucket={minute,acquired:0,blocked:0,requests:0,occupiedMs:0};stored.buckets.push(bucket);}
  const record=()=>tx.put('ls-session-usage',stored);
  if(path.endsWith('/stats')){const totals=stored.buckets.reduce((a,b)=>({acquired:a.acquired+b.acquired,blocked:a.blocked+b.blocked,requests:a.requests+b.requests,occupiedMs:a.occupiedMs+b.occupiedMs}),{acquired:0,blocked:0,requests:0,occupiedMs:0});return reply({windowMinutes:60,observedMinutes:Math.min(60,Math.max(0,(now-stored.since)/60000)),...totals,active:!!(lease&&lease.expires>now),asOf:new Date(now).toISOString()});}

  if(path.endsWith('/acquire')){
   if(lease&&lease.expires>now){bucket.blocked++;await record();return reply({busy:true,retryAfterMs:Math.min(30000,lease.expires-now)},409);}
   bucket.acquired++;await record();await tx.put('ls-session-lease',{owner:d.owner,started:now,expires:now+120000});return reply({acquired:true,expires:now+120000,version:LS_SESSION_COORDINATOR_VERSION});
  }
  if(!lease||lease.owner!==d.owner)return reply({error:'LEASE_LOST'},409);
  if(path.endsWith('/release')){bucket.occupiedMs+=Math.max(0,now-(lease.started||now));await record();await tx.delete('ls-session-lease');return reply({released:true});}
  if(lease.expires<=now)return reply({error:'LEASE_EXPIRED'},409);
  bucket.requests++;await record();await tx.put('ls-session-lease',{...lease,expires:now+120000});return reply({renewed:true,expires:now+120000});
 });
}
