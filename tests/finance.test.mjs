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

test('komitmen berulang: bulan baharu belum bayar, bulan lepas kekal', () => {
  const bill = {id:'sewa', name:'Sewa', amountSen:60000, paid:true, paidMonth:'2026-12', createdAt:'2026-10-01T00:00:00Z', updatedAt:'2026-12-01T03:00:00Z'};
  const pay=T({kind:'expense',amountSen:60000,ref:'bill:sewa:2026-12'},1);
  assert.equal(F.commitmentsForMonth([bill],[pay],'2026-12')[0].paid,true);
  assert.equal(F.commitmentsForMonth([bill],[pay],'2027-01')[0].paid,false);
  assert.equal(F.outstandingCommitments(F.commitmentsForMonth([bill],[pay],'2027-01')),60000);
  assert.equal(F.commitmentsForMonth([bill],[{...pay,deleted:true}],'2026-12')[0].paid,false);
  assert.equal(F.commitmentsForMonth([{...bill,amountSen:80000}],[pay],'2026-12')[0].amountSen,60000);
  assert.equal(F.commitmentsForMonth([{...bill,deleted:true}],[pay],'2026-12')[0].paid,true);
  assert.equal(F.commitmentsForMonth([{...bill,deleted:true}],[pay],'2027-01').length,0);
  assert.equal(F.commitmentsForMonth([],[pay],'2026-12')[0].paid,true);
});
test('rekod pra-lejar kekal sebulan sahaja, rekod baharu tidak muncul sebelum diwujudkan', () => {
  const b={id:'b',name:'Bil',amountSen:3000,paid:true,updatedAt:'2026-12-10T00:00:00Z',createdAt:'2026-12-01T00:00:00Z'};
  assert.equal(F.commitmentsForMonth([b],[],'2026-12')[0].paid,true);
  assert.equal(F.commitmentsForMonth([b],[],'2027-01')[0].paid,false);
  assert.equal(F.commitmentsForMonth([b],[],'2026-11').length,0);
});
test('ringkasan belanja bulanan: income target bukan duit diterima, bil dibayar bukan ditolak dua kali', () => {
  const bills=[{id:'a',paid:false,amountSen:60000},{id:'b',paid:true,amountSen:10000}];
  const txs=[T({kind:'income',amountSen:150000},1),T({kind:'income',status:'expected',amountSen:50000},2),T({kind:'expense',amountSen:10000,ref:'bill:b:2026-12'},3)];
  const r=F.monthlyOverview(txs,bills,'2026-12',TODAY,0,200000,20000);
  assert.equal(r.incomeSen,150000);assert.equal(r.expectedIncomeSen,50000);
  assert.equal(r.cashSen,140000);assert.equal(r.totalSen,70000);assert.equal(r.paidSen,10000);assert.equal(r.outstandingSen,60000);
  assert.equal(r.afterCommitmentsSen,80000);assert.equal(r.forecastSen,130000);assert.equal(r.afterTargetSen,110000);
  assert.equal(F.monthlyOverview(txs,bills,'2026-12',TODAY,0,0,0).forecastSen,130000);
  assert.equal(F.monthlyOverview(txs.filter(x=>x.kind==='income'),bills,'2026-12',TODAY,0,200000,20000).forecastSen,130000);
});
test('baki pembukaan besar tidak overflow integer 32-bit', () => {
  assert.equal(F.cashBalance([],3_000_000_000,TODAY),3_000_000_000);
});

test('payday: explicit expected salary beats recurring date; expected is not received cash',()=>{
  const txs=[T({kind:'income',category:'gaji',status:'received',amountSen:160000,date:'2026-12-01'},1),T({kind:'income',category:'gaji',status:'expected',amountSen:190000,date:'2026-12-28'},2)];
  const p=F.paydayInfo(txs,{day:25,amountSen:180000},'2026-12-27');
  assert.deepEqual(p,{date:'2026-12-28',source:'ledger',amountSen:190000,days:1,receivedSen:160000});
  assert.equal(F.cashBalance(txs,0,'2026-12-27'),160000);
  assert.equal(F.paydayInfo([],{day:31,amountSen:100000},'2027-02-10').date,'2027-02-28');
  assert.equal(F.paydayInfo([],{day:25},'2026-12-27').date,'2027-01-25');
  assert.equal(F.paydayInfo([],{day:0},'2026-12-27').date,'');
  assert.equal(F.paydayInfo(txs.slice(0,1),{day:25},'2026-12-15').date,'2027-01-25');
});
test('priority: overdue/today first, then by payday, later, undated; paid excluded',()=>{
  const rows=[{id:'a',dueDay:28,amountSen:5000},{id:'b',dueDay:1,amountSen:10000},{id:'c',dueDay:27,amountSen:3000},{id:'d',dueDay:31,amountSen:4000},{id:'e',amountSen:9000},{id:'f',dueDay:15,paid:true,amountSen:50000}];
  const p=F.prioritizeBills(rows,'2026-12','2026-12-27','2026-12-28');
  assert.deepEqual(p.rows.map(x=>[x.id,x.status]),[['b','late'],['c','today'],['a','before'],['d','later'],['e','undated']]);
  assert.equal(p.overdueSen,13000);assert.equal(p.beforePaySen,18000);
  assert.equal(F.prioritizeBills(rows,'2026-12','2026-12-27').beforePaySen,null);
});
test('anggaran gaji belum direkod masuk hanya dalam unjuran, bukan tunai sebenar',()=>{
  const ss={day:30,amountSen:180000}, list=[{id:'a',paid:false,amountSen:60000}], today='2026-12-27';
  const a=F.monthlyOverview([],list,'2026-12',today,0,0,0,ss);
  assert.equal(a.forecastSen,120000);assert.equal(a.cashSen,0);assert.equal(a.afterCommitmentsSen,-60000);
  const tx=[T({kind:'income',category:'gaji',status:'expected',amountSen:180000,date:'2026-12-30'},1)];
  assert.equal(F.monthlyOverview(tx,list,'2026-12',today,0,0,0,ss).forecastSen,120000);
});

test('variable: default estimate, separate monthly confirmation, paid ledger wins, next month resets',()=>{
  const b={id:'electric',name:'Electric',mode:'variable',amountSen:10000,monthlyAmounts:{'2026-12':12500,'2027-01':8500},createdAt:'2026-11-01T12:00:00Z'};
  assert.deepEqual(F.billTerms(b,'2026-11'),{ mode:'variable',estimateSen:10000,amountSen:10000,estimated:true });
  assert.equal(F.commitmentsForMonth([b],[],'2026-12')[0].amountSen,12500);
  assert.equal(F.commitmentsForMonth([b],[],'2027-01')[0].amountSen,8500);
  assert.equal(F.commitmentsForMonth([b],[],'2027-02')[0].estimated,true);
  const pay=T({kind:'expense',amountSen:12500,ref:'bill:electric:2026-12'});
  const r=F.commitmentsForMonth([{...b,amountSen:20000}],[pay],'2026-12')[0];
  assert.equal(r.paid,true);assert.equal(r.amountSen,12500);assert.equal(r.estimated,false);
  assert.equal(F.commitmentsForMonth([b],[pay],'2027-01')[0].paid,false);
});
test('effective-dated type/estimate changes do not rewrite earlier months',()=>{
  const b={id:'b',amountSen:9000,createdAt:'2026-10-01T12:00:00Z'};
  const fields={mode:'variable',amountSen:11000};
  const next={...b,...fields,revisions:F.reviseBill(b,fields,'2026-12'),monthlyAmounts:{'2026-12':13000}};
  assert.equal(F.billTerms(next,'2026-11').mode,'fixed');
  assert.equal(F.billTerms(next,'2026-11').amountSen,9000);
  assert.equal(F.billTerms(next,'2026-12').amountSen,13000);
  const fields2={mode:'fixed',amountSen:15000};
  const final={...next,...fields2,revisions:F.reviseBill(next,fields2,'2027-01')};
  assert.equal(F.billTerms(final,'2026-12').amountSen,13000);
  assert.equal(F.billTerms(final,'2027-01').amountSen,15000);
});
test('zero confirmed and settled survives next month',()=>{
  const b={id:'b',mode:'variable',amountSen:10000,monthlyAmounts:{'2026-12':0},zeroSettled:{'2026-12':true},createdAt:'2026-11-01T12:00:00Z'};
  assert.equal(F.commitmentsForMonth([b],[],'2026-12')[0].paid,true);
  assert.equal(F.commitmentsForMonth([b],[],'2026-12')[0].amountSen,0);
  assert.equal(F.commitmentsForMonth([b],[],'2027-01')[0].estimated,true);
});

test('normalization preserves monthly overrides, template revisions and settled zero months',async()=>{
  const {normalizeExpense}=await import('../js/utils.js');
  const b=normalizeExpense({id:'b',name:'Bil',amountSen:10000,mode:'variable',monthlyAmounts:{'2026-12':12345,'2027-01':0,'2027-14':1,'2027-02':-2},zeroSettled:{'2027-01':true},revisions:{'2026-12':{mode:'variable',amountSen:10000}},createdAt:'2026-12-01T00:00:00Z'});
  assert.deepEqual(b.monthlyAmounts,{'2026-12':12345,'2027-01':0});
  assert.deepEqual(b.zeroSettled,{'2027-01':true});
  assert.deepEqual(b.revisions,{'2026-12':{mode:'variable',amountSen:10000}});
  assert.equal(normalizeExpense({id:'old',name:'Old',amountSen:1000}).mode,'fixed');
});

test('bill input accepts decimal commas, prefilled values and zero without rounding invalid input',()=>{
  for(const [s,n] of [['83.11',8311],['83,11',8311],['0.00',0],['0',0],['.5',50],[' 12,4 ',1240],['10000000000',1e12]])assert.equal(F.parseBillAmount(s),n,s);
  for(const s of ['', ' ', '-', '-1', '1.234', '1,000.50', 'Infinity', '1e2', '10000000000.01','abc'])assert.equal(F.parseBillAmount(s),null,s);
});
