// 星鴻爆爆樂：房主或本機以固定步長執行規則。
(function (Q) {
  'use strict';
  const W = 15, H = 13, DT = Q.DT;
  const TILE = { floor: 0, wall: 1, cabinet: 2, desk: 3, box: 4, debris: 5 };
  const TUNE = { time: 180, fuse: 2.5, remoteFuse: 9, flame: .30, speed: 3.25,
    safe: 1.35, rescue: 8, duelTrap: 5, ready: 3, struggle: 14, supply: 15, cap: 5, power: 5, shoes: 3, shield: 1,
    shoe: .6, chair: .6 };   // 每雙鞋、辦公椅各加多少格／秒
  const speedOf = (f) => TUNE.speed + TUNE.shoe * f.shoes + (f.chair ? TUNE.chair : 0);   // 玩家與電腦算速度都用這一個
  // pin 迴紋針：受困時按道具鍵戳破泡泡（最多 3 根）；chair 辦公椅：坐騎，加速，被水柱打到先摔下椅子；pipe 大水管：水柱直接最長
  const ITEMS = ['capacity', 'power', 'speed', 'shield', 'remote', 'kick', 'pin', 'chair', 'pipe'];
  const DIR = [[0, 1, Q.K.D], [0, -1, Q.K.U], [-1, 0, Q.K.L], [1, 0, Q.K.R]];
  const actionBits = Q.K.A | Q.K.S, directionBits = Q.K.L | Q.K.R | Q.K.U | Q.K.D;
  const inputMask = actionBits | directionBits;
  const input = (held, pressed) => (held & inputMask) | ((pressed & inputMask) << 16);
  const latch = (pending, press) => (press & directionBits ? pending & ~directionBits : pending) | press;
  const due = (time, deadline) => time >= deadline - 1e-8;
  const flameActive = (flame, time) => !due(time, flame.until);
  const index = (x, y) => x + y * W;
  const coords = (i) => [i % W, Math.floor(i / W)];
  const next = (i, d) => {
    const [x, y] = coords(i), [dx, dy] = DIR[d], u = x + dx, v = y + dy;
    return u < 0 || v < 0 || u >= W || v >= H ? -1 : index(u, v);
  };
  const distance = (a, b) => {
    const [x, y] = coords(a), [u, v] = coords(b);
    return Math.abs(x - u) + Math.abs(y - v);
  };
  const open = (board, i) => board[i] === TILE.floor || board[i] === TILE.debris;
  const breakable = (tile) => tile === TILE.desk || tile === TILE.box;
  const corners = [index(1, 1), index(W - 2, H - 2), index(W - 2, 1), index(1, H - 2)];
  const stateOnly = new WeakMap();
  const prng = (a) => () => {
    a = (a + 0x6D2B79F5) | 0;
    let n = Math.imul(a ^ (a >>> 15), 1 | a);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
  function shuffle(array, rng) {
    for (let j = array.length - 1; j > 0; j--) {
      const k = Math.floor(rng() * (j + 1));
      [array[j], array[k]] = [array[k], array[j]];
    }
    return array;
  }
  // 彰化街區：三格寬中央道路，兩側各有環街巷道和可打通的箱區。
  // 中央三欄以外取左上街區並鏡射。箱子 c 固定，? 依種子出現。
  const TOWN = [
    '.....',
    '.HccT',
    '.....',
    'cBPcc',
    'cHc?B',
    'cGcM.'
  ];
  const townGround = (x, y) => {
    if (!x || !y || x === W - 1 || y === H - 1) return '';
    if (Math.abs(x - (W - 1) / 2) <= 1) return Math.min(y, H - 1 - y) === 3 ? 'crossing' : 'road';
    return Math.min(y, H - 1 - y) === 3 ? 'lane' : '';
  };
  const townAt = (x, y) => TOWN[Math.min(y, H - 1 - y) - 1][Math.min(x, W - 1 - x) - 1] || '.';
  const SOLID = { T: 'tree', M: 'stall', G: 'garage', H: 'house' }, WALK = { B: 'bush', P: 'portal' };
  // 傳送口對角成對：左上 ↔ 右下、右上 ↔ 左下
  const warpOf = (i) => { const [x, y] = coords(i); return index(W - 1 - x, H - 1 - y); };
  function generate(seed, story, humanCount) {
    const rng = prng(seed), boxes = [], deco = Array(W * H).fill('');
    const board = Array.from({ length: W * H }, (_, i) => {
      const [x, y] = coords(i);
      if (!x || !y || x === W - 1 || y === H - 1) return TILE.wall;
      if (!story) {
        const k = townAt(x, y);
        if (SOLID[k]) { deco[i] = SOLID[k]; return TILE.cabinet; }
        if (WALK[k]) { deco[i] = WALK[k]; return TILE.floor; }
        if (k === '.' || k === '?' && rng() < .3) return TILE.floor;
        boxes.push(i);
        return TILE.box;
      }
      if (!(x % 2) && !(y % 2)) return TILE.cabinet;
      // 劇情關保留走廊讓小怪巡邏
      if (corners.some((c) => distance(c, i) <= 2) || x === 7 || y === 5 || y === 7) return TILE.floor;
      if (rng() < .28) return TILE.floor;
      boxes.push(i);
      return rng() < .26 ? TILE.desk : TILE.box;
    });
    const doorSpots = [index(8, 1), index(6, 11), index(9, 6), index(11, 6), index(3, 6)];
    const exit = story ? doorSpots[Math.floor(rng() * doorSpots.length)] : -1;
    if (story) board[exit] = TILE.box;
    const drops = new Map(), order = shuffle(boxes.filter((i) => i !== exit), rng);
    for (const [j, i] of order.entries()) {
      if (j < ITEMS.length) drops.set(i, ITEMS[j]);
      else if (rng() < .38) drops.set(i, ITEMS[Math.floor(rng() * ITEMS.length)]);
    }
    const enemySpots = shuffle(board.flatMap((tile, i) =>
      tile === TILE.floor && corners.every((c) => distance(c, i) >= 5) ? [i] : []), rng);
    return { board, deco, exit, drops, enemySpots: story ? enemySpots.slice(0, humanCount + 1) : [], rng };
  }
  function actor(i) {
    const [x, y] = coords(i);
    return { x, y, z: 0, walk: 0, cell: i, target: -1, dir: 0, moving: false, out: false };
  }
  function newGame(team, { story = false, seed = Math.floor(Math.random() * 2 ** 32), carry = {}, ready = TUNE.ready } = {}) {
    const humans = team.filter((p) => !p.cpu).length;
    const map = generate(seed, story, humans);
    const fighters = team.map((p, j) => ({
      ...actor(corners[j]), slot: p.slot, c: p.c, cpu: !!p.cpu, team: story ? 0 : p.slot,
      cap: 1, power: 1, shoes: 0, shield: 0, remote: false, kick: false, pins: 0, chair: false, activeBombs: 0,
      prev: 0, inv: 0, trapped: 0, trappedBy: -1, struggle: 0, self: story && humans === 1 && !p.cpu ? 1 : 0,
      kos: 0, boxes: 0, items: 0
    }));
    const st = { t: 0, over: false, winner: -1, winTeam: -1, events: [], fighters,
      pop: { story, seed, ready, board: map.board, deco: map.deco, exit: -1, bombs: [], flames: [], items: [],
        enemies: map.enemySpots.map((i, id) => ({ ...actor(i), id, kind: id % 3, hitAt: -10 })) } };
    stateOnly.set(st, { rng: map.rng, exit: map.exit, drops: map.drops, carry, bombId: 0,
      ai: new Map(), hazards: null });
    return st;
  }

  function trace(board, bomb) {
    const cells = [bomb.cell];
    for (let d = 0; d < 4; d++) {
      let i = bomb.cell;
      for (let n = 0; n < bomb.power; n++) {
        i = next(i, d);
        if (i < 0 || board[i] === TILE.wall || board[i] === TILE.cabinet) break;
        cells.push(i);
        if (breakable(board[i])) break;
      }
    }
    return cells;
  }

  function wave(board, bombs, first) {
    const chain = new Set(first), cells = new Map(), bombsByCell = new Map(bombs.map((b) => [b.cell, b]));
    for (const b of chain) for (const i of trace(board, b)) {
      if (!cells.has(i)) cells.set(i, b);
      const other = bombsByCell.get(i);
      if (other) chain.add(other);
    }
    return { chain, cells };
  }

  // 同一個 tick 的所有水球都讀破壞前的地圖，水柱不會穿過剛沖破的箱。
  function blast(st, first) {
    const p = st.pop, host = stateOnly.get(st), { chain, cells } = wave(p.board, p.bombs, first);
    const until = st.t + TUNE.flame;
    p.bombs = p.bombs.filter((b) => !chain.has(b));
    for (const b of chain) {
      const f = st.fighters.find((f) => f.slot === b.owner);
      if (f) f.activeBombs--;
    }
    for (const [i, b] of cells) {
      p.flames.push({ cell: i, origin: b.cell, until, owner: b.owner, c: b.c });
      if (p.deco[i] === 'bush') p.deco[i] = '';   // 水柱沖掉樹叢
      if (!breakable(p.board[i])) continue;
      p.board[i] = TILE.debris;
      const f = st.fighters.find((f) => f.slot === b.owner);
      if (f) f.boxes++;
      if (host.exit === i) p.exit = i;
      const kind = host.drops.get(i);
      if (kind) p.items.push({ kind, cell: i, at: until });
    }
    st.events.push({ k: 'popBlast' });
  }

  function place(st, f) {
    const p = st.pop;
    if (f.activeBombs >= f.cap || p.bombs.some((b) => b.cell === f.cell)) return false;
    p.bombs.push({ id: ++stateOnly.get(st).bombId, cell: f.cell, owner: f.slot, c: f.c,
      power: f.power, at: st.t + (f.remote ? TUNE.remoteFuse : TUNE.fuse), remote: f.remote, dir: -1, slideAt: 0 });
    f.activeBombs++;
    st.events.push({ k: 'popPlace' });
    return true;
  }

  function stepSlide(st, occupancy) {
    const p = st.pop;
    for (const b of p.bombs) {
      if (b.dir < 0 || !due(st.t, b.slideAt) || due(st.t, b.at)) continue;
      const i = next(b.cell, b.dir);
      if (!open(p.board, i) || occupancy.has(i) || p.bombs.some((a) => a.cell === i)) b.dir = -1;
      else { b.cell = i; b.slideAt = st.t + .11; }
    }
  }

  // 停在格內的人只佔用腳下格，另一端仍可讓球或隊友通過。
  const reserved = (a) => (a.cpu || a.slot === undefined || a.moving) ? a.target : -1;

  function stepTarget(st, cell, dir, canKick) {
    const p = st.pop;
    const target = next(cell, dir);
    if (!open(p.board, target)) return null;
    const ball = p.bombs.find((v) => v.cell === target);
    if (!ball) return { target };
    const landing = next(target, dir);
    if (!canKick || !open(p.board, landing) || p.bombs.some((v) => v.cell === landing) ||
        [...st.fighters, ...p.enemies].some((v) => !v.out && (v.cell === landing || reserved(v) === landing))) return null;
    return { target, ball, landing };
  }

  function startMove(st, a, dir, canKick) {
    a.dir = dir;
    const step = stepTarget(st, a.cell, dir, canKick);
    if (!step) return false;
    if (step.ball) Object.assign(step.ball, { cell: step.landing, dir, slideAt: st.t + .11 });
    a.target = step.target;
    return true;
  }

  function advance(a, budget) {
    const [x, y] = coords(a.target), left = Math.abs(x - a.x) + Math.abs(y - a.y);
    a.x += Math.sign(x - a.x) * Math.min(budget, Math.abs(x - a.x));
    a.y += Math.sign(y - a.y) * Math.min(budget, Math.abs(y - a.y));
    a.cell = index(Math.round(a.x), Math.round(a.y));
    if (budget < left) return 0;
    [a.x, a.y] = [x, y];
    a.target = -1;
    return budget - left;
  }

  function onCenter(st, a) {
    const p = st.pop;
    if (p.deco[a.cell] === 'portal' && a.slot !== undefined) {
      const dest = warpOf(a.cell);
      if (a.portal !== a.cell && !p.bombs.some((v) => v.cell === dest)) {
        a.cell = dest;
        [a.x, a.y] = coords(dest);
        st.events.push({ k: 'popWarp' });
      }
      a.portal = a.cell;
      return true;
    }
    a.portal = -1;
    return false;
  }

  function laneTarget(st, a, dir, canKick) {
    const back = a.dir ^ 1, origin = next(a.target, back), reverse = dir === back;
    const passable = (cell) => open(st.pop.board, cell) &&
      (cell === a.cell || !st.pop.bombs.some((b) => b.cell === cell));
    if (dir === a.dir) return passable(a.target) ? a.target : -1;
    // 側轉需要先貼齊可轉彎的格心。已走過半格時優先往前貼齊。
    const ahead = !reverse && passable(a.target) && stepTarget(st, a.target, dir, canKick);
    if (ahead && a.cell === a.target) return a.target;
    if (passable(origin) && (reverse || stepTarget(st, origin, dir, canKick))) return origin;
    return ahead ? a.target : -1;
  }

  function move(st, a, dir, speed, canKick) {
    let budget = speed * DT + (dir >= 0 && dir === a.dir ? a.carry || 0 : 0);
    a.carry = 0;
    if (dir < 0) return;
    const human = a.slot !== undefined && !a.cpu;
    while (budget > 1e-8) {
      if (a.target < 0) {
        if (!startMove(st, a, dir, canKick)) return;
      } else if (human) {
        const target = laneTarget(st, a, dir, canKick);
        if (target < 0) return;
        if (a.target !== target) a.dir ^= 1;
        a.target = target;
      }
      // 途中新增的球會擋住尚未踏入的格子，已位於球格的人仍可離開。
      if (a.target !== a.cell && st.pop.bombs.some((b) => b.cell === a.target)) {
        if (human) return;
        a.target = a.cell;
        a.dir ^= 1;
      }
      budget = advance(a, budget);
      if (!a.moving) a.walk += DT;
      a.moving = true;
      if (a.target >= 0 || onCenter(st, a) || !human) return;
      if (a.dir === dir) {
        a.carry = budget;
        return;
      }
    }
  }

  function steer(st, f, bits, pressed) {
    const fresh = DIR.findIndex((v) => pressed & v[2]);
    const d = fresh >= 0 ? fresh : bits & DIR[f.dir][2] ? f.dir : DIR.findIndex((v) => bits & v[2]);
    if (d < 0) return d;
    if (f.cpu && f.target >= 0) return d;
    const free = (k) => f.target >= 0
      ? laneTarget(st, f, k, f.kick) >= 0 : stepTarget(st, f.cell, k, f.kick);
    if (free(d)) return d;
    const alt = DIR.findIndex((v, k) => k !== d && bits & v[2] && free(k));
    return alt >= 0 ? alt : d;
  }

  function trap(st, f, owner) {
    if (f.trapped || f.inv > st.t || f.out) return;
    if (f.shield) { f.shield--; f.inv = st.t + .65; return; }
    if (f.chair) { f.chair = false; f.inv = st.t + .9; st.events.push({ k: 'popTrap' }); return; }
    f.trapped = st.t + (st.pop.story ? TUNE.rescue : TUNE.duelTrap);
    f.trappedBy = owner;
    f.struggle = 0;
    [f.x, f.y] = coords(f.cell);
    f.target = -1;
    f.carry = 0;
    st.events.push({ k: 'popTrap' });
  }

  function release(st, f) {
    f.trapped = 0;
    f.trappedBy = -1;
    f.struggle = 0;
    f.inv = st.t + TUNE.safe;
    st.events.push({ k: 'popRescue' });
  }

  function eliminate(st, f, by) {
    f.out = true;
    f.trapped = 0;
    f.trappedBy = -1;
    const attacker = st.fighters.find((a) => a.slot === by && a !== f);
    if (attacker) attacker.kos++;
  }

  function collect(st, f) {
    const items = st.pop.items, i = items.findIndex((v) => v.cell === f.cell && v.at <= st.t);
    if (i < 0) return;
    const [{ kind }] = items.splice(i, 1);
    if (kind === 'capacity') f.cap = Math.min(f.cap + 1, TUNE.cap);
    if (kind === 'power') f.power = Math.min(f.power + 1, TUNE.power);
    if (kind === 'speed') f.shoes = Math.min(f.shoes + 1, TUNE.shoes);
    if (kind === 'shield') f.shield = TUNE.shield;
    if (kind === 'remote') f.remote = true;
    if (kind === 'kick') f.kick = true;
    if (kind === 'pin') f.pins = Math.min(f.pins + 1, 3);
    if (kind === 'chair') f.chair = true;
    if (kind === 'pipe') f.power = TUNE.power;
    f.items++;
    st.events.push({ k: 'popPickup', kind, slot: f.slot });
  }

  function actionFor(st, f) {
    if (!f || f.out || st.over || st.pop.ready > 0) return null;
    if (f.trapped) {
      return f.pins ? { kind: 'pin' } : f.self ? { kind: 'self' } : null;
    }
    if (st.pop.story) {
      const ally = st.fighters.find((a) => a !== f && !a.out && a.trapped && distance(f.cell, a.cell) <= 1);
      if (ally) return { kind: 'ally', ally };
    }
    const bombs = st.pop.bombs.filter((b) => b.owner === f.slot && b.remote);
    return bombs.length ? { kind: 'remote', bombs } : null;
  }

  function interact(st, f, remote) {
    const action = actionFor(st, f);
    if (!action) return;
    if (action.kind === 'pin' || action.kind === 'self') {
      f[action.kind === 'pin' ? 'pins' : 'self']--;
      release(st, f);
    } else if (action.ally) release(st, action.ally);
    else for (const b of action.bombs) remote.add(b);
  }

  const cmp = (a, b) => Number(a.out) - Number(b.out) ||
    Number(!!a.trapped) - Number(!!b.trapped) || b.kos - a.kos || b.boxes - a.boxes || b.items - a.items;
  const ranks = (st) => st.fighters.filter((f) => !f.gone).sort(cmp);
  function endCheck(st) {
    const p = st.pop, live = st.fighters.filter((f) => !f.out);
    const time = st.t + 1e-6 >= TUNE.time;
    if (p.story) {
      const escape = p.exit >= 0 && p.enemies.every((e) => e.out) &&
        live.some((f) => !f.cpu && !f.trapped && f.cell === p.exit);
      const canPlay = live.some((f) => !f.cpu) && live.some((f) => !f.trapped || f.self);
      st.over = escape || time || !canPlay;
      if (escape) st.winTeam = 0;
      return;
    }
    if (!time && (live.length > 1 || live[0]?.trapped)) return;
    st.over = true;
    if (!time) { st.winner = live[0]?.slot ?? -1; return; }
    const [a, b] = ranks(st);
    if (a && (!b || cmp(a, b))) st.winner = a.slot;
  }

  function step(st, inputs) {
    if (st.over) return;
    // 開局倒數：時間不走、誰都不能動；記住按住的鍵，倒數結束時不會被當成新按
    if (st.pop.ready > 0) {
      st.pop.ready = due(DT, st.pop.ready) ? 0 : st.pop.ready - DT;
      for (const f of st.fighters) f.prev = inputs[f.slot] & inputMask;
      return;
    }
    st.t += DT;
    const p = st.pop, remote = new Set(), players = st.fighters;
    const occupancy = new Set([...players, ...p.enemies].filter((a) => !a.out).flatMap((a) => [a.cell, reserved(a)]));
    stepSlide(st, occupancy);
    p.flames = p.flames.filter((flame) => flameActive(flame, st.t));
    for (const f of players) {
      f.moving = false;
      if (f.out) continue;
      if (f.trapped && due(st.t, f.trapped)) {
        eliminate(st, f, p.story ? -1 : f.trappedBy);
        continue;
      }
      const raw = inputs[f.slot] | 0, bits = raw & inputMask;
      const pressed = latch(bits & ~f.prev, (raw >>> 16) & inputMask);
      const dir = steer(st, f, bits, pressed), wasTrapped = !!f.trapped;
      f.prev = bits;
      if (pressed & Q.K.S) interact(st, f, remote);
      // 受困時連按水球／道具鍵掙脫泡泡
      if (f.trapped && pressed & (Q.K.A | Q.K.S) && ++f.struggle >= TUNE.struggle) release(st, f);
      if (f.trapped) continue;
      if (!wasTrapped && pressed & Q.K.A) place(st, f);
      move(st, f, dir, speedOf(f), f.kick);
      collect(st, f);
    }
    const ready = p.bombs.filter((b) => due(st.t, b.at) || remote.has(b) || p.flames.some((v) => v.cell === b.cell));
    if (ready.length) blast(st, ready);
    const flames = new Map(p.flames.map((flame) => [flame.cell, flame]));
    for (const f of players) if (flames.has(f.cell)) trap(st, f, flames.get(f.cell).owner);
    for (const f of players) if (f.trapped) {
      const other = players.find((a) => a !== f && !a.out && !a.trapped && a.cell === f.cell);
      if (other && p.story) release(st, f);
      if (other && !p.story) eliminate(st, f, other.slot);
    }
    for (const e of p.enemies) {
      e.moving = false;
      if (e.out) continue;
      const dir = Q.popEnemy ? Q.popEnemy(st, e) : -1;
      move(st, e, dir, [1.72, 2.18, 2.65][e.kind], false);
      const hit = flames.get(e.cell);
      if (hit) {
        e.out = true;
        e.hitAt = st.t;
        const f = players.find((v) => v.slot === hit.owner);
        if (f) f.kos++;
      }
    }
    endCheck(st);
  }

  function carryOut(st) {
    const host = stateOnly.get(st), carry = host.carry, sh = { ...carry.sh };
    if (st.winTeam === 0) {
      for (const f of st.fighters) if (!f.gone) sh[f.slot] = (sh[f.slot] || 0) + TUNE.supply;
    }
    // 只從進關時的補給推導，反覆讀取結果不再往上加。
    return { ...carry, sh };
  }

  function remove(st, slot) {
    const f = st.fighters.find((a) => a.slot === slot);
    if (f) { eliminate(st, f, -1); f.gone = true; }
  }

  Q.pop = { W, H, TILE, TUNE, ITEMS, speedOf, DIR, coords, next, distance, open, trace, wave, due, flameActive,
    input, inputMask, latch, actionFor, townGround, warpOf, newGame, step, carryOut, remove, ranks, cmp,
    host: (st) => stateOnly.get(st) };
})(window.Q);
