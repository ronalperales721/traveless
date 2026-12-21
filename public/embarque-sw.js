const cacheName='traveless-boarding-shell-v5';
const assets=['/embarque.html','/embarque.css','/embarque.js','/boarding-store.js','/vendor/jsqr.js','/fonts/BarlowCondensed-SemiBold.ttf'];
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(assets)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(
  caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('traveless-boarding-shell-') && k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim())
));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET' || url.origin!==self.location.origin || !assets.includes(url.pathname) || url.search) return;
  // Only public shell assets, never API, account pages, tokens or manifests.
  event.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(url.pathname))??fetch(event.request)));
});
