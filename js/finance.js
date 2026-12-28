// Enjin kewangan pusat — fungsi tulen (tiada DOM, tiada storan). Semua wang = integer sen.
// Tarikh disimpan sebagai rentetan tempatan 'YYYY-MM-DD' supaya sempadan bulan ikut masa tempatan (bukan UTC).
export const KINDS = ['income', 'expense', 'transfer', 'refund', 'adjustment'];
export const METHODS = ['tunai', 'bank', 'kad', 'ewallet', 'maybank_savings', 'ryt'];
export const INCOME_SOURCES = ['gaji', 'elaun', 'perniagaan', 'freelance', 'komisen', 'lain'];
export const EXPENSE_CATS = ['makanan', 'pengangkutan', 'petrol', 'membeli-belah', 'pendidikan', 'sewa', 'utiliti', 'internet', 'hiburan', 'kesihatan', 'langganan', 'keluarga', 'peribadi', 'lain'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isDateStr = s => typeof s === 'string' && DATE_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00`));
export const pad2 = n => String(n).padStart(2, '0');
export const dateStr = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const monthKey = s => s.slice(0, 7);
// Budget month is named for the month in which the cycle ends.
export const CYCLE_DAY=28;
export const periodMonth=(date,day=CYCLE_DAY)=>day>1&&Number(date.slice(8,10))>=day?shiftMonth(monthKey(date),1):monthKey(date);
export function periodRange(ym,day=CYCLE_DAY){
 const prev=shiftMonth(ym,-1);
 const start=day===1?ym+'-01':prev+'-'+pad2(day);
 const end=day===1?ym+'-'+pad2(daysInMonth(ym)):ym+'-'+pad2(day-1);
 return {start,end};
}
export const dayDiff=(a,b)=>Math.round((Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/86400000);
export const periodDue=(ym,d,day=CYCLE_DAY)=>{
 if(!d)return '';
 const m=day>1&&d>=day?shiftMonth(ym,-1):ym;
 return m+'-'+pad2(Math.min(d,daysInMonth(m)));
};
// Existing records used calendar-month refs. Never create speculative arrears
// before the rollout month; explicit startMonth identifies newly created bills.
export const ARREARS_START='2026-12';
export function arrearsForMonth(bills,txs,ym,start=ARREARS_START){
 const result=[];
 for(let m=start;m<ym;m=shiftMonth(m,1)){
  for(const b of commitmentsForMonth(bills,txs,m))if(!b.paid&&!b.deleted)result.push({...b,period:m});
 }
 return result;
}
export const daysInMonth = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
export const shiftMonth = (ym, delta) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + delta, 1); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; };

// Sahkan & normalkan satu rekod lejar. Pulangkan null jika tak sah.
export const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/; // id dipaparkan dalam atribut HTML: hanya aksara selamat
export function normalizeTx(r) {
  if (!r || typeof r !== 'object') return null;
  if (typeof r.id !== 'string' || !SAFE_ID.test(r.id) || !KINDS.includes(r.kind)) return null;
  const amountSen = Math.round(Number(r.amountSen));
  if (!Number.isFinite(amountSen) || amountSen <= 0 || amountSen > 1e12) return null;
  if (!isDateStr(r.date)) return null;
  const out = {
    id: r.id, kind: r.kind, amountSen, date: r.date,
    category: String(r.category ?? '').trim().slice(0, 40),
    note: String(r.note ?? '').trim().slice(0, 200),
    method: METHODS.includes(r.method) ? r.method : 'tunai',
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date().toISOString(),
  };
  if (r.kind === 'income') { out.status = r.status === 'expected' ? 'expected' : 'received'; if (!out.category) out.category = 'lain'; }
  else if (r.kind === 'transfer') {
    out.to = METHODS.includes(r.to) ? r.to : 'bank';
    if (out.to === out.method) return null; // pindahan ke akaun sama tak bermakna
  } else if (r.kind === 'adjustment') out.sign = r.sign === -1 ? -1 : 1;
  else if (!out.category) out.category = 'lain';
  if (typeof r.ref === 'string' && r.ref) out.ref = r.ref.slice(0, 80); // pautan idempoten (cth. bayaran bil)
  if (r.deleted) out.deleted = true;
  return out;
}

// "Sebenar" = tak dipadam, bertarikh <= hari ini, dan bukan pendapatan "dijangka".
export const isActual = (x, today) => !x.deleted && x.date <= today && !(x.kind === 'income' && x.status === 'expected');
const live = txs => txs.filter(x => !x.deleted);

// Kesan setiap jenis pada baki tunai keseluruhan. Pindahan = 0 (hanya pindah antara akaun). Bayaran balik menambah baki.
export const cashEffect = x => x.kind === 'income' || x.kind === 'refund' ? x.amountSen
  : x.kind === 'expense' ? -x.amountSen : x.kind === 'adjustment' ? x.sign * x.amountSen : 0;

export function cashBalance(txs, openingSen = 0, today = dateStr()) {
  return (Number.isSafeInteger(openingSen) ? openingSen : 0) + txs.filter(x => isActual(x, today)).reduce((s, x) => s + cashEffect(x), 0);
}
// Baki mengikut kaedah/akaun (pindahan mengalih antara akaun; jumlah keseluruhan kekal).
export function balanceByMethod(txs, today = dateStr()) {
  const b = Object.fromEntries(METHODS.map(m => [m, 0]));
  for (const x of txs.filter(x => isActual(x, today))) {
    if (x.kind === 'transfer') { b[x.method] -= x.amountSen; b[x.to] += x.amountSen; } else b[x.method] += cashEffect(x);
  }
  return b;
}

// Jumlah bulan (ym='YYYY-MM'): hanya rekod sebenar. Perbelanjaan bersih = perbelanjaan − bayaran balik.
export function monthTotals(txs, ym, today = dateStr(), cycleDay=1) {
  const inM = txs.filter(x => periodMonth(x.date,cycleDay) === ym);
  const act = inM.filter(x => isActual(x, today));
  const sum = k => act.filter(x => x.kind === k).reduce((s, x) => s + x.amountSen, 0);
  const incomeSen = sum('income'), grossExpenseSen = sum('expense'), refundSen = sum('refund');
  const expenseSen = grossExpenseSen - refundSen;
  const expectedIncomeSen = live(inM).filter(x => x.kind === 'income' && (x.status === 'expected' || x.date > today)).reduce((s, x) => s + x.amountSen, 0);
  return { incomeSen, grossExpenseSen, refundSen, expenseSen, netSen: incomeSen - expenseSen, expectedIncomeSen, count: live(inM).length };
}
// Perbelanjaan bersih mengikut kategori (bayaran balik menolak kategori yang sama; tidak turun bawah 0).
export function categoryTotals(txs, ym, today = dateStr(), cycleDay=1) {
  const by = {};
  for (const x of txs.filter(x => periodMonth(x.date,cycleDay) === ym && isActual(x, today))) {
    if (x.kind === 'expense') by[x.category] = (by[x.category] || 0) + x.amountSen;
    else if (x.kind === 'refund') by[x.category] = (by[x.category] || 0) - x.amountSen;
  }
  for (const k of Object.keys(by)) by[k] = Math.max(0, by[k]);
  return by;
}
// Aliran tunai mingguan dalam bulan (minggu 1-5 mengikut hari 1-7, 8-14, 15-21, 22-28, 29+).
export function weeklyFlow(txs, ym, today = dateStr(), cycleDay=1) {
  const w = Array.from({ length: 5 }, () => ({ incomeSen: 0, expenseSen: 0 }));
  for (const x of txs.filter(x => periodMonth(x.date,cycleDay) === ym && isActual(x, today))) {
    const i = Math.min(4, Math.floor(dayDiff(x.date,periodRange(ym,cycleDay).start)/7));
    if (x.kind === 'income') w[i].incomeSen += x.amountSen;
    else if (x.kind === 'expense') w[i].expenseSen += x.amountSen;
    else if (x.kind === 'refund') w[i].expenseSen -= x.amountSen;
  }
  return w;
}

// Status komitmen mengikut bulan, bukan boolean global. Lejar ialah sumber bayaran sebenar.
export function recordMonth(timestamp) {
  const d = new Date(timestamp);
  return Number.isNaN(d.getTime()) ? '' : monthKey(dateStr(d));
}
// Stable identity for new bill payments prevents two devices creating
// separate ledger records for the same installment. Existing IDs stay intact.
export function billLedgerId(id,ym){
 const key='b_'+ym+'_'+id;
 if(key.length<=64)return key;
 let a=2166136261,b=2246822519;
 for(const c of id){a=Math.imul(a^c.charCodeAt(0),16777619);b=Math.imul(b^c.charCodeAt(0),3266489917);}
 return 'b_'+ym+'_'+id.slice(0,36)+'_'+(a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0');
}
export function billPaidInMonth(bill, txs, ym) {
  if (bill.zeroSettled?.[ym] || bill.legacySettled?.[ym]) return true;
  const prefix = `bill:${bill.id}:`;
  const refs = txs.filter(x => x.kind === 'expense' && x.ref?.startsWith(prefix));
  const match = refs.filter(x => x.ref === prefix + ym);
  // Tombstone mengatasi status lama; status manual hanya untuk rekod pra-lejar / bil RM0.
  if (match.length) return match.some(x => !x.deleted);
  if (bill.paidMonth) return bill.paidMonth === ym && (!refs.length || bill.amountSen === 0);
  return !refs.length && bill.paid && recordMonth(bill.updatedAt) === ym;
}
// Accept a decimal point or comma from mobile keyboards. Empty, negative and
// more than two decimal places are not amounts. Parse directly into integer sen.
export function parseBillAmount(raw) {
  const value=String(raw??'').trim().replace(',','.');
  if(!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value))return null;
  const [whole,fraction='']=value.split('.');
  const sen=Number(whole||0)*100+Number(fraction.padEnd(2,'0'));
  return Number.isSafeInteger(sen)&&sen>=0&&sen<=1e12?sen:null;
}
export function billTerms(bill, ym) {
  const revision = Object.keys(bill.revisions || {}).filter(k => k <= ym).sort().pop();
  const terms = revision ? bill.revisions[revision] : bill;
  const mode = terms.mode === 'variable' ? 'variable' : 'fixed';
  const actual = bill.monthlyAmounts?.[ym];
  const confirmed = mode === 'fixed' || Number.isSafeInteger(actual) && actual >= 0;
  return { mode, estimateSen: terms.amountSen, amountSen: mode === 'variable' && confirmed ? actual : terms.amountSen, estimated: !confirmed };
}
// Preserve previous template amounts when a recurring amount or type is changed.
export function reviseBill(bill, fields, ym) {
  const revisions = {...bill.revisions};
  const start = bill.startMonth || recordMonth(bill.createdAt) || ym;
  if (!Object.keys(revisions).length && start < ym) revisions[start] = {mode:bill.mode === 'variable' ? 'variable' : 'fixed', amountSen:bill.amountSen};
  revisions[ym] = {mode:fields.mode === 'variable' ? 'variable' : 'fixed', amountSen:fields.amountSen};
  return revisions;
}
export function commitmentsForMonth(bills, txs, ym) {
  const result = [];
  for (const b of bills) {
    const payment = txs.find(x => x.kind === 'expense' && !x.deleted && x.ref === `bill:${b.id}:${ym}`);
    if (b.deleted && !payment) continue;
    if ((b.startMonth || recordMonth(b.createdAt)) > ym && !payment) continue;
    const terms = billTerms(b, ym);
    const paid = !!billPaidInMonth({...b, amountSen:terms.amountSen}, txs, ym);
    result.push({ ...b, ...terms, paid, amountSen: payment?.amountSen ?? (b.zeroSettled?.[ym] ? 0 : terms.amountSen), estimated: !paid && terms.estimated });
  }
  // Import sandaran / pemadaman templat tidak sepatutnya menghilangkan sejarah bayaran.
  const ids = new Set(result.map(b => b.id));
  for (const x of txs) {
    const m = x.ref?.match(/^bill:([A-Za-z0-9_-]+):(\d{4}-\d{2})$/);
    if (x.kind !== 'expense' || x.deleted || !m || m[2] !== ym || ids.has(m[1])) continue;
    result.push({ id: m[1], name: x.note || x.category, category: x.category, amountSen: x.amountSen, paid: true, dueDay: null });
    ids.add(m[1]);
  }
  return result;
}
export function monthlyOverview(txs, bills, ym, today, openingSen, incomePlanSen, targetSen, paydaySchedule, cycleDay=1) {
  const m = monthTotals(txs, ym, today,cycleDay);
  const totalSen = bills.reduce((n,b) => n + b.amountSen, 0);
  const outstandingSen = outstandingCommitments(bills);
  const paidSen = totalSen - outstandingSen;
  const cashSen = cashBalance(txs, openingSen, today);
  // Pelan pendapatan ialah sasaran, bukan transaksi tambahan. Jangan tambah dua kali.
  const salary=paydayInfo(txs,paydaySchedule,today);
  const scheduledSen=salary.source==='schedule'&&periodMonth(salary.date,cycleDay)===ym?(salary.amountSen||0):0;
  const forecastIncomeSen = Math.max(incomePlanSen || 0, m.incomeSen + m.expectedIncomeSen + scheduledSen);
  const afterCommitmentsSen = cashSen - outstandingSen;
  const legacyPaidSen = bills.filter(b => b.paid && !txs.some(x => !x.deleted && x.ref === `bill:${b.id}:${ym}`)).reduce((n,b) => n + b.amountSen,0);
  const forecastSen = forecastIncomeSen - m.expenseSen - outstandingSen - legacyPaidSen;
  return { ...m, totalSen, outstandingSen, paidSen, cashSen, afterCommitmentsSen, forecastIncomeSen, forecastSen, afterTargetSen: forecastSen - (targetSen || 0), legacyPaidSen };
}

// Gaji dirancang tidak menjadi transaksi sebenar. Rekod gaji spesifik diutamakan berbanding anggaran berulang.
export function paydayInfo(txs, schedule, today = dateStr()) {
  const ym = monthKey(today);
  const salary = txs.filter(x => !x.deleted && x.kind === 'income' && x.category === 'gaji');
  const pending = salary.filter(x => (x.status === 'expected' || x.date > today) && x.date >= ym + '-01').sort((a,b) => a.date.localeCompare(b.date));
  const receivedSen = salary.filter(x => monthKey(x.date) === ym && isActual(x,today)).reduce((n,x) => n + x.amountSen,0);
  let date = '', source = '', amountSen = null;
  if (pending.length) {
    date = pending[0].date; source = 'ledger';
    amountSen = pending.filter(x => x.date === date).reduce((n,x) => n + x.amountSen,0);
  } else if (Number.isInteger(schedule?.day) && schedule.day >= 1 && schedule.day <= 31) {
    let m = ym;
    const due = k => `${k}-${pad2(Math.min(schedule.day,daysInMonth(k)))}`;
    if (due(m) < today || receivedSen > 0) m = shiftMonth(m,1);
    date = due(m); source = 'schedule';
    if (Number.isSafeInteger(schedule.amountSen) && schedule.amountSen > 0) amountSen = schedule.amountSen;
  }
  const days = date ? Math.round((Date.parse(date+'T00:00:00Z') - Date.parse(today+'T00:00:00Z'))/86400000) : null;
  return { date, source, amountSen, days, receivedSen };
}
// Susunan berdasarkan tarikh, bukan jenis hutang atau nasihat kewangan. Komitmen tanpa tarikh ditanda berasingan.
export function prioritizeBills(bills, ym, today, payday = '',cycleDay=1) {
  const rows = bills.filter(b => !b.paid && !b.deleted).map(b => {
    const date = periodDue(b.period||ym,b.dueDay,cycleDay);
    const status = !date ? 'undated' : date < today ? 'late' : date === today ? 'today' : payday && date <= payday ? 'before' : 'later';
    return { ...b,date,status };
  }).sort((a,b) => (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99') || b.amountSen - a.amountSen);
  const sum = f => rows.filter(f).reduce((n,b)=>n+b.amountSen,0);
  return {rows, overdueSen:sum(b=>b.status==='late'||b.status==='today'), beforePaySen:payday?sum(b=>b.date && b.date<=payday):null};
}

// Komitmen belum dibayar (bil/ansuran yang masih tertunggak). Yang sudah dibayar TIDAK dikira lagi (sudah ada dalam lejar).
export const outstandingCommitments = list => list.filter(e => !e.deleted && !e.paid).reduce((s, e) => s + e.amountSen, 0);
export const savingsRate = (incomeSen, expenseSen) => (incomeSen > 0 ? (incomeSen - expenseSen) / incomeSen : 0);
export const commitmentRatio = (commitSen, incomeSen) => (incomeSen > 0 ? commitSen / incomeSen : 0);

// Selamat-dibelanjakan = baki tunai sebenar − komitmen belum bayar − peruntukan simpanan − dana simpanan khas.
// Pendapatan dijangka TIDAK dikira. Setiap bil hanya ditolak sekali (belum bayar sahaja).
export function safeToSpend({ cashSen, outstandingSen, plannedSavingsSen = 0, reservedSen = 0 }) {
  const safeSen = cashSen - outstandingSen - plannedSavingsSen - reservedSen;
  return { cashSen, outstandingSen, plannedSavingsSen, reservedSen, safeSen };
}
// Unjuran (jelas berlabel): baki tunai + pendapatan dijangka bulan ini − komitmen belum bayar.
export const projectedBalance = (cashSen, expectedIncomeSen, outstandingSen) => cashSen + expectedIncomeSen - outstandingSen;

// Bajet: { overallSen, categories: {cat: limitSen} }. 'state': ok <80%, warn 80–100%, over >100%, none tanpa had.
export const budgetState = (limit, spent) => (limit > 0 ? (spent > limit ? 'over' : spent / limit >= 0.8 ? 'warn' : 'ok') : 'none');
export function budgetStatus(budgets, byCat, totalExpenseSen) {
  const b = budgets || { overallSen: 0, categories: {} };
  const row = (key, limit, spent) => ({ key, limitSen: limit, spentSen: spent, remainSen: limit - spent, pct: limit > 0 ? spent / limit : 0, state: budgetState(limit, spent) });
  return {
    overall: row('*', b.overallSen || 0, Math.max(0, totalExpenseSen)),
    cats: Object.entries(b.categories || {}).filter(([, v]) => v > 0).map(([k, v]) => row(k, v, byCat[k] || 0)),
  };
}
// Matlamat simpanan: kemajuan 0..1 (sumbangan − pengeluaran).
export const goalProgress = (targetSen, currentSen) => (targetSen > 0 ? Math.min(1, Math.max(0, currentSen / targetSen)) : 0);
