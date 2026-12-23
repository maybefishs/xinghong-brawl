// kart-alive.js — 按需載入（0 KB 首頁同步體積）：
// 1. Xinghong GP 星鴻總部起跑主場（3D 龍門架＋F1 五燈倒數＋6 車起跑格＋左側迎賓廣場＋右側三層主看台）
// 2. 四層潮玩街機 3D 街景：360° 八卦山環景筒＋真 3D 遠空實況飛艇＋民生地下道台鐵跨線橋
//    ＋8 間夥伴潮店（移除重複星鴻社宅小店，保留唯一星鴻總部大樓）＋受光 3D 街屋與霓虹金屬燈箱
//    ＋省道導航路牌＋彰化木棉花道／榕樹／大佛開光金光束＋可撞飛街頭小物
// 3. 寫實比例潮系賽車觀眾（1.7m，退至主看台與安全區，移除 4m 巨人與白底 Emoji 泡泡）＋街機高光特效
// 4. V3 三首真實電音賽車 MP3 動態切換（移除廉價振盪器音效與 BGM 壓低閃避，全程純淨高燃）
window.Q = window.Q || {};
(function (Q) {
  const PI = Math.PI, S = Math.sin, Cs = Math.cos;
  const CROWD_COLS = 4, CROWD_ROWS = 2; // 8 位寫實比例潮系賽車觀眾（57 KB）
  const PROPS_COLS = 4, PROPS_ROWS = 4; // 第 4 列已換成街機透明高光 VFX
  const SCEN_COLS = 4, SCEN_ROWS = 4;
  const SIGN_COLS = 2, SIGN_ROWS = 6; // 12 格高解析暗底霓虹招牌＋省道路牌 Canvas 圖集

  const PR = {
    tea: [0, 0], cart: [1, 0], campaign: [2, 0], garbage: [3, 0],
    cracker: [0, 1], boom: [1, 1], bag: [2, 1], tripod: [3, 1],
    scooter: [0, 2], cone: [1, 2], punch: [2, 2], confetti: [3, 2],
    // 第 4 列：取代白底 Emoji 泡泡的高光街機 VFX
    fxFlash: [0, 3], fxConfetti: [1, 3], fxBass: [2, 3], fxBoost: [3, 3],
  };
  const SC = {
    kapok: [0, 0], banyan: [1, 0], bush: [2, 0], pole: [3, 0],
    blimp: [0, 1], tra: [1, 1], steam: [2, 1], cloud: [3, 1],
    arcade: [0, 2], claw: [1, 2], neon: [2, 2], halo: [3, 2],
    petals: [0, 3], flag: [1, 3], boxes: [2, 3], stool: [3, 3],
  };

  // 全場唯一星鴻代表＝起跑左側的星鴻總部大樓；夥伴特色潮店收斂為 8 間（絕不重複星鴻社宅）
  const SHOP_DEFS = [
    { t: '小耕紫微命理館', sub: '吉凶雙光門 · 逢凶化吉', bg: '#130e24', fg: '#ffd97d', bd: '#9d7bff', owner: 'geng', sy: 0.55 },
    { t: '正宗彰化肉圓', sub: '蒸氣順風帶 · 補滿體力', bg: '#220b0d', fg: '#fff1d6', bd: '#ff5252', owner: 'boar', sy: 0.56 },
    { t: '小闲手工豆花', sub: '糖水甩尾彎 · 秒滿火光', bg: '#1f160f', fg: '#ffe7be', bd: '#e2a856', owner: 'xian', sy: 0.58 },
    { t: '阿米 AI 網咖（附沙發）', sub: 'RGB 導引軌 · 自動充氮', bg: '#0b1628', fg: '#a8f0ff', bd: '#00e5ff', owner: 'ami', sy: 0.49 },
    { t: '靖雯光速代書', sub: '70km/h 測速門 · 火速核准', bg: '#0d192b', fg: '#fff2cc', bd: '#d8b45c', owner: 'jing', sy: 0.62 },
    { t: '牛牛灌酒會館', sub: '霓虹微跳坡 · 落地加速', bg: '#210b10', fg: '#ffd580', bd: '#ff6e40', owner: 'niu', sy: 0.59 },
    { t: '小昕專業包膜', sub: '雷射潔淨道 · 幻彩提速', bg: '#091a22', fg: '#d6fbff', bd: '#18ffff', owner: 'xin', sy: 0.62 },
    { t: '琪琪重低音網美改裝廠', sub: '音浪推進帶 · 重低音彈射', bg: '#1b0926', fg: '#ffe3fb', bd: '#ff40ff', owner: 'qi', sy: 0.64 },
    // 省道綠底白字導航路牌（索引 8..11）
    { t: '↱ 八卦山牌樓 80m', sub: '爬坡長直線 · 準備起飛', bg: '#0e3d28', fg: '#ffffff', bd: '#d4f5e4', hwy: true },
    { t: '↑ 八卦山大佛跳台', sub: '金光開光時飛躍獲加持', bg: '#0e3d28', fg: '#ffffff', bd: '#d4f5e4', hwy: true },
    { t: '↱ 彰化霓虹夜市 S 彎', sub: '五大潮店機關商圈', bg: '#161b33', fg: '#ffe082', bd: '#00e5ff', hwy: true },
    { t: '↑ 民生地下道 · 改裝灣', sub: '雙車道直衝 Pit-Lane', bg: '#0e3d28', fg: '#ffffff', bd: '#d4f5e4', hwy: true },
  ];
  const JEREMY_SHOPS = SHOP_DEFS.slice(0, 8).map((d) => d.t);

  // ===== 1. 空間音樂已停用廉價振盪器（保留介面相容），僅維護三圈真實 MP3 動態無縫切換（不壓低 BGM）=====
  const MAX_VOICES = 0;
  const THEMES = {};

  let voices = new Map();
  let audioEnabled = true;
  let ducked = false, baseBusGain = 0.2;

  // ===== 1b. 三圈三首真實電音／賽車 MP3 配樂（Kevin MacLeod CC-BY 4.0，已統一響度 -14 LUFS）=====
  // 透過 Web Audio AudioBufferSourceNode 接 musBus 播放，避開 iOS / LINE WebView 手勢自動播放限制，並與音樂滑桿連動
  const DYN_BGM_URLS = { rush: 'bgm/kart-rush.mp3?v=3', final: 'bgm/kart-final.mp3?v=3' };
  const dynBufs = { rush: null, final: null };
  const dynLoading = { rush: false, final: false };
  let dynStage = 'street', dynPending = null, dynHoldT = 0, dynLap2Played = false, dynFinalPlayed = false, dynGen = 0;
  let dynCur = { rush: null, final: null }; // { src, filter, gain }
  let dynMix = { street: 1, rush: 0, final: 0 };

  function bgmStage(st, me) {
    if (!st?.kart || !me) return 'street';
    const L = Q.trackPath?.L || 972;
    const lap = Q.trackLap ? Q.trackLap(me.prog) : (Math.floor((me.prog || 0) / L) + 1);
    const maxLaps = Q.KART?.laps || 3;
    if (lap >= maxLaps) return 'final';
    if (lap === 2) return 'rush';
    return 'street';
  }

  function loadDynBuffer(ac, key) {
    if (dynBufs[key] || dynLoading[key] || !DYN_BGM_URLS[key] || typeof fetch !== 'function') return;
    dynLoading[key] = true;
    const gen = dynGen;
    fetch(DYN_BGM_URLS[key], { mode: 'cors' })
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((ab) => ac.decodeAudioData(ab))
      .then((buf) => { if (gen === dynGen) dynBufs[key] = buf; })
      .catch(() => {})
      .finally(() => { if (gen === dynGen) dynLoading[key] = false; });
  }

  function startDynDeck(ac, musBus, key) {
    if (dynCur[key] || !dynBufs[key]) return dynCur[key];
    try {
      const src = ac.createBufferSource();
      src.buffer = dynBufs[key];
      src.loop = true;
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 20000;
      filter.Q.value = 1.6;
      const gain = ac.createGain();
      gain.gain.value = 0.0001;
      src.connect(filter).connect(gain).connect(musBus);
      src.start();
      dynCur[key] = { src, filter, gain };
    } catch {}
    return dynCur[key];
  }

  function stopDynDeck(key) {
    const d = dynCur[key];
    if (!d) return;
    try { d.src.stop(); } catch {}
    try { d.src.disconnect(); d.filter.disconnect(); d.gain.disconnect(); } catch {}
    dynCur[key] = null;
  }

  function stopDynBgm(releaseBuffers = false) {
    stopDynDeck('rush');
    stopDynDeck('final');
    dynStage = 'street';
    dynPending = null;
    dynHoldT = 0;
    dynMix = { street: 1, rush: 0, final: 0 };
    if (releaseBuffers) {
      dynGen++;
      dynBufs.rush = null;
      dynBufs.final = null;
      dynLoading.rush = false;
      dynLoading.final = false;
      dynLap2Played = false;
      dynFinalPlayed = false;
    }
  }

  function playFinalLapSting(busInfo) {
    if (!busInfo?.ac || !busInfo.sfxBus || !busInfo.vol?.sfx) return;
    try {
      const ac = busInfo.ac, now = ac.currentTime;
      [[0, 587], [0.13, 659], [0.26, 740], [0.40, 880], [0.56, 988]].forEach(([dt, freq]) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sawtooth';
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.001, now + dt);
        g.gain.linearRampToValueAtTime(0.16, now + dt + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, now + dt + 0.35);
        o.connect(g).connect(busInfo.sfxBus);
        o.start(now + dt);
        o.stop(now + dt + 0.4);
      });
    } catch {}
  }

  function updateDynamicBgm(st, me, dt, duck) {
    const busInfo = Q._audioBus?.();
    if (!audioEnabled || !busInfo?.ac || !busInfo.musBus || !busInfo.bus || !busInfo.vol?.music || Q.music?.track !== 'kart' || !st?.kart || st.over) {
      const needRestore = ducked || !!(dynCur.rush || dynCur.final) || dynMix.street < 0.99;
      if (dynCur.rush || dynCur.final || dynStage !== 'street' || dynMix.street < 0.99) stopDynBgm(false);
      if (needRestore && busInfo?.bus && busInfo.ac && Q.music?.track === 'kart') {
        try { busInfo.bus.gain.setTargetAtTime(busInfo.kartLoud || baseBusGain, busInfo.ac.currentTime, 0.2); } catch {}
      }
      ducked = false;
      return;
    }
    const { ac, musBus, bus } = busInfo;
    if (ac.state !== 'running') return;
    const loud = busInfo.kartLoud || 0.2;
    baseBusGain = loud;
    if ((st.t < 2) || (me && (Q.trackLap ? Q.trackLap(me.prog) : 1) === 1)) {
      dynLap2Played = false;
      dynFinalPlayed = false;
    }
    loadDynBuffer(ac, 'rush');
    loadDynBuffer(ac, 'final');

    let want = bgmStage(st, me);
    if (want !== 'street' && !dynBufs[want]) want = 'street';
    if (want === 'street' && dynStage !== 'street') {
      if (dynPending !== 'street') { dynPending = 'street'; dynHoldT = 0; }
      dynHoldT += Math.max(0, dt);
      if (dynHoldT < 1.5) want = dynStage;
      else { dynPending = null; dynHoldT = 0; }
    } else {
      dynPending = null;
      dynHoldT = 0;
    }

    if (want !== dynStage) {
      dynStage = want;
      if (want === 'rush' && !dynLap2Played) {
        dynLap2Played = true;
        showHeadline('⚡ LAP 2！重低音電音加速！');
      } else if (want === 'final' && !dynFinalPlayed) {
        dynFinalPlayed = true;
        playFinalLapSting(busInfo);
        showHeadline('🔥 FINAL LAP！氮氣電音全開！');
      }
    }
    if (want === 'rush' && !dynCur.rush) startDynDeck(ac, musBus, 'rush');
    if (want === 'final' && !dynCur.final) startDynDeck(ac, musBus, 'final');

    const step = Math.min(1, Math.max(0, dt) / 0.55);
    const inTunnel = !!(me && Q.kartZone?.(me.prog) === 'tunnel');
    const duckMul = 1.0;   // 已移除廉價振盪器音效，全程不壓低真實賽車 BGM
    ducked = false;
    const now = ac.currentTime;
    for (const k of ['street', 'rush', 'final']) {
      const target = want === k ? 1 : 0;
      dynMix[k] += (target - dynMix[k]) * step;
      if (Math.abs(target - dynMix[k]) < 0.005) dynMix[k] = target;
    }
    try {
      bus.gain.setTargetAtTime(Math.max(0.0001, loud * dynMix.street * duckMul), now, 0.08);
    } catch {}
    for (const k of ['rush', 'final']) {
      const d = dynCur[k];
      if (!d) continue;
      try {
        d.filter.frequency.setTargetAtTime(inTunnel ? 1150 : 20000, now, 0.16);
        d.gain.gain.setTargetAtTime(Math.max(0.0001, loud * dynMix[k] * duckMul), now, 0.08);
      } catch {}
      if (dynMix[k] === 0 && want !== k) stopDynDeck(k);
    }
  }

  let loudestSlot = -1;
  function stopAudio(releaseBuffers = false) {
    voices.clear();
    const needRestore = ducked || !!(dynCur.rush || dynCur.final) || dynMix.street < 0.99;
    stopDynBgm(releaseBuffers);
    if (needRestore) {
      const busInfo = Q._audioBus?.();
      if (busInfo?.bus && busInfo.ac && Q.music?.track === 'kart') {
        try { busInfo.bus.gain.setTargetAtTime(busInfo.kartLoud || baseBusGain, busInfo.ac.currentTime, 0.25); } catch {}
      }
    }
    ducked = false;
  }

  function updateAudio(st, cam, me, dt) {
    loudestSlot = -1;
    updateDynamicBgm(st, me, dt, false);
  }

  // ===== 2. 星鴻總部起跑主場、潮玩街機 3D 街景、真 3D 飛艇與寫實比例觀眾 =====
  let state = null;
  let headlineTimer = 0;
  const MAX_CROWD = 48, MAX_PROPS = 80, MAX_SCEN = 260, MAX_SIGNS = 24;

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

  // 高解析暗底霓虹金屬燈箱＋省道導航路牌 Canvas 圖集（1024×768，2×6 = 12 格，每格 512×128）
  function buildSignAtlasTexture(T) {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 768;
    const g = cv.getContext('2d');
    SHOP_DEFS.forEach((d, idx) => {
      const col = idx % SIGN_COLS, row = Math.floor(idx / SIGN_COLS);
      const x = col * 512, y = row * 128;
      // 俐落深色金屬框＋霓虹燈管外緣（無圓點燈泡、無卡通框）
      g.fillStyle = d.bg;
      g.beginPath(); g.roundRect(x + 8, y + 10, 496, 108, d.hwy ? 10 : 8); g.fill();
      g.lineWidth = d.hwy ? 5 : 4;
      g.strokeStyle = d.bd;
      g.stroke();
      if (!d.hwy) {
        g.save();
        g.strokeStyle = d.bd;
        g.globalAlpha = 0.35;
        g.lineWidth = 2;
        g.beginPath(); g.roundRect(x + 15, y + 17, 482, 94, 5); g.stroke();
        g.restore();
      }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = d.fg;
      if (!d.hwy) {
        const name = d.t.split(/[（]/)[0];
        g.save();
        g.shadowColor = d.bd;
        g.shadowBlur = 14;
        g.font = '900 58px "Microsoft JhengHei", system-ui, sans-serif';
        g.fillText(name, x + 256, y + 52, 464);
        g.restore();
        g.fillStyle = d.bd;
        g.font = '700 22px "Microsoft JhengHei", system-ui, sans-serif';
        g.fillText(d.sub, x + 256, y + 96, 456);
        return;
      }
      g.font = '900 38px "Microsoft JhengHei", system-ui, sans-serif';
      g.fillText(d.t, x + 256, y + 48, 460);
      g.fillStyle = '#c8e6c9';
      g.font = '700 22px "Microsoft JhengHei", system-ui, sans-serif';
      g.fillText(d.sub, x + 256, y + 90, 456);
    });
    const tx = new T.CanvasTexture(cv);
    tx.encoding = T.sRGBEncoding;
    tx.anisotropy = 4;
    return tx;
  }

  // 建立 3D 星鴻 GP 起跑主場（s = -29..+42）：龍門架、F1 五燈倒數、起跑格、紅白路緣石、左側總部迎賓廣場、右側三層主看台
  function buildStartPlaza(T) {
    const g = new T.Group();
    g.name = 'XinghongStartPlaza';
    const HW = Q.TRACK.w / 2, KS = Q.TRACK.scale, E = Q.TRACK.roadEdge * KS;
    const p0 = Q.trackPt(0, 0);
    const frame = new T.Group();
    frame.position.set(p0.x, p0.y, p0.z);
    frame.rotation.y = p0.h;
    g.add(frame);

    const steelMat = new T.MeshLambertMaterial({ color: '#262d35' });
    const trimMat = new T.MeshLambertMaterial({ color: '#d8e0e6' });
    const tealMat = new T.MeshLambertMaterial({ color: '#145a55' });
    const goldMat = new T.MeshLambertMaterial({ color: '#d4a644' });
    const redMat = new T.MeshLambertMaterial({ color: '#c62828' });
    const whiteMat = new T.MeshBasicMaterial({ color: '#f4f7f8' });
    const concMat = new T.MeshLambertMaterial({ color: '#6b737c' });
    const concDark = new T.MeshLambertMaterial({ color: '#434a52' });
    const plazaMat = new T.MeshLambertMaterial({ color: '#8f969e' });

    // 1. 橫跨式 3D 起跑龍門架（Start/Finish Gantry）
    const span = HW * 2 + 3.4;
    for (const sx of [-1, 1]) {
      const col = new T.Mesh(new T.BoxGeometry(1.1, 10.6, 1.4), steelMat);
      col.position.set(sx * (span / 2), 5.3, 0);
      frame.add(col);
      const base = new T.Mesh(new T.BoxGeometry(1.8, 1.4, 2.2), tealMat);
      base.position.set(sx * (span / 2), 0.7, 0);
      frame.add(base);
      const accent = new T.Mesh(new T.BoxGeometry(0.24, 10.4, 1.5), goldMat);
      accent.position.set(sx * (span / 2 - sx * 0.52), 5.2, 0);
      frame.add(accent);
    }
    const beam = new T.Mesh(new T.BoxGeometry(span + 1.6, 2.35, 1.7), steelMat);
    beam.position.set(0, 9.75, 0);
    frame.add(beam);

    // 龍門架雙面霓虹燈箱橫幅「XINGHONG GP · 星鴻狂飆」
    const banCv = document.createElement('canvas'); banCv.width = 1024; banCv.height = 192;
    const bg = banCv.getContext('2d');
    bg.fillStyle = '#0d1822'; bg.fillRect(0, 0, 1024, 192);
    bg.fillStyle = '#00d2c8'; bg.fillRect(0, 0, 1024, 10); bg.fillRect(0, 182, 1024, 10);
    bg.fillStyle = '#f5c75d'; bg.fillRect(0, 10, 16, 172); bg.fillRect(1008, 10, 16, 172);
    // 左側黑白棋盤格裝飾
    for (let cy = 0; cy < 6; cy++) for (let cx = 0; cx < 3; cx++) {
      bg.fillStyle = (cx + cy) % 2 ? '#e8eef0' : '#1b242c';
      bg.fillRect(28 + cx * 24, 24 + cy * 24, 24, 24);
      bg.fillRect(924 + cx * 24, 24 + cy * 24, 24, 24);
    }
    bg.textAlign = 'center'; bg.textBaseline = 'middle';
    bg.fillStyle = '#f5c75d';
    bg.font = '900 40px system-ui, "Microsoft JhengHei", sans-serif';
    bg.fillText('XINGHONG GP', 512, 62);
    bg.fillStyle = '#ffffff';
    bg.font = '900 66px "Microsoft JhengHei", system-ui, sans-serif';
    bg.fillText('星鴻狂飆 · 彰化大賽', 512, 130);
    const banTex = new T.CanvasTexture(banCv); banTex.encoding = T.sRGBEncoding; banTex.anisotropy = 4;
    const banMat = new T.MeshBasicMaterial({ map: banTex, side: T.DoubleSide });
    for (const faceZ of [-0.92, 0.92]) {
      const sign = new T.Mesh(new T.PlaneGeometry(span - 0.6, 2.05), banMat);
      sign.position.set(0, 9.75, faceZ);
      if (faceZ < 0) sign.rotation.y = PI;
      frame.add(sign);
    }

    // F1 式五組倒數燈（朝向後方起跑車陣 -z 方向）
    const f1Box = new T.Mesh(new T.BoxGeometry(6.8, 1.35, 0.65), new T.MeshLambertMaterial({ color: '#14171a' }));
    f1Box.position.set(0, 7.65, -0.35);
    frame.add(f1Box);
    const startLights = [];
    for (let i = 0; i < 5; i++) {
      const lx = (i - 2) * 1.25;
      const lm = new T.MeshBasicMaterial({ color: '#3a1a1a' });
      const bulb = new T.Mesh(new T.CircleGeometry(0.42, 16), lm);
      bulb.position.set(lx, 7.65, -0.7);
      bulb.rotation.y = PI;
      frame.add(bulb);
      startLights.push(lm);
    }

    // 2. 正式 6 車起跑方格線（-6, -13, -20m, ±2.6m）＋紅白路緣石＋輪胎防撞牆
    for (let i = 0; i < 6; i++) {
      const gz = -(6 + Math.floor(i / 2) * 7);
      const gx = i % 2 ? 2.6 : -2.6;
      const bar = new T.Mesh(new T.PlaneGeometry(2.6, 0.24).rotateX(-PI / 2), whiteMat);
      bar.position.set(gx, 0.055, gz + 1.2);
      frame.add(bar);
      for (const sx of [-1.25, 1.25]) {
        const leg = new T.Mesh(new T.PlaneGeometry(0.22, 1.6).rotateX(-PI / 2), whiteMat);
        leg.position.set(gx + sx, 0.055, gz + 0.4);
        frame.add(leg);
      }
    }
    for (let kz = -28; kz <= 34; kz += 3.0) {
      const kMat = (Math.floor((kz + 30) / 3) % 2 === 0) ? redMat : whiteMat;
      for (const sx of [-1, 1]) {
        const kerb = new T.Mesh(new T.BoxGeometry(0.75, 0.14, 2.9), kMat);
        kerb.position.set(sx * (HW + 0.45), 0.07, kz);
        frame.add(kerb);
      }
    }

    // 3. 左側（+x in local frame）：星鴻總部迎賓石材廣場＋金青賽車刀旗陣（不放重複小店！）
    const plazaDeck = new T.Mesh(new T.BoxGeometry(20, 0.3, 56), plazaMat);
    plazaDeck.position.set(HW + 11.2, -0.05, 6);
    frame.add(plazaDeck);
    for (let fz = -18; fz <= 26; fz += 7.5) {
      const pole = new T.Mesh(new T.CylinderGeometry(0.08, 0.1, 6.2, 6), trimMat);
      pole.position.set(HW + 2.6, 3.1, fz);
      const flag = new T.Mesh(new T.PlaneGeometry(1.1, 3.4), fz % 15 === 0 ? goldMat : tealMat);
      flag.material = flag.material.clone(); flag.material.side = T.DoubleSide;
      flag.position.set(HW + 3.15, 4.1, fz);
      frame.add(pole, flag);
    }
    // 雙側總部迎賓旗幟（移除舊版巨大淡黃聚光柱，避免污染右側天空）

    // 4. 右側（-x in local frame）：3D 階梯式賽車主看台＋懸臂遮雨棚＋維修站護牆＋輪胎防撞牆
    const standPts = [];
    const standBaseX = -(E + 4.4);
    const standLen = 48;
    const pitWall = new T.Mesh(new T.BoxGeometry(0.85, 1.4, standLen), concDark);
    pitWall.position.set(-(E + 0.5), 0.7, 0);
    const pitStripe = new T.Mesh(new T.BoxGeometry(0.92, 0.28, standLen), tealMat);
    pitStripe.position.set(-(E + 0.5), 1.05, 0);
    frame.add(pitWall, pitStripe);
    for (let tz = -21; tz <= 21; tz += 3.5) {
      const tyre = new T.Mesh(new T.CylinderGeometry(0.55, 0.55, 0.75, 10), (Math.round(tz) % 7 === 0) ? redMat : steelMat);
      tyre.position.set(-(E + 0.15), 0.38, tz);
      frame.add(tyre);
    }
    // 三層斜向混凝土看台
    for (let tier = 0; tier < 3; tier++) {
      const step = new T.Mesh(new T.BoxGeometry(3.2, 1.3 + tier * 1.45, standLen), tier % 2 ? concMat : concDark);
      const tx = standBaseX - tier * 3.1;
      step.position.set(tx, (1.3 + tier * 1.45) / 2, 0);
      frame.add(step);
      // 記錄看台觀眾站位（轉回世界座標，交由寫實比例 1.7m 觀眾 InstancedMesh 繪製）
      for (let sz = -20; sz <= 20; sz += 4.2) {
        standPts.push({ lx: tx + 0.2, ly: 1.3 + tier * 1.45, lz: sz, tier });
      }
    }
    const backWall = new T.Mesh(new T.BoxGeometry(0.6, 8.2, standLen), tealMat);
    backWall.position.set(standBaseX - 8.2, 4.1, 0);
    // 看台背牆外側（朝向 s=1230..1255 回程直道）掛上星鴻 GP 賽事巨幅背板，避免看到素色綠牆
    const backCv = document.createElement('canvas'); backCv.width = 1024; backCv.height = 192;
    const bkg = backCv.getContext('2d');
    bkg.fillStyle = '#0e1924'; bkg.fillRect(0, 0, 1024, 192);
    bkg.fillStyle = '#00d2c8'; bkg.fillRect(0, 0, 1024, 12); bkg.fillRect(0, 180, 1024, 12);
    bkg.fillStyle = '#f5c75d'; bkg.fillRect(0, 12, 18, 168); bkg.fillRect(1006, 12, 18, 168);
    bkg.textAlign = 'center'; bkg.textBaseline = 'middle';
    bkg.fillStyle = '#f5c75d'; bkg.font = '900 36px system-ui, "Microsoft JhengHei", sans-serif';
    bkg.fillText('XINGHONG GP  ·  MAIN GRANDSTAND', 512, 58);
    bkg.fillStyle = '#ffffff'; bkg.font = '900 58px "Microsoft JhengHei", system-ui, sans-serif';
    bkg.fillText('星鴻社宅 · 租房攏來', 512, 126);
    const backTex = new T.CanvasTexture(backCv); backTex.encoding = T.sRGBEncoding; backTex.anisotropy = 4;
    const backSign = new T.Mesh(new T.PlaneGeometry(standLen - 2, 7.2), new T.MeshBasicMaterial({ map: backTex, side: T.DoubleSide }));
    backSign.position.set(standBaseX - 8.58, 4.2, 0);
    backSign.rotation.y = -PI / 2;
    frame.add(backSign);
    const canopy = new T.Mesh(new T.BoxGeometry(12.5, 0.45, standLen + 2), trimMat);
    canopy.position.set(standBaseX - 3.6, 8.2, 0);
    canopy.rotation.z = -0.14;
    frame.add(backWall, canopy);
    for (let pz = -20; pz <= 20; pz += 10) {
      const sup = new T.Mesh(new T.BoxGeometry(0.45, 8.2, 0.45), steelMat);
      sup.position.set(standBaseX - 7.8, 4.1, pz);
      frame.add(sup);
    }

    // 5. 轉回世界座標的看台觀眾站位
    frame.updateMatrixWorld(true);
    const worldStandSeats = standPts.map((pt, i) => {
      const v = new T.Vector3(pt.lx, pt.ly, pt.lz).applyMatrix4(frame.matrixWorld);
      return { role: (i * 3 + pt.tier) % 8, s: pt.lz, side: -1, x: v.x, y: v.y, z: v.z, h: 1.72, flip: i % 2 === 0, phase: i * 0.85, scaleJ: 0.94 + (i % 5) * 0.03, tag: 'grandstand' };
    });

    // 6. S3 彰化霓虹夜市跨街拱門（入口 s=505、出口 s=945）
    const arches = [];
    for (const [as, title, accentHex] of [[505, '彰化霓虹夜市商圈 · NIGHT MARKET', '#ff40b4'], [945, '往 民生地下道 · 改裝維修灣', '#00e5ff']]) {
      const ap = Q.trackPt(as, 0);
      const ag = new T.Group();
      ag.position.set(ap.x, ap.y, ap.z);
      ag.rotation.y = ap.h;
      const wA = HW * 2 + 2.8;
      for (const sx of [-1, 1]) {
        const p = new T.Mesh(new T.BoxGeometry(0.75, 8.4, 0.75), steelMat);
        p.position.set(sx * (wA / 2), 4.2, 0);
        ag.add(p);
      }
      const cv = document.createElement('canvas'); cv.width = 768; cv.height = 128;
      const cg = cv.getContext('2d');
      cg.fillStyle = '#111624'; cg.fillRect(0, 0, 768, 128);
      cg.strokeStyle = accentHex; cg.lineWidth = 8; cg.strokeRect(4, 4, 760, 120);
      cg.fillStyle = '#ffffff'; cg.textAlign = 'center'; cg.textBaseline = 'middle';
      cg.font = '900 40px "Microsoft JhengHei", system-ui, sans-serif';
      cg.fillText(title, 384, 66, 720);
      const tx = new T.CanvasTexture(cv); tx.encoding = T.sRGBEncoding;
      const bar = new T.Mesh(new T.BoxGeometry(wA + 0.8, 1.8, 0.7), steelMat);
      bar.position.set(0, 8.0, 0);
      ag.add(bar);
      for (const fz of [-0.42, 0.42]) {
        const sp = new T.Mesh(new T.PlaneGeometry(wA, 1.6), new T.MeshBasicMaterial({ map: tx, side: T.DoubleSide }));
        sp.position.set(0, 8.0, fz); if (fz < 0) sp.rotation.y = PI;
        ag.add(sp);
      }
      g.add(ag);
      arches.push(ag);
    }

    return { group: g, startLights, worldStandSeats, arches, banTex };
  }

  // 2.2x 星鴻旗艦實況飛船（長約 68m、珍珠白＋金青霓虹腰帶＋雙側實況 LED 巨幕＋雙道向下掃描探照燈＋低空 8 字航線）
  function buildAirship3D(T) {
    const g = new T.Group();
    g.name = 'XinghongAirship3D';
    // 主氣囊（珍珠白高對比塗裝，陰雨天與晴空都極為搶眼）
    const hullGeo = new T.SphereGeometry(13.8, 22, 14);
    hullGeo.scale(1, 0.78, 2.48);
    const hullMat = new T.MeshLambertMaterial({ color: '#eef3f8', emissive: '#1e2c38', emissiveIntensity: 0.45 });
    const hull = new T.Mesh(hullGeo, hullMat);
    // 企業金＋星鴻青雙層腰線環
    const stripeGeo = new T.CylinderGeometry(13.55, 13.55, 4.6, 22, 1, true);
    stripeGeo.rotateX(PI / 2);
    stripeGeo.scale(1, 0.80, 1);
    const stripe = new T.Mesh(stripeGeo, new T.MeshBasicMaterial({ color: '#00d2c8', side: T.DoubleSide }));
    const goldGeo = new T.CylinderGeometry(13.68, 13.68, 1.4, 22, 1, true);
    goldGeo.rotateX(PI / 2);
    goldGeo.scale(1, 0.805, 1);
    const goldBand = new T.Mesh(goldGeo, new T.MeshBasicMaterial({ color: '#f5c75d', side: T.DoubleSide }));
    goldBand.position.z = 3.2;
    // 十字尾翼＋警示紅燈
    const finMat = new T.MeshLambertMaterial({ color: '#d32f2f', emissive: '#4a0c0c' });
    for (const r of [0, PI / 2, PI, -PI / 2]) {
      const fin = new T.Mesh(new T.BoxGeometry(0.95, 9.8, 12.2), finMat);
      fin.position.set(Math.sin(r) * 8.6, Math.cos(r) * 8.6, -24.5);
      fin.rotation.z = -r;
      g.add(fin);
    }
    const beacon = new T.Mesh(new T.SphereGeometry(1.15, 10, 8), new T.MeshBasicMaterial({ color: '#ff1744' }));
    beacon.position.set(0, 0, -34.2);
    // 吊艙與左右發光推進器引擎莢
    const gondola = new T.Mesh(new T.BoxGeometry(5.6, 3.4, 13.5), new T.MeshLambertMaterial({ color: '#1b2a38', emissive: '#0c1824' }));
    gondola.position.set(0, -11.8, 1.5);
    const podMat = new T.MeshBasicMaterial({ color: '#00e5ff' });
    for (const sx of [-1, 1]) {
      const eng = new T.Mesh(new T.CylinderGeometry(1.3, 1.7, 5.2, 10).rotateX(PI / 2), new T.MeshLambertMaterial({ color: '#37474f' }));
      eng.position.set(sx * 4.2, -11.4, -1.5);
      const glow = new T.Mesh(new T.CircleGeometry(1.4, 10), podMat);
      glow.position.set(sx * 4.2, -11.4, -4.2);
      glow.rotation.y = PI;
      g.add(eng, glow);
    }
    // 雙側巨型實況 LED 巨幕（1ST 領先者 ＋ 即時天氣警報）
    const ledCv = document.createElement('canvas'); ledCv.width = 768; ledCv.height = 192;
    const ledTex = new T.CanvasTexture(ledCv); ledTex.encoding = T.sRGBEncoding; ledTex.anisotropy = 4;
    const ledMat = new T.MeshBasicMaterial({ map: ledTex, side: T.DoubleSide });
    for (const sx of [-1, 1]) {
      const screen = new T.Mesh(new T.PlaneGeometry(29, 7.2), ledMat);
      screen.position.set(sx * 14.2, 0.2, 1.0);
      screen.rotation.y = sx * (PI / 2);
      g.add(screen);
    }
    // 底部雙顆精緻發光探照燈燈座（移除 42m 巨型黃光錐，徹底消除側邊髒黃光霧）
    const lampRimMat = new T.MeshBasicMaterial({ color: '#00e5ff' });
    const lampBulbMat = new T.MeshBasicMaterial({ color: '#fff8e1' });
    for (const sx of [-2.4, 2.4]) {
      const rim = new T.Mesh(new T.CylinderGeometry(1.05, 1.25, 0.55, 12), lampRimMat);
      rim.position.set(sx, -13.55, 1.5);
      const bulb = new T.Mesh(new T.SphereGeometry(0.88, 12, 8), lampBulbMat);
      bulb.position.set(sx, -13.78, 1.5);
      g.add(rim, bulb);
    }
    g.add(hull, stripe, goldBand, gondola, beacon);
    g.position.set(-15, 34, 10);
    return { group: g, ledCv, ledTex, beacon };
  }

  function updateBlimpBanner(S_, leaderCharIdx, weatherKey = 'sunny') {
    const tag = `${leaderCharIdx}:${weatherKey}`;
    if (S_.lastLeader === tag || !S_.world?.airship?.ledCv) return;
    S_.lastLeader = tag;
    const g = S_.world.airship.ledCv.getContext('2d');
    const wInfo = {
      sunny: ['☀ 晴空乾地', '#ffd54f'],
      snow: ['❄ 寒流飄雪', '#80deea'],
      storm: ['⛈ 雷陣雨區', '#ff80ab'],
      overcast: ['💨 海線陣風', '#b0bec5'],
      tunnel: ['🚇 地下道', '#ffab40'],
      indoor: ['🏢 總部衝刺', '#a5d6a7'],
    }[weatherKey] || ['☀ 晴空', '#ffd54f'];
    g.fillStyle = '#08121d'; g.fillRect(0, 0, 768, 192);
    g.strokeStyle = wInfo[1]; g.lineWidth = 10; g.strokeRect(5, 5, 758, 182);
    g.fillStyle = '#ffd54f'; g.fillRect(18, 22, 138, 148);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#0b141e';
    g.font = '900 54px system-ui, "Microsoft JhengHei", sans-serif';
    g.fillText('1ST', 87, 96);
    g.fillStyle = '#ffffff';
    g.font = '900 68px "Microsoft JhengHei", system-ui, sans-serif';
    g.fillText((leaderCharIdx != null ? Q.nameOf(leaderCharIdx) : '星鴻車神') + ' 領先', 455, 76, 540);
    g.fillStyle = wInfo[1];
    g.font = '800 38px "Microsoft JhengHei", system-ui, sans-serif';
    g.fillText('星鴻 GP 實況  ·  ' + wInfo[0], 455, 144, 540);
    S_.world.airship.ledTex.needsUpdate = true;
  }

  function buildWorldStructures(T, artVersion, roadFxTex, speedCamTex, bbTex1, bbTex2, bldTex) {
    const g = new T.Group();
    const HW = Q.TRACK.w / 2, KS = Q.TRACK.scale, E = Q.TRACK.roadEdge * KS;
    const conePts = [], arcadePillars = [];
    const mkMesh = (pos, idx, mat, uvArr) => {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      if (uvArr && uvArr.length) geo.setAttribute('uv', new T.Float32BufferAttribute(uvArr, 2));
      geo.setIndex(idx); geo.computeVertexNormals();
      return new T.Mesh(geo, mat);
    };
    const chaosG = new T.Group();
    // 已移除凸出路面的 Q.TRACK.bays 灰斜板、黃線與三角錐，以及舊紅磚騎樓地面條帶
    // S3 夜市與 S4 改裝灣深灰石材人行道鋪面（讓街屋穩坐地面，不露底塊）＋關鍵彎心紅白立體路緣石（Apex Kerbs）
    const swPos = [], swIdx = [], kerbRPos = [], kerbRIdx = [], kerbWPos = [], kerbWIdx = [];
    for (const [s0, s1] of [[505, 945], [1205, 1445]]) {
      const steps = Math.round((s1 - s0) / 4);
      for (const side of [-1, 1]) {
        const base = swPos.length / 3;
        for (let i = 0; i <= steps; i++) {
          const ss = s0 + (s1 - s0) * (i / steps);
          const a = Q.trackPt(ss, side * (E + 0.05)), b = Q.trackPt(ss, side * (E + 13.5));
          swPos.push(a.x, a.y + 0.06, a.z, b.x, b.y + 0.02, b.z);
          if (i) { const o = base + i * 2 - 2; swIdx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
        }
      }
    }
    for (const [k0, k1] of [[390, 430], [540, 585], [650, 700], [815, 860], [1210, 1260], [1340, 1390]]) {
      for (let ss = k0, ki = 0; ss < k1; ss += 3.2, ki++) {
        const pArr = ki % 2 === 0 ? kerbRPos : kerbWPos;
        const iArr = ki % 2 === 0 ? kerbRIdx : kerbWIdx;
        for (const side of [-1, 1]) {
          const base = pArr.length / 3;
          const a0 = Q.trackPt(ss, side * (HW + 0.05)), b0 = Q.trackPt(ss, side * (HW + 0.85));
          const a1 = Q.trackPt(ss + 3.2, side * (HW + 0.05)), b1 = Q.trackPt(ss + 3.2, side * (HW + 0.85));
          pArr.push(a0.x, a0.y + 0.14, a0.z, b0.x, b0.y + 0.18, b0.z, a1.x, a1.y + 0.14, a1.z, b1.x, b1.y + 0.18, b1.z);
          iArr.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        }
      }
    }
    g.add(
      mkMesh(swPos, swIdx, new T.MeshLambertMaterial({ color: '#4e565e', side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 })),
      mkMesh(kerbRPos, kerbRIdx, new T.MeshLambertMaterial({ color: '#d32f2f', side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })),
      mkMesh(kerbWPos, kerbWIdx, new T.MeshLambertMaterial({ color: '#eceff1', side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })),
    );
    g.add(chaosG);

    // 360° 八卦山城環景天際線筒（半徑擴大至 440 完整包覆 1,540m 賽道）
    const q = artVersion ? '?v=' + artVersion : '';
    const panoTex = new T.TextureLoader().load('art/kart/scene/pano_nb.webp' + q, (tx) => {
      tx.encoding = T.sRGBEncoding; tx.wrapS = T.RepeatWrapping; tx.repeat.set(2, 1); tx.needsUpdate = true;
    });
    const panoGeo = new T.CylinderGeometry(440, 440, 165, 48, 1, true);
    const panoMat = new T.MeshBasicMaterial({ map: panoTex, side: T.BackSide, transparent: true, alphaTest: 0.04, fog: false, depthWrite: false });
    const panoMesh = new T.Mesh(panoGeo, panoMat);
    panoMesh.position.set(-10, 38, 10);
    panoMesh.renderOrder = -2;
    g.add(panoMesh);

    // 民生地下道上方「台鐵火車跨線橋」
    const upPt = Q.trackPt(Q.kartUnder.roofStart + 2, 0);
    const bridgeY = Q.TRACK.underpass.ceiling * KS + 1.05;
    const bridgeG = new T.Group();
    bridgeG.position.set(upPt.x, bridgeY, upPt.z);
    bridgeG.rotation.y = upPt.h;
    const deckMat = new T.MeshLambertMaterial({ color: '#5c646b' });
    const girderMat = new T.MeshLambertMaterial({ color: '#244769' });
    const deck = new T.Mesh(new T.BoxGeometry(62, 0.9, 5.2), deckMat);
    const railBeamF = new T.Mesh(new T.BoxGeometry(62, 1.35, 0.35), girderMat); railBeamF.position.set(0, 0.95, 2.45);
    const railBeamB = new T.Mesh(new T.BoxGeometry(62, 1.35, 0.35), girderMat); railBeamB.position.set(0, 0.95, -2.45);
    bridgeG.add(deck, railBeamF, railBeamB);
    for (const px of [-24, -14, 14, 24]) {
      const pier = new T.Mesh(new T.BoxGeometry(1.6, 11, 2.6), deckMat);
      pier.position.set(px, -5.8, 0);
      bridgeG.add(pier);
    }
    g.add(bridgeG);

    // 八卦山大佛開光金光束（收細聚焦至跳台頂，不污染側邊天空與山坡）
    const buddhaPos = new T.Vector3(-35 * KS, 20.2 * KS, -53 * KS);
    const rampPt = Q.trackPt(Q.TRACK.ramps[0].at * Q.trackPath.L + 4, 0);
    const beamLen = buddhaPos.distanceTo(new T.Vector3(rampPt.x, rampPt.y + 1.2, rampPt.z));
    const beamGeo = new T.ConeGeometry(3.6, beamLen, 16, 1, true);
    beamGeo.translate(0, -beamLen / 2, 0);
    beamGeo.rotateX(-PI / 2);
    const beamMat = new T.MeshBasicMaterial({ color: '#ffca28', transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, fog: true });
    const beamMesh = new T.Mesh(beamGeo, beamMat);
    beamMesh.position.copy(buddhaPos);
    beamMesh.lookAt(rampPt.x, rampPt.y + 1.2, rampPt.z);
    g.add(beamMesh);

    const plaza = buildStartPlaza(T);
    g.add(plaza.group);
    const airship = buildAirship3D(T);
    g.add(airship.group);
    const shortcutVis = buildShortcut3D(T, roadFxTex);
    g.add(shortcutVis.group);
    const weatherVis = buildWeather3D(T, roadFxTex, speedCamTex);
    g.add(weatherVis.group);
    const billboards = buildCharacterBillboards3D(T, bbTex1, bbTex2);
    g.add(billboards.group);
    const richBlds = buildRichBuildings3D(T, bldTex);
    g.add(richBlds.group);

    return { group: g, chaosG, conePts, arcadePillars, panoTex, bridgeG, upPt, bridgeY, buddhaPos, beamMesh, beamMat, plaza, airship, shortcutVis, weatherVis, billboards, richBlds };
  }

  // road-fx-atlas.webp（3x2 = 1152x768）：每格 384x384 透明羽化高品質貼圖
  const RFX = {
    cyber:  [0 / 3, 1 / 2, 1 / 3, 1 / 2], // (0,0) 科技青紫加速箭頭
    bass:   [1 / 3, 1 / 2, 1 / 3, 1 / 2], // (1,0) 品紅金重低音音浪箭頭
    amber:  [2 / 3, 1 / 2, 1 / 3, 1 / 2], // (2,0) 琥珀金流光甩尾箭頭
    arcade: [0 / 3, 0 / 2, 1 / 3, 1 / 2], // (0,1) 紅燈籠斜切騎樓捷徑箭頭
    ice:    [1 / 3, 0 / 2, 1 / 3, 1 / 2], // (1,1) 結晶冰裂黑冰
    puddle: [2 / 3, 0 / 2, 1 / 3, 1 / 2], // (2,1) 深藍反光漣漪水窪
  };

  // 建立貼合路面曲率（每 1.5m 採樣）且帶正確 UV 座標的條帶幾何，徹底消除純色色塊
  function buildCurvedStripGeo(T, sCenter, len, l0, l1, yLift = 0.085, stepM = 1.5, rect = null) {
    const pos = [], uv = [], idx = [];
    const steps = Math.max(2, Math.round(len / stepM));
    const [u0, v0, du, dv] = rect || [0, 0, 1, 1];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ss = sCenter - len / 2 + len * t;
      const a = Q.trackPt(ss, l0), b = Q.trackPt(ss, l1);
      pos.push(a.x, a.y + yLift, a.z, b.x, b.y + yLift, b.z);
      const vCoord = v0 + dv * t;
      uv.push(u0, vCoord, u0 + du, vCoord);
      if (i) { const o = i * 2 - 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  // 建立雙面高解析暗底霓虹功能指示牌紋理（騎樓捷徑／八大潮店龍門共用）
  function makeBannerTex(T, title, sub, accentHex, bgHex = '#101622') {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
    const cg = cv.getContext('2d');
    cg.fillStyle = bgHex;
    cg.beginPath(); cg.roundRect(4, 6, 504, 116, 14); cg.fill();
    cg.strokeStyle = accentHex; cg.lineWidth = 6; cg.stroke();
    cg.textAlign = 'center'; cg.textBaseline = 'middle';
    cg.save();
    cg.shadowColor = accentHex; cg.shadowBlur = 12;
    cg.fillStyle = '#ffffff';
    cg.font = '900 44px "Microsoft JhengHei", system-ui, sans-serif';
    cg.fillText(title, 256, 48, 468);
    cg.restore();
    cg.fillStyle = accentHex;
    cg.font = '800 26px "Microsoft JhengHei", system-ui, sans-serif';
    cg.fillText(sub, 256, 94, 468);
    const tx = new T.CanvasTexture(cv);
    tx.encoding = T.sRGBEncoding; tx.anisotropy = 4;
    return tx;
  }

  // 建立跨草地真捷徑 3D 實體道路（s=1320 左切 → s=1485，直線 48.6m 省 116m）＋入口雙面拱門＋流動指引箭頭
  function buildShortcut3D(T, roadFxTex) {
    const g = new T.Group();
    g.name = 'TrueShortcut3D';
    const sc = Q.kartShortcut;
    if (!sc) return { group: g, arrows: [], bannerTexes: [] };
    const roadMat = new T.MeshLambertMaterial({ color: '#272c33', side: T.DoubleSide });
    const redMat = new T.MeshLambertMaterial({ color: '#d32f2f' });
    const whiteMat = new T.MeshLambertMaterial({ color: '#eceff1' });
    const goldMat = new T.MeshBasicMaterial({ color: '#ffd54f', side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    const steelMat = new T.MeshLambertMaterial({ color: '#263238' });

    const midX = (sc.A.x + sc.B.x) / 2, midY = (sc.A.y + sc.B.y) / 2, midZ = (sc.A.z + sc.B.z) / 2;
    const roadG = new T.Group();
    roadG.position.set(midX, midY, midZ);
    roadG.rotation.y = sc.h;
    // 主捷徑柏油（前後各延伸 4.5m、貼著路面，開口處的路緣由 world3d 切開）
    const deckLen = sc.len + 9.0, ROAD = 8;   // 畫面上的柏油半寬約 7.9（比可行駛的 Q.TRACK.w/2 寬）
    const deck = new T.Mesh(new T.PlaneGeometry(sc.w, deckLen, 16, 96).rotateX(-PI / 2), roadMat);
    deck.position.y = 0.05;
    // 主車道範圍內沉到路面下，只露出車道外的部分（否則像一塊補丁蓋在主賽道上）
    const dp = deck.geometry.attributes.position;
    for (let i = 0; i < dp.count; i++) {
      const q = sc.at(dp.getZ(i) + sc.len / 2, dp.getX(i));
      if (Math.abs(Q.trackNear(q.x, q.z).lat) < ROAD) dp.setY(i, -0.12);
    }
    roadG.add(deck);
    // 立體物只准放在主車道外：u 沿捷徑、lx 橫向；離主車道中線 9 以上（路緣外緣約 8.4）
    const offMain = (u, lx) => { const p = sc.at(u, lx); return Math.abs(Q.trackNear(p.x, p.z).lat) > 9; };
    // 雙側紅白路緣與金色中線虛線
    for (let z = -sc.len / 2; z < sc.len / 2; z += 4.2) {
      const kMat = (Math.floor((z + sc.len / 2) / 4.2) % 2 === 0) ? redMat : whiteMat;
      for (const sx of [-1, 1]) {
        const u = z + sc.len / 2, lx = sx * (sc.w / 2);
        if (!offMain(u + 0.05, lx) || !offMain(u + 3.95, lx)) continue;
        const kerb = new T.Mesh(new T.BoxGeometry(0.65, 0.28, 3.9), kMat);
        kerb.position.set(sx * (sc.w / 2 + 0.35), 0.14, z + 2.0);
        roadG.add(kerb);
      }
      const q = sc.at(z + sc.len / 2 + 1.8, 0);
      if (Math.abs(Q.trackNear(q.x, q.z).lat) < ROAD) continue;
      const dash = new T.Mesh(new T.PlaneGeometry(0.28, 2.2).rotateX(-PI / 2), goldMat);
      dash.position.set(0, 0.07, z + 1.8);
      roadG.add(dash);
    }
    // 入口＆出口雙面指示拱門
    const bannerTexes = [];
    const arrows = [];
    // 拱門往捷徑內側退到兩根柱子都離開主車道為止
    const clearU = (from, step) => {
      let u = from;
      while (u >= 0 && u <= sc.len && !(offMain(u, -sc.w / 2 - 0.35) && offMain(u, sc.w / 2 + 0.35))) u += step;
      return u + step;
    };
    for (const [lz, title, sub, acc] of [
      [clearU(0, 0.5) - sc.len / 2, '⚡ 秘道捷徑 ▸', '右切直通起跑道 · 省 116m', '#ffd54f'],
      [clearU(sc.len, -0.5) - sc.len / 2, '🏁 匯回主賽道', '加速衝刺！', '#00e5ff'],
    ]) {
      for (const sx of [-1, 1]) {
        const post = new T.Mesh(new T.BoxGeometry(0.55, 6.2, 0.55), steelMat);
        post.position.set(sx * (sc.w / 2 + 0.35), 3.1, lz);
        const strip = new T.Mesh(new T.BoxGeometry(0.18, 5.4, 0.62), new T.MeshBasicMaterial({ color: acc }));
        strip.position.set(sx * (sc.w / 2 + 0.35), 3.1, lz);
        roadG.add(post, strip);
      }
      const bTex = makeBannerTex(T, title, sub, acc, '#101824');
      bannerTexes.push(bTex);
      const bMat = new T.MeshBasicMaterial({ map: bTex, side: T.DoubleSide });
      const back = new T.Mesh(new T.BoxGeometry(sc.w + 1.4, 1.6, 0.28), steelMat);
      back.position.set(0, 6.1, lz);
      roadG.add(back);
      for (const fz of [-0.18, 0.18]) {
        const sp = new T.Mesh(new T.PlaneGeometry(sc.w + 1.1, 1.48), bMat);
        sp.position.set(0, 6.1, lz + fz);
        if (fz < 0) sp.rotation.y = PI;
        roadG.add(sp);
      }
    }
    // 捷徑地面流動箭頭貼花
    for (let k = 0; k < 4; k++) {
      const am = new T.MeshBasicMaterial({ map: roadFxTex, color: '#ffd54f', transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
      const p = new T.Mesh(new T.PlaneGeometry(4.4, 5.2).rotateX(-PI / 2), am);
      const u = sc.len * (0.14 + k * 0.24) - sc.len / 2;
      p.position.set(0, 0.08, u);
      const uvs = p.geometry.attributes.uv;
      const [u0, v0, du, dv] = RFX.amber;
      for (let i = 0; i < uvs.count; i++) uvs.setXY(i, u0 + uvs.getX(i) * du, v0 + uvs.getY(i) * dv);
      roadG.add(p);
      arrows.push({ mat: am, phase: k * 1.1 });
    }
    g.add(roadG);
    // 入口前主車道斜切導引箭頭（提醒玩家往左切進捷徑！）
    const HW = Q.TRACK.w / 2;
    for (const ds of [-14, -6]) {
      const am = new T.MeshBasicMaterial({ map: roadFxTex, color: '#ffd54f', transparent: true, opacity: 0.92, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
      g.add(new T.Mesh(buildCurvedStripGeo(T, sc.s1 + ds, 5.6, sc.side1 * (HW - 0.5), sc.side1 * (HW - 5.2), 0.12, 1.4, RFX.amber), am));
      arrows.push({ mat: am, phase: ds * 0.2 });
    }
    return { group: g, arrows, bannerTexes };
  }

  // 建立 10 座大型 3D 鋼架角色專屬賽道看板（涵蓋全部 9 位角色＋星鴻社宅 GP，並精準遮蔽截圖二裸牆與填補截圖三空草地）
  function buildCharacterBillboards3D(T, bbTex1, bbTex2) {
    const g = new T.Group();
    g.name = 'CharacterBillboards3D';
    const steelMat = new T.MeshLambertMaterial({ color: '#1e2730' });
    const trimMat = new T.MeshLambertMaterial({ color: '#455a64' });
    const lampMat = new T.MeshBasicMaterial({ color: '#fff8e1' });

    // atlas: 1 = char-billboards-1 (3x2), 2 = char-billboards-2 (2x2)
    // 擺放點： [s, side, lateral, w, h, yawOffset, atlas, col, row, baseYOff]
    const specs = [
      // 1. 截圖二左側裸露米黃大樓前（小昕巨幅看板，徹底遮醜變亮點！）
      [1250, 1, 15.8, 17.0, 10.4, -0.35, 1, 0, 0, 0.2],
      // 2. 截圖一左側山坡入口（牛牛，一轉出來就能看到！）
      [1204, 1, 18.0, 16.0, 9.8, -0.35, 1, 1, 0, 0.0],
      // 3. 起跑前大草地外側（沛董 — 遠離稅務局與牌樓，視覺豐富不擋路）
      [36, -1, 18.2, 15.5, 9.5, 0.45, 1, 2, 0, 0.0],
      // 4. 起跑主直道後段右側（靖雯）
      [110, 1, 17.5, 15.5, 9.5, -0.3, 1, 0, 1, 0.0],
      // 5. 八卦山牌樓前轉角（阿米）
      [162, -1, 18.5, 15.5, 9.5, 0.28, 1, 1, 1, 0.2],
      // 6. 大佛跳台後方遠景（星鴻社宅 GP 主視覺）
      [308, -1, 19.5, 17.0, 10.5, 0.2, 1, 2, 1, 0.0],
      // 7. S3 夜市直道開場（小闲）
      [485, -1, 17.5, 15.5, 9.5, 0.25, 2, 0, 0, 0.0],
      // 8. S3 中段彎心（雯雯）
      [645, 1, 18.0, 15.5, 9.5, -0.3, 2, 1, 0, 0.0],
      // 9. 民生地下道前迎賓段（琪琪）
      [965, 1, 18.0, 15.8, 9.8, -0.22, 2, 0, 1, 0.0],
      // 10. 捷徑入口外側超醒目應援（凱哥）
      [1308, 1, 17.0, 16.0, 9.8, -0.32, 2, 1, 1, 0.0],
    ];

    for (const [s, side, lat, w, h, yawOff, atlas, col, row, yOff] of specs) {
      const p = Q.trackPt(s, side * lat);
      const cols = atlas === 1 ? 3 : 2, rows = 2;
      const geo = new T.PlaneGeometry(w, h);
      const uvs = geo.attributes.uv;
      const du = 1 / cols, dv = 1 / rows;
      const u0 = col * du, v0 = 1 - (row + 1) * dv;
      for (let i = 0; i < uvs.count; i++) uvs.setXY(i, u0 + uvs.getX(i) * du, v0 + uvs.getY(i) * dv);
      const tex = atlas === 1 ? bbTex1 : bbTex2;
      const faceMat = new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide });

      const bg = new T.Group();
      bg.position.set(p.x, p.y + yOff, p.z);
      // 看板面向來車方向
      bg.rotation.y = p.h + PI + yawOff;
      // 雙鋼柱支架＋深色背板框
      const lift = 3.2;
      for (const sx of [-1, 1]) {
        const leg = new T.Mesh(new T.BoxGeometry(0.65, lift + h * 0.65, 0.65), steelMat);
        leg.position.set(sx * (w * 0.34), (lift + h * 0.65) / 2 - 1.5, -0.35);
        const foot = new T.Mesh(new T.BoxGeometry(1.4, 1.2, 1.4), trimMat);
        foot.position.set(sx * (w * 0.34), -0.8, -0.35);
        bg.add(leg, foot);
      }
      const backing = new T.Mesh(new T.BoxGeometry(w + 0.55, h + 0.55, 0.42), steelMat);
      backing.position.set(0, lift + h / 2, -0.15);
      bg.add(backing);
      // 雙面都貼上高質感角色海報（回頭或另一段經過也一樣帥！）
      const front = new T.Mesh(geo, faceMat);
      front.position.set(0, lift + h / 2, 0.12);
      const back = new T.Mesh(geo, faceMat);
      back.position.set(0, lift + h / 2, -0.40);
      back.rotation.y = PI;
      bg.add(front, back);
      // 頂部賽道投射燈
      for (const lx of [-w * 0.3, 0, w * 0.3]) {
        const arm = new T.Mesh(new T.BoxGeometry(0.22, 0.22, 1.3), trimMat);
        arm.position.set(lx, lift + h + 0.35, 0.55);
        const bulb = new T.Mesh(new T.BoxGeometry(0.75, 0.2, 0.32), lampMat);
        bulb.position.set(lx, lift + h + 0.25, 1.15);
        bg.add(arm, bulb);
      }
      g.add(bg);
    }
    return { group: g };
  }

  // 建立 12 座台灣／彰化高質感 3D 建築立面看板（scenery-buildings.webp 2x2 RGBA 去背）
  // 0=(0,0)扇形車庫磚造展館, 1=(1,0)超商+加油站, 2=(0,1)廟口紅燈籠市集亭, 3=(1,1)現代玻璃應援樓
  function buildRichBuildings3D(T, bldTex) {
    const g = new T.Group();
    g.name = 'RichChanghuaBuildings3D';
    // [s, side, lat, tile(0..3), w, h]
    const placements = [
      // 全部經過 trackNear 檢驗，距任意賽道中心線 ≥ 20m，零侵入／零浮空！
      [142, 1, 23, 1, 22, 22],   // 超商+霓虹加油站
      [215, -1, 22, 3, 21, 21],  // 現代玻璃應援樓
      [412, 1, 23, 2, 20, 20],   // 廟口市集亭
      [462, 1, 24, 1, 22, 22],   // 超商+加油站
      [580, 1, 24, 0, 22, 22],   // 扇形車庫磚造展館
      [735, 1, 24, 2, 21, 21],   // 廟口市集亭
      [838, -1, 24, 3, 22, 22],  // 現代玻璃應援樓
      [1155, -1, 23, 1, 21, 21], // 超商+加油站
      [1288, -1, 24, 3, 22, 22], // 現代玻璃應援樓
      [1415, -1, 24, 0, 22, 22], // 扇形車庫磚造展館
    ];
    for (const [s, side, lat, tile, w, h] of placements) {
      const p = Q.trackPt(s, side * lat);
      const col = tile % 2, row = Math.floor(tile / 2);
      const geo = new T.PlaneGeometry(w, h);
      const uvs = geo.attributes.uv;
      const u0 = col * 0.5, v0 = 1 - (row + 1) * 0.5;
      for (let i = 0; i < uvs.count; i++) uvs.setXY(i, u0 + uvs.getX(i) * 0.5, v0 + uvs.getY(i) * 0.5);
      const mat = new T.MeshBasicMaterial({ map: bldTex, transparent: true, alphaTest: 0.15, side: T.DoubleSide });
      const m = new T.Mesh(geo, mat);
      m.position.set(p.x, p.y + h * 0.36, p.z);
      m.rotation.y = p.h + (side > 0 ? -PI / 2 : PI / 2) + side * 0.35;
      g.add(m);
    }
    return { group: g };
  }

  // 台灣四段微氣候 3D 物件：寫實結晶冰裂黑冰貼圖、深藍反光漣漪水窪貼圖、輕量雪／雨粒子池、落雷與閃電柱
  const WEATHER_PAL = {
    sunny:    { fog: [0xcf, 0xdf, 0xdb], near: 96, far: 430, hemi: 1.10, sun: 1.00, sky0: '#71b7dc', sky1: '#c9e7ed', sky2: '#f5e5c7' },
    snow:     { fog: [0xc6, 0xd8, 0xe8], near: 72, far: 310, hemi: 1.18, sun: 0.78, sky0: '#7a9ec2', sky1: '#c7dce8', sky2: '#edf4f9' },
    storm:    { fog: [0x2a, 0x28, 0x42], near: 54, far: 250, hemi: 0.68, sun: 0.36, sky0: '#1c1b33', sky1: '#353152', sky2: '#55466e' },
    overcast: { fog: [0x9f, 0xae, 0xb6], near: 76, far: 340, hemi: 0.90, sun: 0.62, sky0: '#607482', sky1: '#9aaab4', sky2: '#cfd6d9' },
    tunnel:   { fog: [0x2e, 0x26, 0x1d], near: 36, far: 160, hemi: 0.64, sun: 0.44, sky0: '#211c16', sky1: '#342c24', sky2: '#443628' },
  };
  const WX_COUNT = 130;
  function buildWeather3D(T, roadFxTex, speedCamTex) {
    const g = new T.Group();
    g.name = 'TaiwanWeather3D';
    const WZ = Q.TRACK.weatherZones || {};
    // 1. 寫實結晶冰裂黑冰貼圖（不規則羽化邊緣，零實心方塊）
    const iceMat = new T.MeshBasicMaterial({ map: roadFxTex, color: '#a8dcff', transparent: true, opacity: 0.90, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const p of WZ.snow?.icePatches || []) {
      g.add(new T.Mesh(buildCurvedStripGeo(T, p.s, p.len, p.lat - p.w * 0.62, p.lat + p.w * 0.62, 0.082, 1.5, RFX.ice), iceMat));
    }
    // 2. 寫實深藍反光漣漪水窪貼圖（同心雨滴漣漪，零實心藍塊）
    const pudMat = new T.MeshBasicMaterial({ map: roadFxTex, transparent: true, opacity: 0.92, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const p of WZ.storm?.puddles || []) {
      g.add(new T.Mesh(buildCurvedStripGeo(T, p.s, p.len, p.lat - p.w * 0.62, p.lat + p.w * 0.62, 0.080, 1.5, RFX.puddle), pudMat));
    }
    // 3. 單一輕量鏡頭周圍雪／雨粒子池（THREE.Points，上限 130 顆，零 GC）
    const pos = new Float32Array(WX_COUNT * 3);
    for (let i = 0; i < WX_COUNT; i++) {
      pos[i * 3] = ((i * 73) % 44) - 22;
      pos[i * 3 + 1] = ((i * 29) % 24);
      pos[i * 3 + 2] = ((i * 97) % 44) - 22;
    }
    const pGeo = new T.BufferGeometry();
    pGeo.setAttribute('position', new T.BufferAttribute(pos, 3));
    const pCv = document.createElement('canvas'); pCv.width = 32; pCv.height = 32;
    const pg = pCv.getContext('2d');
    const pGr = pg.createRadialGradient(16, 16, 1, 16, 16, 15);
    pGr.addColorStop(0, 'rgba(255,255,255,1)'); pGr.addColorStop(0.55, 'rgba(255,255,255,0.65)'); pGr.addColorStop(1, 'rgba(255,255,255,0)');
    pg.fillStyle = pGr; pg.fillRect(0, 0, 32, 32);
    const pTex = new T.CanvasTexture(pCv);
    const pMat = new T.PointsMaterial({ color: '#ffffff', map: pTex, size: 0.68, transparent: true, opacity: 0.9, depthWrite: false, fog: false });
    const points = new T.Points(pGeo, pMat);
    points.frustumCulled = false;
    points.visible = false;
    g.add(points);
    // 4. 落雷預警光圈與 3D 閃電柱（預建 2 組物件池）
    const boltPool = [0, 1].map(() => {
      const bg = new T.Group();
      const ringM = new T.MeshBasicMaterial({ color: '#40c4ff', transparent: true, opacity: 0.85, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending });
      const ring = new T.Mesh(new T.RingGeometry(2.6, 3.5, 24).rotateX(-PI / 2), ringM);
      ring.position.y = 0.14;
      const coreM = new T.MeshBasicMaterial({ color: '#fff59d', transparent: true, opacity: 0.92, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending });
      const boltCol = new T.Mesh(new T.CylinderGeometry(0.42, 0.95, 42, 6, 1, true), coreM);
      boltCol.position.y = 21;
      const outer = new T.Mesh(new T.CylinderGeometry(1.8, 3.2, 42, 8, 1, true), new T.MeshBasicMaterial({ color: '#40c4ff', transparent: true, opacity: 0.4, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }));
      outer.position.y = 21;
      const strikeGroup = new T.Group();
      strikeGroup.add(boltCol, outer);
      strikeGroup.visible = false;
      bg.add(ring, strikeGroup);
      bg.visible = false;
      g.add(bg);
      return { bg, ring, ringM, strikeGroup };
    });
    // 5. 可重繪的天空漸層 CanvasTexture（只在氣候切換時重繪，平常零成本）
    const skyCv = document.createElement('canvas'); skyCv.width = 4; skyCv.height = 128;
    const skyTex = new T.CanvasTexture(skyCv); skyTex.encoding = T.sRGBEncoding;
    // 6. 警察紅藍爆閃光錐＋雷射測速線池（最多 2 組）
    const copPool = [0, 1].map(() => {
      const cg = new T.Group();
      const redM = new T.MeshBasicMaterial({ color: '#ff1744', transparent: true, opacity: 0.34, blending: T.AdditiveBlending, side: T.DoubleSide, depthWrite: false });
      const bluM = new T.MeshBasicMaterial({ color: '#2979ff', transparent: true, opacity: 0.34, blending: T.AdditiveBlending, side: T.DoubleSide, depthWrite: false });
      const cGeo = new T.ConeGeometry(4.2, 8.5, 10, 1, true);
      const redCone = new T.Mesh(cGeo, redM); redCone.position.set(-0.9, 4.4, 0);
      const bluCone = new T.Mesh(cGeo, bluM); bluCone.position.set(0.9, 4.4, 0);
      const laser = new T.Mesh(new T.PlaneGeometry(Q.TRACK.w * 0.96, 0.36).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: '#ff1744', transparent: true, opacity: 0.85, side: T.DoubleSide, depthWrite: false }));
      laser.position.set(0, 0.14, 0);
      cg.add(redCone, bluCone, laser);
      cg.visible = false;
      g.add(cg);
      return { cg, redCone, bluCone, laser };
    });
    // 7. 三寶預警方向燈箭頭帶（最多 2 組）
    const warnCv = document.createElement('canvas'); warnCv.width = 512; warnCv.height = 96;
    const wg = warnCv.getContext('2d');
    wg.fillStyle = '#332000'; wg.fillRect(0, 0, 512, 96);
    wg.strokeStyle = '#ffab00'; wg.lineWidth = 6; wg.strokeRect(3, 3, 506, 90);
    wg.fillStyle = '#ffd54f'; wg.font = '900 44px "Microsoft JhengHei", sans-serif'; wg.textAlign = 'center'; wg.textBaseline = 'middle';
    wg.fillText('>>> 三寶切入！ >>>', 256, 48);
    const warnTex = new T.CanvasTexture(warnCv); warnTex.encoding = T.sRGBEncoding;
    const sbPool = [0, 1].map(() => {
      const m = new T.Mesh(new T.PlaneGeometry(Q.TRACK.w * 0.85, 2.2).rotateX(-PI / 2), new T.MeshBasicMaterial({ map: warnTex, transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false }));
      m.visible = false;
      g.add(m);
      return m;
    });
    // 8. 固定式測速照相桿池（限速 80 km/h，台灣黃黑桿＋閃光燈＋橫跨車道感應線，最多 2 組）
    const camPool = [0, 1].map(() => {
      const cg = new T.Group();
      const poleMat = new T.MeshBasicMaterial({ map: speedCamTex, transparent: true, alphaTest: 0.12, side: T.DoubleSide });
      const pole = new T.Mesh(new T.PlaneGeometry(5.8, 5.8), poleMat);
      pole.position.set(0, 2.8, 0);
      const strobe = new T.Mesh(new T.SphereGeometry(0.45, 10, 8), new T.MeshBasicMaterial({ color: '#ffffff' }));
      strobe.position.set(-0.2, 5.05, 0.15);
      strobe.visible = false;
      const lineCv = document.createElement('canvas'); lineCv.width = 512; lineCv.height = 64;
      const lg = lineCv.getContext('2d');
      lg.fillStyle = '#facc15'; lg.fillRect(0, 0, 512, 64);
      for (let x = -64; x < 576; x += 64) { lg.fillStyle = '#18181b'; lg.beginPath(); lg.moveTo(x, 0); lg.lineTo(x + 28, 0); lg.lineTo(x + 8, 64); lg.lineTo(x - 20, 64); lg.closePath(); lg.fill(); }
      const lineTex = new T.CanvasTexture(lineCv); lineTex.encoding = T.sRGBEncoding;
      const line = new T.Mesh(new T.PlaneGeometry(Q.TRACK.w * 0.96, 0.72).rotateX(-PI / 2), new T.MeshBasicMaterial({ map: lineTex, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 }));
      line.position.set(0, 0.13, 0);
      cg.add(pole, strobe, line);
      cg.visible = false;
      g.add(cg);
      return { cg, pole, strobe, lineTex };
    });
    // 9. 事件地面標示：宣傳車尾的金色尾流帶（開進去就加速）、鞭炮陣紅色危險圈（同時各只會有一個）
    const draftCv = document.createElement('canvas'); draftCv.width = 64; draftCv.height = 256;
    const dg = draftCv.getContext('2d');
    dg.fillStyle = 'rgba(255,200,40,0.45)'; dg.fillRect(0, 0, 64, 256);
    dg.strokeStyle = '#fff3b0'; dg.lineWidth = 9; dg.lineCap = 'round';
    for (let y = 24; y < 256; y += 48) { dg.beginPath(); dg.moveTo(12, y + 20); dg.lineTo(32, y); dg.lineTo(52, y + 20); dg.stroke(); }
    const draftTex = new T.CanvasTexture(draftCv); draftTex.encoding = T.sRGBEncoding;
    const flat = { transparent: true, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 };
    const draft = new T.Mesh(new T.PlaneGeometry(3.4, 8.5).rotateX(-PI / 2), new T.MeshBasicMaterial({ map: draftTex, opacity: 0.85, ...flat }));
    draft.rotation.order = 'YXZ';
    const danger = new T.Group(), dr = Q.KEVENTS.firecracker.r;
    danger.add(new T.Mesh(new T.CircleGeometry(dr, 40).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: '#ff1744', opacity: 0.22, ...flat })),
      new T.Mesh(new T.RingGeometry(dr - 0.45, dr, 40).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: '#ff1744', opacity: 0.95, ...flat })));
    draft.visible = danger.visible = false;
    g.add(draft, danger);
    return { group: g, draft, danger, points, pGeo, pMat, pTex, boltPool, copPool, sbPool, camPool, skyCv, skyTex, warnTex, lastKey: '', fogRgb: [0xcf, 0xdf, 0xdb], fogNear: 96, fogFar: 430, flashT: 0 };
  }
  function paintSky(wv, key) {
    const pal = WEATHER_PAL[key] || WEATHER_PAL.sunny;
    const cg = wv.skyCv.getContext('2d');
    const gr = cg.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, pal.sky0); gr.addColorStop(0.67, pal.sky1); gr.addColorStop(1, pal.sky2);
    cg.fillStyle = gr; cg.fillRect(0, 0, 4, 128);
    wv.skyTex.needsUpdate = true;
  }

  // 70% 乾淨駕駛視野 ＋ 30% 主題商圈配置：
  // - S1 (0..350m)：純淨星鴻總部起跑主場＋行政大道（不塞小店）
  // - S2 (350..490m)：山道廟口只放小耕命理館
  // - S3 (500..960m)：彰化霓虹夜市 S 彎商圈（5 間生活／美食潮店，店距 ≥ 80m）
  // - S4 (1190..1460m)：鐵道高架＆改裝維修灣（小昕包膜＋琪琪改裝廠）
  const FRONTAGES = [
    [392, -1, 0, 15.2], // 小耕紫微命理館
    [530, -1, 1, 15.0], // 正宗彰化肉圓
    [610,  1, 2, 15.5], // 小闲手工豆花
    [695, -1, 3, 15.0], // 阿米 AI 網咖（附沙發）
    [795,  1, 4, 15.2], // 靖雯光速代書
    [900, -1, 5, 15.0], // 牛牛灌酒會館
    [1265, -1, 6, 15.2], // 小昕專業包膜
    [1380,  1, 7, 15.8], // 琪琪重低音網美改裝廠
  ];
  function streetLots() {
    const lots = [];
    function place(s, side, tile, lateral, w, h, depth, angle) {
      const p = Q.trackPt(s, side * lateral), yaw = p.h + PI + side * angle;
      const nx = S(yaw), nz = Cs(yaw);
      const x = p.x - nx * depth / 2, z = p.z - nz * depth / 2;
      const radius = Math.hypot(w, depth) / 2;
      const near = Q.trackNear(x, z);
      const q = Q.trackPt(near.s);
      if (Math.hypot(q.x - x, q.z - z) < radius + 8.8 ||
          lots.some((l) => Math.hypot(l.cx - x, l.cz - z) < l.radius + radius - 0.4)) return;
      const y = Math.max(p.y, Q.trackHgt(s - 4), Q.trackHgt(s + 4));
      lots.push({ s, side, tile, x: p.x, z: p.z, y, yaw, w, h, depth, nx, nz, cx: x, cz: z, radius });
    }
    for (const [s, side, tile, d] of FRONTAGES) place(s, side, tile, d, 13.0, 12.2, 6.5, 0.72);
    // 配角台灣寫實質感街屋僅聚落化擺放於 S3 夜市商圈與 S4 改裝灣（起跑點與山道維持乾淨！）
    for (const [start, end, side, d, style] of [
      [518, 660, 1, 28, 0],
      [620, 770, -1, 29, 2],
      [740, 880, 1, 29, 1],
      [810, 935, -1, 30, 3],
      [1215, 1365, -1, 29, 2],
      [1285, 1430, 1, 30, 3],
    ]) {
      for (let s = start, i = 0; s <= end; s += 24, i++) {
        const type = [0, 1, 2, 3][(i + style) % 4];
        place(s, side, 8 + type, d + (i % 3) * 1.1, 13.5, 11.5 + ((i * 5 + style) % 4) * 1.6, 6.8, 1.38);
      }
    }
    return lots;
  }

  // 4×4 圖集受光 3D 實體街屋（MeshLambertMaterial 受太陽光與半球光照＋地面接觸陰影）
  function streetMesh(T, atlas, { lots, trees }) {
    const pos = [], uv = [], color = [], indices = [];
    // 植栽槽（僅戶外樹）
    for (const tr of trees) {
      if (tr.key !== SC.kapok && tr.key !== SC.banyan && tr.key !== SC.bush) continue;
      const r = tr.w * 0.255;
      for (let j = 0; j < 8; j++) {
        const a = PI * j / 4, b = a + PI / 4;
        const pt = (angle, height, rad = r) => [tr.x + rad * Cs(angle), tr.y + height, tr.z + rad * S(angle)];
        for (const [bottom, top, tint] of [[-5, 0.26, 0x6d584b], [0.26, 0.38, 0x9ea5ad]]) {
          const i = pos.length / 3;
          pos.push(...pt(a, bottom), ...pt(b, bottom), ...pt(b, top), ...pt(a, top));
          const c = new T.Color(tint).multiplyScalar(0.84 + 0.16 * Cs(a));
          for (let k = 0; k < 4; k++) { color.push(c.r, c.g, c.b); uv.push(0.375, 0.125); }
          indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
        }
        const i = pos.length / 3;
        pos.push(...pt(a, 0.38), ...pt(b, 0.38), ...pt(0, 0.38, 0));
        for (let k = 0; k < 3; k++) { color.push(0.08, 0.06, 0.04); uv.push(0.375, 0.125); }
        indices.push(i, i + 1, i + 2);
      }
    }
    const trims = [0x3d355e, 0x6e2a24, 0x5d4c3b, 0x26384d, 0x2d435a, 0x59222a, 0x28353d, 0x3b2248, 0x6f4c3f, 0x566659, 0x736345, 0x3d434a];
    for (const l of lots) {
      const { x, y, z, w, h, depth, nx, nz, tile } = l;
      const half = w / 2, top = h * (tile < 8 ? 0.72 : 0.80);
      const at = (u, v, r = 0) => [x + nz * u + nx * r, y + v, z - nx * u + nz * r];
      function face(id, tint, a, b, c, d) {
        const i = pos.length / 3, u = (id % 4) / 4, v = 1 - (1 + Math.floor(id / 4)) / 4;
        const rgb = new T.Color(tint);
        pos.push(...a, ...b, ...c, ...d);
        for (let k = 0; k < 4; k++) color.push(rgb.r, rgb.g, rgb.b);
        uv.push(u + 0.003, v + 0.003, u + 0.247, v + 0.003, u + 0.247, v + 0.247, u + 0.003, v + 0.247);
        indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
      }
      const trim = trims[tile] ?? 0x454c54;
      // 前立面（tile 0..11）
      face(tile, 0xffffff, at(-half, 0), at(half, 0), at(half, h), at(-half, h));
      // 側牆（tile 12 混凝土帶窗）與金屬女兒牆（tile 13）
      for (const side of [-1, 1]) {
        const u = side * (half - 0.35);
        face(12, 0xe4e0d8, at(u, 0, -depth), at(u, 0, -0.08), at(u, top, -0.08), at(u, top, -depth));
        face(13, trim, at(u, top - 0.48, -depth), at(u, top - 0.48, 0), at(u, top, 0), at(u, top, -depth));
        face(13, 0x525a62, at(u, -7, -depth), at(u, -7, 0.5), at(u, 0.06, 0.5), at(u, 0.06, -depth));
      }
      const b = half - 0.35;
      face(12, 0xd4d0c8, at(-b, 0, -depth), at(b, 0, -depth), at(b, top, -depth), at(-b, top, -depth));
      face(13, trim, at(-b, top - 0.48, -depth), at(b, top - 0.48, -depth), at(b, top, -depth), at(-b, top, -depth));
      face(13, 0x4e565e, at(-b, -7, 0.5), at(b, -7, 0.5), at(b, 0.06, 0.5), at(-b, 0.06, 0.5));
      face(13, 0x626b73, at(-b, 0.06, -depth), at(b, 0.06, -depth), at(b, 0.06, 0.5), at(-b, 0.06, 0.5));
      face(13, 0x4e565e, at(-b, -7, -depth), at(b, -7, -depth), at(b, 0, -depth), at(-b, 0, -depth));
    }
    const geo = new T.BufferGeometry();
    for (const [name, arr, size] of [['position', pos, 3], ['uv', uv, 2], ['color', color, 3]])
      geo.setAttribute(name, new T.Float32BufferAttribute(arr, size));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, new T.MeshLambertMaterial({ map: atlas, side: T.DoubleSide, vertexColors: true, alphaTest: 0.45, emissive: new T.Color('#232830') }));
    mesh.name = 'ChanghuaShopRows';
    mesh.visible = !!atlas.image;
    return mesh;
  }

  function buildSceneryPlacements() {
    const trees = [], signs = [], flyables = [], clouds = [];
    const P = Q.trackPath, L = P.L, HW = Q.TRACK.w / 2;

    // 1. 空中立體白雲環（16 朵，擴大至半徑 210..290m 配合加長賽道）
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * PI * 2, rad = 210 + (i % 3) * 42;
      clouds.push({ a, rad, y: 58 + (i % 4) * 8, size: 22 + (i % 3) * 6, spd: 0.010 + (i % 3) * 0.004 });
    }

    const lots = streetLots();
    for (const l of lots) {
      if (l.tile >= JEREMY_SHOPS.length) continue;
      const def = SHOP_DEFS[l.tile];
      const { s, side, tile: idx, x, y, z, w, h, yaw, nx, nz } = l;
      signs.push({ s, side, x: x + nx * 0.24, z: z + nz * 0.24, y: y + h * (def.sy || 0.56), yaw, idx, w: w * 0.72, h: 1.55, owner: def.owner });
    }
    // 4 面高質感省道導航路牌（配合加長賽道里程）
    for (const [s, idx] of [[126, 8], [326, 9], [486, 10], [990, 11]]) {
      const p = Q.trackPt(s, HW + 1.8);
      signs.push({ ...p, y: p.y + 4.8, s, idx, w: 6.8, h: 1.7 });
    }

    // 2. 自然留白行道樹（起跑主場 -35..+50m 與商店正前方保持乾淨！）
    const scDef = Q.TRACK.shortcut;
    const nearOpen = (s, side) => {
      for (const c of Q.TRACK.crossings) if (Math.abs(s - c) < 12) return true;
      if (scDef && side === scDef.side1 && Math.abs(s - scDef.s1) < scDef.entryHalf + 6) return true;
      if (scDef && side === scDef.side2 && Math.abs(s - scDef.s2) < scDef.exitHalf + 6) return true;
      return false;
    };
    for (let s = 54, k = 0; s < L - 46; s += 26, k++) {
      if (Q.kartZone(s) !== 'street' || Q.kartUnder.under(s, 16)) continue;
      for (const side of [-1, 1]) {
        if ((k + (side > 0 ? 1 : 0)) % 3 === 0) continue; // 保留適度留白同時讓道路更翠綠飽滿
        if (lots.some((l) => l.tile < 8 && l.side === side && Math.abs(s - l.s) < 24)) continue;
        const open = nearOpen(s, side);
        if (open) continue;
        const baseLat = HW + 3.0 + ((k * 17 + (side > 0 ? 5 : 11)) % 4) * 0.85;
        const p = Q.trackPt(s, side * baseLat);
        if (lots.some((l) => Math.hypot(l.cx - p.x, l.cz - p.z) < l.radius + 2.5)) continue;
        const pick = (k * 7 + (side > 0 ? 3 : 0)) % 10;
        if (pick < 4) {
          trees.push({ key: SC.kapok, x: p.x, y: p.y, z: p.z, w: 5.6, h: 6.4, flip: k % 2 === 0 });
          if (flyables.length < 18) {
            const fp = Q.trackPt(s + 1.5, side * (HW - 0.35));
            flyables.push({ kind: 'petals', key: SC.petals, x0: fp.x, y0: fp.y + 0.05, z0: fp.z, x: fp.x, y: fp.y + 0.05, z: fp.z, vx: 0, vy: 0, vz: 0, rot: 0, t: 0, size: 1.35 });
          }
        } else if (pick < 7) {
          trees.push({ key: SC.banyan, x: p.x, y: p.y, z: p.z, w: 6.8, h: 6.5, flip: k % 2 === 1 });
        } else if (pick < 9) {
          trees.push({ key: SC.bush, x: p.x, y: p.y - 0.1, z: p.z, w: 3.4, h: 2.5, flip: k % 2 === 0 });
        } else {
          const pp = Q.trackPt(s, side * (HW + 2.2));
          trees.push({ key: SC.pole, x: pp.x, y: pp.y, z: pp.z, w: 2.6, h: 6.8, flip: side > 0 });
        }
      }
    }
    // 2b. 截圖三內側大草地公園林木群＋八卦山大佛灰台下方托底森林（消除空草地與懸空灰台感）
    const parkPts = [
      [-103, 4.6, 52, SC.banyan, 7.8, 7.4], [-97, 4.6, 62, SC.kapok, 6.8, 7.6],
      [-109, 4.6, 72, SC.banyan, 7.6, 7.2], [-103, 4.6, 84, SC.kapok, 6.4, 7.4],
      [-114, 4.6, 60, SC.bush, 4.2, 3.0],   [-100, 4.6, 78, SC.bush, 4.0, 2.8],
      // 八卦山大佛灰台周邊與下方斜坡林木托底（Blender [-41..-29, -60..-48, y=10..13.5] * 2.1）
      [-82, 22, -110, SC.banyan, 10.5, 9.8], [-74, 21, -104, SC.banyan, 11.2, 10.2],
      [-65, 22, -108, SC.kapok, 9.5, 10.0],  [-86, 20, -120, SC.banyan, 10.0, 9.2],
      [-76, 19, -124, SC.banyan, 10.8, 9.6], [-66, 20, -120, SC.kapok, 9.2, 9.4],
      [-80, 24, -101, SC.bush, 7.5, 5.2],    [-68, 24, -100, SC.bush, 7.5, 5.2],
    ];
    for (let i = 0; i < parkPts.length; i++) {
      const [x, y, z, key, w, h] = parkPts[i];
      trees.push({ key, x, y, z, w, h, flip: i % 2 === 0 });
    }

    // 3. 稀疏路肩可撞飛小物
    for (const [s, side, key, size] of [
      [148, -1, SC.flag, 2.2], [440, 1, SC.boxes, 1.4], [585, -1, SC.flag, 2.2],
      [740, 1, SC.stool, 1.15], [855, -1, SC.flag, 2.2], [1185, 1, SC.boxes, 1.4],
      [1330, -1, SC.flag, 2.2], [1440, 1, SC.stool, 1.15],
    ]) {
      const p = Q.trackPt(s, side * (HW - 0.15));
      flyables.push({ kind: 'smash', key, x0: p.x, y0: p.y, z0: p.z, x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, rot: 0, t: 0, size });
    }
    return { trees, signs, flyables, clouds, lots };
  }

  // 寫實比例潮系觀眾（1.65m～1.85m，退至主看台與護欄外側安全區，徹底移除 4m 巨人與泡泡）
  function buildActors(standSeats) {
    const list = [...standSeats], fixed = [];
    const P = Q.trackPath, HW = Q.TRACK.w / 2;
    const addG = (s, side, members, props = [], tag = 'street') => {
      props.forEach(([key, ds, dl, size]) => {
        const q = Q.trackPt(s + ds, side * (HW + dl));
        fixed.push({ key, x: q.x, y: q.y, z: q.z, size, tag });
      });
      members.forEach(([role, ds, dl, flip], i) => {
        const q = Q.trackPt(s + ds, side * (HW + dl));
        list.push({
          role: role % 8, s, side, x: q.x, y: q.y, z: q.z, h: 1.72,
          flip: !!flip, phase: ((s * 0.13 + i * 1.4) % (PI * 2)),
          scaleJ: 0.94 + ((i * 37 + Math.round(s)) % 13) / 100,
          tag,
        });
      });
    };
    addG(535, -1, [[1, -1.6, 2.8, 0], [5, 1.6, 2.8, 1]], [[PR.cart, 0, 2.9, 2.4]], 'meatball');
    addG(698, -1, [[0, -1.4, 2.8, 0], [3, 1.4, 2.9, 1]], [], 'street');
    addG(904, -1, [[4, -1.4, 2.9, 0], [7, 1.5, 2.8, 1]], [[PR.tea, 0, 3.0, 1.8]], 'street');
    addG(1384, 1, [[2, -1.4, 3.8, 0], [6, 1.5, 3.8, 1]], [[PR.tripod, 0, 3.7, 1.7]], 'street');
    // 終點星鴻辦公室內應援員工（正常比例）
    const fin = P.finish - 14;
    for (const side of [-1, 1]) {
      const q = Q.trackPt(fin + (side > 0 ? -4 : 0), side * 4.4);
      list.push({ role: 5, s: fin, side, x: q.x, y: q.y, z: q.z, h: 1.75, flip: side > 0, phase: side * 1.3, scaleJ: 1, tag: 'office' });
    }
    const qSign = Q.trackPt(fin + 5, 4.6);
    list.push({ role: 6, s: fin + 5, side: 1, x: qSign.x, y: qSign.y, z: qSign.z, h: 1.75, flip: true, phase: 2.1, scaleJ: 1, tag: 'officeLast' });
    return { list, fixed };
  }

  function showHeadline(txt) {
    let el = document.getElementById('kHeadline');
    if (!el) {
      el = document.createElement('div');
      el.id = 'kHeadline';
      el.style.cssText = 'position:fixed;top:14%;right:3%;z-index:25;padding:7px 14px;border:2px solid #00e5ff;border-radius:8px;background:rgba(13,20,30,.92);color:#fff8e1;font:800 14px/1.2 "Microsoft JhengHei",sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.45);pointer-events:none;transition:opacity .2s;';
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
    const streetTex = loader.load('art/kart/chaos/street.webp' + q, (tx) => {
      tx.encoding = T.sRGBEncoding; tx.anisotropy = 4; tx.needsUpdate = true;
    });
    const roadFxTex = loader.load('art/kart/chaos/road-fx-atlas.webp' + q, (tx) => {
      tx.encoding = T.sRGBEncoding; tx.anisotropy = 4; tx.needsUpdate = true;
    });
    const speedCamTex = loader.load('art/kart/chaos/speed-cam.webp' + q, (tx) => {
      tx.encoding = T.sRGBEncoding; tx.needsUpdate = true;
    });
    const bbTex1 = loader.load('art/kart/chaos/char-billboards-1.webp' + q, (tx) => {
      tx.encoding = T.sRGBEncoding; tx.anisotropy = 4; tx.needsUpdate = true;
    });
    const bbTex2 = loader.load('art/kart/chaos/char-billboards-2.webp' + q, (tx) => {
      tx.encoding = T.sRGBEncoding; tx.anisotropy = 4; tx.needsUpdate = true;
    });
    const bldTex = loader.load('art/kart/chaos/scenery-buildings.webp' + q, (tx) => {
      tx.encoding = T.sRGBEncoding; tx.anisotropy = 4; tx.needsUpdate = true;
    });
    const signTex  = buildSignAtlasTexture(T);

    const world = buildWorldStructures(T, artVersion, roadFxTex, speedCamTex, bbTex1, bbTex2, bldTex);
    const { list: actors, fixed: propsFixed } = buildActors(world.plaza.worldStandSeats);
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

    const houses = streetMesh(T, streetTex, scenData);
    world.group.add(houses);
    const crowdIM = mkIM(MAX_CROWD, crowdTex);
    const propIM  = mkIM(MAX_PROPS, propTex, { depthWrite: false });
    const scenIM  = mkIM(MAX_SCEN, scenTex);
    const signIM  = mkIM(MAX_SIGNS, signTex, { fog: true });

    const grp = new T.Group();
    grp.name = 'KartAliveGroup';
    grp.add(world.group, scenIM.mesh, signIM.mesh, crowdIM.mesh, propIM.mesh);
    scene.add(grp);

    state = {
      T, scene, grp, world, scenData, houses, streetTex,
      crowdM: crowdIM.mesh, propM: propIM.mesh, scenM: scenIM.mesh, signM: signIM.mesh,
      cGeo: crowdIM.geo, pGeo: propIM.geo, scGeo: scenIM.geo, sgGeo: signIM.geo,
      crowdMat: crowdIM.mat, propMat: propIM.mat, scenMat: scenIM.mat, signMat: signIM.mat,
      crowdTex, propTex, scenTex, signTex, roadFxTex, speedCamTex, bbTex1, bbTex2, bldTex,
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
      if (Q.ambientRain) Q.ambientRain(false);
      stopAudio();
      return;
    }
    const T = window.THREE;
    const K3 = Q._kart?.();
    if (!K3?.s) return;
    const S_ = init(T, K3.s, artVersion);
    const inOffice = me && Q.kartZone?.(me.prog) === 'office';
    const outdoors = !inOffice && Q.kartZone(me?.prog || 0) === 'street';
    S_.houses.visible = outdoors && !!S_.streetTex.image;
    S_.grp.visible = true;
    S_.world.group.visible = !inOffice;
    if (inOffice && isPrimary && Q.ambientRain) Q.ambientRain(false);
    S_.world.chaosG.visible = !!st.cx && !inOffice;
    if (S_.world.shortcutVis?.group) {
      S_.world.shortcutVis.group.visible = !!st.cx && !inOffice;
      if (S_.world.shortcutVis.group.visible) {
        for (const ar of S_.world.shortcutVis.arrows) {
          ar.mat.opacity = 0.56 + 0.38 * Math.max(0, S(t * 7.5 - ar.phase));
        }
      }
    }
    if (S_.world.billboards?.group) S_.world.billboards.group.visible = !inOffice;
    if (S_.world.richBlds?.group) S_.world.richBlds.group.visible = !inOffice;

    // 連動 F1 起跑五燈倒數
    if (S_.world.plaza?.startLights) {
      const intro = st.intro || 0;
      S_.world.plaza.startLights.forEach((lm, i) => {
        if (intro <= 0) lm.color.setHex(st.t < 2.2 ? 0x00e676 : 0x1a2620);
        else {
          const lit = Math.min(5, Math.max(0, Math.ceil((3.6 - intro) / 0.65)));
          lm.color.setHex(i < lit ? 0xff1744 : 0x2e1518);
        }
      });
    }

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
      if (Math.hypot(x - camX, z - camZ) > 78) return;
      pn = pushInst(S_.propM, pAttr, pn, MAX_PROPS, PROPS_COLS, PROPS_ROWS, key, x, y, z, w, h, bYaw, flip, rotZ);
    };
    const pushScen = (key, x, y, z, w, h, flip = false, rotZ = 0, yaw = bYaw, maxD = 140) => {
      if (Math.hypot(x - camX, z - camZ) > maxD) return;
      scn = pushInst(S_.scenM, scAttr, scn, MAX_SCEN, SCEN_COLS, SCEN_ROWS, key, x, y, z, w, h, yaw, flip, rotZ);
    };

    if (!inOffice) {
      // 1. 空中立體飄雲
      for (const cl of S_.scenData.clouds) {
        const a = cl.a + t * cl.spd;
        const x = -10 + Math.cos(a) * cl.rad, z = 10 + Math.sin(a) * cl.rad;
        scn = pushInst(S_.scenM, scAttr, scn, MAX_SCEN, SCEN_COLS, SCEN_ROWS, SC.cloud, x, cl.y, z, cl.size, cl.size * 0.62, bYaw, false, 0);
      }
      // 台灣四段微氣候視覺、霧光平滑插值、單一輕量雪／雨粒子池、落雷預警與閃電柱
      const wv = S_.world.weatherVis;
      if (wv) {
        const wKeyNow = st.cx && Q.kartWeather ? Q.kartWeather(me?.prog || 0) : 'sunny';
        const pal = WEATHER_PAL[wKeyNow] || WEATHER_PAL.sunny;
        const K3s = Q._kart?.();
        if (wv.lastKey !== wKeyNow) {
          wv.lastKey = wKeyNow;
          paintSky(wv, wKeyNow);
          if (K3s?.s) K3s.s.background = wv.skyTex;
        }
        const lk = Math.min(1, Math.max(0, dt) * 2.2);
        for (let i = 0; i < 3; i++) wv.fogRgb[i] += (pal.fog[i] - wv.fogRgb[i]) * lk;
        wv.fogNear += (pal.near - wv.fogNear) * lk;
        wv.fogFar += (pal.far - wv.fogFar) * lk;
        if (wv.flashT > 0) wv.flashT = Math.max(0, wv.flashT - dt);
        if (K3s?.s?.fog) {
          const fl = wv.flashT > 0 ? 110 * (wv.flashT / 0.22) : 0;
          K3s.s.fog.color.setRGB(Math.min(1, (wv.fogRgb[0] + fl) / 255), Math.min(1, (wv.fogRgb[1] + fl) / 255), Math.min(1, (wv.fogRgb[2] + fl) / 255));
          K3s.s.fog.near = wv.fogNear;
          K3s.s.fog.far = wv.fogFar;
        }
        if (K3s?.hemi && K3s?.sun && wKeyNow !== 'tunnel') {
          K3s.hemi.intensity = pal.hemi + (wv.flashT > 0 ? 1.4 : 0);
          K3s.sun.intensity = pal.sun + (wv.flashT > 0 ? 1.8 : 0);
        }
        if (isPrimary && Q.ambientRain) Q.ambientRain(!!st.cx && wKeyNow === 'storm' && !st.over);
        // 粒子系統：寒流白雪／雷雨斜雨絲（地下道／晴空／陰天立即隱藏）
        const showWx = !!st.cx && (wKeyNow === 'snow' || wKeyNow === 'storm');
        wv.points.visible = showWx;
        if (showWx) {
          wv.points.position.set(camX, Math.max(0, (me?.y || 0) - 2), camZ);
          const isSnow = wKeyNow === 'snow';
          wv.pMat.color.setHex(isSnow ? 0xffffff : 0xb3e5fc);
          wv.pMat.size = isSnow ? 0.72 : 0.42;
          wv.pMat.opacity = isSnow ? 0.88 : 0.65;
          const arr = wv.pGeo.attributes.position.array;
          const fall = isSnow ? 4.2 : 34.0;
          const driftX = isSnow ? S(t * 1.4) * 2.2 : -8.5;
          for (let i = 0; i < WX_COUNT; i++) {
            const j = i * 3;
            arr[j] += driftX * dt;
            arr[j + 1] -= fall * dt;
            if (arr[j + 1] < -2) { arr[j + 1] += 24; arr[j] = ((i * 73 + Math.round(t * 19)) % 44) - 22; }
            if (arr[j] < -22) arr[j] += 44; else if (arr[j] > 22) arr[j] -= 44;
          }
          wv.pGeo.attributes.position.needsUpdate = true;
        }
        // 落雷預警圈與 3D 閃電柱
        const bolts = st.cx?.bolts || [];
        wv.boltPool.forEach((bp, i) => {
          const b = bolts[i];
          if (!b) { bp.bg.visible = false; return; }
          bp.bg.visible = true;
          bp.bg.position.set(b.x, b.y, b.z);
          if (!b.struck) {
            const pulse = 0.72 + 0.28 * S(t * 18);
            bp.ring.visible = true;
            bp.ring.scale.setScalar(0.85 + 0.2 * S(t * 14));
            bp.ringM.opacity = pulse * 0.9;
            bp.strikeGroup.visible = false;
          } else {
            bp.ring.visible = false;
            bp.strikeGroup.visible = (st.t - b.t0) < 0.35;
            if ((st.t - b.t0) < 0.08 && wv.flashT <= 0) wv.flashT = 0.22;
          }
        });
      }

      // 2.2x 巨型星鴻旗艦飛船：低空 30~35m 黃金視野 8 字航線巡航＋探照燈擺動＋實況天氣看板
      const leader = st.fighters.find((f) => !f.gone && f.rank === 1) || st.fighters[0];
      const wKey = Q.kartWeather ? Q.kartWeather(me?.prog || 0) : 'sunny';
      updateBlimpBanner(S_, leader ? leader.c : 0, wKey);
      const airObj = S_.world.airship;
      const air = airObj.group;
      const ba = t * 0.14;
      const bx = -12 + Math.sin(ba) * 118, bz = 14 + Math.sin(ba * 2) * 78;
      const bx2 = -12 + Math.sin(ba + 0.06) * 118, bz2 = 14 + Math.sin((ba + 0.06) * 2) * 78;
      air.position.set(bx, 33 + S(t * 0.9) * 2.6, bz);
      air.rotation.y = Math.atan2(bx2 - bx, bz2 - bz);
      if (airObj.beacon) airObj.beacon.visible = S(t * 8) > 0;

      // 2. 民生地下道上方「台鐵火車跨線橋」動態列車
      const up = S_.world.upPt, bh = up.h + PI / 2;
      const trainOffset = ((t * 10) % 76) - 28;
      const tx0 = up.x + Math.sin(bh) * trainOffset, tz0 = up.z + Math.cos(bh) * trainOffset;
      if (Math.hypot(tx0 - camX, tz0 - camZ) < 175) {
        const ty = S_.world.bridgeY + 0.35;
        if (Math.abs(trainOffset) < 28) pushScen(SC.steam, tx0, ty, tz0, 7.2, 4.8, true, 0, bYaw, 185);
        for (let c = 1; c <= 3; c++) {
          const offC = trainOffset - c * 7.2;
          const cx = up.x + Math.sin(bh) * offC, cz = up.z + Math.cos(bh) * offC;
          if (Math.abs(offC) < 28) pushScen(SC.tra, cx, ty, cz, 7.4, 4.3, false, 0, bYaw, 185);
        }
      }

      // 3. 八卦山大佛開光金光束與光輪（僅於金光加持階段聚焦跳台頂，不污染側邊天空）
      const bPhase = st.cx && Q.chaos?.buddhaPhase ? Q.chaos.buddhaPhase(st.t) : 0;
      const bp = S_.world.buddhaPos;
      if (bPhase === 2) {
        S_.world.beamMat.opacity = 0.11 + 0.02 * S(t * 5);
        S_.world.beamMesh.visible = true;
        scn = pushInst(S_.scenM, scAttr, scn, MAX_SCEN, SCEN_COLS, SCEN_ROWS, SC.halo, bp.x, bp.y + 2.5, bp.z, 15, 15, bYaw, false, t * 0.9);
      } else {
        S_.world.beamMesh.visible = false;
        if (bPhase === 1) scn = pushInst(S_.scenM, scAttr, scn, MAX_SCEN, SCEN_COLS, SCEN_ROWS, SC.halo, bp.x, bp.y + 2.5, bp.z, 11, 11, bYaw, false, t * 0.6);
      }

      // 4. 騎樓拱柱＋留白行道樹
      if (st.cx) {
        for (const ap of S_.world.arcadePillars) pushScen(SC.arcade, ap.x, ap.y, ap.z, 3.2, 4.4, ap.side < 0);
      }
      for (const tr of S_.scenData.trees) {
        pushScen(tr.key, tr.x, tr.y - tr.h * 0.062, tr.z, tr.w, tr.h, tr.flip);
      }

      // 5. 8 大夥伴潮店霓虹燈箱＋省道導航路牌（技能觸發時亮出街機高光星芒）
      const activeOwners = new Set();
      for (const f of st.fighters) {
        if (f.gone) continue;
        if (f.ksa > 0 && Q.CHARS[f.c]?.id) activeOwners.add(Q.CHARS[f.c].id);
        if (f.car === 'boar' && f.bolt > 0) activeOwners.add('boar');
      }
      for (const sg of S_.scenData.signs) {
        const d = Math.hypot(sg.x - camX, sg.z - camZ);
        if (d > 145) continue;
        const cheering = sg.owner && activeOwners.has(sg.owner);
        if (sg.owner && !S_.houses.visible) continue;
        const boost = cheering ? 1.05 + 0.03 * S(t * 12) : 1;
        const col = sg.idx % SIGN_COLS, row = Math.floor(sg.idx / SIGN_COLS);
        const faceYaw = sg.yaw ?? bYaw;
        sgn = pushInst(S_.signM, sgAttr, sgn, MAX_SIGNS, SIGN_COLS, SIGN_ROWS, [col, row], sg.x, sg.y, sg.z, sg.w * boost, sg.h * boost, faceYaw, false, 0);
        if (cheering) pushProp(PR.fxBoost, sg.x, sg.y, sg.z, 3.4, 3.4, false, t * 2);
      }

      // 6. 氣流捲起木棉花瓣雨 ＆ 可撞飛街頭小物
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

    // 7. 寫實比例潮系觀眾（含起跑主看台觀眾，所有模式皆顯示！）＋街機高光 VFX
    const leadDone = st.fighters.some((f) => f.place === 1 && f.fin > 0);
    for (const a of S_.actors) {
      const indoor = a.tag === 'office' || a.tag === 'officeLast';
      if (indoor !== !!inOffice) continue;
      if (!st.cx && !indoor && a.tag !== 'grandstand') continue;
      const dist = Math.hypot(a.x - camX, a.z - camZ);
      if (dist > 82) continue;
      let hop = Math.abs(S(t * 3.8 + a.phase)) * 0.08;
      let sway = S(t * 4.2 + a.phase) * 0.05;
      if (dist < 42) {
        hop = Math.abs(S(t * 6.5 + a.phase)) * 0.16;
        sway = S(t * 6.5 + a.phase) * 0.09;
      }
      if (a.tag === 'office' && leadDone) {
        hop = Math.abs(S(t * 8 + a.phase)) * 0.24;
        pushProp(PR.fxConfetti, a.x, a.y + 2.2, a.z, 2.5, 2.5, false, t * 0.6);
      }
      const hh = a.h * a.scaleJ;
      cn = pushInst(S_.crowdM, cAttr, cn, MAX_CROWD, CROWD_COLS, CROWD_ROWS, [a.role % CROWD_COLS, Math.floor(a.role / CROWD_COLS) % CROWD_ROWS], a.x, a.y + hop, a.z, hh, hh, bYaw, a.flip, sway);
    }

    // 8. 混亂版事件道具與透明高光 VFX（無白底 Emoji 泡泡）
    if (st.cx) {
      for (const c of S_.world.conePts) pushProp(PR.cone, c.x, c.y, c.z, 1.0, 1.0);
      for (const f of S_.propsFixed) pushProp(f.key, f.x, f.y, f.z, f.size, f.size);
      for (const e of st.cx.ev || []) {
        if (e.k === 'campaign') {
          pushProp(PR.campaign, e.x, e.y, e.z, 5.0, 4.4, e.side < 0);
          if (st.t >= e.t0 && S(t * 14) > 0) pushProp(PR.fxConfetti, e.x, e.y + 2.9, e.z, 2.2, 2.2);
        } else if (e.k === 'delivery') {
          pushProp(PR.scooter, e.x, e.y + (e.down ? 0.1 : Math.abs(S(t * 14)) * 0.1), e.z, 2.7, 2.7, e.side > 0, e.down ? 1.2 : 0);
        } else if (e.k === 'firecracker') {
          pushProp(st.t >= e.t0 ? PR.boom : PR.cracker, e.x, e.y, e.z, st.t >= e.t0 ? 4.4 : 2.6, st.t >= e.t0 ? 4.4 : 2.6, false, st.t >= e.t0 ? S(t * 20) * 0.2 : 0);
        } else if (e.k === 'garbage') {
          pushProp(PR.garbage, e.x, e.y, e.z, 5.4, 4.6, e.side < 0);
        }
      }
      for (const b of st.cx.bags || []) pushProp(PR.bag, b.x, b.y, b.z, 1.65, 1.65);
      const marks = S_.world.weatherVis;
      if (marks?.draft) {
        const cam = (st.cx.ev || []).find((e) => e.k === 'campaign');
        marks.draft.visible = !!cam;
        if (cam) {
          const a = Q.trackPt(cam.s - 10, cam.lat), b = Q.trackPt(cam.s - 1.5, cam.lat);
          marks.draft.position.set((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.12, (a.z + b.z) / 2);
          marks.draft.rotation.set(Math.atan2(b.y - a.y, 8.5), Math.atan2(b.x - a.x, b.z - a.z) + PI, 0);
        }
        const fc = (st.cx.ev || []).find((e) => e.k === 'firecracker');
        marks.danger.visible = !!fc;
        if (fc) { marks.danger.position.set(fc.x, fc.y + 0.13, fc.z); marks.danger.scale.setScalar(st.t < fc.t0 ? 1 + 0.06 * S(t * 12) : 1); }
      }
      // 固定式測速照相 3D 物件池（限速 80 km/h，黃黑桿＋閃光燈＋路面測速線）
      const wvCam = S_.world.weatherVis;
      if (wvCam?.camPool) {
        const cams = (st.cx.ev || []).filter((e) => e.k === 'camera');
        wvCam.camPool.forEach((cm, i) => {
          const e = cams[i];
          if (!e) { cm.cg.visible = false; return; }
          const pt = Q.trackPt(e.s, 0);
          cm.cg.visible = true;
          cm.cg.position.set(pt.x, pt.y, pt.z);
          cm.cg.rotation.y = pt.h;
          const sg = e.side >= 0 ? 1 : -1;
          cm.pole.position.set(sg * (Q.TRACK.w / 2 + 1.4), 2.8, 0);
          cm.pole.rotation.y = 0;
          cm.strobe.position.set(sg * (Q.TRACK.w / 2 + 1.25), 5.05, 0.25);
          cm.strobe.visible = st.t >= e.t0 && S(t * 16) > 0.55;
        });
      }
      // 警察紅藍爆閃光錐＋橫跨車道紅色雷射測速線
      const wv2 = S_.world.weatherVis;
      if (wv2?.copPool) {
        const cops = (st.cx.ev || []).filter((e) => e.k === 'police');
        wv2.copPool.forEach((cp, i) => {
          const e = cops[i];
          if (!e) { cp.cg.visible = false; return; }
          const pt = Q.trackPt(e.s, 0);
          cp.cg.visible = true;
          cp.cg.position.set(pt.x, pt.y, pt.z);
          cp.cg.rotation.y = pt.h;
          const flash = S(t * 20) > 0;
          cp.redCone.visible = flash;
          cp.bluCone.visible = !flash;
          cp.laser.position.y = 0.14 + 0.03 * S(t * 14);
        });
      }
      // 三寶預警期路面琥珀色方向燈警示帶
      if (wv2?.sbPool) {
        const sbs = (st.cx.ev || []).filter((e) => e.k === 'sanbao' && st.t < e.t0);
        wv2.sbPool.forEach((sm, i) => {
          const e = sbs[i];
          if (!e || S(t * 18) < -0.25) { sm.visible = false; return; }
          const pt = Q.trackPt(e.s, 0);
          sm.visible = true;
          sm.position.set(pt.x, pt.y + 0.13, pt.z);
          sm.rotation.y = pt.h;
        });
      }
      // 最響鄰近對手車旁跳動霓虹音浪光環（讓「聽見誰的車刷過去」視覺化）
      if (loudestSlot >= 0) {
        const rf = st.fighters.find((f) => f.slot === loudestSlot && !f.gone);
        if (rf) pushProp(PR.fxBass, rf.x, rf.y + 2.55 + Math.abs(S(t * 14)) * 0.25, rf.z, 2.2, 2.2, false, S(t * 9) * 0.2);
      }
    }

    S_.crowdM.count = cn; S_.crowdM.instanceMatrix.needsUpdate = true; cAttr.needsUpdate = true;
    S_.propM.count  = pn; S_.propM.instanceMatrix.needsUpdate  = true; pAttr.needsUpdate = true;
    S_.scenM.count  = scn; S_.scenM.instanceMatrix.needsUpdate = true; scAttr.needsUpdate = true;
    S_.signM.count  = sgn; S_.signM.instanceMatrix.needsUpdate = true; sgAttr.needsUpdate = true;

    if (isPrimary) updateAudio(st, cam, me, dt);
  }

  const JUICE_FX = {
    kcam: [null, '超速 80 拍照定格！📸', 0, 0, 0, 0, 0.36],
    kcam_ok: [['#69f0ae', '#40c4ff', '#fff'], '守法通過測速！', 0, 10, 5, 0, 0],
    kshortcut: [['#ffd54f', '#00e5ff', '#fff'], '抄捷徑！省 116m！⚡', 1, 18, 7, 0.85, 0],
    kcop: [null, '超速攔停！🚨', 0, 0, 0, 0, 0.42],
    kcop_ok: [['#69f0ae', '#40c4ff', '#fff'], '良民模範加速！👮', 1, 14, 6, 0.7, 0],
    kclose: [['#ffca28', '#ff6e40', '#fff'], '極限閃三寶！', 0, 16, 7, 0.75, 0],
    kice: [['#e0f7fa', '#80deea', '#fff'], '黑冰微滑！❄', 0, 12, 5, 0, 0.22],
    ksplash: [['#4fc3f7', '#b3e5fc', '#fff'], '水漂打滑！💦', 0, 16, 6, 0, 0.2],
    kzap: [['#fff59d', '#40c4ff', '#fff'], '被雷劈到！⚡', 1, 22, 9, 0, 0.55],
    kvolt: [['#80d8ff', '#fff59d', '#fff'], '靜電超載！⚡', 1, 18, 8, 0.85, 0],
    kslipstream: [['#e3f2fd', '#ffffff', '#80d8ff'], '破風尾流超車！💨', 1, 14, 6, 0.7, 0],
  };

  function onEvent(e, mine, ctx) {
    const jf = ctx && JUICE_FX[e.k];
    if (jf) {
      const [cols, txt, ring, cnt, spd, kick, sh] = jf;
      if (ring) ctx.kRing(e.x, e.y, e.z);
      if (cols && cnt) ctx.kBurst(e.x, e.y + 0.8, e.z, cnt, cols, spd);
      if (mine) {
        if (kick) ctx.kick(kick);
        if (sh) ctx.shake(sh);
        if (txt) ctx.pop(txt);
      }
    }
    if (!mine) return;
    if (e.k === 'kcam') showHeadline('📸 測速照相咔嚓！超速 80 定格拍照！');
    else if (e.k === 'kshortcut') showHeadline('⚡ 切進秘道捷徑！直殺終點大直道！');
    else if (e.k === 'kvote') showHeadline('📣 吸到宣傳車尾流！凍蒜加速！');
    else if (e.k === 'kbao') showHeadline('🥟 外送員塞熱肉圓！體力全滿！');
    else if (e.k === 'kcrack') showHeadline('🧨 犁炮無敵加速！衝散路障！');
    else if (e.k === 'ktrash') showHeadline('🚛 超過垃圾車！順風加速！');
    else if (e.k === 'kbag') showHeadline('🗑️ 撞到垃圾！減速！');
    else if (e.k === 'kbuddha') showHeadline('✨ 八卦山大佛開光金光加持！');
    else if (e.k === 'kcop_ok') showHeadline('👮 守法通過臨檢！良民模範加速！');
    else if (e.k === 'kice') showHeadline('❄ 壓到黑冰微側滑！甩尾可順過！');
    else if (e.k === 'ksplash') showHeadline('💦 積水水漂減速！閃避水窪更順！');
    else if (e.k === 'kzap') showHeadline('⚡ 被落雷劈到！短暫麻痺！');
    else if (e.k === 'kvolt') showHeadline('⚡ 閃電擦邊感應！靜電充氮加速！');
    else if (e.k === 'kslipstream') showHeadline('💨 緊貼前車破風！尾流超車加速！');
  }

  function dispose() {
    stopAudio(true);
    if (Q.ambientRain) Q.ambientRain(false);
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
      for (const mesh of [state.scenM, state.signM, state.crowdM, state.propM]) mesh.dispose?.();
      state.cGeo.dispose(); state.pGeo.dispose(); state.scGeo.dispose(); state.sgGeo.dispose();
      state.crowdMat.dispose(); state.propMat.dispose(); state.scenMat.dispose(); state.signMat.dispose();
      state.crowdTex.dispose(); state.propTex.dispose(); state.scenTex.dispose(); state.signTex.dispose();
      state.streetTex.dispose();
      state.roadFxTex?.dispose();
      state.speedCamTex?.dispose();
      state.bbTex1?.dispose();
      state.bbTex2?.dispose();
      state.bldTex?.dispose();
      for (const tx of state.world.shortcutVis?.bannerTexes || []) tx.dispose();
      for (const cm of state.world.weatherVis?.camPool || []) cm.lineTex?.dispose();
      state.world.weatherVis?.skyTex?.dispose();
      state.world.weatherVis?.warnTex?.dispose();
      state.world.weatherVis?.pTex?.dispose();
    } catch {}
    state.disposed = true;
    state = null;
  }

  Q.kartAlive = {
    THEMES, MAX_VOICES, JEREMY_SHOPS, SHOP_DEFS, streetLots, buildSceneryPlacements, bgmStage,
    setAudio: (on) => { audioEnabled = !!on; if (!on) stopAudio(); },
    init, update, onEvent, stopAudio, dispose,
    _state: () => state,
    _voices: () => voices.size,
  };
})(window.Q);
