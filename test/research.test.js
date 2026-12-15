// Run with node --test test/research.test.js (Node 24).
// Use actual SQLite transactions and the Players entry point, without a production binding.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { registerHooks } = require('node:module');
const { mkdtempSync, rmSync, copyFileSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
let Town, Players, edge, Research, validateResearch;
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
    ({ Research, validateResearch } = await import('../relay-worker/research.js'));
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

function fillCatalog({p, run}, total) {
  for (let i = 0; i < total; i++) {
    const j = i % Q.WORLD_V1.maxPerCreator;
    const actor = 'FRIEND' + Math.floor(i / Q.WORLD_V1.maxPerCreator);
    if (!j) p.sql.exec("INSERT INTO players(id,nick,key_hash,created) VALUES(?,?,?,0)", actor, actor, 'fake');
    run(actor, register('路線' + i, ['survey', 'visit', 'timber'][Math.floor(j / 5)], 2 + j % 5));
  }
}

test('capacity cannot be crowded out by one creator, and snapshots stay bounded', t => {
  const { run, p, lab } = world(t);
  const {maxCatalog, intents, pageSize, maxPerCreator} = Q.WORLD_V1;
  assert.ok(maxCatalog > 61);
  fillCatalog({p,run}, maxCatalog - intents.length);
  assert.equal(p.one('SELECT COUNT(*) n FROM lab_defs WHERE creator=?', 'FRIEND0').n, maxPerCreator);
  fails(() => run('FRIEND0', register('太多了', 'both')), 'full');
  fails(() => run(B, register('超過上限')), 'full');
  let clock = now;
  for (const need of intents) {
    lab.schedule = () => ({ need, period: 'test' });
    const { offer } = run(B, sync, clock).state;
    assert.ok(offer);
    run(B, act('barter', offer.iid), clock);
    clock += 60000;
  }
  const { state } = run(B, sync, clock);
  assert.ok(state.offer);
  assert.equal(state.catalog.length, pageSize);
  assert.equal(p.one('SELECT COUNT(*) n FROM lab_defs').n, maxCatalog);
  fails(() => run(A, register('已滿')), 'full');
  assert.equal(state.catalog.filter(d => d.creator === 'npc:mi').length, intents.length);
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
  t.diagnostic('SQLite research.sync, ' + maxCatalog + ' definitions, ' + bytes + ' B, p50 ' + samples[30].toFixed(2) + ' ms, p95 ' + samples[56].toFixed(2) + ' ms');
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

test('server-approved material choice survives register, debit, replay and use', t => {
  const {run,lab,p} = world(t);
  const request = {action:'design',name:'芳苑探林器',intent:'timber',budget:6};
  const body = {actor:A,request};
  const draft = lab.run(body,now,{wood:2}).draft;
  assert.deepEqual(draft.cost,{wood:2,stone:4});
  const fallback = run(A,request).draft;
  assert.notDeepEqual(draft.cost, fallback.cost);
  for (const wood of [0,6,1.5,'2',null,-2]) {
    assert.deepEqual(lab.run(body,now,{wood}).draft,fallback);
    fails(() => run(A,{...register(),wood}),'bad');
  }
  fails(() => validateResearch({...body,request:{...request,wood:2}}),'bad');
  const req = {...register(request.name,request.intent,request.budget),wood:draft.cost.wood};
  const d = run(A,req).state.catalog[0];
  for (const k of Object.keys(draft)) assert.deepEqual(d[k],draft[k]);
  assert.equal(d.components[0].kind,'timber');
  assert.equal(run(A,req).replay,true);
  fails(() => run(A,{...req,wood:1}),'rid_conflict');
  const crafted = run(B,act('craft',d.id));
  assert.deepEqual(crafted.wallet.mats,{wood:48,stone:46,brick:3});
  const used = run(B,act('use',crafted.state.instances[0].iid));
  assert.deepEqual(used.state.active,{timber:now+d.components[0].seconds*1000});
  assert.equal(p.one('SELECT COUNT(*) n FROM ledger').n,1);
  const corrupt = {...d,cost:{wood:1,stone:5}};
  p.sql.exec('UPDATE lab_defs SET data=? WHERE id=?',JSON.stringify(corrupt),d.id);
  fails(()=>run(A,act('craft',d.id)),'disabled');
  assert.equal(p.one('SELECT COUNT(*) n FROM ledger').n,1);
});

test('stable pages, private pinned rows, read-only deltas and index catch-up', t => {
  const {run,p,lab,db} = world(t);
  const first = run(A,register()).state.catalog[0];
  const claim = run(B,act('craft',first.id));
  const offer = run(B,sync).state.offer;
  const start = run(B,sync).state.revision;
  const size = Q.WORLD_V1.pageSize;
  fillCatalog({p,run}, size*3+2);
  fails(()=>run('FRIEND0',register('額度滿了','both')),'full');
  const a = run(A,sync).state, b = run(B,sync).state, stranger = run(E,sync).state;
  for (const s of [a,b]) {
    assert.equal(s.catalog.at(-1).id,first.id);
    assert.equal(s.catalog[s.publicCount-1].id,offer.defId);
    assert.equal(s.publicCount,size+1);
    assert.deepEqual(s.catalog.slice(0,s.publicCount),stranger.catalog);
  }
  assert.deepEqual(b.instances,claim.state.instances);
  assert.equal(stranger.catalog.some(d=>d.id===first.id),false);
  const found = a.catalog.slice(0,size).map(d=>d.id);
  const extra = run(A,register('新加入','survey')).state.catalog[0];
  let before = a.before;
  while (before !== null) {
    const s = run(A,{action:'page',before}).state;
    assert.equal(s.page,'older');
    assert.ok(s.catalog.length<=size);
    assert.ok(s.before===null || s.before<before);
    found.push(...s.catalog.map(d=>d.id));
    before = s.before;
  }
  assert.equal(found.length,size*3+4);
  assert.equal(new Set(found).size,found.length);
  assert.equal(found.includes(extra.id),false);
  assert.equal(found.at(-1),first.id);
  const inspect = since => run(A,{action:'page',since}).state;
  let s = inspect(start);
  assert.equal(s.page,'delta');
  assert.equal(s.catalog.length,size);
  assert.ok(s.more);
  const old = s.catalog[0];
  lab.setEnabled(old.id,false);
  const changed = new Map();
  while (s.more) {
    const last = s.revision;
    s = inspect(last);
    assert.ok(s.revision>last);
    for (const d of s.catalog) changed.set(d.id,d.enabled);
  }
  assert.equal(changed.get(old.id),false);
  assert.equal(changed.get(extra.id),true);
  assert.deepEqual(inspect(s.revision).catalog,[]);
  lab.setEnabled(old.id,true);
  s = inspect(s.revision);
  assert.deepEqual(s.catalog,[old]);
  run(A,act('craft',old.id));
  s = inspect(s.revision);
  assert.deepEqual(s.catalog,[{...old,firstAt:now}]);
  run(B,act('craft',old.id));
  assert.deepEqual(inspect(s.revision).catalog,[]);
  const receipts = p.one('SELECT COUNT(*) n FROM lab_receipts').n;
  for (const bad of [{},{before:0},{before:-1},{before:'1'},{since:1.5},{since:null},{since:-1},
    {since:0,before:1},{before:2,rid:'test123456789'},{since:1e6}]) {
    fails(()=>run(A,{action:'page',...bad}),'bad');
  }
  assert.equal(p.one('SELECT COUNT(*) n FROM lab_receipts').n,receipts);
  assert.equal(p.one('SELECT COUNT(*) n FROM lab_index').n,found.length+1);
  const queryPlans = ['i.revision>0 ORDER BY i.revision', 'i.seq<123 ORDER BY i.seq DESC'].map(where =>
    db.prepare('EXPLAIN QUERY PLAN SELECT i.seq,i.revision,d.* FROM lab_index i CROSS JOIN lab_defs d ON d.id=i.defId WHERE '+where+' LIMIT 25').all());
  for (const q of queryPlans) assert.ok(q.every(row=>row.detail.startsWith('SEARCH')),JSON.stringify(q));
});

test('pre-index databases preserve legacy dual definitions, receipts and first use across restart', t => {
  const {run,p,db} = world(t);
  const req = register();
  const d = run(A,req).state.catalog[0];
  assert.deepEqual(d.components,[{kind:'survey',seconds:50},{kind:'visit',seconds:70}]);
  const item = run(B,act('craft',d.id)).state.instances[0];
  const legacy = p.one('SELECT * FROM lab_defs WHERE id=?',d.id);
  db.exec('DROP TABLE lab_index');
  for (let i=0;i<2;i++) {
    const restored = new Research(p);
    const state = restored.run({actor:B,request:sync},now).state;
    assert.deepEqual(state.instances,[item]);
    assert.deepEqual(state.catalog,[{...d,firstAt:now}]);
    assert.equal(state.revision,1);
    assert.equal(restored.run({actor:A,request:req},now).replay,true);
    assert.deepEqual(p.one('SELECT * FROM lab_defs WHERE id=?',d.id),legacy);
  }
});

test('only the server can control residents and they cannot bypass cost or ownership', t => {
  const {p,lab,run} = world(t);
  for (const actor of ['npc:mi','npc:lin','npc:yu','NPC:mock','npc:other']) {
    fails(()=>validateResearch({actor,request:sync}),'bad');
    fails(()=>run(actor,register()),'bad');
  }
  const d = run(A,register()).state.catalog[0];
  const craft = actor=>lab.craft(actor,{...d,cost:{wood:0,stone:0}},now);
  for (const actor of ['npc:lin','npc:yu']) {
    fails(()=>craft(actor),'funds');
    p.sql.exec('INSERT INTO lab_resident(id,wood,stone,nextAt) VALUES(?,?,?,0)',actor,d.cost.wood,d.cost.stone);
    craft(actor);
    assert.equal(p.one('SELECT wood+stone total FROM lab_resident WHERE id=?',actor).total,0);
    fails(()=>craft(actor),'funds');
    const {iid} = p.one('SELECT iid FROM lab_units WHERE owner=?',actor);
    fails(()=>run(A,act('use',iid)),'no_item');
    fails(()=>lab.use(actor==='npc:lin'?'npc:yu':'npc:lin',iid,now),'no_item');
    lab.use(actor,iid,now);
    assert.equal(p.one('SELECT COUNT(*) n FROM lab_effects WHERE actor=?',actor).n,2);
    fails(()=>lab.use(actor,iid,now),'no_item');
  }
  assert.equal(p.one('SELECT COUNT(*) n FROM ledger').n,0);
  assert.equal(p.one('SELECT COUNT(*) n FROM lab_units').n,0);
});

// Two independent SQLite stores and real Town → Players internal requests.
// A delivery can fail after the map commit or after the wallet commit.
function industry(t) {
  t.mock.timers.enable({apis:["Date"],now});
  const P = world(t), T = world(t);
  const sent = [], broadcast = [], calls = [];
  let mode = '', town, orders = [];
  const actor = { id:A, x:24.5, y:28.5, at:1 };
  const ws = { deserializeAttachment:()=>actor, serializeAttachment:o=>Object.assign(actor,o),
    send:s=>sent.push(JSON.parse(s)) };
  const gateway = { async fetch(url, options) {
    const delivery = url.endsWith('/resupply');
    if (!delivery && typeof mode==='function') return mode();
    if (delivery) {
      calls.push(JSON.parse(options.body).receipts);
      if (mode==='slow') { t.mock.timers.tick(65000); throw Error('timeout'); }
      if (mode==='offline') throw Error('offline');
    }
    const r = await P.p.fetch(new Request(url,options));
    const data = await r.json();
    if (data.supply) orders = data.supply;
    if (delivery && mode==='lost') throw Error('lost reply');
    return Response.json(data,{status:r.status});
  }};
  const restart = () => {
    town = new Town(T.p.ctx,{PLAYERS:{idFromName:()=>1,get:()=>gateway}});
    town.cast = msg=>broadcast.push(msg);
  };
  restart();
  const wake = async () => {
    await town.exec(ws,actor,{op:'research',request:sync,q:1});
    assert.equal(sent.at(-1).t,'ok');
    return sent.at(-1).research;
  };
  const due = () => t.mock.timers.tick(900000);
  const empty = () => P.db.exec("UPDATE lab_resident SET wood=0,stone=0 WHERE id IN ('npc:lin','npc:yu')");
  const stock=()=>P.p.all("SELECT id,wood,stone FROM lab_resident WHERE id IN ('npc:lin','npc:yu') ORDER BY id");
  const registerDesign=(wood=2)=>P.run(A,{...register('山林探路鏡','both',wood+2),wood},Date.now()-1000);
  return {P,T,ws,actor,registerDesign,wake,empty,stock,due,restart,broadcast,calls,sent,
    get town(){return town},get orders(){return orders},set mode(v){mode=v}};
}

test('共同野外採集、缺料轉復工與玩家資產隔離，關閉 AI 仍可完成', async t=>{
  const w=industry(t);
  w.registerDesign();
  const before=w.P.p.all('SELECT * FROM players');
  await w.wake();
  w.empty();
  w.due();
  const state=await w.wake();
  assert.equal(w.calls.length,1);
  assert.equal(w.calls[0].length,2);
  assert.ok(state.events.some(e=>e.reason.includes('外出採集')));
  assert.ok(w.stock().every(r=>r.wood===2 && r.stone===0));
  for (const {x,y,node} of w.calls[0]) {
    assert.equal(Q.LANDMARKS.zone(x,y),'nature');
    assert.equal(w.town.W.node(x,y),'-'+node);
    assert.throws(()=>w.town.plan(B,{op:'gather',x,y},false,{x:x+0.5,y:y+0.5}),e=>e.code==='no_node');
    const row=w.T.p.one('SELECT at FROM gone WHERE x=? AND y=?',x,y);
    assert.ok(Math.abs(row.at-Date.now()-Q.ITEMS.NODES[node].re*1000)<3000);
  }
  assert.equal(w.broadcast.filter(m=>m.t==='w').length,2);
  await w.wake();
  assert.equal(w.calls.length,1);
  w.due(); await w.wake();
  for (const {x,y,node} of w.calls[0]) assert.equal(w.town.W.node(x,y),node);
  assert.ok(w.stock().every(r=>r.wood===2 && r.stone===2));
  w.due(); const next=await w.wake();
  assert.ok(next.events.some(e=>e.at===Date.now() && e.impact.includes('山林探路鏡並啟用')));
  const crafted=w.P.p.one("SELECT COUNT(*) n FROM lab_history WHERE reason='完成製作' AND source IN ('npc:lin','npc:yu')");
  assert.equal(crafted.n,2);
  const amount=w.P.p.all("SELECT audit FROM lab_history WHERE reason LIKE '%外出採集'").reduce((n,r)=>n+JSON.parse(r.audit).amount,0);
  assert.equal(w.stock().reduce((sum,r)=>sum+r.wood+r.stone,0),amount-4);
  assert.deepEqual(w.P.p.all('SELECT * FROM players'),before);
  for (const m of [...w.sent,...w.broadcast]) assert.doesNotMatch(JSON.stringify(m),/"ticket"|"receipts"|"supply"/);
  assert.equal(w.P.p.one('SELECT COUNT(*) n FROM lab_units WHERE owner IN (?,?)','npc:lin','npc:yu').n,0);
});

test('斷線、重啟及重送不重採不重領，偽造收據無權改數量', async t=>{
  const w=industry(t);
  w.registerDesign(); await w.wake(); w.empty(); w.due();
  w.mode='offline';
  await w.wake();
  assert.equal(w.calls.length,1);
  assert.ok(w.stock().every(r=>r.wood===0));
  const receipts=w.calls[0];
  const send=body=>new Request('https://local/internal/resupply',{method:'POST',body:JSON.stringify(body)});
  assert.equal((await edge.fetch(send({receipts}),{})).status,404);
  for (const extra of [{actor:A},{amount:999},{x:24,y:18},{node:'ore'},{expired:true}]) {
    assert.equal((await w.P.p.fetch(send({receipts:[{...receipts[0],...extra}]}))).status,400);
  }
  assert.ok(w.stock().every(r=>r.wood===0));
  w.restart(); w.mode='lost'; await w.wake();
  assert.deepEqual(w.calls[1],receipts);
  assert.ok(w.stock().every(r=>r.wood===2));
  w.restart(); w.mode=''; await w.wake();
  assert.equal(w.calls.length,2);
  await w.P.p.fetch(send({receipts}));
  assert.ok(w.stock().every(r=>r.wood===2));
  assert.equal(w.T.p.one('SELECT COUNT(*) n FROM gone').n,2);
  assert.equal(w.broadcast.filter(m=>m.t==='w').length,2);
});

test('自然區尋路避開地標、覆蓋、私人地、冷卻採集點與不可達起點',async t=>{
  const {findSource}=await import('../relay-worker/supply.js');
  const w=industry(t), W=w.town.W, origin=[150,162];
  const tree=findSource(W,'tree',origin);
  assert.ok(tree);
  assert.equal(findSource(W,'tree',[24,18]),undefined);
  const {x,y}=tree;
  W.apply({e:'n',x,y,ms:60000});
  const alternate=findSource(W,'tree',origin);
  assert.ok(!alternate || alternate.x!==x || alternate.y!==y);
  W.apply({e:'n',x,y,ms:0});
  W.tiles.set(origin.join(','),0);
  assert.equal(findSource(W,'tree',origin),undefined);
  W.tiles.clear();
  W.lots.set(Q.WR.lotOf(...origin).join(','),{ow:B});
  assert.equal(findSource(W,'tree',origin),undefined);
  W.lots.clear();
  const blocked=new Proxy(W,{get:(s,k)=>k==='solid'?(a,b)=>a!==origin[0]||b!==origin[1]:s[k]});
  assert.equal(findSource(blocked,'tree',origin),undefined);
});

test('交付紀錄寫入失敗則回滾樹木，重試才能取得材料',async t=>{
  const w=industry(t);
  w.registerDesign(); await w.wake(); w.empty(); w.due();
  w.T.db.exec("CREATE TRIGGER nodrop BEFORE INSERT ON town_delivery BEGIN SELECT RAISE(ABORT,'disk'); END");
  await w.wake();
  assert.equal(w.T.p.one('SELECT COUNT(*) n FROM gone').n,0);
  assert.ok(w.stock().every(r=>r.wood===0));
  w.T.db.exec('DROP TRIGGER nodrop');
  w.restart(); await w.wake();
  assert.equal(w.T.p.one('SELECT COUNT(*) n FROM gone').n,2);
  assert.ok(w.stock().every(r=>r.wood===2));
});

test('小米預留攤位交換款，只採真實缺口，之後可供應五木的在地設計',async t=>{
  const w=industry(t);
  const opening=await w.wake();
  const id=w.P.run(A,{...register('二水尋木尺','timber',6),wood:5}).state.catalog[0].id;
  w.P.run(A,act('craft',id));
  const next=await w.wake();
  assert.equal(next.offer.iid,opening.offer.iid);
  assert.equal(w.calls.length,1);
  assert.equal(w.calls[0].length,1);
  assert.equal(w.calls[0][0].node,'tree');
  const exchange=w.P.run(A,act('barter',opening.offer.iid),Date.now());
  const before=exchange.wallet.mats;
  w.due();
  const ready=await w.wake();
  assert.equal(ready.offer.defId,id);
  const swap=w.P.run(A,act('barter',ready.offer.iid),Date.now());
  assert.equal(swap.wallet.mats.wood,before.wood-5);
  assert.equal(swap.wallet.mats.stone,before.stone-1);
  assert.equal(w.P.p.one("SELECT wood FROM lab_resident WHERE id='npc:mi'").wood,5);
});

test('連續八十班超越起始資源，依採集量守恆，重啟與離線不補發',async t=>{
  const w=industry(t);
  w.registerDesign();
  await w.wake();
  for(let i=0;i<80;i++) {
    w.due();
    if (i%10===0) w.restart();
    await w.wake();
  }
  const events=()=>w.P.p.all("SELECT audit FROM lab_history WHERE source='director'").map(r=>JSON.parse(r.audit));
  const records=events();
  const gathered=records.filter(r=>r.event==='forage');
  const trades=records.filter(r=>['trail','market'].includes(r.event));
  assert.ok(trades.length>24);
  assert.equal(gathered.length,new Set(gathered.map(r=>r.ticket)).size);
  const stock=w.stock();
  for (const k of ['wood','stone']) {
    const picked=gathered.filter(r=>r.material===k).reduce((n,r)=>n+r.amount,0);
    assert.equal(stock[0][k]+stock[1][k],48+picked-trades.reduce((n,r)=>n+r.cost[k],0));
    assert.ok(stock.every(r=>r[k]>=0 && r[k]<=24));
  }
  assert.ok(w.T.p.one('SELECT COUNT(*) n FROM town_delivery').n<=3);
  assert.ok(w.P.p.one('SELECT COUNT(*) n FROM lab_supply').n<=3);
  w.empty();
  t.mock.timers.tick(900000*144);
  await w.wake();
  const after=events().length;
  assert.equal(after-records.length,2);
  await w.wake();
  assert.equal(events().length,after);
  t.diagnostic(JSON.stringify({shifts:81,trades:trades.length,harvests:gathered.length,stock}));
});

test('玩家持續移動會喚醒到期班次，沒有操作回覆或私人物品廣播',async t=>{
  const w=industry(t);
  w.registerDesign(); await w.wake(); w.empty();
  w.sent.length=0;
  w.due();
  w.restart(); // hibernation keeps the authenticated socket, no new login
  const move=()=>w.town.webSocketMessage(w.ws,JSON.stringify({t:'mv',x:24.5,y:28.5,d:1,m:0}));
  await move();
  assert.equal(w.calls.length,1);
  assert.ok(w.stock().every(r=>r.wood===2));
  t.mock.timers.tick(1000);
  await move();
  assert.equal(w.calls.length,1);
  assert.ok(!w.sent.some(m=>m.t==='ok'));
  assert.ok(w.broadcast.some(m=>m.t==='research' && m.events[0].reason.includes('外出採集')));
});

test('交付失聯後移動一分鐘再試，沿用原收據，不等下一班',async t=>{
  const w=industry(t);
  w.registerDesign(); await w.wake(); w.empty(); w.due();
  const move=()=>w.town.webSocketMessage(w.ws,JSON.stringify({t:'mv',x:24.5,y:28.5,d:1,m:0}));
  w.mode='offline';
  await move();
  w.mode='';
  t.mock.timers.tick(59960);
  await move();
  assert.equal(w.calls.length,1);
  t.mock.timers.tick(40); // earliest accepted movement after the rate limit
  await move();
  assert.deepEqual(w.calls[1],w.calls[0]);
  assert.ok(w.stock().every(r=>r.wood===2));
  assert.equal(w.T.p.one('SELECT COUNT(*) n FROM gone').n,2);
  assert.ok(w.town.nextShift>Date.now()+60000);
});

test('一筆採集點失效不阻擋同批有效交付，合法收據仍只能領一次',async t=>{
  const w=industry(t);
  w.registerDesign(); await w.wake(); w.empty(); w.due();
  w.mode='offline'; await w.wake();
  const [a,b]=w.calls[0];
  const deliver=async receipts=>(await w.P.p.fetch(new Request('https://local/internal/resupply',{
    method:'POST',body:JSON.stringify({receipts})
  }))).json();
  assert.equal((await deliver([{...a,x:24,y:18},b])).delivered,1);
  assert.deepEqual(w.stock().map(r=>r.wood).sort(),[0,2]);
  assert.equal((await deliver([a,b])).delivered,1);
  assert.ok(w.stock().every(r=>r.wood===2));
});

test('停用導演時待交付收據不會入帳，恢復後才繼續一次',async t=>{
  const w=industry(t);
  w.registerDesign(); await w.wake(); w.empty(); w.due();
  w.mode='offline'; await w.wake();
  const lab=w.P.p.lab;
  const schedule=lab.schedule;
  lab.schedule=null;
  w.mode=''; w.restart(); await w.wake();
  assert.equal(w.orders.length,0);
  assert.equal(w.calls.length,1);
  const reply=await w.P.p.fetch(new Request('https://local/internal/resupply',{
    method:'POST',body:JSON.stringify({receipts:w.calls[0]})
  }));
  assert.equal((await reply.json()).delivered,0);
  assert.ok(w.stock().every(r=>r.wood===0));
  lab.schedule=schedule;
  await w.wake(); await w.wake();
  assert.equal(w.calls.length,2);
  assert.deepEqual(w.calls[0],w.calls[1]);
  assert.ok(w.stock().every(r=>r.wood===2));
});

test('地圖更新令舊收據失效，保留紀錄、不補發或重採，下一班另派新單',async t=>{
  const w=industry(t);
  w.registerDesign(); await w.wake(); w.empty(); w.due();
  w.mode='offline'; await w.wake();
  const ticket=w.calls[0][0].ticket;
  w.T.p.sql.exec('UPDATE town_delivery SET x=24,y=18 WHERE ticket=?',ticket);
  w.mode=''; w.restart();
  const state=await w.wake();
  assert.ok(state.events.some(e=>e.reason.includes('採集點變更')));
  assert.deepEqual(w.stock().map(r=>r.wood).sort(),[0,2]);
  assert.equal(w.P.p.one('SELECT count(*) n FROM lab_supply WHERE paid=0').n,0);
  assert.equal(w.T.p.one('SELECT count(*) n FROM gone').n,2);
  assert.ok(w.town.nextShift>Date.now()+60000);
  t.mock.timers.tick(60000); await w.wake();
  assert.equal(w.calls.length,2);
  w.due(); await w.wake();
  assert.ok(w.calls[2].every(r=>r.ticket!==ticket));
  assert.ok(w.stock().every(r=>r.wood===2));
});

test('交付逾時超過一分鐘，重試冷卻從失敗算，手動同步也不能提前',async t=>{
  const w=industry(t);
  w.registerDesign(); await w.wake(); w.empty(); w.due();
  w.mode='slow'; await w.wake();
  assert.equal(w.town.nextShift,Date.now()+60000);
  w.mode=''; await w.wake();
  assert.equal(w.calls.length,1);
  t.mock.timers.tick(60000); await w.wake();
  assert.deepEqual(w.calls[0],w.calls[1]);
  assert.ok(w.stock().every(r=>r.wood===2));
});

test('整批過期時正常結案，重送不會重複寫入撤單事件',async t=>{
  const w=industry(t);
  w.registerDesign(); await w.wake(); w.empty(); w.due();
  w.mode='offline'; await w.wake();
  w.T.db.exec('UPDATE town_delivery SET x=24,y=18');
  w.restart(); w.mode=''; await w.wake();
  assert.ok(w.town.nextShift>Date.now()+60000);
  const receipts=w.calls[1];
  assert.ok(receipts.length===2 && receipts.every(r=>r.expired));
  const reply=await w.P.p.fetch(new Request('https://local/internal/resupply',{
    method:'POST',body:JSON.stringify({receipts})
  }));
  assert.equal((await reply.json()).cancelled,0);
  assert.equal(w.P.p.one("SELECT COUNT(*) n FROM lab_history WHERE reason LIKE '%採集點變更'").n,2);
  assert.ok(w.stock().every(r=>r.wood===0));
});

test('休眠後錯站連發不啟動居民工作，仍受40ms限制，合法移動才喚醒',async t=>{
  const w=industry(t);
  w.registerDesign(); await w.wake(); w.empty(); w.due(); w.restart();
  const move=(msg)=>w.town.webSocketMessage(w.ws,JSON.stringify({t:'mv',d:0,m:2,...msg}));
  const invalid={x:-160,y:150,ride:'train'};
  for(let i=0;i<8;i++) {
    await move(invalid);
    t.mock.timers.tick(5);
  }
  assert.equal(w.sent.filter(m=>m.t==='fix').length,1);
  assert.equal(w.broadcast.filter(m=>m.t==='mv').length,1);
  assert.equal(w.calls.length,0);
  await move({x:24.5,y:28.5});
  assert.equal(w.calls.length,1);
});

test('班次查詢超過一分鐘仍只排一次，失敗後再等完整冷卻',async t=>{
  const w=industry(t);
  w.registerDesign(); await w.wake(); w.empty(); w.due();
  let count=0;
  const gate=Promise.withResolvers();
  w.mode=()=>{ ++count; return gate.promise; };
  const move=()=>w.town.webSocketMessage(w.ws,JSON.stringify({t:'mv',x:24.5,y:28.5,d:1,m:0}));
  const first=move();
  await Promise.resolve();
  t.mock.timers.tick(65000);
  const other=move();
  gate.resolve(Response.json({error:'server'},{status:503}));
  await Promise.all([first,other]);
  assert.equal(count,1);
  assert.equal(w.town.nextShift,Date.now()+60000);
  w.mode='';
  t.mock.timers.tick(59960); await move();
  assert.equal(w.calls.length,0);
  t.mock.timers.tick(40); await move();
  assert.equal(w.calls.length,1);
});

test('採集畫面使用伺服器實際四鄰路線，重送不重播，缺少或損壞的路線可略過',async t=>{
  const w=industry(t);
  w.registerDesign(); await w.wake(); w.empty(); w.due();
  w.mode='offline'; await w.wake();
  const moves=w.broadcast.filter(m=>m.t==='w');
  assert.equal(moves.length,2);
  for(const m of moves) {
    const trip=Q.FORAGE.decode(m);
    assert.equal(trip.at,Date.now());
    assert.equal(trip.node,'tree');
    assert.deepEqual(Object.keys(m.walk).sort(),['at','steps']);
    assert.ok(JSON.stringify(m.walk).length<240);
    const origin=trip.actor==='npc:lin'?[150,162]:[138,-54];
    assert.deepEqual([trip.path[0].x-.5,trip.path[0].y-.5],origin);
    for(const [i,p] of trip.path.entries()) {
      const x=p.x-.5,y=p.y-.5;
      assert.equal(Q.LANDMARKS.zone(x,y),'nature');
      assert.ok(!Q.LANDMARKS.reserved(x,y) && !w.town.W.solid(x,y));
      const next=trip.path[i+1]||{x:trip.x+.5,y:trip.y+.5};
      assert.equal(Math.abs(p.x-next.x)+Math.abs(p.y-next.y),1);
    }
    for(const walk of [null,{at:1,steps:''},{at:1,steps:'9'},{at:1,steps:'1'.repeat(193)}])
      assert.equal(Q.FORAGE.decode({...m,walk}),undefined);
    assert.equal(Q.FORAGE.decode({...m,by:'player'}),undefined);
  }
  w.mode='';w.restart();await w.wake();
  assert.equal(w.broadcast.filter(m=>m.walk).length,2);
});

test('三位居民採集動畫依伺服器時鐘回程，踩點不越格，清除與重送不殘留',async t=>{
  await import('../js/world/life/field.js');
  const {sample,create}=Q.FieldTrips;
  const w=industry(t);
  w.registerDesign();await w.wake();w.empty();w.due();await w.wake();
  const view=create({});
  const event=w.broadcast.find(m=>m.walk);
  const at=event.walk.at;
  for (const by of Object.keys(Q.FORAGE.names)) {
    const m={...event,by};
    view.receive(m);view.receive(m);
    const trip=Q.FORAGE.decode(m);
    for (const node of ['tree','rock']) {
      trip.node=node;
      const start=sample(trip,0), end=sample(trip,start.duration-1);
      assert.deepEqual([start.rx,start.ry],[end.rx,end.ry]);
      assert.equal(sample(trip,start.duration),undefined);
      assert.equal(sample(trip,-1),undefined);
      assert.equal(end.carrying,true);
      const phases=new Set();
      for(let time=0;time<start.duration;time+=32) {
        const p=sample(trip,time);
        phases.add(p.active?'work':p.carrying?'back':'go');
        assert.ok(p.frame>=0 && p.frame<44);
        assert.ok(trip.path.some(a=>Math.abs(a.x-p.rx)+Math.abs(a.y-p.ry)<=.51));
        if(p.active) assert.equal(Math.abs(trip.x+.5-p.rx)+Math.abs(trip.y+.5-p.ry),1);
      }
      assert.equal(phases.size,3);
    }
  }
  const list=[];
  assert.equal(view.visible(list,null,at,-999,-999,999,999).length,3);
  assert.equal(list.length,3);
  assert.equal(view.visible([],null,at,0,0,1,1).length,0);
  // A device wall clock five minutes ahead/behind cannot skip a fresh trip.
  for(const offset of [300000,-300000]) assert.equal(view.visible([],null,at+offset,-999,-999,999,999).length,3);
  const read=t.mock.method(performance,'now',()=>900000000);
  assert.equal(view.visible([],null,at+900000,-999,-999,999,999).length,0);
  read.mock.restore();
  view.clear();
  assert.equal(view.available(),false);
});
