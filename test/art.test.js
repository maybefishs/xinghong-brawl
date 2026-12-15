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
