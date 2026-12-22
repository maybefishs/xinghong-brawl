// 星鴻狂飆九人個人技（js/kart-powers.js）：node --test test/kart-powers.test.js
const test = require('node:test'), assert = require('node:assert');
const seedRandom = (a) => { Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
seedRandom(1);
global.window = global; global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
require('../js/data.js'); require('../js/game.js'); require('../js/ai.js'); require('../js/kart-chaos.js'); require('../js/kart-powers.js');
const { K } = Q, KC = Q.KART, idx = (id) => Q.CHARS.findIndex((C) => C.id === id);

// 自己（slot 0）開指定角色，其他電腦；倒數直接跳過，所有車排到同一段直線上方便測距離
const race = (id, seed = 7) => {
  seedRandom(seed);
  const s = Q.chaos.init(Q.newChapter([{ slot: 0, c: idx(id) }], 0, {}), { seed });
  s.intro = 0; s.events = [];
  const me = s.fighters.find((f) => f.slot === 0);
  return { s, me, others: s.fighters.filter((f) => f !== me) };
};
const put = (f, s, lat = 0, v = 0) => { const p = Q.trackPt(s, lat); Object.assign(f, { x: p.x, z: p.z, y: p.y, gy: p.y, h: p.h, ti: p.i, prog: s, v, kx: 0, kz: 0 }); };
const run = (s, n, inp = () => ({})) => { const ev = []; for (let i = 0; i < n; i++) { Q.step(s, inp(i)); ev.push(...s.events); s.events = []; } return ev; };
const ready = (f) => { f.ksk = 0; };

test('九個角色都有技能、特色話、圖示與說明，非混亂版沒有技能欄位', () => {
  assert.deepEqual(['niu', 'geng', 'xin'].map((id) => Q.KPOWERS[id].n), ['醉速傳說', '小耕老師上線啦', '全車包膜']);
  for (const id of ['wen', 'niu', 'geng', 'xin', 'xian', 'ami', 'jing', 'kai', 'qi']) {
    const P = Q.KPOWERS[id]; assert.ok(P && P.n && P.q && P.d && P.cd > 0 && P.t > 0, id);
    assert.ok(idx(id) >= 0, id + ' 不在角色表');
  }
  const story = Q.newChapter([{ slot: 0, c: 0 }], 0, {});
  assert.equal(story.ktofu, undefined);
});

test('技能鍵：按一下就放、進冷卻；冷卻中再按沒反應；起跑前三秒還不能用', () => {
  const { s, me } = race('wen');
  assert.ok(me.ksk > 0, '開跑時先冷卻');
  ready(me); put(me, 100, 0, 15);
  let ev = run(s, 1, () => ({ 0: K.U | K.S }));
  assert.ok(ev.some((e) => e.k === 'kp_wen' && e.n === 0) && me.ksk > 15 && me.khov > 0);
  ev = run(s, 2, (i) => ({ 0: i ? K.U | K.S : K.U }));
  assert.ok(!ev.some((e) => e.k === 'kp_wen'), '冷卻中不會再放');
});

test('雯雯飛天：速度 +2 格（比一般極速快）、香蕉皮打不到', () => {
  const { s, me } = race('wen');
  put(me, 100, 0, KC.vmax); ready(me);
  run(s, 1, () => ({ 0: K.U | K.S }));
  run(s, 100, () => ({ 0: K.U }));
  assert.ok(me.v > KC.vmax * 1.15, 'fly speed ' + me.v.toFixed(1));
  Q.kHit(s, me); assert.ok(!(me.spin > 0), '飛天中不會被打轉');
});

test('牛牛醉速傳說：無敵、撞到人對方打轉被撞飛', () => {
  const { s, me, others } = race('niu');
  const b = others[0]; for (const o of others.slice(1)) put(o, 400 + o.slot * 10, 0);
  put(me, 100, 0, 15); put(b, 102.5, 0, 2); ready(me);
  run(s, 1, () => ({ 0: K.U | K.S }));
  const ev = run(s, 30, () => ({ 0: K.U }));
  assert.ok(ev.some((e) => e.k === 'kram' && e.n === b.slot) && b.spin > 0, '撞飛');
  Q.kHit(s, me); assert.ok(!(me.spin > 0), '無敵');
});

test('沛董小耕老師上線啦：範圍內對手拿到吉凶（同種子同結果），速度照格數改', () => {
  const pick = () => {
    const { s, me, others } = race('geng', 9);
    put(me, 100, 0); others.forEach((o, i) => put(o, i < 3 ? 104 + i * 6 : 300 + i * 10, (i % 2) * 3)); ready(me);
    run(s, 1, () => ({ 0: K.S }));
    return others.map((o) => (o.kmk === 'fate' ? o.km : null));
  };
  const a = pick(), b = pick();
  assert.deepEqual(a, b, '同種子同結果');
  assert.ok(a.slice(0, 3).every((v) => [-2, -1, 0, 1, 2].includes(v)) && a.slice(3).every((v) => v === null), JSON.stringify(a));
  const { s, me } = race('geng');
  me.km = 2; me.kmT = 4; me.kmk = 'fate'; put(me, 100, 0, KC.vmax);
  assert.equal(Q.kpow.cells(s, me), 2);
  run(s, 100, () => ({ 0: K.U }));
  assert.ok(me.v > KC.vmax * 1.15, '大吉 +2 格 ' + me.v.toFixed(1));
});

test('小昕強光：範圍內對手畫面變白；電腦被照到減速', () => {
  const { s, me, others } = race('xin');
  put(me, 100, 0); put(others[0], 110, 0); for (const o of others.slice(1)) put(o, 400 + o.slot * 10, 0); ready(me);
  const ev = run(s, 1, () => ({ 0: K.S }));
  assert.ok(others[0].blind > 1 && ev.some((e) => e.k === 'kflash' && e.n === others[0].slot));
  assert.ok(Q.kpow.cells(s, others[0]) === -1 && !(others[1].blind > 0));
});

test('小闲豆花：車尾灑一路，後面的車踩到打滑', () => {
  const { s, me, others } = race('xian');
  const b = others[0]; for (const o of others.slice(1)) put(o, 600 + o.slot * 10, 0);
  put(me, 100, 0, 12); put(b, 80, 0, 0); ready(me);
  run(s, 1, () => ({ 0: K.U | K.S }));
  run(s, 150, () => ({ 0: K.U }));
  assert.ok(s.ktofu.length >= 8, 'puddles ' + s.ktofu.length);
  const ev = run(s, 240, () => ({ 0: K.U, [b.slot]: K.U }));
  assert.ok(ev.some((e) => e.k === 'kslip' && e.n === b.slot), '踩到打滑');
  assert.ok(!ev.some((e) => e.k === 'kslip' && e.n === 0), '自己不會滑');
});

test('阿米 AI 代跑：不按任何鍵也會沿路開、+2 格', () => {
  const { s, me } = race('ami');
  put(me, 100, 0, 10); ready(me);
  run(s, 1, () => ({ 0: K.S }));
  const p0 = me.prog; run(s, 150, () => ({}));
  assert.ok(me.prog - p0 > 40 && Math.abs(Q.trackNear(me.x, me.z, me.ti).lat) < Q.TRACK.w / 2, 'auto ' + (me.prog - p0).toFixed(1));
});

test('靖雯超速審件：自動追上前車超過，被超過的蓋補件章 −1 格', () => {
  const { s, me, others } = race('jing');
  const b = others[0]; for (const o of others.slice(1)) put(o, 700 + o.slot * 10, 0);
  put(me, 100, 0, 15); put(b, 115, 1.5, 6); ready(me);
  run(s, 1, () => ({ 0: K.S }));
  const ev = run(s, 240, () => ({ [b.slot]: 0 }));
  assert.ok(ev.some((e) => e.k === 'kstamp' && e.n === b.slot), '蓋章');
  assert.ok(me.prog > b.prog, '超過了');
});

test('凱哥瞬間移動：往前 35 公尺、不出賽道、不超過終點', () => {
  const { s, me } = race('kai');
  put(me, 100, 2, 10); ready(me);
  const ev = run(s, 1, () => ({ 0: K.S }));
  assert.ok(me.prog > 133 && me.prog < 137 && ev.filter((e) => e.k === 'kport').length === 2, 'prog ' + me.prog.toFixed(1));
  put(me, Q.trackPath.finish - 10, 0, 10); ready(me);
  run(s, 1, () => ({ 0: K.S }));
  assert.ok(me.prog <= Q.trackPath.finish, '不超過終點');
});

test('琪琪辣妹狂飆：範圍內 −1 格 3 秒，時間到恢復', () => {
  const { s, me, others } = race('qi');
  put(me, 100, 0); put(others[0], 108, 0); for (const o of others.slice(1)) put(o, 400 + o.slot * 10, 0); ready(me);
  run(s, 1, () => ({ 0: K.S }));
  assert.ok(others[0].km === -1 && others[0].kmk === 'qi');
  run(s, 200);
  assert.ok(others[0].km === 0 && others[0].kmk === '');
});

test('電腦整場會放技能、全部完賽，快照帶豆花不帶內部按鍵', () => {
  seedRandom(3);
  const team = [{ slot: 0, c: idx('xian'), cpu: true }, { slot: 1, c: idx('jing'), cpu: true }];
  const s = Q.chaos.init(Q.newChapter(team, 0, {}), { seed: 3 }), m = {}, used = new Set();
  let snapOk = false;
  for (let i = 0; i < 60 * 400 && !s.over; i++) {
    const inp = {}; for (const f of s.fighters) inp[f.slot] = Q.ai(s, f.slot, (m[f.slot] = m[f.slot] || Q.aiNew('ref')));
    Q.step(s, inp);
    for (const e of s.events) if (e.k.startsWith('kp_')) used.add(e.k);
    s.events = [];
    if (!snapOk && s.ktofu.length) { const j = Q.snapshot(s); snapOk = j.includes('"ktofu"') && !j.includes('"kprev"') && !j.includes('"jq"'); }
  }
  assert.ok(s.over, 'race ends');
  assert.ok(used.size >= 5, '用過的技能 ' + [...used].join());
  assert.ok(snapOk, 'snapshot');
});

test('審查回歸：代跑遇警察照樣停、打轉中按著技能鍵不會轉完自己放、終點前瞬移不倒退、完賽收掉技能', () => {
  let { s, me } = race('ami');
  put(me, 100, 0, 3); ready(me); run(s, 1, () => ({ 0: K.S }));
  me.hold = 2.5; me.v = 3; run(s, 60, () => ({}));
  assert.ok(me.v < 3, '被攔車時代跑不能踩油門 v=' + me.v.toFixed(1));
  ({ s, me } = race('qi'));
  put(me, 100, 0, 10); ready(me); me.spin = 0.5;
  run(s, 60, () => ({ 0: K.U | K.S }));
  assert.equal(me.ksk, 0, '轉完沒有自己放技能');
  ({ s, me } = race('kai'));
  const fin = Q.trackPath.finish; put(me, fin - 1.5, 0, 0); ready(me);
  run(s, 1, () => ({ 0: K.S }));
  assert.ok(me.prog >= fin - 1.6, '沒有往回跳 ' + me.prog.toFixed(1));
  ({ s, me } = race('wen'));
  put(me, 100, 0, 10); ready(me); run(s, 1, () => ({ 0: K.S }));
  me.fin = s.t; run(s, 1);
  assert.ok(!(me.ksa > 0) && !(me.khov > 0), '完賽收掉');
});
test('坐騎限時：依招牌狀況的距離與效果長度給 12～24 秒，時間到變回自己的卡丁車；狀況進行中等它結束', () => {
  const { s, me } = race('wen');
  const times = {};
  for (const car of ['boar', 'walker', 'jiao']) {
    put(me, 100, 0, 0);
    const t = Q.chaos.mountTime(s, me, car);
    assert.ok(t >= 12 && t <= 24, car + ' ' + t.toFixed(1));
    times[car] = t;
  }
  // 神轎：至少開得到下一位信徒（下一位信徒的距離 ÷ 神轎極速 < 限時）
  const L = Q.trackPath.L, V = Q.VEHICLES.jiao, here = 100 % L;
  const next = Math.min(...s.cx.pray.map((d) => (d.s - here + L) % L).filter((d) => d > V.pray.r * 0.5));
  assert.ok(times.jiao >= Math.min(24, next / (Q.KART.vmax * V.vmax)), 'jiao reaches devotee');
  // 吃盲盒 → 有限時；時間到變回卡丁車並發事件
  put(me, 100, 0, 0); me.car = 'kart'; me.mcd = 0;
  Q.chaos.mount(s, me);
  assert.ok(me.car !== 'kart' && me.mT >= 12);
  const ev = run(s, Math.ceil(me.mT / Q.DT) + 5, () => ({}));
  assert.equal(me.car, 'kart', '時間到變回卡丁車');
  assert.ok(ev.some((e) => e.k === 'kmount' && e.n === me.slot));
  // 狀況進行中（神轎衝信徒、山豬暴衝）不中斷
  Q.chaos.ride(me, 'boar'); me.mT = 0.02; me.bolt = 1;
  run(s, 5, () => ({}));
  assert.equal(me.car, 'boar', '暴衝中不變回');
  run(s, Math.ceil(1.2 / Q.DT), () => ({}));
  assert.equal(me.car, 'kart', '暴衝完才變回');
});

test('096 AI 技能節奏重平衡：狂飆電腦開局不集體狂甩且有全域錯開；快打玩家級 AI 有冷靜期', () => {
  // 1. 狂飆 AI：前 7 秒不開技，首波 6 台電腦不會同秒炸招
  seedRandom(42);
  const { s } = race('wen', 42);
  const aiM = {};
  const castTimes = [];
  for (let i = 0; i < 60 * 25; i++) {
    const inp = {};
    for (const f of s.fighters) {
      if (f.cpu) inp[f.slot] = Q.ai(s, f.slot, (aiM[f.slot] = aiM[f.slot] || Q.aiNew(2)));
    }
    Q.step(s, inp);
    for (const e of s.events) if (e.k.startsWith('kp_')) castTimes.push({ t: s.t, n: e.n });
    s.events = [];
  }
  assert.ok(castTimes.every((c) => c.t >= 6.9), '狂飆普通電腦前 7 秒不該開個人技: ' + JSON.stringify(castTimes));
  for (let i = 1; i < castTimes.length; i++) {
    assert.ok(castTimes[i].t - castTimes[i - 1].t >= 3.3, '兩台電腦技能間隔應 ≥ 3.5s: ' + JSON.stringify(castTimes));
  }

  // 2. 快打 AI：LV[1..3] 開局前 grace 秒不放技能或必殺
  const bs = Q.newGame([{ slot: 0, c: 0 }, { slot: 1, c: 1, cpu: true }]);
  bs.fighters[0].x = 900; bs.fighters[1].x = 960; bs.fighters[0].inv = 0; bs.fighters[1].inv = 0;
  bs.fighters[1].cd = 0; bs.fighters[1].cd1 = 0; bs.fighters[1].cd2 = 0;
  const bm = Q.aiNew(2);
  for (let i = 0; i < 60 * 2; i++) {
    bs.t = i * Q.DT;
    const bits = Q.ai(bs, 1, bm);
    assert.equal(bits & (K.Q | K.E | K.S), 0, '快打普通電腦開局前 3 秒不該亂放技能 t=' + bs.t.toFixed(2));
  }
});