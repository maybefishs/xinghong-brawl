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
