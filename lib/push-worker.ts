/**
 * Lock-screen alert handling, appended to the service worker (/sw.js).
 *
 * A push arrives with no payload. The worker asks /api/push/alert what is
 * happening and shows a loud, sticky notification. Every push gets its own
 * notification, so repeated alerts keep sounding. Tapping one clears them all
 * and opens the responder screen.
 */
export const PUSH_WORKER = `
self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    const msg = { title: "EMERGENCY NEARBY", body: "Someone near you needs help now. Tap to open FREX and respond.", url: "/responder", tag: "frex-alert" };
    try {
      if (event.data) {
        Object.assign(msg, event.data.json());
      } else {
        const sub = await self.registration.pushManager.getSubscription();
        if (sub) {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 5000);
          const res = await fetch("/api/push/alert", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: sub.endpoint }),
            cache: "no-store",
            signal: ctrl.signal,
          });
          clearTimeout(timer);
          if (res.ok) Object.assign(msg, await res.json());
        }
      }
    } catch (e) {}
    await self.registration.showNotification(msg.title, {
      body: msg.body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: msg.tag + "-" + Date.now(),
      renotify: true,
      requireInteraction: true,
      silent: false,
      vibrate: [700, 200, 700, 200, 700, 200, 700],
      data: { url: msg.url || "/responder" },
    });
    // Tell any open FREX screen: it refreshes alerts now, and the check screen sees the push arrived.
    try {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of open) client.postMessage({ type: "frex-push", tag: msg.tag, title: msg.title, at: Date.now() });
    } catch (e) {}
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/responder";
  event.waitUntil((async () => {
    for (const n of await self.registration.getNotifications()) n.close();
    const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of open) {
      try { if (!client.url.endsWith(url)) await client.navigate(url); } catch (e) {}
      if ("focus" in client) return client.focus();
    }
    return self.clients.openWindow(url);
  })());
});
`;
