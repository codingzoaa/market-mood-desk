import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const luminance=hex=>{const [r,g,b]=hex.match(/\w\w/g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;};
test('muted dashboard text meets AA on both theme surfaces',()=>{for(const [fg,bgs] of [['596b60',['ffffff','f3f6f4','eaf0ec']],['b0c0b5',['101713','1a2520','25352b']]])for(const bg of bgs){const a=luminance(fg),b=luminance(bg);assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5);}});
test('shared font tokens and minimum table size are present',()=>{const css=readFileSync('src/v2-theme.css','utf8');for(const token of ['--fs-xs:11px','--fs-sm:12px','--fs-base:13px','font-size:max(var(--fs-sm),1em)'])assert.ok(css.includes(token));});
