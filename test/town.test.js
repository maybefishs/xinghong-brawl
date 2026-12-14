// 星鴻物語地圖檢查：node --test test/town.test.js
// 前後端地圖大小一致、出生點可走、每棟建築的門都走得到、圖檔尺寸符合程式切格。
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
global.window = global;
require(path.join(root, 'js/town-map.js'));
require(path.join(root, 'js/world/items.js'));
require(path.join(root, 'js/world/rules.js'));
const M = global.Q.TOWN_MAP, WR = global.Q.WR;
const ASSETS = JSON.parse(fs.readFileSync(path.join(root, 'art/world/assets.json'), 'utf8'));

test('前端地圖大小、出生點與後端 TOWN 一致', () => {
  const src = fs.readFileSync(path.join(root, 'relay-worker/town.js'), 'utf8');
  const m = /const TOWN = \{ w: (\d+), h: (\d+), spawn: \[(\d+), (\d+)\], speed: ([\d.]+) \}/.exec(src);
  assert.ok(m, '找不到 relay-worker/town.js 的 TOWN');
  assert.deepEqual([+m[1], +m[2], +m[3], +m[4]], [M.w, M.h, ...M.spawn]);
  const town = fs.readFileSync(path.join(root, 'js/town.js'), 'utf8');
  assert.equal(+/RUN = ([\d.]+)/.exec(town)[1], +m[5], '客戶端跑步速度要和伺服器防瞬移的速度一致');
});

test('出生點能走、每棟建築的門口都走得到', () => {
  const at = (x, y) => M.solid[y * M.w + x];
  assert.equal(at(...M.spawn), 0);
  const seen = new Uint8Array(M.w * M.h), q = [M.spawn];
  seen[M.spawn[1] * M.w + M.spawn[0]] = 1;
  while (q.length) {
    const [x, y] = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, i = ny * M.w + nx;
      if (nx < 0 || ny < 0 || nx >= M.w || ny >= M.h || seen[i] || M.solid[i]) continue;
      seen[i] = 1; q.push([nx, ny]);
    }
  }
  for (const b of M.buildings) assert.ok(seen[b.door[1] * M.w + b.door[0]], `${b.n}（${b.k}）的門口走不到`);
});

test('小鎮外框只開四個出口（北南各 x=22..25、東西各 y=16..19）', () => {
  const gate = (x, y) => ((y === 0 || y === M.h - 1) && x >= 22 && x <= 25) || ((x === 0 || x === M.w - 1) && y >= 16 && y <= 19);
  for (let x = 0; x < M.w; x++) for (const y of [0, M.h - 1]) assert.equal(M.solid[y * M.w + x], gate(x, y) ? 0 : 1, `(${x},${y})`);
  for (let y = 0; y < M.h; y++) for (const x of [0, M.w - 1]) assert.equal(M.solid[y * M.w + x], gate(x, y) ? 0 : 1, `(${x},${y})`);
});

test('沙盒世界：出生點走得出小鎮、走不出世界邊界', () => {
  const S = WR.store(WR.registry(ASSETS)), B = WR.WORLD, k = (x, y) => x + ',' + y;
  const seen = new Set([k(...M.spawn)]), q = [M.spawn]; let outside = 0;
  while (q.length) {
    const [x, y] = q.shift();
    if (!WR.inTown(x, y)) outside++;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (seen.has(k(nx, ny)) || S.solid(nx, ny)) continue;
      assert.ok(nx > B.x0 && ny > B.y0 && nx < B.x1 - 1 && ny < B.y1 - 1, '走到世界邊界外了');
      seen.add(k(nx, ny)); q.push([nx, ny]);
    }
  }
  assert.ok(outside > 2000, '小鎮外的荒地要有一大片走得到（' + outside + '）');
  assert.equal(WR.baseTile(B.x0, 0), M.T.hedge);
});

test('素材登錄表：欄位正確、圖檔存在、尺寸合理', () => {
  const defs = WR.registry(ASSETS);
  assert.ok(Object.keys(defs).length >= 8);
  for (const d of Object.values(defs)) {
    const f = path.join(root, d.img); assert.ok(fs.existsSync(f), '缺圖 ' + d.img);
    const b = fs.readFileSync(f), w = b.readUInt32BE(16), h = b.readUInt32BE(20);
    assert.ok(w <= (d.w || 1) * 32 + 48 && h <= ((d.h || 1) + 5) * 32, `${d.id} 圖太大 ${w}x${h}`);
    if (d.layer === 'floor') assert.deepEqual([w, h], [(d.w || 1) * 32, (d.h || 1) * 32], d.id + ' 地板要剛好貼滿占地');
    assert.ok(ASSETS.cats[d.cat], d.id + ' 分類不存在');
  }
  assert.throws(() => WR.registry({ packs: [{ id: 'x', items: [{ id: 'bad id', name: 'x', img: 'art/x.png' }] }] }));
  assert.throws(() => WR.registry({ packs: [{ id: 'x', items: [{ id: 'aa', name: 'x', img: 'art/x.png', fn: [{ type: 'nope' }] }] }] }));
});

test('建造規則：公共土地、私有地、權限、出生點、地形', () => {
  const defs = WR.registry(ASSETS), S = WR.store(defs);
  const pub = Object.values(defs).find((d) => d.pub && !d.w), priv = Object.values(defs).find((d) => !d.pub && !d.w && WR.layerOf(d) === 'main');
  assert.equal(WR.canPlace(S, pub, 20, 24, 'AAAAAAAA'), '', '廣場上可以放公共設施');
  assert.equal(WR.canPlace(S, priv, 20, 24, 'AAAAAAAA'), 'public_only');
  assert.equal(WR.canPlace(S, pub, 24, 28, 'AAAAAAAA'), 'spawn');
  assert.equal(WR.canPlace(S, pub, 23, 17, 'AAAAAAAA'), 'road');
  assert.equal(WR.canPlace(S, pub, 14, 13, 'AAAAAAAA'), 'occupied', '不能疊在小鎮建築上');
  let lx = -2, ly = 0;   // 找一塊地形全空的荒地
  const clear = (a, b) => { for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) if (WR.SOLID_T.has(WR.baseTile(a * 8 + i, b * 8 + j))) return false; return true; };
  while (!clear(lx, ly)) lx--;
  const x = lx * 8 + 2, y = ly * 8 + 2;
  assert.equal(WR.canPlace(S, priv, x, y, 'AAAAAAAA'), 'no_right', '荒地要先認領');
  S.apply({ e: 'l', lx, ly, l: { ow: 'AAAAAAAA', co: ['CCCCCCCC'], n: '', use: '', at: 0 } });
  assert.equal(WR.canPlace(S, priv, x, y, 'AAAAAAAA'), '');
  assert.equal(WR.canPlace(S, priv, x, y, 'CCCCCCCC'), '', '被授權的人可以蓋');
  assert.equal(WR.canPlace(S, priv, x, y, 'BBBBBBBB'), 'no_right');
  S.apply({ e: 'o+', o: { id: 1, d: priv.id, x, y, r: 0, ow: 'CCCCCCCC', n: '', dt: {}, pd: {}, at: 0 } });
  assert.equal(WR.canPlace(S, priv, x, y, 'AAAAAAAA'), 'occupied');
  assert.ok(WR.canEdit(S, 'AAAAAAAA', S.objs.get(1)), '地主可以動自己地上的東西');
  assert.ok(!WR.canEdit(S, 'BBBBBBBB', S.objs.get(1)));
  assert.equal(S.solid(x, y), WR.solidDef(priv));
  assert.equal(WR.canPaint(S, 'AAAAAAAA', x + 1, y, 'water'), '');
  S.apply({ e: 't', x: x + 1, y, t: M.T.water });
  assert.ok(S.solid(x + 1, y), '鋪成水就不能走');
  assert.equal(WR.canPlace(S, priv, x + 1, y, 'AAAAAAAA'), 'terrain');
  S.apply({ e: 'o-', id: 1 });
  assert.equal(WR.canPlace(S, priv, x, y, 'AAAAAAAA'), '');
  assert.equal(WR.canPaint(S, 'AAAAAAAA', 20, 24, 'grass'), 'public_terrain');
});

test('功能設定只留素材宣告過的欄位', () => {
  const d = { fn: [{ type: 'sign' }, { type: 'light', on: false }, { type: 'portal', to: 'kart' }] };
  assert.deepEqual(WR.cleanData(d, { text: '  歡迎<b>光臨\u0007 ', on: 'yes', to: 'evil', hack: 1 }), { text: '歡迎b光臨', on: false, to: 'kart' });
  assert.deepEqual(WR.cleanData({ fn: [{ type: 'seat' }] }, { text: 'x' }), {});
  assert.equal(WR.cleanData({ fn: [{ type: 'sign' }] }, { text: 'x'.repeat(99) }).text.length, 40);
});
test('角色與圖塊圖檔尺寸', () => {
  const png = (f) => { const b = fs.readFileSync(path.join(root, 'art/town', f)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  assert.deepEqual(png('chars1.png'), [32 * 44, 32 * 10], '9 位角色＋小米，每列 4 方向 × 11 格（idle×2、走×4、跑×4、受擊），每格 32×32');
  const [w, h] = png('tiles.png');
  assert.equal(h, 32); assert.ok(w / 32 >= Math.max(...Object.values(M.T)) + 1, '圖塊數要涵蓋所有編號');
  for (const a of [M.T.water, M.T.sea]) assert.ok(!Object.values(M.T).includes(a + 1), '水、海的下一格是動畫第二格，不能拿去當別的地形');
});

test('建築與小物件都有像素圖', () => {
  for (const k of new Set([...M.buildings.map((b) => b.img), ...M.props.map((p) => p.k), 'xiaomi']))
    assert.ok(fs.existsSync(path.join(root, 'art/town', k + '.png')), `缺 art/town/${k}.png`);
});

test('道具、配方、採集點、怪物定義一致（前後端共用 items.js）', () => {
  const IT = global.Q.ITEMS, key = (k) => k === 'coins' || Object.hasOwn(IT.ITEMS, k);
  const icons = Object.values(IT.ITEMS).filter(d => d.icon);
  for (const d of icons) {
    assert.equal(d.ic, undefined);
    assert.match(d.icon, /^art\/world\/(?:gear\/)?[a-z_]+\.(svg|png)$/);
    assert.ok(fs.existsSync(path.join(root,d.icon)), d.n);
  }
  const ics = Object.values(IT.ITEMS).filter(d => !d.icon).map((d) => d.ic);
  assert.ok(ics.every(i => Number.isInteger(i) && i >= 0));
  assert.equal(new Set(ics).size, ics.length, '道具圖示格不重複'); assert.ok(Math.max(...ics) < 20, '圖示在 items.png 5×4 格內');
  for (const r of IT.RECIPES) for (const k of [...Object.keys(r.in), ...Object.keys(r.out)]) assert.ok(key(k), `配方 ${r.id} 的 ${k}`);
  for (const r of IT.RECIPES) if (r.out.coins || r.in.coins) assert.equal(r.at, 'shop', `${r.id}：用金幣買賣只能在商店`);
  for (const [id, N] of Object.entries(IT.NODES)) { for (const k in { ...N.give, ...N.more }) assert.ok(key(k), `採集點 ${id} 給 ${k}`); assert.ok(N.sp < 8 && (N.left === undefined || N.left < 8), `${id} 圖格`); if (N.need) assert.ok(Object.values(IT.ITEMS).some((d) => d.tool === N.need)); }
  for (const [id, m] of Object.entries(IT.MOBS)) for (const k in m.drop) assert.ok(key(k), `怪物 ${id} 掉 ${k}`);
  for (const it of ASSETS.packs.flatMap((p) => p.items)) assert.deepEqual(WR.checkDef(it), [], `${it.id} 的 cost／alt`);
});
test('採集點只長在野外、不在路上水裡、同一格前後端算出來一樣', () => {
  let n = 0;
  for (let y = WR.WORLD.y0; y < WR.WORLD.y1; y++) for (let x = WR.WORLD.x0; x < WR.WORLD.x1; x++) {
    const k = WR.nodeAt(x, y); if (!k) continue; n++;
    assert.ok(!WR.safeAt(x, y), `安全區裡不能有採集點 ${x},${y}`);
    assert.ok(!WR.SOLID_T.has(WR.baseTile(x, y)), `${x},${y} 長在擋路的地形上`);
    assert.equal(WR.nodeAt(x, y), k);
  }
  assert.ok(n > 500, `野外採集點太少：${n}`);
});

test('怪物生點：不在安全區、不跟採集點同格、新手區只有黏黏', () => {
  const M = global.Q.TOWN_MAP, c = {};
  for (let y = WR.WORLD.y0; y < WR.WORLD.y1; y++) for (let x = WR.WORLD.x0; x < WR.WORLD.x1; x++) {
    const k = WR.mobAt(x, y); if (!k) continue; c[k] = (c[k] || 0) + 1;
    assert.ok(global.Q.ITEMS.MOBS[k], k);
    assert.ok(!WR.safeAt(x, y), `安全區裡有怪 ${x},${y}`);
    assert.equal(WR.nodeAt(x, y), '', `${x},${y} 跟採集點同格`);
    const near = x >= -WR.SAFE - 14 && y >= -WR.SAFE - 14 && x < M.w + WR.SAFE + 14 && y < M.h + WR.SAFE + 14;
    if (near) assert.equal(k, 'slime', `新手區 ${x},${y} 只能是黏黏`);
  }
  for (const k of Object.keys(global.Q.ITEMS.MOBS)) assert.ok(c[k] > 3, `${k} 太少：${c[k]}`);
});
test('彰化地圖：北大肚溪、南濁水溪、西海、東八卦山都是未開放邊界，建地區地形不變', () => {
  const T = M.T;
  for (const x of [-60, 24, 100]) {   // 從辦公室往北走：先過河，再來就是未開放
    let y = 18; while (!WR.locked(x, y)) y--;
    assert.ok(y < -70 && y > -100, `北界在大肚溪附近 x=${x} y=${y}`);
    assert.ok([T.water, T.gravel].includes(WR.baseTile(x, y + 5)) || [T.water, T.gravel].includes(WR.baseTile(x, y + 3)), `北界前面是大肚溪 ${x}`);
    y = 18; while (!WR.locked(x, y)) y++;
    assert.ok(y > 220 && y < 264, `南界在濁水溪附近 x=${x} y=${y}`);
  }
  for (const y of [-40, 18, 150]) {
    let x = 24; while (WR.baseTile(x, y) !== T.sea) x--;
    assert.ok(x < -60 && x > -230, `西邊是海 y=${y} x=${x}`);
    x = 24; while (!WR.locked(x, y)) x++;
    assert.ok(x > 150 && x < 224, `東界在八卦山稜線 y=${y} x=${x}`);
    const h = WR.baseTile(x - 30, y + 4); assert.ok([T.hill, T.rock, T.hedge].includes(h), `稜線前是丘陵 y=${y}（${h}）`);
  }
  const S = WR.store(WR.registry(ASSETS));
  assert.equal(S.solid(24, -95), true, '未開放走不過去'); assert.equal(S.solid(-200, 18), true, '海走不過去');
  assert.equal(WR.zoneAt(24, 28), 'town'); assert.equal(WR.zoneAt(24, -95), 'locked');
  for (const p of WR.PLACES) { assert.ok(!WR.locked(p.x, p.y) && WR.safeAt(p.x, p.y), p.n + ' 要是開放的安全區'); assert.ok(!S.solid(p.x, p.y), p.n + ' 站得上去'); }
  // 建地區（舊世界範圍）：能認領的土地沒變、只有道路格會變成泥土路
  assert.ok(WR.lotInside(-7, -5) && !WR.lotInside(-9, 0) && !WR.lotInside(14, 0), '只有建地區能認領');
  for (let y = WR.OLD.y0 + 1; y < WR.OLD.y1 - 1; y += 3) for (let x = WR.OLD.x0 + 1; x < WR.OLD.x1 - 1; x += 3) assert.ok(!WR.locked(x, y) && WR.baseTile(x, y) !== T.sea, `建地區 ${x},${y} 不能是海或未開放`);
});
test('彰化跨半塊邊界有整數索引，舊探索紀錄以原座標保留', () => {
  require('../js/world/regions.js');
  const G = Q.regions.grid(WR.WORLD, WR.CH), ids = new Set();
  const [west, north] = WR.chunkOf(WR.WORLD.x0, WR.WORLD.y0);
  const [east, south] = WR.chunkOf(WR.WORLD.x1 - 1, WR.WORLD.y1 - 1);
  for (let y = north; y <= south; y++) for (let x = west; x <= east; x++) {
    const i = G.index(x, y);
    assert.ok(Number.isInteger(i) && i >= 0 && i < G.count);
    assert.ok(!ids.has(i)); ids.add(i);
  }
  assert.equal(ids.size, G.count);
  assert.equal(G.index(east + 1, north), -1);
  assert.equal(G.index(west, south + 1), -1);
  const old = new Uint8Array(84);
  old[233 >> 3] |= 1 << (233 & 7); // 1213d 的 (1,1) 舊資料
  const fog = G.fog(old, true);
  assert.equal(fog.has(1, 1), true);
  assert.equal(fog.has(1, 0), false);
  fog.add(west, north); fog.add(east, south);
  const again = G.fog(fog.bytes);
  assert.ok(again.has(west, north) && again.has(east, south) && again.has(1, 1));
  assert.ok(!again.has(east, north));
});

test('畫面超過 16 塊時分包、僅補漏、重連重抓', () => {
  require('../js/world/regions.js');
  const q = Q.regions.requests(), cells = Array.from({length: 20}, (_,i) => [i % 5, (i / 5 | 0) - 1]);
  const sent = [], flush = t => q.send(cells, t, batch => sent.push(batch));
  flush(0); assert.deepEqual(sent.map(a => a.length), [16, 4]);
  for (const c of sent.flat().slice(1)) q.received(...c);
  flush(200); assert.equal(sent.length, 2);
  flush(5000); assert.deepEqual(sent[2], [cells[0]]);
  q.received(...cells[0]); flush(12000); assert.equal(sent.length, 3);
  q.clear(); flush(13000); assert.deepEqual(sent.slice(3).flat(), cells);
});

test('原始世界徒步從廣場可到芳苑，建材商店已開放', () => {
  const W = WR.store(WR.registry(ASSETS)), dest = WR.PLACES.find(p => p.id === 'fangyuan');
  const queue = [M.spawn], seen = new Set([M.spawn.join(',')]);
  for (let i = 0; i < queue.length; i++) {
    const [x,y] = queue[i];
    if (x === dest.x && y === dest.y) break;
    for (const [a,b] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]) {
      const id = a + ',' + b;
      if (seen.has(id) || !WR.inWorld(a,b) || W.solid(a,b)) continue;
      seen.add(id); queue.push([a,b]);
    }
  }
  assert.ok(seen.has([dest.x,dest.y].join(',')));
  assert.equal(M.buildings.find(b => b.act === 'shop').state, 'open');
});

require('../js/world/highways.js');
require('../js/world/transit.js');
require('../js/world/contract.js');
require('../js/world/landmarks.js');
require('../js/world/geography.js');
require('../js/world/interior.js');

test('五條省道及聯絡道的每段都能通過，斜行不切過障礙', () => {
  const w = WR.store(WR.registry(ASSETS)), names = new Set();
  for (const [name, points] of Q.highways) {
    if (name.startsWith('台')) names.add(name);
    const seen = new Set();
    let [x,y] = points[0];
    for (const [u,v] of points.slice(1)) {
      const dx = Math.sign(u-x), dy = Math.sign(v-y);
      assert.ok(!dx || !dy || Math.abs(u-x) === Math.abs(v-y));
      while (x !== u || y !== v) {
        const where = name + ' ' + [x,y];
        assert.ok(!seen.has(x+','+y), '路線折返 ' + where);
        seen.add(x+','+y);
        assert.ok(Q.geography.at(w,x,y), where);
        assert.ok(!w.solid(x+dx,y) && !w.solid(x,y+dy), where);
        x += dx; y += dy;
      }
    }
    assert.ok(Q.geography.at(w,x,y), name);
  }
  assert.deepEqual([...names].sort(), ['台1','台14','台17','台19','台76']);
});

test('地標固定於公有或不可認領區域，舊建物門口、城鎮與地標彼此可達', () => {
  const w = WR.store(WR.registry(ASSETS)), geo = Q.geography;
  const queue = [M.spawn], seen = new Set([M.spawn.join(',')]);
  for (let i=0; i<queue.length; i++) {
    const [x,y] = queue[i];
    for (const [a,b] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]) {
      const id = a+','+b;
      if (seen.has(id) || w.solid(a,b)) continue;
      if (!WR.inTown(a,b) && !geo.at(w,a,b) && !WR.safeAt(a,b)) continue;
      seen.add(id); queue.push([a,b]);
    }
  }
  const all = [...WR.PLACES,...geo.places];
  assert.equal(new Set(all.map(p => p.id)).size, WR.PLACES.length + geo.places.length);
  assert.ok(geo.places.length >= 9);
  for (const p of all) assert.ok(seen.has(p.x+','+p.y), p.n);
  for (const b of geo.buildings) {
    assert.ok(seen.has(b.door.join(',')), b.n);
    if (!b.id) continue;
    assert.ok(fs.existsSync(path.join(root,'art/town',b.img)));
    for (const [x,y] of [...WR.cells(b,b.x,b.y), b.door]) {
      const lot = WR.lotOf(x,y);
      assert.ok(WR.isPublicLot(...lot) || !WR.lotInside(...lot), b.n);
      assert.notEqual(WR.canPaint(w,'any',x,y,'grass'), '', b.n);
      assert.notEqual(WR.canPlace(w,{pub:true},x,y,'any'), '', b.n);
    }
    assert.equal(geo.places.find(p=>p.id===b.id).x, b.door[0]);
  }
  const street = geo.landmarks.find(b => b.id === 'lukang-street');
  for (const [x,y] of WR.cells(street,street.x,street.y))
    assert.equal(geo.at(w,x,y),null);
});

test('道路避讓已認領土地及覆寫地形，釋出且還原後恢復', () => {
  const w = WR.store(WR.registry(ASSETS)), at = () => Q.geography.at(w,-32,17);
  const [lx,ly] = WR.lotOf(-32,17);
  assert.equal(at().name,'鹿港聯絡道');
  w.apply({e:'l', lx,ly,l:{ow:'me',co:[]}});
  assert.equal(at(),null);
  w.apply({e:'t',x:-32,y:17,t:WR.T.grass});
  w.apply({e:'l',lx,ly,l:null});
  assert.equal(at(),null);
  w.apply({e:'t',x:-32,y:17,t:null});
  assert.equal(at().name,'鹿港聯絡道');
});

test('載具清單只包含合法車種，個別核對數量', () => {
  const { ITEMS, VEHICLES, ownedVehicles } = Q.ITEMS;
  assert.deepEqual(VEHICLES,['bike','scooter','car']);
  assert.ok(ITEMS.car.speed > ITEMS.scooter.speed);
  assert.deepEqual(ownedVehicles({car:1,bike:1,scooter:0}),['bike','car']);
  assert.deepEqual(ownedVehicles({car:2}),[]);
  assert.ok(ITEMS.scooter.speed > ITEMS.bike.speed);
  assert.deepEqual(ownedVehicles(),[]);
  assert.deepEqual(ownedVehicles({bike:0,scooter:1,wood:1}),['scooter']);
  assert.deepEqual(ownedVehicles({bike:1,scooter:'1'}),['bike']);
  assert.deepEqual(ownedVehicles({bike:1,scooter:1,car:1}),VEHICLES);
});

for (const k of Q.ITEMS.VEHICLES) test(k+' 只能持有一台，無金幣可組裝且無法透過其他配方消耗', () => {
  const { ITEMS, RECIPES, CAT_ORDER } = Q.ITEMS;
  const vehicle = ITEMS[k];
  assert.equal(vehicle.cat,'vehicle');
  assert.ok(fs.existsSync(path.join(root,vehicle.icon)),vehicle.icon);
  assert.equal(CAT_ORDER[0],vehicle.cat);
  assert.ok(vehicle.speed > Number(/RUN = ([\d.]+)/.exec(fs.readFileSync(path.join(root,'js/town.js'),'utf8'))[1]));
  const ways = RECIPES.filter(r => r.out[k]);
  assert.equal(ways.length,2);
  assert.ok(ways.every(r => r.one && r.out[k]===1));
  assert.ok(ways.some(r => r.at==='shop' && r.in.coins>0));
  assert.ok(ways.some(r => !r.at && !r.in.coins && Object.keys(r.in).length>0));
  assert.ok(!RECIPES.some(r=>r.in[k]));
  assert.ok(!ASSETS.packs.flatMap(p=>p.items).some(d => d.cost?.[k] || d.alt?.[k]));
});

test('滿速行駛容許單包延遲，時間餘額不能逐包累積或轉給慢車', () => {
  const dt = WR.MOVE_INTERVAL;
  for (const k of Q.ITEMS.VEHICLES) {
    const speed = Q.ITEMS.ITEMS[k].speed;
    let credit = 0;
    for (let i=0; i<30; ++i) {
      // 第二包與第一包到達相差不到 40ms 時，伺服器會跳過第二包。
      const late = WR.vehicleBudget(speed,dt+.065,credit,speed*dt);
      const next = WR.vehicleBudget(speed,2*dt-.065,late.slack,speed*2*dt);
      assert.ok(late.valid && next.valid,k);
      credit = next.slack;
    }
    assert.ok(credit<1e-6);
    let saved = WR.vehicleBudget(speed,2,99,0).slack;
    assert.equal(saved,speed*dt);
    assert.equal(WR.vehicleBudget(speed,dt,99,speed*dt*2+.01).valid,false);
    let blocked = false;
    for (let i=0; i<10; i++) {
      const r = WR.vehicleBudget(speed,dt,saved,speed*dt*1.2);
      if (!r.valid) { blocked = true; break; }
      saved = r.slack;
    }
    assert.ok(blocked,k);
  }
});

test('彰化 26 鄉鎮市全部收錄且皆為開放安全區（含伸港）', () => {
  const townships = WR.PLACES.filter((p) => p.township);
  assert.equal(townships.length, 26);
  const names = new Set(townships.map((p) => p.sub || p.n));
  for (const want of ['彰化市','和美','伸港','線西','鹿港','福興','秀水','花壇','芬園','大村','員林','埔鹽','埔心','溪湖','永靖','社頭','田尾','北斗','田中','二水','二林','芳苑','埤頭','溪州','竹塘','大城']) {
    assert.ok(names.has(want), '缺少鄉鎮：' + want);
  }
  const S = WR.store(WR.registry(ASSETS));
  for (const p of townships) {
    assert.ok(!WR.locked(p.x, p.y) && WR.safeAt(p.x, p.y) && !S.solid(p.x, p.y), p.n);
  }
});

test('大肚溪僅允許指定 4 座道路橋梁通行至台中交界，橋外水域與鐵路橋擋人', () => {
  const S = WR.store(WR.registry(ASSETS));
  const roadBridges = WR.BRIDGES.filter((b) => !b.rail);
  const railBridges = WR.BRIDGES.filter((b) => b.rail);
  assert.equal(roadBridges.length, 4);
  assert.equal(railBridges.length, 1);
  for (const b of roadBridges) {
    const sp = WR.bridgeSpan(b);
    for (let y = sp.y0; y <= sp.y1; y++) assert.equal(S.solid(b.x, y), false, `${b.n} (${b.x},${y}) 應可通行`);
    assert.equal(WR.locked(b.x, sp.y0 - 2), true, `${b.n} 北端外應為台中未開放`);
    assert.equal(S.solid(b.x - 4, sp.mid), true, `${b.n} 旁河水不可通行`);
  }
  const rb = railBridges[0], rsp = WR.bridgeSpan(rb);
  assert.equal(S.solid(rb.x, rsp.mid), true, '鐵路橋不開放行人走上軌道');
});

test('台鐵 9 站（含集集線源泉站）與彰化客運／員林客運 6 線定時班車決定性運作且下車點可通行', () => {
  const TR = global.Q.TRANSIT, S = WR.store(WR.registry(ASSETS));
  assert.equal(TR.RAIL_STATIONS.length, 9);
  assert.equal(TR.ROUTES.filter((r) => r.kind === 'bus').length, 6);
  assert.equal(TR.ROUTES.filter((r) => r.kind === 'train').length, 2);
  const byId = Object.fromEntries(TR.ROUTES.map((r) => [r.id, r]));
  assert.equal(byId.bus_xihu.code, '6736', '溪湖二林線使用真實員林客運 6736 編號');
  assert.equal(byId.bus_xihu.livery, 'bus_yl', '6736 應使用員林客運藍白黃塗裝');
  assert.equal(byId.bus_hsr7.code, '7路', '高鐵彰化站使用真實 7 路高鐵快捷線');
  assert.equal(byId.bus_hsr7.livery, 'bus_hsr', '7 路應使用高鐵快捷橘白塗裝');
  for (const liv of ['bus', 'bus_yl', 'bus_hsr', 'train', 'train_jiji']) {
    for (const face of ['side', 'front', 'back']) {
      assert.ok(fs.existsSync(path.join(root, 'art/town', `${liv}-${face}.png`)), `缺塗裝圖 art/town/${liv}-${face}.png`);
    }
  }
  assert.equal(byId.train_jiji.livery, 'train_jiji', '集集線應使用觀光彩繪塗裝');
  for (const rk of ['bike', 'scooter', 'car']) {
    for (const face of ['side', 'front', 'back']) {
      assert.ok(fs.existsSync(path.join(root, 'art/world/ride', `${rk}_${face}.png`)), `缺載具四向圖 art/world/ride/${rk}_${face}.png`);
    }
  }
  assert.ok(Q.geography.landmarks.every((b) => b.img.endsWith('.png')), '全部地標皆應使用高細節像素 PNG');
  // 驗證 6900 鹿港王功線在芳苑段全程緊貼台17線道路（所有採樣點離道路格 <= 2 格）
  const r6900 = byId.bus_lukang;
  for (const [px, py] of r6900.pts.slice(2)) {
    let nearRoad = false;
    for (let dy = -2; dy <= 2 && !nearRoad; dy++) for (let dx = -2; dx <= 2 && !nearRoad; dx++) {
      if (Q.geography.at(S, px + dx, py + dy)) nearRoad = true;
    }
    assert.ok(nearRoad, `6900 路徑點 (${px},${py}) 偏離省道/聯絡道`);
  }
  const now = 1797140000000;
  const v1 = TR.vehiclesAt(now), v2 = TR.vehiclesAt(now);
  assert.equal(v1.length, v2.length);
  assert.ok(v1.length >= 16);
  assert.deepEqual(v1.map((v) => [v.id, v.x, v.y]), v2.map((v) => [v.id, v.x, v.y]));
  for (const v of v1) {
    assert.ok(TR.nearVehicle(v.kind, v.x, v.y, now, 1), v.id);
    const [ex, ey] = TR.alightPoint(v);
    assert.equal(S.solid(ex, ey), false, `${v.id} 下車點 (${ex},${ey}) 必須可站立`);
  }
  assert.ok(TR.nextAtStop('bus', now, 'bus').length >= 5, '彰化客運應有 5 條線班次');
  assert.ok(TR.nextAtStop('hsr', now, 'bus').some((a) => a.code === '7路'), '高鐵彰化站應有 7 路快捷班次');
  assert.ok(TR.nextAtStop('tra', now, 'train').length >= 2, '彰化火車站應有台鐵班次');
  assert.ok(TR.nextAtStop('tra_yuanquan', now, 'train').length >= 1, '源泉火車站應有集集線班次');
});

test('所有主要建築、住宅、扇形車庫、夜市、醫院診間、玻璃媽祖廟與火車站皆具備可進出室內空間與互動點', () => {
  const INT = global.Q.interior, TR = global.Q.TRANSIT;
  for (const id of ['hq', 'shop', 'temple', 'arcade', 'hall', 'museum', 'studio', 'home', 'hsr', 'lukang-street', 'sugar_factory', 'daodong', 'roundhouse', 'nightmarket', 'hospital', 'glass_temple', ...TR.RAIL_STATIONS.map((s) => s.id)]) {
    const r = INT.roomFor(id);
    assert.equal(INT.solid(r, r.spawn[0], r.spawn[1]), false, id + ' 出生點不能卡牆');
    assert.ok(r.spots.length >= 1, id + ' 要有室內互動點');
    const [ex, ey, ew] = r.exit;
    assert.equal(INT.atExit(r, ex + ew / 2, ey), true, id + ' 門墊要可離開');
  }
  const IT = global.Q.ITEMS;
  for (const k of ['iaxe', 'ipick', 'isickle', 'gaxe', 'gpick', 'gsword', 'helm_cap', 'shield_wood', 'shield_iron']) {
    assert.ok(IT.ITEMS[k] && fs.existsSync(path.join(root, IT.ITEMS[k].icon)), '缺少分級裝備圖 ' + k);
    assert.ok(IT.RECIPES.some((r) => r.out[k] === 1 && r.one === 1), '缺少裝備合成配方 ' + k);
  }
  assert.ok(fs.existsSync(path.join(root, 'art/world/vfx_hit.png')), '缺少受擊星爆圖');
  const lmIds = new Set(Q.geography.landmarks.map((b) => b.id));
  assert.ok(lmIds.size >= 110, '應收錄彰化 26 鄉鎮百大真實地標（目前 ' + lmIds.size + '）');
  for (const want of ['gas_yuanlin', 'gas_lukang', 'gas_shengang', 'lighthouse', 'sugar_factory', 'flower_garden', 'daodong', 'roundhouse', 'shunze_temple', 'tra_yuanquan', 'wanggong_bow_bridge', 'fangyuan_skywalk', 'lukang_shop_tea', 'lukang_shop_oyster']) {
    assert.ok(lmIds.has(want), '缺少彰化地標：' + want);
  }
});

test('各班次往返只能在實際停靠站搭乘，路邊招車僅限近身公車', () => {
  const tr = global.Q.TRANSIT;
  for (const route of tr.ROUTES) {
    const seen = new Set();
    for (const seg of route.segs) {
      const v = tr.vehicleById(route.id + '#0', (seg.t0 + seg.t1) * 500);
      if (seg.move) {
        assert.equal(tr.canBoard(v, v.x, v.y), route.kind === 'bus');
        assert.equal(tr.canBoard(v, v.x, v.y, v.nextStop.id), false);
        assert.equal(tr.canBoard(v, v.x + 8, v.y), false);
      } else {
        seen.add(v.stop.id);
        const [x,y] = v.stop.exit;
        assert.ok(tr.canBoard(v,x + .5,y + .5,v.stop.id));
        assert.equal(tr.canBoard(v,x + .5,y + .5,'wrong'),false);
        assert.equal(tr.canBoard(v,x + 30,y + 30,v.stop.id),false);
        assert.deepEqual(tr.alightPoint(v),v.stop.exit);
      }
    }
    assert.deepEqual(seen,new Set(route.stops.map(stop => stop.id)));
  }
});

test('手機時鐘快慢 1.4 秒時，班車沿校準後的單調時鐘前進', () => {
  const vm = require('node:vm'), source = fs.readFileSync(path.join(root,'js/world/transit.js'),'utf8');
  for (const skew of [-1400, 1400]) {
    let elapsed = 0;
    const origin = 1720000000500;
    const sandbox = { Date: { now: () => origin + elapsed + skew }, performance: { now: () => elapsed } };
    vm.runInNewContext(source,sandbox);
    const tr = sandbox.Q.TRANSIT;
    assert.equal(tr.now(),origin + skew);
    tr.syncTime(origin,elapsed);
    elapsed += 7100;
    assert.equal(tr.now(),origin + elapsed);
    assert.equal(JSON.stringify(tr.vehiclesAt()),JSON.stringify(global.Q.TRANSIT.vehiclesAt(origin + elapsed)));
  }
});

test('月台按路線方向持續換班，不漏停靠車，二水折返北上並可轉乘集集線', () => {
  const T = global.Q.TRANSIT;
  const menu = (id, ms) => T.nextAtStop(id, ms, undefined, true);
  assert.equal(menu('bus', 0).length, 5);
  const ershui = menu('tra_ershui', 0);
  assert.equal(ershui.length, 2);
  assert.match(ershui.find((a) => a.routeId === 'train_main').dirLabel, /^北上/);
  assert.match(ershui.find((a) => a.routeId === 'train_jiji').dirLabel, /^東行/);
  const ids = new Set(T.ROUTES.flatMap(r => r.stops.map(s => s.id)));
  const keys = rows => rows.map(a => [a.routeId, a.dirLabel]);
  for (const id of ids) {
    const order = keys(menu(id, 0));
    for (let ms = 0; ms < 150000; ms += 1000) {
      const rows = menu(id, ms);
      assert.deepEqual(keys(rows), order);
      const active = rows.filter(a => a.atPlatform).map(a => a.vid).sort();
      assert.deepEqual(active, T.vehiclesAt(ms).filter(v => v.stop?.id === id).map(v => v.id).sort());
    }
  }
});
