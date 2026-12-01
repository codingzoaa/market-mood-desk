import { build } from 'esbuild';
import {
  readFile,
  writeFile,
  mkdir,
  copyFile
} from 'node:fs/promises';
await mkdir('dist', { recursive: true });
const result = await build({ entryPoints: ['src/main.tsx'], bundle: true, minify: true, write: false, format: 'iife', jsx: 'automatic', target: ['es2022'], define: { 'process.env.NODE_ENV': '"production"' }, legalComments: 'eof' });
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = (await Promise.all(['src/style.css','src/account/workspace.css'].map(path=>readFile(path,'utf8')))).join('\n');
await writeFile('dist/index.html', `<!doctype html><html lang="ko"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#173c32"><meta name="description" content="주도섹터, 거래대금, 28일 캘린더를 연결하는 개인 주식 대시보드"><title>마켓노트 — 투자 관제실</title><style>${css}</style></head><body><div id="root"></div><noscript>대시보드를 보려면 JavaScript를 켜주세요.</noscript><script>${js}</script></body></html>`);
console.log('Built dist/index.html (self-contained; no CDN or server required)');
await copyFile(
  'public/market-breadth.json',
  'dist/market-breadth.json'
);

console.log('Copied Market Breadth JSON');
await copyFile('public/kospi-pension-rsi.json', 'dist/kospi-pension-rsi.json');
console.log('Copied KOSPI / Pension RSI JSON');
await copyFile('public/sector-review-status.json', 'dist/sector-review-status.json');
console.log('Copied sector review verification status');

await copyFile('public/operations-status.json','dist/operations-status.json');
console.log('Copied actual operations status');
await copyFile('src/data/sector-notes.json','dist/sector-notes.json');
console.log('Copied reviewed sector notes');

await copyFile('public/lossguard-sw.js','dist/lossguard-sw.js');

// Export the exact calendar records for both D1 sync and external briefing consumers.
const reviewBundle=await build({entryPoints:['src/close-reviews.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const {closeReviews}=await import('data:text/javascript;base64,'+Buffer.from(reviewBundle.outputFiles[0].text).toString('base64'));
const verification=JSON.parse(await readFile('public/sector-review-status.json','utf8'));
await mkdir('dist/sector-reviews',{recursive:true});
for(const review of closeReviews){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(review.date))throw Error('INVALID_REVIEW_EXPORT_DATE');
 await writeFile('dist/sector-reviews/'+review.date+'.json',JSON.stringify({schemaVersion:1,date:review.date,review,verification:verification.date===review.date?verification:null}));
}
console.log('Exported date-specific public sector review JSON');
