import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../js/finance.js';

const T = (o, i = 0) => F.normalizeTx({ id: 't' + i, amountSen: 1000, date: '2026-12-01', category: 'makanan', ...o });
const TODAY = '2026-12-15';

test('normalizeTx menolak data tak sah', () => {
  assert.equal(F.normalizeTx(null), null);
  assert.equal(T({ kind: 'bogus' }), null);
  assert.equal(T({ kind: 'expense', amountSen: 0 }), null);
  assert.equal(T({ kind: 'expense', amountSen: -5 }), null);
  assert.equal(T({ kind: 'expense', date: '2026-13-40' }), null);
  assert.equal(T({ kind: 'transfer', method: 'bank', to: 'bank' }), null);
  assert.ok(T({ kind: 'expense' }));
});
test('pembundaran sen: 0.1+0.2 tepat', () => {
  const sen = [0.1, 0.2].map(v => Math.round(v * 100)).reduce((a, b) => a + b);
  assert.equal(sen, 30);
});
test('baki tunai: pendapatan, perbelanjaan, bayaran balik, pelarasan', () => {
  const l = [T({ kind: 'income', amountSen: 500000 }, 1), T({ kind: 'expense', amountSen: 120000 }, 2),
    T({ kind: 'refund', amountSen: 20000 }, 3), T({ kind: 'adjustment', amountSen: 5000, sign: -1 }, 4)];
  assert.equal(F.cashBalance(l, 100000, TODAY), 100000 + 500000 - 120000 + 20000 - 5000);
});
test('pindahan bukan pendapatan/perbelanjaan; jumlah baki tak berubah', () => {
  const l = [T({ kind: 'income', amountSen: 100000, method: 'bank' }, 1), T({ kind: 'transfer', amountSen: 40000, method: 'bank', to: 'tunai' }, 2)];
  assert.equal(F.cashBalance(l, 0, TODAY), 100000);
  const m = F.monthTotals(l, '2026-12', TODAY);
  assert.equal(m.incomeSen, 100000); assert.equal(m.expenseSen, 0);
  const b = F.balanceByMethod(l, TODAY);
  assert.equal(b.bank, 60000); assert.equal(b.tunai, 40000);
});
test('rekod dipadam tidak menjejaskan jumlah', () => {
  const l = [T({ kind: 'expense', amountSen: 9999, deleted: true }, 1), T({ kind: 'expense', amountSen: 1000 }, 2)];
  assert.equal(F.cashBalance(l, 0, TODAY), -1000);
  assert.equal(F.monthTotals(l, '2026-12', TODAY).expenseSen, 1000);
});
test('pendapatan dijangka & tarikh masa depan tidak dikira sebagai tunai sebenar', () => {
  const l = [T({ kind: 'income', amountSen: 300000, status: 'expected' }, 1), T({ kind: 'income', amountSen: 200000, date: '2026-12-28' }, 2), T({ kind: 'income', amountSen: 100000 }, 3)];
  assert.equal(F.cashBalance(l, 0, TODAY), 100000);
  const m = F.monthTotals(l, '2026-12', TODAY);
  assert.equal(m.incomeSen, 100000); assert.equal(m.expectedIncomeSen, 500000);
});
test('bayaran balik menolak perbelanjaan bulan & kategori, tidak bawah 0', () => {
  const l = [T({ kind: 'expense', amountSen: 5000 }, 1), T({ kind: 'refund', amountSen: 2000 }, 2), T({ kind: 'refund', amountSen: 9000, category: 'petrol' }, 3)];
  const m = F.monthTotals(l, '2026-12', TODAY);
  assert.equal(m.expenseSen, 5000 - 11000);
  const c = F.categoryTotals(l, '2026-12', TODAY);
  assert.equal(c.makanan, 3000); assert.equal(c.petrol, 0);
});
test('sempadan bulan & panjang bulan (termasuk Februari lompat)', () => {
  assert.equal(F.daysInMonth('2028-02'), 29); assert.equal(F.daysInMonth('2027-02'), 28); assert.equal(F.daysInMonth('2026-12'), 31);
  assert.equal(F.shiftMonth('2026-12', 1), '2027-01'); assert.equal(F.shiftMonth('2026-01', -1), '2025-12');
  const l = [T({ kind: 'expense', date: '2026-11-30' }, 1), T({ kind: 'expense', date: '2026-12-01' }, 2)];
  assert.equal(F.monthTotals(l, '2026-11', TODAY).expenseSen, 1000); assert.equal(F.monthTotals(l, '2026-12', TODAY).expenseSen, 1000);
});
test('aliran mingguan: hari 29-31 dalam minggu ke-5', () => {
  const l = [T({ kind: 'expense', date: '2026-10-31', amountSen: 700 }, 1), T({ kind: 'expense', date: '2026-10-07', amountSen: 300 }, 2)];
  const w = F.weeklyFlow(l, '2026-10', '2026-12-15');
  assert.equal(w[4].expenseSen, 700); assert.equal(w[0].expenseSen, 300);
});
test('komitmen belum bayar sahaja; bil berbayar tidak ditolak dua kali dalam Safe-to-Spend', () => {
  const bills = [{ amountSen: 80000, paid: false }, { amountSen: 50000, paid: true }, { amountSen: 10000, paid: false, deleted: true }];
  assert.equal(F.outstandingCommitments(bills), 80000);
  // bil RM500 sudah dibayar → sudah dalam lejar sebagai perbelanjaan (kurangkan tunai), bukan lagi komitmen.
  const ledger = [T({ kind: 'income', amountSen: 300000 }, 1), T({ kind: 'expense', amountSen: 50000, ref: 'bill:b1:2026-12' }, 2)];
  const cash = F.cashBalance(ledger, 0, TODAY);
  const s = F.safeToSpend({ cashSen: cash, outstandingSen: F.outstandingCommitments(bills), plannedSavingsSen: 20000, reservedSen: 10000 });
  assert.equal(cash, 250000); assert.equal(s.safeSen, 250000 - 80000 - 20000 - 10000);
});
test('Safe-to-Spend boleh negatif (amaran) dan tidak kira pendapatan dijangka', () => {
  const s = F.safeToSpend({ cashSen: 10000, outstandingSen: 30000 });
  assert.equal(s.safeSen, -20000);
  assert.equal(F.projectedBalance(10000, 100000, 30000), 80000);
});
test('bajet: ok / warn / over / none', () => {
  assert.equal(F.budgetState(1000, 700), 'ok'); assert.equal(F.budgetState(1000, 800), 'warn');
  assert.equal(F.budgetState(1000, 1001), 'over'); assert.equal(F.budgetState(0, 500), 'none');
  const st = F.budgetStatus({ overallSen: 100000, categories: { makanan: 30000, petrol: 0 } }, { makanan: 31000 }, 45000);
  assert.equal(st.cats.length, 1); assert.equal(st.cats[0].state, 'over'); assert.equal(st.overall.remainSen, 55000);
});
test('kadar simpanan, nisbah komitmen, kemajuan matlamat', () => {
  assert.equal(F.savingsRate(100000, 70000), 0.3); assert.equal(F.savingsRate(0, 100), 0);
  assert.equal(F.commitmentRatio(25000, 100000), 0.25);
  assert.equal(F.goalProgress(1000, 250), 0.25); assert.equal(F.goalProgress(1000, 5000), 1); assert.equal(F.goalProgress(0, 5), 0);
});
