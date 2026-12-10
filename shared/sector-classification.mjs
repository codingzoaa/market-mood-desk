import dictionary from './sector-dictionary.json' with {type:'json'};
export const MIN_SECTOR_STOCKS=3;
export const PENDING_SECTOR_LABEL='분류 대기 종목';
export const isPendingSector=value=>!value||/^(?:기타|미분류|분류\s*대기|분류 확인 중)$/.test(String(value).trim())||/검토/.test(String(value));
const key=value=>String(value||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const aliases=new Map([...dictionary.sectors.map(name=>[key(name),name]),...Object.entries(dictionary.aliases).map(([name,target])=>[key(name),target])]);
export function canonicalSector(value){if(isPendingSector(value))return null;return aliases.get(key(value))||String(value).trim();}
// Explicit classifications (including user-defined sectors) take precedence.
// Only registered theme aliases may supply a missing broad classification.
export function getSector(stock){
 if(stock?.sector!==undefined&&stock.sector!==null&&String(stock.sector).trim()){if(stock.verification?.classificationMethod==='LS_T1532_THEME_V1'&&!aliases.has(key(stock.sector)))return null;return canonicalSector(stock.sector);}
 for(const tag of stock?.themes||[]){const found=aliases.get(key(tag));if(found&&!isPendingSector(found))return found;}
 return null;
}
export function splitSectorSamples(rows,minimum=MIN_SECTOR_STOCKS){return {ranked:rows.filter(r=>r.count>=minimum),insufficient:rows.filter(r=>r.count<minimum)};}

export function separatePendingReviewSectors(reviews){return reviews.map(review=>({...review,sectors:review.sectors.filter(s=>canonicalSector(s.name)),pendingSectors:review.sectors.filter(s=>!canonicalSector(s.name))}));}
