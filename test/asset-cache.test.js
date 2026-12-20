// 美術與音訊獨立快取版號測試（BRAWL-20261220-086）：直接載入真實 sw.js 驗證五種快取行為。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const swCode = fs.readFileSync(path.resolve(__dirname, '..', 'sw.js'), 'utf8');
const ORIGIN = 'https://maybefishs.github.io';
const CDN_BASE = 'https://cdn.jsdelivr.net/gh/maybefishs/xinghong-brawl';

function makeEnv({ v, av, initial = {}, onFetch } = {}) {
  const store = new Map(Object.entries(initial).map(([u, entry]) => [
    u,
    typeof entry === 'string'
      ? new Response(entry, { status: 200, headers: { 'Content-Type': 'text/plain' } })
      : entry,
  ]));
  const fetches = [];
  const listeners = {};
  const cacheObj = {
    keys: async () => [...store.keys()].map((u) => new Request(u)),
    delete: async (req) => store.delete(typeof req === 'string' ? req : req.url),
    put: async (req, res) => { store.set(typeof req === 'string' ? req : req.url, res); },
    match: async (req) => {
      const k = typeof req === 'string' ? req : req.url;
      const r = store.get(k);
      return r ? r.clone() : undefined;
    },
    add: async (u) => {
      const r = await mockFetch(u);
      if (r.ok) store.set(u, r);
    },
  };
  const caches = {
    open: async () => cacheObj,
    match: async (req) => cacheObj.match(req),
  };
  const mockFetch = async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    fetches.push({ url: req.url, mode: req.mode, range: req.headers.get('range') });
    if (onFetch) return onFetch(req);
    return new Response('net:' + req.url, { status: 200 });
  };
  const self = {
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  const loc = `${ORIGIN}/xinghong-brawl/sw.js?v=${v}${av ? `&av=${av}` : ''}`;
  const ctx = vm.createContext({
    URL,
    Request,
    Response,
    Headers,
    location: new URL(loc),
    self,
    caches,
    fetch: mockFetch,
    setTimeout,
  });
  vm.runInContext(swCode, ctx, { filename: 'sw.js' });

  async function activate() {
    let p;
    listeners.activate({ waitUntil: (x) => { p = x; } });
    await p;
  }
  async function handleFetch(url, opts = {}) {
    const req = new Request(url, opts);
    let respPromise;
    const waited = [];
    listeners.fetch({
      request: req,
      respondWith: (x) => { respPromise = Promise.resolve(x); },
      waitUntil: (x) => { waited.push(Promise.resolve(x)); },
    });
    const res = respPromise ? await respPromise : undefined;
    await Promise.all(waited);
    await new Promise((ok) => setTimeout(ok, 10));
    return res;
  }
  return { store, fetches, activate, handleFetch };
}

test('1. 僅升程式版號（v=1220p&av=1220o）：清掉舊程式快取，保留 @1220o 媒體與非部署 ?v=2 音樂', async () => {
  const env = makeEnv({
    v: '1220p',
    av: '1220o',
    initial: {
      [`${CDN_BASE}@1220o/js/main.js?v=1220o`]: 'old-js',
      [`${CDN_BASE}@1220o/style.css?v=1220o`]: 'old-css',
      [`${CDN_BASE}@1220o/art/ui/i_banana.webp?v=1220o`]: 'keep-art',
      [`${CDN_BASE}@1220o/maps/map_01.webp`]: 'keep-map',
      [`${CDN_BASE}@1220o/bgm/kart.mp3?v=2`]: 'keep-bgm',
      [`${CDN_BASE}@1220n/art/ui/old.webp?v=1220n`]: 'drop-old-art',
      [`${ORIGIN}/xinghong-brawl/bgm/legacy.mp3?v=2`]: 'keep-local-v2',
    },
  });
  await env.activate();
  const keys = [...env.store.keys()];
  assert.ok(!keys.includes(`${CDN_BASE}@1220o/js/main.js?v=1220o`), '舊 js 應清除');
  assert.ok(!keys.includes(`${CDN_BASE}@1220o/style.css?v=1220o`), '舊 css 應清除');
  assert.ok(!keys.includes(`${CDN_BASE}@1220n/art/ui/old.webp?v=1220n`), '更舊版媒體應清除');
  assert.ok(keys.includes(`${CDN_BASE}@1220o/art/ui/i_banana.webp?v=1220o`), '@1220o 美術應保留');
  assert.ok(keys.includes(`${CDN_BASE}@1220o/maps/map_01.webp`), '@1220o 地圖應保留');
  assert.ok(keys.includes(`${CDN_BASE}@1220o/bgm/kart.mp3?v=2`), '@1220o 音樂應保留');
  assert.ok(keys.includes(`${ORIGIN}/xinghong-brawl/bgm/legacy.mp3?v=2`), '非部署版號 ?v=2 應保留');
});

test('2. 媒體網址正規化：@1220p 地圖直接命中 @1220o 快取，0 次網路請求', async () => {
  const env = makeEnv({
    v: '1220p',
    av: '1220o',
    initial: {
      [`${CDN_BASE}@1220o/maps/map_01.webp`]: 'cached-map',
    },
  });
  const res = await env.handleFetch(`${CDN_BASE}@1220p/maps/map_01.webp`);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'cached-map');
  assert.equal(env.fetches.length, 0);
});

test('3. bgm Range 206：@1220p 音訊切片直接命中 @1220o 整首快取，0 次網路請求', async () => {
  const env = makeEnv({
    v: '1220p',
    av: '1220o',
    initial: {
      [`${CDN_BASE}@1220o/bgm/kart.mp3?v=2`]: new Response(Buffer.from('0123456789'), {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg' },
      }),
    },
  });
  const res = await env.handleFetch(`${CDN_BASE}@1220p/bgm/kart.mp3?v=2`, {
    headers: { Range: 'bytes=2-5' },
  });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get('Content-Range'), 'bytes 2-5/10');
  assert.equal(await res.text(), '2345');
  assert.equal(env.fetches.length, 0);
});

test('4. 升媒體版號（v=1220q&av=1220p）：清除舊 @1220o 媒體與舊 @1220p 程式，保留 @1220p 媒體', async () => {
  const env = makeEnv({
    v: '1220q',
    av: '1220p',
    initial: {
      [`${CDN_BASE}@1220p/js/main.js?v=1220p`]: 'old-js',
      [`${CDN_BASE}@1220o/art/ui/i_banana.webp?v=1220o`]: 'old-art',
      [`${CDN_BASE}@1220o/bgm/kart.mp3?v=2`]: 'old-bgm',
      [`${CDN_BASE}@1220p/art/ui/i_banana.webp?v=1220p`]: 'new-art',
      [`${ORIGIN}/xinghong-brawl/bgm/local.mp3?v=2`]: 'keep-local-v2',
    },
  });
  await env.activate();
  const keys = [...env.store.keys()];
  assert.ok(!keys.includes(`${CDN_BASE}@1220p/js/main.js?v=1220p`), '舊程式應清除');
  assert.ok(!keys.includes(`${CDN_BASE}@1220o/art/ui/i_banana.webp?v=1220o`), '舊 @1220o 美術應清除');
  assert.ok(!keys.includes(`${CDN_BASE}@1220o/bgm/kart.mp3?v=2`), '舊 @1220o 音樂應清除');
  assert.ok(keys.includes(`${CDN_BASE}@1220p/art/ui/i_banana.webp?v=1220p`), '新 @1220p 美術應保留');
  assert.ok(keys.includes(`${ORIGIN}/xinghong-brawl/bgm/local.mp3?v=2`), '非部署版號應保留');
});

test('5. 新檔尚未打在 @AV（404）：以 CORS 探測 @1220o 失敗後退回原始網址並寫入快取', async () => {
  const env = makeEnv({
    v: '1220p',
    av: '1220o',
    onFetch: (req) => {
      if (req.url.includes('@1220o/')) return new Response('missing', { status: 404 });
      return new Response('fresh-from-1220p', { status: 200 });
    },
  });
  const orig = `${CDN_BASE}@1220p/art/ui/brand-new.webp`;
  const res = await env.handleFetch(orig);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'fresh-from-1220p');
  assert.equal(env.fetches.length, 2);
  assert.equal(env.fetches[0].url, `${CDN_BASE}@1220o/art/ui/brand-new.webp`);
  assert.equal(env.fetches[0].mode, 'cors');
  assert.equal(env.fetches[1].url, orig);
  assert.ok(env.store.has(orig), '退回成功後應以原始網址寫入快取');
  assert.ok(!env.store.has(`${CDN_BASE}@1220o/art/ui/brand-new.webp`), '404 不應寫入快取');
});

test('6. 同源沒版號的媒體（CDN 失敗備援、本機）：先給存的、背景更新，之後拿到新版', async () => {
  let body = 'v1';
  const env = makeEnv({ v: '1220p', av: '1220o', onFetch: () => new Response(body, { status: 200 }) });
  const url = `${ORIGIN}/xinghong-brawl/maps/map_01.webp`;
  assert.equal(await (await env.handleFetch(url)).text(), 'v1');
  body = 'v2';
  assert.equal(await (await env.handleFetch(url)).text(), 'v1', '第二次先給存的');
  assert.equal(await (await env.handleFetch(url)).text(), 'v2', '背景已更新');
});

test('7. @AV 沒有的新檔退回原始網址存過後，下次直接用快取（不再每次 404 再抓）', async () => {
  const env = makeEnv({
    v: '1220p', av: '1220o',
    onFetch: (req) => (req.url.includes('@1220o/') ? new Response('missing', { status: 404 }) : new Response('fresh', { status: 200 })),
  });
  const orig = `${CDN_BASE}@1220p/art/ui/brand-new.webp`;
  await env.handleFetch(orig);
  const n = env.fetches.length;
  const res = await env.handleFetch(orig);
  assert.equal(await res.text(), 'fresh');
  assert.equal(env.fetches.length, n, '第二次 0 次網路請求');
});