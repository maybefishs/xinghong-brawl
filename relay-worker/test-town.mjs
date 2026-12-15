// 星鴻物語小鎮連線測試：先在 relay-worker/ 跑 `npx --yes wrangler@4 dev --local --port 8787`，再 `node test-town.mjs`
// 測：來源白名單、身分驗證、兩人互看、移動同步、防瞬移、說話、離線保存位置、同一人重複登入踢舊的。
import assert from 'node:assert/strict';
import http from 'node:http';

const BASE = process.env.BASE || 'http://127.0.0.1:8787', ORIGIN = 'http://localhost:8650', WS = BASE.replace(/^http/, 'ws') + '/town?dev=1';
let ipN = 0;
const reg = async (nick, avatar) => {
  const r = await fetch(BASE + '/api/register', { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': `10.8.${Date.now() % 200}.${++ipN}` }, body: JSON.stringify({ nick, avatar }) });
  const j = await r.json(); assert.equal(r.status, 200, JSON.stringify(j)); return j.id + '.' + j.key;
};
// 每個連線收到的訊息排隊，wait(type) 等下一則該種類
function open(tok, origin = ORIGIN) {
  const ws = new WebSocket(WS, { headers: { Origin: origin } }), q = [], waiters = [];
  const c = { ws, q, closed: null };
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'init') c.speed = m.map.speed; const i = waiters.findIndex((w) => w.t === m.t && w.match(m)); if (i >= 0) waiters.splice(i, 1)[0].ok(m); else q.push(m); };
  ws.onclose = (e) => { c.closed = e.code; for (const w of waiters.splice(0)) w.no(new Error('closed ' + e.code)); };
  c.ready = new Promise((ok, no) => { ws.onopen = () => { if (tok) ws.send(JSON.stringify({ t: 'auth', tok })); ok(); }; ws.onerror = no; });
  c.wait = (t, ms = 3000, match = () => true) => { const i = q.findIndex((m) => m.t === t && match(m)); if (i >= 0) return Promise.resolve(q.splice(i, 1)[0]);
    return new Promise((ok, no) => { const w = { t, ok, no, match }; waiters.push(w); setTimeout(() => { const k = waiters.indexOf(w); if (k >= 0) { waiters.splice(k, 1); no(new Error('timeout waiting ' + t)); } }, ms); }); };
  c.moveOf = id => c.wait('mv', 3000, m => m.id === id);
  c.send = (o) => ws.send(JSON.stringify(o));
  c.closedP = () => new Promise((ok) => { if (c.closed) ok(c.closed); else ws.addEventListener('close', (e) => ok(e.code)); });
  return c;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const tests = [];
const t = (name, fn) => tests.push([name, fn]);

t('不是 WebSocket／來源不對', async () => {
  assert.equal((await fetch(BASE + '/town')).status, 426);
  const st = await new Promise((ok, no) => http.get(BASE + '/town', { headers: { Connection: 'Upgrade', Upgrade: 'websocket', Origin: 'https://evil.example', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==' } }, (r) => { r.resume(); ok(r.statusCode); }).on('error', no));
  assert.equal(st, 403);
});
t('假身分被踢', async () => {
  const c = open('ABCDEFGH.ABCDEFGHJKLMNPQRSTUV'); await c.ready;
  assert.equal(await c.closedP(), 4001);
});
t('兩人互看、移動、說話、離線保存', async () => {
  const ta = await reg('小鎮甲', 2), tb = await reg('小鎮乙', 5);
  const a = open(ta); await a.ready; const ia = await a.wait('init');
  assert.equal(ia.me.n, '小鎮甲'); assert.equal(ia.me.av, 2); assert.deepEqual([ia.me.x, ia.me.y], [24.5, 28.5]);
  const b = open(tb); await b.ready; const ib = await b.wait('init');
  assert.ok(ib.others.some((p) => p.id === ia.you && p.n === '小鎮甲'), 'B 看得到 A');
  const j = await a.wait('join'); assert.equal(j.p.id, ib.you); assert.equal(j.p.av, 5);
  await sleep(300);
  b.send({ t: 'mv', x: 24.5, y: 27.9, d: 3, m: 2 });   // m：0 站、1 走、2 跑（跑步狀態要同步給別人）
  const mv = await a.moveOf(ib.you); assert.deepEqual([mv.id, mv.x, mv.y, mv.d, mv.m], [ib.you, 24.5, 27.9, 3, 2]);
  await sleep(300);
  b.send({ t: 'mv', x: 40, y: 5, d: 0 });   // 瞬移 → 拉回
  const fix = await b.wait('fix'); assert.deepEqual([fix.x, fix.y], [24.5, 27.9]);
  b.send({ t: 'say', s: '  大家好\u0007  ' });
  assert.equal((await a.wait('say')).s, '大家好'); assert.equal((await b.wait('say')).s, '大家好');
  b.ws.close(); const bye = await a.wait('bye'); assert.equal(bye.id, ib.you);
  await sleep(200);
  const b2 = open(tb); await b2.ready; const ib2 = await b2.wait('init');
  assert.deepEqual([ib2.me.x, ib2.me.y, ib2.me.d], [24.5, 27.9, 0], '重新登入回到上次位置');
  a.ws.close(); b2.ws.close();
});
t('同一人開第二個視窗，舊的被踢', async () => {
  const tk = await reg('雙開', 1);
  const c1 = open(tk); await c1.ready; await c1.wait('init');
  const c2 = open(tk); await c2.ready; await c2.wait('init');
  assert.equal(await c1.closedP(), 4002);
  c2.ws.close();
});
t('還沒驗證就移動：不理', async () => {
  const c = open(null); await c.ready;
  c.send({ t: 'mv', x: 1, y: 1, d: 0 }); c.send({ t: 'say', s: 'hi' });
  await assert.rejects(c.wait('mv', 500)); c.ws.close();
});

// ===== 第三階段沙盒：土地、放置、權限、扣款、復原、永久保存、併發 =====
const me = async (tok) => (await (await fetch(BASE + '/api/me', { headers: { Origin: ORIGIN, Authorization: 'Bearer ' + tok } })).json()).profile;
const earn = async (tok, achv = []) => {   // 打一場（第一場有新手獎勵）賺金幣
  const r = await fetch(BASE + '/api/result', { method: 'POST', headers: { Origin: ORIGIN, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
    body: JSON.stringify({ mid: 'm' + Math.random().toString(36).slice(2, 10), mode: 'brawl', kind: 'cpu', win: true, place: 1, n: 2, c: 0, kos: 1, dur: 60, achv }) });
  return (await r.json()).profile.coins;
};
let qn = 0;
const op = async (c, o) => { await sleep(130); const q = ++qn; c.send({ t: 'op', q, ...o }); return new Promise((ok, no) => {   // 間隔 130ms：伺服器每人每秒最多 8 個動作
  const tm = setTimeout(() => no(new Error('timeout op ' + o.op)), 4000);
  const h = (e) => { const m = JSON.parse(e.data); if (m.q === q) { clearTimeout(tm); c.ws.removeEventListener('message', h); const i = c.q.indexOf(c.q.find((x) => x.q === q)); if (i >= 0) c.q.splice(i, 1); ok(m); } };
  c.ws.addEventListener('message', h); }); };
// 找一塊地形全空（沒有水、樹叢）的荒地；本機重跑時隨機換一塊，避免撞到上次測試認領的地
await import('../js/town-map.js'); await import('../js/world/items.js'); await import('../js/world/rules.js'); await import('../js/world/transit.js');
await import('../js/world/contract.js'); await import('../js/world/landmarks.js');
const WR = globalThis.Q.WR, CAND = [];
for (let ly = -5; ly <= 10; ly++) for (let lx = -7; lx <= 13; lx++) {
  if (WR.isPublicLot(lx, ly) || !WR.lotInside(lx, ly)) continue;
  let clear = true; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) if (WR.SOLID_T.has(WR.baseTile(lx * 8 + i, ly * 8 + j))) clear = false;
  if (clear) CAND.push([lx, ly]);
}
const [LX, LY] = CAND[(Math.random() * CAND.length) | 0], X = LX * 8 + 2, Y = LY * 8 + 2;
t('沙盒：認領、放置、權限、扣款、復原、永久保存', async () => {
  const ta = await reg('地主甲', 1), tb = await reg('路人乙', 2);
  assert.equal(await earn(ta), 75, '第一場 10＋勝利 15＋新手 50');
  const a = open(ta); await a.ready; const ia = await a.wait('init'); assert.equal(ia.wal.coins, 75);
  const b = open(tb); await b.ready; const ib = await b.wait('init');
  for (const [x,y] of [[10,17],[24,11]]) {
    assert.equal((await op(a,{op:'place',d:'tree',x,y})).e,'protected');
    assert.equal((await op(a,{op:'paint',k:'water',c:[[x,y]]})).e,'protected');
  }
  assert.equal((await me(ta)).coins,75,'不能先扣款再拒絕');
  await sleep(1050);
  let r = await op(b, { op: 'place', d: 'tree', x: X, y: Y }); assert.equal(r.e, 'no_right', '荒地沒認領不能放');
  r = await op(a, { op: 'claim', lx: LX, ly: LY }); assert.equal(r.t, 'ok', JSON.stringify(r)); assert.equal(r.wal.coins, 25);
  r = await op(b, { op: 'claim', lx: LX, ly: LY }); assert.equal(r.e, 'lot_taken');
  r = await op(a, { op: 'place', d: 'tpl_house', x: X, y: Y }); assert.equal(r.e, 'funds', '錢不夠');
  r = await op(a, { op: 'place', d: 'tree', x: X, y: Y }); assert.equal(r.t, 'ok'); assert.equal(r.wal.coins, 15); const tree = r.id;
  const ev = await b.wait('w'); assert.ok(ev.ev.some((e) => e.e === 'l'), 'B 收到認領'); const ev2 = await b.wait('w'); assert.equal(ev2.ev[0].o.id, tree);
  r = await op(b, { op: 'del', id: tree }); assert.equal(r.e, 'no_edit', '別人的東西不能拆');
  r = await op(b, { op: 'place', d: 'tree', x: X + 1, y: Y }); assert.equal(r.e, 'no_right');
  r = await op(a, { op: 'lot', lx: LX, ly: LY, add: ib.you, n: '甲的家', use: '住家' }); assert.equal(r.t, 'ok');
  r = await op(b, { op: 'place', d: 'tree', x: X + 1, y: Y }); assert.equal(r.e, 'funds', '被授權了，但乙沒錢');
  r = await op(a, { op: 'place', d: 'tree', x: X, y: Y }); assert.equal(r.e, 'occupied');
  r = await op(a, { op: 'paint', k: 'water', c: [[X + 3, Y], [X + 3, Y], [X + 4, Y]] }); assert.equal(r.t, 'ok'); assert.equal(r.wal.coins, 11, '鋪 2 格水、重複的格子不重算');
  r = await op(a, { op: 'paint', k: 'water', c: [[20, 24]] }); assert.equal(r.e, 'public_terrain');
  r = await op(a, { op: 'undo' }); assert.equal(r.undid, 'paint'); assert.equal(r.wal.coins, 15);
  r = await op(a, { op: 'undo' }); assert.equal(r.undid, 'lot', JSON.stringify(r));
  r = await op(b, { op: 'place', d: 'tree', x: X + 1, y: Y }); assert.equal(r.e, 'no_right', '復原授權後乙又不能蓋');
  r = await op(a, { op: 'unclaim', lx: LX, ly: LY }); assert.equal(r.e, 'lot_busy', '地上還有樹');
  r = await op(a, { op: 'set', id: tree, n: '甲的樹' }); assert.equal(r.t, 'ok');
  // 永久保存：斷線重連、要 chunk，東西還在
  a.ws.close(); await sleep(200);
  const a2 = open(ta); await a2.ready; await a2.wait('init');
  a2.send({ t: 'ch', c: [[Math.floor(X / 16), Math.floor(Y / 16)]] });
  const ch = await a2.wait('chunk'); const o = ch.o.find((x) => x.id === tree);
  assert.ok(o && o.n === '甲的樹' && o.ow === ia.you, '重連後物件、名字都在');
  assert.ok(ch.l.some(([lx, ly, l]) => lx === LX && ly === LY && l.ow === ia.you && l.n === ''), '土地還在（名稱已被復原）');
  // 公共土地：大家都能放公共設施，但只有放的人能動
  r = await op(a2, { op: 'place', d: 'bench', x: 20, y: 30 }); assert.equal(r.t, 'ok', JSON.stringify(r)); const bench = r.id;
  r = await op(b, { op: 'del', id: bench }); assert.equal(r.e, 'no_edit');
  r = await op(a2, { op: 'del', id: bench }); assert.equal(r.t, 'ok'); assert.equal(r.wal.coins, 15 - 15 + 15, '5 分鐘內拆掉全額退');
  // 併發：同一格同時送兩次，只成功一次、只扣一次錢
  const [p1, p2] = await Promise.all([op(a2, { op: 'place', d: 'tree', x: X + 2, y: Y + 2 }), op(a2, { op: 'place', d: 'tree', x: X + 2, y: Y + 2 })]);
  assert.deepEqual([p1.t, p2.e].sort(), ['occupied', 'ok'].sort());
  assert.equal((await me(ta)).coins, 5, '伺服器餘額：15 − 10');
  a2.ws.close(); b.ws.close();
});
t('沙盒：亂送資料不會壞', async () => {
  const tk = await reg('亂送', 3), c = open(tk); await c.ready; await c.wait('init');
  for (const o of [{ op: 'place', d: 'nope', x: 0, y: 0 }, { op: 'place', d: 'tree', x: 1.5, y: 0 }, { op: '$readd', o: { id: 1 } }, { op: 'paint', k: 'lava', c: [[0, 0]] },
    { op: 'paint', k: 'grass', c: Array.from({ length: 40 }, (_, i) => [i, 0]) }, { op: 'claim', lx: 2, ly: 2 }, { op: 'claim', lx: 99, ly: 0 }, { op: 'undo' }, { op: 'lot', lx: 0, ly: 0 }, { op: 'del', id: 'x' }])
    assert.equal((await op(c, o)).t, 'err', JSON.stringify(o));
  c.ws.close();
});

// ===== 第二批：採集、合成、商店、吃東西（背包在 Players，位置／距離在 Town）=====
const walk = async (c, from, to) => {   // 使用伺服器給的跑速，保留 10ms 收包抖動空間，不依賴額外的距離容忍值
  assert.ok(Number.isFinite(c.speed) && c.speed > 0);
  const stride = c.speed * WR.MOVE_INTERVAL;
  const pending = new Set(c.q);
  let [x, y] = from, corrections = 0;
  for (;;) {
    await sleep(WR.MOVE_INTERVAL * 1000 + 10);
    // 真實客戶端也會從拉回的位置繼續跑。若反覆失同步要明確失敗。
    // 只消費這段步行收到的修正，避免後面的 home 誤讀之前的 fix。
    for (const m of c.q.filter(m => m.t === 'fix' && !pending.has(m))) {
      c.q.splice(c.q.indexOf(m),1);
      assert.ok(++corrections <= 3, '步行反覆被拉回 ' + JSON.stringify({from,to,m}));
      console.info('walk correction', m.x, m.y);
      x = m.x; y = m.y;
    }
    const dx = to[0] - x, dy = to[1] - y, d = Math.hypot(dx,dy);
    if (d < 0.01) return [x,y];
    const step = Math.min(stride,d);
    x += dx / d * step; y += dy / d * step;
    c.send({ t:'mv', x:Math.round(x*100)/100, y:Math.round(y*100)/100, d:0, m:2 });
  }
};
t('採集、合成、商店、吃東西', async () => {
  const tk = await reg('採集者', 4); await earn(tk);   // 75 金幣
  const c = open(tk); await c.ready; const init = await c.wait('init'); let at = [init.me.x, init.me.y];
  const S = [24.5, 28.5], cand = [];   // 只挑建地區外的生點：別的測試認領的土地上不生怪   // 出生點附近、不用工具的採集點（莓叢、香菇）；隨機挑一個，重跑不會撞到還沒長回來的
  for (let y = -40; y < 90; y++) for (let x = -60; x < 110; x++) { const n = WR.nodeAt(x, y); if (n === 'berry' || n === 'shroom') cand.push([Math.hypot(x - S[0], y - S[1]), x, y, n]); }
  cand.sort((a, b) => a[0] - b[0]); const [, NX, NY, NK] = cand[(Math.random() * 8) | 0], give = Object.keys(globalThis.Q.ITEMS.NODES[NK].give)[0];
  assert.ok(!WR.safeAt(NX, NY), '採集點不在安全區');
  let r = await op(c, { op: 'gather', x: NX, y: NY }); assert.equal(r.e, 'far', '太遠不能採');
  r = await op(c, { op: 'gather', x: 24, y: 28 }); assert.equal(r.e, 'no_node', '小鎮裡沒有採集點');
  at = await walk(c, at, [NX + 0.5, NY + 1.5]);
  r = await op(c, { op: 'gather', x: NX, y: NY }); assert.equal(r.t, 'ok', JSON.stringify(r));
  assert.deepEqual(r.got, { [give]: 2 }); assert.equal(r.wal.bag[give], 2, '進背包');
  r = await op(c, { op: 'gather', x: NX, y: NY }); assert.equal(r.e, 'no_node', '採過要等長回來');
  c.send({ t: 'ch', c: [WR.chunkOf(NX, NY)] }); const ch = await c.wait('chunk');
  const g = ch.g.find(([x, y]) => x === NX && y === NY); assert.ok(g && g[2] > 100e3, '區塊資料帶著「採過、還要多久長回來」（新進來的人也看得到）');
  r = await op(c, { op: 'craft', r: 'rope' }); assert.equal(r.e, 'funds', '材料不夠');
  r = await op(c, { op: 'craft', r: 'nope' }); assert.equal(r.e, 'no_recipe');
  r = await op(c, { op: 'craft', r: 'buy_wood' }); assert.equal(r.e, 'shop_far', '要在商店門口才能買');
  r = await op(c, { op: 'eat', k: give }); assert.equal(r.t, 'ok'); assert.equal(r.heal, 2); assert.equal(r.wal.bag[give], 1);
  r = await op(c, { op: 'eat', k: 'wood' }); assert.equal(r.e, 'not_food');
  const door = globalThis.Q.TOWN_MAP.buildings.find((b) => b.act === 'shop').door;
  at = await walk(c, at, [door[0] + 0.5, door[1] + 1]);
  for (const id of ['buy_wood', 'buy_wood', 'buy_stone', 'buy_stone', 'buy_rope']) { r = await op(c, { op: 'craft', r: id }); assert.equal(r.t, 'ok', id + JSON.stringify(r)); }
  assert.equal(r.wal.coins, 75 - 6 * 4 - 8); assert.equal(r.wal.mats.wood, 2); assert.equal(r.wal.bag.rope, 1);
  r = await op(c, { op: 'craft', r: 'axe' }); assert.equal(r.t, 'ok', JSON.stringify(r)); assert.equal(r.wal.bag.axe, 1); assert.equal(r.wal.mats.wood, 0); assert.ok(!r.wal.bag.rope, '用完的道具從背包消失');
  r = await op(c, { op: 'craft', r: 'axe' }); assert.equal(r.e, 'have_one', '工具只能有一把');
  r = await op(c, { op: 'craft', r: 'sell_goo' }); assert.equal(r.e, 'funds', '沒有黏液不能賣');
  const p = await me(tk); assert.equal(p.bag.axe, 1); assert.equal(p.coins, 75 - 32, '/api/me 看到的一樣');
  // 建造的材料路線：長椅 alt＝木板 2（不扣金幣）；拆掉照付的退（木板）
  for (const id of ['buy_wood', 'buy_wood', 'plank']) { r = await op(c, { op: 'craft', r: id }); assert.equal(r.t, 'ok', id); }
  assert.equal(r.wal.bag.plank, 2); const coins0 = r.wal.coins;
  let placed = null;
  for (let i = 0; i < 40 && !placed; i++) { const x = 8 + (i % 10) * 3, y = 20 + Math.floor(i / 10) * 2; r = await op(c, { op: 'place', d: 'bench', x, y, alt: 1 }); if (r.t === 'ok') placed = r; }
  assert.ok(placed, '小鎮公共地放得下長椅'); assert.equal(placed.wal.coins, coins0, '材料路線不扣金幣'); assert.ok(!placed.wal.bag.plank, '扣掉木板 2');
  r = await op(c, { op: 'del', id: placed.id }); assert.equal(r.t, 'ok'); assert.equal(r.wal.bag.plank, 2, '5 分鐘內拆掉全額退木板');
  c.ws.close();
});
// ===== 第三批：怪物（戰鬥客戶端模擬，伺服器確認打倒、發掉落、重生計時）、回小鎮、賣掉落物 =====
t('打怪掉落、回小鎮、賣掉', async () => {
  const tk = await reg('打怪的', 6), c = open(tk); await c.ready; const init = await c.wait('init'); let at = [init.me.x, init.me.y];
  const S = [24.5, 28.5], cand = [];   // 只挑建地區外的生點：別的測試認領的土地上不生怪
  for (let y = WR.WORLD.y0; y < WR.WORLD.y1; y++) for (let x = WR.WORLD.x0; x < WR.WORLD.x1; x++) if (WR.mobAt(x, y) === 'slime' && !WR.lotInside(...WR.lotOf(x, y))) cand.push([Math.hypot(x - S[0], y - S[1]), x, y]);
  cand.sort((a, b) => a[0] - b[0]); const [, MX, MY] = cand[(Math.random() * 4) | 0], [, FX, FY] = cand[cand.length - 1];
  assert.ok(!WR.safeAt(MX, MY), '怪物不在安全區');
  let r = await op(c, { op: 'kill', x: MX, y: MY }); assert.equal(r.e, 'far', '離太遠不算');
  r = await op(c, { op: 'kill', x: 24, y: 28 }); assert.equal(r.e, 'no_mob', '小鎮裡沒有怪');
  at = await walk(c, at, [MX + 0.5, MY + 1.5]);
  r = await op(c, { op: 'kill', x: MX, y: MY }); assert.equal(r.t, 'ok', JSON.stringify(r)); assert.deepEqual(r.got, { goo: 1 }); assert.equal(r.wal.bag.goo, 1);
  r = await op(c, { op: 'kill', x: MX, y: MY }); assert.equal(r.e, 'no_mob', '打倒了要等重生');
  r = await op(c, { op: 'kill', x: FX, y: FY }); assert.equal(r.e, 'far');
  c.send({ t: 'home' }); const fx = await c.wait('fix'); assert.deepEqual([fx.x, fx.y], S, '回到出生點'); at = [fx.x, fx.y];
  const door = globalThis.Q.TOWN_MAP.buildings.find((b) => b.act === 'shop').door;
  at = await walk(c, at, [door[0] + 0.5, door[1] + 1]);
  r = await op(c, { op: 'craft', r: 'sell_goo' }); assert.equal(r.t, 'ok', JSON.stringify(r)); assert.equal(r.wal.coins, 2, '賣黏液 +2 金幣'); assert.ok(!r.wal.bag.goo);
  c.ws.close();
});
// 僅供獨立的本機測試世界使用，實際送出移動、採集、合成、買賣與建造。約需一分鐘。
t('腳踏車：未持有不能騎、商店限購與扣款、同步、超速修正及重連', async () => {
  const token = await reg('騎車去鹿港', 2);
  const coins = await earn(token);
  const a = open(token), b = open(await reg('路旁觀眾', 1));
  let late, again;
  try {
    await Promise.all([a.ready,b.ready]);
    const init = await a.wait('init'), observer = await b.wait('init');
    assert.ok(init.vehicles.includes('bike'));
    const mv = (x,y,ride = 'bike') => ({t:'mv',x,y,ride,m:2,d:2});
    await sleep(100);
    b.send(mv(observer.me.x+1,observer.me.y));
    assert.equal((await b.wait('fix')).ride, '');
    assert.equal((await op(a,{op:'craft',r:'buy_bike'})).e, 'shop_far');
    assert.equal((await op(a,{op:'craft',r:'bike'})).e, 'funds');
    const [x,y] = Q.TOWN_MAP.buildings.find(t=>t.act==='shop').door.map(n=>n+.5);
    await walk(a,[init.me.x,init.me.y],[x,y]);
    const arrived = b.q.filter(m=>m.t==='mv' && m.id===init.you).at(-1);
    assert.deepEqual([arrived?.x,arrived?.y],[x,y],'買車前確認伺服器已接受抵達商店');
    const result = await Promise.all([op(a,{op:'craft',r:'buy_bike'}),op(a,{op:'craft',r:'buy_bike'})]);
    assert.ok(result.some(r=>r.e==='have_one'));
    const got = result.find(r=>r.wal);
    assert.equal(got.wal.bag.bike,1);
    assert.equal((await me(token)).coins, coins-Q.ITEMS.RECIPE.buy_bike.in.coins);
    assert.equal((await op(a,{op:'craft',r:'bike'})).e, 'have_one');
    b.q.length=0;
    a.send(mv(x+1,y));
    const view = await b.moveOf(init.you);
    assert.equal(view.ride,'bike'); assert.equal(view.x,x+1);
    late=open(await reg('後來加入', 3)); await late.ready;
    assert.equal((await late.wait('init')).others.find(p=>p.id===init.you).ride,'bike');
    await sleep(100);
    a.send(mv(x+75,y));
    assert.equal((await a.wait('fix')).x,x+1);
    await b.moveOf(init.you);
    await sleep(110);
    a.send(mv(x+1,y,''));
    assert.equal((await b.moveOf(init.you)).ride,'');
    a.ws.close(); await sleep(220);
    again=open(token); await again.ready;
    const restored=await again.wait('init');
    assert.equal(restored.me.ride,''); assert.equal(restored.wal.bag.bike,1);
    await sleep(100);
    again.send(mv(restored.me.x,restored.me.y));
    assert.equal((await b.moveOf(init.you)).ride,'bike');
    again.send({t:'home'});
    assert.equal((await again.wait('fix')).ride,'');
    assert.equal((await b.moveOf(init.you)).ride,'');
  } finally { for (const c of [a,b,late,again]) c?.ws.close(); }
});

t('汽車與機車：三載具所有權、切換、交易上限與舊客戶端步行', async () => {
  const token = await reg('雙車測試', 3);
  const balance = await earn(token, ['story_ch1','story_kart','story_pop','story_clear','story_kai_unlock']);
  const rider = open(token), viewer = open(await reg('旁觀車輛', 1));
  let again;
  try {
    await Promise.all([rider.ready,viewer.ready]);
    const init = await rider.wait('init');
    await viewer.wait('init');
    assert.deepEqual(init.vehicles,Q.ITEMS.VEHICLES);
    const buy = () => op(rider,{op:'craft',r:'buy_scooter'});
    assert.equal((await buy()).e,'shop_far');
    const [x,y] = Q.TOWN_MAP.buildings.find(t=>t.act==='shop').door.map(n=>n+.5);
    await walk(rider,[init.me.x,init.me.y],[x,y]);
    const results = await Promise.all([buy(),buy()]);
    assert.equal(results.filter(r=>r.e==='have_one').length,1);
    const one = results.find(r=>r.wal);
    assert.deepEqual(one.wal.bag,{scooter:1});
    assert.equal(one.wal.coins,balance-Q.ITEMS.RECIPE.buy_scooter.in.coins);
    assert.equal((await op(rider,{op:'craft',r:'scooter'})).e,'have_one');
    const mv = ride => ({t:'mv',x,y,d:2,m:0,ride});
    viewer.q.length=0;
    for (const kind of ['bike','car','unknown','constructor',['scooter']]) {
      await sleep(90);
      rider.send(mv(kind));
      assert.equal((await rider.wait('fix')).ride,'');
      assert.equal((await viewer.moveOf(init.you)).ride,'');
    }
    await sleep(100);
    rider.send(mv('scooter'));
    assert.equal((await viewer.moveOf(init.you)).ride,'scooter');
    await sleep(110);
    rider.send({...mv('scooter'),x:x+80});
    assert.equal((await rider.wait('fix')).x,x);
    assert.equal((await viewer.moveOf(init.you)).x,x);
    const both = await op(rider,{op:'craft',r:'buy_bike'});
    assert.deepEqual(both.wal.bag,{scooter:1,bike:1});
    const car = () => op(rider,{op:'craft',r:'buy_car'});
    const bought = await car();
    assert.deepEqual(bought.wal.bag,{scooter:1,bike:1,car:1});
    assert.equal(bought.wal.coins,both.wal.coins-Q.ITEMS.RECIPE.buy_car.in.coins);
    assert.equal((await car()).e,'have_one');
    assert.equal((await op(rider,{op:'craft',r:'car'})).e,'have_one');
    rider.send({...mv('car'),x:x+80});
    assert.equal((await rider.wait('fix')).x,x);
    assert.equal((await viewer.moveOf(init.you)).x,x);
    for (const kind of ['bike','car','scooter','car',undefined]) {
      await sleep(90); rider.send(mv(kind));
      assert.equal((await viewer.moveOf(init.you)).ride,kind || '');
    }
    rider.ws.close(); await sleep(240);
    again = open(token); await again.ready;
    const after = await again.wait('init');
    assert.deepEqual(after.wal,bought.wal);
    assert.equal(after.me.ride,'');
  } finally { for (const c of [rider,viewer,again]) c?.ws.close(); }
});

if (process.env.TOWN_JOURNEY === '1') t('不打競技也能由零開始，採集、做工具、賣鐵、認地、種樹、重連', async () => {
  assert.ok(['127.0.0.1','localhost'].includes(new URL(BASE).hostname));
  const tok = await reg('鎮上散步', 1), c = open(tok);
  await c.ready;
  const init = await c.wait('init');
  assert.equal(init.wal.coins, 0);
  const world = WR.store({}), used = new Set();
  let x = Math.floor(init.me.x), y = Math.floor(init.me.y);
  async function go(find) {
    const q = [{x,y}], visited = new Set([[x,y].join(',')]);
    for (const point of q) {
      const target = find(point.x,point.y);
      if (target) {
        const route = [];
        for (let p = point; p.prev; p = p.prev) route.push(p);
        for (const p of route.reverse()) {
          await sleep(165);
          c.send({t:'mv',x:p.x+.5,y:p.y+.5,d:0,m:2});
        }
        x = point.x; y = point.y;
        return target;
      }
      for (const [a,b] of [[point.x+1,point.y],[point.x-1,point.y],[point.x,point.y-1],[point.x,point.y+1]]) {
        const id = a+','+b;
        if (!visited.has(id) && !world.solid(a,b)) {
          visited.add(id); q.push({x:a,y:b,prev:point});
        }
      }
    }
    assert.fail('走不到下一個目標');
  }
  const perform = async o => {
    const reply = await op(c,o);
    assert.equal(reply.t,'ok',JSON.stringify([o,reply.e]));
    return reply;
  };
  async function gather(need, h) {
    while (Object.values(need).some(n => n > 0)) {
      const [a,b,k] = await go((u,v) => {
        for (const [i,j] of [[u+1,v],[u-1,v],[u,v+1],[u,v-1]]) {
          const type = WR.nodeAt(i,j);
          if (need[type] > 0 && !used.has(i+','+j)) return [i,j,type];
        }
      });
      used.add(a+','+b);
      await sleep(globalThis.Q.ITEMS.NODES[k].t * (h ? 450 : 1000));
      const reply = await op(c, {op:'gather',x:a,y:b,h});
      if (reply.e === 'no_node') continue; // 前一輪尚未重生
      assert.equal(reply.t,'ok',JSON.stringify([a,b,k,reply.e]));
      need[k]--;
    }
  }
  try {
    await gather({tree:20,rock:2,grass:15});
    await perform({op:'craft',r:'rope'});
    await perform({op:'craft',r:'pick'});
    await gather({ore:20},'pick');
    for (let i=0;i<29;i++) await perform({op:'craft',r:'iron'});
    for (const r of ['plank','rope','rope']) await perform({op:'craft',r});
    const made = await perform({op:'craft',r:'bike'});
    assert.equal(made.wal.coins,0);
    assert.equal(made.wal.bag.bike,1);
    assert.equal(made.wal.bag.iron,26);
    assert.ok(!made.wal.bag.plank && !made.wal.bag.rope);
    assert.equal((await op(c,{op:'craft',r:'bike'})).e,'have_one');
    for (const r of ['plank','rope','rope','rope']) await perform({op:'craft',r});
    const garage = await perform({op:'craft',r:'scooter'});
    assert.equal(garage.wal.coins,0);
    assert.equal(garage.wal.bag.scooter,1);
    assert.equal(garage.wal.bag.bike,1);
    assert.equal(garage.wal.bag.iron,20);
    assert.ok(!garage.wal.bag.plank && !garage.wal.bag.rope);
    assert.equal((await op(c,{op:'craft',r:'scooter'})).e,'have_one');
    for (const r of ['plank','plank','rope','rope','rope','rope']) await perform({op:'craft',r});
    const fleet = await perform({op:'craft',r:'car'});
    assert.equal(fleet.wal.coins,0);
    assert.deepEqual(Q.ITEMS.ownedVehicles(fleet.wal.bag),Q.ITEMS.VEHICLES);
    assert.equal(fleet.wal.bag.iron,8);
    assert.ok(!fleet.wal.bag.plank && !fleet.wal.bag.rope);
    assert.equal((await op(c,{op:'craft',r:'car'})).e,'have_one');
    c.send({t:'home'});
    const fix = await c.wait('fix'); x=Math.floor(fix.x); y=Math.floor(fix.y);
    const door = globalThis.Q.TOWN_MAP.buildings.find(b=>b.act==='shop').door;
    await go((u,v)=>u===door[0] && v===door[1]);
    for(let i=0;i<8;i++) await perform({op:'craft',r:'sell_iron'});
    let lot;
    for (const [lx,ly] of CAND) {
      const result=await op(c,{op:'claim',lx,ly});
      if(result.e==='lot_taken') continue;
      assert.equal(result.t,'ok',JSON.stringify(result.e));
      lot=[lx,ly]; break;
    }
    assert.ok(lot);
    const px=lot[0]*WR.LOT+2, py=lot[1]*WR.LOT+2;
    const tree=await perform({op:'place',d:'tree',x:px,y:py});
    c.ws.close(); await sleep(300);
    const again=open(tok); await again.ready;
    try {
      const after=await again.wait('init');
      assert.equal(after.wal.coins,tree.wal.coins);
      assert.equal(after.wal.bag.bike,1);
      assert.equal(after.wal.bag.scooter,1);
      assert.equal(after.wal.bag.car,1);
      again.send({t:'ch',c:[WR.chunkOf(px,py)]});
      const chunk=await again.wait('chunk');
      assert.ok(chunk.o.some(o=>o.id===tree.id && o.ow===init.you));
      assert.ok(chunk.l.some(([a,b,l])=>a===lot[0] && b===lot[1] && l.ow===init.you));
    } finally { again.ws.close(); }
  } finally { c.ws.close(); }
});
// 等實際進站，不追一台在步行途中早已離開原處的車。
async function atPlatform(stop, kind, remaining = 2) {
  const tr = Q.TRANSIT;
  const until = Date.now() + 90000;
  while (Date.now() < until) {
    const next = tr.nextAtStop(stop, Date.now(), kind).find(v => v.atPlatform && v.dwellLeft >= remaining);
    if (next) return tr.vehicleById(next.vid);
    await sleep(180);
  }
  assert.fail('等不到進站班次 ' + stop);
}
const riding = v => ({ t:'mv', x:+v.x.toFixed(2), y:+v.y.toFixed(2), d:v.d, m:v.moving ? 2 : 0, ride:v.kind });
const off = ([x,y]) => ({ t:'mv', x:x+.5, y:y+.5, d:0, m:0, ride:'' });
const position = p => [p.x,p.y,p.ride];

t('大眾運輸：公車上車、跟車、下車和舊版步行，旁觀與本人一致', async () => {
  const rider = open(await reg('搭車旅人', 2)), viewer = open(await reg('月台觀眾', 4));
  try {
    await Promise.all([rider.ready,viewer.ready]);
    const ri = await rider.wait('init'); await viewer.wait('init');
    assert.equal(ri.wal.coins,0);
    const seen = () => viewer.moveOf(ri.you);
    await sleep(110);
    for (let n=0;n<8;n++) rider.send({t:'mv',x:-160,y:150,d:0,m:2,ride:'train'});
    assert.deepEqual(position(await rider.wait('fix')),[24.5,28.5,'']);
    assert.deepEqual(position(await seen()),[24.5,28.5,'']);
    await sleep(150);
    assert.ok(!rider.q.some(m=>m.t==='fix'),'短時間連發的錯站上車請求應被限流');
    assert.ok(!viewer.q.some(m=>m.t==='mv' && m.id===ri.you),'不得重複廣播');
    await walk(rider,[ri.me.x,ri.me.y],[10.5,17.5]);
    viewer.q.length = 0;
    const bus = await atPlatform('bus','bus');
    rider.send(riding(bus));
    assert.deepEqual(position(await seen()),[10.5,17.5,'bus']);
    await sleep(bus.dwellLeft*1000+1600);
    const next = Q.TRANSIT.vehicleById(bus.id);
    assert.ok(next.moving);
    for (const offset of [-1200, 1000, 0]) {
      const sample = Q.TRANSIT.vehicleById(bus.id, Date.now() + offset);
      assert.equal(sample.speed, Q.TRANSIT.SPEED.bus);
      rider.send(riding(sample));
      assert.deepEqual(position(await seen()),position(riding(sample)), '同班公車時差 '+offset+'ms');
      if (offset) await sleep(110);
    }
    rider.send(off(Q.TRANSIT.alightPoint(next))); // 緊接上一包，不可吞掉
    assert.deepEqual(position(await seen()),[10.5,17.5,'']);
    await sleep(110);
    rider.send({t:'mv',x:10.5,y:17.8,d:0,m:1});
    assert.deepEqual(position(await seen()),[10.5,17.8,'']);
    assert.ok(!rider.q.some(m=>m.t==='fix'));
  } finally { rider.ws.close(); viewer.ws.close(); }
});

t('台鐵：拒絕錯站、錯誤下車、跳班，重連回安全出口', async () => {
  const tok=await reg('鐵道旅人',3), rider=open(tok), viewer=open(await reg('同站夥伴',1));
  let again;
  try {
    await Promise.all([rider.ready,viewer.ready]);
    const ri=await rider.wait('init'); await viewer.wait('init');
    const seen=()=>viewer.moveOf(ri.you);
    await walk(rider,[ri.me.x,ri.me.y],[7.5,9.5]);
    viewer.q.length=0;
    const far=()=>Q.TRANSIT.vehiclesAt().find(v=>v.kind==='train' && v.y>60);
    const corrected=async () => {
      assert.deepEqual(position(await rider.wait('fix')),[7.5,9.5,'']);
      assert.deepEqual(position(await seen()),[7.5,9.5,'']);
    };
    rider.send(riding(far())); await corrected();
    const train=await atPlatform('tra','train',4);
    const board=async () => {
      await sleep(80);
      rider.send(riding(train));
      assert.deepEqual(position(await seen()),position(riding(train)));
    };
    await board();
    rider.send(off([96,212])); await corrected();
    await board(); await sleep(100);
    rider.send(riding(far())); await corrected();
    await board();
    rider.ws.close(); await viewer.wait('bye',3000,m=>m.id===ri.you);
    again=open(tok); await again.ready;
    assert.deepEqual(position((await again.wait('init')).me),[7.5,9.5,'']);
    assert.deepEqual(position((await viewer.wait('join',3000,m=>m.p.id===ri.you)).p),[7.5,9.5,'']);
  } finally { rider.ws.close(); viewer.ws.close(); again?.ws.close(); }
});
t('研究工作室：兩人同步、權限、實例、帳本與重送', async () => {
  assert.ok([403,404].includes((await fetch(BASE + '/internal/research', {
    method:'POST', headers:{Origin:ORIGIN}, body:'{}'
  })).status), '禁止外部直接呼叫');
  const ta = await reg('實驗甲', 0), tb = await reg('實驗乙', 2);
  await earn(ta, ['story_ch1','story_kart','story_pop','story_clear','story_kai_unlock']);
  const a = open(ta), b = open(tb);
  const research = (c, request) => op(c, {op:'research', request});
  let again;
  try {
    const [pa, pb] = await Promise.all([a.wait('init'), b.wait('init')]);
    const initial = await research(a,{action:'sync'});
    assert.equal(initial.t,'ok',JSON.stringify(initial));
    const before = initial.wal;
    assert.deepEqual(before, pa.wal);
    const spec = {name:'探路' + Date.now().toString(36), intent:'both', budget:3};
    for (const extra of [{actor:pb.you},{cost:{}},{components:[]},{budget:-2},{name:'<b>工具</b>'}]) {
      assert.equal((await research(a,{action:'design',...spec,...extra})).t,'err');
    }
    const draft = (await research(a,{action:'design',...spec})).draft;
    assert.equal(draft.components.length,2);
    const registered = await research(a,{action:'register',...spec,rid:crypto.randomUUID()});
    const d = registered.research.catalog.find(x=>x.name===spec.name);
    assert.deepEqual(d.cost,draft.cost);
    assert.equal(d.creator,pa.you);
    const shared = await b.wait('research',3000,m=>m.catalog.some(x=>x.id===d.id));
    assert.deepEqual(Object.keys(shared).sort(),['before','catalog','events','offer','revision','t']);
    assert.equal(shared.revision,registered.research.revision);
    assert.equal(shared.before,registered.research.before);
    assert.deepEqual(shared.catalog,registered.research.catalog.slice(0,registered.research.publicCount));
    const change = await research(b,{action:'page',since:initial.research.revision});
    assert.equal(change.research.page,'delta');
    assert.ok(change.research.catalog.some(x=>x.id===d.id));
    assert.deepEqual(change.research.instances,[]);
    const make = {action:'craft',id:d.id,rid:crypto.randomUUID()};
    assert.equal((await research(b,make)).e,'funds');
    const first = await research(a,make);
    assert.equal(first.t,'ok',JSON.stringify(first));
    const item = first.research.instances.find(x=>x.defId===d.id);
    assert.ok(item && first.research.catalog.find(x=>x.id===d.id).firstAt);
    for (const key of ['wood','stone']) assert.equal(first.wal.mats[key],before.mats[key]-d.cost[key]);
    assert.equal(first.wal.coins,before.coins);
    const replay = await research(a,make);
    assert.equal(replay.replay,true);
    assert.deepEqual(replay.wal,first.wal);
    assert.equal(replay.research.instances.length,1);
    assert.equal((await research(a,{...make,action:'use',id:item.iid})).e,'rid_conflict');
    const use = {action:'use',id:item.iid,rid:crypto.randomUUID()};
    assert.equal((await research(b,use)).t,'err');
    assert.equal((await op(a,{op:'craft',id:d.id})).t,'err');
    a.ws.close(); await a.closedP();
    again = open(ta); await again.wait('init');
    const after = await research(again,{action:'sync'});
    assert.deepEqual(after.research.instances,[item]);
    const result = await research(again,use);
    assert.deepEqual(result.research.instances,[]);
    for (const c of d.components) assert.equal(result.research.active[c.kind],result.research.now+c.seconds*1000);
    assert.deepEqual((await research(again,use)).research.active,result.research.active);
    assert.equal((await research(again,{...use,rid:crypto.randomUUID()})).t,'err');
    assert.deepEqual((await me(ta)).mats,first.wal.mats);
    if (result.research.offer) {
      const trade = {action:'barter',id:result.research.offer.iid,rid:crypto.randomUUID()};
      const swapped = await research(again,trade);
      assert.equal(swapped.research.instances[0].iid,trade.id);
      assert.equal(swapped.research.offer,null);
      assert.equal((await research(again,{...trade,rid:crypto.randomUUID()})).t,'err');
    }
  } finally { a.ws.close(); b.ws.close(); again?.ws.close(); }
});
t('八人同時同步與設計，公開新增不帶私有實例', async () => {
  const clients = [];
  try {
    const tokens = await Promise.all(Array.from({length:8}, (_,i)=>reg('巡遊'+i,i)));
    for (const token of tokens) clients.push(open(token));
    const joined=await Promise.all(clients.map(c=>c.wait('init')));
    assert.equal(new Set(joined.map(m=>m.you)).size,8);
    const times=[];
    const call=async(c,request)=>{
      const start=performance.now();
      const msg=await op(c,{op:'research',request});
      assert.equal(msg.t,'ok',msg.e);
      times.push(performance.now()-start);
      return msg;
    };
    const states=await Promise.all(clients.map(c=>call(c,{action:'sync'})));
    const spec={name:'巡林'+Date.now().toString(36),budget:4,intent:'timber'};
    const designs=await Promise.all(clients.map(c=>call(c,{action:'design',...spec})));
    for (const d of designs) assert.deepEqual(d.draft,designs[0].draft);
    const posted=await call(clients[0],{action:'register',...spec,wood:designs[0].draft.cost.wood,rid:crypto.randomUUID()});
    const peers=await Promise.all(clients.slice(1).map(c=>c.wait('research',3000,m=>m.revision===posted.research.revision)));
    for (const m of peers) {
      assert.ok(m.catalog.some(d=>d.name===spec.name));
      assert.deepEqual(Object.keys(m).sort(),['before','catalog','events','offer','revision','t']);
    }
    times.sort((a,b)=>a-b);
    console.log(JSON.stringify({connections:clients.length,commands:times.length,fanout:peers.length,
      maxSyncBytes:Math.max(...states.map(m=>Buffer.byteLength(JSON.stringify(m)))),
      p50Ms:Math.round(times[Math.floor(times.length/2)]),maxMs:Math.round(times.at(-1)),includesTestDelayMs:130}));
  } finally { for (const c of clients) c.ws.close(); }
});
let fail = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok  ', name); } catch (e) { fail++; console.log('FAIL', name, e.stack); }
}
console.log(fail ? `${fail} failed` : `all ${tests.length} passed`);
process.exit(fail ? 1 : 0);
