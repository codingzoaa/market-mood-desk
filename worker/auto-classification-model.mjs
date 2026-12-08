import {sectorCandidate,pendingSector,identityName,VERIFICATION_METHOD} from './stock-verification.mjs';
export const CLASSIFICATION_INTERVAL=1800000;
export function mergeAutoClassifications(entries,automatic){
 const map=new Map(entries.map(row=>[row.symbol,row]));
 for(const row of automatic){const old=map.get(row.symbol);if(!sectorCandidate(row)||row.verification?.method!==VERIFICATION_METHOD||row.verification.status!=='verified'||row.reviewRequired||pendingSector(row.sector)||pendingSector(row.subSector)||!Number.isFinite(Date.parse(row.verification.checkedAt)))continue;
 if(old&&(old.market!==row.market||identityName(old.name)!==identityName(row.name)||old.manualEditedAt||old.sharedEditedAt||old.verification?.status==='verified'&&!old.reviewRequired&&Date.parse(old.verification?.checkedAt||'')>Date.parse(row.verification.checkedAt)))continue;map.set(row.symbol,{...row});}
 return [...map.values()];
}
export function classificationQueue(registry,quotes,attempts=[],curated=[]){
 const excluded=new Set(curated),known=new Map(registry.filter(row=>!row.reviewRequired&&!pendingSector(row.sector)&&!pendingSector(row.subSector)).map(row=>[row.symbol,row]));
 const pool=new Map();for(const row of [...registry,...quotes]){const old=known.get(row.symbol);if(!sectorCandidate(row)||excluded.has(row.symbol)||old&&old.market===row.market&&identityName(old.name)===identityName(row.name))continue;pool.set(row.symbol,row);}
 const tried=new Map(attempts.map(row=>[row.symbol,Date.parse(row.lastAttemptAt||'')||0]));
 return [...pool.values()].sort((a,b)=>(tried.get(a.symbol)||0)-(tried.get(b.symbol)||0)||(b.turnoverKRW||0)-(a.turnoverKRW||0)||a.symbol.localeCompare(b.symbol));
}


