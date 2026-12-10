// 離線快取（12/10 載入優化）：GitHub Pages 只給 10 分鐘快取，之後每次開都要逐一問 250 多個檔案有沒有變，網路一卡就慢。
// 帶 ?v= 的檔案內容不會變（換版就換 ?v=）→ 存起來直接用；首頁先問網路（4 秒沒回就用存的）；其他檔案先用存的、背景再更新。
// 註冊網址帶部署版號（sw.js?v=1210m）：換版時新的這支接手，把舊版號的檔案清掉。
const V = new URL(location).searchParams.get('v') || '';
const C = 'xh';
const DEPLOY = /^\d{4}[a-z]+$/;   // 部署版號長這樣（1210m）；音樂的 ?v=2 不是，換版也留著
const CDN = 'https://cdn.jsdelivr.net';   // 12/11 起圖、音樂、程式從 jsDelivr 拿（網址裡 @1210o 是部署版號，內容不會變）
const verOf = (url) => { const u = new URL(url); return u.origin === CDN ? (/@(\w+)\//.exec(u.pathname) || [])[1] : u.searchParams.get('v'); };

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const c = await caches.open(C);
  for (const r of await c.keys()) {
    const v = verOf(r.url);
    if (v && DEPLOY.test(v) && v !== V) await c.delete(r);
  }
  await self.clients.claim();
})()));

const put = (req, res) => { if (res.ok && res.status === 200) caches.open(C).then((c) => c.put(req, res)); };
const net = (req) => fetch(req).then((res) => { put(req, res.clone()); return res; });

// 音樂 <audio> 用 Range 一段一段要：存過整首就切給它，沒存過就照常串流、背景把整首存起來
async function range(req) {
  const hit = await caches.match(req.url);
  if (!hit) { caches.open(C).then((c) => c.add(req.url)).catch(() => {}); return fetch(req); }
  const buf = await hit.arrayBuffer(), n = buf.byteLength;
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range')) || [];
  const s = m[1] ? +m[1] : 0, e = m[2] ? Math.min(+m[2], n - 1) : n - 1;
  return new Response(buf.slice(s, e + 1), { status: 206, headers: {
    'Content-Type': hit.headers.get('Content-Type') || 'audio/mpeg', 'Content-Length': String(e - s + 1),
    'Content-Range': `bytes ${s}-${e}/${n}`, 'Accept-Ranges': 'bytes' } });
}

self.addEventListener('fetch', (e) => {
  const req = e.request, u = new URL(req.url), cdn = u.origin === CDN;
  if (req.method !== 'GET' || (!cdn && u.origin !== location.origin) || u.pathname.endsWith('/sw.js')) return;
  if (req.headers.has('range')) return e.respondWith(range(req));
  if (req.mode === 'navigate') {   // 首頁：要最新的，網路卡住 4 秒就先用存的
    const live = net(req);
    return e.respondWith(Promise.race([live, new Promise((ok) => setTimeout(ok, 4000))])
      .then((res) => res || caches.match(req).then((hit) => hit || live))
      .catch(() => caches.match(req)));
  }
  if (cdn || u.searchParams.has('v')) return e.respondWith(caches.match(req).then((hit) => hit || net(req)));
  e.respondWith(caches.match(req).then((hit) => {   // 沒版號：先給存的，背景更新
    const live = net(req).catch(() => hit);
    if (hit) { e.waitUntil(live); return hit; }
    return live;
  }));
});
