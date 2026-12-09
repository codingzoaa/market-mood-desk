const iso=/^\d{4}-\d{2}-\d{2}$/;
export function reviewPreview(review,managed=true,sha256){
 return {date:review.date,managed,...(sha256?{sha256}:{}),sectors:review.sectors.map(({name,status,leader,companions})=>({name,status,leader,companions,sourceIds:[]}))};
}
export function validateArchivedReview(review,date){
 const safeUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}};
 if(!iso.test(date)||review?.date!==date||typeof review.summary!=='string'||!Array.isArray(review.sectors)||review.sectors.length>50||!Array.isArray(review.sources)||review.sources.length>100)throw Error('REVIEW_ARCHIVE_FORMAT');
 if(review.sources.some(s=>typeof s.title!=='string'||!safeUrl(s.url)))throw Error('REVIEW_ARCHIVE_SOURCE');
 if(review.sectors.some(s=>['name','leader','companions','reason','outlook','change'].some(key=>typeof s[key]!=='string')||!Array.isArray(s.sourceIds)||s.sourceIds.some(id=>!Number.isInteger(id)||id<0||id>=review.sources.length)))throw Error('REVIEW_ARCHIVE_SECTOR');
 return review;
}
export function createReviewLoader(entries,fetchImpl=(url,options)=>globalThis.fetch(url,options)){
 const manifest=new Map(entries.map(e=>[e.date,e])),cache=new Map(),pending=new Map();
 return async function load(date){
  const entry=manifest.get(date);if(!iso.test(date)||!entry)throw Error('REVIEW_NOT_REGISTERED');
  if(cache.has(date))return cache.get(date);if(pending.has(date))return pending.get(date);
  const request=(async()=>{
   const response=await fetchImpl('./close-reviews/'+date+'.json'+(entry.sha256?'?v='+entry.sha256:''),{cache:'no-cache',signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw Error('REVIEW_ARCHIVE_UNAVAILABLE');const text=await response.text();if(text.length>400000)throw Error('REVIEW_ARCHIVE_TOO_LARGE');
   if(entry.sha256){const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(n=>n.toString(16).padStart(2,'0')).join('');if(digest!==entry.sha256)throw Error('REVIEW_ARCHIVE_REVISION_MISMATCH');}
   const review=validateArchivedReview(JSON.parse(text),date);cache.set(date,review);return review;
  })();pending.set(date,request);try{return await request;}finally{pending.delete(date);}
 };
}
