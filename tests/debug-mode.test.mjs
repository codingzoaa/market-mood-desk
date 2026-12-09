import test from 'node:test';import assert from 'node:assert/strict';
import {isDebugMode} from '../shared/debug-mode.mjs';
test('debug UI requires the exact debug=1 opt-in',()=>{
 for(const query of ['', '?debug=0','?debug=true','?other=1'])assert.equal(isDebugMode(query),false);
 for(const query of ['?debug=1','?a=b&debug=1'])assert.equal(isDebugMode(query),true);
});
