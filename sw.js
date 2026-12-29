// Release-scoped app shell. Exact cache keys prevent mixing versions offline.
// This caches only static resources, never bank records or authentication data.
const VERSION='5.0.0-rc31';
const CACHE='ruang-bajet-shell-v39';
const FILES=['styles.css','money-pulse.css','app.js','js/utils.js','js/finance.js','js/plans.js','js/reports.js','js/coach.js','js/student.js','js/accounts.js','js/health.js','js/capture.js','js/db.js','js/store.js','js/backup.js','js/sync.js','js/i18n.js'];
const SHELL=['./','index.html',...FILES.map(x=>x+'?v='+VERSION),'assets/pulse-sculpture.webp','assets/maybank.png','assets/ryt-bank.png','manifest.json','icon-192.png','icon-512.png','favicon-16.png','favicon-32.png','favicon.ico','apple-touch-icon.png','apple-touch-icon-rc9.png','logo.svg','logo.svg?v=rc9','apple-touch-icon-rc9.png?v=rc9','icon-192.png?v=rc9','icon-512.png?v=rc9','favicon.ico?v=rc9','favicon-16.png?v=rc9','favicon-32.png?v=rc9'];
const exactPath=new Set(SHELL.map(s=>new URL(s,self.registration.scope).href));
self.addEventListener('install',e=>{
  e.waitUntil((async()=>{
    const c=await caches.open(CACHE);
    await c.addAll(SHELL.map(s=>new Request(new URL(s,self.registration.scope),{cache:'reload'})));
    const html=await c.match(new URL('index.html',self.registration.scope));
    if(!html||!(await html.text()).includes('app.js?v='+VERSION))throw new Error('Shell version mismatch');
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',e=>{
  // Keep the immediately preceding shell until the next release for open old tabs.
  e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('ruang-bajet-shell-')&&![CACHE,'ruang-bajet-shell-v38'].includes(k))await caches.delete(k);await self.clients.claim();})());
});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  if(u.pathname.startsWith(new URL('preview/',self.registration.scope).pathname))return;
  if(e.request.mode==='navigate'){
    e.respondWith((async()=>{
      const c=await caches.open(CACHE);
      try{
        const res=await fetch(e.request,{cache:'no-cache'});
        if(!res.ok)throw new Error('Network response');
        const html=await res.clone().text();
        if(html.includes('app.js?v='+VERSION))await c.put(new URL('index.html',self.registration.scope),res.clone());
        return res;
      }catch{return (await c.match(new URL('index.html',self.registration.scope)))||Response.error();}
    })());return;
  }
  // Only release assets are cached. No broad ignoreSearch fallback.
  if(!exactPath.has(u.href))return;
  e.respondWith((async()=>{
    const c=await caches.open(CACHE),hit=await c.match(e.request);
    if(hit)return hit;
    try{const res=await fetch(e.request,{cache:'no-cache'});if(res.ok)await c.put(e.request,res.clone());return res;}catch{return Response.error();}
  })());
});
