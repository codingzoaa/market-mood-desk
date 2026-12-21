// 내부 경로(/internal/*) 서명 키. 전용 키(INTERNAL_SIGNING_KEY)가 있으면 그 키만 받고,
// 텔레그램 봇 토큰으로 서명한 요청은 거절합니다. 전용 키가 없을 때만 예전 키를 씁니다.
const ok=k=>typeof k==='string'&&k.trim();
export const signingKeys=env=>ok(env?.INTERNAL_SIGNING_KEY)?[env.INTERNAL_SIGNING_KEY]:ok(env?.TELEGRAM_BOT_TOKEN)?[env.TELEGRAM_BOT_TOKEN]:[];
export const dedicatedSigningKey=env=>Boolean(ok(env?.INTERNAL_SIGNING_KEY));
export async function verifyAny(env,importer,signature,data){
 for(const k of signingKeys(env)){if(await crypto.subtle.verify('HMAC',await importer(k),signature,data))return true;}
 return false;
}
