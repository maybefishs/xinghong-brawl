// 美術與音訊獨立快取版號測試（BRAWL-20261220-086）：直接載入真實 sw.js 驗證五種快取行為。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const swCode = fs.readFileSync(path.resolve(__dirname, '..', 'sw.js'), 'utf8');
const ORIGIN = 'https://maybefishs.github.io';
const cdn = (ver) => `https://v${ver}-xinghong-cdn.xinghong-brawl.workers.dev`;   // Cloudflare：網址開頭 v<版號>-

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
    fetches.push({ url: req.url, mode: req.mode, range: req.headers.get('range'), cache: init?.cache });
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
  async function handleFetch(url, { nav, ...opts } = {}) {   // nav：開網頁（規格不准自己造 navigate，只好改屬性）
    const req = new Request(url, opts); if (nav) Object.defineProperty(req, 'mode', { value: 'navigate' });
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

test('1. 僅升程式版號（v=1220p&av=1220o）：清掉舊程式快取，保留 v1220o- 媒體與非部署 ?v=2 音樂', async () => {
  const env = makeEnv({
    v: '1220p',
    av: '1220o',
    initial: {
      [`${cdn('1220o')}/js/main.js?v=1220o`]: 'old-js',
      [`${cdn('1220o')}/style.css?v=1220o`]: 'old-css',
      [`${cdn('1220o')}/art/ui/i_banana.webp?v=1220o`]: 'keep-art',
      [`${cdn('1220o')}/maps/map_01.webp`]: 'keep-map',
      [`${cdn('1220o')}/bgm/kart.mp3?v=2`]: 'keep-bgm',
      [`${cdn('1220n')}/art/ui/old.webp?v=1220n`]: 'drop-old-art',
      [`${ORIGIN}/xinghong-brawl/bgm/legacy.mp3?v=2`]: 'keep-local-v2',
    },
  });
  await env.activate();
  const keys = [...env.store.keys()];
  assert.ok(!keys.includes(`${cdn('1220o')}/js/main.js?v=1220o`), '舊 js 應清除');
  assert.ok(!keys.includes(`${cdn('1220o')}/style.css?v=1220o`), '舊 css 應清除');
  assert.ok(!keys.includes(`${cdn('1220n')}/art/ui/old.webp?v=1220n`), '更舊版媒體應清除');
  assert.ok(keys.includes(`${cdn('1220o')}/art/ui/i_banana.webp?v=1220o`), 'v1220o- 美術應保留');
  assert.ok(keys.includes(`${cdn('1220o')}/maps/map_01.webp`), 'v1220o- 地圖應保留');
  assert.ok(keys.includes(`${cdn('1220o')}/bgm/kart.mp3?v=2`), 'v1220o- 音樂應保留');
  assert.ok(keys.includes(`${ORIGIN}/xinghong-brawl/bgm/legacy.mp3?v=2`), '非部署版號 ?v=2 應保留');
});

test('2. 媒體網址正規化：v1220p- 地圖直接命中 v1220o- 快取，0 次網路請求', async () => {
  const env = makeEnv({
    v: '1220p',
    av: '1220o',
    initial: {
      [`${cdn('1220o')}/maps/map_01.webp`]: 'cached-map',
    },
  });
  const res = await env.handleFetch(`${cdn('1220p')}/maps/map_01.webp`);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'cached-map');
  assert.equal(env.fetches.length, 0);
});

test('3. bgm Range 206：v1220p- 音訊切片直接命中 v1220o- 整首快取，0 次網路請求', async () => {
  const env = makeEnv({
    v: '1220p',
    av: '1220o',
    initial: {
      [`${cdn('1220o')}/bgm/kart.mp3?v=2`]: new Response(Buffer.from('0123456789'), {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg' },
      }),
    },
  });
  const res = await env.handleFetch(`${cdn('1220p')}/bgm/kart.mp3?v=2`, {
    headers: { Range: 'bytes=2-5' },
  });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get('Content-Range'), 'bytes 2-5/10');
  assert.equal(await res.text(), '2345');
  assert.equal(env.fetches.length, 0);
});

test('4. 升媒體版號（v=1220q&av=1220p）：清除舊 v1220o- 媒體與舊 v1220p- 程式，保留 v1220p- 媒體', async () => {
  const env = makeEnv({
    v: '1220q',
    av: '1220p',
    initial: {
      [`${cdn('1220p')}/js/main.js?v=1220p`]: 'old-js',
      [`${cdn('1220o')}/art/ui/i_banana.webp?v=1220o`]: 'old-art',
      [`${cdn('1220o')}/bgm/kart.mp3?v=2`]: 'old-bgm',
      [`${cdn('1220p')}/art/ui/i_banana.webp?v=1220p`]: 'new-art',
      [`${ORIGIN}/xinghong-brawl/bgm/local.mp3?v=2`]: 'keep-local-v2',
    },
  });
  await env.activate();
  const keys = [...env.store.keys()];
  assert.ok(!keys.includes(`${cdn('1220p')}/js/main.js?v=1220p`), '舊程式應清除');
  assert.ok(!keys.includes(`${cdn('1220o')}/art/ui/i_banana.webp?v=1220o`), '舊 v1220o- 美術應清除');
  assert.ok(!keys.includes(`${cdn('1220o')}/bgm/kart.mp3?v=2`), '舊 v1220o- 音樂應清除');
  assert.ok(keys.includes(`${cdn('1220p')}/art/ui/i_banana.webp?v=1220p`), '新 v1220p- 美術應保留');
  assert.ok(keys.includes(`${ORIGIN}/xinghong-brawl/bgm/local.mp3?v=2`), '非部署版號應保留');
});

test('5. 沒存過的媒體：抓這一版的網址（Cloudflare v1220p-），存在 v<AV>- 鍵下，換程式版號後直接命中', async () => {
  const env = makeEnv({ v: '1220p', av: '1220o', onFetch: () => new Response('fresh-from-1220p', { status: 200 }) });
  const orig = `${cdn('1220p')}/art/ui/brand-new.webp`;
  const res = await env.handleFetch(orig);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'fresh-from-1220p');
  assert.equal(env.fetches.length, 1);
  assert.equal(env.fetches[0].url, orig, '直接抓這一版，不去探 v<AV>-（那一份可能已不在）');
  assert.ok(env.store.has(`${cdn('1220o')}/art/ui/brand-new.webp`), '以 v<AV>- 鍵存');
  const env2 = makeEnv({ v: '1220q', av: '1220o', initial: Object.fromEntries(env.store) });
  assert.equal(await (await env2.handleFetch(`${cdn('1220q')}/art/ui/brand-new.webp`)).text(), 'fresh-from-1220p');
  assert.equal(env2.fetches.length, 0, '換程式版號 0 次網路請求');
});

test('5b. bgm Range 沒存過、CDN 回 200 整首：SW 自己切 206，並存進 v<AV>- 鍵', async () => {
  const env = makeEnv({ v: '1220p', av: '1220o', onFetch: () => new Response(Buffer.from('0123456789'), { status: 200, headers: { 'Content-Type': 'audio/mpeg' } }) });
  const res = await env.handleFetch(`${cdn('1220p')}/bgm/boss.mp3`, { headers: { Range: 'bytes=0-3' } });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get('Content-Range'), 'bytes 0-3/10');
  assert.equal(await res.text(), '0123');
  assert.equal(env.fetches[0].mode, 'cors');
  assert.ok(env.store.has(`${cdn('1220o')}/bgm/boss.mp3`));
});

test('5c. CDN 媒體用 cors 抓（<img> 沒寫 crossorigin 也存得進快取）', async () => {
  const env = makeEnv({ v: '1220p', av: '1220o' });
  await env.handleFetch(`${cdn('1220p')}/art/ui/cover.webp?v=1220o`, { mode: 'no-cors' });
  assert.equal(env.fetches[0].mode, 'cors');
  assert.ok(env.store.has(`${cdn('1220o')}/art/ui/cover.webp?v=1220o`));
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

test('7. 舊 jsDelivr 快取：啟用新版時整批清掉', async () => {
  const env = makeEnv({ v: '1221e', av: '1221d', initial: {
    'https://cdn.jsdelivr.net/gh/maybefishs/xinghong-brawl@1221d/art/ui/i_banana.webp?v=1221d': 'old-cdn',
    [`${cdn('1221d')}/art/ui/i_banana.webp?v=1221d`]: 'keep',
  } });
  await env.activate();
  const keys = [...env.store.keys()];
  assert.ok(!keys.some((k) => k.includes('jsdelivr')), 'jsDelivr 的都清掉');
  assert.ok(keys.includes(`${cdn('1221d')}/art/ui/i_banana.webp?v=1221d`), 'Cloudflare v<AV>- 美術保留');
});

test('8. 首頁：看過新版就不會變回舊版，換網址、網路卡住、離線都一樣', async () => {
  assert.doesNotMatch(swCode.match(/addEventListener\('activate'[\s\S]*?\n\}\)\(\)\)\);/)[0], /fetch\(/, '啟用時不能等網路，會擋住整頁');
  let ver = 'G', dead = false; const base = ORIGIN + '/xinghong-brawl/';
  const env = makeEnv({ v: '1226h', av: '1223b', initial: { [base + '?openExternalBrowser=1']: 'F' }, onFetch: async () => { if (dead) throw new Error('離線'); return new Response(ver, { status: 200 }); } });
  const open = async (url) => (await env.handleFetch(url, { nav: 1 })).text();
  assert.equal(await open(base), 'G'); assert.equal(env.fetches.at(-1).cache, 'no-cache', '不能用瀏覽器留的 10 分鐘舊頁');
  dead = true;
  for (const x of ['', 'index.html', '?openExternalBrowser=1', 'index.html?openExternalBrowser=1#1234']) assert.equal(await open(base + x), 'G', x);
});
