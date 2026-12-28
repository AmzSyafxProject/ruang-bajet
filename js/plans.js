// Perancangan (Fasa 2): matlamat simpanan, hutang, langganan, kalendar. Fungsi tulen, integer sen.
import { SAFE_ID, isDateStr, monthKey, periodMonth, periodDue, daysInMonth, shiftMonth, pad2 } from './finance.js?v=5.0.0-rc26';

export const CYCLES = ['monthly', 'yearly'];
export const emptyPlans = () => ({ goals: [], debts: [], subs: [] });
const int = n => (Number.isInteger(n) && n > 0 ? n : 0);
const str = (s, n = 60) => String(s ?? '').trim().slice(0, n);

export function normalizePlans(p) {
  const out = emptyPlans();
  const ents = a => (Array.isArray(a) ? a : []).filter(e => e && typeof e.id === 'string' && SAFE_ID.test(e.id) && isDateStr(e.date) && Number.isInteger(e.amountSen) && e.amountSen !== 0).map(e => ({ id: e.id, date: e.date, amountSen: e.amountSen, ...(e.txId ? { txId: String(e.txId) } : {}) }));
  for (const g of Array.isArray(p?.goals) ? p.goals : []) if (g?.id && SAFE_ID.test(String(g.id)) && str(g.name) && int(g.targetSen)) out.goals.push({ id: String(g.id), name: str(g.name), targetSen: g.targetSen, targetDate: isDateStr(g.targetDate) ? g.targetDate : '', archived: !!g.archived, entries: ents(g.entries) });
  for (const d of Array.isArray(p?.debts) ? p.debts : []) if (d?.id && SAFE_ID.test(String(d.id)) && str(d.name) && int(d.totalSen)) out.debts.push({ id: String(d.id), name: str(d.name), totalSen: d.totalSen, dueDay: Number.isInteger(d.dueDay) && d.dueDay >= 1 && d.dueDay <= 31 ? d.dueDay : 0, archived: !!d.archived, payments: ents(d.payments).filter(e => e.amountSen > 0) });
  for (const s of Array.isArray(p?.subs) ? p.subs : []) if (s?.id && SAFE_ID.test(String(s.id)) && str(s.name) && int(s.amountSen) && isDateStr(s.nextDate)) out.subs.push({ id: String(s.id), name: str(s.name), amountSen: s.amountSen, cycle: CYCLES.includes(s.cycle) ? s.cycle : 'monthly', nextDate: s.nextDate, active: s.active !== false });
  return out;
}

// ---- Matlamat ----
export const goalSaved = g => Math.max(0, g.entries.reduce((a, e) => a + e.amountSen, 0));
export function goalStatus(g, today) {
  const saved = goalSaved(g), remainSen = Math.max(0, g.targetSen - saved);
  const pct = g.targetSen ? Math.min(1, saved / g.targetSen) : 0;
  let monthlyNeededSen = null;
  if (g.targetDate && remainSen > 0) {
    const [ty, tm] = g.targetDate.split('-').map(Number), [y, m] = today.split('-').map(Number);
    const months = Math.max(1, (ty - y) * 12 + (tm - m) + 1);
    monthlyNeededSen = Math.ceil(remainSen / months);
  }
  return { savedSen: saved, remainSen, pct, done: saved >= g.targetSen, monthlyNeededSen, overdue: !!g.targetDate && g.targetDate < today && saved < g.targetSen };
}
// Tarik balik tidak boleh melebihi simpanan semasa.
export const canWithdraw = (g, amountSen) => Number.isInteger(amountSen) && amountSen > 0 && amountSen <= goalSaved(g);

// ---- Hutang ----
export const debtPaid = d => d.payments.reduce((a, p) => a + p.amountSen, 0);
export const debtRemaining = d => Math.max(0, d.totalSen - debtPaid(d));
export const debtStatus = d => ({ paidSen: debtPaid(d), remainSen: debtRemaining(d), pct: d.totalSen ? Math.min(1, debtPaid(d) / d.totalSen) : 0, cleared: debtPaid(d) >= d.totalSen });

// ---- Langganan ----
export const subMonthlySen = s => (s.cycle === 'yearly' ? Math.round(s.amountSen / 12) : s.amountSen);
export function advance(date, cycle) {
  const [y, m, d] = date.split('-').map(Number);
  const ym = shiftMonth(`${y}-${pad2(m)}`, cycle === 'yearly' ? 12 : 1);
  const [ny, nm] = ym.split('-').map(Number);
  return `${ny}-${pad2(nm)}-${pad2(Math.min(d, daysInMonth(`${ny}-${pad2(nm)}`)))}`;
}
export const subTotals = subs => {
  const act = subs.filter(s => s.active);
  return { count: act.length, monthlySen: act.reduce((a, s) => a + subMonthlySen(s), 0), yearlySen: act.reduce((a, s) => a + subMonthlySen(s) * 12, 0) };
};
// Tarikh langganan jatuh dalam bulan ym (ikut kitaran), bermula dari nextDate.
export function subDateIn(s, ym) {
  if (!s.active) return null;
  const [ny, nm, nd] = s.nextDate.split('-').map(Number), [y, m] = ym.split('-').map(Number);
  if (y * 12 + m < ny * 12 + nm) return null;
  if (s.cycle === 'yearly' && m !== nm) return null;
  return `${ym}-${pad2(Math.min(nd, daysInMonth(ym)))}`;
}

// ---- Kalendar ----
export function calendarEvents(ym, { commitments = [], plans = emptyPlans(), ledger = [],cycleDay=1 } = {}) {
  const [y, m] = ym.split('-').map(Number), ev = [];
  for (const c of commitments) if (c.dueDay) ev.push({ date: periodDue(ym,c.dueDay,cycleDay), type: 'commitment', title: c.name, amountSen: c.amountSen, paid: !!c.paid });
  for (const s of plans.subs) { for(const m of cycleDay>1?[shiftMonth(ym,-1),ym]:[ym]){const d=subDateIn(s,m); if(d&&periodMonth(d,cycleDay)===ym)ev.push({date:d,type:"sub",title:s.name,amountSen:s.amountSen});} }
  for (const d of plans.debts) if (!d.archived && d.dueDay && debtRemaining(d) > 0) ev.push({ date: periodDue(ym,d.dueDay,cycleDay), type: 'debt', title: d.name, amountSen: debtRemaining(d) });
  for (const g of plans.goals) if (g.targetDate && periodMonth(g.targetDate,cycleDay) === ym && !g.archived) ev.push({ date: g.targetDate, type: 'goal', title: g.name, amountSen: g.targetSen });
  for (const x of ledger) if (x.kind === 'income' && x.status === 'expected' && !x.deleted && periodMonth(x.date,cycleDay) === ym) ev.push({ date: x.date, type: 'income', title: x.note || x.category, amountSen: x.amountSen });
  return ev.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
