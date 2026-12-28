import test from 'node:test';
import assert from 'node:assert/strict';
import {projectHealth} from '../js/health.js';
test('Financial Health uses actual cash without savings and full future cost targets',()=>{
 const v={available:120000,protectedSavings:90000,commitments:40000,targets:{food:60000,transport:10000,essential:5000},days:20,estimated:true};
 const h=projectHealth(v);
 assert.equal(h.spending,115000);assert.equal(h.remaining,5000);assert.equal(h.protectedSavings,90000);assert.equal(h.points[0],80000);assert.equal(h.points.at(-1),5000);assert.equal(h.outPct,115000/120000*100);assert.equal(v.available,120000);
});
test('shortfalls are shown instead of drawing on savings; zero balance does not invent percentages',()=>{
 const p={available:60000,protectedSavings:250000,commitments:45000,targets:{food:30000,transport:10000,essential:5000},days:30};
 assert.equal(projectHealth(p).remaining,-30000);assert.equal(projectHealth(p).outPct,150);assert.equal(projectHealth({...p,available:0}).outPct,null);assert.equal(projectHealth(null),null);
});

test('financial urgency separates forecast shortage, fully used, low and covered',async()=>{
 const {healthSeverity}=await import('../js/health.js');
 for(const [h,expected] of [
  [{available:100,remaining:-1,remainingPct:-1},'short'],
  [{available:100,remaining:0,remainingPct:0},'empty'],
  [{available:100,remaining:19,remainingPct:19},'tight'],
  [{available:100,remaining:20,remainingPct:20},'positive'],
  [{available:0,remaining:0,remainingPct:null},'none'],
  [{available:0,remaining:-100,remainingPct:null},'short']])assert.equal(healthSeverity(h),expected);
});
test('actual budget warning prefers over-limit overall and does not invent a limit',async()=>{
 const {actualBudgetAlert}=await import('../js/health.js');
 const row=(key,state,pct,limitSen=100)=>({key,state,pct,limitSen});
 assert.equal(actualBudgetAlert({overall:row('*','none',0,0),cats:[]}),null);
 assert.equal(actualBudgetAlert({overall:row('*','over',1.1),cats:[row('food','over',2)]}).key,'*');
 assert.equal(actualBudgetAlert({overall:row('*','warn',.9),cats:[row('food','over',2)]}).key,'food');
 assert.equal(actualBudgetAlert({overall:row('*','ok',.7),cats:[row('food','warn',.9)]}).key,'food');
});
