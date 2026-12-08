import {shareClass} from '../shared/share-class.mjs';
import {sectorLabel} from './sector-edits.mjs';
import shared from './data/stock-sector-overrides.json';
import {applySharedSectorEdits} from './shared-sector-edits.mjs';
import raw from './data/stock-map.json';
import reviewed from './data/stock-sector-reviews.json';
import type {MarketDetails} from './market-details';

export type StockMapEntry={
 symbol:string;
 name:string;
 market:'KOSPI'|'KOSDAQ';
 shareClass?:'preferred'|'common';
 sector:string;
 subSector:string;
 themes:string[];
 breadth:boolean;
 updatedAt?:string;
 reviewRequired?:boolean;
 manualEditedAt?:string;
 sharedEditedAt?:string;
 verification?:{classificationMethod?:string;themeSourceUrl?:string;themeCheckedAt?:string;lsThemes?:string[];status:'verified'|'pending';checkedAt:string;sourceUrl:string;method?:string;reason?:string;industry?:string;businessSourceUrl?:string;businessReviewedAt?:string;taxonomyVersion?:number};
};

const GROUPS:Record<string,string[]>={
 '메모리 반도체':['메모리 반도체'],
 'PCB·반도체 기판':['PCB·반도체 기판'],
 '반도체 장비·테스트':['반도체 장비','후공정·테스트'],
 '반도체 소재·부품':['반도체 소재·부품'],
 '2차전지 셀':['2차전지 셀'],
 '2차전지 셀·소재':['2차전지 셀','양극재','2차전지 소재','동박·부품','전해질·분리막'],
 '로봇·자동화':['로봇·자동화'],
 '전력기기·전력망':['변압기·전력기기','AI데이터센터 배전·전력제어','전선·케이블'],
 'AI 데이터센터·전력 인프라':['변압기·전력기기','AI데이터센터 배전·전력제어','전선·케이블'],
 '제약·바이오':['바이오 CDMO·바이오시밀러','바이오 플랫폼','신약·제약'],
 '조선·기자재':['조선 완성선박','조선 기자재·엔진'],
 '방산':['방산 체계·플랫폼','방산 전자·부품'],
 '자동차':['완성차','자동차 부품','자동차 SW·전장'],
 '원전':['원전 주기기','원전 설계·정비','원전 보조기기'],
 '화장품':['화장품 브랜드','화장품 ODM·OEM','화장품 유통·수출'],
 '건설·EPC':['플랜트·EPC','종합건설','건설 엔지니어링·PM'],
 '금융·증권':['증권','금융지주·은행'],
 '우주항공':['위성·우주기기','항공우주 부품','우주발사체·특수부품'],
 '사이버보안':['사이버보안']
};

function validateMap(input:unknown):StockMapEntry[]{
 if(!Array.isArray(input))throw Error('STOCK_MAP 배열 오류');
 const seen=new Set<string>();
 return input.map((v:any)=>{
  if(!v||typeof v!=='object'||!/^\d{6}$/.test(v.symbol)||seen.has(v.symbol))throw Error('STOCK_MAP 종목코드 오류');
  seen.add(v.symbol);
  if(!['KOSPI','KOSDAQ'].includes(v.market)||typeof v.name!=='string'||!v.name.trim()||typeof v.sector!=='string'||!v.sector.trim()||typeof v.subSector!=='string'||!v.subSector.trim()||!Array.isArray(v.themes)||typeof v.breadth!=='boolean')throw Error('STOCK_MAP 항목 오류');
  const themes:string[]=[...new Set<string>((v.themes as unknown[]).filter((x):x is string=>typeof x==='string'&&!!x.trim()).map(x=>x.trim()))];
  return {symbol:String(v.symbol),name:v.name.trim(),market:v.market as 'KOSPI'|'KOSDAQ',sector:v.sector.trim(),subSector:v.subSector.trim(),themes,breadth:Boolean(v.breadth),...(typeof v.updatedAt==='string'?{updatedAt:v.updatedAt}:{})};
 });
}

export const STOCK_MAP=validateMap(raw);
export const STOCK_MAP_BY_SYMBOL=new Map(STOCK_MAP.map(x=>[x.symbol,x]));

export type SectorBreadth={
 group:string;
 members:number;
 up:number;
 strongUp:number;
 upRatio:number;
 strongUpRatio:number;
 complete:boolean;
 missingSymbols:string[];
 symbols:string[];
};

export function getSectorBreadth(details:MarketDetails|undefined|null,group:string):SectorBreadth|null{
 const subSectors=GROUPS[group];
 if(!details?.heatmap||!subSectors)return null;
 const members=STOCK_MAP.filter(x=>x.breadth&&subSectors.includes(x.subSector));
 if(members.length<2)return null;
 const bySymbol=new Map(details.heatmap.stocks.map(x=>[x.symbol,x]));
 const missing=members.filter(x=>!bySymbol.has(x.symbol)).map(x=>x.symbol);
 const observed=members.flatMap(x=>{const q=bySymbol.get(x.symbol);return q?[q]:[];});
 const up=observed.filter(x=>x.changePct>0).length;
 const strongUp=observed.filter(x=>x.changePct>=3).length;
 return {
  group,
  members:members.length,
  up,
  strongUp,
  upRatio:observed.length?up/observed.length*100:0,
  strongUpRatio:observed.length?strongUp/observed.length*100:0,
  complete:missing.length===0,
  missingSymbols:missing,
  symbols:members.map(x=>x.symbol)
 };
}

export function seedStockMapFromHeatmap(details:MarketDetails|undefined|null):StockMapEntry[]{
 if(!details?.heatmap)return [];
 const known=new Set(STOCK_MAP.map(x=>x.symbol));
 return details.heatmap.stocks.filter(x=>!known.has(x.symbol)).map(x=>({
  symbol:x.symbol,
  name:x.name,
  market:x.market,
  sector:x.sector,
  subSector:x.sector,
  themes:[],
  breadth:false,
  updatedAt:details.date
 }));
}

export const BREADTH_GROUPS=Object.freeze({...GROUPS});

/** One authoritative taxonomy: curated entries win; LS-discovered candidates never enter Breadth automatically. */
export function combinedStockMap(discovered:StockMapEntry[]=[]):StockMapEntry[]{
 const byCode=new Map(STOCK_MAP.map(x=>[x.symbol,x]));
 for(const x of reviewed as StockMapEntry[])if(!byCode.has(x.symbol))byCode.set(x.symbol,{...x,themes:[...x.themes]});
 for(const x of discovered){
  if(!x||!/^\d{6}$/.test(x.symbol)||byCode.has(x.symbol)||!['KOSPI','KOSDAQ'].includes(x.market)||!x.name||!x.sector||!x.subSector||!Array.isArray(x.themes))continue;
  byCode.set(x.symbol,{...x,themes:x.themes.filter(t=>typeof t==='string'&&!!t.trim()).slice(0,5),breadth:false});
 }
 return applySharedSectorEdits([...byCode.values()],shared.entries).map(row=>({...row,shareClass:shareClass(row.name),sector:sectorLabel(row.sector),subSector:sectorLabel(row.subSector)}));
}
export function stockMapThemes<T extends {symbol:string;themes:string[]}>(stocks:T[],discovered:StockMapEntry[]=[]):T[]{
 const registry=new Map(combinedStockMap(discovered).map(x=>[x.symbol,x]));
 return stocks.map(stock=>({...stock,themes:[...(registry.get(stock.symbol)?.themes||[])]}));
}


