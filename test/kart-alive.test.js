// 活賽道生態、護欄開口避車彎與空間音樂測試（BRAWL-20261221-089）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

global.window = global;
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
require('../js/data.js');
require('../js/game.js');
require('../js/ai.js');
require('../js/kart-chaos.js');
require('../js/kart-powers.js');
require('../js/kart-alive.js');

const root = path.resolve(__dirname, '..');
const { K } = Q;

const lab = (car = 'kart', opt = {}) => {
  const s = Q.chaos.init(Q.newChapter([{ slot: 0, c: opt.c ?? 0 }], 0, {}), { seed: opt.seed ?? 5, car });
  s.intro = 0; s.cx.next = 1e9; s.cx.mb = [];
  for (const f of s.fighters) if (f.slot !== 0) Object.assign(f, { gone: true });
  const f = s.fighters.find((x) => x.slot === 0);
  const p = Q.trackPt(opt.at ?? 86, opt.lat ?? 0);
  Object.assign(f, { x: p.x, z: p.z, y: p.y, gy: p.y, h: p.h, ti: p.i, prog: opt.at ?? 86, v: opt.v ?? 0 });
  const run = (n, bits) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      Q.step(s, { 0: typeof bits === 'function' ? bits(i) : bits });
      out.push(...s.events);
      s.events = [];
    }
    return out;
  };
  return { s, f, run };
};

test('路肩凸出避車彎已清空（bays = []，保持路面淨空）', () => {
  assert.deepEqual(Q.TRACK.bays, []);
});

test('路邊事件不再插在護欄線上（police/food/sanbao/camera 等皆在 |lat| < 7.6m 內）', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const s = Q.chaos.init(Q.newChapter([{ slot: 0, c: 0, cpu: true }, { slot: 1, c: 1, cpu: true }], 0, {}), { seed, car: 'kart' });
    s.intro = 0;
    const m = {};
    for (let i = 0; i < 60 * 60 && !s.over; i++) {
      const inp = {};
      for (const f of s.fighters) inp[f.slot] = Q.ai(s, f.slot, (m[f.slot] = m[f.slot] || Q.aiNew('ref')));
      Q.step(s, inp);
      for (const e of s.cx.ev) {
        seen.add(e.k);
        if (['police', 'food', 'sanbao', 'campaign', 'delivery', 'garbage', 'camera'].includes(e.k)) {
          assert.ok(Math.abs(e.lat) <= 7.55, `${e.k} lat=${e.lat.toFixed(2)} 貼近或穿過護欄`);
        }
      }
      s.events = [];
    }
    if (['police', 'food', 'sanbao', 'campaign', 'delivery', 'firecracker', 'garbage', 'camera'].every((k) => seen.has(k))) break;
  }
  for (const k of ['police', 'food', 'sanbao', 'campaign', 'delivery', 'firecracker', 'garbage', 'camera']) {
    assert.ok(seen.has(k), `缺少事件 ${k}`);
  }
  assert.ok(!Q.KEVENTS.wedding, 'wedding 事件應已移除');
});

test('5 種新街邊活事件：預警、利用、連鎖上限皆正確', () => {
  // 1. campaign：貼尾流 0.8s 得凍蒜加速 + 噪音驚動山豬
  {
    const L = lab('kart', { at: 80, v: 5.5 });
    const b = L.s.fighters.find((x) => x.slot !== 0);
    const bp = Q.trackPt(88, 3);
    Object.assign(b, { gone: false, car: 'boar', x: bp.x, z: bp.z, y: bp.y, gy: bp.y, h: bp.h, ti: bp.i, prog: 88, v: 0, wild: 1, bolt: 0 });
    const ep = Q.trackPt(88, -6.1);
    L.s.cx.ev.push({ id: 1, k: 'campaign', s: 88, lat: -6.1, x: ep.x, y: ep.y, z: ep.z, h: ep.h, born: 0, t0: 0, t1: 1e9, dep: 0, from: -1, who: 0, side: -1, pass: [] });
    const evs = L.run(60, 0);
    assert.ok(evs.some((e) => e.k === 'kvote'), '貼尾流應獲得凍蒜加持');
    assert.ok(b.bolt > 0, '大聲公應驚動附近山豬暴衝');
  }
  // 2. delivery：步輪車經過獲熱肉圓回滿體力；無敵牛牛撞翻掉 2 份餐點
  {
    const L = lab('walker', { at: 100, v: 1 });
    L.f.sta = 10; L.f.pant = 1.5;
    const ep = Q.trackPt(101, 2);
    L.s.cx.ev.push({ id: 2, k: 'delivery', s: 101, lat: 2, speed: 0, x: ep.x, y: ep.y, z: ep.z, h: ep.h, born: 0, t0: 0, t1: 1e9, dep: 0, from: -1, who: 0, side: 1, pass: [] });
    const evs = L.run(10, 0);
    assert.equal(L.f.sta, Q.VEHICLES.walker.sta.max, '步輪車應回滿體力');
    assert.equal(L.f.pant, 0, '應解除喘氣');
    assert.ok(evs.some((e) => e.k === 'kbao'));

    const N = lab('kart', { at: 100, v: 10 });
    N.f.kinv = 3;
    const np = Q.trackPt(100, 0);
    N.s.cx.ev.push({ id: 3, k: 'delivery', s: 100, lat: 0, speed: 0, x: np.x, y: np.y, z: np.z, h: np.h, born: 0, t0: 0, t1: 1e9, dep: 0, from: -1, who: 0, side: 1, pass: [] });
    N.run(5, 0);
    assert.ok(N.s.cx.food.length >= 2, '無敵撞翻外送員應掉落 2 份餐點');
  }
  // 3. firecracker：神轎犁炮無敵加速 + 驚動山豬
  {
    const L = lab('jiao', { at: 120, v: 8 });
    const b = L.s.fighters.find((x) => x.slot !== 0);
    const bp = Q.trackPt(124, 3);
    Object.assign(b, { gone: false, car: 'boar', x: bp.x, z: bp.z, y: bp.y, gy: bp.y, h: bp.h, ti: bp.i, prog: 124, v: 0, wild: 1, bolt: 0 });
    const ep = Q.trackPt(120, 0);
    L.s.cx.ev.push({ id: 4, k: 'firecracker', s: 120, lat: 0, x: ep.x, y: ep.y, z: ep.z, h: ep.h, born: 0, t0: 0, t1: 1e9, dep: 0, from: -1, who: 0, side: 1, pass: [] });
    const evs = L.run(5, 0);
    assert.ok(L.f.kinv >= 2 && L.f.boost >= 1.5, '神轎犁炮應觸發無敵＋加速');
    assert.ok(b.bolt > 0 && evs.some((e) => e.k === 'kcrack'));
  }
  // 4. garbage：擦撞掉落塑膠袋軟障礙
  {
    const L = lab('kart', { at: 130, v: 4 });
    const ep = Q.trackPt(130, 0.5);
    L.s.cx.ev.push({ id: 5, k: 'garbage', s: 130, lat: 0.5, x: ep.x, y: ep.y, z: ep.z, h: ep.h, born: 0, t0: 0, t1: 1e9, dep: 0, from: -1, who: 0, side: 1, pass: [] });
    L.run(5, 0);
    assert.equal(L.s.cx.bags.length, 1, '擦撞垃圾車應掉落 1 個紅白塑膠袋');
  }
  // 5. camera：固定式測速照相（限速 80 km/h）：<=80 安全通過、>80 定格＋camFlash（絕不觸發 blind「全車包膜」）
  {
    const ep = Q.trackPt(170, 6);
    const Ok = lab('kart', { at: 170, v: 20 }); // 72 km/h <= 80
    Ok.s.cx.ev.push({ id: 6, k: 'camera', s: 170, lat: 6, x: ep.x, y: ep.y, z: ep.z, h: ep.h, born: 0, t0: 0, t1: 1e9, dep: 0, from: -1, who: 0, side: 1, pass: [] });
    const evOk = Ok.run(3, 0);
    assert.ok(evOk.some((e) => e.k === 'kcam_ok'), '72 km/h 應安全通過測速照相');
    assert.ok(!(Ok.f.stopUntil > Ok.s.t) && !(Ok.f.camFlash > 0));

    const Fast = lab('kart', { at: 170, v: 24 }); // 86.4 km/h > 80
    Fast.s.cx.ev.push({ id: 7, k: 'camera', s: 170, lat: 6, x: ep.x, y: ep.y, z: ep.z, h: ep.h, born: 0, t0: 0, t1: 1e9, dep: 0, from: -1, who: 0, side: 1, pass: [] });
    const evFast = Fast.run(3, 0);
    assert.ok(evFast.some((e) => e.k === 'kcam'), '超過 80 km/h 應觸發 kcam');
    assert.ok(Fast.f.stopUntil > Fast.s.t, '超速應短暫定格');
    assert.ok(Fast.f.camFlash > 0, '超速應觸發獨立相機閃光 camFlash');
    assert.ok(!(Fast.f.blind > 0), '測速照相不可設 blind（避免誤觸全車包膜文字）');
  }
});

test('動態圖集大小與廉價振盪器空間音效已完全停用', () => {
  const crowd = fs.statSync(path.join(root, 'art/kart/chaos/crowd-atlas.webp')).size;
  const props = fs.statSync(path.join(root, 'art/kart/chaos/props-atlas.webp')).size;
  const scen  = fs.statSync(path.join(root, 'art/kart/chaos/scenery-atlas.webp')).size;
  assert.ok(crowd <= 160 * 1024, `crowd-atlas.webp ${(crowd / 1024).toFixed(1)} KB > 160 KB`);
  assert.ok(props <= 95 * 1024, `props-atlas.webp ${(props / 1024).toFixed(1)} KB > 95 KB`);
  assert.ok(scen  <= 160 * 1024, `scenery-atlas.webp ${(scen / 1024).toFixed(1)} KB > 160 KB`);
  assert.equal(Q.kartAlive.MAX_VOICES, 0, '廉價振盪器空間音軌應完全停用');
  assert.equal(Object.keys(Q.kartAlive.THEMES).length, 0);
  const aliveSrc = fs.readFileSync(path.join(root, 'js/kart-alive.js'), 'utf8');
  assert.doesNotMatch(aliveSrc, /duck \? 0\.56/, '不可再壓低主賽車 BGM');
});

test('舊潮店門樓與側邊騎樓已移除、八卦山大佛開光金光加持保留', () => {
  assert.deepEqual(Q.TRACK.shopZones, []);
  assert.deepEqual(Q.TRACK.arcades, []);
  assert.equal(Q.inArcade(610, 7), 0);
  assert.ok(!Q.kartAlive.JEREMY_SHOPS.some((n) => n.includes('星鴻')), '不可再放重複的星鴻社宅小店');

  // 八卦山大佛開光加持：金光時段 (t=7.0) 於山頂跳台區 (s=362) 領取 kbuddha（每圈限一次）
  assert.equal(Q.chaos.buddhaPhase(1.0), 0);
  assert.equal(Q.chaos.buddhaPhase(4.2), 1);
  assert.equal(Q.chaos.buddhaPhase(7.0), 2);
  const B = lab('jiao', { at: 362, v: 10 });
  B.s.t = 7.0;
  const ev2 = B.run(3, K.U);
  assert.ok(ev2.some((e) => e.k === 'kbuddha'), '神轎沐浴大佛金光應觸發 kbuddha');
  assert.ok(B.f.boost >= 1.3);
  const ev3 = B.run(3, K.U);
  assert.ok(!ev3.some((e) => e.k === 'kbuddha'), '同一圈不重複觸發 kbuddha');
});

test('chaos 版本升為 V11，舊版客戶端被阻擋', () => {
  assert.equal(Q.chaos.V, 11);
  assert.ok(!Q.chaos.ok([{ slot: 0 }, { slot: 1, chaos: 10 }]));
  assert.ok(Q.chaos.ok([{ slot: 0 }, { slot: 1, chaos: 11 }]));
});

test('098 狀況出現在車道上；垃圾車邊開邊丟袋子、超車加速、追撞減速', () => {
  // 生成位置：除了測速桿，事件起點都在路面內側（|lat| <= 4.8）
  const seen = new Set();
  for (let seed = 1; seed <= 40 && seen.size < 7; seed++) {
    const s = Q.chaos.init(Q.newChapter([{ slot: 0, c: 0, cpu: true }, { slot: 1, c: 1, cpu: true }], 0, {}), { seed, car: 'kart' });
    s.intro = 0;
    const m = {}, ids = new Set();
    for (let i = 0; i < 60 * 60 && !s.over; i++) {
      const inp = {};
      for (const f of s.fighters) inp[f.slot] = Q.ai(s, f.slot, (m[f.slot] = m[f.slot] || Q.aiNew('ref')));
      Q.step(s, inp);
      for (const e of s.cx.ev) {
        if (ids.has(e.id) || e.k === 'camera' || e.k === 'gang') continue;
        ids.add(e.id); seen.add(e.k);
        assert.ok(Math.abs(e.lat) <= 4.85, `${e.k} 生成在路邊 lat=${e.lat.toFixed(2)}`);
      }
      s.events = [];
    }
  }
  const truck = (L, s, lat) => { const p = Q.trackPt(s, lat); const e = { id: 9, k: 'garbage', s, lat, x: p.x, y: p.y, z: p.z, h: p.h, born: 0, t0: 0, t1: 1e9, dep: 0, from: -1, who: 0, side: 1, pass: [] }; L.s.cx.ev.push(e); return e; };
  const A = lab('kart', { at: 60, v: 0 });
  truck(A, 130, 2.4);
  A.run(60 * 4, 0);
  assert.ok(A.s.cx.bags.length >= 2, `沿路應持續丟垃圾袋（${A.s.cx.bags.length}）`);

  const B = lab('kart', { at: 133, v: 8 });
  const p = Q.trackPt(133, -2.4); Object.assign(B.f, { x: p.x, z: p.z, ti: p.i });
  truck(B, 130, 2.4);
  const eb = B.run(2, 0);
  assert.ok(eb.some((e) => e.k === 'ktrash') && B.f.boost >= 0.8, '從旁邊超過應得加速');

  const C = lab('kart', { at: 130, v: 10 });
  const q = Q.trackPt(130, 2.4); Object.assign(C.f, { x: q.x, z: q.z, ti: q.i });
  truck(C, 130, 2.4);
  const ec = C.run(2, 0);
  assert.ok(ec.some((e) => e.k === 'kbag') && !ec.some((e) => e.k === 'ktrash'), '追撞是減速，不可同時給順風加速');
  assert.ok(C.f.v < 8, `追撞應減速（v=${C.f.v.toFixed(2)}）`);

  // 從後面一路追上同車道的垃圾車：還沒超過它之前不可以發「超車加速」
  for (const v of [8, 18]) {
    const D = lab('kart', { at: 118, v });
    const r = Q.trackPt(118, 2.4); Object.assign(D.f, { x: r.x, z: r.z, ti: r.i });
    const t = truck(D, 130, 2.4);
    for (let i = 0; i < 150; i++) {
      const ev = D.run(1, K.U);
      if (ev.some((e) => e.k === 'ktrash' && e.n === D.f.slot)) assert.ok(D.f.prog > t.s + 1, `v=${v}：還在垃圾車後面就給了超車加速（落後 ${(t.s - D.f.prog).toFixed(1)}）`);
    }
  }
});

test('097 跨草地真捷徑（s=1320→1485）：順暢切入、全速通行、單調進度省 >100m 且經典模式不受影響', () => {
  const sc = Q.kartShortcut;
  assert.ok(sc && sc.s1 === 1320 && sc.s2 === 1485 && sc.len < 60);
  assert.ok(sc.s2 - sc.s1 - sc.len > 100, '真捷徑應實省 >100m');
  const L = lab('kart', { at: sc.s1, lat: sc.side1 * (Q.TRACK.w / 2 - 0.8), v: 18 });
  Object.assign(L.f, { x: sc.A.x, z: sc.A.z, y: sc.A.y, gy: sc.A.y, h: sc.h, v: 18 });
  const evs = [];
  let entered = false, exited = false, minProg = L.f.prog;
  for (let i = 0; i < 60 * 5; i++) {
    const ev = L.run(1, K.U);
    evs.push(...ev);
    if (L.f.sc) entered = true;
    if (entered && !L.f.sc) { exited = true; break; }
    assert.ok(L.f.prog >= minProg - 0.5, `捷徑進度應單調前進 ${L.f.prog} < ${minProg}`);
    minProg = Math.max(minProg, L.f.prog);
  }
  assert.ok(entered, '應能順利切進真捷徑 f.sc=1');
  assert.ok(exited, '應能順利從出口匯回主賽道');
  assert.ok(evs.some((e) => e.k === 'kshortcut'), '應發出 kshortcut 事件');
  assert.ok(L.f.prog >= sc.s2 - 4, `匯出進度應接近 s2=${sc.s2}, 實際=${L.f.prog.toFixed(1)}`);
  assert.ok(L.f.boost > 0, '匯出捷徑應給加速獎勵');
  // 經典模式不開捷徑
  const cl = Q.newKart([{ slot: 0, c: 0 }]);
  cl.fighters = [cl.fighters[0]];
  Object.assign(cl.fighters[0], { x: sc.A.x, z: sc.A.z, y: sc.A.y, gy: sc.A.y, h: sc.h, prog: sc.s1, v: 18 });
  for (let i = 0; i < 30; i++) Q.step(cl, { 0: K.U });
  assert.ok(!cl.fighters[0].sc && !cl.events.some((e) => e.k === 'kshortcut'), '經典模式不可啟用捷徑');
});

test('094 街景合圖、八大潮店配置不侵佔車道、無重複星鴻店與內嵌 R 倒車圖示', () => {
  const streetSz = fs.statSync(path.join(root, 'art/kart/chaos/street.webp')).size;
  assert.ok(streetSz > 50 * 1024 && streetSz <= 480 * 1024, `street.webp ${(streetSz / 1024).toFixed(1)} KB 超出預算`);

  const lots = Q.kartAlive.streetLots();
  assert.ok(lots.length >= 20, `街屋數量過少: ${lots.length}`);
  const shopTiles = new Set(lots.filter((l) => l.tile < 8).map((l) => l.tile));
  assert.equal(shopTiles.size, 8, `8 間夥伴潮店未全數擺放: ${[...shopTiles]}`);
  assert.ok(lots.every((l) => l.s >= 350 || l.s < 0), '起跑大道與前段行政區應保持乾淨不塞小店');
  for (const l of lots) {
    const near = Q.trackNear(l.cx, l.cz);
    const q = Q.trackPt(near.s);
    const dist = Math.hypot(q.x - l.cx, q.z - l.cz);
    assert.ok(dist >= l.radius + 8.8 - 1e-6, `街屋 tile=${l.tile} s=${l.s} 侵佔車道 dist=${dist.toFixed(2)}`);
  }
  for (let i = 0; i < lots.length; i++) {
    for (let j = i + 1; j < lots.length; j++) {
      const a = lots[i], b = lots[j];
      const d = Math.hypot(a.cx - b.cx, a.cz - b.cz);
      assert.ok(d >= a.radius + b.radius - 0.5, `街屋 ${i} 與 ${j} 重疊 d=${d.toFixed(2)}`);
    }
  }

  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const revBlock = html.match(/<button[^>]*class="kRev"[\s\S]*?<\/button>/);
  assert.ok(revBlock, '找不到 .kRev 倒車按鈕');
  assert.match(revBlock[0], /<svg[\s\S]*<\/svg>/, '.kRev 應使用內嵌 SVG');
  assert.doesNotMatch(revBlock[0], /k_brake\.webp/, '.kRev 不應殘留舊圖檔 k_brake.webp');
  assert.match(html, /data-av="1223a"/, '更新 098 後 data-av 應與版號同步為 1223a');
});

test('097 三圈真實電音賽車 MP3 配樂：音檔預算、逐圈切換與 io.js 音量接線', () => {
  for (const f of ['bgm/kart.mp3', 'bgm/kart-rush.mp3', 'bgm/kart-final.mp3']) {
    const sz = fs.statSync(path.join(root, f)).size;
    assert.ok(sz > 200 * 1024 && sz <= 1100 * 1024, `${f} 大小異常: ${(sz / 1024).toFixed(1)} KB`);
  }
  const L = Q.trackPath.L;
  assert.equal(Q.kartAlive.bgmStage({ kart: true }, { prog: 40 }), 'street');
  assert.equal(Q.kartAlive.bgmStage({ kart: true }, { prog: 310 }), 'street');
  assert.equal(Q.kartAlive.bgmStage({ kart: true }, { prog: L + 20 }), 'rush');
  assert.equal(Q.kartAlive.bgmStage({ kart: true }, { prog: L + 700 }), 'rush');
  assert.equal(Q.kartAlive.bgmStage({ kart: true }, { prog: L * 2 + 20 }), 'final');
  assert.equal(Q.kartAlive.bgmStage({ kart: false }, { prog: L * 2 + 20 }), 'street');

  const ioSrc = fs.readFileSync(path.join(root, 'js/io.js'), 'utf8');
  assert.match(ioSrc, /kart:\s*'bgm\/kart\.mp3\?v=4'/, 'BGM.kart 應維持 ?v=4');
  assert.match(ioSrc, /kart:\s*0\.21\b/, 'LOUD.kart 應調校為 0.21');
  assert.match(ioSrc, /kartLoud:\s*LOUD\.kart/, 'Q._audioBus 應提供 kartLoud');

  const aliveSrc = fs.readFileSync(path.join(root, 'js/kart-alive.js'), 'utf8');
  assert.match(aliveSrc, /rush:\s*'bgm\/kart-rush\.mp3\?v=3'/, 'kart-rush.mp3 應升為 ?v=3');
  assert.match(aliveSrc, /final:\s*'bgm\/kart-final\.mp3\?v=3'/, 'kart-final.mp3 應升為 ?v=3');
  assert.match(aliveSrc, /dynLap2Played/, '應有 dynLap2Played 提示旗標');
  assert.match(aliveSrc, /dynGen/, '應保留 dynGen 釋放守衛');
  assert.match(aliveSrc, /needRestore/, '應保留 needRestore 音量還原守衛');
});

test('094 賽道模型：第一圈路面上方沒有舊護欄／草坡，柏油沒有破洞', () => {
  const raw = fs.readFileSync(path.join(root, 'art/kart/scene/changhua.bin'));
  const size = raw.readUInt32LE(4), info = JSON.parse(raw.subarray(8, 8 + size).toString());
  const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), k = Q.TRACK.scale, C = 4, grid = new Map();
  let off = (8 + size + 3) & ~3;
  info.forEach((m, mi) => {
    const c = m.n * 3, pos = new Float32Array(ab, off, c), nrm = new Int8Array(ab, off + c * 4, c); off = (off + c * 4 + c + 3) & ~3;
    if ([35, 39].includes(mi) && m.view !== 'office') for (let n = 1; n < c; n += 3) if (nrm[n] < 0) assert.fail(`路面法向量朝下（mesh ${mi}）`);
    const idx = new Uint32Array(ab, off, m.i); off += m.i * 4;
    if (m.view === 'office') return;
    for (let t = 0; t < idx.length; t += 3) {
      const [A, B, D] = [0, 1, 2].map((j) => { const a = idx[t + j] * 3; return [pos[a] * k, pos[a + 1] * k, pos[a + 2] * k]; });
      const d = (B[2] - D[2]) * (A[0] - D[0]) + (D[0] - B[0]) * (A[2] - D[2]);
      // 098：柏油一律朝上。朝下的面在雙面材質下會打成黑塊，接合處像多出一截路
      if (mi === 35 && (B[2] - A[2]) * (D[0] - A[0]) - (B[0] - A[0]) * (D[2] - A[2]) < -1e-6) assert.fail('柏油有朝下的三角形（mesh 35）');
      if (Math.abs(d) < 1e-6) continue;
      const tri = { A, B, D, d, mi };
      for (let i = Math.floor(Math.min(A[0], B[0], D[0]) / C); i <= Math.floor(Math.max(A[0], B[0], D[0]) / C); i++)
        for (let j = Math.floor(Math.min(A[2], B[2], D[2]) / C); j <= Math.floor(Math.max(A[2], B[2], D[2]) / C); j++) {
          const key = i * 100000 + j;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(tri);
        }
    }
  });
  const column = (x, z) => (grid.get(Math.floor(x / C) * 100000 + Math.floor(z / C)) || []).flatMap(({ A, B, D, d, mi }) => {
    const u = ((B[2] - D[2]) * (x - D[0]) + (D[0] - B[0]) * (z - D[2])) / d;
    const v = ((D[2] - A[2]) * (x - D[0]) + (A[0] - D[0]) * (z - D[2])) / d, w = 1 - u - v;
    return u < -1e-6 || v < -1e-6 || w < -1e-6 ? [] : [{ y: u * A[1] + v * B[1] + w * D[1], mi }];
  });
  const blocked = [], holes = [];
  for (let s = 0; s < Q.trackPath.L; s += 0.5) {
    if (Q.kartZone(s) !== 'street' || Q.kartUnder.under(s, 6)) continue;
    for (let lat = -7.7; lat <= 7.7; lat += 0.35) {
      const p = Q.trackPt(s, lat), col = column(p.x, p.z);
      // 098：路面全寬上方 6 公分以上不可有任何東西（護欄、草坡、路緣）；地下道分隔島是刻意的
      if (col.some((h) => h.y - p.y > (![35, 37, 39].includes(h.mi) && Math.abs(lat) <= 6.5 ? 0.1 : 0.3) && h.y - p.y < 3)) blocked.push(s + '@' + lat.toFixed(2));
      if (Math.abs(lat) <= 6 && !col.some((h) => h.mi === 35 && Math.abs(h.y - p.y) < 0.3)) holes.push(s + '@' + lat.toFixed(2));
    }
  }
  assert.deepEqual(blocked.slice(0, 8), [], '路面上有東西擋著（共 ' + blocked.length + ' 點）');
  assert.deepEqual(holes.slice(0, 8), [], '柏油有破洞（共 ' + holes.length + ' 點）');
});

test('095 V9 台灣四段微氣候、騎樓遮雨、落雷、警察守法獎勵、蛇行三寶、尾流超車與 4 倍空間音訊', () => {
  // 1. 四段氣候邊界
  assert.equal(Q.kartWeather(40), 'sunny');
  assert.equal(Q.kartWeather(360), 'snow');
  assert.equal(Q.kartWeather(650), 'storm');
  assert.equal(Q.kartWeather(1250), 'overcast');
  assert.equal(Q.kartWeather(Q.trackPath.branch + 50), 'office');
  // 2. 雪區黑冰微滑（山豬免疫）
  {
    const L = lab('kart', { at: 330, lat: -1.5, v: 14 });
    assert.ok(L.run(2, K.U).some((e) => e.k === 'kice'));
    const B = lab('boar', { at: 330, lat: -1.5, v: 14 });
    assert.ok(!B.run(2, K.U).some((e) => e.k === 'kice'));
  }
  // 3. 雷雨積水水漂 vs 騎樓遮雨免疫
  {
    const L = lab('kart', { at: 552, lat: -2.6, v: 16 });
    assert.ok(L.run(2, K.U).some((e) => e.k === 'ksplash'));
    const D = lab('kart', { at: 610, lat: 7.4, v: 16 });
    D.s.cx.weatherTest = 1;
    assert.ok(!D.run(2, K.U).some((e) => e.k === 'ksplash'));
  }
  // 4. 確定性落雷：麻痺 / 擦邊充氮 / 嚇山豬
  {
    const L = lab('kart', { at: 650, lat: 0, v: 14 });
    const p = Q.trackPt(650, 0);
    L.s.cx.bolts = [{ id: 88, s: 650, lat: 0, x: p.x, y: p.y, z: p.z, born: 0, t0: 0, t1: 2, struck: false, hit: [], dep: 0 }];
    const ev = L.run(2, K.U);
    assert.ok(ev.some((e) => e.k === 'kthunder') && ev.some((e) => e.k === 'kzap') && L.f.hold > 0);
    const N = lab('kart', { at: 655, lat: 0, v: 14 });
    const pn = Q.trackPt(650, 0);
    N.f.n = 0;
    N.s.cx.bolts = [{ id: 89, s: 650, lat: 0, x: pn.x, y: pn.y, z: pn.z, born: 0, t0: 0, t1: 2, struck: false, hit: [], dep: 0 }];
    assert.ok(N.run(2, K.U).some((e) => e.k === 'kvolt') && N.f.n >= 0.49);
  }
  // 5. 警察守法獎勵 kcop_ok
  {
    const lim = Q.KEVENTS.police.limit * Q.KART.vmax;
    const L = lab('kart', { at: 100, lat: 0, v: lim - 3 });
    L.s.cx.ev.push({ id: 77, k: 'police', s: 100, lat: 5, x: 0, y: 0, z: 0, born: 0, t0: 0, t1: 1e9, dep: 0, from: -1, who: 0, side: 1, pass: [] });
    assert.ok(L.run(2, K.U).some((e) => e.k === 'kcop_ok') && L.f.boost > 0);
  }
  // 6. 高速蛇行三寶（e.weave 向前推進且橫移）
  {
    const L = lab('kart', { at: 110, lat: 0, v: 10 });
    const e = { k: 'sanbao', s: 110, side: 1, lat: 6, speed: 8.4, weave: 1, t0: 0, dep: 0, pass: [], id: 66 };
    for (let i = 0; i < 20; i++) Q.chaos.sanbao(L.s, e);
    assert.ok(e.s > 111 && e.lat < 4, '蛇行三寶應斜向前快速切入');
  }
  // 7. 尾流超車 kslipstream
  {
    const L = lab('kart', { at: 80, lat: 0, v: 16 });
    const front = L.s.fighters.find((x) => x !== L.f);
    const qp = Q.trackPt(88, 0);
    Object.assign(front, { gone: false, fin: 0, x: qp.x, z: qp.z, y: qp.y, gy: qp.y, h: qp.h, ti: qp.i, prog: 88, v: 16 });
    let hit = false;
    for (let i = 0; i < 65; i++) {
      const p0 = Q.trackPt(80, 0), p1 = Q.trackPt(88, 0);
      Object.assign(L.f, { x: p0.x, z: p0.z, y: p0.y, gy: p0.y, prog: 80, v: 16 });
      Object.assign(front, { x: p1.x, z: p1.z, y: p1.y, gy: p1.y, prog: 88, v: 16 });
      if (L.run(1, K.U).some((e) => e.k === 'kslipstream')) { hit = true; break; }
    }
    assert.ok(hit && L.f.boost > 0, '緊跟前車應觸發 kslipstream');
  }
  // 8. world3d.js 路由測速照相 / 真捷徑 / 天氣事件
  const w3 = fs.readFileSync(path.join(root, 'js/world3d.js'), 'utf8');
  for (const k of ['kcam', 'kcam_ok', 'kshortcut', 'kcop_ok', 'kice', 'ksplash', 'kzap', 'kvolt', 'kslipstream']) assert.match(w3, new RegExp(k), 'KEV 應包含 ' + k);
});

test('097 測速照相、角色大看板與景觀建築素材、真捷徑 3D、手機隱藏同機雙人與多人邀請升級', () => {
  for (const [f, maxKb] of [
    ['art/kart/chaos/road-fx-atlas.webp', 280],
    ['art/kart/chaos/speed-cam.webp', 80],
    ['art/kart/chaos/char-billboards-1.webp', 320],
    ['art/kart/chaos/char-billboards-2.webp', 240],
    ['art/kart/chaos/scenery-buildings.webp', 260],
  ]) {
    const sz = fs.statSync(path.join(root, f)).size;
    assert.ok(sz > 8 * 1024 && sz <= maxKb * 1024, `${f} ${(sz / 1024).toFixed(1)} KB 超出 ${maxKb} KB`);
  }
  const aliveSrc = fs.readFileSync(path.join(root, 'js/kart-alive.js'), 'utf8');
  assert.doesNotMatch(aliveSrc, /searchL\s*=\s*new\s*T\.Mesh/, '飛船不應再掛載 42m 巨型黃光錐');
  assert.doesNotMatch(aliveSrc, /buildShopZones3D/, '應已移除潮店門樓建置函式');
  assert.doesNotMatch(aliveSrc, /buildArcadeShortcuts3D/, '應已移除舊側邊騎樓捷徑');
  assert.match(aliveSrc, /buildShortcut3D/, '應有真跨草地捷徑 3D');
  assert.match(aliveSrc, /buildCharacterBillboards3D/, '應有 9 角色專屬大看板');
  assert.match(aliveSrc, /buildRichBuildings3D/, '應有彰化建築立面景觀');

  // 3. 手機隱藏同機雙人（鍵盤）
  const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  const mainSrc = fs.readFileSync(path.join(root, 'js/main.js'), 'utf8');
  assert.match(css, /@media\s*\(pointer:\s*coarse\)\s*\{[^}]*#modeLocal[^}]*display:\s*none/s, '手機 CSS 應隱藏 #modeLocal');
  assert.match(mainSrc, /\$\('#modeLocal'\)\.hidden\s*=\s*!!Q\.isTouch/, '開啟模式選單時應依 Q.isTouch 隱藏 #modeLocal');

  // 4. 大廳第一屏邀請與 pop-ai 按需載入
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.indexOf('id="invite"') < html.indexOf('id="lobbyPick"'), '#invite 應移到 #lobbyPick 之前（第一屏可見）');
  assert.doesNotMatch(html, /src="js\/pop-ai\.js/, 'pop-ai.js 不應再同步載入首頁');
  assert.match(mainSrc, /loadPopAI/, 'main.js 應按需載入 pop-ai.js');
});

test('098 臨檢警車：撞得到但無敵不受影響；在警車那一線不可先誇守法', () => {
  const cop = (L) => { const p = Q.trackPt(130, 3); L.s.cx.ev.push({ id: 11, k: 'police', s: 130, lat: 3, x: p.x, y: p.y, z: p.z, h: p.h, born: 0, t0: 0, t1: 1e9, dep: 0, from: -1, who: 0, side: 1, pass: [] }); };
  const at = (s, lat, v) => { const L = lab('kart', { at: s, v }); const p = Q.trackPt(s, lat); Object.assign(L.f, { x: p.x, z: p.z, ti: p.i }); cop(L); return L; };
  const same = at(129, 3, 14), other = at(129, -3, 14), inv = at(130, 3, 20);
  inv.f.kinv = 5;
  assert.ok(!same.run(1, 0).some((e) => e.k === 'kcop_ok'), '同一線即將撞上，不可誇守法');
  assert.ok(other.run(1, 0).some((e) => e.k === 'kcop_ok'), '換線慢速通過應得守法加速');
  inv.run(2, 0);
  assert.ok(inv.f.v > 15, `無敵不可被警車擋下（v=${inv.f.v.toFixed(1)}）`);
});
