// world3d.js — 3D 畫面（Three.js）。只讀遊戲 state，不改任何規則數值。
window.Q = window.Q || {};
(function (Q) {
  const T = THREE;
  T.ColorManagement.legacyMode = false;
  const X = (x) => (x - 800) / 100, Y = (y) => (704 - y) / 100;   // 遊戲座標 → 3D（公尺）
  const Z = (z = Q.ZC) => (Q.ZC - z) / 100;                       // 縱深：遊戲 z 越大越往裡（3D 的 -z）
  const PI = Math.PI, S = Math.sin, Cs = Math.cos;
  const ART_VERSION = new URL(document.currentScript.src).searchParams.get('v') || '';

  // ===== 材質與貼圖 =====
  const mats = {};
  const mat = (color, o) => {
    const k = color + JSON.stringify(o || {});
    return mats[k] || (mats[k] = new T.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, ...o }));
  };
  const canvasTex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'));
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return t;
  };
  const radial = (stops) => canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [o, c] of stops) gr.addColorStop(o, c);
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  });
  const blobTex = radial([[0, 'rgba(35,34,46,.55)'], [0.6, 'rgba(35,34,46,.3)'], [1, 'rgba(35,34,46,0)']]);

  const mesh = (geo, m, parent, x = 0, y = 0, z = 0) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; if (parent) parent.add(o); return o; };
  const sph = (r, ...a) => new T.SphereGeometry(r, 32, 20, ...a);

  // ===== 角色：使用者提供的角色圖（去背成貼紙）放進 3D 場景 =====
  // 一般角色：一張全身圖，用位移、傾斜、伸縮、翻面表現動作。
  // 有完整動作組的角色（Q.POSES[c]，每位都有；沛董另有芭蕾分身）：依狀態切換成對應動作圖。
  const LITE = matchMedia('(pointer: coarse)').matches;
  const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;   // 系統設定減少動態：不晃鏡頭   // 手機、平板：降低陰影解析度與像素密度，保 60fps
  const CH = 1.5;                      // 角色身高（公尺）＝ 受擊框 FH 150
  const sprTex = [], sprImg = [], poseTex = {}, faceImg = {};
  let artN = 0, artDone = 0;   // 載入進度顯示在開機畫面（手機網路第一次載入要幾秒）
  const bootEl = document.getElementById('boot');
  const loadImg = (url) => new Promise((ok) => {
    artN++;
    const img = new Image(), end = (v) => { if (bootEl && !bootEl.dataset.err) bootEl.textContent = `載入中… ${Math.round(++artDone / artN * 100)}%`; ok(v); };
    img.onload = () => end(img); img.onerror = () => end(null); img.src = url;
  });
  const toTex = (img) => { const t = new T.Texture(img); t.encoding = T.sRGBEncoding; t.anisotropy = 4; t.needsUpdate = true; return t; };
  // 圖分兩批：首頁、選角只用到待機和揮手（約 1MB）；其餘動作圖 2.4MB 進首頁後才在背景下載（Q.battleArt）
  const MENU_POSES = ['idle', 'wave'];
  const posesWhere = (want) => Object.entries(Q.POSES || {}).flatMap(([c, P]) => Object.entries(P).filter(([k]) => k !== 'stand' && want(k)).map(([k, p]) =>
    loadImg(k === 'idle' && p.url.startsWith('art/') && ART_VERSION ? `${p.url}?v=${ART_VERSION}` : p.url)
      .then((img) => { if (img) ((poseTex[c] = poseTex[c] || {})[k] = { tex: toTex(img), img, p }); })));
  Q.artReady = Promise.all([
    ...Q.SPRITES.map((s, i) => loadImg(s.url).then((img) => { if (img) { sprImg[i] = img; sprTex[i] = toTex(img); } })),
    ...posesWhere((k) => MENU_POSES.includes(k)),
    ...Object.entries(Q.FACESET || {}).flatMap(([c, F]) => Object.entries(F).map(([k, url]) =>
      loadImg(url).then((img) => { if (img) (faceImg[c] = faceImg[c] || {})[k] = img; }))),
  ]);
  // 地圖背景圖：預設那張跟角色圖一起載完才進標題，其他張選到才下載
  const mapTex = {};
  // 背景就是場地：把圖中的地面調到畫面下方 1/3（地平線在三分線上），角色直接走在圖裡的地面上。
  // 地面太少的圖：上方裁掉一點、地面往下拉長補滿（圖檔本身不改）
  const HORIZON = 2 / 3;
  const groundify = (img, g) => {
    const c = document.createElement('canvas'), w = c.width = img.width, h = c.height = img.height, x = c.getContext('2d');
    const gy = Math.round(g * h), top = Math.max(0, gy - Math.round(HORIZON * h)), dy = gy - top;
    x.drawImage(img, 0, top, w, dy, 0, 0, w, dy);                 // 地平線以上：原比例
    x.drawImage(img, 0, gy, w, h - gy, 0, dy, w, h - dy);         // 地面：拉長到畫面底
    return c;
  };
  const mapLoad = (i) => mapTex[i] || (mapTex[i] = loadImg(Q.MAPS[i].url).then((img) => img && toTex(groundify(img, Q.MAPS[i].g))));
  let belleTex = null;   // 沛董佳麗團：五位女神頭像橫排一張圖（每格 256×256）
  Q.artReady = Promise.all([Q.artReady, mapLoad(Q.MAP0)]);
  Q.battleReady = false;
  Q.battleArt = Q.artReady.then(() => Promise.all([...posesWhere((k) => !MENU_POSES.includes(k)),
    loadImg('art/belles.webp').then((img) => { belleTex = img && toTex(img); })])).then(() => { Q.battleReady = true; });
  const hasPoses = (c) => !!(poseTex[c] && poseTex[c].idle);   // 缺 idle（圖載入失敗）就退回單張全身圖
  const DARK_TINT = [0.42, 0.28, 0.58], SOFA_SEAT = 0.26;
  const BALLET = ['b0', 'b1', 'b2', 'b3', 'b4', 'b3', 'b2', 'b1'];   // 正→側→背→側：原地轉圈
  const BALLET_FLIP = [1, 1, 1, 1, 1, -1, -1, -1];
  const magicTex = canvasTex(512, 512, (g) => {   // 沛董必殺技腳下的羅盤法陣
    g.translate(256, 256);
    const gr = g.createRadialGradient(0, 0, 40, 0, 0, 256); gr.addColorStop(0, 'rgba(255,236,150,.55)'); gr.addColorStop(0.7, 'rgba(176,120,255,.35)'); gr.addColorStop(1, 'rgba(176,120,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 256, 0, 7); g.fill();
    g.strokeStyle = '#ffd76a'; g.lineWidth = 8; for (const r of [232, 176, 96]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
    g.lineWidth = 4; for (let i = 0; i < 24; i++) { const a = i / 24 * PI * 2; g.beginPath(); g.moveTo(Cs(a) * 184, S(a) * 184); g.lineTo(Cs(a) * 224, S(a) * 224); g.stroke(); }
    g.fillStyle = '#ffd76a'; g.font = 'bold 40px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    '乾坎艮震巽離坤兌'.split('').forEach((ch, i) => { const a = i / 8 * PI * 2; g.fillText(ch, Cs(a) * 136, S(a) * 136); });
    g.font = '120px serif'; g.fillText('☯', 0, 6);
  });

  // 保鮮膜：半透明藍白＋斜向反光
  const filmTex = canvasTex(256, 256, (g) => {
    g.fillStyle = 'rgba(214,236,255,.42)'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineCap = 'round';
    for (const [x, w] of [[30, 10], [70, 4], [150, 14], [200, 5]]) { g.lineWidth = w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x - 90, 256); g.stroke(); }
    g.strokeStyle = 'rgba(150,200,240,.6)'; g.lineWidth = 4; for (const y of [24, 96, 168, 236]) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y + 8); g.stroke(); }
  });
  // 文字貼圖（數字、標語）
  const textTex = {};
  const txtTex = (ch, color = '#ffd54f') => textTex[ch + color] || (textTex[ch + color] = canvasTex(128, 128, (g) => {
    g.font = '900 96px "Microsoft JhengHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 16; g.strokeStyle = '#23222e'; g.strokeText(ch, 64, 68); g.fillStyle = color; g.fillText(ch, 64, 68);
  }));
  const basic = (color, o) => new T.MeshBasicMaterial({ color, ...o });
  // 膠囊標籤（狀態、技能道具上的字）：256×96，比例 8:3
  const lblCache = {};
  const lblTex = (txt, bg, fg = '#ffffff') => lblCache[txt + bg] || (lblCache[txt + bg] = canvasTex(256, 96, (g) => {
    g.fillStyle = '#23222e'; g.beginPath(); g.roundRect(4, 4, 248, 88, 44); g.fill();
    g.fillStyle = bg; g.beginPath(); g.roundRect(12, 12, 232, 72, 36); g.fill();
    g.font = '900 56px "Microsoft JhengHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = fg; g.fillText(txt, 128, 52, 216);
  }));
  const stampTex = canvasTex(128, 128, (g) => {     // 靖雯的「星鴻」公司章
    g.strokeStyle = g.fillStyle = '#d32f2f'; g.lineWidth = 10; g.beginPath(); g.arc(64, 64, 54, 0, 7); g.stroke();
    g.font = '900 44px "Microsoft JhengHei", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('星', 64, 42); g.fillText('鴻', 64, 88);
  });

  // 一張圖 → 腳底在原點的平面
  const planeFor = (w, h, foot, mpp) => { const g = new T.PlaneGeometry(w * mpp, h * mpp); g.translate(0, h * mpp / 2 - foot * mpp, 0); return g; };
  const picMat = (tex, o) => new T.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.02, side: T.DoubleSide, depthWrite: false, ...o });

  function buildChar(c) {
    const root = new T.Group(), body = new T.Group(); root.add(body);
    let pic, poses = null, clones = null, magic = null, geo;
    if (hasPoses(c)) {
      const mpp = CH / Q.POSES[c].stand;
      poses = {};
      for (const [k, { tex, p }] of Object.entries(poseTex[c])) {
        if (/^b\d$/.test(k)) continue;         // b0~b4 是芭蕾分身，另外處理
        const m = new T.Mesh(planeFor(p.w, p.h, p.foot, mpp), picMat(tex)); m.renderOrder = 2; m.visible = false; m.userData.face = p.face;
        body.add(m); poses[k] = m;
      }
      pic = poses.idle; geo = pic.geometry;
    }
    const BAL = ['b0', 'b1', 'b2', 'b3', 'b4'], own = hasPoses(c) && BAL.every((k) => poseTex[c][k]);
    const ALT = { b0: 'sp2', b1: 'attack', b2: 'sp3', b3: 'attack', b4: 'sp1' };   // 沒有芭蕾轉圈圖（凱哥）：用自己的出招圖當分身
    if (hasPoses(c) && Q.CHARS[c].sp === 'ballet' && (own || Object.values(ALT).every((k) => poseTex[c][k]))) {
      // 芭蕾分身：6 個，共用 5 種角度的圖；借出招圖的染成暗紫（戰勝自己的黑化分身）
      const views = Object.fromEntries(BAL.map((k) => { const { tex, p } = poseTex[c][own ? k : ALT[k]]; return [k, { geo: planeFor(p.w, p.h, p.foot, CH / Q.POSES[c].stand * 0.85), tex }]; }));
      clones = Array.from({ length: 6 }, () => {
        const m = new T.Mesh(views.b0.geo, picMat(views.b0.tex)); m.visible = false; m.renderOrder = 1; root.add(m);
        if (!own) m.material.color.setRGB(...DARK_TINT);
        return m;
      });
      clones.views = views;
      magic = new T.Mesh(new T.PlaneGeometry(4.2, 4.2), new T.MeshBasicMaterial({ map: magicTex, transparent: true, depthWrite: false }));
      magic.rotation.x = -PI / 2; magic.visible = false; root.add(magic);
    }
    if (!hasPoses(c)) {
      // 只有一張全身照：切成 頭／身體／左腿／右腿 四塊（同一張貼圖、不同 UV），各自繞關節轉 → 走路會跨步、出手會前傾
      const s = Q.SPRITES[c], mpp = CH / (s.h - 2 * s.foot), m = picMat(sprTex[c]), OV = 16;
      const [cx, cy] = s.crotch, ny = s.neck;
      const P3 = (px, py) => [(px - s.w / 2) * mpp, (s.h - s.foot - py) * mpp];   // 圖上座標 → 腳底為原點
      const part = (parent, x0, y0, x1, y1, pvx, pvy, ord) => {
        const g = new T.PlaneGeometry((x1 - x0) * mpp, (y1 - y0) * mpp), uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) ? x1 : x0) / s.w, 1 - (uv.getY(i) ? y0 : y1) / s.h);
        const [ax, ay] = P3((x0 + x1) / 2, (y0 + y1) / 2), [bx, by] = P3(pvx, pvy);
        g.translate(ax - bx, ay - by, 0);
        const piv = new T.Group(); piv.position.set(bx, by, 0); parent.add(piv);
        const o = new T.Mesh(g, m); o.renderOrder = ord; piv.add(o);
        piv.userData.base = piv.position.clone(); return piv;
      };
      pic = new T.Group(); body.add(pic);
      const legL = part(pic, 0, cy - OV, cx + 2, s.h, cx * 0.6, cy, 2), legR = part(pic, cx - 2, cy - OV, s.w, s.h, cx + (s.w - cx) * 0.4, cy, 2);
      const torso = part(pic, 0, ny - OV, s.w, cy, cx, cy, 2.1);
      // 頭掛在身體下面：身體轉，頭跟著轉（位置換成相對身體關節）
      const head = part(pic, 0, 0, s.w, ny + OV, cx, ny, 2.2);
      pic.remove(head); torso.add(head); head.position.sub(torso.position); head.userData.base = head.position.clone();
      pic.userData.joints = { legL, legR, torso, head }; pic.userData.mat = m;
    }
    // 必殺技氣場：由下往上漸淡的光柱
    const aura = new T.Mesh(new T.CylinderGeometry(0.62, 0.7, 2.1, 32, 1, true, PI / 2, PI), new T.MeshBasicMaterial({ map: auraTex, color: CH_COL[c], side: T.DoubleSide, ...add }));
    aura.position.set(0, 1.05, 0); aura.visible = false; aura.renderOrder = 1; root.add(aura);
    // 腳下圓影（貼在下方平台上）
    const blob = new T.Mesh(new T.PlaneGeometry(0.9, 0.36), new T.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
    blob.rotation.x = -PI / 2; root.add(blob);
    const film = { map: filmTex, transparent: true, depthWrite: false, side: T.DoubleSide };
    const fx = {
      shield: mesh(sph(0.95), new T.MeshStandardMaterial({ color: '#64b5f6', transparent: true, opacity: 0.3, roughness: 0.2, depthWrite: false }), root, 0, 0.8),
      swoosh: mesh(new T.TorusGeometry(0.55, 0.07, 6, 32, 2.4), basic(CH_COL[c], add), root, 0, 0.7, 0.3),   // 揮擊光弧（角色主色）
      wrapped: mesh(new T.CylinderGeometry(0.52, 0.48, 1.7, 24, 1, true), basic('#ffffff', film), root, 0, 0.82, 0.15),   // 被小昕包住
      stamp: mesh(new T.PlaneGeometry(0.36, 0.36), basic('#ffffff', { map: stampTex, transparent: true, depthWrite: false }), root, 0, 0.75, 0.3),
    };
    fx.stamp.renderOrder = 3;   // 蓋在角色圖上面
    const icons = Array.from({ length: 3 }, () => { const m = mesh(new T.PlaneGeometry(0.8, 0.3), basic('#ffffff', { transparent: true, depthWrite: false }), root); m.renderOrder = 4; return m; });
    // 各角色必殺技的道具（只建自己會用到的）
    const kind = Q.CHARS[c].sp, P = {};
    if (kind === 'wrap') { P.film = mesh(new T.PlaneGeometry(1, 1.7), basic('#ffffff', film), root, 0, 0.85, 0.3); }
    if (kind === 'iching') P.digits = Array.from({ length: 7 }, (_, i) => mesh(new T.PlaneGeometry(0.5, 0.5), basic('#ffffff', { map: txtTex(String(i + 2), '#ffe082'), transparent: true, depthWrite: false }), root));
    if (kind === 'booze') {
      const jug = P.jug = new T.Group(); root.add(jug);
      const clay = mat('#8d5a3b', { roughness: 0.5 });
      mesh(sph(0.2), clay, jug, 0, 0); mesh(sph(0.13), clay, jug, 0, 0.24); mesh(new T.CylinderGeometry(0.05, 0.07, 0.14, 12), clay, jug, 0, 0.38);
      mesh(new T.CylinderGeometry(0.205, 0.205, 0.07, 24), mat('#c62828'), jug, 0, 0.02);
      mesh(new T.PlaneGeometry(0.16, 0.16), basic('#ffffff', { map: txtTex('酒', '#ffffff'), transparent: true }), jug, 0, 0.02, 0.21);
    }
    if (kind === 'pei') {
      const horn = P.horn = mesh(new T.ConeGeometry(0.2, 0.46, 20, 1, true), mat('#ffca28', { side: T.DoubleSide }), root);
      mesh(new T.TorusGeometry(0.2, 0.025, 6, 24), mat('#e53935'), horn, 0, -0.23).rotation.x = PI / 2;
      const P2 = Q.POSES && Q.POSES[2], who = P2 && poseTex[2] && poseTex[2].cheer;   // 冒出來的沛董
      P.pei = who ? new T.Mesh(planeFor(who.p.w, who.p.h, who.p.foot, CH / P2.stand), picMat(who.tex))
        : new T.Mesh(planeFor(Q.SPRITES[2].w, Q.SPRITES[2].h, Q.SPRITES[2].foot, CH / (Q.SPRITES[2].h - 2 * Q.SPRITES[2].foot)), picMat(sprTex[2]));
      P.pei.renderOrder = 3; root.add(P.pei);
    }
    if (kind === 'incense') {
      const tbl = P.table = new T.Group(); root.add(tbl);
      const wood = mat('#8b2e1f', { roughness: 0.6 });
      mesh(new T.BoxGeometry(1.2, 0.08, 0.7), wood, tbl, 0, 0.66);
      for (const [x, z] of [[-0.52, -0.28], [0.52, -0.28], [-0.52, 0.28], [0.52, 0.28]]) mesh(new T.BoxGeometry(0.07, 0.62, 0.07), wood, tbl, x, 0.31, z);
      mesh(new T.PlaneGeometry(1.1, 0.5), mat('#c62828', { side: T.DoubleSide }), tbl, 0, 0.38, 0.36);
      mesh(new T.PlaneGeometry(0.9, 0.06), mat('#f2b632'), tbl, 0, 0.56, 0.365);
      const pot = P.pot = new T.Group(); root.add(pot);
      mesh(new T.CylinderGeometry(0.2, 0.14, 0.2, 20), mat('#d4a537', { metalness: 0.6, roughness: 0.35 }), pot, 0, 0);
      for (const x of [-0.07, 0, 0.07]) { mesh(new T.CylinderGeometry(0.008, 0.008, 0.36), mat('#8d4b2a'), pot, x, 0.26); mesh(sph(0.018), basic('#ff7043'), pot, x, 0.44); }
    }
    for (const o of [...Object.values(fx), ...Object.values(P).flat(), ...icons]) { o.castShadow = false; o.visible = false; }
    const belles = Q.kitOf(c).s1.belle && belleTex ? Array.from({ length: 5 }, (_, i) => {   // 五位女神：同一張圖，各取一格
      const g = new T.PlaneGeometry(0.8, 0.8), uv = g.attributes.uv;
      for (let j = 0; j < uv.count; j++) uv.setX(j, (i + uv.getX(j)) / 5);
      const m = new T.Mesh(g, picMat(belleTex)); m.renderOrder = 3; m.visible = false; root.add(m); return m;
    }) : null;
    return { root, body, pic, poses, clones, magic, belles, blob, fx, P, icons, aura, c, squash: 0, wasGround: true, slide: false };
  }

  // 有動作組的角色：依狀態挑動作圖
  function poseName(r, f, t) {
    if (!f) return (t % 7) > 5.6 ? 'wave' : 'idle';
    if (f.sofa > 0 && r.poses && r.poses.sit) return 'sit';   // 最終魔王：從容不迫
    if (f.stun > 0 || f.out || f.down > 0) return 'hurt';
    if (f.sp > 0) {
      const s = Q.SP[Q.CHARS[r.c].sp];
      return 'sp' + Q.spPhase(s, s.t - f.sp);   // 分鏡 4 格：準備 → 蓄力 → 生效瞬間出手 → 收招（各格長度由規則 SP.ph 決定）
    }
    if (f.sk > 0) return f.sk === 1 ? 'block' : 'charge';
    if (f.slide > 0) return 'slide';           // 滑鏟閃避
    if (f.atk > 0) return r.slide ? 'slide' : 'attack';
    if (f.block) return 'block';
    if (!f.ground) return 'jump';
    if (Math.hypot(f.vx, f.vz || 0) > 40) return Math.floor(f.walk / 64) % 2 ? 'run' : 'walk';
    return 'idle';
  }

  // 動作：f = 戰鬥中的角色狀態；null = 選單待機
  function animate(r, f, t, dt) {
    const d = f ? f.face : 1, kind = Q.CHARS[r.c].sp;
    let bob = 0, lean = 0, sx = 1, sy = 1, ox = 0, red = 0, swoosh = -1, shrink = 1, lift = 0, nap = 0;
    const breathe = () => { sy = 1 + S(t * 3) * 0.015; sx = 1 / sy; };
    if (f) {
      if (f.ground && !r.wasGround) r.squash = 1; r.wasGround = f.ground;
      if (f.atk > 0 && !r.atkOn) r.slide = Math.abs(f.vx) > 260;   // 跑步中出手 → 滑鏟
      r.atkOn = f.atk > 0;
    }
    r.squash = Math.max(0, r.squash - dt * 6);
    if (!f) breathe();
    else if (f.stun > 0) {
      lean = -0.3 + S(t * 40) * 0.08; red = Math.floor(t * 20) % 2 ? 0.55 : 0.2; sy = 0.96;
    } else if (f.sp > 0) {
      const s = Q.SP[kind], el = s.t - f.sp, pre = s.fire ? Math.min(1, el / s.fire) : 1;
      if (el < (s.fire || s.cast)) { sy = 1 - 0.06 * pre; sx = 1 + 0.04 * pre; lean = -0.12 * pre; }   // 蓄力
      else { sy = 1.06 - Math.min(0.06, (el - (s.fire || s.cast)) * 0.3); lean = 0.15; }                // 出招
      if (kind === 'ballet' && el > s.cast) { sy = 1 + S(t * 14) * 0.03; lean = 0; }
      if (kind === 'iching') { bob = 0.08 + S(t * 6) * 0.05; }
      const e3 = el - (s.t - s.ph[3]);   // 第 4 格收招：整個人放大 1.25 倍（先彈到 1.4），最後 0.2 秒縮回
      if (e3 >= 0) { const k = e3 < 0.12 ? e3 / 0.12 * 1.4 : Math.max(1, 1.4 - (e3 - 0.12) * 3); shrink *= 1 + 0.25 * k * Math.min(1, f.sp / 0.2); lean = 0; }
      if (kind === 'incense' && !r.poses) {   // 變小、爬上供桌（有動作圖時，圖上已畫好）
        shrink = 1 - 0.4 * Math.min(1, el / 0.15); lift = 0.7 * Math.min(1, Math.max(0, (el - 0.15) / 0.3));
        if (el > 0.15 && el < 0.45) { lean = S(t * 30) * 0.12; }
      }
    } else if (f.sk > 0) {
      const s = Q.kitOf(r.c)['s' + f.sk], el = s.t - f.skT;
      if (f.nap > 0) { nap = Math.min(1, el / 0.15); }
      else if (s.fire === undefined) { const q = S(Math.min(1, el / s.t) * PI); sy = 1 + q * 0.1; sx = 1 - q * 0.05; }   // 自身增益：往上一挺
      else if (el < s.fire) { const pre = el / s.fire; sy = 1 - 0.06 * pre; sx = 1 + 0.04 * pre; lean = -0.12 * pre; }
      else { sy = 1.04; lean = 0.18; ox = 0.12; }
    } else if (f.atk > 0) {
      const at = Q.kitOf(r.c).atk.t, el = at - f.atk, e = el < 0.08 ? el / 0.08 : el < at - 0.1 ? 1 : (at - el) / 0.1;
      ox = 0.22 * e; lean = 0.2 * e; sx = 1 + 0.06 * e; swoosh = el / at;
    } else if (f.block) { sy = 0.93; sx = 1.04; lean = -0.06; }
    else if (!f.ground) {
      const up = f.vy < 0; sy = up ? 1.08 : 0.98; sx = up ? 0.94 : 1.02; lean = up ? 0 : 0.06;
    } else if (Math.abs(f.vx) > 40) {
      const ph = Math.abs(S(f.walk * 0.045)); bob = ph * 0.1; lean = 0.1; sy = 0.97 + ph * 0.06; sx = 2 - sy;
    } else breathe();
    let native = 1;
    if (r.poses) {                         // 動作圖本身已有姿勢：傾斜減弱，不另加揮擊弧線
      const want = r.poses[poseName(r, f, t)] || r.poses.idle;
      if (want !== r.pic) { r.pic.visible = false; r.pic = want; }
      r.pic.visible = true; native = want.userData.face || 1;
      lean *= 0.35; swoosh = -1; if (f && f.stun > 0) sy = 1;
      if (f && f.block) { sy = 1; sx = 1; }
    }
    const J = r.pic.userData.joints;
    if (J) { lean *= 0.5; ox *= 0.6; limbs(r, J, f, t, dt, kind); }
    sy *= 1 - r.squash * 0.16; sx *= 1 + r.squash * 0.12;
    if (f && f.sofa > 0 && r.poses && r.poses.sit) { lift = SOFA_SEAT; lean = 0; }   // 坐在沙發座墊上
    if (nap) { lean = -PI / 2 * nap; lift = 0.3 * nap; ox = 0.7 * nap; }   // 午休：往後躺平（整個人移回原位中央）
    r.body.position.set(d * ox, bob + lift, 0.15);
    r.body.rotation.set(0, 0, -d * lean);
    r.body.scale.setScalar(shrink);
    r.pic.scale.set(d * native * sx, sy, 1);
    r.flash = Math.max(0, (r.flash || 0) - dt);
    const wash = r.flash > 0 ? 3 : 1;             // 被打中的瞬間整個人閃白
    const dk = f && f.of !== undefined ? DARK_TINT : null;   // 黑化分身：整個人染成暗紫
    (r.pic.userData.mat || r.pic.material).color.setRGB(wash * (dk ? dk[0] : 1), wash * (1 - red) * (dk ? dk[1] : 1), wash * (1 - red) * (dk ? dk[2] : 1));
    const sw = r.fx.swoosh; sw.visible = swoosh >= 0;
    if (swoosh >= 0) { sw.position.x = d * (0.35 + ox); sw.rotation.set(0, d > 0 ? 0 : PI, -1.2 + swoosh * 2.6); sw.material.opacity = 1 - swoosh; }
    // 被小昕包住：保鮮膜圓筒，會抖動
    const wr = r.fx.wrapped; wr.visible = !!f && f.wrap > 0;
    if (wr.visible) { wr.rotation.y = t * 0.6; wr.scale.set(1 + S(t * 30) * 0.03, Math.min(1, (1.5 - f.wrap) * 8), 1); }
    props(r, f, t, d);
    status(r, f, t);
    // 沛董：沛董佳麗團，五位女神繞著他轉（出現、消失時縮放）
    if (r.belles) {
      const show = Q.kitOf(r.c).s1.belle.show, k = f && f.belle > 0 ? Math.min(1, (show - f.belle) * 6, f.belle * 4) : 0;
      r.belles.forEach((m, i) => {
        m.visible = k > 0;
        if (!m.visible) return;
        const a = i / 5 * PI * 2 + t * 1.6;
        m.position.set(Cs(a) * 1.5 * k, 1.1 + S(t * 4 + i) * 0.12, S(a) * 0.6 + 0.2);
        m.scale.setScalar(k);
      });
    }
    // 沛董：芭蕾分身繞圈＋羅盤法陣
    if (r.clones) {
      const on = !!f && f.sp > 0 && kind === 'ballet', el = on ? Q.SP.ballet.t - f.sp : 0, cast = Q.SP.ballet.cast;
      const m0 = cast - Q.SP.ballet.ph[2];   // 法陣在第 3 格（施法）開始出現
      r.magic.visible = on && el > m0;
      if (r.magic.visible) { r.magic.rotation.z = t * 1.5; r.magic.position.set(0, 0.03, 0.1); r.magic.scale.setScalar(Math.min(1, (el - m0) * 5)); }
      const k = on ? Math.min(1, (el - cast) * 6) * Math.min(1, f.sp * 5) : 0;
      r.clones.forEach((m, i) => {
        m.visible = k > 0;
        if (!m.visible) return;
        const a = i / 6 * PI * 2 + el * 3.2;
        m.position.set(Cs(a) * 1.9 * k, Math.abs(S(t * 8 + i)) * 0.15, S(a) * 0.9 * k + 0.15);
        const fr = Math.floor(t * 14 + i * 1.3) % 8, v = r.clones.views[BALLET[fr]];
        if (m.geometry !== v.geo) { m.geometry = v.geo; m.material.map = v.tex; }
        m.scale.set(BALLET_FLIP[fr] * k, k, 1);
      });
    }
  }
  // 四塊式角色的關節角度（面向右的座標；左右翻面交給外層 scale）。正值＝腳往前踢／身體往後仰
  function limbs(r, J, f, t, dt, kind) {
    let lL = 0, lR = 0, tz = 0, hz = S(t * 2.1) * 0.03, tuck = 0;
    if (!f) { hz = S(t * 2.1) * 0.05; }
    else if (f.nap > 0) { /* 整個人躺平，四肢不動 */ }
    else if (f.stun > 0) { tz = 0.22 + S(t * 40) * 0.05; hz = 0.25; lL = 0.2; lR = -0.12; }
    else if (f.sp > 0) {
      const s = Q.SP[kind], el = s.t - f.sp, hit = s.fire || s.cast || 0.2;
      if (el < hit) { const q = el / hit; tz = 0.18 * q; hz = 0.1 * q; lL = -0.3 * q; lR = 0.3 * q; }              // 蓄力：往後仰、馬步
      else { tz = -0.3; hz = -0.12; lL = -0.45; lR = 0.5; }                                                         // 出招：整個人往前壓
    } else if (f.sk > 0) {
      const s = Q.kitOf(r.c)['s' + f.sk], el = s.t - f.skT;
      if (s.fire === undefined) { tz = 0.1; hz = 0.15; lL = -0.2; lR = 0.2; }
      else if (el < s.fire) { tz = 0.15; lL = -0.15; lR = 0.25; }
      else { tz = -0.28; hz = -0.1; lL = -0.4; lR = 0.45; }
    } else if (f.atk > 0) {
      const at = Q.kitOf(r.c).atk.t, el = at - f.atk, e = el < 0.06 ? el / 0.06 : el < at - 0.1 ? 1 : Math.max(0, (at - el) / 0.1);
      tz = -0.26 * e; hz = -0.08 * e; lL = -0.35 * e; lR = 0.45 * e;                                                // 弓箭步往前出手
    } else if (f.block) { tz = 0.1; hz = 0.12; lL = -0.22; lR = 0.22; tuck = 0.06; }
    else if (!f.ground) { const up = f.vy < 0; lL = up ? 0.5 : 0.15; lR = up ? -0.1 : -0.35; tz = up ? 0.05 : -0.06; tuck = up ? 0.1 : 0; }
    else if (Math.abs(f.vx) > 40) {
      const run = Math.abs(f.vx) > 300, sw = S(f.walk * (run ? 0.03 : 0.04)) * (run ? 0.6 : 0.42);
      lL = sw; lR = -sw; tz = run ? -0.16 : -0.07; hz = Math.abs(sw) * 0.08;
    }
    const k = Math.min(1, dt * 22), a = r.ang || (r.ang = { lL: 0, lR: 0, tz: 0, hz: 0, tuck: 0 });
    for (const [n, v] of Object.entries({ lL, lR, tz, hz, tuck })) a[n] += (v - a[n]) * k;
    J.legL.rotation.z = a.lL; J.legR.rotation.z = a.lR;
    J.torso.rotation.z = a.tz; J.head.rotation.z = a.hz;
    J.legL.scale.y = J.legR.scale.y = 1 - a.tuck;                     // 跳躍、防禦時腿收短
    J.torso.position.y = J.torso.userData.base.y * (1 - a.tuck);
  }

  // 身上的狀態：右側一欄標籤（最多 3 個）＋公司章
  const STATUS = [
    ['nap', 'Zzz', '#7e57c2'], ['tough', '聽不到', '#43a047'], ['mute', '禁技', '#757575'],
    ['charm', '♥ 暈', '#ec407a'], ['stick', '貼紙暈', '#ff7043'], ['slow', '減速', '#5e35b1'], ['weak', '嗆到', '#78909c'], ['stamp', '星鴻', '#e53935'], ['cimm', '免控', '#26a69a'], ['pose', '定格', '#ec407a'], ['peid', '沛董', '#ab47bc'],
    ['moved', '自我感動', '#8d6e63'], ['expo', '破綻', '#f9a825'], ['shield', '護盾', '#1e88e5'],
  ];
  function status(r, f, t) {
    const on = f ? STATUS.filter(([k]) => f[k] > 0) : [];
    r.icons.forEach((m, i) => {
      const s = on[i]; m.visible = !!s; if (!s) return;
      const tex = lblTex(s[1], s[2]); if (m.material.map !== tex) { m.material.map = tex; m.material.needsUpdate = true; }
      m.position.set(0.8, 1.4 - i * 0.34 + S(t * 4 + i) * 0.02, 0.3);
    });
    r.fx.stamp.visible = !!f && f.stamp > 0;
    if (r.fx.stamp.visible) r.fx.stamp.rotation.z = -0.25;
    auras(r, f, t);
  }
  // 持續狀態的造型（跟著角色）：聽不到＝頭上戴大耳罩、音符飛過來被彈開；午休＝頭上一個個 Z 往上飄
  function auras(r, f, t) {
    const A = r.stFx || (r.stFx = (() => {   // r.aura 已被必殺氣場用掉
      const muff = new T.Group(), cup = basic('#e53935'), band = basic('#37474f');
      for (const s of [-1, 1]) mesh(new T.CylinderGeometry(0.12, 0.12, 0.08, 24).rotateX(PI / 2), cup, muff, s * 0.21, 0, 0);
      mesh(new T.TorusGeometry(0.21, 0.03, 8, 24, PI), band, muff, 0, 0.02, -0.02);
      const notes = [0, 1, 2].map(() => mesh(new T.PlaneGeometry(0.28, 0.28), basic('#ffffff', { map: txtTex('♪', '#ffd54f'), transparent: true, depthWrite: false }), muff));
      const zs = [0, 1, 2].map(() => mesh(new T.PlaneGeometry(0.34, 0.34), basic('#ffffff', { map: txtTex('Z', '#b39ddb'), transparent: true, depthWrite: false }), r.root));
      muff.position.set(0, CH * 0.9, 0.34); r.body.add(muff);
      [muff, ...zs].forEach((o) => o.traverse((m) => { m.castShadow = false; m.renderOrder = 4; }));
      return { muff, notes, zs };
    })());
    const tough = !!f && f.tough > 0 && !f.out;
    if (tough && !A.muff.visible) A.on = t;   // 剛戴上：從小彈出來
    A.muff.visible = tough;
    if (tough) {
      A.muff.scale.setScalar(pop(Math.min(1, (t - A.on) / 0.5)));
      A.notes.forEach((m, i) => {   // 音符從兩側飛向耳朵 → 碰到耳罩往外彈、淡掉
        const q = (t * 1.2 + i / 3) % 1, s = i % 2 ? 1 : -1, x = q < 0.5 ? 0.9 - q * 1.2 : 0.3 + (q - 0.5) * 1.4;
        m.position.set(s * x, 0.1 + (q < 0.5 ? 0 : (q - 0.5) * 0.8), 0.05); m.rotation.z = q < 0.5 ? 0 : s * (q - 0.5) * 4;
        m.material.opacity = q < 0.5 ? Math.min(1, q * 6) : 1 - (q - 0.5) * 2;
      });
    }
    const nap = !!f && f.nap > 0 && !f.out;
    A.zs.forEach((m, i) => {
      m.visible = nap; if (!nap) return;
      const q = (t * 0.7 + i / 3) % 1, d = f.face;
      m.position.set(d * (-0.1 + q * 0.5), 0.75 + q * 1.1, 0.4); m.scale.setScalar(0.6 + q * 0.8); m.rotation.z = S(t * 3 + i) * 0.3;
      m.material.opacity = Math.min(1, q * 5) * (1 - q);
    });
  }

  // 必殺技道具動畫（位置都相對於角色腳底）
  function props(r, f, t, d) {
    const P = r.P, kind = Q.CHARS[r.c].sp, s = Q.SP[kind], on = !!f && f.sp > 0, el = on ? s.t - f.sp : 0;
    for (const o of Object.values(P).flat()) o.visible = false;
    if (!on) return;
    const fire = s.fire || 0, k = Math.min(1, el / Math.max(0.01, fire)), drawn = !!r.poses;   // drawn：酒壺、大聲公、供桌已畫在動作圖裡
    if (P.film) {                         // 張開大保鮮膜往前罩
      P.film.visible = true;
      P.film.position.set(d * (0.45 + 0.9 * k), 0.85, 0.35); P.film.scale.set(0.3 + 2.4 * k, 0.6 + 0.4 * k, 1);
      P.film.material.opacity = el < fire ? 1 : Math.max(0, 1 - (el - fire) / (s.t - fire));
    }
    if (P.digits) P.digits.forEach((m, i) => {   // 數字在身邊繞圈，越轉越大
      const a = i / 7 * PI * 2 + el * 4, rad = 0.6 + Math.min(1, el / 0.5) * 0.9;
      m.visible = true; m.position.set(Cs(a) * rad, 0.9 + S(a * 2 + t * 3) * 0.35, S(a) * rad * 0.5 + 0.2);
      m.scale.setScalar(el > fire ? Math.max(0, 1 - (el - fire) / (s.t - fire)) * 1.3 : 0.6 + k * 0.6);
    });
    if (P.jug && !drawn) {                          // 酒壺：先舉到嘴邊自己喝，再往前灌
      const g = P.jug; g.visible = true;
      g.scale.setScalar(0.7 + Math.min(1, el / 0.3) * 0.9);
      if (el < fire * 0.6) { g.position.set(d * 0.25, 1.05, 0.4); g.rotation.z = d * 2.2; }
      else { const q = Math.min(1, (el - fire * 0.6) / (fire * 0.4)); g.position.set(d * (0.25 + 0.4 * q), 1.05 - 0.15 * q, 0.4); g.rotation.z = d * (2.2 - 4.0 * q); }
    }
    if (P.horn && !drawn) {                         // 大聲公
      P.horn.visible = true; P.horn.position.set(d * 0.5, 1.12, 0.4); P.horn.rotation.set(0, 0, d > 0 ? PI / 2 : -PI / 2);   // 窄口對嘴、喇叭口朝前
      P.horn.scale.setScalar(1 + (el > s.pop ? S(t * 40) * 0.08 : 0));
    }
    if (P.pei && el >= s.pop && f.px) {   // 沛董從地上冒出來
      const u = Math.min(1, (el - s.pop) / 0.15), out = Math.min(1, f.sp * 6);
      P.pei.visible = true;
      P.pei.position.set(X(f.px) - X(f.x), Y(f.py) - Y(f.y) - (1 - u) * 1.2 - (1 - out) * 1.2, Z(f.pz) - Z(f.z) + 0.3);
      P.pei.scale.set(1 + S(t * 25) * 0.04, 1 + S(t * 25 + 1) * 0.06, 1); P.pei.rotation.z = S(t * 18) * 0.08;
    }
    if (P.table && !drawn) {                        // 供桌＋香爐
      P.table.visible = true; P.table.position.set(d * 0.1, 0, -0.05); P.table.scale.set(1, Math.min(1, el / 0.12), 1);
      P.pot.visible = el > 0.3; const q = Math.max(0, Math.min(1, (el - fire + 0.1) / 0.15));
      P.pot.position.set(d * (0.3 + 0.25 * q), 0.7 + 0.55 + 0.1 * q, 0.35); P.pot.rotation.z = -d * 2.0 * q;
    }
  }

  // ===== 技能的投射物與場地區域（每種一個物件池，只讀 st.projs / st.zones）=====
  const BEAN = ['#8e2430', '#b39ddb', '#7cb342'];            // 紅豆、芋圓、綠豆
  const flat = (geo) => { geo.rotateX(-PI / 2); return geo; };
  const MAKE = {
    spray:   () => mesh(sph(0.14), basic('#b3e5fc', { transparent: true, opacity: 0.75 })),
    sticker: () => mesh(new T.PlaneGeometry(0.3, 0.3), basic('#ffffff', { map: txtTex('貼', '#ff7043'), transparent: true, side: T.DoubleSide })),
    card:    () => { const g = new T.Group(); mesh(new T.BoxGeometry(0.24, 0.34, 0.01), mat('#7e57c2'), g); mesh(new T.PlaneGeometry(0.22, 0.22), basic('#ffffff', { map: txtTex('紫', '#ffd76a'), transparent: true }), g, 0, 0, 0.01); return g; },
    glare:   () => mesh(new T.BoxGeometry(0.6, 0.05, 0.05), basic('#ff5252')),
    bean:    () => mesh(sph(0.09), new T.MeshStandardMaterial({ color: '#8e2430', roughness: 0.4 })),   // 各自的材質：顏色會換
    heart:   () => mesh(new T.PlaneGeometry(0.44, 0.44), basic('#ffffff', { map: txtTex('♥', '#ff4f8b'), transparent: true, side: T.DoubleSide })),
    taunt:   () => mesh(new T.PlaneGeometry(0.8, 0.3), basic('#ffffff', { map: lblTex('略略略', '#ffca28', '#23222e'), transparent: true })),
    ziwei:   () => mesh(flat(new T.PlaneGeometry(1, 1)), new T.MeshBasicMaterial({ map: magicTex, transparent: true, depthWrite: false })),
    event:   () => {
      const g = new T.Group();
      mesh(flat(new T.RingGeometry(0.94, 1, 48)), basic('#ffca28', { transparent: true, opacity: 0.8, side: T.DoubleSide }), g, 0, 0.04);
      const lb = mesh(new T.PlaneGeometry(1.6, 0.6), basic('#ffffff', { map: lblTex('活動開始！', '#e53935'), transparent: true, depthWrite: false }), g); lb.name = 'lb'; lb.renderOrder = 4;
      return g;
    },
    smoke:   () => { const g = new T.Group(); for (let i = 0; i < 6; i++) mesh(sph(0.5), basic('#90a4ae', { transparent: true, opacity: 0.55, depthWrite: false }), g); return g; },
    qmark:   () => mesh(new T.PlaneGeometry(0.42, 0.42), basic('#ffffff', { map: txtTex('？', '#26a69a'), transparent: true, side: T.DoubleSide })),
    makeup:  () => { const g = new T.Group(); mesh(new T.CylinderGeometry(0.06, 0.06, 0.2, 12), mat('#d4a537', { metalness: 0.6, roughness: 0.3 }), g, 0, -0.06); mesh(new T.CylinderGeometry(0.045, 0.05, 0.14, 12), mat('#e91e63'), g, 0, 0.1); return g; },   // 琪琪的口紅
    late:    () => { const g = new T.Group();   // 小闲慢半拍：地上的預警圈（越接近爆炸閃越快），中間一圈慢慢長滿
      mesh(flat(new T.RingGeometry(0.9, 1, 48)), basic('#ff7043', { transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false }), g, 0, 0.03);
      mesh(flat(new T.CircleGeometry(1, 48)), basic('#ffab40', { transparent: true, opacity: 0.35, depthWrite: false }), g, 0, 0.02);
      const lb = mesh(new T.PlaneGeometry(1.2, 0.42), basic('#ffffff', { map: lblTex('慢半拍', '#8d6e63'), transparent: true, depthWrite: false }), g); lb.name = 'lb'; lb.renderOrder = 4; return g; },
    coin:    () => { const g = new T.Group();   // 自我感動的解藥：金幣（只有中招的人撿得到）
      mesh(new T.CylinderGeometry(0.24, 0.24, 0.05, 32).rotateX(PI / 2), mat('#ffca28', { metalness: 0.7, roughness: 0.25, emissive: '#7a5200' }), g);
      mesh(new T.PlaneGeometry(0.3, 0.3), basic('#ffffff', { map: txtTex('星', '#fff8e1'), transparent: true, depthWrite: false }), g, 0, 0, 0.03); return g; },
    gateA:   () => gateMesh('#e53935', 'A 扣 30% 血'),
    gateB:   () => gateMesh('#1e88e5', 'B 封技 10 秒'),
    listen:  () => {   // 聽大於說：柔光＋三圈往身上收的聲波（在「聽」）＋兩側聲波弧線流向耳朵＋地上紫圈＋頭上一隻耳朵
      const g = new T.Group(), A = { transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide };
      const soft = new T.Sprite(sprMat(glowTex, '#9c4dcc')); soft.name = 'soft'; soft.material = soft.material.clone(); g.add(soft);
      for (let i = 0; i < 3; i++) mesh(new T.TorusGeometry(1, 0.03, 6, 64), basic('#ab47bc', { ...A }), g).name = 'w' + i;
      for (let i = 0; i < 6; i++) { const a = mesh(new T.TorusGeometry(0.22 + (i % 3) * 0.1, 0.028, 6, 20, PI * 0.55).rotateZ(-PI * 0.275), basic('#ce93d8', { ...A }), g); a.name = 'a' + i; }   // 「)))」形
      mesh(new T.RingGeometry(0.85, 1, 48).rotateX(-PI / 2), basic('#ce93d8', { ...A, opacity: 0.6 }), g).name = 'base';
      mesh(new T.PlaneGeometry(0.7, 0.7), basic('#ffffff', { map: txtTex('👂', '#ffffff'), transparent: true, depthWrite: false }), g).name = 'ear';
      return g;
    },
    gateQ:   () => gateMesh('#8e24aa', '？ 選一圈'),   // 玩家凱哥的給你選擇：哪圈扣血要等揭曉
    ai:      () => {
      const g = new T.Group();
      mesh(new T.BoxGeometry(0.9, 0.62, 0.04), basic('#eceff1'), g);
      mesh(new T.BoxGeometry(0.9, 0.12, 0.05), basic('#1e88e5'), g, 0, 0.31);
      mesh(new T.PlaneGeometry(0.5, 0.2), basic('#ffffff', { map: lblTex('AI', '#1e88e5'), transparent: true }), g, 0, 0.05, 0.03);
      const sl = new T.Group(); sl.name = 'sl'; g.add(sl);
      mesh(new T.BoxGeometry(0.16, 0.42, 0.05), mat('#6d4c41'), sl, 0, -0.21); mesh(new T.BoxGeometry(0.17, 0.05, 0.08), mat('#e53935'), sl, 0, -0.12, 0.03);
      return g;
    },
  };
  function gateMesh(col, txt) {   // 給你選擇：站上去的光門（地上一圈＋直立光幕＋說明牌）
    const g = new T.Group();
    mesh(flat(new T.RingGeometry(0.88, 1, 48)), basic(col, { transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false }), g, 0, 0.03);
    const wall = mesh(new T.PlaneGeometry(1.9, 2.6), basic(col, { transparent: true, opacity: 0.28, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }), g, 0, 1.3); wall.name = 'wall';
    const lb = mesh(new T.PlaneGeometry(1.6, 0.6), basic('#ffffff', { map: lblTex(txt, col), transparent: true, depthWrite: false }), g, 0, 2.9); lb.renderOrder = 4;
    const n = mesh(new T.PlaneGeometry(0.6, 0.6), basic('#ffffff', { transparent: true, depthWrite: false }), g, 0, 3.6); n.name = 'n'; n.renderOrder = 4;
    return g;
  }
  function placeBoss(o, it, t) {   // 金幣、門（座標是遊戲座標）
    if (it.k === 'coin') {
      o.position.set(X(it.x), Y(Q.GY) + 0.45 + S(t * 5 + it.x) * 0.06, Z(it.z) + 0.2); o.rotation.set(0, t * 4, 0);
      o.visible = it.life > 2 || Math.floor(t * 10) % 2 === 0;   // 快消失時閃爍
      return;
    }
    if (it.k === 'listen') {   // 玩家凱哥聽大於說：聲波罩跟著人
      o.position.set(X(it.x), Y(it.y) + CH * 0.55, Z(it.z) + 0.2); o.scale.setScalar(CH * 0.62);
      const soft = o.getObjectByName('soft'); soft.scale.setScalar(2.4 + S(t * 5) * 0.12); soft.material.opacity = 0.35 + 0.1 * S(t * 6);
      for (let i = 0; i < 3; i++) { const w = o.getObjectByName('w' + i), q = (t * 0.9 + i / 3) % 1; w.scale.setScalar(1.6 - q * 1.1); w.material.opacity = Math.min(1, q * 4) * (1 - q) * 0.9; }   // 由外往內收
      for (let i = 0; i < 6; i++) {   // 兩側各三道聲波弧從外面流進耳朵：左邊「(((」右邊「)))」
        const a = o.getObjectByName('a' + i), s = i < 3 ? -1 : 1, q = (t * 1.1 + (i % 3) / 3) % 1;
        a.position.set(s * (1.5 - q * 1.2), 0.45, 0.3); a.rotation.set(0, 0, s > 0 ? 0 : PI); a.material.opacity = Math.min(1, q * 4) * (1 - q);
      }
      const base = o.getObjectByName('base'); base.position.y = -CH * 0.55 / (CH * 0.62) + 0.02; base.scale.set(1.1, 1, 0.55); base.material.opacity = 0.45 + 0.2 * S(t * 4);
      const ear = o.getObjectByName('ear'); ear.position.set(S(t * 2) * 0.08, 1.3 + S(t * 4) * 0.05, 0.4); ear.rotation.z = S(t * 3) * 0.15;
      return;
    }
    o.position.set(X(it.x), Y(Q.GY), Z(Q.ZC));
    o.getObjectByName('wall').material.opacity = 0.22 + Math.abs(S(t * 4)) * 0.14;
    const n = o.getObjectByName('n'), sec = String(Math.ceil(it.t));
    if (n.userData.sec !== sec) { n.userData.sec = sec; n.material.map = txtTex(sec, '#ffffff'); n.material.needsUpdate = true; }
  }
  const pools = {};
  function drawPool(list, t, place) {
    const used = {};
    for (const it of list) {
      const k = it.k, pool = pools[k] || (pools[k] = []), i = used[k] = (used[k] || 0) + 1;
      if (!pool[i - 1]) { const o = MAKE[k](); o.traverse((m) => { m.castShadow = false; }); scene.add(o); pool.push(o); }
      const o = pool[i - 1]; o.visible = true; place(o, it, t);
    }
    for (const [k, pool] of Object.entries(pools)) pool.forEach((o, i) => { if (i >= (used[k] || 0)) o.visible = false; if (o.userData.halo) o.userData.halo.visible = o.visible; });
  }
  function placeProj(o, p, t) {
    o.position.set(X(p.x), Y(p.y), Z(p.z) + 0.4); o.rotation.set(0, 0, 0); o.scale.setScalar(1);
    const dir = Math.sign(p.vx) || 1, col = PROJ_COL[p.k] || '#ffffff';
    if (!o.userData.halo) { const h = o.userData.halo = new T.Sprite(sprMat(glowTex, col)); h.renderOrder = 5; scene.add(h); o.userData.halo = h; }
    const h = o.userData.halo; h.position.copy(o.position); h.scale.setScalar(0.8 + S(t * 25) * 0.08);
    if (Math.random() < 0.7) glow(o.position, 1, col, 0.4, 0.28, 0.3);   // 拖尾
    if (p.k === 'spray') o.scale.set(1.6 + S(t * 30) * 0.2, 0.8, 0.8);
    if (p.k === 'sticker') o.rotation.z = -dir * t * 14;   // 正面朝鏡頭旋轉，不會轉成側面看不到
    if (p.k === 'card') { o.rotation.z = -dir * t * 10; o.rotation.y = 0.4; }
    if (p.k === 'bean') o.material.color.set(BEAN[Math.round((Math.abs(p.vx) - 600) / 120) % 3] || BEAN[0]);
    if (p.k === 'heart') o.scale.setScalar(1 + S(t * 16) * 0.12);
    if (p.k === 'taunt') o.rotation.z = S(t * 20) * 0.12;   // 字不翻面
    if (p.k === 'makeup') o.rotation.z = -dir * t * 12;
    if (p.k === 'qmark') { o.rotation.z = S(t * 18) * 0.3; o.scale.setScalar(1 + S(t * 12) * 0.1); }
  }
  function placeZone(o, z, t) {
    const x = X(z.x), y = Y(z.y), zz = Z(z.z), r = z.r / 100, left = z.t0 ? z.life / z.t0 : 1, fade = Math.min(1, z.life * 4);
    o.position.set(x, y + 0.02, zz + 0.1); o.scale.setScalar(1); o.rotation.set(0, 0, 0);
    if (z.k === 'ziwei') { o.scale.set(2 * r, 1, r); o.rotation.y = t * 1.2; o.material.opacity = fade; }
    if (z.k === 'event') {
      const ring = o.children[0], k = 1 + S(t * 10) * 0.04; ring.scale.set(r * k, 1, r * k / 2);   // 地上的範圍是橢圓（縱深算一半）
      const lb = o.getObjectByName('lb'); lb.position.set(0, 2.45 + S(t * 6) * 0.05, 0.2); lb.material.opacity = fade;   // 在名牌上方
    }
    if (z.k === 'smoke') o.children.forEach((m, i) => {
      const a = i / 6 * PI * 2 + t * 0.6;
      m.position.set(Cs(a) * r * 0.55, 0.9 + S(t * 2 + i) * 0.25, S(a) * 0.4);
      m.scale.setScalar((0.9 + S(t * 3 + i * 2) * 0.15) * Math.min(1, (z.t0 - z.life) * 3) * fade);
    });
    if (z.k === 'late') {
      const q = 1 - left, [ring, fill, lb] = o.children;
      ring.scale.set(r, 1, r / 2); ring.material.opacity = 0.5 + 0.5 * Math.abs(S(t * (8 + q * 24)));   // 地上範圍是橢圓（縱深算一半）
      fill.scale.set(r * q, 1, r * q / 2);
      lb.position.set(0, 0.6, 0.2); lb.rotation.z = S(t * 30) * 0.06;
      const who = lastSt && lastSt.fighters.find((f) => f.slot === z.o), tex = lblTex(who ? Q.kitOf(who.c, who.boss).s2.n || Q.CHARS[who.c].s2.n : '慢半拍', '#8d6e63');   // 誰放的就寫誰的招名（小闲、魔王凱哥共用這種預警圈）
      if (lb.material.map !== tex) { lb.material.map = tex; lb.material.needsUpdate = true; }
    }
    if (z.k === 'ai') {                     // 視窗浮在目標頭上，最後拖鞋往下打
      o.position.set(x, y + CH + 1.1, zz + 0.3);   // 在名牌上方
      const sl = o.getObjectByName('sl'), q = 1 - left;
      sl.position.set(0.2, -0.32, 0.05); sl.rotation.z = q < 0.7 ? -1.2 * (q / 0.7) : -1.2 + 3.2 * (q - 0.7) / 0.3;
    }
  }

  function placeBlob(r, x3, y3, gy) {
    const b = r.blob; b.visible = gy !== null;
    if (gy === null) return;
    const h = y3 - gy, k = Math.max(0.35, 1 - h * 0.3);
    b.position.set(0, gy - y3 + 0.025, 0.1); b.scale.set(k, k, 1); b.material.opacity = k;
  }

  // ===== 場景 =====
  let renderer, scene, camera, cv;
  const camPos = new T.Vector3(0, 3, 15), camLook = new T.Vector3(0, 1.4, 0);
  let shake = 0;

  // 地圖背景：整張圖當畫面背景（像格鬥遊戲的背景板），放大 1/0.88 倍後跟著鏡頭小幅平移，有一點景深感
  let bgTex = null, mapWant = -1;
  Q.setMap = (i) => {
    if (!Q.okMap(i) || i === mapWant) return;
    mapWant = i;
    mapLoad(i).then((tex) => { if (mapWant === i && tex && scene) { bgTex = tex; scene.background = tex; } });
  };
  // 背景固定不動：等同 CSS object-fit: cover，對齊畫面底部（地面不會被裁掉）
  function fitBg() {
    if (!bgTex) return;
    const A = innerWidth / innerHeight, a = bgTex.image.width / bgTex.image.height;
    let rx = 1, ry = 1;
    if (A > a) ry = a / A; else rx = A / a;
    bgTex.repeat.set(rx, ry);
    bgTex.offset.set((1 - rx) / 2, 0);
  }
  function env() {
    scene.add(new T.HemisphereLight('#ffffff', '#a7a29a', 0.85));
    const sun = new T.DirectionalLight('#fff6e8', 1.1);
    sun.position.set(6, 14, 9); sun.castShadow = true;
    sun.shadow.mapSize.setScalar(LITE ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 12, bottom: -8, near: 1, far: 50 });
    sun.shadow.bias = -0.0008;
    scene.add(sun);
    const recv = (o) => { o.receiveShadow = true; o.castShadow = false; return o; };
    scene.background = new T.Color('#dfe6ee');   // 背景圖下載中的底色
    // 不另外蓋地板：場地就是背景圖裡的地面，這裡只放一張看不見、只接影子的平面
    scene.add(recv(new T.Mesh(new T.PlaneGeometry(40, 20).rotateX(-PI / 2), new T.ShadowMaterial({ opacity: 0.22 }))));
  }

  // 粒子
  let parts = [], rings = [];
  const partGeo = new T.OctahedronGeometry(0.07), paperGeo = new T.PlaneGeometry(0.26, 0.34), ashGeo = new T.IcosahedronGeometry(0.06), dropGeo = new T.SphereGeometry(0.06, 8, 6);
  const paperMat = basic('#ffffff', { side: T.DoubleSide, map: canvasTex(64, 84, (g) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 84); g.fillStyle = '#9e9e9e'; for (let y = 14; y < 70; y += 12) g.fillRect(8, y, 48, 4);
    g.strokeStyle = '#e53935'; g.lineWidth = 4; g.beginPath(); g.arc(44, 64, 12, 0, 7); g.stroke();
  }) });
  const partMats = {};   // 碎片材質依顏色共用（碎片只縮放、不改透明度）
  const partMat = (c) => partMats[c] || (partMats[c] = basic(c));
  const CAP = LITE ? 300 : 600;   // ponytail: 特效粒子上限，超過就每次只補少量，手機不會越堆越卡
  function burst(p, n, geo, color, speed, life, grav = 16, spread = 1) {
    life = fxLife(life); if (parts.length > CAP) n = Math.min(n, 3);
    for (let i = 0; i < n; i++) {
      const m = mesh(geo, typeof color === 'string' ? partMat(color) : color, scene, p.x, p.y, p.z); m.castShadow = false;   // 碎片不投影：省一次陰影運算
      m.userData = { v: new T.Vector3((Math.random() - 0.5) * speed * spread, Math.random() * speed * 0.8, (Math.random() - 0.5) * speed * 0.4), l: life, l0: life, g: grav };
      parts.push(m);
    }
  }
  // ===== 發光特效：加亮混色的光點、十字閃光、衝擊波環、殘影 =====
  const glowTex = radial([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.75)'], [0.6, 'rgba(255,255,255,.18)'], [1, 'rgba(255,255,255,0)']]);
  const starTex = canvasTex(256, 256, (g) => {   // 四芒星閃光
    g.translate(128, 128); g.fillStyle = '#fff';
    for (const a of [0, PI / 2]) { g.save(); g.rotate(a); g.beginPath(); g.moveTo(-128, 0); g.quadraticCurveTo(0, -12, 128, 0); g.quadraticCurveTo(0, 12, -128, 0); g.fill(); g.restore(); }
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 72); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 72, 0, 7); g.fill();
  });
  const auraTex = canvasTex(64, 256, (g) => {    // 光柱：下亮上透明，帶幾條直紋
    const gr = g.createLinearGradient(0, 256, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(0.5, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,.45)'; for (const x of [8, 28, 44]) g.fillRect(x, 0, 8, 256);
  });
  const puffTex = radial([[0, 'rgba(255,255,255,.9)'], [0.55, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']]);
  const add = { blending: T.AdditiveBlending, depthWrite: false, transparent: true };
  const sprMats = {};
  const sprMat = (tex, color, additive = true) => {
    const k = tex.uuid + color + additive;
    return sprMats[k] || (sprMats[k] = new T.SpriteMaterial({ map: tex, color, ...(additive ? add : { transparent: true, depthWrite: false }) }));
  };
  // 每個角色的招式主色（光暈、殘影、必殺氣場）
  const CH_COL = ['#4fc3f7', '#ffb300', '#b388ff', '#ff5252', '#9ccc65', '#ff80ab', '#ffca28', '#ff8a65', '#9c4dcc'];
  const PROJ_COL = { spray: '#81d4fa', sticker: '#ffab40', card: '#b388ff', glare: '#ff5252', bean: '#ffe082', heart: '#ff4f8b', taunt: '#ffca28', qmark: '#26a69a', makeup: '#ff4081' };
  function glow(p, n, color, speed, life, size, grav = 0, tex = glowTex, additive = true, rise = 0.8) {
    life = fxLife(life); if (parts.length > CAP) n = Math.min(n, 3);
    for (let i = 0; i < n; i++) {
      const m = new T.Sprite(sprMat(tex, color, additive)); m.position.copy(p); m.scale.setScalar(size); m.renderOrder = 5; scene.add(m);
      m.userData = { v: new T.Vector3((Math.random() - 0.5) * speed * 2, (Math.random() - 0.5 + rise * 0.5) * speed * 2, (Math.random() - 0.5) * speed * 0.3), l: life, l0: life, g: grav, s: size, spr: true };
      parts.push(m);
    }
  }
  function flash(p, color, size, life = 0.14) {
    life = fxLife(life);
    const m = new T.Sprite(sprMat(starTex, color)); m.position.copy(p); m.material.rotation = 0; m.renderOrder = 6; scene.add(m);
    m.userData = { v: new T.Vector3(), l: life, l0: life, g: 0, s: size, spr: true, grow: true }; parts.push(m);
  }
  const ringGeo = new T.RingGeometry(0.82, 1, 48);
  function shock(p, color, size, life = 0.3, flat = false) {   // 衝擊波：面向鏡頭的光環（flat = 貼地）
    life = fxLife(life);
    const m = new T.Mesh(ringGeo, new T.MeshBasicMaterial({ color, side: T.DoubleSide, ...add }));   // 形狀共用，材質各自（各環透明度不同）
    m.position.copy(p); if (flat) m.rotation.x = -PI / 2; m.renderOrder = 5; scene.add(m);
    m.userData = { l: life, l0: life, s: size, mat: true }; rings.push(m);
  }
  // 殘影：把角色現在的樣子複製一份，用角色主色慢慢淡出
  let ghosts = [];
  function ghost(r) {
    const g = r.pic.clone(true), m = new T.MeshBasicMaterial({ map: (r.pic.userData.mat || r.pic.material).map, color: CH_COL[r.c], transparent: true, opacity: 0.55, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending });
    g.traverse((o) => { if (o.isMesh) { o.material = m; o.renderOrder = 1; } });
    r.pic.updateMatrixWorld(true); r.pic.matrixWorld.decompose(g.position, g.quaternion, g.scale);
    g.userData = { l: 0.28, m }; scene.add(g); ghosts.push(g);
  }
  function nearestRig(p) {
    let best = null, bd = 1.2;
    for (const [k, r] of rigs) if (k[0] === 'f' && r.root.visible) { const d = Math.hypot(r.root.position.x - p.x, r.root.position.y + 0.8 - p.y, r.root.position.z - p.z + 0.4); if (d < bd) { bd = d; best = r; } }
    return best;
  }
  let punch = 0;   // 重擊時鏡頭往前頓一下
  // 必殺技過場（遊戲同時全場靜止 Q.SUPER 秒）：全螢幕暗下＋集中線，角色蓄力圖衝進來 → 換出招圖，招式名蓋章
  let cutEl = null;
  function cutIn(c) {
    if (cutEl && cutEl.isConnected) return;   // 同一格多人放必殺只播一個（規則也只停一次）
    const C = Q.CHARS[c], box = document.createElement('div'); box.className = 'cutin';
    box.style.setProperty('--cc', CH_COL[c]); box.style.setProperty('--d', Q.SUPER + 's');
    const band = document.createElement('div'); band.className = 'band';
    const w1 = Q.bodyEl(c, 'sp1', 512), w2 = Q.bodyEl(c, 'sp2', 512); w1.classList.add('w1'); w2.classList.add('w2');
    const txt = document.createElement('div'); txt.className = 'cuttxt';
    const sm = document.createElement('small'), bb = document.createElement('b');   // 名字可由玩家自訂：用 textContent，不插 HTML
    sm.textContent = Q.nameOf(c) + '・必殺技'; bb.textContent = C.spName; txt.append(sm, bb);
    box.append(band, w1, w2, txt);
    document.getElementById('fxLayer').append(box); cutEl = box;   // 跟著規則的靜止時間收掉（render3d），不另外計時：卡頓、線上延遲時也對得上
  }

  // 凱哥每招在這場第一次出現的特寫（規則同時全場靜止 Q.BOSS.cut 秒，收掉跟必殺過場共用 cutEl）：
  // 左 61.8% 出招圖（凱哥站畫面左三分線）、右 38.2% 招名＋台詞＋提示（＋效果）。文字一律 textContent
  function kaiCutIn(k) {
    const K = Q.KAI_CUT[k];
    if (!K || (cutEl && cutEl.isConnected)) return;
    const mk = (tag, cls, txt) => { const e = document.createElement(tag); e.className = cls; if (txt) e.textContent = txt; return e; };
    const box = mk('div', 'kaicut'), art = mk('div', 'kcArt'), txt = mk('div', 'kcTxt');
    box.style.setProperty('--cc', CH_COL[Q.KAI]); box.style.setProperty('--d', Q.BOSS.cut + 's');
    art.append(Q.bodyEl(Q.KAI, K.pose, 512));
    txt.append(mk('small', '', Q.nameOf(Q.KAI) + '・新招'), mk('b', '', K.n), mk('p', 'say', `「${K.say}」`), mk('p', 'mean', K.mean));
    if (K.info) txt.append(mk('p', 'mean info', K.info));
    box.append(art, txt);
    document.getElementById('fxLayer').append(box); cutEl = box;
    if (Q.sfx) Q.sfx('line');
  }

  // 技能、必殺技的特效（光點、閃光、衝擊波、跳字）停留時間倍率；一般攻擊、跳躍等基本動作維持短促
  const FX_SLOW = 3, FX_ADD = 1, BASIC_FX = new Set(['hit', 'sphit', 'down', 'getup', 'block', 'swing', 'jump', 'land', 'ko', 'leave', 'miss', 'whiff', 'slide', 'dodge']);
  let lifeK = 1;   // 目前事件是技能／必殺（FX_SLOW）還是基本動作（1）
  const fxLife = (l) => lifeK > 1 ? l * lifeK + FX_ADD : l;   // 技能、必殺特效：拉長 3 倍再多 1 秒
  // 必殺命中動畫（遊戲同時全場靜止 CINE 秒）：整個畫面只剩必殺技的演出。
  // 角色有素材（data.js 的 Q.CINE）就全螢幕播影片／圖；沒有就用暫用版：左 1/3 出招立繪、右 1/3 被打的人、爆光與招式名
  let cineEl = null; const cineMedia = {};
  const cineAsset = (id) => {   // 素材先建好元素：影片提早下載，命中當下不會卡
    const A = Q.CINE && Q.CINE[id]; if (!A) return null;
    if (!cineMedia[id]) {
      const m = document.createElement(A.video ? 'video' : 'img');
      if (A.video) Object.assign(m, { muted: true, playsInline: true, preload: 'auto' });
      m.src = A.video || A.img; m.className = 'cmedia'; cineMedia[id] = m;
    }
    return cineMedia[id];
  };
  Q.artReady.then(() => Q.CHARS.forEach((C) => cineAsset(C.id)));
  function cine(n) {
    if (!n || (cineEl && cineEl.isConnected)) return;
    const C = Q.CHARS[n.c], A = Q.CINE && Q.CINE[C.id], box = document.createElement('div');
    box.className = 'cine'; box.style.setProperty('--cc', CH_COL[n.c]); box.style.setProperty('--d', ((A && A.t) || Q.CINE_T) + 's');
    const m = cineAsset(C.id);
    if (m) {
      box.classList.add('asset'); box.append(m);
      if (m.tagName === 'VIDEO') { m.currentTime = 0; m.play().catch(() => {}); }
    } else {
      const atk = Q.bodyEl(n.c, 'sp3', 512), vic = Q.bodyEl(n.v, 'hurt', 512), boom = document.createElement('i');
      atk.classList.add('catk'); vic.classList.add('cvic'); boom.className = 'cboom';
      box.append(atk, boom, vic);
    }
    const txt = document.createElement('div'); txt.className = 'ctxt';
    const bb = document.createElement('b'), sm = document.createElement('small');   // 名字可自訂：只用 textContent
    bb.textContent = C.spName; sm.textContent = '命中！'; txt.append(bb, sm);
    box.append(txt);
    document.getElementById('fxLayer').append(box); cineEl = box;   // 規則的靜止時間結束才收（render3d）
  }
  // ===== 造型特效：一次性的立體道具（大印章、黑板、拍立得、光柱、準星…），各自一支動畫函式 =====
  // anim(物件, 秒數, upd(物件, 進度 0→1, dt), 延遲秒數)；結束自動移除並釋放幾何與材質（貼圖是共用快取，不釋放）
  let anims = [];
  function anim(o, life, upd, delay = 0) {
    o.traverse((m) => { m.castShadow = false; m.renderOrder = 6; });
    o.visible = !delay; scene.add(o); anims.push({ o, l: life, l0: life, d: delay, upd }); if (!delay) upd(o, 0, 0);
  }
  const addMat = (color, o) => new T.MeshBasicMaterial({ color, side: T.DoubleSide, ...add, ...o });
  const fade = (o, a) => o.traverse((m) => { if (m.material) m.material.opacity = a; });
  const ease = (q) => 1 - (1 - q) ** 3;
  const pop = (q, a = 0.18) => (q < a ? ease(q / a) * 1.15 : q < a * 1.6 ? 1.15 - 0.15 * (q - a) / (a * 0.6) : 1);   // 彈出：0 → 1.15 → 1
  // 偷補一槍：準星從大鎖到小、轉半圈，鎖定後閃一下
  function reticle(p, col) {
    const g = new T.Group(), m = addMat(col);
    g.add(new T.Mesh(new T.RingGeometry(0.42, 0.5, 40), m), new T.Mesh(new T.RingGeometry(0.08, 0.13, 20), m));
    for (let i = 0; i < 4; i++) { const a = i * PI / 2, b = new T.Mesh(new T.PlaneGeometry(0.06, 0.32), m); b.position.set(Cs(a) * 0.68, S(a) * 0.68, 0); b.rotation.z = a + PI / 2; g.add(b); }
    g.position.copy(p);
    anim(g, 0.55, (o, q) => { const k = Math.min(1, q / 0.5); o.scale.setScalar(2.4 - 1.6 * ease(k)); o.rotation.z = (1 - ease(k)) * PI; m.opacity = q < 0.7 ? 1 : (1 - q) / 0.3; });
  }
  // 命盤法陣：圈上一根根紫色光柱往上長，再慢慢淡掉
  function pillars(g0, col, r, n) {
    for (let i = 0; i < n; i++) {
      const a = i / n * PI * 2, m = new T.Mesh(new T.PlaneGeometry(0.32, 3.2).translate(0, 1.6, 0), addMat(col, { map: auraTex }));
      m.position.set(g0.x + Cs(a) * r, g0.y, g0.z + S(a) * r * 0.5);
      anim(m, 1.4, (o, q) => { o.scale.set(1 - q * 0.5, ease(Math.min(1, q * 4)), 1); o.material.opacity = q < 0.5 ? 0.9 : 0.9 * (1 - q) / 0.5; }, i * 0.04);
    }
  }
  // 公司章：一顆大印章從天上砸下來（落地壓扁、地震），地上留下紅色「星鴻」印
  function bigStamp(g0) {
    const g = new T.Group(), red = new T.MeshStandardMaterial({ color: '#c62828', roughness: 0.5, transparent: true }), wood = new T.MeshStandardMaterial({ color: '#6d4c41', roughness: 0.7, transparent: true });
    mesh(new T.BoxGeometry(0.96, 0.24, 0.64), red, g, 0, 0.12); mesh(new T.CylinderGeometry(0.12, 0.17, 0.56, 16), wood, g, 0, 0.52); mesh(new T.SphereGeometry(0.2, 16, 12), wood, g, 0, 0.88);
    g.position.copy(g0);
    anim(g, 1, (o, q) => {
      const fall = Math.min(1, q / 0.22);
      o.position.y = g0.y + (1 - fall * fall) * 3 + (q > 0.6 ? (q - 0.6) * 3 : 0);
      o.scale.set(1, q > 0.22 && q < 0.32 ? 0.7 : 1, 1);
      if (q > 0.22 && !o.userData.hit) { o.userData.hit = 1; shake = Math.max(shake, 0.22); burst(g0, 14, partGeo, '#8d6e63', 7, 0.4, 14, 1.4); }
      fade(o, q < 0.7 ? 1 : (1 - q) / 0.3);
    });
    const ink = new T.Mesh(new T.PlaneGeometry(1.2, 1.2).rotateX(-PI / 2), new T.MeshBasicMaterial({ map: stampTex, transparent: true, depthWrite: false }));
    ink.position.set(g0.x, g0.y + 0.02, g0.z);
    anim(ink, 1.8, (o, q) => { o.scale.setScalar(q < 0.06 ? 1.3 - q * 5 : 1); o.material.opacity = q < 0.6 ? 1 : (1 - q) / 0.4; }, 0.22);
  }
  // 教學：前方「啪」一聲彈出一塊黑板，寫著上課規矩，最後粉筆灰散掉
  const boardTex = canvasTex(320, 200, (g) => {
    g.fillStyle = '#8d6e63'; g.fillRect(0, 0, 320, 200); g.fillStyle = '#2e5d3a'; g.fillRect(12, 12, 296, 176);
    g.fillStyle = '#ffffff'; g.font = '900 52px "Microsoft JhengHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('上課了！', 160, 72); g.font = '700 32px "Microsoft JhengHei", sans-serif'; g.fillStyle = '#fff59d'; g.fillText('不准放技能', 160, 140);
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 4; g.beginPath(); g.moveTo(60, 168); g.lineTo(260, 168); g.stroke();
  });
  function blackboard(p) {
    const m = new T.Mesh(new T.PlaneGeometry(1.6, 1), new T.MeshBasicMaterial({ map: boardTex, transparent: true, depthWrite: false, side: T.DoubleSide }));
    m.position.copy(p);
    anim(m, 1.4, (o, q) => {
      o.scale.setScalar(pop(q)); o.rotation.z = S(q * 40) * 0.06 * (1 - Math.min(1, q * 3));
      o.material.opacity = q < 0.75 ? 1 : (1 - q) / 0.25;
      if (q > 0.75 && !o.userData.dust) { o.userData.dust = 1; glow(o.position, 14, '#ffffff', 3, 0.6, 0.4, -1, puffTex, false, 0.3); }
    });
  }
  // 網紅 Pose：拍立得照片從閃光裡跳出來，轉一點角度往上飄
  const photoTex = canvasTex(200, 240, (g) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 200, 240); g.clearRect(16, 16, 168, 168);
    g.fillStyle = '#ec407a'; g.font = '900 34px "Microsoft JhengHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('♥ 讚 ♥', 100, 214);
  });
  function polaroid(p) {
    const m = new T.Mesh(new T.PlaneGeometry(1.3, 1.56), new T.MeshBasicMaterial({ map: photoTex, transparent: true, depthWrite: false, side: T.DoubleSide }));
    m.position.copy(p);
    anim(m, 1.5, (o, q) => { o.scale.setScalar(q < 0.12 ? 1.6 - q * 5 : 1); o.rotation.z = -0.18 * ease(Math.min(1, q * 3)); o.position.y = p.y + ease(q) * 0.9; o.material.opacity = q < 0.7 ? 1 : (1 - q) / 0.3; });
  }
  // 聽大於說擋下、反彈：紫色六角盾一閃
  function hexFlash(p, col) {
    const m = new T.Mesh(new T.RingGeometry(0.7, 1, 6), addMat(col)); m.position.copy(p);
    anim(m, 0.4, (o, q) => { o.scale.setScalar(0.5 + ease(q) * 1.2); o.rotation.z = q * 0.8; o.material.opacity = 1 - q; });
  }
  // 慢半拍爆炸：往上冒的火柱＋地上一圈焦黑
  function blast(p, g0) {
    glow(p, 14, '#ff7043', 1.6, 0.9, 0.8, -5, puffTex, false, 1.4); glow(p, 10, '#ffd54f', 2, 0.5, 0.5, -3);
    const m = new T.Mesh(new T.CircleGeometry(1, 32).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: '#3e2723', transparent: true, depthWrite: false }));
    m.position.set(g0.x, g0.y + 0.015, g0.z); m.scale.set(1.3, 1, 0.65);
    anim(m, 2.2, (o, q) => { o.material.opacity = 0.55 * (q < 0.1 ? q * 10 : (1 - q) / 0.9); });
  }
  // 浮起來的小圖示（愛心、音符）：非加亮，看得到原色
  const icons = (p, n, ch, col, speed, life, size) => glow(p, n, '#ffffff', speed, life, size, -1, txtTex(ch, col), false, 1);

  // 各技能出手的招牌特效（疊在共同的角色色閃光上）：at(前方距離, 高度) = 施放者前方某點、g = 腳下貼地
  // 有持續狀態的招（聽不到、午休、聽大於說）主要造型在角色身上一直跟著（auras、MAKE.listen）
  const SK_FX = {
    xin1: (at) => reticle(at(0), '#4fc3f7'),                                                                                       // 偷補一槍：先在自己身上亮準星（瞬移到對手背後再鎖一次）
    xin2: (at) => { flash(at(70), '#ffee58', 1.8, 0.14); burst(at(70), 12, paperGeo, '#ffee58', 7, 0.5, 8); },                  // 貼紙機吐紙
    niu1: (at) => { flash(at(0, -40), '#ffd54f', 2, 0.16); icons(at(0, -60), 6, '♪', '#ffd54f', 3, 0.7, 0.4); },                  // 聽不到：戴上耳罩（身上），音符被彈開
    niu2: (at) => { burst(at(0, -60), 14, dropGeo, '#4fc3f7', 5, 0.6, 14, 1.2); },                                                // 爆哭：先噴淚
    geng1: (at) => { glow(at(0), 16, '#ff80ab', 4, 0.7, 0.36, -2, starTex); icons(at(0, -40), 5, '♥', '#ff80ab', 3, 0.8, 0.35); },   // 佳麗團：粉色星光＋愛心（女神在身上繞）
    geng2: (at, g) => { pillars(g(0), '#b388ff', 2.2, 8); glow(g(0), 18, '#d1c4e9', 3, 0.9, 0.3, -2, starTex); },                  // 命盤法陣：八根紫光柱＋星點升起
    jing1: (at) => { glow(at(0, -40), 12, '#e1f5fe', 2, 1.0, 0.5, -1, puffTex, false, 0.4); },                                    // 午休：睡意煙霧（Zzz 在身上）
    jing2: (at, g) => bigStamp(g(110)),                                                                                            // 公司章：大印章砸下來
    ami1: (at) => { flash(at(0, -60), '#4fc3f7', 1.8, 0.16); burst(at(0, -60), 12, partGeo, '#4fc3f7', 6, 0.4, 4); },               // AI 拖鞋：電腦視窗跳出來
    ami2: (at) => { glow(at(120), 20, '#bdbdbd', 3, 1.1, 0.8, -1, puffTex, false, 0.5); },                                         // 吐菸：前方一團灰煙
    xian1: (at) => { flash(at(50), '#ff80ab', 1.8, 0.14); icons(at(50), 8, '♥', '#ff4f8b', 4, 0.6, 0.32); },                       // 媚眼：拋出一把愛心
    xian2: (at, g) => { flash(g(240), '#ffab40', 1.2, 0.16); },                                                                     // 慢半拍：前方地上預警（圈在場地區域）
    wen1: (at) => blackboard(at(150, -30)),                                                                                        // 教學：黑板彈出來
    wen2: (at, g) => { shock(g(0), '#ffb74d', 3.6, 0.6, true); for (const c of ['#ef5350', '#ffee58', '#66bb6a', '#42a5f5']) burst(at(0, -80), 5, paperGeo, c, 8, 1, 6); },   // 發起活動：大地圈＋彩帶
    qi1: (at) => { flash(at(0), '#ffffff', 1.6, 0.1); },                                                                           // 網紅 Pose：補光（拍立得在 pose 事件）
    kai1: (at) => { glow(at(0, -80), 16, '#ce93d8', 4, 0.6, 0.36, -1, starTex); icons(at(0, -100), 4, '?', '#ce93d8', 3, 0.8, 0.4); },   // 給你選擇：紫光＋問號
    kai2: (at) => { hexFlash(at(0), '#ce93d8'); },                                                                                  // 聽大於說：張開六角盾（持續的聲波罩在 MAKE.listen）
    boss1: (at, g) => { shock(g(0), '#ce93d8', 2.8, 0.5, true); glow(g(0), 14, '#d7ccc8', 3, 0.6, 0.5, -1, puffTex, false, 0.2); },   // 從容不迫：蓄力地震
    boss2: (at, g) => { flash(g(240), '#ce93d8', 1.2, 0.16); },                                                                     // 話中有話：前方預警圈
  };
  Q.fx = (e) => {
    if (!scene) return;
    if (KEV.has(e.k)) { const mine = kartMe.includes(e.n); Q.kartFx(e, mine); if (mine && Q.sfx) Q.sfx(e.k, e); return; }   // 卡丁車：只播自己車的音效（6 台一起響太吵）
    lifeK = BASIC_FX.has(e.k) ? 1 : FX_SLOW;
    const p = new T.Vector3(X(e.x), Y(e.y), Z(e.z) + 0.4), z0 = p.z - 0.4;
    if (e.k === 'hit') {
      const kb = e.n | 0, big = kb > 900, r = nearestRig(p);
      if (r) r.flash = 0.09;
      flash(p, '#fff6c8', big ? 2.4 : 1.6);
      shock(p, big ? '#ffd54f' : '#ffffff', big ? 2.2 : 1.3, 0.25);
      glow(p, 10 + Math.min(14, kb / 60), '#ffcc40', 6, 0.35, 0.3, 4);
      burst(p, 4, partGeo, '#ffffff', 9, 0.3);
      shake = Math.max(shake, Math.min(0.3, kb / 3000)); if (big) punch = 0.6;
    }
    if (e.k === 'block') { flash(p, '#90caf9', 1.2, 0.1); shock(p, '#64b5f6', 1.1, 0.2); glow(p, 6, '#90caf9', 4, 0.25, 0.22); }
    if (e.k === 'swing') { const r = nearestRig(p); if (r) ghost(r); }
    if (e.k === 'jump') glow(new T.Vector3(p.x, p.y + 0.05, z0 + 0.3), 5, '#d7ccc8', 1.2, 0.35, 0.4, -1, puffTex, false, 0.3);
    if (e.k === 'land') { glow(new T.Vector3(p.x, p.y + 0.08, z0 + 0.3), 8, '#d7ccc8', 2.2, 0.4, 0.45, -1, puffTex, false, 0.15); shock(new T.Vector3(p.x, p.y + 0.03, z0 + 0.2), '#ffffff', 0.9, 0.25, true); }
    if (e.k === 'sk') {
      const C = e.n && Q.CHARS[e.n.c] ? e.n.c : -1;
      if (C >= 0) {   // 技能：角色色閃光＋直立與貼地兩層衝擊波＋星光與碎片（招名由規則帶過來：魔王凱哥的招式表名字不同）
        const col = CH_COL[C];
        popText(e.n.s, e.x, e.y - 140, 'skn', e.z);
        flash(p, col, 2, 0.16); glow(p, 10, col, 3.5, 0.4, 0.3, -2);   // 共同部分只留角色色閃一下；主要造型交給各招 SK_FX（不再每招都一樣的光圈）
        const F = e.n.f || 1, own = SK_FX[e.n.b ? 'boss' + e.n.k : Q.CHARS[C].id + e.n.k];
        if (own) own((dx, dy = 0) => new T.Vector3(X(e.x + F * dx), Y(e.y + dy), z0 + 0.4), (dx) => new T.Vector3(X(e.x + F * dx), Y(Q.GY) + 0.05, z0 + 0.2));
      }
    }
    const spC = Q.CHARS[e.n] ? e.n : -1;   // sp／spgo／sp3：n = 施放者的角色（不要用必殺種類反查，會查到別人）
    if (e.k === 'sp' && spC >= 0) cutIn(spC);
    if (e.k === 'kaicut') kaiCutIn(e.n);
    if (e.k === 'spcine') cine(e.n);
    if (e.k === 'cbend') comboEnd(e.n);
    if (e.k === 'spmiss') popText('miss', e.x, e.y, 'miss', e.z);
    if (e.k === 'spgo') {     // 過場結束、時間恢復：角色身上爆開
      const c = spC;
      if (c >= 0) {
        const col = CH_COL[c];
        flash(p, col, 3.2, 0.24); flash(p, '#ffffff', 2, 0.16); shock(p, col, 3.4, 0.45); shock(p, '#ffffff', 2, 0.3);
        shock(new T.Vector3(p.x, p.y - 0.75, z0 + 0.2), col, 3.2, 0.5, true);
        glow(p, 30, col, 9, 0.6, 0.42, 2); glow(p, 12, '#ffffff', 6, 0.5, 0.4, 0, starTex);
        screenFlash(col); shake = Math.max(shake, 0.25); punch = 0.6;
      }
    }
    if (e.k === 'sp3') {     // 進入第 4 格收招：亮光＋雙層衝擊波＋光點，鏡頭頓一下
      const c = spC;
      if (c >= 0) {
        flash(p, '#ffffff', 3.6, 0.25); flash(p, CH_COL[c], 2.8, 0.3); shock(p, CH_COL[c], 4, 0.5); shock(p, '#ffffff', 2.6, 0.35);
        glow(p, 36, CH_COL[c], 8, 0.6, 0.42, 2); glow(p, 16, '#ffe082', 4, 0.6, 0.3, -2); glow(p, 14, '#ffffff', 7, 0.5, 0.4, 0, starTex);
        burst(p, 16, partGeo, '#ffe082', 10, 0.5); screenFlash(CH_COL[c]);
        punch = Math.max(punch, 0.8); shake = Math.max(shake, 0.18);
      }
    }
    if (e.k === 'sphit') {   // 被必殺打中：攻擊者顏色的大爆光＋雙層衝擊波＋星星碎片，身體閃白
      const col = CH_COL[e.n] || '#ffd54f', r = nearestRig(p);
      if (r) r.flash = 0.22;
      flash(p, '#ffffff', 2.6, 0.16); flash(p, col, 2.2, 0.24);
      shock(p, col, 2.6, 0.35); shock(p, '#ffffff', 1.6, 0.25);
      glow(p, 26, col, 8, 0.55, 0.38, 3); burst(p, 12, partGeo, '#ffe082', 11, 0.5);
      popText('重擊！', e.x, e.y - 60, 'stamp', e.z);
      shake = Math.max(shake, 0.35); punch = Math.max(punch, 0.8);
    }
    if (e.k === 'down') { glow(new T.Vector3(p.x, p.y + 0.1, z0 + 0.3), 12, '#d7ccc8', 2.6, 0.5, 0.5, -1, puffTex, false, 0.15); shock(new T.Vector3(p.x, p.y + 0.03, z0 + 0.2), '#ffffff', 1.4, 0.3, true); shake = Math.max(shake, 0.18); }
    if (e.k === 'armor') { flash(p, '#ffffff', 1.2, 0.1); shock(p, '#ffd54f', 1.2, 0.2); }   // 霸體：被打中但不中斷
    if (e.k === 'num') { popText(String(e.n), e.x, e.y, 'num n' + e.n, e.z); flash(p, '#b388ff', 1.2 + e.n * 0.2, 0.2); shock(p, '#b388ff', 1 + e.n * 0.2, 0.35); glow(p, 6 + e.n * 2, '#e1bee7', 5, 0.5, 0.3, 0, starTex); }
    if (e.k === 'paper') { flash(p, '#ff8a80', 2.6, 0.2); shock(p, '#ff5252', 2.4, 0.35); burst(p, 30, paperGeo, paperMat, 10, 1.1, 6); shock(p, '#ffffff', 1.6, 0.25); glow(p, 20, '#ff8a80', 7, 0.5, 0.36, 3); glow(p, 10, '#ffffff', 6, 0.4, 0.34, 0, starTex); screenFlash('#ff5252'); popText('退件', e.x, e.y - 60, 'stamp', e.z); shake = Math.max(shake, 0.2); }
    if (e.k === 'booze') { flash(p, '#ffd54f', 2.6, 0.2); shock(p, '#ffb300', 2.6, 0.4); burst(p, 36, dropGeo, '#ffb300', 9, 0.6, 14, 1.8); glow(p, 22, '#ffb300', 6, 0.45, 0.42, 6); glow(p, 14, '#fff8e1', 4, 0.6, 0.3, -3, puffTex); screenFlash('#ffb300'); shake = Math.max(shake, 0.15); }
    if (e.k === 'pei') { burst(p, 18, ashGeo, '#ffffff', 6, 0.5, 2); flash(p, '#b388ff', 2, 0.2); shock(new T.Vector3(p.x, p.y - 0.75, z0 + 0.2), '#b388ff', 2.2, 0.45, true); glow(p, 16, '#d1c4e9', 4, 0.6, 0.4, -1, puffTex, false, 0.6); }
    if (e.k === 'laugh') { popText('哈哈哈', e.x, e.y - 120, 'laugh', e.z); flash(p, '#ff80ab', 2.8, 0.22); glow(p, 28, '#ff8ab7', 7, 0.5, 0.36, 3); glow(p, 12, '#ffffff', 5, 0.5, 0.34, 0, starTex); shock(p, '#ff80ab', 2.6, 0.4); shock(p, '#ffffff', 1.6, 0.3); screenFlash('#ff80ab'); shake = Math.max(shake, 0.15); }
    if (e.k === 'ash') { const q = p.clone(); for (let i = 0; i < 4; i++) { q.x = p.x + (i - 1.5) * 0.4; burst(q, 12, ashGeo, '#9e9e9e', 3, 1.0, 9, 0.6); glow(q, 6, '#ffab40', 3, 0.7, 0.24, 6); } flash(p, '#ffca28', 2.6, 0.22); shock(p, '#ffca28', 2.8, 0.4); glow(p, 18, '#ffe082', 4, 0.8, 0.5, -1, puffTex, false, 0.4); screenFlash('#ffca28'); shake = Math.max(shake, 0.18); }
    if (e.k === 'ko') {
      const r = mesh(new T.TorusGeometry(1, 0.12, 8, 48), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true }), scene, p.x, p.y, z0);
      r.userData = { l: 0.7, l0: 0.7, s: 5.9, own: true }; rings.push(r); shake = 0.5; punch = 1; flash(p, '#ffffff', 3.5, 0.25); glow(p, 30, '#ffd54f', 9, 0.6, 0.4, 2);
      popText('KO!', e.x, e.y, '', e.z);
    }
    if (e.k === 'leave') popText(`P${e.n + 1} 離線`, 800, 400);
    if (e.k === 'zzz') popText('Zzz', e.x, e.y, 'skn', e.z);
    if (e.k === 'gbreak') { flash(p, '#ff8a80', 2, 0.15); shock(p, '#ff5252', 1.8, 0.3); popText('破防！', e.x, e.y - 40, 'stamp', e.z); shake = Math.max(shake, 0.12); }
    if (e.k === 'miss') popText('MISS', e.x, e.y, 'miss', e.z);
    if (e.k === 'slide') { glow(new T.Vector3(p.x, p.y + 0.08, z0 + 0.3), 8, '#d7ccc8', 2.4, 0.35, 0.45, -1, puffTex, false, 0.15); const r = nearestRig(new T.Vector3(p.x, p.y + 0.8, z0 + 0.4)); if (r) ghost(r); }
    if (e.k === 'dodge') popText('閃！', e.x, e.y, 'skn', e.z);
    if (e.k === 'whiff') popText('沒人？', e.x, e.y, 'miss', e.z);
    if (e.k === 'blink') { reticle(p, '#4fc3f7'); flash(p, '#4fc3f7', 1.8, 0.16); glow(p, 22, '#b3e5fc', 5, 0.4, 0.34); glow(p, 8, '#ffffff', 4, 0.35, 0.3, 0, starTex); shock(p, '#4fc3f7', 1.8, 0.3); burst(p, 8, partGeo, '#81d4fa', 7, 0.4); }
    if (e.k === 'slipper') { flash(p, '#ffffff', 2.4, 0.14); flash(p, '#9ccc65', 1.8, 0.2); shock(p, '#9ccc65', 2, 0.3); burst(p, 16, partGeo, '#8d6e63', 9, 0.5); glow(p, 8, '#ffffff', 5, 0.35, 0.3, 0, starTex); popText('啪！', e.x, e.y, 'stamp', e.z); shake = Math.max(shake, 0.18); }
    if (e.k === 'tears') { flash(p, '#4fc3f7', 2.2, 0.18); shock(p, '#81d4fa', 2.2, 0.35); shock(new T.Vector3(p.x, p.y - 0.6, z0 + 0.2), '#4fc3f7', 2.4, 0.45, true); burst(p, 44, dropGeo, '#4fc3f7', 10, 0.7, 14, 1.8); glow(p, 12, '#e1f5fe', 5, 0.4, 0.3, 4); shake = Math.max(shake, 0.15); }
    if (e.k === 'boom') { blast(p, new T.Vector3(p.x, Y(Q.GY), z0 + 0.2)); flash(p, '#ffab40', 2.6, 0.2); shock(p, '#ff7043', 2.4, 0.35); glow(p, 22, '#ff7043', 6, 0.5, 0.36, 3); glow(p, 10, '#ffffff', 6, 0.4, 0.36, 0, starTex); burst(p, 14, partGeo, '#ffab40', 10, 0.5); shock(p, '#ffffff', 1.6, 0.25); popText('碰！', e.x, e.y - 40, 'stamp', e.z); shake = Math.max(shake, 0.22); }
    if (e.k === 'pose') { polaroid(new T.Vector3(p.x, p.y + 0.6, z0 + 0.6)); flash(p, '#ffffff', 3.2, 0.2); shock(p, '#ff80ab', 2.2, 0.35); glow(p, 14, '#ffffff', 5, 0.4, 0.34, 0, starTex); screenFlash('#ffffff'); popText('定格！', e.x, e.y - 100, 'stamp', e.z); }   // 網紅Pose：相機閃光
    if (e.k === 'belle') { flash(p, '#ff80ab', 2.6, 0.2); shock(p, '#ff80ab', 2.8, 0.45); glow(p, 14, '#ffffff', 5, 0.4, 0.34, 0, starTex); popText('沛董佳麗團！', e.x, e.y - 100, 'stamp', e.z); popText('+20%', e.x, e.y - 20, 'skn', e.z); }   // 女神降臨：回血＋周圍減速
    if (e.k === 'peiname') popText('沛董', e.x, e.y, 'laugh', e.z);
    if (e.k === 'strip') { const C = ['#f48fb1', '#64b5f6', '#ce93d8', '#ffe082', '#ef5350', '#ffffff']; for (const c of C) burst(p, 5, paperGeo, c, 10, 1.1, 6); flash(p, '#ff8a65', 2.6, 0.2); shock(p, '#ff8a65', 2.6, 0.4); glow(p, 12, '#ffffff', 6, 0.4, 0.34, 0, starTex); screenFlash('#ff8a65'); popText('脫掉！', e.x, e.y - 60, 'stamp', e.z); shake = Math.max(shake, 0.2); }
    // ===== 最終魔王、寶物 =====
    if (e.k === 'line') bossLine(Q.STORY[e.n]);
    if (e.k === 'sofa') { popText('從容不迫', e.x, e.y - 80, 'stamp', e.z); glow(p, 12, '#ce93d8', 4, 0.5, 0.36, 0, puffTex, false); }
    if (e.k === 'wave') { shock(new T.Vector3(p.x, Y(Q.GY) + 0.05, z0 + 0.2), '#ce93d8', Q.BOSS.sofa.r / 100, 0.45, true); flash(p, '#e1bee7', 1.6, 0.12); }
    if (e.k === 'awe') { popText('自我感動', e.x, e.y - 60, 'stamp', e.z); glow(p, 24, '#ffd54f', 6, 0.6, 0.34, 0, starTex); }
    if (e.k === 'moved') popText('打了沒用…', e.x, e.y, 'miss', e.z);
    if (e.k === 'nope') popText('沒用', e.x, e.y, 'miss', e.z);
    if (e.k === 'immune') popText('免疫', e.x, e.y, 'miss', e.z);
    if (e.k === 'coin') { flash(p, '#ffd54f', 2, 0.16); glow(p, 14, '#ffe082', 5, 0.4, 0.3, 0, starTex); popText('清醒了！', e.x, e.y - 120, 'skn', e.z); }
    if (e.k === 'gate') { popText('給你選擇', e.x, e.y, 'stamp', e.z); flash(p, '#ce93d8', 2.4, 0.2); glow(p, 18, '#e1bee7', 5, 0.6, 0.36, 0, starTex); }
    if (e.k === 'kgate') { popText(e.n === 'bad' ? '扣血圈' : '沒事圈', e.x, e.y, e.n === 'bad' ? 'stamp' : 'skn', e.z); if (e.n === 'bad') { flash(p, '#e53935', 2.4, 0.2); shake = Math.max(shake, 0.2); } }
    if (e.k === 'gpay') { popText('-' + e.n, e.x, e.y, 'stamp', e.z); flash(p, '#e53935', 1.6, 0.14); }
    if (e.k === 'solved') { popText('破解！', e.x, e.y, 'stamp', e.z); screenFlash('#ffd54f'); burst(p, 20, partGeo, '#ffd54f', 10, 0.6); glow(p, 14, '#ffffff', 6, 0.5, 0.36, 0, starTex); }
    if (e.k === 'reflect') { hexFlash(p, '#ce93d8'); flash(p, '#ce93d8', 1.8, 0.14); popText('反彈', e.x, e.y - 40, 'miss', e.z); }
    if (e.k === 'broke') { flash(p, '#ffffff', 4, 0.25); shock(p, '#ce93d8', 3.2, 0.45); burst(p, 24, partGeo, '#e1bee7', 10, 0.6); screenFlash('#ce93d8'); popText('破陣！', e.x, e.y, 'stamp', e.z); shake = Math.max(shake, 0.25); }
    if (e.k === 'bossland') { shake = Math.max(shake, 0.5); punch = 0.6; flash(p, '#ffd23c', 3, 0.2); shock(new T.Vector3(p.x, p.y + 0.03, z0 + 0.2), '#ffd23c', 3.2, 0.5, true); glow(new T.Vector3(p.x, p.y + 0.08, z0 + 0.3), 18, '#d7ccc8', 4, 0.6, 0.6, -1, puffTex, false, 0.15); }   // 凱哥落地
    if (e.k === 'clone') { glow(p, 20, '#4a148c', 5, 0.6, 0.5, 0, puffTex, false); flash(p, '#6a1b9a', 2.4, 0.2); }
    if (e.k === 'revive') { flash(p, '#fff59d', 3, 0.25); glow(p, 20, '#ffe082', 6, 0.6, 0.36, -2, starTex); popText('復活！', e.x, e.y - 60, 'stamp', e.z); }
    if (e.k === 'feather') { popText('羽毛發動', e.x, e.y, 'skn', e.z); flash(p, '#ffffff', 2, 0.18); glow(p, 14, '#ffffff', 3, 0.8, 0.3, -2, starTex); }
    if (e.k === 'potion') { flash(p, '#ef5350', 2, 0.16); popText('喝下藥水 +40%', e.x, e.y, 'skn', e.z); }
    if (e.k === 'shieldOff') { popText('護盾破了', e.x, e.y, 'miss', e.z); flash(p, '#90caf9', 1.6, 0.14); burst(p, 14, partGeo, '#bbdefb', 9, 0.5); }
    if (e.k === 'stampSwing') { burst(p, 12, partGeo, '#e53935', 6, 0.35); flash(p, '#ff5252', 1.6, 0.14); shock(p, '#ff5252', 1.4, 0.25); }
    lifeK = 1;
    Q.sfx && Q.sfx(e.k, e);
  };
  let lineEl = null;
  function bossLine(s) {   // 魔王台詞：畫面上三分線的橫幅（背景圖不印字）
    if (!s) return;
    if (lineEl) lineEl.remove();
    lineEl = document.createElement('div'); lineEl.className = 'bossLine'; lineEl.textContent = s;
    const el = lineEl; document.getElementById('fxLayer').append(el); setTimeout(() => { el.remove(); if (lineEl === el) lineEl = null; }, 3200);
  }
  function popText(s, x, y, cls, z) {
    const el = document.createElement('div'); el.className = 'pop' + (cls ? ' ' + cls : ''); el.textContent = s;
    const v = new T.Vector3(X(Math.max(80, Math.min(1520, x))), Y(Math.max(-200, Math.min(900, y))), Z(z)).project(camera);
    el.style.left = ((v.x + 1) / 2 * 100) + '%'; el.style.top = ((1 - v.y) / 2 * 100) + '%';
    const ms = fxLife(1) * 1000; el.style.animationDuration = ms + 'ms';
    document.getElementById('fxLayer').append(el); setTimeout(() => el.remove(), ms);
  }

  // ===== 連擊數：跟著規則狀態畫（被打的人身上的 cb／cbBy），線上客戶端看到的一樣 =====
  // 放在打的人那一側的上三分線；段數越多評語越高；斷掉時（cbend）停 1.6 秒顯示總段數與總傷害
  const CB_TIER = [[12, '神乎其技！'], [9, '超猛！'], [6, '漂亮！'], [4, '不錯！']];
  const cbTier = (n) => (CB_TIER.find(([k]) => n >= k) || [0, ''])[1];
  const comboEls = new Map();
  let lastSt = null;
  function comboEl(slot, st) {
    let el = comboEls.get(slot);
    if (!el || !el.isConnected) {
      const i = st.fighters.findIndex((f) => f.slot === slot), f = st.fighters[i];
      el = document.createElement('div');
      el.className = 'combo' + ((st.fighters.length <= 2 ? i % 2 === 1 : f && f.x > 800) ? ' R' : '');   // 雙人：跟血條同側；多人：看站哪半邊
      el.style.setProperty('--pc', Q.PCOLORS[slot]);
      el.innerHTML = '<b></b><span>連擊</span><em></em><small></small>';
      document.getElementById('fxLayer').append(el); comboEls.set(slot, el);
    }
    clearTimeout(el._t); return el;
  }
  function comboSet(el, n, d) {
    const [b, , em, sm] = el.children;
    if (b.textContent !== String(n)) { b.textContent = n; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
    em.textContent = cbTier(n); sm.textContent = d ? `總傷害 ${d}` : '';
    el.classList.toggle('end', !!d);
  }
  function combos(st) {
    const live = new Map();
    for (const t of st.fighters) if (t.cb >= 2) live.set(t.cbBy, Math.max(live.get(t.cbBy) || 0, t.cb));
    for (const [slot, el] of comboEls) if (!live.has(slot) && !el.classList.contains('end')) { el.remove(); comboEls.delete(slot); }
    for (const [slot, n] of live) comboSet(comboEl(slot, st), n);
  }
  function comboEnd(n) {
    if (!lastSt || !n) return;
    const el = comboEl(n.o, lastSt); comboSet(el, n.n, n.d);
    el._t = setTimeout(() => { el.remove(); if (comboEls.get(n.o) === el) comboEls.delete(n.o); }, 1600);
  }
  // 必殺施放中：整個畫面壓暗、四周暈出角色色、集中線對準出招的人（舞台暗下來，只突顯必殺）
  let spfxEl = null;
  function spfx(st) {
    const f = !(st.frz > 0) && st.fighters.find((x) => x.sp > 0 && !x.out);
    if (!f) { if (spfxEl) { spfxEl.remove(); spfxEl = null; } return; }
    if (!spfxEl || !spfxEl.isConnected) { spfxEl = document.createElement('div'); spfxEl.className = 'spfx'; document.getElementById('fxLayer').prepend(spfxEl); }
    const v = new T.Vector3(X(f.x), Y(f.y - 100), Z(f.z)).project(camera);
    spfxEl.style.setProperty('--cc', CH_COL[f.c]);
    spfxEl.style.setProperty('--x', ((v.x + 1) * 50).toFixed(1) + '%'); spfxEl.style.setProperty('--y', ((1 - v.y) * 50).toFixed(1) + '%');
  }
  function screenFlash(color) {   // 全螢幕閃光：必殺出招、收招、招式爆發的瞬間
    if (CALM) return;
    const el = document.createElement('div'); el.className = 'sflash'; el.style.setProperty('--cc', color);
    document.getElementById('fxLayer').append(el); setTimeout(() => el.remove(), 400);
  }

  // ===== 初始化 =====
  Q.init3D = (canvas) => {
    cv = canvas;
    renderer = new T.WebGLRenderer({ canvas, antialias: !LITE, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, LITE ? 1.25 : 1.75));
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = LITE ? T.PCFShadowMap : T.PCFSoftShadowMap;
    scene = new T.Scene();
    scene.fog = new T.Fog('#e4ecfa', 35, 90);
    camera = new T.PerspectiveCamera(38, 16 / 9, 0.1, 200);
    env();
    const fit = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, LITE ? 1.25 : 1.75)); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
    addEventListener('resize', fit); fit();
  };

  // ===== 角色同步 =====
  const rigs = new Map(); Q._rigs = rigs; Q._cam = () => camera; // 測試用
  // 角色模型快取：每個「位置＋角色」只建一次，用不到就藏起來（最多 7 + 4×7 組），
  // 不再「移除 → 重建」，切換選單／對戰不會一直吃掉顯示記憶體
  let artOK = false; Q.artReady.then(() => { artOK = true; });   // 選單用圖到齊才建選單角色
  function rigFor(key, c) {
    if (!artOK || !(sprTex[c] || hasPoses(c))) return null;   // 有動作組就不需要單張全身照（琪琪只有動作組）
    if (!key.startsWith('menu') && !Q.battleReady) return null;   // 對戰角色要整組動作圖到齊才建（建好就快取、不會再補圖）；加入別人房間時角色晚一點出現
    const id = key + ':' + c;
    let r = rigs.get(id);
    if (!r) { r = buildChar(c); rigs.set(id, r); scene.add(r.root); }
    r.used = true; return r;
  }
  const sweep = () => { for (const r of rigs.values()) { if (!r.used) r.root.visible = false; r.used = false; } };
  const tmpV = new T.Vector3();   // 每格重複使用，不在迴圈裡 new
  function moveCam(px, py, dist, dt) {   // 選單用：鏡頭緩緩移動
    camPos.lerp(tmpV.set(px, py + 1.9, dist - punch), Math.min(1, dt * 3)); punch = Math.max(0, punch - dt * 4);
    camLook.lerp(tmpV.set(px, py, 0), Math.min(1, dt * 3));
    camera.position.copy(camPos);
    if (CALM) shake = punch = 0;
    if (shake > 0 && dt > 0) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; shake = Math.max(0, shake - dt * 1.5); }
    camera.lookAt(camLook);
    fitBg();
  }
  function tickFx(dt) {
    parts = parts.filter((m) => {
      const u = m.userData; u.l -= dt; if (u.l <= 0) { scene.remove(m); if (u.own) m.material.dispose(); return false; }
      const q = u.l / (u.l0 || 0.45);
      if (u.spr) {                                   // 光點：越來越小；閃光：先放大再消失
        u.v.y -= u.g * dt; u.v.multiplyScalar(1 - dt * 3); m.position.addScaledVector(u.v, dt);
        m.scale.setScalar(u.grow ? u.s * (0.4 + 0.6 * Math.sin(q * PI)) : u.s * Math.min(1, q * 1.6));
        if (u.grow) m.material.rotation = q * 0.6;
        return true;
      }
      u.v.y -= (u.g || 16) * dt; m.position.addScaledVector(u.v, dt); m.rotation.x += dt * 10; m.rotation.y += dt * 6; m.scale.setScalar(Math.min(1, q * 1.5)); return true;
    });
    rings = rings.filter((m) => {
      const u = m.userData; u.l -= dt; if (u.l <= 0) { scene.remove(m); if (u.own) m.geometry.dispose(); if (u.own || u.mat) m.material.dispose(); return false; }
      const q = 1 - u.l / u.l0; m.scale.setScalar(0.15 + (u.s - 0.15) * (1 - (1 - q) ** 3)); m.material.opacity = 1 - q; return true;
    });
    ghosts = ghosts.filter((g) => {
      const u = g.userData; u.l -= dt; if (u.l <= 0) { scene.remove(g); u.m.dispose(); return false; }
      u.m.opacity = 0.55 * u.l / 0.28; return true;
    });
    anims = anims.filter((a) => {
      if (a.d > 0) { a.d -= dt; if (a.d > 0) return true; a.o.visible = true; }
      a.l -= dt;
      if (a.l <= 0) { scene.remove(a.o); a.o.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); return false; }
      a.upd(a.o, 1 - a.l / a.l0, dt); return true;
    });
  }

  // 離開對戰／新的一局開始：清掉還在飄的特效、跳字與鏡頭震動
  Q.clearFx = () => {
    if (cineEl) { cineEl.remove(); cineEl = null; }
    comboEls.clear(); spfxEl = null;
    for (const a of [parts, rings, ghosts]) for (const m of a) m.userData.l = 0;
    for (const a of anims) { a.l = 0; a.d = 0; }
    tickFx(0); shake = punch = 0;
    document.getElementById('fxLayer').replaceChildren();
  };

  // 對戰鏡頭固定不動（只有角色在動）：依畫面比例算一次，讓整個場地剛好落在背景圖的地面上——
  // 最裡面那條線在地平線下一點（畫面高 70%）、最外面在畫面底（96%），左右整個場地都看得到
  const FOV = 38, BACK = 0.70, FRONT = 0.96;
  let camAspect = 0; const bPos = new T.Vector3(), bLook = new T.Vector3();
  const camSolve = () => {
    const A = innerWidth / innerHeight; if (A === camAspect) return; camAspect = A;
    const t = Math.tan(FOV / 2 * PI / 180), F = Q.FLOOR, half = (F.x1 - F.x0) / 200 + 0.3, depth = (F.z1 - F.z0) / 100;
    let best = null;
    for (let deg = 2; deg < 60; deg += 0.25) {       // 往下看的角度：找角色最大、場地又放得下的那一個
      const a = deg * PI / 180, af = a + Math.atan(t * (2 * FRONT - 1)), ab = a + Math.atan(t * (2 * BACK - 1));
      if (ab <= 0) continue;
      const h = depth / (1 / Math.tan(ab) - 1 / Math.tan(af)), df = h / Math.tan(af), d = df * Math.cos(a) + h * Math.sin(a);
      if (half / (d * t * A) <= 0.97 && (!best || d < best.d)) best = { a, h, df, d };
    }
    if (!best) return;
    bPos.set(0, best.h, Z(F.z0) + best.df);
    bLook.set(0, best.h - Math.sin(best.a), bPos.z - Math.cos(best.a));
  };
  function fixedCam(dt) {
    camSolve();
    camera.position.copy(bPos); camera.lookAt(bLook); fitBg();
    // 震動、重擊頓一下：整個畫面（背景＋角色）一起動，背景與場地不會錯開
    if (CALM) shake = punch = 0;
    let tf = '';
    if (dt > 0 && (shake > 0 || punch > 0)) {
      tf = `translate(${((Math.random() - 0.5) * shake * 40).toFixed(1)}px,${((Math.random() - 0.5) * shake * 40).toFixed(1)}px) scale(${(1 + punch * 0.03).toFixed(3)})`;
      shake = Math.max(0, shake - dt * 1.5); punch = Math.max(0, punch - dt * 4);
    }
    if (cv.style.transform !== tf) cv.style.transform = tf;
  }
  // 跑步揚塵、高速殘影、必殺技氣場
  function trails(r, f, x3, y3, dt) {
    const fast = Math.abs(f.vx) > 520 || (f.atk > 0 && r.slide) || (f.sp > 0 && Math.abs(f.vx) > 300);
    r.gT = (r.gT || 0) - dt;
    if (fast && r.gT <= 0) { ghost(r); r.gT = 0.05; }
    if (f.ground && Math.abs(f.vx) > 300 && Math.random() < dt * 14) glow(new T.Vector3(x3 - Math.sign(f.vx) * 0.25, y3 + 0.08, r.root.position.z + 0.3), 1, '#d7ccc8', 1, 0.35, 0.35, -1, puffTex, false, 0.3);
    const au = r.aura, on = f.sp > 0;
    if (!au) return;
    au.visible = on;
    if (on) {
      const el = Q.SP[Q.CHARS[r.c].sp].t - f.sp, k = Math.min(1, el * 6) * Math.min(1, f.sp * 6);
      const big = el >= Q.SP[Q.CHARS[r.c].sp].t - Q.SP[Q.CHARS[r.c].sp].ph[3] ? 1.5 : 1;   // 第 4 格：光柱變粗變亮
      au.scale.set(k * big * (1 + S(el * 30) * 0.06), k * big, k * big); au.material.opacity = Math.min(1, 0.7 * k * big);
      if (Math.random() < dt * 40) glow(new T.Vector3(x3 + (Math.random() - 0.5) * 0.9, y3 + Math.random() * 0.4, r.root.position.z + 0.3), 1, CH_COL[r.c], 1.2, 0.6, 0.22, -4);
    }
  }

  // 選單背景：七個人站在擂台上，輪流蹦跳
  // 選單角色排在左側選單右邊的空位：每格量選單右緣，換算成角色那排深度上的 3D x；空位太窄就整排縮小
  const rayV = new T.Vector3(), MENU_Z = 0.93;
  const screenX = (px) => {
    rayV.set(px / innerWidth * 2 - 1, -0.35, 0.5).unproject(camera).sub(camera.position);
    return camera.position.x + rayV.x * (MENU_Z - camera.position.z) / rayV.z;
  };
  Q.renderMenu = (t, dt) => {
    if (!renderer) return;
    if (cv.style.transform) cv.style.transform = '';   // 對戰中途離開時可能還在震
    const wide = innerWidth / innerHeight > 1.2;
    moveCam(wide ? 1.3 + S(t * 0.2) * 0.2 : 3, 1.1, wide ? 8.6 : 11, dt);
    camera.updateMatrixWorld();
    const box = document.querySelector('.screen:not([hidden]) :is(.titleCol, .panel, .selPage)');   // 首頁的左側選單、其他畫面的面板或選角畫面（佔滿寬，角色排排站就不出場）
    const left = box ? box.getBoundingClientRect().right + 24 : innerWidth * 0.382, room = innerWidth - 24 - left;
    const L = Q.CAST, n = L.length, x0 = screenX(left), w = (screenX(innerWidth - 24) - x0) / n, k = Math.min(1.25, 1.25 * w / 0.6);   // 隱藏角色不站出來
    document.body.classList.remove('bossDark', 'bossRage');
    for (let i = 0; i < n && room >= innerWidth * 0.3; i++) {   // 面板右邊的空位不到畫面 30%（會縮得太小）就整排不出場，不躲在面板後面
      const c = L[i], r = rigFor('menu' + c, c); if (!r) continue;
      r.root.position.set(x0 + w * (i + 0.5), 0, 1.1 - (i % 2) * 0.35);   // 前後交錯站
      r.root.scale.setScalar(k); r.root.visible = true;
      animate(r, null, t + c, dt);
      const hop = Math.max(0, S(t * 1.6 - i * 0.7)) ** 12;
      r.body.position.y = hop * 0.35;
      placeBlob(r, 0, 0, 0); r.blob.scale.multiplyScalar(1 - hop * 0.35);
      for (const o of Object.values(r.fx)) o.visible = false;
    }
    sweep();
    drawPool([], t);
    tickFx(dt);
    renderer.render(scene, camera);
    document.getElementById('tags').replaceChildren();
  };

  // 最終魔王：沙發、反射法陣（場上只有一位魔王）
  let bossFx = null;
  function bossProps(st, t) {
    const B = st.fighters.find((f) => f.boss && !f.out);
    if (!bossFx) {
      bossFx = { sofa: new T.Group(), refl: mesh(new T.IcosahedronGeometry(1, 1), basic('#ce93d8', { wireframe: true, transparent: true, opacity: 0.7, ...add })) };
      // 沙發整個在凱哥身後（角色圖在前），坐姿時人抬到座墊高度
      mesh(new T.BoxGeometry(1.6, 0.3, 0.6), mat('#4a148c', { roughness: 0.7 }), bossFx.sofa, 0, 0.15, 0);           // 座墊
      mesh(new T.BoxGeometry(1.6, 0.8, 0.16), mat('#6a1b9a', { roughness: 0.7 }), bossFx.sofa, 0, 0.55, -0.32);      // 椅背
      for (const x of [-0.8, 0.8]) mesh(new T.BoxGeometry(0.18, 0.48, 0.6), mat('#6a1b9a', { roughness: 0.7 }), bossFx.sofa, x, 0.24, 0);   // 扶手
      scene.add(bossFx.sofa, bossFx.refl);
    }
    const k = Q.BOSS.scale;
    bossFx.sofa.visible = !!B && B.sofa > 0;
    if (bossFx.sofa.visible) { bossFx.sofa.position.set(X(B.x), Y(Q.GY), Z(B.z) - 0.5 * k); bossFx.sofa.scale.setScalar(k); }
    bossFx.refl.visible = !!B && B.refl > 0;
    if (bossFx.refl.visible) {
      bossFx.refl.position.set(X(B.x), Y(B.y) + CH * k * 0.55, Z(B.z) + 0.2); bossFx.refl.scale.setScalar(CH * k * 0.75 * (1 + S(t * 8) * 0.03));
      bossFx.refl.rotation.set(t * 0.4, t * 0.9, 0);
    }
    document.body.classList.toggle('bossDark', !!st.dark);    // 戰勝自己：全場變暗
    document.body.classList.toggle('bossRage', !!st.rage);    // 凱哥認真了：換色調
  }

  // 對戰畫面
  const tagEls = new Map();
  let liveT = 0;
  const KO_SHOW = 1.6;
  // ===== 敲門答對：穿越隧道（同一個 renderer 換一個場景）。從進 kai 那一格開始計時，Q.PZ.kai 秒內越飛越快，CSS 最後閃白接下一章 =====
  let warp = null;
  function warpBuild() {
    const s = new T.Scene(), cam = new T.PerspectiveCamera(70, 16 / 9, 0.05, 80);
    s.background = new T.Color('#1a0638'); s.fog = new T.Fog('#1a0638', 6, 34);
    const pts = []; for (let i = 0; i <= 12; i++) pts.push(new T.Vector3(S(i * 1.3) * 3, Cs(i * 0.9) * 2, -i * 6));   // 蜿蜒的隧道中心線
    const curve = new T.CatmullRomCurve3(pts);
    const tex = canvasTex(256, 256, (g) => {   // 斜條紋貼在管壁上 = 螺旋；亮線讓速度感更明顯
      g.fillStyle = '#311b92'; g.fillRect(0, 0, 256, 256);
      const band = (c, w, o) => { g.strokeStyle = c; g.lineWidth = w; for (let k = -2; k < 4; k++) { g.beginPath(); g.moveTo(k * 128 + o, 0); g.lineTo(k * 128 + o + 256, 256); g.stroke(); } };
      band('#5e35b1', 64, 0); band('#7c4dff', 32, 40); band('#b388ff', 12, 72); band('#ffffff', 4, 88);
    });
    tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(14, 3);
    s.add(new T.Mesh(new T.TubeGeometry(curve, LITE ? 160 : 320, 2.4, LITE ? 24 : 48, false), new T.MeshBasicMaterial({ map: tex, side: T.BackSide })));
    const n = LITE ? 300 : 700, pos = new Float32Array(n * 3), v = new T.Vector3();   // 貼著管壁的光點：飛過去時有前後層次
    for (let i = 0; i < n; i++) { curve.getPoint(Math.random(), v); const a = Math.random() * PI * 2, r = 1.4 + Math.random() * 0.8; pos.set([v.x + Cs(a) * r, v.y + S(a) * r, v.z], i * 3); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
    s.add(new T.Points(g, new T.PointsMaterial({ color: '#f3e5f5', size: 0.12, map: radial([[0, '#fff'], [0.4, 'rgba(255,255,255,.6)'], [1, 'rgba(255,255,255,0)']]), blending: T.AdditiveBlending, transparent: true, depthWrite: false })));
    const glow = new T.Sprite(new T.SpriteMaterial({ map: radial([[0, '#fff'], [0.25, 'rgba(255,240,255,.9)'], [1, 'rgba(225,190,231,0)']]), fog: false, blending: T.AdditiveBlending, depthWrite: false }));
    s.add(glow);
    return { s, cam, curve, tex, glow, t0: -1 };
  }
  function warpRender(t, dt) {
    const W = warp || (warp = warpBuild()), { cam, curve } = W;
    if (W.t0 < 0) W.t0 = t;
    const k = Math.min(1.2, (t - W.t0) / Q.PZ.kai), p = 0.01 + 0.55 * k * k;   // 越飛越快（位置 ∝ k²）
    W.tex.offset.x -= dt * (0.4 + 3 * k);   // 螺旋紋一直往後流
    curve.getPoint(p, cam.position); cam.lookAt(curve.getPoint(Math.min(1, p + 0.04)));
    cam.rotateZ(CALM ? 0 : k * k * 6 + t * 0.8);   // 鏡頭滾轉 = 被捲進去
    curve.getPoint(Math.min(1, p + 0.3), W.glow.position); W.glow.scale.setScalar(3 + 10 * k);
    const w = innerWidth, h = innerHeight;   // 消失點放在門的位置（畫面高 38.2%），跟縮進去的門對齊
    cam.fov = 70 + 45 * k * k * k; cam.aspect = w / h; cam.setViewOffset(w, h * 1.236, 0, h * 0.236, w, h); cam.updateProjectionMatrix();
    renderer.render(W.s, cam);
  }
  // ===== 第二章：稅務局卡丁車（同一個 renderer 換一個場景，像漩渦那樣）。座標直接用規則的公尺：x、z 平面，h = 車頭方向 =====
  // 車子是使用者畫的平面圖：依鏡頭看車的角度換 8 方向；右半邊用左半邊的圖左右翻（fl 斜前、l 左側、br 右後）
  const KV = ['f', 'fl', 'l', 'br', 'b', 'br', 'l', 'fl'], KFLIP = [0, 0, 0, 1, 0, 0, 1, 1];   // 鏡頭在車的 0°、45°…315°（往左為正）
  const KH = { f: 1.9, fl: 1.9, l: 1.6, b: 1.9, br: 1.9 };   // 各角度圖的顯示高度（公尺）：側面圖比較扁，給矮一點，車長才不會太誇張
  const kTex = {};
  const kartTex = (c, v) => {
    const k = Q.CHARS[c].id + '-' + v;
    return kTex[k] || (kTex[k] = new T.TextureLoader().load(`art/kart/${k}.webp?v=${ART_VERSION}`, (t) => { t.encoding = T.sRGBEncoding; t.needsUpdate = true; }));
  };
  // 賽道場景圖（Colab 做的地標立牌、遠山、草地、路面）；onTex：圖到了才做的事（已經到了就馬上做）
  const sTex = {};
  const sceneTex = (k) => sTex[k] || (sTex[k] = new T.TextureLoader().load(`art/kart/scene/${k}.webp?v=${ART_VERSION}`, (t) => {
    t.encoding = T.sRGBEncoding; t.needsUpdate = true; t.userData.ok = 1; for (const f of t.userData.cb || []) f(t);
  }));
  const onTex = (t, f) => (t.userData.ok ? f(t) : (t.userData.cb = t.userData.cb || []).push(f));
  const SCENE = ['lm_tax', 'lm_huzheng', 'lm_temple', 'lm_xinghong', 'pano', 'pano_nb', 'tex_grass', 'tex_road'];
  Q.kartPreload = (cs) => { for (const c of cs) for (const v of ['f', 'fl', 'l', 'b', 'br']) kartTex(c, v); for (const k of SCENE) sceneTex(k); };   // 敲門那章就先載，進賽道不用等圖
  const wrapA = (a) => Math.atan2(S(a), Cs(a));
  let kart = null; Q._kart = () => kart;   // 測試用
  function kartBuild() {
    const s = new T.Scene(), cam = new T.PerspectiveCamera(62, 16 / 9, 0.3, 800);
    const P = Q.trackPath, P2 = P.S, M = P2.length, HW = Q.TRACK.w / 2, WALL = HW + Q.KART.wall, rnd = Math.random;
    s.background = canvasTex(4, 256, (g) => { const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#6fb6ff'); gr.addColorStop(0.6, '#bfe3ff'); gr.addColorStop(1, '#eef7ff'); g.fillStyle = gr; g.fillRect(0, 0, 4, 256); });
    s.fog = new T.Fog('#d6ecff', 140, 420);
    s.add(new T.HemisphereLight('#ffffff', '#6d8f4e', 0.95));
    const sun = new T.DirectionalLight('#fff3dc', 0.7); sun.position.set(80, 120, 40); s.add(sun);
    const rep = (t, x, y) => { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(x, y); t.anisotropy = 4; return t; };
    const lam = (map, o) => new T.MeshLambertMaterial({ map, side: T.DoubleSide, ...o });
    const grass = rep(canvasTex(128, 128, (g) => {
      g.fillStyle = '#7cb342'; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 500; i++) { g.fillStyle = rnd() < 0.5 ? '#8bc34a' : '#689f38'; g.fillRect(rnd() * 128, rnd() * 128, 4, 4); }
    }), 120, 120);
    const at3 = (o, x, y, z) => { o.position.set(x, y, z); return o; };
    const grassM = lam(grass);
    const U = Q.kartUnder, UF = Q.TRACK.under.funnel;
    // 從地表挖出地下道口，讓低於街面的視線能看到入口與天空。
    const groundX = 60, groundZ = 160, radius = 700;
    const ground = new T.Shape([[-radius, -radius], [radius, -radius], [radius, radius], [-radius, radius]].map(([x, y]) => new T.Vector2(x, y)));
    const tunnelSamples = [U.s0, ...P.cum.filter((sv) => sv > U.s0 && sv < U.s1), U.s1];
    const groundEdge = (sv, sd) => {
      const p = Q.trackPt(sv, sd * U.wall);
      return new T.Vector2(p.x - groundX, groundZ - p.z);
    };
    ground.holes.push(new T.Path([
      ...tunnelSamples.map((sv) => groundEdge(sv, 1)),
      ...tunnelSamples.slice().reverse().map((sv) => groundEdge(sv, -1)),
    ]));
    const groundGeo = new T.ShapeGeometry(ground), groundUV = groundGeo.getAttribute('uv'), groundPos = groundGeo.getAttribute('position');
    for (let i = 0; i < groundUV.count; i++) groundUV.setXY(i, groundPos.getX(i) / (2 * radius) + 0.5, groundPos.getY(i) / (2 * radius) + 0.5);
    s.add(at3(new T.Mesh(groundGeo.rotateX(-PI / 2), grassM), groundX, -0.05, groundZ));
    // 沿中心線的帶狀面：lat a→b（往左為正）、高度 ya→yb；貼圖每 vLen 公尺重複一次（路面、路緣、護欄共用）
    // 坡：兩邊各自加上路面高度 × la／lb；wb：b 邊再往外延伸 坡高 × wb 公尺（坡的土堤）
    const HG = P2.map((_, i) => Q.trackHgt(P.cum[i]));
    // o.street：路面以外的東西（草地、護欄）不跟著地下道往下挖（高度最低 0）；o.skip(i)：這一格不畫
    const strip = (a, b, ya, yb, mat, vLen, la = 1, lb = 1, wb = 0, o = {}) => {
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= M; i++) {
        const p = P2[i % M], q = P2[(i + 1) % M], o2 = P2[(i - 1 + M) % M], dx = q[0] - o2[0], dz = q[1] - o2[1], l = Math.hypot(dx, dz), lx = dz / l, lz = -dx / l, v = (i === M ? P.L : P.cum[i]) / vLen;
        const hg = o.street ? Math.max(0, HG[i % M]) : HG[i % M], bb = b + Math.sign(b) * wb * hg;
        pos.push(p[0] + lx * a, ya + hg * la, p[1] + lz * a, p[0] + lx * bb, yb + hg * lb, p[1] + lz * bb); uv.push(0, v, 1, v);
        if (i < M && !(o.skip && o.skip(i))) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      s.add(new T.Mesh(g, mat));
    };
    // 路面：一格 = 路寬 16 × 長 16 公尺；Colab 柏油圖到了就換上，白線一樣自己畫
    const lines = (g) => { g.fillStyle = '#f5f5f5'; g.fillRect(16, 0, 16, 512); g.fillRect(480, 0, 16, 512); g.fillRect(248, 0, 16, 256); };   // 兩側白線、中間虛線
    const road = canvasTex(512, 512, (g) => {
      g.fillStyle = '#5d6168'; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 2800; i++) { g.fillStyle = rnd() < 0.5 ? '#686c73' : '#53575e'; g.fillRect(rnd() * 512, rnd() * 512, 8, 8); }
      lines(g);
    });
    onTex(sceneTex('tex_road'), (t) => {   // 原圖鋪 4×4（一小格 4 公尺），石塊才不會大得像巨石
      const g = road.image.getContext('2d');
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) g.drawImage(t.image, i * 128, j * 128, 128, 128);
      lines(g); road.needsUpdate = true;
    });
    rep(road, 1, 1); strip(-HW, HW, 0, 0, lam(road), 16);
    const curb = rep(canvasTex(8, 64, (g) => { g.fillStyle = '#e53935'; g.fillRect(0, 0, 8, 32); g.fillStyle = '#fafafa'; g.fillRect(0, 32, 8, 32); }), 1, 1);
    strip(HW, HW + 1.2, 0.02, 0.02, lam(curb), 3); strip(-HW - 1.2, -HW, 0.02, 0.02, lam(curb), 3);
    const wall = rep(canvasTex(64, 32, (g) => { g.fillStyle = '#1e88e5'; g.fillRect(0, 0, 64, 32); g.fillStyle = '#fafafa'; g.fillRect(0, 0, 32, 32); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 24, 64, 8); }), 1, 1);
    const nearU = (i) => U.under(P.cum[i], UF);
    for (const w of [WALL + 0.6, -WALL - 0.6]) strip(w, w, 0, 1.2, lam(wall), 4, 1, 1, 0, { street: 1, skip: nearU });   // 護欄：規則的撞牆線外一點（車身寬）；地下道那段另外做（收進來）
    const turf = lam(rep(canvasTex(64, 64, (g) => { g.fillStyle = '#7cb342'; g.fillRect(0, 0, 64, 64); for (let i = 0; i < 120; i++) { g.fillStyle = rnd() < 0.5 ? '#8bc34a' : '#689f38'; g.fillRect(rnd() * 64, rnd() * 64, 4, 4); } }), 1, 1));
    for (const sd of [1, -1]) {   // 路邊草地跟著坡抬高；護欄外面是斜下去的土堤（平地時就是貼地的一條）；地下道那段草地留在街面
      strip(sd * (HW + 1.2), sd * (WALL + 0.6), 0.01, 0.01, turf, 8, 1, 1, 0, { street: 1 });
      strip(sd * (WALL + 0.6), sd * (WALL + 2.6), 0, -0.03, turf, 8, 1, 0, 3, { street: 1 });
    }
    onTex(sceneTex('tex_grass'), (t) => {   // Colab 草地圖：大草皮一格約 7 公尺、路邊草一格 8 公尺
      for (const [m, n] of [[grassM, 200], [turf, 1]]) { const c = rep(t.clone(), n, n); c.needsUpdate = true; m.map = c; m.needsUpdate = true; }
    });
    const at = (k) => { const d = k * P.L; let i = 0; while (i < M - 1 && P.cum[i + 1] <= d) i++; const p = P2[i], q = P2[(i + 1) % M], h = Math.atan2(q[0] - p[0], q[1] - p[1]); return { x: p[0], z: p[1], h, lx: Cs(h), lz: -S(h) }; };
    const flat = (w, l, map, x, z, h, y = 0.04, o) => { const m = new T.Mesh(new T.PlaneGeometry(w, l).rotateX(-PI / 2), new T.MeshBasicMaterial({ map, transparent: true, ...o })); m.position.set(x, y, z); m.rotation.y = h; s.add(m); return m; };
    // 起終點：黑白格線＋拱門
    const a0 = at(0), chk = canvasTex(128, 16, (g) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#212121' : '#fafafa'; g.fillRect(i * 8, j * 8, 8, 8); } });
    flat(HW * 2, 2, chk, a0.x, a0.z, a0.h, 0.03);
    const arch = new T.Group(); arch.position.set(a0.x, 0, a0.z); arch.rotation.y = a0.h; s.add(arch);
    for (const sd of [-1, 1]) arch.add(at3(new T.Mesh(new T.BoxGeometry(0.8, 7, 0.8), lam(null, { color: '#37474f' })), sd * (HW + 1.6), 3.5, 0));
    const ban = canvasTex(512, 64, (g) => { g.fillStyle = '#c62828'; g.fillRect(0, 0, 512, 64); g.fillStyle = '#fff'; g.font = '900 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('星鴻盃 卡丁車大賽', 256, 34); });
    arch.add(at3(new T.Mesh(new T.BoxGeometry(HW * 2 + 4, 2, 0.6), [0, 0, 0, 0, 1, 1].map((k) => (k ? lam(ban) : lam(null, { color: '#b71c1c' })))), 0, 7.4, 0));
    // ===== 四座地標（都在護欄外 15 公尺以上、正面朝賽道）＋觀眾席、旗子、遠山、雲；樹和房子避開它們 =====
    const far = (x, z, d) => { for (const p of P2) if ((p[0] - x) ** 2 + (p[1] - z) ** 2 < d * d) return false; return true; };
    const txt = (g, str, x, y, px, c = '#fff') => { g.fillStyle = c; g.font = `900 ${px}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(str, x, y); };
    const site = (x, z, ry) => { const g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = ry; s.add(g); return g; };
    const part = (par, geo, m, x, y, z) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); par.add(o); return o; };
    const cube = (par, w, h, d, m, x, y, z) => part(par, new T.BoxGeometry(w, h, d), m, x, y, z);
    const col = (c) => lam(null, { color: c });
    const pillars = (par, xs, r, h, z, c = '#fafafa') => { for (const x of xs) part(par, new T.CylinderGeometry(r, r, h, 12), col(c), x, h / 2, z); };
    // 地標立牌：Colab 從劇情地圖摳出來的圖（底邊貼地、alphaTest 去背、不吃光但吃霧），正面 +z 朝賽道；
    // 後面塞一塊比輪廓小的量體（寬 bw 高 bh 深 bd），從側面、背面看才不是一張紙
    const stand = (g, k, W, z, [bw, bh, bd, c]) => {
      const t = sceneTex(k), m = part(g, new T.PlaneGeometry(1, 1).translate(0, 0.5, 0), new T.MeshBasicMaterial({ map: t, alphaTest: 0.5, side: T.DoubleSide }), 0, 0, z);
      m.visible = false; onTex(t, () => { m.scale.set(W, W * t.image.height / t.image.width, 1); m.visible = true; });
      cube(g, bw, bh, bd, col(c), 0, bh / 2, z - bd / 2 - 0.2);
    };
    const keep = [];   // [x, z, 半徑]：樹和房子不放這裡
    { const g = site(40, -WALL - 24, 0); keep.push([40, -WALL - 24, 44]); stand(g, 'lm_tax', 64, 9, [40, 16, 18, '#efe6d2']); }   // 稅務局（起跑直線南邊）
    { const g = site(-WALL - 106, 170, PI / 2); keep.push([-WALL - 106, 170, 46]); stand(g, 'lm_huzheng', 60, 9, [38, 15, 18, '#eadcc3']); }   // 戶政事務所（西邊直線外）
    { const g = site(110, 380, PI); g.scale.setScalar(1.4); keep.push([110, 380, 46]); stand(g, 'lm_temple', 40, 6, [20, 6, 12, '#b71c1c']); }   // 開彰祖廟（北邊彎道外，放大 1.4 倍）
    { const g = site(234, 36, -PI / 2); keep.push([234, 36, 38]); stand(g, 'lm_xinghong', 48, 10, [28, 18, 20, '#4a90c2']); }   // 星鴻辦公室（起跑直線正前方遠處）
    // 起跑直線旁的觀眾席（看台斜面貼滿人頭）＋遮雨棚
    {
      const g = site(40, WALL + 14, PI); keep.push([40, WALL + 14, 32]);
      for (let i = 0; i < 5; i++) cube(g, 48, 1.2 * (i + 1), 2, col('#90a4ae'), 0, 0.6 * (i + 1), 4 - i * 2);
      const crowd = canvasTex(1024, 240, (c) => {   // 看台斜面 48×11 公尺
        c.fillStyle = '#78909c'; c.fillRect(0, 0, 1024, 240);
        const shirt = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#fb8c00', '#8e24aa', '#fafafa'];
        for (let row = 0; row < 5; row++) for (let x = 8 + (row % 2) * 8; x < 1024; x += 16 + rnd() * 6) {
          const y = 22 + row * 46; c.fillStyle = shirt[(rnd() * shirt.length) | 0]; c.fillRect(x - 6, y + 7, 12, 20);
          c.fillStyle = ['#ffe0bd', '#f1c27d', '#e0ac69'][(rnd() * 3) | 0]; c.beginPath(); c.arc(x, y, 6, 0, PI * 2); c.fill();
          c.fillStyle = '#3e2723'; c.fillRect(x - 6, y - 7, 12, 5);
        }
      });
      // 斜面從第一階前緣 (z 5, y 1.2) 到最後一階後緣 (z -5, y 6)
      part(g, new T.PlaneGeometry(48, Math.hypot(10, 4.8)), lam(crowd), 0, 3.7, 0).rotation.x = -Math.atan2(10, 4.8);
      cube(g, 50, 0.4, 12, col('#c62828'), 0, 9.2, 0);   // 棚頂（紅色：底面被草地反光染綠時才不會像一塊綠板）
      pillars(g, [-24, 24], 0.3, 9, -5, '#b0bec5');
    }
    // 路邊旗子：兩側交錯，紅藍黃綠，印「星鴻」
    {
      const NF = LITE ? 36 : 72, flagT = canvasTex(64, 40, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 64, 40); txt(c, '星鴻', 32, 22, 24, '#263238'); });
      const pole = new T.InstancedMesh(new T.CylinderGeometry(0.08, 0.08, 5, 5), col('#eceff1'), NF), flag = new T.InstancedMesh(new T.PlaneGeometry(1.8, 1.1).translate(0.9, 0, 0), lam(flagT), NF);
      const m4 = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), C = ['#e53935', '#1e88e5', '#fdd835', '#43a047'].map((c) => new T.Color(c));
      let nf = 0;
      for (let i = 0; i < NF; i++) {
        const sv = (i + 0.5) / NF * P.L; if (U.under(sv, UF + 70)) continue;   // 地下道那段是街景，不插旗
        const sd = i % 2 ? 1 : -1, p = Q.trackPt(sv, sd * (WALL + 1.2)), y = Q.trackHgt(sv) * 0.8;
        q.setFromAxisAngle(up, p.h);
        pole.setMatrixAt(nf, m4.compose(new T.Vector3(p.x, y + 2.3, p.z), q, new T.Vector3(1, 1, 1)));
        flag.setMatrixAt(nf, m4.compose(new T.Vector3(p.x, y + 4.1, p.z), q, new T.Vector3(sd, 1, 1)));
        flag.setColorAt(nf++, C[i % 4]);
      }
      pole.count = flag.count = nf; s.add(pole, flag);
    }
    // ===== 沿賽道的帶狀面（任一段 sA→sB）：兩邊各給 [lat, y]，隨 s 變；擋土牆、分隔島、人行道、跳台都用這個 =====
    const roadY = (sv) => Q.trackHgt(sv), streetY = (sv) => Math.max(0, Q.trackHgt(sv));
    const ribbon = (sA, sB, A, B, mat, vLen = 4, step = 1) => {
      const pos = [], uv = [], idx = [], n = Math.max(1, Math.ceil((sB - sA) / step));
      for (let k = 0; k <= n; k++) {
        const sv = sA + (sB - sA) * k / n, [la, ya] = A(sv), [lb, yb] = B(sv), pa = Q.trackPt(sv, la), pb = Q.trackPt(sv, lb), v = (sv - sA) / vLen;
        pos.push(pa.x, ya, pa.z, pb.x, yb, pb.z); uv.push(0, v, 1, v);
        if (k < n) { const j = k * 2; idx.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); }
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const m = new T.Mesh(g, mat); s.add(m); return m;
    };
    const glow = radial([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,.7)'], [1, 'rgba(255,255,255,0)']]);
    const add2 = { transparent: true, blending: T.AdditiveBlending, depthWrite: false };
    const glowSp = (c, sc) => { const sp = new T.Sprite(new T.SpriteMaterial({ map: glow, color: c, ...add2 })); sp.scale.setScalar(sc); return sp; };
    const hazard = canvasTex(64, 64, (g) => { g.fillStyle = '#212121'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#ffca28'; for (let i = -1; i < 3; i++) { g.beginPath(); g.moveTo(i * 32, 64); g.lineTo(i * 32 + 16, 64); g.lineTo(i * 32 + 48, 0); g.lineTo(i * 32 + 32, 0); g.fill(); } });
    const signTex = (w, h, bg, str, px, fg = '#fff', border = '#fff') => canvasTex(w, h, (g) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = border; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16); txt(g, str, w / 2, h / 2 + 4, px, fg);
    });

    // ===== 加速板（規則：中心線跨過那一點、橫向在板寬內）：深色底板＋霓虹框、往前流動的箭頭、兩側發光導軌和光幕 =====
    // 平放的 PlaneGeometry 畫布上方朝「後」，所以箭頭尖畫在下方 = 朝前進方向；render 把貼圖往前捲
    const padBase = canvasTex(128, 128, (g) => { g.fillStyle = '#1a1033'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#ff9100'; g.lineWidth = 8; g.strokeRect(4, 4, 120, 120); g.strokeStyle = 'rgba(255,213,79,.5)'; g.lineWidth = 4; g.strokeRect(16, 16, 96, 96); });
    const padArrow = canvasTex(64, 64, (g) => {
      g.beginPath();
      g.moveTo(6, 10); g.lineTo(32, 32); g.lineTo(58, 10);
      g.lineTo(58, 28); g.lineTo(32, 52); g.lineTo(6, 28);
      g.closePath(); g.fillStyle = '#fff59d'; g.fill();
      g.strokeStyle = '#ff9100'; g.lineWidth = 4; g.stroke();
    });
    const finTex = canvasTex(8, 64, (g) => { const gr = g.createLinearGradient(0, 64, 0, 0); gr.addColorStop(0, 'rgba(255,171,64,.85)'); gr.addColorStop(1, 'rgba(255,171,64,0)'); g.fillStyle = gr; g.fillRect(0, 0, 8, 64); });
    const pads = Q.TRACK.pads.map((p) => {
      const sv = p.at * P.L, a = Q.trackPt(sv, p.lat), w = p.w, L = 5, g = new T.Group();
      const rise = roadY(sv + L / 2) - roadY(sv - L / 2);
      g.position.set(a.x, a.y, a.z); g.rotation.y = a.h; g.rotateX(-Math.atan2(rise, L)); s.add(g);
      part(g, new T.PlaneGeometry(w, L).rotateX(-PI / 2), new T.MeshBasicMaterial({ map: padBase }), 0, 0.04, 0);
      const t = padArrow.clone(); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1, 2); t.needsUpdate = true;
      const arr = part(g, new T.PlaneGeometry(w - 0.8, L - 0.6).rotateX(-PI / 2), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }), 0, 0.06, 0);
      for (const sd of [-1, 1]) {
        part(g, new T.BoxGeometry(0.16, 0.16, L), new T.MeshBasicMaterial({ color: '#ffab40' }), sd * w / 2, 0.08, 0);
        part(g, new T.PlaneGeometry(L, 1.6).rotateY(PI / 2), new T.MeshBasicMaterial({ map: finTex, side: T.DoubleSide, ...add2 }), sd * w / 2, 0.8, 0);
      }
      return { arr, t };
    });

    // ===== 跳台：弧形 kicker（規則 Q.rampH 同一條曲線）、黃黑斜紋側牆＋跑馬燈、跳台頂 LED 燈條、兩側噴火、探照燈塔、入口拱門、前方降落區 =====
    const rampTop = canvasTex(256, 256, (g) => {   // 帶狀面 v 往前 = 畫布上方，箭頭尖朝上
      g.fillStyle = '#263238'; g.fillRect(0, 0, 256, 256);
      g.fillStyle = '#37474f'; for (let y = 0; y < 256; y += 16) g.fillRect(0, y, 256, 4);
      g.fillStyle = '#ffca28'; for (const y of [32, 144]) { g.beginPath(); g.moveTo(40, y + 72); g.lineTo(128, y); g.lineTo(216, y + 72); g.lineTo(184, y + 72); g.lineTo(128, y + 32); g.lineTo(72, y + 72); g.closePath(); g.fill(); }
      g.fillStyle = '#ff7043'; g.fillRect(0, 0, 16, 256); g.fillRect(240, 0, 16, 256);
    });
    const bulbT = canvasTex(16, 64, (g) => { g.fillStyle = '#111'; g.fillRect(0, 0, 16, 64); for (let i = 0; i < 4; i++) { const gr = g.createRadialGradient(8, 8 + i * 16, 0, 8, 8 + i * 16, 8); gr.addColorStop(0, i % 2 ? '#fff176' : '#ff5252'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, i * 16, 16, 16); } });
    const landT = canvasTex(256, 256, (g) => {
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#fafafa' : '#e53935'; g.fillRect(0, i * 32, 16, 32); g.fillRect(240, i * 32, 16, 32); }
      g.save(); g.translate(128, 128); txt(g, '降落區', 0, 0, 64, 'rgba(255,255,255,.85)'); g.restore();
    });
    const rampFx = [];
    for (const r of Q.TRACK.ramps) {
      const sT = r.at * P.L, sS = sT - r.len, top = (sv) => roadY(sv) + r.h * Math.max(0, (sv - sS) / r.len) ** 1.8;
      ribbon(sS, sT, (sv) => [-HW, top(sv) + 0.02], (sv) => [HW, top(sv) + 0.02], lam(rampTop), r.len, 0.5);
      const bt = rep(bulbT.clone(), 1, 1); bt.needsUpdate = true;
      for (const sd of [-1, 1]) {
        ribbon(sS, sT, (sv) => [sd * HW, roadY(sv)], (sv) => [sd * HW, top(sv)], lam(hazard), 2, 0.5);
        ribbon(sS + 1, sT, (sv) => [sd * (HW + 0.02), top(sv) - 0.32], (sv) => [sd * (HW + 0.02), top(sv) - 0.04], new T.MeshBasicMaterial({ map: bt, side: T.DoubleSide }), 1, 0.5);
      }
      const pT = Q.trackPt(sT), lip = site(pT.x, pT.z, pT.h); lip.position.y = roadY(sT);
      part(lip, new T.PlaneGeometry(HW * 2, r.h), lam(hazard), 0, r.h / 2, 0);                                     // 跳台正面（落差）
      const led = part(lip, new T.BoxGeometry(HW * 2, 0.18, 0.3), new T.MeshBasicMaterial({ color: '#80deea' }), 0, r.h + 0.04, -0.15);   // 頂端燈條
      const fx = { bt, led, flames: [], beams: [] };
      for (const sd of [-1, 1]) {
        cube(lip, 0.8, r.h + 0.6, 0.8, col('#37474f'), sd * (HW + 0.6), (r.h + 0.6) / 2, -0.4);                   // 噴火口底座
        const fl = glowSp('#ff6d00', 2.4); fl.position.set(sd * (HW + 0.6), r.h + 1.6, -0.4); lip.add(fl); fx.flames.push(fl);
        pillars(lip, [sd * (HW + 3)], 0.25, 11, -2, '#455a64');                                                     // 探照燈塔
        const bc = glowSp('#ffee58', 3); bc.position.set(sd * (HW + 3), 11.4, -2); lip.add(bc); fx.beams.push(bc);
      }
      rampFx.push(fx);
      // 入口拱門：星鴻飛躍台
      const pS = Q.trackPt(sS - 3), gate = site(pS.x, pS.z, pS.h); gate.position.y = roadY(sS - 3);
      for (const sd of [-1, 1]) cube(gate, 0.8, 7.5, 0.8, col('#4a148c'), sd * (HW + 1.6), 3.75, 0);
      const gban = canvasTex(512, 64, (g) => { const gr = g.createLinearGradient(0, 0, 512, 0); gr.addColorStop(0, '#6a1b9a'); gr.addColorStop(0.5, '#d81b60'); gr.addColorStop(1, '#6a1b9a'); g.fillStyle = gr; g.fillRect(0, 0, 512, 64); txt(g, '★ 星鴻飛躍台 ★ 加速衝！', 256, 34, 36, '#fff59d'); });
      gate.add(at3(new T.Mesh(new T.BoxGeometry(HW * 2 + 4, 2, 0.6), [0, 0, 0, 0, 1, 1].map((k) => (k ? lam(gban) : col('#4a148c')))), 0, 8, 0));
      // 降落區：跳台頂前方 18～36 公尺
      ribbon(sT + 18, sT + 36, (sv) => [-HW, roadY(sv) + 0.03], (sv) => [HW, roadY(sv) + 0.03], new T.MeshBasicMaterial({ map: landT, transparent: true, depthWrite: false }), 18, 1);
    }

    // ===== 民生地下道：彰化車站旁的鐵路地下道，路往下挖、鐵路橋從上面過；右邊分隔島隔出機車道；兩旁是透天厝街屋 =====
    const underFx = {};
    {
      const sA = U.s0, sB = U.s1, sM = (sA + sB) / 2, DK = Q.TRACK.under.deck / 2, EXT = 60;
      const guardLat = (sv) => U.wallAt(sv) + (U.under(sv) ? Q.KART.r : 0.6);   // 護欄／擋土牆（跟規則 wallAt 同一個來源）
      const concrete = canvasTex(128, 128, (g) => {
        g.fillStyle = '#9e9e9e'; g.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 300; i++) { g.fillStyle = rnd() < 0.5 ? '#a8a8a8' : '#8f8f8f'; g.fillRect(rnd() * 128, rnd() * 128, 4, 4); }
        g.fillStyle = '#757575'; g.fillRect(0, 0, 128, 4); g.fillRect(0, 0, 4, 128);
        g.fillStyle = 'rgba(70,60,40,.22)'; for (let i = 0; i < 6; i++) g.fillRect(rnd() * 128, 0, 4, 40 + rnd() * 80);
      });
      const cM = lam(concrete);
      // 擋土牆：路面 → 街面上 1 公尺（女兒牆）；漏斗護欄：外面的護欄線收到擋土牆
      for (const sd of [1, -1]) {
        ribbon(sA, sB, (sv) => [sd * U.wall, roadY(sv)], (sv) => [sd * U.wall, streetY(sv) + 1], cM, 4);
        ribbon(sA, sB, (sv) => [sd * U.wall, streetY(sv) + 1], (sv) => [sd * (U.wall + 0.4), streetY(sv) + 1], col('#bdbdbd'), 4);
        for (const [a, b] of [[sA - UF, sA], [sB, sB + UF]]) ribbon(a, b, (sv) => [sd * guardLat(sv), streetY(sv)], (sv) => [sd * guardLat(sv), streetY(sv) + 1.2], lam(wall), 4);
      }
      // 地下道裡的路緣蓋掉（左邊排水溝、右邊整條是機車道）
      ribbon(sA, sB, (sv) => [HW, roadY(sv) + 0.025], (sv) => [U.wall, roadY(sv) + 0.025], col('#6d6d6d'), 4);
      const motoT = canvasTex(128, 256, (g) => {
        g.fillStyle = '#4f535a'; g.fillRect(0, 0, 128, 256);
        for (let i = 0; i < 400; i++) { g.fillStyle = rnd() < 0.5 ? '#5a5e66' : '#464a50'; g.fillRect(rnd() * 128, rnd() * 256, 4, 4); }
        g.fillStyle = '#fafafa'; g.fillRect(0, 0, 8, 256); g.fillRect(120, 0, 8, 256);
        txt(g, '車', 64, 72, 56); txt(g, '機', 64, 152, 56);   // 路面字：近的字在下面（由近往遠讀「機車」）
      });
      ribbon(sA, sB, (sv) => [-U.wall, roadY(sv) + 0.03], (sv) => [U.dR, roadY(sv) + 0.03], lam(motoT), 14);
      // 分隔島：黃色緣石＋水泥頂；兩頭黃黑擋板＋閃燈
      const divT = canvasTex(64, 32, (g) => { g.fillStyle = '#bdbdbd'; g.fillRect(0, 0, 64, 32); g.fillStyle = '#ffca28'; g.fillRect(0, 0, 64, 12); });
      const dTop = (sv) => roadY(sv) + 0.9;
      for (const la of [U.dR, U.dL]) ribbon(sA, sB, (sv) => [la, roadY(sv)], (sv) => [la, dTop(sv)], lam(divT), 2);
      ribbon(sA, sB, (sv) => [U.dR, dTop(sv)], (sv) => [U.dL, dTop(sv)], col('#9e9e9e'), 4);
      underFx.blink = [];
      for (const sv of [sA, sB]) {
        const p = Q.trackPt(sv, (U.dR + U.dL) / 2), g = site(p.x, p.z, p.h); g.position.y = roadY(sv);
        cube(g, U.div + 0.6, 1.3, 0.5, lam(hazard), 0, 0.65, 0);
        const bl = glowSp('#ffd600', 1.6); bl.position.set(0, 1.6, 0); g.add(bl); underFx.blink.push(bl);
      }
      // 鐵路橋：橋面底 -1、頂 +0.4，跨過兩側擋土牆；橋上兩條軌道往兩邊延伸；正面掛「民生地下道」
      const pM = Q.trackPt(sM), span = U.wall + 3, RL = span + 80, br = site(pM.x, pM.z, pM.h);   // 橋的 local：+x = 往左（lat 正）、+z = 前進方向
      cube(br, span * 2, 1.4, DK * 2, cM, 0, -0.3, 0);
      for (const z of [-DK, DK]) cube(br, span * 2, 1.1, 0.3, cM, 0, 0.95, z + (z < 0 ? 0.15 : -0.15));   // 橋上女兒牆
      for (const x of [-4, 0, 4, 8]) cube(br, 0.5, 0.08, DK * 2 - 1, new T.MeshBasicMaterial({ color: '#e0f7fa' }), x, -1.04, 0);   // 地下道日光燈
      for (const sd of [-1, 1]) cube(br, RL - span, 0.6, 10, col('#8d8072'), sd * (span + (RL - span) / 2), 0.1, 0);   // 橋外的道碴路堤
      const railM = col('#90a4ae'), TR = [-2.2, 2.2];
      for (const tz of TR) for (const o of [-0.75, 0.75]) cube(br, RL * 2, 0.16, 0.1, railM, 0, 0.62, tz + o);
      const NS = Math.floor(RL * 2 / 0.9), sl = new T.InstancedMesh(new T.BoxGeometry(0.24, 0.12, 2.3), col('#5d4037'), NS * 2), mS = new T.Matrix4();
      for (let i = 0; i < NS; i++) for (let k = 0; k < 2; k++) sl.setMatrixAt(i * 2 + k, mS.makeTranslation(-RL + i * 0.9, 0.5, TR[k]));
      br.add(sl);
      for (let x = -RL + 10; x < RL; x += 30) { if (Math.abs(x) < span) continue; cube(br, 0.3, 7, 0.3, col('#607d8b'), x, 3.5, -5); cube(br, 0.2, 0.2, 7, col('#607d8b'), x, 6.8, -2); }   // 電車線桿
      const mainS = signTex(640, 96, '#0d47a1', '民生地下道', 64), motoS = signTex(160, 96, '#1565c0', '🛵 機車', 40), limS = canvasTex(96, 96, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.arc(48, 48, 44, 0, 7); g.fill(); g.strokeStyle = '#d32f2f'; g.lineWidth = 12; g.stroke(); txt(g, '4.2m', 48, 52, 28, '#212121'); });
      for (const [z, ry] of [[-DK - 0.05, PI], [DK + 0.05, 0]]) {   // 進口那面朝來車、出口那面朝後
        const sg = (tex, w, h, x, y) => { const m = part(br, new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex }), x, y, z); m.rotation.y = ry; };
        sg(mainS, 8, 1.2, 1.5, -0.3); sg(motoS, 2, 1.2, (U.dR - U.wall) / 2, -0.3); sg(limS, 1.1, 1.1, 7.2, -0.3);
      }
      // 火車：三節白色電聯車沿鐵軌來回（render 依時間移動）
      const trainT = canvasTex(256, 64, (g) => {
        g.fillStyle = '#f5f5f5'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#263238'; g.fillRect(0, 12, 256, 18);
        g.fillStyle = '#90caf9'; for (let x = 8; x < 256; x += 32) g.fillRect(x, 14, 24, 14);
        g.fillStyle = '#1565c0'; g.fillRect(0, 36, 256, 8); g.fillStyle = '#ff9800'; g.fillRect(0, 44, 256, 4);
      });
      const train = new T.Group(); br.add(train); train.position.set(0, 0.7, TR[0]);
      for (let k = 0; k < 3; k++) cube(train, 19, 3.2, 2.9, [lam(trainT), lam(trainT), col('#cfd8dc'), col('#37474f'), lam(trainT), lam(trainT)], k * 20 - 20, 1.6, 0);
      underFx.train = train; underFx.RL = RL;
      // 兩旁街景：人行道（紅磚）、透天厝（騎樓、招牌、鐵窗、冷氣、水塔）、電線桿、停在騎樓前的機車；鐵路那段留空
      const brick = canvasTex(64, 64, (g) => { g.fillStyle = '#b5523b'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#9c4331'; for (let y = 0; y < 64; y += 16) for (let x = (y / 16) % 2 * 16; x < 64; x += 32) g.fillRect(x, y, 16, 16); g.fillStyle = '#d7ccc8'; for (let y = 0; y < 64; y += 16) g.fillRect(0, y, 64, 2); });
      const SHOP = ['阿嬤肉圓', '爌肉飯', '機車行', '五金行', '早餐店', '手搖茶飲', '眼鏡行', '中藥行', '牙醫診所', '通訊行', '意麵', '水果行', '冰果室', '布莊', '鐘錶行', '貓鼠麵'];
      const WALLC = ['#e8dcc6', '#d7ccc8', '#cfd8dc', '#f3e5f5', '#e0f2f1', '#fff3e0', '#d9c7b0', '#c5cae9'];
      const SIGNC = ['#c62828', '#1565c0', '#2e7d32', '#ef6c00', '#6a1b9a', '#00838f'];
      const VERT = ['旅社', '診所', '補習班', '當舖', '銀樓', '卡拉OK'];
      const face = (i, fl) => canvasTex(128, fl * 80, (g) => {   // 一層 80px ≈ 3.2 公尺
        const H = fl * 80, wc = WALLC[i % WALLC.length];
        g.fillStyle = wc; g.fillRect(0, 0, 128, H);
        g.fillStyle = 'rgba(0,0,0,.06)'; for (let y = 0; y < H; y += 8) g.fillRect(0, y, 128, 2);     // 磁磚縫
        g.fillStyle = '#3e2723'; g.fillRect(0, H - 80, 128, 80);                                          // 騎樓
        const gr = g.createLinearGradient(0, H - 72, 0, H); gr.addColorStop(0, '#ffe0b2'); gr.addColorStop(1, '#ffb74d'); g.fillStyle = gr; g.fillRect(16, H - 60, 96, 60);   // 店裡亮燈
        g.fillStyle = 'rgba(62,39,35,.55)'; for (let x = 24; x < 112; x += 16) g.fillRect(x, H - 52, 8, 40);   // 貨架
        g.fillStyle = wc; g.fillRect(0, H - 80, 12, 80); g.fillRect(116, H - 80, 12, 80);                 // 騎樓柱子
        g.fillStyle = SIGNC[i % SIGNC.length]; g.fillRect(4, H - 104, 120, 28); txt(g, SHOP[i % SHOP.length], 64, H - 89, 20);   // 橫招牌
        for (let f = 1; f < fl; f++) {
          const y = H - 80 - f * 80 + 16;
          for (const x of [16, 72]) {
            g.fillStyle = '#546e7a'; g.fillRect(x, y, 40, 40); g.fillStyle = '#b0bec5'; for (let k = 0; k < 6; k++) g.fillRect(x + 4 + k * 6, y, 2, 40);   // 窗＋鐵窗
          }
          if ((i + f) % 2) { g.fillStyle = '#eceff1'; g.fillRect(84, y + 44, 24, 12); g.fillStyle = '#90a4ae'; g.fillRect(88, y + 48, 16, 4); }   // 冷氣室外機
        }
        g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 0, 128, 6);
      });
      const vSign = (i) => canvasTex(32, 128, (g) => { g.fillStyle = SIGNC[(i + 3) % SIGNC.length]; g.fillRect(0, 0, 32, 128); g.strokeStyle = '#fff59d'; g.lineWidth = 4; g.strokeRect(2, 2, 28, 124); const w = [...VERT[i % VERT.length]]; w.forEach((ch, k) => txt(g, ch, 16, 64 + (k - (w.length - 1) / 2) * 28, 20, '#fff')); });
      const faceC = {}, faceOf = (i, fl) => faceC[i + '_' + fl] || (faceC[i + '_' + fl] = face(i, fl));
      const scoot = (() => { const t = canvasTex(128, 128, (g) => { g.font = '96px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🛵', 64, 72); }); return () => { const sp = new T.Sprite(new T.SpriteMaterial({ map: t, transparent: true })); sp.center.set(0.5, 0.1); sp.scale.setScalar(1.6); return sp; }; })();
      const tank = new T.CylinderGeometry(0.7, 0.7, 1.4, 10), poleG = new T.CylinderGeometry(0.14, 0.18, 9, 6), wireM = new T.LineBasicMaterial({ color: '#263238' });
      for (const sd of [1, -1]) {
        ribbon(sA - EXT, sB + EXT, (sv) => [sd * guardLat(sv), streetY(sv) + 0.05], (sv) => [sd * (guardLat(sv) + 4), streetY(sv) + 0.05], lam(rep(brick, 2, 1)), 2, 2);
        let sv = sA - EXT, hi = 0; const tops = [];
        while (sv < sB + EXT) {
          const w = 4.5 + rnd() * 2, c = sv + w / 2; sv += w + 0.1;
          if (Math.abs(c - sM) < DK + 8) continue;   // 鐵路那段不蓋房子
          const i = (hi++ * 7 + (sd > 0 ? 3 : 0)) % 16, fl = 3 + (i + hi) % 3, d = 10, lat = sd * (guardLat(c) + 4 + d / 2), p = Q.trackPt(c, lat);
          const ry = sd > 0 ? Math.atan2(-Cs(p.h), S(p.h)) : Math.atan2(Cs(p.h), -S(p.h)), h = fl * 3.2;
          const g = site(p.x, p.z, ry); g.position.y = streetY(c);
          const sideM = col(WALLC[i % WALLC.length]);
          cube(g, w, h, d, [sideM, sideM, col('#9e9e9e'), sideM, lam(faceOf(i, fl)), sideM], 0, h / 2, 0);
          cube(g, w, 0.25, 2.2, col('#efebe9'), 0, 3.2, d / 2 + 1.1);   // 騎樓上的雨遮
          if ((i + hi) % 3 === 0) part(g, tank, col('#cfd8dc'), w / 4, h + 0.7, -d / 4);   // 屋頂水塔
          if ((i + hi) % 4 === 1) cube(g, w * 0.8, 2.4, d * 0.5, col('#90a4ae'), 0, h + 1.2, -d / 4);   // 頂樓加蓋鐵皮
          if ((i + hi) % 3 === 1) { const v = part(g, new T.PlaneGeometry(0.9, 3.4), new T.MeshBasicMaterial({ map: vSign(i), side: T.DoubleSide }), w / 2 - 0.3, 6.2, d / 2 + 0.6); v.rotation.y = PI / 2; }   // 直立招牌
          if (rnd() < 0.7) { const sc = scoot(); sc.position.set(-w / 4 + rnd() * w / 2, 0, d / 2 + 2.6); g.add(sc); }
          keep.push([p.x, p.z, 8]);
        }
        for (let pv = sA - EXT; pv <= sB + EXT; pv += 22) {   // 電線桿＋電線
          if (Math.abs(pv - sM) < DK + 4) continue;
          const p = Q.trackPt(pv, sd * (guardLat(pv) + 3.6)), y = streetY(pv);
          const m = new T.Mesh(poleG, col('#9e9e9e')); m.position.set(p.x, y + 4.5, p.z); s.add(m); tops.push(new T.Vector3(p.x, y + 8.6, p.z));
        }
        for (let k = 1; k < tops.length; k++) for (const dy of [0, -0.5]) s.add(new T.Line(new T.BufferGeometry().setFromPoints([tops[k - 1].clone().setY(tops[k - 1].y + dy), tops[k].clone().setY(tops[k].y + dy)]), wireM));
      }
      for (let sv = sA - EXT - 20; sv <= sB + EXT + 20; sv += 10) { const p = Q.trackPt(sv); keep.push([p.x, p.z, 30]); }   // 樹和亂數房子避開
      for (let x = -RL; x <= RL; x += 15) keep.push([pM.x + Cs(pM.h) * x, pM.z - S(pM.h) * x, 10]);
    }

    // 遠山：Colab 全景（八卦山＋大佛）一圈分三段，只有一段有大佛；不吃霧，整體罩一層薄霧、底部淡成霧色接地平線
    {
      const haze = (k) => {
        const tx = canvasTex(2048, 512, () => {});
        onTex(sceneTex(k), (t) => {
          const g = tx.image.getContext('2d'); g.drawImage(t.image, 0, 0, 2048, 512); g.globalCompositeOperation = 'source-atop';
          g.fillStyle = 'rgba(214,236,255,.28)'; g.fillRect(0, 0, 2048, 512);
          const fg = g.createLinearGradient(0, 328, 0, 512); fg.addColorStop(0, 'rgba(214,236,255,0)'); fg.addColorStop(1, '#d6ecff'); g.fillStyle = fg; g.fillRect(0, 328, 2048, 184);
          tx.needsUpdate = true;
        });
        return tx;
      };
      const withB = haze('pano'), noB = haze('pano_nb'), A3 = PI * 2 / 3;
      for (let i = 0; i < 3; i++) {   // 大佛在圖的 u ≈ 0.585 → 擺在 θ = 0.4π（起跑往前偏左，不被星鴻辦公室擋住）
        const m = new T.Mesh(new T.CylinderGeometry(470, 470, 120, 16, 1, true, 0.4 * PI - 0.585 * A3 + i * A3, A3), new T.MeshBasicMaterial({ map: i ? noB : withB, side: T.BackSide, transparent: true, fog: false, depthWrite: false }));
        m.position.set(60, 45, 160); s.add(m);
      }
      const cloud = canvasTex(256, 128, (c) => { for (const [x, y, r] of [[70, 80, 40], [120, 60, 52], [176, 78, 42], [214, 92, 28], [40, 96, 26]]) { const gr = c.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(0.7, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, 256, 128); } });
      for (let i = 0; i < (LITE ? 6 : 10); i++) {
        const a = i / (LITE ? 6 : 10) * PI * 2 + rnd() * 0.4, r = 300 + rnd() * 120, cl = new T.Sprite(new T.SpriteMaterial({ map: cloud, fog: false, depthWrite: false }));
        cl.position.set(60 + S(a) * r, 110 + rnd() * 60, 160 + Cs(a) * r); cl.scale.set(90 + rnd() * 50, 45 + rnd() * 20, 1); s.add(cl);
      }
    }
    const kept = (x, z, pad) => keep.some(([kx, kz, r]) => (kx - x) ** 2 + (kz - z) ** 2 < (r + pad) ** 2);
    const N = LITE ? 90 : 180, trunk = new T.InstancedMesh(new T.CylinderGeometry(0.3, 0.4, 2.4, 6), lam(null, { color: '#6d4c41' }), N), crown = new T.InstancedMesh(new T.ConeGeometry(2.2, 5, 7), lam(null, { color: '#2e7d32' }), N);
    const m4 = new T.Matrix4(); let n = 0;
    for (let k = 0; k < N * 20 && n < N; k++) {
      const x = -140 + rnd() * 400, z = -80 + rnd() * 480;
      if (!far(x, z, WALL + 6) || kept(x, z, 2)) continue;
      const sc = 0.8 + rnd() * 0.6;
      trunk.setMatrixAt(n, m4.makeScale(sc, sc, sc).setPosition(x, 1.2 * sc, z)); crown.setMatrixAt(n, m4.makeScale(sc, sc, sc).setPosition(x, 4.6 * sc, z)); n++;
    }
    trunk.count = crown.count = n; s.add(trunk, crown);
    const win = rep(canvasTex(32, 32, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 32, 32); g.fillStyle = '#b0bec5'; g.fillRect(8, 8, 16, 16); }), 1, 1);
    for (let k = 0, b = 0; k < 400 && b < 14; k++) {
      const x = -160 + rnd() * 440, z = -100 + rnd() * 520, w = 12 + rnd() * 16, h = 8 + rnd() * 24, d = 12 + rnd() * 12;
      if (!far(x, z, WALL + 24 + w) || kept(x, z, w)) continue;
      const t = win.clone(); t.needsUpdate = true; t.repeat.set(Math.round(w / 4), Math.round(h / 4));
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), lam(t, { color: ['#ffe0b2', '#e1f5fe', '#f8bbd0', '#dcedc8'][b % 4] })); m.position.set(x, h / 2, z); s.add(m); b++;
    }
    const glowT = radial([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,.7)'], [1, 'rgba(255,255,255,0)']]);
    // 道具箱：半透明的彩色問號方塊（規則位置 Q.kartBoxes），被吃掉時藏起來
    const boxTex = canvasTex(64, 64, (g) => {
      const gr = g.createLinearGradient(0, 0, 64, 64); gr.addColorStop(0, '#ff7043'); gr.addColorStop(0.5, '#ffd54f'); gr.addColorStop(1, '#4fc3f7');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(3, 3, 58, 58);
      g.fillStyle = '#fff'; g.font = '900 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 32, 35);
    });
    const boxGeo = new T.BoxGeometry(1.3, 1.3, 1.3), boxMat = new T.MeshBasicMaterial({ map: boxTex, transparent: true, opacity: 0.88 });
    const boxes = Q.kartBoxes.map((b) => { const m = new T.Mesh(boxGeo, boxMat); m.position.set(b.x, b.y + 1.1, b.z); s.add(m); return m; });
    const emo = (ic) => canvasTex(128, 128, (g) => { g.font = '96px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ic, 64, 72); });
    const ticketTex = canvasTex(96, 128, (g) => {
      g.fillStyle = '#fff'; g.fillRect(8, 8, 80, 112); g.strokeStyle = '#c62828'; g.lineWidth = 6; g.strokeRect(8, 8, 80, 112);
      g.fillStyle = '#c62828'; g.font = '900 48px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('罰', 48, 52);
      g.fillStyle = '#90a4ae'; for (const y of [88, 104]) g.fillRect(24, y, 48, 4);
    });
    const bubble = radial([[0, 'rgba(129,212,250,0)'], [0.72, 'rgba(129,212,250,.12)'], [0.9, 'rgba(225,245,254,.7)'], [1, 'rgba(129,212,250,0)']]);
    return { s, cam, cars: new Map(), pads, rampFx, underFx, glowT, h: null, shake: 0, boxes, peelT: emo('🍌'), ticketT: ticketTex, bubble, peels: [], tickets: [], pp: [], rings: [] };
  }
  function kartCar(K3, c) {
    const g = new T.Group(), spr = new T.Sprite(new T.SpriteMaterial({ transparent: true, alphaTest: 0.05, fog: true }));
    spr.center.set(0.5, 0.02); g.add(spr);
    const sh = new T.Mesh(new T.PlaneGeometry(2.6, 1.8).rotateX(-PI / 2), new T.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false })); sh.position.y = 0.06; g.add(sh);
    const fire = new T.Sprite(new T.SpriteMaterial({ map: K3.glowT, color: '#ff9100', blending: T.AdditiveBlending, depthWrite: false })), spark = new T.Sprite(new T.SpriteMaterial({ map: K3.glowT, blending: T.AdditiveBlending, depthWrite: false }));
    const shd = new T.Sprite(new T.SpriteMaterial({ map: K3.bubble, transparent: true, depthWrite: false })); shd.scale.setScalar(3.6);   // 護身公文：罩住車子的泡泡
    g.add(fire, spark, shd); K3.s.add(g);
    return { c, g, spr, sh, fire, spark, shd, h0: null, tilt: 0 };
  }
  function kartRender(st, t, dt, me) {
    const K3 = kart || (kart = kartBuild()), { s, cam } = K3, fs = st.fighters, KC = Q.KART, E = Q.BOSS.entry;
    // 跟拍自己的車（本機兩人：上下分割畫面）；看不到自己的車（觀戰、斷線）就跟第一名
    const follow = me.map((sl) => fs.find((f) => f.slot === sl)).filter(Boolean);
    if (!follow.length) follow.push(fs.find((f) => f.rank === 1) || fs[0]);
    const sw = st.intro > 0 ? Math.min(1, Math.max(0, (st.intro - E.count) / (E.fly + E.wait))) : 0;   // 開場字幕期間鏡頭從車頭繞到車尾
    K3.st = st;
    for (const p of K3.pads) { p.t.offset.y = (t * 1.2) % 1; p.arr.material.opacity = 0.9 + 0.1 * S(t * 10); }   // 箭頭往前流
    for (const r of K3.rampFx) {   // 跳台：跑馬燈往前跑、燈條變色、噴火閃動、探照燈換色
      r.bt.offset.y = 1 - (t * 2) % 1; r.led.material.color.setHSL((t * 0.5) % 1, 0.8, 0.7);
      for (const f of r.flames) f.scale.set(1.8 + Math.random() * 1.2, 2.6 + Math.random() * 1.6, 1);
      r.beams.forEach((b, k) => { b.material.color.setHSL((t * 0.3 + k * 0.5) % 1, 1, 0.6); b.scale.setScalar(2.6 + S(t * 6 + k * 3) * 0.8); });
    }
    const UX = K3.underFx;
    for (const b of UX.blink || []) b.visible = S(t * 7) > 0;   // 分隔島閃燈
    if (UX.train) { const x = (t % 28) * 22 - UX.RL; UX.train.position.x = x; UX.train.visible = x < UX.RL; }   // 火車每 28 秒過一班
    // 小粒子（起飛彩帶、落地塵土）、落地衝擊圈
    K3.pp = K3.pp.filter((q) => { q.life -= dt; if (q.life <= 0) { s.remove(q.sp); q.sp.material.dispose(); return false; } q.vy -= 14 * dt; q.sp.position.x += q.vx * dt; q.sp.position.y += q.vy * dt; q.sp.position.z += q.vz * dt; q.sp.material.opacity = Math.min(1, q.life * 2); return true; });
    K3.rings = K3.rings.filter((q) => { q.life -= dt; if (q.life <= 0) { s.remove(q.m); q.m.material.dispose(); return false; } const k = 1 - q.life / 0.6; q.m.scale.setScalar(1 + k * 5); q.m.material.opacity = (1 - k) * 0.8; return true; });
    for (const f of fs) {
      let o = K3.cars.get(f.slot);
      if (!o || o.c !== f.c) { if (o) s.remove(o.g); o = kartCar(K3, f.c); K3.cars.set(f.slot, o); }
      const gy = f.gy || 0, up = f.y - gy;   // 坡：整台車（含影子）放在路面高度，騰空另外加
      o.g.visible = !f.gone; o.g.position.set(f.x, gy, f.z);
      o.shd.visible = f.ksh > 0; if (o.shd.visible) { o.shd.position.y = 1.8; o.shd.material.opacity = f.ksh < 1.5 ? 0.5 + 0.5 * S(t * 20) : 1; }
      const wr = o.h0 === null || !(dt > 0) ? 0 : wrapA(f.h - o.h0) / dt; o.h0 = f.h;
      o.tilt += (Math.max(-0.18, Math.min(0.18, -wr * 0.06 - f.dr * 0.08)) - o.tilt) * Math.min(1, dt * 8);   // 轉彎、甩尾時車身往外傾
      o.spr.position.y = up + (f.v > 1 ? Math.abs(S(t * 18 + f.slot)) * 0.04 : 0);
      o.sh.scale.setScalar(Math.max(0.25, 1 - up * 0.15));
      // 跳台飛行：air 0→1 平滑（鏡頭、拉長用）；sq 彈簧（起飛拉長、落地壓扁）；空中拖一條光尾
      const fly2 = f.fly === 2 && !f.gone;
      o.air = (o.air || 0) + ((fly2 ? 1 : 0) - (o.air || 0)) * Math.min(1, dt * (fly2 ? 6 : 3));
      o.sqv = (o.sqv || 0) + (-(o.sq || 0) * 220 - (o.sqv || 0) * 14) * dt; o.sq = (o.sq || 0) + o.sqv * dt;
      if (!o.tr) { o.tr = Array.from({ length: 16 }, () => { const sp = new T.Sprite(new T.SpriteMaterial({ map: K3.glowT, color: '#b3e5fc', blending: T.AdditiveBlending, depthWrite: false, transparent: true })); sp.visible = false; s.add(sp); return { sp, age: 9 }; }); o.tri = 0; }
      if (fly2) { const q = o.tr[o.tri = (o.tri + 1) % o.tr.length]; q.age = 0; q.sp.position.set(f.x - S(f.h) * 1.2, f.y + 0.6, f.z - Cs(f.h) * 1.2); }
      for (const q of o.tr) { q.age += dt; q.sp.visible = q.age < 0.45; if (q.sp.visible) { const k = 1 - q.age / 0.45; q.sp.scale.setScalar(1.4 * k + 0.2); q.sp.material.opacity = k; } }
      o.vh = f.h + (f.spin > 0 ? (KC.spin - f.spin) * PI * 4 : 0);   // 打轉：看起來原地轉圈（換圖用這個方向）
      const fx = S(f.h), fz = Cs(f.h), fl = Math.max(0, f.boost) > 0;
      o.fire.visible = fl; if (fl) { o.fire.position.set(-fx * 1.3, up + 0.5, -fz * 1.3); o.fire.scale.setScalar(1.2 + Math.random() * 0.6); }
      o.spark.visible = !!f.dr; if (f.dr) { o.spark.material.color.set(f.dc >= KC.driftCharge ? '#ff6d00' : '#40c4ff'); o.spark.position.set(-fx * 1.1 + fz * f.dr * 0.8, 0.3, -fz * 1.1 - fx * f.dr * 0.8); o.spark.scale.setScalar(0.6 + Math.random() * 0.5); }
    }
    K3.boxes.forEach((m, j) => { m.visible = !(st.kb && st.kb[j] > 0); m.rotation.set(t * 0.7, t * 1.3 + j, 0); m.position.y = Q.kartBoxes[j].y + 1.1 + S(t * 3 + j) * 0.15; });
    const pool = (arr, n, tex, size) => { while (arr.length < n) { const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true })); sp.center.set(0.5, 0); sp.scale.setScalar(size); s.add(sp); arr.push(sp); } arr.forEach((sp, i) => { sp.visible = i < n; }); return arr; };
    pool(K3.peels, (st.kp || []).length, K3.peelT, 1.2).forEach((sp, i) => { const p = st.kp[i]; if (p) sp.position.set(p.x, p.y, p.z); });
    pool(K3.tickets, (st.kt || []).length, K3.ticketT, 1.1).forEach((sp, i) => { const p = st.kt[i]; if (p) { sp.position.set(p.x, p.y - 0.5, p.z); sp.material.rotation = S(t * 12 + i) * 0.4; } });
    const W = innerWidth, H = innerHeight, split = follow.length > 1, vh = split ? H / 2 : H;
    renderer.setScissorTest(split);
    follow.forEach((F, k) => {
      const o = K3.cars.get(F.slot), fwd = (o.hs = o.hs === undefined ? F.h : o.hs + wrapA(F.h - o.hs) * Math.min(1, dt * 5));   // 鏡頭方向慢一拍跟上車頭
      // 鏡頭跟著路面高度走，騰空只跟一半；跳台飛行時拉遠、拉高、跟足高度、視角放大 → 有飛起來的感覺
      const air = o.air || 0, a = fwd + PI * sw * sw, back = 6.4 + 6 * sw + 3.5 * air, up = 2.6 + 2.4 * sw + 1.4 * air, gy = F.gy || 0, cy = gy + (F.y - gy) * (0.6 + 0.35 * air);
      cam.position.set(F.x - S(a) * back, cy + up, F.z - Cs(a) * back);
      if (k === 0 && K3.shake > 0 && !CALM) { cam.position.x += (Math.random() - 0.5) * K3.shake; cam.position.y += (Math.random() - 0.5) * K3.shake; }
      cam.lookAt(F.x + S(fwd) * 3, cy + 1.1 - air * 0.6, F.z + Cs(fwd) * 3);
      cam.fov = 62 + Math.min(1.4, F.v / KC.vmax) * 8 + air * 12; cam.aspect = W / vh;
      if (k === 0) kartWind(air); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      for (const f of fs) {   // 每台車依「鏡頭在車的哪個方向」換圖
        const c = K3.cars.get(f.slot), rel = wrapA(Math.atan2(cam.position.x - f.x, cam.position.z - f.z) - (c.vh ?? f.h)), i = ((Math.round(rel / (PI / 4)) % 8) + 8) % 8, tex = kartTex(f.c, KV[i]), img = tex.image;
        c.spr.visible = !!(img && img.width);
        if (!c.spr.visible) continue;
        if (c.spr.material.map !== tex) { c.spr.material.map = tex; c.spr.material.needsUpdate = true; }
        const h = KH[KV[i]], w = h * img.width / img.height;
        const sq = Math.max(-0.3, Math.min(0.3, c.sq || 0));   // 起飛拉長、落地壓扁；空中輕輕晃
        c.spr.scale.set((KFLIP[i] ? -w : w) * (1 - sq * 0.6), h * (1 + sq), 1); c.spr.material.rotation = c.tilt * (i === 0 || i === 4 ? 1 : 0.5) + (c.air || 0) * S(t * 5 + f.slot) * 0.1;
      }
      if (split) { const y = k ? 0 : vh; renderer.setViewport(0, y, W, vh); renderer.setScissor(0, y, W, vh); }
      renderer.render(s, cam);
    });
    if (split) { renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H); }
    K3.shake = Math.max(0, K3.shake - dt * 2);
    // 名牌：單一畫面才畫（分割畫面兩台鏡頭位置不同）；名次＋名字，自己這隊用玩家色
    const layer = document.getElementById('tags'), seen = new Set();
    if (!split) for (const f of fs) {
      if (f.gone || follow.includes(f)) continue;
      const v = tmpV.set(f.x, f.y + 2.4, f.z).project(cam), d = Math.hypot(f.x - cam.position.x, f.z - cam.position.z);
      if (v.z > 1 || d > 90) continue;
      const key = 'k' + f.slot + ':' + f.c; seen.add(key);
      let el = tagEls.get(key);
      if (!el || !el.isConnected) { el = document.createElement('div'); el.className = 'tag'; el.style.setProperty('--pc', f.team === 0 ? Q.PCOLORS[f.slot] : '#546e7a'); el.style.setProperty('--pt', f.team === 0 ? Q.PTEXT[f.slot] : '#fff'); tagEls.set(key, el); layer.append(el); }
      const txt = `${f.rank} ${Q.nameOf(f.c)}`; if (el.textContent !== txt) el.textContent = txt;
      el.style.transform = `translate(${(v.x + 1) / 2 * W}px,${(1 - v.y) / 2 * H}px) translate(-50%,-100%)`;
    }
    for (const [k, el] of tagEls) if (!seen.has(k)) { el.remove(); tagEls.delete(k); }
  }
  const KEV = new Set(['kdrift', 'kboost', 'kwall', 'kjump', 'kland', 'kfin', 'kitem', 'kuse', 'khit', 'kblock', 'kbump']);
  let kartMe = [0];
  // 跳台飛行：畫面四周的速度線（只看自己的車）
  let windEl = null;
  function kartWind(a) {
    if (!windEl || !windEl.isConnected) { windEl = document.createElement('div'); windEl.className = 'kwind'; document.getElementById('fxLayer').append(windEl); }
    windEl.style.opacity = CALM ? 0 : (a * 0.9).toFixed(2);
  }
  const kpop = (str) => { const el = document.createElement('div'); el.className = 'kpop'; el.textContent = str; document.getElementById('fxLayer').append(el); setTimeout(() => el.remove(), 1200); };
  let ringG = null;
  const kBurst = (x, y, z, n, cs, sp) => {   // 往外噴的小亮片（K3.pp，render 裡跑重力、淡出）
    for (let i = 0; i < n; i++) {
      const m = new T.Sprite(new T.SpriteMaterial({ map: kart.glowT, color: cs[i % cs.length], transparent: true, depthWrite: false })), a = Math.random() * PI * 2, r = Math.random();
      m.scale.setScalar(0.35 + Math.random() * 0.3); m.position.set(x, y, z); kart.s.add(m);
      kart.pp.push({ sp: m, vx: Cs(a) * sp * r, vy: 3 + Math.random() * sp * 0.8, vz: S(a) * sp * r, life: 0.9 + Math.random() * 0.5 });
    }
  };
  const kRing = (x, y, z) => {
    ringG = ringG || new T.RingGeometry(0.6, 1, 32).rotateX(-PI / 2);
    const m = new T.Mesh(ringG, new T.MeshBasicMaterial({ color: '#fff8e1', transparent: true, depthWrite: false })); m.position.set(x, y + 0.08, z); kart.s.add(m); kart.rings.push({ m, life: 0.6 });
  };
  Q.kartFx = (e, mine) => {   // 卡丁車事件：撞牆震鏡頭（只震自己的）、落地揚塵；跳台起飛彩帶、落地衝擊圈＋大字
    if (!kart) return;
    if (e.k === 'kwall' && mine) kart.shake = 0.5;
    if (e.k === 'kland' && mine) kart.shake = Math.max(kart.shake, 0.2);
    if ((e.k === 'khit' || e.k === 'kbump') && mine) kart.shake = Math.max(kart.shake, e.k === 'khit' ? 0.5 : 0.3);
    const o = kart.cars.get(e.n), f = kart.st && kart.st.fighters.find((g) => g.slot === e.n);
    if (e.k === 'kjump' && f && f.fly === 2) {
      if (o) { o.sqv = (o.sqv || 0) + 5; o.ramp = 1; }
      kBurst(e.x, e.y + 0.5, e.z, 26, ['#ffd54f', '#ff4081', '#40c4ff', '#69f0ae'], 9);
      if (mine) { kart.shake = Math.max(kart.shake, 0.25); kpop('起飛！'); }
    }
    if (e.k === 'kland' && o) {
      o.sqv = (o.sqv || 0) - (o.ramp ? 7 : 3);
      if (o.ramp) { o.ramp = 0; kRing(e.x, e.y, e.z); kBurst(e.x, e.y + 0.2, e.z, 14, ['#bcaaa4', '#d7ccc8'], 4); if (mine) { kart.shake = Math.max(kart.shake, 0.45); kpop('完美落地！加速'); } }
    }
  };
  Q.render3d = (st, t, dt, me = [0]) => {
    if (!renderer) return;
    if (st.kart) { if (cv.style.transform) cv.style.transform = ''; kartMe = me; return kartRender(st, t, dt, me); }
    if (st.puz && (st.puz.ph === 'kai' || st.puz.ph === 'done')) return warpRender(t, dt);
    if (warp) warp.t0 = -1;
    if (st.frz > 0) { t = liveT; dt = 0; } else liveT = t;
    // 過場跟著規則的靜止狀態收掉（不另外計時：卡頓、線上延遲時也對得上）
    if (cutEl && !(st.frz > 0 && st.frzK !== 'hit')) { cutEl.remove(); cutEl = null; }
    if (cineEl && !(st.frz > 0 && st.frzK === 'hit')) { const v = cineEl.querySelector('video'); if (v) v.pause(); cineEl.remove(); cineEl = null; }
    lastSt = st; combos(st); spfx(st);   // 必殺過場：畫面整個停格（動作、特效、鏡頭都不動）
    const alive = [];
    for (const f of st.fighters) {
      const r = rigFor('f' + f.slot, f.c);
      const ko = f.out ? st.t - f.outT : 0;   // KO 後倒在地上 1.6 秒、最後半秒閃爍，然後消失
      const show = !f.out || (!f.gone && ko < KO_SHOW);
      if (!f.out) alive.push(f);
      if (!r) continue;
      r.root.visible = show;
      if (!show) continue;
      r.body.visible = !((f.inv > 0 || ko > KO_SHOW - 0.5) && Math.floor(t * 16) % 2);
      const x3 = X(f.x), y3 = Y(f.y);
      // 倒地角度：KO 躺著不起來；被必殺打飛時在空中往後仰，落地躺平，最後 0.2 秒爬起來
      const fall = f.out ? Math.min(1, ko * 5) : f.down > 0 ? Math.min(1, (Q.DOWN - f.down) * 8, f.down * 5) : f.kd ? 0.45 : 0;
      r.root.position.set(x3, y3 + fall * 0.25, Z(f.z));       // 躺下時抬高一點，身體不會陷進地板
      r.root.scale.setScalar(f.boss ? Q.BOSS.scale : 1);         // 魔王放大
      r.root.rotation.z = f.face * PI / 2 * fall;                // 往後倒（面向的反方向）
      animate(r, f, t, dt);
      placeBlob(r, x3, y3, 0);   // 全平面：影子一律在地上
      trails(r, f, x3, y3, dt);
      r.fx.shield.visible = f.block && !r.poses;
    }
    sweep();
    const g = st.gate, zs = st.zones || [], bossItems = [...(st.coins || []).map((c) => ({ ...c, k: 'coin', bz: 1 })),
      ...(g ? [{ k: 'gateA', x: g.ax, t: g.t, bz: 1 }, { k: 'gateB', x: g.bx, t: g.t, bz: 1 }] : []),
      ...zs.filter((z) => z.k === 'kgate').flatMap((z) => [{ k: 'gateQ', x: z.ax, t: z.life, bz: 1 }, { k: 'gateQ', x: z.bx, t: z.life, bz: 1 }]),
      ...(st.fighters || []).filter((f) => f.listen > 0 && !f.out).map((f) => ({ k: 'listen', x: f.x, y: f.y, z: f.z, bz: 1 }))];
    drawPool([...(st.projs || []), ...zs.filter((z) => z.k !== 'kgate'), ...bossItems], t, (o, it, tt) => (it.bz ? placeBoss : it.t0 !== undefined ? placeZone : placeProj)(o, it, tt));
    bossProps(st, t);
    tickFx(dt);
    fixedCam(dt);
    renderer.render(scene, camera);
    // 名牌
    const layer = document.getElementById('tags'), seen = new Set();
    for (const f of alive) {
      const key = f.slot + ':' + f.c; seen.add(key);
      let el = tagEls.get(key);
      if (!el || !el.isConnected) { el = document.createElement('div'); el.className = 'tag'; el.style.setProperty('--pc', Q.PCOLORS[f.slot]); el.style.setProperty('--pt', Q.PTEXT[f.slot]); tagEls.set(key, el); layer.append(el); }
      const txt = `${Q.label(f)} ${Q.nameOf(f.c)}`; if (el.textContent !== txt) el.textContent = txt;
      const v = tmpV.set(X(f.x), Y(f.y) + CH + 0.3, Z(f.z)).project(camera);
      el.style.transform = `translate(${(v.x + 1) / 2 * innerWidth}px,${(1 - v.y) / 2 * innerHeight}px) translate(-50%,-100%)`;
    }
    for (const [k, el] of tagEls) if (!seen.has(k)) { el.remove(); tagEls.delete(k); }
  };

  // ===== 大頭像（選單卡片、血量面板、結算）=====
  // 有表情組的角色（沛董）用表情圖，並依戰況換表情；其他角色從全身圖裁頭部
  const drawHead = (el, c, key) => {
    const g = el.getContext('2d'), n = el.width, F = faceImg[c];
    g.clearRect(0, 0, n, n);
    if (F && F[key || 'smile']) g.drawImage(F[key || 'smile'], 0, 0, n, n);
    else if (sprImg[c]) { const [hx, hy, hs] = Q.SPRITES[c].head; g.drawImage(sprImg[c], hx, hy, hs, hs, 0, 0, n, n); }
    el.dataset.face = key || 'smile';
  };
  Q.headEl = (c, size, key) => {
    if (c === Q.RND) {   // 選角的「？」
      const d = document.createElement('div'); d.className = 'head rnd'; d.textContent = '?';
      d.style.width = d.style.height = size + 'px'; d.style.fontSize = size / 2 + 'px';
      return d;
    }
    const el = document.createElement('canvas'); el.className = 'head';
    el.width = el.height = size * 2; el.style.width = el.style.height = size + 'px';
    Q.artReady.then(() => drawHead(el, c, key));
    return el;
  };
  // 戰況 → 表情（只有有表情組的角色會變）
  Q.faceKey = (f, st) => {
    if (st.over && st.winner === f.slot) return 'laugh';
    if (f.out || f.down > 0) return 'cry';
    const hurt = f.dmg / Q.hpMax(f);   // 被扣掉的血量比例
    if (f.stun > 0) return hurt > 0.5 ? 'cry' : 'shock';
    if (f.sp > 0) return 'smug';
    if (f.atk > 0) return 'angry';
    if (f.block) return 'annoyed';
    if (hurt >= 0.66) return 'scared';
    if (hurt >= 0.33) return 'pout';
    return 'smile';
  };
  Q.setFace = (el, c, key) => { if (faceImg[c] && el.dataset.face !== key) drawHead(el, c, key); };
  // 全身圖：選角卡用待機、結算畫面用歡呼（待機／揮手首頁就有，其他動作要等對戰圖）
  Q.bodyEl = (c, pose, h) => {
    const el = document.createElement('canvas'); el.className = 'body';
    (MENU_POSES.includes(pose) ? Q.artReady : Q.battleArt).then(() => {
      const P = poseTex[c] && poseTex[c][pose], img = P ? P.img : sprImg[c];
      if (!img) return;
      el.height = h * 2; el.width = Math.round(img.width * h * 2 / img.height);
      el.style.height = h + 'px'; el.style.width = (el.width / 2) + 'px';
      el.getContext('2d').drawImage(img, 0, 0, el.width, el.height);
    });
    return el;
  };
})(window.Q);
