// 소유자 연결 키: 매매일지의 나무 조회와 일정 텔레그램 알림이 함께 쓰는 인증입니다.
// 개인노트는 2027-01부터 각 브라우저에만 저장합니다. 서버는 노트를 받지도, 추적하지도, 텔레그램으로 보내지도 않습니다.
const NOTES='pnote:data',OWNER='pnote:owner',MAX_BYTES=300000;
const get=async(env,id)=>{const r=await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();return r?JSON.parse(r.payload):null;};
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
export async function keyHash(key){return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('pnote:'+key)));}
const sameHash=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
const keyOf=request=>{const m=/^Bearer\s+([A-Za-z0-9_-]{32,128})$/.exec(request.headers.get('authorization')||'');return m?m[1]:null;};

/** 예전 노트와 추적 카드가 든 한 줄만 지웁니다. 소유자 키(pnote:owner)는 남깁니다. 이미 없으면 아무 일도 하지 않습니다. */
export const purgeOldNotes=async env=>env.DB.prepare('DELETE FROM state WHERE id=?').bind(NOTES).run();

/** GET은 등록 여부만, PUT은 소유자가 없을 때 키 등록만 합니다. 옛 화면이 노트를 보내도 저장하지 않습니다. */
export async function handlePersonalNotes(request,env,reply){
 const key=keyOf(request);
 if(!key)return reply({error:'NOTE_KEY_REQUIRED',oldNotesStored:!!await env.DB.prepare('SELECT 1 AS x FROM state WHERE id=?').bind(NOTES).first()},401);
 if(!['GET','PUT'].includes(request.method))return reply({error:'METHOD_NOT_ALLOWED'},405);
 const h=await keyHash(key),owner=await get(env,OWNER);
 if(owner&&!sameHash(owner.hash,h))return reply({error:'NOTE_KEY_MISMATCH'},403);
 if(request.method==='PUT'){
  if((await request.text()).length>MAX_BYTES)return reply({error:'NOTES_TOO_LARGE'},413);
  if(!owner){
   await env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO NOTHING').bind(OWNER,JSON.stringify({hash:h,at:new Date().toISOString()})).run();
   if(!sameHash((await get(env,OWNER))?.hash,h))return reply({error:'NOTE_KEY_MISMATCH'},403);
  }
  return reply({claimed:true,notes:[],items:[]});
 }
 return reply({claimed:!!owner,notes:[],items:[]});
}
