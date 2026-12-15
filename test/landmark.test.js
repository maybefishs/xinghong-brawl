// Run in a Worker-like context first (no window), then reuse the exact registry in the map.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
require('../js/town-map.js');
require('../js/world/items.js');
require('../js/world/rules.js');
require('../js/world/transit.js');
require('../js/world/contract.js');
require('../js/world/landmarks.js');
const { WR: R, LANDMARKS: L, WORLD_V1: V } = global.Q;
const definitions = { block: { w: 2, h: 2 }, floor: { layer: 'floor', pub: true }, light: { pub: true } };
const world = () => R.store(definitions);

test('地標 ID、座標、足跡、門位、室內、素材與 6625949 相同，地圖沿用同一份資料', () => {
  global.window = global;
  require('../js/world/highways.js');
  require('../js/world/geography.js');
  const g = global.Q.geography;
  assert.equal(g.landmarks, L.list);
  const payload = L.list.map(b => [b.id,b.x,b.y,b.w,b.h,b.door,b.ground || false,b.enter || '',b.img]);
  assert.equal(createHash('sha256').update(JSON.stringify(payload)).digest('hex'),
    'be764c4796906a778a09afd0d1c68328e74fdc719f612c7f436907077b3542e6');
  assert.equal(g.places.length, 112);
  assert.ok(g.places.find(b => b.id === 'gas_shengang').n.includes('虛構'));
  assert.equal(L.list.find(b => b.id === 'tra').origin, 'geographic');
});

test('全地標與入口保留、可通行入口只擋施工，探索狀態不更動地標', () => {
  const w = world(), cells = new Set();
  for (const b of L.list) {
    assert.ok(Object.isFrozen(b) && Object.isFrozen(b.door) && b.source && b.version && b.type);
    assert.equal(b.protection, 'fixed');
    assert.equal(b.spawn, 'region-open');
    assert.equal(w.solid(...b.door), false, b.id);
    assert.equal(L.discovery(b.id, false), 'unseen');
    assert.equal(L.discovery(b.id, new Set([b.id])), 'seen');
    assert.equal(L.discovery(b.id, (x,y) => x === b.door[0] && y === b.door[1]), 'seen');
    for (const [x,y] of [...R.cells(b,b.x,b.y),b.door]) {
      cells.add(x+','+y);
      assert.equal(L.at(x,y), b);
      assert.ok(V.zones.includes(L.zone(x,y)));
      assert.equal(L.zone(x,y), b.zone);
      assert.equal(w.mob(x,y) || w.node(x,y), '');
      assert.ok(R.canPlace(w, definitions.floor, x, y, 'npc'));
      assert.ok(R.canPaint(w, 'user', x, y, 'grass'));
      assert.ok(L.denies(w, {e:'t',x,y,t:null}));
      const [lx,ly] = R.lotOf(x,y);
      assert.ok(L.denies(w, {e:'l',lx,ly,l:{ow:'npc'}}));
      assert.ok(L.denies(w, {e:'o+',o:{id:1,d:'floor',x,y}}));
    }
  }
  assert.equal(cells.size, 479);
  assert.equal(L.discovery('outside', true), 'closed');
  assert.equal(L.at(10,17).id, 'bus');
  assert.equal(R.canPlace(w,definitions.floor,10,17,'user'), 'protected');
  assert.equal(L.at(24,11).id, 'minsheng');
  assert.equal(w.solid(24,7), false);
});

test('反向事件不得移入、移出、復原、取代或拆除受保護足跡，舊資料只讀檢查', () => {
  const w = world(), old = {id:1,d:'block',x:19,y:23,ow:'P'};
  w.apply({e:'o+',o:old});
  assert.equal(L.denies(w,{e:'o~',id:1,x:22,y:2}),true); // 右下角碰到地下道
  assert.equal(L.denies(w,{e:'o~',id:1,x:19,y:24}),false);
  assert.equal(L.denies(w,{e:'o+',o:{id:2,d:'unknown',x:20,y:24}}),true);
  assert.equal(L.denies(w,{e:'n',x:42,y:100,ms:5000}),false);
  assert.equal(L.denies(w,{e:'unknown'}),true);
  assert.deepEqual(L.conflicts(w),[]);
  w.apply({e:'o+',o:{...old,x:22,y:2}});
  w.apply({e:'o+',o:{id:2,d:'floor',x:10,y:17}});
  w.apply({e:'t',x:24,y:11,t:R.T.water});
  w.apply({e:'l',lx:1,ly:2,l:{ow:'P'}});
  const snapshot = () => JSON.stringify([[...w.objs],[...w.tiles],[...w.lots]]);
  const before = snapshot();
  for (const ev of [{e:'o~',id:1,x:19,y:23},{e:'o~',id:1,r:1},{e:'o-',id:1},{e:'o+',o:old}])
    assert.ok(L.denies(w,ev));
  assert.deepEqual(L.conflicts(w), [{kind:'object',id:1},{kind:'object',id:2},{kind:'tile',id:'24,11'},{kind:'lot',id:'1,2'}]);
  assert.equal(snapshot(),before);
});

test('保護核心河川與橋面，不改原有可認領土地、地形與建築權限', () => {
  const w = world();
  assert.equal(L.zone(-32,0),'free');
  assert.equal(L.zone(-110,70),'nature');
  for (const b of R.BRIDGES) {
    const y = R.bridgeSpan(b).mid;
    assert.equal(L.zone(b.x,y),'public');
    assert.ok(L.denies(w,{e:'t',x:b.x,y,t:R.T.dirt}));
    assert.equal(w.solid(b.x,y), !!b.rail);
  }
  assert.equal(L.zone(0,Math.round(R.northY(0))), 'protected');
  let lots = 0;
  for (let lx=-7;lx<=12;lx++) for (let ly=-5;ly<=10;ly++) {
    if (R.isPublicLot(lx,ly)) continue;
    assert.ok(R.lotInside(lx,ly));
    assert.equal(L.denies(w,{e:'l',lx,ly,l:{ow:'P'}}),false);
    lots++;
    for (let i=0;i<R.LOT;i++) for (let j=0;j<R.LOT;j++)
      assert.equal(L.reserved(lx*R.LOT+i,ly*R.LOT+j),false);
  }
  assert.equal(lots,290);
  assert.equal(R.canPlace(w,definitions.light,20,24,'P'),'');
});

test('112 處地標真實／虛構分層與官方查核清冊一致，所有真實地標皆可追溯至審計文件', () => {
  const auditMd = fs.readFileSync(path.join(__dirname, '../docs/world-art/changhua-landmarks-audit.md'), 'utf8');
  const st = L.stats();
  assert.deepEqual(
    { total: st.total, geographic: st.geographic, fiction: st.fiction, unverified: st.unverified, protectedCells: st.protectedCells },
    { total: 112, geographic: 103, fiction: 9, unverified: 0, protectedCells: 479 }
  );
  for (const b of L.list) {
    assert.equal(L.byId(b.id), b);
    assert.ok(auditMd.includes('`' + b.id + '`'), 'missing from audit doc: ' + b.id);
    if (b.origin === 'fiction') {
      assert.ok(b.n.includes('虛構'), b.id);
      assert.equal(b.source, 'geography.js@3c2c9ab');
    } else {
      assert.equal(b.origin, 'geographic');
      assert.ok(!b.n.includes('虛構'), b.id);
      const docPath = b.source.split('#')[0];
      assert.ok(docPath.startsWith('docs/world-art/'), b.source);
      assert.ok(fs.existsSync(path.join(__dirname, '..', docPath)), docPath);
    }
  }
  assert.equal(L.byId('nonexistent'), null);
});

test('跨區擴張與存檔衝突預檢偵測同層物件互撞、出生點阻塞與非法地區規格', () => {
  const w = world();
  // 同格地板層 + 主層合法（不互撞）；同層兩物件重疊必須攔截
  w.apply({ e: 'o+', o: { id: 10, d: 'floor', x: 20, y: 24, ow: 'P' } });
  w.apply({ e: 'o+', o: { id: 11, d: 'light', x: 20, y: 24, ow: 'P' } });
  assert.deepEqual(L.conflicts(w), []);
  w.apply({ e: 'o+', o: { id: 12, d: 'block', x: 19, y: 23, ow: 'P' } });
  const overlapIssues = L.conflicts(w);
  assert.ok(overlapIssues.some(i => i.kind === 'overlap' && i.id === 12 && i.other === 11 && i.cell === '20,24'));

  // 出生點被實心物件或水域覆寫阻擋時必須攔截
  const w2 = world();
  w2.apply({ e: 'o+', o: { id: 20, d: 'block', x: 20, y: 24, ow: 'P' } });
  const spawnIssues = L.conflicts(w2, { spawns: [[20, 24]] });
  assert.ok(spawnIssues.some(i => i.kind === 'spawn' && i.cell === '20,24'));

  // 區域擴張規格預檢
  const good = L.auditRegion({
    id: 'nantou_caotun', seed: 20261215, version: 1,
    source: 'docs/world-art/changhua-landmarks-audit.md',
    entry: [20, 24], bounds: { x0: 120, y0: 120, x1: 180, y1: 180 }
  }, world());
  assert.equal(good.ok, true);
  assert.deepEqual(good.issues, []);

  const bad = L.auditRegion({
    id: 'BAD ID', seed: -1, version: 0, source: '',
    entry: [0, Math.round(R.northY(0))], bounds: { x0: -20, y0: -20, x1: 20, y1: 20 }
  }, world());
  assert.equal(bad.ok, false);
  for (const code of ['invalid-id', 'invalid-seed', 'invalid-version', 'missing-source', 'entry-solid-terrain', 'bounds-overlaps-old-lots']) {
    assert.ok(bad.issues.includes(code), 'expected ' + code + ', got ' + JSON.stringify(bad.issues));
  }
});
