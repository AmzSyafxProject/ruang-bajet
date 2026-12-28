import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {t,loadLang} from '../js/i18n.js?v=5.0.0-rc22';
import {parseBalanceCode} from '../js/accounts.js?v=5.0.0-rc22';
const locales=Object.fromEntries(['ms','en'].map(l=>[l,JSON.parse(readFileSync(new URL('../locales/'+l+'.json',import.meta.url),'utf8'))]));
const flatten=(d,p='')=>Object.fromEntries(Object.entries(d).flatMap(([k,v])=>typeof v==='string'?[[p+k,v]]:Object.entries(flatten(v,p+k+'.'))));
test('complete embedded BM and English dictionaries work even if locale fetch fails',async()=>{
 const orig=globalThis.fetch,doc=globalThis.document;
 globalThis.fetch=async()=>{throw Error('offline');};
 globalThis.document={documentElement:{lang:''}};
 try{for(const lang of ['ms','en']){await loadLang(lang);for(const [k,v] of Object.entries(flatten(locales[lang])))assert.equal(t(k),v,k);assert.equal(globalThis.document.documentElement.lang,lang);}}
 finally{globalThis.fetch=orig;globalThis.document=doc;}
});
test('private setup code parses amounts without an automatic write',()=>{
 const p=parseBalanceCode('RB1:2027-02:150000:123456:100:200');
 assert.deepEqual(p,{month:'2027-02',allowanceSen:150000,opening:{bank:123456,maybank_savings:100,ryt:200}});
 for(const bad of ['','RB1:2027-00:1:2:3:4','RB1:2027-02:1:-2:3:4','RB1:2027-02:1:9999999999999:3:4','RB2:2027-02:1:2:3:4','RB1:2027-02:1:2:3:4:x'])assert.equal(parseBalanceCode(bad),null);
});
test('all local app imports are release-versioned for exact offline cache',()=>{
 const names=['app.js', ...['accounts','health','capture','backup','coach','db','finance','i18n','plans','reports','store','student','sync','utils'].map(n=>'js/'+n+'.js')];
 for(const name of names){const s=readFileSync(new URL('../'+name,import.meta.url),'utf8');for(const m of s.matchAll(/from ['"](\.\/[^'"]+\.js[^'"]*)['"]/g))assert.match(m[1],/\?v=5\.0\.0-rc22$/,name);}
});
