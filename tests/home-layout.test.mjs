import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const categories=[...html.matchAll(/<section class="view(?: view-narrow)?" id="view-([a-z]+)"[^>]*>/g)];
const views=Object.fromEntries(categories.map((m,i)=>[m[1],html.slice(m.index,categories[i+1]?.index??html.length)]));
test('main dashboard is focused; detailed controls belong to the right categories',()=>{
 for(const id of ['home-money','home-daily','home-bills-link','home-debt-link','recent-tx-section'])assert.ok(views.utama.includes('id="'+id+'"'),id);
 for(const [id,view] of [['bank-panel','akaun'],['auto-budget','bajet'],['coach-panel','bajet'],['month-head','komitmen'],['monthly-due','komitmen'],['payday-card','rancang'],['mh-fold','laporan'],['partner-create','tetapan'],['partner-revoke','tetapan'],['smart-pair','tetapan'],['smart-settings','tetapan'],['smart-items','transaksi']]){
  assert.ok(views[view].includes('id="'+id+'"'),id+' in '+view);
  assert.ok(!views.utama.includes('id="'+id+'"'),id+' not on home');
 }
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length,'no duplicate IDs');
});
test('home activity and upcoming payment controls are present with dynamic values',()=>{
 for(const id of ['home-next-status','home-next-day','home-next-mon','home-next-amount','home-payday-link','home-debt-link','recent-tx'])assert.ok(views.utama.includes('id="'+id+'"'));
 const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
 assert.ok(!source.includes('kind.\\${x.kind}'),'translation key must interpolate transaction kind');
 assert.ok(!source.includes('\\${x.date}T00:00:00'),'date must interpolate transaction date');
});
