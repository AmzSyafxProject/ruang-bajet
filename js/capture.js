// Smart Sync: no bank authentication. Only after user opt-in, fetch an authenticated inbox.
export const CAPTURE_URL='https://ruang-bajet-smart-sync.amzsyafx.chatgpt.site';
export const CAPTURE_ACCOUNTS=['bank','ryt','maybank_savings'];
export const CAPTURE_SOURCES=['wallet','notification','receipt'];
export const captureId=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id)?'cap_'+id.slice(0,60):null;
export function normalizeCapture(x){
 if(!x||!captureId(x.id)||!CAPTURE_ACCOUNTS.includes(x.account)||!CAPTURE_SOURCES.includes(x.source)||x.currency!=='MYR'||!Number.isSafeInteger(x.amount_sen)||x.amount_sen<1||x.amount_sen>100000000||!Number.isFinite(Date.parse(x.occurred_at)))return null;
 const at=new Date(x.occurred_at);
 // MYT accounting date, independent of browser timezone.
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).format(at);
 return {id:x.id,account:x.account,source:x.source,amountSen:x.amount_sen,date,occurredAt:at.toISOString(),merchant:String(x.merchant||'Payment').slice(0,100)};
}
export const alreadyCaptured=(ledger,id)=>ledger.some(x=>x.id===captureId(id));
export const possibleDuplicate=(ledger,item)=>ledger.some(x=>!x.deleted&&x.kind==='expense'&&x.method===item.account&&x.amountSen===item.amountSen&&x.date===item.date);
export const beforeBalance=(item,plan)=>!!plan&&Date.parse(item.occurredAt)<=Date.parse(plan.cutoff);
export async function requestCapture(path,idToken,data,signal){
 const r=await fetch(CAPTURE_URL+'/v1/'+path,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+idToken,...(data===undefined?{}:{'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data),credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal});
 if(!r.ok)throw Error('Smart Sync '+r.status);const x=await r.json();if(!x?.ok)throw Error('Smart Sync');return x;
}
// Receipt text is examined locally, never transferred or automatically posted.
export function receiptAmounts(text){
 if(typeof text!=='string'||text.length>15000)return [];
 const matches=[...text.matchAll(/(?:MYR|RM)\s*([0-9]+(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)(?![\d.,])/gi)];
 return [...new Set(matches.map(m=>Math.round(Number(m[1].replace(/,/g,''))*100)).filter(n=>Number.isSafeInteger(n)&&n>0&&n<=100000000))];
}
