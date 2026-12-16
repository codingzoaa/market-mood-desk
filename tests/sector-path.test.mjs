import test from 'node:test';import assert from 'node:assert/strict';import {SQLiteD1} from './helpers/sqlite-d1.mjs';
import {sectorSnapshot,addSectorPoint,recordSectorPath,readSectorPath} from '../worker/sector-path.mjs';
const st=(sector,c,cap=100)=>({symbol:'X',sector,changePct:c,marketCap:cap});
const map=(asOf,a,b)=>({date:'2026-12-16',asOf,stocks:[st('반도체',a,300),st('반도체',a+1,100),st('반도체',a),st('조선',b),st('조선',b),st('조선',b),st('소수',9),st('소수',9)]});
test('weights each industry by market cap and skips industries under three stocks',()=>{
 assert.deepEqual(sectorSnapshot(map('2026-12-16T01:00:00Z',1,-2).stocks).map(x=>[x.name,x.c]),[['반도체',1.2],['조선',-2]]);});
test('adds one point per snapshot, ignores pre-open, and keeps a single close point',()=>{let p=null;
 p=addSectorPoint(p,map('2026-12-15T23:50:00Z',0,0));assert.equal(p,null);
 p=addSectorPoint(p,map('2026-12-16T00:05:00Z',1,-1));p=addSectorPoint(p,map('2026-12-16T00:05:40Z',2,-1));
 assert.deepEqual(p.points.map(x=>x.t),['09:05']);assert.equal(p.points[0].v[0],2.2);
 p=addSectorPoint(p,map('2026-12-16T06:31:00Z',3,-1));p=addSectorPoint(p,map('2026-12-16T06:50:00Z',4,-1));p=addSectorPoint(p,map('2026-12-16T07:10:00Z',9,-1));
 assert.deepEqual(p.points.map(x=>x.t),['09:05','15:30']);assert.equal(p.points[1].close,true);assert.equal(p.points[1].v[0],4.2,'16:00 single-price trades are ignored');});
test('stores and reads the day path',async()=>{const db=new SQLiteD1();db.sqlite.exec('CREATE TABLE state(id TEXT PRIMARY KEY,payload TEXT)');const env={DB:db};
 assert.equal((await readSectorPath(env,'2026-12-16')).status,'waiting');
 await recordSectorPath(env,map('2026-12-16T00:05:00Z',1,-1));await recordSectorPath(env,map('2026-12-16T00:10:00Z',1.5,-1));
 const p=await readSectorPath(env,'2026-12-16');assert.equal(p.points.length,2);assert.deepEqual(p.sectors.map(s=>s.name),['반도체','조선']);});

import {recordKrxCloseChange,readKrxCloseChange} from '../worker/sector-path.mjs';
test('KRX closing change is frozen between the close and 16:00',async()=>{const db=new SQLiteD1();db.sqlite.exec('CREATE TABLE state(id TEXT PRIMARY KEY,payload TEXT)');const env={DB:db};
 assert.equal(await recordKrxCloseChange(env,map('2026-12-16T06:00:00Z',1,1)),null);
 await recordKrxCloseChange(env,map('2026-12-16T06:45:00Z',2,1));assert.equal(await recordKrxCloseChange(env,map('2026-12-16T07:05:00Z',5,1)),null);
 assert.equal((await readKrxCloseChange(env,'2026-12-16')).asOf,'2026-12-16T06:45:00Z');});
