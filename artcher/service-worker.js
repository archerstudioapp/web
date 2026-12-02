"use strict";

self.addEventListener("push", function (event) {
    var payload = {};
    try {
        payload = event.data ? event.data.json() : {};
    } catch (error) {
        payload = { body: event.data ? event.data.text() : "" };
    }

    var notification = payload.notification || payload;
    event.waitUntil(self.registration.showNotification(notification.title || "ARTcher", {
        body: notification.body || "",
        icon: notification.icon || "./image/logo/archer.png",
        tag: notification.tag || String(payload.id || "artcher-notification"),
        data: { payload: payload.data || payload }
    }));
});

self.addEventListener("notificationclick", function (event) {
    event.notification.close();
    var payload = event.notification.data && event.notification.data.payload;
    if (!payload) return;

    event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (clients) {
        for (var i = 0; i < clients.length; i++) {
            var client = clients[i];
            if (client.url.indexOf(self.registration.scope) === 0) {
                return client.focus().then(function (focused) {
                    focused.postMessage({ type: "ARTCHER_NOTIFICATION_OPEN", payload: payload });
                    return focused;
                });
            }
        }

        var target = new URL("./", self.registration.scope);
        target.searchParams.set("notif", encodeURIComponent(JSON.stringify(payload)));
        return self.clients.openWindow(target.href);
    }));
});
