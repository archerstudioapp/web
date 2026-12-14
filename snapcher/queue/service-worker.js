self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (error) {
    console.error('Could not parse queue push notification:', error);
  }

  event.waitUntil(self.registration.showNotification(payload.title || 'Your turn at ArcherStudio', {
    body: payload.body || 'The booth is ready for you. Please come to the booth.',
    tag: payload.tag || 'archerstudio-queue-call',
    renotify: true,
    icon: './icon-192.png',
    badge: './badge-96.png',
    vibrate: [350, 160, 350],
    data: { url: payload.url || './queue.html' }
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = new URL(event.notification.data?.url || './queue.html', self.registration.scope);
  if (targetUrl.origin !== self.location.origin) return;

  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    const existing = clients.find((client) => client.url.startsWith(self.registration.scope));
    if (existing) {
      if ('navigate' in existing) {
        return existing.navigate(targetUrl.href).then(() => existing.focus());
      }
      return existing.focus();
    }
    return self.clients.openWindow(targetUrl.href);
  }));
});