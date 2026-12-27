import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
test('PWA retains identity, manifest declares correct icon sizes and each icon exists',()=>{
 const m=JSON.parse(read('manifest.json'));
 assert.equal(m.id,'/ruang-bajet/');assert.equal(m.start_url,'/ruang-bajet/');assert.equal(m.scope,'/ruang-bajet/');
 for(const i of m.icons){
  const file=i.src.split('?')[0],buf=read(file);
  if(i.type==='image/png'){
   assert.equal(buf.subarray(1,4).toString(),'PNG');
   const [w,h]=i.sizes.split('x').map(Number);assert.equal(buf.readUInt32BE(16),w);assert.equal(buf.readUInt32BE(20),h);
   assert.equal(buf[25],2,'installed PNG must be opaque RGB');
  }
 }
 assert.ok(m.icons.some(i=>i.sizes==='512x512'&&i.purpose.includes('maskable')));
 const html=read('index.html').toString();
 assert.match(html,/rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon-rc9.png"/);
 assert.match(html,/manifest.json\?v=rc9/);
 assert.match(read('sw.js').toString(),/apple-touch-icon-rc9.png/);
});
