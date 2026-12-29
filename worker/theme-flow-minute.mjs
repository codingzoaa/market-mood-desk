// 실시간 주도 테마용 1분 시세: 5분 정기 수집 사이의 빈 시간에 거래대금 상위만 가볍게 받아 theme-flow에 더합니다.
// LS 접속은 다른 수집·계좌 감시와 하나를 나눠 쓰므로, 비어 있을 때만 잠깐 쓰고 늦으면 그 분은 건너뜁니다.
import { recordThemeFlow } from './theme-flow.mjs';
import { attachStockSectors, readStockRegistry } from './stock-registry.mjs';
import { createCoordinatedSession } from './ls-session.mjs';
import { accessToken, tr, normalizeStock, kst, verifySession, collectWindow, collectionFetch, LSFailure, FUND_NAME } from './ls.mjs';
import { marketSession, minutes as minuteOf } from '../shared/market-session.mjs';

export const MINUTE_CRON = '* 0-7 * * MON-FRI';
const START_BY_MS = 32000, FINISH_BY_MS = 55000, RETRY_MS = 4000, PER_MARKET = 100, OPEN_CHECK_MINUTES = 30;

/** 5분 정각은 정기 수집이 같은 자료를 남기므로 쉽니다. 15:20부터는 단일가매매라 쉬고, 종가가 체결된 15:31에 한 번만 받습니다. */
export const minuteSlot = (now) => {
  const m = (now.getUTCHours() * 60 + now.getUTCMinutes() + 540) % 1440;
  return collectWindow(now) && m % 5 !== 0 && (m < 920 || m === 931);
};

async function rankings(request, pause, inTime) {
  const stocks = [], seen = new Set();
  for (const [gubun, market] of [['1', 'KOSPI'], ['2', 'KOSDAQ']]) {
    let idx = 0, continuation = { flag: 'N', key: '' }, count = 0;
    for (let page = 0; page < 5 && count < PER_MARKET; page++) {
      await pause(1100);
      if (!inTime()) return null;
      const r = await request('t1463', { gubun, jnilgubun: '0', jc_num: 0, sprice: 0, eprice: 0, volume: 0, idx, jc_num2: 0, exchgubun: 'U' }, continuation);
      const rows = r.data.t1463OutBlock1;
      if (!Array.isArray(rows)) throw new LSFailure('LS_RESPONSE_INVALID');
      for (const row of rows) {
        if (count >= PER_MARKET) break;
        if (seen.has(row.shcode)) continue;
        seen.add(row.shcode); count++;
        // 정기 수집과 같은 규칙: 영문이 섞인 코드 가운데 펀드는 종목이 아닙니다.
        if (/^[0-9A-Z]{6}$/.test(row.shcode) && !/^\d{6}$/.test(row.shcode) && (typeof row.hname !== 'string' || FUND_NAME.test(row.hname))) continue;
        stocks.push(normalizeStock(row, market, []));
      }
      const next = r.data.t1463OutBlock?.idx;
      if (next === undefined || (next === idx && rows.length)) throw new LSFailure('LS_RESPONSE_INVALID');
      if (!rows.length || Number(next) === 0) break;
      idx = next; continuation = r.continuation;
    }
    if (!count) return null;
  }
  return stocks;
}

export async function collectThemeMinute(env, { now = new Date(), clock = () => Date.now(), open = createCoordinatedSession, pause = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  if (!env.LS_APP_KEY || !env.LS_APP_SECRET || !minuteSlot(now)) return 'closed';
  // 오늘 장이 열린 것을 정기 수집이 확인해 남긴 기록이 있으면 바로 받습니다. 정기 수집은 개장 직후 할 일이 많아 첫 기록이 9시 5~15분에야 나오므로,
  // 개장 뒤 30분 동안은 기록이 없으면 여기서 직접 확인합니다(휴장일에는 그 확인만 하고 아무것도 남기지 않음).
  const date = kst(now).date;
  const verified = await env.DB.prepare('SELECT date FROM snapshots WHERE date=?').bind(date).first();
  const opened = verified?.date === date, sinceOpen = minuteOf(kst(now).time) - minuteOf(marketSession(date).open);
  if (!opened && sinceOpen >= OPEN_CHECK_MINUTES) return 'unverified';
  // 크론은 정각보다 조금 늦게 깨어날 수 있어 그 분의 0초를 기준으로 시간을 셉니다.
  const start = Math.floor(now.getTime() / 60000) * 60000, elapsed = () => clock() - start;
  let session;
  while (!session) {
    if (elapsed() > START_BY_MS) return 'busy';
    try { session = await open(env, { attempts: 1 }); }
    catch (e) { if (e?.code !== 'LS_SESSION_BUSY') throw e; await pause(RETRY_MS); }
  }
  try {
    const fetcher = collectionFetch(session.fetch, () => new Date(clock())), asOf = new Date(clock()).toISOString();
    const token = await accessToken(env, fetcher, clock());
    const request = (code, body, continuation) => tr(token, code, body, continuation, fetcher);
    if (!opened && !verifySession((await request('t8410', { shcode: '005930', gubun: '2', qrycnt: 2, sdate: '', edate: '99999999', cts_date: '', comp_yn: 'N', sujung: 'N' })).data, new Date(clock()))) return 'unverified';
    const stocks = await rankings(request, pause, () => elapsed() < FINISH_BY_MS);
    if (!stocks) return 'late';
    const registry = await readStockRegistry(env).catch(() => ({ entries: [] }));
    await recordThemeFlow(env, attachStockSectors({ date, asOf, stocks }, registry));
    return 'saved';
  } catch (e) {
    if (e?.code === 'LS_AUTH_FAILED') await env.DB.prepare("DELETE FROM state WHERE id='oauth'").run();
    throw e;
  } finally { await session.close(); }
}
