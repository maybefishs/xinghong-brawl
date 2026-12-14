// Run with node --test test/research.test.js (Node 24).
// Use actual SQLite transactions and the Players entry point, without a production binding.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { registerHooks } = require('node:module');
const { mkdtempSync, rmSync, copyFileSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
let Town, Players, edge, Research;
before(async () => {
  // Node 需要 JSON 匯入屬性。實際載入 Worker、Town、Life、地標與正式素材表。
  const hooks = registerHooks({
    resolve(spec, context, next) {
      const module = next(spec, context);
      return spec.endsWith('/assets.json') ? { ...module, importAttributes: { type:'json' } } : module;
    }
  });
  try {
    ({ Town, Players, default: edge } = await import('../relay-worker/worker.js'));
    ({ Research } = await import('../relay-worker/research.js'));
  } finally { hooks.deregister(); }
});

const A = 'ABCDEFGH', B = 'JKLMNPQR', E = 'STUVWXYZ';
const now = Date.UTC(2026, 11, 14, 1);
const register = (name = '鹿港尋寶盒', intent = 'both', budget = 3) =>
  ({ action: 'register', rid: crypto.randomUUID(), name, intent, budget });
const act = (action, id) => ({ action, id, rid: crypto.randomUUID() });
const sync = { action: 'sync' };
const fails = (f, code) => assert.throws(f, e => e.code === code, code);
function world(t, path = ':memory:') {
  const db = new DatabaseSync(path);
  t.after(() => { if (db.isOpen) db.close(); });
  const storage = {
    sql: { exec(sql, ...args) {
      if (!args.length && sql.includes(';')) { db.exec(sql); return; }
      const rows = db.prepare(sql).all(...args);
      return { toArray: () => rows.map(x => ({ ...x })) };
    } },
    transactionSync(run) {
      db.exec('BEGIN');
      try { const result = run(); db.exec('COMMIT'); return result; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  };
  const p = new Players({ storage });
  for (const key of [A, B, E]) {
    const n = key === E ? 0 : 50;
    p.sql.exec("INSERT OR IGNORE INTO players(id,nick,key_hash,created,wood,stone,coins,brick,bag) VALUES(?,?,?,0,?,?,12,3,?)",
      key, key, 'test', n, n, '{"bike":1}');
  }
  const lab = new Research(p, globalThis.Q.LIFE.schedule);
  const run = (actor, request, clock = now) => lab.run({ actor, request }, clock);
  return { db, p, lab, run };
}

test('internal only, strict shape and no authority in request fields', async t => {
  const { p, run } = world(t);
  const url = 'https://local/internal/research';
  const post = body => new Request(url, { method: 'POST', body: JSON.stringify(body) });
  assert.equal((await edge.fetch(post({ actor: A, request: sync }), {})).status, 404);
  const reply = await p.fetch(post({ actor: A, request: sync }));
  assert.ok((await reply.json()).state.offer);
  for (const request of [null, [], 42, { action: 'admin' }, { action: 'sync', actor: B },
    { ...register(), cost: { wood: -5 } }, { ...register(), components: [] }, { ...register(), rid: [] },
    register('script()'), register('abc', 'both', 2), register('abc', 'trade'), register('abc', 'survey', 2.5),
    register('abc', 'visit', 7), { ...register(), icons: ['http://invalid'] }, { ...register(), enabled: true },
    act('use', '../bag'), JSON.parse('{"action":"sync","__proto__":{}}')]) {
    const res = await p.fetch(post({ actor: A, request }));
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'bad');
  }
  fails(() => run('npc:mi', sync), 'bad');
  fails(() => run('missing', sync), 'no_player');
  assert.equal(p.one('SELECT COUNT(*) n FROM lab_receipts').n, 0);
});

test('plans have finite positive prices and existing art, no trade or reclaim route', t => {
  const { run, p } = world(t);
  for (const intent of Q.WORLD_V1.intents) {
    for (let budget = intent === 'both' ? 3 : 2; budget <= Q.WORLD_V1.maxBudget; budget++) {
      const { draft, state } = run(A, { action: 'design', name: '八卦山', intent, budget });
      assert.equal(state.catalog.length, 0);
      assert.equal(draft.cost.wood + draft.cost.stone, budget);
      assert.ok(Object.entries(draft.cost).every(([k, v]) => Q.WORLD_V1.materials.includes(k) && v > 0));
      assert.ok(draft.icons.every(k => Number.isInteger(Q.ITEMS.ITEMS[k].ic)));
      assert.equal(draft.components.length, intent === 'both' ? 2 : 1);
      assert.ok(draft.components.every(c => c.seconds <= Q.WORLD_V1.maxSeconds && c.seconds > 0));
    }
  }
  const d = run(A, register()).state.catalog[0];
  fails(() => p.pay({ pay: [[A, { [d.id]: 1 }]], why: 'sell' }), 'bad');
  fails(() => run(A, register('同效洗版')), 'duplicate');
  fails(() => run(B, register(d.name)), 'duplicate');
  assert.equal(p.one('SELECT COUNT(*) n FROM ledger').n, 0);
});

test('private inventory, public definition, replay, expiration, enable and exact rollback', t => {
  const { run, p, lab, db } = world(t);
  const req = register();
  const d = run(A, req).state.catalog[0];
  assert.equal(d.firstAt, null);
  assert.equal(run(B, sync).state.catalog.find(x => x.id === d.id).creator, A);
  const craft = act('craft', d.id);
  fails(() => run(E, craft), 'funds');
  // Simulate loss of storage *after* the original Players debit.
  db.exec("CREATE TRIGGER failinsert BEFORE INSERT ON lab_units BEGIN SELECT RAISE(ABORT,'disk'); END;");
  assert.throws(() => run(A, craft), /disk/);
  db.exec('DROP TRIGGER failinsert');
  assert.equal(p.one('SELECT COUNT(*) n FROM ledger').n, 0);
  assert.equal(p.one('SELECT wood FROM players WHERE id=?', A).wood, 50);
  const made = run(A, craft);
  const iid = made.state.instances[0].iid;
  assert.deepEqual(made.wallet.mats, { wood: 50 - d.cost.wood, stone: 50 - d.cost.stone, brick: 3 });
  assert.equal(run(B, sync).state.instances.length, 0);
  assert.equal(run(A, craft).replay, true);
  assert.equal(run(A, craft).state.instances.length, 1);
  assert.equal(p.one('SELECT COUNT(*) n FROM ledger').n, 1);
  fails(() => run(A, { ...craft, action: 'use' }), 'rid_conflict');
  const use = act('use', iid);
  fails(() => run(B, use), 'no_item');
  lab.setEnabled(d.id, false);
  fails(() => run(A, use), 'disabled');
  fails(() => run(A, act('craft', d.id)), 'disabled');
  lab.setEnabled(d.id, true);
  const used = run(A, use).state;
  assert.equal(used.instances.length, 0);
  const until = Math.max(used.active.survey, used.active.visit);
  assert.ok(until > now);
  assert.equal(run(A, use, now + 1).state.active.visit, used.active.visit);
  fails(() => run(A, act('use', iid)), 'no_item');
  const second = run(B, act('craft', d.id), now + 1);
  assert.equal(second.state.catalog.find(x => x.id === d.id).firstAt, now);
  assert.deepEqual(run(A, sync, until).state.active, {});
  assert.equal(run(A, sync).wallet.coins, 12);
  assert.deepEqual(run(A, sync).wallet.bag, { bike: 1 });
});

test('a dual effect rolls back entirely when one component is already active', t => {
  const { run } = world(t);
  function make(intent) {
    const d = run(A, register('道具' + intent, intent)).state.catalog[0];
    return act('use', run(A, act('craft', d.id)).state.instances[0].iid);
  }
  const visit = make('visit'), both = make('both');
  const first = run(A, visit).state;
  fails(() => run(A, both), 'active');
  const state = run(A, sync).state;
  assert.equal(state.active.survey, undefined);
  assert.equal(state.instances.length, 1);
  assert.ok(run(A, both, first.active.visit).state.active.survey);
});

test('停用中的報價不阻塞新需求，重新啟用後不得交易未展示的庫存', t => {
  const {lab,run,p}=world(t);
  lab.schedule=()=>({need:'survey',period:'morning'});
  const first=run(A,sync).state.offer;
  lab.setEnabled(first.defId,false);
  assert.equal(run(A,sync).state.offer,null);
  lab.schedule=()=>({need:'visit',period:'afternoon'});
  const next=run(B,sync,now+60000).state.offer;
  assert.notEqual(next.iid,first.iid);
  assert.equal(p.one('SELECT wood+stone n FROM lab_resident').n,0);
  lab.setEnabled(first.defId,true);
  assert.deepEqual(run(B,sync,now+60001).state.offer,first);
  fails(()=>run(A,act('barter',next.iid)),'stale');
  assert.deepEqual(run(A,act('barter',first.iid)).state.offer,next);
  assert.equal(run(B,act('barter',next.iid)).state.offer,null);
  assert.equal(p.one('SELECT wood+stone n FROM lab_resident').n,6);
});

test('離線地圖預檢只接受一致 SQLite 副本並回報雜湊',t=>{
  const fs = require('node:fs'), {spawnSync}=require('node:child_process');
  const dir = mkdtempSync(join(tmpdir(),'world-map-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'snapshot.sqlite');
  const {db,p} = world(t,path);
  new Town(p.ctx,{});
  db.close();
  const check=()=>spawnSync(process.execPath,[join(__dirname,'../dev/team/landmark-check.cjs'),path],{encoding:'utf8'});
  const good=check();
  assert.equal(good.status,0,good.stderr);
  assert.equal(JSON.parse(good.stdout).sha256,require('node:crypto').createHash('sha256').update(fs.readFileSync(path)).digest('hex'));
  fs.writeFileSync(path+'-wal','pending');
  const bad=check();
  assert.notEqual(bad.status,0);
  assert.match(bad.stderr,/Unmerged SQLite WAL/);
});

test('resident expends finite stock, one offer, no offline catch-up, no hidden wealth', t => {
  const { run, p, lab } = world(t);
  const stock = () => p.one('SELECT wood+stone n FROM lab_resident').n;
  const offer = run(A, sync).state.offer;
  assert.equal(stock(), 3);
  assert.deepEqual(run(B, sync).state.offer, offer);
  const exchange = act('barter', offer.iid);
  fails(() => run(E, exchange), 'funds');
  const accepted = run(A, exchange);
  assert.equal(accepted.state.instances[0].iid, offer.iid);
  assert.equal(stock(), 6);
  assert.equal(run(A, exchange).replay, true);
  fails(() => run(B, exchange), 'stale');
  assert.equal(run(B, sync, now + 59999).state.offer, null);
  const day = now + 86400000 * 10;
  lab.schedule = null;
  assert.equal(run(A, sync, day).state.offer, null);
  lab.schedule = Q.LIFE.schedule;
  assert.ok(run(A, sync, day).state.offer);
  assert.equal(stock(), 3);
  assert.equal(p.one('SELECT COUNT(*) n FROM lab_history WHERE source=?', 'director').n, 2);
  assert.equal(p.one('SELECT COUNT(*) n FROM lab_defs WHERE creator=?', 'npc:mi').n, 1);
  assert.equal(run(A, sync, day).wallet.coins, 12);
  assert.equal(run(B, sync, day).wallet.mats.wood, 50);
});

test('file restart and independent restored copy preserve definitions, inventory, receipts and history', t => {
  const dir = mkdtempSync(join(tmpdir(), 'town-research-'));
  const file = join(dir, 'world.sqlite'), saved = join(dir, 'safe.sqlite');
  const env = world(t, file);
  const req = register('彰化自選工具');
  const key = env.run(A, req).state.catalog[0].id;
  const craft = act('craft', key);
  const before = env.run(A, craft);
  env.db.close();
  copyFileSync(file, saved);
  for (const path of [file, saved]) {
    const next = world(t, path);
    const replay = next.run(A, craft);
    assert.equal(replay.replay, true);
    assert.deepEqual(replay.state, before.state);
    assert.deepEqual(replay.wallet, before.wallet);
    next.db.close();
  }
  rmSync(dir, { recursive: true });
});

test('unknown version stays in storage but cannot block other users or grant an effect', t => {
  const { run, db, p } = world(t);
  const d = run(A, register()).state.catalog[0];
  const item = run(A, act('craft', d.id)).state.instances[0];
  db.prepare('UPDATE lab_defs SET data=? WHERE id=?').run(JSON.stringify({ ...d, version: 99 }), d.id);
  fails(() => run(A, act('use', item.iid)), 'disabled');
  const current = run(A, sync).state;
  assert.equal(current.catalog.some(x => x.id === d.id), false);
  assert.ok(current.offer);
  assert.equal(current.instances[0].iid, item.iid);
  db.prepare("UPDATE lab_defs SET data='null' WHERE id=?").run(d.id);
  assert.equal(run(A, sync).state.catalog.length, 1);
  assert.equal(p.one('SELECT COUNT(*) n FROM lab_defs WHERE id=?', d.id).n, 1);
});

test('capacity cannot be crowded out by one creator, and snapshots stay bounded', t => {
  const { run, p, lab } = world(t);
  const fill = (actor, n) => {
    for (let i = 0; i < n; ++i) {
      run(actor, register('路線' + actor + i, i < 5 ? 'survey' : 'visit', 2 + i % 5));
    }
  };
  fill(A, 6);
  fails(() => run(A, register('太多了', 'both')), 'full');
  for (let i = 1; i <= 10; i++) {
    const key = 'FRIEND' + i;
    p.sql.exec("INSERT INTO players(id,nick,key_hash,created) VALUES(?,?,?,0)", key, key, 'fake');
    fill(key, i < 10 ? 6 : 1);
  }
  fails(() => run(B, register('超過上限')), 'full');
  let clock = now;
  for (const need of ['survey', 'both', 'visit']) {
    lab.schedule = () => ({ need, period: 'test' });
    const { offer } = run(B, sync, clock).state;
    assert.ok(offer);
    run(B, act('barter', offer.iid), clock);
    clock += 60000;
  }
  const { state } = run(B, sync, clock);
  assert.ok(state.offer);
  assert.equal(state.catalog.length, 64);
  assert.equal(state.catalog.filter(d => d.creator === 'npc:mi').length, 3);
  assert.equal(state.events.length, 12);
  const bytes = Buffer.byteLength(JSON.stringify(state));
  assert.ok(bytes < 32768);
  const samples = [];
  for (let i = 0; i < 60; i++) {
    const start = performance.now();
    run(B, sync, clock);
    samples.push(performance.now() - start);
  }
  samples.sort((a,b) => a - b);
  t.diagnostic('SQLite research.sync, 64 definitions, ' + bytes + ' B, p50 ' + samples[30].toFixed(2) + ' ms, p95 ' + samples[56].toFixed(2) + ' ms');
});

test('只有同一個權威小鎮，網址參數不可切換共享帳本的另一世界', async () => {
  const env = { TOWN: { idFromName: name=>name, get: name=>({fetch:()=>name}) } };
  for (const suffix of ['', '?dev=1']) {
    const req = new Request('https://local/town'+suffix, {headers:{Upgrade:'websocket',Origin:'http://localhost:8650'}});
    assert.equal(await edge.fetch(req,env),'town');
  }
});

test('Town 重啟不重用已刪編號，復原不得動他人資產或已收權的土地', t => {
  const {p} = world(t);
  const town = new Town(p.ctx,{});
  const obj = {id:1,d:'stall',x:22,y:24,r:0,ow:B,n:'',dt:{},pd:{},at:1};
  const add = {e:'o+',o:obj};
  town.W.apply(add);
  town.persist(add,B,1);
  const copy = {...obj,x:20,ow:A};
  fails(()=>town.plan(A,{op:'$readd',o:copy,back:{}},true),'occupied');
  assert.ok(Q.LANDMARKS.denies(town.W,{e:'o+',o:copy}));
  fails(()=>town.plan(A,{op:'del',id:1},true),'no_edit');
  assert.equal(town.W.objs.get(1).ow,B);
  const del = {e:'o-',id:1};
  town.W.apply(del);
  town.persist(del,B,2);
  const reopened = new Town(p.ctx,{});
  assert.equal(reopened.next,2);
  fails(()=>reopened.plan(A,{op:'$readd',o:obj,back:{wood:2}},true),'not_owner');
  const x=-12,y=12;
  const [lx,ly]=Q.WR.lotOf(x,y);
  const lot = co=>reopened.W.apply({e:'l',lx,ly,l:{ow:B,co}});
  lot([A]);
  const inv = {op:'$tiles',c:[[x,y,null]],back:{}};
  assert.equal(reopened.plan(A,inv,true).ev[0].e,'t');
  lot([]);
  fails(()=>reopened.plan(A,inv,true),'no_right');
});

test('地圖版本上線前以實際 Town 資料表核對，衝突拒絕且不得移除舊記錄', t => {
  const verify = require('../dev/team/landmark-check.cjs');
  const {db,p} = world(t);
  new Town(p.ctx,{});
  assert.equal(verify(db).landmarks,Q.LANDMARKS.list.length);
  db.exec("INSERT INTO tiles VALUES(10,17,1,'A',1)");
  assert.throws(()=>verify(db),/Map conflicts/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM tiles').get().n,1);
});
