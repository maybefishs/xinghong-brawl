window.Q = window.Q || {};
(function (Q) {
 const T = THREE;
 T.ColorManagement.legacyMode = false;
 const X = (x) => (x - 800) / 100, Y = (y) => (704 - y) / 100;
 const Z = (z = Q.ZC) => (Q.ZC - z) / 100;
 const PI = Math.PI, S = Math.sin, Cs = Math.cos;
 const CODE_VERSION = new URL(document.currentScript.src).searchParams.get('v') || '';
 const ART_VERSION = window.Q_ASSET_V || CODE_VERSION;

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

 const LITE = matchMedia('(pointer: coarse)').matches;
 const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
 const CH = 1.5;
 const sprTex = [], sprImg = [], poseTex = {}, faceImg = {};
 let artN = 0, artDone = 0;
 const bootEl = document.getElementById('boot');
 const loadImg = (url) => new Promise((ok) => {
  artN++;
  const img = new Image(), end = (v) => { if (bootEl && !bootEl.dataset.err) bootEl.textContent = `載入中… ${Math.round(++artDone / artN * 100)}%`; ok(v); };
  img.onload = () => end(img); img.onerror = () => end(null); img.crossOrigin = 'anonymous';
  img.src = ART_VERSION && url.startsWith('art/') ? url + '?v=' + ART_VERSION : url;
 });
 const toTex = (img) => { const t = new T.Texture(img); t.encoding = T.sRGBEncoding; t.anisotropy = 4; t.needsUpdate = true; return t; };
 const MENU_POSES = ['idle', 'wave'];
 const once = {}, failed = new Set();
 const loadOnce = (key, url, put) => url ? once[key] || (once[key] = loadImg(url).then((img) => { if (img) put(img); else failed.add(key); return !!img; })) : Promise.resolve(true);
 const loadPose = (c, k) => { const p = k !== 'stand' && Q.POSES?.[c]?.[k]; return loadOnce(`p${c}.${k}`, p && p.url, (img) => { (poseTex[c] = poseTex[c] || {})[k] = { tex: toTex(img), img, p }; }); };
 const loadFace = (c, k) => loadOnce(`f${c}.${k}`, Q.FACESET?.[c]?.[k], (img) => { (faceImg[c] = faceImg[c] || {})[k] = img; });
 const loadSprite = (c) => loadOnce(`s${c}`, Q.SPRITES[c]?.url, (img) => { sprImg[c] = img; sprTex[c] = toTex(img); });   // 單張全身圖：只在動作圖或笑臉缺的時候補
 Q.artReady = Promise.all(Q.CHARS.map((C, c) => Promise.all([...MENU_POSES.map((k) => loadPose(c, k)), loadFace(c, 'smile')])
  .then(() => (poseTex[c]?.idle && faceImg[c]?.smile) || loadSprite(c))));
 // 地圖背景圖：預設那張跟角色圖一起載完才進標題，其他張選到才下載
 const mapTex = {};
 const HORIZON = 2 / 3;
 const groundify = (img, g) => {
  const c = document.createElement('canvas'), w = c.width = img.width, h = c.height = img.height, x = c.getContext('2d');
  const gy = Math.round(g * h), top = Math.max(0, gy - Math.round(HORIZON * h)), dy = gy - top;
  x.drawImage(img, 0, top, w, dy, 0, 0, w, dy);
  x.drawImage(img, 0, gy, w, h - gy, 0, dy, w, h - dy);
  return c;
 };
 const mapLoad = (i) => mapTex[i] || (mapTex[i] = loadImg(Q.MAPS[i].url).then((img) => img && toTex(groundify(img, Q.MAPS[i].g))));
 let belleTex = null;
 Q.artReady = Promise.all([Q.artReady, mapLoad(Q.MAP0)]);
 const charOK = {}, charP = {};
 Q.charArt = (c) => {
  if (!Q.CHARS[c]) return Promise.resolve();
  cineAsset(Q.CHARS[c].id);
  if (charP[c]) return charP[c];
  for (const k of failed) delete once[k];
  failed.clear();
  return (charP[c] = Q.artReady.then(() => Promise.all([
   ...Object.keys(Q.POSES?.[c] || {}).map((k) => loadPose(c, k)),
   ...Object.keys(Q.FACESET?.[c] || {}).map((k) => loadFace(c, k)),
   Q.CHARS[c].sp !== 'pei' || loadPose(2, 'cheer').then((ok) => ok || loadSprite(2)),
   !Q.kitOf(c).s1.belle || loadOnce('belles', 'art/belles.webp', (img) => { belleTex = toTex(img); }),
  ])).then((ok) => {
   const bad = ok.includes(false);
   if (charOK[c] && !bad) dropRigs(c);
   charOK[c] = true;
   if (bad) delete charP[c];
  }));
 };
 const who = (cs) => cs.some((c) => !Q.CHARS[c]) ? Q.CHARS.map((C, i) => i) : cs;
 Q.artFor = (cs) => Promise.all(who(cs).map(Q.charArt));
 Q.artOK = (cs) => who(cs).every((c) => charOK[c]);
 const hasPoses = (c) => !!(poseTex[c] && poseTex[c].idle);
 const DARK_TINT = [0.42, 0.28, 0.58], SOFA_SEAT = 0.26;
 const BALLET = ['b0', 'b1', 'b2', 'b3', 'b4', 'b3', 'b2', 'b1'];
 const BALLET_FLIP = [1, 1, 1, 1, 1, -1, -1, -1];
 const coinTex = canvasTex(256, 256, (g) => {
  g.translate(128, 128);
  const gr = g.createRadialGradient(-32, -40, 8, 0, 0, 120); gr.addColorStop(0, '#fff6c2'); gr.addColorStop(0.45, '#ffd54f'); gr.addColorStop(1, '#ffa000');
  g.fillStyle = gr; g.strokeStyle = '#a65f00'; g.lineWidth = 12; g.beginPath(); g.arc(0, 0, 112, 0, 7); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(255,248,200,.9)'; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, 88, 0, 7); g.stroke();
  g.fillStyle = '#3e2400';
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 32, -8, 13, 19, 0, 0, 7); g.fill(); }
  g.fillStyle = '#fff';
  for (const s of [-1, 1]) { g.beginPath(); g.arc(s * 32 - 4, -16, 6, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(255,112,150,.6)';
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 60, 24, 18, 10, 0, 0, 7); g.fill(); }
  g.strokeStyle = '#3e2400'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.arc(0, 20, 16, PI * 0.15, PI * 0.85); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.ellipse(-56, -60, 24, 12, -PI / 4, 0, 7); g.fill();
 });
 const magicTex = canvasTex(512, 512, (g) => {
  g.translate(256, 256);
  const gr = g.createRadialGradient(0, 0, 40, 0, 0, 256); gr.addColorStop(0, 'rgba(255,236,150,.55)'); gr.addColorStop(0.7, 'rgba(176,120,255,.35)'); gr.addColorStop(1, 'rgba(176,120,255,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 256, 0, 7); g.fill();
  g.strokeStyle = '#ffd76a'; g.lineWidth = 8; for (const r of [232, 176, 96]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
  g.lineWidth = 4; for (let i = 0; i < 24; i++) { const a = i / 24 * PI * 2; g.beginPath(); g.moveTo(Cs(a) * 184, S(a) * 184); g.lineTo(Cs(a) * 224, S(a) * 224); g.stroke(); }
  g.fillStyle = '#ffd76a'; g.font = 'bold 40px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  '乾坎艮震巽離坤兌'.split('').forEach((ch, i) => { const a = i / 8 * PI * 2; g.fillText(ch, Cs(a) * 136, S(a) * 136); });
  g.font = '120px serif'; g.fillText('☯', 0, 6);
 });

 const filmTex = canvasTex(256, 256, (g) => {
  g.fillStyle = 'rgba(214,236,255,.42)'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineCap = 'round';
  for (const [x, w] of [[30, 10], [70, 4], [150, 14], [200, 5]]) { g.lineWidth = w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x - 90, 256); g.stroke(); }
  g.strokeStyle = 'rgba(150,200,240,.6)'; g.lineWidth = 4; for (const y of [24, 96, 168, 236]) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y + 8); g.stroke(); }
 });
 const textTex = {};
 const txtTex = (ch, color = '#ffd54f') => textTex[ch + color] || (textTex[ch + color] = canvasTex(128, 128, (g) => {
  g.font = '900 96px "Microsoft JhengHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 16; g.strokeStyle = '#23222e'; g.strokeText(ch, 64, 68); g.fillStyle = color; g.fillText(ch, 64, 68);
 }));
 const basic = (color, o) => new T.MeshBasicMaterial({ color, ...o });
 const lblCache = {};
 const lblTex = (txt, bg, fg = '#ffffff') => lblCache[txt + bg] || (lblCache[txt + bg] = canvasTex(256, 96, (g) => {
  g.fillStyle = '#23222e'; g.beginPath(); g.roundRect(4, 4, 248, 88, 44); g.fill();
  g.fillStyle = bg; g.beginPath(); g.roundRect(12, 12, 232, 72, 36); g.fill();
  g.font = '900 56px "Microsoft JhengHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = fg; g.fillText(txt, 128, 52, 216);
 }));
 const stampTex = canvasTex(128, 128, (g) => {
  g.strokeStyle = g.fillStyle = '#d32f2f'; g.lineWidth = 10; g.beginPath(); g.arc(64, 64, 54, 0, 7); g.stroke();
  g.font = '900 44px "Microsoft JhengHei", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('星', 64, 42); g.fillText('鴻', 64, 88);
 });

 const planeFor = (w, h, foot, mpp) => { const g = new T.PlaneGeometry(w * mpp, h * mpp); g.translate(0, h * mpp / 2 - foot * mpp, 0); return g; };
 const picMat = (tex, o) => new T.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.02, side: T.DoubleSide, depthWrite: false, ...o });

 function buildChar(c) {
  const root = new T.Group(), body = new T.Group(); root.add(body);
  let pic, poses = null, clones = null, magic = null, geo;
  if (hasPoses(c)) {
   const mpp = CH / Q.POSES[c].stand;
   poses = {};
   for (const [k, { tex, p }] of Object.entries(poseTex[c])) {
    if (/^b\d$/.test(k)) continue;
    const m = new T.Mesh(planeFor(p.w, p.h, p.foot, mpp), picMat(tex)); m.renderOrder = 2; m.visible = false; m.userData.face = p.face;
    body.add(m); poses[k] = m;
   }
   pic = poses.idle; geo = pic.geometry;
  }
  const BAL = ['b0', 'b1', 'b2', 'b3', 'b4'], own = hasPoses(c) && BAL.every((k) => poseTex[c][k]);
  const ALT = { b0: 'sp2', b1: 'attack', b2: 'sp3', b3: 'attack', b4: 'sp1' };
  if (hasPoses(c) && Q.CHARS[c].sp === 'ballet' && (own || Object.values(ALT).every((k) => poseTex[c][k]))) {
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
   const s = Q.SPRITES[c], mpp = CH / (s.h - 2 * s.foot), m = picMat(sprTex[c]), OV = 16;
   const [cx, cy] = s.crotch, ny = s.neck;
   const P3 = (px, py) => [(px - s.w / 2) * mpp, (s.h - s.foot - py) * mpp];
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
   const head = part(pic, 0, 0, s.w, ny + OV, cx, ny, 2.2);
   pic.remove(head); torso.add(head); head.position.sub(torso.position); head.userData.base = head.position.clone();
   pic.userData.joints = { legL, legR, torso, head }; pic.userData.mat = m;
  }
  const aura = new T.Mesh(new T.CylinderGeometry(0.62, 0.7, 2.1, 32, 1, true, PI / 2, PI), new T.MeshBasicMaterial({ map: auraTex, color: CH_COL[c], side: T.DoubleSide, ...add }));
  aura.position.set(0, 1.05, 0); aura.visible = false; aura.renderOrder = 1; root.add(aura);
  const blob = new T.Mesh(new T.PlaneGeometry(0.9, 0.36), new T.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
  blob.rotation.x = -PI / 2; root.add(blob);
  const film = { map: filmTex, transparent: true, depthWrite: false, side: T.DoubleSide };
  const fx = {
   shield: mesh(sph(0.95), new T.MeshStandardMaterial({ color: '#64b5f6', transparent: true, opacity: 0.3, roughness: 0.2, depthWrite: false }), root, 0, 0.8),
   swoosh: mesh(new T.TorusGeometry(0.55, 0.07, 6, 32, 2.4), basic(CH_COL[c], add), root, 0, 0.7, 0.3),
   wrapped: mesh(new T.CylinderGeometry(0.52, 0.48, 1.7, 24, 1, true), basic('#ffffff', film), root, 0, 0.82, 0.15),
   stamp: mesh(new T.PlaneGeometry(0.36, 0.36), basic('#ffffff', { map: stampTex, transparent: true, depthWrite: false }), root, 0, 0.75, 0.3),
  };
  fx.stamp.renderOrder = 3;
  const icons = Array.from({ length: 3 }, () => { const m = mesh(new T.PlaneGeometry(0.8, 0.3), basic('#ffffff', { transparent: true, depthWrite: false }), root); m.renderOrder = 4; return m; });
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
   const P2 = Q.POSES && Q.POSES[2], who = P2 && poseTex[2] && poseTex[2].cheer;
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
  const belles = Q.kitOf(c).s1.belle && belleTex ? Array.from({ length: 5 }, (_, i) => {
   const g = new T.PlaneGeometry(0.8, 0.8), uv = g.attributes.uv;
   for (let j = 0; j < uv.count; j++) uv.setX(j, (i + uv.getX(j)) / 5);
   const m = new T.Mesh(g, picMat(belleTex)); m.renderOrder = 3; m.visible = false; root.add(m); return m;
  }) : null;
  return { root, body, pic, poses, clones, magic, belles, blob, fx, P, icons, aura, c, squash: 0, wasGround: true, slide: false };
 }

 function poseName(r, f, t) {
  if (!f) return (t % 7) > 5.6 ? 'wave' : 'idle';
  if (f.sofa > 0 && r.poses && r.poses.sit) return 'sit';
  if (f.stun > 0 || f.out || f.down > 0) return 'hurt';
  if (f.sp > 0) {
   const s = Q.SP[Q.CHARS[r.c].sp];
   return 'sp' + Q.spPhase(s, s.t - f.sp);
  }
  if (f.sk > 0) return f.sk === 1 ? 'block' : 'charge';
  if (f.slide > 0) return 'slide';
  if (f.atk > 0) return r.slide ? 'slide' : 'attack';
  if (f.block) return 'block';
  if (!f.ground) return 'jump';
  if (Math.hypot(f.vx, f.vz || 0) > 40) return Math.floor(f.walk / 64) % 2 ? 'run' : 'walk';
  return 'idle';
 }

 function animate(r, f, t, dt) {
  const d = f ? f.face : 1, kind = Q.CHARS[r.c].sp;
  let bob = 0, lean = 0, sx = 1, sy = 1, ox = 0, red = 0, swoosh = -1, shrink = 1, lift = 0, nap = 0;
  const breathe = () => { sy = 1 + S(t * 3) * 0.015; sx = 1 / sy; };
  if (f) {
   if (f.ground && !r.wasGround) r.squash = 1; r.wasGround = f.ground;
   if (f.atk > 0 && !r.atkOn) r.slide = Math.abs(f.vx) > 260;
   r.atkOn = f.atk > 0;
  }
  r.squash = Math.max(0, r.squash - dt * 6);
  if (!f) breathe();
  else if (f.stun > 0) {
   lean = -0.3 + S(t * 40) * 0.08; red = Math.floor(t * 20) % 2 ? 0.55 : 0.2; sy = 0.96;
  } else if (f.sp > 0) {
   const s = Q.SP[kind], el = s.t - f.sp, pre = s.fire ? Math.min(1, el / s.fire) : 1;
   if (el < (s.fire || s.cast)) { sy = 1 - 0.06 * pre; sx = 1 + 0.04 * pre; lean = -0.12 * pre; }
   else { sy = 1.06 - Math.min(0.06, (el - (s.fire || s.cast)) * 0.3); lean = 0.15; }
   if (kind === 'ballet' && el > s.cast) { sy = 1 + S(t * 14) * 0.03; lean = 0; }
   if (kind === 'iching') { bob = 0.08 + S(t * 6) * 0.05; }
   const e3 = el - (s.t - s.ph[3]);
   if (e3 >= 0) { const k = e3 < 0.12 ? e3 / 0.12 * 1.4 : Math.max(1, 1.4 - (e3 - 0.12) * 3); shrink *= 1 + 0.25 * k * Math.min(1, f.sp / 0.2); lean = 0; }
   if (kind === 'incense' && !r.poses) {
    shrink = 1 - 0.4 * Math.min(1, el / 0.15); lift = 0.7 * Math.min(1, Math.max(0, (el - 0.15) / 0.3));
    if (el > 0.15 && el < 0.45) { lean = S(t * 30) * 0.12; }
   }
  } else if (f.sk > 0) {
   const s = Q.kitOf(r.c)['s' + f.sk], el = s.t - f.skT;
   if (f.nap > 0) { nap = Math.min(1, el / 0.15); }
   else if (s.fire === undefined) { const q = S(Math.min(1, el / s.t) * PI); sy = 1 + q * 0.1; sx = 1 - q * 0.05; }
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
  if (r.poses) {
   const want = r.poses[poseName(r, f, t)] || r.poses.idle;
   if (want !== r.pic) { r.pic.visible = false; r.pic = want; }
   r.pic.visible = true; native = want.userData.face || 1;
   lean *= 0.35; swoosh = -1; if (f && f.stun > 0) sy = 1;
   if (f && f.block) { sy = 1; sx = 1; }
  }
  const J = r.pic.userData.joints;
  if (J) { lean *= 0.5; ox *= 0.6; limbs(r, J, f, t, dt, kind); }
  sy *= 1 - r.squash * 0.16; sx *= 1 + r.squash * 0.12;
  if (f && f.sofa > 0 && r.poses && r.poses.sit) { lift = SOFA_SEAT; lean = 0; }
  if (nap) { lean = -PI / 2 * nap; lift = 0.3 * nap; ox = 0.7 * nap; }
  r.body.position.set(d * ox, bob + lift, 0.15);
  r.body.rotation.set(0, 0, -d * lean);
  r.body.scale.setScalar(shrink);
  r.pic.scale.set(d * native * sx, sy, 1);
  r.flash = Math.max(0, (r.flash || 0) - dt);
  const wash = r.flash > 0 ? 3 : 1;
  const dk = f && f.of !== undefined ? DARK_TINT : null;
  (r.pic.userData.mat || r.pic.material).color.setRGB(wash * (dk ? dk[0] : 1), wash * (1 - red) * (dk ? dk[1] : 1), wash * (1 - red) * (dk ? dk[2] : 1));
  const sw = r.fx.swoosh; sw.visible = swoosh >= 0;
  if (swoosh >= 0) { sw.position.x = d * (0.35 + ox); sw.rotation.set(0, d > 0 ? 0 : PI, -1.2 + swoosh * 2.6); sw.material.opacity = 1 - swoosh; }
  const wr = r.fx.wrapped; wr.visible = !!f && f.wrap > 0;
  if (wr.visible) { wr.rotation.y = t * 0.6; wr.scale.set(1 + S(t * 30) * 0.03, Math.min(1, (1.5 - f.wrap) * 8), 1); }
  props(r, f, t, d);
  status(r, f, t);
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
  if (r.clones) {
   const on = !!f && f.sp > 0 && kind === 'ballet', el = on ? Q.SP.ballet.t - f.sp : 0, cast = Q.SP.ballet.cast;
   const m0 = cast - Q.SP.ballet.ph[2];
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
 function limbs(r, J, f, t, dt, kind) {
  let lL = 0, lR = 0, tz = 0, hz = S(t * 2.1) * 0.03, tuck = 0;
  if (!f) { hz = S(t * 2.1) * 0.05; }
  else if (f.nap > 0) { /* 整個人躺平，四肢不動 */ }
  else if (f.stun > 0) { tz = 0.22 + S(t * 40) * 0.05; hz = 0.25; lL = 0.2; lR = -0.12; }
  else if (f.sp > 0) {
   const s = Q.SP[kind], el = s.t - f.sp, hit = s.fire || s.cast || 0.2;
   if (el < hit) { const q = el / hit; tz = 0.18 * q; hz = 0.1 * q; lL = -0.3 * q; lR = 0.3 * q; }
   else { tz = -0.3; hz = -0.12; lL = -0.45; lR = 0.5; }
  } else if (f.sk > 0) {
   const s = Q.kitOf(r.c)['s' + f.sk], el = s.t - f.skT;
   if (s.fire === undefined) { tz = 0.1; hz = 0.15; lL = -0.2; lR = 0.2; }
   else if (el < s.fire) { tz = 0.15; lL = -0.15; lR = 0.25; }
   else { tz = -0.28; hz = -0.1; lL = -0.4; lR = 0.45; }
  } else if (f.atk > 0) {
   const at = Q.kitOf(r.c).atk.t, el = at - f.atk, e = el < 0.06 ? el / 0.06 : el < at - 0.1 ? 1 : Math.max(0, (at - el) / 0.1);
   tz = -0.26 * e; hz = -0.08 * e; lL = -0.35 * e; lR = 0.45 * e;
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
  J.legL.scale.y = J.legR.scale.y = 1 - a.tuck;
  J.torso.position.y = J.torso.userData.base.y * (1 - a.tuck);
 }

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
 function auras(r, f, t) {
  const A = r.stFx || (r.stFx = (() => {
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
  if (tough && !A.muff.visible) A.on = t;
  A.muff.visible = tough;
  if (tough) {
   A.muff.scale.setScalar(pop(Math.min(1, (t - A.on) / 0.5)));
   A.notes.forEach((m, i) => {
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

 function props(r, f, t, d) {
  const P = r.P, kind = Q.CHARS[r.c].sp, s = Q.SP[kind], on = !!f && f.sp > 0, el = on ? s.t - f.sp : 0;
  for (const o of Object.values(P).flat()) o.visible = false;
  if (!on) return;
  const fire = s.fire || 0, k = Math.min(1, el / Math.max(0.01, fire)), drawn = !!r.poses;
  if (P.film) {
   P.film.visible = true;
   P.film.position.set(d * (0.45 + 0.9 * k), 0.85, 0.35); P.film.scale.set(0.3 + 2.4 * k, 0.6 + 0.4 * k, 1);
   P.film.material.opacity = el < fire ? 1 : Math.max(0, 1 - (el - fire) / (s.t - fire));
  }
  if (P.digits) P.digits.forEach((m, i) => {
   const a = i / 7 * PI * 2 + el * 4, rad = 0.6 + Math.min(1, el / 0.5) * 0.9;
   m.visible = true; m.position.set(Cs(a) * rad, 0.9 + S(a * 2 + t * 3) * 0.35, S(a) * rad * 0.5 + 0.2);
   m.scale.setScalar(el > fire ? Math.max(0, 1 - (el - fire) / (s.t - fire)) * 1.3 : 0.6 + k * 0.6);
  });
  if (P.jug && !drawn) {
   const g = P.jug; g.visible = true;
   g.scale.setScalar(0.7 + Math.min(1, el / 0.3) * 0.9);
   if (el < fire * 0.6) { g.position.set(d * 0.25, 1.05, 0.4); g.rotation.z = d * 2.2; }
   else { const q = Math.min(1, (el - fire * 0.6) / (fire * 0.4)); g.position.set(d * (0.25 + 0.4 * q), 1.05 - 0.15 * q, 0.4); g.rotation.z = d * (2.2 - 4.0 * q); }
  }
  if (P.horn && !drawn) {
   P.horn.visible = true; P.horn.position.set(d * 0.5, 1.12, 0.4); P.horn.rotation.set(0, 0, d > 0 ? PI / 2 : -PI / 2);
   P.horn.scale.setScalar(1 + (el > s.pop ? S(t * 40) * 0.08 : 0));
  }
  if (P.pei && el >= s.pop && f.px) {
   const u = Math.min(1, (el - s.pop) / 0.15), out = Math.min(1, f.sp * 6);
   P.pei.visible = true;
   P.pei.position.set(X(f.px) - X(f.x), Y(f.py) - Y(f.y) - (1 - u) * 1.2 - (1 - out) * 1.2, Z(f.pz) - Z(f.z) + 0.3);
   P.pei.scale.set(1 + S(t * 25) * 0.04, 1 + S(t * 25 + 1) * 0.06, 1); P.pei.rotation.z = S(t * 18) * 0.08;
  }
  if (P.table && !drawn) {
   P.table.visible = true; P.table.position.set(d * 0.1, 0, -0.05); P.table.scale.set(1, Math.min(1, el / 0.12), 1);
   P.pot.visible = el > 0.3; const q = Math.max(0, Math.min(1, (el - fire + 0.1) / 0.15));
   P.pot.position.set(d * (0.3 + 0.25 * q), 0.7 + 0.55 + 0.1 * q, 0.35); P.pot.rotation.z = -d * 2.0 * q;
  }
 }

 const BEAN = ['#8e2430', '#b39ddb', '#7cb342'];
 const flat = (geo) => { geo.rotateX(-PI / 2); return geo; };
 const MAKE = {
  spray:   () => mesh(sph(0.14), basic('#b3e5fc', { transparent: true, opacity: 0.75 })),
  sticker: () => mesh(new T.PlaneGeometry(0.3, 0.3), basic('#ffffff', { map: txtTex('貼', '#ff7043'), transparent: true, side: T.DoubleSide })),
  card:    () => { const g = new T.Group(); mesh(new T.BoxGeometry(0.24, 0.34, 0.01), mat('#7e57c2'), g); mesh(new T.PlaneGeometry(0.22, 0.22), basic('#ffffff', { map: txtTex('紫', '#ffd76a'), transparent: true }), g, 0, 0, 0.01); return g; },
  glare:   () => mesh(new T.BoxGeometry(0.6, 0.05, 0.05), basic('#ff5252')),
  bean:    () => mesh(sph(0.09), new T.MeshStandardMaterial({ color: '#8e2430', roughness: 0.4 })),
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
  makeup:  () => { const g = new T.Group(); mesh(new T.CylinderGeometry(0.06, 0.06, 0.2, 12), mat('#d4a537', { metalness: 0.6, roughness: 0.3 }), g, 0, -0.06); mesh(new T.CylinderGeometry(0.045, 0.05, 0.14, 12), mat('#e91e63'), g, 0, 0.1); return g; },
  late:    () => { const g = new T.Group();
   mesh(flat(new T.RingGeometry(0.9, 1, 48)), basic('#ff7043', { transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false }), g, 0, 0.03);
   mesh(flat(new T.CircleGeometry(1, 48)), basic('#ffab40', { transparent: true, opacity: 0.35, depthWrite: false }), g, 0, 0.02);
   const lb = mesh(new T.PlaneGeometry(1.2, 0.42), basic('#ffffff', { map: lblTex('慢半拍', '#8d6e63'), transparent: true, depthWrite: false }), g); lb.name = 'lb'; lb.renderOrder = 4; return g; },
  coin:    () => { const g = new T.Group();
   const A = { transparent: true, depthWrite: false };
   mesh(flat(new T.CircleGeometry(0.3, 32)), basic('#000000', { ...A, opacity: 0.28 }), g, 0, 0.01).name = 'sh';
   mesh(flat(new T.RingGeometry(0.48, 0.56, 48)), basic('#ffd54f', { ...A, opacity: 0.8, side: T.DoubleSide }), g, 0, 0.02).name = 'ring';
   const c = mesh(new T.PlaneGeometry(0.56, 0.56), basic('#ffffff', { ...A, map: coinTex, side: T.DoubleSide }), g, 0, 0.3); c.name = 'c'; c.renderOrder = 3;
   const s = new T.Sprite(sprMat(starTex, '#fff3b0')); s.name = 's'; s.material = s.material.clone(); g.add(s);
   return g; },
  gateA:   () => gateMesh('#e53935', 'A 扣 '+Math.round(Q.BOSS.gate.cut*100)+'% 血'),
  gateB:   () => gateMesh('#1e88e5', 'B 封技 '+Q.BOSS.gate.mute+' 秒'),
  listen:  () => {
   const g = new T.Group(), A = { transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide };
   const soft = new T.Sprite(sprMat(glowTex, '#9c4dcc')); soft.name = 'soft'; soft.material = soft.material.clone(); g.add(soft);
   for (let i = 0; i < 3; i++) mesh(new T.TorusGeometry(1, 0.03, 6, 64), basic('#ab47bc', { ...A }), g).name = 'w' + i;
   for (let i = 0; i < 6; i++) { const a = mesh(new T.TorusGeometry(0.22 + (i % 3) * 0.1, 0.028, 6, 20, PI * 0.55).rotateZ(-PI * 0.275), basic('#ce93d8', { ...A }), g); a.name = 'a' + i; }
   mesh(new T.RingGeometry(0.85, 1, 48).rotateX(-PI / 2), basic('#ce93d8', { ...A, opacity: 0.6 }), g).name = 'base';
   mesh(new T.PlaneGeometry(0.7, 0.7), basic('#ffffff', { map: txtTex('👂', '#ffffff'), transparent: true, depthWrite: false }), g).name = 'ear';
   return g;
  },
  gateQ:   () => gateMesh('#8e24aa', '？ 選一圈'),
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
 function gateMesh(col, txt) {
  const g = new T.Group();
  mesh(flat(new T.RingGeometry(0.88, 1, 48)), basic(col, { transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false }), g, 0, 0.03);
  const wall = mesh(new T.PlaneGeometry(1.9, 2.6), basic(col, { transparent: true, opacity: 0.28, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }), g, 0, 1.3); wall.name = 'wall';
  const lb = mesh(new T.PlaneGeometry(1.6, 0.6), basic('#ffffff', { map: lblTex(txt, col), transparent: true, depthWrite: false }), g, 0, 2.9); lb.renderOrder = 4;
  const n = mesh(new T.PlaneGeometry(1.60, 0.60), basic('#ffffff', { transparent: true, depthWrite: false }), g, 0, 3.47); n.name = 'n'; n.renderOrder = 4;
  return g;
 }
 function placeBoss(o, it, t) {
  if (it.k === 'coin') {
   const k = t * 4 + it.x, hop = Math.max(0, S(k)) * 0.12;
   o.position.set(X(it.x), Y(Q.GY), Z(it.z)); o.rotation.set(0, 0, 0);
   const c = o.getObjectByName('c'), s = o.getObjectByName('s'), ring = o.getObjectByName('ring');
   c.position.y = 0.3 + hop; c.rotation.set(0, S(t * 2.4 + it.x) * 0.6, S(k + PI / 2) * 0.12);
   c.scale.set(1 + (hop ? 0 : 0.08), 1 - (hop ? 0 : 0.08), 1);
   o.getObjectByName('sh').scale.setScalar(1 - hop * 2);
   ring.scale.setScalar(1 + S(t * 6) * 0.04); ring.material.opacity = 0.55 + 0.3 * Math.abs(S(t * 3));
   s.position.set(0.18, 0.5 + hop, 0.05); s.scale.setScalar(0.22 + 0.16 * Math.max(0, S(t * 5 + it.x)));
   o.visible = it.life > 2 || Math.floor(t * 10) % 2 === 0;
   return;
  }
  if (it.k === 'listen') {
   o.position.set(X(it.x), Y(it.y) + CH * 0.55, Z(it.z) + 0.2); o.scale.setScalar(CH * 0.62);
   const soft = o.getObjectByName('soft'); soft.scale.setScalar(2.4 + S(t * 5) * 0.12); soft.material.opacity = 0.35 + 0.1 * S(t * 6);
   for (let i = 0; i < 3; i++) { const w = o.getObjectByName('w' + i), q = (t * 0.9 + i / 3) % 1; w.scale.setScalar(1.6 - q * 1.1); w.material.opacity = Math.min(1, q * 4) * (1 - q) * 0.9; }
   for (let i = 0; i < 6; i++) {
    const a = o.getObjectByName('a' + i), s = i < 3 ? -1 : 1, q = (t * 1.1 + (i % 3) / 3) % 1;
    a.position.set(s * (1.5 - q * 1.2), 0.45, 0.3); a.rotation.set(0, 0, s > 0 ? 0 : PI); a.material.opacity = Math.min(1, q * 4) * (1 - q);
   }
   const base = o.getObjectByName('base'); base.position.y = -CH * 0.55 / (CH * 0.62) + 0.02; base.scale.set(1.1, 1, 0.55); base.material.opacity = 0.45 + 0.2 * S(t * 4);
   const ear = o.getObjectByName('ear'); ear.position.set(S(t * 2) * 0.08, 1.3 + S(t * 4) * 0.05, 0.4); ear.rotation.z = S(t * 3) * 0.15;
   return;
  }
  o.position.set(X(it.x), Y(Q.GY), Z(it.z));
  o.scale.setScalar(it.r ? it.r / 100 : 1);
  o.getObjectByName('wall').material.opacity = 0.22 + Math.abs(S(t * 4)) * 0.14;
  const n = o.getObjectByName('n'), sec = Math.ceil(it.t);
  const label = it.count === undefined ? sec + ' 秒' : sec + ' 秒 · ' + it.count + ' 人';
  if (n.userData.label !== label) { n.userData.label = label; n.material.map = lblTex(label, '#292131'); n.material.needsUpdate = true; }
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
  if (Math.random() < 0.7) glow(o.position, 1, col, 0.4, 0.28, 0.3);
  if (p.k === 'spray') o.scale.set(1.6 + S(t * 30) * 0.2, 0.8, 0.8);
  if (p.k === 'sticker') o.rotation.z = -dir * t * 14;
  if (p.k === 'card') { o.rotation.z = -dir * t * 10; o.rotation.y = 0.4; }
  if (p.k === 'bean') o.material.color.set(BEAN[Math.round((Math.abs(p.vx) - 600) / 120) % 3] || BEAN[0]);
  if (p.k === 'heart') o.scale.setScalar(1 + S(t * 16) * 0.12);
  if (p.k === 'taunt') o.rotation.z = S(t * 20) * 0.12;
  if (p.k === 'makeup') o.rotation.z = -dir * t * 12;
  if (p.k === 'qmark') { o.rotation.z = S(t * 18) * 0.3; o.scale.setScalar(1 + S(t * 12) * 0.1); }
 }
 function placeZone(o, z, t) {
  const x = X(z.x), y = Y(z.y), zz = Z(z.z), r = z.r / 100, left = z.t0 ? z.life / z.t0 : 1, fade = Math.min(1, z.life * 4);
  o.position.set(x, y + 0.02, zz + 0.1); o.scale.setScalar(1); o.rotation.set(0, 0, 0);
  if (z.k === 'ziwei') { o.scale.set(2 * r, 1, r); o.rotation.y = t * 1.2; o.material.opacity = fade; }
  if (z.k === 'event') {
   const ring = o.children[0], k = 1 + S(t * 10) * 0.04; ring.scale.set(r * k, 1, r * k / 2);
   const lb = o.getObjectByName('lb'); lb.position.set(0, 2.45 + S(t * 6) * 0.05, 0.2); lb.material.opacity = fade;
  }
  if (z.k === 'smoke') o.children.forEach((m, i) => {
   const a = i / 6 * PI * 2 + t * 0.6;
   m.position.set(Cs(a) * r * 0.55, 0.9 + S(t * 2 + i) * 0.25, S(a) * 0.4);
   m.scale.setScalar((0.9 + S(t * 3 + i * 2) * 0.15) * Math.min(1, (z.t0 - z.life) * 3) * fade);
  });
  if (z.k === 'late') {
   const q = 1 - left, [ring, fill, lb] = o.children;
   ring.scale.set(r, 1, r / 2); ring.material.opacity = 0.5 + 0.5 * Math.abs(S(t * (8 + q * 24)));
   fill.scale.set(r * q, 1, r * q / 2);
   lb.position.set(0, 0.6, 0.2); lb.rotation.z = S(t * 30) * 0.06;
   const who = lastSt && lastSt.fighters.find((f) => f.slot === z.o), tex = lblTex(who ? Q.kitOf(who.c, who.boss).s2.n || Q.CHARS[who.c].s2.n : '慢半拍', '#8d6e63');
   if (lb.material.map !== tex) { lb.material.map = tex; lb.material.needsUpdate = true; }
  }
  if (z.k === 'ai') {
   o.position.set(x, y + CH + 1.1, zz + 0.3);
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

 let renderer, scene, camera, cv;
 let viewWidth = 1, viewHeight = 1;
 const camPos = new T.Vector3(0, 3, 15), camLook = new T.Vector3(0, 1.4, 0);
 let shake = 0;

 let bgTex = null, mapWant = -1;
 Q.setMap = (i) => {
  if (!Q.okMap(i) || i === mapWant) return;
  mapWant = i;
  mapLoad(i).then((tex) => { if (mapWant === i && tex && scene) { bgTex = tex; scene.background = tex; } });
 };
 function fitBg() {
  if (!bgTex) return;
  const A = viewWidth / viewHeight, a = bgTex.image.width / bgTex.image.height;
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
  scene.background = new T.Color('#dfe6ee');
  scene.add(recv(new T.Mesh(new T.PlaneGeometry(40, 20).rotateX(-PI / 2), new T.ShadowMaterial({ opacity: 0.22 }))));
 }

 let parts = [], rings = [];
 const partGeo = new T.OctahedronGeometry(0.07), paperGeo = new T.PlaneGeometry(0.26, 0.34), ashGeo = new T.IcosahedronGeometry(0.06), dropGeo = new T.SphereGeometry(0.06, 8, 6);
 const paperMat = basic('#ffffff', { side: T.DoubleSide, map: canvasTex(64, 84, (g) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 84); g.fillStyle = '#9e9e9e'; for (let y = 14; y < 70; y += 12) g.fillRect(8, y, 48, 4);
  g.strokeStyle = '#e53935'; g.lineWidth = 4; g.beginPath(); g.arc(44, 64, 12, 0, 7); g.stroke();
 }) });
 const partMats = {};
 const partMat = (c) => partMats[c] || (partMats[c] = basic(c));
 const CAP = LITE ? 300 : 600;
 function burst(p, n, geo, color, speed, life, grav = 16, spread = 1) {
  life = fxLife(life); if (parts.length > CAP) n = Math.min(n, 3);
  for (let i = 0; i < n; i++) {
   const m = mesh(geo, typeof color === 'string' ? partMat(color) : color, scene, p.x, p.y, p.z); m.castShadow = false;
   m.userData = { v: new T.Vector3((Math.random() - 0.5) * speed * spread, Math.random() * speed * 0.8, (Math.random() - 0.5) * speed * 0.4), l: life, l0: life, g: grav };
   parts.push(m);
  }
 }
 const glowTex = radial([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.75)'], [0.6, 'rgba(255,255,255,.18)'], [1, 'rgba(255,255,255,0)']]);
 const starTex = canvasTex(256, 256, (g) => {
  g.translate(128, 128); g.fillStyle = '#fff';
  for (const a of [0, PI / 2]) { g.save(); g.rotate(a); g.beginPath(); g.moveTo(-128, 0); g.quadraticCurveTo(0, -12, 128, 0); g.quadraticCurveTo(0, 12, -128, 0); g.fill(); g.restore(); }
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 72); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 72, 0, 7); g.fill();
 });
 const auraTex = canvasTex(64, 256, (g) => {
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
 const CH_COL = ['#4fc3f7', '#ffb300', '#b388ff', '#ff5252', '#9ccc65', '#ff80ab', '#ffca28', '#ff8a65', '#9c4dcc'];
 Q.CH_COL = CH_COL;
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
 function shock(p, color, size, life = 0.3, flat = false) {
  life = fxLife(life);
  const m = new T.Mesh(ringGeo, new T.MeshBasicMaterial({ color, side: T.DoubleSide, ...add }));
  m.position.copy(p); if (flat) m.rotation.x = -PI / 2; m.renderOrder = 5; scene.add(m);
  m.userData = { l: life, l0: life, s: size, mat: true }; rings.push(m);
 }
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
 let punch = 0;
 let cutEl = null;
 function cutIn(c) {
  if (cutEl && cutEl.isConnected) return;
  const C = Q.CHARS[c], box = document.createElement('div'); box.className = 'cutin';
  box.style.setProperty('--cc', CH_COL[c]); box.style.setProperty('--d', Q.SUPER + 's');
  const band = document.createElement('div'); band.className = 'band';
  const w1 = Q.bodyEl(c, 'sp1', 512), w2 = Q.bodyEl(c, 'sp2', 512); w1.classList.add('w1'); w2.classList.add('w2');
  const txt = document.createElement('div'); txt.className = 'cuttxt';
  const sm = document.createElement('small'), bb = document.createElement('b');
  sm.textContent = Q.nameOf(c) + '・必殺技'; bb.textContent = C.spName; txt.append(sm, bb);
  box.append(band, w1, w2, txt);
  document.getElementById('fxLayer').append(box); cutEl = box;
 }

 function kaiCutIn(k) {
  const K = Q.KAI_CUT[k];
  if (!K || (cutEl && cutEl.isConnected)) return;
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); e.className = cls; if (txt) e.textContent = txt; return e; };
  const box = mk('div', 'kaicut'), art = mk('div', 'kcArt'), txt = mk('div', 'kcTxt');
  box.style.setProperty('--cc', CH_COL[Q.KAI]); box.style.setProperty('--d', Q.BOSS.cut + 's');
  art.append(Q.bodyEl(Q.KAI, K.pose, 512));
  txt.append(mk('b', '', K.n), mk('p', 'say', `「${K.say}」`), mk('p', 'mean', K.mean));
  if (K.info) txt.append(mk('p', 'mean info', K.info));
  box.append(art, txt);
  document.getElementById('fxLayer').append(box); cutEl = box;
  if (Q.sfx) Q.sfx('line');
 }

 const FX_SLOW = 3, FX_ADD = 1, BASIC_FX = new Set(['hit', 'sphit', 'down', 'getup', 'block', 'swing', 'jump', 'land', 'ko', 'leave', 'miss', 'whiff', 'slide', 'dodge']);
 let lifeK = 1;
 const fxLife = (l) => lifeK > 1 ? l * lifeK + FX_ADD : l;
 let cineEl = null; const cineMedia = {};
 const cineAsset = (id) => {
  const A = Q.CINE && Q.CINE[id]; if (!A) return null;
  if (!cineMedia[id]) {
   const m = document.createElement(A.video ? 'video' : 'img');
   if (A.video) Object.assign(m, { muted: true, playsInline: true, preload: 'auto' });
   m.src = A.video || A.img; m.className = 'cmedia'; cineMedia[id] = m;
  }
  return cineMedia[id];
 };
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
  const bb = document.createElement('b'), sm = document.createElement('small');
  bb.textContent = C.spName; sm.textContent = '命中！'; txt.append(bb, sm);
  box.append(txt);
  document.getElementById('fxLayer').append(box); cineEl = box;
 }
 let anims = [];
 function anim(o, life, upd, delay = 0) {
  o.traverse((m) => { m.castShadow = false; m.renderOrder = 6; });
  o.visible = !delay; scene.add(o); anims.push({ o, l: life, l0: life, d: delay, upd }); if (!delay) upd(o, 0, 0);
 }
 const addMat = (color, o) => new T.MeshBasicMaterial({ color, side: T.DoubleSide, ...add, ...o });
 const fade = (o, a) => o.traverse((m) => { if (m.material) m.material.opacity = a; });
 const ease = (q) => 1 - (1 - q) ** 3;
 const pop = (q, a = 0.18) => (q < a ? ease(q / a) * 1.15 : q < a * 1.6 ? 1.15 - 0.15 * (q - a) / (a * 0.6) : 1);
 function reticle(p, col) {
  const g = new T.Group(), m = addMat(col);
  g.add(new T.Mesh(new T.RingGeometry(0.42, 0.5, 40), m), new T.Mesh(new T.RingGeometry(0.08, 0.13, 20), m));
  for (let i = 0; i < 4; i++) { const a = i * PI / 2, b = new T.Mesh(new T.PlaneGeometry(0.06, 0.32), m); b.position.set(Cs(a) * 0.68, S(a) * 0.68, 0); b.rotation.z = a + PI / 2; g.add(b); }
  g.position.copy(p);
  anim(g, 0.55, (o, q) => { const k = Math.min(1, q / 0.5); o.scale.setScalar(2.4 - 1.6 * ease(k)); o.rotation.z = (1 - ease(k)) * PI; m.opacity = q < 0.7 ? 1 : (1 - q) / 0.3; });
 }
 function pillars(g0, col, r, n) {
  for (let i = 0; i < n; i++) {
   const a = i / n * PI * 2, m = new T.Mesh(new T.PlaneGeometry(0.32, 3.2).translate(0, 1.6, 0), addMat(col, { map: auraTex }));
   m.position.set(g0.x + Cs(a) * r, g0.y, g0.z + S(a) * r * 0.5);
   anim(m, 1.4, (o, q) => { o.scale.set(1 - q * 0.5, ease(Math.min(1, q * 4)), 1); o.material.opacity = q < 0.5 ? 0.9 : 0.9 * (1 - q) / 0.5; }, i * 0.04);
  }
 }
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
 const photoTex = canvasTex(200, 240, (g) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 200, 240); g.clearRect(16, 16, 168, 168);
  g.fillStyle = '#ec407a'; g.font = '900 34px "Microsoft JhengHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('♥ 讚 ♥', 100, 214);
 });
 function polaroid(p) {
  const m = new T.Mesh(new T.PlaneGeometry(1.3, 1.56), new T.MeshBasicMaterial({ map: photoTex, transparent: true, depthWrite: false, side: T.DoubleSide }));
  m.position.copy(p);
  anim(m, 1.5, (o, q) => { o.scale.setScalar(q < 0.12 ? 1.6 - q * 5 : 1); o.rotation.z = -0.18 * ease(Math.min(1, q * 3)); o.position.y = p.y + ease(q) * 0.9; o.material.opacity = q < 0.7 ? 1 : (1 - q) / 0.3; });
 }
 function hexFlash(p, col) {
  const m = new T.Mesh(new T.RingGeometry(0.7, 1, 6), addMat(col)); m.position.copy(p);
  anim(m, 0.4, (o, q) => { o.scale.setScalar(0.5 + ease(q) * 1.2); o.rotation.z = q * 0.8; o.material.opacity = 1 - q; });
 }
 function blast(p, g0) {
  glow(p, 14, '#ff7043', 1.6, 0.9, 0.8, -5, puffTex, false, 1.4); glow(p, 10, '#ffd54f', 2, 0.5, 0.5, -3);
  const m = new T.Mesh(new T.CircleGeometry(1, 32).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: '#3e2723', transparent: true, depthWrite: false }));
  m.position.set(g0.x, g0.y + 0.015, g0.z); m.scale.set(1.3, 1, 0.65);
  anim(m, 2.2, (o, q) => { o.material.opacity = 0.55 * (q < 0.1 ? q * 10 : (1 - q) / 0.9); });
 }
 const icons = (p, n, ch, col, speed, life, size) => glow(p, n, '#ffffff', speed, life, size, -1, txtTex(ch, col), false, 1);

 const SK_FX = {
  xin1: (at) => reticle(at(0), '#4fc3f7'),
  xin2: (at) => { flash(at(70), '#ffee58', 1.8, 0.14); burst(at(70), 12, paperGeo, '#ffee58', 7, 0.5, 8); },
  niu1: (at) => { flash(at(0, -40), '#ffd54f', 2, 0.16); icons(at(0, -60), 6, '♪', '#ffd54f', 3, 0.7, 0.4); },
  niu2: (at) => { burst(at(0, -60), 14, dropGeo, '#4fc3f7', 5, 0.6, 14, 1.2); },
  geng1: (at) => { glow(at(0), 16, '#ff80ab', 4, 0.7, 0.36, -2, starTex); icons(at(0, -40), 5, '♥', '#ff80ab', 3, 0.8, 0.35); },
  geng2: (at, g) => { pillars(g(0), '#b388ff', 2.2, 8); glow(g(0), 18, '#d1c4e9', 3, 0.9, 0.3, -2, starTex); },
  jing1: (at) => { glow(at(0, -40), 12, '#e1f5fe', 2, 1.0, 0.5, -1, puffTex, false, 0.4); },
  jing2: (at, g) => bigStamp(g(110)),
  ami1: (at) => { flash(at(0, -60), '#4fc3f7', 1.8, 0.16); burst(at(0, -60), 12, partGeo, '#4fc3f7', 6, 0.4, 4); },
  ami2: (at) => { glow(at(120), 20, '#bdbdbd', 3, 1.1, 0.8, -1, puffTex, false, 0.5); },
  xian1: (at) => { flash(at(50), '#ff80ab', 1.8, 0.14); icons(at(50), 8, '♥', '#ff4f8b', 4, 0.6, 0.32); },
  xian2: (at, g) => { flash(g(240), '#ffab40', 1.2, 0.16); },
  wen1: (at) => blackboard(at(150, -30)),
  wen2: (at, g) => { shock(g(0), '#ffb74d', 3.6, 0.6, true); for (const c of ['#ef5350', '#ffee58', '#66bb6a', '#42a5f5']) burst(at(0, -80), 5, paperGeo, c, 8, 1, 6); },
  qi1: (at) => { flash(at(0), '#ffffff', 1.6, 0.1); },
  kai1: (at) => { glow(at(0, -80), 16, '#ce93d8', 4, 0.6, 0.36, -1, starTex); icons(at(0, -100), 4, '?', '#ce93d8', 3, 0.8, 0.4); },
  kai2: (at) => { hexFlash(at(0), '#ce93d8'); },
  boss1: (at, g) => { shock(g(0), '#ce93d8', 2.8, 0.5, true); glow(g(0), 14, '#d7ccc8', 3, 0.6, 0.5, -1, puffTex, false, 0.2); },
  boss2: (at, g) => { flash(g(240), '#ce93d8', 1.2, 0.16); },
 };
 Q.fx = (e) => {
  if (!scene) return;
  if (KEV.has(e.k) || e.k.startsWith('kp_') || e.k.startsWith('kshop_')) { const mine = kartMe.includes(e.n); Q.kartFx(e, mine); if (mine && Q.sfx) Q.sfx(KSFX[e.k] || (e.k.startsWith('kp_') || e.k.startsWith('kshop_') ? 'kboost' : e.k), e); return; }
  lifeK = BASIC_FX.has(e.k) ? 1 : FX_SLOW;
  const p = new T.Vector3(X(e.x), Y(e.y), Z(e.z) + 0.4), z0 = p.z - 0.4;
  if (e.k === 'hit') {
   const kb = e.n | 0, big = kb > 900, r = nearestRig(p), att = atkOf(e), mine = !!att && fxMe.includes(att.slot), k = !att || mine ? 1 : 0.6, col = att ? CH_COL[att.c] : '#ffcc40';
   if (r) r.flash = 0.09;
   flash(p, '#fff6c8', (big ? 2.4 : 1.6) * k); if (att) flash(p, col, (big ? 2 : 1.3) * k, 0.18);
   shock(p, big ? '#ffd54f' : att ? col : '#ffffff', (big ? 2.2 : 1.3) * k, 0.25);
   glow(p, Math.round((10 + Math.min(14, kb / 60)) * k), col, 6, 0.35, 0.3, 4);
   burst(p, mine ? 6 : 3, partGeo, '#ffffff', 9, 0.3);
   if (att) slash(p, col, att.face || 1, k);
   dmgNum(e, att, mine);
   if (mine) stopT = Math.max(stopT, big ? 0.1 : 0.06);
   shake = Math.max(shake, Math.min(0.3, kb / 3000) * (mine || !att ? 1 : 0.5)); if (big && (mine || !att)) punch = 0.6;
  }
  if (e.k === 'block') { flash(p, '#90caf9', 1.2, 0.1); shock(p, '#64b5f6', 1.1, 0.2); glow(p, 6, '#90caf9', 4, 0.25, 0.22); }
  if (e.k === 'swing') { const r = nearestRig(p); if (r) ghost(r); }
  if (e.k === 'jump') glow(new T.Vector3(p.x, p.y + 0.05, z0 + 0.3), 5, '#d7ccc8', 1.2, 0.35, 0.4, -1, puffTex, false, 0.3);
  if (e.k === 'land') { glow(new T.Vector3(p.x, p.y + 0.08, z0 + 0.3), 8, '#d7ccc8', 2.2, 0.4, 0.45, -1, puffTex, false, 0.15); shock(new T.Vector3(p.x, p.y + 0.03, z0 + 0.2), '#ffffff', 0.9, 0.25, true); }
  if (e.k === 'sk') {
   const C = e.n && Q.CHARS[e.n.c] ? e.n.c : -1;
   if (C >= 0) {
    const col = CH_COL[C];
    popText(e.n.s, e.x, e.y - 140, 'skn', e.z);
    flash(p, col, 2, 0.16); glow(p, 10, col, 3.5, 0.4, 0.3, -2);
    const F = e.n.f || 1, own = SK_FX[e.n.b ? 'boss' + e.n.k : Q.CHARS[C].id + e.n.k];
    const s = Q.kitOf(C, !!e.n.b)['s' + e.n.k] || {}, rr = s.ring || (s.belle && s.belle.r);
    if (rr) decal(X(e.x), Z(e.z), rr / 100, rr / 200, col, true);
    if (s.box) { const back = -s.box[0], w = s.box[1]; decal(X(e.x + F * (w - back) / 2), Z(e.z), (w + back) / 200, 0.64, col, false); }
    if (own) own((dx, dy = 0) => new T.Vector3(X(e.x + F * dx), Y(e.y + dy), z0 + 0.4), (dx) => new T.Vector3(X(e.x + F * dx), Y(Q.GY) + 0.05, z0 + 0.2));
   }
  }
  const spC = Q.CHARS[e.n] ? e.n : -1;
  if (e.k === 'sp' && spC >= 0) cutIn(spC);
  if (e.k === 'kaicut') kaiCutIn(e.n);
  if (e.k === 'spcine') cine(e.n);
  if (e.k === 'cbend') comboEnd(e.n);
  if (e.k === 'spmiss') popText('miss', e.x, e.y, 'miss', e.z);
  if (e.k === 'spgo') {
   const c = spC;
   if (c >= 0) {
    const col = CH_COL[c];
    flash(p, col, 3.2, 0.24); flash(p, '#ffffff', 2, 0.16); shock(p, col, 3.4, 0.45); shock(p, '#ffffff', 2, 0.3);
    shock(new T.Vector3(p.x, p.y - 0.75, z0 + 0.2), col, 3.2, 0.5, true);
    glow(p, 30, col, 9, 0.6, 0.42, 2); glow(p, 12, '#ffffff', 6, 0.5, 0.4, 0, starTex);
    screenFlash(col); shake = Math.max(shake, 0.25); punch = 0.6;
   }
  }
  if (e.k === 'sp3') {
   const c = spC;
   if (c >= 0) {
    flash(p, '#ffffff', 3.6, 0.25); flash(p, CH_COL[c], 2.8, 0.3); shock(p, CH_COL[c], 4, 0.5); shock(p, '#ffffff', 2.6, 0.35);
    glow(p, 36, CH_COL[c], 8, 0.6, 0.42, 2); glow(p, 16, '#ffe082', 4, 0.6, 0.3, -2); glow(p, 14, '#ffffff', 7, 0.5, 0.4, 0, starTex);
    burst(p, 16, partGeo, '#ffe082', 10, 0.5); screenFlash(CH_COL[c]);
    punch = Math.max(punch, 0.8); shake = Math.max(shake, 0.18);
   }
  }
  if (e.k === 'sphit') {
   const col = CH_COL[e.n] || '#ffd54f', r = nearestRig(p);
   if (r) r.flash = 0.22;
   flash(p, '#ffffff', 2.6, 0.16); flash(p, col, 2.2, 0.24);
   shock(p, col, 2.6, 0.35); shock(p, '#ffffff', 1.6, 0.25);
   glow(p, 26, col, 8, 0.55, 0.38, 3); burst(p, 12, partGeo, '#ffe082', 11, 0.5);
   popText('重擊！', e.x, e.y - 60, 'stamp', e.z);
   shake = Math.max(shake, 0.35); punch = Math.max(punch, 0.8);
   impact(); stopT = Math.max(stopT, 0.14);
  }
  if (e.k === 'down') { glow(new T.Vector3(p.x, p.y + 0.1, z0 + 0.3), 12, '#d7ccc8', 2.6, 0.5, 0.5, -1, puffTex, false, 0.15); shock(new T.Vector3(p.x, p.y + 0.03, z0 + 0.2), '#ffffff', 1.4, 0.3, true); shake = Math.max(shake, 0.18); }
  if (e.k === 'armor') {
   const att = atkOf(e), mine = !!att && fxMe.includes(att.slot);
   flash(p, '#ffffff', 1.2, 0.1); shock(p, att ? CH_COL[att.c] : '#ffd54f', mine ? 1.6 : 1.2, 0.2);
   if (att) slash(p, CH_COL[att.c], att.face || 1, mine ? 0.9 : 0.55);
   dmgNum(e, att, mine); if (mine) stopT = Math.max(stopT, 0.05);
  }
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
  if (e.k === 'pose') { polaroid(new T.Vector3(p.x, p.y + 0.6, z0 + 0.6)); flash(p, '#ffffff', 3.2, 0.2); shock(p, '#ff80ab', 2.2, 0.35); glow(p, 14, '#ffffff', 5, 0.4, 0.34, 0, starTex); screenFlash('#ffffff'); popText('定格！', e.x, e.y - 100, 'stamp', e.z); }
  if (e.k === 'belle') { flash(p, '#ff80ab', 2.6, 0.2); shock(p, '#ff80ab', 2.8, 0.45); glow(p, 14, '#ffffff', 5, 0.4, 0.34, 0, starTex); popText('沛董佳麗團！', e.x, e.y - 100, 'stamp', e.z); popText('+20%', e.x, e.y - 20, 'skn', e.z); }
  if (e.k === 'peiname') popText('沛董', e.x, e.y, 'laugh', e.z);
  if (e.k === 'strip') { const C = ['#f48fb1', '#64b5f6', '#ce93d8', '#ffe082', '#ef5350', '#ffffff']; for (const c of C) burst(p, 5, paperGeo, c, 10, 1.1, 6); flash(p, '#ff8a65', 2.6, 0.2); shock(p, '#ff8a65', 2.6, 0.4); glow(p, 12, '#ffffff', 6, 0.4, 0.34, 0, starTex); screenFlash('#ff8a65'); popText('脫掉！', e.x, e.y - 60, 'stamp', e.z); shake = Math.max(shake, 0.2); }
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
  if (e.k === 'gatepay') {
   const { side, loss } = e.n;
   if (loss > 0) {
    popText('-' + Math.ceil(loss) + ' HP', e.x, e.y, 'stamp', e.z);
    flash(p, '#e53935', 1.6, 0.14);
   }
   if (side !== 'A') popText((side ? '' : '圈外 · ') + '封技', e.x, e.y - (loss > 0 ? 56 : 0), 'skn', e.z);
  }
  if (e.k === 'solved') { popText('破解！', e.x, e.y, 'stamp', e.z); screenFlash('#ffd54f'); burst(p, 20, partGeo, '#ffd54f', 10, 0.6); glow(p, 14, '#ffffff', 6, 0.5, 0.36, 0, starTex); }
  if (e.k === 'reflect') { hexFlash(p, '#ce93d8'); flash(p, '#ce93d8', 1.8, 0.14); popText('反彈', e.x, e.y - 40, 'miss', e.z); }
  if (e.k === 'broke') { flash(p, '#ffffff', 4, 0.25); shock(p, '#ce93d8', 3.2, 0.45); burst(p, 24, partGeo, '#e1bee7', 10, 0.6); screenFlash('#ce93d8'); popText('破陣！', e.x, e.y, 'stamp', e.z); shake = Math.max(shake, 0.25); }
  if (e.k === 'bossland') { shake = Math.max(shake, 0.5); punch = 0.6; flash(p, '#ffd23c', 3, 0.2); shock(new T.Vector3(p.x, p.y + 0.03, z0 + 0.2), '#ffd23c', 3.2, 0.5, true); glow(new T.Vector3(p.x, p.y + 0.08, z0 + 0.3), 18, '#d7ccc8', 4, 0.6, 0.6, -1, puffTex, false, 0.15); }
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
 function bossLine(s) {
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
  return el;
 }

 let fxMe = [], stopT = 0;
 const slashTex = canvasTex(256, 64, (g) => {
  const gr = g.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, 32); g.quadraticCurveTo(128, 8, 256, 32); g.quadraticCurveTo(128, 56, 0, 32); g.fill();
 });
 function slash(p, col, dir, k) {
  for (let i = 0; i < 2; i++) {
   const m = new T.Mesh(new T.PlaneGeometry(2.2 * k, 0.48 * k), addMat(col, { map: slashTex }));
   m.position.copy(p); m.rotation.z = i ? -0.55 * dir : 0.4 * dir;
   anim(m, 0.24, (o, q) => { o.scale.set(0.3 + ease(q) * 1.1, 1 - q * 0.7, 1); o.material.opacity = 1 - q; }, i * 0.04);
  }
 }
 const atkOf = (e) => (e.o === undefined || !lastSt ? null : lastSt.fighters.find((f) => f.slot === e.o));
 function dmgNum(e, att, mine) {
  if (!(e.d > 0)) return;
  const el = popText(String(e.d), e.x + (Math.random() - 0.5) * 64, e.y - 72, 'dmg' + (mine ? ' me' : ''), e.z);
  el.style.setProperty('--pc', att && !att.boss ? Q.PCOLORS[att.slot] : CH_COL[att ? att.c : 0]);
 }
 function impact() {
  if (CALM || !cv) return;
  cv.classList.add('impact'); setTimeout(() => cv.classList.remove('impact'), 70);
 }
 const ringTex = radial([[0, 'rgba(255,255,255,.12)'], [0.8, 'rgba(255,255,255,.3)'], [0.92, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]);
 const rectTex = canvasTex(128, 128, (g) => { g.fillStyle = 'rgba(255,255,255,.24)'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#fff'; g.lineWidth = 12; g.strokeRect(6, 6, 116, 116); });
 function decal(x, z, w, d, col, round) {
  const m = new T.Mesh(round ? new T.CircleGeometry(1, 48) : new T.PlaneGeometry(2, 2), addMat(col, { map: round ? ringTex : rectTex }));
  m.rotation.x = -PI / 2; m.position.set(x, 0.03, z);
  anim(m, 0.5, (o, q) => { const s = 0.85 + 0.15 * ease(Math.min(1, q * 4)); o.scale.set(w * s, d * s, 1); o.material.opacity = q < 0.15 ? q / 0.15 : (1 - q) / 0.85; });
 }
 const lockGeo = new T.RingGeometry(0.7, 0.86, 48).rotateX(-PI / 2);
 function lockRing(r, f, x3, st) {
  const on = f.spLock > 0 && !f.out;
  if (!r.lock) { if (!on) return; r.lock = new T.Mesh(lockGeo, new T.MeshBasicMaterial({ ...add, side: T.DoubleSide })); r.lock.renderOrder = 4; scene.add(r.lock); }
  r.lock.visible = on; if (!on) return;
  const by = st.fighters.find((x) => x.slot === f.spBy);
  r.lock.material.color.set(by ? CH_COL[by.c] : '#ffffff');
  r.lock.position.set(x3, 0.04, Z(f.z)); r.lock.scale.setScalar((f.boss ? Q.BOSS.scale : 1) * (1 + 0.08 * S(liveT * 12)));
  r.lock.material.opacity = Math.min(1, f.spLock * 3) * 0.9;
 }

 const CB_TIER = [[12, '神乎其技！'], [9, '超猛！'], [6, '漂亮！'], [4, '不錯！']];
 const cbTier = (n) => (CB_TIER.find(([k]) => n >= k) || [0, ''])[1];
 const comboEls = new Map();
 let lastSt = null;
 function comboEl(slot, st) {
  let el = comboEls.get(slot);
  if (!el || !el.isConnected) {
   const i = st.fighters.findIndex((f) => f.slot === slot), f = st.fighters[i];
   el = document.createElement('div');
   el.className = 'combo' + ((st.fighters.length <= 2 ? i % 2 === 1 : f && f.x > 800) ? ' R' : '');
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
 let spfxEl = null;
 function spfx(st) {
  const f = !(st.frz > 0) && st.fighters.find((x) => x.sp > 0 && !x.out);
  if (!f) { if (spfxEl) { spfxEl.remove(); spfxEl = null; } return; }
  if (!spfxEl || !spfxEl.isConnected) { spfxEl = document.createElement('div'); spfxEl.className = 'spfx'; document.getElementById('fxLayer').prepend(spfxEl); }
  const v = new T.Vector3(X(f.x), Y(f.y - 100), Z(f.z)).project(camera);
  spfxEl.style.setProperty('--cc', CH_COL[f.c]);
  spfxEl.style.setProperty('--x', ((v.x + 1) * 50).toFixed(1) + '%'); spfxEl.style.setProperty('--y', ((1 - v.y) * 50).toFixed(1) + '%');
 }
 function screenFlash(color) {
  if (CALM) return;
  const el = document.createElement('div'); el.className = 'sflash'; el.style.setProperty('--cc', color);
  document.getElementById('fxLayer').append(el); setTimeout(() => el.remove(), 400);
 }

 Q.gfx = 0; Q.GFX = [1, .8, .66, .55];
 const pixelRatio = () => Math.min(devicePixelRatio, LITE ? 1.25 : 1.75) * Q.GFX[Q.gfx];
 Q.init3D = (canvas) => {
  cv = canvas;
  renderer = new T.WebGLRenderer({ canvas, antialias: !LITE, alpha: true });
  renderer.setPixelRatio(pixelRatio());
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = LITE ? T.PCFShadowMap : T.PCFSoftShadowMap;
  scene = new T.Scene();
  scene.fog = new T.Fog('#e4ecfa', 35, 90);
  camera = new T.PerspectiveCamera(38, 16 / 9, 0.1, 200);
  env();
  const fit = () => {
   const w = canvas.clientWidth, h = canvas.clientHeight;
   if (!w || !h) return;
   const ratio = pixelRatio();
   if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio);
   if (w === viewWidth && h === viewHeight) return;
   viewWidth = w; viewHeight = h;
   renderer.setSize(w, h, false);
   camera.aspect = w / h;
   camera.updateProjectionMatrix();
  };
  addEventListener('resize', fit);
  Q.onGfx = fit;
  new ResizeObserver(fit).observe(canvas);
  fit();
 };

 const rigs = new Map(); Q._rigs = rigs; Q._cam = () => camera;
 let artOK = false; Q.artReady.then(() => { artOK = true; });
 function rigFor(key, c) {
  if (!artOK || !(sprTex[c] || hasPoses(c))) return null;
  if (!key.startsWith('menu') && !charOK[c]) { Q.charArt(c); return null; }
  const id = key + ':' + c;
  let r = rigs.get(id);
  if (!r) { r = buildChar(c); rigs.set(id, r); scene.add(r.root); }
  r.used = true; return r;
 }
 function dropRigs(c) {
  for (const [id, r] of rigs) if (r.c === c && !id.startsWith('menu') && !id.startsWith('mdoll:')) { scene.remove(r.root); if (r.lock) scene.remove(r.lock); rigs.delete(id); }
 }
 const sweep = () => { for (const r of rigs.values()) { if (!r.used) { r.root.visible = false; if (r.lock) r.lock.visible = false; } r.used = false; } };
 const tmpV = new T.Vector3();
 function moveCam(px, py, dist, dt) {
  camPos.lerp(tmpV.set(px, py + 1.9, dist - punch), Math.min(1, dt * 3)); punch = Math.max(0, punch - dt * 4);
  camLook.lerp(tmpV.set(px, py, 0), Math.min(1, dt * 3));
  camera.position.copy(camPos);
  if (CALM || LITE) shake = punch = 0;
  if (shake > 0 && dt > 0) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; shake = Math.max(0, shake - dt * 1.5); }
  camera.lookAt(camLook);
  fitBg();
 }
 function tickFx(dt) {
  parts = parts.filter((m) => {
   const u = m.userData; u.l -= dt; if (u.l <= 0) { scene.remove(m); if (u.own) m.material.dispose(); return false; }
   const q = u.l / (u.l0 || 0.45);
   if (u.spr) {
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

 Q.clearFx = () => {
  if (cineEl) { cineEl.remove(); cineEl = null; }
  comboEls.clear(); spfxEl = null;
  for (const a of [parts, rings, ghosts]) for (const m of a) m.userData.l = 0;
  for (const a of anims) { a.l = 0; a.d = 0; }
  tickFx(0); shake = punch = stopT = 0;
  document.getElementById('fxLayer').replaceChildren();
 };

 const FOV = 38, BACK = 0.70, FRONT = 0.96;
 let camAspect = 0; const bPos = new T.Vector3(), bLook = new T.Vector3();
 const camSolve = () => {
  const A = viewWidth / viewHeight; if (A === camAspect) return; camAspect = A;
  const t = Math.tan(FOV / 2 * PI / 180), F = Q.FLOOR, half = (F.x1 - F.x0) / 200 + 0.3, depth = (F.z1 - F.z0) / 100;
  let best = null;
  for (let deg = 2; deg < 60; deg += 0.25) {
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
  if (CALM) shake = punch = 0;
  let tf = '';
  if (dt > 0 && (shake > 0 || punch > 0)) {
   tf = `translate(${((Math.random() - 0.5) * shake * 40).toFixed(1)}px,${((Math.random() - 0.5) * shake * 40).toFixed(1)}px) scale(${(1 + punch * 0.03).toFixed(3)})`;
   shake = Math.max(0, shake - dt * 1.5); punch = Math.max(0, punch - dt * 4);
  }
  if (cv.style.transform !== tf) cv.style.transform = tf;
 }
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
   const big = el >= Q.SP[Q.CHARS[r.c].sp].t - Q.SP[Q.CHARS[r.c].sp].ph[3] ? 1.5 : 1;
   au.scale.set(k * big * (1 + S(el * 30) * 0.06), k * big, k * big); au.material.opacity = Math.min(1, 0.7 * k * big);
   if (Math.random() < dt * 40) glow(new T.Vector3(x3 + (Math.random() - 0.5) * 0.9, y3 + Math.random() * 0.4, r.root.position.z + 0.3), 1, CH_COL[r.c], 1.2, 0.6, 0.22, -4);
  }
 }

 const rayV = new T.Vector3(), MENU_Z = 0.93;
 const screenX = (px, z = MENU_Z) => {
  rayV.set(px / viewWidth * 2 - 1, -0.35, 0.5).unproject(camera).sub(camera.position);
  return camera.position.x + rayV.x * (z - camera.position.z) / rayV.z;
 };
 const menuDoll = {}, bubCache = {}, menuActors = [];
 Q._menuActors = menuActors;
 const ARGUES = [
  ['又修圖！', '哪有！'], ['豆花翻了！', '賠我！'], ['別搶鏡頭！', '我最紅！'],
  ['補件重寫！', '不要啊！'], ['再喝一杯！', '會醉啦！'], ['算命不準！', '明明超準！'],
  ['少偷懶！', '我打醬油！'], ['給我包膜！', '別黏我！'], ['💢吵屁！', '⚡單挑啊！'],
 ];
 const QUIPS = {
  idle: ['好無聊～', '今天開局？', '喝豆花～', '嗨！'],
  run: ['衝啊！', '讓開！', '咻～'],
  jump: ['耶！', '看我！', '起飛！'],
  flip: ['誰轉螢幕啦！', '哇啊要摔了！', '飛起來了！', '頭好暈！', '抓緊啊！'],
  tilt: ['斜掉了啦！', '煞不住！', '要滑下去了！'],
  shake: ['地震啦！', '別搖我！', '救命啊！'],
  scare: ['嚇死我了！', '誰戳我！', '哇啊！'],
  fling: ['別推我啦！', '哎喲摔倒了！'],
  bump: ['喂撞到我了！', '保齡球喔！'],
  bolt: ['不要抓我！💦', '快逃啊！'],
  rage: ['不要一直戳啦！💢', '再點我要告你！'],
 };
 const SIGN_LINES = {
  xin: '免費幫你包膜！', niu: '來乾一杯啊！', geng: '紫微說你會贏！', jing: '這個要補件喔！',
  ami: '別吵我在打醬油～', xian: '來碗手工豆花！', wen: '活動王登場！', qi: '記得開美顏拍我！',
 };
 const tiltG = { x: 0, z: 0 }, menuBox = { left: 320, right: 800, k: 1 };
 const IOS_DEV = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
 const gSign = IOS_DEV ? -1 : 1;
 const getAng = () => {
  const a = screen.orientation?.angle;
  if (Number.isFinite(a)) return ((a % 360) + 360) % 360;
  const w = window.orientation;
  return Number.isFinite(w) ? ((w % 360) + 360) % 360 : 0;
 };
 let prevAng = getAng(), prevWide = innerWidth > innerHeight, shakeCd = 0, rrCd = 0, lastAcc = null;
 let lastGenAt = -9999, lastDmAt = -9999, lastGyroAt = -9999, lastAbsDoAt = -9999, lastOriA = null, lastOriT = 0;
 let permDone = false, permBusy = false, genGravRun = false, genGyroRun = false, genEpoch = 0, gravTimer = 0, wakeTimer = 0;
 let lastKickAt = -9999, lastWakeAt = -9999, kicks = 0, tiltArmed = true, upsideArmed = true, diagOn = false, diagT = 0, biBase = '';
 const genSensors = [];
 const sDiag = { src: '', perm: '', err: '', gR: 0, gUp: 0, n: 0, gs: 0, ac: 0, gy: 0, dm: 0, do_: 0, rDm: 0, rDo: 0, rGs: 0, act: '' };
 const mapMotionG = (ax, ay, ang, sgn = gSign) => {
  const sx = sgn * ax, sy = sgn * ay;
  return ang === 90 ? [sy, sx] : ang === 270 ? [-sy, -sx] : ang === 180 ? [sx, -sy] : [-sx, sy];
 };
 Q._mapMotionG = mapMotionG;
 try { navigator.permissions?.query?.({ name: 'accelerometer' }).then((r) => { sDiag.perm = r.state; r.onchange = () => { sDiag.perm = r.state; }; }).catch(() => {}); } catch {}
 const menuVis = () => { const el = document.getElementById('title'); return el && !el.hidden && menuActors.length > 0; };
 const flingAll = (dir, lines, jump = false) => {
  if (!menuVis()) return;
  for (const a of menuActors) {
   a.st = 'tumble'; a.who = -1; a.tm = rr(0.9, 1.4);
   a.vx = jump ? rr(-2.2, 2.2) : dir * rr(5.2, 8.2);
   a.vz = jump ? rr(-0.8, 0.8) : rr(-0.6, 0.6);
   a.vy = jump ? rr(3.6, 5.2) : rr(2.0, 3.6);
   a.vrot = -(a.vx >= 0 ? 1 : -1) * rr(7, 12);
   if (Math.random() < 0.72) setSay(a, pick(lines), '#ff5252', 1.35);
  }
 };
 const applyG = (gR, gUp, src) => {
  tiltG.x = Math.abs(gR) > 1.05 ? Math.max(-2.2, Math.min(2.2, Math.sign(gR) * (Math.abs(gR) - 1.05) / 2.8)) : 0;
  tiltG.z = 0;
  sDiag.src = src; sDiag.gR = +gR.toFixed(2); sDiag.gUp = +gUp.toFixed(2); sDiag.n++;
  if (gUp > -1.5) upsideArmed = true;
  else if (upsideArmed && rrCd <= 0 && gUp < -5.5) { upsideArmed = false; rrCd = 0.9; flingAll(gR >= 0 ? 1 : -1, QUIPS.flip, true); return; }
  if (Math.abs(tiltG.x) < 0.35) tiltArmed = true;
  else if (tiltArmed && rrCd <= 0 && Math.abs(tiltG.x) >= 0.68) { tiltArmed = false; rrCd = 0.55; flingAll(tiltG.x > 0 ? 1 : -1, QUIPS.tilt); }
 };
 const applyTiltDeg = (gx) => {
  let v = gx || 0;
  if (v > 90) v = 180 - v; else if (v < -90) v = -180 - v;
  tiltG.x = Math.abs(v) > 8 ? Math.max(-2.2, Math.min(2.2, Math.sign(v) * (Math.abs(v) - 8) / 22)) : 0;
  tiltG.z = 0;
  sDiag.src = 'DO'; sDiag.gR = +(Math.sin(v * PI / 180) * 9.81).toFixed(2); sDiag.n++;
  if (Math.abs(tiltG.x) < 0.35) tiltArmed = true;
  else if (tiltArmed && rrCd <= 0 && Math.abs(tiltG.x) >= 0.68) { tiltArmed = false; rrCd = 0.55; flingAll(tiltG.x > 0 ? 1 : -1, QUIPS.tilt); }
 };
 Q._menuTilt = (deg) => applyTiltDeg(deg);
 Q._sensorDiag = () => ({ ...sDiag, ang: getAng(), tiltX: +tiltG.x.toFixed(2), secure: !!window.isSecureContext });
 const showDiag = (el) => {
  const b = el || document.getElementById('buildInfo');
  if (!b) return;
  if (!biBase) biBase = b.textContent;
  const ver = biBase.split('　')[0], p = sDiag.perm ? ` p:${sDiag.perm}` : '', er = sDiag.err && !sDiag.n ? ` ${sDiag.err}` : '';
  b.textContent = sDiag.n
   ? `${ver}｜${sDiag.src} g=${sDiag.gR}/${sDiag.gUp} a=${getAng()} n=${sDiag.n}${p}`
   : `${ver}｜無訊號 a=${getAng()}${p} r:${sDiag.rDm}/${sDiag.rDo}/${sDiag.rGs} act:${sDiag.act || 0} f:${document.hasFocus() ? 1 : 0}${er}`;
 };
 const onOri = () => {
  const ang = getAng(), wide = innerWidth > innerHeight;
  const da = ((ang - prevAng + 540) % 360) - 180;
  const flip = wide !== prevWide;
  prevAng = ang; prevWide = wide;
  if ((da || flip) && rrCd <= 0) { rrCd = 0.9; flingAll(da >= 0 ? 1 : -1, QUIPS.flip); }
 };
 const onTilt = (e) => {
  sDiag.rDo++;
  const now = performance.now();
  if (now - lastGenAt < 1500 || now - lastDmAt < 1500) return;
  if (!menuVis() || e.gamma == null || e.beta == null) { tiltG.x = tiltG.z = 0; return; }
  if (e.type === 'deviceorientationabsolute') lastAbsDoAt = now;
  else if (now - lastAbsDoAt < 1500) return;
  sDiag.do_++;
  const ang = getAng();
  const gx = ang === 90 ? e.beta : ang === 270 ? -e.beta : ang === 180 ? -e.gamma : e.gamma;
  applyTiltDeg(gx);
  if (Number.isFinite(e.alpha)) {
   if (lastOriA != null && now - lastOriT < 250 && rrCd <= 0) {
    const da = ((e.alpha - lastOriA + 540) % 360) - 180;
    if (Math.abs(da) > 26) { rrCd = 0.75; flingAll(da < 0 ? 1 : -1, QUIPS.flip); }
   }
   lastOriA = e.alpha; lastOriT = now;
  }
 };
 const onMotion = (e) => {
  sDiag.rDm++;
  if (!menuVis()) { lastAcc = null; tiltG.x = tiltG.z = 0; return; }
  const now = performance.now(), ang = getAng();
  const la = e.acceleration, ag = e.accelerationIncludingGravity, rrR = e.rotationRate;
  if (now - lastGenAt >= 1500 && ag && Number.isFinite(ag.x) && Number.isFinite(ag.y)) {
   const ax = ag.x, ay = ag.y, az = ag.z || 0;
   if (Math.hypot(ax, ay, az) > 2.5) {
    lastDmAt = now; sDiag.dm++;
    const [gR, gUp] = mapMotionG(ax, ay, ang);
    applyG(gR, gUp, 'DM');
   }
  }
  if (now - lastGyroAt >= 1500 && rrCd <= 0 && rrR) {
   const rA = rrR.alpha || 0, rB = rrR.beta || 0, rG = rrR.gamma || 0;
   if (Math.abs(rA) > 75) { rrCd = 0.75; flingAll(rA < 0 ? 1 : -1, QUIPS.flip); return; }
   if (Math.hypot(rB, rG) > 130) { rrCd = 0.75; flingAll(rA <= 0 ? 1 : -1, QUIPS.flip, true); return; }
  }
  if (shakeCd > 0) return;
  let hit = false;
  if (la && Number.isFinite(la.x)) hit = Math.hypot(la.x, la.y || 0, la.z || 0) > 15;
  else if (ag && Number.isFinite(ag.x) && Math.hypot(ag.x, ag.y || 0, ag.z || 0) > 2.5) {
   if (lastAcc) hit = Math.hypot(ag.x - lastAcc[0], (ag.y || 0) - lastAcc[1], (ag.z || 0) - lastAcc[2]) > 20;
   lastAcc = [ag.x, ag.y || 0, ag.z || 0];
  }
  if (hit) { shakeCd = 1.2; flingAll(0, QUIPS.shake, true); }
 };
 const stopGenSensors = () => {
  genEpoch++; clearTimeout(gravTimer); gravTimer = 0;
  for (const s of genSensors) { try { s.stop(); } catch {} }
  genSensors.length = 0; genGravRun = false; genGyroRun = false; sDiag.act = '';
 };
 const startGravStage = (stage, epoch) => {
  if (epoch !== genEpoch) return;
  const specs = [
   [window.GravitySensor, { frequency: 60, referenceFrame: 'screen' }, 'GS', true],
   [window.Accelerometer, { frequency: 60, referenceFrame: 'screen' }, 'AC', true],
   [window.Accelerometer, { frequency: 60 }, 'AD', false],
  ];
  if (stage >= specs.length) { genGravRun = false; return; }
  const [Ctor, opts, tag, scr] = specs[stage];
  if (typeof Ctor !== 'function') return startGravStage(stage + 1, epoch);
  let s, got = false, done = false;
  try { s = new Ctor(opts); }
  catch (err) { sDiag.err = err?.name || 'ctor'; return startGravStage(stage + 1, epoch); }
  const advance = () => {
   if (done || epoch !== genEpoch) return;
   done = true; clearTimeout(gravTimer); gravTimer = 0;
   try { s.stop(); } catch {}
   const idx = genSensors.indexOf(s); if (idx >= 0) genSensors.splice(idx, 1);
   genGravRun = false;
   startGravStage(stage + 1, epoch);
  };
  s.addEventListener('activate', () => { if (!done && epoch === genEpoch) sDiag.act = tag; });
  s.addEventListener('reading', () => {
   if (done || epoch !== genEpoch) return;
   sDiag.rGs++;
   const x = s.x, y = s.y, z = s.z || 0;
   if (!Number.isFinite(x) || !Number.isFinite(y)) return;
   const mag = Math.hypot(x, y, z);
   if (mag < 2.5) return;
   if (!got) { got = true; clearTimeout(gravTimer); gravTimer = 0; }
   if (!menuVis()) { tiltG.x = tiltG.z = 0; return; }
   lastGenAt = performance.now();
   if (tag === 'GS') sDiag.gs++; else sDiag.ac++;
   const [gR, gUp] = scr ? [-x, y] : mapMotionG(x, y, getAng(), 1);
   applyG(gR, gUp, tag);
   if (tag !== 'GS' && shakeCd <= 0 && Math.abs(mag - 9.81) > 12) { shakeCd = 1.2; flingAll(0, QUIPS.shake, true); }
  });
  s.addEventListener('error', (ev) => {
   if (done || epoch !== genEpoch) return;
   sDiag.err = ev?.error?.name || 'err';
   advance();
  });
  try {
   s.start();
   genGravRun = true; genSensors.push(s);
   clearTimeout(gravTimer); gravTimer = 0;
   if (stage + 1 < specs.length) gravTimer = setTimeout(() => { if (!got && !done && epoch === genEpoch) advance(); }, 900);
  } catch (err) {
   sDiag.err = err?.name || 'start';
   advance();
  }
 };
 const startGenSensors = () => {
  const epoch = genEpoch;
  if (!genGravRun) startGravStage(0, epoch);
  if (!genGyroRun && typeof window.Gyroscope === 'function') {
   let g;
   try {
    g = new window.Gyroscope({ frequency: 60, referenceFrame: 'screen' });
    g.addEventListener('reading', () => {
     if (epoch !== genEpoch || !menuVis()) return;
     if (!Number.isFinite(g.x) || !Number.isFinite(g.y) || !Number.isFinite(g.z)) return;
     const gz = g.z, gx = g.x, gy = g.y;
     lastGyroAt = performance.now(); sDiag.gy++;
     if (rrCd > 0) return;
     if (Math.abs(gz) > 1.35) { rrCd = 0.75; flingAll(gz < 0 ? 1 : -1, QUIPS.flip); }
     else if (Math.hypot(gx, gy) > 2.6) { rrCd = 0.75; flingAll(gz <= 0 ? 1 : -1, QUIPS.flip, true); }
    });
    g.addEventListener('error', () => {
     if (epoch !== genEpoch) return;
     try { g.stop(); } catch {}
     const idx = genSensors.indexOf(g); if (idx >= 0) genSensors.splice(idx, 1);
     genGyroRun = false;
    });
    g.start();
    genGyroRun = true; genSensors.push(g);
   } catch {
    if (g) { const idx = genSensors.indexOf(g); if (idx >= 0) genSensors.splice(idx, 1); }
    genGyroRun = false;
   }
  }
 };
 const bindLegacySensors = () => {
  removeEventListener('deviceorientation', onTilt);
  removeEventListener('deviceorientationabsolute', onTilt);
  removeEventListener('devicemotion', onMotion);
  addEventListener('deviceorientation', onTilt);
  addEventListener('deviceorientationabsolute', onTilt);
  addEventListener('devicemotion', onMotion);
 };
 const kickSensors = (force = false, bypass = false) => {
  if (sDiag.n > 0) return;
  const now = performance.now();
  if (!bypass) {
   if (force) { if (now - lastWakeAt < 400 || kicks >= 12) return; lastWakeAt = now; }
   else { if (now - lastKickAt < 3200 || kicks >= 6) return; lastKickAt = now; }
  } else lastWakeAt = now;
  kicks++;
  stopGenSensors();
  bindLegacySensors();
  startGenSensors();
 };
 const onWake = () => {
  if (sDiag.n > 0 || kicks >= 12) return;
  clearTimeout(wakeTimer);
  wakeTimer = setTimeout(() => { if (document.visibilityState !== 'hidden') kickSensors(true); }, 250);
 };
 const onVis = () => { if (document.visibilityState === 'visible') onWake(); };
 const maybeDetachUnlock = () => {
  if (permDone && (sDiag.n > 0 || kicks >= 6)) {
   removeEventListener('pointerdown', unlockSensors, true);
   removeEventListener('touchend', unlockSensors, true);
   removeEventListener('click', unlockSensors, true);
  }
 };
 const unlockSensors = (e) => {
  const needDmP = typeof DeviceMotionEvent?.requestPermission === 'function';
  const needDoP = typeof DeviceOrientationEvent?.requestPermission === 'function';
  if (!permDone && !permBusy && (needDmP || needDoP)) {
   if (!IOS_DEV || e.type === 'click' || e.type === 'touchend') {
    const ps = [];
    try { if (needDmP) ps.push(DeviceMotionEvent.requestPermission()); } catch {}
    try { if (needDoP) ps.push(DeviceOrientationEvent.requestPermission()); } catch {}
    if (ps.length) {
     permBusy = true;
     Promise.allSettled(ps).then((rs) => {
      permBusy = false; permDone = true;
      if (rs.some((r) => r.status === 'fulfilled' && r.value === 'granted')) kickSensors(true, true);
      maybeDetachUnlock();
     });
    }
   }
  } else if (!needDmP && !needDoP) permDone = true;
  if (permDone && sDiag.n === 0) kickSensors();
  maybeDetachUnlock();
 };
 const pokeActor = (a, px, xMid) => {
  const now = performance.now();
  a.pokes = now - (a.pokeAt || 0) < 4000 ? (a.pokes || 0) + 1 : 1;
  a.pokeAt = now;
  const opts = ['spin', 'scare', 'fling', 'bolt', 'blame'].filter((k) => k !== a.lastReact);
  const kind = a.pokes >= 3 ? (a.pokes = 0, 'rage') : pick(opts);
  a.lastReact = kind; a.who = -1;
  const cid = Q.CHARS[a.c].id;
  lifeK = 1;
  glow(new T.Vector3(a.x, (a.y + 0.65) * menuBox.k, a.z + 0.25), 10, CH_COL[a.c] || '#ffd54f', 4, 0.55, 0.28, 3, starTex);
  if (kind === 'spin') {
   a.st = 'spin'; a.tm = 0.35; a.vy = 4.6; a.vx = 0; a.vz = 0; a.rot = 0; a.vrot = a.face * (2 * PI / 0.68);
   setSay(a, SIGN_LINES[cid] || '耶！', CH_COL[a.c] || '#ffca28', 1.45);
  } else if (kind === 'scare') {
   a.st = 'scare'; a.tm = 0.9; a.vy = 4.6; a.vx = rr(-0.8, 0.8); a.vz = 0; a.rot = 0; a.vrot = 0;
   setSay(a, pick(QUIPS.scare), '#ff5252', 1.3);
  } else if (kind === 'fling') {
   const dir = px < xMid ? 1 : -1;
   a.st = 'tumble'; a.tm = 1.05; a.vx = dir * rr(4.5, 6.2); a.vz = rr(-0.4, 0.4); a.vy = rr(2.2, 3.2); a.vrot = -dir * rr(8, 12);
   setSay(a, pick(QUIPS.fling), '#ff7043', 1.35);
  } else if (kind === 'bolt') {
   const [xl, xr] = [screenX(menuBox.left, a.z), screenX(menuBox.right, a.z)];
   a.st = 'run'; a.tm = 1.7; a.tz = rr(0.15, 1.55); a.tx = a.x > (xl + xr) / 2 ? xl + 0.25 : xr - 0.25; a.rot = 0; a.vrot = 0;
   setSay(a, pick(QUIPS.bolt), '#42a5f5', 1.35);
  } else if (kind === 'blame') {
   const o = menuActors.filter((x) => x !== a && x.st !== 'tumble').sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0];
   if (o) {
    const mz = Math.max(0.15, Math.min(1.55, (a.z + o.z) / 2)), [xl, xr] = [screenX(menuBox.left, mz), screenX(menuBox.right, mz)];
    const sp = Math.min(0.42, Math.max(0.15, (xr - xl) * 0.3)), mx = Math.max(xl + sp, Math.min(xr - sp, (a.x + o.x) / 2));
    a.st = o.st = 'argue'; a.who = o.c; o.who = a.c; a.tm = o.tm = 2.6;
    a.tx = mx - sp; o.tx = mx + sp; a.tz = o.tz = mz;
    a.pair = ['是你戳我吧！💢', '才不是我！']; o.pair = ['才不是我！', '是你戳我吧！💢']; a.pIdx = 0; o.pIdx = 1;
    a.rot = o.rot = 0; a.vrot = o.vrot = 0;
    setSay(a, '是你戳我吧！💢', '#ff5252', 1.15); o.sayT = 0;
   } else { a.st = 'spin'; a.tm = 0.35; a.vx = 0; a.vz = 0; a.rot = 0; a.vy = 4.6; a.vrot = a.face * (2 * PI / 0.68); setSay(a, SIGN_LINES[cid] || '耶！', '#ffca28', 1.35); }
  } else {
   a.st = 'rage'; a.tm = 1.5; a.vy = 3.2; a.vx = 0; a.vz = 0; a.rot = 0; a.vrot = 0;
   setSay(a, pick(QUIPS.rage), '#e53935', 1.5);
  }
 };
 const onMenuTap = (e) => {
  if (!menuVis()) return;
  if (!e.target.closest?.('button, a, input, textarea, select, form, dialog')) {
   const bi = document.getElementById('buildInfo');
   if (bi) {
    const br = bi.getBoundingClientRect();
    if (br.width > 0 && e.clientX >= br.left - 8 && e.clientX <= br.right + 8 && e.clientY >= br.top - 8 && e.clientY <= br.bottom + 8) {
     if (!biBase) biBase = bi.textContent;
     diagOn = !diagOn;
     if (!diagOn) bi.textContent = biBase;
     else showDiag(bi);
     return;
    }
   }
  }
  if (e.target.closest?.('button, a, input, textarea, select, form, .home, .panel, #chat, #chatPanel, #rotate, [role="button"], dialog')) return;
  const hitR = Math.max(42, 34 * menuBox.k), ordered = [...menuActors].sort((p, q) => q.z - p.z);
  for (const a of ordered) {
   const v = tmpV.set(a.x, (a.y + CH * 0.42) * menuBox.k, a.z).project(camera);
   if (v.z > 1) continue;
   const sx = (v.x * 0.5 + 0.5) * viewWidth, sy = (-v.y * 0.5 + 0.5) * viewHeight;
   if (Math.hypot(e.clientX - sx, e.clientY - sy) <= hitR) { pokeActor(a, e.clientX, sx); return; }
  }
 };
 const bindAllSensors = () => {
  screen.orientation?.addEventListener('change', onOri);
  addEventListener('orientationchange', onOri);
  addEventListener('resize', onOri);
  document.addEventListener('fullscreenchange', onWake);
  document.addEventListener('visibilitychange', onVis);
  addEventListener('focus', onWake);
  bindLegacySensors();
  addEventListener('pointerdown', onMenuTap);
  addEventListener('pointerdown', unlockSensors, { capture: true, passive: true });
  addEventListener('touchend', unlockSensors, { capture: true, passive: true });
  addEventListener('click', unlockSensors, { capture: true, passive: true });
  startGenSensors();
 };
 bindAllSensors();
 addEventListener('pageshow', (e) => { if (e.persisted) { kicks = 0; lastKickAt = lastWakeAt = -9999; bindAllSensors(); } });
 addEventListener('pagehide', () => {
  stopGenSensors(); clearTimeout(wakeTimer); wakeTimer = 0;
  tiltG.x = tiltG.z = 0; lastAcc = null; lastOriA = null; tiltArmed = true; upsideArmed = true;
  screen.orientation?.removeEventListener('change', onOri);
  removeEventListener('orientationchange', onOri);
  removeEventListener('resize', onOri);
  document.removeEventListener('fullscreenchange', onWake);
  document.removeEventListener('visibilitychange', onVis);
  removeEventListener('focus', onWake);
  removeEventListener('deviceorientation', onTilt);
  removeEventListener('deviceorientationabsolute', onTilt);
  removeEventListener('devicemotion', onMotion);
  removeEventListener('pointerdown', onMenuTap);
  removeEventListener('pointerdown', unlockSensors, true);
  removeEventListener('touchend', unlockSensors, true);
  removeEventListener('click', unlockSensors, true);
 });
 const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
 const rr = (a, b) => a + Math.random() * (b - a);
 const bubTex = (txt, ac = '#ff5252') => {
  const k = txt + ac;
  return bubCache[k] || (bubCache[k] = canvasTex(256, 96, (g) => {
   g.fillStyle = '#fff'; g.strokeStyle = '#23222e'; g.lineWidth = 7;
   g.beginPath(); g.roundRect(10, 6, 236, 68, 22); g.fill(); g.stroke();
   g.beginPath(); g.moveTo(114, 72); g.lineTo(128, 92); g.lineTo(142, 72); g.fill();
   g.beginPath(); g.moveTo(112, 71); g.lineTo(128, 92); g.lineTo(144, 71); g.stroke();
   g.fillStyle = ac; g.fillRect(22, 6, 212, 6);
   g.font = '900 32px "Microsoft JhengHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
   g.fillStyle = '#23222e'; g.fillText(txt, 128, 42, 214);
  }));
 };
 const dollCell = (col, row, mpp, tex) => {
  const g = planeFor(256, 256, 10, mpp), uv = g.attributes.uv;
  const u0 = col / 3 + 0.002, u1 = (col + 1) / 3 - 0.002;
  const v0 = (2 - row) / 3 + 0.002, v1 = (3 - row) / 3 - 0.002;
  for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) < 0.5 ? u0 : u1, uv.getY(j) < 0.5 ? v0 : v1);
  const m = new T.Mesh(g, picMat(tex)); m.renderOrder = 2; m.visible = false; return m;
 };
 function menuDollRig(c) {
  const id = Q.CHARS[c].id, key = 'mdoll:' + c, st = menuDoll[id];
  if (!st) {
   menuDoll[id] = { s: 0 };
   loadOnce(key, 'art/rich/doll-' + (id === 'niu' ? 'niu2' : id) + '.webp', (img) => { menuDoll[id] = { s: 1, tex: toTex(img) }; })
    .then((ok) => { if (!ok) menuDoll[id] = { s: -1 }; });
   return null;
  }
  if (!st.s) return null;
  if (st.s < 0) return rigFor('menu' + c, c);
  let r = rigs.get(key);
  if (!r) {
   const root = new T.Group(), body = new T.Group(), midY = CH * 0.42, piv = new T.Group();
   piv.position.set(0, midY, 0); body.add(piv); root.add(body);
   const mpp = CH * 0.84 / 220;
   const poses = {
    stand: dollCell(0, 0, mpp, st.tex), joy: dollCell(1, 0, mpp, st.tex), cry: dollCell(2, 0, mpp, st.tex),
    wf0: dollCell(0, 1, mpp, st.tex), wf1: dollCell(1, 1, mpp, st.tex), wf2: dollCell(2, 1, mpp, st.tex),
    wb0: dollCell(0, 2, mpp, st.tex), wb1: dollCell(1, 2, mpp, st.tex), wb2: dollCell(2, 2, mpp, st.tex),
   };
   poses.idle = poses.stand;
   for (const m of new Set(Object.values(poses))) { m.position.y = -midY; piv.add(m); }
   const blob = new T.Mesh(new T.PlaneGeometry(0.75, 0.3), new T.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
   blob.rotation.x = -PI / 2; root.add(blob);
   const bub = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }));
   bub.position.set(0, CH * 0.98, 0.12); bub.scale.set(1.18, 0.44, 1); bub.renderOrder = 30; bub.visible = false;
   body.add(bub);
   r = { root, body, piv, pic: poses.stand, poses, blob, bub, fx: {}, c, doll: true };
   rigs.set(key, r); scene.add(root);
  }
  r.used = true; return r;
 }
 let argueCd = 0.65;
 const setSay = (a, txt, ac, dur) => { a.say = txt; a.sayC = ac; a.sayT = dur; };
 function initMenuActors(L, left, right) {
  menuActors.length = 0;
  const x0 = screenX(left, MENU_Z), x1 = screenX(right, MENU_Z), n = L.length;
  for (let i = 0; i < n; i++) {
   menuActors.push({
    c: L[i], x: x0 + (x1 - x0) * (i + 0.5) / n, z: i % 2 ? 0.45 : 1.25,
    vx: 0, vz: 0, y: 0, vy: 0, face: i % 2 ? -1 : 1, st: 'idle', tm: rr(0.3, 1.1),
    tx: 0, tz: 0, who: -1, say: '', sayC: '#26a69a', sayT: 0, step: rr(0, 6), sq: 0, ph: i,
    pair: ['', ''], pIdx: 0, rot: 0, vrot: 0, pokes: 0, pokeAt: 0, lastReact: '',
   });
  }
 }
 function stepMenuActors(dt, L, left, right) {
  if (!menuActors.length) initMenuActors(L, left, right);
  shakeCd = Math.max(0, shakeCd - dt); rrCd = Math.max(0, rrCd - dt);
  if (diagOn) { diagT -= dt; if (diagT <= 0) { diagT = 0.2; showDiag(); } }
  const Z0 = 0.15, Z1 = 1.42, safe = (a) => [screenX(left, a.z), screenX(right, a.z)];
  const tilting = Math.abs(tiltG.x) > 0.05;
  if (!CALM && !tilting) {
   argueCd -= dt;
   if (argueCd <= 0) {
    const free = menuActors.filter((a) => a.st === 'idle' || a.st === 'walk');
    if (free.length >= 2) {
     const a = free.splice(Math.floor(Math.random() * free.length), 1)[0];
     const b = free[Math.floor(Math.random() * free.length)];
     const pair = pick(ARGUES), mz = Math.max(Z0 + 0.1, Math.min(Z1 - 0.1, (a.z + b.z) / 2));
     const [xl, xr] = safe({ z: mz }), sp = Math.min(0.42, Math.max(0.15, (xr - xl) * 0.3));
     const mx = Math.max(xl + sp, Math.min(xr - sp, (a.x + b.x) / 2));
     a.st = b.st = 'argue'; a.who = b.c; b.who = a.c; a.tm = b.tm = rr(2.5, 3.4);
     a.tx = mx - sp; b.tx = mx + sp; a.tz = b.tz = mz;
     a.pair = pair; b.pair = [pair[1], pair[0]]; a.pIdx = 0; b.pIdx = 1;
     a.sayT = 0; b.sayT = 0;
    }
    argueCd = rr(2.5, 4.5);
   }
  }
  for (const a of menuActors) {
   a.tm -= dt; a.sayT = Math.max(0, a.sayT - dt); a.sq = Math.max(0, a.sq - dt * 5);
   const [xl, xr] = safe(a), pickDst = () => { a.tz = rr(Z0, Z1); const [l, r] = safe({ z: a.tz }); a.tx = rr(l, r); };
   if (tilting && a.st !== 'tumble') {
    a.st = 'tumble'; a.who = -1; a.tm = 0.5;
    if (a.y <= 0 && Math.random() < 0.5) a.vy = rr(1.0, 2.0);
    if (a.sayT <= 0 && Math.random() < dt * 2.5) setSay(a, pick(QUIPS.tilt), '#ff7043', 1.15);
   }
   if (a.st === 'tumble') {
    if (tilting) {
     a.vx += tiltG.x * 18 * dt;
     a.vx = Math.max(-8.5, Math.min(8.5, a.vx));
     if (a.sayT <= 0 && Math.random() < dt * 0.8) setSay(a, pick(QUIPS.tilt), '#ff7043', 1.1);
    } else {
     a.vx *= Math.pow(0.26, dt); a.vz *= Math.pow(0.26, dt);
    }
    if (Math.abs(a.vx) > 0.55 || a.y > 0.06) {
     a.vrot = -a.vx * 2.1; a.rot += a.vrot * dt;
    } else if (!tilting) {
     a.rot = ((a.rot + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI;
     a.rot *= Math.pow(0.008, dt); a.vrot = 0;
    } else { a.rot += a.vrot * dt * 0.5; }
    if (!tilting && a.tm <= 0 && Math.abs(a.vx) <= 0.55 && Math.abs(a.rot) < 0.08 && a.y <= 0) {
     a.st = 'idle'; a.rot = 0; a.vrot = 0; a.vx = a.vz = 0; a.tm = rr(0.9, 1.8);
    }
   } else if (a.st === 'spin') {
    if (a.y > 0.06) { a.rot += a.vrot * dt; a.tm = 0.35; }
    else if (a.vy > 0) { a.tm = 0.35; }
    else { if (a.vrot) { a.rot = 0; a.vrot = 0; a.sq = 1; } if (a.tm <= 0) { a.st = 'idle'; a.tm = rr(0.8, 1.6); } }
   } else if (a.st === 'scare') {
    a.vx *= Math.pow(0.4, dt);
    if (a.tm <= 0 && a.y <= 0) { a.st = 'idle'; a.vx = 0; a.tm = rr(0.8, 1.6); }
   } else if (a.st === 'rage') {
    a.vx = a.vz = 0;
    if (a.y <= 0 && a.tm > 0.2) a.vy = 2.6;
    if (a.tm <= 0 && a.y <= 0) { a.st = 'idle'; a.tm = rr(1.0, 1.8); }
   } else if (a.st === 'argue') {
    const o = menuActors.find((x) => x.c === a.who);
    const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
    if (d > 0.08) { const sp = 1.65; a.vx = dx / d * sp; a.vz = dz / d * sp; a.face = dx < 0 ? -1 : 1; a.step += dt * 11; }
    else {
     a.vx = a.vz = 0;
     if (o) a.face = o.x < a.x ? -1 : 1;
     const beat = Math.floor(a.tm * 2.4) % 2;
     if (a.y <= 0 && beat === a.pIdx && Math.random() < dt * 2.2) a.vy = 2.0;
     if (a.sayT <= 0 && beat === a.pIdx) setSay(a, a.pair[0], a.pIdx ? '#ff9800' : '#ff5252', 0.9);
    }
    if (a.tm <= 0) {
     if (o && a.pIdx === 0 && Math.random() < 0.6 && !CALM) {
      a.st = 'chase'; o.st = 'flee'; a.tm = o.tm = rr(1.9, 2.6);
      setSay(a, '💢別跑！', '#ff5252', 1.4); setSay(o, '💦救命！', '#42a5f5', 1.4);
     } else { a.st = 'idle'; a.who = -1; a.tm = rr(1.2, 2.2); }
    }
   } else if (a.st === 'chase' || a.st === 'flee') {
    const o = menuActors.find((x) => x.c === a.who);
    if (!o || a.tm <= 0 || CALM) { a.st = 'idle'; a.who = -1; a.tm = rr(1.0, 2.0); }
    else if (a.st === 'chase') {
     const dx = o.x - a.x, dz = o.z - a.z, d = Math.hypot(dx, dz) || 1;
     a.vx = dx / d * 2.25; a.vz = dz / d * 2.25; a.face = a.vx < 0 ? -1 : 1; a.step += dt * 13;
    } else {
     let dx = a.x - o.x, dz = a.z - o.z;
     if (Math.hypot(dx, dz) < 0.01) dx = 1;
     const d = Math.hypot(dx, dz); dx /= d; dz /= d;
     if (a.x < xl + 0.35) dx = Math.abs(dx) + 0.8;
     if (a.x > xr - 0.35) dx = -Math.abs(dx) - 0.8;
     if (a.z < Z0 + 0.2) dz = Math.abs(dz) + 0.6;
     if (a.z > Z1 - 0.2) dz = -Math.abs(dz) - 0.6;
     const n2 = Math.hypot(dx, dz) || 1;
     a.vx = dx / n2 * 2.4; a.vz = dz / n2 * 2.4; a.face = a.vx < 0 ? -1 : 1; a.step += dt * 14;
     if (a.y <= 0 && Math.random() < dt * 1.4) a.vy = 2.8;
    }
   } else if (a.st === 'walk' || a.st === 'run') {
    const sp = a.st === 'run' ? 2.1 : 0.95, dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
    if (d < 0.1 || a.tm <= 0) { a.st = 'idle'; a.vx = a.vz = 0; a.tm = rr(1.2, 2.6); }
    else { a.vx = dx / d * sp; a.vz = dz / d * sp; a.face = dx < 0 ? -1 : 1; a.step += dt * (a.st === 'run' ? 13 : 7); }
   } else if (a.st === 'jump') {
    a.vx *= 0.88; a.vz *= 0.88;
    if (a.y <= 0 && a.tm > 0.25) a.vy = 3.2;
    if (a.tm <= 0 && a.y <= 0) { a.st = 'idle'; a.tm = rr(1.1, 2.4); }
   } else {
    a.vx = a.vz = 0;
    if (a.tm <= 0) {
     const r = Math.random();
     if (CALM) { a.st = 'idle'; a.tm = rr(2, 4); if (r < 0.25) a.vy = 1.6; }
     else if (r < 0.42) { a.st = 'walk'; a.tm = rr(1.6, 3.1); pickDst(); }
     else if (r < 0.67) { a.st = 'run'; a.tm = rr(1.1, 2.0); pickDst(); if (Math.random() < 0.45) setSay(a, pick(QUIPS.run), '#29b6f6', 1.1); }
     else if (r < 0.88) { a.st = 'jump'; a.tm = rr(0.9, 1.4); a.vy = 3.2; if (Math.random() < 0.5) setSay(a, pick(QUIPS.jump), '#66bb6a', 1.1); }
     else { a.st = 'idle'; a.tm = rr(1.4, 2.6); if (Math.random() < 0.6) setSay(a, pick(QUIPS.idle), '#ab47bc', 1.3); }
    }
   }
   a.x += a.vx * dt; a.z += a.vz * dt;
   a.vy -= 12.5 * dt; a.y += a.vy * dt;
   if (a.y < 0) { if (a.vy < -1.5) a.sq = 1; a.y = 0; a.vy = 0; }
   a.z = Math.max(Z0, Math.min(Z1, a.z));
   const [cl, cr] = safe(a);
   if (cl < cr) {
    if (a.x < cl) { a.x = cl; if (a.st === 'tumble' && a.vx < 0) { a.vx = -a.vx * 0.42; a.vrot = -a.vrot * 0.6; a.sq = 1; } }
    if (a.x > cr) { a.x = cr; if (a.st === 'tumble' && a.vx > 0) { a.vx = -a.vx * 0.42; a.vrot = -a.vrot * 0.6; a.sq = 1; } }
   }
  }
  for (let i = 0; i < menuActors.length; i++) for (let j = i + 1; j < menuActors.length; j++) {
   const a = menuActors[i], b = menuActors[j];
   if (a.st === 'argue' && a.who === b.c) continue;
   const dx = b.x - a.x, dz = (b.z - a.z) * 1.3, d = Math.hypot(dx, dz);
   if (d > 0.001 && d < 0.58) {
    const fastA = a.st === 'tumble' && Math.abs(a.vx) > 2.4, fastB = b.st === 'tumble' && Math.abs(b.vx) > 2.4;
    if (fastA && b.st !== 'tumble') {
     const dir = dx >= 0 ? 1 : -1;
     b.st = 'tumble'; b.who = -1; b.tm = 0.85; b.vx = dir * rr(3.6, 5.2); b.vy = rr(1.8, 2.8); b.vrot = -dir * rr(7, 11);
     setSay(b, pick(QUIPS.bump), '#ff9800', 1.15);
    } else if (fastB && a.st !== 'tumble') {
     const dir = dx <= 0 ? 1 : -1;
     a.st = 'tumble'; a.who = -1; a.tm = 0.85; a.vx = dir * rr(3.6, 5.2); a.vy = rr(1.8, 2.8); a.vrot = -dir * rr(7, 11);
     setSay(a, pick(QUIPS.bump), '#ff9800', 1.15);
    }
    if (d < 0.52) {
     const push = (0.52 - d) * 1.4 * dt, nx = dx / d, nz = dz / d;
     a.x -= nx * push; b.x += nx * push; a.z = Math.max(Z0, Math.min(Z1, a.z - nz * push * 0.4)); b.z = Math.max(Z0, Math.min(Z1, b.z + nz * push * 0.4));
    }
   }
  }
  for (const a of menuActors) { const [cl, cr] = safe(a); if (cl < cr) a.x = Math.max(cl, Math.min(cr, a.x)); }
 }
 Q.renderMenu = (t, dt) => {
  if (!renderer) return;
  if (cv.style.transform) cv.style.transform = '';
  const wide = viewWidth / viewHeight > 1.2, cdt = Math.min(0.05, dt || 0.016);
  moveCam(wide ? 1.3 + S(t * 0.2) * 0.14 : 3, 1.1, wide ? 8.6 : 11, cdt);
  camera.updateMatrixWorld();
  const box = document.querySelector('.screen:not([hidden]) :is(.home, .panel, .selPage)');
  const left = box ? box.getBoundingClientRect().right + 44 : viewWidth * 0.382, right = viewWidth - 48, room = right - left;
  const L = Q.CAST, n = L.length, x0 = screenX(left), w = (screenX(right) - x0) / n, k = Math.min(1.18, 1.18 * w / 0.6);
  menuBox.left = left; menuBox.right = right; menuBox.k = k;
  document.body.classList.remove('bossRage');
  if (room >= viewWidth * 0.3) stepMenuActors(cdt, L, left, right);
  for (let i = 0; i < n && room >= viewWidth * 0.3; i++) {
   const c = L[i], r = menuDollRig(c), a = menuActors[i]; if (!r || !a) continue;
   r.root.position.set(a.x, 0, a.z);
   r.root.scale.setScalar(k); r.root.visible = true;
   if (r.doll) {
    const mv = Math.hypot(a.vx, a.vz) > 0.25, fast = a.st === 'run' || a.st === 'chase' || a.st === 'flee';
    let pk = 'stand';
    if (a.st === 'tumble' || a.st === 'scare' || a.st === 'rage') pk = 'cry';
    else if (a.st === 'spin') pk = 'joy';
    else if (a.st === 'argue') {
     const d = Math.hypot(a.tx - a.x, a.tz - a.z);
     pk = d > 0.1 ? ((a.vz < -0.15 ? 'wb' : 'wf') + Math.floor(a.step) % 3) : ((Math.floor(t * 2.4 + a.pIdx) % 2) ? 'cry' : 'joy');
    } else if (a.y > 0.04 || a.st === 'jump') pk = a.st === 'flee' ? 'cry' : 'joy';
    else if (mv) pk = (a.vz < -0.15 ? 'wb' : 'wf') + (Math.floor(a.step) % 3);
    const want = r.poses[pk] || r.poses.stand;
    if (want !== r.pic) { r.pic.visible = false; r.pic = want; }
    r.pic.visible = true;
    const ord = Math.round(a.z * 10);
    r.pic.renderOrder = ord;
    const spin = a.st === 'tumble' || a.st === 'spin';
    const bounce = !spin && mv ? Math.abs(S(a.step * PI * 0.5)) * (fast ? 0.09 : 0.04) : 0;
    const lean = a.st === 'rage' || (a.st === 'argue' && !mv) ? S(t * (a.st === 'rage' ? 28 : 20) + i) * (a.st === 'rage' ? 0.11 : 0.07) : fast ? -0.12 : 0;
    const sy = (1 + S((t + c) * 3) * 0.015) * (1 - a.sq * 0.14), sx = 1 / sy * (1 + a.sq * 0.1);
    const lift = a.st === 'tumble' ? 0.08 * Math.abs(S(a.rot * 2)) : 0;
    r.body.position.set(0, a.y + bounce + lift, 0.1);
    r.body.rotation.set(0, 0, 0);
    r.piv.rotation.set(0, 0, spin ? a.rot : a.face * lean);
    r.pic.scale.set(a.face * sx, sy, 1);
    if (a.sayT > 0 && a.say) {
     const mt = bubTex(a.say, a.sayC);
     if (r.bub.material.map !== mt) { r.bub.material.map = mt; r.bub.material.needsUpdate = true; }
     r.bub.visible = true;
     const sc = Math.min(1, a.sayT * 4), [xl, xr] = [screenX(left, a.z), screenX(right, a.z)];
     const bx = (a.x > xr - 0.62 ? -0.42 : a.x < xl + 0.62 ? 0.42 : 0) + (a.st === 'argue' ? (a.pIdx ? 0.2 : -0.2) : 0);
     r.bub.position.set(bx, CH * 0.96 + (a.st === 'argue' && a.pIdx ? 0.26 : 0), 0.12);
     r.bub.scale.set(1.18 * sc, 0.44 * sc, 1);
    } else r.bub.visible = false;
   } else { animate(r, null, t + c, cdt); }
   placeBlob(r, 0, 0, 0);
   const bk = Math.max(0.35, 1 - a.y * 0.45);
   r.blob.scale.set(bk, bk, 1); r.blob.material.opacity = bk;
   for (const o of Object.values(r.fx)) o.visible = false;
  }
  sweep();
  drawPool([], t);
  tickFx(dt);
  renderer.render(scene, camera);
  document.getElementById('tags').replaceChildren();
 };

 let bossFx = null;
 function bossProps(st, t) {
  const B = st.fighters.find((f) => f.boss && !f.out);
  if (!bossFx) {
   bossFx = { sofa: new T.Group(), refl: mesh(new T.IcosahedronGeometry(1, 1), basic('#ce93d8', { wireframe: true, transparent: true, opacity: 0.7, ...add })) };
   mesh(new T.BoxGeometry(1.6, 0.3, 0.6), mat('#4a148c', { roughness: 0.7 }), bossFx.sofa, 0, 0.15, 0);
   mesh(new T.BoxGeometry(1.6, 0.8, 0.16), mat('#6a1b9a', { roughness: 0.7 }), bossFx.sofa, 0, 0.55, -0.32);
   for (const x of [-0.8, 0.8]) mesh(new T.BoxGeometry(0.18, 0.48, 0.6), mat('#6a1b9a', { roughness: 0.7 }), bossFx.sofa, x, 0.24, 0);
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
  document.body.classList.toggle('bossRage', !!st.rage);
 }

 const tagEls = new Map();
 let liveT = 0;
 const KO_SHOW = 1.6;
 let warp = null;
 function warpBuild() {
  const s = new T.Scene(), cam = new T.PerspectiveCamera(70, 16 / 9, 0.05, 80);
  s.background = new T.Color('#1a0638'); s.fog = new T.Fog('#1a0638', 6, 34);
  const pts = []; for (let i = 0; i <= 12; i++) pts.push(new T.Vector3(S(i * 1.3) * 3, Cs(i * 0.9) * 2, -i * 6));
  const curve = new T.CatmullRomCurve3(pts);
  const tex = canvasTex(256, 256, (g) => {
   g.fillStyle = '#311b92'; g.fillRect(0, 0, 256, 256);
   const band = (c, w, o) => { g.strokeStyle = c; g.lineWidth = w; for (let k = -2; k < 4; k++) { g.beginPath(); g.moveTo(k * 128 + o, 0); g.lineTo(k * 128 + o + 256, 256); g.stroke(); } };
   band('#5e35b1', 64, 0); band('#7c4dff', 32, 40); band('#b388ff', 12, 72); band('#ffffff', 4, 88);
  });
  tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(14, 3);
  s.add(new T.Mesh(new T.TubeGeometry(curve, LITE ? 160 : 320, 2.4, LITE ? 24 : 48, false), new T.MeshBasicMaterial({ map: tex, side: T.BackSide })));
  const n = LITE ? 300 : 700, pos = new Float32Array(n * 3), v = new T.Vector3();
  for (let i = 0; i < n; i++) { curve.getPoint(Math.random(), v); const a = Math.random() * PI * 2, r = 1.4 + Math.random() * 0.8; pos.set([v.x + Cs(a) * r, v.y + S(a) * r, v.z], i * 3); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
  s.add(new T.Points(g, new T.PointsMaterial({ color: '#f3e5f5', size: 0.12, map: radial([[0, '#fff'], [0.4, 'rgba(255,255,255,.6)'], [1, 'rgba(255,255,255,0)']]), blending: T.AdditiveBlending, transparent: true, depthWrite: false })));
  const glow = new T.Sprite(new T.SpriteMaterial({ map: radial([[0, '#fff'], [0.25, 'rgba(255,240,255,.9)'], [1, 'rgba(225,190,231,0)']]), fog: false, blending: T.AdditiveBlending, depthWrite: false }));
  s.add(glow);
  return { s, cam, curve, tex, glow, t0: -1 };
 }
 function warpRender(t, dt, go) {
  const W = warp || (warp = warpBuild()), { cam, curve } = W;
  if (W.t0 < 0) { W.t0 = t; W.tw = -1; }
  if (go && W.tw < 0) W.tw = t;
  const k = go ? Math.min(1.2, 0.12 + (t - W.tw) / Q.PZ.kai) : 0.12 * Math.min(1, (t - W.t0) / 1.2), p = 0.01 + 0.55 * k * k;
  W.tex.offset.x -= dt * (0.4 + 3 * k);
  curve.getPoint(p, cam.position); cam.lookAt(curve.getPoint(Math.min(1, p + 0.04)));
  cam.rotateZ(CALM ? 0 : k * k * 6 + t * 0.8);
  curve.getPoint(Math.min(1, p + 0.3), W.glow.position); W.glow.scale.setScalar(3 + 10 * k);
  const w = viewWidth, h = viewHeight;
  cam.fov = 70 + 45 * k * k * k; cam.aspect = w / h; cam.setViewOffset(w, h * 1.236, 0, h * 0.236, w, h); cam.updateProjectionMatrix();
  renderer.render(W.s, cam);
 }
 const KV = Q.KART.views.map((v) => v[0]), KFLIP = Q.KART.views.map((v) => v[1]);
 const KH = { f: 2.3, fl: 2.3, l: 1.9, b: 2.3, br: 2.3 };
 const kTex = {};
 const kartTex = (c, v) => {
  const k = Q.CHARS[c].id + '-' + v;
  return kTex[k] || (kTex[k] = new T.TextureLoader().load(`art/kart/${k}.webp?v=${ART_VERSION}`, (t) => { t.encoding = T.sRGBEncoding; t.needsUpdate = true; }));
 };
 function addTrackGrain(material, strength) {
  material.onBeforeCompile = (shader) => {
   shader.uniforms.trackGrain = { value: strength };
   shader.vertexShader = 'varying vec3 vTrackPosition; varying float vTrackDepth;\n' + shader.vertexShader
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrackPosition = position; vTrackDepth = length((modelViewMatrix * vec4(position, 1.0)).xyz);');
   shader.fragmentShader = 'varying vec3 vTrackPosition; varying float vTrackDepth;\nuniform float trackGrain;\n' + shader.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 grid = floor(vTrackPosition * 36.0);
          float grain = fract(sin(dot(grid, vec3(33.31, 67.13, 17.37))) * 11837.13);
          float wear = sin(vTrackPosition.x * 2.4 + sin(vTrackPosition.z * 1.7))
                     * sin(vTrackPosition.y * 1.8 + vTrackPosition.z * 0.77);
          float fade = 1.0 - smoothstep(15.0, 85.0, vTrackDepth);
          diffuseColor.rgb *= 1.0 + ((grain - 0.5) * fade + wear * 0.44) * trackGrain;
        `);
  };
 }
 function filterRailOpenings(m, pos, idxArr) {
  if (m.view === 'office') return idxArr;
  const r = Math.round(m.color[0] * 255), g = Math.round(m.color[1] * 255), b = Math.round(m.color[2] * 255);
  const near = (a, c, d) => Math.abs(r - a) < 6 && Math.abs(g - c) < 6 && Math.abs(b - d) < 6;
  const isPost = m.view === 'outdoor' && near(66, 69, 63);
  const isCurb = m.view === '' && near(163, 130, 104);
  const isRail = isPost
   || (m.view === 'outdoor' && (near(152, 166, 159) || near(255, 177, 92) || near(233, 224, 194) || near(186, 179, 163)))
   || (m.view === '' && (near(163, 130, 104) || near(233, 224, 194)));
  if (!isRail) return idxArr;
  const KS = Q.TRACK.scale, L = Q.trackPath.L, crossings = Q.TRACK.crossings;
  const sc = Q.TRACK.shortcut;
  const scZones = sc ? [
   { s: sc.s1, side: sc.side1, hw: sc.entryHalf + 2 },
   { s: sc.s2, side: sc.side2, hw: sc.exitHalf + 2 },
  ] : [];
  const zones = [
   ...crossings.map((s) => { const p = Q.trackPt(s, 0); return { s, side: 0, hw: 9.5, x: p.x, z: p.z, r2: 22 * 22 }; }),
   ...scZones.map((zn) => { const p = Q.trackPt(zn.s, zn.side * 8); return { ...zn, x: p.x, z: p.z, r2: (zn.hw + 8) ** 2 }; }),
  ];
  const out = [];
  for (let t = 0; t < idxArr.length; t += 3) {
   const i0 = idxArr[t], i1 = idxArr[t + 1], i2 = idxArr[t + 2];
   const a = i0 * 3, c = i1 * 3, d = i2 * 3;
   const cx = (pos[a] + pos[c] + pos[d]) / 3 * KS;
   const cz = (pos[a + 2] + pos[c + 2] + pos[d + 2]) / 3 * KS;
   let hitZone = false;
   for (let z = 0; z < zones.length; z++) {
    const zn = zones[z], dx = cx - zn.x, dz = cz - zn.z;
    if (dx * dx + dz * dz <= zn.r2) { hitZone = true; break; }
   }
   if (hitZone) {
    const n = Q.trackNear(cx, cz);
    const al = Math.abs(n.lat);
    if (Q.kartZone(n.s) === 'street' && n.s < L && al >= (isCurb ? 7.15 : 7.45) && al <= (isCurb ? 8.95 : 8.75)) {
     const ls = ((n.s % L) + L) % L;
     let open = false;
     for (let z = 0; z < zones.length; z++) {
      const zn = zones[z];
      if ((!zn.side || Math.sign(n.lat) === zn.side) && Math.abs(ls - zn.s) <= zn.hw) { open = true; break; }
     }
     if (open) {
      const cy = (pos[a + 1] + pos[c + 1] + pos[d + 1]) / 3 * KS;
      const dy = cy - Q.trackPt(n.s, 0).y;
      if (dy >= (isPost ? -0.25 : isCurb ? -0.05 : 0.26) && dy <= 1.85) continue;
     }
    }
   }
   out.push(i0, i1, i2);
  }
  return out.length === idxArr.length ? idxArr : new Uint32Array(out);
 }
 Q._filterRailOpenings = filterRailOpenings;
 let aliveLoading = false;
 function loadAlive() {
  if (aliveLoading || Q.kartAlive) return;
  aliveLoading = true;
  for (const file of ['js/rain.js', 'js/kart-alive.js']) {
   const el = document.createElement('script');
   el.crossOrigin = 'anonymous';
   el.src = file + (CODE_VERSION ? '?v=' + CODE_VERSION : '');
   if (file !== 'js/rain.js') el.onerror = () => { aliveLoading = false; };
   document.body.append(el);
  }
 }
 let trackArt;
 function loadTrackArt() {
  if (!trackArt) trackArt=fetch(`art/kart/scene/changhua.bin?v=${ART_VERSION}`)
   .then((res) => {
    if (!res.ok) throw new Error('賽道模型 HTTP '+res.status);
    return res.arrayBuffer();
   })
   .then((raw) => {
    const header=new DataView(raw), decode=new TextDecoder();
    if (decode.decode(new Uint8Array(raw,0,4))!=='XKM1') throw new Error('賽道模型格式錯誤');
    const size=header.getUint32(4,true), info=JSON.parse(decode.decode(new Uint8Array(raw,8,size)));
    let offset=(8+size+3)&~3;
    const model=new T.Group();
    for (const m of info) {
     const geo=new T.BufferGeometry(), count=m.n*3;
     const posArr=new Float32Array(raw,offset,count);
     geo.setAttribute('position',new T.BufferAttribute(posArr,3));
     offset+=count*4;
     geo.setAttribute('normal',new T.BufferAttribute(new Int8Array(raw,offset,count),3,true));
     offset=(offset+count+3)&~3;
     const fullIdx=new Uint32Array(raw,offset,m.i);
     const openIdx=filterRailOpenings(m,posArr,fullIdx);
     geo.setIndex(new T.BufferAttribute(fullIdx,1));
     offset+=m.i*4;
     geo.computeBoundingSphere();
     const paint=new T.MeshLambertMaterial({
      color:new T.Color().setRGB(...m.color),emissive:new T.Color().setRGB(...m.emissive),side:m.double ? T.DoubleSide : T.FrontSide,
     });
     if (m.grain) addTrackGrain(paint, m.grain);
     const surface=new T.Mesh(geo,paint);
     surface.userData.trackView=m.view;
     if (openIdx!==fullIdx) surface.userData.railIdx={ full:new T.BufferAttribute(fullIdx,1), open:new T.BufferAttribute(openIdx,1) };
     model.add(surface);
    }
    model.scale.setScalar(Q.TRACK.scale);
    model.name='ChanghuaThreeLapTrack';
    return model;
   })
   .catch((err) => { trackArt=undefined; console.warn(err); return null; });
  return trackArt;
 }
 Q.kartPreload=(cs) => {
  for (const c of cs) for (const v of ['f','fl','l','b','br']) kartTex(c,v);
  launchTex(); loadTrackArt(); cxPrepare();
 };
 const wrapA=(a) => Math.atan2(S(a),Cs(a));
 let kart=null; Q._kart=() => kart;

 function setRailMode(track, open) {
  if (!track.art || track.railsOpen === open) return;
  track.railsOpen = open;
  for (const surface of track.art.children) {
   const ri = surface.userData.railIdx;
   if (ri) { surface.geometry.setIndex(open ? ri.open : ri.full); surface.geometry.computeBoundingSphere(); }
  }
 }
 function setTrackVisibility(track, zone, showOffice) {
  track.officeProps.visible=showOffice;
  for (const surface of track.art?.children || []) {
   const view=surface.userData.trackView;
   surface.visible=view==='office' ? showOffice : view!=='outdoor' || zone!=='office';
  }
 }

 const launchTex = () => kTex.launch || (kTex.launch = new T.TextureLoader().load('art/kart/launch.webp?v=' + ART_VERSION, t => {
  t.encoding = T.sRGBEncoding; t.anisotropy = 4; t.needsUpdate = true;
 }));

 function kartBuild() {
  const s=new T.Scene(), cam=new T.PerspectiveCamera(62,16/9,.15,680), P=Q.trackPath;
  s.background=canvasTex(4,256,(g) => {
   const sky=g.createLinearGradient(0,0,0,256);
   sky.addColorStop(0,'#71b7dc'); sky.addColorStop(.67,'#c9e7ed'); sky.addColorStop(1,'#f5e5c7');
   g.fillStyle=sky; g.fillRect(0,0,4,256);
  });
  s.fog=new T.Fog('#cfdfdb',96,430);
  const hemi=new T.HemisphereLight('#fff9ea','#666e64',1.10), sun=new T.DirectionalLight('#fff0d7',1.0);
  sun.position.set(-42,70,62); s.add(hemi,sun);
  const scale=Q.TRACK.scale, place=(obj,x,y,z) => { obj.position.set(x*scale,z*scale,-y*scale); s.add(obj); return obj; };
  const crest=P.shared.reduce((highest,p) => p[2]>highest[2] ? p : highest);
  const summit=Q.trackNear(crest[0],crest[1]).s;
  const buddha=new T.Vector3(-35*scale,20.2*scale,-53*scale);
  const summitLight=new T.DirectionalLight('#f6dfc4',0);
  summitLight.position.set(-74,42,-82); s.add(summitLight);
  const UP=Q.TRACK.underpass;
  const tunnelLight=place(new T.PointLight('#ffc584',1.15,29,1),0,(UP.entry+UP.exit)/2,UP.ceiling-.30);
  const windowLight=place(new T.PointLight('#edf8ff',.80,76,1),6,25,9);
  place(new T.PointLight('#ffcf92',.55,32,1),-12.6,45,5.5);
  const land=new T.Mesh(new T.PlaneGeometry(820,820).rotateX(-PI/2),new T.MeshLambertMaterial({color:'#697a60'}));
  land.position.y=-4.6; s.add(land);
  const roadMaterial=new T.MeshLambertMaterial({color:'#525961',side:T.DoubleSide});
  function strip(pts,width,paint,lift=0) {
   const positions=[],index=[];
   pts.forEach(([x,z,y],i) => {
    const a=pts[Math.max(0,i-1)], b=pts[Math.min(pts.length-1,i+1)], dx=b[0]-a[0], dz=b[1]-a[1], k=width/(2*Math.hypot(dx,dz));
    positions.push(x+dz*k,y+lift,z-dx*k,x-dz*k,y+lift,z+dx*k);
    if (i) index.push(2*i-2,2*i-1,2*i,2*i-1,2*i+1,2*i);
   });
   const geo=new T.BufferGeometry();
   geo.setAttribute('position',new T.Float32BufferAttribute(positions,3)); geo.setIndex(index); geo.computeVertexNormals();
   return new T.Mesh(geo,paint);
  }
  const fallback=new T.Group();
  for (const pts of [P.shared,P.loop,P.office]) fallback.add(strip(pts,Q.TRACK.w,roadMaterial));
  s.add(fallback);


  const board=(copy,w,h,x,y,z,heading=0,bg='#295969') => {
   const tex=canvasTex(512,128,(g) => {
    g.fillStyle=bg; g.fillRect(0,0,512,128);
    g.strokeStyle='#f6e4ad'; g.lineWidth=8; g.strokeRect(12,12,488,104);
    g.fillStyle='#fff6dc'; g.font='bold 56px system-ui,sans-serif'; g.textAlign='center'; g.textBaseline='middle';
    g.fillText(copy,256,66,470);
   });
   const mesh=place(new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,side:T.DoubleSide})),x,y,z);
   mesh.rotation.y=heading;
   return mesh;
  };
  const signY=Q.TRACK.loop[0][1]+1.4;
  const turnBoard=board('← 回市區',3.7,.92,6.48,signY,2.47);
  const officeBoard=board('↑ 星鴻辦公室',3.7,.92,6.48,signY,2.47,0,'#56683a');
  for (const m of Object.values(Q.TRACK.landmarks)) if (m.sign) {
   const [x,y,z,w]=m.sign, W=w*scale, H=W/4, yaw=m.yaw*PI/180;
   const tex=canvasTex(1024,256,(g) => {
    g.fillStyle='#1f2224'; g.fillRect(0,0,1024,256);
    g.strokeStyle='#c9a04a'; g.lineWidth=12; g.strokeRect(14,14,996,228);
    g.font='900 168px system-ui,sans-serif'; g.textAlign='center'; g.textBaseline='middle';
    g.fillStyle='#f6d77a'; g.fillText(m.label,512,136,920);
   });
   const board=new T.Mesh(new T.BoxGeometry(W,H,.4),[...Array(4).fill(new T.MeshLambertMaterial({color:'#1f2224'})),new T.MeshBasicMaterial({map:tex}),new T.MeshLambertMaterial({color:'#1f2224'})]);
   board.position.set(x*scale+Math.sin(yaw)*.35,z*scale,-y*scale+Math.cos(yaw)*.35); board.rotation.y=yaw; s.add(board);
  }
  const officeProps=new T.Group(); s.add(officeProps);
  Q.officeProps=[];
  {
   let os=P.branch; while (Q.kartZone(os)!=='office') os+=1;
   const end=P.finish-8, lam=(color,o) => new T.MeshLambertMaterial({color,...o});
   const mesh=(geo,mat,x=0,y=0,z=0) => { const m=new T.Mesh(geo,mat); m.position.set(x,y,z); return m; };
   const prop=(name,r,x,z,yaw,...parts) => { const g=new T.Group(); g.add(...parts); g.position.set(x,0,z); g.rotation.y=yaw; officeProps.add(g); Q.officeProps.push({ name, x, z, r }); return g; };
   const notes=['#fff176','#f48fb1','#80deea','#c5e1a5'];
   for (let d=os+10, i=0; d<end; d+=13, i++) {
    const q=Q.trackPt(d,(i%2 ? -1 : 1)*4.2), note=mesh(new T.PlaneGeometry(1.6,1.6).rotateX(-PI/2),lam(notes[i%4]),q.x,q.y+.04+i*.001,q.z);
    note.rotation.y=q.h+(i*37%60-30)*PI/180; officeProps.add(note);
   }
   const piggyBlue=lam('#3b8be0',{transparent:true,opacity:.86}), dark=lam('#1d2b3a');
   const body=mesh(new T.SphereGeometry(1,24,16),piggyBlue,0,1.45,0); body.scale.set(1.25,1.15,1.6);
   const snout=mesh(new T.CylinderGeometry(.5,.55,.5,20).rotateX(PI/2),piggyBlue,0,1.55,1.68);
   const ears=[-1,1].map((k) => { const e=mesh(new T.ConeGeometry(.35,.6,12),piggyBlue,k*.6,2.55,.75); e.rotation.z=-k*.35; return e; });
   const legs=[[-.7,-.8],[.7,-.8],[-.7,.8],[.7,.8]].map(([x,z]) => mesh(new T.CylinderGeometry(.28,.3,.5,12),piggyBlue,x,.25,z));
   const eyes=[-1,1].map((k) => mesh(new T.SphereGeometry(.1,8,6),dark,k*.45,1.95,1.3));
   prop('撲滿',2.2,9,-12,-.5,body,snout,...ears,...legs,...eyes,mesh(new T.BoxGeometry(.12,.05,.9),dark,0,2.6,-.1));
   const cream=lam('#eeebe2'), lilac=lam('#8c87c9'), bottle=lam('#3f7fc8',{transparent:true,opacity:.72});
   prop('飲水機',2.6,-33,-8,PI/2,
    mesh(new T.BoxGeometry(3.4,8,3.2),cream,0,4,0), mesh(new T.BoxGeometry(3.42,1.6,1.2),lilac,0,6.2,1.1),
    mesh(new T.BoxGeometry(2.2,1.4,.1),lam('#4fc3f7'),0,3.4,1.62),
    ...[-.8,0,.8].map((x) => mesh(new T.CylinderGeometry(.12,.12,.5,8),lam('#e0e0e0'),x,5.1,1.65)),
    mesh(new T.CylinderGeometry(1.5,1.5,3.8,24),bottle,0,10.3,0), mesh(new T.CylinderGeometry(.5,.6,.5,16),bottle,0,8.2,0));
   prop('垃圾桶',2.4,-34,-19,PI/2,mesh(new T.BoxGeometry(4,4.6,3.4),lam('#2f5fa8'),0,2.3,0),mesh(new T.BoxGeometry(4.2,.6,3.6),lam('#c8ccd0'),0,4.9,0));
   const orange=lam('#e08a2e'), orangeD=lam('#c9741f');
   prop('沙發',4.6,-38.5,-88,PI/2,
    mesh(new T.BoxGeometry(19,2.4,7.4),orangeD,0,1.6,0), mesh(new T.BoxGeometry(18.6,1.3,6.6),orange,0,3.4,.4),
    mesh(new T.BoxGeometry(19,6,2),orange,0,5,-2.9), mesh(new T.BoxGeometry(1.8,4.2,7.4),orange,-9.3,3.5,0), mesh(new T.BoxGeometry(1.8,4.2,7.4),orange,9.3,3.5,0),
    mesh(new T.BoxGeometry(3.6,3.2,1.2),lam('#f5f0e6'),-5,5.4,-1.4));
   const white=lam('#f7f7f5'), black=lam('#222');
   const table=(x,z) => prop('圓桌',3.7,x,z,0,mesh(new T.CylinderGeometry(2.4,2.6,.5,32),white,0,.25,0),mesh(new T.CylinderGeometry(.35,.8,6.4,20),white,0,3.4,0),mesh(new T.CylinderGeometry(3.7,3.7,.35,40),white,0,6.8,0));
   const chair=(x,z,yaw,seat) => {
    const pad=lam(seat), s1=mesh(new T.CylinderGeometry(2.1,2.1,.6,28),pad,0,4.2,0), back=mesh(new T.CylinderGeometry(2,2,.5,28).rotateX(PI/2),pad,0,7.2,-1.9);
    back.scale.set(1,1.15,1);
    const rails=[-1.4,1.4].flatMap((k) => [mesh(new T.CylinderGeometry(.1,.1,4.2,6),black,k,2,1.2),mesh(new T.CylinderGeometry(.1,.1,6,6),black,k,3,-1.5),mesh(new T.CylinderGeometry(.1,.1,3,6).rotateX(PI/2),black,k,.1,0)]);
    return prop('椅子',2.4,x,z,yaw,s1,back,...rails);
   };
   table(-9,-87); chair(-14,-82,2.4,'#e3b23c'); chair(-4,-92,-.8,'#e3b23c');
   table(4,-97); chair(8,-92,-.6,'#9aa99a');
   const leaf=lam('#4f8f3a',{side:T.DoubleSide});
   const leaves=Array.from({length:9},(_,i) => { const a=i*2.4, l=mesh(new T.SphereGeometry(1,12,8),leaf,Math.sin(a)*1.6,7+i%4*2,Math.cos(a)*1.6); l.scale.set(.5,3.2,1.6); l.rotation.set(Math.cos(a)*.5,a,-Math.sin(a)*.5); return l; });
   prop('盆栽',2.4,-8,-102,0,mesh(new T.CylinderGeometry(2.2,1.7,3.6,24),white,0,1.8,0),mesh(new T.CylinderGeometry(.18,.25,8,8),lam('#3d6b2c'),0,6,0),...leaves);
   const logo=canvasTex(1024,512,(g) => {
    g.fillStyle='#6d8768'; g.fillRect(0,0,1024,512);
    g.fillStyle='#e2c37a'; g.textAlign='center'; g.textBaseline='middle';
    g.font='900 190px Georgia,serif'; g.fillText('SKY FUN',512,200,940);
   });
   const wall=mesh(new T.PlaneGeometry(30,15),new T.MeshLambertMaterial({map:logo}),Q.trackPt(P.finish).x,17.5,-104.6);
   officeProps.add(wall);
  }
  const signPost=place(new T.Mesh(new T.BoxGeometry(.16*scale,2.05*scale,.16*scale),new T.MeshLambertMaterial({color:'#56615d'})),6.48,signY,1.03);
  s.add(signPost);
  const shutter=Q.TRACK.shutter, shutterW=shutter.half*scale*2, shutterH=shutter.height*scale;
  const steel=new T.MeshLambertMaterial({color:'#343f44'});
  const barrier=place(new T.Group(),0,shutter.y,shutter.height/2);
  const railH=shutterH*.6;
  const rail=new T.Mesh(new T.BoxGeometry(shutterW,railH,shutter.depth*scale),steel);
  rail.position.y=(shutterH-railH)/2;
  barrier.add(rail);
  for (const x of [-3.28,3.28]) {
   const post=new T.Mesh(new T.BoxGeometry(.20*scale,shutterH,.22*scale),steel);
   post.position.x=x*scale; barrier.add(post);
   const foot=new T.Mesh(new T.BoxGeometry(.49*scale,.13*scale,.70*scale),steel);
   foot.position.set(x*scale,-(shutter.height-.13)*scale/2,0); barrier.add(foot);
  }
  const shutterTex=canvasTex(512,256,(g) => {
   g.fillStyle='#ffd275'; g.fillRect(0,0,512,256);
   for (let x=-64;x<512;x+=72) {
    g.fillStyle='#343f44'; g.beginPath(); g.moveTo(x,0); g.lineTo(x+30,0); g.lineTo(x+102,256); g.lineTo(x+72,256); g.fill();
   }
  });
  const shutterFace=new T.Mesh(new T.PlaneGeometry(shutterW,railH),new T.MeshLambertMaterial({map:shutterTex}));
  shutterFace.position.copy(rail.position);
  shutterFace.position.z=shutter.depth*scale/2+.015;
  barrier.add(shutterFace);
  const checkTex=canvasTex(256,32,(g) => {
   for (let i=0;i<16;i++) for (let j=0;j<2;j++) {
    g.fillStyle=(i+j)%2 ? '#303333' : '#fff3d4'; g.fillRect(i*16,j*16,16,16);
   }
  });
  for (const d of [0,P.finish]) {
   const q=Q.trackPt(d), line=new T.Mesh(new T.PlaneGeometry(Q.TRACK.w*.93,1.15).rotateX(-PI/2),new T.MeshBasicMaterial({map:checkTex}));
   line.position.set(q.x,q.y+.06,q.z); line.rotation.y=q.h; s.add(line);
  }
  const arrowTex=canvasTex(128,256,(g) => {
   const gr=g.createLinearGradient(0,0,0,256); gr.addColorStop(0,'#ffe600'); gr.addColorStop(.5,'#ff9100'); gr.addColorStop(1,'#ff2d95');
   g.fillStyle='#1d2548'; g.fillRect(0,0,128,256);
   g.lineWidth=28; g.lineJoin=g.lineCap='round'; g.strokeStyle=gr;
   g.beginPath(); g.moveTo(20,24); g.lineTo(64,200); g.lineTo(108,24); g.stroke();
  });
  arrowTex.wrapS=arrowTex.wrapT=T.RepeatWrapping; arrowTex.anisotropy=8; arrowTex.repeat.set(1,2);
  const padBase=new T.MeshStandardMaterial({color:'#2a2f4a',roughness:.3,metalness:.35}), padRail=new T.MeshBasicMaterial({color:'#7df9ff'}), padTop=new T.MeshBasicMaterial({map:arrowTex});
  for (const p of Q.TRACK.pads) {
   const distance=p.at*P.L, q=Q.trackPt(distance,p.lat);
   const a=Q.trackPt(distance-2), b=Q.trackPt(distance+2);
   const pad=new T.Group(), tilt=new T.Group();
   tilt.add(new T.Mesh(new T.BoxGeometry(p.w+.5,.12,4.4),padBase));
   const top=new T.Mesh(new T.PlaneGeometry(p.w,4).rotateX(-PI/2),padTop); top.position.y=.065; tilt.add(top);
   for (const x of [-1,1]) { const r=new T.Mesh(new T.BoxGeometry(.16,.18,4.4),padRail); r.position.x=x*(p.w/2+.12); tilt.add(r); }
   tilt.rotation.x=Math.atan2(a.y-b.y,4); pad.rotation.y=q.h; pad.position.set(q.x,q.y+.02,q.z); pad.add(tilt); s.add(pad);
  }
  for (const r of Q.TRACK.ramps) {
   const pts=Array.from({length:13},(_,i) => {
    const d=r.at*P.L-r.len+r.len*i/12, q=Q.trackPt(d);
    return [q.x,q.z,q.y+(i===12 ? r.h : Q.rampH(d,0))];
   });
   const deck = strip(pts, Q.TRACK.w * .998, new T.MeshBasicMaterial({map: launchTex(), side:T.DoubleSide}), .04);
   const uv = [], skirt = [], pos = deck.geometry.attributes.position;
   pts.forEach((p,i) => {
    const v = i / (pts.length - 1);
    uv.push(0,v,1,v);
    const wall = (a,b) => {
     const edge = j => [pos.getX(j),pos.getY(j),pos.getZ(j)];
     const A = edge(a), B = edge(b), C = [...A], D = [...B];
     C[1] = Q.trackHgt(r.at*P.L-r.len+r.len*Math.floor(a/2)/12) - .08;
     D[1] = Q.trackHgt(r.at*P.L-r.len+r.len*Math.floor(b/2)/12) - .08;
     skirt.push(...A,...B,...C,...B,...D,...C);
    };
    if (i) { wall(i*2-2,i*2); wall(i*2-1,i*2+1); }
    if (i === pts.length-1) wall(i*2,i*2+1);
   });
   deck.geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
   const g = new T.BufferGeometry();
   g.setAttribute('position', new T.Float32BufferAttribute(skirt,3));
   s.add(deck,new T.Mesh(g,new T.MeshBasicMaterial({color:'#9b2b20',side:T.DoubleSide})));
  }
  const glowT = radial([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,.7)'], [1, 'rgba(255,255,255,0)']]);
  const boxTex = canvasTex(128, 128, (g) => {
   const gr = g.createLinearGradient(0, 0, 128, 128);
   ['#ff5fa2', '#ffd54f', '#69f0ae', '#40c4ff', '#b388ff'].forEach((c, i) => gr.addColorStop(i / 4, c));
   g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
   g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.moveTo(0, 40); g.lineTo(40, 0); g.lineTo(64, 0); g.lineTo(0, 64); g.fill();
   g.strokeStyle = '#fff'; g.lineWidth = 12; g.strokeRect(6, 6, 116, 116);
  });
  const qTex = canvasTex(128, 128, (g) => {
   g.font = '900 104px "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
   g.lineWidth = 12; g.strokeStyle = '#23222e'; g.strokeText('?', 64, 70); g.fillStyle = '#fff'; g.fillText('?', 64, 70);
  });
  const rbox = (sz, r) => {
   const g = new T.BoxGeometry(sz, sz, sz, 6, 6, 6), p = g.attributes.position, v = new T.Vector3(), c = new T.Vector3(), h = sz / 2 - r;
   for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); c.copy(v).clampScalar(-h, h); v.sub(c).normalize().multiplyScalar(r).add(c); p.setXYZ(i, v.x, v.y, v.z); }
   g.computeVertexNormals(); return g;
  };
  const boxGeo = rbox(1.7, 0.28), boxMat = new T.MeshStandardMaterial({ map: boxTex, emissive: '#ffffff', emissiveMap: boxTex, emissiveIntensity: 0.4, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82, depthWrite: false });
  const qMat = new T.SpriteMaterial({ map: qTex, transparent: true }), haloMat = new T.SpriteMaterial({ map: glowT, color: '#fff3b0', blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 });
  const boxes = Q.kartBoxes.map((b) => {
   const m = new T.Group(), body = new T.Mesh(boxGeo, boxMat), q = new T.Sprite(qMat), halo = new T.Sprite(haloMat);
   q.scale.setScalar(0.8); q.renderOrder = 2; body.renderOrder = 1; halo.scale.setScalar(2.6);
   m.add(halo, q, body); m.userData.body = body; m.position.set(b.x, b.y + 1.1, b.z); s.add(m); return m;
  });
  // 香蕉皮、罰單：Colab 畫的 3D Q 版道具圖（art/ui/i_*.webp）
  const itemTex = (k) => { const t = new T.TextureLoader().load(`art/ui/i_${k}.webp?v=${ART_VERSION}`); t.encoding = T.sRGBEncoding; return t; };
  const bubble = radial([[0, 'rgba(129,212,250,0)'], [0.72, 'rgba(129,212,250,.12)'], [0.9, 'rgba(225,245,254,.7)'], [1, 'rgba(129,212,250,0)']]);
  const track={ s, cam, cars: new Map(), summit, buddha, summitLight, turnBoard, officeBoard, officeProps, signPost, barrier, tunnelLight, windowLight, hemi, sun, glowT, h: null, shake: 0, boxes, boxGeo, arrowTex, peelT: itemTex('peel'), ticketT: itemTex('ticket'), bubble, peels: [], tickets: [], pp: [], rings: [] };
  loadTrackArt().then((model) => {
   if (model) { track.art=model; s.add(model); s.remove(fallback); splitCovers(track,model); }
  });
  return track;
 }
 function splitCovers(track,model) {
  const E=Q.TRACK.roadEdge*Q.TRACK.scale, pad=1.6, lift=.1, split=Q.kartUnder.split, P=Q.trackPath;
  model.updateMatrixWorld(true);
  const pick=(x,z,ok,color) => {
   const m=new T.Raycaster(new T.Vector3(x,60,z),new T.Vector3(0,-1,0)).intersectObject(model,true)[0]?.object.material;
   return m && ok(m.color) ? m : new T.MeshLambertMaterial({color,side:T.DoubleSide});
  };
  const grass=pick(E+6,20,(c) => c.g>c.r && c.g>c.b,'#7d8f5c'), tar=pick(-4,33,(c) => Math.abs(c.r-c.g)<.06 && Math.abs(c.g-c.b)<.06,'#525961');
  const geo=(pos,idx) => { const g=new T.BufferGeometry(); g.setAttribute('position',new T.Float32BufferAttribute(pos,3)); g.setIndex(idx); g.computeVertexNormals(); return g; };
  const sheet=(rows,mat=grass) => {
   const pos=[], idx=[], n=rows[0].length;
   rows.forEach((r,i) => { for (const p of r) pos.push(...p); if (i) for (let j=0; j<n-1; j++) { const a=(i-1)*n+j, b=i*n+j; idx.push(a,a+1,b,a+1,b+1,b); } });
   return new T.Mesh(geo(pos,idx),mat);
  };
  const lam=(color) => new T.MeshLambertMaterial({color,side:T.DoubleSide});
  const curbM=lam('#e6d6b0'), beamM=lam('#f2eee1'), postM=lam('#8b928d'), postG=new T.BoxGeometry(.22,1,.22), bushM=lam('#4f7a3a'), bushG=new T.IcosahedronGeometry(1.3,1);
  const wall=(pts,y0,y1,mat) => {
   const pos=[], idx=[];
   pts.forEach((p,i) => { pos.push(p.x,p.y+y0,p.z,p.x,p.y+y1,p.z); if (i) idx.push(2*i-2,2*i-1,2*i,2*i-1,2*i+1,2*i); });
   return new T.Mesh(geo(pos,idx),mat);
  };
  const fence=(pts) => {
   const g=new T.Group(); g.add(wall(pts,0,.3,curbM),wall(pts,.78,1.02,beamM));
   for (let i=0; i<pts.length; i+=5) { const m=new T.Mesh(postG,postM); m.position.set(pts[i].x,pts[i].y+.5,pts[i].z); g.add(m); }
   return g;
  };
  const outer=[]; for (let v=0; v<=80; v+=.5) { const q=Q.trackPt(split+v,-E); outer.push(q); if (q.x<-E-3) break; }
  const xOuter=(z) => {
   for (let i=1; i<outer.length; i++) { const a=outer[i-1], b=outer[i]; if (a.z!==b.z && (a.z-z)*(b.z-z)<=0) return a.x+(b.x-a.x)*(z-a.z)/(b.z-a.z); }
   return z>=outer[0].z ? E : -Infinity;
  };
  const z0=Q.trackPt(split).z, zEnd=-Q.TRACK.shutter.y*Q.TRACK.scale-1.4, rowsA=[];
  for (let z=z0; z>=zEnd; z-=.5) rowsA.push([[Math.min(E+pad,Math.max(-E-pad,xOuter(z))),lift,z],[E+pad,lift,z]]);
  const dashA=[]; for (let z=20.2; z>=xToZ(.9); z-=.5) dashA.push([[-.9,lift,z],[.9,lift,z]]);
  function xToZ(x) { let z=z0; while (z>-5 && xOuter(z)>x) z-=.25; return z; }
  const coverA=new T.Group(); coverA.add(sheet(rowsA),sheet(dashA,tar),fence(outer));
  const K=[[-E-pad,lift],[E-1.4,lift],[E-.6,.45],[E+.8,.45],[E+2.4,lift]];
  const yAt=(lat) => { for (let i=1; i<K.length; i++) if (lat<=K[i][0]) return K[i-1][1]+(K[i][1]-K[i-1][1])*(lat-K[i-1][0])/(K[i][0]-K[i-1][0]); return lift; };
  const rowsB=[], dashB=[]; let last=null;
  for (let v=0; v<=120; v+=.5) {
   const q=Q.trackPt(split+v), q1=Q.trackPt(split+v,1), nx=q1.x-q.x, nz=q1.z-q.z;
   let lo=-E-pad, hi=K.at(-1)[0];
   if (Math.abs(nx)<1e-4) { if (q.x>=-E) lo=hi; } else { const b=(-E-q.x)/nx; if (nx<0) lo=Math.max(lo,b); else hi=Math.min(hi,b); }
   if (lo>hi) lo=hi;
   rowsB.push(K.map(([k]) => { const l=Math.min(hi,Math.max(lo,k)); return [q.x+nx*l,q.y+yAt(l),q.z+nz*l]; })); last={q,nx,nz};
   if (q.x<-1.3 && q.x>-E+.3) dashB.push([-.7,.7].map((l) => [q.x+nx*l,q.y+lift,q.z+nz*l]));
   if (q.x<-36) break;
  }
  const left=[]; for (let u=0; u<=z0+3; u+=.5) left.push(Q.trackPt(P.branch+u,E));
  const coverB=new T.Group(); coverB.add(sheet(rowsB),sheet(dashB,tar),fence(left));
  for (let k=-E-pad; k<=E+pad; k+=1.8) { const m=new T.Mesh(bushG,bushM); m.position.set(last.q.x+last.nx*k,last.q.y+.9,last.q.z+last.nz*k); m.scale.y=.8; coverB.add(m); }
  coverA.visible=coverB.visible=false; track.s.add(coverA,coverB); Object.assign(track,{coverA,coverB});
 }
 const RAINBOW = ['#ff5252', '#ffab40', '#ffd740', '#69f0ae', '#40c4ff', '#b388ff'];
 function kartCar(K3, c) {
  const g = new T.Group(), spr = new T.Sprite(new T.SpriteMaterial({ transparent: true, alphaTest: 0.05, fog: true }));
  spr.center.set(0.5, 0.02); g.add(spr);
  const sh = new T.Mesh(new T.PlaneGeometry(2.6, 1.8).rotateX(-PI / 2), new T.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false })); sh.position.y = 0.06; g.add(sh);
  const fire = new T.Sprite(new T.SpriteMaterial({ map: K3.glowT, color: '#ff9100', blending: T.AdditiveBlending, depthWrite: false })), spark = new T.Sprite(new T.SpriteMaterial({ map: K3.glowT, blending: T.AdditiveBlending, depthWrite: false }));
  const shd = new T.Sprite(new T.SpriteMaterial({ map: K3.bubble, transparent: true, depthWrite: false })); shd.scale.setScalar(3.6);
  if (!K3.jetG) {
   K3.jetG = new T.ConeGeometry(1, 1, 12, 1, true).translate(0, 0.5, 0).rotateX(-PI / 2);
   const jm = (c, o) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
   K3.jetOut = jm('#ff6d00', 0.75); K3.jetIn = jm('#fff3b0', 0.95);
  }
  const jet = new T.Group();
  for (const x of [-0.38, 0.38]) for (const [m, r] of [[K3.jetOut, 0.3], [K3.jetIn, 0.15]]) { const c = new T.Mesh(K3.jetG, m); c.position.set(x, 0, -1.15); c.userData.r = r; jet.add(c); }
  jet.add(fire); fire.position.set(0, 0, -1.3);
  g.add(jet, spark, shd); K3.s.add(g);
  return { c, g, spr, sh, fire, jet, spark, shd, h0: null, tilt: 0, bst: 0 };
 }
 const cxImages = new Map(), cxRides = new Map(), cxSigns = new Map();
 const cxRoot = 'art/kart/chaos/';
 const CXGAIT = {
  walker: { fr: ['', '-3', '-2', '-4'], len: 5.2, bob: 0.1, sway: 0, h: 1, seat: 220, back: [] },
  boar: { fr: ['', '-2', '-3', '-4'], len: 4.4, bob: 0.13, sway: 0, h: 1, seat: 220, back: ['f', 'fl'] },
  jiao: { fr: ['', '-2'], len: 3.4, bob: 0.06, sway: 0.07, h: 1.45, seat: 150, back: ['b', 'br'] },
 };
 const cxFrame = (f) => { const G = CXGAIT[f.car]; return Math.abs(f.v) > 0.1 ? Math.floor(((f.prog % G.len) + G.len) % G.len / G.len * G.fr.length) : 0; };
 let cxSeats, cxLoading;
 function cxImage(path) {
  if (!cxImages.has(path)) {
   const img = new Image();
   img.crossOrigin = 'anonymous';
   img.src = path + '?v=' + ART_VERSION;
   cxImages.set(path, img);
  }
  const img = cxImages.get(path);
  return img.complete && img.naturalWidth ? img : null;
 }
 function cxPrepare() {
  loadAlive();
  if (cxLoading) return;
  cxLoading = fetch(cxRoot + 'seats.json?v=' + ART_VERSION)
   .then(r => { if (!r.ok) throw Error(r.status); return r.json(); })
   .then(data => { cxSeats = data; })
   .catch(() => { cxSeats = {}; });
  for (const angle of new Set(KV)) for (const car of Object.keys(CXGAIT)) cxImage(cxRoot + car + '-' + angle + '.webp');
  for (const role of ['rider', 'ped']) for (let i = 0; i < 6; i++) cxImage(cxRoot + role + i + '.webp');
  for (const key of [ 'warn','truck','police','sign-limit','meat','badge-boar','badge-walker','badge-jiao','pray','gang','gang-2'])
   cxImage(cxRoot + key + '.webp');
  for (const key of ['wing', 'guard', 'foam', 'bot', 'fate', 'heart', 'stamp', 'tofu', 'jet', 'portal', 'star', 'prism']) cxImage('art/kart/powers/' + key + '.webp');
 }
 function cxTexture(image, key) {
  const tx = new T.CanvasTexture(image);
  tx.encoding = T.sRGBEncoding;
  tx.name = key;
  return tx;
 }
 function cxSign(key, limit) {
  const id = key + (limit ?? '');
  if (cxSigns.has(id)) return cxSigns.get(id);
  let image = cxImage((key[0] === '@' ? 'art/kart/powers/' + key.slice(1) : cxRoot + key) + '.webp');
  if (!image) return null;
  if (key === 'sign-limit') {
   const canvas = document.createElement('canvas');
   canvas.width = image.width; canvas.height = image.height;
   const ctx = canvas.getContext('2d');
   ctx.drawImage(image, 0, 0);
   ctx.fillStyle = '#201f28'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
   ctx.font = '900 ' + Math.round(canvas.width * 0.36) + 'px sans-serif';
   ctx.fillText(String(limit), canvas.width / 2, canvas.height * 0.30, canvas.width * 0.54);
   image = canvas;
  }
  const tx = cxTexture(image, id);
  cxSigns.set(id, tx);
  return tx;
 }
 const cxTorso = new WeakMap();
 function cxDriver(sheet, view) {
  const row = view === 'b' || view === 'br' ? 1 : view === 'l' ? 2 : 0;
  if (!cxTorso.has(sheet)) cxTorso.set(sheet, []);
  const poses = cxTorso.get(sheet);
  if (poses[row]) return poses[row];
  const w = sheet.width / 3, h = sheet.height / 4;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(sheet, w, row * h, w, h, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h).data;
  let left = w, right = 0, top = h, bottom = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
   if (pixels[(y * w + x) * 4 + 3] < 16) continue;
   left = Math.min(x, left); right = Math.max(x, right);
   top = Math.min(y, top); bottom = Math.max(y, bottom);
  }
  if (right <= left || bottom <= top) return null;
  return poses[row] = [w + left, row * h + top, right - left + 1, Math.round((bottom - top + 1) * 0.78)];
 }
 function cxRide(f, view) {
  const G = CXGAIT[f.car]; if (!G) return null;
  let key = f.car + '-' + view + G.fr[cxFrame(f)];
  if (!cxImage(cxRoot + key + '.webp')) key = f.car + '-' + view;
  const id = Q.CHARS[f.c].id, cacheKey = id + '/' + key;
  if (cxRides.has(cacheKey)) {
   const tx = cxRides.get(cacheKey);
   cxRides.delete(cacheKey); cxRides.set(cacheKey, tx);
   return tx;
  }
  const base = cxImage(cxRoot + key + '.webp'), sheet = cxImage('art/pop/walk-' + id + '.webp');
  const seat = cxSeats?.[f.car]?.[view];
  if (!base || !sheet || !seat) return null;
  const crop = cxDriver(sheet, view);
  if (!crop) return null;
  const [x, y, ...win] = seat, h = Math.min(y - 6, win[4] || G.seat), w = Math.round(crop[2] * h / crop[3]);
  const canvas = document.createElement('canvas');
  canvas.width = base.width; canvas.height = base.height;
  const g = canvas.getContext('2d'), behind = G.back.includes(view);
  if (!behind) g.drawImage(base, 0, 0);
  if (seat.length) {
   g.save();
   if (win.length >= 4) { g.beginPath(); g.rect(win[0], win[1], win[2] - win[0], win[3] - win[1]); g.clip(); }
   g.drawImage(sheet, ...crop, Math.round(x - w / 2), y - h, w, h);
   g.restore();
  }
  if (behind) g.drawImage(base, 0, 0);
  const tx = cxTexture(canvas, cacheKey);
  cxRides.set(cacheKey, tx);
  if (cxRides.size > 48) {
   const oldest = cxRides.keys().next().value;
   cxRides.get(oldest).dispose(); cxRides.delete(oldest);
  }
  return tx;
 }

 const chaosTexes = {};
 let mountT = null;
 const mountTex = () => mountT || (mountT = canvasTex(128, 128, (g) => {
  const gr = g.createLinearGradient(0, 0, 128, 128);
  ['#ffe082', '#ffb300', '#ff6e40', '#e040fb', '#7c4dff'].forEach((c, i) => gr.addColorStop(i / 4, c));
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.moveTo(0, 40); g.lineTo(40, 0); g.lineTo(64, 0); g.lineTo(0, 64); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 12; g.strokeRect(6, 6, 116, 116);
  g.fillStyle = '#fff'; for (const [x, y] of [[24, 24], [104, 24], [24, 104], [104, 104]]) { g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 3 : 9; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.fill(); }
 }));
 const chaosTex = (txt, bg) => chaosTexes[txt] || (chaosTexes[txt] = (() => {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = bg ? 256 : 128; c.height = 128;
  if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(8, 8, 240, 112, 24); g.fill(); g.lineWidth = 8; g.strokeStyle = '#23222e'; g.stroke(); }
  g.font = `900 ${bg ? 56 : 96}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#23222e'; g.fillText(txt, c.width / 2, 68);
  const tx = new T.CanvasTexture(c); tx.encoding = T.sRGBEncoding; return tx;
 })());
 function streetPaint() {
  const xyz = [];
  for (const s of Q.TRACK.crossings) {
   const at = (d,l) => {
    const p = Q.trackPt(s+d,l);
    return [p.x,p.y+.064,p.z];
   };
   const quad = (a,b,l,r) => xyz.push(...at(a,l),...at(b,l),...at(a,r),...at(b,l),...at(b,r),...at(a,r));
   for (let j=-5; j<=5; j++) for (let i=-2; i<2; i++) quad(i,i+1,j*1.16-.36,j*1.16+.36);
   quad(-3.64,-3.32,-6.32,6.32);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  return new T.Mesh(g,new T.MeshBasicMaterial({color:'#fff9e9',side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
 }
 function trafficLamp(phase) {
  const key = 'lamp' + phase;
  if (!cxSigns.has(key)) cxSigns.set(key, canvasTex(192,576,g => {
   const box = (x,y,w,h,r,c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x,y,w,h,r); g.fill(); };
   const pole = g.createLinearGradient(80,0,112,0);
   ['#17273c','#97a7b6','#435365','#162237'].forEach((c,i) => pole.addColorStop(i/3,c));
   box(80,264,32,304,8,pole); box(64,536,64,40,8,'#18253a');
   for (let i=0;i<4;i++) box(80,408+32*i,32,16,0,'#ffd43d');
   box(28,8,136,296,32,'#19233b'); box(32,12,128,288,28,'#fdb93d'); box(40,20,112,272,24,'#253448');
   ['#ff303a','#ffbf13','#1ffb99'].forEach((c,i) => {
    const y=72+i*84;
    box(52,y-44,88,80,40,'#0a0f1c');
    g.shadowBlur = i===phase ? 28 : 0; g.shadowColor = c;
    box(64,y-32,64,64,32,i===phase ? c : '#374255');
    g.shadowBlur=0;
    if (i===phase) { box(80,y-20,32,8,4,'#ffffffbd'); box(80,y-4,32,8,4,'#fff7'); }
   });
  }));
  return key;
 }
 function chaosRender(K3, st, t) {
  const pool = K3.cxPool || (K3.cxPool = []); let n = 0;
  const put = (key, txt, x, y, z, size, limit, flip = false) => {
   let sp = pool[n++];
   if (!sp) { sp = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthWrite: false })); sp.center.set(0.5, 0); K3.s.add(sp); pool.push(sp); }
   let tex = cxSign(key, limit);
   if (flip && tex) {
    const id = key + '-mirror';
    if (!cxSigns.has(id)) {
     const mirror = tex.clone(); mirror.offset.x = 1; mirror.repeat.x = -1; mirror.needsUpdate = true;
     cxSigns.set(id,mirror);
    }
    tex = cxSigns.get(id);
   }
   tex = tex || chaosTex(txt, limit ? "#ffd54f" : null); if (sp.material.map !== tex) { sp.material.map = tex; sp.material.needsUpdate = true; }
   sp.visible = true; sp.position.set(x, y, z); sp.scale.set(size * tex.image.width / tex.image.height, size, 1);
  };
  const cx = st.cx, blink = S(t * 12) > 0;
  if (cx && !K3.zebra) { K3.zebra = streetPaint(); K3.s.add(K3.zebra); }
  if (K3.zebra) K3.zebra.visible = !!cx;
  if (cx) {
   cxPrepare();
   for (const p of cx.cross) {
    const age = p.fellAt == null ? -1 : Math.max(0,st.t-p.fellAt);
    const phase = age >= 0 || Math.abs(p.lat) < Q.TRACK.w/2 ? 0 : p.speed ? 1 : 2;
    for (const side of [-1,1]) {
     const a = Q.trackPt(p.s+2.8, side*(Q.TRACK.w/2+.64));
     put(trafficLamp(phase),'',a.x,a.y,a.z,6.4);
    }
    const u = Math.min(1,Math.max(0,age)/.6), step = p.steps * 3.6;
    const pos = Q.trackPt(p.s + 4*u, p.lat - p.side * 2.4 * u);
    const frame = age >= 0 ? age < .6 ? 3 : age < 1 ? 4 : 5 : p.speed ? Math.floor(step)%2 ? 1 : p.speed > 2 ? 2 : 0 : 0;
    const lift = age >= 0 ? 12*u*(1-u) : p.speed ? .12*Math.abs(S(step*PI)) : 0;
    put('ped'+frame,'🚶',pos.x,pos.y+lift,pos.z,[2.8,2.92,2.5,2.16,2.08,2.2][frame],null,p.side>0);
   }
   for (const e of cx.ev) {
    const E = Q.KEVENTS[e.k], warn = st.t < e.t0;
    if (warn && blink) put('warn', '⚠️', e.x, e.y + 4.4, e.z, 2.4);
    if (e.k === 'sanbao') {
     const age = st.t - e.fellAt;
     const frame = !e.down ? 0 : age < .16 ? 1 : age < .52 ? 2 : age < .88 ? 3 : age < 1.28 ? 4 : 5;
     put('rider'+frame,'🛵',e.x,e.y,e.z,[3.2,3.2,3.84,2.48,2.48,2.48][frame],null,e.side>0);
    }
    else if (e.k === 'food') { if (st.t < e.t1) put('truck', '🚚', e.x, e.y, e.z, 4.2); }
    else if (e.k === 'gang') e.men.forEach((m, j) => put(j % 2 ? 'gang-2' : 'gang', '💪', m.x, m.y, m.z, 2.4));
    else if (e.k === 'police') {
     put('police', '🚓', e.x, e.y, e.z, 3.8);
     const p = Q.trackPt(e.s - 16, (e.side || 1) * (Q.TRACK.w / 2 + 0.15));
     const limit = Math.round(E.limit * Q.KART.vmax * 3.6);
     put('sign-limit', `限速 ${limit}`, p.x, p.y + 0.4, p.z, 4.2, limit);
    }
   }
   for (const m of cx.food) put('meat', '🍖', m.x, m.y, m.z, 2.2);
   for (const d of cx.pray || []) if (!(d.t > 0)) put('pray', '🙏', d.x, d.y, d.z, 2.2);
   const M = K3.mbM || (K3.mbM = []);
   (cx.mb || []).forEach((b, j) => {
    let m = M[j];
    if (!m) {
     if (!K3.mbMat) { const tx = mountTex(); K3.mbMat = new T.MeshStandardMaterial({ map: tx, emissive: '#ffffff', emissiveMap: tx, emissiveIntensity: 0.5, roughness: 0.2, metalness: 0.3, transparent: true, opacity: 0.86, depthWrite: false }); }
     m = new T.Group();
     const body = new T.Mesh(K3.boxGeo, K3.mbMat), icon = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthWrite: false }));
     const halo = new T.Sprite(new T.SpriteMaterial({ map: K3.glowT, color: '#f3a6ff', blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 }));
     body.scale.setScalar(1.2); body.renderOrder = 1; icon.scale.setScalar(1); icon.renderOrder = 2; halo.scale.setScalar(3.2);
     m.add(halo, icon, body); m.userData = { body, icon }; K3.s.add(m); M[j] = m;
    }
    m.visible = !(b.t > 0);
    const ic = m.userData.icon, tex = cxSign('badge-' + Q.KMOUNT.mounts[Math.floor(t * 1.5 + j) % Q.KMOUNT.mounts.length]);
    ic.visible = !!tex; if (tex && ic.material.map !== tex) { ic.material.map = tex; ic.material.needsUpdate = true; }
    m.userData.body.rotation.set(t * 0.6, t * 1.1 + j, 0); m.position.set(b.x, b.y + 1.6 + S(t * 2.6 + j) * 0.18, b.z);
   });
  }
  if (st.cx) {
   for (const f of st.fighters) {
    if (f.gone) continue;
    const hv = K3.cars.get(f.slot)?.hov || 0;
    if (f.khov > 0) put('@wing', '🪽', f.x, f.y + hv + 0.2, f.z, 2.4);
    if (f.kinv > 0) { put('@guard', '🛡️', f.x, f.y - 0.4, f.z, 3.6); put('@foam', '🍺', f.x, f.y + 2.2, f.z, 1.4); }
    if (f.ksa > 0 && Q.CHARS[f.c].id === 'ami') put('@bot', '🤖', f.x, f.y + 2.4, f.z, 1.6);
    if (f.ksa > 0 && Q.CHARS[f.c].id === 'jing') put('@jet', '💨', f.x, f.y, f.z, 2);
    if (f.kmT > 0 && !kartMe.includes(f.slot)) put(f.kmk === 'fate' ? '@fate' : f.kmk === 'stamp' ? '@stamp' : '@heart', f.kmk === 'fate' ? Q.KFATE[f.fate] : f.kmk === 'stamp' ? '補件' : '💗', f.x, f.y + 2.4, f.z, 1.6);
   }
   for (const p of st.ktofu || []) put('@tofu', '🍮', p.x, p.y, p.z, 0.9);
   const now = performance.now() / 1000;
   K3.pfx = (K3.pfx || []).filter((q) => now < q.t1);
   for (const q of K3.pfx) {
    const f = q.slot != null && st.fighters.find((g) => g.slot === q.slot), k = (q.t1 - now) / q.life;
    put(q.key, '✨', f && !q.fixed ? f.x : q.x, (f && !q.fixed ? f.y : q.y) + q.dy, f && !q.fixed ? f.z : q.z, q.size * (q.grow ? 1 + (1 - k) * 0.6 : 1));
   }
  }
  for (let i = n; i < pool.length; i++) pool[i].visible = false;
 }
 function kartRender(st, t, dt, me) {
  const K3 = kart || (kart = kartBuild()), { s, cam } = K3, fs = st.fighters, KC = Q.KART, E = Q.BOSS.entry;
  const follow = me.map((sl) => fs.find((f) => f.slot === sl)).filter(Boolean).map(f => Q.kartCamera(st, f));
  if (!follow.length) follow.push(fs.find((f) => f.rank === 1) || fs[0]);
  const sw = st.intro > 0 ? Math.min(1, Math.max(0, (st.intro - E.count) / (E.fly + E.wait))) : 0;
  K3.st = st;
  K3.pp = K3.pp.filter((q) => { q.life -= dt; if (q.life <= 0) { s.remove(q.sp); q.sp.material.dispose(); return false; } q.vy -= 14 * dt; q.sp.position.x += q.vx * dt; q.sp.position.y += q.vy * dt; q.sp.position.z += q.vz * dt; q.sp.material.opacity = Math.min(1, q.life * 2); return true; });
  K3.rings = K3.rings.filter((q) => { q.life -= dt; if (q.life <= 0) { s.remove(q.m); q.m.material.dispose(); return false; } const k = 1 - q.life / 0.6; q.m.scale.setScalar(1 + k * 5); q.m.material.opacity = (1 - k) * 0.8; return true; });
  for (const f of fs) {
   let o = K3.cars.get(f.slot);
   if (!o || o.c !== f.c) { if (o) s.remove(o.g); o = kartCar(K3, f.c); K3.cars.set(f.slot, o); }
   const gy = f.gy || 0, up = f.y - gy;
   o.g.visible = !f.gone; o.g.position.set(f.x, gy, f.z);
   o.shd.visible = f.ksh > 0; if (o.shd.visible) { o.shd.position.y = 1.8; o.shd.material.opacity = f.ksh < 1.5 ? 0.5 + 0.5 * S(t * 20) : 1; }
   const wr = o.h0 === null || !(dt > 0) ? 0 : wrapA(f.h - o.h0) / dt; o.h0 = f.h;
   o.tilt += (Math.max(-0.18, Math.min(0.18, -wr * 0.06 - f.dr * 0.08)) - o.tilt) * Math.min(1, dt * 8);
   const G = st.cx && CXGAIT[f.car], ph = G ? f.prog / G.len * PI * G.fr.length / 2 : 0;
   o.spr.position.y = up + (f.v > 1 ? Math.abs(S(G ? ph : t * 18 + f.slot)) * (G ? G.bob : 0.04) : 0);
   o.hov = (o.hov || 0) + ((f.khov > 0 ? 1.2 + S(t * 5) * 0.15 : 0) - (o.hov || 0)) * Math.min(1, dt * 6);
   o.spr.position.y += o.hov;
   if (G && G.sway) {
    const amp = 1 + ((f.boost > 0 || f.rush) ? 1.5 : 0) + ((f.spin > 0 || f.hold > 0) ? 2.5 : 0);
    o.swA = (o.swA || amp) + (amp - (o.swA || amp)) * Math.min(1, dt * 4);
    const mv = f.v > 1 ? S(f.prog / G.len * PI) : 0;
    o.sway = (S(t * 2.4 + f.slot) * 0.5 + mv * 0.8) * G.sway * o.swA;
    o.pitch = (S(t * 3.3 + f.slot * 1.7) * 0.5 + mv * 0.5) * 0.035 * o.swA;
    o.spr.position.y += o.pitch * 2;
   } else o.swA = o.sway = o.pitch = 0;
   o.sh.scale.setScalar(Math.max(0.25, 1 - up * 0.15));
   const fly2 = f.fly === 2 && !f.gone;
   o.air = (o.air || 0) + ((fly2 ? 1 : 0) - (o.air || 0)) * Math.min(1, dt * (fly2 ? 6 : 3));
   o.sqv = (o.sqv || 0) + (-(o.sq || 0) * 220 - (o.sqv || 0) * 14) * dt; o.sq = (o.sq || 0) + o.sqv * dt;
   if (!o.tr) { o.tr = Array.from({ length: 40 }, () => { const sp = new T.Sprite(new T.SpriteMaterial({ map: K3.glowT, color: '#b3e5fc', blending: T.AdditiveBlending, depthWrite: false, transparent: true })); sp.visible = false; s.add(sp); return { sp, age: 9 }; }); o.tri = 0; }
   const fx = S(f.h), fz = Cs(f.h), fl = Math.max(0, f.boost) > 0 && !f.gone;
   o.bst += ((fl ? 1 : 0) - o.bst) * Math.min(1, dt * (fl ? 10 : 2.5));
   if ((fly2 || fl) && dt > 0) for (let n = 0; n < 2; n++) {
    const q = o.tr[o.tri = (o.tri + 1) % o.tr.length]; q.age = 0; q.life = fly2 ? 0.6 : 0.35;
    q.sp.material.color.set(fly2 ? RAINBOW[(o.tri >> 1) % RAINBOW.length] : n ? '#ffab40' : '#ff3d00');
    const back = 1.2 + n * 0.5, j = (Math.random() - 0.5) * 0.6;
    q.sp.position.set(f.x - fx * back + fz * j, f.y + (fly2 ? 0.6 : 0.4), f.z - fz * back - fx * j);
   }
   for (const q of o.tr) { q.age += dt; const L = q.life || 0.45; q.sp.visible = q.age < L; if (q.sp.visible) { const k = 1 - q.age / L; q.sp.scale.setScalar(1.4 * k + 0.2); q.sp.material.opacity = k; } }
   o.vh = f.h + (f.spin > 0 ? (KC.spin - f.spin) * PI * 4 : 0);
   o.jet.visible = o.bst > 0.05;
   if (o.jet.visible) {
    o.jet.position.set(0, up + 0.45, 0); o.jet.rotation.y = f.h;
    for (const c of o.jet.children) if (c.userData.r) { const L = (1.2 + 1.6 * o.bst) * (0.8 + Math.random() * 0.4) * (c.userData.r < 0.2 ? 0.7 : 1); c.scale.set(c.userData.r * o.bst, c.userData.r * o.bst, L); }
    o.fire.scale.setScalar((1.4 + Math.random() * 0.8) * o.bst);
   }
   o.spark.visible = !!f.dr; if (f.dr) { o.spark.material.color.set(f.dc >= KC.driftCharge ? '#ff6d00' : '#40c4ff'); o.spark.position.set(-fx * 1.1 + fz * f.dr * 0.8, 0.3, -fz * 1.1 - fx * f.dr * 0.8); o.spark.scale.setScalar(0.6 + Math.random() * 0.5); }
  }
  K3.boxes.forEach((m, j) => { m.visible = !(st.kb && st.kb[j] > 0); m.userData.body.rotation.set(t * 0.7, t * 1.3 + j, 0); m.position.y = Q.kartBoxes[j].y + 1.4 + S(t * 3 + j) * 0.15; });
  K3.arrowTex.offset.y = (t * 1.2) % 1;
  const pool = (arr, n, tex, size) => { while (arr.length < n) { const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true })); sp.center.set(0.5, 0); sp.scale.setScalar(size); s.add(sp); arr.push(sp); } arr.forEach((sp, i) => { sp.visible = i < n; }); return arr; };
  pool(K3.peels, (st.kp || []).length, K3.peelT, 1.2).forEach((sp, i) => { const p = st.kp[i]; if (p) sp.position.set(p.x, p.y, p.z); });
  pool(K3.tickets, (st.kt || []).length, K3.ticketT, 1.1).forEach((sp, i) => { const p = st.kt[i]; if (p) { sp.position.set(p.x, p.y - 0.5, p.z); sp.material.rotation = S(t * 12 + i) * 0.4; } });
  chaosRender(K3, st, t);
  const W = viewWidth, H = viewHeight, split = follow.length > 1, vh = split ? H / 2 : H;
  renderer.setScissorTest(split);
  follow.forEach((F, k) => {
   const o = K3.cars.get(F.slot), fwd = (o.hs = o.hs === undefined ? F.h : o.hs + wrapA(F.h - o.hs) * Math.min(1, dt * 5));
   const zone=Q.kartZone(F.prog), interior=zone!=='street', lap=Q.trackLap(F.prog), last=lap===KC.laps;
   const localDistance=F.prog-(lap-1)*Q.trackPath.L;
   const nearCrest=Math.max(0,1-Math.abs(localDistance-K3.summit+6)/37);
   const vista=nearCrest*nearCrest*(3-2*nearCrest);
   const approachingSplit=localDistance>=Q.kartUnder.s1;
   K3.signPost.visible=approachingSplit && zone!=='office';
   K3.turnBoard.visible=approachingSplit && !last; K3.barrier.visible=false;
   if (K3.coverA) { K3.coverA.visible=!last; K3.coverB.visible=last; }
   K3.officeBoard.visible=approachingSplit && last && zone!=='office';
   setTrackVisibility(K3,zone,last && approachingSplit);
   setRailMode(K3, !!st.cx);
   K3.sun.intensity=interior ? .44 : 1; K3.hemi.intensity=zone==='tunnel' ? .64 : 1.08;
   K3.summitLight.intensity=vista*1.1;
   K3.tunnelLight.intensity=zone==='tunnel' ? 1.25 : .43;
   const air=o.air || 0, bst=o.bst || 0, a=fwd+PI*sw*sw, back=(interior ? 5.6 : 6.4)+6*sw+3.5*air+1.6*bst;
   const up=(zone==='office' ? 1.87 : 2.6)+2.4*sw+1.4*air, gy=F.gy || 0;
   const shake=k===0 && !CALM ? (Math.random()-.5)*(K3.shake+bst*0.06) : 0;
   const eye=Q.kartChaseEye(F,a,back,up+shake,air);
   cam.position.set(eye.x,eye.y,eye.z);
   const statueAngle=Math.atan2(K3.buddha.x-cam.position.x,K3.buddha.z-cam.position.z);
   const aim=fwd+Math.max(-.8,Math.min(.8,wrapA(statueAngle-fwd)))*vista*.90;
   const lookAhead=4+vista*13;
   cam.lookAt(F.x+S(aim)*lookAhead,gy+(zone==='office' ? 2.8 : 1.3)-air*.6+vista*4.1,F.z+Cs(aim)*lookAhead);
   cam.fov = 62 + Math.min(1.4, F.v / KC.vmax) * 8 + air * 16 + bst * 12 + (k === 0 ? (K3.kick || 0) * 8 : 0) + vista * 13; cam.aspect = W / vh;
   if (k === 0) kartWind(Math.max(air, bst * 0.8)); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
   if (Q.kartAlive) Q.kartAlive.update(st, t, dt, cam, F, ART_VERSION, k === 0);
   for (const f of fs) {
    const c = K3.cars.get(f.slot), rel = wrapA(Math.atan2(cam.position.x - f.x, cam.position.z - f.z) - (c.vh ?? f.h)), i = ((Math.round(rel / (PI / 4)) % 8) + 8) % 8, tex = (st.cx && cxRide(f, KV[i])) || kartTex(f.c, KV[i]), img = tex.image;
    c.spr.visible = !!(img && img.width);
    if (!c.spr.visible) continue;
    if (c.spr.material.map !== tex) { c.spr.material.map = tex; c.spr.material.needsUpdate = true; }
    const h = KH[KV[i]] * ((st.cx && CXGAIT[f.car]?.h) || 1), w = h * img.width / img.height;
    const sq = Math.max(-0.3, Math.min(0.3, c.sq || 0));
    const pz = 1 + (c.pitch || 0);
    c.spr.scale.set((KFLIP[i] ? -w : w) * (1 - sq * 0.6) * pz, h * (1 + sq) * pz, 1); c.spr.material.rotation = c.tilt * (i === 0 || i === 4 ? 1 : 0.5) + (c.air || 0) * S(t * 5 + f.slot) * 0.1 + (c.sway || 0);
   }
   if (split) { const y = k ? 0 : vh; renderer.setViewport(0, y, W, vh); renderer.setScissor(0, y, W, vh); }
   renderer.render(s, cam);
  });
  if (split) { renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H); }
  K3.shake = Math.max(0, K3.shake - dt * 2); K3.kick = Math.max(0, (K3.kick || 0) - dt * 3);
  const layer = document.getElementById('tags'), seen = new Set();
  if (!split) for (const f of fs) {
   if (f.gone || follow.includes(f)) continue;
   const v = tmpV.set(f.x, f.y + 2.8, f.z).project(cam), d = Math.hypot(f.x - cam.position.x, f.z - cam.position.z);
   if (v.z > 1 || d > 90) continue;
   const key = 'k' + f.slot + ':' + f.c; seen.add(key);
   let el = tagEls.get(key);
   if (!el || !el.isConnected) { el = document.createElement('div'); el.className = 'tag'; el.style.setProperty('--pc', f.team === 0 ? Q.PCOLORS[f.slot] : '#546e7a'); el.style.setProperty('--pt', f.team === 0 ? Q.PTEXT[f.slot] : '#fff'); tagEls.set(key, el); layer.append(el); }
   const txt = `${f.rank} ${Q.who(f)}`; if (el.textContent !== txt) el.textContent = txt;
   el.style.transform = `translate(${(v.x + 1) / 2 * W}px,${(1 - v.y) / 2 * H}px) translate(-50%,-100%)`;
  }
  for (const [k, el] of tagEls) if (!seen.has(k)) { el.remove(); tagEls.delete(k); }
 }
 const KEV = new Set(['kdrift', 'kboost', 'kwall', 'kjump', 'kland', 'kfin', 'kitem', 'kuse', 'khit', 'kblock', 'kbump', 'kcop', 'kcop_ok', 'kcam', 'kcam_ok', 'kshortcut', 'kclose', 'keat', 'kbolt', 'kfall', 'ktow', 'kpant', 'kmeat', 'ktame', 'kmount', 'kbless', 'kgang', 'kport', 'kram', 'kslip', 'kstamp', 'kflash', 'kcharm', 'kfate', 'kvote', 'kbao', 'kcrack', 'ktrash', 'kbag', 'kbuddha', 'kice', 'ksplash', 'kthunder', 'kzap', 'kvolt', 'kslipstream']);
 const KSFX = { kport: 'kboost', kram: 'khit', kslip: 'khit', kstamp: 'kbump', kflash: 'kbump', kcharm: 'kbump', kfate: 'kitem', kvote: 'kboost', kbao: 'kbless', kcrack: 'kboost', ktrash: 'kboost', kbag: 'kbump', kcam: 'kcop', kcam_ok: 'kbless', kshortcut: 'kboost', kbuddha: 'kbless', kcop_ok: 'kbless', kice: 'kdrift', ksplash: 'kfall', kvolt: 'kboost', kzap: 'khit', kslipstream: 'kboost' };
 let kartMe = [0];
 let windEl = null;
 function kartWind(a) {
  if (!windEl || !windEl.isConnected) { windEl = document.createElement('div'); windEl.className = 'kwind'; document.getElementById('fxLayer').append(windEl); }
  windEl.style.opacity = CALM ? 0 : (a * 0.9).toFixed(2);
 }
 const kpop = (str) => {
  const layer = document.getElementById('fxLayer');
  layer.querySelectorAll('.kpop').forEach((n) => n.remove());
  const el = document.createElement('div'); el.className = 'kpop'; el.textContent = str;
  layer.append(el); setTimeout(() => el.remove(), 1200);
 };
 let ringG = null;
 const kBurst = (x, y, z, n, cs, sp) => {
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
 Q.kartFx = (e, mine) => {
  if (!kart) return;
  if (e.k === 'kwall' && mine) kart.shake = 0.5;
  if (e.k === 'kland' && mine) kart.shake = Math.max(kart.shake, 0.2);
  if ((e.k === 'khit' || e.k === 'kbump') && mine) kart.shake = Math.max(kart.shake, e.k === 'khit' ? 0.5 : 0.3);
  const o = kart.cars.get(e.n), f = kart.st && kart.st.fighters.find((g) => g.slot === e.n);
  if (e.k === 'kboost') {
   kRing(e.x, e.y, e.z); kBurst(e.x, e.y + 0.4, e.z, 10, ['#ff6d00', '#ffd54f', '#fff'], 5);
   if (mine && !CALM) kart.kick = 1;
  }
  if (e.k === 'kjump' && f && f.fly === 2) {
   if (o) { o.sqv = (o.sqv || 0) + 5; o.ramp = 1; }
   kBurst(e.x, e.y + 0.5, e.z, 26, ['#ffd54f', '#ff4081', '#40c4ff', '#69f0ae'], 9);
   if (mine) { kart.shake = Math.max(kart.shake, 0.25); kpop('起飛！'); }
  }
  if (e.k === 'kbless') { kBurst(e.x, e.y + 1.4, e.z, 18, ['#ffd54f', '#fff8e1', '#ff8f00'], 5); if (mine) kpop('神明保佑！加速 🙏'); }
  if (e.k === 'kgang') { kBurst(e.x, e.y + 1, e.z, 12, ['#90a4ae', '#fff'], 4); if (o) o.sqv = (o.sqv || 0) - 5; if (mine) { kart.shake = Math.max(kart.shake, 0.35); kpop('被 8+9 攔轎！'); } }
  if (Q.kartAlive) Q.kartAlive.onEvent(e, mine, { kRing, kBurst, kick: (v) => { if (!CALM) kart.kick = Math.max(kart.kick || 0, v); }, shake: (v) => { kart.shake = Math.max(kart.shake, v); }, pop: kpop });
  if (e.k === 'kvote' && mine) kpop('凍蒜加持！加速 📣');
  if (e.k === 'kbao' && mine) kpop('熱肉圓！體力全滿 🥟');
  if (e.k === 'kcrack') { kBurst(e.x, e.y + 1.2, e.z, 18, ['#ff5252', '#ffd54f', '#fff'], 7); if (mine) kpop('犁炮無敵！衝散攔轎 🧨'); }
  if (e.k === 'kcam') { kRing(e.x, e.y, e.z); kBurst(e.x, e.y + 1.5, e.z, 18, ['#ffffff', '#ffd54f', '#ff5252'], 7); if (mine) { kart.shake = Math.max(kart.shake, 0.35); kpop('📸 超速 80 拍照定格！'); } }
  if (e.k === 'kshortcut') { kRing(e.x, e.y, e.z); kBurst(e.x, e.y + 0.8, e.z, 16, ['#ffd54f', '#00e5ff', '#fff'], 6); if (mine) { if (!CALM) kart.kick = Math.max(kart.kick || 0, 0.85); kpop('⚡ 抄捷徑超車！'); } }
  if (e.k === 'kbuddha') { kRing(e.x, e.y, e.z); kBurst(e.x, e.y + 1.6, e.z, 24, ['#ffd54f', '#fff8e1', '#ffab00'], 8); if (mine) kpop('八卦山大佛開光加持！✨'); }
  if (e.k === 'kmount') {
   kRing(e.x, e.y, e.z); kBurst(e.x, e.y + 0.8, e.z, 24, ['#ffd54f', '#e040fb', '#40c4ff', '#fff'], 7);
   if (o) o.sqv = (o.sqv || 0) + 6;
   const V = f && Q.VEHICLES[f.car];
   if (mine && V) { kart.shake = Math.max(kart.shake, 0.2); kpop(f.car === 'kart' ? '坐騎時間到！變回自己的車' : `變身！${V.ic} ${V.n}`); }
  }
  if (e.k.startsWith('kp_') && Q.kpow) {
   const id = e.k.slice(3), P = Q.KPOWERS[id], px = (key, dy, size, life, extra) => (kart.pfx = kart.pfx || []).push({ key, slot: e.n, x: e.x, y: e.y, z: e.z, dy, size, life, t1: performance.now() / 1000 + life, ...extra });
   kRing(e.x, e.y, e.z); kBurst(e.x, e.y + 1, e.z, 14, ['#ffd54f', '#fff', Q.CH_COL[Q.CHARS.findIndex((C) => C.id === id)] || '#40c4ff'], 6);
   if (id === 'xin') px('@prism', 0.6, 4.8, 0.6, { grow: 1 });
   if (id === 'qi') px('@heart', 1.2, 3.2, 0.8, { grow: 1 });
   if (id === 'geng') px('@fate', 1.2, 3.2, 0.8, { grow: 1 });
   if (mine && P) { kpop(P.n + '！'); if (!CALM) kart.kick = 1; }
  }
  if (e.k === 'kport') (kart.pfx = kart.pfx || []).push({ key: '@portal', fixed: 1, x: e.x, y: e.y, z: e.z, dy: -0.4, size: 3.6, life: 0.7, t1: performance.now() / 1000 + 0.7, grow: 1 });
  if (['kram', 'kslip', 'kstamp', 'kflash', 'kcharm', 'kfate'].includes(e.k) && f && !(e.k === 'kfate' && f.fate > 0)) {
   if (!mine) (kart.pfx = kart.pfx || []).push({ key: '@hit-' + Q.CHARS[f.c].id, slot: e.n, dy: 2.2, size: 1.6, life: 1.2, t1: performance.now() / 1000 + 1.2 });
   if (e.k === 'kram') { kBurst(e.x, e.y + 1, e.z, 16, ['#ffd54f', '#ff6d00', '#fff'], 8); (kart.pfx).push({ key: '@star', fixed: 1, x: e.x, y: e.y, z: e.z, dy: 0.2, size: 2.8, life: 0.5, t1: performance.now() / 1000 + 0.5, grow: 1 }); }
   if (mine) kart.shake = Math.max(kart.shake, e.k === 'kram' ? 0.5 : 0.25);
  }
  if (e.k === 'kland' && o) {
   o.sqv = (o.sqv || 0) - (o.ramp ? 7 : 3);
   if (o.ramp) { o.ramp = 0; kRing(e.x, e.y, e.z); kBurst(e.x, e.y + 0.2, e.z, 14, ['#bcaaa4', '#d7ccc8'], 4); if (mine) { kart.shake = Math.max(kart.shake, 0.45); kpop('完美落地！加速'); } }
  }
 };
 Q.render3d = (st, t, dt, me = [0]) => {
  if (!renderer) return;
  if (st.kart) { if (cv.style.transform) cv.style.transform = ''; kartMe = me; return kartRender(st, t, dt, me); }
  if (st.puz && (st.puz.ph === 'kai' || st.puz.ph === 'done')) return warpRender(t, dt, st.puz.ph === 'done' || !!st.puz.go);
  if (warp) warp.t0 = -1;
  fxMe = me;
  if (st.frz > 0) { t = liveT; dt = 0; } else if (stopT > 0) { stopT -= dt; t = liveT; dt = 0; } else liveT = t;
  if (cutEl && !(st.frz > 0 && st.frzK !== 'hit')) { cutEl.remove(); cutEl = null; }
  if (cineEl && !(st.frz > 0 && st.frzK === 'hit')) { const v = cineEl.querySelector('video'); if (v) v.pause(); cineEl.remove(); cineEl = null; }
  lastSt = st; combos(st); spfx(st);
  const alive = [];
  for (const f of st.fighters) {
   const r = rigFor('f' + f.slot, f.c);
   const ko = f.out ? st.t - f.outT : 0;
   const show = !f.out || (!f.gone && ko < KO_SHOW);
   if (!f.out) alive.push(f);
   if (!r) continue;
   r.root.visible = show;
   if (!show) continue;
   r.body.visible = !((f.inv > 0 || ko > KO_SHOW - 0.5) && Math.floor(t * 16) % 2);
   const x3 = X(f.x), y3 = Y(f.y);
   const fall = f.out ? Math.min(1, ko * 5) : f.down > 0 ? Math.min(1, (Q.DOWN - f.down) * 8, f.down * 5) : f.kd ? 0.45 : 0;
   r.root.position.set(x3, y3 + fall * 0.25, Z(f.z));
   r.root.scale.setScalar(f.boss ? Q.BOSS.scale : 1);
   r.root.rotation.z = f.face * PI / 2 * fall;
   animate(r, f, t, dt);
   placeBlob(r, x3, y3, 0);
   trails(r, f, x3, y3, dt);
   lockRing(r, f, x3, st);
   r.fx.shield.visible = f.block && !r.poses;
  }
  sweep();
  const g = st.gate, zs = st.zones || [];
  const sides = g ? Q.bossGateMembers(st).map((f) => Q.bossGateSide(g, f)) : [];
  const bossItems = [...(st.coins || []).map((c) => ({ ...c, k: 'coin', bz: 1 })),
   ...(g ? ['A', 'B'].map((side) => ({ k: 'gate'+side, x: side === 'A' ? g.ax : g.bx, z: g.z, r: g.r,
    t: g.t, count: sides.filter((s) => s === side).length, bz: 1 })) : []),
   ...zs.filter((z) => z.k === 'kgate').flatMap((z) => [{ k: 'gateQ', x: z.ax, t: z.life, bz: 1 }, { k: 'gateQ', x: z.bx, t: z.life, bz: 1 }]),
   ...(st.fighters || []).filter((f) => f.listen > 0 && !f.out).map((f) => ({ k: 'listen', x: f.x, y: f.y, z: f.z, bz: 1 }))];
  drawPool([...(st.projs || []), ...zs.filter((z) => z.k !== 'kgate'), ...bossItems], t, (o, it, tt) => (it.bz ? placeBoss : it.t0 !== undefined ? placeZone : placeProj)(o, it, tt));
  bossProps(st, t);
  tickFx(dt);
  fixedCam(dt);
  renderer.render(scene, camera);
  const layer = document.getElementById('tags'), seen = new Set();
  for (const f of alive) {
   const key = f.slot + ':' + f.c; seen.add(key);
   let el = tagEls.get(key);
   if (!el || !el.isConnected) { el = document.createElement('div'); el.className = 'tag'; el.style.setProperty('--pc', Q.PCOLORS[f.slot]); el.style.setProperty('--pt', Q.PTEXT[f.slot]); tagEls.set(key, el); layer.append(el); }
   const txt = Q.tag(f); if (el.textContent !== txt) el.textContent = txt;
   const v = tmpV.set(X(f.x), Y(f.y) + CH + 0.3, Z(f.z)).project(camera);
   el.style.transform = `translate(${(v.x + 1) / 2 * viewWidth}px,${(1 - v.y) / 2 * viewHeight}px) translate(-50%,-100%)`;
  }
  for (const [k, el] of tagEls) if (!seen.has(k)) { el.remove(); tagEls.delete(k); }
 };

 const drawHead = (el, c, key) => {
  const g = el.getContext('2d'), n = el.width, F = faceImg[c], k = key || 'smile', pic = F && (F[k] || F.smile);
  g.clearRect(0, 0, n, n);
  if (pic) g.drawImage(pic, 0, 0, n, n);
  else if (sprImg[c]) { const [hx, hy, hs] = Q.SPRITES[c].head; g.drawImage(sprImg[c], hx, hy, hs, hs, 0, 0, n, n); }
  const wait = F && !F[k] && Q.FACESET?.[c]?.[k];
  if (wait) loadFace(c, k);
  el.dataset.face = wait ? '' : k;
 };
 Q.headEl = (c, size, key) => {
  if (c === Q.RND) {
   const d = document.createElement('div'); d.className = 'head rnd'; d.textContent = '?';
   d.style.width = d.style.height = size + 'px'; d.style.fontSize = size / 2 + 'px';
   return d;
  }
  const el = document.createElement('canvas'); el.className = 'head';
  el.width = el.height = size * 2; el.style.width = el.style.height = size + 'px';
  Q.artReady.then(() => loadFace(c, key || 'smile')).then(() => drawHead(el, c, key));
  return el;
 };
 Q.faceKey = (f, st) => {
  if (st.over && st.winner === f.slot) return 'laugh';
  if (f.out || f.down > 0) return 'cry';
  const hurt = f.dmg / Q.hpMax(f);
  if (f.stun > 0) return hurt > 0.5 ? 'cry' : 'shock';
  if (f.sp > 0) return 'smug';
  if (f.atk > 0) return 'angry';
  if (f.block) return 'annoyed';
  if (hurt >= 0.66) return 'scared';
  if (hurt >= 0.33) return 'pout';
  return 'smile';
 };
 Q.setFace = (el, c, key) => { if (faceImg[c] && el.dataset.face !== key) drawHead(el, c, key); };
 Q.bodyEl = (c, pose, h) => {
  const el = document.createElement('canvas'); el.className = 'body';
  Q.artReady.then(() => loadPose(c, pose)).then(() => poseTex[c]?.[pose] || loadSprite(c)).then(() => {
   const P = poseTex[c] && poseTex[c][pose], img = P ? P.img : sprImg[c];
   if (!img) return;
   el.height = h * 2; el.width = Math.round(img.width * h * 2 / img.height);
   el.style.height = h + 'px'; el.style.width = (el.width / 2) + 'px';
   el.getContext('2d').drawImage(img, 0, 0, el.width, el.height);
  });
  return el;
 };
})(window.Q);
