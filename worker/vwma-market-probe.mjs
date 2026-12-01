import {createCoordinatedSession} from './ls-session.mjs';
import {accessToken,tr,kst} from './ls.mjs';
// Fixed read-only chart requests. No orders, account queries or arbitrary upstreams.
export async function probeVwmaIntegrated(env){
 const session=await createCoordinatedSession(env,{attempts:1});
 try{
  const token=await accessToken(env,session.fetch,Date.now(),false),date=kst().date.replaceAll('-',''),out=[];
  for(const code of ['t8452','t8451']){
   await new Promise(r=>setTimeout(r,1100));
   const body=code==='t8452'?{shcode:'000660',ncnt:240,qrycnt:120,nday:'0',sdate:'',stime:'',edate:date,etime:'',cts_date:'',cts_time:'',comp_yn:'N',exchgubun:'U'}:{shcode:'000660',gubun:'2',qrycnt:120,sdate:'',edate:date,cts_date:'',comp_yn:'N',sujung:'N',exchgubun:'U'};
   const response=await tr(token,code,body,undefined,session.fetch),raw=response.data[code+'OutBlock1'],meta=response.data[code+'OutBlock'];
   out.push({code,responseCode:response.data.rsp_cd,count:raw?.length,metadata:meta,latest:raw?.slice(0,8),oldest:raw?.slice(-3),dates:[...new Set((raw||[]).slice(0,40).map(r=>r.date))]});
  }
  return {observedAt:new Date().toISOString(),symbol:'000660',market:'U',results:out};
 }finally{await session.close();}
}
