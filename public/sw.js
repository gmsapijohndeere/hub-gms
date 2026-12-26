// Notificações do VAR no celular. Só recebe e abre avisos: não guarda telas nem dados, então o VAR sempre abre a versão mais nova.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { /* aviso sem conteúdo */ }
  e.waitUntil(
    self.registration.showNotification(d.titulo || "VAR GMS", {
      body: d.corpo || "", tag: d.tag || undefined, renotify: Boolean(d.tag), lang: "pt-BR",
      icon: "/icones/var-192.png", badge: "/icones/hub-selo.png", data: { url: d.url || "/notificacoes", ids: d.ids || [] },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const d = e.notification.data || {};
  const alvo = new URL(d.url || "/notificacoes", self.location.origin);
  if (alvo.origin !== self.location.origin) return;
  if (d.ids && d.ids.length) alvo.hash = "n=" + d.ids.join(",");
  e.waitUntil((async () => {
    const abertas = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).filter((c) => new URL(c.url).origin === self.location.origin);
    const c = abertas.find((x) => x.focused) || abertas[0];
    if (c) {
      try { await c.focus(); } catch { /* alguns celulares não deixam focar */ }
      c.postMessage({ tipo: "abrir-notificacao", url: alvo.pathname + alvo.search + alvo.hash });
      return;
    }
    await self.clients.openWindow(alvo.href);
  })());
});
