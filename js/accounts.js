// Balances are recorded, not read from a bank. The baseline excludes old cash
// movements without deleting bills, transaction history or debt plans.
import {dateStr,monthKey,daysInMonth,periodMonth,periodRange,dayDiff,isActual,cashEffect,outstandingCommitments} from './finance.js?v=5.0.0-rc27';
import {normalizeStudentProfile,distribute} from './student.js?v=5.0.0-rc27';
export const BANKS=['bank','maybank_savings','ryt']; // stable storage and RB1 code order
export const BANK_PRIORITY=['bank','ryt','maybank_savings']; // UI and planning order
const validSen=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
export function normalizeBankPlan(p){
  if(!p||typeof p!=='object'||typeof p.cutoff!=='string'||!Number.isFinite(Date.parse(p.cutoff))||!/^\d{4}-(0[1-9]|1[0-2])$/.test(p.month||'')||!validSen(p.allowanceSen))return null;
  if(!BANKS.every(k=>validSen(p.opening?.[k])))return null;
  return {cutoff:p.cutoff,month:p.month,allowanceSen:p.allowanceSen,opening:Object.fromEntries(BANKS.map(k=>[k,p.opening[k]]))};
}
export const openingTotal=p=>BANKS.reduce((sum,k)=>sum+(p?.opening?.[k]||0),0);
export const isBeforeBaseline=(x,p)=>!!p&&(!Number.isFinite(Date.parse(x.createdAt))||Date.parse(x.createdAt)<=Date.parse(p.cutoff));
export const activeLedger=(txs,p)=>p?txs.filter(x=>!isBeforeBaseline(x,p)):txs;
export function accountBalances(txs,p,today=dateStr()){
  const b={...p.opening,tunai:0,kad:0,ewallet:0};
  for(const x of activeLedger(txs,p).filter(x=>isActual(x,today))){
    if(x.kind==='transfer'){b[x.method]=(b[x.method]||0)-x.amountSen;b[x.to]=(b[x.to]||0)+x.amountSen;}
    else b[x.method]=(b[x.method]||0)+cashEffect(x);
  }
  return b;
}
// Reserve unpaid commitments and living costs first. No actual bank transfers.
export function bankAllocation({plan,balances,bills,previousBills=[],profile,today=dateStr(),extraSen=0,savingTargetSen=0,automatic=false,simple=false,travelSpentSen=0,cycleDay=1}){
  const current=periodMonth(today,cycleDay),ym=cycleDay>1?current:plan.month<current?current:plan.month;
  const range=periodRange(ym,cycleDay),start=today>range.start?today:range.start,end=range.end;
  const days=Math.max(1,Math.round((Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000)+1);
  const allBills=[...bills,...previousBills],commitments=outstandingCommitments(allBills),estimated=allBills.some(b=>b.estimated&&!b.paid&&!b.deleted);
  const total=BANKS.reduce((s,k)=>s+(balances[k]||0),0);
  const protectedSavings=Math.max(0,balances.maybank_savings||0);
  const actualMain=Math.max(0,balances.bank||0),actualRyt=Math.max(0,balances.ryt||0);
  // Do not allocate against a combined negative account balance in auto mode.
  const main=automatic?Math.max(0,actualMain+Math.min(0,balances.ryt||0)):actualMain;
  const ryt=automatic?Math.max(0,actualRyt+Math.min(0,balances.bank||0)):actualRyt;
  const available=(balances.bank||0)+(balances.ryt||0),p=normalizeStudentProfile(profile);
  const targets={food:(p.breakfastSen+p.lunchSen+p.dinnerSen)*days,transport:p.transportSen*days,essential:p.essentialSen*days};
  const extra=Number.isSafeInteger(extraSen)&&extraSen>0?extraSen:0;
  if(simple){
    // All recorded spendable cash, excluding the protected savings account.
    const afterBills=available-commitments;
    // Reserve only the remaining fuel estimate. Recorded petrol/transport spending
    // already deducted from the bank balance also uses the period's travel allocation.
    const cutoffDay=dateStr(new Date(plan.cutoff));
    const horizonStart=cutoffDay>range.start&&cutoffDay<=today&&periodMonth(cutoffDay,cycleDay)===ym?cutoffDay:range.start;
    const horizonDays=Math.max(days,Math.round((Date.parse(end+'T00:00:00Z')-Date.parse(horizonStart+'T00:00:00Z'))/86400000)+1);
    const travelSpent=Number.isSafeInteger(travelSpentSen)?Math.max(0,travelSpentSen):0;
    const fuel=Math.max(0,Math.min(targets.transport,p.transportSen*horizonDays-travelSpent));
    const afterFuel=afterBills-fuel;
    const dailyPool=Math.max(0,afterFuel-extra);
    const shortfall=Math.max(0,-(afterFuel-extra));
    const dailyCap=Math.floor(dailyPool/days);
    const billReserve=Math.min(commitments,Math.max(0,available));
    const transport=Math.min(fuel,Math.max(0,afterBills));
    const reserve=Math.min(extra,Math.max(0,afterFuel));
    const mainRequired=commitments+fuel;
    // Optional transfers align account purposes, not actual transactions.
    // Do not suggest transfers from or to an account with a negative recorded balance.
    const canSuggest=(balances.bank||0)>=0&&(balances.ryt||0)>=0;
    const mainGoal=mainRequired+extra;
    const rebalanceToMain=canSuggest?Math.min(actualRyt,Math.max(0,mainGoal-actualMain)):0;
    const foodTopUp=canSuggest?Math.max(0,actualMain-mainGoal):0;
    const allocation={bank:(balances.bank||0)+rebalanceToMain-foodTopUp,ryt:(balances.ryt||0)-rebalanceToMain+foodTopUp,maybank_savings:balances.maybank_savings||0};
    return {ym,days,total,available,protectedSavings,allocation,automatic:true,simple:true,budgetProfile:profile,
      commitments,afterBills,afterFuel,dailyPool,dailyCap,extraTarget:extra,travelSpent,
      billReserve,billGap:Math.max(0,commitments-actualMain),mainRequired,mainGap:Math.max(0,mainRequired-actualMain),
      targets:{food:dailyPool,transport:fuel,essential:0},food:dailyPool,foodPerDay:dailyCap,foodTopUp,rebalanceToMain,
      foodGap:0,transport,essential:0,reserve,savings:0,buffer:dailyPool-dailyCap*days,shortfall,estimated,
      previousDue:outstandingCommitments(previousBills)};
  }
  // Existing savings are never a funding source. Ryt remains earmarked for meals.
  // Keep the full bill and transport reserve in Main before proposing a food transfer.
  const billReserve=Math.min(main,commitments),billGap=commitments-billReserve;
  const existingFood=Math.min(ryt,targets.food);
  const transport=Math.min(targets.transport,main-billReserve);
  const afterMandatory=main-billReserve-transport;
  // With auto budgeting, share the remaining main balance between food and other
  // essentials after bills and fuel. Existing Ryt and savings remain protected.
  const [foodTopUp,essential]=automatic
    ?distribute([targets.food-existingFood,targets.essential],afterMandatory)
    :[Math.min(targets.food-existingFood,afterMandatory),
      Math.min(targets.essential,Math.max(0,afterMandatory-Math.min(targets.food-existingFood,afterMandatory)))];
  const food=existingFood+foodTopUp;
  const left=Math.max(0,main-billReserve-foodTopUp-transport-essential);
  const reserve=Math.min(extra,left),room=left-reserve;
  // Additional savings, not the target balance of the savings account.
  const savings=billGap===0&&food===targets.food&&transport===targets.transport&&essential===targets.essential&&reserve===extra
    ?Math.min(room,Number.isSafeInteger(savingTargetSen)&&savingTargetSen>0?savingTargetSen:Math.floor(room/2)):0;
  const allocation={bank:(balances.bank||0)-foodTopUp-savings,maybank_savings:(balances.maybank_savings||0)+savings,ryt:(balances.ryt||0)+foodTopUp};
  const mainRequired=commitments+targets.transport;
  const mainGap=Math.max(0,mainRequired-main);
  const foodGap=Math.max(0,targets.food-food);
  const shortfall=billGap+foodGap+targets.transport-transport+targets.essential-essential+extra-reserve;
  // Suggest returning only food money in excess of the entire period's meal target.
  // This is a separate option and does not fund any category until the transfer is recorded.
  const rebalanceToMain=automatic?Math.min(Math.max(0,actualRyt-targets.food),Math.max(0,commitments+targets.transport+targets.essential+extra-(balances.bank||0))):0;
  return {ym,days,total,available,protectedSavings,allocation,automatic,budgetProfile:profile,rebalanceToMain,commitments,billReserve,billGap,mainRequired,mainGap,foodGap,targets,food,foodTopUp,transport,essential,reserve,savings,buffer:room-savings,shortfall,estimated,foodPerDay:Math.floor(food/days),previousDue:outstandingCommitments(previousBills)};
}


// Portable setup code carries only amounts and month. It does not authenticate,
// access a bank or write any data. The user must confirm the populated form.
export function parseBalanceCode(raw) {
  if(typeof raw!=='string'||raw.length>150)return null;
  const m=raw.trim().match(/^RB1:(\d{4}-(?:0[1-9]|1[0-2])):(\d{1,13}):(\d{1,13}):(\d{1,13}):(\d{1,13})$/);
  if(!m)return null;
  const [allowanceSen,bank,maybank_savings,ryt]=m.slice(2).map(Number);
  if(![allowanceSen,bank,maybank_savings,ryt].every(validSen))return null;
  return {month:m[1],allowanceSen,opening:{bank,maybank_savings,ryt}};
}
