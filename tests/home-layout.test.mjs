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
test('home account wallet is view-only and offers three selectable cards',()=>{
 for(const id of ['home-wallet','wallet-track','wallet-card-bank','wallet-card-ryt','wallet-card-maybank_savings','wallet-dots','wallet-prev','wallet-next','wallet-activity-all','wallet-activity-selected'])assert.ok(views.utama.includes('id="'+id+'"'),id);
 assert.equal((views.utama.match(/data-wallet-dot="[0-2]"/g)||[]).length,3);
 const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
 const wallet=source.slice(source.indexOf('function walletAlign('),source.indexOf('function renderHomeCompact('));
 for(const write of ['store.addTx','store.resetBankBalances','store.setSetting','store.updateTx'])assert.ok(!wallet.includes(write),write+' not in wallet view');
});
test('settings groups preserve actual controls and keep destructive actions nested',()=>{
 const s=views.tetapan;
 for(const id of ['profile-edit','display-name','theme-seg','lang-seg','settings-cycle-month','settings-cloud-current','acct-form','sync-btn','smart-settings','smart-pair','smart-device-list','settings-partner','partner-create','partner-copy','partner-revoke','storage-panel','set-export','set-import','set-snapshot','snapshot-list','clear-cache','reset-btn','app-version'])assert.ok(s.includes('id="'+id+'"'),id);
 assert.equal((s.match(/class="settings-group"/g)||[]).length,4);
 assert.match(s,/<details class="settings-advanced">[\s\S]*id="reset-btn"[\s\S]*<\/details>/);
 assert.ok(!s.includes('id="preview-fig"'),'never display a misleading sample balance in settings');
});
test('mobile shell places Home at center and supports reversible zoom lock',()=>{
 const nav=html.slice(html.indexOf('<nav class="app-nav"'),html.indexOf('</nav>',html.indexOf('<nav class="app-nav"')));
 assert.deepEqual([...nav.matchAll(/<a href="#[^"]+" data-tab="([^"]+)"/g)].map(m=>m[1]),['akaun','transaksi','utama','bajet','tetapan']);
 assert.match(html,/<meta name="viewport" content="[^"]*maximum-scale=1, user-scalable=no/);
 assert.ok(views.tetapan.includes('id="zoom-toggle"'));
 const script=readFileSync(new URL('../app.js',import.meta.url),'utf8');
 assert.ok(script.includes("prefSet('rb-zoom'"));
});
