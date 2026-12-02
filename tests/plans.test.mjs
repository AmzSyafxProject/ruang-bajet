import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../js/plans.js';

const goal = (e = []) => ({ id: 'g', name: 'Kereta', targetSen: 100000, targetDate: '', archived: false, entries: e });
test('goal saved/progress/withdraw', () => {
  const g = goal([{ id: 'a', date: '2026-12-01', amountSen: 30000 }, { id: 'b', date: '2026-12-02', amountSen: -5000 }]);
  assert.equal(P.goalSaved(g), 25000);
  const s = P.goalStatus(g, '2026-12-02');
  assert.equal(s.remainSen, 75000); assert.equal(s.pct, 0.25); assert.equal(s.done, false);
  assert.ok(P.canWithdraw(g, 25000)); assert.ok(!P.canWithdraw(g, 25001)); assert.ok(!P.canWithdraw(g, 0));
});
test('goal monthly needed + overdue + done', () => {
  const g = { ...goal([{ id: 'a', date: '2026-12-01', amountSen: 40000 }]), targetDate: '2027-03-15' };
  assert.equal(P.goalStatus(g, '2026-12-02').monthlyNeededSen, 15000); // 60000 / 4 bulan
  assert.equal(P.goalStatus({ ...g, targetDate: '2026-11-01' }, '2026-12-02').overdue, true);
  assert.equal(P.goalStatus(goal([{ id: 'a', date: '2026-12-01', amountSen: 100000 }]), '2026-12-02').done, true);
});
test('debt remaining never negative, cleared', () => {
  const d = { id: 'd', name: 'PTPTN', totalSen: 50000, dueDay: 5, payments: [{ id: 'p', date: '2026-12-01', amountSen: 20000 }] };
  assert.equal(P.debtRemaining(d), 30000);
  d.payments.push({ id: 'q', date: '2026-12-02', amountSen: 40000 });
  assert.equal(P.debtRemaining(d), 0); assert.equal(P.debtStatus(d).cleared, true);
});
test('subscription monthly equivalent and advance (month-end, leap, yearly)', () => {
  assert.equal(P.subMonthlySen({ cycle: 'yearly', amountSen: 12001 }), 1000);
  assert.equal(P.advance('2026-01-31', 'monthly'), '2026-02-28');
  assert.equal(P.advance('2028-01-31', 'monthly'), '2028-02-29');
  assert.equal(P.advance('2028-02-29', 'yearly'), '2029-02-28');
  assert.equal(P.advance('2026-12-15', 'monthly'), '2027-01-15');
  const t = P.subTotals([{ active: true, cycle: 'monthly', amountSen: 1500 }, { active: true, cycle: 'yearly', amountSen: 12000 }, { active: false, cycle: 'monthly', amountSen: 9999 }]);
  assert.deepEqual(t, { count: 2, monthlySen: 2500, yearlySen: 30000 });
});
test('subDateIn respects start, cycle and short months', () => {
  const s = { active: true, cycle: 'monthly', amountSen: 1, nextDate: '2026-12-31' };
  assert.equal(P.subDateIn(s, '2026-11'), null); assert.equal(P.subDateIn(s, '2027-02'), '2027-02-28');
  const y = { ...s, cycle: 'yearly', nextDate: '2026-12-10' };
  assert.equal(P.subDateIn(y, '2027-12'), '2027-12-10'); assert.equal(P.subDateIn(y, '2027-06'), null);
  assert.equal(P.subDateIn({ ...s, active: false }, '2026-12'), null);
});
test('normalizePlans drops invalid and keeps valid', () => {
  const n = P.normalizePlans({ goals: [{ id: 'x', name: '', targetSen: 5 }, { id: 'y', name: 'A', targetSen: 100, entries: [{ id: 'e', date: 'bad', amountSen: 5 }] }], debts: [{ id: 'd', name: 'B', totalSen: -1 }], subs: [{ id: 's', name: 'N', amountSen: 100, nextDate: '2026-12-01', cycle: 'weird' }] });
  assert.equal(n.goals.length, 1); assert.equal(n.goals[0].entries.length, 0); assert.equal(n.debts.length, 0); assert.equal(n.subs[0].cycle, 'monthly');
  assert.deepEqual(P.normalizePlans(null), { goals: [], debts: [], subs: [] });
});
test('calendar merges sources, sorted, no duplicate counting of paid commitments', () => {
  const ev = P.calendarEvents('2026-12', {
    commitments: [{ name: 'Sewa', dueDay: 1, amountSen: 50000, paid: true }],
    plans: P.normalizePlans({ subs: [{ id: 's', name: 'Netflix', amountSen: 1700, nextDate: '2026-12-20', cycle: 'monthly' }], debts: [{ id: 'd', name: 'PTPTN', totalSen: 1000, dueDay: 5, payments: [] }], goals: [{ id: 'g', name: 'Kereta', targetSen: 9000, targetDate: '2026-12-31' }] }),
    ledger: [{ kind: 'income', status: 'expected', date: '2026-12-10', amountSen: 300000, category: 'gaji', note: 'Gaji' }, { kind: 'income', status: 'received', date: '2026-12-11', amountSen: 1 }],
  });
  assert.deepEqual(ev.map(e => e.type), ['commitment', 'debt', 'income', 'sub', 'goal']);
  assert.equal(ev[0].paid, true);
});
