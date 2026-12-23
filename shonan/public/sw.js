// 自己消去用 Service Worker。
// 以前の版（marathon-sim-v1 キャッシュ）が登録されている端末で、
// キャッシュを消して登録を解除するためだけに置く。fetch は横取りしない。
// GitHub Pages の HTTP キャッシュ（max-age=600 + ETag）で十分なため、
// 新規登録は index.html 側でも行わない。
self.addEventListener('install', (e) => { e.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    await caches.delete('marathon-sim-v1');
    await self.registration.unregister();
  })());
});
