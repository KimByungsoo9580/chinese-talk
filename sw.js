/* 대만 여행 중국어 회화 - 서비스 워커
   - 앱 화면(index.html)은 인터넷이 되면 항상 새 버전을 받고, 끊기면 저장해 둔 버전으로 연다.
     여행지에서 신호가 약해 응답이 늦으면 3.5초만 기다리고 저장본을 먼저 보여 준다(새 버전은 뒤에서 받아 둔다).
   - 아이콘 등 고정 파일과 글꼴은 저장해 두고 쓴다.
   - AI 대화(api.anthropic.com) 요청은 건드리지 않는다. */
const VERSION = "tw-v2";
const NAV_TIMEOUT = 3500;
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("tw-") && k !== VERSION && k !== "tw-fonts").map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // 글꼴: 저장본을 먼저 쓰고 뒤에서 새로 받아 둔다
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(
      caches.open("tw-fonts").then(async (c) => {
        const hit = await c.match(req);
        const net = fetch(req).then((res) => { if (res.ok || res.type === "opaque") c.put(req, res.clone()); return res; }).catch(() => hit);
        return hit || net;
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // 앱 화면: 인터넷 우선, 실패하면 저장본
  if (req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith(".html")) {
    const cached = async () =>
      (await caches.match(req, { ignoreSearch: true })) || (await caches.match("./index.html")) || (await caches.match("./"));
    const net = fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    });
    e.waitUntil(net.catch(() => {}));
    e.respondWith(new Promise((resolve) => {
      let done = false;
      const give = (r) => { if (!done && r) { done = true; resolve(r); } };
      // 늦으면 저장본을 먼저 (저장본이 없으면 계속 인터넷을 기다린다)
      const t = setTimeout(async () => give(await cached()), NAV_TIMEOUT);
      net.then((res) => { clearTimeout(t); give(res); })
        .catch(async () => { clearTimeout(t); give((await cached()) || Response.error()); });
    }));
    return;
  }

  // 그 밖의 같은 출처 파일: 저장본 우선
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }))
  );
});
