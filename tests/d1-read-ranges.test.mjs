import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readDailyInvestor} from '../worker/investor-daily.mjs';
import {SQLiteD1} from './helpers/sqlite-d1.mjs';

test('state key prefix range preserves canonical records and uses the primary-key index',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec('CREATE TABLE state(id TEXT PRIMARY KEY,payload TEXT NOT NULL)');
  const insert=db.prepare('INSERT INTO state VALUES(?,?)');
  for(const id of ['details:2026-11-30','details:2026-12-01','details:2026-12-07','details-other:2026-12-07','details;','breadth-prices:005930','other-relay:v1:nonce:1'])insert.run(id,'{}');
  for(let i=0;i<1000;i++)insert.run('unrelated:'+i,'{}');
  const before=db.prepare("SELECT id FROM state WHERE id LIKE 'details:%' ORDER BY id DESC LIMIT 365").all();
  const sql="SELECT id FROM state WHERE id >= 'details:' AND id < 'details;' ORDER BY id DESC LIMIT 365";
  assert.deepEqual(db.prepare(sql).all(),before);
  assert.match(db.prepare('EXPLAIN QUERY PLAN '+sql).all().map(r=>r.detail).join(' '),/SEARCH state USING .*INDEX.*id>\? AND id<\?/i);
 }finally{db.close();}
});

test('daily investor date range excludes future days and unrelated keys',async()=>{
 const db=new SQLiteD1();
 try{
  db.sqlite.exec('CREATE TABLE state(id TEXT PRIMARY KEY,payload TEXT NOT NULL)');
  const insert=db.sqlite.prepare('INSERT INTO state VALUES(?,?)');
  for(const date of ['2026-12-01','2026-12-02','2026-12-07']){
   insert.run('details:'+date,JSON.stringify({date,indices:{KOSPI:{value:5000}},flowsIntegrated:{date,status:'verified',scope:'KRX+NXT',unit:'억원',asOf:date+'T06:30:00Z',segments:{KOSPI:{individual:100,foreign:-80,institution:-20}}}}));
  }
  insert.run('unrelated:2026-12-01','{}');
  const result=await readDailyInvestor({DB:db},'2026-12-02');
  assert.deepEqual(result.markets.KOSPI.map(p=>p.date),['2026-12-01','2026-12-02']);
 }finally{db.close();}
});
