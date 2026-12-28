'use strict';
const $=id=>document.getElementById(id),fmt=new Intl.NumberFormat('en-MY',{style:'currency',currency:'MYR',minimumFractionDigits:2});
const money=n=>fmt.format(n/100),percent=n=>n===null?'—':(Math.round(n*10)/10).toFixed(1)+'%';
const defaults={main:780,ryt:500,savings:420,bills:380,food:22,fuel:100,other:70,days:25};
const fields=Object.keys(defaults),colors=['#f1c16a','#a591ff','#6ea9f5','#e79cbd','#55dfb3'];
const pct=(n,d)=>d>0?n/d*100:null;
function numbers(){return Object.fromEntries(fields.map(k=>{const el=$('in-'+k),v=Number(el.value),max=Number(el.max),min=Number(el.min);return [k,k==='days'?Math.round(Math.max(min,Math.min(max,Number.isFinite(v)?v:min))):Math.round(Math.max(min,Math.min(max,Number.isFinite(v)?v:0))*100)];}));}
const set=(id,value)=>{$(id).textContent=value};
function calculate(d){const available=d.main+d.ryt,total=available+d.savings,food=d.food*d.days,out=d.bills+food+d.fuel+d.other,left=available-out;return {...d,available,total,foodTotal:food,out,left,used:pct(out,available),remaining:pct(left,available),mainGap:Math.max(0,d.bills+d.fuel-d.main),foodGap:Math.max(0,food-d.ryt)}}
function chart(v){
 const W=600,H=270,x0=64,x1=579,y0=15,y1=224;
 const first=Math.max(1,Math.round(v.days*.23)),second=Math.max(first,Math.round(v.days*.60)),firstBill=Math.round(v.bills*.55);
 const points=Array.from({length:v.days+1},(_,i)=>v.available-Math.round((v.foodTotal+v.fuel+v.other)*i/v.days)-(i>=first?firstBill:0)-(i>=second?v.bills-firstBill:0));
 const min=Math.min(0,...points),max=Math.max(10000,...points),span=max-min;
 const x=i=>x0+(x1-x0)*i/v.days,y=n=>y0+(y1-y0)*(max-n)/span;
 const svg=(tag,attrs,body='')=>'<'+tag+' '+Object.entries(attrs).map(([k,val])=>k+'="'+val+'"').join(' ')+'>'+body+'</'+tag+'>';
 let grid='',labels='';
 for(let i=0;i<=4;i++){const value=Math.round(max-span*i/4),yy=y(value);grid+=svg('line',{x1:x0,x2:x1,y1:yy,y2:yy,class:'grid'});labels+=svg('text',{x:x0-8,y:yy+4,'text-anchor':'end'},'RM'+Math.round(value/100));}
 if(min<0)grid+=svg('line',{x1:x0,x2:x1,y1:y(0),y2:y(0),class:'zero'});
 for(const i of [...new Set([0,Math.round(v.days/4),Math.round(v.days/2),Math.round(v.days*.75),v.days])])labels+=svg('text',{x:x(i),y:250,'text-anchor':i===0?'start':i===v.days?'end':'middle'},i===0?'Hari ini':'H'+i);
 const path=points.map((n,i)=>(i===0?'M':'L')+x(i).toFixed(1)+' '+y(n).toFixed(1)).join(' ');
 $('grid-lines').innerHTML=grid;$('axis-labels').innerHTML=labels;
 $('trend-area').setAttribute('d',path+' L'+x1+' '+y1+' L'+x0+' '+y1+' Z');
 const line=$('trend-line');line.getAnimations().forEach(a=>a.cancel());line.setAttribute('d',path);line.setAttribute('stroke',v.left<0?'#ff9e99':'#55dfb3');
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches){const len=line.getTotalLength();line.style.strokeDasharray=len;line.style.strokeDashoffset=len;line.getBoundingClientRect();line.animate([{strokeDashoffset:len},{strokeDashoffset:0}],{duration:650,fill:'forwards',easing:'ease-out'});}
 else{line.style.strokeDasharray='none';line.style.strokeDashoffset='0';}
 $('trend-points').innerHTML=[0,first,second,v.days].filter((n,i,a)=>a.indexOf(n)===i).map(i=>svg('circle',{cx:x(i),cy:y(points[i]),r:i===v.days?5:3.5,fill:i===v.days&&v.left<0?'#ff9e99':'#55dfb3',stroke:'var(--surface)','stroke-width':2})).join('');
 $('trend').setAttribute('aria-label','Unjuran baki daripada '+money(v.available)+' kepada '+money(v.left)+' dalam '+v.days+' hari');
}
function render(){
 const v=calculate(numbers()),outPct=percent(v.used),leftPct=percent(v.remaining);
 const severity=v.left<0?'short':v.available<=0?'none':v.left===0?'empty':v.remaining<20?'tight':'positive';
 $('preview-alert').dataset.severity=severity;
 $('hero-used').dataset.severity=severity;
 $('ring-value').dataset.severity=severity;
 set('preview-alert-title',({short:'DUIT DIJANGKA TAK CUKUP',empty:'BAKI DIJANGKA HABIS',tight:'BAKI DIJANGKA SIKIT',positive:'BAJET DIJANGKA CUKUP',none:'TIADA BAKI'})[severity]);
 set('preview-alert-amount',severity==='none'?'—':money(Math.abs(v.left)));
 set('preview-alert-note',({short:'Duit tambahan diperlukan jika semua kos contoh dibayar. Kurangkan belanja pilihan.',empty:'Duit akan habis jika semua kos contoh dibayar.',tight:'Berjimat. Baki dijangka kurang daripada 20%.',positive:'Lebihan dijangka selepas semua bil dan kos contoh.',none:'Masukkan baki contoh untuk mula mengira.'})[severity]);
 set('alert-percent',outPct);
 set('period-text',v.days+' hari berbaki');set('available',money(v.available));set('hero-percent',outPct);set('hero-out',money(v.out));set('hero-left',money(v.left));set('protected-savings',money(v.savings));set('all-balance','Jumlah '+money(v.total));
 $('hero-used').style.width=(v.used===null?(v.out?100:0):Math.min(100,v.used))+'%';
 const c=2*Math.PI*77,spent=v.available?Math.min(1,v.out/v.available):0,rest=v.available?Math.max(0,1-spent):0;
 $('ring-value').style.strokeDasharray=(spent*c)+' '+c;$('ring-rest').style.strokeDasharray=(rest*c)+' '+c;$('ring-rest').style.strokeDashoffset=-(spent*c);
 const ringDisplay=v.remaining!==null&&Math.abs(v.remaining)>=1000?(v.remaining<0?'<−999%':'>999%'):leftPct;
 set('remaining-percent',ringDisplay);$('remaining-percent').title=leftPct;$('remaining-percent').setAttribute('aria-label',leftPct);
 set('ring-caption',v.available?'Baki dijangka daripada baki awal':'Tiada baki awal');
 set('health-status',v.left<0?'Tak cukup':v.available===0?'Tiada baki':v.left===0?'Baki habis':severity==='tight'?'Baki sedikit':'Baki cukup');$('health-status').classList.toggle('bad',v.left<=0);
 set('health-note',v.left<0?'Kos dirancang melebihi baki sebanyak '+money(-v.left)+'. Semak kos atau tambah dana. Simpanan kekal dilindungi.':v.available===0?'Masukkan baki contoh untuk mula mengira.':v.left===0?'Baki habis jika semua kos dirancang berlaku.':v.remaining<20?'Baki masih positif, tetapi ruang perbelanjaan tambahan terhad.':'Baki dijangka masih ada selepas semua kos yang dimasukkan.');
 set('kpi-bills',money(v.bills));set('kpi-bills-note',percent(pct(v.bills,v.available))+' daripada baki');set('kpi-food',money(v.foodTotal));set('kpi-food-note',money(v.food)+' sehari');set('kpi-left',money(v.left));set('kpi-left-note',leftPct+' daripada baki');
 set('main-balance',money(v.main));set('ryt-balance',money(v.ryt));set('savings-balance',money(v.savings));set('main-status',v.mainGap?'Kurang '+money(v.mainGap):'Cukup untuk bil dan minyak');set('ryt-status',v.foodGap?'Kurang '+money(v.foodGap)+' ikut sasaran':'Cukup ikut sasaran makan');
 set('chart-end','Akhir: '+money(v.left));chart(v);
 const rows=[['Komitmen',v.bills],['Makan & minum',v.foodTotal],['Minyak / pengangkutan',v.fuel],['Keperluan lain',v.other]];
 const denominator=Math.max(v.available,v.out,1);
 $('spend-list').innerHTML=rows.map(([name,val],i)=>'<div class="spend-row"><span><i class="dot" style="background:'+colors[i]+'"></i>'+name+'</span><b>'+money(val)+'<small>'+percent(pct(val,v.available))+'</small></b></div>').join('');
 $('spend-bar').innerHTML=[...rows,['Baki',Math.max(0,v.left)]].map(([,val],i)=>'<i style="background:'+colors[i]+';width:'+(val/denominator*100)+'%"></i>').join('');
 set('break-total',money(v.out));
 const insights=[
 [v.mainGap?'!':'✓','Utamakan bil dan minyak',v.mainGap?'Maybank utama kurang '+money(v.mainGap)+'. Semak baki sebelum pindahan.':'Maybank utama cukup untuk kos wajib '+money(v.bills+v.fuel)+'.',!!v.mainGap],
 [v.foodGap?'!':'✓','Rancang makan harian','Sasaran '+money(v.food)+' sehari · '+money(v.foodTotal)+' sepanjang tempoh. '+(v.foodGap?'Ryt masih kurang '+money(v.foodGap)+'.':'Baki Ryt menampung sasaran.'),!!v.foodGap],
 [v.left>0?'✓':'!','Simpanan dilindungi',v.left>0?'Baki akhir dianggarkan '+money(v.left)+'. Tambahan simpanan hanya selepas keperluan.':'Jangan tambah simpanan daripada kos wajib. Semak semula bajet yang belum cukup.',v.left<=0]
 ];
 $('insight-list').innerHTML=insights.map(([ic,title,body,warn])=>'<div class="insight-line '+(warn?'attention':'')+'"><i aria-hidden="true">'+ic+'</i><div><b>'+title+'</b><p>'+body+'</p></div></div>').join('');
}
function scenario(name){const values={...defaults};if(name==='save'){values.food=20;values.other=40;}if(name==='extra'){values.other=280;values.fuel=130;}for(const k of fields)$('in-'+k).value=values[k];document.querySelectorAll('[data-scenario]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scenario===name)));render();}
for(const k of fields){const e=$('in-'+k);e.addEventListener('input',()=>{document.querySelectorAll('[data-scenario]').forEach(b=>b.setAttribute('aria-pressed','false'));render();});e.addEventListener('change',()=>{const n=numbers()[k];e.value=k==='days'?n:n/100;render();});}
document.querySelectorAll('[data-scenario]').forEach(b=>b.addEventListener('click',()=>scenario(b.dataset.scenario)));
$('reset').addEventListener('click',()=>scenario('base'));$('edit-top').addEventListener('click',()=>$('simulation').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}));
$('theme').addEventListener('click',()=>{document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark';$('theme').setAttribute('aria-label',document.documentElement.dataset.theme==='dark'?'Tukar ke tema cerah':'Tukar ke tema gelap');});
render();
