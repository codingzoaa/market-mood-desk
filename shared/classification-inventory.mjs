import {getSector,isPendingSector} from './sector-classification.mjs';
const identity=row=>`${row.market}:${row.symbol}`;
export function classificationInventory(registry,original=[]){
 const unique=new Map(registry.map(row=>[identity(row),row])),curated=new Set(original.map(identity));
 const counts={original:0,verified:0,manual:0,unverified:0,pending:0};
 for(const row of unique.values()){
  const bucket=!getSector(row)||row.reviewRequired||isPendingSector(row.subSector)?'pending':curated.has(identity(row))?'original':row.manualEditedAt||row.sharedEditedAt?'manual':row.verification?.status==='verified'?'verified':'unverified';
  counts[bucket]++;
 }
 const total=unique.size,sum=Object.values(counts).reduce((n,v)=>n+v,0);
 if(sum!==total)throw Error('CLASSIFICATION_INVENTORY_MISMATCH');
 return {entries:[...unique.values()],counts,total,sum,duplicates:registry.length-total};
}
