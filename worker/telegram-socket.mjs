import {HTTPReader} from './tls.mjs';
// Verified TLS to the official Bot API only. No alternate IPs, proxy or credential forwarding.
export async function telegramSocket(token,method,body={}, {connector,timeoutMs=8000}={}){
 token=String(token||'').trim();
 if(!/^\d+:[A-Za-z0-9_-]{10,}$/.test(token)||!['getMe','sendMessage'].includes(method))throw Error('TELEGRAM_REQUEST_INVALID');
 const payload=new TextEncoder().encode(JSON.stringify(body));if(payload.length>25000)throw Error('TELEGRAM_REQUEST_TOO_LARGE');
 let socket,timer,phase='connect';
 try{
  const connect=connector||(await import('cloudflare:sockets')).connect;
  socket=connect({hostname:'api.telegram.org',port:443},{secureTransport:'on',allowHalfOpen:false});socket.closed.catch(()=>{});
  const perform=(async()=>{await socket.opened;const writer=socket.writable.getWriter();const head=new TextEncoder().encode('POST /bot'+token+'/'+method+' HTTP/1.1\r\nHost: api.telegram.org\r\nContent-Type: application/json\r\nAccept: application/json\r\nAccept-Encoding: identity\r\nConnection: close\r\nContent-Length: '+payload.length+'\r\n\r\n');const request=new Uint8Array(head.length+payload.length);request.set(head);request.set(payload,head.length);phase='write';await writer.write(request);phase='response';return new HTTPReader(socket.readable.getReader()).response();})();
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('TELEGRAM_SOCKET_TIMEOUT')),timeoutMs);});
  return await Promise.race([perform,deadline]);
 }catch{const error=Error(phase==='connect'?'TELEGRAM_CONNECT_FAILED':'TELEGRAM_TRANSMISSION_UNCONFIRMED');error.beforeTransmission=phase==='connect';throw error;}
 finally{clearTimeout(timer);if(socket)try{await socket.close();}catch{}}
}
