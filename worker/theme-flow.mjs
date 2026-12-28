// Intraday frames (every minute for the last hour, every 5 minutes before that) of the KRX+NXT top-turnover list, kept per trading day so the
// theme-flow page can replay the session (slider, theme history, first-hit times).
// One D1 row per day; frames are compact arrays: [symbol, price, changePct*100, turnover(억)].
const PREFIX = 'theme-flow:v1:';
const KEEP_DAYS = 15;
// D1 한 칸과 화면 전송량을 넘지 않게, 최근 60분만 1분 기록을 두고 그 전은 5분에 하나만 남깁니다.
const FINE_MINUTES = 60;

const kstClock = (iso) => {
  const d = new Date(Date.parse(iso) + 9 * 3600000);
  const m = d.getUTCHours() * 60 + d.getUTCMinutes();
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
};

const minuteOf = (t) => +t.slice(0, 2) * 60 + +t.slice(3);

// Keep every frame of the last hour; before that keep the first frame of each 5-minute slot.
export function thinFrames(frames) {
  if (!frames.length) return frames;
  const last = minuteOf(frames.at(-1).t), seen = new Set();
  return frames.filter((f) => {
    const m = minuteOf(f.t), slot = Math.floor(m / 5);
    const first = !seen.has(slot);
    seen.add(slot);
    return first || last - m <= FINE_MINUTES;
  });
}

// 15:20~15:30은 단일가매매라 체결이 없으므로 기록하지 않고, 15:30 종가 체결 결과를 '15:30' 기록 하나로 남깁니다.
// 종가 체결은 15:30 정각을 조금 지나 들어오므로 15:39까지의 마지막 값을 씁니다. 그 뒤 값은 애프터마켓 거래가 섞여 15:30 기록이 없을 때만 씁니다.
const LAST_LIVE = '15:20', CLOSE = '15:30', CLOSE_UNTIL = '15:39';
export function regularFrames(frames) {
  const live = frames.filter((f) => f.t <= LAST_LIVE), after = frames.filter((f) => f.t >= CLOSE);
  const close = after.filter((f) => f.t <= CLOSE_UNTIL).at(-1) || after[0];
  return close ? live.concat({ ...close, t: CLOSE }) : live;
}

export function themeFrame(snapshot) {
  const rows = [], meta = {};
  for (const s of snapshot?.stocks || []) {
    if (!s || !/^[0-9A-Z]{6}$/.test(s.symbol) || !(s.turnoverKRW > 0) || !Number.isFinite(s.changePct)) continue;
    rows.push([s.symbol, Math.round(s.price || 0), Math.round(s.changePct * 100), Math.round(s.turnoverKRW / 1e8)]);
    meta[s.symbol] = [String(s.name || s.symbol).slice(0, 40), s.market === 'KOSDAQ' ? 'Q' : 'K', String((s.themes || [])[0] || '기타').slice(0, 30)];
  }
  rows.sort((a, b) => b[3] - a[3]);
  return { t: kstClock(snapshot.stockAsOf || snapshot.asOf), rows, meta };
}

// Pure merge so it can be tested: replaces a frame of the same minute, keeps order.
export function mergeThemeFlow(old, snapshot) {
  const f = themeFrame(snapshot);
  if (!f.rows.length || f.t < '08:00' || f.t > '16:10') return old || null;
  const base = old && old.date === snapshot.date ? old : { date: snapshot.date, stocks: {}, frames: [] };
  const stocks = { ...base.stocks, ...f.meta };
  const frames = base.frames.filter((x) => x.t !== f.t).concat({ t: f.t, r: f.rows }).sort((a, b) => a.t.localeCompare(b.t));
  return { date: snapshot.date, asOf: snapshot.stockAsOf || snapshot.asOf, stocks, frames: thinFrames(regularFrames(frames)) };
}

export async function recordThemeFlow(env, snapshot) {
  if (!snapshot?.date || !/^\d{4}-\d{2}-\d{2}$/.test(snapshot.date)) return;
  const id = PREFIX + snapshot.date;
  const row = await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(id).first();
  const next = mergeThemeFlow(row ? JSON.parse(row.payload) : null, snapshot);
  if (!next) return;
  const old = new Date(Date.parse(snapshot.date + 'T00:00:00Z') - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id, JSON.stringify(next)),
    env.DB.prepare('DELETE FROM state WHERE id LIKE ? AND id < ?').bind(PREFIX + '%', PREFIX + old),
  ]);
}

// since(HH:MM)를 주면 그 시각부터의 기록만 돌려줍니다. 화면이 1분마다 새 기록만 받아 갑니다.
export async function readThemeFlow(env, date, since = null) {
  const row = await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(PREFIX + date).first();
  const flow = row ? JSON.parse(row.payload) : { date, stocks: {}, frames: [] };
  flow.frames = regularFrames(flow.frames);// 이 규칙 전에 쌓인 날의 기록도 같은 모양으로 돌려줍니다
  if (!since) return flow;
  const frames = flow.frames.filter((f) => f.t >= since), used = new Set(frames.flatMap((f) => f.r.map((r) => r[0])));
  return { ...flow, since, stocks: Object.fromEntries(Object.entries(flow.stocks).filter(([k]) => used.has(k))), frames };
}
