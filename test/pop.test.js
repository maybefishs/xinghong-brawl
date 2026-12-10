const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
global.window = global;
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
require('../js/data.js');
require('../js/game.js');
require('../js/pop.js');
require('../js/pop-ai.js');
const P = Q.pop, K = Q.K, tile = (x, y) => x + y * P.W;
// 規則測試預設跳過開局倒數；倒數本身另有測試
const newGameWithCountdown = P.newGame;
P.newGame = (team, opts = {}) => newGameWithCountdown(team, { ready: 0, ...opts });
const party = (n, cpu = false) => Q.CHARS.slice(0, n).map((_, slot) => ({ slot, c: slot, cpu }));
const duel = () => P.newGame(party(2), { seed: 17 });
function run(s, seconds, inputs = {}) {
  for (let tick = 0; tick < Math.round(seconds / Q.DT); tick++) {
    P.step(s, typeof inputs === 'function' ? inputs(s) : inputs);
    s.events = [];
  }
}
function park(f, cell) {
  [f.x, f.y] = P.coords(cell);
  Object.assign(f, { cell, target: -1 });
}
const floor = (s, ...cells) => { for (const i of cells) s.pop.board[i] = P.TILE.floor; };
const flame = (s, cell) => s.pop.flames.some((f) => f.cell === cell);

function lane(s, y) {
  s.pop.deco.fill('');
  for (let x = 1; x < P.W - 1; x++) floor(s, tile(x, y));
}

function fixtureBall(s, x, y, attributes = {}) {
  const ball = { id: s.pop.bombs.length + 1, cell: tile(x, y), owner: 1, c: 1, dir: -1,
    atTick: s.pop.tick + P.TICKS.fuse, power: 1, ...attributes };
  s.pop.bombs.push(ball);
  return ball;
}

function equip(f, kind, count = 1) {
  f.tools[kind] = count;
  f.tool = kind;
}

test('15×13 seeds are repeatable, safe at the four spawns and connected once crates clear', () => {
  for (let n = 1; n <= 4; n++) for (let seed = 0; seed < 80; seed++) {
    const s = P.newGame(party(n), { story: true, seed }), p = s.pop;
    const host = P.host(s), seen = new Set([s.fighters[0].cell]);
    assert.equal(p.board.length, 15 * 13);
    assert.deepEqual(P.newGame(party(n), { story: true, seed }).pop, p);
    assert.equal(p.enemies.length, n + 1);
    for (const i of seen) for (let d = 0; d < 4; d++) {
      const t = P.next(i, d);
      if (p.board[t] >= P.TILE.desk || P.open(p.board, t)) seen.add(t);
    }
    assert(seen.has(host.exit));
    assert(p.enemies.every((e) => seen.has(e.cell)));
    assert([...host.drops.keys()].every((i) => seen.has(i)));
    for (const f of s.fighters) {
      assert(P.DIR.filter((_, d) => P.open(p.board, P.next(f.cell, d))).length >= 2);
      assert(p.enemies.every((e) => P.distance(e.cell, f.cell) >= 5));
      assert.deepEqual([f.cap, f.power, f.shoes], [1, 1, 0]);
    }
  }
});

test('diagonal input takes the open path when a water balloon cannot be kicked', () => {
  const s = duel(), f = s.fighters[0], cell = f.cell;
  const ball = cell + 1, down = cell + P.W;
  floor(s, ball, down);
  s.pop.board[ball + 1] = P.TILE.wall;
  f.kick = true;
  s.pop.bombs.push({ id: 1, cell: ball, at: 2.5, dir: -1 });
  P.step(s, { 0: P.input(K.R | K.D, K.R) });
  assert.equal(f.target, down);
  assert.equal(s.pop.bombs[0].cell, ball);
});

test('the owner can leave their water balloon once but cannot enter again', () => {
  const s = duel(), f = s.fighters[0], start = f.cell;
  run(s, .42, { 0: K.A | K.R });
  assert.equal(f.cell, start + 1);
  run(s, .4, { 0: K.L });
  assert.equal(f.cell, start + 1);
  run(s, 2.65);
  assert.equal(s.pop.bombs.length, 1);
  run(s, .06);
  assert.equal(s.pop.bombs.length, 0);
  assert.equal(f.activeBombs, 0);
  assert(flame(s, start + 1));
  assert(f.trapped > s.t);
});

test('water balloons explode 210 ticks after placement at arbitrary game times', () => {
  for (const elapsed of [0, 2, 5, 19, 59, 119, 170]) {
    const s = duel(), f = s.fighters[0];
    s.t = elapsed;
    P.step(s, { 0: P.input(0, K.A) });
    const start = s.pop.tick;
    run(s, (P.TICKS.fuse - 1) * Q.DT);
    assert.equal(s.pop.bombs.length, 1, `early at ${elapsed}s`);
    run(s, Q.DT);
    assert.equal(s.pop.bombs.length, 0, `late at ${elapsed}s`);
    assert.equal(s.pop.tick - start, 210);
    assert(flame(s, f.cell));
  }
});

test('water hits through tick 12, leaves a safe residue through tick 18 and expires on tick 19', () => {
  for (const [frame, visible, harmful] of [[12, true, true], [13, true, false], [18, true, false], [19, false, false]]) {
    const s = duel(), [f] = s.fighters, origin = tile(3, 3), edge = tile(4, 3);
    floor(s, origin, edge, edge + 1);
    park(f, edge + 1);
    s.pop.bombs.push({ id: 1, cell: origin, power: 1, atTick: 1, c: 1, owner: 1, dir: -1 });
    P.step(s, {});
    const water = s.pop.flames.find((v) => v.cell === edge);
    assert(water);
    assert.equal(water.untilTick - s.pop.tick, 18);
    assert.equal(water.hitUntilTick - s.pop.tick, 12);
    run(s, (frame - 2) * Q.DT);
    assert.equal(f.trapped, 0, 'safe while standing outside the water');
    f.x = 4.53;
    f.target = edge;
    f.dir = 2;
    P.step(s, { 0: K.L });
    assert.equal(f.cell, edge, 'crossed into the water lane this tick');
    assert.equal(flame(s, edge), visible);
    assert.equal(P.flameActive(water, s.pop), visible);
    assert.equal(P.flameHarmful(water, s.pop), harmful);
    assert.equal(f.trapped > 0, harmful);
  }
});

test('a chain has a rupture for each balloon and hits the actual coordinate in the same tick', () => {
  const s = duel(), [f] = s.fighters;
  lane(s, 3);
  park(f, tile(7, 3));
  f.x = 5.4;
  fixtureBall(s, 3, 3, { atTick: 1 });
  fixtureBall(s, 4, 3, { c: 2 });
  fixtureBall(s, 5, 3, { c: 3 });
  P.step(s, {});
  assert.equal(s.pop.bombs.length, 0);
  assert.deepEqual(s.pop.bursts.map((burst) => burst.c), [1, 2, 3]);
  assert.equal(f.cell, tile(5, 3));
  assert(f.trapped > s.t);
});

test('the pen follows an open lane and does not fire a selected remote by accident', () => {
  const s = duel(), [f] = s.fighters;
  lane(s, 3);
  park(f, tile(2, 3));
  f.dir = 3;
  f.remote = true;
  equip(f, 'pen');
  const target = fixtureBall(s, 7, 3);
  const remote = fixtureBall(s, 2, 3, { owner: 0, remote: true });
  s.pop.board[tile(4, 3)] = P.TILE.desk;
  P.step(s, { 0: P.input(0, K.S) });
  assert.deepEqual(s.pop.bombs, [target, remote]);
  assert.equal(f.tools.pen, 1);
  floor(s, tile(4, 3));
  P.step(s, { 0: P.input(0, K.S) });
  assert.deepEqual(s.pop.bombs, [remote]);
  assert(s.events.some((e) => e.k === 'popPen' && e.to === target.cell));
  assert.equal(f.tools.pen, 0);
});

test('spring shoes spend a charge per obstacle and escape a bubble across a balloon', () => {
  const s = duel(), [f] = s.fighters;
  lane(s, 3);
  park(f, tile(2, 3));
  f.dir = 3;
  equip(f, 'spring', 3);
  for (let x = 3; x <= 5; x++) s.pop.board[tile(x, 3)] = P.TILE.desk;
  s.pop.board[tile(6, 3)] = P.TILE.wall;
  P.step(s, { 0: P.input(0, K.S) });
  assert.equal(f.tools.spring, 3);
  floor(s, tile(6, 3));
  run(s, .5, { 0: P.input(0, K.S) });
  assert.equal(f.cell, tile(6, 3));
  assert.equal(f.tools.spring, 0);
  equip(f, 'spring');
  fixtureBall(s, 7, 3);
  f.trapped = s.t + 2;
  run(s, .4, { 0: P.input(0, K.S) });
  assert.equal(f.cell, tile(8, 3));
  assert.equal(f.tools.spring, 0);
  assert.equal(f.trapped, 0);
});

test('banana peels slide against contrary input and wash away while tacks persist', () => {
  const s = duel(), [f, rival] = s.fighters;
  lane(s, 3);
  park(f, tile(4, 3));
  park(rival, tile(3, 3));
  equip(f, 'banana');
  P.step(s, { 0: P.input(0, K.S), 1: K.R });
  run(s, .25, { 1: K.R });
  assert.equal(rival.slip, 3);
  run(s, .6, { 1: K.L });
  assert(rival.x > 8, 'steering does not override the slide');
  assert.equal(s.pop.traps.length, 0);
  equip(f, 'banana');
  P.step(s, { 0: P.input(0, K.S) });
  fixtureBall(s, 3, 3, { atTick: s.pop.tick + 1 });
  P.step(s, {});
  assert.equal(s.pop.traps.length, 0);
  f.trapped = 0;
  park(f, tile(7, 3));
  equip(f, 'tack');
  P.step(s, { 0: P.input(0, K.S) });
  fixtureBall(s, 7, 3);
  P.step(s, {});
  assert.equal(s.pop.bombs.length, 0);
  assert.equal(s.pop.traps[0].kind, 'tack');
  assert.equal(duel().pop.traps.length, 0);
});

test('the glove wraps its eight-grid throw with the original fuse remaining', () => {
  const s = duel(), [f] = s.fighters;
  lane(s, 3);
  park(f, tile(10, 3));
  f.dir = 3;
  equip(f, 'glove');
  const ball = fixtureBall(s, 11, 3);
  s.pop.board[tile(5, 3)] = P.TILE.desk;
  P.step(s, { 0: P.input(0, K.S) });
  assert.equal(ball.cell, tile(11, 3));
  assert.equal(f.tools.glove, 1);
  floor(s, tile(5, 3));
  P.step(s, { 0: P.input(0, K.S) });
  assert.equal(ball.cell, tile(5, 3));
  assert.equal(ball.atTick, P.TICKS.fuse);
  assert.equal(f.tools.glove, 0);
});

test('a late turn can kick a water balloon without restarting its fuse', () => {
  const s = duel(), [f, opponent] = s.fighters;
  s.pop.deco.fill('');
  const corner = tile(3, 3), first = tile(3, 4);
  floor(s, corner, corner + 1, first, tile(3, 5), tile(3, 6), tile(3, 7));
  s.pop.board[tile(3, 8)] = P.TILE.wall;
  park(f, corner);
  park(opponent, first);
  f.kick = true;
  P.step(s, { 1: P.input(0, K.A) });
  const ball = s.pop.bombs[0], placedAt = s.pop.tick;
  run(s, 2 * Q.DT, { 0: K.R });
  const pastCorner = f.x;
  P.step(s, { 0: P.input(K.D, K.D) });
  assert(f.x < pastCorner, 'returns to the corner on the next update');
  run(s, .4, { 0: K.D });
  assert.equal(f.cell, first);
  assert.equal(ball.cell, tile(3, 7));
  assert.equal(ball.atTick, placedAt + P.TICKS.fuse);
  run(s, (P.TICKS.fuse - 1 - (s.pop.tick - placedAt)) * Q.DT);
  assert.equal(s.pop.bombs.length, 1);
  run(s, Q.DT);
  assert(flame(s, tile(3, 7)));
  assert.equal(s.pop.bombs.length, 0);
});

test('story boxes and enemies release a thought event; standalone pop never does', () => {
  for (const story of [true, false]) {
    const s = P.newGame(party(2), { story, seed: 3 }), seen = [];
    const box = s.pop.board.findIndex((t) => t === P.TILE.box), [x, y] = P.coords(box);
    const free = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].map(([a, b]) => tile(a, b)).find((i) => s.pop.board[i] !== P.TILE.wall && s.pop.board[i] !== P.TILE.cabinet);
    floor(s, free); fixtureBall(s, ...P.coords(free), { atTick: s.pop.tick + 1 });
    if (story) Object.assign(s.pop.enemies[0], { x: P.coords(free)[0], y: P.coords(free)[1], cell: free });
    for (let i = 0; i < 4; i++) { P.step(s, {}); seen.push(...s.events); s.events = []; }
    const thoughts = seen.filter((e) => e.k === 'popThought');
    if (story) assert(thoughts.some((e) => e.cell === box) && thoughts.some((e) => e.cell === free), JSON.stringify(thoughts));
    else assert.equal(thoughts.length, 0);
  }
});

test('short taps are consumed once, held actions do not repeat and a remote acts on that tick', () => {
  const s = duel(), f = s.fighters[0];
  f.cap = 3;
  f.remote = true;
  P.step(s, { 0: P.input(K.A, K.A) });
  assert.equal(P.actionFor(s, f).kind, 'remote');
  run(s, .4, { 0: P.input(K.A | K.R, 0) });
  assert.equal(s.pop.bombs.length, 1);
  P.step(s, { 0: P.input(K.A, K.S) });
  assert.equal(s.pop.bombs.length, 0);
  assert(s.events.some((e) => e.k === 'popBlast'));
  assert.equal(P.actionFor(s, f), null);
  // 再按一次放球，即使上一個更新仍看到按住，也會辨識這次按下。
  f.trapped = 0;
  park(f, tile(7, 3));
  P.step(s, { 0: P.input(K.A, K.A | K.L) });
  assert.equal(s.pop.bombs.length, 1);
  const shifted = f.x;
  run(s, .5, { 0: K.A });
  assert(shifted < 7 && shifted > 6.5);
  assert.equal(f.x, shifted);
  assert.equal(f.cell, tile(7, 3));
  assert.equal(s.pop.bombs.length, 1);
});

test('the latest latched direction wins over two newly held directions', () => {
  const s = duel(), f = s.fighters[0];
  const pressed = P.latch(K.D | K.A, K.R);
  P.step(s, { 0: P.input(K.D | K.R, pressed) });
  assert(f.x > 1);
  assert.equal(f.y, 1);
  assert.equal(s.pop.bombs.length, 1);
});

test('blast chain uses old crates and fixed obstacles for the whole wave', () => {
  const s = duel(), a = tile(3, 3), b = tile(5, 3), box = tile(6, 3);
  floor(s, a, a + 1, b, box + 1);
  s.pop.board[box] = P.TILE.box;
  s.pop.bombs.push({ cell: a, power: 2, at: 0, c: 0, owner: 0, dir: -1 },
    { cell: b, power: 4, at: 9, c: 1, owner: 1, dir: -1 });
  s.fighters.forEach((f) => { f.activeBombs = 1; });
  assert(P.forecast(s).get(box).some(([at]) => at === 0));
  run(s, Q.DT);
  assert.equal(s.pop.bombs.length, 0);
  assert.equal(s.pop.board[box], P.TILE.debris);
  assert(flame(s, box));
  assert(!flame(s, box + 1));
  assert(!flame(s, tile(4, 4)));
});

test('story rescues nearby teammates, solo can rescue once and supply is idempotent', () => {
  const carry = { 0: 26, sh: { 0: 8 }, relic: 1 };
  const s = P.newGame(party(2), { story: true, seed: 0, carry });
  const [a, b] = s.fighters;
  a.trapped = 4;
  park(b, a.cell + 1);
  run(s, Q.DT, { 1: K.S });
  assert.equal(a.trapped, 0);
  a.trapped = 4;
  park(b, a.cell + 2);
  run(s, Q.DT);
  run(s, Q.DT, { 1: K.S });
  assert.equal(a.trapped, 4);
  assert.deepEqual(P.carryOut(s), { ...carry, 1: 0 });   // 劇情：每人帶走自己的傷害（進關帶來的 26 原封不動）
  s.pop.enemies.forEach((e) => { e.out = true; });
  s.pop.exit = b.cell;
  run(s, Q.DT);
  assert.equal(s.winTeam, -1, 'small monsters cleared → the Kai silhouette boss appears, exit stays shut');
  assert(s.pop.boss && s.pop.enemies.some((e) => e.boss && !e.out));
  s.pop.enemies.forEach((e) => { e.out = true; });
  run(s, Q.DT);
  assert.equal(s.winTeam, 0);
  assert.deepEqual(P.carryOut(s), { ...carry, 1: 0, sh: { 0: 23, 1: 15 } });
  assert.deepEqual(P.carryOut(s), { ...carry, 1: 0, sh: { 0: 23, 1: 15 } });
  const solo = P.newGame(party(1), { story: true });
  const f = solo.fighters[0];
  f.trapped = 4;
  run(solo, Q.DT, { 0: K.S });
  assert.equal(f.trapped, 0);
  assert.equal(f.self, 0);
  f.trapped = 4;
  run(solo, Q.DT);
  assert.equal(solo.over, true);
});

test('all six boosts work with bounds, including remote detonation and kicking', () => {
  const s = duel(), f = s.fighters[0];
  for (const kind of P.ITEMS) for (let n = 0; n < 8; n++) {
    s.pop.items.push({ kind, cell: f.cell, at: s.t });
    run(s, Q.DT);
  }
  assert.deepEqual([f.cap, f.power, f.shoes, f.shield, f.remote, f.kick], [5, 5, 3, 1, true, true]);
  const b = s.fighters[1], aCell = tile(1, 3);
  floor(s, aCell, aCell + 1, aCell + 2, aCell + 3);
  park(f, aCell);
  park(b, aCell + 1);
  run(s, Q.DT, { 1: K.A });
  run(s, Q.DT, { 0: K.R, 1: K.D });
  assert.equal(s.pop.bombs[0].cell, aCell + 2);
  run(s, .34, { 0: K.A });
  assert(s.pop.bombs.some((v) => v.owner === 0 && v.remote));
  run(s, Q.DT, { 0: K.S });
  assert(!s.pop.bombs.some((v) => v.owner === 0));
  assert.equal(f.shield, 0);
  assert.equal(f.trapped, 0);
});

test('deadline ranks by survival and scores, ties are draws, and fresh rounds reset', () => {
  const s = duel();
  s.t = P.TUNE.time - Q.DT;
  s.fighters[1].boxes = 3;
  run(s, Q.DT);
  assert.equal(s.winner, 1);
  assert.equal(s.over, true);
  const tie = P.newGame(party(4), { seed: 3 });
  tie.t = P.TUNE.time - Q.DT;
  run(tie, Q.DT);
  assert.equal(tie.winner, -1);
  const fresh = P.newGame(party(4), { seed: 4 });
  assert.notDeepEqual(fresh.pop.board, tie.pop.board);
  assert(fresh.fighters.every((f) => !f.out && !f.trapped && !f.boxes));
});

test('host snapshots hide the buried exit and item locations and exclude brawl rewards', () => {
  const s = P.newGame(party(4), { story: true, seed: 1820339711, carry: { sh: { 0: 4 } } });
  const copy = JSON.parse(Q.snapshot(s));
  assert.equal(copy.pop.seed, undefined);
  assert.deepEqual(copy.pop.board, s.pop.board);
  assert.equal(copy.pop.exit, -1);
  assert.deepEqual(copy.pop.items, []);
  assert.equal(P.host(copy), undefined);
  const duel = P.newGame(party(2), { seed: 8 });
  duel.fighters[1].out = true;
  run(duel, Q.DT);
  assert.equal(duel.winner, 0);
  assert.equal(Q.canClaimMatchLoot(JSON.parse(Q.snapshot(duel))), false);
});

test('the last trapped fighter must survive and opponent contact pops their bubble', () => {
  const s = duel(), [a, b] = s.fighters;
  a.trapped = .04;
  b.out = true;
  run(s, Q.DT);
  assert.equal(s.over, false);
  run(s, .1);
  assert.equal(s.winner, -1);
  const p = duel(), [u, v] = p.fighters;
  v.trapped = 4;
  park(u, v.cell);
  run(p, Q.DT);
  assert.equal(v.out, true);
  assert.equal(u.kos, 1);
  assert.equal(p.winner, u.slot);
});

test('four AI rivals roam and use the map while surviving their opening blasts', () => {
  let survived = 0, blasts = 0;
  for (const seed of [2, 17, 54]) {
    const s = P.newGame(party(4, true), { seed });
    run(s, 8, (st) => Object.fromEntries(st.fighters.map((f) => [f.slot, Q.popAI(st, f.slot)])));
    survived += s.fighters.filter((f) => !f.out && !f.trapped).length;
    blasts += s.fighters.reduce((n, f) => n + f.boxes, 0);
    assert(s.fighters.every((f) => f.walk > 1));
  }
  assert(survived >= 9, `AI survived ${survived}/12 opening rounds`);
  assert(blasts >= 6, `AI blew up ${blasts} crates`);
});

test('directional inputs clear generated missions end to end for parties of one through four', () => {
  // 12/10：小怪清光後還有凱哥剪影 Boss（會放水球、碰到扣血），電腦隊伍不保證每局都贏，但大多數要能通關
  let wins = 0;
  for (let n = 1; n <= 4; n++) for (const seed of [2, 17, 54]) {
    const s = P.newGame(party(n), { story: true, seed });
    run(s, P.TUNE.time - 4, (st) => Object.fromEntries(st.fighters.map((f) => [f.slot, Q.popAI(st, f.slot, 3)])));
    assert(s.pop.boss && s.pop.enemies.some((e) => e.boss), `small monsters cleared and boss appeared: ${n} players, seed ${seed}`);
    if (s.winTeam !== 0) continue;
    wins++;
    assert(s.pop.enemies.every((e) => e.out));
    assert(s.pop.exit >= 0 && s.fighters.some((f) => !f.out && f.cell === s.pop.exit));
  }
  assert(wins >= 9, `AI parties cleared ${wins}/12 missions`);
});

test('story monsters bite HP (carried to the boss fight) and the Kai silhouette boss throws balloons and takes three hits', () => {
  const s = P.newGame(party(2), { story: true, seed: 17, carry: { 0: 10 } }), [a] = s.fighters, H = Q.hpMax(a);
  s.pop.ready = 0;
  const e = s.pop.enemies[0];
  Object.assign(e, { x: a.x, y: a.y, cell: a.cell, target: -1 });
  P.step(s, {});
  assert.equal(a.dmg, 10 + Math.round(H * P.TUNE.bite), 'bite takes HP');
  assert(s.events.some((v) => v.k === 'popHurt' && v.slot === a.slot));
  const d = a.dmg; P.step(s, {}); assert.equal(a.dmg, d, 'short mercy window after a bite');
  a.dmg = Math.round(H * (1 - P.TUNE.floor)); a.inv = 0; Object.assign(e, { x: a.x, y: a.y, cell: a.cell, target: -1 });
  P.step(s, {}); assert(a.trapped && a.dmg === Math.round(H * (1 - P.TUNE.floor)), 'bitten at the floor → bubble, HP never below the floor');
  assert.equal(P.carryOut(s)[a.slot], a.dmg, 'damage carries out to the boss fight');
  s.pop.enemies.forEach((v) => { v.out = true; });
  P.step(s, {});
  const B = s.pop.enemies.find((v) => v.boss);
  assert(B && B.hp === P.TUNE.bossHp && B.c === Q.KAI && s.events.some((v) => v.k === 'popBoss'), 'boss spawns once the minions are gone');
  assert(P.bossFire(s, B) && s.pop.bombs.some((b) => b.owner === P.BOSS), 'boss throws balloons');
  const hitBoss = () => { s.pop.flames.push({ cell: B.cell, origin: B.cell, untilTick: s.pop.tick + 9, hitUntilTick: s.pop.tick + 9, owner: 0, c: 0 }); P.step(s, {}); };
  s.pop.bombs = []; B.activeBombs = 0;
  hitBoss(); assert.equal(B.hp, 2); hitBoss(); assert.equal(B.hp, 2, 'invulnerable right after a hit');
  s.t += P.TUNE.bossInv; hitBoss(); s.t += P.TUNE.bossInv; hitBoss();
  assert(B.out, 'third hit knocks the boss out');
});

test('rounds open with a frozen 3 second countdown that ignores held keys', () => {
  const s = newGameWithCountdown(party(2), { seed: 17 }), f = s.fighters[0], start = f.cell;
  run(s, 2.9, { 0: K.A | K.R });
  assert.equal(s.t, 0);
  assert.equal(f.cell, start);
  assert.equal(s.pop.bombs.length, 0);
  run(s, .2, { 0: K.A | K.R });
  assert(s.t > 0);
  assert.equal(s.pop.bombs.length, 0, 'a key held through the countdown is not a fresh press');
});

test('duel boards are crate heavy outside the spawn corners', () => {
  for (let seed = 0; seed < 40; seed++) {
    const board = P.newGame(party(2), { seed }).pop.board;
    const crates = board.filter((t) => t === P.TILE.box || t === P.TILE.desk).length;
    assert(crates >= 32, `seed ${seed} has only ${crates} crates`);
  }
});

test('trapped fighters escape by mashing, slower AI levels cannot', () => {
  const s = duel(), f = s.fighters[0];
  f.trapped = s.t + P.TUNE.duelTrap;
  for (let n = 0; n < P.TUNE.struggle; n++) { run(s, Q.DT, { 0: K.A }); run(s, Q.DT); }
  assert.equal(f.trapped, 0);
  assert.equal(f.out, false);
  for (const [level, escapes] of [[1, false], [2, true], [3, true]]) {
    const d = P.newGame(party(2, true), { seed: 5 }), cpu = d.fighters[1];
    d.fighters[0].out = true; d.fighters.push({ ...d.fighters[0], slot: 9, out: false, cpu: false });
    cpu.trapped = d.t + P.TUNE.duelTrap;
    run(d, P.TUNE.duelTrap - .1, (st) => ({ 1: Q.popAI(st, 1, level) }));
    assert.equal(cpu.trapped === 0, escapes, `level ${level}`);
  }
});

test('diagonal input slides along walls and a held turn reaches the nearby corner', () => {
  const s = duel(), f = s.fighters[0], a = tile(1, 3);
  s.pop.deco.fill('');   // 只測走路手感，拿掉地圖上的傳送口
  floor(s, a, a + 1, a + 2, tile(1, 4), tile(1, 5));
  park(f, a);
  // 左邊是牆，同時按左＋下 → 改往下走
  run(s, .4, { 0: K.L | K.D });
  assert.equal(f.cell, tile(1, 4));
  // 已過半格時，持續按下會貼齊前方轉角再往下走。
  floor(s, tile(2, 3), tile(3, 3), tile(3, 4));
  park(f, tile(2, 3));
  run(s, .18, { 0: K.R });
  run(s, .45, { 0: K.D });
  assert.equal(f.cell, tile(3, 4));
  // 放開立即停在格內，沒有自動走完這一格。
  park(f, tile(2, 3));
  run(s, .12, { 0: K.R });
  const beforeRelease = f.x;
  run(s, .6);
  assert.equal(f.x, beforeRelease);
  assert.equal(f.cell, tile(2, 3));
});

test('short directional presses move only their own ticks and never drift after release', () => {
  const s = duel(), f = s.fighters[0], start = f.x;
  const delta = P.speedOf(f) * Q.DT;
  P.step(s, { 0: P.input(0, K.R) });
  assert(Math.abs(f.x - start - delta) < 1e-8);
  run(s, .25);
  assert(Math.abs(f.x - start - delta) < 1e-8);
  P.step(s, { 0: P.input(0, K.R) });
  assert(Math.abs(f.x - start - 2 * delta) < 1e-8);
  P.step(s, { 0: P.input(0, K.L) });
  assert(Math.abs(f.x - start - delta) < 1e-8);
  run(s, .25);
  assert(!f.moving);
  assert(Math.abs(f.x - start - delta) < 1e-8);
  assert.equal(f.cell, tile(1, 1));
});

test('a paused fighter does not reserve the adjacent cell against kicked water balloons', () => {
  const s = duel(), [f, kicker] = s.fighters, cell = tile(3, 3), ball = cell + 2;
  floor(s, cell, cell + 1, ball, cell + 3);
  park(f, cell);
  park(kicker, cell + 3);
  kicker.kick = true;
  const bomb = { id: 1, cell: ball, owner: 1, at: s.t + 2.5, dir: -1, c: 1, power: 1 };
  s.pop.bombs.push(bomb);
  P.step(s, { 0: P.input(0, K.R) });
  P.step(s, {});
  const parked = f.x;
  assert.equal(f.target, cell + 1);
  P.step(s, { 0: K.R, 1: K.L });
  assert.equal(bomb.cell, ball, 'while moving the adjacent cell is reserved');
  P.step(s, {});
  P.step(s, { 1: K.L });
  assert.equal(bomb.cell, cell + 1);
  assert(f.x > parked && f.x < 3.5);
  const before = f.x;
  run(s, .10, { 0: K.R });
  assert.equal(f.x, before, 'the ball stops forward motion');
  floor(s, cell + P.W);
  run(s, .25, { 0: K.R | K.D });
  assert.equal(f.x, 3, 'a held diagonal diverts out of a blocked lane');
  assert(f.y > 3);
});

test('reversing mid-step turns back at once and a late side press snaps into the corner', () => {
  const s = duel(), f = s.fighters[0];
  s.pop.deco.fill('');
  floor(s, tile(3, 3), tile(4, 3), tile(5, 3), tile(3, 4));
  park(f, tile(3, 3));
  run(s, .15, { 0: K.R });
  const mid = f.x;
  run(s, Q.DT, { 0: K.L });
  assert(f.x < mid, 'moves back on the very next tick');
  run(s, .15, { 0: K.L });
  assert.equal(f.cell, tile(3, 3));
  // 剛過轉角 0.1 格才按下：退回中心後往下轉，不用多走一格
  park(f, tile(3, 3));
  run(s, .04, { 0: K.R });
  run(s, .5, { 0: K.D });
  assert.equal(f.cell, tile(3, 4));
  // 自己剛放的水球擋在背後：不能回頭穿過
  park(f, tile(3, 3));
  run(s, .2, { 0: K.R | K.A });
  run(s, .3, { 0: K.L });
  assert.equal(f.cell, tile(4, 3));
});

test('the Changhua town duel map is mirrored, spawns can escape and every crate is reachable', () => {
  for (let seed = 0; seed < 30; seed++) {
    const p = P.newGame(party(4), { seed }).pop, solid = (i) => p.board[i] === P.TILE.cabinet;
    for (let i = 0; i < p.board.length; i++) {
      const [x, y] = P.coords(i);
      assert.equal(solid(i), solid(P.W - 1 - x + y * P.W), 'left-right mirror');
      assert.equal(solid(i), solid(x + (P.H - 1 - y) * P.W), 'top-bottom mirror');
      assert.equal(p.deco[i], p.deco[P.W - 1 - x + (P.H - 1 - y) * P.W], 'decor mirrored');
      if (solid(i) && x && y && x < P.W - 1 && y < P.H - 1) assert(p.deco[i], 'every fixed obstacle is a street landmark');
    }
    for (let y = 1; y < P.H - 1; y++) for (const x of [6, 7, 8]) {
      assert(P.open(p.board, tile(x, y)), 'centre road');
      assert(['road', 'crossing'].includes(P.townGround(x, y)), 'painted road agrees with collision');
    }
    for (const y of [3, 9]) for (let x = 1; x < P.W - 1; x++) {
      assert(P.open(p.board, tile(x, y)), 'cross-town lane');
    }
    assert.equal(p.deco.filter((d) => d === 'portal').length, 4);
    assert(p.deco.filter((d) => d === 'bush').length >= 8);
    // 出生點：放球後往任一方向走兩格就安全
    for (const [x, y, dx, dy] of [[1, 1, 1, 1], [13, 11, -1, -1], [13, 1, -1, 1], [1, 11, 1, -1]]) {
      for (const c of [tile(x + dx, y), tile(x + 2 * dx, y), tile(x, y + dy), tile(x, y + 2 * dy)]) assert(P.open(p.board, c));
    }
    const seen = new Set([tile(1, 1)]);
    for (const i of seen) for (let d = 0; d < 4; d++) { const n = P.next(i, d); if (n >= 0 && p.board[n] !== P.TILE.wall && !solid(n)) seen.add(n); }
    p.board.forEach((t, i) => { if (t === P.TILE.box) assert(seen.has(i), 'crate ' + i + ' is reachable'); });
  }
});

test('portals send you to the opposite corner and water clears bushes', () => {
  const s = duel(), f = s.fighters[0], a = s.pop.deco.indexOf('portal'), b = P.warpOf(a);
  assert.deepEqual([s.pop.deco[a], s.pop.deco[b]], ['portal', 'portal']);
  park(f, P.next(a, 1));
  run(s, .32, { 0: K.D });
  assert.equal(f.cell, b, 'arrives at the paired portal');
  run(s, .5);
  assert.equal(f.cell, b, 'standing still on the far portal does not bounce back');
  const bush = s.pop.deco.indexOf('bush');
  s.pop.bombs.push({ cell: bush, power: 1, at: s.t, c: 1, owner: 1, dir: -1 });
  run(s, Q.DT);
  assert.equal(s.pop.deco[bush], '');
});

test('a speed pickup is clearly faster and every pickup announces what it was', () => {
  const walk = (shoes) => {
    const s = duel(), f = s.fighters[0];
    s.pop.deco.fill('');
    for (let x = 1; x <= 9; x++) s.pop.board[tile(x, 1)] = P.TILE.floor;
    f.shoes = shoes; run(s, .8, { 0: K.R });
    return f.x - 1;   // 0.8 秒走了幾格
  };
  assert(walk(1) >= walk(0) * 1.15, 'one pair of shoes is at least 15% faster');
  const s = duel(), f = s.fighters[0], seen = [];
  for (const kind of P.ITEMS) {
    s.pop.items.push({ kind, cell: f.cell, at: s.t });
    P.step(s, {}); seen.push(...s.events.filter((e) => e.k === 'popPickup').map((e) => e.kind)); s.events = [];
  }
  assert.deepEqual(seen, P.ITEMS);
});

test('paperclip pops your own bubble and the office chair absorbs one hit', () => {
  const s = duel(), f = s.fighters[0];
  for (const kind of ['pin', 'chair', 'pipe']) { s.pop.items.push({ kind, cell: f.cell, at: s.t }); run(s, Q.DT); }
  assert.deepEqual([f.pins, f.chair, f.power], [1, true, P.TUNE.power]);
  s.pop.flames.push({ cell: f.cell, origin: f.cell, until: s.t + 1, owner: 1, c: 1 });
  run(s, Q.DT);
  assert.equal(f.chair, false);
  assert.equal(f.trapped, 0, 'chair takes the hit');
  s.pop.flames = []; f.inv = 0;
  f.trapped = s.t + 5;
  run(s, Q.DT, { 0: K.S });
  assert.equal(f.trapped, 0);
  assert.equal(f.pins, 0);
});

test('the runtime art manifest contains all nine characters and every frame and lossless asset', () => {
  const dir = path.join(__dirname, '../art/pop');
  const manifest = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const ids = Q.CHARS.map((f) => f.id).sort();
  assert.deepEqual(Object.keys(manifest.characters).sort(), ids);
  assert.deepEqual(Object.keys(manifest.balloons).sort(), ids);
  assert.deepEqual(Object.keys(manifest.items).sort(), [...P.ITEMS].sort());
  assert.deepEqual(Object.keys(manifest.seated).sort(), ids);
  assert.deepEqual(Object.keys(manifest.bursts).sort(), ids);
  assert.equal(Object.keys(manifest.tiles).length, 8);
  assert.equal(Object.keys(manifest.enemies).length, 3);
  for (const char of Object.values(manifest.characters)) {
    assert.deepEqual(char.anchor, [64, 136]);
    assert.deepEqual(char.order, ['down', 'up', 'left', 'right']);
    for (const d of char.order) assert.equal(char.directions[d].length, 3);
  }
  for (const e of Object.values(manifest.enemies)) assert.equal(e.move.length + e.hit.length, 3);
  const groups = ['characters', 'tiles', 'balloons', 'items', 'enemies', 'effects'];
  const files = [
    ...groups.flatMap((g) => Object.values(manifest[g]).map((entry) => entry.file)),
    ...Object.values(manifest.seated), ...Object.values(manifest.bursts), 'control-balloon.webp'   // 封面是插畫：12/10 改有損壓縮（863KB → 160KB），不在這裡檢查
  ];
  for (const file of files) {
    const webp = readFileSync(path.join(dir, file));
    assert.equal(webp.toString('ascii', 8, 16), 'WEBPVP8L', file);
  }
});
