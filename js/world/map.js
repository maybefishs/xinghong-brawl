// world/map.js — 星鴻物語地圖：戰爭迷霧（走過的區塊才看得到）、小地圖（右上）、世界地圖（M 鍵或點小地圖；彰化／台灣兩頁）。
// 只在進星鴻物語時載入（meta.js）。地形、鄉鎮、區域都來自 js/world/rules.js（跟伺服器同一份），這裡只負責畫。
// 地圖底圖：1 格 1 像素的整張彰化（OV），按需一塊一塊算（先算玩家附近），不會一次卡住畫面。
window.Q = window.Q || {};
(function (Q) {
  const WR = Q.WR, T = WR.T, Wd = Q.town.world, me = Wd.me, B = WR.WORLD, CH = WR.CH;
  const $ = (s) => document.querySelector(s);
  const GW = (B.x1 - B.x0) / CH, GH = (B.y1 - B.y0) / CH;   // 世界幾塊 chunk 寬、高
  const OW = B.x1 - B.x0, OH = B.y1 - B.y0;

  // ===== 迷霧：走過的 chunk（玩家附近 3×3 塊）記在 localStorage（位元組 base64，約 90 bytes）=====
  const FOG_KEY = 'qsj.fog.changhua';
  const fog = new Uint8Array(Math.ceil(GW * GH / 8));
  try { const s = atob(Q.store.get(FOG_KEY) || ''); for (let i = 0; i < Math.min(s.length, fog.length); i++) fog[i] = s.charCodeAt(i); } catch (e) { /* 壞掉就重新探索 */ }
  const fi = (cx, cy) => (cy - B.y0 / CH) * GW + (cx - B.x0 / CH);
  const seen = (cx, cy) => cx >= B.x0 / CH && cy >= B.y0 / CH && cx < B.x1 / CH && cy < B.y1 / CH && (fog[fi(cx, cy) >> 3] >> (fi(cx, cy) & 7) & 1) === 1;
  let fogDirty = false, fogSaveT = 0;
  function reveal() {
    const [pcx, pcy] = WR.chunkOf(Math.floor(me.x), Math.floor(me.y));
    for (let cy = pcy - 1; cy <= pcy + 1; cy++) for (let cx = pcx - 1; cx <= pcx + 1; cx++) {
      if (cx < B.x0 / CH || cy < B.y0 / CH || cx >= B.x1 / CH || cy >= B.y1 / CH || seen(cx, cy)) continue;
      const i = fi(cx, cy); fog[i >> 3] |= 1 << (i & 7); fogDirty = true;
    }
  }
  function saveFog() { if (!fogDirty) return; fogDirty = false; Q.store.set(FOG_KEY, btoa(String.fromCharCode(...fog))); }
  // 小鎮與周圍一開始就看得到
  for (let y = -16; y < 64; y += CH) for (let x = -16; x < 80; x += CH) { const [cx, cy] = WR.chunkOf(x, y), i = fi(cx, cy); fog[i >> 3] |= 1 << (i & 7); }

  // ===== 地圖底圖（1 格 1 像素）=====
  const COL = {
    [T.grass]: [95, 154, 58], [T.grass2]: [79, 138, 52], [T.flower]: [110, 164, 74], [T.road]: [90, 90, 96], [T.lineH]: [90, 90, 96], [T.lineV]: [90, 90, 96],
    [T.walk]: [154, 154, 154], [T.plaza]: [214, 192, 140], [T.water]: [74, 154, 200], [T.dirt]: [176, 140, 98], [T.hedge]: [47, 90, 42],
    [T.sand]: [226, 206, 150], [T.sea]: [52, 112, 170], [T.paddy]: [127, 176, 122], [T.hill]: [119, 128, 63], [T.rock]: [138, 134, 122], [T.gravel]: [172, 164, 146],
  };
  const ov = document.createElement('canvas'); ov.width = OW; ov.height = OH;
  const og = ov.getContext('2d');
  const done = new Uint8Array(GW * GH);
  let left = GW * GH;
  function paintChunk(cx, cy) {
    const i = fi(cx, cy); if (done[i]) return; done[i] = 1; left--;
    const im = og.createImageData(CH, CH), d = im.data, M = Q.TOWN_MAP;
    for (let j = 0; j < CH; j++) for (let k = 0; k < CH; k++) {
      const x = cx * CH + k, y = cy * CH + j, c = COL[WR.baseTile(x, y)] || [0, 0, 0], p = (j * CH + k) * 4;
      const bld = x >= 0 && y >= 0 && x < M.w && y < M.h && M.solid[y * M.w + x] && !WR.SOLID_T.has(M.tiles[y * M.w + x]);   // 小鎮建築畫成屋頂色
      const L = WR.locked(x, y) ? 0.45 : 1;
      d[p] = (bld ? 196 : c[0]) * L; d[p + 1] = (bld ? 92 : c[1]) * L; d[p + 2] = (bld ? 72 : c[2]) * L; d[p + 3] = 255;
    }
    og.putImageData(im, cx * CH - B.x0, cy * CH - B.y0);
  }
  function paintNear(n) {   // 先畫玩家附近，再往外
    const [pcx, pcy] = WR.chunkOf(Math.floor(me.x), Math.floor(me.y));
    for (let r = 0; r < Math.max(GW, GH) && n > 0; r++) for (let cy = pcy - r; cy <= pcy + r && n > 0; cy++) for (let cx = pcx - r; cx <= pcx + r && n > 0; cx++) {
      if (Math.max(Math.abs(cx - pcx), Math.abs(cy - pcy)) !== r || cx < B.x0 / CH || cy < B.y0 / CH || cx >= B.x1 / CH || cy >= B.y1 / CH) continue;
      if (!done[fi(cx, cy)]) { paintChunk(cx, cy); n--; }
    }
  }

  // ===== 小地圖：右上、80×80 格（觸控／窄螢幕 64×64）、每 0.2 秒重畫；點一下開世界地圖 =====
  const box = document.createElement('div'); box.id = 'townMini'; box.className = 'townMini'; box.title = '地圖（M）';
  box.innerHTML = '<canvas></canvas><p></p>';
  $('#town').append(box);
  const mc = box.querySelector('canvas'), mg = mc.getContext('2d'), cap = box.querySelector('p');
  box.addEventListener('click', (e) => { e.stopPropagation(); openMap('changhua'); });
  box.addEventListener('pointerdown', (e) => e.stopPropagation());
  let miniT = 0, zoneNow = '';
  function nearPlace() { let b = null, bd = 40; for (const p of WR.PLACES) { const d = Math.hypot(p.x - me.x, p.y - me.y); if (d < bd) { bd = d; b = p; } } return b; }
  function drawMini() {
    const px = mc.clientWidth || 160, n = px >= 160 ? 80 : 64, s = 2;
    if (mc.width !== n * s) { mc.width = mc.height = n * s; }
    mg.imageSmoothingEnabled = false; mg.fillStyle = '#1c1e34'; mg.fillRect(0, 0, mc.width, mc.height);
    const x0 = Math.round(me.x - n / 2), y0 = Math.round(me.y - n / 2);
    mg.drawImage(ov, x0 - B.x0, y0 - B.y0, n, n, 0, 0, n * s, n * s);
    fogOver(mg, x0, y0, x0 + n, y0 + n, s, x0, y0, 0.92);
    const dot = (x, y, c, r) => { mg.fillStyle = c; mg.fillRect(Math.round((x - x0) * s - r), Math.round((y - y0) * s - r), r * 2, r * 2); };
    if (Q.play && Q.play.mobs) for (const m of Q.play.mobs.values()) if (!m.dead) dot(m.x, m.y, '#ff6b6b', 2);
    for (const o of Wd.others.values()) dot(o.x, o.y, '#ffffff', 2);
    mg.fillStyle = '#ffc93c'; mg.strokeStyle = '#23222e'; mg.lineWidth = 2;   // 自己：箭頭朝面向
    const a = [Math.PI / 2, Math.PI, 0, -Math.PI / 2][me.d] || 0, cx = n / 2 * s, cy = n / 2 * s;
    mg.beginPath(); mg.moveTo(cx + Math.cos(a) * 7, cy + Math.sin(a) * 7); mg.lineTo(cx + Math.cos(a + 2.4) * 6, cy + Math.sin(a + 2.4) * 6); mg.lineTo(cx + Math.cos(a - 2.4) * 6, cy + Math.sin(a - 2.4) * 6); mg.closePath(); mg.stroke(); mg.fill();
    const z = WR.zoneAt(Math.floor(me.x), Math.floor(me.y)), p = nearPlace(), txt = `${WR.ZONES[z]}${p && z !== 'town' ? '・' + p.n + '附近' : ''}`;
    if (txt !== zoneNow) { zoneNow = txt; cap.textContent = txt; cap.className = 'z-' + z; }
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
  dlg.innerHTML = '<header><button type="button" data-tab="changhua">彰化</button><button type="button" data-tab="taiwan">台灣</button><span></span><button type="button" data-close aria-label="關閉">✕</button></header><canvas></canvas><ul class="tmLegend"></ul>';
  $('#town').append(dlg);
  const wc = dlg.querySelector('canvas'), wg = wc.getContext('2d'), info = dlg.querySelector('header span');
  let tab = '', fit = null, raf = 0;
  ['click', 'pointerdown'].forEach((ev) => dlg.addEventListener(ev, (e) => e.stopPropagation()));
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && b.dataset.close !== undefined) return closeMap();
    if (b && b.dataset.tab) return openMap(b.dataset.tab);
    if (e.target === wc && tab === 'taiwan' && fit) {   // 點縣市
      const r = wc.getBoundingClientRect(), k = wc.width / r.width, x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k;
      let best = null, bd = 40 * k; for (const g of REGIONS) { const [gx, gy] = fit(g.c); const d = Math.hypot(gx - x, gy - y); if (d < bd) { bd = d; best = g; } }
      if (best) { if (best.open) openMap('changhua'); else info.textContent = `${best.n}：還沒開放（之後會一區一區開）`; }
    }
  });
  const LEGEND = [['安全區', '#9fe6a0'], ['建地區（可認領土地）', '#ffc93c'], ['道路', '#b08c62'], ['野外（採集、怪物）', '#5f9a3a'], ['未開放', '#3a3c58'], ['你', '#ffc93c']];
  function openMap(t) {
    tab = t; dlg.hidden = false;
    for (const b of dlg.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === t);
    dlg.querySelector('.tmLegend').innerHTML = t === 'changhua' ? LEGEND.map(([n, c]) => `<li><i style="background:${c}"></i>${n}</li>`).join('') : '<li><i style="background:#ffc93c"></i>可遊玩</li><li><i style="background:#5a5c78"></i>未開放</li>';
    info.textContent = t === 'changhua' ? '彰化縣：北到大肚溪、南到濁水溪、西臨台灣海峽、東到八卦山' : '台灣：目前開放彰化（點彰化進入）';
    cancelAnimationFrame(raf); drawMap();
  }
  function closeMap() { dlg.hidden = true; tab = ''; cancelAnimationFrame(raf); }
  function drawMap() {
    if (!tab) return;
    const r = wc.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    wc.width = Math.round(r.width * dpr); wc.height = Math.round(r.height * dpr);
    const W = wc.width, H = wc.height, g = wg; g.imageSmoothingEnabled = false;
    g.fillStyle = '#20304a'; g.fillRect(0, 0, W, H);
    const fs = Math.round(14 * dpr), text = (s, x, y, c, size = fs) => { g.font = `900 ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = Math.max(3, size / 4); g.strokeStyle = '#23222e'; g.strokeText(s, x, y); g.fillStyle = c; g.fillText(s, x, y); };
    if (tab === 'changhua') {
      if (left) paintNear(left);   // 打開地圖：把還沒算的都算完
      const k = Math.min(W / OW, H / OH), ox = (W - OW * k) / 2, oy = (H - OH * k) / 2, X = (x) => ox + (x - B.x0) * k, Y = (y) => oy + (y - B.y0) * k;
      g.drawImage(ov, ox, oy, OW * k, OH * k);
      fogOver(g, B.x0, B.y0, B.x1, B.y1, k, B.x0 - ox / k, B.y0 - oy / k, 0.86);
      const O = WR.OLD;   // 建地區
      g.setLineDash([6 * dpr, 4 * dpr]); g.strokeStyle = '#ffc93c'; g.lineWidth = 2 * dpr; g.strokeRect(X(O.x0), Y(O.y0), (O.x1 - O.x0) * k, (O.y1 - O.y0) * k); g.setLineDash([]);
      g.strokeStyle = '#9fe6a0'; for (const p of WR.PLACES) { const rr = (p.town ? 30 : WR.SAFE + 3) * k; g.beginPath(); g.arc(X(p.x), Y(p.y), rr, 0, Math.PI * 2); g.stroke(); }
      for (const L of WR.LABELS) text(L.n, X(L.x), Y(L.y), L.lock ? '#9a9cb8' : '#cfe8ff', Math.round(fs * 0.9));
      for (const p of WR.PLACES) text(p.n, X(p.x), Y(p.y) - 4 * dpr, p.town ? '#ffc93c' : '#ffffff', p.town ? Math.round(fs * 1.15) : fs);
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

  // ===== town.js 每一張呼叫：迷霧、底圖（每張最多算 2 塊）、小地圖 0.2 秒一次、迷霧 3 秒存一次 =====
  function step(dt) {
    reveal();
    if (left) paintNear(2);
    if ((miniT -= dt) <= 0) { miniT = 0.2; drawMini(); }
    if ((fogSaveT -= dt) <= 0) { fogSaveT = 3; saveFog(); }
  }
  function key(e) {
    if (e.type !== 'keydown') return false;
    if (e.code === 'KeyM') { if (tab) closeMap(); else openMap('changhua'); return true; }
    if (e.code === 'Escape' && tab) { closeMap(); return true; }
    return false;
  }
  Q.map = { step, key, open: openMap, close: closeMap, seen, saveFog, isOpen: () => !!tab };
})(window.Q);
