// world/transit.js — 彰化真實台鐵路線、車站與彰化客運定時班車（前後端共用，依統一時間決定性算出車班位置）。
// 瀏覽器：<script> 載入於 window.Q.TRANSIT；worker：import 於 globalThis.Q.TRANSIT。
// 不改資料庫、不另增封包：乘客上車後沿用既有 mv 移動封包（ride: 'bus' | 'train'），伺服器比對班車位置與速限。
(function (G) {
  const Q = G.Q = G.Q || {};

  // ===== 台鐵彰化真實路線（北起大肚溪鐵路橋／台中追分成功交界 → 彰化 → 花壇 → 大村 → 員林 → 永靖 → 社頭 → 田中 → 二水 → 濁水溪）=====
  // 彰化段由北跨過大肚溪鐵路橋 (29,-82)，於民生地下道 (23..24, 5) 上方立體跨越，再進彰化火車站北側 (7, 5)。
  const RAIL_MAIN = [
    [29, -82], [29, -70], [29, 5], [24, 5], [7, 5],
    [3, 5], [3, 17], [3, 35], [14, 46], [26, 58], [35, 68],
    [44, 77], [55, 93], [56, 110], [49, 134], [62, 146], [74, 154],
    [66, 166], [56, 178], [72, 194], [88, 206], [96, 212], [98, 228],
  ];
  // 集集線支線（二水 → 源泉 → 南投集集邊界）
  const RAIL_JIJI = [[96, 212], [103, 215], [118, 218], [144, 218]];

  const RAIL_STATIONS = [
    { id: 'tra', n: '彰化火車站', area: '彰化市', x: 7, y: 5, exit: [7, 9], main: 1 },
    { id: 'tra_huatan', n: '花壇火車站', area: '花壇鄉', x: 35, y: 68, exit: [33, 68] },
    { id: 'tra_dacun', n: '大村火車站', area: '大村鄉', x: 55, y: 93, exit: [53, 93] },
    { id: 'tra_yuanlin', n: '員林火車站', area: '員林市', x: 56, y: 110, exit: [54, 110], main: 1 },
    { id: 'tra_yongjing', n: '永靖火車站', area: '永靖鄉', x: 49, y: 134, exit: [47, 134] },
    { id: 'tra_shetou', n: '社頭火車站', area: '社頭鄉', x: 74, y: 154, exit: [74, 154] },
    { id: 'tra_tianzhong', n: '田中火車站', area: '田中鎮', x: 56, y: 178, exit: [54, 178], main: 1 },
    { id: 'tra_ershui', n: '二水火車站', area: '二水鄉', x: 96, y: 212, exit: [96, 212], main: 1 },
    { id: 'tra_yuanquan', n: '源泉火車站（集集線）', area: '二水鄉', x: 103, y: 215, exit: [103, 215] },
  ];

  // ===== 彰化客運、員林客運與台鐵班車路線定義（速度單位：格/秒；對齊真實路線編號與省道折線）=====
  const SPEED = { bus: 13.5, train: 18 };
  const RAW_ROUTES = [
    {
      id: 'bus_lukang', kind: 'bus', code: '6900', n: '彰化客運 6900 鹿港王功線', color: '#f5a623', count: 3, dwell: 5,
      pts: [
        [10, 17], [0, 17], [-78, 17], [-83, 21], [-86, 27], [-86, 40], [-86, 47],
        [-94, 53], [-98, 55], [-108, 65], [-109, 71], [-118, 80], [-120, 87],
        [-129, 97], [-129, 105], [-128, 110],
        [-135, 114], [-137, 115], [-137, 119], [-141, 120], [-144, 124], [-146, 129],
        [-153, 136], [-157, 142], [-157, 147], [-161, 151], [-163, 150], [-170, 150],
      ],
      stops: [
        { id: 'bus', n: '彰化客運', pt: 0, exit: [10, 17] },
        { id: 'lukang-street', n: '鹿港老街', pt: 2, exit: [-78, 17] },
        { id: 'fuxing', n: '福興', pt: 5, exit: [-86, 40] },
        { id: 'fangyuan', n: '芳苑', pt: 15, exit: [-128, 110] },
        { id: 'wanggong', n: '王功', pt: 27, exit: [-170, 150] },
      ],
    },
    {
      id: 'bus_north', kind: 'bus', code: '6904', n: '彰化客運 6904 和美伸港線', color: '#3bc47d', count: 2, dwell: 5,
      pts: [[10, 17], [0, 17], [-40, 17], [-40, -58], [-28, -58], [-28, -78]],
      stops: [
        { id: 'bus', n: '彰化客運', pt: 0, exit: [10, 17] },
        { id: 'hemei', n: '和美', pt: 3, exit: [-40, -58] },
        { id: 'dadu_hemei', n: '大肚和美橋', pt: 5, exit: [-28, -78] },
      ],
    },
    {
      id: 'bus_coast', kind: 'bus', code: '6906', n: '彰化客運 6906 線西伸港線', color: '#39a7e0', count: 2, dwell: 5,
      pts: [
        [10, 17], [0, 17], [-78, 17], [-78, 14], [-68, 4], [-68, 0], [-69, -8],
        [-75, -14], [-75, -22], [-74, -23], [-74, -31], [-73, -32], [-68, -40],
        [-64, -45], [-60, -52], [-56, -64], [-56, -78],
      ],
      stops: [
        { id: 'bus', n: '彰化客運', pt: 0, exit: [10, 17] },
        { id: 'lukang', n: '鹿港', pt: 2, exit: [-78, 17] },
        { id: 'xianxi', n: '線西', pt: 11, exit: [-73, -32] },
        { id: 'shengang', n: '伸港', pt: 15, exit: [-56, -64] },
        { id: 'zhongzhang', n: '中彰大橋', pt: 16, exit: [-56, -78] },
      ],
    },
    {
      id: 'bus_south', kind: 'bus', code: '6912', n: '彰化客運 6912 彰化員林線', color: '#eb5e55', count: 2, dwell: 5,
      pts: [
        [10, 17], [23, 17], [23, 35], [22, 49], [24, 55], [30, 64], [33, 68],
        [42, 78], [42, 83], [49, 89], [53, 93], [55, 98], [54, 110],
      ],
      stops: [
        { id: 'bus', n: '彰化客運', pt: 0, exit: [10, 17] },
        { id: 'huatan', n: '花壇', pt: 6, exit: [33, 68] },
        { id: 'dacun', n: '大村', pt: 10, exit: [53, 93] },
        { id: 'yuanlin', n: '員林', pt: 12, exit: [54, 110] },
      ],
    },
    {
      id: 'bus_hsr7', kind: 'bus', livery: 'bus_hsr', code: '7路', n: '彰化客運 7 路高鐵快捷線', color: '#ff7b47', count: 2, dwell: 5,
      pts: [
        [54, 110], [54, 119], [50, 124], [48, 130], [47, 134], [42, 142], [41, 148],
        [34, 156], [34, 158], [30, 166], [26, 174], [24, 178], [47, 178], [54, 178],
      ],
      stops: [
        { id: 'yuanlin', n: '員林', pt: 0, exit: [54, 110] },
        { id: 'yongjing', n: '永靖', pt: 4, exit: [47, 134] },
        { id: 'tianwei', n: '田尾', pt: 8, exit: [34, 158] },
        { id: 'beidou', n: '北斗', pt: 11, exit: [24, 178] },
        { id: 'hsr', n: '高鐵彰化站', pt: 12, exit: [47, 178] },
        { id: 'tianzhong', n: '田中', pt: 13, exit: [54, 178] },
      ],
    },
    {
      id: 'bus_xihu', kind: 'bus', livery: 'bus_yl', code: '6736', n: '員林客運 6736 彰化溪湖二林線', color: '#3b82f6', count: 2, dwell: 5,
      pts: [
        [10, 17], [0, 17], [-3, 18], [-17, 32], [-18, 37], [-24, 43], [-28, 48],
        [-30, 53], [-39, 61], [-39, 70], [-44, 76], [-44, 82], [-44, 96], [-42, 98],
        [-40, 108], [-40, 110], [-39, 113], [-39, 128], [-40, 137], [-36, 141],
        [-36, 156], [-30, 162], [-28, 167], [-28, 178], [-96, 178],
      ],
      stops: [
        { id: 'bus', n: '彰化客運', pt: 0, exit: [10, 17] },
        { id: 'xiushui', n: '秀水', pt: 6, exit: [-28, 48] },
        { id: 'puyan', n: '埔鹽', pt: 11, exit: [-44, 82] },
        { id: 'xihu', n: '溪湖', pt: 15, exit: [-40, 110] },
        { id: 'pitou', n: '埤頭', pt: 23, exit: [-28, 178] },
        { id: 'erlin', n: '二林', pt: 24, exit: [-96, 178] },
      ],
    },
    {
      id: 'train_main', kind: 'train', code: '區間車', n: '台鐵縱貫線區間車', color: '#2b6cb0', count: 4, dwell: 6,
      pts: RAIL_MAIN.slice(1, -1),   // 大肚溪鐵路橋南側 (29,-70) → 彰化 → 花壇 → 大村 → 員林 → 永靖 → 社頭 → 田中 → 二水
      stops: [
        { id: 'tra', n: '彰化火車站', pt: 3, exit: [7, 9] },
        { id: 'tra_huatan', n: '花壇火車站', pt: 9, exit: [33, 68] },
        { id: 'tra_dacun', n: '大村火車站', pt: 11, exit: [53, 93] },
        { id: 'tra_yuanlin', n: '員林火車站', pt: 12, exit: [54, 110] },
        { id: 'tra_yongjing', n: '永靖火車站', pt: 13, exit: [47, 134] },
        { id: 'tra_shetou', n: '社頭火車站', pt: 15, exit: [74, 154] },
        { id: 'tra_tianzhong', n: '田中火車站', pt: 17, exit: [54, 178] },
        { id: 'tra_ershui', n: '二水火車站', pt: 20, exit: [96, 212] },
      ],
    },
    {
      id: 'train_jiji', kind: 'train', livery: 'train_jiji', code: '集集線', n: '台鐵集集線區間車', color: '#2f9e68', count: 1, dwell: 6,
      pts: [[96, 212], [103, 215], [118, 218], [136, 218]],
      stops: [
        { id: 'tra_ershui', n: '二水火車站', pt: 0, exit: [96, 212] },
        { id: 'tra_yuanquan', n: '源泉火車站', pt: 1, exit: [103, 215] },
      ],
    },
  ];

  // 把每條路線編譯成「往返閉環時間段」：每段是移動（move）或停靠（dwell），支援 O(段數) 決定性查詢
  function compileRoute(raw) {
    const spd = SPEED[raw.kind], pts = raw.pts;
    const stopByPt = new Map(raw.stops.map((s) => [s.pt, s]));
    const segs = [];
    let t = 0;
    const addLeg = (indices, dir) => {
      for (let k = 0; k < indices.length; k++) {
        const i = indices[k];
        const st = stopByPt.get(i);
        if (st) {
          const prev = indices[Math.max(0, k - 1)], next = indices[Math.min(indices.length - 1, k + 1)];
          const d = dirOf(pts[next][0] - pts[prev][0], pts[next][1] - pts[prev][1]);
          segs.push({ t0: t, t1: t + raw.dwell, move: false, x: pts[i][0] + 0.5, y: pts[i][1] + 0.5, d, dir, stop: st });
          t += raw.dwell;
        }
        if (k < indices.length - 1) {
          const [x0, y0] = pts[i], [x1, y1] = pts[indices[k + 1]];
          const dist = Math.hypot(x1 - x0, y1 - y0);
          const dur = Math.max(0.05, dist / spd);
          segs.push({ t0: t, t1: t + dur, move: true, x0: x0 + 0.5, y0: y0 + 0.5, x1: x1 + 0.5, y1: y1 + 0.5, d: dirOf(x1 - x0, y1 - y0), dir });
          t += dur;
        }
      }
    };
    const fwd = pts.map((_, i) => i);
    const bwd = pts.map((_, i) => pts.length - 1 - i).slice(1, -1);
    addLeg(fwd, 1);
    if (bwd.length) {
      // 折返從終點開始走回起點
      const back = [pts.length - 1, ...bwd, 0];
      for (let k = 0; k < back.length; k++) {
        const i = back[k];
        if (k > 0 && k < back.length - 1) {
          const st = stopByPt.get(i);
          if (st) {
            const prev = back[k - 1], next = back[k + 1];
            const d = dirOf(pts[next][0] - pts[prev][0], pts[next][1] - pts[prev][1]);
            segs.push({ t0: t, t1: t + raw.dwell, move: false, x: pts[i][0] + 0.5, y: pts[i][1] + 0.5, d, dir: -1, stop: st });
            t += raw.dwell;
          }
        }
        if (k < back.length - 1) {
          const [x0, y0] = pts[i], [x1, y1] = pts[back[k + 1]];
          const dist = Math.hypot(x1 - x0, y1 - y0);
          const dur = Math.max(0.05, dist / spd);
          segs.push({ t0: t, t1: t + dur, move: true, x0: x0 + 0.5, y0: y0 + 0.5, x1: x1 + 0.5, y1: y1 + 0.5, d: dirOf(x1 - x0, y1 - y0), dir: -1 });
          t += dur;
        }
      }
    }
    return { ...raw, speed: spd, segs, period: t };
  }
  function dirOf(dx, dy) {
    if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? 1 : 2;
    return dy < 0 ? 3 : 0;
  }

  const ROUTES = RAW_ROUTES.map(compileRoute);
  const ROUTE_BY_ID = Object.fromEntries(ROUTES.map((r) => [r.id, r]));

  function sampleRoute(route, phaseSec, slot) {
    const cyc = ((phaseSec % route.period) + route.period) % route.period;
    const segs = route.segs;
    let lo = 0, hi = segs.length - 1, idx = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (cyc < segs[mid].t0) hi = mid - 1;
      else if (cyc >= segs[mid].t1) lo = mid + 1;
      else { idx = mid; break; }
    }
    const s = segs[idx];
    let x, y, stop = null;
    if (s.move) {
      const u = (cyc - s.t0) / (s.t1 - s.t0);
      x = s.x0 + (s.x1 - s.x0) * u;
      y = s.y0 + (s.y1 - s.y0) * u;
    } else {
      x = s.x; y = s.y; stop = s.stop;
    }
    // 找下一停靠站與預計剩餘秒數
    let nextStop = stop, etaSec = 0;
    if (!stop) {
      for (let k = 1; k <= segs.length; k++) {
        const ns = segs[(idx + k) % segs.length];
        if (!ns.move && ns.stop) {
          nextStop = ns.stop;
          etaSec = ns.t0 >= cyc ? ns.t0 - cyc : route.period - cyc + ns.t0;
          break;
        }
      }
    }
    return {
      id: `${route.id}#${slot}`,
      routeId: route.id,
      kind: route.kind,
      livery: route.livery || route.kind,
      code: route.code,
      name: route.n,
      color: route.color,
      speed: route.speed,
      x, y, d: s.d, dir: s.dir, moving: s.move,
      stop, nextStop, etaSec: Math.ceil(etaSec),
      dwellLeft: stop ? Math.ceil(s.t1 - cyc) : 0,
    };
  }

  // 班表以同一個時鐘推進。瀏覽器校時後用單調時鐘，不受手機手動改時間影響。
  let anchor;
  function now() { return anchor == null ? Date.now() : anchor + performance.now(); }
  function syncTime(epochMs, monotonicMs) {
    if (Number.isFinite(epochMs) && Number.isFinite(monotonicMs)) anchor = epochMs - monotonicMs;
  }

  // 車站入口和軌道不在同一格。比對當下實際停靠站，路旁招車僅限近身公車。
  function canBoard(v, x, y, stopId) {
    if (!v) return false;
    if (stopId != null && v.stop?.id !== stopId) return false;
    if (v.stop) {
      const [sx, sy] = v.stop.exit;
      if (Math.hypot(x - sx - 0.5, y - sy - 0.5) <= 5) return true;
    }
    return v.kind === 'bus' && stopId == null && Math.hypot(v.x - x, v.y - y) < 3.4;
  }

  function vehiclesAt(nowMs = now()) {
    const sec = nowMs / 1000, out = [];
    for (const r of ROUTES) {
      for (let i = 0; i < r.count; i++) {
        out.push(sampleRoute(r, sec + (i * r.period) / r.count, i));
      }
    }
    return out;
  }

  function vehicleById(vid, nowMs = now()) {
    if (typeof vid !== 'string') return null;
    const [rid, slotStr] = vid.split('#');
    const r = ROUTE_BY_ID[rid], slot = +slotStr;
    if (!r || !Number.isInteger(slot) || slot < 0 || slot >= r.count) return null;
    return sampleRoute(r, nowMs / 1000 + (slot * r.period) / r.count, slot);
  }

  // 一般查詢按車次列出最近到站時間。月台按路線與發車方向固定位置，隨時換成下一班。
  function nextAtStop(stopId, nowMs = now(), kind, byDirection = false) {
    const best = new Map();
    const sec = nowMs / 1000;
    for (const r of ROUTES) {
      if (kind && r.kind !== kind) continue;
      const stops = r.segs.filter(s => s.stop && s.stop.id === stopId);
      if (!stops.length) continue;
      for (let i = 0; i < r.count; i++) {
        const cyc = (((sec + (i * r.period) / r.count) % r.period) + r.period) % r.period;
        const vid = `${r.id}#${i}`;
        for (const s of stops) {
          // 二水等終點的進站方向與開車方向相反，以停靠後的路段為準。
          const dir = r.segs[(r.segs.indexOf(s) + 1) % r.segs.length].dir;
          const key = byDirection ? r.id + ':' + dir : vid;
          const here = cyc >= s.t0 && cyc < s.t1;
          const eta = here ? 0 : (s.t0 - cyc + r.period) % r.period;
          if (best.has(key) && best.get(key).etaSec <= eta) continue;
          const dirLabel = r.kind === 'train'
            ? (r.id === 'train_jiji'
              ? (dir > 0 ? '東行（往源泉／集集）' : '西行（往二水）')
              : (dir > 0 ? '南下（往員林／二水）' : '北上（往彰化）'))
            : (dir > 0 ? '去程' : '返程');
          best.set(key, {
            vid, routeId: r.id, kind: r.kind, code: r.code, name: r.n,
            dirLabel, etaSec: eta, atPlatform: here,
            dwellLeft: here ? Math.ceil(s.t1 - cyc) : 0,
          });
        }
      }
    }
    const list = Array.from(best.values());
    if (!byDirection) list.sort((a, b) => a.etaSec - b.etaSec);
    for (const a of list) a.etaSec = Math.ceil(a.etaSec);
    return list;
  }

  // 伺服器驗證：玩家回報 ride === 'bus' | 'train' 時，必須真的靠近該車種任一班車（含網路延遲誤差）
  function nearVehicle(kind, x, y, nowMs = now(), tol = 10) {
    if (!SPEED[kind]) return null;
    let best = null, bd = tol;
    for (const v of vehiclesAt(nowMs)) {
      if (v.kind !== kind) continue;
      const d = Math.hypot(v.x - x, v.y - y);
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }

  // 伺服器驗證：玩家是否站在該大眾運輸車種任一合法站牌／車站附近
  function nearStop(kind, x, y, tol = 8) {
    if (!SPEED[kind]) return null;
    for (const r of ROUTES) {
      if (r.kind !== kind) continue;
      for (const st of r.stops) {
        const [ex, ey] = st.exit;
        if (Math.hypot(ex + 0.5 - x, ey + 0.5 - y) <= tol) return st;
      }
    }
    return null;
  }

  // 乘客中途下車點：若在停靠站直接放 exit，否則取離玩家最近的站牌 exit（避免把人丟進河裡或鐵軌上）
  function alightPoint(v) {
    if (v.stop && v.stop.exit) return v.stop.exit;
    const r = ROUTE_BY_ID[v.routeId];
    if (!r) return [Math.round(v.x), Math.round(v.y)];
    let best = r.stops[0], bd = Infinity;
    for (const st of r.stops) {
      const [sx, sy] = st.exit;
      const d = Math.hypot(sx + 0.5 - v.x, sy + 0.5 - v.y);
      if (d < bd) { bd = d; best = st; }
    }
    return best.exit;
  }

  Q.TRANSIT = {
    RAIL_MAIN, RAIL_JIJI, RAIL_STATIONS, ROUTES, SPEED,
    PUBLIC_RIDES: Object.keys(SPEED),
    now, syncTime, canBoard, vehiclesAt, vehicleById, nextAtStop, nearVehicle, nearStop, alightPoint,
  };
})(typeof window !== 'undefined' ? window : globalThis);
