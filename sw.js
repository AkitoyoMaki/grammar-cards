// 离线缓存：打开过一次之后，没网也能用。有网时会在后台取最新版；取到新版后通知页面显示「有新版本，点这里刷新」。
// ★ 只改 index.html 时，版本号不加也会自动提示更新（后台会比对新旧内容）。
//   改了 sw.js 本身、或想强制所有人重新下载时，再把版本号加 1（v4 → v5 → …），旧缓存会被自动清掉。
const CACHE = "grammar-cards-v4";
const FILES = ["./", "./index.html"];

self.addEventListener("install", e => {
  // cache:"reload"：不用浏览器自己的 HTTP 缓存，确保存进去的是服务器上的最新版
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 通知所有打开着的页面：有新版本了
async function tellUpdate() {
  const list = await self.clients.matchAll({ type: "window" });
  list.forEach(c => c.postMessage({ type: "update" }));
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  const isPage = req.mode === "navigate" || /\/(index\.html)?$/.test(new URL(req.url).pathname);
  e.respondWith(
    caches.open(CACHE).then(async c => {
      const hit = await c.match(req, { ignoreSearch: true });
      const old = isPage && hit ? hit.clone() : null;   // 先复制一份：hit 交给页面后就不能再读了
      // 页面本身每次都向服务器确认（no-cache），其他文件照常
      const net = fetch(isPage ? new Request(req.url, { cache: "no-cache" }) : req).then(async res => {
        if (res && res.ok) {
          if (old) {
            const [a, b] = await Promise.all([old.text(), res.clone().text()]);
            await c.put(req, res.clone());
            if (a !== b) await tellUpdate();
          } else {
            await c.put(req, res.clone());
          }
        }
        return res;
      }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || (await c.match("./index.html")) || Response.error();
    })
  );
});
