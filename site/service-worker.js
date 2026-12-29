const CACHE = 'open-plan-shell-0.4.0';
const SHELL = ["./history-search.js","./history-panel.js","./history.css","./plan-core.js","./assistant.js","./assistant-prompt.txt","./start.css","./backup-crypto.js","./plan-sync.js","./welcome.js","./guide.pdf","./score-ranks.js", "./score-awards.css", "./finish.css", "./rank-star.svg", "./rank-crown.svg", "./score-award.svg", "./reports.css", "./workout.js", "./reports.js", "./own-server.js", "./", "./browser-storage.js?v=20261110-1", "./carryover-draft.js", "./glass.css?v=20261112-b1", "./glass.js?v=20261112-b1", "./icons/icon-navy-check-v4-180.png", "./icons/icon-navy-check-v4-192.png", "./icons/icon-navy-check-v4-32.png", "./icons/icon-navy-check-v4-512.png", "./icons/icon-navy-check-v4-maskable-512.png", "./index.html", "./local-settings.js", "./manifest.webmanifest", "./parallel-plan.js", "./parallel.css", "./plan-load.js", "./quick-task.js", "./service-worker.js", "./squircle.css?v=20261112-b1", "./squircle.js?v=20261112-b1", "./task-carryover.js", "./task-drag.js", "./task-schedule.js", "./task-time.js", "./vendor/fflate-0.8.2.js", "./vendor/figma-squircle.js?v=20261112-b1", "./vendor/glass/glass-surface.css?v=20261112-b1", "./vendor/glass/liquid-glass.js?v=20261112-b1", "./vendor/glass/tokens.css?v=20261112-b1", "./weekly-actions.js"];
self.addEventListener('install',event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())));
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
      const response = await fetch(request);
      if (response.ok && SHELL.some(path => new URL(path,self.registration.scope).href === request.url)) {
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
