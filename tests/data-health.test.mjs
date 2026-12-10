import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  HEALTH_SOURCES,
  sourceHealthKind,
  observationCoverage,
  publicHealthRows,
} from '../shared/data-health.mjs';
import { recordDataHealth, readDataHealth } from '../worker/data-health.mjs';
function database() {
  const db = new DatabaseSync(':memory:');
  db.exec(
    'CREATE TABLE state(id TEXT PRIMARY KEY,payload TEXT NOT NULL); CREATE TABLE snapshots(date TEXT PRIMARY KEY,payload TEXT);',
  );
  return {
    db,
    env: {
      DB: {
        prepare(sql) {
          let args = [];
          return {
            bind(...a) {
              args = a;
              return this;
            },
            async run() {
              const r = db.prepare(sql).run(...args);
              return { meta: { changes: r.changes } };
            },
            async all() {
              return { results: db.prepare(sql).all(...args) };
            },
            async first() {
              return db.prepare(sql).get(...args) || null;
            },
          };
        },
        async batch(ss) {
          db.exec('BEGIN');
          try {
            const out = [];
            for (const s of ss) out.push(await s.run());
            db.exec('COMMIT');
            return out;
          } catch (e) {
            db.exec('ROLLBACK');
            throw e;
          }
        },
      },
    },
  };
}
const now = new Date('2026-12-10T10:00:00+09:00');
const ls = HEALTH_SOURCES.find((x) => x.id === 'ls');
const head = {
  firstObservedAt: '2026-12-09T10:00:00+09:00',
  lastAttemptAt: '2026-12-10T09:55:00+09:00',
  lastSuccessAt: '2026-12-10T09:55:00+09:00',
  outcome: 'success',
};
test('staleness respects source cadence, market close and the prior trading session', () => {
  assert.equal(sourceHealthKind(ls, head, now), null);
  assert.equal(sourceHealthKind(ls, head, new Date('2026-12-10T10:06:00+09:00')), 'stale');
  assert.equal(
    sourceHealthKind(
      ls,
      { ...head, lastSuccessAt: '2026-12-10T16:05:00+09:00' },
      new Date('2026-12-10T23:00:00+09:00'),
    ),
    null,
  );
  assert.equal(
    sourceHealthKind(
      ls,
      { ...head, lastSuccessAt: '2026-12-24T16:05:00+09:00' },
      new Date('2026-12-25T12:00:00+09:00'),
    ),
    null,
  );
  assert.equal(sourceHealthKind(ls, { ...head, outcome: 'failure' }, now), 'error');
  assert.equal(sourceHealthKind(ls, null, now), 'pending');
  const global = HEALTH_SOURCES.find((s) => s.id === 'global');
  assert.equal(sourceHealthKind(global, head, new Date('2026-12-10T10:20:00+09:00')), null);
  assert.equal(sourceHealthKind(global, head, new Date('2026-12-10T10:31:00+09:00')), 'stale');
});
test('coverage excludes unclosed today, weekends and holidays and deduplicates actual observations', () => {
  const early = observationCoverage(['2026-12-09', '2026-12-09', '2026-12-11'], now);
  assert.equal(early.count, 1);
  assert.equal(early.expected[0], '2026-12-09');
  assert.equal(early.missing.includes('2026-12-09'), false);
  const end = observationCoverage([], new Date('2026-12-28T16:00:00+09:00'));
  assert.equal(end.expected.length, 20);
  assert.equal(end.expected.includes('2026-12-25'), false);
  assert.equal(end.expected.includes('2026-12-26'), false);
  assert.equal(end.missing.length, 20);
});
test('real SQLite health writes deduplicate failures, preserve success and reject out-of-order head changes', async () => {
  const { db, env } = database();
  try {
    assert.equal(
      await recordDataHealth(env, 'ls', 'failure', 'token=private internal/path', now),
      true,
    );
    await recordDataHealth(env, 'ls', 'failure', 'INVALID_RESPONSE', new Date(+now + 60000));
    let result = await readDataHealth(env, now);
    let row = result.sources.find((s) => s.id === 'ls');
    assert.equal(row.failureCount, 1);
    assert.equal(row.historyComplete, false);
    assert.equal(row.lastFailureReason, 'COLLECTION_FAILED');
    await recordDataHealth(env, 'ls', 'success', null, new Date(+now + 300000));
    await recordDataHealth(env, 'ls', 'failure', 'SOURCE_UNAVAILABLE', new Date(+now - 300000));
    result = await readDataHealth(env, new Date(+now + 300000));
    row = result.sources.find((s) => s.id === 'ls');
    assert.equal(row.kind, null);
    assert.equal(row.lastSuccessAt, new Date(+now + 300000).toISOString());
    assert.equal(row.failureCount, 2);
    assert.equal(result.sources.find((s) => s.id === 'news').failureCount, null);
    assert.equal(JSON.stringify(result).includes('token'), false);
  } finally {
    db.close();
  }
});
test('failure history only claims full seven-day coverage after observation began', async () => {
  const { db, env } = database();
  try {
    await recordDataHealth(env, 'ls', 'failure', null, new Date(+now - 8 * 86400000));
    await recordDataHealth(env, 'ls', 'success', null, now);
    const row = (await readDataHealth(env, now)).sources.find((s) => s.id === 'ls');
    assert.equal(row.failureCount, 0);
    assert.equal(row.historyComplete, true);
    assert.equal(
      db.prepare("SELECT count(*) n FROM state WHERE id LIKE 'health:event:%'").get().n,
      0,
    );
  } finally {
    db.close();
  }
});
test('public health DTO whitelists source fields and strips invalid timestamps and raw error text', () => {
  const rows = publicHealthRows(
    {
      ls: {
        ...head,
        privateToken: 'secret',
        internalPath: '/secret',
        reason: 'secret',
        lastSuccessAt: 'secret',
      },
    },
    [{ source: 'ls', at: now.toISOString(), reason: 'secret' }],
    now,
  );
  assert.equal(rows[0].lastSuccessAt, null);
  assert.equal(rows[0].lastFailureReason, 'COLLECTION_FAILED');
  assert.equal(JSON.stringify(rows).includes('secret'), false);
});
test('telemetry failures never break collection and reject unknown sources before any database access', async () => {
  assert.equal(
    await recordDataHealth(
      {
        DB: {
          batch() {
            throw Error('db unavailable');
          },
          prepare() {
            throw Error('db unavailable');
          },
        },
      },
      'ls',
      'failure',
      null,
      now,
    ),
    false,
  );
  assert.equal(await recordDataHealth({}, 'unknown', 'success', null, now), false);
});

test('morning news collection uses its real longer scheduled gap instead of the LS five-minute limit', () => {
  const source = HEALTH_SOURCES.find((x) => x.id === 'briefing');
  const h = { ...head, lastSuccessAt: '2026-12-10T07:00:00+09:00' };
  assert.equal(sourceHealthKind(source, h, new Date('2026-12-10T08:30:00+09:00')), null);
  assert.equal(
    sourceHealthKind(
      source,
      { ...h, lastSuccessAt: '2026-12-10T08:55:00+09:00' },
      new Date('2026-12-10T09:45:00+09:00'),
    ),
    null,
  );
});
