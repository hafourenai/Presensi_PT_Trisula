import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { monthRange } from '../src/lib/month-range.js';

test('history month bounds work for short months and year rollover', () => {
  assert.deepEqual(monthRange('2026-09', '2026-12'), {
    month: '2026-09', startDate: '2026-09-01', nextMonthStart: '2026-10-01'
  });
  assert.deepEqual(monthRange('2026-11', '2026-12'), {
    month: '2026-11', startDate: '2026-11-01', nextMonthStart: '2026-12-01'
  });
  assert.deepEqual(monthRange('2024-02', '2026-12'), {
    month: '2024-02', startDate: '2024-02-01', nextMonthStart: '2024-03-01'
  });
  assert.deepEqual(monthRange('2026-12', '2026-12'), {
    month: '2026-12', startDate: '2026-12-01', nextMonthStart: '2027-01-01'
  });
  assert.equal(monthRange('2026-13', '2026-12').month, '2026-12');
});

test('history query excludes the first day of the following month', async () => {
  const source = await readFile(new URL('../src/routes/riwayat/+page.server.js', import.meta.url), 'utf8');
  assert.match(source, /\.gte\('work_date', startDate\)/);
  assert.match(source, /\.lt\('work_date', nextMonthStart\)/);
});
