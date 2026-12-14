// world/map.js — 星鴻物語地圖：戰爭迷霧（走過的區塊才看得到）、小地圖（右上）、世界地圖（M 鍵或點小地圖；彰化／地標／台灣）。
// 只在進星鴻物語時載入（meta.js）。地形、鄉鎮、區域都來自 js/world/rules.js（跟伺服器同一份），這裡只負責畫。
// 地圖底圖：1 格 1 像素的整張彰化（OV），按需一塊一塊算（先算玩家附近），不會一次卡住畫面。
window.Q = window.Q || {};
(function (Q) {
  const geo = Q.geography, WR = Q.WR, T = WR.T, TR = Q.TRANSIT, Wd = Q.town.world, me = Wd.me, B = WR.WORLD, CH = WR.CH;
  const $ = (s) => document.querySelector(s);
  const grid = Q.regions.grid(B, CH);
  const OW = B.x1 - B.x0, OH = B.y1 - B.y0;
  const OLD_FOG = 'qsj.fog.changhua', FOG_KEY = OLD_FOG + '.v2';
  let fogDirty = false, fogSaveT = 0;
  function loadFog() {
    for (const key of [FOG_KEY, OLD_FOG]) {
      const s = Q.store.get(key);
      if (!s) continue;
      try {
        const bytes = Uint8Array.from(atob(s), c => c.charCodeAt(0));
        if (key === FOG_KEY && bytes.length !== Math.ceil(grid.count / 8)) continue;
        fogDirty = key === OLD_FOG;
        return grid.fog(bytes, fogDirty);
      } catch { /* 壞掉的紀錄可退回上一版 */ }
    }
    return grid.fog();
  }
  const fog = loadFog(), seen = fog.has;
  function reveal() {
    const [pcx, pcy] = WR.chunkOf(Math.floor(me.x), Math.floor(me.y));
    for (let y = pcy - 1; y <= pcy + 1; y++) for (let x = pcx - 1; x <= pcx + 1; x++)
      if (fog.add(x, y)) fogDirty = true;
  }
  function revealArea(wx, wy, rad = 4) {
    const [pcx, pcy] = WR.chunkOf(Math.floor(wx), Math.floor(wy));
    let n = 0;
    for (let y = pcy - rad; y <= pcy + rad; y++) for (let x = pcx - rad; x <= pcx + rad; x++)
      if (Math.hypot(x - pcx, y - pcy) <= rad + 0.5 && fog.add(x, y)) { fogDirty = true; n++; }
    if (n) saveFog();
    return n;
  }
  function saveFog() {
    if (!fogDirty) return;
    Q.store.set(FOG_KEY, btoa(String.fromCharCode(...fog.bytes)));
    fogDirty = false;
  }
  for (let y = -16; y < 64; y += CH) for (let x = -16; x < 80; x += CH)
    if (fog.add(...WR.chunkOf(x, y))) fogDirty = true;

  // ===== 地圖底圖（1 格 1 像素）=====
  const COL = {
    [T.grass]: [95, 154, 58], [T.grass2]: [79, 138, 52], [T.flower]: [110, 164, 74], [T.road]: [90, 90, 96], [T.lineH]: [90, 90, 96], [T.lineV]: [90, 90, 96],
    [T.walk]: [154, 154, 154], [T.plaza]: [214, 192, 140], [T.water]: [74, 154, 200], [T.dirt]: [176, 140, 98], [T.hedge]: [47, 90, 42],
    [T.sand]: [226, 206, 150], [T.sea]: [52, 112, 170], [T.paddy]: [127, 176, 122], [T.hill]: [119, 128, 63], [T.rock]: [138, 134, 122], [T.gravel]: [172, 164, 146],
  };
  const ov = document.createElement('canvas'); ov.width = OW; ov.height = OH;
  const og = ov.getContext('2d');
  // 縣圖上只公開道路輪廓，保持探索記錄與地形迷霧。
  const routeLayer = ov.cloneNode(), rg = routeLayer.getContext('2d');
  const done = new Uint8Array(grid.count);
  let left = grid.count;
  function invalidate(cx, cy) {
    const i = grid.index(cx, cy);
    if (i >= 0 && done[i]) { done[i] = 0; left++; }
  }
  const highway = [255, 215, 129], connector = [230, 210, 171];
  function paintChunk(cx, cy) {
    const i = grid.index(cx, cy);
    if (i < 0 || done[i]) return;
    const im = og.createImageData(CH, CH), routes = rg.createImageData(CH, CH), d = im.data, M = Q.TOWN_MAP;
    for (let j = 0; j < CH; j++) for (let k = 0; k < CH; k++) {
      const x = cx * CH + k, y = cy * CH + j, road = geo.at(Wd.W, x, y);
      const c = road ? (road.main ? highway : connector) : COL[WR.baseTile(x, y)] || [0, 0, 0], p = (j * CH + k) * 4;
      if (road) {
        routes.data.set(c, p);
        routes.data[p+3] = road.main ? 184 : 120;
      }
      const bld = x >= 0 && y >= 0 && x < M.w && y < M.h && M.solid[y * M.w + x] && !WR.SOLID_T.has(M.tiles[y * M.w + x]);   // 小鎮建築畫成屋頂色
      const L = WR.locked(x, y) ? 0.45 : 1;
      d[p] = (bld ? 196 : c[0]) * L; d[p + 1] = (bld ? 92 : c[1]) * L; d[p + 2] = (bld ? 72 : c[2]) * L; d[p + 3] = 255;
    }
    og.putImageData(im, cx * CH - B.x0, cy * CH - B.y0);
    rg.putImageData(routes, cx * CH - B.x0, cy * CH - B.y0);
    done[i] = 1; left--;
  }
  // 先補齊小地圖視野。只在打開全圖時處理遠處，不把遊戲時間當成完成進度。
  function paintArea(x0, y0, x1, y1) {
    if (!left) return;
    for (let y = Math.max(grid.y0, Math.floor(y0 / CH)); y < Math.min(grid.y1, Math.ceil(y1 / CH)); y++)
      for (let x = Math.max(grid.x0, Math.floor(x0 / CH)); x < Math.min(grid.x1, Math.ceil(x1 / CH)); x++)
        paintChunk(x, y);
  }

  // ===== 小地圖：右上、80×50 格（觸控／窄螢幕 64×40）、每 0.2 秒重畫；點一下開世界地圖 =====
  const box = document.createElement('div'); box.id = 'townMini'; box.className = 'townMini'; box.title = '地圖（M）';
  box.innerHTML = '<canvas></canvas><p></p>';
  box.setAttribute('role','button'); box.tabIndex = 0; box.setAttribute('aria-label','開啟世界地圖');
  box.addEventListener('keydown', e => {
    if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); e.stopPropagation(); openMap('changhua'); }
  });
  $('#town').append(box);
  const mc = box.querySelector('canvas'), mg = mc.getContext('2d'), cap = box.querySelector('p');
  box.addEventListener('click', (e) => { e.stopPropagation(); openMap('changhua'); });
  box.addEventListener('pointerdown', (e) => e.stopPropagation());
  let miniT = 0, zoneNow = '';
  // 只標方向與格距。使用共用地圖的地點 ID，縮放或重新開圖不另存一份座標。
  let destination = [...WR.PLACES, ...geo.places].find(p => p.id === Q.store.get('qsj.waypoint.changhua'));
  const pins = [];
  const guide = document.createElement('small');
  guide.hidden = true;
  box.append(guide);
  function select(p) {
    destination = destination === p ? undefined : p;
    Q.store.set('qsj.waypoint.changhua', destination?.id || '');
    waypoint(); describe();
  }
  // 探索與地圖共用抵達半徑。遊記只存這台裝置，不發獎也不要求固定路線。
  const distanceTo = p => Math.round(Math.hypot(p.x + 0.5 - me.x, p.y + 0.5 - me.y));
  const arrived = p => distanceTo(p) <= 3;
  const highlights = [
    ['buddha', '山城', '在大佛旁看彰化市街，山腳下有名的是肉圓。', '登高開地圖'],
    ['lukang-street', '老街', '沿紅磚街屋找傳統糕餅，試試鹿港的牛舌餅。', '進老街喝麵茶'],
    ['sugar_factory', '鐵道', '五分車曾載著甘蔗進廠，窄軌旁飄著糖香。', '進糖廠吃枝仔冰'],
    ['lighthouse', '海岸', '黑白條紋的芳苑燈塔旁是王功漁港，別錯過蚵仔嗲。', '登塔望海'],
  ].map(([id, theme, text, effect]) => ({
    place: geo.places.find(p => p.id === id), theme, text, effect,
  })).filter(h => h.place?.img && h.place.area);
  let owner = '', stamps = new Set();
  function journal() {
    if (owner !== me.id) {
      owner = me.id;
      stamps = new Set((Q.store.get('qsj.changhua.visits.' + owner) || '').split(',').filter(Boolean));
    }
    return highlights.map(h => ({ ...h, visited: stamps.has(h.place.id), distance: distanceTo(h.place) }));
  }
  function recordVisit() {
    if (!me.id || !Wd.online() || Wd.isTransit() || Wd.inRoom()) return;
    if (owner !== me.id) journal();
    for (const { place } of highlights) {
      if (stamps.has(place.id) || !arrived(place)) continue;
      stamps.add(place.id);
      Q.store.set('qsj.changhua.visits.' + owner, [...stamps].join(','));
      Q.play?.discovered(place.n);
    }
  }
  function guideTo(id) {
    const p = highlights.find(h => h.place.id === id)?.place;
    if (!p) return;
    if (p !== destination) select(p);
    Q.play.panel('');
    waypoint();
  }
  function waypoint() {
    guide.hidden = !destination;
    if (!destination) return;
    const dx = destination.x + 0.5 - me.x, dy = destination.y + 0.5 - me.y;
    const distance = distanceTo(destination);
    const arrow = ['→','↘','↓','↙','←','↖','↑','↗'][(Math.round(Math.atan2(dy,dx) * 4 / Math.PI) + 8) % 8];
    const name = destination.sub || destination.n;
    const label = arrived(destination) ? '抵達' + name : arrow + ' ' + name + ' ' + distance + '格';
    if (guide.textContent !== label) guide.textContent = label;
  }
  function nearPlace() { let b = null, bd = 40; for (const p of WR.PLACES) { const d = Math.hypot(p.x - me.x, p.y - me.y); if (d < bd) { bd = d; b = p; } } return b; }
  function drawMini() {
    waypoint();
    const n = box.offsetWidth >= 160 ? 80 : 64, s = 2;
    const h = Math.round(n / 1.6);
    if (mc.width !== n * s) { mc.width = n * s; mc.height = h * s; }
    mg.imageSmoothingEnabled = false; mg.fillStyle = '#1c1e34'; mg.fillRect(0, 0, mc.width, mc.height);
    const x0 = Math.round(me.x - n / 2), y0 = Math.round(me.y - h / 2);
    paintArea(x0, y0, x0 + n, y0 + h);
    mg.drawImage(ov, x0 - B.x0, y0 - B.y0, n, h, 0, 0, n * s, h * s);
    fogOver(mg, x0, y0, x0 + n, y0 + h, s, x0, y0, 0.92);
    const dot = (x, y, c, r) => { mg.fillStyle = c; mg.fillRect(Math.round((x - x0) * s - r), Math.round((y - y0) * s - r), r * 2, r * 2); };
    for (const p of geo.places) {
      const status = Q.LANDMARKS.discovery(p.id, seen(...WR.chunkOf(p.x,p.y)));
      if (status === 'closed' || (status === 'unseen' && p !== destination)) continue;
      dot(p.x+.5,p.y+.5,'#172039',4);
      dot(p.x+.5,p.y+.5,p === destination ? '#ffca38' : '#a2f7ef',3);
    }
    if (Q.play && Q.play.mobs) for (const m of Q.play.mobs.values()) if (!m.dead) dot(m.x, m.y, '#ff6b6b', 2);
    if (TR) for (const v of TR.vehiclesAt()) dot(v.x, v.y, v.kind === 'train' ? '#63b3ff' : v.color, 3);
    for (const o of Wd.others.values()) dot(o.x, o.y, '#ffffff', 2);
    mg.fillStyle = '#ffc93c'; mg.strokeStyle = '#23222e'; mg.lineWidth = 2;   // 自己：箭頭朝面向
    const a = [Math.PI / 2, Math.PI, 0, -Math.PI / 2][me.d] || 0, cx = n / 2 * s, cy = h / 2 * s;
    mg.beginPath(); mg.moveTo(cx + Math.cos(a) * 7, cy + Math.sin(a) * 7); mg.lineTo(cx + Math.cos(a + 2.4) * 6, cy + Math.sin(a + 2.4) * 6); mg.lineTo(cx + Math.cos(a - 2.4) * 6, cy + Math.sin(a - 2.4) * 6); mg.closePath(); mg.stroke(); mg.fill();
    const road = geo.at(Wd.W, Math.floor(me.x), Math.floor(me.y));
    const z = WR.zoneAt(Math.floor(me.x), Math.floor(me.y)), p = nearPlace(), txt = `${WR.ZONES[z]}${p && z !== 'town' ? '・' + p.n + '附近' : ''}`;
    const env = Q.townEnv, envTag = env ? (env.weather === 'rain' ? ' 🌧' : env.weather === 'breeze' ? ' 🍃' : env.weather === 'mist' ? ' 🌫' : env.night ? ' 🌙' : env.dusk ? ' 🌇' : ' ☀') : '';
    const caption = (road ? WR.ZONES[z] + '・' + road.name : txt) + envTag;
    if (caption !== zoneNow) { zoneNow = caption; cap.textContent = caption; cap.className = 'z-' + z; }
  }
  // 沒探索過的 chunk 蓋黑霧（a＝濃度）
  function fogOver(g, x0, y0, x1, y1, s, ox, oy, a) {
    g.fillStyle = `rgba(20,22,40,${a})`;
    for (let cy = Math.floor(y0 / CH); cy <= Math.floor((y1 - 1) / CH); cy++) for (let cx = Math.floor(x0 / CH); cx <= Math.floor((x1 - 1) / CH); cx++)
      if (!seen(cx, cy)) { const a0 = Math.floor((cx * CH - ox) * s), b0 = Math.floor((cy * CH - oy) * s); g.fillRect(a0, b0, Math.floor((cx * CH + CH - ox) * s) - a0, Math.floor((cy * CH + CH - oy) * s) - b0); }   // 邊界取整數，相鄰兩塊不重疊也不留縫
  }

  // ===== 世界地圖：彰化（整張、迷霧、鄉鎮、區域圖例、自己的位置）／台灣（全島，只有彰化開放）=====
  const TAIWAN = [[121.53, 25.30], [121.75, 25.15], [121.93, 25.02], [121.85, 24.85], [121.86, 24.59], [121.65, 24.30], [121.61, 23.98], [121.50, 23.50], [121.40, 23.10], [121.15, 22.75],
    [120.95, 22.40], [120.85, 21.90], [120.75, 21.95], [120.62, 22.30], [120.45, 22.45], [120.28, 22.62], [120.15, 22.95], [120.10, 23.20], [120.15, 23.50], [120.20, 23.75], [120.30, 23.95],
    [120.50, 24.27], [120.70, 24.60], [120.92, 24.85], [121.10, 25.05], [121.30, 25.15], [121.45, 25.25]];
  const CHANGHUA = [[120.45, 24.20], [120.62, 24.12], [120.68, 23.85], [120.60, 23.79], [120.24, 23.82], [120.30, 23.95], [120.40, 24.08]];
  // 區域框架：之後開放其他縣市＝把 open 改成 true、在 rules.js 加那個地區的地理（各自一個世界／Town DO），見 docs/sandbox.md
  const REGIONS = [
    { id: 'keelung', n: '基隆', c: [121.74, 25.13] }, { id: 'taipei', n: '台北', c: [121.56, 25.04] }, { id: 'newtaipei', n: '新北', c: [121.70, 24.92] },
    { id: 'taoyuan', n: '桃園', c: [121.22, 24.93] }, { id: 'hsinchu', n: '新竹', c: [121.0, 24.75] }, { id: 'miaoli', n: '苗栗', c: [120.88, 24.50] },
    { id: 'taichung', n: '台中', c: [120.80, 24.22] }, { id: 'changhua', n: '彰化', c: [120.48, 23.99], open: 1 }, { id: 'nantou', n: '南投', c: [120.97, 23.85] },
    { id: 'yunlin', n: '雲林', c: [120.38, 23.70] }, { id: 'chiayi', n: '嘉義', c: [120.45, 23.45] }, { id: 'tainan', n: '台南', c: [120.25, 23.10] },
    { id: 'kaohsiung', n: '高雄', c: [120.50, 22.85] }, { id: 'pingtung', n: '屏東', c: [120.60, 22.45] }, { id: 'yilan', n: '宜蘭', c: [121.70, 24.65] },
    { id: 'hualien', n: '花蓮', c: [121.45, 23.80] }, { id: 'taitung', n: '台東', c: [121.05, 22.90] }, { id: 'penghu', n: '澎湖', c: [119.58, 23.57] },
  ];
  const dlg = document.createElement('div'); dlg.id = 'townMap'; dlg.className = 'townMap'; dlg.hidden = true; dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-label', '世界地圖');
  dlg.innerHTML = '<header><button type="button" data-tab="changhua">彰化</button><button type="button" data-tab="landmarks">地標</button><button type="button" data-tab="taiwan">台灣</button><span></span><button type="button" data-close aria-label="關閉">✕</button></header><canvas></canvas><div class="tmFilter" hidden></div><div class="tmPlaces" hidden></div><ul class="tmLegend"></ul>';
  $('#town').append(dlg);
  const wc = dlg.querySelector('canvas'), wg = wc.getContext('2d'), info = dlg.querySelector('header span');
  const filterBar = dlg.querySelector('.tmFilter'), list = dlg.querySelector('.tmPlaces');
  const NORTH_AREAS = new Set(['彰化市', '鹿港鎮', '和美鎮', '伸港鄉', '線西鄉', '福興鄉', '秀水鄉', '花壇鄉', '芬園鄉']);
  const MID_AREAS = new Set(['員林市', '大村鄉', '永靖鄉', '埔心鄉', '溪湖鎮', '埔鹽鄉']);
  const LM_FILTERS = [
    ['all', '全部'], ['station', '車站交通'], ['north', '北彰海線'], ['mid', '中彰核心'],
    ['south', '南彰濁水溪'], ['care', '醫療廟宇'], ['street', '老街市集'],
  ];
  let lmFilter = 'all';
  const matchFilter = (p, f) => {
    if (f === 'all') return true;
    const b = geo.landmarks.find(x => x.id === p.id);
    const cat = b?.cat || '';
    if (f === 'station') return cat === 'station' || p.id === 'bus' || p.id === 'roundhouse' || p.id === 'minsheng';
    if (f === 'north') return NORTH_AREAS.has(p.area);
    if (f === 'mid') return MID_AREAS.has(p.area);
    if (f === 'south') return !NORTH_AREAS.has(p.area) && !MID_AREAS.has(p.area);
    if (f === 'care') return cat === 'hospital' || cat === 'temple';
    if (f === 'street') return cat === 'lukang_st' || cat === 'market' || cat === 'skybridge';
    return true;
  };
  for (const [k, labelText] of LM_FILTERS) {
    const fb = document.createElement('button');
    fb.type = 'button'; fb.dataset.filter = k; fb.textContent = labelText;
    fb.classList.toggle('on', k === lmFilter);
    fb.onclick = () => {
      lmFilter = k;
      for (const x of filterBar.children) x.classList.toggle('on', x.dataset.filter === k);
      for (const btn of list.children) btn.hidden = !matchFilter(geo.places.find(p => p.id === btn.dataset.place), k);
    };
    filterBar.append(fb);
  }
  for (const p of geo.places) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.dataset.place = p.id;
    const icon = document.createElement('img'), name = document.createElement('span'), area = document.createElement('small');
    icon.alt = ''; icon.loading = 'lazy'; icon.decoding = 'async'; icon.src = 'art/town/' + p.img;
    name.textContent = p.n; area.textContent = p.area;
    name.prepend(area); btn.append(icon, name); list.append(btn);
    btn.onclick = () => { select(p); openMap('changhua'); };
  }
  let tab = '', fit = null, raf = 0;
  ['click', 'pointerdown'].forEach((ev) => dlg.addEventListener(ev, (e) => e.stopPropagation()));
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && b.dataset.close !== undefined) return closeMap();
    if (b && b.dataset.tab) return openMap(b.dataset.tab);
    if (e.target === wc && tab === 'changhua') {
      const rect = wc.getBoundingClientRect(), k = wc.width / rect.width;
      const x = (e.clientX - rect.left) * k, y = (e.clientY - rect.top) * k;
      let nearest, best = 20 * k;
      for (const pin of pins) {
        const d = Math.min(Math.hypot(pin.x-x, pin.y-y), Math.hypot(Math.max(0, Math.abs(pin.a-x)-pin.w), pin.b-y));
        if (d < best) { nearest = pin.p; best = d; }
      }
      if (nearest) select(nearest);
      return;
    }
    if (e.target === wc && tab === 'taiwan' && fit) {   // 點縣市
      const r = wc.getBoundingClientRect(), k = wc.width / r.width, x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k;
      let best = null, bd = 40 * k; for (const g of REGIONS) { const [gx, gy] = fit(g.c); const d = Math.hypot(gx - x, gy - y); if (d < bd) { bd = d; best = g; } }
      if (best) { if (best.open) openMap('changhua'); else info.textContent = `${best.n}：還沒開放（之後會一區一區開）`; }
    }
  });
  const LEGEND = [['安全區', '#9fe6a0'], ['建地區', '#ffc93c'], ['幹道', '#ffd781'], ['台鐵', '#7ec8ff'], ['公車／火車', '#f5a623'], ['跨河橋', '#ffffff'], ['未開放', '#3a3c58']];
  function describe() {
    info.textContent = tab === 'landmarks' ? '選擇地標，再點一次取消標記' : tab === 'taiwan' ? '目前開放彰化，點選進入' :
      destination ? '已標記' + destination.n + '，再點一次取消。小地圖顯示直線格距。' : '點地名標記方向，回到小地圖看距離';
  }
  function openMap(t) {
    if (Q.build?.isOn()) Q.build.toggle(false);
    Q.play?.panel('');
    Wd.resetInput();
    tab = t; dlg.hidden = false;
    for (const b of dlg.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === t);
    list.hidden = t !== 'landmarks'; filterBar.hidden = list.hidden; wc.hidden = !list.hidden;
    for (const btn of list.children) btn.setAttribute('aria-pressed', String(btn.dataset.place === destination?.id));
    dlg.querySelector('.tmLegend').innerHTML = !list.hidden ? '<li>選地標看方向與格距</li><li>道路取自國土測繪中心，依遊戲比例調整</li>' : t === 'changhua' ? LEGEND.map(([n, c]) => `<li><i style="background:${c}"></i>${n}</li>`).join('') : '<li><i style="background:#ffc93c"></i>可遊玩</li><li><i style="background:#5a5c78"></i>未開放</li>';
    describe();
    cancelAnimationFrame(raf); drawMap();
  }
  function closeMap() { miniT = 0; dlg.hidden = true; tab = ''; cancelAnimationFrame(raf); }
  function drawMap() {
    if (!tab || tab === 'landmarks') return;
    const r = wc.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    wc.width = Math.round(r.width * dpr); wc.height = Math.round(r.height * dpr);
    const W = wc.width, H = wc.height, g = wg; g.imageSmoothingEnabled = false;
    g.fillStyle = '#20304a'; g.fillRect(0, 0, W, H);
    const fs = Math.round((H / dpr < 320 ? 12 : 16) * dpr), text = (s, x, y, c, size = fs) => { g.font = `900 ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = Math.max(3, size / 4); g.strokeStyle = '#23222e'; g.strokeText(s, x, y); g.fillStyle = c; g.fillText(s, x, y); };
    if (tab === 'changhua') {
      paintArea(B.x0, B.y0, B.x1, B.y1);
      const k = Math.min(W / OW, H / OH), ox = (W - OW * k) / 2, oy = (H - OH * k) / 2, X = (x) => ox + (x - B.x0) * k, Y = (y) => oy + (y - B.y0) * k;
      g.drawImage(ov, ox, oy, OW * k, OH * k);
      fogOver(g, B.x0, B.y0, B.x1, B.y1, k, B.x0 - ox / k, B.y0 - oy / k, 0.68);
      g.drawImage(routeLayer, ox, oy, OW * k, OH * k);
      // 台鐵路線（黑白虛線）與大肚溪跨河橋梁
      if (TR) {
        const strokeRail = (pts) => {
          g.beginPath();
          pts.forEach(([rx, ry], i) => { if (i) g.lineTo(X(rx), Y(ry)); else g.moveTo(X(rx), Y(ry)); });
          g.strokeStyle = '#1b263b'; g.lineWidth = 3 * dpr; g.setLineDash([]); g.stroke();
          g.strokeStyle = '#8ad3ff'; g.lineWidth = 1.6 * dpr; g.setLineDash([5 * dpr, 5 * dpr]); g.stroke();
          g.setLineDash([]);
        };
        strokeRail(TR.RAIL_MAIN);
        strokeRail(TR.RAIL_JIJI);
      }
      for (const b of WR.BRIDGES || []) {
        const sp = WR.bridgeSpan(b);
        g.strokeStyle = b.rail ? '#8ad3ff' : '#ffffff';
        g.lineWidth = (b.rail ? 2.5 : 3.5) * dpr;
        g.beginPath(); g.moveTo(X(b.x + 1), Y(sp.y0)); g.lineTo(X(b.x + 1), Y(sp.y1)); g.stroke();
      }
      const O = WR.OLD;   // 建地區
      g.setLineDash([6 * dpr, 4 * dpr]); g.strokeStyle = '#ffc93c'; g.lineWidth = 2 * dpr; g.strokeRect(X(O.x0), Y(O.y0), (O.x1 - O.x0) * k, (O.y1 - O.y0) * k); g.setLineDash([]);
      g.strokeStyle = '#9fe6a0'; for (const p of WR.PLACES) { const rr = (p.town ? 30 : p.compact ? 6 : WR.SAFE + 3) * k; g.beginPath(); g.arc(X(p.x), Y(p.y), rr, 0, Math.PI * 2); g.stroke(); }
      // 動態公車與火車位置
      if (TR) for (const v of TR.vehiclesAt()) {
        g.fillStyle = '#172236'; g.fillRect(X(v.x) - 3.5 * dpr, Y(v.y) - 3.5 * dpr, 7 * dpr, 7 * dpr);
        g.fillStyle = v.kind === 'train' ? '#63b3ff' : v.color; g.fillRect(X(v.x) - 2.5 * dpr, Y(v.y) - 2.5 * dpr, 5 * dpr, 5 * dpr);
      }
      // 地名保留原座標，窄螢幕才將文字往空白處挪，避免 26 鄉鎮互蓋。
      const used = [];
      pins.length = 0;
      const smallFs = Math.round(fs * 0.78);
      function placeLabel(p, color, size) {
        const x = X(p.x), y = Y(p.y), pad = 2 * dpr, w = p.n.length * size / 2 + pad;
        for (const [dx,dy] of [[0,0],[0,-1],[0,1],[-1,0],[1,0],[0,2],[0,-2],[-1,-1],[1,1],[-1,1],[1,-1]]) {
          const a = Math.max(w, Math.min(W-w, x + dx * (w+pad)));
          const b = Math.max(size+pad, Math.min(H-pad, y+size/2 + dy*(size+pad)));
          if (used.some(r => Math.abs(a-r.a) < w+r.w && Math.abs(b-r.b) < Math.max(size,r.size)*0.85+pad)) continue;
          if (p.id) pins.push({p,x,y,a,b:b-size/2,w});
          if (p === destination) {
            g.strokeStyle = '#ffce52'; g.lineWidth = 3*dpr;
            g.beginPath(); g.arc(x,y,9*dpr,0,Math.PI*2); g.stroke();
            g.fillStyle = '#ffce52'; g.beginPath(); g.arc(x,y,3*dpr,0,Math.PI*2); g.fill();
          }
          text(p.n, a, b, p === destination ? '#ffdb72' : color, size);
          used.push({a,b,w,size}); return;
        }
        // 極窄螢幕仍保留點擊點位
        if (p.id) pins.push({p,x,y,a:x,b:y,w:8*dpr});
      }
      for (const p of geo.places) {
        if (p === destination) placeLabel(p, '#ffdb72', fs);
        else if (seen(...WR.chunkOf(p.x,p.y))) {
          g.fillStyle = '#a2f7ef'; g.fillRect(X(p.x)-2*dpr, Y(p.y)-2*dpr, 4*dpr, 4*dpr);
        }
      }
      for (const p of WR.PLACES) placeLabel(p, p.town ? '#ffdb72' : '#fffaf1', p.town ? fs + 2*dpr : p.compact ? smallFs : Math.round(fs * 0.9));
      for (const L of WR.LABELS) placeLabel(L, L.lock ? '#aebcce' : '#c4e5ff', smallFs);
      for (const o of Wd.others.values()) { g.fillStyle = '#ffffff'; g.fillRect(X(o.x) - 2 * dpr, Y(o.y) - 2 * dpr, 4 * dpr, 4 * dpr); }
      const pulse = 4 + 2 * Math.sin(performance.now() / 200);
      g.fillStyle = '#ffc93c'; g.strokeStyle = '#23222e'; g.lineWidth = 2 * dpr; g.beginPath(); g.arc(X(me.x), Y(me.y), pulse * dpr, 0, Math.PI * 2); g.fill(); g.stroke();
      raf = requestAnimationFrame(drawMap);
    } else {
      const lon0 = 119.3, lon1 = 122.1, lat0 = 21.8, lat1 = 25.4, cosl = Math.cos(23.7 * Math.PI / 180);
      const k = Math.min(W / ((lon1 - lon0) * cosl), H / (lat1 - lat0)) * 0.94, ox = (W - (lon1 - lon0) * cosl * k) / 2, oy = (H - (lat1 - lat0) * k) / 2;
      fit = ([lon, lat]) => [ox + (lon - lon0) * cosl * k, oy + (lat1 - lat) * k];
      const poly = (pts, fill, stroke) => { g.beginPath(); pts.forEach((p, i) => { const [x, y] = fit(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2 * dpr; g.stroke(); } };
      poly(TAIWAN, '#5a5c78', '#23222e');
      const [px, py] = fit([119.58, 23.57]); g.fillStyle = '#5a5c78'; g.fillRect(px - 6 * dpr, py - 8 * dpr, 12 * dpr, 16 * dpr);   // 澎湖
      poly(CHANGHUA, '#ffc93c', '#23222e');
      for (const R of REGIONS) { const [x, y] = fit(R.c); text(R.n, x, y + 5 * dpr, R.open ? '#23222e' : '#cfd0e0', R.open ? Math.round(fs * 1.1) : Math.round(fs * 0.85)); if (R.open) text('可遊玩', x, y + 22 * dpr, '#ffc93c', Math.round(fs * 0.8)); }
    }
  }
  addEventListener('resize', () => { if (tab) { cancelAnimationFrame(raf); drawMap(); } });

  // ===== town.js 每一張呼叫：迷霧、小地圖 0.2 秒一次、迷霧 3 秒存一次 =====
  function step(dt) {
    reveal();
    if ((miniT -= dt) <= 0) { miniT = 0.2; recordVisit(); drawMini(); }
    if ((fogSaveT -= dt) <= 0) { fogSaveT = 3; saveFog(); }
  }
  function key(e) {
    if (e.type !== 'keydown') return false;
    if (e.code === 'KeyM') { if (tab) closeMap(); else openMap('changhua'); return true; }
    if (e.code === 'Escape' && tab) { closeMap(); return true; }
    return false;
  }
  Q.map = { journal, guideTo, invalidate, step, key, open: openMap, close: closeMap, seen, revealArea, saveFog, isOpen: () => !!tab };
})(window.Q);
