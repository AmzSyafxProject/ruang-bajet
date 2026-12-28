import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/capture.js';
const id='a'.repeat(64);
const fixture={id,account:'bank',source:'wallet',currency:'MYR',amount_sen:1200,occurred_at:'2027-01-01T18:00:00Z',merchant:'Cafe'};
test('Smart Sync normalizes MYT date, currency and fixed record ID',()=>{
 const x=C.normalizeCapture(fixture);assert.equal(x.date,'2027-01-02');assert.equal(x.amountSen,1200);
 assert.equal(C.captureId(id).length,64);assert.equal(C.captureId('bad'),null);
 for(const bad of [{...fixture,amount_sen:0},{...fixture,amount_sen:1.5},{...fixture,account:'unknown'},{...fixture,currency:'USD'},{...fixture,occurred_at:'nope'}])assert.equal(C.normalizeCapture(bad),null);
});
test('baseline, deterministic duplicate and similar transaction flags',()=>{
 const x=C.normalizeCapture(fixture),ledger=[{id:C.captureId(id),deleted:true},{id:'other',kind:'expense',method:'bank',amountSen:1200,date:x.date}];
 assert.equal(C.alreadyCaptured(ledger,id),true);assert.equal(C.possibleDuplicate(ledger,x),true);assert.equal(C.beforeBalance(x,{cutoff:'2027-01-02T00:00:00Z'}),true);
});
test('local receipt scanner does not invent amounts or silently choose among multiple totals',()=>{
 assert.deepEqual(C.receiptAmounts('Successful payment RM 12.50'),[1250]);
 assert.deepEqual(C.receiptAmounts('RM1,234.56  MYR 12.50'),[123456,1250]);
 assert.deepEqual(C.receiptAmounts('RM1,23 RM12.345 RM12.50'),[1250]);
 assert.deepEqual(C.receiptAmounts('No amount'),[]);
});
