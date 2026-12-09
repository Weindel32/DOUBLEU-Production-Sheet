// Service worker del Production Sheet: solo notifiche delle attività (nessuna cache, nessun dato).
// Riceve il messaggio cifrato dal servizio push, mostra la notifica e al tocco apre scheda o ordine.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let n = {};
  try { n = event.data ? event.data.json() : {}; } catch { n = { titolo: event.data ? event.data.text() : "" }; }
  const titolo = n.titolo || "Production Sheet";
  event.waitUntil(self.registration.showNotification(titolo, {
    body: n.testo || "",
    tag: n.tag || undefined,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    data: { url: n.url || "/m/attivita" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/m/attivita", self.location.origin).href;
  event.waitUntil((async () => {
    const finestre = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // App già aperta: la porta sulla pagina giusta; altrimenti la apre.
    for (const c of finestre) {
      if ("navigate" in c) {
        await c.focus();
        return c.navigate(url);
      }
    }
    return self.clients.openWindow(url);
  })());
});
