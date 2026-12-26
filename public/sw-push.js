/* Tornado Np service worker push & notification click handler */
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (var i = 0; i < clientList.length; i++) {
        var client = clientList[i];
        if ('focus' in client) {
          client.focus();
          if (targetUrl && 'navigate' in client && targetUrl !== '/') {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener('push', function (event) {
  if (!event.data) return;
  var payload = {};
  try {
    payload = event.data.json();
  } catch (e) {
    payload = { title: 'Tornado Np', body: event.data.text() };
  }
  var title = payload.title || 'Tornado Np';
  var options = {
    body: payload.body || payload.message || '',
    icon: payload.icon || '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag || 'tornado-push',
    vibrate: [200, 100, 200],
    renotify: true,
    data: { url: payload.url || '/' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});
