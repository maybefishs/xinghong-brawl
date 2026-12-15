// world/mapgen.js — 四層地理與程序化地圖合成器（DOM 無依賴，瀏覽器與 Worker 共用）。
// 嚴格依 LANDMARK_POLICY.md 順序：L0 固定地理底圖 → L1 固定種子自然層 → L2 受保護設施與地標 → L3 玩家永久修改。
(function (G) {
  'use strict';
  const Q = G.Q = G.Q || {};
  const M = Q.TOWN_MAP, R = Q.WR, L = Q.LANDMARKS;
  if (!M || !R || !L) throw new Error('mapgen.js requires town-map, rules, and landmarks');

  const LAYER_ORDER = Object.freeze(['geo', 'nature', 'protected', 'mods']);

  // 台灣多區地理基礎登錄表：彰化為現行開放區，鄰接縣市採固定種子／版本／真實通道預備，不改動既有座標與 OLD 建地。
  const REGIONS = Object.freeze([
    Object.freeze({
      id: 'changhua',
      name: '彰化縣',
      state: 'open',
      seed: 20261213,
      version: 4,
      source: 'docs/world-art/changhua-landmarks-audit.md',
      entry: Object.freeze([...M.spawn]),
      bounds: Object.freeze({ ...R.WORLD }),
      connects: Object.freeze(['taichung_south', 'nantou_west', 'yunlin_north']),
      anchors: Object.freeze({
        northRiver: '大肚溪', southRiver: '濁水溪', westCoast: '台灣海峽', eastRange: '八卦山脈',
        roads: Object.freeze(['台1', '台14', '台17', '台19', '台76']),
        rails: Object.freeze(['縱貫線南段', '集集線'])
      })
    }),
    Object.freeze({
      id: 'taichung_south',
      name: '南台中走廊（大肚／烏日／霧峰）',
      state: 'locked',
      seed: 20261220,
      version: 1,
      source: 'docs/world-art/taiwan-region-architecture.md#taichung_south',
      entry: Object.freeze([-28, -78]),
      bounds: Object.freeze({ x0: -240, y0: -264, x1: 224, y1: -104 }),
      connects: Object.freeze(['changhua']),
      anchors: Object.freeze({
        southRiver: '大肚溪',
        bridges: Object.freeze(['dadu_hemei', 'zhongzhang', 'dadu_bridge', 'xiwei_bridge']),
        roads: Object.freeze(['台1', '台17', '台61']),
        rails: Object.freeze(['縱貫線山線', '縱貫線海線'])
      })
    }),
    Object.freeze({
      id: 'nantou_west',
      name: '西南投麓（草屯／南投／名間）',
      state: 'locked',
      seed: 20261221,
      version: 1,
      source: 'docs/world-art/taiwan-region-architecture.md#nantou_west',
      entry: Object.freeze([104, 215]),
      bounds: Object.freeze({ x0: 224, y0: -104, x1: 448, y1: 264 }),
      connects: Object.freeze(['changhua']),
      anchors: Object.freeze({
        westRange: '八卦山脈',
        roads: Object.freeze(['台14', '台3']),
        rails: Object.freeze(['集集線'])
      })
    }),
    Object.freeze({
      id: 'yunlin_north',
      name: '北雲林平原（西螺／二崙／林內）',
      state: 'locked',
      seed: 20261222,
      version: 1,
      source: 'docs/world-art/taiwan-region-architecture.md#yunlin_north',
      entry: Object.freeze([12, 210]),
      bounds: Object.freeze({ x0: -240, y0: 264, x1: 224, y1: 424 }),
      connects: Object.freeze(['changhua']),
      anchors: Object.freeze({
        northRiver: '濁水溪',
        roads: Object.freeze(['台1', '台19', '台61']),
        rails: Object.freeze(['縱貫線南段'])
      })
    })
  ]);

  const inOld = (x, y) => x >= R.OLD.x0 && y >= R.OLD.y0 && x < R.OLD.x1 && y < R.OLD.y1;
  const regionById = new Map(REGIONS.map(r => [r.id, r]));
  const getRegion = id => regionById.get(id) || null;
  const regionAt = (x, y) => {
    if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
    for (const r of REGIONS) {
      const b = r.bounds;
      if (x >= b.x0 && x < b.x1 && y >= b.y0 && y < b.y1) return r;
    }
    return null;
  };

  // 區域三態：locked（未開放）／unexplored（已開放未探索）／explored（已探索）。探索只影響個人揭露。
  function regionState(regionId, seen) {
    const r = getRegion(regionId);
    if (!r || r.state !== 'open') return 'locked';
    const visited = typeof seen === 'function' ? !!seen(r) : typeof seen === 'boolean' ? seen : !!seen?.has?.(regionId);
    return visited ? 'explored' : 'unexplored';
  }

  // 真實地標隨區域開放即存在，不因個人探索迷霧或進度增減。
  function regionLandmarks(regionId) {
    const r = getRegion(regionId);
    if (!r || r.state !== 'open') return Object.freeze([]);
    const b = r.bounds;
    return Object.freeze(L.list.filter(lm => lm.x >= b.x0 && lm.x < b.x1 && lm.y >= b.y0 && lm.y < b.y1));
  }

  // 決定性雜湊（0..1），用於固定種子程序化自然層，不依賴 Math.random 或時鐘。
  function hash01(x, y, seed, salt) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) +
      Math.imul((seed ^ (salt * 1013904223)) | 0, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  // L1：固定種子程序化自然層（僅在非 OLD 建地區、非保護格、非道路橋梁上提供生態細節）。
  const BIOME_DECOR = Object.freeze({
    coast: ['reed', 'shell', 'ripple', 'pebble'],
    mountain: ['bamboo', 'fern', 'moss_rock', 'blossom'],
    river: ['cattail', 'pebble', 'clover', 'ripple'],
    plain: ['rice_tuft', 'wildflower', 'clover', 'grass_tuft']
  });
  function sampleNature(x, y, region) {
    const reg = region || regionAt(x, y) || REGIONS[0];
    const seed = (reg.seed ^ Math.imul(reg.version, 2654435761)) >>> 0;
    const inChanghua = reg.id === 'changhua' && R.inWorld(x, y);
    const biome = inChanghua ? R.biome(x, y) : 'plain';
    const moisture = Number(hash01(x, y, seed, 1).toFixed(3));
    const elevation = Number(hash01(x, y, seed, 2).toFixed(3));
    if (!inChanghua || inOld(x, y) || L.reserved(x, y) || R.bridgeAt(x, y)) {
      return Object.freeze({ biome, decor: '', node: '', moisture, elevation, suppressed: true });
    }
    const base = R.baseTile(x, y);
    const node = R.nodeAt(x, y) || '';
    const isNaturalGround = base === R.T.grass || base === R.T.grass2 || base === R.T.flower ||
      base === R.T.paddy || base === R.T.hill || base === R.T.sand || base === R.T.gravel;
    let decor = '';
    if (isNaturalGround && !node) {
      const roll = hash01(x, y, seed, 3);
      if (roll < 0.14) {
        const pool = BIOME_DECOR[biome] || BIOME_DECOR.plain;
        decor = pool[Math.floor(hash01(x, y, seed, 4) * pool.length)];
      }
    }
    return Object.freeze({ biome, decor, node, moisture, elevation, suppressed: false });
  }

  // 單格四層決定性合成（純只讀，不變更 store）。
  function sampleCell(x, y, store) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || !R.inWorld(x, y)) return null;
    const baseTile = R.baseTile(x, y);
    const zone = L.zone(x, y);
    const region = regionAt(x, y);
    const geo = Object.freeze({
      tile: baseTile, zone, inOld: inOld(x, y), locked: R.locked(x, y),
      coreTerrain: R.coreTerrain(x, y), bridge: R.bridgeAt(x, y)?.id || ''
    });
    const nature = sampleNature(x, y, region);
    const lm = L.at(x, y);
    const prot = lm
      ? Object.freeze({ id: lm.id, origin: lm.origin, zone: lm.zone, ground: !!lm.ground, isDoor: lm.door[0] === x && lm.door[1] === y })
      : null;
    const cellKey = x + ',' + y;
    const tileOverride = store?.tiles?.has?.(cellKey) ? store.tiles.get(cellKey) : null;
    const protectedBlocked = tileOverride !== null && L.reserved(x, y);
    const effectiveTile = (tileOverride !== null && !protectedBlocked && typeof tileOverride === 'number') ? tileOverride : baseTile;
    const [lx, ly] = R.lotOf(x, y);
    const lot = store?.lot ? store.lot(lx, ly) : (store?.lots?.get?.(R.lotKey(lx, ly)) || null);
    const mods = Object.freeze({
      tileOverride: protectedBlocked ? null : tileOverride,
      protectedBlocked,
      lotOwner: lot?.ow || ''
    });
    return Object.freeze({ x, y, region: region?.id || '', tile: effectiveTile, geo, nature, protected: prot, mods });
  }

  // 16×16 chunk 按需合成（對應 WR.CH），並產出內容雜湊供前端快取重用。
  function composeChunk(cx, cy, store) {
    if (!Number.isInteger(cx) || !Number.isInteger(cy)) return null;
    const x0 = cx * R.CH, y0 = cy * R.CH;
    const tiles = new Uint8Array(R.CH * R.CH);
    const decor = [];
    const landmarks = new Map();
    const blockedMods = [];
    let hash = 2166136261;
    for (let dy = 0; dy < R.CH; dy++) {
      for (let dx = 0; dx < R.CH; dx++) {
        const x = x0 + dx, y = y0 + dy;
        const cell = sampleCell(x, y, store);
        const t = cell ? cell.tile : R.T.sea;
        tiles[dy * R.CH + dx] = t;
        hash = Math.imul(hash ^ t, 16777619) >>> 0;
        if (cell?.nature.decor) {
          decor.push(Object.freeze({ x, y, kind: cell.nature.decor, biome: cell.nature.biome }));
          hash = Math.imul(hash ^ cell.nature.decor.charCodeAt(0), 16777619) >>> 0;
        }
        if (cell?.protected && !landmarks.has(cell.protected.id)) {
          landmarks.set(cell.protected.id, cell.protected);
          hash = Math.imul(hash ^ cell.protected.id.length, 16777619) >>> 0;
        }
        if (cell?.mods.protectedBlocked) blockedMods.push(x + ',' + y);
      }
    }
    const objs = [];
    if (store?.objs) {
      for (const o of store.objs.values()) {
        if (o.x >= x0 && o.x < x0 + R.CH && o.y >= y0 && o.y < y0 + R.CH) {
          objs.push(o);
          hash = Math.imul(hash ^ (o.id | 0), 16777619) >>> 0;
        }
      }
    }
    return Object.freeze({
      cx, cy, x0, y0, size: R.CH,
      layers: LAYER_ORDER,
      tiles,
      decor: Object.freeze(decor),
      landmarks: Object.freeze([...landmarks.values()]),
      objs: Object.freeze(objs),
      blockedMods: Object.freeze(blockedMods),
      hash: hash.toString(16).padStart(8, '0')
    });
  }

  // 跨區擴張完整預檢：結合 Q.LANDMARKS.auditRegion、區域 ID 唯一性與邊界重疊檢查。
  function validateRegionExpansion(spec, store) {
    const base = L.auditRegion(spec, store);
    const issues = [...base.issues];
    if (spec && typeof spec === 'object') {
      if (typeof spec.id === 'string' && regionById.has(spec.id) && !spec.allowExistingId) {
        issues.push('duplicate-region-id');
      }
      if (spec.bounds && [spec.bounds.x0, spec.bounds.y0, spec.bounds.x1, spec.bounds.y1].every(Number.isInteger)) {
        const b = spec.bounds;
        for (const existing of REGIONS) {
          if (existing.id === spec.id) continue;
          const e = existing.bounds;
          if (b.x0 < e.x1 && b.x1 > e.x0 && b.y0 < e.y1 && b.y1 > e.y0) {
            issues.push('overlaps-region:' + existing.id);
          }
        }
      }
    }
    return Object.freeze({ ok: issues.length === 0, issues: Object.freeze(issues) });
  }

  Q.MAPGEN = Object.freeze({
    LAYER_ORDER, REGIONS, getRegion, regionAt, regionState, regionLandmarks,
    sampleNature, sampleCell, composeChunk, validateRegionExpansion
  });
})(typeof window !== 'undefined' ? window : globalThis);
