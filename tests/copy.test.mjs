import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const locale=lang=>JSON.parse(readFileSync(new URL('../locales/'+lang+'.json',import.meta.url),'utf8'));
const flatten=(node,p='')=>Object.fromEntries(Object.entries(node).flatMap(([k,v])=>typeof v==='string'?[[p+k,v]]:Object.entries(flatten(v,p+k+'.'))));
test('BM and English text has no semicolons and matching placeholders',()=>{
  const ms=flatten(locale('ms')),en=flatten(locale('en'));
  assert.deepEqual(Object.keys(ms).sort(),Object.keys(en).sort());
  for(const [k,v] of Object.entries(ms)){
    assert.doesNotMatch(v,/;/,k);
    assert.doesNotMatch(en[k],/;/,k);
    assert.deepEqual([...new Set(v.match(/\{\w+\}/g)||[])].sort(),[...new Set(en[k].match(/\{\w+\}/g)||[])].sort(),k);
  }
});
