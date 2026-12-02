import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../js/reports.js';

const tx = (date, kind, amountSen, category = 'makanan', extra = {}) => ({ id: date + kind + amountSen, date, kind, amountSen, category, method: 'bank', ...extra });
const T = '2026-12-31';
const data = [tx('2026-10-05', 'income', 300000, 'gaji'), tx('2026-10-06', 'expense', 100000, 'sewa'),
  tx('2026-11-05', 'income', 300000, 'gaji'), tx('2026-11-06', 'expense', 150000, 'sewa'), tx('2026-11-07', 'expense', 50000, 'makanan'),
  tx('2026-12-01', 'expense', 80000, 'makanan'), tx('2026-12-02', 'refund', 10000, 'makanan')];

test('monthlyTrend oldest first, includes empty months, crosses year', () => {
  const r = R.monthlyTrend(data, '2026-12', 4, T);
  assert.deepEqual(r.map(x => x.ym), ['2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(r.map(x => x.expenseSen), [0, 100000, 200000, 70000]);
  assert.equal(r[1].netSen, 200000);
  assert.equal(R.monthlyTrend(data, '2027-01', 2, T)[0].ym, '2026-12');
});
test('categoryShare sorted, shares sum to 1, refund netted', () => {
  const c = R.categoryShare(data, '2026-11', T);
  assert.deepEqual(c.map(x => x.cat), ['sewa', 'makanan']);
  assert.ok(Math.abs(c.reduce((a, x) => a + x.share, 0) - 1) < 1e-9);
  assert.equal(R.categoryShare(data, '2026-12', T)[0].sen, 70000);
  assert.deepEqual(R.categoryShare(data, '2025-01', T), []);
});
test('insights: no fabricated percentages without data', () => {
  const none = R.insights(data, '2025-01', T);
  assert.equal(none.savingsRate, null); assert.equal(none.expenseChangePct, null); assert.equal(none.top, null);
  const nov = R.insights(data, '2026-11', T);
  assert.equal(nov.savingsRate, (300000 - 200000) / 300000); assert.equal(nov.expenseChangePct, 1); assert.equal(nov.top.cat, 'sewa');
  assert.equal(R.insights(data, '2026-12', T).savingsRate, null); // tiada pendapatan bulan ini
});
test('CSV: quoting, BOM, CRLF, formula injection neutralised, deleted skipped', () => {
  const csv = R.toCSV([tx('2026-12-01', 'expense', 1234, 'lain', { note: '=HYPERLINK("x")' }), tx('2026-12-02', 'expense', 500, 'lain', { note: 'a,b "c"\nd' }), tx('2026-12-03', 'expense', 1, 'lain', { deleted: true }), tx('2026-11-30', 'income', 100, 'gaji', { note: '-1+1' })]);
  assert.ok(csv.startsWith('﻿date,kind,amount_rm'));
  const lines = csv.split('\r\n');
  assert.ok(lines[1].startsWith('2026-11-30,income,1.00')); assert.ok(lines[1].includes("'-1+1"));
  assert.ok(csv.includes(`'=HYPERLINK(""x"")`)); assert.ok(csv.includes('"a,b ""c""\nd"'));
  assert.ok(!csv.includes('2026-12-03'));
  assert.equal(R.csvCell(null), ''); assert.equal(R.csvCell(0), '0');
});

import { normalizeTx } from '../js/finance.js';
import { normalizePlans } from '../js/plans.js';
import { normalizeExpense } from '../js/utils.js';
test('unsafe ids (HTML attribute injection via imported backup) are rejected', () => {
  const bad = '"><img src=x onerror=alert(1)>';
  assert.equal(normalizeTx({ id: bad, kind: 'expense', amountSen: 100, date: '2026-12-01' }), null);
  assert.ok(normalizeTx({ id: 'a1b2-c3_d4', kind: 'expense', amountSen: 100, date: '2026-12-01' }));
  assert.equal(normalizePlans({ goals: [{ id: bad, name: 'x', targetSen: 100 }] }).goals.length, 0);
  assert.equal(normalizeExpense({ id: bad, name: 'x', amountSen: 100 }), null);
});
