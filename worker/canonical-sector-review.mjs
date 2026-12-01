// Public sector review data only: never expose account data, tokens or raw private state.
const base='https://codingzoaa.github.io/market-mood-desk/sector-reviews/';
const key=date=>'sector-review:canonical:'+date;
const validDate=date=>/^\d{4}-\d{2}-\d{2}$/.test(date||'')&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date;
export function validateCanonicalReview(payload,date){
 if(!validDate(date)||payload?.schemaVersion!==1||payload.date!==date||payload.review?.date!==date)throw Error('SECTOR_REVIEW_DATE_MISMATCH');
 const review=payload.review;
 if(!Array.isArray(review.sectors)||review.sectors.length>5||!Array.isArray(review.sources)||review.sources.length>30)throw Error('SECTOR_REVIEW_INVALID');
 if(!review.sectors.length)throw Error('SECTOR_REVIEW_NOT_READY');
 for(const sector of review.sectors){
  if(typeof sector.name!=='string'||typeof sector.leader!=='string'||typeof sector.companions!=='string'||typeof sector.reason!=='string'||!Array.isArray(sector.sourceIds)||!sector.sourceIds.length||sector.sourceIds.some(i=>!Number.isInteger(i)||!review.sources[i]))throw Error('SECTOR_REVIEW_EVIDENCE_MISSING');
 }
 for(const source of review.sources){const u=new URL(source.url);if(u.protocol!=='https:'||u.username||u.password||typeof source.title!=='string')throw Error('SECTOR_REVIEW_SOURCE_INVALID');}
 return payload;
}
export async function readCanonicalReview(env,date){
 if(!validDate(date))throw Error('SECTOR_REVIEW_DATE_INVALID');
 const row=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(key(date)).first();
 if(!row?.payload)return null;
 const data=JSON.parse(row.payload);
 validateCanonicalReview(data,date);
 return data;
}
export async function syncCanonicalReview(env,date,fetcher=fetch){
 if(!validDate(date))throw Error('SECTOR_REVIEW_DATE_INVALID');
 // Use only the owner's fixed Pages origin, not a caller-controlled URL.
 const response=await fetcher(base+date+'.json',{redirect:'error',signal:AbortSignal.timeout(15000),cache:'no-store'});
 if(!response.ok)throw Error('SECTOR_CANONICAL_HTTP_'+response.status);
 const text=await response.text();if(text.length>200000)throw Error('SECTOR_CANONICAL_TOO_LARGE');
 const data=validateCanonicalReview(JSON.parse(text),date);
 const record={schemaVersion:1,date,review:data.review,verification:data.verification||null,storedAt:new Date().toISOString(),source:base+date+'.json'};
 const old=await readCanonicalReview(env,date);
 if(old&&JSON.stringify(old.review)===JSON.stringify(record.review)&&JSON.stringify(old.verification)===JSON.stringify(record.verification))return old;
 await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(key(date),JSON.stringify(record)).run();
 return record;
}
export function formatCanonicalSector(data,date){
 const {review}=validateCanonicalReview(data,date);
 const lines=[date+' 강세·이슈 섹터 브리핑','마켓노트 공통 검증 기록 · 표본 기준',review.summary||''];
 review.sectors.forEach((s,i)=>{lines.push('',(i+1)+'. '+s.name+' · '+s.status,s.leader,s.companions,s.reason.slice(0,160));});
 lines.push('','출처: '+data.source,'※ '+String(review.coverageNote||'공식 업종 순위 아님').slice(0,360));
 return lines.join('\n').slice(0,3800);
}
