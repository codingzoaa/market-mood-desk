import test from 'node:test';import assert from 'node:assert/strict';
import {parsePremarket,okPremarket,fetchPremarket} from '../worker/us-quotes.mjs';
const body=(ts)=>({data:{STOCKS:{MostActiveByShareVolume:{lastTradeTimestamp:ts,table:{rows:[
 {symbol:'HUBC',name:'Hub Cyber Security Ltd.',lastSalePrice:'$0.109',lastSaleChange:'0',change:'108,479,665.1'},
 {symbol:'NVDA',name:'NVIDIA Corporation Common Stock',lastSalePrice:'$134.34',lastSaleChange:'-7.10',change:'12,345,678.9'},
 {symbol:'SOXL',name:'Direxion Daily Semiconductor Bull 3x Shares',lastSalePrice:'$44.24',lastSaleChange:'0',change:'42,140,614.9'},
 {symbol:'MTEKW',name:'Maris-Tech Ltd. Warrant',lastSalePrice:'$6',lastSaleChange:'1',change:'9,000,000'},
 {symbol:'TSLA',name:'Tesla, Inc. Common Stock',lastSalePrice:'$387.70',lastSaleChange:'-3.84',change:'2,000,000'}]}}}}});
const now=new Date('2026-12-22T12:40:00Z');
test('premarket: every listed stock is kept with tags for penny stocks, warrants and leveraged ETFs; value is price times volume',()=>{const p=parsePremarket(body('Dec 22, 2026 7:29 AM ET'),now);
 assert.deepEqual(p.volume.map(x=>x.symbol),['HUBC','SOXL','NVDA','MTEKW','TSLA']);assert.deepEqual(p.volume.map(x=>x.tag),['penny','etf',null,'warrant',null]);assert.equal(p.value[0].symbol,'SOXL');assert.equal(p.value.find(x=>x.symbol==='NVDA').value,Math.round(134.34*12345678.9));assert.equal(p.asOf,'2026-12-22T12:29:00.000Z');assert.equal(p.volume.find(x=>x.symbol==='NVDA').changePct,-5.02);assert.ok(okPremarket(p));});
test('premarket: yesterday after-hours lists and calls outside 04:00~09:35 ET are ignored',async()=>{assert.throws(()=>parsePremarket(body('Dec 21, 2026 7:04 PM ET'),now),/PRE_STALE_1221_1904/);
 let called=0;assert.equal(await fetchPremarket(async()=>{called++;},new Date('2026-12-22T16:00:00Z')),null);assert.equal(called,0);});
test('premarket: prices are replaced with live premarket quotes from the watchlist',async()=>{const f=async u=>u.includes('marketmovers')?new Response(JSON.stringify(body('Dec 22, 2026 7:29 AM ET'))):new Response(JSON.stringify({data:[{symbol:'NVDA',lastSalePrice:'$130.00',previousClosePrice:141.44}]}));
 const p=await fetchPremarket(f,now);const n=p.volume.find(x=>x.symbol==='NVDA');assert.equal(n.price,130);assert.equal(n.live,true);assert.equal(n.changePct,-8.088);assert.ok(okPremarket(p).volume.find(x=>x.symbol==='NVDA').live);});
