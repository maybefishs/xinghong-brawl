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
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const i = waiters.findIndex((w) => w.t === m.t); if (i >= 0) waiters.splice(i, 1)[0].ok(m); else q.push(m); };
  ws.onclose = (e) => { c.closed = e.code; for (const w of waiters.splice(0)) w.no(new Error('closed ' + e.code)); };
  c.ready = new Promise((ok, no) => { ws.onopen = () => { if (tok) ws.send(JSON.stringify({ t: 'auth', tok })); ok(); }; ws.onerror = no; });
  c.wait = (t, ms = 3000) => { const i = q.findIndex((m) => m.t === t); if (i >= 0) return Promise.resolve(q.splice(i, 1)[0]);
    return new Promise((ok, no) => { const w = { t, ok, no }; waiters.push(w); setTimeout(() => { const k = waiters.indexOf(w); if (k >= 0) { waiters.splice(k, 1); no(new Error('timeout waiting ' + t)); } }, ms); }); };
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
  const mv = await a.wait('mv'); assert.deepEqual([mv.id, mv.x, mv.y, mv.d, mv.m], [ib.you, 24.5, 27.9, 3, 2]);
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
const earn = async (tok) => {   // 打一場（第一場有新手獎勵）賺金幣
  const r = await fetch(BASE + '/api/result', { method: 'POST', headers: { Origin: ORIGIN, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
    body: JSON.stringify({ mid: 'm' + Math.random().toString(36).slice(2, 10), mode: 'brawl', kind: 'cpu', win: true, place: 1, n: 2, c: 0, kos: 1, dur: 60 }) });
  return (await r.json()).profile.coins;
};
let qn = 0;
const op = async (c, o) => { await sleep(130); const q = ++qn; c.send({ t: 'op', q, ...o }); return new Promise((ok, no) => {   // 間隔 130ms：伺服器每人每秒最多 8 個動作
  const tm = setTimeout(() => no(new Error('timeout op ' + o.op)), 4000);
  const h = (e) => { const m = JSON.parse(e.data); if (m.q === q) { clearTimeout(tm); c.ws.removeEventListener('message', h); const i = c.q.indexOf(c.q.find((x) => x.q === q)); if (i >= 0) c.q.splice(i, 1); ok(m); } };
  c.ws.addEventListener('message', h); }); };
// 找一塊地形全空（沒有水、樹叢）的荒地；本機重跑時隨機換一塊，避免撞到上次測試認領的地
await import('../js/town-map.js'); await import('../js/world/rules.js');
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

let fail = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok  ', name); } catch (e) { fail++; console.log('FAIL', name, e.message); }
}
console.log(fail ? `${fail} failed` : `all ${tests.length} passed`);
process.exit(fail ? 1 : 0);
