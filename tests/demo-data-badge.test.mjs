import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
await build({entryPoints:['src/demo-data-badge.tsx'],bundle:true,platform:'node',format:'esm',outfile:'work/demo-data-badge.mjs',packages:'external',jsx:'automatic'});
const {default:Badge}=await import('../work/demo-data-badge.mjs');
test('demo badge exists only in demo mode and identifies simulated prices',()=>{const render=demo=>renderToStaticMarkup(React.createElement(Badge,{demo}));assert.equal(render(false),'');assert.match(render(true),/가상 데이터/);assert.match(render(true),/실제 시세가 아닙니다/);assert.match(render(true),/role="status"/);});
