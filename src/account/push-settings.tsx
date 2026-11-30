import {accountFetch} from './auth-client.ts';
import React,{useEffect,useState} from 'react';
const STORAGE='market-note:lossguard-push-device-v1';
const decode=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
export default function PushSettings({apiBase=''}:{apiBase?:string}){
 const [device,setDevice]=useState<any>(null),[status,setStatus]=useState<any>(null),[pending,setPending]=useState(false),[message,setMessage]=useState('');
 async function api(path:string,input?:any){const r=await accountFetch(apiBase+'/api/lossguard/push/'+path,{method:input?'POST':'GET',credentials:apiBase?'omit':'same-origin',redirect:'error',cache:'no-store',headers:input?{'Content-Type':'application/json'}:{},...(input?{body:JSON.stringify(input)}:{})});const d=await r.json();if(!r.ok)throw Error(d.error==='PUSH_SUBSCRIPTION_EXPIRED'?'알림 등록이 만료됐습니다. 알림을 다시 켜주세요.':d.error==='PUSH_TEST_RATE_LIMIT'?'테스트 알림은 1분에 한 번 보낼 수 있습니다.':d.error==='PUSH_DEVICE_LIMIT'?'등록된 알림 기기가 많습니다. 사용하지 않는 기기에서 알림을 꺼주세요.':'서버 알림 설정을 완료하지 못했습니다. 잠시 후 다시 시도하세요.');return d;}
 useEffect(()=>{let saved;try{saved=JSON.parse(localStorage.getItem(STORAGE)||'null');}catch{}if(!saved?.capability)return;setDevice(saved);if(!saved.id)return;let live=true;const refresh=()=>api('status',saved).then(d=>{if(live)setStatus(d);}).catch(()=>{});refresh();const id=setInterval(refresh,30000);return()=>{live=false;clearInterval(id);};},[device?.id]);
 async function enable(){setPending(true);setMessage('');try{
  if(!('serviceWorker'in navigator)||!('PushManager'in window)||typeof Notification==='undefined')throw Error('이 브라우저는 웹 푸시를 지원하지 않습니다. 지원 브라우저에서 접속해 주세요.');
  const permission=await Notification.requestPermission();if(permission!=='granted')throw Error('브라우저의 사이트 알림 권한을 허용해야 받을 수 있습니다.');
  const key=await api('key');if(!key.monitorConfigured)throw Error('서버 감시를 준비 중입니다. 잠시 후 다시 시도하세요.');
  const base=new URL('./',window.location.href),registration=await navigator.serviceWorker.register(new URL('lossguard-sw.js',base).href,{scope:base.href});await navigator.serviceWorker.ready;
  let sub=await registration.pushManager.getSubscription();if(sub&&status?.enabled===false){await sub.unsubscribe();sub=null;}if(!sub)sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decode(key.publicKey)});
  const capability=device?.capability||crypto.randomUUID()+crypto.randomUUID();localStorage.setItem(STORAGE,JSON.stringify({capability}));setDevice({capability});const result=await api('subscribe',{subscription:sub.toJSON(),capability}),saved={id:result.id,capability};localStorage.setItem(STORAGE,JSON.stringify(saved));setDevice(saved);setStatus({enabled:true,monitor:{nextCheckAt:result.nextCheckAt}});setMessage('백그라운드 알림을 켰습니다. 테스트 알림으로 수신을 확인하세요.');
 }catch(e){setMessage((e as Error).message);}finally{setPending(false);}}
 async function disable(){if(!device)return;setPending(true);try{await api('unsubscribe',device);const reg=await navigator.serviceWorker.getRegistration(new URL('./',window.location.href).href);const sub=await reg?.pushManager.getSubscription();await sub?.unsubscribe();localStorage.removeItem(STORAGE);setStatus({enabled:false});setDevice(null);setMessage('이 브라우저의 서버 알림을 껐습니다.');}catch(e){setMessage((e as Error).message);}finally{setPending(false);}}
 async function test(){if(!device)return;setPending(true);try{await api('test',device);setMessage('테스트 푸시를 전송했습니다. 기기 알림을 확인하세요.');setStatus(await api('status',device));}catch(e){setMessage((e as Error).message);}finally{setPending(false);}}
 return <div className="guard-push-settings"><div className="section-heading"><h3>손실 한도 알림</h3><span className={'guard-status '+(status?.enabled?'on':'')}>{status?.enabled?'서버 알림 켜짐':'알림 꺼짐'}</span></div>
 <p className="footnote">화면을 닫아도 등록한 브라우저로 알림을 보냅니다.</p>
 <div className="guard-actions">{status?.enabled?<><button onClick={test} disabled={pending}>테스트 알림 보내기</button><button onClick={disable} disabled={pending||!device?.id}>이 기기 알림 끄기</button></>:<button className="primary" onClick={enable} disabled={pending}>백그라운드 알림 켜기</button>}</div>
 {message&&<p className="notice" role="status">{message}</p>}</div>;
}
