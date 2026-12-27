import test from 'node:test';
import assert from 'node:assert/strict';
import {budgetCoach,localAiSummary} from '../js/coach.js';

const base={txs:[],bills:[],today:'2026-12-27',payday:{date:'2027-01-03',days:7},safeSen:14000,budgets:{},hasCashData:true};
test('coach calculates conservative daily cap with next-month bills and estimates',()=>{
  const r=budgetCoach({...base,nextBills:[{id:'a',dueDay:1,amountSen:4000,estimated:true},{id:'b',dueDay:5,amountSen:9000}]});
  assert.equal(r.nextDueSen,4000);assert.equal(r.dailySen,1428);assert.equal(r.estimates,true);
});
test('coach never recommends extra spend on negative balances or without payday / cash data',()=>{
  assert.equal(budgetCoach({...base,safeSen:-1}).dailySen,0);
  assert.equal(budgetCoach({...base,hasCashData:false}).dailySen,null);
  assert.equal(budgetCoach({...base,payday:{days:0,date:'2026-12-27'}}).dailySen,null);
});
test('coach only simulates discretionary categories; excludes essential spending and future entries',()=>{
  const txs=[{kind:'expense',date:'2026-12-08',category:'hiburan',amountSen:6000},{kind:'expense',date:'2026-12-08',category:'makanan',amountSen:30000},{kind:'expense',date:'2026-12-28',category:'hiburan',amountSen:10000}];
  const r=budgetCoach({...base,txs,cutPct:20});
  assert.equal(r.discretionarySen,6000);assert.equal(r.possibleSen,1200);assert.deepEqual(r.top,['makanan',30000]);
});
test('optional native AI uses only provided aggregate facts and releases session',async()=>{
  let disposed=false;
  const model={availability:async()=> 'available',create:async()=>({prompt:async p=>{assert.match(p,/dailyCapRm/);return 'Test summary; check records.';},destroy:()=>{disposed=true;}})};
  assert.equal(await localAiSummary(model,{dailyCapRm:10},'en'),'Test summary. check records.');assert.equal(disposed,true);
  await assert.rejects(()=>localAiSummary({availability:async()=> 'unavailable'}, {}, 'ms'));
});
