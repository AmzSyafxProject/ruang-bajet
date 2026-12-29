// Local, deterministic guidance. No network, no personal transaction notes.
// All calculations are integer sen and based only on recorded data.
import {dateStr, monthKey, periodMonth, shiftMonth, daysInMonth, categoryTotals, prioritizeBills, budgetStatus, monthTotals} from './finance.js?v=5.0.0-rc31';

export function budgetCoach({txs, bills, nextBills=[], today=dateStr(), payday, safeSen, budgets, cutPct=10, hasCashData=false,cycleDay=1}) {
  const ym=periodMonth(today,cycleDay), cat=categoryTotals(txs,ym,today,cycleDay);
  const categories=Object.entries(cat).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1]);
  const discretionary=categories.filter(([k])=>['hiburan','membeli-belah','langganan'].includes(k));
  const discretionarySen=discretionary.reduce((n,[,v])=>n+v,0);
  const cut=[10,20,30].includes(cutPct)?cutPct:10;
  const possibleSen=Math.floor(discretionarySen*cut/100);
  const outstanding=bills.filter(b=>!b.paid&&!b.deleted);
  const uncertain=outstanding.filter(b=>b.estimated).length;
  const toPay=prioritizeBills(bills,ym,today,payday?.date||'',cycleDay);
  const status=budgetStatus(budgets,cat,monthTotals(txs,ym,today,cycleDay).expenseSen);
  const over=[status.overall,...status.cats].filter(r=>r.state==='over');
  const beforeNext=payday?.date&&periodMonth(payday.date,cycleDay)===shiftMonth(ym,1)
    ? prioritizeBills(nextBills,periodMonth(payday.date,cycleDay),today,payday.date,cycleDay).rows.filter(b=>!b.date||b.date<=payday.date):[];
  const nextDueSen=beforeNext.reduce((n,b)=>n+b.amountSen,0);
  const nextEstimated=beforeNext.some(b=>b.estimated);
  // Include today; exclude payday itself, when salary is not assumed received.
  const days=Number.isInteger(payday?.days)&&payday.days>0&&payday.days<=daysInMonth(ym)+daysInMonth(shiftMonth(ym,1))&&periodMonth(payday.date,cycleDay)<=shiftMonth(ym,1)?payday.days:null;
  const availableSen=safeSen-nextDueSen;
  const dailySen=hasCashData&&days!==null?Math.max(0,Math.floor(availableSen/days)):null;
  return {dailySen,days,availableSen,nextDueSen,estimates:uncertain>0||nextEstimated,uncertain,urgentSen:toPay.overdueSen,outstandingCount:outstanding.length,top:categories[0]||null,discretionarySen,possibleSen,cut,over:over.length,hasCashData,hasSpending:categories.length>0};
}

// Optional native on-device LLM. Supported browsers alone expose LanguageModel.
// Only aggregate values and prepared tips are supplied, never names, accounts or notes.
export async function localAiSummary(model, facts, lang, options={}) {
  const langCode=lang==='ms'?'ms':'en';
  const config={expectedInputs:[{type:'text',languages:['en']}],expectedOutputs:[{type:'text',languages:[langCode]}]};
  if (!model || await model.availability(config)==='unavailable') throw new Error('unavailable');
  let session;
  try{
    session=await model.create(config);
    const prompt='Write a concise, professional financial summary (max 3 sentences). Avoid slogans, emojis, filler and semicolons in '+(lang==='ms'?'Malay':'English')+'. Restate only the supplied verified budgeting observations. Do not invent numbers, give investment advice, or tell the person to skip meals or essential bills. If daily essential shortfall is positive, state that the allocation is insufficient rather than recommending reduced food as sufficient. Estimates are not guaranteed. Output plain text only. Observations: '+JSON.stringify(facts);
    return String(await session.prompt(prompt,options)).trim().replace(/;/g,'.').slice(0,1200);
  }finally{session?.destroy();}
}
