import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Money Pulse retains every real home control and the setup period',()=>{
 const html=read('index.html'),app=read('app.js');
 for(const id of ['home-period','home-cycle','setup-period','setup-cycle','home-cash','home-savings','home-health','home-score-title','home-score-ring','pulse-score-value','home-score-note','home-score-coverage','home-score-estimate','home-bills','home-fuel','home-pool','home-short','home-setup-btn','quick-expense','quick-transfer','wallet-track','partner-create','partner-copy','partner-revoke','sync-btn','import-file']){
  assert.equal([...html.matchAll(new RegExp('id="'+id+'"','g'))].length,1,id);
 }
 assert.ok(html.indexOf('id="home-short"')<html.indexOf('class="flow-breakdown"'),'shortfall must not be collapsed');
 assert.match(app,/\$\('setup-period'\)\.textContent=\$\('home-period'\)\.textContent/);
 assert.doesNotMatch(app,/paper-demo|sessionStorage\.setItem\('paper|Data contoh/);
 assert.doesNotMatch(html,/MONEY PULSE · DATA CONTOH|<input disabled id="import-file"/);
});
test('Money Pulse CSS and original artwork included in versioned offline shell',()=>{
 const sw=read('sw.js'),html=read('index.html');
 assert.match(sw,/'money-pulse\.css'/);
 assert.match(sw,/'assets\/pulse-sculpture\.webp'/);
 assert.match(html,/money-pulse\.css\?v=5\.0\.0-rc30/);
 assert.ok(existsSync(new URL('../assets/pulse-sculpture.webp',import.meta.url)));
 assert.match(read('js/db.js'),/const NAME = 'ruang-bajet'/);
 assert.match(read('preview/partner/partner.js'),/Authorization:'Bearer '\+key/);
});
test('Visual Focus keeps real amounts and lets details collapse without concealing alerts',()=>{
 const h=read('index.html'),a=read('app.js'),p=read('preview/partner/index.html'),j=read('preview/partner/partner.js');
 for(const id of ['pulse-bills','pulse-fuel','pulse-reserve','pulse-pool','tx-in-bar','tx-out-bar','smart-panel','smart-count','simple-alert','simple-bills','wallet-caption']){
  assert.equal([...h.matchAll(new RegExp('id="'+id+'"','g'))].length,1,id);
 }
 assert.ok(h.indexOf('id="simple-alert"')<h.indexOf('class="simple-help"'));
 assert.ok(h.indexOf('id="actual-budget-alert"')<h.indexOf('id="home-money"'));
 assert.match(h,/<details class="panel smart-panel" id="smart-panel">/);
 assert.match(a,/if\(incoming>lastSmartPending\)\$\('smart-panel'\).open=true/);
 assert.match(a,/\$\('pulse-bills'\).textContent=.*fmt\(v.commitments\)/);
 assert.match(j,/\$\('warning'\).hidden=!\(short\|\|pool===0\)/);
 assert.match(p,/id="graph-pool"/);
 assert.match(p,/<details class="card calc partner-calc">/);
});
