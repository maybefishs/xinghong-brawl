// 離線快取（12/10 載入優化）：GitHub Pages 只給 10 分鐘快取，之後每次開都要逐一問 250 多個檔案有沒有變，網路一卡就慢。
// 帶 ?v= 的檔案內容不會變（換版就換 ?v=）→ 存起來直接用；首頁先問網路（4 秒沒回就用存的）；其他檔案先用存的、背景再更新。
// 註冊網址帶部署版號與資源版號（sw.js?v=1220p&av=1220o）：換程式版號時只清舊程式快取，美術／音訊沿用 @av 不重抓。
const SP = new URL(location).searchParams;
const V = SP.get('v') || '';
const AV = SP.get('av') || V;
const C = 'xh';
const HOME = new URL('index.html', location).href;   // 首頁只存一份：網址後面帶房號、LINE 參數都算同一頁
const DEPLOY = /^\d{4}[a-z]+$/;   // 部署版號長這樣（1210m）；音樂的 ?v=2 不是，換版也留著
// 12/21 起圖、音樂、程式從 Cloudflare 拿：網址開頭 v1221e- 是部署版號，同一個網址內容不會變（tools/cdn_upload.py）
const CDN_HOST = /^v(\d{4}[a-z]+)-xinghong-cdn\.xinghong-brawl\.workers\.dev$/;
const isCdn = (u) => u.protocol === 'https:' && CDN_HOST.test(u.hostname);
const MEDIA_PATH = /\/(art|bgm|maps|assets)\//;
const verOf = (url) => { const u = new URL(url); return isCdn(u) ? CDN_HOST.exec(u.hostname)[1] : u.searchParams.get('v'); };
const isMedia = (url) => MEDIA_PATH.test(new URL(url).pathname);
const canonicalMediaUrl = (url) => {
  if (!AV || !isMedia(url)) return url;
  const u = new URL(url);
  if (isCdn(u)) {   // 快取鍵統一成 v<AV>- 那份：換程式版號時美術音訊直接命中，不重抓
    u.hostname = u.hostname.replace(/^v\w+-/, `v${AV}-`);
    return u.href;
  }
  const qv = u.searchParams.get('v');
  if (qv && DEPLOY.test(qv)) {
    u.searchParams.set('v', AV);
    return u.href;
  }
  return url;
};

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(fetch(HOME, { cache: 'no-cache' }).then((r) => { if (r.ok) return caches.open(C).then((c) => c.put(HOME, r)); }).catch(() => {}));   // 換版當下就把新首頁存好；放在 activate 會擋住整頁的請求
});
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const c = await caches.open(C);
  for (const r of await c.keys()) {
    if (r.url.startsWith('https://cdn.jsdelivr.net/')) { await c.delete(r); continue; }   // 舊 CDN 留下的
    const v = verOf(r.url);
    const keep = isMedia(r.url) ? AV : V;
    if (v && DEPLOY.test(v) && v !== keep) await c.delete(r);
  }
  await self.clients.claim();
})()));

const put = (key, res) => { if (res.ok && res.status === 200) caches.open(C).then((c) => c.put(key, res)); };
// CDN 一律用 cors 抓：沒寫 crossorigin 的 <img>／CSS 背景是 no-cors，拿到的回應看不到狀態、存不進快取
const get = (req) => (isCdn(new URL(req.url)) ? fetch(req.url, { mode: 'cors' }) : fetch(req));
const net = (req, key = req) => get(req).then((res) => { put(key, res.clone()); return res; });

// 音樂 <audio> 用 Range 一段一段要：Cloudflare 不支援 Range（一律回 200 整首），iPhone 拿到 200 可能不播 →
// 沒存過就先抓整首存起來（以 v<AV>- 鍵存，1～2 MB），再自己切 206 給它
async function range(req) {
  const key = canonicalMediaUrl(req.url);
  let hit = await caches.match(key);
  if (!hit && key !== req.url) hit = await caches.match(req.url);
  if (!hit) {
    const full = await get(new Request(req.url)).catch(() => null);
    if (!full || !full.ok || full.status !== 200) return fetch(req);
    put(key, full.clone());
    hit = full;
  }
  const buf = await hit.arrayBuffer(), n = buf.byteLength;
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range')) || [];
  const s = m[1] ? +m[1] : 0, e = m[2] ? Math.min(+m[2], n - 1) : n - 1;
  return new Response(buf.slice(s, e + 1), { status: 206, headers: {
    'Content-Type': hit.headers.get('Content-Type') || 'audio/mpeg', 'Content-Length': String(e - s + 1),
    'Content-Range': `bytes ${s}-${e}/${n}`, 'Accept-Ranges': 'bytes' } });
}

self.addEventListener('fetch', (e) => {
  const req = e.request, u = new URL(req.url), cdn = isCdn(u);
  if (req.method !== 'GET' || (!cdn && u.origin !== location.origin) || u.pathname.endsWith('/sw.js')) return;
  if (req.headers.has('range')) return e.respondWith(range(req));
  if (req.mode === 'navigate') {   // 首頁：要最新的，網路卡住 4 秒就先用存的
    // no-cache：瀏覽器自己會照網址留 10 分鐘的舊頁，要跟網站確認過才算。以前照完整網址各存一份，換個網址進來就變回舊版（12/26）
    const key = u.href.split(/[?#]/)[0].replace(/\/$/, '/index.html'), old = () => caches.match(key).then((hit) => hit || caches.match(req));
    const live = fetch(req, { cache: 'no-cache' }).catch(() => fetch(req)).then((res) => { put(key, res.clone()); return res; });
    return e.respondWith(Promise.race([live, new Promise((ok) => setTimeout(ok, 4000))])
      .then((res) => res || old().then((hit) => hit || live))
      .catch(old));
  }
  if (isMedia(req.url) && verOf(req.url)) {   // 有版號的媒體才鎖版；同源沒版號的（CDN 失敗備援、本機）走下面「先給存的、背景更新」
    const key = canonicalMediaUrl(req.url);
    return e.respondWith(caches.match(key).then((hit) => hit || net(req, key)));   // 沒存過：抓這一版的網址，存在 v<AV>- 鍵下
  }
  if (cdn || u.searchParams.has('v')) return e.respondWith(caches.match(req).then((hit) => hit || net(req)));
  e.respondWith(caches.match(req).then((hit) => {   // 沒版號：先給存的，背景更新
    const live = net(req).catch(() => hit);
    if (hit) { e.waitUntil(live); return hit; }
    return live;
  }));
});
