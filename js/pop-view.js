// 畫面只讀本機或房主的快照。格位與水柱命中一律由 pop.js 判定。
(function (Q, P) {
  'use strict';
  const root = 'art/pop/';
  const v = new URL(document.currentScript.src).search;
  let manifestTask, townPreview, art;
  const images = new Map(), standIns = new Map();
  const canvas = document.querySelector('#popCanvas');
  let ctx = canvas.getContext('2d', { alpha: false });
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const skin = [194, 120, 254, 342, 187, 283, 154, 45, 215];
  const itemLabel = { capacity: '水球容量', power: '水柱威力', speed: '移動速度',
    shield: '護盾', remote: '遙控', kick: '踢球', pins: '迴紋針', chair: '辦公椅' };
  const pickupText = { capacity: '水球 +1', power: '水柱 +1', speed: '速度 +1', shield: '護盾', remote: '遙控水球', kick: '可以踢球',
    pin: '迴紋針 +1', chair: '坐上辦公椅', pipe: '水柱最長' };
  const toasts = [];   // 撿到道具時頭上飄字：{ slot, text, at }
  const tileName = ['floor', 'wall', 'cabinet', 'desk', 'box', 'debris'];
  const itemMark = { capacity: '+', power: '↔', speed: '»', shield: '◇', remote: '⌁', kick: '➤' };
  let roomLight, lastBlast = -10, lastHud = '';
  const get = (id) => document.getElementById(id);
  const set = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  function loadImage(file) {
    if (!file) return null;
    if (!images.has(file)) {
      const img = new Image();
      img.src = root + file + v;
      images.set(file, img);
    }
    const img = images.get(file);
    return img.complete && img.naturalWidth ? img : null;
  }
  function preload(team = []) {
    manifestTask ??= fetch(root + 'manifest.json' + v).then((response) => response.ok ? response.json() : null)
      .then((manifest) => { art = manifest; return manifest; }).catch(() => null);
    return manifestTask.then((m) => {
      if (!m) return;
      if (m.cover) document.documentElement.style.setProperty('--pop-cover', `url("${root}${m.cover}${v}")`);
      if (!team.length) return;
      for (const set of [m.tiles, m.items, m.enemies]) for (const s of Object.values(set || {})) loadImage(s.file);
      for (const f of team) {
        const id = Q.CHARS[f.c]?.id;
        loadImage(m.characters[id]?.file);
        loadImage(m.balloons[id]?.file);
      }
    });
  }
  function ellipse(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  function rect(x, y, w, h, color, radius = 0) {
    ctx.fillStyle = color;
    if (!radius) { ctx.fillRect(x, y, w, h); return; }
    ctx.beginPath(); ctx.roundRect(x, y, w, h, radius); ctx.fill();
  }
  function prop(entry, x, y, w, h, frame = null) {
    const img = loadImage(entry?.file);
    if (!img) return false;
    const [sx, sy, sw, sh] = frame || [0, 0, img.naturalWidth, img.naturalHeight];
    const scale = Math.min(w / sw, h / sh), dw = sw * scale, dh = sh * scale;
    const [ax, ay] = entry.anchor || [sw / 2, sh];
    ctx.drawImage(img, sx, sy, sw, sh, x - ax * scale, y - ay * scale, dw, dh);
    return true;
  }
  function tileFallback(i, x, y, u, h) {
    const colors = ['#d5cec0', '#dfdfcf', '#75846c', '#c4c6b8', '#d7aa65', '#b0956d'];
    rect(x - u * .41, y - h * .42, u * .82, h * .78, '#536568', u * .08);
    rect(x - u * .42, y - h * .54, u * .84, h * .72, colors[i], u * .06);
    rect(x - u * .29, y - h * .13, u * .58, h * .08, '#f1e9d5', u * .04);
  }
  // 彰化街區地標（先用程式畫，之後可換美術圖）：底部對齊格子下緣，往上長，依 y 排序遮擋
  function landmark(kind, x, y, u, h) {
    const base = y + h * .38;
    ellipse(x, base - h * .02, u * .44, h * .12, '#26393540');
    if (kind === 'tree') {
      rect(x - u * .06, base - h * .5, u * .12, h * .5, '#7a5230', u * .03);
      ellipse(x, base - h * .82, u * .38, h * .36, '#3f8f3a');
      ellipse(x - u * .17, base - h * .66, u * .24, h * .22, '#4fa64a');
      ellipse(x + u * .17, base - h * .68, u * .24, h * .22, '#4fa64a');
      ellipse(x - u * .1, base - h * .96, u * .12, h * .09, '#86cf78');
    } else if (kind === 'stall') {   // 肉圓攤：木頭攤車、紅白遮陽棚、招牌
      rect(x - u * .42, base - h * .55, u * .84, h * .55, '#b7793f', u * .05);
      rect(x - u * .42, base - h * .58, u * .84, h * .1, '#e8c48a', u * .03);
      for (const px of [-.4, .36]) rect(x + u * px, base - h * 1.05, u * .04, h * .5, '#5d4037');
      for (let k = 0; k < 6; k++) rect(x - u * .46 + k * u * .153, base - h * 1.12, u * .154, h * .2, k % 2 ? '#fafafa' : '#d84332');
      rect(x - u * .24, base - h * .44, u * .48, h * .26, '#d84332', u * .04);
      ctx.fillStyle = '#fff'; ctx.font = `900 ${h * .2}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('肉圓', x, base - h * .31);
    } else if (kind === 'garage') {   // 扇形車庫：紅磚拱門
      rect(x - u * .47, base - h * 1.02, u * .94, h * 1.02, '#b5553c', u * .06);
      rect(x - u * .47, base - h * 1.02, u * .94, h * .14, '#7f3a29', u * .06);
      ctx.fillStyle = '#2d2a2a'; ctx.beginPath();
      ctx.roundRect(x - u * .27, base - h * .74, u * .54, h * .74, [u * .27, u * .27, 0, 0]); ctx.fill();
      for (const px of [-.12, .08]) rect(x + u * px, base - h * .3, u * .04, h * .3, '#8d8d8d');
    } else if (kind === 'house') {   // 街屋：磚牆、遮雨棚、小窗
      rect(x - u * .46, base - h * 1.08, u * .92, h * 1.08, '#d9c7a5', u * .05);
      rect(x - u * .5, base - h * 1.16, u * 1, h * .16, '#8a4b3a', u * .04);
      rect(x - u * .3, base - h * .9, u * .24, h * .26, '#6fa3b8', u * .03);
      rect(x + u * .06, base - h * .9, u * .24, h * .26, '#6fa3b8', u * .03);
      rect(x - u * .46, base - h * .56, u * .92, h * .1, '#3f7d6b');
      rect(x - u * .14, base - h * .44, u * .28, h * .44, '#5d4037', u * .03);
    } else if (kind === 'bush') {   // 樹叢：蓋住走進去的人，有人在裡面走動會搖
      const sway = Math.sin(performance.now() / 70) * u * .03 * (landmark.shake || 0);
      ellipse(x + sway, base - h * .38, u * .5, h * .42, '#2f7a36');
      ellipse(x - u * .22 + sway, base - h * .5, u * .26, h * .26, '#3d9442');
      ellipse(x + u * .22 + sway, base - h * .52, u * .26, h * .26, '#3d9442');
      ellipse(x + sway, base - h * .7, u * .26, h * .22, '#57b05a');
      ellipse(x - u * .1 + sway, base - h * .76, u * .08, h * .06, '#8fd68a');
    }
  }
  // 沒有美術圖的道具：圓形底座＋簡單圖示
  function itemIcon(kind, x, y, u, h) {
    ellipse(x, y, u * .27, h * .27, '#e2fff1');
    ctx.lineWidth = Math.max(2, u * .05); ctx.lineCap = 'round';
    if (kind === 'pin') {   // 迴紋針
      ctx.strokeStyle = '#607d8b'; ctx.beginPath();
      ctx.roundRect(x - u * .08, y - h * .2, u * .16, h * .4, u * .08);
      ctx.roundRect(x - u * .04, y - h * .12, u * .08, h * .26, u * .04); ctx.stroke();
    } else if (kind === 'chair') {   // 辦公椅
      rect(x - u * .13, y - h * .22, u * .26, h * .2, '#1e88e5', u * .05);
      rect(x - u * .15, y - h * .02, u * .3, h * .08, '#1565c0', u * .03);
      rect(x - u * .02, y + h * .06, u * .04, h * .08, '#455a64');
      ctx.strokeStyle = '#455a64'; ctx.beginPath(); ctx.moveTo(x - u * .14, y + h * .16); ctx.lineTo(x + u * .14, y + h * .16); ctx.stroke();
    } else if (kind === 'pipe') {   // 大水管
      ctx.strokeStyle = '#0288d1'; ctx.lineWidth = u * .1; ctx.beginPath(); ctx.moveTo(x - u * .16, y + h * .12); ctx.lineTo(x + u * .12, y - h * .1); ctx.stroke();
      ellipse(x + u * .16, y - h * .14, u * .06, h * .06, '#4fc3f7');
      ctx.fillStyle = '#c62828'; ctx.font = `900 ${h * .22}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('大', x - u * .08, y - h * .08);
    } else {
      ctx.fillStyle = '#28685b'; ctx.font = `900 ${h * .4}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(itemMark[kind] || '?', x, y);
    }
  }
  function waterFx(st, fl, wet, x, y, u, h) {
    const left = Math.max(0, (fl.until - st.t) / P.TUNE.flame);
    if (left <= 0) return;
    const hue = skin[fl.c] ?? 194, fade = Math.min(1, left * 2 + .14);
    ctx.globalAlpha = fade * .92;
    const jets = P.DIR.filter((_, d) => {
      const neighbor = wet.get(P.next(fl.cell, d));
      return neighbor && (neighbor.origin === fl.origin || neighbor.origin === neighbor.cell || fl.origin === fl.cell);
    });
    const tide = h * (.56 + .15 * left);
    function stream(color, width) {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'butt';
      ctx.beginPath();
      for (const [dx, dy] of jets) {
        ctx.moveTo(x, y); ctx.lineTo(x + dx * (u * .5 + .5), y + dy * (h * .5 + .5));
      }
      ctx.stroke();
    }
    stream(`hsl(${hue} 91% 56% / .76)`, tide);
    stream(`hsl(${hue} 98% 76% / .90)`, tide * .62);
    stream('#dffaffbd', tide * .22);
    const light = ctx.createRadialGradient(x, y, 0, x, y, u * .49);
    light.addColorStop(0, '#efffff'); light.addColorStop(.35, `hsl(${hue} 91% 83% / .94)`);
    light.addColorStop(1, `hsl(${hue} 88% 60% / .05)`);
    ellipse(x, y, u * .43, h * .36, light);
    if (!media.matches) for (let i = 0; i < 5; i++) {
      const phase = (1 - left) + i / 7, sign = i % 2 ? -1 : 1, wobble = Math.sin(fl.cell + i * 2.4);
      ellipse(x + u * wobble * (.18 + phase * .29), y + sign * h * phase * .28,
        u * (.038 + i * .005), h * .045, i % 2 ? '#eaffff' : '#83d5f4');
    }
    ctx.globalAlpha = 1;
  }
  function balloon(b, t, x, y, u, h) {
    const c = skin[b.c] ?? 194;
    const swell = media.matches ? 1 : 1 + Math.sin(t * (b.at - t < .75 ? 27 : 8) + b.id) * .075;
    if (prop(art?.balloons[Q.CHARS[b.c]?.id], x, y + h * .26, u * .66 * swell, h * .74 * swell)) return;
    ellipse(x, y + h * .22, u * .26, h * .095, '#192d3850');
    const water = ctx.createRadialGradient(x - u * .11, y - h * .15, 0, x, y, u * .33);
    water.addColorStop(0, '#edffff'); water.addColorStop(.25, `hsl(${c} 95% 82%)`);
    water.addColorStop(.75, `hsl(${c} 82% 57%)`); water.addColorStop(1, `hsl(${c} 71% 41%)`);
    ellipse(x, y, u * .30 * swell, h * .28 * swell, water);
    ellipse(x + u * .17, y - h * .18, u * .052, h * .037, `hsl(${c} 74% 53%)`);
  }
  function actor(st, f, x, y, u, h) {
    const enemy = f.slot === undefined;
    const trapped = !enemy && f.trapped > st.t && !f.out;
    const tint = enemy ? '#b36140' : Q.PCOLORS[f.slot];
    const feet = y + h * .41, id = enemy ? f.kind : Q.CHARS[f.c]?.id;
    const hit = enemy && f.out, alpha = hit ? Math.max(0, 1 - (st.t - f.hitAt) * 2.8) : 1;
    if (alpha <= 0) return;
    ctx.globalAlpha = alpha;
    ellipse(x, feet - h * .04, u * .23, h * .075, '#1d353978');
    if (!enemy) ellipse(x, feet, u * .235, h * .05, tint);
    if (!enemy && f.chair && !trapped) {   // 坐在辦公椅上：輪子＋藍色椅背
      ctx.strokeStyle = '#455a64'; ctx.lineWidth = Math.max(2, u * .04);
      ctx.beginPath(); ctx.moveTo(x - u * .26, feet); ctx.lineTo(x + u * .26, feet); ctx.stroke();
      rect(x - u * .03, feet - h * .3, u * .06, h * .3, '#455a64');
      rect(x - u * .24, feet - h * .38, u * .48, h * .1, '#1565c0', u * .04);
      rect(x - u * .2, feet - h * .86, u * .4, h * .46, '#1e88e5', u * .08);
    }
    const img = enemy ? art?.enemies[id] : art?.characters[id];
    const frames = enemy ? (hit ? img?.hit : img?.move) : img?.directions[img.order[f.dir]];
    const step = f.moving ? [0, 1, 2, 1][Math.floor(f.walk * 11) % 4] : 1;
    const big = enemy ? .95 : 1.25;   // 玩家角色放大，手機上也看得清楚誰是誰
    if (!prop(img, x, feet, h * big, h * big, frames?.[Math.min(step, (frames?.length || 1) - 1)])) {
      if (enemy) {
        ellipse(x, feet - h * .31, u * .25, h * .29, ['#91b961', '#dd8646', '#989be0'][f.kind]);
        ellipse(x - u * .08, feet - h * .33, u * .045, h * .059, '#27343f');
        ellipse(x + u * .08, feet - h * .33, u * .045, h * .059, '#27343f');
      } else {
        if (!standIns.has(id)) standIns.set(id, Q.bodyEl(f.c, 'idle', 112));
        const figure = standIns.get(id), hh = h * 1.1, ww = hh * figure.width / figure.height;
        ctx.drawImage(figure, x - ww / 2, feet - hh, ww, hh);
      }
    }
    if (trapped) {
      // 泡泡外圈：剩餘時間倒數圈
      const total = st.pop.story ? P.TUNE.rescue : P.TUNE.duelTrap, left = Math.max(0, (f.trapped - st.t) / total);
      ctx.lineWidth = Math.max(3, h * .07); ctx.strokeStyle = left < .35 ? '#ff6b5b' : '#ffd54f';
      ctx.beginPath(); ctx.arc(x, y - h * .05, h * .54, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); ctx.stroke();
      const glow = ctx.createRadialGradient(x - u * .12, y - h * .22, h * .02, x, y - h * .05, h * .44);
      glow.addColorStop(0, '#efffff45'); glow.addColorStop(.69, '#70dfff35');
      glow.addColorStop(.91, '#8ce4f9a0'); glow.addColorStop(1, '#75baf5');
      ellipse(x, y - h * .05, h * .48, h * .45, glow);
      ellipse(x - h * .18, y - h * .3, h * .11, h * .037, '#edffffd9');
    } else if (!enemy && f.shield) {
      ctx.lineWidth = Math.max(1.5, h * .038); ctx.strokeStyle = '#bff28a';
      ctx.beginPath(); ctx.ellipse(x, y, h * .44, h * .44, 0, 0, Math.PI * 2); ctx.stroke();
    }
    if (!enemy) {
      // 頭上名牌：玩家顏色底、白字，受困時顯示剩餘秒數
      const size = Math.max(12, h * .3), label = String(trapped ? Math.ceil(f.trapped - st.t) : Q.label(f)), ly = feet - h * 1.32;
      ctx.font = `900 ${size}px system-ui`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const lw = ctx.measureText(label).width + size * .7;
      rect(x - lw / 2, ly - size * .62, lw, size * 1.24, '#142c31', size * .62);
      rect(x - lw / 2 + 2, ly - size * .62 + 2, lw - 4, size * 1.24 - 4, tint, size * .6);
      ctx.fillStyle = '#fff'; ctx.fillText(label, x, ly + 1);
    }
    ctx.globalAlpha = 1;
  }
  const focus = { x: (P.W - 1) / 2, y: (P.H - 1) / 2 };   // 鏡頭中心（格子座標）；自己被淘汰後停在最後位置
  function render(st, now, seats = []) {
    const width = canvas.clientWidth, height = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    if (!width || !height) return;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      roomLight = ctx.createLinearGradient(0, 0, width, height);
      roomLight.addColorStop(0, '#193a3e'); roomLight.addColorStop(.55, '#162d34'); roomLight.addColorStop(1, '#102128');
    }
    if (!roomLight) roomLight = '#162d34';
    // 手機：棋盤滿版，操控與介面浮在上面；格子至少讓畫面高度看得到 9 列，
    // 地圖比螢幕大時鏡頭跟著自己的角色，只顯示附近那一塊
    // 電腦：整張地圖放進畫面，左右留給隊伍與道具欄
    const side = Q.isTouch ? 0 : Math.min(144, width * .14), gutterY = Q.isTouch ? 0 : 96;
    const fit = Math.min((width - side * 2) / P.W, (height - gutterY) / (P.H * .84));
    const u = Q.isTouch ? Math.max(height / (9 * .84), width / P.W) : fit;   // 手機：寬度剛好鋪滿，上下捲動
    const h = u * .84, w = u * P.W, bh = h * P.H;
    const wobble = !media.matches && now - lastBlast < .19 ? Math.sin((now - lastBlast) * 96) * (1 - (now - lastBlast) / .19) * 2.5 : 0;
    const me = st.fighters.find((f) => seats.includes(f.slot) && !f.out) || st.fighters.find((f) => !f.cpu && !f.out);
    if (me) { focus.x = me.x; focus.y = me.y; }
    // 地圖比畫面大：鏡頭置中在自己身上，但地圖邊緣不離開螢幕邊（不留黑邊）；介面都疊在最外圈的牆上
    const follow = (screen, size, cell, at) => size <= screen ? (screen - size) / 2 :
      Math.min(0, Math.max(screen - size, screen / 2 - (at + .5) * cell));
    const ox = follow(width, w, u, focus.x) + wobble, oy = Q.isTouch ? follow(height, bh, h, focus.y) : (height - bh) / 2 + 12;
    paint(st, now, width, height, ox, oy, u, h);
  }
  function paint(st, now, width, height, ox, oy, u, h, preview = false) {
    const p = st.pop, w = u * P.W, bh = h * P.H;
    const at = (cell) => { const [x, y] = P.coords(cell); return [ox + (x + .5) * u, oy + (y + .5) * h]; };
    rect(0, 0, width, height, preview ? '#162d34' : roomLight);
    rect(ox - 8, oy - 8, w + 16, bh + 16, '#112329', 16);
    rect(ox - 4, oy - 4, w + 8, bh + 8, '#668382', 12);
    const floor = loadImage(art?.tiles.floor?.file);
    for (let i = 0; i < p.board.length; i++) {
      const [x, y] = at(i), [col, row] = P.coords(i);
      const ground = p.story ? '' : P.townGround(col, row);
      const road = ground === 'road' || ground === 'crossing';
      const odd = (col + row) % 2;
      const color = p.story ? (odd ? '#d5cec0' : '#e3ded0') : road ? '#586b77' :
        ground === 'lane' ? (odd ? '#b5cbc5' : '#c5d6cd') : (odd ? '#d5c5ae' : '#e5d7c3');
      rect(x - u / 2, y - h / 2, u + .15, h + .15, color);
      if (floor && p.story) {
        ctx.globalAlpha = (col + row) % 2 ? .58 : .4;
        ctx.drawImage(floor, x - u / 2, y - h / 2, u + .15, h + .15); ctx.globalAlpha = 1;
      }
      rect(x - u / 2, y + h / 2 - 1, u, 1, '#3e4a473a');
      rect(x - u / 2, y - h / 2, 1, h, '#3e4a472c');
      if (!road) continue;
      const side = col - (P.W - 1) / 2;
      if (side) rect(x + side * u * .46 - u * .018, y - h / 2, u * .036, h, '#bbc9c7');
      if (ground === 'crossing') {
        for (const stripe of [-.26, 0, .26]) rect(x + (stripe - .072) * u, y - h * .26, u * .144, h * .52, '#e8ece2', 2);
      } else if (!side && row % 2 === 0) {
        rect(x - u * .02, y - h * .27, u * .04, h * .54, '#e2c37a', 2);
      }
    }
    // 傳送口：地上發光的圓圈，同一對顏色相同（左上↔右下藍、右上↔左下紫）
    p.deco?.forEach((d, i) => {
      if (d !== 'portal') return;
      const [x, y] = at(i), [col, row] = P.coords(i), hue = (col < P.W / 2) === (row < P.H / 2) ? 200 : 285;
      const pulse = media.matches ? 1 : 1 + Math.sin(now * 4 + i) * .08;
      ellipse(x, y, u * .42, h * .38, `hsl(${hue} 60% 30%)`);
      ellipse(x, y, u * .34 * pulse, h * .3 * pulse, `hsl(${hue} 85% 60%)`);
      ellipse(x, y, u * .2, h * .17, `hsl(${hue} 90% 85%)`);
    });
    // 爆炸預警：水球最後 0.8 秒，把十字水柱會到的地板閃紅
    for (const b of p.bombs) {
      const left = b.at - st.t;
      if (left > .8) continue;
      ctx.globalAlpha = .28 + .22 * Math.abs(Math.sin(now * 14));
      for (const cell of P.trace(p.board, b)) { const [x, y] = at(cell); rect(x - u / 2 + 2, y - h / 2 + 2, u - 4, h - 4, '#ff4d3d', 6); }
      ctx.globalAlpha = 1;
    }
    const queue = [];
    for (let i = 0; i < p.board.length; i++) {
      const tile = p.board[i];
      if (!tile || i === p.exit) continue;
      const [x, y] = at(i), low = tile === P.TILE.debris;
      if (p.deco?.[i]) { queue.push([y, () => landmark(p.deco[i], x, y, u, h)]); continue; }
      queue.push([y, () => {
        if (low) { prop(art?.tiles.debris, x, y + h * .25, u * .45, h * .34); return; }
        ellipse(x, y + h * .34, u * .37, h * .1, '#2639353d');
        if (!prop(art?.tiles[tileName[tile]], x, y + h * .38, u * .94, h * .92)) tileFallback(tile, x, y, u, h);
      }]);
    }
    if (p.exit >= 0) {
      const [x, y] = at(p.exit), unlocked = p.enemies.every((e) => e.out);
      ellipse(x, y + h * .27, u * .39, h * .14, unlocked ? '#bff28a' : '#526b5a');
      if (!prop(art?.tiles.exit, x, y + h * .29, u * .82, h * .90)) rect(x - u * .31, y - h * .44, u * .62, h * .75, '#28685b', u * .06);
    }
    for (const item of p.items) if (item.at <= st.t) {
      const [x, y] = at(item.cell);
      const bob = media.matches ? 0 : Math.sin(now * 5 + item.cell) * h * .065;
      ellipse(x, y + h * .21, u * .21, h * .07, '#1d353942');
      if (!prop(art?.items[item.kind], x, y + h * .27 + bob, u * .63, h * .62)) itemIcon(item.kind, x, y + bob, u, h);
    }
    for (const b of p.bombs) { const [x, y] = at(b.cell); queue.push([y - .5, () => balloon(b, st.t, x, y, u, h)]); }
    // 樹叢畫在同一格的人前面；躲在裡面（沒被困住）的人整個不畫，只有樹叢會搖
    const hidden = (f) => p.deco?.[f.cell] === 'bush' && !(f.trapped > st.t);
    p.deco?.forEach((d, i) => {
      if (d !== 'bush') return;
      const [x, y] = at(i), inside = st.fighters.some((f) => !f.out && f.cell === i && f.moving);
      queue.push([y + h * .02, () => { landmark.shake = inside ? 1 : 0; landmark('bush', x, y, u, h); }]);
    });
    for (const f of [...st.fighters.filter((player) => !player.out && !hidden(player)), ...p.enemies]) {
      const x = ox + (f.x + .5) * u, y = oy + (f.y + .5) * h;
      queue.push([y, () => actor(st, f, x, y, u, h)]);
    }
    queue.sort((a, b) => a[0] - b[0]);
    for (const [, paint] of queue) paint();
    if (preview) return;
    // 撿到道具：角色頭上飄出道具效果，1.2 秒內往上淡出
    for (let i = toasts.length - 1; i >= 0; i--) {
      const k = toasts[i], age = now - k.at, f = st.fighters.find((a) => a.slot === k.slot);
      if (age > 1.2 || !f) { toasts.splice(i, 1); continue; }
      const x = ox + (f.x + .5) * u, y = Math.max(h * .6, oy + (f.y + .5) * h - h * (1.7 + age * .6));   // 在最上排也不超出畫面
      ctx.globalAlpha = Math.min(1, (1.2 - age) * 3);
      ctx.font = `900 ${Math.max(14, h * .36)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4; ctx.strokeStyle = '#142c31'; ctx.fillStyle = '#ffd54f';
      ctx.strokeText(k.text, x, y); ctx.fillText(k.text, x, y);
      ctx.globalAlpha = 1;
    }
    const wet = new Map(p.flames.map((f) => [f.cell, f]));
    for (const f of wet.values()) waterFx(st, f, wet, ...at(f.cell), u, h);
    // 開局倒數 3、2、1、開始！
    const count = p.ready > 0 ? String(Math.ceil(p.ready)) : st.t < .6 ? '開始！' : '';
    if (count) {
      ctx.font = `900 ${Math.round(h * 2.4)}px system-ui,sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(4, h * .16); ctx.strokeStyle = '#142c31'; ctx.fillStyle = '#ffd54f';
      ctx.strokeText(count, width / 2, height / 2); ctx.fillText(count, width / 2, height / 2);
    }
  }
  function preview() {
    townPreview ??= preload().then(async (manifest) => {
      for (const name of ['wall', 'box']) {
        const file = manifest?.tiles?.[name]?.file;
        loadImage(file);
        if (images.has(file)) await images.get(file).decode().catch(() => {});
      }
      const sample = P.newGame([], { seed: 17 }), image = document.createElement('canvas');
      const u = 40, h = u * .84, pad = 16;
      image.width = P.W * u + pad * 2;
      image.height = Math.ceil(P.H * h + pad * 4);
      const battleContext = ctx;
      ctx = image.getContext('2d');
      try {
        paint(sample, 0, image.width, image.height, pad, pad, u, h, true);
        return image.toDataURL('image/png');
      } finally {
        ctx = battleContext;
      }
    });
    return townPreview;
  }
  // 手機右邊：水球鍵是自己角色的水球圖；道具鍵只有手上有能用的東西才出現
  const PIN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7v9a3 3 0 0 0 6 0V5a2 2 0 0 0-4 0v10a1 1 0 0 0 2 0V8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  function touchButtons(st, me) {
    const ball = document.querySelector('.popBalloon'), item = document.querySelector('.popItem');
    if (!ball || !item) return;
    const file = me && art?.balloons[Q.CHARS[me.c]?.id]?.file, url = file ? `url("${root}${file}${v}")` : '';
    if (url && ball.style.getPropertyValue('--balloon') !== url) ball.style.setProperty('--balloon', url);
    const kind = P.actionFor(st, me)?.kind || '';
    const key = kind && `${kind}${me.pins}`;
    if (item.dataset.key === key) return;
    item.dataset.key = key;
    item.hidden = !kind;
    const name = { pin: '迴紋針戳破泡泡', self: '自救', ally: '救隊友', remote: '遙控引爆' }[kind] || '';
    item.setAttribute('aria-label', name);
    item.innerHTML = kind === 'pin' ? PIN_SVG + `<b>${me.pins}</b>` : kind === 'remote' ? `<img src="${root}items-remote.webp${v}" alt="">` :
      kind === 'self' ? '自救' : kind === 'ally' ? '救人' : '';
  }
  function hud(st, seats) {
    const p = st.pop, remaining = Math.max(0, Math.ceil(P.TUNE.time - st.t - 1e-6));
    const local = st.fighters.filter((a) => seats.includes(a.slot));
    const f = local.find((a) => a.trapped) || local[0], left = p.enemies.filter((a) => !a.out).length;
    set(get('popTime'), `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`);
    set(get('popObjective'), p.story ? (left ? `小怪剩 ${left} 隻` : '尋找出口') : '最後存活者獲勝');
    const keys = Q.isTouch ? '左邊圓環移動・點水球放水球' : local.length > 1 ? 'P1：WASD 移動、F 水球　P2：方向鍵移動、K 水球' : 'WASD 移動・F 放水球・G 道具';
    const status = p.story && st.winTeam === 0 ? '已找到出口！' : p.story && st.over ? '挑戰失敗' :
      st.over ? '本局結束' : f?.trapped ? (f.pins ? '按道具鍵用迴紋針戳破泡泡' : f.self ? '按道具鍵自救一次' : `連按水球鍵掙脫泡泡！${f.struggle || 0}／${P.TUNE.struggle}`) :
      p.story && !left ? (p.exit >= 0 ? '出口已打開，走進出口集合' : '用水球沖開紙箱找出口') :
      p.ready > 0 || st.t < 3 ? keys : '';
    set(get('popNotice'), status);
    touchButtons(st, local[0]);
    const key = JSON.stringify([st.fighters.map((a) => [a.slot, a.c, a.cpu, a.out, !!a.trapped]),
      local.map((a) => [a.slot, a.cap, a.power, a.shoes, a.shield, a.remote, a.kick, a.pins, a.chair])]);
    if (key === lastHud) return;
    lastHud = key;
    get('popTeam').replaceChildren(...st.fighters.map((a) => {
      const row = document.createElement('div'), tag = document.createElement('span'), name = document.createElement('span');
      row.className = 'pop-member';
      row.dataset.state = a.out ? 'out' : a.trapped ? 'trapped' : 'live';
      tag.textContent = Q.label(a);
      name.textContent = Q.nameOf(a.c) + (a.out ? ' · 淘汰' : a.trapped ? ' · 受困' : '');
      row.append(tag, name);
      return row;
    }));
    get('popBoosts').replaceChildren(...local.map((a) => {
      const group = document.createElement('div');
      group.className = 'pop-boost-group';
      if (local.length > 1) {
        const label = document.createElement('b'); label.textContent = Q.label(a); group.append(label);
      }
      for (const [id, value] of Object.entries({ capacity: a.cap, power: a.power, speed: a.shoes,
        ...(a.pins ? { pins: a.pins } : {}), ...(a.chair ? { chair: '✓' } : {}),
        ...(a.shield ? { shield: a.shield } : {}), ...(a.remote ? { remote: '✓' } : {}), ...(a.kick ? { kick: '✓' } : {}) })) {
        const row = document.createElement('div'), strong = document.createElement('b');
        strong.textContent = String(value);
        row.append(itemLabel[id] + ' ', strong); group.append(row);
      }
      return group;
    }));
  }
  function start(team) {
    lastHud = '';
    lastBlast = -10;
    preload(team);
  }
  function event(e) {
    if (e.k === 'popBlast') lastBlast = performance.now() / 1000;
    if (e.k === 'popPickup' && pickupText[e.kind]) toasts.push({ slot: e.slot, text: pickupText[e.kind], at: performance.now() / 1000 });
    Q.sfx(e.k);
  }
  Q.popView = { preload, preview, render, hud, event, start };
})(window.Q, window.Q.pop);
