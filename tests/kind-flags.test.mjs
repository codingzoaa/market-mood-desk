import test from 'node:test';import assert from 'node:assert/strict';import {fetchKindFlags,kindNames} from '../worker/market-warnings.mjs';
const page=(...n)=>'<table><tbody>'+n.map((x,i)=>`<tr><td>${i}</td><td><a>${x}</a></td></tr>`).join('')+'</tbody></table>';
test('KIND names are read from the right column without duplicates',()=>assert.deepEqual(kindNames(page('가&amp;나','다','다'),1),['가&나','다']));
test('KIND lists are fetched together and an empty list is refused',async()=>{const f=async u=>new Response(page('레드우즈'));const v=await fetchKindFlags(f);assert.deepEqual(v.halt,['레드우즈']);await assert.rejects(fetchKindFlags(async()=>new Response('')),/KIND_EMPTY/);});
