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
  for (let i = 0; i < 60 * 400 && !s.over; i++) {   // 2026-12-20 速度表放慢（步輪車 3／8），整場可能超過 4 分鐘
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
    const { s } = race(seed, 'kart', (s) => {   // 跟正式一樣從卡丁車出發，路上吃盲盒變坐騎
      maxFood = Math.max(maxFood, s.cx.food.length); maxLive = Math.max(maxLive, s.cx.ev.filter((e) => e.dep === 0).length);
      for (const e of s.cx.ev) assert.ok(e.t0 - e.born >= Q.KEVENTS[e.k].warn - 1e-9, '預警不足 ' + e.k);
    });
    assert.ok(s.over, 'race ends ' + seed);
    const roots = s.cx.clog.filter((l) => l.from === -1 && Q.KEVENTS[l.k]?.pri > 0);   // 導演抽的（8+9 攔轎另外算）
    roots.forEach((l) => kinds.add(l.k));
    assert.ok(roots.length >= 3 && roots.length <= D.perRace, `seed ${seed} 事件數 ${roots.length}`);
    assert.ok(s.cx.clog.every((l) => l.dep <= D.chainDepth), '連鎖深度');
    // 2026-12-20 速度表：步輪車只有 3 格、神轎 5 格，騎到慢坐騎的車第一名完賽 25 秒後還差很遠是正常的；這裡只擋「卡住不動」
    assert.ok(s.fighters.every((f) => f.fin > 0 || f.prog > Q.trackPath.finish * 0.5), `seed ${seed} 有車卡住：` + s.fighters.map((f) => f.car + ':' + f.prog.toFixed(0)).join(' '));
    const snap = Q.snapshot(s);
    for (const k of ['"rs"', '"clog"', '"ccd"', '"caff"', '"chains"']) assert.ok(!snap.includes(k), '快照不該帶 ' + k);
    assert.ok(JSON.parse(snap).cx.ev, '快照帶事件給客戶端畫');
  }
  assert.deepEqual([...kinds].sort(), Object.keys(Q.KEVENTS).filter((k) => Q.KEVENTS[k].pri > 0).sort(), '導演的三種事件都出現過');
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
  if (!opt.mb) s.cx.mb = [];   // 坐騎盲盒只在測它的時候放（不然開過去會變身）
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

test('一版玩命關頭：大家（含電腦）從普通卡丁車出發；兩排坐騎盲盒放在安全街道、離道具箱夠遠', () => {
  const team = [{ slot: 0, c: 0 }, { slot: 1, c: 1 }, { slot: 2, c: 2, cpu: true }];
  const s = Q.chaos.init(Q.newChapter(team, 0, {}), { seed: 7 });
  assert.ok(s.fighters.length >= 6 && s.fighters.every((f) => f.car === 'kart'), s.fighters.map((f) => f.car).join());
  const rows = [...new Set(s.cx.mb.map((b) => b.s))], L = Q.trackPath.L;
  assert.equal(rows.length, Q.KMOUNT.at.length, '兩排');
  assert.equal(s.cx.mb.length, rows.length * Q.KMOUNT.lat.length, '每排三個');
  for (const r of rows) {
    assert.ok(Q.chaos.safe(r, 8), '安全路段 ' + r);
    assert.ok(Q.TRACK.boxes.every((b) => Math.abs(r - b.at * L) > 24), '離道具箱夠遠 ' + r);
  }
  assert.ok(JSON.parse(Q.snapshot(s)).cx.mb.length === s.cx.mb.length, '快照帶盲盒給客戶端畫');
  assert.equal(Q.chaos.init(Q.newChapter(team, 0, {}), { car: 'walker' }).fighters.find((f) => f.slot === 0).car, 'walker', '網址 ?car= 測試用');
});

test('吃到坐騎盲盒：變另一種坐騎、體力滿；3 秒內不再變；盒子過一陣子才長回來；整場電腦都會吃到', () => {
  const { s, f, run } = lab('kart', { mb: 1 });
  const b = s.cx.mb[0], at = (j) => { const B = s.cx.mb[j], p = Q.trackPt(B.s, Q.KMOUNT.lat[j % 3]); Object.assign(f, { x: p.x, z: p.z, y: p.y, gy: p.y, h: p.h, ti: p.i, prog: B.s, v: 0 }); };
  at(0); run(1, 0);
  assert.ok(Q.KMOUNT.mounts.includes(f.car), '變坐騎 ' + f.car);
  assert.ok(b.t > 0 && s.cx.clog.some((l) => l.k === 'mount' && l.who === 0), '盒子被吃、有記錄');
  if (f.car === 'walker') assert.equal(f.sta, Q.VEHICLES.walker.sta.max);
  const first = f.car;
  at(1); run(1, 0);
  assert.equal(f.car, first, '3 秒內碰到旁邊的盒子不再變');
  run(60 * 3, 0); at(1); run(1, 0);
  assert.ok(f.car !== first && Q.KMOUNT.mounts.includes(f.car), '冷卻後再吃：換成另一種');
  run(Math.round(60 * (Q.KMOUNT.respawn - 3.2)), 0);
  assert.ok(b.t > 0, '還沒長回來');
  run(60, 0); assert.equal(b.t, 0, '長回來');
  const n = race(17, 'kart').s.cx.clog.filter((l) => l.k === 'mount').length;
  assert.ok(n >= 4, '整場吃到 ' + n + ' 次');
});

test('線上相容：混亂版房要每位真人回報同一版 Q.chaos.V，舊版（沒回報）不能開局；房主與電腦不算', () => {
  const V = Q.chaos.V;
  assert.ok(Q.chaos.ok([{ slot: 0 }, { slot: 1, chaos: V }]));
  assert.ok(!Q.chaos.ok([{ slot: 0 }, { slot: 1 }]), '舊版客戶端');
  assert.ok(!Q.chaos.ok([{ slot: 0 }, { slot: 1, chaos: V }, { slot: 2, chaos: V - 1 }]), '版本不同');
  assert.ok(Q.chaos.ok([{ slot: 0 }, { slot: 2, cpu: true }]), '電腦');
  assert.ok(Q.chaos.ok([{ slot: 0 }]));
  assert.ok(V >= 4 && !Q.chaos.ok([{ slot: 0 }, { slot: 1, chaos: 3 }]), '第 3 版（沒有神轎、信徒、8+9）也算舊版');
});

test('合法載具名：只認字串、Q.VEHICLES 自己的鍵（網址 ?car= 用）', () => {
  for (const k of Object.keys(Q.VEHICLES)) assert.ok(Q.chaos.isCar(k), k);
  for (const k of ['', 'nope', 'constructor', 'toString', '__proto__', ['kart'], { toString: () => 'kart' }, 1, null, undefined]) assert.ok(!Q.chaos.isCar(k), String(k));
});

test('限速時速 60', () => {
  assert.equal(Math.round(Q.KEVENTS.police.limit * Q.KART.vmax * 3.6), 60);
});

test('神轎：比步輪車快、比山豬慢、沒體力；看到信徒油門到底、方向搶不回來，到了信徒離開、神轎加速', () => {
  const V = Q.VEHICLES;
  assert.ok(V.jiao.vmax > V.walker.vmax && V.jiao.vmax < V.boar.vmax && !V.jiao.sta);
  assert.ok(Q.KMOUNT.mounts.includes('jiao'));
  const { s, f, run } = lab('jiao', { v: 10 });
  const p = Q.trackPt(f.prog + 14, 5); s.cx.pray = [{ s: f.prog + 14, side: 1, x: p.x, y: p.y, z: p.z, t: 0 }];
  const h0 = f.h; run(10, K.R);   // 玩家一直往右，信徒在左邊
  assert.ok(f.rush === 1, '衝向信徒');
  assert.ok(Math.atan2(Math.sin(f.h - h0), Math.cos(f.h - h0)) > 0.02, '往信徒那邊轉、右轉沒用');
  let blessed = false; run(150, (i) => { if (s.cx.pray[0].t > 0 && !blessed) { blessed = f.boost > 0; } return 0; });
  assert.ok(s.cx.pray[0].t > 0 && blessed && s.cx.clog.some((l) => l.k === 'bless'), '到了：信徒離開、加速');
  assert.equal(Q.chaos.input(s, f, K.R) & K.R, K.R, '信徒離開後方向還給玩家');
});

test('8+9 攔轎：神轎開近民生地下道才排人牆；撞到人被迫停下、從空隙過去沒事；其他載具不受影響', () => {
  const E = Q.KEVENTS.gang, s0 = Q.kartUnder.s0;
  const go = (car, lat) => {
    const L = lab(car, { at: s0 - 100, v: 0 });
    L.run(1, 0);
    const e = L.s.cx.ev.find((x) => x.k === 'gang');
    if (!e) return { ...L, e };
    const m = e.men.find((x) => x.r === 0), q = Q.trackPt(e.s - 3, lat ?? m.lat);
    Object.assign(L.f, { x: q.x, z: q.z, y: q.y, gy: q.y, h: q.h, ti: q.i, prog: e.s - 3, v: 8 });
    L.s.t = Math.max(L.s.t, e.t0);
    L.run(30, K.U);
    return { ...L, e };
  };
  assert.ok(!go('kart').e, '其他載具開近不會排人牆');
  const hit = go('jiao');
  assert.equal(hit.e.men.length, 6, '六個人');
  assert.ok(hit.f.hold > 0 && hit.s.cx.clog.some((l) => l.k === 'block'), '撞到被攔');
  const row0 = hit.e.men.filter((m) => m.r === 0).map((m) => m.lat).sort((a, b) => a - b);
  const row1 = hit.e.men.filter((m) => m.r === 1).map((m) => m.lat);
  const gap = (row0[0] + row0[1]) / 2;   // 第一排的空隙；第二排剛好有人的話往旁邊找
  const clear = [gap, (row0[1] + row0[2]) / 2].find((g) => row1.every((v) => Math.abs(v - g) > E.r + 0.6));
  if (clear !== undefined) { const ok = go('jiao', clear); assert.ok(!ok.s.cx.clog.some((l) => l.k === 'block'), '從空隙過去沒事'); }
  const L = lab('jiao', { at: s0 - 100 }); L.run(1, 0); L.f.prog += 200; L.run(1, 0); L.f.prog = s0 - 100; L.run(1, 0);
  assert.equal(L.s.cx.ev.filter((x) => x.k === 'gang').length, 1, '同一圈只排一次');
});

test('三處行穿線每圈共享、遠走近跑，碰撞只攔當事車 1.2 秒，落地後不重複處罰', () => {
  const { s, f, run } = lab('kart', { at: 60 });
  assert.equal(s.cx.cross.length, 3);
  for (const p of s.cx.cross) {
    assert.ok(Q.chaos.safe(p.s, 4));
    assert.ok(Q.kartBoxes.every(b => Math.hypot(b.x-Q.trackPt(p.s).x,b.z-Q.trackPt(p.s).z)>15));
    f.prog = Q.trackPath.L + p.s - 55;
    Q.chaos.crosswalk(s,p);
    const walk = p.speed;
    f.prog += 40; Q.chaos.crosswalk(s,p);
    assert.ok(walk > 0 && p.speed > walk);
  }
  const p = s.cx.cross[0], a = Q.trackPt(p.s);
  Object.assign(f, a, { ti:a.i, prog:p.s, gy:a.y, v:19, boost:1 });
  p.lat = 0;
  f.fly = 2; Q.chaos.crosswalk(s,p); assert.equal(p.fellAt,undefined);
  f.fly = 0; run(1,K.U);
  assert.equal(p.hitBy,0);
  const x = f.x, z = f.z;
  run(70,K.D | K.V);
  assert.equal(f.v,0); assert.equal(f.x,x); assert.equal(f.z,z);
  const remote = JSON.parse(Q.snapshot(s)).cx.cross[0];
  assert.equal(remote.hitBy,0); assert.ok(remote.fellAt != null);
  run(12,K.U); assert.ok(f.v>0);
  run(110,K.U); assert.equal(p.fellAt,undefined);
});

test('三寶沿道路法線橫切，緊鄰車受牽連，遠車與騰空車不受影響，不連續命中', () => {
  const { s, f } = lab('kart',{at:110});
  const other = s.fighters.filter(a=>a!==f);
  for (const [i,lat] of [-2.4,-5,2.4].entries()) Object.assign(other[i],Q.trackPt(110,lat),{gone:false,fly:i===2?2:0,v:14});
  const e = { k:'sanbao', s:110, side:1, lat:4, speed:6, t0:0, dep:0, pass:[], id:55 };
  const start=Q.trackPt(e.s,e.lat);
  for(let j=0;j<45 && !e.down;j++) Q.chaos.sanbao(s,e);
  assert.ok(Math.abs((e.x-start.x)*Math.sin(start.h)+(e.z-start.z)*Math.cos(start.h))<1e-6);
  assert.equal(e.hitBy,0); assert.ok(e.down && f.spin>0 && other[0].spin>0);
  assert.ok(!other[1].spin && !other[2].spin);
  const speed=other[0].v;
  Q.chaos.sanbao(s,e); assert.equal(other[0].v,speed);
  assert.equal(e.hit.length,2);
});

test('坡度依方向影響速度，放油門回滑，四種載具都能再起步', () => {
  for (const car of Object.keys(Q.VEHICLES)) {
    const up=lab(car,{at:196,v:1});
    up.run(60,0); assert.ok(up.f.v < -1 && up.f.prog < 196, car);
    up.run(80,K.U); assert.ok(up.f.v>0,car);
  }
  const values = [196,40,456].map(at=>{
    const a=lab('kart',{at,v:20}); a.run(20,K.U); return a.f.v;
  });
  assert.ok(values[0]<values[1] && values[1]<values[2],String(values));
  const reverse=lab('kart',{at:196}); reverse.f.h+=Math.PI;
  reverse.run(30,0); assert.ok(reverse.f.v>0);
  const flat=lab('kart',{at:40}); flat.run(30,0); assert.equal(flat.f.v,0);
});

test('獨立賽保留觀戰至最後一台或期限，不改先完賽的名次',()=>{
  const {s,f,run}=lab('kart',{at:Q.trackPath.finish-.04,v:10});
  const b=s.fighters.find(a=>a!==f); b.gone=false;
  run(180,0); assert.equal(f.place,1); assert.ok(f.fin && !s.over);
  b.gone=true; run(150,0); assert.ok(s.over); assert.equal(f.place,1);
});
