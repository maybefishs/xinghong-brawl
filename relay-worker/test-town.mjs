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
  b.send({ t: 'mv', x: 24.5, y: 27.9, d: 3, m: 1 });
  const mv = await a.wait('mv'); assert.deepEqual([mv.id, mv.x, mv.y, mv.d, mv.m], [ib.you, 24.5, 27.9, 3, 1]);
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

let fail = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok  ', name); } catch (e) { fail++; console.log('FAIL', name, e.message); }
}
console.log(fail ? `${fail} failed` : `all ${tests.length} passed`);
process.exit(fail ? 1 : 0);
