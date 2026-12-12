// 星鴻物語地圖檢查：node --test test/town.test.js
// 前後端地圖大小一致、出生點可走、每棟建築的門都走得到、圖檔尺寸符合程式切格。
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
global.window = global;
require(path.join(root, 'js/town-map.js'));
const M = global.Q.TOWN_MAP;

test('前端地圖大小、出生點與後端 TOWN 一致', () => {
  const src = fs.readFileSync(path.join(root, 'relay-worker/worker.js'), 'utf8');
  const m = /const TOWN = \{ w: (\d+), h: (\d+), spawn: \[(\d+), (\d+)\], speed: ([\d.]+) \}/.exec(src);
  assert.ok(m, '找不到 worker.js 的 TOWN');
  assert.deepEqual([+m[1], +m[2], +m[3], +m[4]], [M.w, M.h, ...M.spawn]);
  const town = fs.readFileSync(path.join(root, 'js/town.js'), 'utf8');
  assert.equal(+/SPEED = ([\d.]+)/.exec(town)[1], +m[5], '客戶端走路速度要和伺服器防瞬移的速度一致');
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

test('地圖外框全擋住（走不出去）', () => {
  for (let x = 0; x < M.w; x++) { assert.equal(M.solid[x], 1); assert.equal(M.solid[(M.h - 1) * M.w + x], 1); }
  for (let y = 0; y < M.h; y++) { assert.equal(M.solid[y * M.w], 1); assert.equal(M.solid[y * M.w + M.w - 1], 1); }
});

test('角色與圖塊圖檔尺寸', () => {
  const png = (f) => { const b = fs.readFileSync(path.join(root, 'art/town', f)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  assert.deepEqual(png('chars.png'), [64 * 12, 64 * 10], '9 位角色＋小米，每列 4 方向 × 3 格，每格 64×64');
  const [w, h] = png('tiles.png');
  assert.equal(h, 32); assert.ok(w / 32 > Math.max(...Object.values(M.T)) + 1, '圖塊數要涵蓋所有編號（水有 2 格動畫）');
});

test('建築與小物件都有像素圖', () => {
  for (const k of new Set([...M.buildings.map((b) => b.img), ...M.props.map((p) => p.k), 'xiaomi']))
    assert.ok(fs.existsSync(path.join(root, 'art/town', k + '.png')), `缺 art/town/${k}.png`);
});
