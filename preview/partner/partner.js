'use strict';
import {financialScore} from '../../js/health.js?v=5.0.0-rc31';
import {periodMonth} from '../../js/finance.js?v=5.0.0-rc31';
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
 const sc=financialScore(s);
 $('health-score').dataset.level=sc.level;text('score-number',sc.score);$('score-ring').style.strokeDashoffset=100-sc.score;
 text('score-status',({safe:'Selamat',caution:'Berjaga-jaga',risk:'Berisiko',danger:'Bahaya'})[sc.level]);
 text('score-note',sc.level==='danger'?'Baki tidak mencukupi atau habis selepas kos penting.':sc.level==='safe'?'Baki harian '+fmt(sc.daily)+' mencapai paras rujukan.':sc.level==='caution'?'Baki harian '+fmt(sc.daily)+'. Kurangkan belanja jika boleh.':'Baki harian hanya '+fmt(sc.daily)+'. Semak kos penting.');
 text('score-coverage',sc.usedPct===null?'—':Math.round(sc.usedPct)+'%');
 // Period label is the owner-shared budget month. Older snapshots are
 // explicitly marked as awaiting an update rather than pretending to be live.
 const date=new Date(month+'-01T00:00:00Z'),prev=new Date(date);prev.setUTCMonth(prev.getUTCMonth()-1);prev.setUTCDate(28);date.setUTCDate(27);
 const df=new Intl.DateTimeFormat('ms-MY',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kuala_Lumpur'});
 text('cycle-period',df.format(prev)+' – '+df.format(date));
 text('available',fmt(available));text('savings',fmt(savings));text('cash',fmt(available));text('bills',(estimated?'≈ ':'')+fmt(bills));text('fuel','≈ '+fmt(fuel));text('reserve',fmt(reserve));$('reserve-row').hidden=!reserve;text('pool',fmt(pool));text('days','Baki untuk '+days+' hari');text('daily',fmt(daily)+' / hari');
 $('warning').hidden=!(short||pool===0);$('warning').dataset.state=short?'short':pool===0?'zero':'ok';text('warning-title',short?'BAJET TIDAK MENCUKUPI':pool===0?'TIADA BAKI BELANJA':'BAKI BELANJA TERSEDIA');text('warning-amount',fmt(short||pool));text('warning-note',short?'Semak bil, minyak dan perbelanjaan. Simpanan tidak dikira sebagai duit belanja.':pool===0?'Baki sudah diperuntukkan untuk kos penting.':'Bahagikan baki mengikut hari yang tinggal.');
 text('percent',pct===null?'Tiada baki boleh guna':Math.round(pct*10)/10+'% baki untuk kos penting');
 text('graph-bills',(estimated?'≈ ':'')+fmt(bills));text('graph-fuel',fmt(fuel));text('graph-pool',fmt(pool));text('graph-reserve',fmt(reserve));$('graph-reserve-group').hidden=!reserve;
 for(const [id,value] of [['bills',bills],['fuel',fuel],['reserve',reserve],['pool',pool]])$('bar-'+id).style.width=(value/denom*100)+'%';
 const parts=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Kuala_Lumpur'}).formatToParts(new Date());
 const d=Object.fromEntries(parts.map(p=>[p.type,p.value]));const outdatedCycle=periodMonth(d.year+'-'+d.month+'-'+d.day)!==month;
 const stale=Date.now()-Date.parse(at)>86400000;
 text('notice',outdatedCycle?'Kitaran ini belum dikemas kini. Menunggu pemilik membuka Ruang Bajet.':stale?'Data terakhir melebihi 24 jam. Menunggu kemas kini pemilik.':'Data pemilik · disemak setiap 20 saat');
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
