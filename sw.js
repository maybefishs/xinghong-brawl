// 離線快取（12/10 載入優化）：GitHub Pages 只給 10 分鐘快取，之後每次開都要逐一問 250 多個檔案有沒有變，網路一卡就慢。
// 帶 ?v= 的檔案內容不會變（換版就換 ?v=）→ 存起來直接用；首頁先問網路（4 秒沒回就用存的）；其他檔案先用存的、背景再更新。
// 註冊網址帶部署版號與資源版號（sw.js?v=1220p&av=1220o）：換程式版號時只清舊程式快取，美術／音訊沿用 @av 不重抓。
const SP = new URL(location).searchParams;
const V = SP.get('v') || '';
const AV = SP.get('av') || V;
const C = 'xh';
const DEPLOY = /^\d{4}[a-z]+$/;   // 部署版號長這樣（1210m）；音樂的 ?v=2 不是，換版也留著
const CDN = 'https://cdn.jsdelivr.net';   // 12/11 起圖、音樂、程式從 jsDelivr 拿（網址裡 @1210o 是部署版號，內容不會變）
const MEDIA_PATH = /\/(art|bgm|maps|assets)\//;
const CDN_TAG = /@(\w+)\//;
const verOf = (url) => { const u = new URL(url); return u.origin === CDN ? (CDN_TAG.exec(u.pathname) || [])[1] : u.searchParams.get('v'); };
const isMedia = (url) => MEDIA_PATH.test(new URL(url).pathname);
const canonicalMediaUrl = (url) => {
  if (!AV || !isMedia(url)) return url;
  const u = new URL(url);
  if (u.origin === CDN && CDN_TAG.test(u.pathname)) {
    u.pathname = u.pathname.replace(CDN_TAG, `@${AV}/`);
    return u.href;
  }
  const qv = u.searchParams.get('v');
  if (qv && DEPLOY.test(qv)) {
    u.searchParams.set('v', AV);
    return u.href;
  }
  return url;
};

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const c = await caches.open(C);
  for (const r of await c.keys()) {
    const v = verOf(r.url);
    const keep = isMedia(r.url) ? AV : V;
    if (v && DEPLOY.test(v) && v !== keep) await c.delete(r);
  }
  await self.clients.claim();
})()));

const put = (key, res) => { if (res.ok && res.status === 200) caches.open(C).then((c) => c.put(key, res)); };
const net = (req, key = req) => fetch(req).then((res) => { put(key, res.clone()); return res; });
const mediaFetch = (url, opts) => fetch(new Request(url, new URL(url).origin === CDN ? { mode: 'cors', ...opts } : opts));

// 音樂 <audio> 用 Range 一段一段要：存過整首就切給它，沒存過就照常串流、背景把整首存起來（統一以 @AV 鍵存取）
async function range(req) {
  const key = canonicalMediaUrl(req.url);
  let hit = await caches.match(key);
  if (!hit && key !== req.url) hit = await caches.match(req.url);
  if (!hit) {
    caches.open(C).then(async (c) => {
      const r = await mediaFetch(key);
      if (r.ok && r.status === 200) return c.put(key, r);
      if (key !== req.url) {
        const r2 = await fetch(req.url);
        if (r2.ok && r2.status === 200) return c.put(req.url, r2);
      }
    }).catch(() => {});
    if (key !== req.url) {
      const rh = req.headers.get('range');
      return mediaFetch(key, rh ? { headers: { Range: rh } } : undefined)
        .then((res) => (res.ok ? res : fetch(req)))
        .catch(() => fetch(req));
    }
    return fetch(req);
  }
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
  if (isMedia(req.url) && verOf(req.url)) {   // 有版號的媒體才鎖版；同源沒版號的（CDN 失敗備援、本機）走下面「先給存的、背景更新」
    const key = canonicalMediaUrl(req.url);
    return e.respondWith(caches.match(key).then((hit) => hit || (key !== req.url ? caches.match(req.url) : null)).then((hit) => {   // @AV 沒有、之前退回原始網址存過的也算
      if (hit) return hit;
      if (key === req.url) return net(req, key);
      return mediaFetch(key).then((res) => {
        if (res.ok) { put(key, res.clone()); return res; }
        return net(req);   // 若 @AV 沒有這個新檔（404 等），退回原始網址
      });
    }));
  }
  if (cdn || u.searchParams.has('v')) return e.respondWith(caches.match(req).then((hit) => hit || net(req)));
  e.respondWith(caches.match(req).then((hit) => {   // 沒版號：先給存的，背景更新
    const live = net(req).catch(() => hit);
    if (hit) { e.waitUntil(live); return hit; }
    return live;
  }));
});
