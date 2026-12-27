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
