/* EzerOS service worker: notifications and the number on the app icon.
   The HUB sends an empty push; this asks the church's app door what is waiting, shows it and sets the badge.
   The app page keeps {door, session, app, icon} in IndexedDB ("ezeros" / "kv" / "cfg") for it. */
function idb() {
  return new Promise(function (ok, no) {
    var r = indexedDB.open('ezeros', 1);
    r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
    r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); };
  });
}
function idbGet(k) {
  return idb().then(function (db) { return new Promise(function (ok) {
    var q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = function () { ok(q.result); }; q.onerror = function () { ok(null); };
  }); }).catch(function () { return null; });
}

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('push', function (e) {
  e.waitUntil(idbGet('cfg').then(function (cfg) {
    cfg = cfg || {};
    var d = { count: null, title: 'Staff HUB', body: 'Something needs you. Tap to open.' };
    var ask = cfg.door && cfg.session
      ? fetch(cfg.door, { method: 'POST', body: JSON.stringify({ action: 'badge', session: cfg.session }) })
          .then(function (r) { return r.json(); }).then(function (j) { if (j && j.ok && j.data) d = j.data; }).catch(function () {})
      : Promise.resolve();
    return ask.then(function () {
      try {
        if (typeof d.count === 'number' && self.navigator.setAppBadge) {
          if (d.count > 0) self.navigator.setAppBadge(d.count); else self.navigator.clearAppBadge();
        }
      } catch (err) {}
      return self.registration.showNotification(d.title, { body: d.body, icon: cfg.icon || undefined, badge: cfg.icon || undefined,
        tag: 'ezeros-waiting', renotify: true, data: { url: cfg.app || '/' } });
    });
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) { if (list[i].url.indexOf(url) === 0 && 'focus' in list[i]) return list[i].focus(); }
    return self.clients.openWindow(url);
  }));
});
