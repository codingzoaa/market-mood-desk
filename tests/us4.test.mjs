import test from 'node:test';
import assert from 'node:assert/strict';
import { usClockPhase } from '../shared/workspace-mode.mjs';
import { validateUSClose, sectorFunds } from '../shared/us-market.mjs';
test('NYSE Christmas and shortened session in New York', () => {
  assert.equal(usClockPhase('2026-12-25T16:00Z'), 'holiday');
  assert.equal(usClockPhase('2026-12-24T17:59Z'), 'regular');
  assert.equal(usClockPhase('2026-12-24T18:00Z'), 'earlyClose');
});
test('licensed, same-date US close only', () => {
  const date = '2026-12-15',
    now = new Date(date + 'T22:00Z');
  const data = {
    provider: 'fixture',
    date,
    rows: Object.keys(sectorFunds).map((symbol) => ({
      symbol,
      value: 10,
      changePct: 0,
      asOf: date + 'T21:00Z',
    })),
  };
  assert.equal(validateUSClose(data, 'fixture', now).rows.length, 11);
  assert.throws(() => validateUSClose(data, null, now));
  assert.throws(() => validateUSClose({ ...data, date: '2026-12-14' }, 'fixture', now));
});
