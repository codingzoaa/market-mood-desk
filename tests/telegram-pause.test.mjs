import test from 'node:test';
import assert from 'node:assert/strict';
import { deliverVwmaAlerts } from '../worker/vwma-alerts.mjs';
import { deliverScheduled, recoverSectorDelivery } from '../worker/telegram-delivery.mjs';
import { deliverVwmaDigest } from '../worker/vwma-digest.mjs';
import { sendVwmaSocket, deliverVwmaScheduled } from '../worker/vwma-relay.mjs';

test('telegram pause stops every worker delivery before storage or network access', async () => {
  const env = { TELEGRAM_DELIVERY_PAUSED: '1' };
  const never = () => { throw new Error('network used'); };
  assert.equal((await deliverVwmaAlerts(env, { fetcher: never })).status, 'telegram-paused');
  assert.equal((await deliverScheduled({ cron: '0 11 * * MON-FRI' }, env)).status, 'telegram-paused');
  assert.equal((await recoverSectorDelivery(env, '2026-12-16')).status, 'telegram-paused');
  assert.equal((await deliverVwmaDigest(env, { fetcher: never })).status, 'telegram-paused');
  assert.equal((await sendVwmaSocket(env, { send: never })).status, 'telegram-paused');
  assert.equal((await deliverVwmaScheduled(env, { send: never })).status, 'telegram-paused');
});
