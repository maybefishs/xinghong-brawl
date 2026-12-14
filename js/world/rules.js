// world/rules.js — 星鴻物語沙盒世界的共用規則（瀏覽器與 relay-worker 共用同一份檔案，前後端判斷不會各說各話）。
// 內容：世界範圍與分區（chunk）、原始地形、可鋪地形、土地（lot）與權限、放置／拆除／鋪地判定、費用退款、功能元件與資料格式、
//       素材定義檢查、世界狀態（store：物件／地形覆寫／土地，用同一組「世界事件」更新）。
// 瀏覽器：<script> 載入後在 window.Q.WR；worker：import 後在 globalThis.Q.WR。js/town-map.js 要先載入（中心小鎮）。
(function (G) {
  const Q = G.Q = G.Q || {};
  const M = Q.TOWN_MAP;
  const CH = 16, LOT = 8;   // chunk 16×16 格＝按需載入單位；土地 8×8 格＝認領單位
  // 世界範圍（格）：彰化縣（第四批）。中心小鎮＝星鴻辦公室在 (0,0)–(47,35)；北到大肚溪、南到濁水溪、西到台灣海峽、東到八卦山稜線。
  // OLD＝第一～三批的世界範圍：裡面的地形維持原本的雜訊（既有土地、物件不受影響），也是可以認領土地的「建地區」。
  // 其他縣市＝之後各自一個世界（見 docs/sandbox.md「擴充到台灣其他地區」），這裡只負責彰化。
  const WORLD = { x0: -240, y0: -104, x1: 224, y1: 264 };
  const OLD = { x0: -64, y0: -48, x1: 112, y1: 96 };
  const T = M.T;   // 地形編號＝art/town/tiles.png 的格子順序
  const SOLID_T = new Set([T.water, T.hedge, T.sea]);
  const ROAD_T = new Set([T.road, T.lineH, T.lineV]);
  // 可鋪設的地形：t＝地形編號、cost＝每格費用（只能鋪在自己的地上）
  const PAINT = {
    grass: { n: '草地', t: T.grass, cost: {} }, flower: { n: '花草', t: T.flower, cost: { coins: 1 } }, dirt: { n: '泥土', t: T.dirt, cost: {} },
    walk: { n: '人行道', t: T.walk, cost: { coins: 1 } }, road: { n: '柏油路', t: T.road, cost: { coins: 2 } }, plaza: { n: '石板廣場', t: T.plaza, cost: { coins: 2 } },
    water: { n: '水池', t: T.water, cost: { coins: 2 } }, hedge: { n: '樹叢', t: T.hedge, cost: { coins: 1 } },
  };
  const IT = Q.ITEMS;   // js/world/items.js（要先載入）：道具＝建造費用欄位（金幣、原料、加工材料、怪物掉落都能當費用）
  const COST_KEYS = ['coins', ...Object.keys(IT.ITEMS)];
  const RULE = {
    claimCost: { coins: 50 }, maxLots: 4, maxCo: 4,   // 認領一塊地 50 金幣、每人最多 4 塊、每塊最多授權 4 人
    undoMs: 5 * 60e3,                                 // 5 分鐘內：復原、或自己拆掉都全額退回
    refundRate: 0.5,                                  // 超過 5 分鐘自己拆：退一半（無條件捨去）→ 拆了再蓋不會變多
    maxObjs: 800, paintMax: 32, opsPerSec: 8,
    // 戰鬥（客戶端模擬，伺服器檢查）：揮一下的間隔、最強武器攻擊力（伺服器算「最快多久能打倒」）、怪物離生點多遠就回家
    swingMs: 450, maxAtk: Math.max(IT.ATK_HAND, ...Object.values(IT.ITEMS).map((d) => d.atk || 0)), mobLeash: 9,
  };
  const USES = ['', '住家', '商店', '餐廳', '工作室', '展示館', '公園', '倉庫', '活動場地', '遊戲場'];
  // 功能元件：型別 → { v：介面版本、data：可設定欄位（s數字＝字串最多幾字、b＝是非、陣列＝選項）}
  // 新增「既有功能」的物件只要在素材包 JSON 寫 fn；新增「新的功能型別」才要改這裡＋js/world/build.js 的處理器（見 docs/sandbox.md）
  const FN = {
    decor: { v: 1 }, seat: { v: 1 }, bed: { v: 1 }, fortune: { v: 1 },
    light: { v: 1, data: { on: 'b' } },
    sign: { v: 1, data: { text: 's40' } }, notice: { v: 1, data: { text: 's80' } },
    portal: { v: 1, data: { to: ['brawl', 'kart', 'pop', 'codex', 'lb'] } },
    storage: { v: 1 }, shop: { v: 1, data: { title: 's12' } },   // 儲存、交易：第二批接背包與交易
  };
  const LAYERS = ['floor', 'main'];   // 每格最多一個地板層物件（地板、橋）、一個主層物件（牆、門、家具、建築）

  // ===== 原始地形（決定性雜訊：前後端算出一樣的地圖，不用存）=====
  const h2 = (x, y, s) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const sm = (t) => t * t * (3 - 2 * t);
  function vn(x, y, sc, s) {   // 平滑雜訊 0~1
    const fx = Math.floor(x / sc), fy = Math.floor(y / sc), tx = sm(x / sc - fx), ty = sm(y / sc - fy);
    const a = h2(fx, fy, s), b = h2(fx + 1, fy, s), c = h2(fx, fy + 1, s), d = h2(fx + 1, fy + 1, s);
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  }
  const inTown = (x, y) => x >= 0 && y >= 0 && x < M.w && y < M.h;
  const inWorld = (x, y) => x >= WORLD.x0 && y >= WORLD.y0 && x < WORLD.x1 && y < WORLD.y1;
  const inOld = (x, y) => x >= OLD.x0 && y >= OLD.y0 && x < OLD.x1 && y < OLD.y1;
  const edge = (x, y) => x <= WORLD.x0 || y <= WORLD.y0 || x >= WORLD.x1 - 1 || y >= WORLD.y1 - 1;

  // ===== 彰化地理（格座標，示意比例；1 格約 140 公尺，南北為了留出建地區有拉長）=====
  const lerp = (pts, v) => { if (v <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (v <= pts[i][0]) { const [a, A] = pts[i - 1], [b, B] = pts[i]; return A + (B - A) * (v - a) / (b - a); } return pts[pts.length - 1][1]; };
  const COAST = [[-104, -64], [-80, -70], [-50, -86], [30, -94], [70, -112], [120, -150], [160, -176], [200, -198], [264, -218]];   // y → 海岸線 x（北邊伸港、鹿港，往南芳苑、大城越來越西）
  const HILL = [[-104, 128], [0, 124], [100, 134], [200, 148], [264, 152]];   // y → 八卦山山腳 x
  const coastX = (y) => lerp(COAST, y) + 4 * Math.sin(y / 9) + 3 * Math.sin(y / 23 + 2);
  const northY = (x) => -80 + 5 * Math.sin(x / 37) + 3 * Math.sin(x / 13 + 1);    // 大肚溪中線（北界）
  const southY = (x) => 238 + 7 * Math.sin(x / 41) + 3 * Math.sin(x / 11 + 2);    // 濁水溪中線（南界）
  const hillX = (y) => lerp(HILL, y) + 6 * Math.sin(y / 29);
  const ridgeX = (y) => hillX(y) + 52 + 4 * Math.sin(y / 17);                     // 八卦山稜線（東界，再過去是南投）
  // 彰化全部 26 鄉鎮市（另保留王功漁港村落）：地圖標籤、村落廣場（安全區）。
  const PLACES = [
    { id: 'office', n: '星鴻辦公室', sub: '彰化市', x: 24, y: 18, town: 1, township: 1 },
    { id: 'shengang', n: '伸港', x: -56, y: -64, township: 1, compact: 1 },
    { id: 'hemei', n: '和美', x: -40, y: -58, township: 1 },
    { id: 'xianxi', n: '線西', x: -73, y: -32, township: 1, compact: 1 },
    { id: 'lukang', n: '鹿港', x: -78, y: 17, township: 1 },
    { id: 'fuxing', n: '福興', x: -86, y: 40, township: 1, compact: 1 },
    { id: 'xiushui', n: '秀水', x: -28, y: 48, township: 1, compact: 1 },
    { id: 'huatan', n: '花壇', x: 33, y: 68, township: 1, compact: 1 },
    { id: 'fenyuan', n: '芬園', x: 105, y: 62, township: 1, compact: 1 },
    { id: 'puyan', n: '埔鹽', x: -44, y: 82, township: 1, compact: 1 },
    { id: 'dacun', n: '大村', x: 53, y: 93, township: 1, compact: 1 },
    { id: 'xihu', n: '溪湖', x: -40, y: 110, township: 1 },
    { id: 'puxin', n: '埔心', x: 14, y: 110, township: 1, compact: 1 },
    { id: 'yuanlin', n: '員林', x: 54, y: 110, township: 1 },
    { id: 'fangyuan', n: '芳苑', x: -128, y: 110, township: 1 },
    { id: 'yongjing', n: '永靖', x: 47, y: 134, township: 1, compact: 1 },
    { id: 'wanggong', n: '王功', x: -170, y: 150 },
    { id: 'shetou', n: '社頭', x: 74, y: 154, township: 1, compact: 1 },
    { id: 'tianwei', n: '田尾', x: 34, y: 158, township: 1, compact: 1 },
    { id: 'erlin', n: '二林', x: -96, y: 178, township: 1 },
    { id: 'pitou', n: '埤頭', x: -28, y: 178, township: 1, compact: 1 },
    { id: 'beidou', n: '北斗', x: 24, y: 178, township: 1 },
    { id: 'tianzhong', n: '田中', x: 54, y: 178, township: 1 },
    { id: 'dacheng', n: '大城', x: -170, y: 198, township: 1, compact: 1 },
    { id: 'zhutang', n: '竹塘', x: -64, y: 212, township: 1, compact: 1 },
    { id: 'xizhou', n: '溪州', x: 8, y: 212, township: 1, compact: 1 },
    { id: 'ershui', n: '二水', x: 96, y: 212, township: 1 },
  ];
  // 彰化北界大肚溪（烏溪）往台中方向跨河橋梁：僅這些橋可跨越大肚溪河面，北端銜接台中（未開放）邊界。
  const BRIDGES = [
    { id: 'zhongzhang', n: '中彰大橋（台17／台61）', x: -56, w: 2, to: '台中龍井', note: '台17與台61西濱跨越大肚溪的主要橋梁，北端通往台中龍井。' },
    { id: 'dadu_hemei', n: '大肚和美橋', x: -28, w: 2, to: '台中大肚', note: '串聯彰化和美與台中大肚的新跨河大橋，大幅縮短中彰往來距離。' },
    { id: 'tra_dadu', n: '大肚溪鐵路橋', x: 29, w: 2, rail: 1, to: '台中追分／成功', note: '台鐵縱貫線跨越大肚溪的鐵路專用橋，北通台中追分與成功站。' },
    { id: 'dadu_t1', n: '大肚溪橋（台1線）', x: 48, w: 2, to: '台中烏日／大肚', note: '台1線與國1王田段跨越烏溪的北上幹道，北端接往台中大肚與烏日。' },
    { id: 'xiwei', n: '溪尾大橋（烏溪橋）', x: 114, w: 2, to: '台中烏日', note: '彰化芬園往台中烏日溪尾里與台74線方向的重要跨河橋梁。' },
  ];
  const bridgeSpan = (b) => {
    const ny = northY(b.x);
    return { y0: Math.ceil(ny - 5), y1: Math.ceil(ny + 6), mid: Math.round(ny) };
  };
  const bridgeAt = (x, y) => {
    x = Math.floor(x); y = Math.floor(y);
    for (const b of BRIDGES) {
      if (x >= b.x && x < b.x + b.w) {
        const sp = bridgeSpan(b);
        if (y >= sp.y0 && y <= sp.y1) return b;
      }
    }
    return null;
  };
  const LABELS = [   // 只在地圖上顯示的地名（河、山、海、還沒開放的縣市）
    { n: '大肚溪', x: -10, y: -82 }, { n: '濁水溪', x: 0, y: 238 }, { n: '八卦山', x: 160, y: 40 }, { n: '台灣海峽', x: -200, y: 30 },
    { n: '台中（未開放）', x: 40, y: -96, lock: 1 }, { n: '雲林（未開放）', x: -20, y: 256, lock: 1 }, { n: '南投（未開放）', x: 206, y: 90, lock: 1 },
  ];
  const ROADS_V = [
    [23, 'n', 's'], [54, 17, 's'], [-40, 'n', 178],
    [-56, 'n', -64], [-28, 'n', -58], [48, 'n', -62], [114, 'n', 62],
    [74, 138, 160],
  ];   // [x, y0, y1]：寬 2 格（x、x+1）；'n'／'s'＝到河岸
  const ROADS_H = [
    [17, 'c', 'r'], [110, 'c', 'r'], [178, 'c', 'r'],
    [-58, -40, -27], [62, 105, 115],
  ];  // [y, x0, x1]：'c'＝海岸、'r'＝稜線
  const end = (v, a) => v === 'n' ? northY(a) + 6 : v === 's' ? southY(a) - 10 : v === 'c' ? coastX(a) + 4 : v === 'r' ? ridgeX(a) - 3 : v;
  const diagRoad = (x, y) => {
    // 社頭聯絡道斜段：(54,118)→(74,138) 與 (74,158)→(54,178)，讓員林—社頭—田中無障礙連通
    if (x >= 54 && x <= 74 && y >= 118 && y <= 138 && Math.abs((y - 118) - (x - 54)) <= 1) return true;
    if (x >= 54 && x <= 74 && y >= 158 && y <= 178 && Math.abs((y - 158) + (x - 74)) <= 1) return true;
    return false;
  };
  const road = (x, y) => diagRoad(x, y) || ROADS_V.some(([rx, a, b]) => (x === rx || x === rx + 1) && y >= end(a, x) && y <= end(b, x)) || ROADS_H.some(([ry, a, b]) => (y === ry || y === ry + 1) && x >= end(a, y) && x <= end(b, y));
  const village = (x, y) => PLACES.find((p) => !p.town && Math.abs(x - p.x) <= (p.compact ? 2 : 4) && Math.abs(y - p.y) <= (p.compact ? 2 : 3));
  const trail = (x, y) => !inTown(x, y) && (road(x, y) || !!bridgeAt(x, y));   // 小鎮外的道路與橋面（不長採集點、不生怪）
  // 未開放：北過大肚溪、南過濁水溪、東過八卦山稜線（看得到地形，但被霧蓋住、走不過去）
  const NORTH_BANK = 6, SOUTH_BANK = 10;
  const locked0 = (x, y) => y < northY(x) - NORTH_BANK || y > southY(x) + SOUTH_BANK || x > ridgeX(y);
  function base0(x, y) {
    if (!inWorld(x, y) || edge(x, y)) return T.hedge;
    if (inTown(x, y)) return M.tiles[y * M.w + x];
    const c = x - coastX(y);
    if (c < 0) return T.sea;
    const nd = Math.abs(y - northY(x)), sd = Math.abs(y - southY(x));
    if (nd <= 3.5) return T.water;
    if (sd <= 7) return vn(x, y, 6, 12) > 0.7 ? T.gravel : T.water;   // 濁水溪：寬、有沙洲
    if (nd <= NORTH_BANK || sd <= SOUTH_BANK) return T.gravel;                         // 河岸礫石灘
    if (c < 4) return T.sand;
    if (!locked0(x, y) && road(x, y)) return T.dirt;
    if (village(x, y)) return T.plaza;
    if (!inOld(x, y)) {
      if (x >= hillX(y)) {   // 八卦山：丘陵地、密林、岩地
        const v = vn(x, y, 9, 1);
        return v > 0.7 ? T.hedge : vn(x, y, 13, 14) < 0.28 ? T.rock : T.hill;
      }
      if (c < 34 && y > 96 && y < 226 && vn(x, y, 16, 9) > 0.48) return ((x + 1024) % 8 < 6 && (y + 1024) % 6 < 4) ? T.water : T.dirt;   // 芳苑、王功的魚塭
      if (c > 14 && x < hillX(y) - 6 && vn(x, y, 22, 8) > 0.5) return ((x + 1024) % 10 === 0 || (y + 1024) % 8 === 0) ? T.grass : T.paddy;   // 平原水田（田埂）
    }
    // 平原（第一～三批的雜訊，建地區裡完全照舊）
    const dx = x < 0 ? -x : x >= M.w ? x - M.w + 1 : 0, dy = y < 0 ? -y : y >= M.h ? y - M.h + 1 : 0;
    if (Math.max(dx, dy) <= 3) return T.grass;   // 小鎮外圍留一圈空地，出口不會被堵
    const w = vn(x + 999, y, 14, 2), n = vn(x, y, 9, 1);
    if (w > 0.8) return T.water;
    if (n > 0.76) return T.hedge;
    if (n > 0.62) return T.grass2;
    return h2(x, y, 7) < 0.035 ? T.flower : T.grass;
  }
  // 地形記憶：一個 chunk 一個 Uint8Array（第 7 位元＝未開放），前後端都只算看過的區塊
  const TCACHE = new Map();
  function tcell(x, y) {
    const key = (x >> 4) * 65536 + (y >> 4); let a = TCACHE.get(key);
    if (!a) {
      a = new Uint8Array(256);
      for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) { const tx = (x >> 4) * 16 + i, ty = (y >> 4) * 16 + j; a[j * 16 + i] = base0(tx, ty) | (locked0(tx, ty) || edge(tx, ty) || !inWorld(tx, ty) ? 128 : 0); }
      TCACHE.set(key, a);
    }
    return a[(y & 15) * 16 + (x & 15)];
  }
  const baseTile = (x, y) => tcell(x, y) & 127;
  const locked = (x, y) => tcell(x, y) >= 128;
  // ===== 區域：安全區＝小鎮＋外圍 SAFE 格、各鄉鎮村落周圍（怪物不會生、不會追進來；不長採集點）；道路；建地區（OLD）；其他是野外 =====
  const SAFE = 6, VSAFE = 9;
  const safeAt = (x, y) => (x >= -SAFE && y >= -SAFE && x < M.w + SAFE && y < M.h + SAFE) || PLACES.some((p) => !p.town && Math.abs(x - p.x) <= (p.compact ? 6 : VSAFE) && Math.abs(y - p.y) <= (p.compact ? 6 : VSAFE));
  // 區域名稱（小地圖、提示用）
  const zoneAt = (x, y) => locked(x, y) ? 'locked' : inTown(x, y) ? 'town' : safeAt(x, y) ? 'safe' : trail(x, y) ? 'road' : inOld(x, y) ? 'build' : 'wild';
  const ZONES = { town: '星鴻辦公室', safe: '安全區', road: '道路', build: '建地區', wild: '野外', locked: '未開放' };
  // ===== 採集點：決定性產生（前後端同算、不用存），只長在野外的草地／丘陵／河灘上（不在路、水、樹叢、田裡）=====
  // 生態：八卦山＝森林／岩地、河灘＝岩地、海邊＝草原，其他照低頻雜訊分森林（樹、香菇）、草原（芒草、野莓）、岩地（大石頭、鐵礦）
  function biome(x, y) {
    const t = baseTile(x, y);
    if (t === T.gravel) return 'rock';
    if (t === T.hill || t === T.rock) return vn(x, y, 15, 15) < 0.4 ? 'rock' : 'forest';
    if (x - coastX(y) < 20) return 'meadow';
    const v = vn(x + 4000, y - 3000, 26, 5); return v > 0.6 ? 'forest' : v < 0.38 ? 'rock' : 'meadow';
  }
  const NODE_T = new Set([T.grass, T.grass2, T.flower, T.hill, T.rock, T.gravel]);
  const NODE_RATE = {
    forest: [['tree', 0.07], ['shroom', 0.012], ['grass', 0.008]],
    meadow: [['grass', 0.028], ['berry', 0.012], ['tree', 0.008]],
    rock: [['rock', 0.03], ['ore', 0.01], ['grass', 0.006]],
  };
  const NODE_MEMO = new Map();   // 決定性結果記起來（每張畫面都要查可視範圍每一格）
  function nodeAt(x, y) { const k = x * 65536 + y; let v = NODE_MEMO.get(k); if (v === undefined) NODE_MEMO.set(k, v = nodeAt0(x, y)); return v; }
  function nodeAt0(x, y) {
    if (!inWorld(x, y) || locked(x, y) || safeAt(x, y) || trail(x, y) || Q.LANDMARKS?.at(x, y)) return '';
    if (!NODE_T.has(baseTile(x, y))) return '';
    let r = h2(x, y, 11);
    for (const [k, p] of NODE_RATE[biome(x, y)]) { if (r < p) return k; r -= p; }
    return '';
  }
  // ===== 怪物生點：決定性（前後端同算），野外、不在採集點／路上／水裡；離小鎮近的只有黏黏（新手區），遠一點才有山豬、石頭怪 =====
  // 生點 id＝格座標；被打倒記在跟採集點同一張 gone 表（同一格不會同時是採集點和生點）
  const MOB_RATE = 0.0045, NEAR = 14;
  const MOB_MIX = { forest: [['slime', 0.55], ['boar', 0.45]], meadow: [['slime', 0.7], ['boar', 0.3]], rock: [['golem', 0.65], ['slime', 0.35]] };
  const MOB_MEMO = new Map();
  function mobAt(x, y) { const k = x * 65536 + y; let v = MOB_MEMO.get(k); if (v === undefined) MOB_MEMO.set(k, v = mobAt0(x, y)); return v; }
  function mobAt0(x, y) {
    if (!inWorld(x, y) || locked(x, y) || safeAt(x, y) || trail(x, y) || Q.LANDMARKS?.at(x, y) || nodeAt(x, y) || h2(x, y, 29) >= MOB_RATE) return '';
    const t = baseTile(x, y); if (SOLID_T.has(t) || t === T.road || t === T.walk || t === T.paddy || t === T.plaza || t === T.dirt) return '';
    if (safeAt2(x, y, NEAR)) return 'slime';
    let r = h2(x, y, 31);
    for (const [k, p] of MOB_MIX[biome(x, y)]) { if (r < p) return k; r -= p; }
    return 'slime';
  }
  const safeAt2 = (x, y, m) => x >= -SAFE - m && y >= -SAFE - m && x < M.w + SAFE + m && y < M.h + SAFE + m;   // 安全區再往外 m 格（新手區）
  // 中心小鎮裡建築、小物件、門口占的格（不能再放東西；地形擋路另算）
  const BASE = new Uint8Array(M.w * M.h);
  for (const b of M.buildings) { for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) BASE[y * M.w + x] = 1; BASE[b.door[1] * M.w + b.door[0]] = 1; }
  for (const p of M.props) for (let x = p.x; x < p.x + (p.w || 1); x++) BASE[p.y * M.w + x] = 1;
  const fixedBase = (x, y) => inTown(x, y) && !!BASE[y * M.w + x];
  const BASE_OBJ = Object.freeze({ id: 0, d: '', ow: '' });

  // ===== 分區、土地、權限 =====
  const chunkOf = (x, y) => [Math.floor(x / CH), Math.floor(y / CH)];
  const lotOf = (x, y) => [Math.floor(x / LOT), Math.floor(y / LOT)];
  const lotKey = (lx, ly) => lx + ',' + ly;
  // 河道、海岸、橋梁與未開放地形。建地區隨機生成的小池塘仍可依原規則鋪橋。
  const coreTerrain = (x, y) => locked(x, y) || !!bridgeAt(x, y) || x < coastX(y) ||
    Math.abs(y - northY(x)) <= NORTH_BANK || Math.abs(y - southY(x)) <= SOUTH_BANK;
  const isPublicLot = (lx, ly) => lx >= 0 && ly >= 0 && lx * LOT < M.w && ly * LOT < M.h;   // 和中心小鎮重疊的地＝公共土地
  const lotInside = (lx, ly) => lx * LOT > OLD.x0 && ly * LOT > OLD.y0 && (lx + 1) * LOT < OLD.x1 && (ly + 1) * LOT < OLD.y1 && !Q.LANDMARKS?.lotTouches(lx, ly);   // 只有建地區能認領
  // 這個人在這格的權限：'own'（自己的地、或被授權）、'public'（公共土地）、''（別人的地或無主荒地）
  function rightAt(view, who, x, y) {
    const [lx, ly] = lotOf(x, y);
    if (isPublicLot(lx, ly)) return 'public';
    const L = view.lot(lx, ly);
    return L && (L.ow === who || L.co.includes(who)) ? 'own' : '';
  }
  const cells = (def, x, y) => { const out = []; for (let j = 0; j < (def.h || 1); j++) for (let i = 0; i < (def.w || 1); i++) out.push([x + i, y + j]); return out; };
  const layerOf = (def) => def.layer === 'floor' ? 'floor' : 'main';
  const solidDef = (def) => def.solid !== undefined ? !!def.solid : layerOf(def) === 'main';
  const near = (x, y, p, r) => Math.abs(x - p[0]) <= r && Math.abs(y - p[1]) <= r;

  // 能不能放：'' 可以，否則是原因代碼（客戶端預覽顯示、伺服器擋）
  function canPlace(view, def, x, y, who, ignoreId) {
    if (!def || def.off) return 'no_def';
    const L = layerOf(def);
    for (const [cx, cy] of cells(def, x, y)) {
      if (!inWorld(cx, cy) || edge(cx, cy)) return 'out';
      if (!fixedBase(cx, cy) && Q.LANDMARKS?.reserved(cx, cy)) return 'protected';
      const r = rightAt(view, who, cx, cy);
      if (!r) return 'no_right';
      if (r === 'public' && !def.pub) return 'public_only';
      if (L === 'main' && near(cx, cy, M.spawn, 1)) return 'spawn';
      const t = view.tile(cx, cy);
      if (def.on ? !def.on.some((k) => PAINT[k].t === t) : SOLID_T.has(t)) return 'terrain';
      if (r === 'public' && L === 'main' && ROAD_T.has(t)) return 'road';
      const o = view.occ(cx, cy, L);
      if (o && o.id !== ignoreId) return 'occupied';
    }
    return '';
  }
  // 能不能動（拆、移、翻、設定）：放的人，或物件所在私有地的地主／被授權的人
  const canEdit = (view, who, o) => o.ow === who || (!!o.ow && rightAt(view, who, o.x, o.y) === 'own');
  function canPaint(view, who, x, y, key) {
    if (key !== 'base' && !PAINT[key]) return 'no_paint';
    if (!inWorld(x, y) || edge(x, y)) return 'out';
    if (Q.LANDMARKS?.reserved(x, y)) return 'protected';
    const r = rightAt(view, who, x, y);
    if (r !== 'own') return r === 'public' ? 'public_terrain' : 'no_right';   // 公共土地的地形之後由提案投票決定（第 4 批）
    if (view.occ(x, y, 'main') || view.occ(x, y, 'floor')) return 'occupied';
    return '';
  }
  // 建造費用：cost＝金幣路線（玩其他模式賺得快），alt＝材料路線（採集、合成、怪物掉落；有 alt 的才能選）；付了什麼記在物件 pd，拆掉照 pd 退
  const costOf = (def, alt) => { const s = alt && def.alt ? def.alt : def.cost, c = {}; for (const k of COST_KEYS) if (s && s[k]) c[k] = s[k]; return c; };
  const scale = (c, f) => { const o = {}; for (const k in c) { const v = Math.floor(c[k] * f); if (v) o[k] = v; } return o; };
  const neg = (c) => { const o = {}; for (const k in c) if (c[k]) o[k] = -c[k]; return o; };
  const add = (a, b) => { const o = { ...a }; for (const k in b) o[k] = (o[k] || 0) + b[k]; for (const k in o) if (!o[k]) delete o[k]; return o; };
  const nameOf = (k) => k === 'coins' ? '金幣' : IT.ITEMS[k].n;
  const costText = (c) => { const s = COST_KEYS.filter((k) => c && c[k]).map((k) => nameOf(k) + ' ' + Math.abs(c[k])); return s.length ? s.join('、') : '免費'; };
  const costShort = (c) => { const s = COST_KEYS.filter((k) => c && c[k]).map((k) => Math.abs(c[k]) + (k === 'coins' ? '金' : IT.ITEMS[k].n.slice(0, 1))); return s.length ? s.join(' ') : '免費'; };
  const clean = (s, n) => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n) : '';
  // 物件的功能設定：只留下這個素材的功能元件宣告過的欄位，格式不對的丟掉
  function cleanData(def, dt) {
    const out = {};
    for (const f of def.fn || []) for (const [k, ty] of Object.entries(FN[f.type].data || {})) {
      const v = dt && dt[k], dflt = f[k];
      if (ty === 'b') out[k] = typeof v === 'boolean' ? v : dflt !== undefined ? !!dflt : true;
      else if (Array.isArray(ty)) out[k] = ty.includes(v) ? v : ty.includes(dflt) ? dflt : ty[0];
      else out[k] = v !== undefined ? clean(v, +ty.slice(1)) : clean(dflt || '', +ty.slice(1));
    }
    return out;
  }
  const ERR = {
    protected: '此處為地標、入口或受保護地形，請保留原貌',
    no_def: '沒有這個素材（或已停用）', out: '超出世界範圍', no_right: '這塊地不是你的（先認領土地，或請地主授權）', public_only: '公共土地只能放公共設施',
    spawn: '出生點旁邊要留空', terrain: '這種地形不能放', road: '馬路上不能擺東西', occupied: '這裡已經有東西了', no_paint: '沒有這種地形',
    public_terrain: '公共土地的地形之後由大家提案決定', funds: '金幣或建材不夠', limit: '你放的東西已經到上限了', no_obj: '找不到這個物件',
    no_edit: '你不能動這個物件', lot_taken: '這塊地已經有人認領', lot_public: '公共土地不能認領', lot_out: '這塊地超出世界範圍',
    lot_limit: '每人最多認領 ' + RULE.maxLots + ' 塊地', lot_busy: '地上還有東西，先清空再放棄', not_owner: '只有地主能做這件事',
    co_limit: '每塊地最多授權 ' + RULE.maxCo + ' 人', bad: '資料不正確', busy: '操作太快了，慢一點', nothing: '沒有可以復原的動作（只能復原 5 分鐘內的）',
    same: '沒有變化', offline: '還沒連上伺服器', server: '伺服器出錯了，稍後再試',
    no_node: '這裡沒有東西可以採（可能被別人採走了）', far: '離太遠了，再靠近一點', need_tool: '要先做出需要的工具', tired: '慢一點，手會痠',
    no_mob: '怪物已經被打倒了', no_recipe: '沒有這個配方', shop_far: '要站在建材商店門口才能買賣', have_one: '你已經有這個工具了', cap: '今天賣東西換的金幣到上限了', not_food: '這個不能吃',
  };

  // 素材定義檢查（伺服器載入、測試、tools/pack_post.py 產生後都會跑）
  function checkDef(d) {
    const bad = [];
    if (!/^[a-z][a-z0-9_]{1,31}$/.test(d.id || '')) bad.push('id');
    if (typeof d.name !== 'string' || !d.name) bad.push('name');
    if (typeof d.img !== 'string' || !/^art\/[\w/-]+\.png$/.test(d.img)) bad.push('img');
    for (const k of ['w', 'h']) if (d[k] !== undefined && !(Number.isInteger(d[k]) && d[k] >= 1 && d[k] <= 8)) bad.push(k);
    if (d.layer !== undefined && !LAYERS.includes(d.layer)) bad.push('layer');
    for (const c of ['cost', 'alt']) for (const k in d[c] || {}) if (!COST_KEYS.includes(k) || !(Number.isInteger(d[c][k]) && d[c][k] >= 0)) bad.push(c + '.' + k);
    for (const f of d.fn || []) if (!f || !FN[f.type] || (f.v || 1) > FN[f.type].v) bad.push('fn.' + (f && f.type));
    for (const k of d.on || []) if (!PAINT[k]) bad.push('on.' + k);
    return bad;
  }
  // 素材登錄表：assets.json（{packs:[{id, name, ver, items:[…]}]}）→ id → 定義（帶上 pack）
  function registry(assets) {
    const defs = {};
    for (const p of assets.packs) for (const d of p.items) {
      const bad = checkDef(d);
      if (bad.length) throw new Error(`素材 ${p.id}/${d.id} 欄位錯誤：${bad.join(',')}`);
      if (defs[d.id]) throw new Error('素材 id 重複：' + d.id);
      defs[d.id] = { ...d, pack: p.id, off: !!(d.off || p.off) };
    }
    return defs;
  }

  // ===== 世界狀態：前後端都用 store() 存，用同一組世界事件更新 =====
  // 事件：{e:'o+', o}（新增／覆蓋物件）、{e:'o~', id, …要改的欄位}、{e:'o-', id}、{e:'t', x, y, t|null}（地形覆寫；null＝回原始）、{e:'l', lx, ly, l|null}（土地）
  // 物件 o：{id, d:素材 id, x, y, r:0/1 左右翻轉, ow:放的人, n:自訂名稱, dt:功能設定, pd:付了多少, at}
  // 土地 l：{ow:地主, co:[授權的人], n:名稱, use:用途, at}
  function store(defs) {
    const objs = new Map(), occ = new Map(), tiles = new Map(), lots = new Map(), gone = new Map(), k = (x, y) => x + ',' + y;
    const index = (o, on) => { const d = defs[o.d]; if (!d) return; const L = layerOf(d); for (const [x, y] of cells(d, o.x, o.y)) if (on) occ.set(L + k(x, y), o); else if (occ.get(L + k(x, y)) === o) occ.delete(L + k(x, y)); };
    const S = {
      defs, objs, tiles, lots, gone,
      // 這格的採集點：'' 沒有、'tree' 可以採、'-tree' 採過還沒長回來（認領的地、改過地形的格子不長）
      mob(x, y) {   // 這格的怪物生點：'' 沒有、'slime' 活著、'-slime' 被打倒還沒重生（認領的地不生）
        const n = mobAt(x, y); if (!n) return '';
        if (lots.has(lotKey(...lotOf(x, y)))) return '';
        const g = gone.get(k(x, y)); return g && g > Date.now() ? '-' + n : n;
      },
      node(x, y) {
        const n = nodeAt(x, y); if (!n) return '';
        if (tiles.has(k(x, y)) || lots.has(lotKey(...lotOf(x, y)))) return '';
        const g = gone.get(k(x, y)); return g && g > Date.now() ? '-' + n : n;
      },
      tile: (x, y) => { const v = tiles.get(k(x, y)); return v === undefined ? baseTile(x, y) : v; },
      occ: (x, y, L) => occ.get(L + k(x, y)) || (fixedBase(x, y) ? BASE_OBJ : null),
      lot: (lx, ly) => lots.get(lotKey(lx, ly)) || null,
      // 這格擋不擋路（地形、小鎮建築、主層物件；地板層的橋可以讓人走過水面）
      solid(x, y) {
        x = Math.floor(x); y = Math.floor(y);
        if (!inWorld(x, y) || locked(x, y)) return true;   // 世界外、未開放區域（含邊界）
        const br = bridgeAt(x, y);
        if (br) return !!br.rail;   // 跨大肚溪道路橋梁可通行至台中邊界；鐵路橋僅供火車行駛
        if (inTown(x, y) && M.solid[y * M.w + x] && !SOLID_T.has(M.tiles[y * M.w + x])) return true;   // 小鎮建築、小物件
        const nd = S.node(x, y); if (nd && IT.NODES[nd] && IT.NODES[nd].solid) return true;   // 樹、石頭、莓叢（採完的樹樁不擋）
        const o = occ.get('main' + k(x, y));
        if (o && solidDef(defs[o.d])) return true;
        if (SOLID_T.has(S.tile(x, y))) { const f = occ.get('floor' + k(x, y)); return !(f && defs[f.d].bridge); }
        return false;
      },
      apply(ev) {
        if (ev.e === 'o+') { const old = objs.get(ev.o.id); if (old) index(old, false); objs.set(ev.o.id, ev.o); index(ev.o, true); }
        else if (ev.e === 'o~') { const o = objs.get(ev.id); if (!o) return; index(o, false); for (const f of ['x', 'y', 'r', 'n', 'dt']) if (ev[f] !== undefined) o[f] = ev[f]; index(o, true); }
        else if (ev.e === 'o-') { const o = objs.get(ev.id); if (o) { index(o, false); objs.delete(ev.id); } }
        else if (ev.e === 't') { if (ev.t === null) tiles.delete(k(ev.x, ev.y)); else tiles.set(k(ev.x, ev.y), ev.t); }
        else if (ev.e === 'l') { if (ev.l) lots.set(lotKey(ev.lx, ev.ly), ev.l); else lots.delete(lotKey(ev.lx, ev.ly)); }
        else if (ev.e === 'n') { if (ev.ms > 0) gone.set(k(ev.x, ev.y), Date.now() + ev.ms); else gone.delete(k(ev.x, ev.y)); }   // 採集點被採（ms＝還要多久長回來）
      },
      // 一個 chunk 裡的內容（伺服器回傳給客戶端）
      chunk(cx, cy) {
        const x0 = cx * CH, y0 = cy * CH, inC = (x, y) => x >= x0 && y >= y0 && x < x0 + CH && y < y0 + CH;
        const tl = [], o = [], l = [], g = [], now = Date.now();
        for (const [key, v] of tiles) { const [x, y] = key.split(',').map(Number); if (inC(x, y)) tl.push([x, y, v]); }
        for (const v of objs.values()) if (inC(v.x, v.y)) o.push(v);
        for (const [key, at] of gone) { const [x, y] = key.split(',').map(Number); if (inC(x, y) && at > now) g.push([x, y, at - now]); }
        for (let j = 0; j < CH / LOT; j++) for (let i = 0; i < CH / LOT; i++) { const lx = cx * 2 + i, ly = cy * 2 + j, v = S.lot(lx, ly); if (v) l.push([lx, ly, v]); }
        return { cx, cy, tl, o, l, g };   // tl：地形覆寫（不能叫 t，訊息種類用 t）；g：採過的採集點 [x, y, 還要幾毫秒]
      },
    };
    return S;
  }

  // 只保留一個發包週期未用完的距離，讓晚到、接著提早的兩包可合併核對。
  const MOVE_INTERVAL = 0.1;
  function vehicleBudget(speed, elapsed, credit, distance) {
    const cap = speed * MOVE_INTERVAL;
    const limit = speed * elapsed + Math.min(credit, cap);
    const valid = distance <= limit + 1e-8;
    return { valid, slack: Math.min(cap, Math.max(0, limit - (valid ? distance : 0))) };
  }

  Q.WR = { MOVE_INTERVAL, vehicleBudget, CH, LOT, WORLD, T, SOLID_T, PAINT, RULE, USES, FN, LAYERS, COST_KEYS, ERR, baseTile, locked, OLD, PLACES, BRIDGES, bridgeSpan, bridgeAt, northY, LABELS, ZONES, zoneAt, coastX, SAFE, safeAt, biome, nodeAt, mobAt, nameOf, inWorld, inTown, edge, chunkOf, lotOf, lotKey, isPublicLot, lotInside, coreTerrain, fixedBase,
    rightAt, cells, layerOf, solidDef, canPlace, canEdit, canPaint, costOf, scale, neg, add, costText, costShort, clean, cleanData, checkDef, registry, store };
})(typeof window !== 'undefined' ? window : globalThis);
