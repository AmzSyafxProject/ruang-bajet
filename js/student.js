// Personal spending plan. The editable targets are planning assumptions, not
// market prices or compulsory limits. No location service or external API.
export const DEFAULT_STUDENT_PROFILE = {
  mode:'student',area:'Pasir Gudang, Johor',
  breakfastSen:500,lunchSen:1500,dinnerSen:800,transportSen:500,essentialSen:300
};
const FIELD_KEYS=['breakfastSen','lunchSen','dinnerSen','transportSen','essentialSen'];
export function normalizeStudentProfile(raw){
  const p=raw&&typeof raw==='object'?raw:{};
  const out={mode:['student','working','personal'].includes(p.mode)?p.mode:DEFAULT_STUDENT_PROFILE.mode,
    budgetMode:p.budgetMode==='manual'?'manual':'auto',
    area:typeof p.area==='string'?p.area.trim().slice(0,80):DEFAULT_STUDENT_PROFILE.area};
  for(const k of FIELD_KEYS)out[k]=Number.isSafeInteger(p[k])&&p[k]>=0&&p[k]<=1e7?p[k]:DEFAULT_STUDENT_PROFILE[k];
  return out;
}
// Largest remainder allocation: distribute integer sen exactly and proportionally,
// without assigning more than the cost target of any category.
export function distribute(targets, available){
  const total=targets.reduce((n,x)=>n+x,0);
  const limit=Math.max(0,Math.min(total,available));
  if(total===0)return targets.map(()=>0);
  const exact=targets.map(x=>x*limit/total),result=exact.map(Math.floor);
  let rest=limit-result.reduce((a,b)=>a+b,0);
  const order=exact.map((x,i)=>({i,remainder:x-result[i]})).sort((a,b)=>b.remainder-a.remainder||a.i-b.i);
  for(const {i} of order){if(!rest)break;if(result[i]<targets[i]){result[i]++;rest--;}}
  return result;
}
export function studentPlan(profile,dailySen,days){
  const p=normalizeStudentProfile(profile);
  const mealTargets=[p.breakfastSen,p.lunchSen,p.dinnerSen];
  const foodTarget=mealTargets.reduce((n,x)=>n+x,0);
  const targetSen=foodTarget+p.transportSen+p.essentialSen;
  const cap=Number.isSafeInteger(dailySen)&&dailySen>=0?dailySen:null;
  const period=Number.isSafeInteger(days)&&days>0?days:null;
  if(cap===null)return {profile:p,targetSen,foodTarget,mealTargets,capSen:null,allocation:null,mealAllocation:null,gapSen:null,surplusSen:null,period,periodTargetSen:period?targetSen*period:null};
  // Food and transport are protected first. If they cannot both fit, split the
  // available funds proportionally and disclose the shortfall, not a sufficient food budget.
  const [food,transport]=distribute([foodTarget,p.transportSen],cap);
  const essential=Math.min(p.essentialSen,Math.max(0,cap-food-transport));
  const surplus=Math.max(0,cap-food-transport-essential);
  const gapSen=Math.max(0,targetSen-cap);
  return {profile:p,targetSen,foodTarget,mealTargets,capSen:cap,allocation:{food,transport,essential,surplus},mealAllocation:distribute(mealTargets,food),gapSen,surplusSen:surplus,period,periodTargetSen:period?targetSen*period:null};
}

// In auto mode use independent, frugal planning estimates, not user's old meal settings.
// These are budgeting assumptions, not quoted cafeteria prices or nutritional minimums.
// If configured, the route cost uses recorded distance, days and fuel price.
export function effectiveStudentProfile(raw,commute={},monthDays=30){
 const p=normalizeStudentProfile(raw);
 if(p.budgetMode==='manual')return {...p,transportSource:'manual'};
 const student=p.mode==='student';
 const reference=student?{breakfastSen:400,lunchSen:600,dinnerSen:500,transportSen:300,essentialSen:200}:
   {breakfastSen:500,lunchSen:800,dinnerSen:700,transportSen:500,essentialSen:300};
 const valid=Number.isFinite(commute.distance)&&commute.distance>0&&
   Number.isFinite(commute.days)&&commute.days>0&&commute.days<=31&&
   Number.isFinite(commute.efficiency)&&commute.efficiency>0&&
   Number.isFinite(commute.fuelPriceSen)&&commute.fuelPriceSen>0;
 const divisor=Number.isInteger(monthDays)&&monthDays>=28&&monthDays<=31?monthDays:30;
 const travel=valid?Math.ceil(commute.distance*(commute.roundTrip?2:1)/commute.efficiency*commute.fuelPriceSen*Math.min(commute.days,divisor)/divisor):NaN;
 const useRoute=Number.isSafeInteger(travel)&&travel>=0&&travel<=1e7;
 return {...p,...reference,transportSen:useRoute?travel:reference.transportSen,transportSource:useRoute?'route':'estimate'};
}
// Exact, affordable daily meal allocations. These are monetary caps, not a minimum diet.
export const affordableMeals=(profile,foodSen)=>distribute([profile.breakfastSen,profile.lunchSen,profile.dinnerSen],Math.max(0,foodSen));
