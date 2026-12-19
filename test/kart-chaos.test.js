// 玩命關頭混亂版（docs/DESIGN_CHARTER.md 第一階段）：node --test test/kart-chaos.test.js
const test = require('node:test'), assert = require('node:assert');
const seedRandom = (a) => { Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
seedRandom(1);
global.window = global; global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
require('../js/data.js'); require('../js/game.js'); require('../js/ai.js'); require('../js/kart-chaos.js');
const { K } = Q;

// 一整場電腦對跑：真人席也交給電腦，回傳狀態與每格觀察
const race = (seed, car = 'walker', watch) => {
  seedRandom(seed);
  const team = [{ slot: 0, c: 0, cpu: true }, { slot: 1, c: 1, cpu: true }];
  const s = Q.chaos.init(Q.newChapter(team, 0, {}), { seed, car }), m = {}, seen = [];
  for (let i = 0; i < 60 * 240 && !s.over; i++) {
    const inp = {}; for (const f of s.fighters) inp[f.slot] = Q.ai(s, f.slot, (m[f.slot] = m[f.slot] || Q.aiNew('ref')));
    Q.step(s, inp); seen.push(...s.events.map((e) => e.k)); s.events = [];
    if (watch) watch(s);
  }
  return { s, seen };
};

test('劇情／經典狂飆不帶混亂版', () => {
  const s = Q.newChapter([{ slot: 0, c: 0, cpu: true }], 0, {});
  assert.equal(s.cx, undefined);
  assert.ok(s.fighters.every((f) => f.car === undefined));
});

test('一整場：預警、預算、連鎖深度、食物上限、全部完賽、快照不帶導演內部', () => {
  const D = Q.KDIR, kinds = new Set();
  let maxFood = 0, maxLive = 0;
  for (const seed of [11, 22, 33, 44]) {
    const { s } = race(seed, 'walker', (s) => {
      maxFood = Math.max(maxFood, s.cx.food.length); maxLive = Math.max(maxLive, s.cx.ev.filter((e) => e.dep === 0).length);
      for (const e of s.cx.ev) assert.ok(e.t0 - e.born >= Q.KEVENTS[e.k].warn - 1e-9, '預警不足 ' + e.k);
    });
    assert.ok(s.over, 'race ends ' + seed);
    const roots = s.cx.clog.filter((l) => l.from === -1 && l.k in Q.KEVENTS);
    roots.forEach((l) => kinds.add(l.k));
    assert.ok(roots.length >= 3 && roots.length <= D.perRace, `seed ${seed} 事件數 ${roots.length}`);
    assert.ok(s.cx.clog.every((l) => l.dep <= D.chainDepth), '連鎖深度');
    assert.ok(s.fighters.every((f) => f.fin > 0 || f.prog > Q.trackPath.finish - 0.35 * Q.trackPath.L), `seed ${seed} 有車卡住：` + s.fighters.map((f) => f.car + ':' + f.prog.toFixed(0)).join(' '));
    const snap = Q.snapshot(s);
    for (const k of ['"rs"', '"clog"', '"ccd"', '"caff"', '"chains"']) assert.ok(!snap.includes(k), '快照不該帶 ' + k);
    assert.ok(JSON.parse(snap).cx.ev, '快照帶事件給客戶端畫');
  }
  assert.deepEqual([...kinds].sort(), Object.keys(Q.KEVENTS).sort(), '三種事件都出現過');
  assert.ok(maxFood <= D.foodMax && maxLive <= D.live);
});

test('同種子同輸入完全重現，不同種子不同', () => {
  const a = race(5).s, b = race(5).s, c = race(6).s;
  const sig = (s) => JSON.stringify([s.cx.clog, s.fighters.map((f) => [f.place, f.prog.toFixed(3)])]);
  assert.equal(sig(a), sig(b));
  assert.notEqual(JSON.stringify(a.cx.clog), JSON.stringify(c.cx.clog));
});

// 單車小實驗：把車放在第一圈直線上，直接操作規則
const lab = (car, opt = {}) => {
  seedRandom(9);
  const s = Q.chaos.init(Q.newChapter([{ slot: 0, c: 0 }], 0, {}), { seed: 3, car });
  s.intro = 0; s.cx.next = 1e9;   // 關掉導演，只測規則
  for (const f of s.fighters) if (f.slot !== 0) Object.assign(f, { gone: true });
  const f = s.fighters.find((x) => x.slot === 0), p = Q.trackPt(opt.at ?? 60, 0);
  Object.assign(f, { x: p.x, z: p.z, y: p.y, gy: p.y, h: p.h, ti: p.i, prog: opt.at ?? 60, v: opt.v ?? 0 });
  const run = (n, bits) => { for (let i = 0; i < n; i++) { Q.step(s, { 0: typeof bits === 'function' ? bits(i) : bits }); s.events = []; } };
  return { s, f, run };
};

test('步輪車：踩到沒體力會喘、變慢；放開會回；衝刺花體力', () => {
  const { f, run } = lab('walker');
  run(60 * 8, K.U);
  assert.ok(f.pant > 0 || f.sta < 30, '一直踩會掉體力 ' + f.sta.toFixed(0));
  run(60 * 6, 0);
  assert.ok(f.sta > 90, '放開回體力 ' + f.sta.toFixed(0));
  const before = f.sta; run(1, K.U | K.V);
  assert.ok(f.sta <= before - Q.VEHICLES.walker.sta.sprint + 1 && f.boost > 0, '衝刺');
});

test('山豬：野性被豬肉拉、收韁不受影響；吃到加速', () => {
  const turn = (wild) => {
    const { s, f, run } = lab('boar', { v: 12 });
    f.wild = wild;
    const p = Q.trackPt(f.prog + 10, 5); s.cx.food.push({ x: p.x, y: p.y, z: p.z, t1: 1e9, src: -1 });
    const h0 = f.h; run(20, K.U);
    return Math.abs(Math.atan2(Math.sin(f.h - h0), Math.cos(f.h - h0)));
  };
  assert.ok(turn(1) > 0.1, '野性會轉向肉');
  assert.ok(turn(0) < 0.02, '收韁不轉');
  const { s, f, run } = lab('boar', { v: 10 });
  const p = Q.trackPt(f.prog + 3, 0); s.cx.food.push({ x: p.x, y: p.y, z: p.z, t1: 1e9, src: -1 });
  let boosted = false; run(90, (i) => { if (f.boost > 0) boosted = true; return K.U; });
  assert.ok(boosted && s.cx.food.length === 0, '吃掉並加速');
});

test('臨檢：超速被攔、照限速沒事；哨音讓附近山豬暴衝（連鎖有記錄）', () => {
  const E = Q.KEVENTS.police, lim = E.limit * Q.KART.vmax;
  const setup = (v) => {
    const L = lab('kart', { v });
    const b = L.s.fighters.find((x) => x.slot !== 0);
    const q = Q.trackPt(L.f.prog - 6, 3);
    Object.assign(b, { gone: false, car: 'boar', x: q.x, z: q.z, y: q.y, gy: q.y, h: q.h, ti: q.i, prog: L.f.prog - 6, v: 0, wild: 1, bolt: 0, cprev: 0 });
    L.s.cx.ev.push({ id: 99, k: 'police', s: L.f.prog + 3, lat: 9, x: 0, y: 0, z: 0, born: 0, t0: 0, t1: 1e9, dep: 0, from: -1, who: 0, side: 1, pass: [] });
    return { ...L, b };
  };
  const fast = setup(lim + 4); fast.run(30, K.U);
  assert.ok(fast.s.cx.clog.some((l) => l.k === 'stop' && l.who === 0), '超速被攔');
  const bolt = fast.s.cx.clog.find((l) => l.k === 'bolt');
  assert.ok(bolt && bolt.from === 99 && bolt.dep === 1, '山豬暴衝記起因');
  const slow = setup(lim - 3); slow.run(30, (i) => i % 2 ? K.U : 0);
  assert.ok(!slow.s.cx.clog.some((l) => l.k === 'stop'), '照限速沒事');
});

test('攔停優先：被攔的山豬不會自己暴衝、步輪車不能用衝刺或咖啡脫身', () => {
  const E = Q.KEVENTS.police, lim = E.limit * Q.KART.vmax;
  for (const car of ['boar', 'walker']) {
    const { s, f, run } = lab(car, { v: lim + 5 });
    f.it = 'coffee';
    s.cx.ev.push({ id: 98, k: 'police', s: f.prog + 2, lat: 9, x: 0, y: 0, z: 0, born: 0, t0: 0, t1: 1e9, dep: 0, from: -1, who: 0, side: 1, pass: [] });
    run(20, K.U);
    assert.ok(f.hold > 0 && !(f.bolt > 0), car + ' 被攔、沒暴衝');
    run(20, (i) => K.U | (i % 2 ? K.V | K.A : 0));
    assert.ok(f.v < 3 && f.it === 'coffee', car + ' 攔停中按衝刺／道具無效 v=' + f.v.toFixed(1));
  }
});

test('連鎖第二層：暴衝山豬撞倒三寶記 dep 2，山豬不打轉；打轉中不被肉拉', () => {
  const { s, f, run } = lab('boar', { v: 15 });
  f.bolt = 1; f.boltDep = 1; f.boltFrom = 50;
  const p = Q.trackPt(f.prog + 6, 0);
  s.cx.ev.push({ id: 51, k: 'sanbao', s: f.prog + 6, lat: 0.5, x: p.x, y: p.y, z: p.z, born: 0, t0: 0, t1: 1e9, dep: 0, from: -1, who: 0, side: 1, pass: [] });
  run(40, K.U);
  const fall = s.cx.clog.find((l) => l.k === 'fall');
  assert.ok(fall && fall.dep === 2 && fall.from === 50 && !(f.spin > 0), JSON.stringify(s.cx.clog));
  const L = lab('boar', { v: 12 });
  const q = Q.trackPt(L.f.prog + 10, 5); L.s.cx.food.push({ x: q.x, y: q.y, z: q.z, t1: 1e9, src: -1 });
  L.f.spin = 1; const before = Q.chaos.input(L.s, L.f, 0);
  assert.equal(before & (K.L | K.R), 0, '打轉中不轉向');
});

test('連鎖上限：深度超過就不再連鎖', () => {
  const { s } = lab('kart');
  assert.ok(Q.chaos.chainOK(s, Q.KDIR.chainDepth));
  assert.ok(!Q.chaos.chainOK(s, Q.KDIR.chainDepth + 1));
  for (let i = 0; i < Q.KDIR.chainPerMin; i++) Q.chaos.chain(s, 'x', -1, 1, 0);
  assert.ok(!Q.chaos.chainOK(s, 1), '每分鐘上限');
});

test('卡住救援：按著油門 4 秒不動就拖回路中央', () => {
  const { s, f } = lab('kart');
  const p = Q.trackPt(f.prog, 5.5); Object.assign(f, { x: p.x, z: p.z });
  for (let i = 0; i < 60 * 5; i++) { f.v = 0; f.boost = 0; Q.chaos.step(s, { 0: K.U }); }
  assert.ok(s.cx.clog.some((l) => l.k === 'tow'), '拖吊');
  assert.ok(Math.abs(Q.trackNear(f.x, f.z, f.ti).lat) < 0.5, '回到中央');
});

test('選單規則：網址優先、本機沿用、未知載具當卡丁車、種子不影響規則', () => {
  const r = (q, saved) => Q.chaos.rule(new URLSearchParams(q), saved);
  assert.equal(r('', null), '', '沒選過＝經典');
  assert.equal(r('', ''), '', '選過經典');
  assert.equal(r('', 'boar'), 'boar', '重新整理沿用上次選的');
  assert.equal(r('', 'nope'), 'kart');
  assert.equal(r('chaos=1', ''), 'kart', '網址只寫 chaos');
  assert.equal(r('chaos=1&car=walker', 'boar'), 'walker', '網址優先');
  assert.equal(r('chaos=1&car=nope', ''), 'kart');
  assert.equal(r('chaos=1&car=constructor', ''), 'kart', '原型鍵不算載具');
  assert.equal(r('', 'toString'), 'kart');
  assert.equal(r('seed=5', 'walker'), 'walker', '只有種子不改規則');
  assert.equal(r('seed=5', ''), '');
});

test('線上相容：混亂版房要每位真人回報同一版 Q.chaos.V，舊版（沒回報）不能開局；房主與電腦不算', () => {
  const V = Q.chaos.V;
  assert.ok(Q.chaos.ok([{ slot: 0 }, { slot: 1, chaos: V }]));
  assert.ok(!Q.chaos.ok([{ slot: 0 }, { slot: 1 }]), '舊版客戶端');
  assert.ok(!Q.chaos.ok([{ slot: 0 }, { slot: 1, chaos: V }, { slot: 2, chaos: V - 1 }]), '版本不同');
  assert.ok(Q.chaos.ok([{ slot: 0 }, { slot: 2, cpu: true }]), '電腦');
  assert.ok(Q.chaos.ok([{ slot: 0 }]));
  assert.ok(V >= 2 && !Q.chaos.ok([{ slot: 0 }, { slot: 1, chaos: 1 }]), '第 1 版不會送 {t:car}（不能自己選載具）也算舊版');
});

test('合法載具名：只認字串、Q.VEHICLES 自己的鍵（房主驗證客戶端 {t:car} 用）', () => {
  for (const k of Object.keys(Q.VEHICLES)) assert.ok(Q.chaos.isCar(k), k);
  for (const k of ['', 'nope', 'constructor', 'toString', '__proto__', ['kart'], { toString: () => 'kart' }, 1, null, undefined]) assert.ok(!Q.chaos.isCar(k), String(k));
});

test('大廳每人選載具：開局照房主驗證過的 by 寫進每台車並隨快照送出；沒選的用預設、非法值當卡丁車、電腦對手照輪用', () => {
  const team = [{ slot: 0, c: 0 }, { slot: 1, c: 1 }, { slot: 2, c: 2, cpu: true }];
  const carOf = (s) => Object.fromEntries(s.fighters.map((f) => [f.slot, f.car]));
  const base = carOf(Q.chaos.init(Q.newChapter(team, 0, {}), { seed: 7, car: 'boar' }));
  assert.deepEqual([base[0], base[1], base[2]], ['boar', 'boar', 'boar'], '沒有 by：全隊用房主選單那台（舊行為）');
  const s = Q.chaos.init(Q.newChapter(team, 0, {}), { seed: 7, car: 'boar', by: { 0: 'kart', 1: 'walker', 2: undefined } });
  const got = carOf(s);
  assert.deepEqual([got[0], got[1], got[2]], ['kart', 'walker', 'boar'], '房主、客戶端各自的；電腦隊友沒選用預設');
  const rivals = (c) => Object.entries(c).filter(([k]) => k >= 4);
  assert.ok(rivals(got).length >= 3);
  assert.deepEqual(rivals(got), rivals(base), '電腦對手輪用不受影響');
  assert.equal(s.fighters.find((f) => f.slot === 1).sta, Q.VEHICLES.walker.sta.max, '步輪車開局體力滿');
  assert.deepEqual(JSON.parse(Q.snapshot(s)).fighters.map((f) => f.car), s.fighters.map((f) => f.car), '客戶端從快照拿到每台車');
  const bad = carOf(Q.chaos.init(Q.newChapter(team, 0, {}), { car: 'walker', by: { 0: 'constructor', 1: 'nope' } }));
  assert.deepEqual([bad[0], bad[1], bad[2]], ['kart', 'kart', 'walker'], '非法值當卡丁車');
});
