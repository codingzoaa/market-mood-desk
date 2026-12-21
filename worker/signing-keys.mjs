// 내부 경로(/internal/*) 서명 키. INTERNAL_SIGNING_KEY(전용 키)를 먼저 쓰고,
// 전환 기간에는 예전 키(TELEGRAM_BOT_TOKEN)로 서명한 요청도 받습니다.
export const signingKeys=env=>[env?.INTERNAL_SIGNING_KEY,env?.TELEGRAM_BOT_TOKEN].filter(k=>typeof k==='string'&&k.trim());
export async function verifyAny(env,importer,signature,data){
 for(const k of signingKeys(env)){if(await crypto.subtle.verify('HMAC',await importer(k),signature,data))return true;}
 return false;
}
