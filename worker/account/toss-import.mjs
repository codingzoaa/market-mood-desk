import {readState,writeState} from './store.mjs';
const key='toss-pc-snapshot-v1';
export const readTossSnapshot=env=>readState(env,key);
const symbol=value=>typeof value==='string'&&/^[A-Za-z0-9.-]{1,24}$/.test(value);
const decimal=value=>typeof value==='string'&&/^\d{1,18}(\.\d{1,12})?$/.test(value);
const currency=value=>['KRW','USD'].includes(value);

export async function importTossSnapshot(request,env){
 const reader=request.body?.getReader();
 if(!reader)throw Error('EMPTY_BODY');
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let bytes=0,text='';
 for(;;){
  const {done,value}=await reader.read();
  if(done)break;
  bytes+=value.byteLength;
  if(bytes>131072){await reader.cancel();throw Error('BODY_TOO_LARGE');}
  text+=decoder.decode(value,{stream:true});
 }
 const {asOf,holdings,fills,hasMore}=JSON.parse(text+decoder.decode());
 const timestamp=Date.parse(asOf);
 if(!Number.isFinite(timestamp)||timestamp>Date.now()+300000||
    !Array.isArray(holdings)||holdings.length>400||!Array.isArray(fills)||fills.length>30)
  throw Error('INVALID_SNAPSHOT');
 const snapshot={status:'connected',source:'home-pc',asOf:new Date(timestamp).toISOString(),
  holdings:holdings.map(row=>{
   const {symbol:code,name,quantity,currency:unit,averagePurchasePrice}=row;
   if(!symbol(code)||!decimal(quantity)||!currency(unit)||
      (averagePurchasePrice!=null&&!decimal(averagePurchasePrice)))throw Error('INVALID_HOLDING');
   return {symbol:code,name:typeof name==='string'?name.slice(0,100):code,quantity,currency:unit,averagePurchasePrice};
  }),
  fills:fills.map(row=>{
   const {symbol:code,side,quantity,currency:unit,price,at}=row;
   if(!symbol(code)||!['BUY','SELL'].includes(side)||!decimal(quantity)||!decimal(price)||
      !currency(unit)||(at!=null&&!Number.isFinite(Date.parse(at))))throw Error('INVALID_FILL');
   return {symbol:code,side,quantity,currency:unit,price,at};
  }),hasMore:hasMore===true};
 await writeState(env,key,snapshot);
 return snapshot;
}
