const CACHE = 'open-plan-shell-0.4.2';
const SHELL = [
  './', './assistant-prompt.txt', './assistant.js?v=0.4.2',
  './backup-crypto.js', './browser-storage.js?v=20261110-1', './carryover-draft.js',
  './finish.css', './glass.css?v=20261112-b1', './glass.js?v=20261112-b1',
  './guide.pdf', './history-panel.js', './history-search.js',
  './history.css', './icons/icon-navy-check-v4-180.png', './icons/icon-navy-check-v4-192.png',
  './icons/icon-navy-check-v4-32.png', './icons/icon-navy-check-v4-512.png', './icons/icon-navy-check-v4-maskable-512.png',
  './index.html', './local-settings.js', './manifest.webmanifest',
  './own-server.js', './parallel-plan.js', './parallel.css',
  './plan-core.js', './plan-load.js', './plan-sync.js?v=0.4.2',
  './quick-task.js', './rank-crown.svg', './rank-star.svg',
  './reports.css', './reports.js', './score-award.svg',
  './score-awards.css', './score-ranks.js',
  './squircle.css?v=20261112-b1', './squircle.js?v=20261112-b1', './start.css',
  './task-carryover.js', './task-drag.js', './task-schedule.js',
  './task-time.js', './vendor/fflate-0.8.2.js', './vendor/figma-squircle.js?v=20261112-b1',
  './vendor/glass/glass-surface.css?v=20261112-b1', './vendor/glass/liquid-glass.js?v=20261112-b1', './vendor/glass/tokens.css?v=20261112-b1',
  './weekly-actions.js', './welcome.js?v=0.4.2', './workout.js',
];
const assets = new Set(SHELL.map(path => new URL(path, self.registration.scope).href));
self.addEventListener('install', event => event.waitUntil((async () => {
  // Bypass the old launcher's HTTP cache before replacing its offline shell.
  const cache = await caches.open(CACHE);
  await cache.addAll(Array.from(assets, url => new Request(url, {cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(k => k.startsWith('open-plan-shell-') && k !== CACHE).map(k => caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = request.mode === 'navigate'
        ? await fetch(request, {cache:'reload'})
        : await fetch(request);
      if (response.ok && assets.has(request.url)) {
        // A full cache must not turn a successful download into a stale page or a network error.
        try { await cache.put(request,response.clone()); } catch (_) {}
      }
      return response;
    } catch (error) {
      const cached = await cache.match(request);
      if (cached) return cached;
      if (request.mode === 'navigate') return cache.match('./index.html');
      throw error;
    }
  })());
});
