// Analitik & laporan (Fasa 3). Fungsi tulen, integer sen. Semua angka datang daripada lejar sebenar.
import { monthKey, periodMonth, shiftMonth, monthTotals, categoryTotals, savingsRate, dateStr } from './finance.js?v=5.0.0-rc28';

// Trend n bulan berakhir pada endYm (tertua dahulu).
export function monthlyTrend(txs, endYm, n, today = dateStr(),cycleDay=1) {
  return Array.from({ length: n }, (_, i) => {
    const ym = shiftMonth(endYm, i - (n - 1)), m = monthTotals(txs, ym, today,cycleDay);
    return { ym, incomeSen: m.incomeSen, expenseSen: m.expenseSen, netSen: m.incomeSen - m.expenseSen };
  });
}
// Kategori disusun turun, dengan bahagian peratus daripada jumlah perbelanjaan bersih.
export function categoryShare(txs, ym, today = dateStr(),cycleDay=1) {
  const by = categoryTotals(txs, ym, today,cycleDay), total = Object.values(by).reduce((a, b) => a + b, 0);
  return Object.entries(by).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([cat, sen]) => ({ cat, sen, share: total ? sen / total : 0 }));
}
export function insights(txs, ym, today = dateStr(),cycleDay=1) {
  const m = monthTotals(txs, ym, today,cycleDay), prev = monthTotals(txs, shiftMonth(ym, -1), today,cycleDay), cats = categoryShare(txs, ym, today,cycleDay);
  const hasPrev = prev.count > 0;
  return {
    incomeSen: m.incomeSen, expenseSen: m.expenseSen, netSen: m.incomeSen - m.expenseSen,
    savingsRate: m.incomeSen > 0 ? savingsRate(m.incomeSen, m.expenseSen) : null, // null = tiada pendapatan, jangan reka peratus
    top: cats[0] || null, prevExpenseSen: hasPrev ? prev.expenseSen : null,
    expenseChangePct: hasPrev && prev.expenseSen > 0 ? (m.expenseSen - prev.expenseSen) / prev.expenseSen : null,
    count: m.count,
  };
}
// CSV selamat: petikan, dan awalan ' untuk sel yang bermula = + - @ (formula injection di Excel/Sheets).
export const csvCell = v => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCSV(txs) {
  const head = ['date', 'kind', 'amount_rm', 'category', 'method', 'to', 'status', 'note'];
  const rows = txs.filter(x => !x.deleted).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map(x => [x.date, x.kind, (x.amountSen / 100).toFixed(2), x.category || '', x.method || '', x.to || '', x.status || '', x.note || ''].map(csvCell).join(','));
  return '﻿' + [head.join(','), ...rows].join('\r\n') + '\r\n';
}
export const inMonth = (txs, ym,cycleDay=1) => txs.filter(x => periodMonth(x.date,cycleDay) === ym);
