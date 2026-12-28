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
