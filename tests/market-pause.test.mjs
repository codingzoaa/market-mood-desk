import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { CollectorAlarm } from '../worker/index.mjs';

test('pause prevents cron, alarm and internal collection before any storage or API access', async () => {
  const env = { MARKET_COLLECTION_PAUSED: '1' };
  const alarm = new CollectorAlarm({}, env);
  await worker.scheduled({}, env, {});
  await alarm.alarm();
  const req = new Request('https://example.org/internal/market-briefing', { method: 'POST' });
  assert.equal((await alarm.fetch(req)).status, 503);
  assert.equal((await worker.fetch(req, env, {})).status, 503);
  const status = await worker.fetch(new Request('https://example.org/api/collection-status'), env, {});
  assert.deepEqual(await status.json(), { paused: true });
});
