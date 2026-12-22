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

test('護欄避車彎：6 處皆在安全街道、避開地下道/跳台/道具箱/行穿線', () => {
  const L = Q.trackPath.L;
  assert.equal(Q.TRACK.bays.length, 6);
  for (const b of Q.TRACK.bays) {
    assert.ok(b.side === -1 || b.side === 1);
    assert.ok(Q.chaos.safe(b.s - b.len / 2, b.len), `避車彎不安全 s=${b.s}`);
    assert.ok(Q.TRACK.crossings.every((c) => Math.abs(b.s - c) > 16), `避車彎太近行穿線 s=${b.s}`);
    assert.ok(Q.TRACK.boxes.every((bx) => Math.abs(b.s - bx.at * L) > 16), `避車彎太近道具箱 s=${b.s}`);
  }
});

test('路邊事件不再插在護欄線上（police/food/sanbao 皆在 |lat| < 7.6m 內）', () => {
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
        if (['police', 'food', 'sanbao', 'campaign', 'delivery', 'garbage', 'wedding'].includes(e.k)) {
          assert.ok(Math.abs(e.lat) <= 7.55, `${e.k} lat=${e.lat.toFixed(2)} 貼近或穿過護欄`);
        }
      }
      s.events = [];
    }
    if (['police', 'food', 'sanbao', 'campaign', 'delivery', 'firecracker', 'garbage', 'wedding'].every((k) => seen.has(k))) break;
  }
  for (const k of ['police', 'food', 'sanbao', 'campaign', 'delivery', 'firecracker', 'garbage', 'wedding']) {
    assert.ok(seen.has(k), `缺少事件 ${k}`);
  }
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
  // 5. wedding：甩尾/騰空/飛天搶拍頭條 + 凱哥瞬移嚇跌攝影師取消閃光
  {
    const L = lab('kart', { at: 170, v: 10 });
    L.f.khov = 1.5;
    const ep = Q.trackPt(170, 6);
    L.s.cx.ev.push({ id: 6, k: 'wedding', s: 170, lat: 6, x: ep.x, y: ep.y, z: ep.z, h: ep.h, born: 0, t0: 0, t1: 1e9, dep: 0, from: -1, who: 0, side: 1, pass: [] });
    const evs = L.run(3, 0);
    assert.ok(evs.some((e) => e.k === 'kphoto'), '飛天/騰空入鏡應搶拍頭條');

    const kaiIdx = Q.CHARS.findIndex((c) => c.id === 'kai');
    const K2 = lab('kart', { at: 170, c: kaiIdx, v: 10 });
    K2.f.ksa = 0.4;
    K2.s.cx.ev.push({ id: 7, k: 'wedding', s: 170, lat: 6, x: ep.x, y: ep.y, z: ep.z, h: ep.h, born: 0, t0: 0, t1: 1e9, dep: 0, from: -1, who: 0, side: 1, pass: [] });
    const evs2 = K2.run(3, 0);
    assert.ok(evs2.some((e) => e.k === 'kphoto_cancel'), '凱哥瞬移應嚇跌攝影師取消閃光');
  }
});

test('動態圖集大小與空間音樂上限（9 人 + 3 坐騎 + 3 街邊音源、最多 3 音軌）', () => {
  const crowd = fs.statSync(path.join(root, 'art/kart/chaos/crowd-atlas.webp')).size;
  const props = fs.statSync(path.join(root, 'art/kart/chaos/props-atlas.webp')).size;
  const scen  = fs.statSync(path.join(root, 'art/kart/chaos/scenery-atlas.webp')).size;
  assert.ok(crowd <= 160 * 1024, `crowd-atlas.webp ${(crowd / 1024).toFixed(1)} KB > 160 KB`);
  assert.ok(props <= 95 * 1024, `props-atlas.webp ${(props / 1024).toFixed(1)} KB > 95 KB`);
  assert.ok(scen  <= 160 * 1024, `scenery-atlas.webp ${(scen / 1024).toFixed(1)} KB > 160 KB`);
  assert.equal(Q.kartAlive.MAX_VOICES, 3);
  for (const k of ['wen', 'niu', 'geng', 'xin', 'xian', 'ami', 'jing', 'kai', 'qi', 'jiao', 'boar', 'walker', 'garbage', 'campaign', 'firecracker']) {
    assert.ok(Q.kartAlive.THEMES[k]?.notes?.length >= 6, `缺少音效主題 ${k}`);
  }
});

test('八大夥伴潮店（無重複星鴻社宅小店）、彎道騎樓紅磚微捷徑與八卦山大佛開光金光加持', () => {
  assert.deepEqual(Q.kartAlive.JEREMY_SHOPS, [
    '小耕紫微命理館',
    '正宗彰化肉圓',
    '小闲手工豆花',
    '阿米 AI 網咖（附沙發）',
    '靖雯光速代書',
    '牛牛灌酒會館',
    '小昕專業包膜',
    '琪琪重低音網美改裝廠',
  ]);
  assert.ok(!Q.kartAlive.JEREMY_SHOPS.some((n) => n.includes('星鴻')), '不可再放重複的星鴻社宅小店');
  // 1. 騎樓微捷徑：混亂版步輪車切進 s=610, lat=+7.6 紅磚騎樓不撞隱形護欄、回體力並觸發 karcade
  const W = lab('walker', { at: 610, lat: 7.6, v: 6 });
  W.f.sta = 40;
  const ev1 = W.run(4, K.U);
  assert.ok(ev1.some((e) => e.k === 'karcade'), '切進騎樓應觸發 karcade');
  assert.ok(W.f.sta > 55 && W.f.boost > 0, '步輪車鑽騎樓應回體力並獲得微加速');

  // 第二座騎樓同一圈也領得到
  Object.assign(W.f, { arcKey: '1:0', sta: 40 });
  const p2 = Q.trackPt(1380, 7.6);
  Object.assign(W.f, { x: p2.x, z: p2.z, y: p2.y, gy: p2.y, h: p2.h, ti: p2.i, prog: 1380, v: 6 });
  assert.ok(W.run(4, K.U).some((e) => e.k === 'karcade'), '同一圈第二座騎樓應再觸發');

  // 2. 八卦山大佛開光加持：金光時段 (t=7.0) 於山頂跳台區 (s=362) 飛天／騰空／神轎領取 kbuddha（每圈限一次）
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

test('chaos 版本升為 V9，舊版客戶端被阻擋', () => {
  assert.equal(Q.chaos.V, 9);
  assert.ok(!Q.chaos.ok([{ slot: 0 }, { slot: 1, chaos: 8 }]));
  assert.ok(Q.chaos.ok([{ slot: 0 }, { slot: 1, chaos: 9 }]));
});

test('094 V8 八大潮店賽道互動機關：觸發、回饋、冷卻與經典模式不受影響', () => {
  assert.equal(Q.TRACK.shopZones.length, 8);
  // 1. fortune (s=392, t=1.0 -> luckySide=-1)
  {
    const L = lab('kart', { at: 392, lat: -3.5, v: 10 });
    L.s.t = 1.0; L.f.n = 0; L.f.it = '';
    const ev = L.run(2, K.U);
    assert.ok(ev.some((e) => e.k === 'kshop_fortune'), '吉門應觸發 kshop_fortune');
    assert.ok(L.f.n >= 0.59 && (L.f.it === 'coffee' || L.f.it === 'shield'), '吉門應充氮＋給道具');
    const ev2 = L.run(2, K.U);
    assert.ok(!ev2.some((e) => e.k === 'kshop_fortune'), '4 秒冷卻內不重複觸發');
  }
  // 2. steam (s=530, side=-1): walker full sta + clear pant
  {
    const L = lab('walker', { at: 530, lat: -3.0, v: 5 });
    L.f.sta = 12; L.f.pant = 1.8;
    const ev = L.run(2, K.U);
    assert.ok(ev.some((e) => e.k === 'kshop_steam'));
    assert.ok(L.f.sta >= 98, '應回滿體力（扣除單幀油門耗損）: ' + L.f.sta);
    assert.equal(L.f.pant, 0);
  }
  // 3. tofu (s=610, side=+1): straight slows vs drift instant charge
  {
    const S1 = lab('kart', { at: 610, lat: 3.0, v: 14 });
    const v0 = S1.f.v;
    S1.run(10, 0);
    assert.ok(S1.f.v < v0 - 0.5, '直壓糖水帶應微減速');
    const D1 = lab('kart', { at: 610, lat: 3.0, v: 16 });
    D1.f.dr = 1; D1.f.dc = 0;
    const ev = D1.run(1, K.U | K.J | K.L);
    assert.ok(ev.some((e) => e.k === 'kshop_tofu'), '甩尾過糖水帶應觸發 kshop_tofu');
    assert.ok(D1.f.dc >= Q.KART.driftCharge && D1.f.boost >= 0.5);
  }
  // 4. ai (s=695, side=-1): gentle align + nitro charge
  {
    const L = lab('kart', { at: 695, lat: -3.0, v: 14 });
    L.f.n = 0;
    const ev = L.run(5, K.U);
    assert.ok(ev.some((e) => e.k === 'kshop_ai') && L.f.n > 0.02);
  }
  // 5. express (s=795, side=0): >=19.4 m/s triggers, slow does not
  {
    const Slow = lab('kart', { at: 795, lat: 0, v: 10 });
    assert.ok(!Slow.run(2, 0).some((e) => e.k === 'kshop_express'), '低於 70km/h 不觸發測速加速');
    const Fast = lab('kart', { at: 795, lat: 0, v: 20 });
    assert.ok(Fast.run(2, K.U).some((e) => e.k === 'kshop_express') && Fast.f.boost >= 0.8);
  }
  // 6. pub (s=900, side=-1): hop + boost
  {
    const L = lab('kart', { at: 900, lat: -3.0, v: 14 });
    const ev = L.run(2, K.U);
    assert.ok(ev.some((e) => e.k === 'kshop_pub') && L.f.fly === 1 && L.f.boost >= 0.65);
  }
  // 7. wrap (s=1265, side=-1): clears blind/negative fate + boost
  {
    const L = lab('kart', { at: 1265, lat: -3.0, v: 14 });
    Object.assign(L.f, { blind: 2.0, fate: -1, km: -1, kmT: 6, kmk: 'fate', slip: 1.2 });
    const ev = L.run(2, K.U);
    assert.ok(ev.some((e) => e.k === 'kshop_wrap') && L.f.blind === 0 && L.f.fate === 0 && L.f.boost >= 0.95);
    assert.ok(L.f.km === 0 && L.f.kmT === 0 && L.f.kmk === '' && L.f.slip === 0, '降速與打滑效果要一起淨化');
  }
  // 8. bass (s=1380, side=+1): subwoofer launch boost
  {
    const L = lab('kart', { at: 1380, lat: 3.0, v: 14 });
    const ev = L.run(2, K.U);
    assert.ok(ev.some((e) => e.k === 'kshop_bass') && L.f.boost >= 1.15);
  }
  // 經典模式（無 st.cx）完全不受影響
  {
    const cl = Q.newKart([{ slot: 0, c: 0 }]);
    cl.fighters = [cl.fighters[0]];
    const p = Q.trackPt(1380, 3.0);
    Object.assign(cl.fighters[0], { x: p.x, z: p.z, y: p.y, gy: p.y, h: p.h, ti: p.i, prog: 1380, v: 14 });
    for (let i = 0; i < 4; i++) Q.step(cl, { 0: K.U });
    assert.ok(!cl.events.some((e) => e.k.startsWith('kshop_')));
  }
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
  assert.match(html, /data-av="1222g"/, '更新 096 貼花／騎樓／去黃光／邀請／AI 後 data-av 應與版號同步為 1222g');
});

test('092/093 三圈三首純電音重低音配樂：音檔預算、逐圈切換與 io.js 音量接線', () => {
  for (const f of ['bgm/kart.mp3', 'bgm/kart-rush.mp3', 'bgm/kart-final.mp3']) {
    const sz = fs.statSync(path.join(root, f)).size;
    assert.ok(sz > 100 * 1024 && sz <= 850 * 1024, `${f} 大小異常: ${(sz / 1024).toFixed(1)} KB`);
  }
  const L = Q.trackPath.L;
  assert.equal(Q.kartAlive.bgmStage({ kart: true }, { prog: 40 }), 'street');
  assert.equal(Q.kartAlive.bgmStage({ kart: true }, { prog: 310 }), 'street');
  assert.equal(Q.kartAlive.bgmStage({ kart: true }, { prog: L + 20 }), 'rush');
  assert.equal(Q.kartAlive.bgmStage({ kart: true }, { prog: L + 700 }), 'rush');
  assert.equal(Q.kartAlive.bgmStage({ kart: true }, { prog: L * 2 + 20 }), 'final');
  assert.equal(Q.kartAlive.bgmStage({ kart: false }, { prog: L * 2 + 20 }), 'street');

  const ioSrc = fs.readFileSync(path.join(root, 'js/io.js'), 'utf8');
  assert.match(ioSrc, /kart:\s*'bgm\/kart\.mp3\?v=4'/, 'BGM.kart 應升為 ?v=4');
  assert.match(ioSrc, /kart:\s*0\.21\b/, 'LOUD.kart 應調校為 0.21');
  assert.match(ioSrc, /kartLoud:\s*LOUD\.kart/, 'Q._audioBus 應提供 kartLoud');

  const aliveSrc = fs.readFileSync(path.join(root, 'js/kart-alive.js'), 'utf8');
  assert.match(aliveSrc, /rush:\s*'bgm\/kart-rush\.mp3\?v=2'/, 'kart-rush.mp3 應升為 ?v=2');
  assert.match(aliveSrc, /final:\s*'bgm\/kart-final\.mp3\?v=2'/, 'kart-final.mp3 應升為 ?v=2');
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
    const c = m.n * 3, pos = new Float32Array(ab, off, c); off = (off + c * 4 + c + 3) & ~3;
    const idx = new Uint32Array(ab, off, m.i); off += m.i * 4;
    if (m.view === 'office') return;
    for (let t = 0; t < idx.length; t += 3) {
      const [A, B, D] = [0, 1, 2].map((j) => { const a = idx[t + j] * 3; return [pos[a] * k, pos[a + 1] * k, pos[a + 2] * k]; });
      const d = (B[2] - D[2]) * (A[0] - D[0]) + (D[0] - B[0]) * (A[2] - D[2]);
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
    for (const lat of [-6, -4, -2, 0, 2, 4, 6]) {
      const p = Q.trackPt(s, lat), col = column(p.x, p.z);
      if (col.some((h) => h.y - p.y > 0.3 && h.y - p.y < 3)) blocked.push(s + '@' + lat);
      if (!col.some((h) => h.mi === 35 && Math.abs(h.y - p.y) < 0.3)) holes.push(s + '@' + lat);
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
  // 8. 空間音樂 4 倍增益 & world3d.js 路由 kshop_* / 天氣事件
  assert.ok(Q.kartAlive.THEMES.garbage.gain >= 0.2 && Q.kartAlive.THEMES.wen.gain >= 0.18);
  const w3 = fs.readFileSync(path.join(root, 'js/world3d.js'), 'utf8');
  assert.match(w3, /kshop_/, 'world3d.js 應轉送 kshop_* 事件至 kartFx');
  for (const k of ['kcop_ok', 'kice', 'ksplash', 'kzap', 'kvolt', 'kslipstream']) assert.match(w3, new RegExp(k), 'KEV 應包含 ' + k);
});

test('096 實圖貼花、去黃光、紅磚騎樓捷徑加寬與 UV、手機隱藏同機雙人與多人邀請升級', () => {
  // 1. road-fx-atlas.webp 存在且符合體積預算
  const fxSz = fs.statSync(path.join(root, 'art/kart/chaos/road-fx-atlas.webp')).size;
  assert.ok(fxSz > 40 * 1024 && fxSz <= 280 * 1024, `road-fx-atlas.webp ${(fxSz / 1024).toFixed(1)} KB 超出目標`);

  // 2. 騎樓捷徑加寬加長、平滑過渡、紅磚 UV 與去黃光
  assert.equal(Q.TRACK.arcades.length, 2);
  for (const a of Q.TRACK.arcades) {
    assert.ok(a.len >= 44 && a.extra >= 3.0, `騎樓捷徑應加寬加長 len=${a.len} extra=${a.extra}`);
  }
  assert.ok(Q.inArcade(610, 7) >= 3.0 && Q.inArcade(610 - 23, 7) > 0, '騎樓入口應有平滑過渡寬度');
  const aliveSrc = fs.readFileSync(path.join(root, 'js/kart-alive.js'), 'utf8');
  assert.doesNotMatch(aliveSrc, /searchL\s*=\s*new\s*T\.Mesh/, '飛船不應再掛載 42m 巨型黃光錐');
  assert.match(aliveSrc, /brickUv/, '騎樓紅磚地面必須設定 UV 座標');
  assert.match(aliveSrc, /buildArcadeShortcuts3D/, '應有獨立紅磚騎樓捷徑 3D 招牌建築');
  assert.match(aliveSrc, /騎樓捷徑/, '騎樓入口應顯示中文功能招牌');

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
