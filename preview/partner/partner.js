'use strict';
const api='https://ruang-bajet-smart-sync.amzsyafx.chatgpt.site/v1/partner/view';
const key=location.hash.slice(1);
const $=id=>document.getElementById(id);
const fmt=n=>new Intl.NumberFormat('ms-MY',{style:'currency',currency:'MYR'}).format(n/100);
const text=(id,value)=>{$(id).textContent=value;};
let busy=false;
function hide(message){$('content').hidden=true;text('notice',message);text('updated','');}
function render(s,at){
 const {available,bills,fuel,reserve,savings,days,month,estimated}=s;
 const allocated=bills+fuel+reserve,remaining=available-allocated,pool=Math.max(0,remaining),short=Math.max(0,-remaining);
 const daily=Math.floor(pool/days),denom=Math.max(allocated,available,1),pct=available>0?allocated/available*100:null;
 text('period',new Intl.DateTimeFormat('ms-MY',{month:'long',year:'numeric',timeZone:'Asia/Kuala_Lumpur'}).format(new Date(month+'-01T00:00:00Z')));
 text('available',fmt(available));text('savings',fmt(savings));text('cash',fmt(available));text('bills',(estimated?'≈ ':'')+fmt(bills));text('fuel','≈ '+fmt(fuel));text('reserve',fmt(reserve));$('reserve-row').hidden=!reserve;text('pool',fmt(pool));text('days','Baki untuk '+days+' hari');text('daily',fmt(daily)+' / hari');
 $('warning').dataset.state=short?'short':pool===0?'zero':'ok';text('warning-title',short?'BAJET TIDAK MENCUKUPI':pool===0?'TIADA BAKI BELANJA':'BAKI BELANJA TERSEDIA');text('warning-amount',fmt(short||pool));text('warning-note',short?'Semak bil, minyak dan perbelanjaan. Simpanan tidak dikira sebagai duit belanja.':pool===0?'Baki sudah diperuntukkan untuk kos penting.':'Bahagikan baki mengikut hari yang tinggal.');
 text('percent',pct===null?'Tiada baki boleh guna':Math.round(pct*10)/10+'% daripada baki diperuntukkan untuk bil, minyak dan dana khas.');
 for(const [id,value] of [['bills',bills],['fuel',fuel],['reserve',reserve],['pool',pool]])$('bar-'+id).style.width=(value/denom*100)+'%';
 const stale=Date.now()-Date.parse(at)>86400000;
 text('notice',stale?'Data terakhir melebihi 24 jam. Menunggu kemas kini pemilik.':'Data sebenar yang dikongsi oleh pemilik · disemak setiap 20 saat');
 text('updated','Kemas kini pemilik: '+new Date(at).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur',dateStyle:'medium',timeStyle:'short'}));
 $('content').hidden=false;
}
async function refresh(){
 if(busy)return;if(!/^[a-f0-9]{64}$/.test(key)){hide('Pautan tidak sah. Minta pautan peribadi daripada pemilik Ruang Bajet.');return;}
 busy=true;$('refresh').disabled=true;
 try{const response=await fetch(api,{headers:{Authorization:'Bearer '+key},cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)});
 if(response.status===404||response.status===401){hide('Pautan tidak sah atau perkongsian telah dihentikan.');return;}
 if(!response.ok)throw Error('Network');
 const r=await response.json();if(!r.ok||!r.snapshot||!Number.isFinite(Date.parse(r.updated_at)))throw Error('Data');render(r.snapshot,r.updated_at);
 }catch{hide('Sambungan gagal. Muat semula untuk mendapatkan data terkini.');}finally{busy=false;$('refresh').disabled=false;}
}
$('refresh').onclick=refresh;setInterval(()=>{if(document.visibilityState==='visible')refresh();},20000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh();});refresh();
