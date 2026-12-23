import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
await build({entryPoints:['src/home-layout.tsx'],bundle:true,platform:'node',format:'esm',outfile:'work/home-layout-ux.mjs',packages:'external',jsx:'automatic'});
const {homeCardOrder}=await import('../work/home-layout-ux.mjs');
test('home editor follows actual visual order for each session',()=>{
 const domestic=['hero','flow','stock','briefing','context'];
 assert.deepEqual(homeCardOrder('live',domestic),domestic);
 assert.deepEqual(homeCardOrder('pre',['opening',...domestic]),['opening','briefing','hero','stock','flow','context']);
 assert.deepEqual(homeCardOrder('after',domestic),['hero','briefing','stock','flow','context']);
 assert.deepEqual(homeCardOrder('us',['preview','us','review','events']),['preview','us','review','events']);
});
test('custom order preserves valid cards and gracefully handles obsolete and temporary cards',()=>{
 assert.deepEqual(homeCardOrder('us',['us','review','events'],['review','preview','removed','us']),['review','us','events']);
 assert.deepEqual(homeCardOrder('pre',['opening','hero','flow','stock','briefing','context'],['hero','hero','briefing']),['hero','briefing','opening','stock','flow','context']);
});
