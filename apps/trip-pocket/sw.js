const cacheName='pt-trip-shell-v1';
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(cacheName);
 await cache.addAll(['./','./index.html','./style.css','./app.js','./manifest.webmanifest']);
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('pt-trip-shell-')&&key!==cacheName)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET'||!event.request.url.startsWith(self.registration.scope))return;
 event.respondWith((async()=>{const cache=await caches.open(cacheName);
 const copy=await cache.match(event.request.mode==='navigate'?'./':event.request,{ignoreSearch:true});
 return copy||fetch(event.request);
 })());
});
