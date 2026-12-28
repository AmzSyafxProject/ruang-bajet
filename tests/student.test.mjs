import test from 'node:test';
import assert from 'node:assert/strict';
import {studentPlan,normalizeStudentProfile,distribute,DEFAULT_STUDENT_PROFILE} from '../js/student.js';

test('student target uses editable student context and actual daily cap',()=>{
 const p=studentPlan(null,5000,7);
 assert.equal(p.profile.mode,'student');assert.equal(p.profile.area,'Pasir Gudang, Johor');
 assert.deepEqual(p.mealTargets,[500,1500,800]);assert.equal(p.targetSen,3600);
 assert.deepEqual(p.allocation,{food:2800,transport:500,essential:300,surplus:1400});
 assert.equal(p.periodTargetSen,25200);assert.equal(p.gapSen,0);
});
test('shortfall preserves food and transport first and never overspends',()=>{
 const p=studentPlan(null,1000,7);assert.equal(p.gapSen,2600);
 assert.equal(p.allocation.essential,0);assert.equal(p.allocation.surplus,0);
 assert.equal(p.allocation.food+p.allocation.transport,1000);
 assert.equal(p.mealAllocation.reduce((a,b)=>a+b,0),p.allocation.food);
 assert.deepEqual(studentPlan(null,0,7).allocation,{food:0,transport:0,essential:0,surplus:0});
});
test('no cash data or payday means no fabricated allocation',()=>{
 const p=studentPlan(null,null,null);
 assert.equal(p.allocation,null);assert.equal(p.surplusSen,null);assert.equal(p.gapSen,null);
 assert.equal(p.targetSen,3600);
});
test('profile validates unknown data and accepts intentional zero',()=>{
 const p=normalizeStudentProfile({mode:'working',area:' Other city ',transportSen:0,lunchSen:-1,breakfastSen:777});
 assert.equal(p.mode,'working');assert.equal(p.area,'Other city');assert.equal(p.transportSen,0);
 assert.equal(p.lunchSen,DEFAULT_STUDENT_PROFILE.lunchSen);assert.equal(p.breakfastSen,777);
});
test('integer distribution totals and caps across all small combinations',()=>{
 for(let a=0;a<10;a++)for(let b=0;b<10;b++)for(let n=0;n<20;n++){const r=distribute([a,b],n);assert.equal(r[0]+r[1],Math.min(a+b,n));assert(r[0]<=a&&r[1]<=b&&r.every(Number.isSafeInteger));}
});

test('automatic student budget ignores old manual meal amounts and uses affordable independent assumptions',async()=>{
 const {effectiveStudentProfile,affordableMeals}=await import('../js/student.js');
 const old={mode:'student',breakfastSen:9999,lunchSen:8888,dinnerSen:7777,transportSen:9999,essentialSen:9999};
 const p=effectiveStudentProfile(old);
 assert.deepEqual([p.breakfastSen,p.lunchSen,p.dinnerSen,p.transportSen,p.essentialSen],[400,600,500,300,200]);
 assert.equal(p.budgetMode,'auto');assert.equal(p.transportSource,'estimate');
 assert.equal(old.lunchSen,8888);
 assert.deepEqual(affordableMeals(p,1000),[267,400,333]);
 assert.deepEqual(affordableMeals(p,0),[0,0,0]);
 const route=effectiveStudentProfile(old,{distance:10,days:20,efficiency:10,fuelPriceSen:200,roundTrip:true},31);
 assert.equal(route.transportSen,259);assert.equal(route.transportSource,'route');
 const manual=effectiveStudentProfile({...old,budgetMode:'manual'});
 assert.equal(manual.lunchSen,8888);assert.equal(manual.transportSen,9999);
});
