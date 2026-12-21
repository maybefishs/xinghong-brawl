// kart-alive.js — 按需載入（0 KB 首頁同步體積）：
// 1. 護欄開口路肩避車彎／巷口柏油墊與三角錐
// 2. 動態彰化鄉親微劇團（單一 InstancedMesh + 自訂 UV 屬性，1 Draw Call）與 5 種街邊活事件視覺
// 3. 九人專車／坐騎／街邊事件 Web Audio 空間音樂＋都卜勒混音（0 KB 合成、最多 3 音軌、離場徹底釋放）
window.Q = window.Q || {};
(function (Q) {
  const PI = Math.PI, S = Math.sin;
  const CROWD_COLS = 8, CROWD_ROWS = 4;
  const PROPS_COLS = 4, PROPS_ROWS = 4;
  // crowd-atlas.webp 欄位：0 泡茶阿伯 1 肉圓老闆 2 追車阿嬤 3 外送員 4 香客 5 攝影師 6 學生 7 吃瓜同事
  // 列：0 待機A 1 待機B 2 驚嚇 3 歡呼／墨鏡／膜拜
  // props-atlas.webp (col, row)：
  const PR = {
    tea: [0, 0], cart: [1, 0], campaign: [2, 0], garbage: [3, 0],
    cracker: [0, 1], boom: [1, 1], bag: [2, 1], tripod: [3, 1],
    scooter: [0, 2], cone: [1, 2], punch: [2, 2], confetti: [3, 2],
    bubAngry: [0, 3], bubClap: [1, 3], bubCool: [2, 3], bubPray: [3, 3],
  };

  // ===== 1. 空間音樂與都卜勒混音引擎（嚴格最多 3 音軌）=====
  const MAX_VOICES = 3;
  // 每個角色／坐騎／街邊事件的極簡晶片合成旋律（音符 Hz，0 為休止）
  const THEMES = {
    wen:  { wave: 'triangle', step: 0.22, gain: 0.055, notes: [523, 659, 784, 1046, 784, 659, 988, 0] },     // 飛天特斯拉：科幻聖歌
    niu:  { wave: 'sawtooth', step: 0.20, gain: 0.042, notes: [392, 440, 494, 587, 494, 440, 392, 330] },   // 醉速傳說：那卡西碎拍
    geng: { wave: 'sine',     step: 0.28, gain: 0.060, notes: [294, 0, 294, 0, 440, 523, 392, 0] },         // 小耕老師：電子木魚古箏
    xin:  { wave: 'square',   step: 0.16, gain: 0.032, notes: [659, 0, 659, 784, 0, 880, 0, 523] },         // 全車包膜：精品 House 快門
    xian: { wave: 'triangle', step: 0.24, gain: 0.060, notes: [587, 440, 392, 0, 523, 659, 0, 0] },         // 豆花掐倒：夜市叭噗號角
    ami:  { wave: 'sine',     step: 0.34, gain: 0.050, notes: [262, 330, 392, 0, 247, 330, 0, 0] },         // AI 代跑：慵懶 Lo-fi
    jing: { wave: 'square',   step: 0.12, gain: 0.028, notes: [988, 0, 1175, 0, 988, 1319, 0, 0] },         // 超速審件：高速鍵盤蓋章
    kai:  { wave: 'sawtooth', step: 0.30, gain: 0.040, notes: [196, 233, 294, 0, 196, 0, 311, 294] },       // 瞬間移動：神祕 Synth
    qi:   { wave: 'sawtooth', step: 0.15, gain: 0.038, notes: [110, 220, 165, 220, 110, 330, 220, 196] },   // 辣妹狂飆：重低音電音
    // 坐騎覆蓋音
    jiao:   { wave: 'sawtooth', step: 0.18, gain: 0.050, notes: [587, 659, 784, 659, 880, 784, 659, 0] },   // 神轎：北管嗩吶鑼鼓
    boar:   { wave: 'triangle', step: 0.16, gain: 0.055, notes: [130, 110, 146, 0, 123, 98, 138, 0] },      // 山豬：呼嚕鼓點
    walker: { wave: 'square',   step: 0.14, gain: 0.026, notes: [180, 0, 150, 0, 180, 0, 140, 0] },         // 步輪車：急促拖鞋啪啪
    // 街邊事件音源
    garbage:     { wave: 'sine',     step: 0.24, gain: 0.075, notes: [659, 587, 523, 587, 659, 659, 659, 0, 587, 587, 587, 0, 659, 784, 784, 0] }, // 少女的祈禱意象旋律
    campaign:    { wave: 'sawtooth', step: 0.22, gain: 0.048, notes: [440, 554, 659, 0, 659, 554, 440, 0] }, // 選舉宣傳車凍蒜喇叭
    firecracker: { wave: 'square',   step: 0.08, gain: 0.042, notes: [220, 980, 180, 1120, 0, 880, 150, 1340] },
  };

  let voices = new Map(); // id -> { osc, filter, panner, gain, theme, idx, acc, prevDist }
  let audioEnabled = true;

  function themeForCar(f) {
    if (f.car && f.car !== 'kart' && THEMES[f.car]) return f.car;
    const id = Q.CHARS[f.c]?.id;
    return THEMES[id] ? id : 'wen';
  }
  function dropVoice(id) {
    const v = voices.get(id);
    if (!v) return;
    try { v.osc.stop(); } catch {}
    try { v.osc.disconnect(); v.filter.disconnect(); v.panner.disconnect(); v.gain.disconnect(); } catch {}
    voices.delete(id);
  }
  function stopAudio() {
    for (const id of [...voices.keys()]) dropVoice(id);
    const busInfo = Q._audioBus?.();
    if (busInfo?.bus && busInfo.ac) {
      try { busInfo.bus.gain.setTargetAtTime(0.13, busInfo.ac.currentTime, 0.25); } catch {}
    }
  }
  function ensureVoice(ac, sfxBus, id, themeKey) {
    let v = voices.get(id);
    if (v && v.theme === themeKey) return v;
    if (v) dropVoice(id);
    const th = THEMES[themeKey] || THEMES.wen;
    const osc = ac.createOscillator();
    osc.type = th.wave;
    osc.frequency.value = 0.01;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2600;
    const panner = ac.createStereoPanner ? ac.createStereoPanner() : null;
    const gain = ac.createGain();
    gain.gain.value = 0.0001;
    if (panner) osc.connect(filter).connect(panner).connect(gain).connect(sfxBus);
    else osc.connect(filter).connect(gain).connect(sfxBus);
    osc.start();
    v = { osc, filter, panner: panner || { pan: { value: 0 }, disconnect() {} }, gain, theme: themeKey, idx: 0, acc: 0, prevDist: null };
    voices.set(id, v);
    return v;
  }

  function updateAudio(st, cam, me, dt) {
    const busInfo = Q._audioBus?.();
    if (!audioEnabled || !busInfo?.ac || !busInfo.sfxBus || !busInfo.vol?.sfx || !st?.cx || !cam || st.over) {
      if (voices.size) stopAudio();
      return;
    }
    const { ac, sfxBus, bus, vol } = busInfo;
    if (ac.state !== 'running') return;
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    const fwdX = -Math.sin(cam.rotation.y || 0), fwdZ = -Math.cos(cam.rotation.y || 0);
    // 攝影機右方向向量：與 up(0,1,0) 外積
    let rightX = -fwdZ, rightZ = fwdX;
    if (cam.matrixWorld?.elements) {
      rightX = cam.matrixWorld.elements[0];
      rightZ = cam.matrixWorld.elements[2];
    }

    // 最多 2 台 28m 內最近的其他車 + 1 個 32m 內最近街邊音源
    const carCands = [];
    for (const f of st.fighters) {
      if (f.gone || f.fin || (me && f.slot === me.slot)) continue;
      const d = Math.hypot(f.x - cx, (f.y || 0) - cy, f.z - cz);
      if (d < 28) carCands.push({ id: 'car:' + f.slot, x: f.x, z: f.z, d, maxD: 28, theme: themeForCar(f), zone: Q.kartZone?.(f.prog) });
    }
    carCands.sort((a, b) => a.d - b.d);

    const evCands = [];
    for (const e of st.cx.ev || []) {
      if (!THEMES[e.k] || st.t < e.t0 - 1.5) continue;
      const d = Math.hypot(e.x - cx, (e.y || 0) - cy, e.z - cz);
      if (d < 32) evCands.push({ id: 'ev:' + e.id, x: e.x, z: e.z, d, maxD: 32, theme: e.k, zone: Q.kartZone?.(e.s) });
    }
    evCands.sort((a, b) => a.d - b.d);

    const picked = [...carCands.slice(0, 2), ...evCands.slice(0, 1)].slice(0, MAX_VOICES);
    const keep = new Set(picked.map((p) => p.id));
    for (const id of [...voices.keys()]) if (!keep.has(id)) dropVoice(id);

    const now = ac.currentTime;
    const inTunnel = me && Q.kartZone?.(me.prog) === 'tunnel';
    let duck = false;
    for (const p of picked) {
      const v = ensureVoice(ac, sfxBus, p.id, p.theme);
      const th = THEMES[p.theme];
      const atten = Math.max(0, 1 - p.d / p.maxD);
      const level = th.gain * atten * atten * (vol.sfx / 100);
      if (atten > 0.35 && (p.theme === 'garbage' || p.theme === 'campaign' || p.theme === 'jiao' || p.theme === 'firecracker')) duck = true;
      const pan = Math.max(-1, Math.min(1, ((p.x - cx) * rightX + (p.z - cz) * rightZ) / Math.max(4, p.d)));
      if (v.panner.pan) v.panner.pan.value = pan;
      // 進民生地下道自動切換低通與微共振
      v.filter.frequency.value = inTunnel || p.zone === 'tunnel' ? 980 : 2800;
      v.filter.Q.value = inTunnel || p.zone === 'tunnel' ? 4.5 : 0.8;
      // 輕量都卜勒頻率偏移（相對徑向速度）
      let doppler = 1;
      if (v.prevDist != null && dt > 0.004) {
        const radial = (v.prevDist - p.d) / dt; // >0 靠近、<0 遠離
        doppler = Math.max(0.84, Math.min(1.18, 1 + radial * 0.008));
      }
      v.prevDist = p.d;
      v.acc += dt;
      if (v.acc >= th.step) { v.acc -= th.step; v.idx = (v.idx + 1) % th.notes.length; }
      const hz = th.notes[v.idx];
      if (hz > 0 && level > 0.001) {
        v.osc.frequency.setTargetAtTime(hz * doppler, now, 0.02);
        v.gain.gain.setTargetAtTime(level, now, 0.03);
      } else {
        v.gain.gain.setTargetAtTime(0.0001, now, 0.02);
      }
    }
    // BGM 自動閃避：大聲街邊音源或神轎接近時平滑壓低約 25%
    if (bus && bus.gain) {
      bus.gain.setTargetAtTime(duck ? 0.095 : 0.13, now, 0.18);
    }
  }

  // ===== 2. 動態彰化鄉親微劇團 + 街邊道具 + 護欄避車彎（InstancedMesh × 3）=====
  let state = null; // { grp, crowdM, propM, coneM, baysG, crowdTex, propTex, actors, propsFixed, headlineEl, disposed }
  let headlineTimer = 0;

  function makeInstancedAtlasMat(T, tex, cols, rows) {
    const mat = new T.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.08, side: T.DoubleSide, depthWrite: true });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = 'attribute vec4 aTile;\n' + shader.vertexShader
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvUv = vec2(aTile.x + uv.x * aTile.z, aTile.y + uv.y * aTile.w);');
    };
    return mat;
  }

  function tileOf(col, row, cols, rows, flip) {
    const du = 1 / cols, dv = 1 / rows;
    const u0 = col * du, v0 = 1 - (row + 1) * dv;
    return flip ? [u0 + du, v0, -du, dv] : [u0, v0, du, dv];
  }

  function buildActors() {
    const list = [];
    const fixed = [];
    const P = Q.trackPath, HW = Q.TRACK.w / 2;
    const addG = (s, side, latOff, members, props = [], tag = 'street') => {
      const p = Q.trackPt(s, side * (HW + latOff));
      props.forEach(([key, ds, dl, size]) => {
        const q = Q.trackPt(s + ds, side * (HW + dl));
        fixed.push({ key, x: q.x, y: q.y, z: q.z, size, tag });
      });
      members.forEach(([role, ds, dl, h, flip], i) => {
        const q = Q.trackPt(s + ds, side * (HW + dl));
        list.push({
          role, s, side, x: q.x, y: q.y, z: q.z, h,
          flip: !!flip, phase: ((s * 0.13 + i * 1.9) % (PI * 2)),
          scaleJ: 0.94 + ((i * 37 + Math.round(s)) % 13) / 100,
          tag, bub: null, bubT: 0, state: 0,
        });
      });
      return p;
    };
    // 1. 泡茶下棋阿伯組（bay 0）
    addG(84, -1, 1.8, [[0, -1.5, 2.2, 2.0, 0], [0, 1.4, 2.4, 1.95, 1]], [[PR.tea, 0, 2.35, 1.9]], 'tea');
    // 2. 彰化肉圓排隊人龍＋老闆（bay 1）
    addG(168, 1, 2.1, [[1, -0.4, 2.8, 2.1, 0], [6, -2.2, 1.9, 1.95, 0], [2, -3.5, 2.2, 1.9, 0], [7, -4.9, 1.95, 2.0, 1]], [[PR.cart, 0.8, 2.5, 2.8]], 'meatball');
    // 3. 八卦山牌樓拍婚紗／遊客團（arch）
    addG(236, -1, 2.0, [[5, -0.8, 2.2, 2.05, 0], [6, 1.3, 2.0, 1.9, 1], [6, 2.5, 2.35, 2.0, 1]], [[PR.tripod, 0.1, 2.15, 1.9]], 'arch');
    // 4. 民生地下道口進香鄉親（bay 4）
    addG(622, -1, 2.0, [[4, -1.4, 2.1, 2.05, 0], [4, 1.3, 2.3, 1.95, 1], [2, 0.0, 2.8, 1.9, 0]], [], 'temple');
    // 5. 街邊吃瓜與外送／垃圾車應援組（bay 2, 3, 5）
    addG(416, -1, 1.8, [[3, -1.1, 2.1, 2.0, 0], [6, 1.1, 2.2, 1.95, 1]], [], 'street');
    addG(500, 1, 1.9, [[2, -1.0, 2.1, 1.95, 0], [4, 1.0, 2.3, 2.0, 1]], [], 'street');
    addG(840, 1, 1.8, [[0, -1.2, 2.1, 2.0, 0], [7, 1.2, 2.2, 2.0, 1]], [], 'street');
    // 6. 終點星鴻辦公室吃瓜同事團（office 走廊兩側）
    const fin = P.finish - 14;
    for (const side of [-1, 1]) {
      const q = Q.trackPt(fin + (side > 0 ? -4 : 0), side * 4.4);
      list.push({ role: 7, s: fin, side, x: q.x, y: q.y, z: q.z, h: 2.05, flip: side > 0, phase: side * 1.3, scaleJ: 1, tag: 'office', bub: null, bubT: 0, state: 0 });
    }
    const qSign = Q.trackPt(fin + 5, 4.6);
    list.push({ role: 7, s: fin + 5, side: 1, x: qSign.x, y: qSign.y, z: qSign.z, h: 2.05, flip: true, phase: 2.1, scaleJ: 1, tag: 'officeLast', bub: null, bubT: 0, state: 0 });
    return { list, fixed };
  }

  function buildBaysGeometry(T) {
    const g = new T.Group();
    const HW = Q.TRACK.w / 2, KS = Q.TRACK.scale, E = Q.TRACK.roadEdge * KS;
    const roadPos = [], roadIdx = [], linePos = [], lineIdx = [];
    const pushStrip = (s, len, side, l0, l1, yLift, pos, idx) => {
      const base = pos.length / 3;
      const steps = Math.max(2, Math.round(len / 3));
      for (let i = 0; i <= steps; i++) {
        const ss = s - len / 2 + len * (i / steps);
        const a = Q.trackPt(ss, side * l0), b = Q.trackPt(ss, side * l1);
        pos.push(a.x, a.y + yLift, a.z, b.x, b.y + yLift, b.z);
        if (i) {
          const o = base + i * 2 - 2;
          idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
        }
      }
    };
    const conePts = [];
    for (const b of Q.TRACK.bays || []) {
      pushStrip(b.s, b.len, b.side, HW - 0.1, E + 1.8, 0.055, roadPos, roadIdx);
      pushStrip(b.s, b.len, b.side, HW + 0.02, HW + 0.24, 0.072, linePos, lineIdx);
      for (const ds of [-b.len / 2 + 0.6, b.len / 2 - 0.6]) {
        const c = Q.trackPt(b.s + ds, b.side * (E + 0.1));
        conePts.push(c);
      }
    }
    const rGeo = new T.BufferGeometry();
    rGeo.setAttribute('position', new T.Float32BufferAttribute(roadPos, 3));
    rGeo.setIndex(roadIdx); rGeo.computeVertexNormals();
    const rMesh = new T.Mesh(rGeo, new T.MeshLambertMaterial({ color: '#4b5158', side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }));
    const lGeo = new T.BufferGeometry();
    lGeo.setAttribute('position', new T.Float32BufferAttribute(linePos, 3));
    lGeo.setIndex(lineIdx); lGeo.computeVertexNormals();
    const lMesh = new T.Mesh(lGeo, new T.MeshBasicMaterial({ color: '#ffd54f', side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
    g.add(rMesh, lMesh);
    return { group: g, conePts };
  }

  function showHeadline(txt) {
    let el = document.getElementById('kHeadline');
    if (!el) {
      el = document.createElement('div');
      el.id = 'kHeadline';
      el.style.cssText = 'position:fixed;top:14%;right:3%;z-index:25;padding:8px 14px;border:3px solid #23222e;border-radius:10px;background:#fff8e1;color:#23222e;font:900 15px/1.2 sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.35);transform:rotate(4deg);pointer-events:none;transition:opacity .2s;';
      document.body.appendChild(el);
    }
    el.textContent = txt;
    el.style.opacity = '1';
    el.hidden = false;
    headlineTimer = performance.now() + 1600;
  }

  const MAX_CROWD = 40, MAX_PROPS = 80;
  function init(T, scene, artVersion) {
    if (state && !state.disposed) return state;
    const loader = new T.TextureLoader();
    const q = artVersion ? '?v=' + artVersion : '';
    const crowdTex = loader.load('art/kart/chaos/crowd-atlas.webp' + q, (tx) => { tx.encoding = T.sRGBEncoding; tx.needsUpdate = true; });
    const propTex = loader.load('art/kart/chaos/props-atlas.webp' + q, (tx) => { tx.encoding = T.sRGBEncoding; tx.needsUpdate = true; });

    const { list: actors, fixed: propsFixed } = buildActors();
    const bays = buildBaysGeometry(T);

    const cGeo = new T.PlaneGeometry(1, 1);
    cGeo.translate(0, 0.5, 0);
    const cTiles = new Float32Array(MAX_CROWD * 4);
    cGeo.setAttribute('aTile', new T.InstancedBufferAttribute(cTiles, 4));
    const crowdMat = makeInstancedAtlasMat(T, crowdTex, CROWD_COLS, CROWD_ROWS);
    const crowdM = new T.InstancedMesh(cGeo, crowdMat, MAX_CROWD);
    crowdM.frustumCulled = false;

    const pGeo = new T.PlaneGeometry(1, 1);
    pGeo.translate(0, 0.5, 0);
    const pTiles = new Float32Array(MAX_PROPS * 4);
    pGeo.setAttribute('aTile', new T.InstancedBufferAttribute(pTiles, 4));
    const propMat = makeInstancedAtlasMat(T, propTex, PROPS_COLS, PROPS_ROWS);
    const propM = new T.InstancedMesh(pGeo, propMat, MAX_PROPS);
    propM.frustumCulled = false;

    const grp = new T.Group();
    grp.name = 'KartAliveGroup';
    grp.add(bays.group, crowdM, propM);
    scene.add(grp);

    state = {
      T, scene, grp, crowdM, propM, baysG: bays.group, conePts: bays.conePts,
      crowdTex, propTex, crowdMat, propMat, cGeo, pGeo,
      actors, propsFixed, tmpMat: new T.Matrix4(), tmpPos: new T.Vector3(), tmpQ: new T.Quaternion(),
      tmpScl: new T.Vector3(), tmpEuler: new T.Euler(), disposed: false,
      finDone: false, lastDone: false,
    };
    return state;
  }

  function update(st, t, dt, cam, me, artVersion) {
    if (headlineTimer && performance.now() > headlineTimer) {
      const el = document.getElementById('kHeadline');
      if (el) el.hidden = true;
      headlineTimer = 0;
    }
    if (!st?.cx || !window.THREE) {
      if (state?.grp) state.grp.visible = false;
      stopAudio();
      return;
    }
    const T = window.THREE;
    const K3 = Q._kart?.();
    if (!K3?.s) return;
    const S_ = init(T, K3.s, artVersion);
    S_.grp.visible = true;

    const camX = cam.position.x, camZ = cam.position.z;
    const bYaw = cam.matrixWorld?.elements ? Math.atan2(cam.matrixWorld.elements[8], cam.matrixWorld.elements[10]) : (cam.rotation.y || 0);
    S_.tmpQ.setFromAxisAngle(new T.Vector3(0, 1, 0), bYaw);
    const cAttr = S_.cGeo.attributes.aTile;
    const pAttr = S_.pGeo.attributes.aTile;
    let pn = 0;
    const pushProp = (key, x, y, z, w, h, flip = false, rotZ = 0) => {
      if (pn >= MAX_PROPS) return;
      if (Math.hypot(x - camX, z - camZ) > 68) return;
      const [col, row] = key;
      const tv = tileOf(col, row, PROPS_COLS, PROPS_ROWS, flip);
      pAttr.setXYZW(pn, tv[0], tv[1], tv[2], tv[3]);
      if (rotZ) S_.tmpEuler.set(0, bYaw, rotZ); else S_.tmpEuler.set(0, bYaw, 0);
      S_.tmpQ.setFromEuler(S_.tmpEuler);
      S_.tmpPos.set(x, y, z);
      S_.tmpScl.set(w, h, 1);
      S_.tmpMat.compose(S_.tmpPos, S_.tmpQ, S_.tmpScl);
      S_.propM.setMatrixAt(pn++, S_.tmpMat);
    };

    // 1. 避車彎三角錐 & 固定場景道具（距離裁剪 68 m）
    for (const c of S_.conePts) pushProp(PR.cone, c.x, c.y, c.z, 1.0, 1.0);
    for (const f of S_.propsFixed) pushProp(f.key, f.x, f.y, f.z, f.size, f.size);

    // 2. 偵測全局狀態（技能墨鏡、山豬、神轎、打轉、豆花、衝線）
    const anyFlash = st.fighters.some((f) => f.blind > 0 || (Q.CHARS[f.c]?.id === 'xin' && f.ksa > 0));
    const hasTofu = (st.ktofu || []).length > 0;
    const leadDone = st.fighters.some((f) => f.place === 1 && f.fin > 0);
    const allDone = st.fighters.filter((f) => !f.gone).every((f) => f.fin > 0);

    // 3. 更新鄉親微劇團（單一 InstancedMesh + 60m 裁剪）
    let cn = 0;
    for (const a of S_.actors) {
      const dist = Math.hypot(a.x - camX, a.z - camZ);
      if (dist > 60) continue;
      let row = (Math.floor(t * 2.2 + a.phase) % 2); // 預設待機 A/B 交錯
      let bub = null, hop = Math.abs(S(t * 3.1 + a.phase)) * 0.07;
      for (const f of st.fighters) {
        if (f.gone) continue;
        const fd = Math.hypot(f.x - a.x, f.z - a.z);
        if (fd > 20) continue;
        if (f.spin > 0 || f.hold > 0) { row = 3; bub = PR.bubClap; hop = Math.abs(S(t * 10 + a.phase)) * 0.25; break; }
        if (f.car === 'jiao') { row = 3; bub = PR.bubPray; break; }
        if (f.car === 'boar' && fd < 14) { row = 2; bub = PR.bubAngry; hop = 0.22; break; }
        if (Math.abs(f.v) > 15 && f.dr && fd < 13) { row = 2; bub = PR.bubAngry; hop = 0.28; break; }
        if (anyFlash && fd < 18) { row = 3; bub = PR.bubCool; }
        if (f.fate < 0 && fd < 16) { row = 3; bub = PR.bubPray; }
      }
      if (a.tag === 'meatball' && hasTofu && row === 0) bub = PR.bubClap;
      if (a.tag === 'office' && leadDone) {
        row = 3; bub = PR.bubClap; hop = Math.abs(S(t * 9 + a.phase)) * 0.3;
        pushProp(PR.confetti, a.x, a.y + 2.6 + S(t * 4 + a.phase) * 0.4, a.z, 2.4, 2.4, false, t * 0.8);
      }
      if (a.tag === 'officeLast' && allDone) {
        pushProp(PR.punch, a.x, a.y + 2.1, a.z, 1.9, 1.9);
      }
      const tv = tileOf(a.role, row, CROWD_COLS, CROWD_ROWS, a.flip);
      cAttr.setXYZW(cn, tv[0], tv[1], tv[2], tv[3]);
      S_.tmpQ.setFromAxisAngle(new T.Vector3(0, 1, 0), bYaw);
      const hh = a.h * a.scaleJ;
      S_.tmpPos.set(a.x, a.y + hop, a.z);
      S_.tmpScl.set(hh, hh, 1);
      S_.tmpMat.compose(S_.tmpPos, S_.tmpQ, S_.tmpScl);
      S_.crowdM.setMatrixAt(cn++, S_.tmpMat);
      if (bub) pushProp(bub, a.x, a.y + hh + 0.15, a.z, 1.15, 1.15);
    }
    S_.crowdM.count = cn;
    S_.crowdM.instanceMatrix.needsUpdate = true;
    cAttr.needsUpdate = true;

    // 4. 5 種新街邊活事件 + 塑膠袋軟障礙視覺
    for (const e of st.cx.ev || []) {
      if (e.k === 'campaign') {
        pushProp(PR.campaign, e.x, e.y, e.z, 3.8, 3.6, e.side < 0);
        if (st.t >= e.t0 && S(t * 14) > 0) pushProp(PR.bubClap, e.x, e.y + 3.4, e.z, 1.3, 1.3);
      } else if (e.k === 'delivery') {
        pushProp(PR.scooter, e.x, e.y + (e.down ? 0.1 : Math.abs(S(t * 14)) * 0.1), e.z, 2.7, 2.7, e.side > 0, e.down ? 1.2 : 0);
      } else if (e.k === 'firecracker') {
        pushProp(st.t >= e.t0 ? PR.boom : PR.cracker, e.x, e.y, e.z, st.t >= e.t0 ? 4.4 : 2.6, st.t >= e.t0 ? 4.4 : 2.6, false, st.t >= e.t0 ? S(t * 20) * 0.2 : 0);
      } else if (e.k === 'garbage') {
        pushProp(PR.garbage, e.x, e.y, e.z, 4.2, 3.8, e.side < 0);
        for (let i = 1; i <= 2; i++) {
          const g = Q.trackPt(e.s - i * 4.5, e.lat);
          if (cn < MAX_CROWD && Math.hypot(g.x - camX, g.z - camZ) < 60) {
            const tv = tileOf(2, Math.floor(t * 6 + i) % 2, CROWD_COLS, CROWD_ROWS, e.side < 0);
            cAttr.setXYZW(cn, tv[0], tv[1], tv[2], tv[3]);
            S_.tmpQ.setFromAxisAngle(new T.Vector3(0, 1, 0), bYaw);
            S_.tmpPos.set(g.x, g.y + Math.abs(S(t * 12 + i)) * 0.2, g.z);
            S_.tmpScl.set(1.9, 1.9, 1);
            S_.tmpMat.compose(S_.tmpPos, S_.tmpQ, S_.tmpScl);
            S_.crowdM.setMatrixAt(cn++, S_.tmpMat);
          }
        }
        S_.crowdM.count = cn;
        S_.crowdM.instanceMatrix.needsUpdate = true;
        cAttr.needsUpdate = true;
      } else if (e.k === 'wedding') {
        pushProp(PR.tripod, e.x, e.y, e.z, 2.3, 2.3);
        const fp = Q.trackPt(e.s, e.side * 1.5);
        pushProp(PR.bubPray, fp.x, fp.y + 0.6 + Math.abs(S(t * 6)) * 0.25, fp.z, 1.35, 1.35);
      }
    }
    for (const b of st.cx.bags || []) pushProp(PR.bag, b.x, b.y, b.z, 1.65, 1.65);

    S_.propM.count = pn;
    S_.propM.instanceMatrix.needsUpdate = true;
    pAttr.needsUpdate = true;

    updateAudio(st, cam, me, dt);
  }

  function onEvent(e, mine) {
    if (!mine) return;
    if (e.k === 'kphoto') showHeadline('📸 本日頭條！甩尾／飛躍搶拍成功！');
    else if (e.k === 'kphoto_cancel') showHeadline('👻 凱哥閃現嚇跌攝影師！閃光取消！');
    else if (e.k === 'kvote') showHeadline('📣 凍蒜加持！加速前進！');
    else if (e.k === 'kbao') showHeadline('🥟 外送員塞熱肉圓！體力全滿！');
    else if (e.k === 'kcrack') showHeadline('🧨 犁炮無敵加速！衝散路障！');
    else if (e.k === 'ktrash') showHeadline('🚛 垃圾車順風節奏！');
  }

  function dispose() {
    stopAudio();
    const el = document.getElementById('kHeadline');
    if (el) el.remove();
    if (!state) return;
    try {
      state.scene.remove(state.grp);
      state.baysG.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      state.cGeo.dispose(); state.pGeo.dispose();
      state.crowdMat.dispose(); state.propMat.dispose();
      state.crowdTex.dispose(); state.propTex.dispose();
    } catch {}
    state.disposed = true;
    state = null;
  }

  Q.kartAlive = {
    THEMES, MAX_VOICES,
    setAudio: (on) => { audioEnabled = !!on; if (!on) stopAudio(); },
    init, update, onEvent, stopAudio, dispose,
    _state: () => state,
    _voices: () => voices.size,
  };
})(window.Q);
