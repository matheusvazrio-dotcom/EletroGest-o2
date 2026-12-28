/* EletroGestão — cache do app para uso em campo sem sinal. */
const CACHE = "eletrogestao-v58"; // 2.6: controles do mapa abaixo dos modais + busca de ponto não volta ao Início
const BASE_CACHE = "eletrogestao-base-v1"; // alimentadores já usados, p/ offline
const APP_SHELL = ["./", "./index.html", "./manifest.json", "./pontos-pin.js", "./linhas-pin.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE && key !== BASE_CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  // Navegação: rede primeiro, app em cache quando estiver offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put("./index.html", copy));
          return response;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  // Bibliotecas/CDN e imagens: cache primeiro, rede como reserva.
  // Firebase/Firestore não passa por aqui como GET cacheável de dados:
  // a sincronização offline dos dados é do próprio Firestore.
  const url = new URL(request.url);
  const isFont = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  const isFirebaseData = !isFont && (
    url.hostname.includes("firestore.googleapis.com") ||
    url.hostname.includes("firebaseio.com") ||
    url.hostname.includes("identitytoolkit.googleapis.com") ||
    url.hostname.includes("googleapis.com") ||
    url.hostname.includes("google.com"));
  if (isFirebaseData) return;

  // Base completa: só os alimentadores selecionados (até 6), cache runtime (não pré-cachear os 105).
  if (url.origin === self.location.origin && url.pathname.includes("/base/")) {
    event.respondWith(
      caches.open(BASE_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          const network = fetch(request)
            .then((response) => {
              if (response && response.ok) cache.put(request, response.clone());
              return response;
            })
            .catch(() => cached);
          return cached || network;
        })
      )
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && (response.ok || response.type === "opaque")) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
