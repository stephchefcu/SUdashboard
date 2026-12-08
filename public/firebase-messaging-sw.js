/* The dashboard's service worker: shows the one kind of browser notification
   it sends — a reminder to connect Telegram (functions/pushNudge.js). Data-only
   FCM pushes: { data: { title, body, link, tag } }. A tap opens the link, which
   is always on this site. Kept dependency-free (no Firebase SDK here). */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = {}; }
  const d = payload.data || payload.notification || {};
  const title = d.title || 'SU dashboard';
  event.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: '/logo.png',
    badge: '/logo.png',
    tag: d.tag || 'su-dashboard',
    data: { link: d.link || '/app/profile' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let url = new URL('/app/profile', self.location.origin).href;
  try {
    const wanted = new URL(event.notification.data && event.notification.data.link, self.location.origin);
    if (wanted.origin === self.location.origin) url = wanted.href;
  } catch { /* keep the profile */ }
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = wins.find((w) => new URL(w.url).origin === self.location.origin);
    if (open) { await open.focus(); if ('navigate' in open) return open.navigate(url); return undefined; }
    return self.clients.openWindow(url);
  })());
});
