/* Notification « votre camion est parti », même quand la page est fermée */
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("push", function (e) {
  e.waitUntil(caches.open("vraichan-suivi").then(function (c) { return c.match("livraison"); })
    .then(function (r) { return r ? r.json() : {}; }).catch(function () { return {}; })
    .then(function (d) {
      return self.registration.showNotification("Votre camion VRAICHAN est parti", {
        body: "Touchez pour le suivre sur la carte.", icon: "../apple-touch-icon.png", tag: "depart", data: d.jeton || "", lang: "fr", vibrate: [200, 100, 200] });
    }));
});
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var u = self.registration.scope + (e.notification.data ? "#" + e.notification.data : "");
  e.waitUntil(self.clients.matchAll({ type: "window" }).then(function (cs) {
    var o = cs.filter(function (c) { return c.url === u; })[0];
    return o ? o.focus() : self.clients.openWindow(u);
  }));
});
