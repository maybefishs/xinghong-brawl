// io.js — 鍵盤、觸控、音效
window.Q = window.Q || {};
(function (Q) {
  const K = { L: 1, R: 2, U: 4, D: 8, A: 16, S: 32, B: 64, Q: 128, E: 256, J: 512, V: 1024 };   // 與 game.js 相同；U／D = 往裡／往外走、J = 跳、V = 滑鏟閃避
  // P1 與 P2 各自一組按鍵，互不共用 → 不會互相卡鍵（實體鍵盤本身的同按上限除外）
  const MAP = {
    KeyA: [0, K.L], KeyD: [0, K.R], KeyW: [0, K.U], KeyS: [0, K.D], KeyF: [0, K.A], KeyR: [0, K.Q], KeyT: [0, K.E], KeyG: [0, K.S], KeyH: [0, K.B], Space: [0, K.J], ShiftLeft: [0, K.V],
    ArrowLeft: [1, K.L], ArrowRight: [1, K.R], ArrowUp: [1, K.U], ArrowDown: [1, K.D], KeyK: [1, K.A], KeyO: [1, K.Q], KeyP: [1, K.E], KeyL: [1, K.S], Semicolon: [1, K.B], KeyJ: [1, K.J], KeyI: [1, K.V],
  };
  const kb = [0, 0];
  addEventListener('keydown', (e) => {
    const m = MAP[e.code]; if (!m || e.target.tagName === 'INPUT') return;
    kb[m[0]] |= m[1]; e.preventDefault();
  });
  addEventListener('keyup', (e) => { const m = MAP[e.code]; if (m) kb[m[0]] &= ~m[1]; });
  addEventListener('blur', () => { kb[0] = kb[1] = 0; });

  // 觸控：左側虛擬搖桿 + 右側四顆按鈕（pointer events 支援多點觸控）
  let stick = 0, touchRoot = null; const btn = {};
  Q.resetTouch = () => {
    stick = 0; for (const k in btn) btn[k] = 0;
    if (touchRoot) { touchRoot.querySelectorAll('.on').forEach((el) => el.classList.remove('on')); touchRoot.querySelector('.knob').style.transform = ''; }
  };
  const capture = (el, id) => { try { el.setPointerCapture(id); } catch (e) { /* 手指已離開 */ } };
  Q.initTouch = (root) => {
    touchRoot = root;
    const zone = root.querySelector('.stick'), knob = zone.querySelector('.knob');
    let id = null, ox = 0, oy = 0;
    const move = (e) => {
      const dx = e.clientX - ox, dy = e.clientY - oy, r = Math.min(48, Math.hypot(dx, dy)), a = Math.atan2(dy, dx);
      knob.style.transform = `translate(${Math.cos(a) * r}px,${Math.sin(a) * r}px)`;
      stick = (dx < -24 ? K.L : 0) | (dx > 24 ? K.R : 0) | (dy > 24 ? K.D : 0) | (dy < -24 ? K.U : 0);   // 上下 = 往裡／往外走
    };
    zone.addEventListener('pointerdown', (e) => {
      id = e.pointerId; capture(zone, id);
      const b = zone.getBoundingClientRect(); ox = b.left + b.width / 2; oy = b.top + b.height / 2; move(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const up = (e) => { if (e.pointerId !== id) return; id = null; stick = 0; knob.style.transform = ''; };
    zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up); zone.addEventListener('lostpointercapture', up);
    root.querySelectorAll('[data-k]').forEach((el) => {
      const bit = K[el.dataset.k];
      el.addEventListener('pointerdown', (e) => { btn[bit] = 1; el.classList.add('on'); capture(el, e.pointerId); });
      const off = () => { btn[bit] = 0; el.classList.remove('on'); };
      el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', off);
    });
  };
  const touchBits = () => stick | Object.keys(btn).reduce((s, k) => s | (btn[k] ? +k : 0), 0);

  Q.inputP1 = () => kb[0] | touchBits();
  Q.inputP2 = () => kb[1];
  Q.inputAny = () => kb[0] | kb[1] | touchBits(); // 線上模式：哪組鍵都能操作自己
  Q.isTouch = matchMedia('(pointer: coarse)').matches;

  // ===== 音效：Web Audio 即時合成（不用音檔）=====
  // 音效與配樂各走一條音量線，最後經過壓縮器：四人同時出招也不會爆音
  let ac = null, comp = null, sfxBus = null, musBus = null, noise = null;
  // 音量 0～100（存在本機）：音樂、音效各一條；舊版把音樂關掉的人，音樂音量從 0 開始
  const pct = (k, d) => { const v = +Q.store.get(k); return Q.store.get(k) !== null && v >= 0 && v <= 100 ? v : d; };
  const vol = { music: pct('vol.music', Q.store.get('musicOn') === '0' ? 0 : 100), sfx: pct('vol.sfx', 100) };
  Q.unlockAudio = () => { try { ac = ac || new AudioContext(); ac.resume(); ensure(); startMusic(); } catch (e) { /* 無音效也能玩 */ } };
  function ensure() {
    if (comp) return;
    comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; comp.connect(ac.destination);
    sfxBus = ac.createGain(); sfxBus.gain.value = 0.9 * vol.sfx / 100; sfxBus.connect(comp);
    musBus = ac.createGain(); musBus.gain.value = vol.music / 100; musBus.connect(comp);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  // 音：f0→f1 滑音；at = 延後幾秒；vib = 顫音深度（Hz）
  const tone = (f0, f1, dur, type = 'square', vol = 0.15, at = 0, vib = 0) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    if (vib) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 9; lg.gain.value = vib; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + dur); }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(sfxBus); o.start(t); o.stop(t + dur + 0.02);
  };
  // 噪音：濾波頻率 f0→f1（撞擊、揮風、紙張、水聲、爆炸都用它）
  const hiss = (dur, vol, f0, f1 = f0, type = 'bandpass', at = 0, q = 1) => {
    const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime + at;
    n.buffer = noise; n.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(f).connect(g).connect(sfxBus); n.start(t, Math.random() * 0.5); n.stop(t + dur);
  };
  const chime = (notes, gap, type = 'triangle', vol = 0.1, len = 0.25) => notes.forEach((m, i) => tone(440 * 2 ** ((m - 69) / 12), 440 * 2 ** ((m - 69) / 12), len, type, vol, i * gap));
  const boom = (vol = 0.5, len = 0.6) => { tone(110, 30, len * 0.7, 'sine', vol); hiss(len, vol * 0.8, 1200, 80, 'lowpass'); };
  // 必殺技：共同的蓄力聲＋各角色自己的招牌聲
  const SP_SFX = {
    wrap: () => { for (let i = 0; i < 6; i++) hiss(0.07, 0.25, 5000 + i * 600, 7000, 'highpass', 0.15 + i * 0.05); },             // 保鮮膜唰唰拉開
    iching: () => chime([72, 76, 79, 84, 88, 91], 0.07, 'sine', 0.1, 0.5),                                                         // 神祕鈴音
    ballet: () => chime([84, 88, 91, 96, 91, 88, 84, 88, 91, 96], 0.09, 'sine', 0.07, 0.35),                                     // 音樂盒轉圈
    reject: () => { hiss(0.25, 0.3, 3000, 1500, 'bandpass', 0, 0.7); tone(180, 60, 0.25, 'square', 0.25, 0.3); },                  // 翻公文＋印章落下
    booze: () => { for (let i = 0; i < 4; i++) tone(260 - i * 30, 140 - i * 15, 0.12, 'sine', 0.3, i * 0.13); },                   // 咕嚕咕嚕
    pei: () => { tone(520, 700, 0.6, 'sawtooth', 0.12, 0.05, 30); hiss(0.6, 0.12, 1400, 1800, 'bandpass', 0.05, 4); },                // 大聲公「欸～～」
    incense: () => { [1, 2.4, 3.9].forEach((k, i) => tone(98 * k, 98 * k * 0.98, 1.6, 'sine', 0.22 / (i + 1), 0.2)); },          // 廟裡的鑼
  };
  const SFX = {
    hit: (e) => { const big = (e && e.n) > 900; hiss(big ? 0.22 : 0.12, big ? 0.7 : 0.45, 2500, 300, 'lowpass'); tone(big ? 150 : 200, 50, big ? 0.22 : 0.14, 'sine', big ? 0.6 : 0.4); if (big) tone(90, 40, 0.3, 'square', 0.12); },
    block: () => { tone(1400, 1300, 0.12, 'triangle', 0.14); tone(2100, 2000, 0.1, 'sine', 0.08); hiss(0.05, 0.2, 6000, 6000, 'highpass'); },
    swing: () => hiss(0.13, 0.22, 700, 3200, 'bandpass', 0, 1.5),
    jump: () => tone(280, 640, 0.14, 'triangle', 0.1),
    slide: () => hiss(0.22, 0.25, 400, 1600, 'bandpass', 0, 1.2),                                                                  // 滑鏟擦地
    dodge: () => tone(1600, 2400, 0.1, 'sine', 0.1),                                                                                // 閃過
    spcine: () => { boom(0.6, 1.1); tone(220, 55, 0.9, 'sawtooth', 0.14); tone(880, 1760, 0.4, 'triangle', 0.08, 0.05); hiss(1.2, 0.35, 6000, 300, 'lowpass', 0.1); boom(0.5, 0.8); },   // 必殺命中動畫
    spmiss: () => { tone(500, 200, 0.25, 'triangle', 0.12); },
    cbend: (e) => { const n = Math.min(12, (e && e.n && e.n.n) || 2); for (let i = 0; i < Math.min(4, 1 + (n >> 2)); i++) tone(660 + i * 220, 880 + i * 220, 0.12, 'square', 0.06, i * 0.07); },   // 連擊結束：段數越多音階越長
    sphit: () => { boom(0.35, 0.8); hiss(0.25, 0.7, 3000, 200, 'lowpass'); tone(180, 45, 0.3, 'square', 0.18); },   // 必殺命中
    down: () => { tone(90, 40, 0.18, 'sine', 0.45); hiss(0.14, 0.3, 900, 200, 'lowpass'); },                        // 倒地
    land: () => { tone(130, 50, 0.08, 'sine', 0.25); hiss(0.06, 0.08, 800, 300, 'lowpass'); },
    sk: () => { hiss(0.25, 0.15, 800, 4000, 'bandpass', 0, 2); chime([79, 84, 88], 0.05, 'triangle', 0.09, 0.2); },
    // 必殺過場：時間停住的「鏘」＋蓄力上揚；過場結束（spgo）才放各角色的招式音效
    sp: () => { boom(0.4, 0.4); tone(1800, 1800, 0.5, 'triangle', 0.08); tone(150, 900, 0.9, 'sawtooth', 0.1, 0.25); hiss(0.9, 0.2, 400, 5000, 'bandpass', 0.25, 1.2); tone(1200, 1200, 0.3, 'square', 0.05, 0.7); },
    spgo: (e) => { boom(0.3, 0.45); (SP_SFX[e && e.n] || (() => {}))(); },
    paper: () => { boom(0.35, 0.35); for (let i = 0; i < 8; i++) hiss(0.06, 0.2, 3000 + Math.random() * 3000, 2000, 'bandpass', 0.05 + i * 0.05, 2); },   // 蓋章＋紙張亂飛
    booze: () => { hiss(0.35, 0.3, 1500, 400, 'bandpass', 0, 3); for (let i = 0; i < 3; i++) tone(500 + i * 120, 900 + i * 120, 0.06, 'sine', 0.15, 0.1 + i * 0.08); },   // 潑灑＋水滴
    pei: () => tone(180, 900, 0.18, 'sine', 0.3),                                                                                  // 小耕「啵」一聲冒出來
    laugh: () => { [620, 580, 540].forEach((f, i) => tone(f, f * 0.85, 0.11, 'square', 0.08, i * 0.14, 20)); },                   // 哈、哈、哈
    ash: () => { hiss(1.2, 0.35, 900, 200, 'lowpass'); hiss(1.0, 0.1, 4000, 2000, 'highpass', 0.1); },                              // 香灰嘩啦啦落下
    num: (e) => tone(300 + (e && e.n || 1) * 90, 300 + (e && e.n || 1) * 90, 0.15, 'square', 0.08 + (e && e.n || 1) * 0.01),       // 數字越大音越高
    blink: () => { tone(2200, 300, 0.18, 'sine', 0.15); chime([96, 100], 0.05, 'sine', 0.06, 0.12); },                             // 瞬移
    sp3: () => { boom(0.3, 0.5); chime([84, 88, 91, 96], 0.06, 'triangle', 0.12, 0.5); },   // 收招亮相
    armor: () => { tone(260, 180, 0.12, 'square', 0.12); hiss(0.1, 0.25, 2500, 800, 'bandpass'); },                 // 霸體硬吃一下
    gbreak: () => { tone(500, 120, 0.35, 'sawtooth', 0.14); hiss(0.25, 0.3, 3000, 600, 'bandpass', 0, 1.5); },                       // 破防
    guard: () => { tone(900, 900, 0.3, 'triangle', 0.14); tone(1350, 1350, 0.3, 'sine', 0.08); },                                  // 護盾擋下
    miss: () => hiss(0.15, 0.15, 3000, 800, 'bandpass', 0, 2),
    whiff: () => { hiss(0.15, 0.12, 2500, 900, 'bandpass', 0, 2); tone(300, 220, 0.2, 'triangle', 0.08, 0.1); },
    slipper: () => { hiss(0.06, 0.8, 1800, 1200, 'bandpass', 0, 0.8); tone(250, 120, 0.06, 'square', 0.2); },                     // 拖鞋「啪」
    tears: () => { hiss(0.5, 0.3, 1200, 600, 'bandpass', 0, 2); for (let i = 0; i < 5; i++) tone(1200 - i * 120, 500, 0.08, 'sine', 0.12, 0.05 + i * 0.07); },
    mark: () => { tone(1500, 1500, 0.04, 'square', 0.06); tone(1500, 1500, 0.04, 'square', 0.06, 0.12); },                         // 滴答
    boom: () => boom(0.55, 0.7),
    zzz: () => tone(90, 70, 0.7, 'sawtooth', 0.06, 0, 6),                                                                          // 打呼
    stampSwing: () => hiss(0.12, 0.2, 600, 2400, 'bandpass', 0, 1.5),
    ko: () => { boom(0.7, 1.0); tone(880, 110, 0.7, 'square', 0.12, 0.05); },
    leave: () => tone(400, 200, 0.3, 'triangle', 0.12),
    ui: () => tone(660, 990, 0.06, 'triangle', 0.08),                                                                               // 按鈕
    start: () => { chime([72, 76, 79], 0.1, 'square', 0.07, 0.15); chime([84], 0, 'square', 0.09, 0.5); hiss(0.6, 0.15, 500, 6000, 'bandpass', 0.3); },   // 開戰
    win: () => chime([72, 76, 79, 84, 79, 84, 88], 0.12, 'square', 0.08, 0.3),                                                    // 勝利小號
  };
  const lastSfx = {};   // 同一種音效 45ms 內只響一次：4 人混戰、多段命中不會疊成一團爆音
  Q.sfx = (k, e) => {
    if (!ac || !comp || !SFX[k]) return;
    const t = ac.currentTime;
    if (k !== 'num' && t - (lastSfx[k] ?? -1) < 0.045) return;
    lastSfx[k] = t; SFX[k](e);
  };

  // ===== 背景配樂：Web Audio 即時合成，不用音檔 =====
  // 同一首曲子（C 大調，16 小節，每格 = 八分音符）兩種編制：
  // menu 104 BPM 只有琶音和輕拍（輕鬆）；battle 144 BPM 加鼓組、八度低音、反拍和弦（刺激）
  const MEL = [
    '76 79 84 79 76 79 77 76', '74 - 71 74 79 - 77 74', '72 76 81 76 72 76 79 76', '77 - 76 - 74 - 72 -',
    '76 79 84 79 76 79 77 76', '74 - 71 74 79 - 81 83', '84 - 83 81 79 - 76 -', '77 76 74 - 79 - - -',
    '81 - 79 77 76 - 77 79', '79 - 77 76 74 - 76 77', '76 - 74 72 71 - 72 74', '76 79 81 - 79 76 72 -',
    '77 81 84 81 77 81 84 86', '86 - 84 83 81 - 79 -', '79 76 84 - 79 76 72 74', '76 - 74 - 72 - - -',
  ].join(' ').split(' ');   // MIDI 音高；'-' = 延長前一個音
  const BARS = 'C G Am F C G Am F F G Em Am F G C C'.split(' ');
  const CHORD = { C: [36, 0], G: [43, 0], Am: [45, 1], F: [41, 0], Em: [40, 1] };   // [低音根音, 是否小三和弦]
  const ARR = { menu: { bpm: 104, vol: 0.16 }, battle: { bpm: 144, vol: 0.2 } };
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);
  let bus = null, want = null, track = null, step = 0, nextT = 0, timer = 0;
  const note = (m, t, dur, type, vol) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = hz(m);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.02);
  };
  const drum = (t, dur, vol, freq, type) => {   // 小鼓、鈸：濾波白噪音
    const sN = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    sN.buffer = noise; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    sN.connect(f).connect(g).connect(bus); sN.start(t); sN.stop(t + dur);
  };
  const kick = (t) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(bus); o.start(t); o.stop(t + 0.2);
  };
  function play8(i, t) {
    const fight = track === 'battle', e = 60 / ARR[track].bpm / 2, bar = i >> 3, s = i & 7;
    const [root, minor] = CHORD[BARS[bar]], tri = [0, minor ? 3 : 4, 7];
    if (MEL[i] !== '-') { let n = 1; while (MEL[i + n] === '-') n++; note(+MEL[i], t, e * n * 0.95, fight ? 'square' : 'triangle', fight ? 0.07 : 0.12); }
    if (fight) {
      note(root + (s & 1 ? 12 : 0), t, e * 0.8, 'triangle', 0.35);                        // 八度跳動的低音
      if (s & 1) tri.forEach((k) => note(root + 24 + k, t, e * 0.5, 'square', 0.025));      // 反拍和弦
      if (s === 0 || s === 3 || s === 4) kick(t);
      if (s === 2 || s === 6 || (s === 7 && bar % 4 === 3)) drum(t, 0.14, 0.35, 1800, 'bandpass');
      drum(t, 0.04, s & 1 ? 0.12 : 0.06, 8000, 'highpass');
    } else {
      if (s === 0 || s === 4) note(root + (s ? 7 : 0), t, e * 3.5, 'triangle', 0.3);
      note(root + 24 + tri[s % 3] + (s >= 6 ? 12 : 0), t, e * 1.5, 'sine', 0.06);            // 琶音
      if (s & 1) drum(t, 0.03, 0.04, 9000, 'highpass');
    }
  }
  function tick() {   // 每 25ms 預排接下來 0.15 秒的音，節拍不受畫面卡頓影響
    if (!track) return;
    if (nextT < ac.currentTime) nextT = ac.currentTime + 0.02;   // 畫面卡住超過 0.15 秒：跳過錯過的音，不要一次全部擠出來
    while (nextT < ac.currentTime + 0.15) { play8(step, nextT); nextT += 60 / ARR[track].bpm / 2; step = (step + 1) % MEL.length; }
  }
  function startMusic() {
    if (!ac || !vol.music || !want || track === want) return;
    ensure();
    if (!bus) { bus = ac.createGain(); bus.connect(musBus); }
    track = want; step = 0; nextT = ac.currentTime + 0.05;
    bus.gain.cancelScheduledValues(ac.currentTime); bus.gain.setValueAtTime(0, ac.currentTime); bus.gain.linearRampToValueAtTime(ARR[track].vol, ac.currentTime + 0.4);
    clearInterval(timer); timer = setInterval(tick, 25);
  }
  function stopMusic() {
    track = null; clearInterval(timer);
    if (bus) { bus.gain.cancelScheduledValues(ac.currentTime); bus.gain.setTargetAtTime(0, ac.currentTime, 0.05); }
  }
  Q.music = {
    play(k) { want = k; startMusic(); },   // 'menu' | 'battle'；瀏覽器要求第一次點擊後才會出聲
    get on() { return vol.music > 0; },
    get track() { return track; },          // 測試用
  };
  // 音量：k = 'music' | 'sfx'，v = 0～100。音樂調到 0 就停掉排程（不白算），調回來接著播
  Q.vol = (k, v) => {
    if (v === undefined) return vol[k];
    vol[k] = Math.max(0, Math.min(100, Math.round(+v) || 0)); Q.store.set('vol.' + k, String(vol[k]));
    if (k === 'sfx' && sfxBus) sfxBus.gain.setTargetAtTime(0.9 * vol.sfx / 100, ac.currentTime, 0.02);
    if (k === 'music') { if (musBus) musBus.gain.setTargetAtTime(vol.music / 100, ac.currentTime, 0.02); if (vol.music) startMusic(); else if (track) stopMusic(); }
    return vol[k];
  };
  // 切到背景就暫停，回來再接著播（背景分頁的計時器會被降速，硬播會斷斷續續）
  document.addEventListener('visibilitychange', () => { if (ac) document.hidden ? ac.suspend() : ac.resume(); });
})(window.Q);
