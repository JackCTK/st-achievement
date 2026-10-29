self.addEventListener("push", (event) => {
  let data = { title: "Steam Tracker", body: "Upload complete", url: "/ebooks" };
  try {
    if (event.data) {
      data = { ...data, ...event.data.json() };
    }
  } catch {
    // keep defaults
  }

  event.waitUntil(
    self.registration.showNotification(data.title || "Steam Tracker", {
      body: data.body || "Upload complete",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: data.url || "/ebooks" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification.data?.url || "/ebooks";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ("focus" in client) {
          client.navigate(target);
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(target);
      }
    }),
  );
});
