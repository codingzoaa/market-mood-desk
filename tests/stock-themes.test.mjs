import test from 'node:test';import assert from 'node:assert/strict';
import {themeUniverse,cleanThemes} from '../worker/stock-themes.mjs';
test('theme universe keeps common stocks of at least 1,000억 and drops SPACs and preferred shares',()=>{
 const u=themeUniverse([{symbol:'005930',name:'삼성전자',market:'KOSPI',marketCap:5e14},{symbol:'005935',name:'삼성전자우',market:'KOSPI',marketCap:5e13},{symbol:'123450',name:'키움제11호스팩',market:'KOSDAQ',marketCap:2e11},{symbol:'111110',name:'작은회사',market:'KOSDAQ',marketCap:5e10},{symbol:'222220',name:'중형주',market:'KOSDAQ',marketCap:2e11}]);
 assert.deepEqual(u.map(x=>x.symbol),['005930','222220']);
});
test('theme names drop status labels',()=>{
 assert.deepEqual(cleanThemes([{tmname:'HBM'},{tmname:'투자주의'},{tmname:' 유리기판 '},{tmname:'HBM'}]),['HBM','유리기판']);
});
