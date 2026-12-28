import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../js/finance.js';
import * as A from '../js/accounts.js';
import {financialScore} from '../js/health.js';
import {effectiveStudentProfile} from '../js/student.js';
const base={id:'bill1',createdAt:'2026-12-05T12:00:00Z',updatedAt:'2026-12-05T12:00:00Z',amountSen:10000,mode:'fixed',dueDay:5};
const payment={kind:'expense',amountSen:10000,ref:'bill:bill1:2026-12',date:'2026-12-29',category:'internet',method:'bank'};
test('28th rollover and actual number of days including leap year',()=>{
 assert.equal(F.periodMonth('2026-12-27'),'2026-12');
 assert.equal(F.periodMonth('2026-12-28'),'2027-01');
 assert.equal(F.periodMonth('2027-01-01'),'2027-01');
 assert.equal(F.periodMonth('2027-01-27'),'2027-01');
 assert.equal(F.periodMonth('2027-01-28'),'2027-02');
 assert.deepEqual(F.periodRange('2027-01'),{start:'2026-12-28',end:'2027-01-27'});
 assert.equal(F.dayDiff(F.periodRange('2027-03').end,F.periodRange('2027-03').start)+1,28);
 assert.equal(F.dayDiff(F.periodRange('2028-03').end,F.periodRange('2028-03').start)+1,29);
 assert.equal(F.periodDue('2027-03',31),'2027-02-28');
 assert.equal(F.periodDue('2027-01',28),'2026-12-28');
 assert.equal(F.periodDue('2027-01',5),'2027-01-05');
});
test('prior cycle arrears remain separate from new recurring installments, until paid',()=>{
 const prior=F.arrearsForMonth([base],[],'2027-02');
 assert.deepEqual(prior.map(x=>x.period),['2026-12','2027-01']);
 assert.equal(F.outstandingCommitments(prior),20000);
 assert.equal(F.arrearsForMonth([base],[payment],'2027-02').length,1);
 assert.equal(F.commitmentsForMonth([base],[payment],'2027-01')[0].paid,false);
 assert.equal(F.arrearsForMonth([{...base,startMonth:'2027-01'}],[],'2027-01').length,0);
 assert.equal(F.arrearsForMonth([{...base,legacySettled:{'2026-12':true}}],[],'2027-01').length,0);
 assert.equal(F.arrearsForMonth([base],[{...payment,deleted:true}],'2027-01').length,1);
});
test('ledger uses actual transaction date, not bill reference month',()=>{
 const txs=[payment,{kind:'income',date:'2026-12-28',status:'received',amountSen:120000},{kind:'expense',date:'2026-12-27',amountSen:5000},{kind:'expense',date:'2027-01-28',amountSen:8000}];
 const m=F.monthTotals(txs,'2027-01','2027-01-28',28);
 assert.equal(m.incomeSen,120000);assert.equal(m.grossExpenseSen,10000);
 assert.equal(F.monthTotals(txs,'2026-12','2027-01-28',28).grossExpenseSen,5000);
 assert.equal(F.weeklyFlow(txs,'2027-01','2027-01-28',28)[0].expenseSen,10000);
});
test('cycle budget preserves original balances and savings, subtracts old bill only once',()=>{
 const plan={month:'2027-01',cutoff:'2026-12-28T00:00:00Z'},balances={bank:100000,ryt:10000,maybank_savings:50000};
 const a=A.bankAllocation({plan,balances,bills:[base],previousBills:F.arrearsForMonth([base],[],'2027-01'),today:'2026-12-29',cycleDay:28,simple:true,automatic:true,profile:effectiveStudentProfile(null)});
 assert.equal(a.ym,'2027-01');assert.equal(a.days,30);assert.equal(a.previousDue,10000);assert.equal(a.commitments,20000);assert.equal(a.protectedSavings,50000);assert.equal(a.available,110000);
 assert.equal(a.dailyPool,110000-20000-a.targets.transport);
 const b=A.bankAllocation({plan,balances,bills:[],today:'2027-01-28',cycleDay:28,simple:true,automatic:true,profile:effectiveStudentProfile(null)});
 assert.equal(b.ym,'2027-02');assert.equal(b.days,31);assert.equal(b.protectedSavings,50000);
});
test('score has clear risk thresholds and is independent of protected savings',()=>{
 const s=(available,days=10)=>financialScore({available,bills:10000,fuel:1000,reserve:0,days});
 assert.deepEqual([s(0).level,s(11000).level,s(12000).level,s(23000).level,s(26000).level],['danger','danger','risk','caution','safe']);
 assert.equal(s(26000).score,100);assert.equal(s(0).score,0);assert.equal(s(0).usedPct,null);
});
test('payment identity is deterministic per installment and safe for storage',()=>{
 const id='a'.repeat(64);
 assert.equal(F.billLedgerId(id,'2027-01'),F.billLedgerId(id,'2027-01'));
 assert.notEqual(F.billLedgerId(id,'2027-01'),F.billLedgerId(id,'2027-02'));
 assert.match(F.billLedgerId(id,'2027-01'),F.SAFE_ID);
});
