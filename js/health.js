// Read-only projection from the existing bank allocation. No balance or setting is written.
// Costs are full targets rather than the funded portion, so shortages remain visible.
export function projectHealth(plan){
 if(!plan||!Number.isSafeInteger(plan.available)||!Number.isInteger(plan.days)||plan.days<1)return null;
 const clean=n=>Number.isSafeInteger(n)&&n>=0?n:0;
 const costs=plan.simple?[clean(plan.commitments),0,clean(plan.targets?.transport),clean(plan.extraTarget)]:[clean(plan.commitments),clean(plan.targets?.food),clean(plan.targets?.transport),clean(plan.targets?.essential)];
 const [bills,food,transport,essential]=costs,spending=costs.reduce((a,b)=>a+b,0);
 const available=plan.available,remaining=available-spending;
 const outPct=available>0?spending/available*100:null,remainingPct=available>0?remaining/available*100:null;
 // Illustration only: pay the outstanding commitments now, then distribute remaining living targets evenly.
 // This is not a claim about specific bank transaction dates.
 const points=Array.from({length:plan.days+1},(_,i)=>available-bills-Math.round((food+transport+essential)*i/plan.days));
 return {simple:!!plan.simple,available,spending,remaining,outPct,remainingPct,bills,food,transport,essential,protectedSavings:clean(plan.protectedSavings),days:plan.days,estimated:!!plan.estimated||!!plan.automatic,points};
}

// UI severity reflects projected costs, never actual spending.
export function healthSeverity(h){
 if(!h)return 'none';
 if(h.remaining<0)return 'short';
 if(h.available<=0)return 'none';
 if(h.remaining===0)return 'empty';
 if(h.remainingPct<20)return 'tight';
 return 'positive';
}
// Actual spend warning uses recorded expenses against an explicitly set limit.
export function actualBudgetAlert(status){
 if(!status)return null;
 const rows=[status.overall,...status.cats].filter(r=>r.limitSen>0);
 return rows.find(r=>r.key==='*'&&r.state==='over')||
 rows.filter(r=>r.state==='over').sort((a,b)=>b.pct-a.pct)[0]||
 rows.filter(r=>r.state==='warn').sort((a,b)=>b.pct-a.pct)[0]||null;
}

// A transparent planning indicator, not a credit rating. RM15/day is a
// reference for food and daily spending, not a compulsory allocation.
export function financialScore({available,bills,fuel,reserve,days}){
 const reference=1500,mandatory=bills+fuel+reserve;
 const remaining=available-mandatory,daily=Math.floor(Math.max(0,remaining)/Math.max(1,days));
 const score=Math.max(0,Math.min(100,Math.floor(daily/reference*100)));
 const level=remaining<=0?'danger':score>=100?'safe':score>=75?'caution':'risk';
 return {score,level,daily,reference,usedPct:available>0?mandatory/available*100:null};
}
