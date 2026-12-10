// 電腦與小怪使用正式爆炸規則預測危險，只有權威端執行。
(function (Q, P) {
  'use strict';
  const { DIR, TILE, TUNE, TICKS, next, distance, open, deadlineTick, toTime } = P;
  const breakout = (tile) => tile === TILE.box || tile === TILE.desk;
  // 難度：fire 放球間隔、hunt 追人權重（越小越愛拆箱）、grace 開局不放球秒數、mash 受困時按鍵間隔（0 = 不掙脫）
  const LEVEL = { 1: { fire: 3.2, hunt: .12, grace: 6, mash: 0 },
    2: { fire: 1.8, hunt: .36, grace: 4, mash: .33 }, 3: { fire: .6, hunt: .64, grace: 2, mash: .22 } };

  function forecast(st, extra) {
    const p = st.pop, board = [...p.board], danger = new Map();
    let upcoming = extra ? [...p.bombs, extra] : [...p.bombs];
    const add = (cell, start, end) => {
      if (!danger.has(cell)) danger.set(cell, []);
      danger.get(cell).push([start, end]);
    };
    const ignites = new Set(p.traps.filter((v) => v.kind === 'tack').map((v) => v.cell));
    for (const f of p.flames) if (P.flameHarmful(f, p)) {
      ignites.add(f.cell);
      add(f.cell, st.t, toTime(P.harmEndTick(f)));
    }
    const readyAt = (b) => ignites.has(b.cell) ? p.tick : deadlineTick(b);
    while (upcoming.length) {
      const at = Math.min(...upcoming.map(readyAt));
      const first = upcoming.filter((b) => readyAt(b) <= at);
      const { chain, cells } = P.wave(board, upcoming, first);
      for (const cell of cells.keys()) {
        add(cell, toTime(at), toTime(at + TICKS.harmful));
        if (breakout(board[cell])) board[cell] = TILE.debris;
      }
      upcoming = upcoming.filter((b) => !chain.has(b));
    }
    for (const b of p.bombs) if (b.dir >= 0) {
      // 球移動時先保留走廊與可能的停點，避免 AI 把移動中的球視為空格。
      let i = b.cell, impact = toTime(deadlineTick(b));
      for (let j = 0; j < 4; j++) {
        i = next(i, b.dir);
        if (!open(board, i)) break;
        add(i, st.t, st.t + .45);
        if (ignites.has(i)) impact = Math.min(impact, st.t + (j + 1) * toTime(TICKS.slide));
        if (impact <= st.t + .6) for (const cell of P.trace(board, { ...b, cell: i })) add(cell, impact, impact + TUNE.harmful);
        if (ignites.has(i)) break;
      }
    }
    return danger;
  }

  const clear = (danger, cell, start, end) =>
    !(danger.get(cell) || []).some(([a, b]) => a <= end && b >= start);

  function paths(st, from, speed, danger, max = 16) {
    const occupied = new Set(st.pop.bombs.map((b) => b.cell));
    const nodes = [{ cell: from, dir: -1, depth: 0, eta: st.t }];
    const visited = new Set([from]), t = 1 / speed;
    for (let i = 0; i < nodes.length; i++) {
      const here = nodes[i];
      if (here.depth >= max) continue;
      for (let d = 0; d < 4; d++) {
        const cell = next(here.cell, d), eta = here.eta + t;
        const paired = st.pop.deco[cell] === 'portal' ? P.warpOf(cell) : cell;
        const arrival = occupied.has(paired) ? cell : paired;
        if (visited.has(arrival) || !open(st.pop.board, cell) || occupied.has(cell) ||
            !clear(danger, here.cell, here.eta + .025, here.eta + t * .53) ||
            !clear(danger, cell, here.eta + t * .47, eta + .075) ||
            !clear(danger, arrival, eta, eta + .075)) continue;
        visited.add(arrival);
        nodes.push({ cell: arrival, dir: here.dir < 0 ? d : here.dir, depth: here.depth + 1, eta });
      }
    }
    return nodes;
  }

  function dangerNow(st) {
    const host = P.host(st), p = st.pop;
    if (!host.hazards || host.hazards.bombs !== p.bombs.length || host.hazards.at + .06 < st.t) {
      host.hazards = { at: st.t, bombs: p.bombs.length, danger: forecast(st) };
    }
    return host.hazards.danger;
  }

  function escape(nodes, danger, until) {
    return nodes.find((n) => n.dir >= 0 && clear(danger, n.cell, n.eta, Math.max(n.eta + .35, until)));
  }

  function firePlan(st, f, targetCells, speed) {
    if (f.activeBombs >= f.cap || st.pop.bombs.some((b) => b.cell === f.cell)) return null;
    // 假設遙控可以在標準時限被連鎖，先證明離開當前炸彈後有落腳點。
    const bomb = { cell: f.cell, power: f.power, atTick: st.pop.tick + 1 + TICKS.fuse };
    if (!P.trace(st.pop.board, bomb).some((i) => breakout(st.pop.board[i]) || targetCells.includes(i))) return null;
    const hazard = forecast(st, bomb);
    const reaches = paths(st, f.cell, speed, hazard, 8);
    return escape(reaches, hazard, toTime(bomb.atTick + TICKS.harmful));
  }

  function popAi(st, slot, level = 2) {
    const f = st.fighters.find((a) => a.slot === slot);
    if (!f || f.out) return 0;
    const p = st.pop, host = P.host(st), lv = LEVEL[level] || LEVEL[2];
    // 對戰有真人時，電腦開局先拆箱不放球（簡單 6 秒、普通 4 秒、困難 2 秒）
    const memory = host.ai.get(slot) || { fireAt: !p.story && st.fighters.some((a) => !a.cpu) ? lv.grace : 0, last: -1, dir: -1, mashAt: 0 };
    host.ai.set(slot, memory);
    if (f.trapped) {
      if (f.pins || f.self) return f.prev & Q.K.S ? 0 : Q.K.S;   // 有迴紋針就馬上戳破
      // 電腦也會連按掙脫，但比真人慢：簡單不掙脫、普通約 4.6 秒、困難約 3.1 秒（受困 5 秒）
      if (!lv.mash || st.t < memory.mashAt || f.prev & Q.K.A) return 0;
      memory.mashAt = st.t + lv.mash;
      return Q.K.A;
    }
    if (f.target >= 0) return DIR[f.dir][2];
    const danger = dangerNow(st), speed = P.speedOf(f);
    const nodes = paths(st, f.cell, speed, danger);
    const safe = escape(nodes, danger, st.t + 1.5);
    if (!clear(danger, f.cell, st.t, st.t + 1.05)) {
      const d = safe || nodes[1];
      return d ? DIR[d.dir][2] : 0;
    }
    const allies = p.story ? st.fighters.filter((a) => a !== f && !a.out && a.trapped) : [];
    if (allies.some((a) => distance(a.cell, f.cell) <= 1) && !(f.prev & Q.K.S)) return Q.K.S;
    const foes = p.story ? p.enemies.filter((e) => !e.out) :
      // 躲在樹叢裡的人，電腦要靠近到兩格內才看得到
      st.fighters.filter((a) => a.slot !== slot && !a.out && !a.trapped && (p.deco?.[a.cell] !== 'bush' || distance(a.cell, f.cell) <= 2));
    const bubbles = p.story ? [] : st.fighters.filter((a) => a.slot !== slot && a.trapped && !a.out);
    const targets = foes.map((a) => a.cell), own = p.bombs.filter((b) => b.owner === slot);
    const canPop = f.remote && own.some((b) => P.trace(p.board, b).some((i) => targets.includes(i) || breakout(p.board[i])));
    if (canPop && !(f.prev & Q.K.S)) {
      const chain = P.wave(p.board, p.bombs, own.filter((b) => b.remote));
      if (!chain.cells.has(f.cell) && (!p.story || st.fighters.every((a) => a.out || !chain.cells.has(a.cell)))) return Q.K.S;
    }
    if (st.t >= memory.fireAt && !(f.prev & Q.K.A) &&
        own.length < f.cap && (!p.story || targets.length || p.exit < 0)) {
      const retreat = firePlan(st, f, targets, speed);
      if (retreat) {
        memory.fireAt = st.t + lv.fire;
        return Q.K.A | DIR[retreat.dir][2];
      }
    }
    const best = nodes.slice(1).filter((n) => clear(danger, n.cell, n.eta, n.eta + .26));
    if (!best.length) return 0;
    // 劇情：小怪、凱哥剪影碰到會扣血 → 別走到牠們身邊（0 格最糟、1 格次之）
    const bites = p.story ? p.enemies.filter((e) => !e.out).map((e) => e.cell) : [];
    const shy = (cell) => bites.reduce((s, c) => s + ([6, 2.5][distance(c, cell)] || 0), 0);
    const drops = p.items.map((v) => v.cell);
    const toExit = p.story && !targets.length && p.exit >= 0;
    const score = (n) => {
      const adj = DIR.some((_, d) => breakout(p.board[next(n.cell, d)]));
      const near = Math.min(18, ...targets.map((cell) => distance(cell, n.cell)));
      const aid = Math.min(15, ...allies.map((a) => Math.max(0, distance(a.cell, n.cell) - 1)));
      const item = Math.min(7, ...drops.map((cell) => distance(cell, n.cell)));
      const pop = Math.min(10, ...bubbles.map((a) => distance(a.cell, n.cell)));
      return .48 * n.depth + (toExit ? distance(n.cell, p.exit) * 1.8 :
        allies.length ? aid * 2 : lv.hunt * near + .7 * item - (adj && f.activeBombs < f.cap ? 2.5 : 0)) +
        (bubbles.length ? pop * 1.4 : 0) + (next(f.cell, n.dir) === memory.last ? .8 : 0) + shy(n.cell) + shy(next(f.cell, n.dir));
    };
    best.sort((a, b) => score(a) - score(b));
    memory.last = f.cell;
    memory.dir = best[0].dir;
    return DIR[memory.dir][2];
  }

  // 凱哥剪影：像困難電腦一樣躲水柱；放得到人就放水球再躲開，否則一路追最近的人（碰到也會扣血）
  function popBoss(st, e) {
    if (e.target >= 0) return e.dir;
    const p = st.pop, host = P.host(st), speed = TUNE.bossSpeed;
    const memory = host.ai.get('boss') || { fireAt: st.t + 1.5, last: -1 };
    host.ai.set('boss', memory);
    const danger = dangerNow(st), nodes = paths(st, e.cell, speed, danger);
    if (!clear(danger, e.cell, st.t, st.t + 1.05)) {
      const d = escape(nodes, danger, st.t + 1.5) || nodes[1];
      return d ? d.dir : -1;
    }
    const foes = st.fighters.filter((f) => !f.out && !f.trapped), targets = foes.map((f) => f.cell);
    if (st.t >= memory.fireAt && P.trace(p.board, { cell: e.cell, power: e.power }).some((i) => targets.includes(i))) {
      const retreat = firePlan(st, e, targets, speed);
      if (retreat && P.bossFire(st, e)) { memory.fireAt = st.t + TUNE.bossFire; host.hazards = null; return retreat.dir; }
    }
    const best = nodes.slice(1).filter((n) => clear(danger, n.cell, n.eta, n.eta + .26));
    if (!best.length) return -1;
    const score = (n) => .3 * n.depth + Math.min(18, ...targets.map((cell) => distance(cell, n.cell))) + (n.cell === memory.last ? .8 : 0);
    best.sort((a, b) => score(a) - score(b));
    memory.last = e.cell;
    return best[0].dir;
  }

  function popEnemy(st, e) {
    if (e.boss) return popBoss(st, e);
    if (e.target >= 0) return e.dir;
    const host = P.host(st);
    const memory = host.ai.get('enemy' + e.id) || { origin: e.cell, last: -1, moveAt: 0 };
    host.ai.set('enemy' + e.id, memory);
    if (st.t < memory.moveAt) return -1;
    const options = DIR.map((_, dir) => ({ dir, cell: next(e.cell, dir) })).filter(({ cell }) =>
      open(st.pop.board, cell) && !st.pop.bombs.some((b) => b.cell === cell) &&
      !st.pop.flames.some((v) => v.cell === cell && P.flameHarmful(v, st.pop)));
    if (!options.length) return -1;
    const radius = [2, 4, 3][e.kind];
    // 瘋狗（kind 2）：有人進到 3 格內就衝過去咬
    const prey = e.kind === 2 ? st.fighters.filter((f) => !f.out && !f.trapped && distance(f.cell, e.cell) <= 3) : [];
    const score = ({ cell }) => (prey.length ? Math.min(...prey.map((f) => distance(f.cell, cell))) * 3
      : Math.max(0, distance(cell, memory.origin) - radius) * 3) + (cell === memory.last ? 1.5 : 0) + host.rng();
    const ranked = options.map((n) => ({ n, score: score(n) })).sort((a, b) => a.score - b.score);
    memory.last = e.cell;
    memory.moveAt = st.t + [.96, .68, .85][e.kind];
    // 三種小怪各自在出生區巡邏，玩家可觀察走位後用水柱攔截。
    return ranked[0].n.dir;
  }

  Q.popAI = popAi;
  Q.popEnemy = popEnemy;
  P.forecast = forecast;
})(window.Q, window.Q.pop);
