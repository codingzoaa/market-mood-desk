import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rankingChanges} from '../shared/ranking-change.mjs';
const stocks=ids=>ids.map(symbol=>({symbol}));
test('rank comparison preserves first observation, new entry, rise and fall',()=>{
 const first=rankingChanges(stocks(['a']),null);assert.equal(first.get('a').isNew,false);assert.equal(first.get('a').change,null);
 const result=rankingChanges(stocks(['c','a','d','b']),stocks(['a','b','c']));assert.equal(result.get('c').change,2);assert.equal(result.get('a').change,-1);assert.equal(result.get('d').isNew,true);assert.equal(result.get('b').change,-2);
 assert.equal(rankingChanges(stocks(['a']),stocks(['a'])).get('a').change,0);
});
