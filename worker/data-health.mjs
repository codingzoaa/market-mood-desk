import {
  HEALTH_SOURCES,
  HEALTH_LIMITS,
  safeHealthReason,
  publicHealthRows,
  observationCoverage,
} from '../shared/data-health.mjs';
const HEAD = 'health:source:',
  EVENT = 'health:event:';
/** Best effort only: telemetry cannot roll back or block verified quotes. No raw errors are accepted. */
export async function recordDataHealth(env, source, outcome, reason = null, now = new Date()) {
  if (
    !HEALTH_SOURCES.some((x) => x.id === source) ||
    !['success', 'failure'].includes(outcome) ||
    !Number.isFinite(+now)
  )
    return false;
  const at = now.toISOString(),
    code = outcome === 'failure' ? safeHealthReason(reason) : null;
  const payload = {
    source,
    firstObservedAt: at,
    lastAttemptAt: at,
    lastSuccessAt: outcome === 'success' ? at : null,
    outcome,
    reason: code,
  };
  try {
    const statements = [
      env.DB.prepare(
        `INSERT INTO state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=json_set(state.payload,
 '$.firstObservedAt',MIN(json_extract(state.payload,'$.firstObservedAt'),?),
 '$.lastSuccessAt',CASE WHEN ?='success' THEN MAX(COALESCE(json_extract(state.payload,'$.lastSuccessAt'),''),?) ELSE json_extract(state.payload,'$.lastSuccessAt') END,
 '$.lastAttemptAt',MAX(json_extract(state.payload,'$.lastAttemptAt'),?),
 '$.outcome',CASE WHEN ?>=json_extract(state.payload,'$.lastAttemptAt') THEN ? ELSE json_extract(state.payload,'$.outcome') END,
 '$.reason',CASE WHEN ?>=json_extract(state.payload,'$.lastAttemptAt') THEN ? ELSE json_extract(state.payload,'$.reason') END)`,
      ).bind(HEAD + source, JSON.stringify(payload), at, outcome, at, at, at, outcome, at, code),
    ];
    if (outcome === 'failure')
      statements.push(
        env.DB.prepare('INSERT OR IGNORE INTO state(id,payload) VALUES(?,?)').bind(
          EVENT +
            at.slice(0, 10) +
            ':' +
            source +
            ':' +
            Math.floor(+now / (HEALTH_LIMITS.attemptBucketMinutes * 60000)),
          JSON.stringify({ source, at, reason: code }),
        ),
      );
    // Date-prefixed keys bound retention without rescanning every event on each write.
    // Keep the cutoff calendar day; the public rolling-window query filters its time.
    statements.push(
      env.DB.prepare('DELETE FROM state WHERE id>=? AND id<?').bind(
        EVENT,
        EVENT + new Date(+now - HEALTH_LIMITS.failureDays * 86400000).toISOString().slice(0, 10),
      ),
    );
    await env.DB.batch(statements);
    return true;
  } catch {
    return false;
  }
}
export async function readDataHealth(env, now = new Date()) {
  const [heads, events, dates] = await Promise.all([
    env.DB.prepare('SELECT id,payload FROM state WHERE id>=? AND id<?')
      .bind(HEAD, HEAD + '\uffff')
      .all(),
    env.DB.prepare(
      "SELECT payload FROM state WHERE id>=? AND id<? AND json_extract(payload,'$.at')>=?",
    )
      .bind(
        EVENT + new Date(+now - 7 * 86400000).toISOString().slice(0, 10),
        EVENT + '\uffff',
        new Date(+now - 7 * 86400000).toISOString(),
      )
      .all(),
    env.DB.prepare('SELECT date FROM snapshots ORDER BY date').all(),
  ]);
  const decode = (value) => {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  };
  const bySource = Object.fromEntries(
    heads.results.map((row) => [row.id.slice(HEAD.length), decode(row.payload)]),
  );
  return {
    version: 1,
    observedAt: now.toISOString(),
    limits: HEALTH_LIMITS,
    sources: publicHealthRows(
      bySource,
      events.results.map((row) => decode(row.payload)).filter(Boolean),
      now,
    ),
    observations: observationCoverage(
      dates.results.map((row) => row.date),
      now,
    ),
    failurePolicy: '동일 소스의 5분 구간별 실패 1건 · 기록 시작 이후 관측 범위만 집계',
  };
}
