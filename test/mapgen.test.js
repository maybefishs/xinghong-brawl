const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/town-map.js');
require('../js/world/items.js');
require('../js/world/rules.js');
require('../js/world/transit.js');
require('../js/world/contract.js');
require('../js/world/landmarks.js');
require('../js/world/mapgen.js');

const { WR: R, LANDMARKS: L, MAPGEN: G } = global.Q;
const defs = { block: { w: 2, h: 2 }, floor: { layer: 'floor', pub: true } };
const world = () => R.store(defs);

test('台灣多區地理登錄與三態探索分離，所有預備擴張區域皆通過地標政策預檢', () => {
  assert.deepEqual(G.LAYER_ORDER, ['geo', 'nature', 'protected', 'mods']);
  assert.equal(G.REGIONS.length, 4);
  assert.equal(G.getRegion('changhua').state, 'open');
  assert.equal(G.regionState('changhua', false), 'unexplored');
  assert.equal(G.regionState('changhua', new Set(['changhua'])), 'explored');
  assert.equal(G.regionState('taichung_south', true), 'locked');
  assert.equal(G.regionState('unknown_county', true), 'locked');

  // 真實地標隨區域開放即存在，不受個人迷霧影響
  const chLandmarks = G.regionLandmarks('changhua');
  assert.equal(chLandmarks.length, 112);
  assert.equal(G.regionLandmarks('taichung_south').length, 0);

  // 所有鄰接預備區域皆通過 auditRegion 與邊界不重疊檢核
  const w = world();
  for (const reg of G.REGIONS) {
    if (reg.id === 'changhua') continue;
    const audit = L.auditRegion(reg, w);
    assert.equal(audit.ok, true, reg.id + ': ' + JSON.stringify(audit.issues));
    const exp = G.validateRegionExpansion({ ...reg, allowExistingId: true }, w);
    assert.equal(exp.ok, true, reg.id + ': ' + JSON.stringify(exp.issues));
  }

  // 重疊現有區域或重複 ID 的非法擴張必須被拒絕
  const dup = G.validateRegionExpansion({
    id: 'taichung_south', seed: 99, version: 1, source: 'test',
    entry: [20, 24], bounds: { x0: -200, y0: -200, x1: 0, y1: 0 }
  }, w);
  assert.equal(dup.ok, false);
  assert.ok(dup.issues.includes('duplicate-region-id'));
  assert.ok(dup.issues.includes('overlaps-region:changhua'));
});

test('四層合成順序具決定性，自然層絕不覆寫 OLD 建地、道路與受保護地標', () => {
  const w = world();
  // OLD 建地內自然裝飾強制抑制，保留原有地形
  const oldCell = G.sampleCell(20, 24, w);
  assert.equal(oldCell.geo.inOld, true);
  assert.equal(oldCell.nature.suppressed, true);
  assert.equal(oldCell.nature.decor, '');

  // 受保護地標與入口保持 L2 保護資訊，自然層強制抑制
  const traDoor = G.sampleCell(7, 9, w);
  assert.equal(traDoor.protected.id, 'tra');
  assert.equal(traDoor.protected.isDoor, true);
  assert.equal(traDoor.nature.suppressed, true);

  // 野外非 OLD 區域具備固定種子程序化自然細節且多次查詢完全一致
  let decorCount = 0;
  for (let y = 120; y < 152; y++) {
    for (let x = -110; x < -78; x++) {
      const a = G.sampleCell(x, y, w);
      const b = G.sampleCell(x, y, w);
      assert.deepEqual(a, b);
      if (a.nature.decor) decorCount++;
    }
  }
  assert.ok(decorCount > 20, 'expected procedural nature decor in wilderness, got ' + decorCount);
});

test('chunk 按需合成保留玩家合法覆寫、擋下受保護格異常覆寫，且內容雜湊隨變更更新', () => {
  const w = world();
  const c0 = G.composeChunk(-2, 0, w); // x=-32..-17, y=0..15 (含自由開發可建地)
  assert.equal(c0.size, 16);
  assert.equal(c0.tiles.length, 256);
  assert.match(c0.hash, /^[a-f0-9]{8}$/);
  assert.deepEqual(c0.blockedMods, []);

  // 合法鋪面於自由開發格 (-32,0) 生效並改變 chunk hash
  w.apply({ e: 't', x: -32, y: 0, t: R.T.plaza });
  const c1 = G.composeChunk(-2, 0, w);
  assert.equal(c1.tiles[0], R.T.plaza);
  assert.notEqual(c1.hash, c0.hash);

  // 若舊存檔異常寫入受保護地標入口 (24,11 民生地下道)，L3 必須標記 protectedBlocked 且保留原地理底圖
  const cProtBefore = G.composeChunk(1, 0, w);
  w.apply({ e: 't', x: 24, y: 11, t: R.T.water });
  const cProtAfter = G.composeChunk(1, 0, w);
  assert.ok(cProtAfter.blockedMods.includes('24,11'));
  assert.equal(cProtAfter.tiles[11 * 16 + (24 - 16)], cProtBefore.tiles[11 * 16 + (24 - 16)]);
});
