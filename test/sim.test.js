// 規則自我檢查：node test/sim.test.js
const assert = require('assert');
// 固定亂數種子：電腦 AI 與遊戲都用 Math.random，固定後每次跑結果一樣，CI 不會因為運氣誤報
Math.random = ((a) => () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(20261205);
global.window = global; global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
require('../js/data.js'); require('../js/game.js'); require('../js/ai.js');
const { K } = Q;
Q.TUNE.spStart = 0;   // 規則測試：開場必殺就能放（實戰開場只充一半，另有測試）
const run = (st, n, inp) => { for (let i = 0; i < n; i++) { Q.step(st, inp(i)); st.events = []; } };

// 對戰獎勵以實際勝者為準，房主與客戶端的快照判定一致。
{
  const check = (s, eligible) => {
    assert.strictEqual(Q.canClaimMatchLoot(s), eligible);
    assert.strictEqual(Q.canClaimMatchLoot(JSON.parse(Q.snapshot(s))), eligible);
  };
  const settle = (s, slot) => {
    for (const f of s.fighters) if (f.slot !== slot) f.out = true;
    Q.step(s, {});
  };
  for (const expected of [0, 1, 2, -1]) {
    const s = Q.newGame([{ slot: 0, c: 0 }, { slot: 1, c: 1 }, { slot: 2, c: 2, cpu: true }]);
    check(s, false);
    assert.strictEqual(Q.isFinishedBrawl(s), false);
    settle(s, expected);
    assert.strictEqual(s.winner, expected);
    assert.strictEqual(Q.isFinishedBrawl(s), true);
    assert.strictEqual(Q.isFinishedBrawl(JSON.parse(Q.snapshot(s))), true);
    check(s, expected === 0 || expected === 1);
  }

  const clones = Q.newGame([{ slot: 0, c: 0, cpu: true }, { slot: 1, c: Q.KAI }]);
  clones.fighters.push({ ...clones.fighters[0], slot: 5, of: 0, by: 1, team: 1 });
  settle(clones, 5);
  assert.strictEqual(clones.winner, 1, 'clone victory belongs to its summoner');
  assert.strictEqual(Q.ranking(clones)[0].slot, 1);
  check(clones, true);
  clones.fighters[1].gone = true;
  check(clones, false);

  const team = [{ slot: 0, c: 0 }];
  for (const s of [Q.newCoop(team), ...Q.CHAPTERS.flatMap((c, ch) => c.k === 'pop' ? [] : [Q.newChapter(team, ch, {})])]) {
    Object.assign(s, { over: true, winner: 0 });
    check(s, false);
    assert.strictEqual(Q.isFinishedBrawl(s), false);
  }
  check(null, false);
  console.log('reward eligibility ok');
}

// 0. 必殺過場：全場靜止 Q.SUPER 秒，期間誰都不動、按鍵不算；結束發 spgo 後招式才照常進行
{
  const s = Q.newGame([{ slot: 0, c: 3 }, { slot: 1, c: 2 }]);
  run(s, 60, () => ({}));
  s.fighters[0].x = 900; s.fighters[0].face = 1; s.fighters[1].x = 970;
  Q.step(s, { 0: K.S, 1: K.S }); s.events = [];
  assert(s.frz > 0 && s.frzBy === 0, 'special starts freeze (only the first caster)');
  const x1 = s.fighters[1].x, sp = s.fighters[0].sp, n = Math.round(Q.SUPER / Q.DT);
  let go = 0;
  for (let i = 0; i < n; i++) { Q.step(s, { 1: i % 2 ? K.L | K.A : K.U }); go += s.events.filter((e) => e.k === 'spgo').length; s.events = []; }
  assert.strictEqual(go, 1, 'spgo fires once when freeze ends');
  assert(!(s.frz > 0) && s.fighters[1].x === x1 && s.fighters[0].sp === sp && s.fighters[1].dmg === 0, 'everything frozen during cut-in');
  run(s, 120, () => ({}));
  assert(s.fighters[1].dmg >= 12, 'special lands after freeze');
}
// 0b. 必殺命中判定：打中才全場靜止播命中動畫（spcine，只播一次）；沒打中顯示 spmiss、不靜止；最後一擊先播完動畫才 GAME!
{
  Q.SUPER = 0;
  const go = (tx, hp) => {
    const s = Q.newGame([{ slot: 0, c: 3 }, { slot: 1, c: 2 }]); run(s, 60, () => ({}));   // 靖雯：退件（最近一人）
    s.fighters[0].x = 900; s.fighters[0].face = 1; s.fighters[1].x = tx; if (hp) s.fighters[1].dmg = Q.HP_MAX - hp;
    const ev = []; let frzHit = 0;
    for (let i = 0; i < 260; i++) { Q.step(s, { 0: i === 0 ? K.S : 0, 1: K.L }); ev.push(...s.events.map((e) => e.k)); frzHit += s.frz > 0 && s.frzK === 'hit'; s.events = []; }
    return { s, ev, frzHit };
  };
  const h = go(970);
  assert(h.ev.filter((k) => k === 'spcine').length === 1 && !h.ev.includes('spmiss'), 'hit plays cinematic once');
  assert(Math.abs(h.frzHit - Math.round(Q.CINE_T / Q.DT)) <= 1, 'frozen for CINE_T: ' + h.frzHit);
  const far = Q.newGame([{ slot: 0, c: Q.CHARS.findIndex((C) => C.sp === 'incense') }, { slot: 1, c: 2 }]); run(far, 60, () => ({}));
  far.fighters[0].x = 400; far.fighters[0].face = 1; far.fighters[1].x = 1200; const fe = [];
  for (let i = 0; i < 260; i++) { Q.step(far, { 0: i === 0 ? K.S : 0 }); fe.push(...far.events.map((e) => e.k)); assert(!(far.frz > 0)); far.events = []; }
  assert(fe.includes('spmiss') && !fe.includes('spcine'), 'miss: no cinematic');
  const k = go(970, 5);
  assert(k.s.over && k.ev.includes('spcine') && k.ev.indexOf('ko') >= 0, 'finishing special still plays cinematic');
  const s2 = Q.newGame([{ slot: 0, c: 3 }, { slot: 1, c: 2 }]); run(s2, 60, () => ({}));
  s2.fighters[0].x = 900; s2.fighters[0].face = 1; s2.fighters[1].x = 970; s2.fighters[1].dmg = Q.HP_MAX - 5;
  let i = 0; for (; i < 200 && !s2.over; i++) Q.step(s2, { 0: i === 0 ? K.S : 0 });
  assert(s2.over && s2.frz > 1, 'over is set but cinematic still running');
  const x = s2.fighters[1].x; Q.step(s2, {}); assert.strictEqual(s2.fighters[1].x, x, 'KO body frozen during cinematic');
}
Q.SUPER = 0; Q.CINE_T = 0;   // 其他規則測試不含過場時間

// 0c. 連擊：連續普攻在對手恢復前接上 → 段數累加；停手讓對手恢復 → cbend 報總段數與總傷害，計數歸零；換人打重算
{
  const s = Q.newGame([{ slot: 0, c: 1 }, { slot: 1, c: 2 }, { slot: 2, c: 4 }]); run(s, 60, () => ({}));
  const [a, t, b] = s.fighters; a.x = 700; a.face = 1; t.x = 760; t.z = a.z; b.x = 1200;
  let max = 0; const ends = [];
  for (let i = 0; i < 120; i++) { Q.step(s, { 0: i % 2 ? 0 : K.A }); t.x = Math.min(t.x, 770); max = Math.max(max, t.cb); ends.push(...s.events.filter((e) => e.k === 'cbend')); s.events = []; }
  assert(max >= 3 && t.cbBy === 0, 'mashing chains a combo: ' + max);
  for (let i = 0; i < 120; i++) { Q.step(s, {}); ends.push(...s.events.filter((e) => e.k === 'cbend')); s.events = []; }
  assert.strictEqual(t.cb, 0, 'combo resets after the victim recovers');
  const e = ends[ends.length - 1];
  assert(e && e.n.n >= 3 && e.n.o === 0 && e.n.d > 0, 'cbend reports hits/damage/attacker');
  b.x = 830; b.z = t.z; b.face = -1; t.cb = 2; t.cbBy = 0; t.cbT = 0.3; t.inv = 0;
  for (let i = 0; i < 40 && t.cbBy !== 2; i++) { Q.step(s, { 2: i % 2 ? 0 : K.A }); s.events = []; }
  assert(t.cbBy === 2 && t.cb === 1, 'another attacker starts a new combo');
  assert(!('cbT' in JSON.parse(Q.snapshot(s)).fighters[1]) && 'cb' in JSON.parse(Q.snapshot(s)).fighters[1], 'snapshot sends cb only');
}

// 1. 全平面場地：站在地上；J 跳會落回地面；U／D 走縱深；碰到邊界停住（不會出場）
let st = Q.newGame([{ slot: 0, c: 0 }, { slot: 1, c: 2 }]);
run(st, 60, () => ({}));
assert(st.fighters.every((f) => f.ground && f.y === Q.GY), 'both stand on the floor');
{
  const s = Q.newGame([{ slot: 0, c: 0 }, { slot: 1, c: 2 }]), f = s.fighters[0];
  run(s, 1, () => ({ 0: K.J })); run(s, 10, () => ({}));
  assert(!f.ground && f.y < Q.GY - 50, 'jump goes up');
  run(s, 60, () => ({})); assert(f.ground && f.y === Q.GY, 'lands back on the floor');
  const z0 = f.z; run(s, 30, () => ({ 0: K.U })); assert(f.z > z0 + 60, 'U walks into depth: ' + f.z);
  run(s, 200, () => ({ 0: K.U | K.L })); assert(f.z === Q.FLOOR.z1 && f.x === Q.FLOOR.x0 + Q.FW / 2, 'stops at back-left corner');
  run(s, 300, () => ({ 0: K.D | K.R })); assert(f.z === Q.FLOOR.z0 && f.x === Q.FLOOR.x1 - Q.FW / 2, 'stops at front-right corner');
  f.x = 5000; f.z = -999; run(s, 1, () => ({})); assert(f.x <= Q.FLOOR.x1 && f.z === Q.FLOOR.z0 && !f.out, 'clamped, never out');
}

// 1b. 縱深沒對齊就打不到：普攻、飛行物、前方必殺
{
  const s = Q.newGame([{ slot: 0, c: 1 }, { slot: 1, c: 2 }]); run(s, 60, () => ({}));   // 牛牛近戰
  s.fighters[0].x = 900; s.fighters[0].face = 1; s.fighters[1].x = 970; s.fighters[1].z = s.fighters[0].z + 60;
  run(s, 45, (i) => ({ 0: i === 0 ? K.A : 0 })); assert.strictEqual(s.fighters[1].dmg, 0, 'melee misses other lane');   // 等普攻冷卻（牛牛 0.7 秒）結束
  s.fighters[1].z = s.fighters[0].z + 24; run(s, 40, (i) => ({ 0: i === 0 ? K.A : 0 })); assert(s.fighters[1].dmg > 0, 'melee hits within lane');
  const p = Q.newGame([{ slot: 0, c: 3 }, { slot: 1, c: 2 }]); run(p, 60, () => ({}));    // 靖雯：瞪人光束
  p.fighters[0].x = 700; p.fighters[0].face = 1; p.fighters[1].x = 900; p.fighters[1].z = p.fighters[0].z - 80;
  run(p, 40, (i) => ({ 0: i === 0 ? K.A : 0 })); assert.strictEqual(p.fighters[1].dmg, 0, 'projectile misses other lane');
  const w = Q.newGame([{ slot: 0, c: Q.CHARS.findIndex((C) => C.sp === 'incense') }, { slot: 1, c: 2 }]); run(w, 60, () => ({}));
  w.fighters[0].x = 900; w.fighters[0].face = 1; w.fighters[1].x = 1000; w.fighters[1].z = w.fighters[0].z + 120;
  run(w, 150, (i) => ({ 0: i === 0 ? K.S : 0 })); assert.strictEqual(w.fighters[1].dmg, 0, 'front special misses other lane');
}

// 2. P1 走到 P2 旁邊連續普攻 → 傷害累積
st.fighters[0].x = 640; st.fighters[1].x = 710; st.fighters[0].face = 1;
run(st, 300, (i) => ({ 0: i % 20 < 2 ? K.A : 0 }));
assert(st.fighters[1].dmg >= 14, 'damage accumulates: ' + st.fighters[1].dmg);
assert.strictEqual(st.fighters[0].dmg, 0);

// 3. 防禦大幅減傷

let st2 = Q.newGame([{ slot: 0, c: 0 }, { slot: 1, c: 2 }]);
run(st2, 60, () => ({}));
st2.fighters[0].x = 1040; st2.fighters[1].x = 1100;
run(st2, 120, (i) => ({ 0: i % 20 < 2 ? K.A : 0, 1: K.B }));
assert(st2.fighters[1].dmg <= 6 && st2.fighters[1].stun <= 0, 'block reduces damage: ' + st2.fighters[1].dmg);

// 3b. 一直防禦超過 2 秒會被破防；必殺技打穿防禦；出手會結束復活無敵
let broke = false;
for (let i = 0; i < 90 && !broke; i++) { Q.step(st2, { 1: K.B }); broke = st2.events.some((e) => e.k === 'gbreak'); st2.events = []; }
assert(broke && st2.fighters[1].stun > 0 && !st2.fighters[1].block, 'guard breaks after 2s of blocking');
let st3 = Q.newGame([{ slot: 0, c: 3 }, { slot: 1, c: 2 }]);   // 靖雯：退件（打最近的人）
run(st3, 60, () => ({}));
st3.fighters[0].x = 900; st3.fighters[0].face = 1; st3.fighters[1].x = 970;
run(st3, 150, (i) => ({ 0: i === 0 ? K.S : 0, 1: K.B }));
assert(st3.fighters[1].dmg >= 12, 'special pierces block: ' + st3.fighters[1].dmg);
st3 = Q.newGame([{ slot: 0, c: 0 }, { slot: 1, c: 2 }]);
assert(st3.fighters[0].inv > 0);
run(st3, 1, () => ({ 0: K.A }));
assert.strictEqual(st3.fighters[0].inv, 0, 'attacking ends spawn invincibility');

// 4. 真正血量制：被扣到 Q.HP_MAX 就 KO 出局、倒在場上；最後一人獲勝
st = Q.newGame([{ slot: 0, c: 1 }, { slot: 1, c: 1 }]);
run(st, 60, () => ({}));
st.fighters[0].x = 900; st.fighters[0].face = 1; st.fighters[1].x = 970; st.fighters[1].dmg = Q.HP_MAX - 3;
let kos = 0;
for (let i = 0; i < 40; i++) { Q.step(st, { 0: i === 0 ? K.A : 0 }); kos += st.events.filter((e) => e.k === 'ko').length; st.events = []; }
assert(st.fighters[1].out && st.fighters[1].dmg === Q.HP_MAX && kos === 1, 'KO when HP runs out');
assert(st.over && st.winner === 0, 'game over, P1 wins');
assert.strictEqual(Q.ranking(st)[0].slot, 0);
run(st, 120, () => ({ 0: K.R }));
const ko = st.fighters[1];
assert(ko.ground && ko.y === Q.GY && ko.x <= Q.FLOOR.x1 && !st.fighters[0].out, 'KO body lands inside the arena; winner stays');
{ // 牛牛灌酒的自傷不會把自己喝到 KO
  const s = Q.newGame([{ slot: 0, c: Q.CHARS.findIndex((C) => C.sp === 'booze') }, { slot: 1, c: 2 }]); run(s, 60, () => ({}));
  s.fighters[0].dmg = Q.HP_MAX - 2; run(s, 1, () => ({ 0: K.S }));
  assert(!s.fighters[0].out && s.fighters[0].dmg === Q.HP_MAX - 1, 'booze self-damage never KOs');
}

// 5. 每招必殺都能發動且命中
for (let c = 0; c < Q.CHARS.length; c++) {
  const s = Q.newGame([{ slot: 0, c }, { slot: 1, c: 2 }]);
  run(s, 60, () => ({}));
  s.fighters[0].x = 900; s.fighters[0].face = 1; s.fighters[1].x = 970;
  run(s, 150, (i) => ({ 0: i === 0 ? K.S : 0 }));
  if (Q.CHARS[c].sp === 'dark') assert(s.fighters.some((f) => f.of === 1 && f.by === 0), 'dark special summons a clone');   // 凱哥戰勝自己不直接打人（下面第 20 項）
  else assert(s.fighters[1].dmg > 0, `special of char ${c} (${Q.CHARS[c].sp}) hits`);
  assert(s.fighters[0].cd > 0, 'cooldown set');
}

// 5b. 沛董的芭蕾分身陣：施法前 0.5 秒不會打到人、施法中不能移動，之後才命中
{
  const s = Q.newGame([{ slot: 0, c: 2 }, { slot: 1, c: 0 }]);
  run(s, 60, () => ({}));
  s.fighters[0].x = 900; s.fighters[1].x = 1080;
  run(s, 1, () => ({ 0: K.S }));
  run(s, 20, () => ({ 0: K.R }));
  assert.strictEqual(s.fighters[1].dmg, 0, 'no hit during cast');
  assert(Math.abs(s.fighters[0].x - 900) < 2, 'rooted while casting');
  run(s, 130, () => ({}));
  assert(s.fighters[1].dmg >= 12, 'ballet clones hit after cast: ' + s.fighters[1].dmg);
  const far = Q.newGame([{ slot: 0, c: 2 }, { slot: 1, c: 0 }]);
  run(far, 60, () => ({})); far.fighters[0].x = 500; far.fighters[1].x = 1100;
  run(far, 150, (i) => ({ 0: i === 0 ? K.S : 0 }));
  assert.strictEqual(far.fighters[1].dmg, 0, 'out of range is safe');
}

// 5c. 其他必殺技的特色
const duel = (c, tx, face = 1) => {
  const s = Q.newGame([{ slot: 0, c }, { slot: 1, c: 2 }]);
  run(s, 60, () => ({}));
  s.fighters[0].x = 900; s.fighters[0].face = face; s.fighters[1].x = tx;
  return s;
};
const cOf = (k) => Q.CHARS.findIndex((C) => C.sp === k);
{ // 小昕包膜：命中後被包住、長時間動彈不得
  const s = duel(cOf('wrap'), 1000); run(s, 90, (i) => ({ 0: i === 0 ? K.S : 0 }));
  assert(s.fighters[1].wrap > 0.8 && s.fighters[1].stun > 0.8, 'wrapped & stunned');
  const b = duel(cOf('wrap'), 800); run(b, 120, (i) => ({ 0: i === 0 ? K.S : 0 }));
  assert.strictEqual(b.fighters[1].dmg, 0, 'wrap only hits in front');
}
{ // 小闲數字易經：傷害 d + 數字 × dn（數字 1～9）
  const I = Q.SP.iching, s = duel(cOf('iching'), 1200); run(s, 150, (i) => ({ 0: i === 0 ? K.S : 0 }));
  assert(s.fighters[1].dmg >= I.d + I.dn && s.fighters[1].dmg <= I.d + 9 * I.dn, 'iching dmg ' + s.fighters[1].dmg);
}
{ // 牛牛灌酒：自己先扣血；對方越健康傷害越高
  const B = Q.SP.booze, s = duel(cOf('booze'), 1000); run(s, 120, (i) => ({ 0: i === 0 ? K.S : 0 }));
  assert.strictEqual(s.fighters[0].dmg, B.self); assert.strictEqual(s.fighters[1].dmg, B.d + Math.round(B.pct * Q.HP_MAX));
  const h = duel(cOf('booze'), 1000); h.fighters[1].dmg = 50; run(h, 120, (i) => ({ 0: i === 0 ? K.S : 0 }));
  assert.strictEqual(h.fighters[1].dmg, 50 + B.d + Math.round(B.pct * 50));
}
{ // 雯雯：幻影沛董在雯雯前方冒出來（不是全圖），打得到附近、打不到遠處；真沛董不受影響
  const s = duel(cOf('pei'), 1100); run(s, 150, (i) => ({ 0: i === 0 ? K.S : 0 }));
  assert.strictEqual(s.fighters[1].dmg, Q.SP.pei.d, 'pei hits near target');
  const f = duel(cOf('pei'), 1250); f.fighters[0].x = 400; run(f, 150, (i) => ({ 0: i === 0 ? K.S : 0 }));
  assert.strictEqual(f.fighters[1].dmg, 0, 'pei is not map-wide');
}
{ // 阿米倒香爐：只打前方
  const s = duel(cOf('incense'), 1100); run(s, 150, (i) => ({ 0: i === 0 ? K.S : 0 }));
  assert(s.fighters[1].dmg >= Q.SP.incense.d);
  const b = duel(cOf('incense'), 700); run(b, 150, (i) => ({ 0: i === 0 ? K.S : 0 }));
  assert.strictEqual(b.fighters[1].dmg, 0, 'incense misses behind');
}
{ // 施放中霸體：被打照樣扣 %，但不會被打飛或打斷，招式照常生效
  const s = duel(cOf('reject'), 960); s.fighters[1].face = -1;
  run(s, 1, () => ({ 0: K.S, 1: K.A })); run(s, 30, () => ({}));
  assert(s.fighters[0].dmg > 0 && s.fighters[0].sp > 0 && Math.abs(s.fighters[0].x - 900) < 2, 'armored: damaged but not interrupted');
  run(s, 120, () => ({}));
  assert(s.fighters[1].dmg >= 12, 'armored special still fires');
}
{ // 必殺命中：打飛 → 落地倒地（躺著打不到）→ 起身短暫無敵；一般命中有受擊硬直
  const s = duel(cOf('incense'), 1100), t = s.fighters[1];
  let sph = 0, dn = 0, up = 0, poked = false;
  for (let i = 0; i < 400 && !up; i++) {
    const a = s.fighters[0];
    if (dn && !poked) { poked = true; assert(t.down > 0 && t.ground, 'lying on the floor'); a.x = t.x - 60; a.z = t.z; a.face = 1; a.atk = 0; a.sp = 0; }
    const d = t.dmg;
    Q.step(s, { 0: i === 0 ? K.S : poked && t.down > 0.3 ? (i % 2 ? K.A : 0) : 0 });
    if (t.down > 0 && poked) assert.strictEqual(t.dmg, d, 'cannot be hit while down');
    for (const e of s.events) { sph += e.k === 'sphit'; dn += e.k === 'down'; up += e.k === 'getup'; }
    s.events = [];
  }
  assert(sph === 1 && dn === 1 && up === 1 && t.inv > 0.3 && t.down === 0, `special knocks down then gets up: ${sph} ${dn} ${up}`);
  const n = duel(cOf('booze'), 980); n.fighters[0].c = 1; run(n, 1, () => ({ 0: K.A })); run(n, 12, () => ({}));
  assert(n.fighters[1].dmg > 0 && n.fighters[1].kd === 0 && n.fighters[1].down === 0, 'normal hit does not knock down');
  const w = duel(cOf('wrap'), 1000); run(w, 120, (i) => ({ 0: i === 0 ? K.S : 0 }));
  assert(w.fighters[1].wrap > 0 && w.fighters[1].down === 0, 'wrap holds the target standing');
}
{ // 必殺 4 格動作：各格多 0.5 秒、第 4 格多 1 秒；進第 4 格時發 sp3
  const W = Q.SP.wrap;
  assert(Math.abs(W.ph[3] - 1.3) < 1e-9 && Math.abs(W.t - 3.4) < 1e-9 && Math.abs(W.fire - 1.3) < 1e-9, 'wrap phases');
  assert.deepStrictEqual([0, 0.59, 0.61, 1.29, 1.31, 2.09, 2.11, 3.39].map((e) => Q.spPhase(W, e)), [0, 0, 1, 1, 2, 2, 3, 3]);
  const s = duel(cOf('wrap'), 1500); let at = -1;
  for (let i = 0; i < 240 && at < 0; i++) { Q.step(s, { 0: i === 0 ? K.S : 0 }); if (s.events.some((e) => e.k === 'sp3')) at = i; s.events = []; }
  assert(Math.abs(at * Q.DT - (W.t - W.ph[3])) < 0.05, 'sp3 event at start of 4th pose: ' + at);
}

// 5d. 普攻與技能（每人 3 招）
const idOf = (id) => Q.CHARS.findIndex((C) => C.id === id);
const pair = (id, oppId, tx) => duel(idOf(id), tx), press = (s, bits, n = 1) => run(s, n, (i) => ({ 0: i === 0 ? bits : 0 }));
for (const C of Q.CHARS) {   // 每個人的普攻都打得到 80px 外的人
  const s = duel(Q.CHARS.indexOf(C), 980); press(s, K.A, 40);
  assert(s.fighters[1].dmg > 0, C.id + ' attack hits');
}
{ const s = pair('xin', 0, 1200); press(s, K.Q, 30);                  // 偷補一槍：閃到背後
  assert(s.fighters[0].x > 1200 && s.fighters[1].dmg === Q.KIT.xin.s1.d[0], 'xin blink ' + s.fighters[0].x); }
{ const s = pair('xin', 0, 1150); press(s, K.E, 30);                  // 貼紙：暈 1 秒
  assert(s.fighters[1].stick > 0.5 && s.fighters[1].stun > 0.8, 'sticker stun'); }
{ const s = pair('xin', 0, 1150); s.fighters[1].tough = 1.5; press(s, K.E, 30);   // 聽不到：不吃暈
  assert(s.fighters[1].stick === 0 && s.fighters[1].stun < 0.5 && s.fighters[1].dmg > 0, 'tough ignores sticker'); }
{ const s = pair('niu', 0, 1100); press(s, K.E, 30);                  // 爆哭：以自己為中心立刻爆開、擊退
  assert.strictEqual(s.fighters[1].dmg, Q.KIT.niu.s2.d[0]); assert(s.fighters[1].x > 1100, 'knockback');
  const b = pair('niu', 0, 820); press(b, K.E, 30); assert.strictEqual(b.fighters[1].dmg, Q.KIT.niu.s2.d[0], 'hits behind too'); }
{ const b = Q.KIT.geng.s1.belle, s = pair('geng', 0, 1100); s.fighters[0].dmg = 50; press(s, K.Q, 30);   // 沛董佳麗團：回 20%、身邊減速 20% 3 秒、不傷人
  const [g, t] = s.fighters;
  assert.strictEqual(g.dmg, 50 - Q.HP_MAX * b.heal, 'belle heals: ' + g.dmg); assert(g.belle > 0, 'belles shown');
  assert(t.dmg === 0 && t.slow > 2 && t.slow <= b.slow && Math.abs(t.slowF - b.slowF) < 1e-9, 'belle slows near foe');
  const far = pair('geng', 0, 1500); press(far, K.Q, 30); assert(!(far.fighters[1].slow > 0), 'no slow out of range');
  const low = pair('geng', 0, 1100); low.fighters[0].dmg = 5; press(low, K.Q, 30); assert.strictEqual(low.fighters[0].dmg, 0, 'heal floors at full hp');
  const tg = pair('geng', 0, 1100); tg.fighters[1].tough = 1.5; press(tg, K.Q, 30); assert(!(tg.fighters[1].slow > 0), 'tough ignores belle slow'); }
{ const s = pair('geng', 0, 1100); press(s, K.E, 40); const t = s.fighters[1];   // 命盤法陣：8 傷 + 減速 40%
  assert.strictEqual(t.dmg, Q.KIT.geng.s2.z.d0[0]); assert(t.slow > 0 && Math.abs(t.slowF - Q.KIT.geng.s2.z.slow) < 1e-9, 'ziwei slows'); }
{ const s = pair('jing', 0, 1000); press(s, K.Q, 5); s.fighters[1].face = -1;    // 午休：打不到
  run(s, 30, (i) => ({ 1: i === 0 ? K.A : 0 })); assert.strictEqual(s.fighters[0].dmg, 0, 'nap invulnerable'); }
{ const s = pair('jing', 0, 1000); press(s, K.E, 30);                 // 公司章
  assert(s.fighters[1].dmg === Q.KIT.jing.s2.d[0] && s.fighters[1].stamp > 0, 'stamp'); }
{ const s = pair('ami', 0, 1280); press(s, K.Q, 50);                  // AI 拖鞋：遠處也打得到
  assert.strictEqual(s.fighters[1].dmg, Q.KIT.ami.s1.z.d[0]); }
{ const s = pair('ami', 0, 1100); press(s, K.E, 30);                  // 吐菸：煙裡的人輸出 -25%
  const t = s.fighters[1]; assert(t.weak > 0 && s.zones.length === 1, 'smoke weak');
  t.x = 960; t.face = -1; t.c = idOf('niu'); run(s, 30, (i) => ({ 1: i === 0 ? K.A : 0 }));
  assert.strictEqual(s.fighters[0].dmg, Math.round(Q.KIT.niu.atk.d[0] * (1 - Q.TUNE.weakCut)), 'weakened hit ' + s.fighters[0].dmg); }
{ const s = pair('xian', 0, 1150); press(s, K.A, 8); assert.strictEqual(s.projs.length, 3, 'three beans');
  run(s, 60, () => ({})); assert.strictEqual(s.fighters[1].dmg, Q.KIT.xian.atk.p.d[0], 'only one bean per target'); }
{ const s = pair('xian', 0, 1150); press(s, K.Q, 30); assert(s.fighters[1].charm > 0.5, 'charm'); }
{ const s = pair('xian', 0, 1050); press(s, K.E, 30);                 // 慢半拍：1 秒後才爆
  assert(s.fighters[1].dmg === 0 && s.zones.some((z) => z.k === 'late')); run(s, 60, () => ({})); assert.strictEqual(s.fighters[1].dmg, Q.KIT.xian.s2.z.d[0]);
  const e = pair('xian', 0, 1050); press(e, K.E, 20); e.fighters[1].x = 700; run(e, 60, () => ({})); assert.strictEqual(e.fighters[1].dmg, 0, 'late is dodgeable'); }
{ const s = pair('wen', 0, 1050); press(s, K.Q, 30);                  // 教學：禁技
  run(s, 1, () => ({ 1: K.Q })); run(s, 1, () => ({ 1: K.S }));
  assert(s.fighters[1].mute > 0 && s.fighters[1].sk === 0 && s.fighters[1].sp === 0, 'muted'); }
{ const s = pair('wen', 0, 1150); press(s, K.E, 90);                  // 發起活動：拉過來
  assert(s.fighters[1].x < 1100, 'event pulls ' + s.fighters[1].x); }
{ const s = pair('niu', 0, 1100); s.fighters[0].cd1 = 3; press(s, K.Q, 2); assert.strictEqual(s.fighters[0].sk, 0, 'cooldown blocks skill'); }

// 5e. 平衡版新規則
{ const s = pair('geng', 0, 1000); press(s, K.S, 200);                 // 芭蕾分身：6 隻 × 7，上限 35
  assert.strictEqual(s.fighters[1].dmg, Q.SP.ballet.cap, 'ballet cap ' + s.fighters[1].dmg); }
{ const s = pair('xin', 0, 1150), t = s.fighters[1]; press(s, K.E, 30);   // 硬控結束後 1.5 秒免控，不能連控
  assert(t.stun > 0.5 && t.stun <= Q.TUNE.stunMax); run(s, 60, () => ({})); assert(t.stun <= 0 && t.cimm > 1, 'cc immunity after stun');
  s.fighters[0].cd2 = 0; s.fighters[0].x = 900; t.x = 1150; press(s, K.E, 30); assert(t.dmg > 6 && t.stun < 0.5, 'no chain stun'); }
{ const s = pair('xin', 0, 1250), f = s.fighters[0]; run(s, 1, () => ({ 0: K.J })); run(s, 12, () => ({}));   // 二段跳
  const y1 = f.y; run(s, 1, () => ({ 0: K.J })); run(s, 8, () => ({})); assert(f.y < y1 - 40 && f.jn === 2, 'double jump');
  run(s, 1, () => ({ 0: K.J })); assert.strictEqual(f.jn, 2, 'no triple jump'); run(s, 120, () => ({})); assert(f.ground && f.jn === 0); }
{ const s = pair('niu', 0, 970), f = s.fighters[0], t = s.fighters[1]; t.face = -1; t.c = idOf('niu');   // 滑鏟：閃避無敵、有冷卻
  run(s, 1, () => ({ 0: K.V, 1: K.A })); run(s, 60, () => ({})); assert(f.dmg === 0 && f.dg > 0, 'slide i-frames');
  const x = f.x; run(s, 1, () => ({ 0: K.V })); run(s, 10, () => ({})); assert(Math.abs(f.x - x) < 1, 'slide on cooldown'); }
{ const s = pair('niu', 0, 970); let n = 0;                            // 普攻有冷卻：狂按也只照攻速出手
  for (let i = 0; i < 60; i++) { Q.step(s, { 0: K.A }); n += s.fighters[0].atk > 0 && s.fighters[0].prevAtk !== true; s.fighters[0].prevAtk = s.fighters[0].atk > 0; s.events = []; }
  assert(n <= Math.ceil(1 / Q.KIT.niu.atk.cd) + 1, 'attack cooldown: ' + n); }
{ const s = pair('jing', 0, 1000), t = s.fighters[1]; press(s, K.E, 40); const d = t.dmg;   // 公司章印記 → 退件 38 並消耗印記
  t.x = 980; t.stun = 0; press(s, K.S, 200); assert(t.dmg - d === Q.SP.reject.dMark && !(t.stamp > 0), 'reject mark ' + (t.dmg - d)); }
{ const s = pair('xin', 0, 1200), t = s.fighters[1]; t.dmg = 75; press(s, K.Q, 30);   // 偷補一槍：對手低於 30% 補 20
  assert.strictEqual(t.dmg, 75 + Q.KIT.xin.s1.dLow, 'low hp bonus'); }
{ Q.TUNE.spStart = 0.5; const s = Q.newGame([{ slot: 0, c: 0 }, { slot: 1, c: 2 }]); Q.TUNE.spStart = 0;   // 開場必殺充一半
  assert(Math.abs(s.fighters[0].cd - Q.SP[Q.CHARS[0].sp].cd / 2) < 1e-9 && Q.CHARS.every((C) => Q.SP[C.sp].cd === Q.TUNE.spCharge)); }

// 6. 斷線退場；快照可解析
st = Q.newGame([{ slot: 0, c: 0 }, { slot: 1, c: 1 }, { slot: 2, c: 3 }]);
Q.removeSlot(st, 2); run(st, 1, () => ({}));
assert(st.fighters[2].out && !st.over);
const snap = JSON.parse(Q.snapshot(st));
assert(!('hit' in snap.fighters[0]) && snap.fighters.length === 3);

// 7. 名稱固定、不能自訂
assert.strictEqual(Q.nameOf(2), '沛董'); assert.strictEqual(Q.nameOf(Q.CHARS.findIndex((C) => C.id === 'xian')), '小闲');
assert(!Q.setName && !Q.setOverride, 'no custom names');
// 8. 電腦對手
const cpuRun = (st, cpus, n, extra = () => ({})) => {
  for (let i = 0; i < n && !st.over; i++) {
    for (const f of st.fighters) if (f.by !== undefined && !cpus[f.slot]) cpus[f.slot] = Q.aiNew('ref');   // 凱哥戰勝自己的分身跟正式遊戲一樣交給電腦
    const inp = extra(i); for (const s in cpus) inp[s] = Q.ai(st, +s, cpus[s]);
    Q.step(st, inp); st.events = [];
  }
};
// 8a. 每個角色、每種難度打不還手的木頭人（站在另一條縱深線上）：電腦會走過去對齊，一定打得到人
for (let c = 0; c < Q.CHARS.length; c++) for (const lv of [1, 2, 3]) {
  const s = Q.newGame([{ slot: 0, c: (c + 1) % Q.CHARS.length }, { slot: 1, c, cpu: true }]);
  s.fighters[0].z = Q.FLOOR.z1 - 16; s.fighters[1].z = Q.FLOOR.z0 + 16;
  cpuRun(s, { 1: Q.aiNew(lv) }, 60 * 60);
  const [dummy, cpu] = s.fighters;
  assert(!cpu.out && cpu.x >= Q.FLOOR.x0 && cpu.x <= Q.FLOOR.x1, `cpu ${Q.CHARS[c].id} lv${lv} stays in arena`);
  assert(dummy.out || dummy.dmg > (lv === 1 ? 15 : 40),`cpu ${Q.CHARS[c].id} lv${lv} makes progress: dmg ${dummy.dmg}`);
}
// 8b. 電腦打電腦：4 人大亂鬥會分出勝負（不會卡死）
for (const lv of [1, 2, 3]) {
  const s = Q.newGame([0, 3, 5, 6].map((c, i) => ({ slot: i, c, cpu: true })));
  cpuRun(s, { 0: Q.aiNew(lv), 1: Q.aiNew(lv), 2: Q.aiNew(lv), 3: Q.aiNew(lv) }, 60 * 600);
  assert(s.over, `lv${lv} 4-cpu match ends`);
}
assert.strictEqual(Q.label({ slot: 1, cpu: true }), '電腦2');
assert.strictEqual(Q.label({ slot: 2, cpu: false }), 'P3');
// 多人房：開打後真人都顯示自己取的名字，電腦、魔王、分身不受影響
Q.nicks = { 0: '阿魚', 1: '小美' };
assert.deepStrictEqual([Q.label({ slot: 0, c: 1 }), Q.tag({ slot: 0, c: 1 }), Q.who({ slot: 0, c: 1 })], ['阿魚', '阿魚', '阿魚']);
assert.deepStrictEqual([Q.tag({ slot: 1, c: 2, cpu: true }), Q.who({ slot: 1, c: 2, cpu: true }), Q.label({ slot: 1, boss: 1 }), Q.label({ slot: 0, of: 0 })], ['電腦2 沛董', '沛董', '魔王', '分身']);
Q.nicks = {}; assert.deepStrictEqual([Q.tag({ slot: 2, c: 2 }), Q.who({ slot: 2, c: 2 })], ['P3 沛董', '沛董']);
console.log('all ok');
// 9. 瀏覽器封鎖本機儲存（無痕、內嵌框架）時，改名不會丟錯，名字仍在這次遊玩有效
{
  const real = global.localStorage, boom = () => { throw new Error('SecurityError'); };
  global.localStorage = { getItem: boom, setItem: boom, removeItem: boom };
  Q.store.set('x', '1'); Q.store.del('x'); assert.strictEqual(Q.store.get('x'), null);
  global.localStorage = real;
}
console.log('storage ok');
// 10. 電腦難度要有高低：困難打簡單 40 場要贏 8 成以上（防止調參數時把順序弄反）
{
  Q.TUNE.spStart = 0.5; let w = 0;
  for (let i = 0; i < 40; i++) {
    const st = Q.newGame([{ slot: 0, c: i % Q.CHARS.length, cpu: true }, { slot: 1, c: (i + 3) % Q.CHARS.length, cpu: true }]), m = [Q.aiNew(3), Q.aiNew(1)];
    for (let k = 0; k < 60 * 180 && !st.over; k++) { Q.step(st, { 0: Q.ai(st, 0, m[0]), 1: Q.ai(st, 1, m[1]) }); st.events = []; }
    w += st.winner === 0;
  }
  assert(w >= 32, 'hard beats easy: ' + w + '/40');
}
console.log('ai levels ok');
// 11. 琪琪：網紅Pose 定格 2 秒（特例上限 poseMax、不擊退）、沛董你不懂是被動只吸沛董、脫掉先扒護盾
{
  const QI = Q.CHARS.findIndex((C) => C.id === 'qi'), GENG = Q.CHARS.findIndex((C) => C.id === 'geng'), XIN = 0;
  const duel = (foe) => { const s = Q.newGame([{ slot: 0, c: QI }, { slot: 1, c: foe }]); run(s, 70, () => ({})); s.fighters[0].x = 900; s.fighters[0].face = 1; s.fighters[1].x = 1000; s.fighters[1].z = s.fighters[0].z; return s; };
  let s = duel(XIN), x0 = s.fighters[1].x, maxStun = 0, frozen = 0;
  for (let i = 0; i < 200; i++) { Q.step(s, { 0: i === 0 ? K.Q : 0 }); maxStun = Math.max(maxStun, s.fighters[1].stun); frozen += s.fighters[1].stun > 0; s.events = []; if (i === 20) assert(s.fighters[1].pose > 0, 'pose label'); }
  assert(Math.abs(maxStun - Q.TUNE.poseMax) < 0.05 && Math.abs(frozen / 60 - Q.TUNE.poseMax) < 0.1, 'pose freezes 2s: ' + maxStun + ' ' + frozen);
  assert(Math.abs(s.fighters[1].x - x0) < 20 && s.fighters[1].dmg === 3, 'pose: no knockback, 3 dmg');
  const drain = (foe) => { const s = duel(foe); s.fighters[0].dmg = 40; const d1 = s.fighters[1].dmg; const ev = []; let lit = 0; for (let i = 0; i < 120; i++) { Q.step(s, { 0: K.E }); ev.push(...s.events.map((e) => e.k)); lit += s.fighters[0].peid > 0; s.events = []; } return { qi: s.fighters[0].dmg, foe: s.fighters[1].dmg - d1, ev, sk: s.fighters[0].sk, cd2: s.fighters[0].cd2, lit }; };
  const g = drain(GENG), x = drain(XIN);
  assert(Math.abs(g.foe - 6) < 0.5 && Math.abs(g.qi - 34) < 0.5 && g.ev.includes('peiname') && g.lit > 100, 'passive drains geng 3/s and heals: ' + JSON.stringify([g.foe, g.qi]));
  assert(x.foe === 0 && x.qi === 40 && !x.ev.includes('peiname') && x.lit === 0, 'no effect on others');
  assert(g.sk === 0 && g.cd2 === 0 && x.sk === 0, 'skill-two button does nothing (passive)');
  s = duel(GENG); s.fighters[1].x = 1400; run(s, 120, () => ({})); assert(s.fighters[1].dmg === 0, 'far from geng: no drain');
  for (const st of [{ tough: 1.5 }, { nap: 1.5 }, { listen: 1.5 }, { shield: 20 }, { inv: 1 }]) {   // 任何免疫狀態都照樣脫掉
    s = duel(GENG); s.fighters[0].cd = 0; Object.assign(s.fighters[1], st);
    run(s, 200, (i) => ({ 0: i === 0 ? K.S : 0 }));
    assert(s.fighters[1].dmg >= 30 && !(s.fighters[1][Object.keys(st)[0]] > 0) && !(s.fighters[0].dmg > 0), 'strip ignores ' + JSON.stringify(st) + ': ' + s.fighters[1].dmg);
  }
}
// 12. 羅盤護盾已移除：沒有技能帶 shield，fighter 也沒有 guard 欄位
for (const [id, k] of Object.entries(Q.KIT)) for (const n of ['s1', 's2']) assert(!k[n].shield && !(k[n].buff && 'guard' in k[n].buff), id + ' ' + n + ' has no shield');
assert(!('guard' in Q.newGame([{ slot: 0, c: 0 }, { slot: 1, c: 1 }]).fighters[0]), 'no guard field');
console.log('qi ok');
// 14. 隊伍：同隊打不到、飛行物穿過隊友；整隊倒下才結束；魔王血量另計、打不飛、不吃控制
{
  const T3 = () => Q.newGame([{ slot: 0, c: 1, team: 0 }, { slot: 1, c: 1, team: 0 }, { slot: 2, c: 1, team: 1 }]);
  let s = T3(); for (const f of s.fighters) f.inv = 0;
  const [a, b] = s.fighters; b.x = a.x + 60; b.z = a.z; a.face = 1; s.fighters[2].x = 1200;
  run(s, 30, (i) => ({ 0: i % 2 ? 0 : K.A }));
  assert.strictEqual(b.dmg, 0, 'teammate not hurt by melee');
  s = Q.newGame([{ slot: 0, c: 0, team: 0 }, { slot: 1, c: 1, team: 0 }, { slot: 2, c: 1, team: 1 }]);
  for (const f of s.fighters) f.inv = 0;
  const [p, m, e] = s.fighters; p.face = 1; m.x = p.x + 80; m.z = p.z; e.x = p.x + 160; e.z = p.z;
  run(s, 20, (i) => ({ 0: i === 0 ? K.A : 0 }));
  assert.strictEqual(m.dmg, 0, 'projectile passes teammate');
  assert(e.dmg > 0, 'projectile hits enemy behind teammate');
  s = T3(); s.fighters[0].out = true; run(s, 1, () => ({}));
  assert(!s.over, 'team with one alive is not beaten');
  s.fighters[1].out = true; run(s, 1, () => ({}));
  assert(s.over && s.winTeam === 1 && s.winner === 2, 'other team wins');
  s = Q.newGame([{ slot: 0, c: 0 }, { slot: 4, c: 1, team: 9, hpMax: 500, boss: { dmgX: 1 } }]);
  const B = s.fighters[1]; assert.strictEqual(Q.hpMax(B), 500, 'boss hp max');
  for (const f of s.fighters) f.inv = 0;
  B.x = s.fighters[0].x + 200; B.z = s.fighters[0].z; s.fighters[0].face = 1;
  run(s, 60, (i) => ({ 0: i === 0 ? K.E : 0 }));   // 小昕技二貼紙：平常會暈 1 秒
  assert(B.dmg > 0 && !(B.stun > 0) && B.poise > 0 && !(B.stick > 0) && B.y === Q.GY, 'boss takes damage but no knockback, only a short flinch');
  const d0 = B.dmg; Q._hurt(s, B, 120); assert(!B.out && B.dmg === d0 + 120, 'boss survives 120 (normal max is 100)');
  assert.strictEqual(Q.label({ slot: 4, boss: 1 }), '魔王');
  console.log('team ok');
}
// 15. 寶物：黃金武器加傷、護盾全隊先扣、藥水救一次、羽毛復活一次（等待復活時隊伍不算全滅）
{
  const mk = (item) => Q.newGame([{ slot: 0, c: 1, team: 0, item }, { slot: 1, c: 1, team: 0 }, { slot: 4, c: 1, team: 1 }]);
  let s = mk('sword'); assert.strictEqual(s.fighters[0].dmgX, 1.25, 'sword');
  s = mk('shield');
  assert(s.fighters[0].shield === 20 && s.fighters[1].shield === 20 && !s.fighters[2].shield, 'shield on whole team');
  const h = s.fighters[0]; Q._hurt(s, h, 15); assert(h.shield === 5 && h.dmg === 0, 'shield absorbs first');
  Q._hurt(s, h, 15); assert(h.shield === 0 && h.dmg === 10, 'rest goes to hp');
  s = mk('potion'); const p = s.fighters[0];
  Q._hurt(s, p, 75); assert(p.dmg === 35 && !p.potion, 'potion heals 40 once: ' + p.dmg);
  Q._hurt(s, p, 65); assert(p.out, 'potion used up');
  s = mk('potion'); Q._hurt(s, s.fighters[0], 100); assert(!s.fighters[0].out && s.fighters[0].dmg === 60, 'potion saves from KO');
  s = mk('feather'); const [x, y] = s.fighters;
  Q._hurt(s, y, 100); assert(y.out && y.revT === 3, 'feather starts revive');
  x.out = true; run(s, 10, () => ({})); assert(!s.over, 'pending revive keeps team alive');
  run(s, 175, () => ({})); assert(!y.out && y.dmg === 50 && y.inv > 0, 'revived at half hp');
  Q._hurt(s, y, 100); run(s, 1, () => ({})); assert(s.over && s.winTeam === 1, 'only one feather');
  console.log('items ok');
}
// 16. 凱哥與合作關卡：隱藏角色不進隨機與首頁；newCoop 魔王血量依人數；電腦隊友只打魔王；打得完
{
  assert(Q.CHARS[Q.KAI].id === 'kai' && Q.CHARS[Q.KAI].hidden, 'kai hidden');
  assert(!Q.CAST.includes(Q.KAI) && Q.CAST.length === Q.CHARS.length - 1, 'cast excludes kai');
  assert.strictEqual(Q.RND, Q.CHARS.length, 'RND after all chars');
  for (let n = 1; n <= 4; n++) {
    const st = Q.newCoop(Array.from({ length: n }, (_, i) => ({ slot: i, c: i, cpu: true })));
    const B = st.fighters.find((f) => f.boss);
    assert(st.coop && B.slot === Q.BOSS.slot && Q.hpMax(B) === Q.BOSS.hp[n] && B.team === 1 && B.c === Q.KAI, 'boss for ' + n);
    assert(st.fighters.filter((f) => !f.boss).every((f) => f.team === 0), 'players same team');
  }
  const st = Q.newCoop([{ slot: 0, c: 1, cpu: true }, { slot: 1, c: 0, cpu: true }]), m = {};
  for (const f of st.fighters) m[f.slot] = Q.aiNew(f.boss ? 'boss' : 3);
  for (let k = 0; k < 60 * 240 && !st.over; k++) { const inp = {}; for (const s in m) inp[s] = Q.ai(st, +s, m[s]); Q.step(st, inp); st.events = []; }
  assert(st.fighters.find((f) => f.boss).dmg > 0, 'cpu allies attack the boss');
  assert(st.over, 'coop match ends');
  console.log('coop ok');
}
// 17. 最終魔王機制：從容不迫、滯空、自我感動與金幣、給你選擇、聽大於說、戰勝自己、凱哥認真了
{
  const S = Q.BOSS, idle = () => ({});
  const mk = (n, cpu = false) => {
    const s = Q.newCoop(Array.from({ length: n }, (_, i) => ({ slot: i, c: i, cpu })));
    for (const f of s.fighters) f.inv = 0;
    const B = s.fighters.find((f) => f.boss); Object.assign(B, { cdS: 99, cdA: 99, cdG: 99, cdR: 99 });   // 預設全部冷卻中，各段只打開要測的
    s.seen = Object.fromEntries(Object.keys(Q.KAI_CUT).map((k) => [k, 1]));   // 特寫另外測（會全場靜止，打亂這裡的秒數）
    return [s, B, s.fighters];
  };
  const poke = (s, t, slot, n = 10) => Q._hit(s, t, slot, n, 100, 5, 30, 1);
  // 每招第一次出現：全場靜止 cut 秒播特寫，這次不出上方台詞橫幅；同一場第二次不再停
  let [s, B, F] = mk(2); s.seen = {};
  B.cdS = 0; F[0].x = B.x - 120; F[0].z = B.z; run(s, 1, idle);
  assert(B.sofa > 0 && s.frz === S.cut && s.frzK === 'kai' && s.seen.sofa, 'first sofa: cut-in freeze');
  const t0 = s.t, so = B.sofa; run(s, Math.round(S.cut * 60) - 1, idle);
  assert(s.t === t0 && B.sofa === so && s.frz > 0, 'everything frozen during cut-in');
  run(s, 2, idle); assert(!(s.frz > 0) && s.t > t0, 'resumes after cut-in');
  Object.assign(B, { sofa: 0, cdS: 0, cdM: 0 }); run(s, 1, idle); assert(B.sofa > 0 && !(s.frz > 0), 'second sofa: no freeze');
  B.sofa = 0; B.dmg = Q.hpMax(B) * 0.65; B.cdR = 0; B.cdM = 0; s.events = []; Q.step(s, {});
  assert(B.refl > 0 && s.frz === S.cut && s.events.some((e) => e.k === 'kaicut' && e.n === 'refl') && !s.events.some((e) => e.k === 'line'), 'first reflect: cut-in instead of banner');
  for (const k of Object.keys(Q.KAI_CUT)) { const K = Q.KAI_CUT[k]; assert(K.n && K.say && K.mean && K.pose, 'cut data ' + k); }
  assert(Q.KAI_CUT.refl.n === '聽大於說' && Q.KAI_CUT.refl.n === Q.CHARS[Q.KAI].s2.n && !Q.KAI_CUT.s2, 'reflect field is skill 2 聽大於說');
  assert(Q.KIT.kaiBoss.s2.n === '話中有話' && Q.KAI_CUT.refl.info.includes(`${S.refl.win} 秒內`) && Q.KAI_CUT.refl.info.includes('滑鏟'), 'boss s2 renamed; reflect info from Q.BOSS numbers');
  // 從容不迫
  [s, B, F] = mk(1);
  B.cdS = 0; F[0].x = B.x - 120; F[0].z = B.z; run(s, 1, idle);
  assert(B.sofa > 0, 'sofa when someone near');
  poke(s, B, 0); assert.strictEqual(B.dmg, 0, 'sofa immune');
  run(s, 61, idle); assert(F[0].dmg > 0, 'sofa shockwave');
  run(s, 130, idle); assert(!(B.sofa > 0) && B.cdS > 0, 'sofa ends then cools down');
  // 空中漫步
  [s, B, F] = mk(1); B.y = Q.GY - 200; B.ground = false; B.vy = 0; B.jn = 1; run(s, 1, idle);
  assert(B.fly, 'hover starts'); run(s, 240, idle); assert(B.y < Q.GY, 'still hovering at 4s'); run(s, 120, idle); assert(B.ground, 'lands after hover');
  // 自我感動
  [s, B, F] = mk(2); B.cdA = 0; run(s, 1, idle);
  assert(B.aweT > 0 && s.coins.length === 2, 'awe: coins = team size');
  poke(s, B, 0); assert(B.dmg === 0 && F[0].moved > 0, 'hitting during awe window → moved');
  B.aweT = 0; poke(s, B, 0); assert.strictEqual(B.dmg, 0, 'moved player deals nothing');
  const c0 = s.coins[0]; F[1].x = c0.x; F[1].z = c0.z; run(s, 1, idle); assert.strictEqual(s.coins.length, 2, 'unaffected cannot pick coin');
  F[0].x = c0.x; F[0].z = c0.z; F[1].x = 1200; run(s, 1, idle); assert(!(F[0].moved > 0) && s.coins.length === 1, 'coin cures moved');
  poke(s, B, 0); assert(B.dmg > 0, 'cured player hits again');
  // 給你選擇：分兩邊 → 破解；全擠同一邊 → 那邊的懲罰；沒進門 → 兩種都吃
  const gate = (place) => {
    const [s, B, F] = mk(2); B.dmg = Q.hpMax(B) * 0.35; B.cdG = 0; run(s, 1, idle);
    assert(s.gate, 'gate opens at 70%'); F.filter((f) => !f.boss).forEach((f) => { f.z = s.gate.z; }); place(s.gate, F); run(s, 60 * S.gate.t, idle); assert(!s.gate, 'gate closes');
    return [B, F];
  };
  [B, F] = gate((g, F) => { F[0].x = g.ax; F[1].x = g.bx; });
  assert(F[0].dmg === 0 && F[1].dmg === 0 && !(F[0].mute > 0) && B.expo > 0, 'split team solves the choice');
  [B, F] = gate((g, F) => { F[0].x = F[1].x = g.ax; });
  assert(F[0].dmg === 30 && !(F[0].mute > 0) && !(B.expo > 0), 'door A: lose 30% current hp');
  [B, F] = gate((g, F) => { F[0].x = F[1].x = g.bx; });
  assert(F[0].dmg === 0 && F[0].mute > 0, 'door B: muted');
  [B, F] = gate((g, F) => { F[0].x = F[1].x = 800; });
  assert(F[0].dmg === 30 && F[0].mute > 0, 'no door: both');
  [B, F] = gate((g, F) => { F[0].x = F[1].x = g.ax; F[0].shield = F[1].shield = 30; });   // 卡丁車名次護盾不能吸掉門的懲罰
  assert(F[0].dmg === 30 && F[1].dmg === 30 && F[0].shield === 30, 'door A ignores shield');
  { const [s, B4] = mk(4), F4 = s.fighters.filter((f) => !f.boss); B4.dmg = Q.hpMax(B4) * 0.35; B4.cdG = 0; run(s, 1, idle);   // 4 人 3:1 不平均 → A 門 3 人扣血、B 門 1 人封技
    F4.forEach((f, i) => { f.x = i < 3 ? s.gate.ax : s.gate.bx; f.z = s.gate.z; }); run(s, 60 * S.gate.t, idle);
    assert(F4.slice(0, 3).every((f) => f.dmg === 30) && F4[3].dmg === 0 && F4[3].mute > 0 && !(B4.expo > 0), '3:1 uneven → punished'); }
  { const [s, boss] = mk(3), members = s.fighters.filter((f) => !f.boss);
    boss.dmg = Q.hpMax(boss) * 0.35; boss.cdG = 0; run(s, 1, idle);
    members.forEach((f, i) => { f.x = i < 2 ? s.gate.ax : s.gate.bx; f.z = Q.ZC; });
    run(s, 60 * S.gate.t, idle);
    assert(members[0].dmg === 30 && members[1].dmg === 30 && members[2].mute > 0 && !boss.expo, '2:1 does not solve the gate');
  }
  [B, F] = gate((g, F) => {
    Object.assign(F[0], { x: g.ax, z: Q.ZC + g.r + 12, shield: 30 });
    Object.assign(F[1], { x: g.bx, z: Q.ZC });
  });
  assert(F[0].dmg === 30 && F[0].mute > 0 && F[0].shield === 30 && !B.expo, 'aligned horizontally but outside the circle: damage and silence');
  { const [s, boss, F] = mk(2); boss.dmg = Q.hpMax(boss) * 0.35; boss.cdG = 0; run(s, 1, idle);
    F[0].x = 800; F[1].x = s.gate.bx;
    boss.dmg = Q.hpMax(boss) * (1 - S.dark.at);
    run(s, 1, idle);
    assert(s.gate && !s.dark, 'entering the clone threshold does not cancel an active gate');
    run(s, 60 * S.gate.t, idle);
    assert(!s.gate && s.dark && F[0].dmg === 30 && F[0].mute > 0, 'gate penalties resolve before the clone phase');
  }
  { const [s, boss, F] = mk(1); boss.dmg = Q.hpMax(boss) * 0.35; boss.cdG = 0; run(s, 1, idle);
    F[0].x = s.gate.bx; F[0].z = s.gate.z; run(s, 60 * S.gate.t, idle);
    assert(F[0].dmg === 0 && F[0].mute > 0 && !boss.expo, 'solo can choose silence instead of damage');
  }
  { const [s, boss, F] = mk(2); boss.dmg = Q.hpMax(boss) * 0.35; boss.cdG = 0; run(s, 1, idle);
    Object.assign(F[0], { x: s.gate.bx, z: s.gate.z });
    Object.assign(F[1], { cpu: true, x: s.gate.ax + 195, z: s.gate.z + 125 });
    const ally = Q.aiNew('ally');
    run(s, 60 * S.gate.t, () => ({ 1: Q.ai(s, 1, ally) }));
    assert(!s.gate && boss.expo > 0 && F[0].dmg === 0 && F[1].dmg === 0, 'computer teammate fills the other circle in both axes');
  }
  // 聽大於說：反射；兩位真人 win 秒內各打一下就破；只剩一位真人時滑鏟撞他才破
  [s, B, F] = mk(2); B.dmg = Q.hpMax(B) * 0.65; B.cdR = 0; run(s, 1, idle);
  assert(B.refl === S.refl.t, 'reflect field'); const bd = B.dmg;
  poke(s, B, 0); assert(B.dmg === bd && F[0].dmg === 10, 'damage reflected');
  run(s, 30, idle); poke(s, B, 1); assert(B.refl === 0 && B.expo > 0 && B.stun > 0, 'both humans within 1s break it');
  poke(s, B, 0, 10); assert.strictEqual(B.dmg, bd + 13, 'exposed: ×1.3');
  [s, B, F] = mk(1); B.dmg = Q.hpMax(B) * 0.65; B.cdR = 0; run(s, 1, idle); assert.strictEqual(B.refl, S.refl.solo, 'solo reflect is short');
  poke(s, B, 0); assert(B.refl > 0, 'solo: hitting alone does not break it');
  F[0].x = B.x - 160; F[0].z = B.z; F[0].dg = 0; run(s, 1, () => ({ 0: K.V | K.R })); run(s, 20, idle);
  assert(B.refl === 0 && B.expo > 0 && B.stun > 0, 'solo: slide into kai breaks reflect');
  [s, B, F] = mk(2); B.dmg = Q.hpMax(B) * 0.65; B.cdR = 0; run(s, 1, idle);
  F[0].x = B.x - 160; F[0].z = B.z; run(s, 1, () => ({ 0: K.V | K.R })); run(s, 20, idle);
  assert(B.refl > 0, 'two humans: sliding does not break it');
  [s, B, F] = mk(2, true); B.dmg = Q.hpMax(B) * 0.65; B.cdR = 0; run(s, 1, idle); poke(s, B, 0); run(s, 10, idle); poke(s, B, 1);
  assert(B.refl > 0, 'cpu allies cannot break reflect');
  // 戰勝自己 → 分身 → 認真了
  [s, B, F] = mk(2); B.expo = 3; Q._hurt(s, B, 9999);
  assert(!B.out && B.dmg === Q.hpMax(B) * (1 - S.dark.at), 'boss hp locks at 20%');
  run(s, 1, idle); const cl = s.fighters.filter((f) => f.of !== undefined);
  assert(s.dark && cl.length === 2 && cl.every((c) => c.team === B.team && c.cpu && c.dmgX === S.dark.cloneX), 'one dark clone per member');
  assert(B.inv > 0 && B.y < Q.GY && !(B.expo > 0), 'boss flies up, invulnerable, no leftover weak spot');
  for (const c of cl) c.inv = 0;
  const mine = cl.find((c) => c.of === 0);
  assert(poke(s, mine, 0) === false && mine.dmg === 0, 'cannot hurt own clone');
  poke(s, mine, 1); assert(mine.dmg > 0, 'teammate can');
  run(s, 1, idle); assert(s.dark && !s.over, 'still dark while a clone lives');
  for (const c of cl) Q._hurt(s, c, 999);
  run(s, 1, idle); assert(!s.dark && s.rage && B.spd === S.spd * S.rage.spdX, 'all clones down → rage');
  run(s, 60, idle); assert(B.ground && !(B.inv > 0), 'boss lands');
  Q._hurt(s, B, 9999); run(s, 1, idle); assert(s.over && s.winTeam === 0, 'beat the boss');
  // 只剩自己時可以打自己的分身
  [s, B, F] = mk(2); Q._hurt(s, B, 9999); run(s, 1, idle);
  const solo = s.fighters.find((f) => f.of === 0); solo.inv = 0; Q._hurt(s, F[1], 999); poke(s, solo, 0); assert(solo.dmg > 0, 'last member can hit own clone');
  // 玩家凱哥自己召喚的分身：不能讓魔王一直卡在空中，魔王分身也不能跟它撞編號
  { const s = Q.newCoop([{ slot: 0, c: Q.KAI }, { slot: 1, c: 0 }]); s.seen = Object.fromEntries(Object.keys(Q.KAI_CUT).map((k) => [k, 1]));
    for (const f of s.fighters) f.inv = 0;
    const B = s.fighters.find((f) => f.boss), P = s.fighters[0];
    P.cd = 0; run(s, 1, () => ({ 0: K.S })); run(s, 300, idle);
    assert(s.fighters.some((f) => f.by === 0 && !f.out), 'player kai summoned clones');
    Q._hurt(s, B, 9999); run(s, 1, idle);
    const slots = s.fighters.map((f) => f.slot); assert(new Set(slots).size === slots.length, 'clone slots unique ' + slots);
    for (const c of s.fighters.filter((c) => c.of !== undefined && c.team === B.team)) Q._hurt(s, c, 999);
    run(s, 2, idle); assert(!s.dark && s.rage && s.fighters.some((f) => f.by === 0 && !f.out), 'player clones do not keep the boss in the air'); }
  // 範圍判定和地上的橢圓一致：斜角在橢圓外就打不到
  { const [s, B, F] = mk(1); B.cdS = 0; F[0].x = B.x - 120; F[0].z = B.z; run(s, 1, idle);
    const r = S.sofa.r; F[0].x = B.x - r * 0.85; F[0].z = B.z + r / 2 * 0.85; F[0].y = Q.GY; F[0].vx = F[0].vz = 0;
    run(s, 61, () => { F[0].x = B.x - r * 0.85; F[0].z = B.z + r / 2 * 0.85; return {}; }); assert.strictEqual(F[0].dmg, 0, 'outside the drawn ellipse corner'); }
  console.log('boss rules ok');
}
{ const r = require('./boss.js').sim(12);   // 魔王難度防呆（6 場時 4 人全勝的機率約三分之一，太容易誤擋）：數值改壞（太難或太簡單）會擋下來；正式調整用 node test/boss.js 30
  assert(r[0] <= 0.7, 'solo vs boss too easy ' + r[0]);
  assert(r[3] > 0 && r[3] <= 0.95, 'four vs boss ' + r[3]);   // 12/7 二度調強後基準電腦 4 人約 30%：12 場至少要贏 1 場（全輸機率約 1.4%）
  console.log('boss ok', r.map((x) => Math.round(x * 100) + '%').join(' ')); }
// 13. 平衡防呆：困難電腦互打每組 10 場，沒有角色總勝率超過 80% 或低於 20%（實戰開場必殺只充一半）
{ Q.TUNE.spStart = 0.5; const { rate } = require('./balance.js').sim(10); Q.TUNE.spStart = 0;
  rate.forEach((x, c) => assert(x >= 0.2 && x <= 0.8, Q.CHARS[c].def + ' win rate ' + x));
  console.log('balance ok'); }
// 18. 必殺事件帶施放者的角色：同一種必殺有好幾個角色共用（沛董、凱哥都是芭蕾分身），畫面不能用種類反查（會跳出別人的橫幅）
{ Q.SUPER = 1.4;   // 要有過場才會發 spgo
  for (const C of Q.CHARS) {
    const c = Q.CHARS.indexOf(C), s = duel(c, 1000), seen = {};
    for (let i = 0; i < 300; i++) { Q.step(s, { 0: i === 0 ? K.S : 0 }); for (const e of s.events) if (e.k === 'sp' || e.k === 'spgo' || e.k === 'sp3') seen[e.k] = e.n; s.events = []; }
    assert(seen.sp === c && seen.spgo === c && seen.sp3 === c, C.id + ' special events carry caster ' + JSON.stringify(seen));
  }
  Q.SUPER = 0; console.log('special caster ok'); }
// 19. 解鎖後的玩家凱哥：給你選擇（兩圈揭曉）、聽大於說（短反彈）；魔王用自己的招式表，不受影響
{ const KS = Q.KIT.kai, G = KS.s1.gate;
  assert(Q.kitOf(Q.KAI).s1.gate && Q.kitOf(Q.KAI, 1).s1.ring && Q.kitOf(Q.KAI, 1).s1.n === Q.KAI_CUT.sofa.n, 'player kai and boss kai use separate kits');
  // 四人：凱哥＋站壞圈、站好圈、哪都沒去各一人
  const s = Q.newGame([0, 1, 2, 3].map((slot) => ({ slot, c: slot ? 1 : Q.KAI }))); run(s, 60, () => ({}));
  s.fighters.forEach((f) => { f.dmg = 20; });
  press(s, K.Q, 30);
  const z = s.zones.find((q) => q.k === 'kgate'); assert(z && z.life > G.t - 1, 'gate zone up');
  const bad = z.bad === 'a' ? z.ax : z.bx, ok = z.bad === 'a' ? z.bx : z.ax, [, A, B, C] = s.fighters;
  const ev = []; for (let i = 0; i < 60 * G.t; i++) { A.x = bad; B.x = ok; C.x = 800; Q.step(s, {}); ev.push(...s.events); s.events = []; }
  assert(!s.zones.some((q) => q.k === 'kgate'), 'gate resolved');
  assert(A.dmg === 20 + Math.round(80 * G.cut) && B.dmg === 20 && C.dmg === 20 + Math.round(80 * G.miss), 'gate: bad ' + A.dmg + ' ok ' + B.dmg + ' none ' + C.dmg);
  assert(s.fighters[0].dmg === 20 && ev.some((e) => e.k === 'kgate' && e.n === 'bad' && e.x === bad), 'caster untouched, reveal event');
  assert(!JSON.parse(Q.snapshot({ zones: [z] })).zones[0].bad, 'bad circle hidden from online clients');
  // 聽大於說：反彈期間打凱哥，傷害回到攻擊者身上；時間到就恢復正常
  const r = pair('kai', 0, 980); r.fighters[1].face = -1; press(r, K.E, 2);
  assert(r.fighters[0].listen > 0, 'listen on'); const K0 = r.fighters[0];
  Q._hit(r, K0, 1, 10, 0, 0, 0, 1);
  assert(K0.dmg === 0 && r.fighters[1].dmg === 10, 'listen reflects ' + K0.dmg + '/' + r.fighters[1].dmg);
  run(r, 60 * KS.s2.buff.listen + 2, () => ({})); Q._hit(r, K0, 1, 10, 0, 0, 0, 1);
  assert(K0.dmg === 10, 'listen ends');
  // 技能名：事件帶招名（魔王用魔王招式表的名字）
  const e = []; const t = pair('kai', 0, 1200); t.fighters[0].cd1 = 0; Q.step(t, { 0: K.Q }); e.push(...t.events);
  assert(e.some((x) => x.k === 'sk' && x.n.s === '給你選擇' && x.n.c === Q.KAI), 'skill event carries name');
  console.log('kai player ok'); }
// 20. 玩家凱哥戰勝自己：每位對手一個半血分身（電腦、凱哥這隊），凱哥空中觀戰（不能動、打不到、必殺不充）；分身全倒才降落；分身打贏算凱哥贏、排名不列分身
{ const S = Q.SP.dark, s = Q.newGame([0, 1, 2].map((slot) => ({ slot, c: slot ? 1 + slot : Q.KAI }))); run(s, 60, () => ({}));
  const [k, a, b] = s.fighters; a.dmg = 40; b.dmg = 90; k.cd = 0;
  run(s, 1, () => ({ 0: K.S })); run(s, 60 * 4, () => ({}));
  const C = s.fighters.filter((f) => f.by === 0);
  assert(C.length === 2 && C.every((c) => c.slot > Q.BOSS.slot && c.cpu && c.team === k.team && c.c === s.fighters[c.of].c), 'one clone per foe');
  assert(Q.hpMax(C.find((c) => c.of === 1)) === Math.round(60 * S.hp) && Q.hpMax(C.find((c) => c.of === 2)) === S.min, 'clone hp = current × ' + S.hp + ' (min ' + S.min + ')');
  const x0 = k.x; run(s, 30, () => ({ 0: K.R | K.A }));
  assert(k.sky && k.fly && k.x === x0 && k.atk === 0 && k.cd > S.cd - 0.1, 'kai floats, cannot act, no charge ' + [k.sky, k.fly, k.x, x0, k.atk, k.cd]);
  Q._hit(s, k, 1, 10, 0, 0, 0, 1); assert(k.dmg === 0, 'kai untouchable in the sky');
  for (const c of C) Q._hurt(s, c, 999); run(s, 60, () => ({}));
  assert(!k.sky && !k.fly && k.ground, 'clones down: kai lands');
  run(s, 30, () => ({ 0: K.R })); assert(k.x > 800, 'kai controllable again');
  // 分身把最後的對手打倒：勝者是凱哥本人
  const w = Q.newGame([{ slot: 0, c: Q.KAI }, { slot: 1, c: 1 }]); run(w, 60, () => ({})); w.fighters[0].cd = 0; run(w, 1, () => ({ 0: K.S })); run(w, 60 * 4, () => ({}));
  const cl = w.fighters.find((f) => f.by === 0); Q._hurt(w, w.fighters[1], 999); run(w, 1, () => ({}));
  assert(w.over && w.winner === 0 && Q.ranking(w).every((f) => f.of === undefined), 'clone win counts for kai; ranking has no clones ' + w.winner + ' ' + !!cl);
  console.log('kai dark ok'); }

// 21. 第二期資料：每題四個選項、剛好一個正確、每個選項都有反應；兩章設定（問答 → 魔王）
{ const P = Q.PUZZLES;
  assert(P[0].id === 'door', 'first puzzle is the door');
  for (const p of P) {
    assert(p.scene && p.opts.length === 4 && p.opts.filter((o) => o.ok).length === 1, p.id + ': scene + 4 options, one answer');
    for (const o of p.opts) assert(o.n && (typeof o.say === 'string' ? o.say : o.say.length && o.say.every((x) => typeof x === 'string' && x)) && typeof o.who === 'string', p.id + ' option text ' + o.n);
  }
  assert(new Set(P.map((p) => p.id)).size === P.length, 'puzzle ids unique');
  const fs = require('fs'), path = require('path'), miss = [];   // 缺圖只提醒（遊戲有代替圖），不擋測試
  for (const p of P) for (let k = -1; k < 4; k++) for (const C of (k >= 0 && p.opts[k].byChar ? Q.CHARS.filter((c) => c.id !== 'kai') : [null])) {
    const f = `art/story/${p.id}/${k < 0 ? 'scene' : 'a' + (k + 1) + (C ? '-' + C.id : '')}.webp`;
    if (!fs.existsSync(path.join(__dirname, '..', f))) miss.push(f);
  }
  if (miss.length) console.log('（提醒）題目缺圖：' + miss.join('、'));
  const order = [];
  for (let ch = 0; ch >= 0; ch = Q.nextChapter(ch)) order.push(Q.CHAPTERS[ch].k);
  assert(order.join() === 'kart,puz,pop,boss' && Q.CHAPTERS.every((c) => Q.okMap(c.map)) && Q.STORY.ch.length === Q.CHAPTERS.length && Q.STORY.chName.length === Q.CHAPTERS.length, 'chapters');
  console.log('chapter data ok'); }

// 22. 解謎：先選先算、選錯全隊扣血不會倒且選項變灰、選對（有凱哥台詞先講）換下一題、全對過關
{ const Z = Q.PZ, idle = () => ({}), sec = (t) => Math.ceil(t * 60) + 1;
  const s = Q.newPuzzle([{ slot: 0, c: 0 }, { slot: 1, c: 1 }, { slot: 2, c: 2, cpu: true }], ['door', 'door']);
  const q = Q.puzOf(s), bads = q.opts.map((o, k) => k).filter((k) => !q.opts[k].ok), bad = bads[0], good = q.opts.findIndex((o) => o.ok);
  const pick = (slot, k) => { const ok = Q.puzChoose(s, slot, k); if (ok) { Q.puzNext(s, slot); Q.puzNext(s, slot); } return ok; };   // 選＋點兩下（先看完、再繼續）
  assert(bads.length === 3 && Q.puzCan(s, 0, good) === 'lock' && !Q.puzChoose(s, 0, good), 'shezhai locked until the other three were tried');
  assert(Q.puzChoose(s, 1, bad) && !Q.puzChoose(s, 0, bads[1]), 'first pick wins, second ignored while showing');
  run(s, 30, () => ({ 0: K.R | K.A })); assert(s.fighters[0].x === 416 && s.fighters[0].atk === 0, 'nobody moves during the puzzle');
  run(s, sec(Z.show) + 600, idle); assert(s.puz.ph === 'show' && s.puz.t === 0, 'reaction stays until someone clicks');   // 12/7：不再自動跳回去
  assert(!Q.puzNext(s, 7) && !Q.puzNext(s, 4), 'only a living teammate can continue');
  assert(Q.puzNext(s, 0) && s.puz.ph === 'ask' && s.puz.used.includes(bad) && s.puz.tries === 1, 'wrong: click → back to asking, option greyed');
  assert(s.fighters.every((f) => f.dmg === 0), 'wrong answers no longer cost HP (they are mandatory now)');
  assert(!Q.puzChoose(s, 0, bad), 'greyed option cannot be picked again');
  assert(!Q.puzChoose(s, 0, 9) && !Q.puzChoose(s, 7, good) && !Q.puzChoose(s, 0, 1.5), 'invalid picks rejected');
  assert(Q.puzCan(s, 1, bads[1]) === 'wait' && !Q.puzChoose(s, 1, bads[1]), 'turns: player 1 waits until player 0 has picked');
  assert(pick(0, bads[1]) && Q.puzCan(s, 1, bads[2]) === '' && Q.puzCan(s, 0, bads[2]) === '', 'everyone picked → new round, both may pick');
  assert(pick(1, bads[2]) && Q.puzCan(s, 1, good) === 'wait' && Q.puzCan(s, 0, good) === '', 'all three tried → shezhai opens, for whoever has not picked this round');
  Q.puzChoose(s, 0, good); run(s, sec(Z.show), idle); Q.puzNext(s, 1);
  assert(s.puz.ph === 'kai' && s.puz.i === 0, 'right: click → kai speaks first');
  const kaiN = [q.kai].flat().length, talkOut = (x, by) => { for (let j = 0; j < kaiN; j++) Q.puzNext(x, by); };   // 每句點一下，最後一句再點 → 捲進隧道
  run(s, 600, idle); assert(s.puz.ph === 'kai' && s.puz.li === 0 && !s.puz.go, 'kai waits on each line until someone clicks');   // 12/10：不再自動講
  assert(Q.puzNext(s, 0) && s.puz.li === 1, 'click → next kai line');
  assert(!Q.puzNext(s, 7), 'only a teammate can advance kai');
  s.puz.li = 0; talkOut(s, 0); assert(s.puz.go === 1 && s.puz.ph === 'kai', 'last line clicked → warp starts');
  assert(!Q.puzNext(s, 0), 'warp cannot be clicked through');
  run(s, sec(Z.kai), idle); assert(s.puz.i === 1 && s.puz.ph === 'ask' && !s.puz.used.length && !s.puz.who.length, 'next question, greys and turns cleared');
  pick(0, bads[0]); pick(1, bads[1]); pick(0, bads[2]);
  Q.puzChoose(s, 1, good); Q.puzNext(s, 1); assert(s.puz.ph === 'show' && s.puz.t === 0, 'early click shows the whole reaction first'); Q.puzNext(s, 1); talkOut(s, 1); run(s, sec(Z.kai), idle);
  assert(s.over && s.winTeam === 0 && s.puz.ph === 'done', 'all answered: chapter cleared');
  const so = Q.newPuzzle([{ slot: 0, c: 0 }]);   // 單人：自己連選四次，不用等誰
  for (const k of [...bads, good]) assert(Q.puzChoose(so, 0, k), 'solo picks every option in turn ' + k), Q.puzNext(so, 0), Q.puzNext(so, 0);
  assert(so.puz.ph === 'kai', 'solo reaches the vortex');
  const d = Q.newPuzzle([{ slot: 0, c: 0 }]);
  assert(d.puz.ids.join() === 'door', 'default: only the door question');
  assert(JSON.parse(Q.snapshot(d)).puz.ph === 'ask', 'puzzle state reaches clients');
  const many = Q.PUZZLES.find((p) => p.opts.some((o) => Array.isArray(o.say))), mk = many.opts.findIndex((o) => Array.isArray(o.say)), L = many.opts[mk].say.length;
  const e = Q.newPuzzle([{ slot: 0, c: 0 }], [many.id]); Q.puzChoose(e, 0, mk);
  assert(Math.abs(e.puz.t0 - (L * Z.rant + Z.hold)) < 1e-9, 'rant lasts long enough for every line');
  run(e, Math.floor((L * Z.rant) * 60) - 2, idle); assert(e.puz.ph === 'show', 'still ranting before the last line + hold');
  console.log('puzzle ok'); }

// 24. 章節：兩種關卡、血量帶入、倒下的人半血歸隊、不會帶成負數
{ const team = [{ slot: 0, c: 0 }, { slot: 1, c: 1, cpu: true }];
  const a = Q.newChapter(team, 1, {}), c = Q.newChapter(team, 2, {});
  assert(a.puz && a.ch === 1 && c.coop && c.ch === 2, 'chapter kinds');
  const H = Q.hpMax(a.fighters[0]), R = Q.CARRY;
  a.fighters[0].dmg = H * 0.5; Object.assign(a.fighters[1], { dmg: H, out: true });
  const cr = Q.carryOut(a);
  assert(Math.abs(cr[0] - H * (0.5 - R.heal)) < 0.01 && Math.abs(cr[1] - H * (1 - R.outHp - R.heal)) < 0.01, 'carry math ' + JSON.stringify(cr));
  const n = Q.newChapter(team, 2, cr);
  assert(Math.abs(n.fighters[0].dmg - cr[0]) < 0.01 && !n.fighters[1].out && n.fighters.find((f) => f.boss).dmg === 0, 'carry applied to players only');
  assert(Q.carryOut(Q.newChapter(team, 1, {}))[0] === 0, 'carry never negative');
  console.log('chapters ok'); }
// 劇情過場：魔王關前不破梗（沒有「凱哥」）、每張正式插圖都是 16:9 原圖、暫代畫面有拼法、台詞依人數（一個人不說「你們」）
{ const S = Q.STORY, said = (L) => typeof L === 'string' ? L : L.say, text = (k) => S[k].lines.map(said).join('');
  const boss = Q.CHAPTERS.findIndex((c) => c.k === 'boss'), notBoss = (a) => a.filter((_, i) => i !== boss);
  const pre = [...S.intro, ...Object.values(S.twist).flat(), S.go, ...notBoss(S.ch), ...notBoss(S.chName), text('kart'), text('stage'), ...Object.values(S.popClear), S.popWin, S.popLose, ...Q.PUZZLES.flatMap((q) => [q.kai].flat())].join('');
  assert(!pre.includes('凱哥') && S.kart.who === S.anon && S.stage.who === '？？？', 'no spoiler before the boss');
  assert(S.stage.lines.length === 4 && S.kart.lines.length === 3 && S.end.lines.length === 6 && S.end.cut && S.stage.burst, 'scene lines');
  for (const k of ['kart', 'stage', 'end']) for (const L of S[k].lines) {
    assert(!L.pic || Q.SCENE_PIC[L.pic], 'scene pic ' + L.pic);
    assert(!Q.said(said(L), 1).includes('你們') && Q.said(said(L), 3).replace(/\{們\}/g, '') === Q.said(said(L), 3), 'solo wording ' + said(L));
  }
  assert(Q.said(S.end.lines[1], 1).includes('你真正') && Q.said(S.end.lines[1], 2).includes('你們真正'), 'said');
  assert(typeof S.go === 'string' && S.chName[boss].includes('凱哥') && S.popClear.line.includes('{n}'), 'go / boss title / pop clear');
  for (const [k, P] of Object.entries(Q.SCENE_PIC)) {
    assert(P.img || ['kai', 'photo', 'photoKai'].includes(P.comp), 'pic source ' + k);
    if (!P.img) continue;
    const b = require('fs').readFileSync(require('path').join(__dirname, '..', P.img));
    const x = b.toString('ascii', 12, 16) === 'VP8X', w = x ? b.readUIntLE(24, 3) + 1 : b.readUInt16LE(26) & 0x3fff, h = x ? b.readUIntLE(27, 3) + 1 : b.readUInt16LE(28) & 0x3fff;   // WebP 檔頭：延伸格式 VP8X／一般 VP8
    assert(b.toString('ascii', 8, 12) === 'WEBP' && Math.abs(w / h - 16 / 9) < 0.01, k + ' art 16:9 ' + w + 'x' + h);
  }
  assert(S.thoughts.length === 8, 'thoughts');
  console.log('scenes ok'); }
// 25. 魔王戰開場：凱哥從場外飛到中央落地、倒數 3 秒，期間誰都不能動；之後才開打
{ const E = Q.BOSS.entry, s = Q.newChapter([{ slot: 0, c: 0 }], 2, {}), B = s.fighters.find((f) => f.boss), P = s.fighters[0], x0 = P.x, ev = [];
  assert(s.intro > 0 && B.x > Q.FLOOR.x1 && !B.ground, 'boss starts off-stage in the air');
  const go = (n, inp) => { for (let i = 0; i < n; i++) { Q.step(s, inp); ev.push(...s.events.map((e) => e.k + (e.k === 'count' ? e.n : ''))); s.events = []; } };
  go(Math.round(E.fly * 60), { 0: K.R | K.A });
  assert(B.ground && Math.abs(B.x - (Q.FLOOR.x0 + Q.FLOOR.x1) / 2) < 1 && B.y === 704 && ev.includes('bossland'), 'boss lands mid-stage');
  go(Math.round((E.wait + E.count) * 60) - 1, { 0: K.R | K.A });
  assert(P.x === x0 && P.atk <= 0 && s.t === 0 && s.intro > 0, 'nobody moves during entry');
  assert(ev.join() === 'bossland,count3,count2,count1', 'countdown 3-2-1: ' + ev.join());
  go(1, {}); assert(s.intro === 0 && ev.at(-1) === 'count0', 'go');
  go(30, { 0: K.R }); assert(P.x > x0, 'players move after countdown');
  console.log('boss entry ok'); }
// 26. 卡丁車：補電腦到 6 台、開場倒數期間不動；電腦完成三圈抵達紅門、名次 1～6 不重複；名次換回血；真人掛機也會結束
{ const KC = Q.KART, HW = Q.TRACK.w / 2, team = [{ slot: 0, c: 0, cpu: true }, { slot: 1, c: 1, cpu: true }];
  const s = Q.newChapter(team, 0, {}), m = {}, x0 = s.fighters.map((f) => f.x);
  assert(s.kart && s.fighters.length === KC.n && new Set(s.fighters.map((f) => f.c)).size === KC.n && !s.fighters.some((f) => f.c === Q.KAI), 'six karts, no 凱哥');
  let walls = 0, maxLat = 0;
  for (let i = 0; i < 60 * 360 && !s.over; i++) {
    const inp = {}; for (const f of s.fighters) inp[f.slot] = Q.ai(s, f.slot, (m[f.slot] = m[f.slot] || Q.aiNew('ref')));
    Q.step(s, inp);
    if (s.intro > 0) assert(s.fighters.every((f, j) => f.x === x0[j]), 'frozen during countdown');
    if (Math.abs(s.t - 1.5) < Q.DT / 2) assert(s.fighters.every((f) => f.v > 8 && Math.abs(Math.atan2(Math.sin(f.h - Q.trackPt(f.prog).h), Math.cos(f.h - Q.trackPt(f.prog).h))) < 0.3),   // 12/11：倒數後電腦不會誤判卡住而倒車、車頭打歪
      'clean start: ' + s.fighters.map((f) => f.v.toFixed(1) + '/' + f.h.toFixed(2)).join(' '));
    walls += s.events.filter((e) => e.k === 'kwall').length; s.events = [];
    for (const f of s.fighters) maxLat = Math.max(maxLat, Math.abs(Q.trackNear(f.x, f.z, f.ti).lat));
  }
  assert(s.over && s.fighters.every((f) => f.fin > 0 || f.prog > Q.trackPath.finish - .2 * Q.trackPath.L), 'everyone (nearly) finishes: t=' + s.t.toFixed(1));   // 道具、互撞會拉開差距：自己隊跑完 2 秒就收，後面的可能差一點點
  assert(s.t > 140 && s.t < 320, 'race length ' + s.t.toFixed(1));   // 2026-12-22 單圈加長至 ~1,530m（極速 20）
  assert(walls <= 7 && maxLat < HW + KC.wall + 0.1, 'AI stays on track: walls ' + walls + ' maxLat ' + maxLat.toFixed(1));   // 2026-12-10 實測 30 個種子：6 台三圈共擦牆 2～6 次（原本 ≤3 只是剛好碰到好種子）；不出界由 maxLat 把關
  assert(s.fighters.map((f) => f.place).sort().join() === '1,2,3,4,5,6', 'unique places');
  const cr = Q.carryOut(s), me = s.fighters.find((f) => f.slot === 0), H = Q.hpMax(me);
  assert(cr[0] === 0 && cr[1] === 0 && cr.sh[0] === Math.round(H * (KC.bonus[me.place - 1] || 0)), 'place → shield, no heal ' + JSON.stringify(cr));
  const pz = Q.newChapter(team, 1, cr), cr2 = Q.carryOut(pz), bo = Q.newChapter(team, 2, cr2);   // 護盾穿過敲門關、到魔王戰才套用
  assert(!pz.fighters.some((f) => f.shield) && JSON.stringify(cr2.sh) === JSON.stringify(cr.sh), 'shield passes through puzzle');
  assert(bo.fighters.filter((f) => f.team === 0).every((f) => (f.shield || 0) === (cr.sh[f.slot] || 0)), 'boss gets place shield');
  const b = Q.newChapter([{ slot: 0, c: 0 }], 0, { 0: H * 0.5 });   // 真人整場不按：其他車跑完後 timeout 秒結束，掛機的排最後
  for (let i = 0; i < 60 * 360 && !b.over; i++) { const inp = {}; for (const f of b.fighters) if (f.cpu) inp[f.slot] = Q.ai(b, f.slot, (m['b' + f.slot] = m['b' + f.slot] || Q.aiNew('ref'))); Q.step(b, inp); b.events = []; }
  const p = b.fighters.find((f) => f.slot === 0);
  assert(b.over && p.place === KC.n && !p.fin && Math.abs(Q.carryOut(b)[0] - H * 0.5) < 0.01 && Q.carryOut(b).sh[0] === 0, 'idle human still ends, last, no shield');
  console.log('kart ok', s.t.toFixed(1) + 's'); }
// 26b. 卡丁車操作：不踩油門不會動、前進／放開滑行／煞車後倒車、加速鍵用氮氣、道具（香蕉皮、罰單、護身公文、道具箱）、互撞彈開、坡度
{ const KC = Q.KART, L = Q.trackPath.L;
  const mk = () => { const s = Q.newKart([{ slot: 0, c: 0 }, { slot: 1, c: 1 }]); s.fighters = s.fighters.filter((f) => f.slot < 2); return [s, s.fighters.find((f) => f.slot === 0), s.fighters.find((f) => f.slot === 1)]; };
  const go = (s, n, inp) => { const ev = []; for (let i = 0; i < n; i++) { Q.step(s, inp(i)); ev.push(...s.events); s.events = []; } return ev; };
  let [s, A, B] = mk();
  go(s, 120, () => ({})); assert(A.v === 0 && A.prog < -5, 'no auto throttle');
  go(s, 120, () => ({ 0: K.U })); const v1 = A.v; assert(v1 > 12, 'throttle ' + v1);
  go(s, 60, () => ({})); assert(A.v > 0 && A.v < v1, 'coast slows down');
  go(s, 100, () => ({ 0: K.D })); assert(A.v < 0 && A.v >= -KC.rev, 'holding reverse brakes to a stop then backs up');
  [s, A, B] = mk(); A.nb = 1;
  go(s, 30, () => ({ 0: K.U | K.V })); assert(A.nb === 0 && A.boost > 0, 'boost button spends a charge');
  A.nb = 1; go(s, 120, () => ({ 0: K.U | K.V })); assert(A.nb === 1, 'holding boost does not fire again');
  [s, A, B] = mk(); A.n = 0.9995; go(s, 2, () => ({})); assert(A.nb === 1 && A.n < 0.1, 'nitro gauge fills a charge');
  // 香蕉皮：丟在車後，別台踩到打轉；護身公文擋掉一次
  [s, A, B] = mk(); A.it = 'peel'; go(s, 1, () => ({ 0: K.A }));
  assert(!A.it && s.kp.length === 1, 'peel dropped'); const peel = s.kp[0];
  Object.assign(B, { x: peel.x, z: peel.z }); go(s, 30, () => ({})); assert(B.spin > 0 && !s.kp.length, 'peel spins');
  const ex = B.x; go(s, 20, () => ({ 1: K.U })); assert(Math.abs(B.x - ex) < 1, 'no control while spinning');
  [s, A, B] = mk(); A.it = 'peel'; B.ksh = 5; go(s, 1, () => ({ 0: K.A })); Object.assign(B, { x: s.kp[0].x, z: s.kp[0].z });
  assert(go(s, 30, () => ({})).some((e) => e.k === 'kblock') && !(B.spin > 0) && !(B.ksh > 0), 'shield blocks once');
  // 罰單：追前一名
  [s, A, B] = mk(); const tg = B; A.rank = 2; tg.rank = 1; A.it = 'ticket';
  Object.assign(tg, { x: A.x + Math.sin(A.h) * 20, z: A.z + Math.cos(A.h) * 20 });
  go(s, 1, () => ({ 0: K.A })); assert(s.kt.length === 1 && s.kt[0].tg === 1, 'ticket aims at the kart ahead');
  go(s, 90, () => ({})); assert(tg.spin > 0 && !s.kt.length, 'ticket hits');
  // 道具箱
  [s, A, B] = mk(); const bx = Q.kartBoxes[0]; Object.assign(A, { x: bx.x, z: bx.z }); A.ti = Q.trackNear(bx.x, bx.z).i;
  go(s, 1, () => ({})); assert(A.it in Q.KITEMS && s.kb[0] > 0, 'item box gives an item');
  // 加速帶：在板寬內順向跨過才加速。
  const pad = Q.TRACK.pads[0];
  for (const [reverse, offset, expected] of [[false, 0, true], [true, 0, false], [false, pad.w / 2 + 0.5, false]]) {
    [s, A, B] = mk();
    const p = Q.trackPt(pad.at * L + (reverse ? 1 : -1), pad.lat + offset);
    Object.assign(A, { x: p.x, z: p.z, h: p.h + (reverse ? Math.PI : 0), v: 20, y: p.y, ti: Q.trackNear(p.x, p.z).i });
    const crossedPad = go(s, 8, () => ({ 0: K.U })).some((e) => e.k === 'kboost' && e.n === 0);
    assert(crossedPad === expected, 'boost pad direction and width');
  }
  // 互撞：從後面撞上去，前車被往前推、後車掉速
  [s, A, B] = mk(); Object.assign(B, { x: A.x + Math.sin(A.h) * 2.4, z: A.z + Math.cos(A.h) * 2.4, h: A.h }); A.v = 20; B.v = 0;
  const bump = go(s, 10, () => ({ 0: K.U })); assert(bump.some((e) => e.k === 'kbump') && A.v < 20 && Math.hypot(B.kx, B.kz) > 1, 'bump pushes');
  // 坡度：路面高度跟著坡、上坡掉速
  const P=Q.trackPath, roadAt=(ix) => {
    const [x,z]=P.shared[ix*8];
    return Q.trackNear(x,z).s;
  };
  const up=Q.trackPt(roadAt(9)), peak=Q.trackPt(roadAt(11)), down=Q.trackPt(roadAt(16));
  assert(peak.y>up.y && peak.y>down.y && down.y>Q.trackHgt(Q.kartUnder.s1),'climb, summit, descent, underpass');
  [s,A,B]=mk(); Object.assign(A,{x:up.x,z:up.z,h:up.h,v:10,y:up.y,ti:up.i});
  go(s,30,()=>({})); assert(A.v<10-KC.coast*.5-1 && A.y===A.gy,'uphill slows, kart stays grounded');
  const roadLimit = Q.TRACK.roadEdge * Q.TRACK.scale - KC.r;
  const curve = roadAt(2);
  const edge = Q.trackPt(curve, roadLimit - 0.06);
  [s,A,B]=mk();
  s.fighters=[A];
  Object.assign(A,{x:edge.x,z:edge.z,y:edge.y,gy:edge.y,prog:curve,ti:edge.i,h:edge.h+Math.PI/2,v:18});
  assert(go(s,1,()=>({0:K.U})).some((e)=>e.k==='kwall'),'street curb stops an outward steering input');
  assert(Math.abs(Q.trackNear(A.x,A.z,A.ti).lat)<=roadLimit+.01,'street collision clamps to the curb clearance');

  // Reverse at the back of the starting grid must stay on the supported track.
  [s,A,B]=mk(); s.fighters=[A];
  go(s,360,()=>({0:K.D}));
  const gridEnd=Q.trackPt(Q.trackPath.cum[0]);
  assert(Math.hypot(A.x-gridEnd.x,A.z-gridEnd.z)<=Q.kartUnder.wallAt(Q.trackPath.cum[0]), 'reverse input cannot leave the starting grid behind the first track segment');
  // Turning a kart around on the ascent points its nominal chase camera uphill.
  const bend=Q.trackPt(199.55,-Q.kartUnder.wallAt(199.55));
  const eye=Q.kartChaseEye({...bend,prog:199.55,ti:bend.i,gy:bend.y},bend.h+Math.PI,6.4,2.6,0);
  assert(eye.y>=Q.trackHgt(eye.s)+.9, 'chase camera clears the actual uphill road under its eye');
  for (let s=0;s<Q.trackPath.finish;s+=1.7) {
    const limit=Q.kartUnder.wallAt(s);
    for (const lane of [-limit,0,limit]) {
      const pose=Q.trackPt(s,lane);
      for (let angle=0;angle<8;angle++) {
        const cam=Q.kartChaseEye({...pose,prog:s,ti:pose.i,gy:pose.y},pose.h+angle*Math.PI/4,6.4,2.6,0);
        const floor=Q.trackHgt(cam.s);
        assert(cam.y>=floor+.99, 'camera stays above the road throughout all three laps');
        if (Q.kartZone(cam.s)==='tunnel') assert(cam.y<=(Q.TRACK.underpass.ceiling-.29)*Q.TRACK.scale+1e-9, 'camera fits below the tunnel roof');
      }
    }
  }
  const braking=Q.newKart([{slot:0,c:0}]), kart=braking.fighters.find(f=>f.slot===0), flat=Q.trackPt(40);
  braking.fighters=[kart];
  Object.assign(kart,{x:flat.x,z:flat.z,gy:flat.y,y:flat.y,h:flat.h,ti:flat.i,prog:40,v:20,boost:1});
  Q.step(braking,{0:K.D|K.U|K.V});
  assert(kart.v<20 && kart.boost===0, 'a held brake cancels boost and takes priority over throttle');

  // 跳台：衝上去飛 1.1 秒以上、落地送加速
  const R = Q.TRACK.ramps[0], r0 = Q.trackPt(R.at * L - R.len - 4);
  [s, A, B] = mk(); Object.assign(A, { x: r0.x, z: r0.z, h: r0.h, v: 24, y: r0.y }); A.ti = Q.trackNear(r0.x, r0.z).i;
  let air = 0; const jv = go(s, 200, () => { if (A.fly === 2) air++; return { 0: K.U }; });
  const ij = jv.findIndex((e) => e.k === 'kjump' && e.n === 0), il = jv.findIndex((e) => e.k === 'kland' && e.n === 0);
  assert(ij >= 0 && il > ij && jv.slice(il - 1, il + 1).some((e) => e.k === 'kboost') && air > 66, 'ramp flight ' + (air / 60).toFixed(2) + 's');
  // 民生地下道：卡在分隔島裡被推回汽車道那側；機車道開得過；停在上坡踩油門起得來
  const U=Q.kartUnder, midTunnel=(U.s0+U.s1)/2;
  const anchorS = Object.values(Q.TRACK.landmarks).map(({anchor:[x,y]}) =>
    Q.trackNear(x*Q.TRACK.scale,-y*Q.TRACK.scale).s);
  assert(Math.abs(anchorS[0])<1e-6 && anchorS.every((s,i)=>i===0 || s>anchorS[i-1]) && anchorS.at(-1)<U.s0,
    'Xinghong is the start, followed by tax office, paifang, temple and household office');
  assert(U.roofEnd-U.roofStart>30, 'the shared covered road extends over 30 game metres');
  const indoorStart=P.branch+13.25*Q.TRACK.scale;
  const indoor=P.S.filter((_,i)=>P.cum[i]>=indoorStart);
  const leftPass=indoor.findIndex(([x,z])=>x<-9*Q.TRACK.scale && z>-12*Q.TRACK.scale);
  const rightPass=indoor.findIndex(([x,z])=>x>8*Q.TRACK.scale && z<-20*Q.TRACK.scale);
  assert(P.finish-indoorStart>185 && leftPass>=0 && rightPass>leftPass && indoor.at(-1)[0]<0,
    'the final lap drives the long left aisle, crosses the office, returns left and reaches the door');
  const straightStart = Q.trackPt(U.s0), straightEnd = Q.trackPt(U.s1);
  const dip = Array.from({length:81},(_,i)=>Q.trackPt(U.s0+(U.s1-U.s0)*i/80));
  const low = dip.reduce((i,q,k) => q.y<dip[i].y ? k : i,0);
  const monotonic = (points, direction) => points.every((q,i) => !i || direction*(q.y-points[i-1].y)>-1e-6);
  assert(dip.every((q)=>Math.abs(q.x)<1e-8 && Math.abs(q.h-straightStart.h)<1e-8),'the complete shared approach, tunnel and rise are straight');
  assert(low>20 && low<60 && monotonic(dip.slice(0,low+1),-1) && monotonic(dip.slice(low),1),
    'the road has one low point, a sustained descent and a sustained climb');
  assert(straightStart.y-dip[low].y>4*Q.TRACK.scale/2 && straightEnd.y-dip[low].y>Q.TRACK.scale,
    'the approach drops visibly and rises over one scene unit before the first turn');
  const um=Q.trackPt(midTunnel,U.hi-.15), uo=Q.trackPt(midTunnel,(U.lo-U.inner)/2);
  assert(-U.inner<U.lo && U.divider(midTunnel),'scooter lane has clearance beyond the divider');
  [s, A, B] = mk(); Object.assign(A, { x: um.x, z: um.z, h: um.h, v: 5, y: um.y }); A.ti = Q.trackNear(um.x, um.z).i;
  go(s, 1, () => ({ 0: K.U })); assert(Math.abs(Q.trackNear(A.x, A.z, A.ti).lat - U.hi) < 0.05, 'divider pushes back to the car lane');
  [s, A, B] = mk(); Object.assign(A, { x: uo.x, z: uo.z, h: uo.h, v: 15, y: uo.y }); A.ti = Q.trackNear(uo.x, uo.z).i;
  const ul = go(s, 20, () => ({ 0: K.U })); assert(!ul.some((e) => e.k === 'kwall') && A.v > 14, 'scooter lane fits one kart');
  for (const lat of [0,(U.lo-U.inner)/2]) {
    const start=Q.trackPt(U.s0,lat);
    [s,A,B]=mk(); s.fighters=[A];
    Object.assign(A,{x:start.x,z:start.z,y:start.y,gy:start.y,h:start.h,v:10,ti:start.i,prog:U.s0});
    let low=A.gy, drift=0;
    for (let i=0;i<240 && A.prog<U.s1;i++) {
      Q.step(s,{0:K.U});
      low=Math.min(low,A.gy);
      drift=Math.max(drift,Math.abs(A.x-start.x));
    }
    assert(A.prog>=U.s1 && drift<.04 && start.y-low>5 && A.gy-low>2,
      'both lanes descend and climb straight through the daylight boundary without pinching the kart');
  }
  const crest = Q.trackNear(0, -Q.TRACK.underpass.crest * Q.TRACK.scale).s;
  assert(U.split-crest > 11,
    'cross the crest and drive at least eleven metres in daylight before the fork');
  for (let s=U.s0; s<U.split-.05; s+=.35) {
    const p=Q.trackPt(s);
    assert(Math.abs(p.x)<1e-8 && Math.abs(Math.sin(p.h))<1e-8,
      'underpass and its daylight approach to the fork share one straight heading');
  }
  const left = Q.trackPt(U.split+4*Q.TRACK.scale);
  const forward = Q.trackPt(Q.trackPath.branch+4*Q.TRACK.scale);
  assert(left.x<-.7*Q.TRACK.scale && Math.abs(forward.x)<1e-8,
    'the first two laps turn left outside and the final lap continues straight');
  const uh = Q.trackPt(U.s0 + (U.s1 - U.s0) * 0.7);
  [s, A, B] = mk(); Object.assign(A, { x: uh.x, z: uh.z, h: uh.h, v: -0.01, y: uh.y }); A.ti = Q.trackNear(uh.x, uh.z).i;
  go(s, 60, () => ({ 0: K.U })); assert(A.v > 3, 'throttle pulls away uphill ' + A.v.toFixed(2));
  // 方向盤漸進：剛按的那一格只轉一點點，1/steerR 秒後打到底；放開也慢慢回正
  const ad = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  [s, A, B] = mk(); A.v = 20; const h0 = A.h; go(s, 1, () => ({ 0: K.U | K.L })); const d1 = ad(A.h, h0);
  go(s, Math.ceil(60 / KC.steerR), () => ({ 0: K.U | K.L })); const hA = A.h; go(s, 1, () => ({ 0: K.U | K.L })); const dF = ad(A.h, hA);
  assert(d1 > 0 && d1 < dF * 0.3 && Math.abs(A.sw - 1) < 1e-9, 'steering ramps in ' + d1.toFixed(4) + ' vs ' + dF.toFixed(4));
  go(s, 1, () => ({ 0: K.U })); assert(A.sw > 0 && A.sw < 1, 'steering ramps out');
  // 真人短按低速有反應，高速放開不再多轉一大段。
  const driverAt = (distance, lat, speed, offset = 0) => {
    const [state, driver] = mk(), point = Q.trackPt(distance, lat);
    state.fighters = [driver];
    Object.assign(driver, { x: point.x, y: point.y, gy: point.y, z: point.z, ti: point.i, prog: distance, v: speed, h: point.h + offset });
    return [state, driver];
  };
  [s, A] = driverAt(10, 0, 2.5);
  const headingChange = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const lowHeading = A.h;
  go(s, 8, () => ({ 0: K.U | K.L }));
  assert(headingChange(A.h, lowHeading) > 0.17, 'a short low speed input turns the kart right away');
  [s, A] = driverAt(10, 0, 31);
  go(s, 12, () => ({ 0: K.U | K.L }));
  const releaseHeading = A.h;
  go(s, 12, () => ({ 0: K.U }));
  assert(A.sw === 0 && Math.abs(headingChange(A.h, releaseHeading)) < 0.06, 'high-speed steering recenters without overshoot');
  const brakeSlope = U.s0 + (U.s1 - U.s0) * 0.27;
  [s, A] = driverAt(brakeSlope, 0, 8);
  go(s, 115, () => ({ 0: K.D }));
  assert(A.v < -1, 'holding reverse on a slope stops and then backs up');
  [s, A] = driverAt(U.s0 + 14, U.inner - 0.01, 5, 0.75);
  const tunnelHeading = Q.trackPt(A.prog).h, beforeWall = A.prog;
  go(s, 40, () => ({ 0: K.U }));
  assert(Math.abs(headingChange(A.h, tunnelHeading)) < 0.2 && A.prog - beforeWall > 3, 'throttle can take a forward-facing player out of a wall');
  // 分流只由每台車自己的進度決定，跨圈後仍留在同一世界。
  const branch1=P.branch-2*P.L;
  assert.equal(KC.laps,3);
  for (let lap=1; lap<=3; lap++) {
    const b=(lap-1)*P.L+branch1;
    const same=Q.trackPt(b-.5), first=Q.trackPt(branch1-.5);
    assert(Math.hypot(same.x-first.x,same.z-first.z)<.001,'all laps share the tunnel');
    [s,A,B]=mk(); s.fighters=[A]; A.cpu=true;
    const q=Q.trackPt(b-9); Object.assign(A,{x:q.x,z:q.z,y:q.y,gy:q.y,h:q.h,ti:q.i,prog:b-9});
    const ai=Q.aiNew('ref');
    const cross=go(s,225,()=>({0:Q.ai(s,0,ai)}));
    assert(A.prog>b+15 && !A.fin && !cross.some((e)=>e.k==='kfin'),'branch is driveable without ending the race');
    assert.equal(Q.kartZone(b+3),'street','open air begins before the lap split');
    const inside = b + (Q.TRACK.officeEntry - Q.TRACK.office[0][1] + 2) * Q.TRACK.scale;
    assert.equal(Q.kartZone(inside)==='office',lap===3);
    const roof=(lap-1)*P.L+U.roofStart+.15;
    const entryPt=Q.trackPt(roof), exitPt=Q.trackPt((lap-1)*P.L+U.roofEnd-.15);
    assert(Math.abs(entryPt.x)<1e-8 && Math.abs(exitPt.x)<1e-8 && Math.abs(entryPt.h-exitPt.h)<1e-8,
      'the bridge spans a straight shared road');
    assert.equal(Q.kartZone(roof),'tunnel');
    assert.equal(Q.kartZone((lap-1)*P.L+U.roofEnd+.15),'street');
    assert.equal(Q.trackLap(JSON.parse(Q.snapshot(s)).fighters[0].prog),lap);
    const shutter=Q.TRACK.shutter, front=(-shutter.y+shutter.depth/2)*Q.TRACK.scale+KC.r;
    const entry=Q.trackPt(b+8);
    [s,A,B]=mk(); s.fighters=[A];
    Object.assign(A,{x:0,z:front+.05,h:Math.PI,v:12,ti:entry.i,prog:b+8});
    const hit=go(s,1,()=>({0:K.U}));
    assert.equal(hit.some((e)=>e.k==='kwall'),lap<3,'shutter blocks a straight approach only on the first two laps');
    assert.equal(A.z>=front,lap<3);
  }
  [s,A,B]=mk(); s.fighters=[A];
  const finish=Q.trackPt(P.finish-2), door=Q.trackPt(P.finish);
  Object.assign(A,{x:finish.x,z:finish.z,y:finish.y,gy:finish.y,h:finish.h,ti:finish.i,prog:P.finish-2,v:12});
  go(s,180,()=>({0:K.U}));
  assert(s.over && A.fin && A.place===1 && A.v===0 && Math.hypot(A.x-door.x,A.z-door.z)<2,'last lap stops at the red gate and settles');
  const puzzle=Q.newChapter([{slot:0,c:0}],1,Q.carryOut(s));
  assert.equal(puzzle.puz.ids[0],'door');
  // DRIVE 外圈甩尾送出「油門＋甩尾＋方向」：跟鍵盤空白鍵＋方向一樣會甩，甩夠久放開會加速
  [s,A,B]=mk(); s.fighters=[A];
  const dq=Q.trackPt(20); Object.assign(A,{x:dq.x,z:dq.z,y:dq.y,gy:dq.y,h:dq.h,ti:dq.i,prog:20,v:20});
  go(s,Math.ceil(KC.driftCharge*60)+6,()=>({0:K.U|K.L|K.J}));
  assert(A.dr===1 && A.dc>=KC.driftCharge,'ring drift (gas+drift+left) drifts left');
  go(s,1,()=>({0:K.U}));
  assert(A.boost>0 && A.dr===0,'leaving the ring after a full drift boosts');
  console.log('kart controls ok'); }

// 必殺鎖定：被 A 的必殺打中後，B 的攻擊打不到他（必殺獨佔，看得清誰打中誰）；A 還打得到；鎖定時間到就恢復
{
  const s = Q.newGame([{ slot: 0, c: 0 }, { slot: 1, c: 1 }, { slot: 2, c: 2 }]), [A, B, T] = s.fighters;
  A.sp = 1; for (const f of s.fighters) f.inv = 0;   // 開場無敵先拿掉
  assert.strictEqual(Q._hit(s, T, A.slot, 10, 100, 1, 45, 1, 0, true, true), 2, 'super hits');
  assert(T.spLock > 1 && T.spBy === A.slot, 'target locked to the super caster');
  T.down = 0; T.inv = 0;
  const hp = T.dmg;
  assert.strictEqual(Q._hit(s, T, B.slot, 10, 100, 1, 45, 1), false, 'others pass through a locked target');
  assert.strictEqual(T.dmg, hp);
  assert.strictEqual(Q._hit(s, T, A.slot, 5, 100, 1, 45, 1), 2, 'caster still hits');
  assert(s.events.some((e) => e.k === 'hit' && e.o === A.slot && e.d === 5), 'hit event carries attacker and damage');
  T.spLock = 0; T.inv = 0; T.down = 0;
  assert.strictEqual(Q._hit(s, T, B.slot, 10, 100, 1, 45, 1), 2, 'lock expires');
  console.log('super lock ok');
}