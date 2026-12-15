const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../js/world/contract.js');
require('../js/world/art.js');
const art = Q.WorldArt;
const draft = { name: '鹿港巡遊鏡', intent: 'survey', budget: 4, cost: { wood: 3, stone: 1 } };
function surface() {
  const pixels = Array(32 * 32);
  const ctx = {
    clearRect() { pixels.fill(null); },
    fillRect(x, y, w, h) {
      assert.match(this.fillStyle, /^#[a-f0-9]{6}$/);
      assert.ok([x,y,w,h].every(Number.isSafeInteger));
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 32 && y + h <= 32);
      for (let row = y; row < y + h; row++) pixels.fill(this.fillStyle, 32*row + x, 32*row + x + w);
    }
  };
  return { pixels, getContext: name => name === '2d' && ctx };
}

test('星鴻物語預覽、登錄、交易及重連可重建相同外觀，僅成本與公開設計影響種子', () => {
  const stored = { ...draft, id: 'def:123', version: 1, firstAt: 1234, creator: 'private' };
  const a = art.plan(draft);
  assert.ok(Object.isFrozen(a));
  assert.deepEqual(art.plan(JSON.parse(JSON.stringify(stored))), a);
  assert.equal(a.material, 'wood');
  assert.equal(art.plan({ ...stored, cost: { stone: 3, wood: 1 } }).material, 'stone');
  const c = surface();
  assert.equal(art.render(c, draft), true);
  const first = c.pixels.slice();
  // Guard against the next outline segment erasing the whole grip.
  assert.ok(first.includes(Q.WORLD_V1.materialTraits.wood.color));
  assert.equal(art.render(c, stored), true);
  assert.deepEqual(c.pixels, first);
  assert.equal(c.width,32);
  assert.equal(c.height,32);
  assert.equal(JSON.stringify(a).includes(stored.creator), false);
});

test('七種分類、17 組接點變體及所有動畫影格均在畫布內，變化不只換色', () => {
  const variants = new Map();
  assert.deepEqual(art.categories, ['tool','weapon','building','furniture','vehicle','person','monster']);
  for (const category of art.categories) {
    for (const intent of Q.WORLD_V1.intents) {
      for (let i = 0; i < 12; i++) {
        const p = art.plan({ ...draft, intent, name: '尋路' + i }, category);
        assert.ok(p);
        variants.set(p.base + '/' + p.part, p);
      }
    }
  }
  assert.equal(variants.size, 17);
  const shapes = new Set();
  for (const p of variants.values()) {
    const c = surface();
    const frames = new Set();
    for (let t = 0; t < 4; t++) {
      assert.equal(art.draw(c,p,t), true);
      assert.ok(c.pixels.filter(Boolean).length >= 100);
      assert.ok(new Set(c.pixels).size >= 7);
      if (!t) shapes.add(c.pixels.map(v => v ? '1' : '0').join(''));
      frames.add(JSON.stringify(c.pixels));
    }
    assert.ok(frames.size > 1, p.base + '/' + p.part);
  }
  assert.ok(shapes.size >= 10);
});

test('不相容零件、未知版本、非法尺寸皆回退，不殘留舊像素', () => {
  const p = art.plan(draft), c = surface();
  for (const changed of [{v:2},{seed:-1},{material:'url()'},{category:'__proto__'},{base:'toString'},{part:'tile'}]) {
    assert.ok(art.draw(c,p));
    assert.equal(art.draw(c,{...p,...changed}),false);
    assert.ok(c.pixels.every(v => v === null));
  }
  assert.equal(art.draw(c,p,4),false);
  assert.equal(art.render({},draft),false);
  assert.equal(art.plan(draft,'__proto__'),null);
  for (const invalid of [{name:''},{version:3},{budget:0},{intent:'x'},{cost:{wood:1.1,stone:2.9}}])
    assert.equal(art.plan({...draft,...invalid}),null);
});

test('美術需求僅排入去重過的局部參數，重啟保留、超額拒絕、無儲存仍可繪製', () => {
  let raw;
  const store = { getItem: () => raw, setItem: (_,data) => {raw=data;} };
  const q = art.createQueue(store), p = art.plan(draft);
  assert.equal(q.request({...p,private:'private'}),true);
  assert.equal(q.request(p),false);
  assert.equal(q.request({...p,part:'gilt'}),false);
  assert.doesNotMatch(raw,/private|鹿港|data:image/);
  for (let i = 0; i < 63; i++) assert.ok(q.request({...p,seed:i}));
  assert.equal(q.request({...p,seed:99}),false);
  const next = art.createQueue(store);
  assert.equal(next.list().length,64);
  next.list()[0].seed = 0;
  assert.equal(next.resolve(p),true);
  assert.equal(art.createQueue(store).list().length,63);
  raw = 'not-json';
  assert.deepEqual(art.createQueue(store).list(),[]);
  const memory = art.createQueue({setItem(){throw new Error('full');}});
  assert.equal(memory.request(p),true);
  assert.deepEqual(memory.list(),[p]);
  assert.ok(art.draw(surface(),p));
});

test('擴充台灣在地部件庫（7 類 20 底座 37 變體）全數通過四格一致性驗證與非法選項拒收', () => {
  const cat = art.catalog();
  assert.deepEqual(Object.keys(cat), art.categories);
  let totalBases = 0, totalVariants = 0;
  const shapes = new Set();
  for (const category of art.categories) {
    assert.ok(cat[category].length >= 2, category);
    assert.equal(cat[category][0].default, true, category);
    for (const entry of cat[category]) {
      totalBases++;
      const intent = category === 'tool' ? entry.base : 'survey';
      for (const part of entry.parts) {
        totalVariants++;
        const p = art.plan({ ...draft, intent, name: '彰化模組_' + entry.base + '_' + part }, category, { base: entry.base, part });
        assert.ok(p, category + '/' + entry.base + '/' + part);
        assert.equal(p.base, entry.base);
        assert.equal(p.part, part);
        const res = art.validateAll(p);
        assert.equal(res.ok, true, category + '/' + entry.base + '/' + part + ' failed: ' + JSON.stringify(res));
        const c = surface();
        assert.equal(art.draw(c, p, 0), true);
        shapes.add(art.fingerprint(p, 0));
      }
    }
  }
  assert.equal(totalBases, 20);
  assert.equal(totalVariants, 37);
  assert.ok(shapes.size >= 30, 'expected diverse silhouettes, got ' + shapes.size);
  // 工具類別不可透過 opts.base 覆寫伺服器核定用途；非法 base/part 必須拒絕
  assert.equal(art.plan(draft, 'tool', { base: 'visit' }), null);
  assert.equal(art.plan(draft, 'building', { base: '__proto__' }), null);
  assert.equal(art.plan(draft, 'building', { base: 'temple', part: 'tile' }), null);
  assert.equal(art.validate({ ...art.plan(draft), v: 2 }, 0).ok, false);
  assert.equal(art.validate(art.plan(draft), 9).ok, false);
});

test('有界點陣快取支援重複繪製命中、雜湊去重與上限淘汰，不改變像素輸出', () => {
  art.clearCache();
  assert.deepEqual(art.cacheStats(), { size: 0, limit: 256, hits: 0, misses: 0 });
  const p = art.plan(draft, 'building', { base: 'temple', part: 'swallowtail' });
  const c1 = surface(), c2 = surface();
  assert.equal(art.draw(c1, p, 0), true);
  const s1 = art.cacheStats();
  assert.equal(s1.size, 1);
  assert.equal(s1.misses, 1);
  assert.equal(s1.hits, 0);
  assert.equal(art.draw(c2, JSON.parse(JSON.stringify(p)), 0), true);
  const s2 = art.cacheStats();
  assert.equal(s2.hits, 1);
  assert.deepEqual(c2.pixels, c1.pixels);
  const h1 = art.fingerprint(p, 0);
  assert.match(h1, /^[a-f0-9]{8}$/);
  assert.equal(art.fingerprint({ ...p, seed: p.seed }, 0), h1);

  // 驗證快取容量上限（<= 256）不會隨大量組合無限膨脹
  for (let i = 0; i < 300; i++) {
    art.fingerprint({ ...p, seed: (p.seed + i) >>> 0 }, i % 4);
  }
  const s3 = art.cacheStats();
  assert.ok(s3.size <= s3.limit && s3.size === 256, 'cache exceeded bound: ' + s3.size);
  art.clearCache();
  assert.equal(art.cacheStats().size, 0);
});

test('統一視覺解析介面涵蓋靜態白名單、七類模組與四種世界事件徽章，並拒收外部網址', () => {
  assert.deepEqual(art.eventTypes, ['market', 'trail', 'harvest', 'festival']);
  assert.deepEqual(art.resolveVisual({ kind: 'static', asset: 'town/tra.png' }), { source: 'static', asset: 'town/tra.png' });
  assert.equal(art.resolveVisual({ kind: 'static', asset: 'https://evil.example/x.png' }), null);
  assert.equal(art.resolveVisual({ kind: 'static', asset: '../secret.png' }), null);
  assert.equal(art.resolveVisual({ kind: 'tool', name: '無成本工具' }), null);

  const b = art.resolveVisual({ kind: 'building', name: '鹿港新茶館', base: 'temple', part: 'glazed' });
  assert.equal(b.source, 'modular');
  assert.equal(b.plan.base, 'temple');
  assert.equal(b.plan.part, 'glazed');
  assert.equal(art.drawVisual(surface(), b, 0), true);

  for (const eventType of art.eventTypes) {
    const ev = art.resolveVisual({ kind: 'event', eventType, name: '彰化' + eventType });
    assert.equal(ev.source, 'emblem');
    assert.match(ev.hash, /^[a-f0-9]{8}$/);
    const frames = new Set();
    for (let f = 0; f < 4; f++) {
      const c = surface();
      assert.equal(art.drawVisual(c, ev, f), true);
      assert.ok(c.pixels.filter(Boolean).length >= 250);
      assert.ok(new Set(c.pixels).size >= 6);
      frames.add(JSON.stringify(c.pixels));
    }
    assert.ok(frames.size >= 2, 'event emblem should animate: ' + eventType);
  }
  assert.equal(art.resolveVisual({ kind: 'event', eventType: 'hack', name: 'x' }), null);
});

test('執行期有界精靈圖集快取支援內容雜湊去重、LRU 槽位淘汰與零越界寫入', () => {
  const atlasSurface = (w, h) => {
    const pixels = Array(w * h).fill(null);
    const ctx = {
      clearRect(x, y, rw, rh) {
        assert.ok(x >= 0 && y >= 0 && x + rw <= w && y + rh <= h);
        for (let r = y; r < y + rh; r++) pixels.fill(null, r * w + x, r * w + x + rw);
      },
      fillRect(x, y, rw, rh) {
        assert.match(this.fillStyle, /^#[a-f0-9]{6}$/);
        assert.ok(x >= 0 && y >= 0 && rw > 0 && rh > 0 && x + rw <= w && y + rh <= h);
        for (let r = y; r < y + rh; r++) pixels.fill(this.fillStyle, r * w + x, r * w + x + rw);
      }
    };
    return { width: w, height: h, pixels, getContext: n => n === '2d' && ctx };
  };
  const surf = atlasSurface(64, 64); // 2x2 = 4 slots
  const atlas = art.createAtlas({ cols: 2, rows: 2, canvas: surf });
  const v1 = art.resolveVisual({ kind: 'event', eventType: 'market', name: '市集A' });
  const v2 = art.resolveVisual({ kind: 'event', eventType: 'trail', name: '探路B' });
  const v3 = art.resolveVisual({ kind: 'event', eventType: 'harvest', name: '豐收C' });
  const v4 = art.resolveVisual({ kind: 'event', eventType: 'festival', name: '慶典D' });
  const v5 = art.resolveVisual({ kind: 'building', name: '鹿港古廟', base: 'temple', part: 'swallowtail' });

  const s1 = atlas.acquire(v1, 0);
  const s1Again = atlas.acquire(v1, 0);
  assert.equal(s1.reused, false);
  assert.equal(s1Again.reused, true);
  assert.equal(s1Again.slot, s1.slot);

  atlas.acquire(v2, 0);
  atlas.acquire(v3, 0);
  atlas.acquire(v4, 0);
  assert.equal(atlas.stats().used, 4);
  assert.equal(atlas.stats().evictions, 0);

  // 第 5 項進場應淘汰最久未用的 v1 槽位（因 v2/v3/v4 較新）
  const s5 = atlas.acquire(v5, 0);
  assert.equal(s5.reused, false);
  assert.equal(s5.slot, s1.slot);
  assert.equal(atlas.stats().used, 4);
  assert.equal(atlas.stats().evictions, 1);
  assert.equal(atlas.acquire(null, 0), null);
  atlas.clear();
  assert.equal(atlas.stats().used, 0);
});
