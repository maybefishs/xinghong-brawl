// town-map.js — 星鴻物語小鎮地圖（第一批）。一格 32×32 像素；座標單位都是「格」。
// 大小與出生點要和 relay-worker/worker.js 的 TOWN 一致（test/town.test.js 比對）。
(function (G) {
  const Q = G.Q = G.Q || {};   // 瀏覽器是 window；relay-worker 也 import 這份（globalThis），前後端同一張地圖
  const W = 48, H = 36;
  // 圖塊編號＝art/town/tiles.png 的順序（tools/town_sprites.py）
  const T = { grass: 0, grass2: 1, flower: 2, road: 3, lineH: 4, lineV: 5, walk: 6, plaza: 7, water: 8, dirt: 10, hedge: 11,
    sand: 13, sea: 14, paddy: 16, hill: 17, rock: 18, gravel: 19 };   // 13 起：彰化地圖（tools/artkit/tiles2.py 從前面的格重新上色）；water、sea 下一格是水面動畫第二格
  const SOLID_TILE = new Set([T.water, T.hedge]);
  const g = new Uint8Array(W * H);
  const fill = (x0, y0, x1, y1, t) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y * W + x] = t; };
  // 草地底（兩種草交錯一點，看起來不死板）
  for (let i = 0; i < W * H; i++) g[i] = ((i * 7919) % 11) < 3 ? T.grass2 : T.grass;
  for (let i = 0; i < 60; i++) g[(i * 2654435761 >>> 0) % (W * H)] = T.flower;
  fill(22, 1, 25, 15, T.walk); fill(23, 1, 24, 15, T.road);               // 北邊直路＋人行道
  for (let y = 2; y <= 14; y += 3) g[y * W + 23] = g[y * W + 24] = T.lineV;
  fill(1, 16, 46, 19, T.walk); fill(1, 17, 46, 18, T.road);               // 東西向大路＋人行道
  for (let x = 2; x <= 45; x += 3) if (x < 22 || x > 25) g[17 * W + x] = T.lineH;
  fill(17, 20, 30, 30, T.plaza); fill(22, 31, 25, 34, T.walk);            // 中央廣場、往南小路
  fill(36, 22, 43, 27, T.water);                                          // 東南小池塘
  fill(5, 6, 9, 9, T.dirt); fill(39, 6, 43, 9, T.dirt);                   // 建設預留區
  fill(0, 0, W - 1, 0, T.hedge); fill(0, H - 1, W - 1, H - 1, T.hedge); fill(0, 0, 0, H - 1, T.hedge); fill(W - 1, 0, W - 1, H - 1, T.hedge);
  // 第三階段：四個出口打開，接到外面的沙盒世界（js/world/rules.js 的泥土小路）
  fill(22, 0, 25, 0, T.walk); fill(23, 0, 24, 0, T.dirt); fill(22, H - 1, 25, H - 1, T.walk); fill(23, H - 1, 24, H - 1, T.dirt);
  fill(0, 16, 0, 19, T.walk); fill(0, 17, 0, 18, T.dirt); fill(W - 1, 16, W - 1, 19, T.walk); fill(W - 1, 17, W - 1, 18, T.dirt);

  // 建築：x,y＝占地左上角格、w,h＝占地格數（擋路）；門在占地正下方中間那格。img＝art/town/<img>.png（底部置中貼齊占地下緣）
  // act：互動做什麼（town.js 處理）；state：open 已開放、site 工地、soon 下一批開放
  const B = [
    { k: 'hq', n: '星鴻總部', img: 'hq', x: 13, y: 12, w: 5, h: 4, act: 'hq', state: 'open' },
    { k: 'arcade', n: '電玩遊樂場', img: 'arcade', x: 27, y: 12, w: 4, h: 4, act: 'games', state: 'open' },
    { k: 'hall', n: '榮譽殿堂', img: 'hall', x: 33, y: 12, w: 4, h: 4, act: 'hall', state: 'open' },
    { k: 'studio', n: '小米工作室', img: 'studio', x: 6, y: 13, w: 3, h: 3, act: 'xiaomi', state: 'open' },
    { k: 'shop', n: '建材商店', img: 'shop', x: 13, y: 6, w: 4, h: 4, act: 'shop', state: 'soon' },
    { k: 'temple', n: '土地公廟', img: 'temple', x: 27, y: 6, w: 4, h: 4, act: 'temple', state: 'open' },
    { k: 'museum', n: '星鴻紀念館', img: 'museum', x: 33, y: 6, w: 4, h: 4, act: 'museum', state: 'open' },
    { k: 'site1', n: '建設預留區', img: 'site', x: 5, y: 6, w: 4, h: 3, act: 'site', state: 'site' },
    { k: 'site2', n: '建設預留區', img: 'site', x: 39, y: 6, w: 4, h: 3, act: 'site', state: 'site' },
    { k: 'home1', n: '個人住宅', img: 'house', x: 4, y: 29, w: 3, h: 2, act: 'home', state: 'soon' },
    { k: 'home2', n: '個人住宅', img: 'house', x: 9, y: 29, w: 3, h: 2, act: 'home', state: 'soon' },
    { k: 'home3', n: '個人住宅', img: 'house', x: 13, y: 29, w: 3, h: 2, act: 'home', state: 'soon' },
    { k: 'home4', n: '個人住宅', img: 'house', x: 33, y: 30, w: 3, h: 2, act: 'home', state: 'soon' },
  ];
  // 小物件：x,y＝腳下那格；solid＝擋路
  const P = [{ k: 'fountain', x: 23, y: 25, w: 2, h: 1, solid: 1 }, { k: 'stall', x: 19, y: 22, solid: 1 }, { k: 'stall', x: 28, y: 22, solid: 1 },
    { k: 'bench', x: 19, y: 28 }, { k: 'bench', x: 28, y: 28 }];
  for (let x = 4; x <= 46; x += 6) if (x < 20 || x > 27) P.push({ k: 'lamp', x, y: 16, solid: 1 });
  [[2, 3], [10, 3], [18, 3], [44, 3], [2, 12], [44, 13], [2, 22], [6, 24], [11, 22], [14, 25], [33, 22], [45, 21], [45, 29], [40, 31], [28, 33], [18, 33], [2, 33], [44, 33], [20, 3], [31, 3], [37, 3]]
    .forEach(([x, y]) => P.push({ k: 'tree', x, y, solid: 1 }));

  const solid = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (SOLID_TILE.has(g[i])) solid[i] = 1;
  for (const b of B) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) solid[y * W + x] = 1;
  for (const p of P) if (p.solid) for (let x = p.x; x < p.x + (p.w || 1); x++) solid[p.y * W + x] = 1;
  for (const b of B) b.door = [b.x + Math.floor(b.w / 2), b.y + b.h];   // 門口那格（不擋路）

  Q.TOWN_MAP = { w: W, h: H, spawn: [24, 28], tiles: g, solid, buildings: B, props: P, T };
})(typeof window !== 'undefined' ? window : globalThis);
