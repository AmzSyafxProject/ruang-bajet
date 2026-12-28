// Read-only projection from the existing bank allocation. No balance or setting is written.
// Costs are full targets rather than the funded portion, so shortages remain visible.
export function projectHealth(plan){
 if(!plan||!Number.isSafeInteger(plan.available)||!Number.isInteger(plan.days)||plan.days<1)return null;
 const clean=n=>Number.isSafeInteger(n)&&n>=0?n:0;
 const costs=[clean(plan.commitments),clean(plan.targets?.food),clean(plan.targets?.transport),clean(plan.targets?.essential)];
 const [bills,food,transport,essential]=costs,spending=costs.reduce((a,b)=>a+b,0);
 const available=plan.available,remaining=available-spending;
 const outPct=available>0?spending/available*100:null,remainingPct=available>0?remaining/available*100:null;
 // Illustration only: pay the outstanding commitments now, then distribute remaining living targets evenly.
 // This is not a claim about specific bank transaction dates.
 const points=Array.from({length:plan.days+1},(_,i)=>available-bills-Math.round((food+transport+essential)*i/plan.days));
 return {available,spending,remaining,outPct,remainingPct,bills,food,transport,essential,protectedSavings:clean(plan.protectedSavings),days:plan.days,estimated:!!plan.estimated,points};
}
