// ===== 星鴻物語：永久小鎮＋沙盒世界（Durable Object：Town，單一實例，SQLite）=====
// 連線：/town WebSocket（可休眠），第一則 {t:'auth', tok} 驗證身分（問 Players）。
// 位置：{t:'mv'}（防瞬移）、說話 {t:'say'}。世界：{t:'ch', c:[[cx,cy]…]} 要 chunk 內容 → {t:'chunk', cx, cy, tl:地形覆寫, o:物件, l:土地}
// 建造：{t:'op', q:流水號, op, …} → 成功 {t:'ok', q}＋全體廣播 {t:'w', ev:[世界事件]}；失敗 {t:'err', q, e:原因代碼}
//   op：place {d,x,y,r} / move {id,x,y} / rot {id} / del {id} / set {id,n?,dt?} / paint {k,c:[[x,y]…]} / claim {lx,ly} / unclaim {lx,ly}
//       lot {lx,ly,n?,use?,add?,rm?} / undo {}
// 規則（能不能放、權限、費用）全部在 js/world/rules.js（前後端同一份）；扣款退款走 Players 的 /internal/pay（同一個交易裡檢查餘額）。
// 每個成功的動作寫進 log（誰、什麼時候、事件、反向動作）：5 分鐘內可以復原；之後做管理員復原／快照（第 4 批）也從這裡來。
import '../js/town-map.js';
import '../js/world/items.js';
import '../js/world/rules.js';
import '../js/world/transit.js';
import '../js/world/contract.js';
import '../js/world/landmarks.js';
import { SHIFT, RETRY_MS, fillOrders } from './supply.js';
import ASSETS from '../art/world/assets.json';

const WR = globalThis.Q.WR, RULE = WR.RULE, IT = globalThis.Q.ITEMS, TR = globalThis.Q.TRANSIT;
const DEFS = WR.registry(ASSETS);   // 素材登錄表（欄位錯誤會在部署前的測試就擋下）
// 中心小鎮大小、出生點要和 js/town-map.js 一致（test/town.test.js 會比對）；speed：每秒幾格（客戶端跑步上限）
export const TOWN = { w: 48, h: 36, spawn: [24, 28], speed: 6.5 };
const TOWN_MSG = 1024, PID = /^[2-9A-HJ-NP-Z]{8}$/;
const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const XY = (x) => int(x, -4096, 4096);
class WErr { constructor(code) { this.code = code; } }
const fail = (c) => { throw new WErr(c); };

const publicRide = k => TR.PUBLIC_RIDES.includes(k);

// mv 沒有車次欄位。同站重疊時保留可能車次，分流後只縮小候選，不能中途換線。
// 取樣涵蓋收包延遲和 HTTP Date 秒級校時誤差。座標只用來比對，不能單靠站牌放行。
// HTTP Date ±500ms，取樣往返 1200ms 的中點最多另差 600ms。
// 往過去再留 300ms 收包時間。容許的是同車班的時間偏移，不放寬站點半徑。
const sampleOffsets = [0, -200, 200, -400, 400, -600, 600, -800, 800, -1000, 1000, -1200, 1200, -1400];
function matchTrip(a, kind, x, y, now) {
  const aboard = publicRide(a.ride);
  if (aboard && a.ride !== kind) return null;
  const candidates = aboard && a.trip?.length ? a.trip :
    TR.vehiclesAt(now).filter(v => v.kind === kind).map(v => v.id);
  const ids = [];
  let best = Infinity, exit;
  for (const id of candidates) {
    let matched = false;
    for (const dt of sampleOffsets) {
      const v = TR.vehicleById(id, now + dt);
      if (!v || v.kind !== kind || !Number.isFinite(v.speed)) continue;
      if (!aboard && !TR.canBoard(v, a.x, a.y)) continue;
      if (aboard && !a.trip && Math.hypot(a.x - v.x, a.y - v.y) > 12) continue;
      const delta = Math.hypot(v.x - x, v.y - y);
      if (delta > v.speed * 0.1 + 0.05) continue;
      matched = true;
      if (delta < best) { best = delta; exit = TR.alightPoint(v); }
    }
    if (matched) ids.push(id);
  }
  return ids.length ? { ids, exit } : null;
}

// 斷線也只保存本班最近的安全出口，避免下次登入落在鐵軌或水裡。
function safePosition(a) {
  if (!publicRide(a.ride) || !a.exit) return a;
  return { x: a.exit[0] + 0.5, y: a.exit[1] + 0.5 };
}

export class Town {
  constructor(state, env) {
    this.ctx = state; this.env = env; this.sql = state.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS town_seq (name TEXT PRIMARY KEY, last_id INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS pos (id TEXT PRIMARY KEY, x REAL NOT NULL, y REAL NOT NULL, d INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS objs (id INTEGER PRIMARY KEY, d TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, r INTEGER NOT NULL, ow TEXT NOT NULL, n TEXT NOT NULL, dt TEXT NOT NULL, pd TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS objs_ow ON objs(ow);
      CREATE TABLE IF NOT EXISTS tiles (x INTEGER NOT NULL, y INTEGER NOT NULL, t INTEGER NOT NULL, ow TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(x, y));
      CREATE TABLE IF NOT EXISTS lots (lx INTEGER NOT NULL, ly INTEGER NOT NULL, ow TEXT NOT NULL, co TEXT NOT NULL, n TEXT NOT NULL, use TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(lx, ly));
      CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, who TEXT NOT NULL, op TEXT NOT NULL, ev TEXT NOT NULL, inv TEXT, undone INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS log_who ON log(who, id);
      CREATE TABLE IF NOT EXISTS town_delivery (
        actor TEXT PRIMARY KEY, ticket TEXT NOT NULL, node TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS gone (x INTEGER NOT NULL, y INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(x, y));`);   // 採過的採集點：at＝長回來的時間
    this.load();
    this.chain = Promise.resolve(); this.rate = new Map(); this.busy = new Map();   // busy：玩家 → 上次採集的時間（防連點）
  }
  rows(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  // 世界狀態整份讀進記憶體（休眠醒來會重跑；幾萬個物件以內都很快）
  load() {
    const W = this.W = WR.store(DEFS);
    for (const o of this.rows('SELECT * FROM objs')) W.apply({ e: 'o+', o: { ...o, dt: JSON.parse(o.dt), pd: JSON.parse(o.pd) } });
    for (const t of this.rows('SELECT x, y, t FROM tiles')) W.apply({ e: 't', ...t });
    for (const l of this.rows('SELECT * FROM lots')) W.apply({ e: 'l', lx: l.lx, ly: l.ly, l: { ow: l.ow, co: JSON.parse(l.co), n: l.n, use: l.use, at: l.at } });
    const conflicts = globalThis.Q.LANDMARKS.conflicts(W);
    if (conflicts.length) console.warn('landmark_conflict', conflicts.length);
    // 初次升級用歷史事件上界保留已刪除物件的編號，往後只看單調水位。
    this.sql.exec("INSERT OR IGNORE INTO town_seq(name,last_id) VALUES('obj', (SELECT IFNULL(MAX(id),0) FROM log))");
    this.next = 1 + Math.max(this.rows('SELECT MAX(id) m FROM objs')[0].m || 0,
      this.rows("SELECT last_id FROM town_seq WHERE name='obj'")[0].last_id);
    const now = Date.now(); this.sql.exec('DELETE FROM gone WHERE at<=?', now);
    for (const g of this.rows('SELECT x, y, at FROM gone')) W.apply({ e: 'n', x: g.x, y: g.y, ms: g.at - now });
  }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server); server.serializeAttachment({});
    setTimeout(() => { try { if (!(server.deserializeAttachment() || {}).id) server.close(4003, 'auth timeout'); } catch (e) { /* 已關 */ } }, 10000);
    return new Response(null, { status: 101, webSocket: client });
  }
  peers() { return this.ctx.getWebSockets().map((w) => [w, w.deserializeAttachment() || {}]).filter(([, a]) => a.id); }
  cast(o, skip) { const s = JSON.stringify(o); for (const [w] of this.peers()) if (w !== skip) try { w.send(s); } catch (e) { /* 關閉中 */ } }
  pub(a) { return { id: a.id, n: a.n, av: a.av, tt: a.tt, x: a.x, y: a.y, d: a.d, m: a.m || 0, ride: a.ride || '' }; }
  save(a) {
    const { x, y } = safePosition(a);
    this.sql.exec('INSERT OR REPLACE INTO pos(id, x, y, d, at) VALUES(?,?,?,?,?)', a.id, x, y, a.d, Date.now());
    a.saved = Date.now();
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > TOWN_MSG) return ws.close(1009, 'too big');
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    const a = ws.deserializeAttachment() || {}, now = Date.now();
    if (!a.id) {
      if (m.t !== 'auth' || typeof m.tok !== 'string' || a.pending) return;
      ws.serializeAttachment({ pending: 1 });
      const r = await this.env.PLAYERS.get(this.env.PLAYERS.idFromName('main')).fetch('https://players/api/me', { headers: { Authorization: 'Bearer ' + m.tok.slice(0, 40) } });
      if (r.status !== 200) return ws.close(4001, 'unauthorized');
      const p = (await r.json()).profile;
      for (const [w, o] of this.peers()) if (o.id === p.id) { this.save(o); w.serializeAttachment({}); w.close(4002, 'replaced'); }   // 同一人只留最新的連線
      const row = this.rows('SELECT x, y, d FROM pos WHERE id=?', p.id)[0];
      const me = { owned: IT.ownedVehicles(p.bag), id: p.id, n: p.nick, av: p.avatar, tt: p.title, x: row ? row.x : TOWN.spawn[0] + 0.5, y: row ? row.y : TOWN.spawn[1] + 0.5, d: row ? row.d : 0, at: now, saved: now };
      ws.serializeAttachment(me);
      ws.send(JSON.stringify({ t: 'init', you: me.id, me: this.pub(me), others: this.peers().filter(([w]) => w !== ws).map(([, o]) => this.pub(o)), map: TOWN, world: WR.WORLD, vehicles: IT.VEHICLES,
        wal: { coins: p.coins, mats: p.mats, bag: p.bag || {} }, mine: this.mine(p.id) }));
      return this.cast({ t: 'join', p: this.pub(me) }, ws);
    }
    if (m.t === 'mv') {
      // 只有已經通過驗證的乘客能立刻下車，下車後即失去這次例外。
      // 上車請求（含錯站）仍受一般移動的 40ms 限流。
      const leaving = publicRide(a.ride) && !m.ride;
      if (now - (a.at || 0) < 40 && !leaving) return;
      if (![m.x, m.y].every(Number.isFinite) || !int(m.d, 0, 3)) return;
      const B = WR.WORLD;
      let x = Math.min(B.x1 - 1, Math.max(B.x0, m.x)), y = Math.min(B.y1 - 1, Math.max(B.y0, m.y));
      // 持有權只來自登入與交易後的伺服器背包。舊版沒帶 ride 就沿用徒步。
      // 更新前已連線的玩家仍有 hasBike 快照，重連後改由完整背包核對。
      const owned = a.owned ?? (a.hasBike ? ['bike'] : []);
      const aboard = publicRide(a.ride);
      const trip = publicRide(m.ride) && matchTrip(a, m.ride, x, y, now);
      let ride = trip ? m.ride : (IT.VEHICLES.includes(m.ride) && owned.includes(m.ride) ? m.ride : '');
      const elapsed = Math.max(0, Math.min(2, (now - (a.at || now)) / 1000));
      const distance = Math.hypot(x - a.x, y - a.y);
      const budget = ride && !trip && WR.vehicleBudget(IT.ITEMS[ride].speed, elapsed, a.ride ? a.slack ?? 0 : 1, distance);
      let invalid = !!m.ride && !ride;
      if (aboard && !trip) {
        // 僅接受所搭班次的出口。偽造座標、換車或失去同步時一律回到安全站點。
        const safe = safePosition(a);
        invalid ||= !!ride || Math.hypot(x - safe.x, y - safe.y) > 0.05;
        x = safe.x; y = safe.y; ride = '';
      } else if (!trip) {
        invalid ||= ride ? !budget.valid : distance > TOWN.speed * 1.6 * elapsed + 0.5;
        if (invalid) { x = a.x; y = a.y; }
      }
      if (invalid) ws.send(JSON.stringify({ t: 'fix', x, y, ride }));
      Object.assign(a, { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, d: m.d,
        m: invalid ? 0 : m.m === 2 ? 2 : m.m ? 1 : 0, at: now, ride,
        trip: trip?.ids, exit: trip?.exit, slack: budget?.slack ?? 0 });
      if (now - (a.saved || 0) > 5000) this.save(a);
      ws.serializeAttachment(a);
      // Hibernated sockets resume without another auth. Reconcile on first movement.
      const wake = !invalid && !this.shiftPending && (this.nextShift == null || now >= this.nextShift);
      if (wake) {
        this.shiftPending = true;
        this.chain = this.chain.then(() => this.exec(ws,a,{op:'research',request:{action:'sync'}},true))
          .catch(() => console.error('resident sync deferred'))
          .finally(() => { this.shiftPending = false; });
      }
      this.cast({ t: 'mv', id: a.id, x: a.x, y: a.y, d: a.d, m: a.m, ride }, ws);
      if (wake) return this.chain;
      return;
    }
    if (m.t === 'home' && now - (a.home || 0) > 3000) {   // 回小鎮（倒下、或自己想回去）：伺服器把位置設回出生點，用 fix 通知自己
      Object.assign(a, { x: TOWN.spawn[0] + 0.5, y: TOWN.spawn[1] + 0.5, d: 0, m: 0, ride: '', trip: undefined, exit: undefined, slack: 0, at: now, home: now }); this.save(a); ws.serializeAttachment(a);
      ws.send(JSON.stringify({ t: 'fix', x: a.x, y: a.y, ride: '' }));
      return this.cast({ t: 'mv', id: a.id, x: a.x, y: a.y, d: 0, m: 0, ride: '' }, ws);
    }
    if (m.t === 'say' && typeof m.s === 'string' && now - (a.said || 0) > 1000) {
      const s = m.s.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);
      if (!s) return;
      a.said = now; ws.serializeAttachment(a);
      return this.cast({ t: 'say', id: a.id, s });
    }
    if (m.t === 'ch' && Array.isArray(m.c)) {
      for (const c of m.c.slice(0, 16)) if (Array.isArray(c) && XY(c[0]) && XY(c[1])) ws.send(JSON.stringify({ t: 'chunk', ...this.W.chunk(c[0], c[1]) }));
      return;
    }
    if (m.t === 'op' && typeof m.op === 'string') {
      const r = this.rate.get(a.id) || [0, now];   // 每秒最多 RULE.opsPerSec 個動作
      if (now - r[1] > 1000) { r[0] = 0; r[1] = now; }
      if (++r[0] > RULE.opsPerSec) return ws.send(JSON.stringify({ t: 'err', q: m.q, e: 'busy' }));
      this.rate.set(a.id, r);
      // Isolate slow read-only previews from the ordered town write queue.
      if (m.op === 'research' && m.request?.action === 'design') return this.exec(ws, a, m);
      return (this.chain = this.chain.then(() => this.exec(ws, a, m)).catch((e) => console.error(e)));   // 回傳：動作做完前不讓物件休眠   // 一次只處理一個動作：驗證到寫入之間不會被別人插隊
    }
  }
  mine(id) { return { objs: this.rows('SELECT COUNT(*) c FROM objs WHERE ow=?', id)[0].c, lots: [...this.W.lots.entries()].filter(([, l]) => l.ow === id).map(([k]) => k.split(',').map(Number)) }; }

  // ===== 建造動作：先算出「事件＋費用＋反向動作」（plan），扣款成功才寫入 =====
  plan(who, m, U, pos) {   // U：復原中，仍依目前所有權和地形核准；pos：玩家現在位置（採集、商店看距離）
    const W = this.W, now = Date.now();
    const obj = () => { const o = W.objs.get(m.id); if (!o) fail('no_obj'); if (!WR.canEdit(W, who, o)) fail('no_edit'); return o; };
    const lotArgs = () => { if (!XY(m.lx) || !XY(m.ly)) fail('bad'); return [m.lx, m.ly]; };
    switch (m.op) {
      case 'place': {
        const d = DEFS[m.d]; if (!d || d.off) fail('no_def');
        if (!XY(m.x) || !XY(m.y)) fail('bad');
        const e = WR.canPlace(W, d, m.x, m.y, who); if (e) fail(e);
        if (this.rows('SELECT COUNT(*) c FROM objs WHERE ow=?', who)[0].c >= RULE.maxObjs) fail('limit');
        const cost = WR.costOf(d, m.alt), o = { id: this.next, d: d.id, x: m.x, y: m.y, r: m.r ? 1 : 0, ow: who, n: '', dt: WR.cleanData(d, m.dt), pd: cost, at: now };
        return { ev: [{ e: 'o+', o }], pay: [[who, WR.neg(cost)]], inv: { op: 'del', id: o.id } };
      }
      case 'del': {
        const o = obj(), back = U || now - o.at < RULE.undoMs ? o.pd : WR.scale(o.pd, RULE.refundRate);   // 退給放的人
        return { ev: [{ e: 'o-', id: o.id }], pay: [[o.ow, back]], inv: { op: '$readd', o: { ...o }, back } };
      }
      case '$readd': {
        if (!U) fail('bad');
        const o = m.o;
        if (W.objs.has(o.id)) fail('occupied');
        if (o.ow !== who) fail('not_owner'); // 復原不能扣別人的退款
        const e = WR.canPlace(W, DEFS[o.d], o.x, o.y, who);
        if (e) fail(e);
        if (this.rows('SELECT COUNT(*) c FROM objs WHERE ow=?', who)[0].c >= RULE.maxObjs) fail('limit');
        return { ev: [{ e: 'o+', o }], pay: [[who, WR.neg(m.back)]] };
      }
      case 'move': {
        const o = obj(); if (!XY(m.x) || !XY(m.y)) fail('bad'); if (m.x === o.x && m.y === o.y) fail('same');
        const e = WR.canPlace(W, DEFS[o.d], m.x, m.y, who, o.id); if (e) fail(e);
        return { ev: [{ e: 'o~', id: o.id, x: m.x, y: m.y }], inv: { op: 'move', id: o.id, x: o.x, y: o.y } };
      }
      case 'rot': { const o = obj(); return { ev: [{ e: 'o~', id: o.id, r: o.r ? 0 : 1 }], inv: { op: 'rot', id: o.id } }; }
      case 'set': {
        const o = obj(), d = DEFS[o.d];
        const n = m.n === undefined ? o.n : WR.clean(m.n, 12), dt = m.dt === undefined ? o.dt : WR.cleanData(d, { ...o.dt, ...(m.dt && typeof m.dt === 'object' ? m.dt : {}) });
        if (n === o.n && JSON.stringify(dt) === JSON.stringify(o.dt)) fail('same');
        return { ev: [{ e: 'o~', id: o.id, n, dt }], inv: { op: 'set', id: o.id, n: o.n, dt: o.dt } };
      }
      case 'paint': {
        if (!Array.isArray(m.c) || !m.c.length || m.c.length > RULE.paintMax) fail('bad');
        const ev = [], inv = [], seen = new Set(); let cost = {};
        for (const p of m.c) {
          if (!Array.isArray(p) || !XY(p[0]) || !XY(p[1])) fail('bad');
          const [x, y] = p, key = x + ',' + y; if (seen.has(key)) continue; seen.add(key);
          const e = WR.canPaint(W, who, x, y, m.k); if (e) fail(e);
          const t = m.k === 'base' ? null : WR.PAINT[m.k].t, before = W.tiles.has(key) ? W.tiles.get(key) : null;
          if (t === before || (before === null && t === WR.baseTile(x, y))) continue;
          ev.push({ e: 't', x, y, t }); inv.push([x, y, before]);
          if (t !== null) cost = WR.add(cost, WR.PAINT[m.k].cost);
        }
        if (!ev.length) fail('same');
        return { ev, pay: [[who, WR.neg(cost)]], inv: { op: '$tiles', c: inv, back: cost } };
      }
      case '$tiles': {
        if (!U) fail('bad');
        for (const [x, y] of m.c) {
          const e = WR.canPaint(W, who, x, y, 'base');
          if (e) fail(e);
        }
        return { ev: m.c.map(([x, y, t]) => ({ e: 't', x, y, t })), pay: [[who, m.back]] };
      }
      case 'claim': {
        const [lx, ly] = lotArgs();
        if (WR.isPublicLot(lx, ly)) fail('lot_public'); if (!WR.lotInside(lx, ly)) fail('lot_out'); if (W.lot(lx, ly)) fail('lot_taken');
        if ([...W.lots.values()].filter((l) => l.ow === who).length >= RULE.maxLots) fail('lot_limit');
        return { ev: [{ e: 'l', lx, ly, l: { ow: who, co: [], n: '', use: '', at: now } }], pay: [[who, WR.neg(RULE.claimCost)]], inv: { op: 'unclaim', lx, ly } };
      }
      case 'unclaim': {
        const [lx, ly] = lotArgs(), L = W.lot(lx, ly); if (!L) fail('no_obj'); if (L.ow !== who) fail('not_owner');
        for (let j = 0; j < WR.LOT; j++) for (let i = 0; i < WR.LOT; i++) for (const ly2 of WR.LAYERS) if (W.occ(lx * WR.LOT + i, ly * WR.LOT + j, ly2)) fail('lot_busy');
        const back = U || now - L.at < RULE.undoMs ? RULE.claimCost : WR.scale(RULE.claimCost, RULE.refundRate);
        return { ev: [{ e: 'l', lx, ly, l: null }], pay: [[who, back]], inv: { op: '$lot', lx, ly, l: L, back } };
      }
      case '$lot': { if (!U || m.l.ow !== who) fail('bad');
        if ([...W.lots.values()].filter(l => l.ow === who).length >= RULE.maxLots) fail('lot_limit');
        if (W.lot(m.lx, m.ly)) fail('lot_taken'); return { ev: [{ e: 'l', lx: m.lx, ly: m.ly, l: m.l }], pay: [[who, WR.neg(m.back)]] }; }
      case 'lot': {
        const [lx, ly] = lotArgs(), L = W.lot(lx, ly); if (!L) fail('no_obj'); if (L.ow !== who) fail('not_owner');
        const l = { ...L, co: [...L.co] };
        if (m.n !== undefined) l.n = WR.clean(m.n, 12);
        if (m.use !== undefined) { if (!WR.USES.includes(m.use)) fail('bad'); l.use = m.use; }
        if (m.add !== undefined) { if (typeof m.add !== 'string' || !PID.test(m.add) || m.add === who) fail('no_player'); if (!l.co.includes(m.add)) { if (l.co.length >= RULE.maxCo) fail('co_limit'); l.co.push(m.add); } }
        if (m.rm !== undefined) l.co = l.co.filter((x) => x !== m.rm);
        if (JSON.stringify(l) === JSON.stringify(L)) fail('same');
        return { ev: [{ e: 'l', lx, ly, l }], inv: { op: '$lotset', lx, ly, l: L } };
      }
      case '$lotset': { if (!U) fail('bad'); const L = W.lot(m.lx, m.ly); if (!L || L.ow !== who) fail('not_owner'); return { ev: [{ e: 'l', lx: m.lx, ly: m.ly, l: m.l }] }; }
      // ===== 玩法（不進復原紀錄 nolog）：採集、合成／商店、吃東西 =====
      case 'gather': {   // 站在採集點旁邊；h＝手上拿的（對的工具：比較快、拿比較多，伺服器確認真的有那把）；採完開始重生計時
        if (!XY(m.x) || !XY(m.y)) fail('bad');
        const N = IT.NODES[W.node(m.x, m.y)]; if (!N) fail('no_node');
        if (Math.hypot(pos.x - m.x - 0.5, pos.y - m.y - 0.5) > 2.2) fail('far');
        const tool = !!N.tool && typeof m.h === 'string' && Object.hasOwn(IT.ITEMS, m.h) && IT.ITEMS[m.h].tool === N.tool;
        if (N.need && !tool) fail('need_tool');
        if (now - (this.busy.get(who) || 0) < N.t * (tool ? 0.45 : 1) * 700) fail('tired');   // 客戶端要讀條 t 秒，留 30% 網路誤差
        this.busy.set(who, now);
        const got = tool ? WR.add(N.give, N.more || {}) : N.give;
        return { ev: [{ e: 'n', x: m.x, y: m.y, ms: N.re * 1000 }], pay: [[who, { ...got, ...(tool && { $need: { [m.h]: 1 } }) }]], got, why: 'gather', nolog: 1 };
      }
      case 'craft': {   // 配方（js/world/items.js）：材料換成品；at:'shop' 要站在建材商店門口（金幣買、賣掉換金幣）；工具只能有一把
        const r = typeof m.r === 'string' && Object.hasOwn(IT.RECIPE, m.r) && IT.RECIPE[m.r]; if (!r) fail('no_recipe');
        if (r.at === 'shop') { const b = globalThis.Q.TOWN_MAP.buildings.find((x) => x.act === 'shop'); if (Math.hypot(pos.x - b.door[0] - 0.5, pos.y - b.door[1] - 0.5) > 2.5) fail('shop_far'); }
        const d = WR.add(WR.neg(r.in), r.out);
        if (r.one) d.$max = Object.fromEntries(Object.keys(r.out).map((k) => [k, 0]));
        return { ev: [], pay: [[who, d]], got: r.out, why: r.out.coins ? 'sell' : 'craft', nolog: 1 };
      }
      case 'kill': {   // 打倒怪物（戰鬥在客戶端模擬）：生點要真的有活著的怪、玩家在追擊範圍內、離上次打倒夠久（最強武器也要砍幾下）→ 掉落、開始重生
        if (!XY(m.x) || !XY(m.y)) fail('bad');
        const k = W.mob(m.x, m.y), D = IT.MOBS[k]; if (!D) fail('no_mob');
        if (Math.hypot(pos.x - m.x - 0.5, pos.y - m.y - 0.5) > RULE.mobLeash + 3) fail('far');
        const minMs = Math.ceil(D.hp / RULE.maxAtk) * RULE.swingMs * 0.7;
        if (now - (this.busy.get(who + ':k') || 0) < minMs) fail('tired');
        this.busy.set(who + ':k', now);
        return { ev: [{ e: 'n', x: m.x, y: m.y, ms: D.re * 1000 }], pay: [[who, { ...D.drop }]], got: D.drop, why: 'kill', nolog: 1 };
      }
      case 'eat': {   // 吃掉一個食物（回血在客戶端：血量不存伺服器）
        const d = typeof m.k === 'string' && Object.hasOwn(IT.ITEMS, m.k) && IT.ITEMS[m.k]; if (!d || !d.heal) fail('not_food');
        return { ev: [], pay: [[who, { [m.k]: -1 }]], heal: d.heal, why: 'eat', nolog: 1 };
      }
    }
    fail('bad');
  }
  async exec(ws, a, m, background = false) {
    const who = a.id, pos = ws.deserializeAttachment() || a;   // 最新位置（排隊期間可能又走了幾步）
    const reply = (o) => { if (background) return; try { ws.send(JSON.stringify({ q: m.q, ...o })); } catch (e) { /* 已關 */ } };
    try {
      // 身分只能來自仍有效的連線。研究交易只寫 Players，不跨兩個 DO 扣料。
      if (m.op === 'research') {
        if (pos.id !== who || ws.deserializeAttachment()?.id !== who) fail('offline');
        if (Object.keys(m).some(k => !['t', 'q', 'op', 'request'].includes(k))) fail('bad');
        const players = this.env.PLAYERS.get(this.env.PLAYERS.idFromName('main'));
        const response = await players.fetch('https://players/internal/research', {
          method: 'POST', body: JSON.stringify({ actor: who, request: m.request })
        });
        const result = await response.json();
        if (!response.ok || !result.state) fail(result.error || 'server');
        const { state, wallet, draft, replay } = result;
        if (m.request.action === 'sync') {
          // Only one movable-world wake per shift. Frequent logins cannot postpone it.
          const now = Date.now();
          const next = result.nextShift || now + SHIFT;
          this.nextShift = background || !this.nextShift || this.nextShift <= now
            ? next : Math.min(next, this.nextShift);
          if (result.supply?.length) {
            let delivery;
            try {
              delivery = await fillOrders(this, players, result.supply);
              if (delivery?.events) state.events = delivery.events;
            } catch { console.error('resident delivery pending'); }
            if (!delivery?.complete) {
              const after = Date.now(); // delivery itself may have exceeded the retry interval
              const retryAt = this.nextForage > after ? this.nextForage : after + RETRY_MS;
              this.nextForage = retryAt;
              this.nextShift = Math.min(this.nextShift, retryAt);
            }
          }
        }
        const { catalog, events, offer, revision, before, publicCount } = state;
        const update = { t: 'research', catalog: catalog.slice(0, publicCount ?? 0), events, offer, revision, before };
        // 仍保留完整私人回應供重連校正，公用資料沒改時不重複廣播。
        const publicKey = JSON.stringify(update);
        if (m.request.action !== 'page' && m.request.action !== 'design' && this.lastResearch !== publicKey) {
          this.lastResearch = publicKey;
          this.cast(update, background ? null : ws);
        }
        if (ws.deserializeAttachment()?.id === who) reply({ t: 'ok', research: state, wal: wallet, draft, replay });
        return;
      }
      let row = null, P;
      if (m.op === 'undo') {
        row = this.rows('SELECT * FROM log WHERE who=? AND undone=0 AND inv IS NOT NULL AND at>? ORDER BY id DESC LIMIT 1', who, Date.now() - RULE.undoMs)[0];
        if (!row) fail('nothing');
        // 目前狀態必須仍是原操作的結果，避免復原覆蓋其後其他人鋪的地。
        for (const ev of JSON.parse(row.ev)) {
          if (ev.e === 't' && (this.W.tiles.get(ev.x + ',' + ev.y) ?? null) !== ev.t) fail('occupied');
        }
        P = this.plan(who, JSON.parse(row.inv), true);
      } else { if (m.op[0] === '$') fail('bad'); P = this.plan(who, m, false, pos); }
      if (P.ev.some(ev => globalThis.Q.LANDMARKS.denies(this.W, ev))) fail('protected');
      const pay = (P.pay || []).filter(([, d]) => Object.keys(d).length), now = Date.now();
      const wal = pay.length ? await this.pay(pay, P.why || m.op) : {};
      try {
        this.ctx.storage.transactionSync(() => {
          for (const ev of P.ev) { this.W.apply(ev); this.persist(ev, who, now); }
          if (row) this.sql.exec('UPDATE log SET undone=1 WHERE id=?', row.id);
          if (!P.nolog) this.sql.exec('INSERT INTO log(at, who, op, ev, inv, undone) VALUES(?,?,?,?,?,?)', now, who, m.op, JSON.stringify(P.ev), row ? null : JSON.stringify(P.inv || null), row ? 1 : 0);
        });
        if (P.ev[0] && P.ev[0].e === 'o+' && P.ev[0].o.id === this.next) this.next++;
      } catch (e) {   // 寫入失敗：記憶體重讀、錢退回去
        this.load(); if (pay.length) await this.pay(pay.map(([p, d]) => [p, WR.neg(Object.fromEntries(Object.entries(d).filter(([k]) => k[0] !== '$')))]), 'rollback');
        throw e;
      }
      // 交易等待期間可能已有新位置，更新最新連線的持有權，不能覆蓋移動快照。
      if (wal[who] && IT.VEHICLES.some(k => P.got?.[k])) {
        const owned = IT.ownedVehicles(wal[who].bag);
        for (const [peer, state] of this.peers()) if (state.id === who) {
          try {
            peer.serializeAttachment({ ...state, owned });
            if (peer !== ws) peer.send(JSON.stringify({ t: 'wal', wal: wal[who] }));
          } catch { /* 交易完成時連線已關閉，重新登入時讀新背包 */ }
        }
      }
      reply({ t: 'ok', op: m.op, ...(row && { undid: row.op }), ...(wal[who] && { wal: wal[who] }), ...(P.ev[0] && P.ev[0].o && { id: P.ev[0].o.id }), ...(P.got && { got: P.got }), ...(P.heal && { heal: P.heal }) });
      for (const [w, a] of this.peers()) if (a.id !== who && wal[a.id]) try { w.send(JSON.stringify({ t: 'wal', wal: wal[a.id] })); } catch (e) { /* 關閉中 */ }
      if (P.ev.length) this.cast({ t: 'w', ev: P.ev, by: who });
    } catch (e) {
      if (background) this.nextShift = Date.now() + RETRY_MS;
      if (!(e instanceof WErr)) console.error(e);
      reply({ t: 'err', op: m.op, e: e instanceof WErr ? e.code : 'server' });
    }
  }
  persist(ev, who, now) {
    if (ev.e === 'o+' || ev.e === 'o~') {
      const o = this.W.objs.get(ev.e === 'o+' ? ev.o.id : ev.id);
      if (ev.e === 'o+') this.sql.exec("UPDATE town_seq SET last_id=MAX(last_id,?) WHERE name='obj'", o.id);
      this.sql.exec('INSERT OR REPLACE INTO objs(id, d, x, y, r, ow, n, dt, pd, at) VALUES(?,?,?,?,?,?,?,?,?,?)', o.id, o.d, o.x, o.y, o.r, o.ow, o.n, JSON.stringify(o.dt), JSON.stringify(o.pd), o.at);
    } else if (ev.e === 'o-') this.sql.exec('DELETE FROM objs WHERE id=?', ev.id);
    else if (ev.e === 't') { if (ev.t === null) this.sql.exec('DELETE FROM tiles WHERE x=? AND y=?', ev.x, ev.y); else this.sql.exec('INSERT OR REPLACE INTO tiles(x, y, t, ow, at) VALUES(?,?,?,?,?)', ev.x, ev.y, ev.t, who, now); }
    else if (ev.e === 'l') {
      if (!ev.l) this.sql.exec('DELETE FROM lots WHERE lx=? AND ly=?', ev.lx, ev.ly);
      else this.sql.exec('INSERT OR REPLACE INTO lots(lx, ly, ow, co, n, use, at) VALUES(?,?,?,?,?,?,?)', ev.lx, ev.ly, ev.l.ow, JSON.stringify(ev.l.co), ev.l.n, ev.l.use, ev.l.at);
    } else if (ev.e === 'n') this.sql.exec('INSERT OR REPLACE INTO gone(x, y, at) VALUES(?,?,?)', ev.x, ev.y, now + ev.ms);
  }
  // 扣款／退款：Players 在同一個交易裡檢查每個人的餘額，不夠就整批不動
  async pay(list, why) {
    const r = await this.env.PLAYERS.get(this.env.PLAYERS.idFromName('main')).fetch('https://players/internal/pay', { method: 'POST', body: JSON.stringify({ pay: list, why }) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 409) fail(j.error === 'have' ? 'have_one' : 'funds');
    if (r.status === 429) fail('cap');
    if (r.status !== 200) fail(j.error === 'no_player' ? 'no_player' : 'server');
    return j.w;
  }

  bye(ws) {
    const a = ws.deserializeAttachment() || {};
    if (!a.id) return;
    this.save(a); ws.serializeAttachment({});
    this.cast({ t: 'bye', id: a.id }, ws);
  }
  webSocketClose(ws) { this.bye(ws); }
  webSocketError(ws) { this.bye(ws); }
}
