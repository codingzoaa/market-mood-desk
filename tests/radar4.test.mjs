import test from 'node:test';
import assert from 'node:assert/strict';
import { radarRows } from '../shared/radar.mjs';
test('radar requires a complete comparable sample', () => {
  const days = Array.from({ length: 21 }, (_, i) => ({
    groups: [{ name: 'A', amount: i ? 10 : 15, count: i ? 1 : 2, symbols: '1,2' }],
  }));
  assert.deepEqual(radarRows(days)[0], { name: 'A', a: 2, v: 1.5, count: 2 });
  days[2].groups[0].symbols = '1';
  assert.equal(radarRows(days)[0].v, null);
  assert.equal(radarRows(days.slice(1))[0].a, null);
});

import { SQLiteD1 } from './helpers/sqlite-d1.mjs';
import { recordRadar, getRadar } from '../worker/radar.mjs';
test('radar never fills missing days and only stores the first fresh close sample', async () => {
 const DB=new SQLiteD1();
 try {
 DB.sqlite.exec('CREATE TABLE state(id TEXT PRIMARY KEY,payload TEXT)');
 const date='2026-12-15', news={newsUpdatedAt:date+'T15:10:00+09:00',news:[{headline:'삼성전자 반도체 공급 확대 기대 확인',published:date+'T10:00:00+09:00',link:'https://www.yna.co.kr/view/TEST',source:'연합뉴스'}]};
 await DB.prepare('INSERT INTO state(id,payload) VALUES(?,?)').bind('market-briefing:v1:news:'+date,JSON.stringify(news)).run();
 const snapshot={date,asOf:date+'T15:30:30+09:00',stocks:[{name:'삼성전자',symbol:'005930',changePct:5,turnoverKRW:2e11,sector:'반도체'}]};
 await recordRadar({DB},{...snapshot,asOf:date+'T15:40:00+09:00'});
 assert.equal((await getRadar({DB},date)).samples,0);
 await recordRadar({DB},snapshot);
 await recordRadar({DB},{...snapshot,asOf:date+'T15:32:00+09:00'});
 const result=await getRadar({DB},date);
 assert.equal(result.asOf,snapshot.asOf);
 assert.equal(result.rows[0].a,null);
 }finally{DB.sqlite.close()}
});
