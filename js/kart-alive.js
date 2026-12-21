// kart-alive.js — 按需載入（0 KB 首頁同步體積）：
// 1. 護欄開口路肩避車彎／巷口柏油墊、三角錐與彎道內側「台灣騎樓紅磚微捷徑」
// 2. 四層活背景街景：360° 八卦山城環景天際線（pano_nb.webp）＋立體飄雲＋第一名實況飛艇＋民生地下道台鐵火車跨線橋
//    ＋Jeremy 指定九大店名台灣凸出招牌海（技能連動發光）＋省道龍門路牌＋彰化木棉花道／榕樹／水泥電線桿
//    ＋八卦山大佛開光金光束＋氣流捲木棉花瓣與可撞飛關東旗／紙箱／紅椅凳
// 3. 動態彰化鄉親微劇團（InstancedMesh）與 5 種街邊活事件視覺
// 4. 九人專車／坐騎／街邊事件 Web Audio 空間音樂＋都卜勒混音（0 KB 合成、最多 3 音軌、離場徹底釋放）
window.Q = window.Q || {};
(function (Q) {
  const PI = Math.PI, S = Math.sin, Cs = Math.cos;
  const CROWD_COLS = 8, CROWD_ROWS = 4;
  const PROPS_COLS = 4, PROPS_ROWS = 4;
  const SCEN_COLS = 4, SCEN_ROWS = 4;
  const SIGN_COLS = 2, SIGN_ROWS = 8; // 16 格高解析 Canvas 招牌與省道路牌圖集（0 KB 下載、繁中字體零錯字）

  const PR = {
    tea: [0, 0], cart: [1, 0], campaign: [2, 0], garbage: [3, 0],
    cracker: [0, 1], boom: [1, 1], bag: [2, 1], tripod: [3, 1],
    scooter: [0, 2], cone: [1, 2], punch: [2, 2], confetti: [3, 2],
    bubAngry: [0, 3], bubClap: [1, 3], bubCool: [2, 3], bubPray: [3, 3],
  };
  const SC = {
    kapok: [0, 0], banyan: [1, 0], bush: [2, 0], pole: [3, 0],
    blimp: [0, 1], tra: [1, 1], steam: [2, 1], cloud: [3, 1],
    arcade: [0, 2], claw: [1, 2], neon: [2, 2], halo: [3, 2],
    petals: [0, 3], flag: [1, 3], boxes: [2, 3], stool: [3, 3],
  };

  // Jeremy 指定的 9 間台灣街頭店名 + 4 面省道龍門導航路牌
  const SHOP_DEFS = [
    { t: '星鴻社宅・租房攏來', sub: '包租代管・免仲介費', bg: '#1b4d3e', fg: '#ffd54f', bd: '#ffb300', owner: 'kai' },
    { t: '正宗彰化肉圓', sub: '彰化名產・皮Q肉滿', bg: '#8e1b1b', fg: '#fff8e1', bd: '#ffb74d', owner: 'boar' },
    { t: '小闲手工豆花', sub: '芋圓・珍珠・小心手滑', bg: '#6d4c2f', fg: '#fff3e0', bd: '#ffe082', owner: 'xian' },
    { t: '小耕紫微命理館', sub: '鐵口直斷・大吉大利', bg: '#311b6b', fg: '#ffe57f', bd: '#b388ff', owner: 'geng' },
    { t: '小昕專業包膜', sub: '全車發光・閃瞎對手', bg: '#004d61', fg: '#e0f7fa', bd: '#40c4ff', owner: 'xin' },
    { t: '牛牛灌酒會館', sub: '熱炒乾杯・醉速傳說', bg: '#7f1022', fg: '#ffeb3b', bd: '#ff5252', owner: 'niu' },
    { t: '阿米 AI 網咖（附沙發）', sub: '自動代跑・躺平奪冠', bg: '#1a2744', fg: '#80deea', bd: '#26c6da', owner: 'ami' },
    { t: '靖雯光速代書', sub: '超速審件・當場蓋章', bg: '#1e3352', fg: '#fff8e1', bd: '#ffd54f', owner: 'jing' },
    { t: '琪琪重低音網美改裝廠', sub: '高壓放電・全場定格', bg: '#3b1254', fg: '#ffdf80', bd: '#ff80ab', owner: 'qi' },
    { t: '星鴻社宅・租房攏來', sub: '彰化旗艦店・飛天直達', bg: '#103c42', fg: '#a7ffeb', bd: '#64ffda', owner: 'wen' },
    // 省道綠底白字導航路牌（索引 10..13）
    { t: '↱ 八卦山牌樓 80m', sub: '婚紗搶拍區・小心閃光', bg: '#145a32', fg: '#ffffff', bd: '#f8f9f9', hwy: true },
    { t: '↑ 八卦山大佛跳台', sub: '金光開光時飛躍獲加持', bg: '#145a32', fg: '#ffffff', bd: '#f8f9f9', hwy: true },
    { t: '↑ 民生地下道・台鐵橋', sub: '神轎注意前方 8+9 攔轎', bg: '#145a32', fg: '#ffffff', bd: '#f8f9f9', hwy: true },
    { t: '↱ 廟埕紅磚騎樓捷徑', sub: '切內彎不掉速・直通星鴻', bg: '#145a32', fg: '#ffffff', bd: '#f8f9f9', hwy: true },
  ];
  const JEREMY_SHOPS = SHOP_DEFS.slice(0, 9).map((d) => d.t);

  // ===== 1. 空間音樂與都卜勒混音引擎（嚴格最多 3 音軌）=====
  const MAX_VOICES = 3;
  const THEMES = {
    wen:  { wave: 'triangle', step: 0.22, gain: 0.055, notes: [523, 659, 784, 1046, 784, 659, 988, 0] },
    niu:  { wave: 'sawtooth', step: 0.20, gain: 0.042, notes: [392, 440, 494, 587, 494, 440, 392, 330] },
    geng: { wave: 'sine',     step: 0.28, gain: 0.060, notes: [294, 0, 294, 0, 440, 523, 392, 0] },
    xin:  { wave: 'square',   step: 0.16, gain: 0.032, notes: [659, 0, 659, 784, 0, 880, 0, 523] },
    xian: { wave: 'triangle', step: 0.24, gain: 0.060, notes: [587, 440, 392, 0, 523, 659, 0, 0] },
    ami:  { wave: 'sine',     step: 0.34, gain: 0.050, notes: [262, 330, 392, 0, 247, 330, 0, 0] },
    jing: { wave: 'square',   step: 0.12, gain: 0.028, notes: [988, 0, 1175, 0, 988, 1319, 0, 0] },
    kai:  { wave: 'sawtooth', step: 0.30, gain: 0.040, notes: [196, 233, 294, 0, 196, 0, 311, 294] },
    qi:   { wave: 'sawtooth', step: 0.15, gain: 0.038, notes: [110, 220, 165, 220, 110, 330, 220, 196] },
    jiao:   { wave: 'sawtooth', step: 0.18, gain: 0.050, notes: [587, 659, 784, 659, 880, 784, 659, 0] },
    boar:   { wave: 'triangle', step: 0.16, gain: 0.055, notes: [130, 110, 146, 0, 123, 98, 138, 0] },
    walker: { wave: 'square',   step: 0.14, gain: 0.026, notes: [180, 0, 150, 0, 180, 0, 140, 0] },
    garbage:     { wave: 'sine',     step: 0.24, gain: 0.075, notes: [659, 587, 523, 587, 659, 659, 659, 0, 587, 587, 587, 0, 659, 784, 784, 0] },
    campaign:    { wave: 'sawtooth', step: 0.22, gain: 0.048, notes: [440, 554, 659, 0, 659, 554, 440, 0] },
    firecracker: { wave: 'square',   step: 0.08, gain: 0.042, notes: [220, 980, 180, 1120, 0, 880, 150, 1340] },
  };

  let voices = new Map();
  let audioEnabled = true;
  let ducked = false, baseBusGain = 0.13;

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
    if (ducked) {
      const busInfo = Q._audioBus?.();
      if (busInfo?.bus && busInfo.ac && Q.music?.track === 'kart') {
        try { busInfo.bus.gain.setTargetAtTime(baseBusGain, busInfo.ac.currentTime, 0.25); } catch {}
      }
      ducked = false;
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
    let rightX = -Math.cos(cam.rotation.y || 0), rightZ = -Math.sin(cam.rotation.y || 0);
    if (cam.matrixWorld?.elements) {
      rightX = cam.matrixWorld.elements[0];
      rightZ = cam.matrixWorld.elements[2];
    }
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
      v.filter.frequency.value = inTunnel || p.zone === 'tunnel' ? 980 : 2800;
      v.filter.Q.value = inTunnel || p.zone === 'tunnel' ? 4.5 : 0.8;
      let doppler = 1;
      if (v.prevDist != null && dt > 0.004) {
        const radial = (v.prevDist - p.d) / dt;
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
    if (bus && bus.gain && Q.music?.track === 'kart') {
      if (duck) {
        if (!ducked) { baseBusGain = bus.gain.value > 0.05 ? bus.gain.value : 0.13; ducked = true; }
        bus.gain.setTargetAtTime(baseBusGain * 0.73, now, 0.18);
      } else if (ducked) {
        bus.gain.setTargetAtTime(baseBusGain, now, 0.18);
        ducked = false;
      }
    }
  }

  // ===== 2. 四層活街景、互動微捷徑、大佛金光、撞飛小物與動態鄉親 =====
  let state = null;
  let headlineTimer = 0;
  const MAX_CROWD = 40, MAX_PROPS = 80, MAX_SCEN = 180, MAX_SIGNS = 36;

  function makeInstancedAtlasMat(T, tex, opts = {}) {
    const mat = new T.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.08, side: T.DoubleSide, depthWrite: true, ...opts });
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

  // 高解析台灣凸出式招牌＋省道綠底路牌 Canvas 圖集（1024×1024，2×8 = 16 格，每格 512×128）
  function buildSignAtlasTexture(T) {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 1024;
    const g = cv.getContext('2d');
    SHOP_DEFS.forEach((d, idx) => {
      const col = idx % SIGN_COLS, row = Math.floor(idx / SIGN_COLS);
      const x = col * 512, y = row * 128;
      // 鐵架橫桿底座
      g.fillStyle = '#2c3539';
      g.fillRect(x + 4, y + 26, 22, 16);
      g.fillRect(x + 4, y + 86, 22, 16);
      // 招牌主體圓角框
      g.fillStyle = d.bg;
      g.beginPath(); g.roundRect(x + 20, y + 10, 480, 108, d.hwy ? 14 : 20); g.fill();
      g.lineWidth = d.hwy ? 7 : 9;
      g.strokeStyle = d.bd;
      g.stroke();
      if (!d.hwy) {
        // 台灣霓虹燈泡內框小圓點
        g.fillStyle = d.bd;
        for (let px = 38; px <= 482; px += 37) {
          g.beginPath(); g.arc(x + px, y + 20, 3, 0, PI * 2); g.arc(x + px, y + 108, 3, 0, PI * 2); g.fill();
        }
      }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = d.fg;
      g.font = '900 40px "Microsoft JhengHei", system-ui, sans-serif';
      g.fillText(d.t, x + 260, y + 48, 444);
      g.fillStyle = d.hwy ? '#d4efdf' : d.bd;
      g.font = '700 24px "Microsoft JhengHei", system-ui, sans-serif';
      g.fillText(d.sub, x + 260, y + 90, 440);
    });
    const tx = new T.CanvasTexture(cv);
    tx.encoding = T.sRGBEncoding;
    tx.anisotropy = 4;
    return tx;
  }

  // 建立 1. 路肩避車彎 2. 彎道內側台灣騎樓紅磚微捷徑 3. 民生地下道上方台鐵跨線橋 4. 八卦山大佛金光束 5. 360° 山城環景筒＋第一名實況飛艇
  function buildWorldStructures(T, artVersion) {
    const g = new T.Group();
    const HW = Q.TRACK.w / 2, KS = Q.TRACK.scale, E = Q.TRACK.roadEdge * KS;
    const roadPos = [], roadIdx = [], linePos = [], lineIdx = [], brickPos = [], brickIdx = [];
    const pushStrip = (s, len, side, l0, l1, yLift, pos, idx) => {
      const base = pos.length / 3, steps = Math.max(2, Math.round(len / 2.5));
      for (let i = 0; i <= steps; i++) {
        const ss = s - len / 2 + len * (i / steps);
        const a = Q.trackPt(ss, side * l0), b = Q.trackPt(ss, side * l1);
        pos.push(a.x, a.y + yLift, a.z, b.x, b.y + yLift, b.z);
        if (i) { const o = base + i * 2 - 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
      }
    };
    const conePts = [], arcadePillars = [];
    for (const b of Q.TRACK.bays || []) {
      pushStrip(b.s, b.len, b.side, HW - 0.1, E + 1.8, 0.055, roadPos, roadIdx);
      pushStrip(b.s, b.len, b.side, HW + 0.02, HW + 0.24, 0.072, linePos, lineIdx);
      for (const ds of [-b.len / 2 + 0.6, b.len / 2 - 0.6]) conePts.push(Q.trackPt(b.s + ds, b.side * (E + 0.1)));
    }
    // 台灣騎樓／紅磚廟埕微捷徑路面（暖紅磚魚骨紋貼圖）
    for (const a of Q.TRACK.arcades || []) {
      pushStrip(a.s, a.len, a.side, HW - 0.15, E + a.extra + 0.5, 0.062, brickPos, brickIdx);
      pushStrip(a.s, a.len, a.side, HW + 0.05, HW + 0.28, 0.078, linePos, lineIdx);
      for (const ds of [-a.len * 0.42, 0, a.len * 0.42]) {
        const pt = Q.trackPt(a.s + ds, a.side * (E + a.extra + 0.35));
        arcadePillars.push({ ...pt, side: a.side });
      }
    }
    const mkMesh = (pos, idx, mat) => {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx); geo.computeVertexNormals();
      return new T.Mesh(geo, mat);
    };
    const chaosG = new T.Group();
    chaosG.add(
      mkMesh(roadPos, roadIdx, new T.MeshLambertMaterial({ color: '#4b5158', side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 })),
      mkMesh(linePos, lineIdx, new T.MeshBasicMaterial({ color: '#ffd54f', side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }))
    );
    if (brickPos.length) {
      const bCv = document.createElement('canvas'); bCv.width = 128; bCv.height = 128;
      const bg = bCv.getContext('2d');
      bg.fillStyle = '#9c3d28'; bg.fillRect(0, 0, 128, 128);
      bg.strokeStyle = '#d7a98c'; bg.lineWidth = 3;
      for (let y = 0; y < 128; y += 32) {
        bg.beginPath(); bg.moveTo(0, y); bg.lineTo(128, y); bg.stroke();
        const off = (y / 32) % 2 ? 32 : 0;
        for (let x = off; x < 128; x += 64) { bg.beginPath(); bg.moveTo(x, y); bg.lineTo(x, y + 32); bg.stroke(); }
      }
      const bTex = new T.CanvasTexture(bCv); bTex.wrapS = bTex.wrapT = T.RepeatWrapping; bTex.repeat.set(8, 8);
      chaosG.add(mkMesh(brickPos, brickIdx, new T.MeshLambertMaterial({ map: bTex, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 })));
    }
    g.add(chaosG);

    // 360° 八卦山城環景天際線筒（直接啟用現有 art/kart/scene/pano_nb.webp，0 KB 新增！）
    const q = artVersion ? '?v=' + artVersion : '';
    const panoTex = new T.TextureLoader().load('art/kart/scene/pano_nb.webp' + q, (tx) => {
      tx.encoding = T.sRGBEncoding; tx.wrapS = T.RepeatWrapping; tx.repeat.set(2, 1); tx.needsUpdate = true;
    });
    const panoGeo = new T.CylinderGeometry(330, 330, 135, 48, 1, true);
    const panoMat = new T.MeshBasicMaterial({ map: panoTex, side: T.BackSide, transparent: true, alphaTest: 0.04, fog: false, depthWrite: false });
    const panoMesh = new T.Mesh(panoGeo, panoMat);
    panoMesh.position.set(-32, 34, -18);
    panoMesh.renderOrder = -2;
    g.add(panoMesh);

    // 民生地下道上方「台鐵火車跨線橋」（呼應真實彰化民生地下道穿越台鐵鐵路下方）
    const upPt = Q.trackPt(Q.kartUnder.roofStart + 2, 0);
    const bridgeY = Q.TRACK.underpass.ceiling * KS + 1.05;
    const bridgeG = new T.Group();
    bridgeG.position.set(upPt.x, bridgeY, upPt.z);
    bridgeG.rotation.y = upPt.h;
    const deckMat = new T.MeshLambertMaterial({ color: '#6b737a' });
    const girderMat = new T.MeshLambertMaterial({ color: '#2b547e' });
    const deck = new T.Mesh(new T.BoxGeometry(58, 0.9, 5.2), deckMat);
    const railBeamF = new T.Mesh(new T.BoxGeometry(58, 1.35, 0.35), girderMat); railBeamF.position.set(0, 0.95, 2.45);
    const railBeamB = new T.Mesh(new T.BoxGeometry(58, 1.35, 0.35), girderMat); railBeamB.position.set(0, 0.95, -2.45);
    bridgeG.add(deck, railBeamF, railBeamB);
    for (const px of [-22, -13, 13, 22]) {
      const pier = new T.Mesh(new T.BoxGeometry(1.6, 11, 2.6), deckMat);
      pier.position.set(px, -5.8, 0);
      bridgeG.add(pier);
    }
    g.add(bridgeG);

    // 八卦山大佛開光金光束（尖端在大佛、寬底朝向山頂跳台，柔和琥珀金聖光）
    const buddhaPos = new T.Vector3(-35 * KS, 20.2 * KS, -53 * KS);
    const rampPt = Q.trackPt(Q.TRACK.ramps[0].at * Q.trackPath.L + 4, 0);
    const beamLen = buddhaPos.distanceTo(new T.Vector3(rampPt.x, rampPt.y + 1.2, rampPt.z));
    const beamGeo = new T.ConeGeometry(8.5, beamLen, 20, 1, true);
    beamGeo.translate(0, -beamLen / 2, 0);
    beamGeo.rotateX(-PI / 2); // +Z 為錐底，lookAt 指向跳台頂！
    const beamMat = new T.MeshBasicMaterial({ color: '#ffca28', transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, fog: false });
    const beamMesh = new T.Mesh(beamGeo, beamMat);
    beamMesh.position.copy(buddhaPos);
    beamMesh.lookAt(rampPt.x, rampPt.y + 1.2, rampPt.z);
    g.add(beamMesh);

    // 「星鴻社宅飛艇」空中實況布條（即時顯示第 1 名角色名稱與囂張宣言）
    const blimpCv = document.createElement('canvas'); blimpCv.width = 512; blimpCv.height = 128;
    const blimpTex = new T.CanvasTexture(blimpCv); blimpTex.encoding = T.sRGBEncoding;
    const blimpBanner = new T.Mesh(
      new T.PlaneGeometry(20, 5),
      new T.MeshBasicMaterial({ map: blimpTex, transparent: true, side: T.DoubleSide, fog: false, depthWrite: false })
    );
    g.add(blimpBanner);

    return { group: g, chaosG, conePts, arcadePillars, panoTex, bridgeG, upPt, bridgeY, buddhaPos, beamMesh, beamMat, blimpCv, blimpTex, blimpBanner };
  }

  function updateBlimpBanner(S_, leaderCharIdx) {
    if (S_.lastLeader === leaderCharIdx || !S_.world?.blimpCv) return;
    S_.lastLeader = leaderCharIdx;
    const g = S_.world.blimpCv.getContext('2d');
    g.clearRect(0, 0, 512, 128);
    g.fillStyle = '#1b4d3e';
    g.beginPath(); g.roundRect(10, 12, 492, 104, 22); g.fill();
    g.lineWidth = 7; g.strokeStyle = '#ffd54f'; g.stroke();
    const nm = leaderCharIdx != null ? Q.nameOf(leaderCharIdx) : '星鴻車神';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#ffd54f';
    g.font = '900 34px "Microsoft JhengHei", system-ui, sans-serif';
    g.fillText(`🏆 目前第一名：${nm} 領跑中！`, 256, 46, 464);
    g.fillStyle = '#fff8e1';
    g.font = '700 22px "Microsoft JhengHei", system-ui, sans-serif';
    g.fillText('星鴻社宅・租房攏來｜飆車不酒駕（牛牛除外）', 256, 88, 464);
    S_.world.blimpTex.needsUpdate = true;
  }

  function buildSceneryPlacements() {
    const trees = [], signs = [], flyables = [], clouds = [];
    const P = Q.trackPath, L = P.L, HW = Q.TRACK.w / 2;

    // 1. 空中立體白雲環（14 朵高低錯落）
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * PI * 2, rad = 165 + (i % 3) * 38;
      clouds.push({ a, rad, y: 46 + (i % 4) * 7, size: 20 + (i % 3) * 6, spd: 0.012 + (i % 3) * 0.004 });
    }

    // 2. Jeremy 指定店名招牌海 + 4 面省道龍門導航路牌（依實測建築外牆位置配置，不浮空不擋路）
    const signSpots = [
      // [s, side, latOff, yOff, shopIdx, w, h]
      [16,  -1, 2.3, 4.4, 0, 6.2, 1.55],   // 星鴻社宅・租房攏來（起點右側）
      [42,   1, 2.1, 4.2, 4, 5.8, 1.45],   // 小昕專業包膜
      [84,  -1, 3.2, 4.5, 1, 6.2, 1.55],   // 正宗彰化肉圓
      [138, -1, 2.1, 4.3, 2, 5.8, 1.45],   // 小闲手工豆花
      [152,  1, 1.4, 4.8, 10, 6.6, 1.65],  // 省道路牌：八卦山牌樓 80m
      [266, -1, 4.2, 4.6, 3, 6.2, 1.55],   // 小耕紫微命理館
      [326,  1, 2.4, 5.0, 11, 6.8, 1.70],  // 省道路牌：八卦山大佛跳台
      [342,  1, 3.2, 4.4, 6, 6.4, 1.60],   // 阿米 AI 網咖（附沙發）
      [424,  1, 2.8, 4.5, 7, 6.0, 1.50],   // 靖雯光速代書
      [496, -1, 2.6, 4.3, 9, 6.0, 1.50],   // 星鴻社宅・租房攏來（彰化旗艦店）
      [584, -1, 2.5, 4.4, 5, 6.2, 1.55],   // 牛牛灌酒會館
      [608,  1, 1.5, 4.9, 12, 6.8, 1.70],  // 省道路牌：民生地下道・台鐵橋
      [772,  1, 1.6, 4.7, 13, 6.8, 1.70],  // 省道路牌：廟埕紅磚騎樓捷徑
      [782, -1, 3.0, 4.4, 8, 6.6, 1.65],   // 琪琪重低音網美改裝廠
      [862,  1, 3.4, 4.8, 0, 6.8, 1.70],   // 星鴻社宅・租房攏來（終點前旗艦招牌）
      [895, -1, 2.8, 4.3, 1, 6.0, 1.50],   // 正宗彰化肉圓
    ];
    for (const [s, side, lo, yo, idx, w, h] of signSpots) {
      const p = Q.trackPt(s, side * (HW + lo));
      signs.push({ s, side, x: p.x, y: p.y + yo, z: p.z, yaw: p.h, idx, w, h, owner: SHOP_DEFS[idx].owner });
    }

    // 3. 錯落有致的彰化木棉花道、大榕樹、九重葛花叢、台灣水泥電線桿、夾娃娃機台、七彩霓虹燈柱
    const nearOpen = (s, side) => {
      for (const c of Q.TRACK.crossings) if (Math.abs(s - c) < 11) return true;
      for (const b of Q.TRACK.bays || []) if (b.side === side && Math.abs(s - b.s) < b.len / 2 + 2) return true;
      for (const a of Q.TRACK.arcades || []) if (a.side === side && Math.abs(s - a.s) < a.len / 2 + 2) return true;
      return false;
    };
    for (let s = 22, k = 0; s < L - 32; s += 19, k++) {
      if (Q.kartZone(s) !== 'street' || Q.kartUnder.under(s, 14)) continue;
      for (const side of [-1, 1]) {
        if ((k + (side > 0 ? 1 : 0)) % 3 === 0) continue; // 刻意留白製造自然群落感，絕不死板排排站
        const open = nearOpen(s, side);
        const baseLat = HW + (open ? 4.4 : 2.35) + ((k * 17 + (side > 0 ? 5 : 11)) % 5) * 0.75;
        const p = Q.trackPt(s, side * baseLat);
        const pick = (k * 7 + (side > 0 ? 3 : 0)) % 10;
        if (pick < 3) {
          trees.push({ key: SC.kapok, x: p.x, y: p.y, z: p.z, w: 5.4, h: 6.2, flip: k % 2 === 0 });
          // 木棉樹下鋪一簇可被車尾氣流捲起的花瓣！
          if (!open && flyables.length < 22) {
            const fp = Q.trackPt(s + 1.5, side * (HW - 0.35));
            flyables.push({ kind: 'petals', key: SC.petals, x0: fp.x, y0: fp.y + 0.05, z0: fp.z, x: fp.x, y: fp.y + 0.05, z: fp.z, vx: 0, vy: 0, vz: 0, rot: 0, t: 0, size: 1.35 });
          }
        } else if (pick < 5) {
          trees.push({ key: SC.banyan, x: p.x, y: p.y, z: p.z, w: 6.4, h: 6.2, flip: k % 2 === 1 });
        } else if (pick < 7) {
          trees.push({ key: SC.bush, x: p.x, y: p.y - 0.1, z: p.z, w: 3.1, h: 2.3, flip: k % 2 === 0 });
        } else if (pick < 9) {
          const pp = Q.trackPt(s, side * (HW + (open ? 4.0 : 1.75)));
          trees.push({ key: SC.pole, x: pp.x, y: pp.y, z: pp.z, w: 2.6, h: 6.8, flip: side > 0 });
        } else {
          const shopProp = k % 2 === 0 ? SC.claw : SC.neon;
          trees.push({ key: shopProp, x: p.x, y: p.y, z: p.z, w: 2.5, h: 3.2, flip: side < 0 });
        }
      }
    }

    // 4. 路肩可撞飛台灣街頭小物（關東旗、厚紙箱、紅塑膠椅凳 — 純視覺彈飛爽感，絕不擋車）
    const clutterSpots = [
      [34, -1, SC.flag, 2.3], [96, 1, SC.boxes, 1.45], [160, -1, SC.stool, 1.15],
      [215, 1, SC.flag, 2.3], [302, -1, SC.boxes, 1.45], [405, 1, SC.flag, 2.3],
      [468, -1, SC.stool, 1.15], [532, 1, SC.boxes, 1.45], [602, -1, SC.flag, 2.3],
      [756, -1, SC.boxes, 1.45], [826, 1, SC.flag, 2.3], [882, -1, SC.stool, 1.15],
    ];
    for (const [s, side, key, size] of clutterSpots) {
      const p = Q.trackPt(s, side * (HW - 0.15));
      flyables.push({ kind: 'smash', key, x0: p.x, y0: p.y, z0: p.z, x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, rot: 0, t: 0, size });
    }
    return { trees, signs, flyables, clouds };
  }

  function buildActors() {
    const list = [], fixed = [];
    const P = Q.trackPath, HW = Q.TRACK.w / 2;
    const addG = (s, side, latOff, members, props = [], tag = 'street') => {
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
          tag,
        });
      });
    };
    addG(84, -1, 1.8, [[0, -1.5, 2.2, 2.0, 0], [0, 1.4, 2.4, 1.95, 1]], [[PR.tea, 0, 2.35, 1.9]], 'tea');
    addG(168, 1, 2.1, [[1, -0.4, 2.8, 2.1, 0], [6, -2.2, 1.9, 1.95, 0], [2, -3.5, 2.2, 1.9, 0], [7, -4.9, 1.95, 2.0, 1]], [[PR.cart, 0.8, 2.5, 2.8]], 'meatball');
    addG(236, -1, 2.0, [[5, -0.8, 2.2, 2.05, 0], [6, 1.3, 2.0, 1.9, 1], [6, 2.5, 2.35, 2.0, 1]], [[PR.tripod, 0.1, 2.15, 1.9]], 'arch');
    addG(622, -1, 2.0, [[4, -1.4, 2.1, 2.05, 0], [4, 1.3, 2.3, 1.95, 1], [2, 0.0, 2.8, 1.9, 0]], [], 'temple');
    addG(416, -1, 1.8, [[3, -1.1, 2.1, 2.0, 0], [6, 1.1, 2.2, 1.95, 1]], [], 'street');
    addG(500, 1, 1.9, [[2, -1.0, 2.1, 1.95, 0], [4, 1.0, 2.3, 2.0, 1]], [], 'street');
    addG(840, 1, 1.8, [[0, -1.2, 2.1, 2.0, 0], [7, 1.2, 2.2, 2.0, 1]], [], 'street');
    const fin = P.finish - 14;
    for (const side of [-1, 1]) {
      const q = Q.trackPt(fin + (side > 0 ? -4 : 0), side * 4.4);
      list.push({ role: 7, s: fin, side, x: q.x, y: q.y, z: q.z, h: 2.05, flip: side > 0, phase: side * 1.3, scaleJ: 1, tag: 'office' });
    }
    const qSign = Q.trackPt(fin + 5, 4.6);
    list.push({ role: 7, s: fin + 5, side: 1, x: qSign.x, y: qSign.y, z: qSign.z, h: 2.05, flip: true, phase: 2.1, scaleJ: 1, tag: 'officeLast' });
    return { list, fixed };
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

  function init(T, scene, artVersion) {
    if (state && !state.disposed) return state;
    const loader = new T.TextureLoader();
    const q = artVersion ? '?v=' + artVersion : '';
    const crowdTex = loader.load('art/kart/chaos/crowd-atlas.webp' + q, (tx) => { tx.encoding = T.sRGBEncoding; tx.needsUpdate = true; });
    const propTex  = loader.load('art/kart/chaos/props-atlas.webp' + q, (tx) => { tx.encoding = T.sRGBEncoding; tx.needsUpdate = true; });
    const scenTex  = loader.load('art/kart/chaos/scenery-atlas.webp' + q, (tx) => { tx.encoding = T.sRGBEncoding; tx.needsUpdate = true; });
    const signTex  = buildSignAtlasTexture(T);

    const { list: actors, fixed: propsFixed } = buildActors();
    const world = buildWorldStructures(T, artVersion);
    const scenData = buildSceneryPlacements();

    const mkIM = (max, tex, matOpts) => {
      const geo = new T.PlaneGeometry(1, 1);
      geo.translate(0, 0.5, 0);
      const tiles = new Float32Array(max * 4);
      geo.setAttribute('aTile', new T.InstancedBufferAttribute(tiles, 4));
      const mat = makeInstancedAtlasMat(T, tex, matOpts);
      const mesh = new T.InstancedMesh(geo, mat, max);
      mesh.frustumCulled = false;
      return { geo, mat, mesh };
    };

    const crowdIM = mkIM(MAX_CROWD, crowdTex);
    const propIM  = mkIM(MAX_PROPS, propTex);
    const scenIM  = mkIM(MAX_SCEN, scenTex);
    const signIM  = mkIM(MAX_SIGNS, signTex, { fog: true });

    const grp = new T.Group();
    grp.name = 'KartAliveGroup';
    grp.add(world.group, scenIM.mesh, signIM.mesh, crowdIM.mesh, propIM.mesh);
    scene.add(grp);

    state = {
      T, scene, grp, world, scenData,
      crowdM: crowdIM.mesh, propM: propIM.mesh, scenM: scenIM.mesh, signM: signIM.mesh,
      cGeo: crowdIM.geo, pGeo: propIM.geo, scGeo: scenIM.geo, sgGeo: signIM.geo,
      crowdMat: crowdIM.mat, propMat: propIM.mat, scenMat: scenIM.mat, signMat: signIM.mat,
      crowdTex, propTex, scenTex, signTex,
      actors, propsFixed,
      tmpMat: new T.Matrix4(), tmpPos: new T.Vector3(), tmpQ: new T.Quaternion(),
      tmpScl: new T.Vector3(), tmpEuler: new T.Euler(),
      lastLeader: -1, disposed: false,
    };
    return state;
  }

  function update(st, t, dt, cam, me, artVersion, isPrimary = true) {
    if (headlineTimer && performance.now() > headlineTimer) {
      const el = document.getElementById('kHeadline');
      if (el) el.hidden = true;
      headlineTimer = 0;
    }
    if (!window.THREE || !st?.kart) {
      if (state?.grp) state.grp.visible = false;
      stopAudio();
      return;
    }
    const T = window.THREE;
    const K3 = Q._kart?.();
    if (!K3?.s) return;
    const S_ = init(T, K3.s, artVersion);
    const inOffice = me && Q.kartZone?.(me.prog) === 'office';
    S_.grp.visible = true;
    S_.world.group.visible = !inOffice;
    S_.world.chaosG.visible = !!st.cx && !inOffice;

    const camX = cam.position.x, camZ = cam.position.z;
    const bYaw = cam.matrixWorld?.elements ? Math.atan2(cam.matrixWorld.elements[8], cam.matrixWorld.elements[10]) : (cam.rotation.y || 0);
    const cAttr = S_.cGeo.attributes.aTile, pAttr = S_.pGeo.attributes.aTile;
    const scAttr = S_.scGeo.attributes.aTile, sgAttr = S_.sgGeo.attributes.aTile;

    let pn = 0, scn = 0, sgn = 0, cn = 0;
    const pushInst = (mesh, attr, n, max, cols, rows, key, x, y, z, w, h, yaw, flip = false, rotZ = 0) => {
      if (n >= max) return n;
      const tv = tileOf(key[0], key[1], cols, rows, flip);
      attr.setXYZW(n, tv[0], tv[1], tv[2], tv[3]);
      S_.tmpEuler.set(0, yaw, rotZ);
      S_.tmpQ.setFromEuler(S_.tmpEuler);
      S_.tmpPos.set(x, y, z);
      S_.tmpScl.set(w, h, 1);
      S_.tmpMat.compose(S_.tmpPos, S_.tmpQ, S_.tmpScl);
      mesh.setMatrixAt(n, S_.tmpMat);
      return n + 1;
    };
    const pushProp = (key, x, y, z, w, h, flip = false, rotZ = 0) => {
      if (Math.hypot(x - camX, z - camZ) > 72) return;
      pn = pushInst(S_.propM, pAttr, pn, MAX_PROPS, PROPS_COLS, PROPS_ROWS, key, x, y, z, w, h, bYaw, flip, rotZ);
    };
    const pushScen = (key, x, y, z, w, h, flip = false, rotZ = 0, yaw = bYaw, maxD = 125) => {
      if (Math.hypot(x - camX, z - camZ) > maxD) return;
      scn = pushInst(S_.scenM, scAttr, scn, MAX_SCEN, SCEN_COLS, SCEN_ROWS, key, x, y, z, w, h, yaw, flip, rotZ);
    };

    if (!inOffice) {
      // 1. 空中立體飄雲 + 第一名星鴻實況飛艇
      for (const cl of S_.scenData.clouds) {
        const a = cl.a + t * cl.spd;
        const x = -32 + Math.cos(a) * cl.rad, z = -18 + Math.sin(a) * cl.rad;
        scn = pushInst(S_.scenM, scAttr, scn, MAX_SCEN, SCEN_COLS, SCEN_ROWS, SC.cloud, x, cl.y, z, cl.size, cl.size * 0.62, bYaw, false, 0);
      }
      const leader = st.fighters.find((f) => !f.gone && f.rank === 1) || st.fighters[0];
      updateBlimpBanner(S_, leader ? leader.c : 0);
      const ba = t * 0.085;
      const bx = -72 + Math.cos(ba) * 52, bz = -18 + Math.sin(ba) * 52, by = 26 + S(t * 0.9) * 1.4;
      scn = pushInst(S_.scenM, scAttr, scn, MAX_SCEN, SCEN_COLS, SCEN_ROWS, SC.blimp, bx, by, bz, 15, 9.5, bYaw, Math.sin(ba) > 0, 0);
      S_.world.blimpBanner.position.set(bx, by - 2.1, bz);
      S_.world.blimpBanner.rotation.y = bYaw;

      // 2. 民生地下道上方「台鐵火車跨線橋」動態列車（CK124 蒸汽火車頭＋3 節台鐵區間車刷過去！）
      const up = S_.world.upPt, bh = up.h + PI / 2;
      const trainOffset = ((t * 10) % 76) - 28;
      const tx0 = up.x + Math.sin(bh) * trainOffset, tz0 = up.z + Math.cos(bh) * trainOffset;
      if (Math.hypot(tx0 - camX, tz0 - camZ) < 165) {
        const ty = S_.world.bridgeY + 0.35;
        if (Math.abs(trainOffset) < 28) pushScen(SC.steam, tx0, ty, tz0, 7.2, 4.8, true, 0, bYaw, 175);
        for (let c = 1; c <= 3; c++) {
          const offC = trainOffset - c * 7.2;
          const cx = up.x + Math.sin(bh) * offC, cz = up.z + Math.cos(bh) * offC;
          if (Math.abs(offC) < 28) pushScen(SC.tra, cx, ty, cz, 7.4, 4.3, false, 0, bYaw, 175);
        }
      }

      // 3. 八卦山大佛開光金光束與金色蓮花光輪
      const bPhase = st.cx && Q.chaos?.buddhaPhase ? Q.chaos.buddhaPhase(st.t) : 0;
      const bp = S_.world.buddhaPos;
      if (bPhase > 0) {
        const pulse = bPhase === 2 ? 0.19 + 0.05 * S(t * 6) : 0.08 + 0.03 * S(t * 4);
        S_.world.beamMat.opacity = pulse;
        S_.world.beamMesh.visible = true;
        scn = pushInst(S_.scenM, scAttr, scn, MAX_SCEN, SCEN_COLS, SCEN_ROWS, SC.halo, bp.x, bp.y + 2.5, bp.z, bPhase === 2 ? 17 : 12, bPhase === 2 ? 17 : 12, bYaw, false, t * 0.9);
      } else {
        S_.world.beamMesh.visible = false;
      }

      // 4. 台灣騎樓紅磚微捷徑拱柱＋紅燈籠、行道木棉樹／大榕樹／電線桿／夾娃娃機／霓虹燈柱
      if (st.cx) {
        for (const ap of S_.world.arcadePillars) pushScen(SC.arcade, ap.x, ap.y, ap.z, 3.2, 4.4, ap.side < 0);
      }
      for (const tr of S_.scenData.trees) pushScen(tr.key, tr.x, tr.y, tr.z, tr.w, tr.h, tr.flip);

      // 5. 九大指定店名招牌海 + 省道路牌（角色放技能或山豬暴衝時，專屬店面招牌放大閃耀金光應援！）
      const activeOwners = new Set();
      for (const f of st.fighters) {
        if (f.gone) continue;
        if (f.ksa > 0 && Q.CHARS[f.c]?.id) activeOwners.add(Q.CHARS[f.c].id);
        if (f.car === 'boar' && f.bolt > 0) activeOwners.add('boar');
      }
      for (const sg of S_.scenData.signs) {
        const d = Math.hypot(sg.x - camX, sg.z - camZ);
        if (d > 135) continue;
        const cheering = sg.owner && activeOwners.has(sg.owner);
        const boost = cheering ? 1.22 + 0.1 * S(t * 18) : 1;
        const col = sg.idx % SIGN_COLS, row = Math.floor(sg.idx / SIGN_COLS);
        // 面向賽道斜前方 35 度，遠近開車都清楚可讀！
        const faceYaw = bYaw;
        sgn = pushInst(S_.signM, sgAttr, sgn, MAX_SIGNS, SIGN_COLS, SIGN_ROWS, [col, row], sg.x, sg.y, sg.z, sg.w * boost, sg.h * boost, faceYaw, false, cheering ? S(t * 16) * 0.06 : 0);
        if (cheering) pushScen(SC.halo, sg.x, sg.y - 0.3, sg.z, sg.h * 2.2, sg.h * 2.2, false, t * 3);
      }

      // 6. 氣流捲起木棉花瓣雨 ＆ 可撞飛街頭小物（純客戶端爽感物理，0 擋車、6 秒自動復位；分割畫面只在主視角推進物理）
      for (const fl of S_.scenData.flyables) {
        if (isPrimary) {
          if (fl.t > 0) {
            fl.t -= dt;
            fl.x += fl.vx * dt; fl.y += fl.vy * dt; fl.z += fl.vz * dt;
            fl.vy -= (fl.kind === 'petals' ? 2.6 : 13.5) * dt;
            fl.rot += (fl.kind === 'petals' ? 4.5 : 8.5) * dt;
            if (fl.y < fl.y0) { fl.y = fl.y0; fl.vy = Math.abs(fl.vy) * 0.3; fl.vx *= 0.6; fl.vz *= 0.6; }
            if (fl.t <= 0) { fl.t = 0; fl.x = fl.x0; fl.y = fl.y0; fl.z = fl.z0; fl.rot = 0; }
          } else {
            for (const f of st.fighters) {
              if (f.gone || f.fin) continue;
              const d = Math.hypot(f.x - fl.x0, f.z - fl.z0);
              if (fl.kind === 'petals' && d < 3.8 && Math.abs(f.v) > 10) {
                fl.t = 2.4;
                fl.vx = -Math.sin(f.h) * 3 + (Math.random() - 0.5) * 4;
                fl.vy = 4.2 + Math.random() * 2.5;
                fl.vz = -Math.cos(f.h) * 3 + (Math.random() - 0.5) * 4;
                break;
              }
              if (fl.kind === 'smash' && d < 2.6 && (Math.abs(f.v) > 8 || f.kinv > 0 || f.bolt > 0)) {
                fl.t = 4.5;
                const push = f.kinv > 0 || f.bolt > 0 ? 15 : 9;
                fl.vx = Math.sin(f.h) * push + (fl.x0 - f.x) * 3;
                fl.vy = 6.5 + Math.random() * 3;
                fl.vz = Math.cos(f.h) * push + (fl.z0 - f.z) * 3;
                if (st.cx && me && f.slot === me.slot) Q.sfx?.('kbump');
                break;
              }
            }
          }
        }
        pushScen(fl.key, fl.x, fl.y, fl.z, fl.size, fl.size, false, fl.rot, bYaw, 85);
      }
    }

    // 7. 混亂版專屬：避車彎三角錐、動態鄉親微劇團與 5 種新街邊活事件
    if (st.cx) {
      for (const c of S_.world.conePts) pushProp(PR.cone, c.x, c.y, c.z, 1.0, 1.0);
      for (const f of S_.propsFixed) pushProp(f.key, f.x, f.y, f.z, f.size, f.size);

      const anyFlash = st.fighters.some((f) => f.blind > 0 || (Q.CHARS[f.c]?.id === 'xin' && f.ksa > 0));
      const hasTofu = (st.ktofu || []).length > 0;
      const leadDone = st.fighters.some((f) => f.place === 1 && f.fin > 0);
      const allDone = st.fighters.filter((f) => !f.gone).every((f) => f.fin > 0);

      for (const a of S_.actors) {
        const dist = Math.hypot(a.x - camX, a.z - camZ);
        if (dist > 60) continue;
        let row = (Math.floor(t * 2.2 + a.phase) % 2);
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
        if (a.tag === 'officeLast' && allDone) pushProp(PR.punch, a.x, a.y + 2.1, a.z, 1.9, 1.9);
        const hh = a.h * a.scaleJ;
        cn = pushInst(S_.crowdM, cAttr, cn, MAX_CROWD, CROWD_COLS, CROWD_ROWS, [a.role, row], a.x, a.y + hop, a.z, hh, hh, bYaw, a.flip, 0);
        if (bub) pushProp(bub, a.x, a.y + hh + 0.15, a.z, 1.15, 1.15);
      }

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
              cn = pushInst(S_.crowdM, cAttr, cn, MAX_CROWD, CROWD_COLS, CROWD_ROWS, [2, Math.floor(t * 6 + i) % 2], g.x, g.y + Math.abs(S(t * 12 + i)) * 0.2, g.z, 1.9, 1.9, bYaw, e.side < 0, 0);
            }
          }
        } else if (e.k === 'wedding') {
          pushProp(PR.tripod, e.x, e.y, e.z, 2.3, 2.3);
          const fp = Q.trackPt(e.s, e.side * 1.5);
          pushProp(PR.bubPray, fp.x, fp.y + 0.6 + Math.abs(S(t * 6)) * 0.25, fp.z, 1.35, 1.35);
        }
      }
      for (const b of st.cx.bags || []) pushProp(PR.bag, b.x, b.y, b.z, 1.65, 1.65);
    }

    S_.crowdM.count = cn; S_.crowdM.instanceMatrix.needsUpdate = true; cAttr.needsUpdate = true;
    S_.propM.count  = pn; S_.propM.instanceMatrix.needsUpdate  = true; pAttr.needsUpdate = true;
    S_.scenM.count  = scn; S_.scenM.instanceMatrix.needsUpdate = true; scAttr.needsUpdate = true;
    S_.signM.count  = sgn; S_.signM.instanceMatrix.needsUpdate = true; sgAttr.needsUpdate = true;

    if (isPrimary) updateAudio(st, cam, me, dt);
  }

  function onEvent(e, mine) {
    if (!mine) return;
    if (e.k === 'kphoto') showHeadline('📸 本日頭條！甩尾／飛躍搶拍成功！');
    else if (e.k === 'kphoto_cancel') showHeadline('👻 凱哥閃現嚇跌攝影師！閃光取消！');
    else if (e.k === 'kvote') showHeadline('📣 凍蒜加持！加速前進！');
    else if (e.k === 'kbao') showHeadline('🥟 外送員塞熱肉圓！體力全滿！');
    else if (e.k === 'kcrack') showHeadline('🧨 犁炮無敵加速！衝散路障！');
    else if (e.k === 'ktrash') showHeadline('🚛 垃圾車順風節奏！');
    else if (e.k === 'karcade') showHeadline('🏮 鑽進台灣騎樓紅磚捷徑！切彎不掉速！');
    else if (e.k === 'kbuddha') showHeadline('✨ 八卦山大佛開光金光加持！');
  }

  function dispose() {
    stopAudio();
    headlineTimer = 0;
    const el = document.getElementById('kHeadline');
    if (el) el.remove();
    if (!state) return;
    try {
      state.scene.remove(state.grp);
      state.world.group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
      });
      state.cGeo.dispose(); state.pGeo.dispose(); state.scGeo.dispose(); state.sgGeo.dispose();
      state.crowdMat.dispose(); state.propMat.dispose(); state.scenMat.dispose(); state.signMat.dispose();
      state.crowdTex.dispose(); state.propTex.dispose(); state.scenTex.dispose(); state.signTex.dispose();
    } catch {}
    state.disposed = true;
    state = null;
  }

  Q.kartAlive = {
    THEMES, MAX_VOICES, JEREMY_SHOPS, SHOP_DEFS,
    setAudio: (on) => { audioEnabled = !!on; if (!on) stopAudio(); },
    init, update, onEvent, stopAudio, dispose,
    _state: () => state,
    _voices: () => voices.size,
  };
})(window.Q);
