import catalog from '../src/data/stock-map.json' with {type:'json'};
import {pendingSector,VERIFICATION_METHOD} from './stock-verification.mjs';
export const LS_THEME_SOURCE='https://openapi.ls-sec.co.kr/apiservice';
export const canUseLsThemes=row=>row?.verification?.method===VERIFICATION_METHOD&&(row.verification.status==='verified'||row.verification.reason==='INDUSTRY_REQUIRES_REVIEW');
export function classifyLsThemes(verified,rows,checkedAt){
 if(!canUseLsThemes(verified))return verified;
 const tags=[...new Set((rows||[]).map(r=>r.tmname).filter(t=>typeof t==='string'&&t.trim()&&t.length<=60).map(t=>t.trim()))].filter(t=>!pendingSector(t)&&!/관리종목|투자주의|투자경고|거래정지|상승률|하락률|거래량|급등주|신규상장|우선주/.test(t)).slice(0,12);
 if(!tags.length)return verified;
 const tag=tags[0],matching=catalog.filter(r=>r.sector===tag||r.subSector===tag||r.themes.includes(tag)),sectors=[...new Set(matching.map(r=>r.sector))];
 const sector=sectors.length===1?sectors[0]:tag,subSectors=[...new Set(matching.filter(r=>r.sector===sector).map(r=>r.subSector))];
 return {...verified,sector,subSector:subSectors.length===1?subSectors[0]:tag,themes:tags,breadth:false,reviewRequired:false,source:'LS증권 t1532 종목별 테마 · KIND 종목 식별 대조',verification:{...verified.verification,status:'verified',reason:undefined,checkedAt,classificationMethod:'LS_T1532_THEME_V1',themeSourceUrl:LS_THEME_SOURCE,lsThemes:tags,themeCheckedAt:checkedAt}};
}
export async function loadLsThemes(env,stocks){
 if(!stocks.length||!env.LS_APP_KEY||!env.LS_APP_SECRET)return new Map();
 const [{createCoordinatedSession},{accessToken,tr}]=await Promise.all([import('./ls-session.mjs'),import('./ls.mjs')]);
 let session;const output=new Map();try{
  session=await createCoordinatedSession(env,{attempts:1});const budget=AbortSignal.timeout(18000),fetcher=(url,options={})=>session.fetch(url,{...options,signal:options.signal?AbortSignal.any([budget,options.signal]):budget});const token=await accessToken(env,fetcher);let failures=0;
  for(const stock of stocks){if(budget.aborted)break;await new Promise(r=>setTimeout(r,1100));if(budget.aborted)break;try{const result=await tr(token,'t1532',{shcode:stock.symbol},undefined,fetcher);if(!Array.isArray(result.data.t1532OutBlock))throw Error('LS_THEME_SHAPE');output.set(stock.symbol,result.data.t1532OutBlock);}catch{if(++failures>=2)break;}}
 }finally{if(session)await session.close();}return output;
}
