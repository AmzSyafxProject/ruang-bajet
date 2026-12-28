// Balances are recorded, not read from a bank. The baseline excludes old cash
// movements without deleting bills, transaction history or debt plans.
import {dateStr,monthKey,daysInMonth,isActual,cashEffect,outstandingCommitments} from './finance.js?v=5.0.0-rc19';
import {normalizeStudentProfile} from './student.js?v=5.0.0-rc19';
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
export function bankAllocation({plan,balances,bills,previousBills=[],profile,today=dateStr(),extraSen=0,savingTargetSen=0}){
  const current=monthKey(today),ym=plan.month<current?current:plan.month;
  const start=ym>current?ym+'-01':today,end=ym+'-'+String(daysInMonth(ym)).padStart(2,'0');
  const days=Math.max(1,Math.round((Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000)+1);
  const allBills=[...bills,...previousBills],commitments=outstandingCommitments(allBills),estimated=allBills.some(b=>b.estimated&&!b.paid&&!b.deleted);
  const total=BANKS.reduce((s,k)=>s+(balances[k]||0),0);
  const protectedSavings=Math.max(0,balances.maybank_savings||0);
  const main=Math.max(0,balances.bank||0),ryt=Math.max(0,balances.ryt||0);
  const available=(balances.bank||0)+(balances.ryt||0),p=normalizeStudentProfile(profile);
  const targets={food:(p.breakfastSen+p.lunchSen+p.dinnerSen)*days,transport:p.transportSen*days,essential:p.essentialSen*days};
  const extra=Number.isSafeInteger(extraSen)&&extraSen>0?extraSen:0;
  // Existing savings are never a funding source. Ryt remains earmarked for meals.
  // Keep the full bill and transport reserve in Main before proposing a food transfer.
  const billReserve=Math.min(main,commitments),billGap=commitments-billReserve;
  const existingFood=Math.min(ryt,targets.food);
  const transport=Math.min(targets.transport,main-billReserve);
  const foodTopUp=Math.min(targets.food-existingFood,main-billReserve-transport);
  const food=existingFood+foodTopUp;
  const essential=Math.min(targets.essential,Math.max(0,main-billReserve-foodTopUp-transport));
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
  return {ym,days,total,available,protectedSavings,allocation,commitments,billReserve,billGap,mainRequired,mainGap,foodGap,targets,food,foodTopUp,transport,essential,reserve,savings,buffer:room-savings,shortfall,estimated,foodPerDay:Math.floor(food/days),previousDue:outstandingCommitments(previousBills)};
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
