// 畫面只讀本機或房主的快照。格位與水柱命中一律由 pop.js 判定。
(function (Q, P) {
  'use strict';
  const root = 'art/pop/';
  const v = window.Q_ASSET_V ? '?v=' + window.Q_ASSET_V : new URL(document.currentScript.src).search;   // 爆爆樂美術跟其他美術一樣用資源版號 data-av，程式換版不重抓
  let manifestTask, townPreview, art;
  const images = new Map(), standIns = new Map();
  const canvas = document.querySelector('#popCanvas');
  const item = document.querySelector('.popItem'), cycle = document.querySelector('.popToolCycle');
  let ctx = canvas.getContext('2d', { alpha: false });
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const skin = [194, 120, 254, 342, 187, 283, 154, 45, 215];
  const itemLabel = { capacity: '水球容量', power: '水柱威力', speed: '移動速度',
    shield: '護盾', remote: '遙控', kick: '踢球', pin: '迴紋針', chair: '辦公椅', pipe: '大水管',
    pen: '鋼筆', spring: '彈簧鞋', banana: '香蕉皮', tack: '圖釘', glove: '手套' };
  Q.POP_ITEM_LABEL = itemLabel;   // 圖鑑也用同一份名稱
  const toasts = [], toolFx = [], thoughts = [];   // thoughts：劇情雜念消散字（同時最多 3 個、至少隔 0.5 秒，擋不到人太久）
  const hurts = [];   // 劇情：被小怪咬到頭上飄的「-5」
  let bossCall = -10, shade = null;   // 凱哥剪影現身的大字時間；剪影圖（凱哥走路圖塗黑，第一次用到才做）
  const tileName = ['floor', 'wall', 'cabinet', 'desk', 'box', 'debris'];
  const itemTint = { capacity: '#49c5ff', power: '#ff9146', speed: '#ffd355', shield: '#b790ff',
    remote: '#ff7784', kick: '#a9e450', pin: '#f2a995', chair: '#43dadd', pipe: '#fb826b',
    pen: '#434b9a', spring: '#72bbe8', banana: '#f6c448', tack: '#ea5e5b', glove: '#e59a50' };
  let roomLight, lastBlast = -10, lastHud = '', lastItems = '';
  const get = (id) => document.getElementById(id);
  const set = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  function loadImage(file) {
    if (!file) return null;
    if (!images.has(file)) {
      const img = new Image();
      img.crossOrigin = 'anonymous';   // CDN 圖畫進 canvas 後還要 toDataURL：沒 CORS 會被當成污染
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
      if (m.cover) document.documentElement.style.setProperty('--pop-cover', `url("${root}${m.cover}")`);   // 跟標題卡片（style.css）同一個網址，不重複下載
      if (!team.length) return;
      for (const set of [m.tiles, m.items, m.enemies, m.effects]) for (const s of Object.values(set || {})) loadImage(s.file);
      loadImage(m.characters.kai?.file); loadImage(m.balloons.kai?.file);   // 劇情 Boss：凱哥剪影與他的水球
      for (const f of team) {
        const id = Q.CHARS[f.c]?.id;
        loadImage(m.characters[id]?.file);
        loadImage(m.balloons[id]?.file);
        loadImage(m.seated?.[id]);
        loadImage(m.bursts?.[id]);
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
  function itemIcon(kind, x, y, size) {
    if (!prop(art?.items[kind], x, y, size, size)) {
      ellipse(x, y, size * .24, size * .24, itemTint[kind]);
      ellipse(x - size * .08, y - size * .08, size * .09, size * .06, '#ffffffbf');
    }
  }
  const residueStart = P.TICKS.harmful / P.TICKS.flame;
  const residueFade = (phase) => .43 * (1 - phase) / (1 - residueStart);
  function waterFx(p, at, u, h, harmful) {
    const groups = new Map(), reduce = media.matches;
    for (const f of p.flames) {
      if (!P.flameActive(f, p) || P.flameHarmful(f, p) !== harmful) continue;
      const phase = P.flamePhase(f, p), key = `${f.origin}:${phase}`;
      if (!groups.has(key)) groups.set(key, { origin: f.origin, phase, reach: [0, 0, 0, 0], cells: [] });
      const group = groups.get(key);
      group.cells.push(f.cell);
      if (f.cell === f.origin) continue;
      const [cx, cy] = P.coords(f.cell), [sx, sy] = P.coords(f.origin);
      const dx = cx - sx, dy = cy - sy;
      const dir = P.DIR.findIndex(([x, y]) => x === Math.sign(dx) && y === Math.sign(dy));
      if (dir >= 0) group.reach[dir] = Math.max(group.reach[dir], Math.abs(dx) + Math.abs(dy));
    }
    if (!groups.size) return;
    const effects = art?.effects;
    const ribbon = loadImage(effects?.ribbon?.file), tip = loadImage(effects?.tip?.file);
    for (const { origin, phase, reach, cells } of groups.values()) {
      const [x, y] = at(origin);
      const pose = reduce ? .34 : phase;
      const fade = harmful ? 1 - .22 * phase : residueFade(phase);
      ctx.save();
      // 只在實際的水柱格畫水。有效時顯示完整落水區，殘影退為地面的淺水痕。
      ctx.beginPath();
      for (const cell of cells) {
        const [cx, cy] = at(cell);
        ctx.rect(cx - u / 2, cy - h / 2, u, h);
      }
      ctx.clip();
      if (harmful) {
        ctx.fillStyle = '#19bdda48';
        ctx.fill();
      }
      ctx.translate(x, y);
      ctx.scale(u, h);
      for (const [dir, distance] of reach.entries()) {
        if (!distance) continue;
        const [dx, dy] = P.DIR[dir];
        const reachEnd = distance + .4;
        const breadth = harmful ? .48 + .34 * Math.sin(Math.PI * pose) : .26;
        ctx.save();
        ctx.rotate(Math.atan2(dy, dx));
        const light = ctx.createLinearGradient(0, -breadth / 2, 0, breadth / 2);
        light.addColorStop(0, '#13b9de00');
        light.addColorStop(.28, '#17bee098');
        light.addColorStop(.54, '#68e5f4d0');
        light.addColorStop(.76, '#0089bb9c');
        light.addColorStop(1, '#1386b600');
        ctx.globalAlpha = fade * .76;
        ctx.fillStyle = light;
        ctx.beginPath();
        ctx.moveTo(-.19, -.14);
        ctx.bezierCurveTo(reachEnd * .27, -breadth * .51, reachEnd * .7, -breadth * .29, reachEnd, -.06);
        ctx.quadraticCurveTo(reachEnd + .12, .12, reachEnd, .19);
        ctx.bezierCurveTo(reachEnd * .7, breadth * .46, reachEnd * .27, breadth * .48, -.19, .14);
        ctx.closePath();
        ctx.fill();
        if (ribbon) {
          ctx.globalAlpha = fade;
          const rise = Math.sin(pose * 11) * .045;
          ctx.drawImage(ribbon, -.19 + pose * .07, rise - breadth / 2, reachEnd + .21, breadth);
        }
        if (tip && harmful) {
          ctx.globalAlpha = fade * .86;
          ctx.drawImage(tip, reachEnd - .72, -breadth * .56, .79, breadth * 1.11);
        }
        ctx.restore();
      }
      ctx.restore();
    }
  }
  function burstFx(p, at, u, h) {
    for (const burst of p.bursts || []) {
      if (!P.flameActive(burst, p)) continue;
      const [x, y] = at(burst.cell), phase = P.flamePhase(burst, p);
      const frame = media.matches ? 1 : Math.min(3, Math.floor(phase * 4));
      const file = art?.bursts?.[Q.CHARS[burst.c]?.id], size = Math.min(u, h) * .96;
      const fade = phase < residueStart ? 1 : residueFade(phase);
      ctx.save();
      ctx.globalAlpha = fade;
      if (!prop({ file, anchor: [64, 64] }, x, y, size, size, [frame * 128, 0, 128, 128])) {
        const impact = loadImage(art?.effects?.impact?.file), crown = loadImage(art?.effects?.crown?.file);
        if (impact) ctx.drawImage(impact, x - size / 2, y - size / 2, size, size);
        else ellipse(x, y, u * .25, h * .25, '#7aeef6');
        if (crown) {
          const { columns, frames, size: frameSize } = art.effects.crown;
          const pose = media.matches ? 0 : Math.floor(phase * (frames - 1));
          ctx.drawImage(crown, pose % columns * frameSize, Math.floor(pose / columns) * frameSize, frameSize, frameSize,
            x - size / 2, y - size / 2, size, size);
        }
      }
      ctx.restore();
    }
  }
  function balloon(b, st, x, y, u, h) {
    const c = skin[b.c] ?? 194;
    const hurry = Math.max(0, 1 - P.fuseLeft(b, st.pop) / .85);
    const beat = st.t * 10 + hurry * hurry * 9 + (b.id || 0);
    const stretch = media.matches ? 0 : Math.sin(beat) * (.12 + hurry * .08);
    const lift = media.matches ? 0 : h * .12 * Math.pow((1 + Math.sin(beat - .65)) / 2, 2);
    ellipse(x, y + h * .27, u * .27 * (1 - lift / h), h * .07, '#192d3850');
    ctx.save();
    ctx.translate(x, y + h * .26 - lift);
    ctx.scale(1 - stretch * .7, 1 + stretch);
    if (!prop(art?.balloons[Q.CHARS[b.c]?.id], 0, 0, u * .73, h * .8)) {
      const water = ctx.createRadialGradient(-u * .11, -h * .38, 0, 0, -h * .26, u * .33);
      water.addColorStop(0, '#edffff'); water.addColorStop(.25, `hsl(${c} 95% 82%)`);
      water.addColorStop(.75, `hsl(${c} 82% 57%)`); water.addColorStop(1, `hsl(${c} 71% 41%)`);
      ellipse(0, -h * .26, u * .30, h * .28, water);
      ellipse(u * .17, -h * .44, u * .052, h * .037, `hsl(${c} 74% 53%)`);
      for (const eye of [-.09, .09]) {
        ellipse(u * eye, -h * .26, u * .058, h * .084, '#f3fdff');
        ellipse(u * (eye + .01), -h * .25, u * .035, h * .052, '#142c31');
        ellipse(u * (eye + .002), -h * .27, u * .012, h * .015, '#fff');
      }
    }
    ctx.restore();
  }
  function actor(st, f, x, y, u, h) {
    const enemy = f.slot === undefined;
    const trapped = !enemy && f.trapped > st.t && !f.out;
    const tint = enemy ? '#b36140' : Q.PCOLORS[f.slot];
    const ground = y + h * .41, lift = (f.z || 0) * h, feet = ground - lift;
    const id = enemy ? f.kind : Q.CHARS[f.c]?.id;
    const hit = enemy && f.out, fade = hit ? Math.max(0, 1 - (st.t - f.hitAt) * (f.boss ? 1.2 : 2.8)) : 1;
    if (fade <= 0) return;
    const hurt = enemy ? st.t - (f.hurtAt ?? -10) < P.TUNE.bossInv : st.t - (f.hurt ?? -10) < P.TUNE.hurtInv;   // 剛被咬／剛中水柱：閃爍
    const alpha = hurt && !hit && Math.floor(st.t * 12) % 2 ? fade * .35 : fade;
    ctx.globalAlpha = alpha;
    if (f.boss) { bossActor(st, f, x, y, u, h); ctx.globalAlpha = 1; return; }
    ellipse(x, ground - h * .04, u * .23, h * .075, '#1d353978');
    if (!enemy) ellipse(x, ground, u * .235, h * .05, tint);
    const seated = !enemy && f.chair && !trapped && art?.seated?.[id];
    const img = enemy ? art?.enemies[id] : art?.characters[id];
    const frames = enemy ? (hit ? img?.hit : img?.move) : img?.directions[img.order[f.dir]];
    const step = f.moving ? [0, 1, 2, 1][Math.floor(f.walk * 11) % 4] : 1;
    const big = enemy ? 1.15 : 1.25;   // 玩家角色放大，手機上也看得清楚誰是誰；小怪 12/10 換 Colab 新圖後也放大，看得出是豬、阿伯、狗
    const sprite = seated && prop({ file: seated, anchor: [64, 136] }, x, feet, u * 1.08, h * 1.3,
      [(f.dir || 0) * 128, 0, 128, 144]);
    if (!sprite && !prop(img, x, feet, h * big, h * big, frames?.[Math.min(step, (frames?.length || 1) - 1)])) {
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
      ctx.beginPath(); ctx.ellipse(x, y - lift, h * .44, h * .44, 0, 0, Math.PI * 2); ctx.stroke();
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
  // 凱哥剪影：凱哥的走路圖整張塗黑＋紅光、紅眼睛，頭上三格血
  function silhouette(img) {
    if (shade?.img === img) return shade.c;
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    g.drawImage(img, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#16081f'; g.fillRect(0, 0, c.width, c.height);
    shade = { img, c };
    return c;
  }
  function bossActor(st, f, x, y, u, h) {
    const ground = y + h * .41, size = h * 1.45, entry = art?.characters?.kai, img = loadImage(entry?.file);
    ellipse(x, ground - h * .04, u * .3, h * .09, '#1d353990');
    ellipse(x, ground, u * .3, h * .06, '#ff174488');
    const dir = entry?.order?.[f.dir] || 'down', frames = entry?.directions?.[dir];
    const step = f.moving ? [0, 1, 2, 1][Math.floor(f.walk * 11) % 4] : 1, frame = frames?.[Math.min(step, (frames?.length || 1) - 1)];
    ctx.save();
    ctx.shadowColor = '#ff1744'; ctx.shadowBlur = media.matches ? h * .2 : h * (.3 + .12 * Math.sin(st.t * 6));
    if (img && frame) {
      const [sx, sy, sw, sh] = frame, k = size / sh, [ax, ay] = entry.anchor || [sw / 2, sh];
      ctx.drawImage(silhouette(img), sx, sy, sw, sh, x - ax * k, ground - ay * k, sw * k, sh * k);
    } else ellipse(x, ground - size * .45, u * .32, size * .45, '#16081f');
    ctx.restore();
    if (dir !== 'up') {   // 紅眼睛：正面兩顆、側面一顆
      const ey = ground - size * .6, ex = dir === 'left' ? [-.1] : dir === 'right' ? [.1] : [-.08, .08];
      for (const k of ex) { ellipse(x + u * k, ey, u * .045, h * .035, '#ff1744'); ellipse(x + u * k, ey, u * .02, h * .016, '#ffe0e6'); }
    }
    if (f.out) return;
    for (let i = 0; i < P.TUNE.bossHp; i++) {   // 頭上血格
      const px = x + (i - (P.TUNE.bossHp - 1) / 2) * u * .3, py = ground - size * 1.04;
      ellipse(px, py, u * .12, u * .12, '#142c31');
      ellipse(px, py, u * .085, u * .085, i < f.hp ? '#ff4d6d' : '#4a3a44');
    }
  }
  function tacticalFx(now, at, u, h) {
    for (let i = toolFx.length - 1; i >= 0; i--) {
      const e = toolFx[i], phase = Math.max(0, (now - e.at) / .20);
      if (phase >= 1) { toolFx.splice(i, 1); continue; }
      const [tx, ty] = at(e.to);
      ctx.save();
      ctx.globalAlpha = 1 - phase;
      if (e.k === 'popPen' && !media.matches) {
        const [x, y] = at(e.from), dx = tx - x, dy = ty - y;
        const head = Math.min(1, phase * 3), tail = Math.max(0, head - .3);
        ctx.strokeStyle = '#ddd3ff'; ctx.lineWidth = Math.max(4, u * .08); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x + dx * tail, y + dy * tail); ctx.lineTo(x + dx * head, y + dy * head); ctx.stroke();
        ellipse(x + dx * head, y + dy * head, u * .08, h * .08, '#fefaff');
      } else {
        ctx.strokeStyle = e.k === 'popPen' ? '#ddd3ff' : '#ffcc87';
        ctx.lineWidth = Math.max(4, u * .06);
        ctx.beginPath(); ctx.ellipse(tx, ty, u * (.15 + phase * .34), h * (.10 + phase * .30), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  const focus = { x: (P.W - 1) / 2, y: (P.H - 1) / 2 };   // 鏡頭中心（格子座標）；自己被淘汰後停在最後位置
  function render(st, now, seats = []) {
    const width = canvas.clientWidth, height = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2) * (Q.GFX?.[Q.gfx] ?? 1);   // 掉幀時跟 3D 一起降解析度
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
    if (!Q.isTouch || preview) {
      const bevel = ctx.createLinearGradient(0, oy - 8, 0, oy + bh + 8);
      bevel.addColorStop(0, '#5cb7b8');
      bevel.addColorStop(.16, '#244651');
      bevel.addColorStop(.8, '#203743');
      bevel.addColorStop(1, '#4d8991');
      rect(ox - 12, oy - 8, w + 24, bh + 24, '#0e222bd9', 16);
      rect(ox - 8, oy - 8, w + 16, bh + 16, bevel, 12);
      rect(ox - 4, oy - 4, w + 8, bh + 8, '#16323c', 8);
    }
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
    waterFx(p, at, u, h, false);
    for (const trap of p.traps || []) {
      const [x, y] = at(trap.cell), size = h * .62;
      ellipse(x, y + h * .18, u * .27, h * .08, '#26393558');
      itemIcon(trap.kind, x, y + h * .10, size);
    }
    for (const item of p.items) if (P.deadlineTick(item) <= p.tick) {
      const [x, y] = at(item.cell);
      const bob = media.matches ? 0 : Math.sin(now * 5 + item.cell) * h * .065;
      ellipse(x, y + h * .25, u * .26, h * .09, '#142c3170');
      ellipse(x, y + h * .20, u * .22, h * .06, itemTint[item.kind]);
      itemIcon(item.kind, x, y - h * .07 + bob, h * .86);
    }
    for (const b of p.bombs) { const [x, y] = at(b.cell); queue.push([y - .5, () => balloon(b, st, x, y, u, h)]); }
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
    // 用同一張圖示確認拾取成功。
    for (let i = toasts.length - 1; i >= 0; i--) {
      const k = toasts[i], age = now - k.at, f = st.fighters.find((a) => a.slot === k.slot);
      if (age > .95 || !f) { toasts.splice(i, 1); continue; }
      const x = ox + (f.x + .5) * u, rise = media.matches ? 0 : age * .45;
      const y = Math.max(Q.isTouch ? 64 : 96, oy + (f.y + .5) * h - h * (1.14 + rise));
      ctx.globalAlpha = Math.min(1, (.95 - age) * 4);
      ellipse(x, y, h * .37, h * .37, '#142c31e8');
      itemIcon(k.kind, x, y, h * .76);
      ctx.globalAlpha = 1;
    }
    waterFx(p, at, u, h, true);
    burstFx(p, at, u, h);
    tacticalFx(now, at, u, h);
    // 劇情雜念：從破掉的紙箱／被消滅的小怪往上飄，字一個個散開、淡出（半透明、1.2 秒就消失）
    for (let i = thoughts.length - 1; i >= 0; i--) {
      const t = thoughts[i], age = now - t.at;
      if (age > 1.2) { thoughts.splice(i, 1); continue; }
      const [x, y0] = at(t.cell), k = media.matches ? 0 : age / 1.2, chars = [...t.word], size = Math.max(14, h * .42);
      ctx.font = `900 ${Math.round(size)}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(3, size * .16); ctx.strokeStyle = '#1b1030'; ctx.fillStyle = '#e8dcff';
      ctx.globalAlpha = .84 * Math.min(1, (1.2 - age) * 2.5);
      chars.forEach((c, j) => {   // 碎裂：每個字往自己的方向飄
        const off = j - (chars.length - 1) / 2, cx = x + off * size * (1 + k * .8), cy = y0 - h * (.5 + k * 1.4) + (j % 2 ? 1 : -1) * k * size * .32;
        ctx.strokeText(c, cx, cy); ctx.fillText(c, cx, cy);
      });
      ctx.globalAlpha = 1;
    }
    // 被咬：頭上飄紅字「-5」
    for (let i = hurts.length - 1; i >= 0; i--) {
      const k = hurts[i], age = now - k.at, f = st.fighters.find((a) => a.slot === k.slot);
      if (age > .9 || !f) { hurts.splice(i, 1); continue; }
      const size = Math.max(16, h * .46), x = ox + (f.x + .5) * u, y = oy + (f.y + .5) * h - h * (1.5 + (media.matches ? 0 : age * .6));
      ctx.font = `900 ${Math.round(size)}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.globalAlpha = Math.min(1, (.9 - age) * 4); ctx.lineWidth = Math.max(3, size * .18); ctx.strokeStyle = '#2a0710'; ctx.fillStyle = '#ff5c7a';
      ctx.strokeText(`-${k.n}`, x, y); ctx.fillText(`-${k.n}`, x, y);
      ctx.globalAlpha = 1;
    }
    // 小怪清光：神秘人（凱哥剪影）現身大字 1.8 秒（魔王關前不破梗，用 Q.STORY.anon）
    const call = now - bossCall;
    if (call < 1.8) {
      const size = Math.round(Math.min(h * 1.6, width / 10));
      ctx.font = `900 ${size}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.globalAlpha = Math.min(1, (1.8 - call) * 3); ctx.lineWidth = Math.max(4, size * .14); ctx.strokeStyle = '#16081f'; ctx.fillStyle = '#ff4d6d';
      const text = `${Q.STORY.anon}現身了！`;
      ctx.strokeText(text, width / 2, height / 3); ctx.fillText(text, width / 2, height / 3);
      ctx.globalAlpha = 1;
    }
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
  function itemImage(kind, decorative = false) {
    const img = document.createElement('img'), file = art?.items[kind]?.file;
    if (file) img.src = root + file + v;
    img.alt = decorative ? '' : itemLabel[kind];
    img.draggable = false;
    return img;
  }

  const RESCUE_ICON = '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="11" fill="#9feaef" stroke="#1a637b" stroke-width="2"/><path d="M16 11v10m-5-5h10" stroke="#144356" stroke-width="3" stroke-linecap="round"/></svg>';
  const SWITCH_ICON = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 12a11 11 0 0 1 19-3l2 3m0-6v6h-6M26 20a11 11 0 0 1-19 3l-2-3m0 6v-6h6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function countBadge(count) {
    const badge = document.createElement('b');
    badge.textContent = count;
    badge.setAttribute('aria-hidden', 'true');
    return badge;
  }

  function touchButtons(st, me) {
    if (cycle) {
      cycle.hidden = !me || me.out || P.toolChoices(me).length < 2;
      if (!cycle.hidden && !cycle.firstElementChild) cycle.innerHTML = SWITCH_ICON;
    }
    const action = P.actionFor(st, me)?.kind;
    const selected = me && !me.out && (me.tools?.[me.tool] ? me.tool : me.remote ? 'remote' : '');
    const kind = action || selected || '';
    const count = kind === 'pin' ? me.pins : me?.tools?.[kind] || 0;
    const key = `${kind}:${count}:${!!action}:${!!art}`;
    if (item.dataset.key === key) return;
    item.dataset.key = key;
    item.hidden = !kind;
    item.disabled = !!kind && !action;
    const name = { pin: '迴紋針戳破泡泡', self: '自救', ally: '救隊友', remote: '遙控引爆' }[kind] || itemLabel[kind] || '';
    item.setAttribute('aria-label', count > 1 ? `${name}，剩餘 ${count}` : name);
    if (itemLabel[kind]) {
      item.replaceChildren(itemImage(kind, true));
      if (count > 1) item.append(countBadge(count));
    } else {
      item.innerHTML = kind ? RESCUE_ICON : '';
    }
  }

  function heldItems(local) {
    const groups = local.map((a) => {
      const selected = a.tool || (a.remote ? 'remote' : '');
      const inventory = { pin: a.pins, shield: a.shield, remote: a.remote, kick: a.kick, chair: a.chair, ...a.tools };
      const items = Object.entries(inventory).filter(([, count]) => count);
      return [a.slot, a.out ? [] : items, selected];
    });
    const key = JSON.stringify([!!art, groups]);
    if (key === lastItems) return;
    lastItems = key;
    const tray = get('popItems'), stocks = groups.filter(([, items]) => items.length);
    tray.hidden = !stocks.length || !art;
    tray.replaceChildren(...stocks.map(([slot, items, selected]) => {
      const group = document.createElement('div');
      group.className = 'pop-stock';
      if (local.length > 1) {
        const label = document.createElement('span');
        label.className = 'pop-stock-label';
        label.textContent = Q.label(local.find((a) => a.slot === slot));
        group.append(label);
      }
      for (const [id, count] of items) {
        const chip = document.createElement('span'), icon = itemImage(id);
        chip.className = 'pop-stock-item';
        chip.toggleAttribute('data-selected', id === selected);
        if (count > 1) {
          icon.alt += `，剩餘 ${count}`;
          chip.append(icon, countBadge(count));
        } else chip.append(icon);
        group.append(chip);
      }
      return group;
    }));
  }
  function hud(st, seats) {
    const p = st.pop, remaining = Math.max(0, Math.ceil(P.TUNE.time - st.t - 1e-6));
    const local = st.fighters.filter((a) => seats.includes(a.slot));
    const f = local.find((a) => a.trapped) || local[0], left = p.enemies.filter((a) => !a.out).length;
    const clock = get('popTime');
    set(clock, `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`);
    clock.parentElement.toggleAttribute('data-low', remaining <= 15);
    // 劇情：通關／失敗只在畫面中央亮 1 秒大字（#popBanner，CSS 動畫），下方不再放任務提示
    const banner = p.story && st.winTeam === 0 ? Q.STORY.popWin : p.story && st.over ? Q.STORY.popLose : '';
    const status = st.over ? (p.story ? '' : '本局結束') : f?.trapped ? (f.pins || f.self ? (Q.isTouch ? '點水球上方圖示脫困' : '按道具鍵脫困') : `連按水球鍵掙脫泡泡！${f.struggle || 0}／${P.TUNE.struggle}`) : '';
    const notice = get('popNotice'), big = get('popBanner');
    if (notice) set(notice, status);
    if (big) { set(big, banner); big.classList.toggle('lose', banner === Q.STORY.popLose); }
    touchButtons(st, local[0]);
    heldItems(local);
    const key = JSON.stringify(st.fighters.map((a) => [a.slot, a.c, a.cpu, a.out, !!a.trapped, p.story ? a.dmg : 0]));
    if (key === lastHud) return;
    lastHud = key;
    get('popTeam').replaceChildren(...st.fighters.map((a) => {
      const row = document.createElement('div'), tag = document.createElement('span'), name = document.createElement('span');
      row.className = 'pop-member';
      row.dataset.state = a.out ? 'out' : a.trapped ? 'trapped' : 'live';
      tag.textContent = Q.label(a);
      name.textContent = [Q.nick(a) ? '' : Q.nameOf(a.c), a.out ? '淘汰' : a.trapped ? '受困' : ''].filter(Boolean).join(' · ');
      row.append(tag, name);
      if (p.story) {   // 劇情：血條（被小怪咬掉的會帶進魔王戰）
        const left = Math.max(0, Math.round((1 - (a.dmg || 0) / Q.hpMax(a)) * 100)), bar = document.createElement('i');
        bar.className = 'pop-hp'; bar.style.setProperty('--hp', left + '%');
        bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `血量 ${left}%`);
        row.append(bar);
      }
      return row;
    }));
  }
  function start(team) {
    lastHud = lastItems = '';
    lastBlast = -10;
    toasts.length = 0;
    toolFx.length = 0;
    thoughts.length = 0;
    hurts.length = 0;
    bossCall = -10;
    preload(team);
  }
  function event(e) {
    if (e.k === 'popThought') {
      const now = performance.now() / 1000, W = Q.STORY.thoughts, last = thoughts.at(-1);
      if (thoughts.length >= 3 || (last && now - last.at < .5) || !Number.isInteger(e.cell)) return;
      const left = W.filter((w) => w !== last?.word);
      thoughts.push({ cell: e.cell, word: left[Math.floor(Math.random() * left.length)], at: now });
      return;
    }
    if (e.k === 'popBlast') lastBlast = performance.now() / 1000;
    if (e.k === 'popPickup' && itemLabel[e.kind]) toasts.push({ slot: e.slot, kind: e.kind, at: performance.now() / 1000 });
    if (e.k === 'popPen' || e.k === 'popThrow') toolFx.push({ ...e, at: performance.now() / 1000 });
    if (e.k === 'popHurt') hurts.push({ slot: e.slot, n: e.n, at: performance.now() / 1000 });
    if (e.k === 'popBoss') bossCall = performance.now() / 1000;
    Q.sfx({ popHurt: 'hit', popBoss: 'glitch', popBossHit: 'sphit' }[e.k] || e.k);
  }
  Q.popView = { preload, preview, render, hud, event, start };
})(window.Q, window.Q.pop);
