// Workers AI 무료량 관리: 계정 무료량(하루 10,000 Neurons, UTC 0시 초기화) 안에서만 AI를 부릅니다.
// 호출 전에 최대 예상치를 D1에 원자적으로 예약하고, 끝나면 응답의 실제 토큰 수로 정산합니다.
// 예약이 거절되거나 사용량을 기록하지 못하면 AI를 부르지 않습니다 (번역은 대기, 기존 결과 유지).
export const DAILY_FREE=10000;
// 이 Worker의 AI 작업 전체 상한: 무료량에서 2,000을 안전 여유로 남깁니다 (계정의 다른 사용분을 대비).
export const ALL_CAP=8000;
export const JOB_CAPS={'us-live':3000,'news-insight':2500,'theme-why':2000,'kr-live':1500};
// Neurons per 1M tokens (Cloudflare Workers AI 요금표, 2026-12 확인)
export const RATES={'@cf/google/gemma-4-26b-a4b-it':[9091,27273],'@cf/qwen/qwen3-30b-a3b-fp8':[4625,30475],'@cf/meta/llama-3.3-70b-instruct-fp8-fast':[26668,204805]};
export const neurons=(model,inT,outT)=>{const r=RATES[model];if(!r)return Infinity;return (inT*r[0]+outT*r[1])/1e6;};
export const utcDay=now=>new Date(now).toISOString().slice(0,10);
const ready=new WeakSet();
export async function ensureBudgetTable(env){if(ready.has(env.DB))return;await env.DB.prepare('CREATE TABLE IF NOT EXISTS ai_budget(day TEXT NOT NULL,job TEXT NOT NULL,neurons REAL NOT NULL DEFAULT 0,calls INTEGER NOT NULL DEFAULT 0,items INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(day,job))').run();ready.add(env.DB);}
const take=(env,day,job,n,items,cap,itemCap)=>env.DB.prepare('INSERT INTO ai_budget(day,job,neurons,calls,items) VALUES(?1,?2,?3,1,?4) ON CONFLICT(day,job) DO UPDATE SET neurons=neurons+?3,calls=calls+1,items=items+?4 WHERE ai_budget.neurons+?3<=?5 AND ai_budget.items+?4<=?6').bind(day,job,n,items,cap,itemCap).run();
/** 최대 예상치(n Neurons, items 건)를 예약합니다. 성공하면 {day,n,items}, 거절되면 null. */
export async function reserve(env,job,n,items=0,now=new Date(),itemCap=1e9){
 if(!Number.isFinite(n)||n<=0)return null;await ensureBudgetTable(env);const day=utcDay(now),cap=JOB_CAPS[job];if(!cap)return null;
 const a=await take(env,day,'all',n,items,ALL_CAP,1e9);if(!a.meta?.changes)return null;
 const b=await take(env,day,job,n,items,cap,itemCap);if(!b.meta?.changes){await settle(env,{day,job:'all',n,items},0,0,'all');return null;}
 return {day,job,n,items};}
/** 실제 사용량으로 정산합니다 (실패한 호출은 used=0이 아니라 실제 토큰이 있으면 그만큼). */
export async function settle(env,r,used,items=r.items,only=null){if(!r)return;const d=used-r.n,di=items-r.items;
 for(const job of only?[only]:['all',r.job])await env.DB.prepare('UPDATE ai_budget SET neurons=MAX(0,neurons+?1),items=MAX(0,items+?2) WHERE day=?3 AND job=?4').bind(d,di,r.day,job).run();}
export async function budgetStatus(env,now=new Date()){await ensureBudgetTable(env);const day=utcDay(now);const rows=(await env.DB.prepare('SELECT job,neurons,calls,items FROM ai_budget WHERE day=?').bind(day).all()).results||[];
 const by=Object.fromEntries(rows.map(r=>[r.job,{neurons:Math.round(r.neurons*10)/10,calls:r.calls,items:r.items}]));return {day,freeDaily:DAILY_FREE,cap:ALL_CAP,jobCaps:JOB_CAPS,used:by};}
/** Workers AI 응답에서 토큰 수를 읽습니다. 없으면 null (그러면 예약한 최대치를 그대로 사용으로 기록). */
export const usageOf=r=>{const u=r?.usage;const i=Number(u?.prompt_tokens),o=Number(u?.completion_tokens);return Number.isFinite(i)&&Number.isFinite(o)?{in:i,out:o}:null;};
