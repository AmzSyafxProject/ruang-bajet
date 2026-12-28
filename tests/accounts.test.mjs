import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/accounts.js';
import * as F from '../js/finance.js';
const plan={cutoff:'2026-12-28T00:00:00Z',month:'2027-01',allowanceSen:150000,opening:{bank:100000,maybank_savings:0,ryt:0}};
const tx=(fields)=>({id:'test',kind:'expense',amountSen:10000,date:'2026-12-28',method:'bank',createdAt:'2026-12-28T01:00:00Z',...fields});
test('account baseline excludes history and preserves cent totals across transfers',()=>{
  const old=tx({kind:'income',amountSen:500000,createdAt:'2026-12-27T00:00:00Z'});
  const move=tx({kind:'transfer',to:'ryt',amountSen:35000});
  const exp=tx({method:'ryt',amountSen:1500});
  const future=tx({kind:'income',amountSen:80000,status:'expected'});
  const data=[old,move,exp,future];
  assert.equal(A.activeLedger(data,plan).length,3);
  const b=A.accountBalances(data,plan,'2026-12-28');
  assert.equal(b.bank,65000);assert.equal(b.ryt,33500);assert.equal(b.maybank_savings,0);
  assert.equal(Object.values(b).reduce((a,n)=>a+n,0),98500);
  assert.equal(F.cashBalance(A.activeLedger(data,plan),A.openingTotal(plan),'2026-12-28'),98500);
});
test('January allowance horizon and bills protected before savings',()=>{
  const b=A.accountBalances([],plan,'2026-12-28');
  const p=A.bankAllocation({plan,balances:b,bills:[{amountSen:40000,paid:false,estimated:true},{amountSen:3000,paid:true}],previousBills:[{amountSen:5000,paid:false}],today:'2026-12-28'});
  assert.equal(p.ym,'2027-01');assert.equal(p.days,31);assert.equal(p.commitments,45000);assert.equal(p.previousDue,5000);assert.equal(p.savings,0);assert.ok(p.shortfall>0);assert.equal(p.estimated,true);
  assert.equal(Object.values(p.allocation).reduce((a,n)=>a+n,0),100000);
});
test('savings only after all essential targets, with unassigned buffer retained',()=>{
  const p=A.bankAllocation({plan,balances:{bank:200000,maybank_savings:0,ryt:0},bills:[],today:'2027-01-28',savingTargetSen:0});
  assert.equal(p.days,4);assert.equal(p.food,11200);assert.equal(p.shortfall,0);assert.ok(p.savings>0);assert.ok(p.buffer>0);
  assert.equal(Object.values(p.allocation).reduce((a,n)=>a+n,0),200000);
});
test('invalid opening and allowance values rejected',()=>{
  assert.ok(A.normalizeBankPlan(plan));assert.equal(A.normalizeBankPlan({...plan,opening:{...plan.opening,ryt:-1}}),null);
  assert.equal(A.normalizeBankPlan({...plan,month:'2027-00'}),null);
  assert.equal(A.normalizeBankPlan({...plan,allowanceSen:NaN}),null);
});
test('record transfers to named bank accounts',()=>{
  const a=F.normalizeTx({...tx({kind:'transfer',to:'maybank_savings'}),updatedAt:plan.cutoff});
  assert.equal(a.to,'maybank_savings');
  assert.equal(F.normalizeTx({...tx({kind:'expense',method:'ryt'}),updatedAt:plan.cutoff}).method,'ryt');
});
test('existing savings are excluded and additional savings are zero when essentials cannot be covered',()=>{
  const balances={bank:100000,maybank_savings:60000,ryt:0}, orig={...balances};
  const p=A.bankAllocation({plan,balances,bills:[{amountSen:45000,paid:false}],today:'2026-12-28'});
  assert.equal(p.total,160000);assert.equal(p.available,100000);assert.equal(p.protectedSavings,60000);
  assert.equal(p.savings,0);assert.equal(p.allocation.maybank_savings,60000);
  assert.ok(p.foodTopUp<=55000);assert.ok(p.shortfall>0);assert.deepEqual(balances,orig);
  assert.equal(Object.values(p.allocation).reduce((a,n)=>a+n,0),p.total);
});
test('already transferred food funds and savings are not silently reassigned to bills',()=>{
  const balances={bank:4000,maybank_savings:75000,ryt:85000};
  const p=A.bankAllocation({plan,balances,bills:[{amountSen:45000,paid:false}],today:'2026-12-28'});
  assert.equal(p.billGap,41000);assert.equal(p.foodTopUp,0);assert.equal(p.savings,0);
  assert.deepEqual(p.allocation,balances);assert.equal(p.available,89000);
});
test('additional savings comes only from surplus in main account, never existing savings or Ryt',()=>{
  const balances={bank:100000,maybank_savings:90000,ryt:60000};
  const p=A.bankAllocation({plan,balances,bills:[],today:'2027-01-28',savingTargetSen:25000});
  assert.equal(p.savings,25000);assert.equal(p.allocation.maybank_savings,115000);
  assert.equal(p.allocation.ryt,60000);assert.equal(p.allocation.bank,75000);
});
test('priority order is independent of saved code and bank balances',()=>{
  assert.deepEqual(A.BANK_PRIORITY,['bank','ryt','maybank_savings']);
  const p=A.parseBalanceCode('RB1:2027-01:150000:100000:60000:25000');
  assert.deepEqual(p.opening,{bank:100000,maybank_savings:60000,ryt:25000});
});
test('main bill and transport reserve is kept before transferring food money',()=>{
  const balances={bank:70000,maybank_savings:50000,ryt:0};
  const p=A.bankAllocation({plan,balances,bills:[{paid:false,amountSen:45000}],today:'2026-12-28'});
  assert.equal(p.mainRequired,60500);assert.equal(p.mainGap,0);
  assert.equal(p.foodTopUp,9500);assert.equal(p.allocation.bank,60500);
  assert.equal(p.allocation.maybank_savings,50000);assert.equal(p.savings,0);
});
test('if main is short of transport, Ryt remains earmarked and suggested additions are zero',()=>{
  const p=A.bankAllocation({plan,balances:{bank:50000,maybank_savings:50000,ryt:40000},bills:[{paid:false,amountSen:45000}],today:'2026-12-28'});
  assert.equal(p.billGap,0);assert.equal(p.mainGap,10500);assert.equal(p.foodTopUp,0);
  assert.equal(p.food,40000);assert.equal(p.savings,0);assert.equal(p.protectedSavings,50000);
});

test('auto plan uses affordability, reserves bills and fuel, and never spends old savings',async()=>{
 const {effectiveStudentProfile}=await import('../js/student.js');
 const profile=effectiveStudentProfile({mode:'student'});
 const balances={bank:65000,ryt:10000,maybank_savings:60000},before={...balances};
 const p=A.bankAllocation({plan,balances,bills:[{amountSen:45000,paid:false}],profile,automatic:true,today:'2026-12-28'});
 assert.equal(p.days,31);assert.equal(p.targets.food,46500);
 assert.equal(p.billReserve,45000);assert.equal(p.transport,9300);
 assert.equal(p.savings,0);assert.ok(p.foodPerDay<1500);assert.ok(p.essential>0);
 assert.equal(p.billReserve+p.transport+p.food+p.essential+p.buffer+p.savings,75000);
 assert.ok(p.shortfall>0);assert.equal(p.allocation.maybank_savings,60000);assert.deepEqual(balances,before);
 const richer=A.bankAllocation({plan,balances:{bank:150000,ryt:5000,maybank_savings:60000},bills:[{amountSen:45000,paid:false}],profile,automatic:true,today:'2026-12-28'});
 assert.equal(richer.foodPerDay,1500);assert.equal(richer.shortfall,0);assert.ok(richer.savings>0);assert.ok(richer.buffer>0);
});
test('auto plan does not allocate more than combined funds, even with a negative recorded account',async()=>{
 const {effectiveStudentProfile}=await import('../js/student.js');
 for(const b of [-20000,-1,0,25000,100000])for(const ryt of [-10000,0,15000,70000]){
  const p=A.bankAllocation({plan,balances:{bank:b,ryt,maybank_savings:30000},bills:[{paid:false,amountSen:10000}],profile:effectiveStudentProfile(null),automatic:true,today:'2026-12-28'});
  assert.ok(p.billReserve+p.transport+p.food+p.essential+p.buffer+p.savings+p.reserve<=Math.max(0,b+ryt));
  assert.ok(p.allocation.maybank_savings>=30000);
  assert.ok(p.shortfall===0||p.savings===0);
 }
});
test('suggest only Ryt excess above meal target to cover remaining mandatory costs, never auto transfer',async()=>{
 const {effectiveStudentProfile}=await import('../js/student.js');
 const p=A.bankAllocation({plan,balances:{bank:50000,ryt:60000,maybank_savings:70000},bills:[{amountSen:45000,paid:false}],profile:effectiveStudentProfile(null),automatic:true,today:'2026-12-28'});
 assert.equal(p.rebalanceToMain,10500);
 assert.equal(p.allocation.bank,50000);assert.equal(p.allocation.ryt,60000);assert.equal(p.allocation.maybank_savings,70000);
 assert.ok(p.shortfall>0);
});

test('simple budget divides only leftover after bills and fuel, no fixed food target or savings',async()=>{
 const {effectiveStudentProfile}=await import('../js/student.js');
 const profile=effectiveStudentProfile({mode:'student',lunchSen:99999});
 const balances={bank:80000,ryt:25000,maybank_savings:60000};
 const p=A.bankAllocation({plan,balances,bills:[{amountSen:40000,paid:false}],profile,simple:true,automatic:true,today:'2026-12-28',savingTargetSen:10000});
 assert.equal(p.days,31);assert.equal(p.available,105000);assert.equal(p.afterBills,65000);
 assert.equal(p.targets.transport,9300);assert.equal(p.dailyPool,55700);
 assert.equal(p.dailyCap,1796);assert.equal(p.dailyCap*p.days+p.buffer,p.dailyPool);
 assert.equal(p.savings,0);assert.equal(p.allocation.maybank_savings,60000);
 assert.equal(p.foodTopUp,30700);assert.equal(p.allocation.ryt,55700);
 assert.equal(p.shortfall,0);
 const {projectHealth}=await import('../js/health.js');const h=projectHealth(p);
 assert.equal(h.spending,49300);assert.equal(h.remaining,55700);assert.equal(h.food,0);
});
test('simple budget avoids phantom cash, handles negative balances and optional return',async()=>{
 const {effectiveStudentProfile}=await import('../js/student.js'); const profile=effectiveStudentProfile(null);
 const p=A.bankAllocation({plan,balances:{bank:30000,ryt:60000,maybank_savings:33333},bills:[{paid:false,amountSen:40000}],profile,simple:true,automatic:true,today:'2026-12-28',extraSen:4000});
 assert.equal(p.afterBills,50000);assert.equal(p.dailyPool,36700);
 assert.equal(p.rebalanceToMain,23300);assert.equal(p.allocation.ryt,36700);assert.equal(p.allocation.maybank_savings,33333);assert.equal(p.savings,0);
 const short=A.bankAllocation({plan,balances:{bank:20000,ryt:0,maybank_savings:33333},bills:[{paid:false,amountSen:40000}],profile,simple:true,automatic:true,today:'2026-12-28'});
 assert.equal(short.dailyPool,0);assert.equal(short.dailyCap,0);assert.equal(short.shortfall,29300);assert.equal(short.allocation.maybank_savings,33333);
 const neg=A.bankAllocation({plan,balances:{bank:10000,ryt:-20000,maybank_savings:33333},bills:[],profile,simple:true,automatic:true,today:'2026-12-28'});
 assert.equal(neg.dailyPool,0);assert.equal(neg.shortfall,19300);assert.equal(neg.foodTopUp,0);assert.equal(neg.rebalanceToMain,0);
});
test('simple travel payments consume the estimate already reserved, not twice',async()=>{
 const {effectiveStudentProfile}=await import('../js/student.js');
 const profile=effectiveStudentProfile(null);
 const p0=A.bankAllocation({plan,balances:{bank:100000,ryt:0,maybank_savings:10000},bills:[],profile,simple:true,automatic:true,today:'2027-01-01'});
 const p1=A.bankAllocation({plan,balances:{bank:95000,ryt:0,maybank_savings:10000},bills:[],profile,simple:true,automatic:true,today:'2027-01-01',travelSpentSen:5000});
 assert.equal(p0.targets.transport,9300);assert.equal(p1.targets.transport,4300);
 assert.equal(p0.dailyPool,p1.dailyPool);
});
