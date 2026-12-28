import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeNotice,runNoticeSession,noticeWindow,readNotices} from '../worker/namuh-notice.mjs';
import {attachTimes,readFills,createClient} from '../worker/namuh.mjs';

function fakeDB(){const m=new Map();return {m,prepare(){return {bind(...a){return {first:async()=>m.has(a[0])?{payload:m.get(a[0])}:null,run:async()=>{m.set(a[0],a[1]);}}}}}}}
const ENV=()=>({DB:fakeDB(),NHPLUG_APP_KEY:'k',NHPLUG_APP_SECRET:'s'});
const d2=(b)=>({header:{tr_cd:'d2',tr_key:''},body:b});

test('체결통보를 시각·가격·수량으로 정리하고 거부·응답은 버린다',()=>{
 const at=Date.parse('2026-12-22T00:35:12Z');
 const n=normalizeNotice(d2({orderno:'0000012345',issuecd:'A005930',issue_nm:'삼성전자',slbygb:'2',concgty:'7',concprc:'171500',conctime:'093511',accountno:'12345678901'}),at);
 assert.deepEqual([n.no,n.code,n.qty,n.price,n.time,n.timeSource,n.acct],['12345','005930',7,171500,'09:35:11','conctime','*******8901']);
 assert.equal(normalizeNotice(d2({concqty:'3',concprc:'100',conctime:''}),at).time,'09:35:12','시각이 없으면 받은 시각을 씁니다');
 assert.equal(normalizeNotice(d2({concqty:'3',concprc:'100',rejgb:'1'}),at),null);
 assert.equal(normalizeNotice({header:{tr_cd:'d2',rsp_cd:'00000',tr_type:'1'},body:{}},at),null);
 assert.equal(normalizeNotice(d2({concqty:'0',concprc:'100'}),at),null);
});

test('세션은 d2를 등록하고 통보를 날짜별로 암호화 저장한 뒤 해제한다',async()=>{
 const env=ENV();env.DB.m.set('x',1);
 const {putSecret}=await import('../worker/namuh.mjs');await putSecret(env,'namuh:token',{token:'tok',exp:Date.now()+1e6});
 const sent=[],L={};let closed=false;
 const ws={send:m=>sent.push(JSON.parse(m)),close:()=>{closed=true;},addEventListener:(k,f)=>{L[k]=f;}};
 const now=Date.parse('2026-12-22T00:35:12Z');
 const p=runNoticeSession(env,{open:async()=>ws,until:now+50,now:()=>now});
 for(let i=0;i<200&&!L.message;i++)await new Promise(r=>setTimeout(r,5));// 느린 컴퓨터에서도 세션이 듣기 시작한 뒤에 보냅니다
 L.message({data:JSON.stringify({header:{tr_cd:'d2',tr_type:'1',rsp_cd:'00000',rsp_msg:'정상'},body:{}})});
 L.message({data:JSON.stringify(d2({orderno:'55',issuecd:'005930',slbygb:'2',concqty:'3',concprc:'170000',conctime:'093511'}))});
 L.message({data:JSON.stringify(d2({orderno:'55',issuecd:'005930',slbygb:'2',concqty:'3',concprc:'170000',conctime:'093511'}))});
 const r=await p;
 assert.equal(sent[0].header.token,'tok');assert.equal(sent[0].header.tr_type,'1');assert.equal(sent[0].body.tr_cd,'d2');assert.equal(sent.at(-1).header.tr_type,'2');assert.ok(closed);
 assert.equal(r.saved,2);const list=await readNotices(env,'2026-12-22');assert.equal(list.length,1,'같은 통보는 한 번만');
 assert.ok(!env.DB.m.get('namuh:notice:2026-12-22').includes('170000'),'평문 저장 금지');
 assert.equal(JSON.parse(env.DB.m.get('namuh:notice-status')).lastAck,'00000');
});

test('체결에 통보 시각을 붙인다: 주문번호 우선, 없으면 그날 유일한 같은 종목·방향',()=>{
 const fills=[{no:'00055',code:'005930',side:'sell',qty:3},{no:'60',code:'000660',side:'buy',qty:1},{no:'61',code:'035420',side:'buy',qty:1},{no:'62',code:'035420',side:'buy',qty:1}];
 const notes=[{no:'55',code:'005930',side:'1',qty:3,price:1,time:'10:00:00'},{no:'999',code:'000660',side:'2',qty:1,price:2,time:'09:01:00'},{no:'998',code:'035420',side:'2',qty:1,price:3,time:'09:02:00'}];
 const r=attachTimes(fills,notes);
 assert.equal(r[0].times[0].t,'10:00:00');assert.equal(r[1].times[0].t,'09:01:00');assert.equal(r[2].times,undefined,'애매하면 붙이지 않습니다');
});

test('통보 시간대: 거래일 07:50~20:10만',()=>{
 assert.equal(noticeWindow(new Date('2026-12-22T00:00:00Z')),true);
 assert.equal(noticeWindow(new Date('2026-12-21T22:40:00Z')),false);
 assert.equal(noticeWindow(new Date('2026-12-26T01:00:00Z')),false);
});
