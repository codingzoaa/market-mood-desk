import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fromNotices,createClient,readFills,readChart,handleNamuh,normalizeFill,nhRequest,fillSyncSlot,syncFills,getSecret,putSecret,readPnl} from '../worker/namuh.mjs';
import {keyHash} from '../worker/personal-notes.mjs';

function fakeDB(){const m=new Map();return {m,prepare(sql){return {bind(...a){return {
 first:async()=>m.has(a[0])?{payload:m.get(a[0])}:null,
 run:async()=>{m.set(a[0],a[1]);}}}}}}}
const ENV=()=>({DB:fakeDB(),NHPLUG_APP_KEY:'test-app-key',NHPLUG_APP_SECRET:'test-app-secret'});
const ok=json=>({status:200,json,text:JSON.stringify(json),cts:null,ctsFlag:null});
const noWait={now:()=>0,wait:async()=>{}};

test('토큰은 한 번만 발급해 암호화 보관하고 401이면 한 번만 다시 받는다',async()=>{
 const env=ENV();let issued=0,calls=0;
 const io=async(path,o)=>{if(path==='/oauth2/token'){issued++;assert.equal(o.query.appkey,'test-app-key');return ok({access_token:'tok'+issued,expires_in:86400});}
  calls++;if(calls===2)return {status:401,json:{},text:'',cts:null};assert.equal(o.headers.Authorization,'Bearer tok'+issued);return ok({Output_0:[]});};
 const c=createClient(env,{io,...noWait});await c.call('/n2/acctinfo',{});assert.equal(issued,1);
 const raw=env.DB.m.get('namuh:token');assert.ok(raw&&!raw.includes('tok1'),'토큰 평문이 저장되면 안 됩니다');
 await createClient(env,{io,...noWait}).call('/n2/acctinfo',{});assert.equal(issued,2);
 await createClient(env,{io,...noWait}).call('/n2/acctinfo',{});assert.equal(issued,2,'캐시된 토큰을 다시 씁니다');
});

test('일별 체결을 계좌별로 모으고, 지난 날짜는 캐시해 다시 조회하지 않는다',async()=>{
 const env=ENV();let exec=0;
 const io=async(path,o)=>{
  if(path==='/oauth2/token')return ok({access_token:'t',expires_in:86400});
  if(path==='/n2/acctinfo')return ok({Output_0:[{acct_no:'12345678901',acct_type:'01'},{acct_no:'99999999999',acct_type:'03'}]});
  exec++;const inp=o.body.Input_0;assert.equal(inp.act_no,'12345678901');assert.equal(inp.ost_cns_dit,'1');assert.ok(!('itg_orr_no' in inp),'빈 통합주문번호는 보내지 않습니다');
  if(inp.orr_dt==='20261216'&&!o.headers.cts)return {...ok({Output_0:[{itg_orr_no:'2',iem_cd:'005930',iem_nm:'삼성전자',sby_dit_cd_nm:'현금매도',tot_cns_qty:'10',cns_avg_uit_pr:'172000',cns_amt:'1720000',cfd_lon_cd:'00'}]}),cts:'k1',ctsFlag:'Y'};
  if(inp.orr_dt==='20261216')return ok({Output_0:[{itg_orr_no:'1',iem_cd:'005930',iem_nm:'삼성전자',sby_dit_cd_nm:'현금매수',tot_cns_qty:'10',cns_avg_uit_pr:'170000',cns_amt:'1700000',cfd_lon_cd:'00'}]});
  return ok({Output_0:[],rsp_cd:'00001',rsp_msg:'조회할 내역이 없습니다'});
 };
 const client=createClient(env,{io,...noWait});
 const r=await readFills(env,'2026-12-16','2026-12-18',{client,today:'2026-12-21'});
 assert.equal(r.days,3);assert.equal(r.fetched,3);assert.deepEqual(r.fills.map(f=>[f.date,f.no,f.side,f.qty,f.price]),[['2026-12-16','1','buy',10,170000],['2026-12-16','2','sell',10,172000]]);
 assert.equal(r.fills[0].acct,'*******8901');assert.equal(exec,12);
 const again=await readFills(env,'2026-12-16','2026-12-18',{client,today:'2026-12-21'});assert.equal(again.fetched,0);assert.equal(exec,12);assert.equal(again.fills.length,2);
 await assert.rejects(readFills(env,'2026-10-01','2026-12-18',{client,today:'2026-12-21'}),/RANGE_TOO_LONG/);
});

test('체결 행 정리: 미체결·구분 없는 행은 버린다',()=>{
 assert.equal(normalizeFill({tot_cns_qty:'0',sby_dit_cd_nm:'현금매수'},'2026-12-16','1'),null);
 assert.equal(normalizeFill({tot_cns_qty:'3',sby_dit_cd_nm:'정정'},'2026-12-16','1'),null);
 assert.equal(normalizeFill({tot_cns_qty:'3',sby_dit_cd_nm:'신용매수',iem_cd:'A000660',cfd_lon_cd:'01',cns_avg_uit_pr:'1000'},'2026-12-16','1').code,'000660');
});

test('차트는 일봉·분봉을 오래된 순으로 정리한다',async()=>{
 const env=ENV();
 const io=async(path,o)=>{if(path==='/oauth2/token')return ok({access_token:'t',expires_in:86400});const i=o.body.Input_0;
  if(i.gubun==='5'){assert.equal(i.xtick,'5');return ok({Output_0:{iem_nm:'삼성전자'},Output_1:[{bsop_date:'20261216',bsop_time:'091000',stck_oprc:'2',stck_hgpr:'3',stck_lwpr:'1',stck_prpr:'2',vol:'5'},{bsop_date:'20261215',bsop_time:'151500',stck_oprc:'2',stck_hgpr:'3',stck_lwpr:'1',stck_prpr:'2',vol:'5'},{bsop_date:'20261216',bsop_time:'090500',stck_oprc:'2',stck_hgpr:'3',stck_lwpr:'1',stck_prpr:'2',vol:'5'}]});}
  return ok({Output_0:{iem_nm:'삼성전자'},Output_1:[{bsop_date:'20261218',stck_oprc:'10',stck_hgpr:'12',stck_lwpr:'9',stck_prpr:'11',vol:'100'},{bsop_date:'20261217',stck_oprc:'9',stck_hgpr:'11',stck_lwpr:'8',stck_prpr:'10',vol:'90'}]});};
 const client=createClient(env,{io,...noWait});
 const d=await readChart(env,{code:'005930',tf:'D'},{client,today:'2026-12-21'});assert.deepEqual(d.bars.map(b=>b.d),['20261217','20261218']);assert.equal(d.name,'삼성전자');
 const m=await readChart(env,{code:'005930',tf:'5m',end:'2026-12-16'},{client,today:'2026-12-21'});assert.deepEqual(m.bars.map(b=>b.t),['090500','091000']);
 await assert.rejects(readChart(env,{code:'../x'},{client}),/CODE/);
 const n=await readChart(env,{code:'0088m0',tf:'D'},{client,today:'2026-12-21'});assert.equal(n.bars.length,2);/* 신규 상장주는 영문이 섞인 단축코드 */
});

test('분봉 통합(UNT) 조회: 전체장으로 묻고, 비면 KRX 정규장으로 되돌린다',async()=>{
 const env=ENV(),seen=[];let unt=true;
 const bar=(d,t)=>({bsop_date:d,bsop_time:t,stck_oprc:'2',stck_hgpr:'3',stck_lwpr:'1',stck_prpr:'2',vol:'5'});
 const io=async(path,o)=>{if(path==='/oauth2/token')return ok({access_token:'t',expires_in:86400});const i=o.body.Input_0;seen.push(i.market_cd+'/'+i.view_main_yn);
  if(i.market_cd==='UNT')return ok({Output_0:{iem_nm:'두산'},Output_1:unt?[bar('20261222','080100'),bar('20261222','195900')]:[]});
  return ok({Output_0:{iem_nm:'두산'},Output_1:[bar('20261222','090100')]});};
 const client=createClient(env,{io,...noWait});
 const a=await readChart(env,{code:'000150',tf:'1m',end:'2026-12-22',mkt:'UNT'},{client,today:'2026-12-22'});
 assert.equal(a.basis,'UNT');assert.deepEqual(a.bars.map(b=>b.t),['080100','195900']);assert.deepEqual(seen,['UNT/N']);assert.match(a.source,/통합/);
 unt=false;seen.length=0;
 const b=await readChart(env,{code:'000150',tf:'1m',end:'2026-12-22',mkt:'UNT'},{client,today:'2026-12-22'});
 assert.equal(b.basis,'KRX');assert.deepEqual(b.bars.map(x=>x.t),['090100']);assert.deepEqual(seen,['UNT/N','KRX/Y']);
 const d=await readChart(env,{code:'000150',tf:'D',mkt:'UNT'},{client,today:'2026-12-22'});assert.equal(d.basis,'KRX');
 await assert.rejects(readChart(env,{code:'000150',tf:'1m',mkt:'NXT'},{client}),/MARKET/);
});

test('개인 노트 소유 키가 아니면 나무 조회를 막는다',async()=>{
 const env=ENV(),reply=(d,s=200)=>({d,s}),key='a'.repeat(40);
 const req=(k,p='/api/namuh/status')=>new Request('https://x.test'+p,{headers:k?{authorization:'Bearer '+k}:{}});
 assert.equal((await handleNamuh(req(null),env,reply)).s,401);
 assert.equal((await handleNamuh(req(key),env,reply)).d.error,'OWNER_NOT_SET');
 env.DB.m.set('pnote:owner',JSON.stringify({hash:await keyHash(key)}));
 assert.equal((await handleNamuh(req('b'.repeat(40)),env,reply)).s,403);
 assert.deepEqual((await handleNamuh(req(key),env,reply)).d,{configured:true,notice:null,fillSync:null,fillsDiag:null});
 assert.equal((await handleNamuh(req(key),{...env,NHPLUG_APP_KEY:''},reply)).d.configured,false);
 assert.equal((await handleNamuh(req(key,'/api/namuh/fills?from=x&to=y'),{DB:env.DB},reply)).d.error,'NAMUH_NOT_CONFIGURED');
});

test('정해진 나무 호스트·경로로만 TLS 요청을 보낸다',async()=>{
 const enc=new TextEncoder();let target,written='';
 const body='{"Output_0":[]}';
 const connector=(t,o)=>{target=[t,o];return {opened:Promise.resolve(),closed:Promise.resolve(),close:async()=>{},
  readable:new ReadableStream({start(c){c.enqueue(enc.encode('HTTP/1.1 200 OK\r\nContent-Type: application/json\r\ncts: next1\r\ncts_flag: Y\r\nContent-Length: '+body.length+'\r\n\r\n'+body));c.close();}}),
  writable:new WritableStream({write(v){written+=new TextDecoder().decode(v);}})};};
 const r=await nhRequest('/krstock/inquiry/v1/dailyOrderExecution',{body:{Input_0:{}},headers:{Authorization:'Bearer t'},connector});
 assert.deepEqual(target,[{hostname:'api.nhplug.com',port:8443},{secureTransport:'on',allowHalfOpen:true}]);
 assert.equal(r.cts,'next1');assert.equal(r.ctsFlag,'Y');assert.match(written,/^POST \/krstock\/inquiry\/v1\/dailyOrderExecution HTTP\/1.1/);
 await assert.rejects(nhRequest('/krstock/order/v1/cashBuy',{connector}),/PATH_REJECTED/);
 written='';await nhRequest('/common/inquiry/v1/periodPnlDetail',{body:{Input_0:{}},headers:{Authorization:'Bearer t'},connector});assert.match(written,/^POST \/common\/inquiry\/v1\/periodPnlDetail HTTP/);/* 실현손익 조회 경로 허용 */
});

test('체결 자동 저장은 거래일 08:00~20:00 KST 30분마다 한 번씩만 돈다',async()=>{
 const at=s=>new Date(s);
 assert.deepEqual(fillSyncSlot(at('2026-12-22T08:00:00+09:00')),{date:'2026-12-22',slot:'0800'});
 assert.deepEqual(fillSyncSlot(at('2026-12-22T13:34:00+09:00')),{date:'2026-12-22',slot:'1330'});
 assert.deepEqual(fillSyncSlot(at('2026-12-22T20:00:00+09:00')),{date:'2026-12-22',slot:'2000'});
 assert.equal(fillSyncSlot(at('2026-12-22T13:35:00+09:00')),null);
 assert.equal(fillSyncSlot(at('2026-12-22T07:30:00+09:00')),null);
 assert.equal(fillSyncSlot(at('2026-12-22T20:30:00+09:00')),null);
 assert.equal(fillSyncSlot(at('2026-12-26T10:00:00+09:00')),null,'토요일');
 const env=ENV();let exec=0;
 const io=async(path,o)=>{if(path==='/oauth2/token')return ok({access_token:'t',expires_in:86400});
  if(path==='/n2/acctinfo')return ok({Output_0:[{acct_no:'12345678901',acct_type:'01'}]});
  exec++;assert.equal(o.body.Input_0.orr_dt,'20261222');return ok({Output_0:[{itg_orr_no:'7',iem_cd:'000150',iem_nm:'두산',sby_dit_cd_nm:'현금매수',tot_cns_qty:'2',cns_avg_uit_pr:'500000',cns_amt:'1000000',cfd_lon_cd:'00'}]});};
 const client=createClient(env,{io,...noWait}),now=at('2026-12-22T10:01:00+09:00');
 const v=await syncFills(env,{now,client});assert.equal(v.fills.length,1);assert.equal(exec,3);
 await syncFills(env,{now,client});assert.equal(exec,3,'같은 칸은 다시 받지 않습니다');
 assert.equal((await getSecret(env,'namuh:fills-live:2026-12-22')).slot,'1000');
 assert.ok(!env.DB.m.get('namuh:fills-live:2026-12-22').includes('두산'),'평문으로 저장하지 않습니다');
 assert.equal(JSON.parse(env.DB.m.get('namuh:fills-sync')).count,1);
 assert.equal(await syncFills(env,{now:at('2026-12-22T10:10:00+09:00'),client}),null);
});

test('같은 주문번호가 시장별로 나뉘어 오면 합치고, 같은 행이 두 번 오면 하나만 남긴다',async()=>{
 const env=ENV();
 const row=(no,mkt,q,p)=>({itg_orr_no:no,iem_cd:'092870',iem_nm:'엑스게이트',sby_dit_cd_nm:'현금매수',tot_cns_qty:String(q),cns_avg_uit_pr:String(p),cns_amt:String(q*p),cns_cnt:'2',cfd_lon_cd:'00',rmt_mkt_cd:mkt});
 const io=async(path,o)=>{if(path==='/oauth2/token')return ok({access_token:'t',expires_in:86400});
  if(path==='/n2/acctinfo')return ok({Output_0:[{acct_no:'12345678901',acct_type:'01'}]});
  if(!o.headers.cts)return {...ok({Output_0:[row('5','KRX',60,30000),row('5','NXT',40,30100),row('6','KRX',10,30200)]}),cts:'k',ctsFlag:'Y'};
  return ok({Output_0:[row('6','KRX',10,30200),row('7','NXT',5,30300)]});};
 const r=await readFills(env,'2026-12-22','2026-12-22',{client:createClient(env,{io,...noWait}),today:'2026-12-22'});
 assert.deepEqual(r.fills.map(f=>[f.no,f.qty,f.market,f.count]),[['5',100,'KRX+NXT',4],['6',10,'KRX',2],['7',5,'NXT',2]]);
 assert.equal(r.fills[0].amount,60*30000+40*30100);assert.equal(r.fills[0].price,30040);
});

test('호출 한도(429)에 걸리면 기다렸다가 세 번까지 다시 부르고, 그래도 안 되면 알린다',async()=>{
 const env=ENV();let n=0,waits=[];
 const mk=fail=>async(path)=>{if(path==='/oauth2/token')return ok({access_token:'t',expires_in:86400});n++;return n<=fail?{status:429,json:{},text:'',cts:null}:ok({Output_0:[]});};
 const c=createClient(env,{io:mk(2),now:()=>0,wait:async ms=>{waits.push(ms)}});
 await c.call('/n2/acctinfo',{});assert.equal(n,3);assert.equal(waits.filter(w=>w>=700).length,2);
 n=0;const d=createClient(env,{io:mk(9),now:()=>0,wait:async()=>{}});
 await assert.rejects(d.call('/n2/acctinfo',{}),/NAMUH_RATE_LIMITED/);assert.equal(n,4);
});

test('시장 전체(00)에 일부 시장만 와도 거래소(01)·코스닥(02)을 따로 물어 합친다',async()=>{
 const env=ENV();
 const row=(no,code,side,q)=>({itg_orr_no:no,iem_cd:code,iem_nm:code,sby_dit_cd_nm:side,tot_cns_qty:String(q),cns_avg_uit_pr:'1000',cns_amt:String(q*1000),cfd_lon_cd:'00'});
 const io=async(path,o)=>{if(path==='/oauth2/token')return ok({access_token:'t',expires_in:86400});
  if(path==='/n2/acctinfo')return ok({Output_0:[{acct_no:'12345678901',acct_type:'01'}]});
  const m=o.body.Input_0.orr_mkt_cd;
  if(m==='00'||m==='02')return ok({Output_0:[row('3','092870','현금매도',10)]});
  return ok({Output_0:[row('1','005935','현금매수',5),row('2','122630','현금매수',7)]});};
 const r=await readFills(env,'2026-12-22','2026-12-22',{client:createClient(env,{io,...noWait}),today:'2026-12-22'});
 assert.deepEqual(r.fills.map(f=>f.no),['1','2','3']);
 const d=JSON.parse(env.DB.m.get('namuh:fills-diag'));assert.equal(d.orders,3);assert.deepEqual(d.pages.map(p=>p.mkt),['00','01','02']);assert.ok(!JSON.stringify(d).includes('092870'),'진단에 종목코드를 남기지 않습니다');
});

test('체결통보가 조회보다 많으면 모자란 만큼만 통보로 채운다',()=>{
 const fills=[{date:'2026-12-22',no:'5',code:'005935',side:'buy',qty:10,acct:'*1'}];
 const n=(no,q,t,side='2')=>({no,code:'005935',name:'삼성전자우',side,qty:q,price:60000,time:t,timeSource:'conctime'});
 const add=fromNotices(fills,[n('5',10,'09:01:00'),n('9',4,'10:00:00'),n('9',3,'10:00:05'),n('11',2,'11:00:00','1')],'2026-12-22');
 assert.equal(add.length,2);
 const b=add.find(x=>x.side==='buy');assert.equal(b.no,'9');assert.equal(b.qty,7);assert.equal(b.count,2);assert.equal(b.src,'notice');
 assert.equal(add.find(x=>x.side==='sell').qty,2);
 assert.equal(fromNotices(fills,[n('77',10,'09:01:00')],'2026-12-22').length,0,'수량이 같으면 번호가 달라도 더하지 않습니다');
});

test('지난날 조회가 비거나 일부만 오면 장중 저장본에만 있는 주문을 더하고, 빈 캐시는 저장본이 있으면 다시 묻는다',async()=>{
 const env=ENV();let exec=0,give=false;
 const io=async(path,o)=>{
  if(path==='/oauth2/token')return ok({access_token:'t',expires_in:86400});
  if(path==='/n2/acctinfo')return ok({Output_0:[{acct_no:'12345678901',acct_type:'01'}]});
  exec++;const inp=o.body.Input_0;
  if(give&&inp.orr_mkt_cd==='02')return ok({Output_0:[{itg_orr_no:'7',iem_cd:'005930',iem_nm:'삼성전자',sby_dit_cd_nm:'현금매도',tot_cns_qty:'5',cns_avg_uit_pr:'1000',cns_amt:'5000',cfd_lon_cd:'00'}]});
  return ok({Output_0:[],rsp_cd:'00001',rsp_msg:'조회할 내역이 없습니다'});
 };
 const client=createClient(env,{io,...noWait});
 await putSecret(env,'namuh:fills3:2026-12-22',{fills:[],at:'x'});/* 예전에 비어서 저장된 캐시 */
 await putSecret(env,'namuh:fills-live:2026-12-22',{fills:[{date:'2026-12-22',no:'5',acct:'*******8901',code:'005930',name:'삼성전자',side:'buy',kind:'매수',qty:5,price:900,amount:4500}],slot:'2000'});
 let r=await readFills(env,'2026-12-22','2026-12-22',{client,today:'2026-12-23'});
 assert.equal(r.fetched,1);assert.deepEqual(r.fills.map(f=>[f.no,f.side]),[['5','buy']]);
 give=true;await putSecret(env,'namuh:fills3:2026-12-22',{fills:[],at:'x'});
 r=await readFills(env,'2026-12-22','2026-12-22',{client,today:'2026-12-23'});
 assert.deepEqual(r.fills.map(f=>[f.no,f.side]).sort(),[['5','buy'],['7','sell']]);
 const n=exec;r=await readFills(env,'2026-12-22','2026-12-22',{client,today:'2026-12-23'});assert.equal(exec,n,'채워진 캐시는 다시 묻지 않습니다');assert.equal(r.fills.length,2);
});

test('1분봉: 연속조회키가 본문(ctsz)으로만 와도 다음 쪽을 묻고, 그날 첫 봉까지 못 받으면 full:false',async()=>{
 const env=ENV(),seen=[];let stop=false;
 const bar=(t)=>({bsop_date:'20261224',bsop_time:t,stck_oprc:'2',stck_hgpr:'3',stck_lwpr:'1',stck_prpr:'2',vol:'5'});
 const io=async(path,o)=>{if(path==='/oauth2/token')return ok({access_token:'t',expires_in:86400});
  seen.push({cts:o.headers.cts||null,flag:o.headers.cts_flag||null});
  if(!o.headers.cts)return ok({Output_0:{iem_nm:'X',ctsz30:stop?'':'K2'},Output_1:[bar('200000'),bar('130100')]});
  return ok({Output_0:{iem_nm:'X'},Output_1:[bar('130000'),bar('080100'),{...bar('195900'),bsop_date:'20261223'}]});};
 const client=createClient(env,{io,...noWait});
 let r=await readChart(env,{code:'005930',tf:'1m',end:'2026-12-24',mkt:'KRX'},{client,today:'2026-12-24'});
 assert.deepEqual(seen.map(x=>x.cts),[null,'K2']);assert.equal(seen[1].flag,'Y');
 assert.deepEqual(r.bars.map(b=>b.t),['080100','130000','130100','200000']);assert.equal(r.full,true);
 stop=true;seen.length=0;
 r=await readChart(env,{code:'000660',tf:'1m',end:'2026-12-24',mkt:'KRX'},{client,today:'2026-12-24'});
 assert.equal(seen.length,1);assert.equal(r.full,false);
});

test('실현손익: 기간손익 상세를 날짜마다 묻고 매도 행을 종목별로 합치며, 지난날은 캐시한다',async()=>{
 const env=ENV();const seen=[];
 const io=async(path,o)=>{
  if(path==='/oauth2/token')return ok({access_token:'t',expires_in:86400});
  if(path==='/n2/acctinfo')return ok({Output_0:[{acct_no:'12345678901',acct_type:'01'}]});
  assert.equal(path,'/common/inquiry/v1/periodPnlDetail');const i=o.body.Input_0;seen.push(i.orr_dt);
  assert.equal(i.fc_sec_trd_nat_cd,'000');assert.equal(i.cur_cd,'KRW');assert.equal(i.iqr_dit,'2');
  if(i.orr_dt==='20261222')return ok({Output_0:[
   {iem_cd:'A005930',iem_nm:'삼성전자',sby_dit_cd_nm:'매도',dcp_cns_qty:5,fc_sby_cns_amt:500000,fc_sby_fee:70,fc_sby_trd_tax:900,sdr_xps1:970,rzt_pls_amt:9030,fc_phs_amt:490000},
   {iem_cd:'005930',iem_nm:'삼성전자',sby_dit_cd_nm:'매도',dcp_cns_qty:5,fc_sby_cns_amt:510000,rzt_pls_amt:-1000},
   {iem_cd:'000660',iem_nm:'SK하이닉스',sby_dit_cd_nm:'매수',dcp_cns_qty:1,fc_sby_cns_amt:100000,rzt_pls_amt:0}]});
  return ok({rsp_cd:'00001',rsp_msg:'조회할 내역이 없습니다'});
 };
 const client=createClient(env,{io,...noWait});
 const r=await readPnl(env,'2026-12-22','2026-12-23',{client,today:'2026-12-24'});
 assert.equal(r.fetched,2);assert.equal(r.rows.length,1);
 assert.deepEqual([r.rows[0].date,r.rows[0].code,r.rows[0].qty,r.rows[0].pnl,r.rows[0].fee,r.rows[0].tax],['2026-12-22','005930',10,8030,70,900]);
 assert.equal(r.rows[0].acct,'*******8901');
 const again=await readPnl(env,'2026-12-22','2026-12-23',{client,today:'2026-12-24'});assert.equal(again.fetched,0);assert.equal(again.rows[0].pnl,8030);
});
