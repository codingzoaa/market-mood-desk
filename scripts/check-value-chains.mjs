import fs from 'node:fs';
import {valueChainWarnings} from '../shared/value-chain.mjs';
const document=JSON.parse(fs.readFileSync('src/data/value-chains.json','utf8'));
const rows=['src/data/stock-map.json','src/data/stock-map-verified.json'].flatMap(path=>{const d=JSON.parse(fs.readFileSync(path,'utf8'));return Array.isArray(d)?d:d.entries||[];});
const warnings=valueChainWarnings(document,rows);
for(const w of warnings)console.warn('밸류체인 검토:',w.symbol,w.reason);
console.log(`밸류체인 ${document.sectors.length}개 섹터 · registry 검증 경고 ${warnings.length}건`);
