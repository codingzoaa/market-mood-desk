// In-memory D1 stand-in on node:sqlite for unit tests (same prepare/bind/first/all/run shape).
import {DatabaseSync} from 'node:sqlite';
export function memD1(){const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE state(id TEXT PRIMARY KEY,payload TEXT)');let writes=0,reads=0;
 const st=(sql,args=[])=>({bind:(...a)=>st(sql,a),
  first:async()=>{reads++;const r=db.prepare(sql).get(...args);return r??null;},
  all:async()=>{reads++;return {results:db.prepare(sql).all(...args)};},
  run:async()=>{writes++;const r=db.prepare(sql).run(...args);return {meta:{changes:Number(r.changes)}};}});
 return {prepare:sql=>st(sql),batch:async l=>{const o=[];for(const q of l)o.push(await q.run());return o;},db,stats:()=>({reads,writes})};}
