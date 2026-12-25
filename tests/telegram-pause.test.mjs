import test from 'node:test';
import assert from 'node:assert/strict';
import { deliverScheduled, recoverSectorDelivery } from '../worker/telegram-delivery.mjs';

test('telegram pause stops every worker delivery before storage or network access', async () => {
  const env = { TELEGRAM_DELIVERY_PAUSED: '1' };
  assert.equal((await deliverScheduled({ cron: '0 11 * * MON-FRI' }, env)).status, 'telegram-paused');
  assert.equal((await recoverSectorDelivery(env, '2026-12-16')).status, 'telegram-paused');
});
