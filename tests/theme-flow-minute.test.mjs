import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import worker from '../worker/index.mjs';
import {collectThemeMinute,minuteSlot,MINUTE_CRON} from '../worker/theme-flow-minute.mjs';
const DAY='2026-12-18',NOW=new Date(DAY+'T01:02:00Z');// 10:02 KST 금요일
function setup({trading=true,busy=0,status=200,now=NOW,chartDate=DAY}={}){
 const rows=new Map([['oauth',JSON.stringify({token:'t',expires:Date.parse(DAY+'T09:00:00Z')})]]),log={requests:[],closed:0,opens:0,deleted:0};
 const DB={prepare:sql=>{const st=(...a)=>({sql,a,first:async()=>/snapshots/.test(sql)?(trading?{date:DAY}:null):/id='oauth'/.test(sql)?{payload:rows.get('oauth')}:rows.has(a[0])?{payload:rows.get(a[0])}:null,all:async()=>({results:[]}),run:async()=>{if(/DELETE/.test(sql))log.deleted++;}});return {...st(),bind:st};},batch:async list=>{for(const x of list)if(/INSERT/.test(x.sql))rows.set(x.a[0],x.a[1]);}};
 let t=now.getTime()+1000;const clock=()=>t,pause=async ms=>{t+=ms;};
 const open=async()=>{log.opens++;if(log.opens<=busy)throw Object.assign(Error('LS_SESSION_BUSY'),{code:'LS_SESSION_BUSY'});return {close:async()=>{log.closed++;},fetch:async(url,o)=>{const body=JSON.parse(o.body);if(body.t8410InBlock){log.requests.push('chart');t+=200;return Response.json({rsp_cd:'00000',t8410OutBlock:{s_time:'090000'},t8410OutBlock1:[{date:chartDate.replaceAll('-','')}]});}const b=body.t1463InBlock;log.requests.push([b.gubun,b.idx,b.exchgubun]);if(status!==200)return Response.json({},{status});t+=200;
  const base=b.gubun==='1'?100000:200000;return Response.json({rsp_cd:'00000',t1463OutBlock:{idx:b.idx?0:20},t1463OutBlock1:Array.from({length:20},(_,i)=>({shcode:String(base+b.idx+i),hname:'종목'+(base+b.idx+i),price:1000,diff:'1.5',sign:'2',value:5000}))});}};};
 return {env:{DB,LS_APP_KEY:'k',LS_APP_SECRET:'s'},opt:{now,clock,pause,open},rows,log};
}
const frames=rows=>JSON.parse(rows.get('theme-flow:v1:'+DAY)||'{"frames":[]}').frames;
test('saves a one-minute KRX+NXT frame from both markets with the shared token',async()=>{
 const x=setup();assert.equal(await collectThemeMinute(x.env,x.opt),'saved');
 assert.deepEqual(x.log.requests,[['1',0,'U'],['1',20,'U'],['2',0,'U'],['2',20,'U']]);
 const f=frames(x.rows);assert.equal(f.length,1);assert.equal(f[0].t,'10:02');assert.equal(f[0].r.length,80);assert.equal(f[0].r[0][2],150);assert.equal(x.log.closed,1);
});
test('leaves 5-minute marks, holidays and closed hours alone',async()=>{
 assert.equal(minuteSlot(new Date(DAY+'T01:05:00Z')),false);assert.equal(minuteSlot(new Date(DAY+'T07:30:00Z')),false);assert.equal(minuteSlot(NOW),true);
 const x=setup({trading:false});assert.equal(await collectThemeMinute(x.env,x.opt),'unverified');assert.equal(x.log.opens,0);
});
test('rests during the closing auction and collects the close once at 15:31',()=>{
 const on=t=>minuteSlot(new Date(DAY+'T'+t+':00Z'));
 assert.deepEqual(['06:19','06:21','06:29','06:31','06:32','06:41'].map(on),[true,false,false,true,false,false]);
});
test('waits briefly for the shared LS session and gives up instead of blocking others',async()=>{
 const a=setup({busy:3});assert.equal(await collectThemeMinute(a.env,a.opt),'saved');
 const b=setup({busy:99});assert.equal(await collectThemeMinute(b.env,b.opt),'busy');assert.ok(b.log.opens<=9);assert.equal(frames(b.rows).length,0);
});
test('an auth failure closes the session, clears the cached token and stores nothing',async()=>{
 const x=setup({status:401});await assert.rejects(collectThemeMinute(x.env,x.opt),{code:'LS_AUTH_FAILED'});assert.equal(x.log.closed,1);assert.equal(x.log.deleted,1);assert.equal(frames(x.rows).length,0);
});
test('the one-minute cron runs only the theme and Nasdaq futures collectors',async()=>{
 assert.ok(JSON.parse(readFileSync('worker/wrangler.jsonc','utf8')).triggers.crons.includes(MINUTE_CRON));
 const jobs=[];worker.scheduled({cron:MINUTE_CRON,scheduledTime:NOW.getTime()},{},{waitUntil:p=>jobs.push(p)});assert.equal(jobs.length,2);await Promise.all(jobs);
});
test('checks the market itself right after the open so frames start at 09:01',async()=>{
 const now=new Date(DAY+'T00:01:00Z'),x=setup({trading:false,now});assert.equal(await collectThemeMinute(x.env,x.opt),'saved');
 assert.equal(x.log.requests[0],'chart');assert.equal(frames(x.rows)[0].t,'09:01');
 const h=setup({trading:false,now,chartDate:'2026-12-17'});assert.equal(await collectThemeMinute(h.env,h.opt),'unverified');assert.deepEqual(h.log.requests,['chart']);assert.equal(frames(h.rows).length,0);assert.equal(h.log.closed,1);
 const late=setup({trading:false,now:new Date(DAY+'T00:31:00Z')});assert.equal(await collectThemeMinute(late.env,late.opt),'unverified');assert.equal(late.log.opens,0);
});
