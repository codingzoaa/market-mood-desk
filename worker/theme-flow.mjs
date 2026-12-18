// Intraday 5-minute frames of the KRX+NXT top-turnover list, kept per trading day so the
// theme-flow page can replay the session (slider, theme history, first-hit times).
// One D1 row per day; frames are compact arrays: [symbol, price, changePct*100, turnover(억)].
const PREFIX = 'theme-flow:v1:';
const KEEP_DAYS = 15;

const kstClock = (iso) => {
  const d = new Date(Date.parse(iso) + 9 * 3600000);
  const m = Math.floor((d.getUTCHours() * 60 + d.getUTCMinutes()) / 5) * 5;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
};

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

// Pure merge so it can be tested: replaces a frame with the same 5-minute slot, keeps order.
export function mergeThemeFlow(old, snapshot) {
  const f = themeFrame(snapshot);
  if (!f.rows.length || f.t < '08:00' || f.t > '16:10') return old || null;
  const base = old && old.date === snapshot.date ? old : { date: snapshot.date, stocks: {}, frames: [] };
  const stocks = { ...base.stocks, ...f.meta };
  const frames = base.frames.filter((x) => x.t !== f.t).concat({ t: f.t, r: f.rows }).sort((a, b) => a.t.localeCompare(b.t));
  return { date: snapshot.date, asOf: snapshot.stockAsOf || snapshot.asOf, stocks, frames };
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

export async function readThemeFlow(env, date) {
  const row = await env.DB.prepare('SELECT payload FROM state WHERE id=?').bind(PREFIX + date).first();
  return row ? JSON.parse(row.payload) : { date, stocks: {}, frames: [] };
}
