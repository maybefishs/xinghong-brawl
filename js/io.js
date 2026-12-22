// io.js — 鍵盤、觸控、音效
window.Q = window.Q || {};
(function (Q) {
  const K = { L: 1, R: 2, U: 4, D: 8, A: 16, S: 32, B: 64, Q: 128, E: 256, J: 512, V: 1024 };   // 與 game.js 相同；U／D = 往裡／往外走、J = 跳、V = 滑鏟閃避
  // P1 與 P2 各自一組按鍵，互不共用 → 不會互相卡鍵（實體鍵盤本身的同按上限除外）
  // 12/18：設定頁可改鍵，存本機 xh.keys；所有操控說明都從 Q.keys 讀，不再寫死
  const ACTS = ['U', 'D', 'L', 'R', 'J', 'A', 'Q', 'E', 'S', 'B', 'V'];
  const DEF = [
    { U: 'KeyW', D: 'KeyS', L: 'KeyA', R: 'KeyD', J: 'Space', A: 'KeyF', Q: 'KeyR', E: 'KeyT', S: 'KeyG', B: 'KeyH', V: 'ShiftLeft' },
    { U: 'ArrowUp', D: 'ArrowDown', L: 'ArrowLeft', R: 'ArrowRight', J: 'KeyJ', A: 'KeyK', Q: 'KeyO', E: 'KeyP', S: 'KeyL', B: 'Semicolon', V: 'KeyI' },
  ];
  const BLOCK = new Set(['Escape', 'Tab', 'Enter', 'NumpadEnter', 'MetaLeft', 'MetaRight', 'ContextMenu', 'F5', 'F11', 'F12']);   // Esc 離開對戰、Enter 點按鈕，其他是瀏覽器或系統鍵
  const NAMES = { Space: '空白鍵', ShiftLeft: '左 Shift', ShiftRight: '右 Shift', ControlLeft: '左 Ctrl', ControlRight: '右 Ctrl', AltLeft: '左 Alt', AltRight: '右 Alt',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\',
    BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', Backspace: '⌫', CapsLock: 'Caps', IntlRo: 'ろ', IntlYen: '¥' };
  const valid = (b) => {
    const all = b.flatMap((x) => ACTS.map((a) => x[a]));
    return all.every((c) => typeof c === 'string' && /^[A-Za-z0-9]+$/.test(c) && !BLOCK.has(c)) && new Set(all).size === all.length;
  };
  let bind, MAP;
  const build = () => { MAP = {}; bind.forEach((b, p) => ACTS.forEach((a) => { MAP[b[a]] = [p, K[a]]; })); };
  try { const s = JSON.parse(localStorage.getItem('xh.keys')); bind = DEF.map((d, p) => ({ ...d, ...(s && s[p]) })); } catch (e) { bind = null; }
  if (!bind || !valid(bind)) bind = DEF.map((d) => ({ ...d }));   // 壞掉或重複就回預設，不會讓人卡在按不動
  build();
  const save = () => { build(); resetKeys(); try { localStorage.setItem('xh.keys', JSON.stringify(bind)); } catch (e) { /* 無痕模式：這次有效，不存 */ } };
  Q.keys = {
    ACTS, label: (c) => NAMES[c] || c.replace(/^(Key|Digit)/, '').replace(/^Numpad/, '數字鍵 '),
    get: (p, a) => bind[p][a],
    txt: (p, ...as) => as.map((a) => Q.keys.label(bind[p][a])),
    // 換成已被用掉的鍵：兩個動作對調，永遠不會重複
    set(p, a, code) {
      if (BLOCK.has(code) || !/^[A-Za-z0-9]+$/.test(code)) return false;
      for (const [q, b] of bind.entries()) for (const x of ACTS) if (b[x] === code && !(q === p && x === a)) b[x] = bind[p][a];
      bind[p][a] = code; save(); return true;
    },
    reset() { bind = DEF.map((d) => ({ ...d })); save(); try { localStorage.removeItem('xh.keys'); } catch (e) { /* 同上 */ } },
    isDefault: () => DEF.every((d, p) => ACTS.every((a) => d[a] === bind[p][a])),
  };
  const kb = [0, 0], popKeys = [0, 0];
  addEventListener('keydown', (e) => {
    const m = MAP[e.code]; if (!m || e.target.tagName === 'INPUT') return;
    if (e.code === 'Space' && e.target.closest?.('.pop-controls button')) return;
    if (!e.repeat && m[1] & Q.pop.inputMask && document.body.classList.contains('popOn')) {
      popKeys[m[0]] = Q.pop.latch(popKeys[m[0]], m[1]);
    }
    kb[m[0]] |= m[1]; e.preventDefault();
  });
  addEventListener('keyup', (e) => { const m = MAP[e.code]; if (m) kb[m[0]] &= ~m[1]; });
  const resetKeys = () => { kb[0] = kb[1] = popKeys[0] = popKeys[1] = 0; };
  addEventListener('blur', resetKeys);

  // 觸控：左側方向控制 + 右側多點按鍵（pointer events 支援多點觸控）
  let stick = 0, stickPointer = null, steer = 0, steerPointer = null, touchRoot = null; const btn = new Map();
  let gas = 0, drift = 0, gasPointer = null;   // DRIVE：按住＝油門；滑到外圈左右＝往那邊甩尾
  let popPress = 0, dpad = 0, dpadAssist = 0, dpadPointer = null;
  function clearTouch(keepPopPress = false) {
    const release = (el, id) => { if (id !== null && el.hasPointerCapture(id)) el.releasePointerCapture(id); };
    if (touchRoot) {
      release(touchRoot.querySelector('.stick'), stickPointer);
      release(touchRoot.querySelector('.kartSteer'), steerPointer);
      release(touchRoot.querySelector('.kDrive'), gasPointer);
      touchRoot.querySelector('.kDrive').removeAttribute('data-drift');
      touchRoot.querySelector('.kGas').classList.remove('on');
      release(touchRoot.querySelector('.popDpad'), dpadPointer);
      touchRoot.querySelectorAll('.popDpad .on').forEach((el) => el.classList.remove('on'));
      touchRoot.querySelector('.popKnob').style.transform = '';
      for (const { el, id } of btn.values()) { release(el, id); el.classList.remove('on'); }
      touchRoot.querySelector('.knob').style.transform = '';
      touchRoot.querySelector('.kartKnob').style.transform = '';
      touchRoot.querySelector('.kartSteer').removeAttribute('data-turn');
    }
    stick = steer = dpad = dpadAssist = gas = drift = 0; stickPointer = steerPointer = dpadPointer = gasPointer = null; btn.clear();
    if (!keepPopPress) popPress = 0;
  }
  Q.resetTouch = () => clearTouch();
  Q.resetInput = () => { resetKeys(); Q.resetTouch(); };
  addEventListener('blur', Q.resetTouch);
  addEventListener('pagehide', Q.resetTouch);
  document.addEventListener('fullscreenchange', Q.resetTouch);
  document.addEventListener('visibilitychange', () => { if (document.hidden) Q.resetTouch(); });
  // 手機 WebView 若遺失上一輪觸控的結束事件，新的第一指可以重接操控。
  addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' && e.isPrimary && (stickPointer !== null || steerPointer !== null || dpadPointer !== null || gasPointer !== null || btn.size)) clearTouch(true);
  }, true);
  for (const type of ['touchend', 'touchcancel']) {
    addEventListener(type, (e) => { if (!e.touches.length) clearTouch(type === 'touchend'); }, { capture: true, passive: true });
  }
  const capture = (el, id) => { try { el.setPointerCapture(id); } catch (e) { /* 手指已離開 */ } };
  Q.initTouch = (root) => {
    touchRoot = root;
    root.addEventListener('contextmenu', (event) => event.preventDefault());
    const zone = root.querySelector('.stick'), knob = zone.querySelector('.knob');
    let ox = 0, oy = 0, travel = 0;
    const axis = (distance, negative, positive) => {
      const direction = distance < 0 ? negative : positive;
      const threshold = travel * ((stick & direction) ? .24 : .38);
      return Math.abs(distance) >= threshold ? direction : 0;
    };
    const move = (e) => {
      const dx = e.clientX - ox, dy = e.clientY - oy;
      const distance = Math.hypot(dx, dy), scale = distance > travel ? travel / distance : 1;
      knob.style.transform = `translate(${dx * scale}px,${dy * scale}px)`;
      stick = axis(dx, K.L, K.R) | axis(dy, K.U, K.D);
    };
    zone.addEventListener('pointerdown', (e) => {
      if (stickPointer !== null || e.button !== 0) return;
      e.preventDefault();
      stickPointer = e.pointerId; capture(zone, stickPointer);
      const bounds = zone.getBoundingClientRect();
      ox = bounds.left + bounds.width / 2;
      oy = bounds.top + bounds.height / 2;
      travel = (zone.clientWidth - knob.offsetWidth) / 2;
      move(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === stickPointer) move(e); });
    const up = (e) => { if (e.pointerId !== stickPointer) return; stickPointer = null; stick = 0; knob.style.transform = ''; };
    zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up); zone.addEventListener('lostpointercapture', up);
    // 圓環維持四向移動，斜推貼牆時也能沿另一條軸走。
    const pad = root.querySelector('.popDpad'), arms = [...pad.querySelectorAll('[data-d]')], popKnob = pad.querySelector('.popKnob');
    let padX = 0, padY = 0;
    const aim = (e) => {
      const dx = e.clientX - padX, dy = e.clientY - padY;
      const ax = Math.abs(dx), ay = Math.abs(dy), keepX = dpad & (K.L | K.R), keepY = dpad & (K.U | K.D);
      const horizontal = keepX ? ax * 1.12 >= ay : keepY ? ax > ay * 1.12 : ax > ay;
      const xBit = dx < 0 ? K.L : K.R, yBit = dy < 0 ? K.U : K.D;
      const bit = Math.hypot(dx, dy) < (dpad ? 4 : 8) ? 0 : horizontal ? xBit : yBit;
      const shortAxis = Math.min(ax, ay), longAxis = Math.max(ax, ay);
      const assist = bit && shortAxis >= 8 && shortAxis >= longAxis * .64 ? (horizontal ? yBit : xBit) : 0;
      if (bit === dpad && assist === dpadAssist) return;
      if (bit && (bit !== dpad || assist)) popPress = Q.pop.latch(popPress, bit);
      dpad = bit; dpadAssist = assist;
      for (const el of arms) el.classList.toggle('on', K[el.dataset.d] === bit);
      const reach = (pad.clientWidth - popKnob.offsetWidth) / 2;
      const [kx, ky] = bit === K.L ? [-reach, 0] : bit === K.R ? [reach, 0] : bit === K.U ? [0, -reach] : bit === K.D ? [0, reach] : [0, 0];
      popKnob.style.transform = bit ? `translate(${kx}px,${ky}px)` : '';
    };
    pad.addEventListener('pointerdown', (e) => {
      if (dpadPointer !== null || e.button !== 0) return;
      e.preventDefault();
      const r = pad.getBoundingClientRect();
      padX = r.left + r.width / 2; padY = r.top + r.height / 2;
      if (Math.hypot(e.clientX - padX, e.clientY - padY) <= r.width / 6) {
        padX = e.clientX; padY = e.clientY;
      }
      dpadPointer = e.pointerId; capture(pad, e.pointerId); aim(e);
    });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === dpadPointer) aim(e); });
    const lift = (e) => { if (e.pointerId !== dpadPointer) return; dpadPointer = null; dpad = dpadAssist = 0; arms.forEach((el) => el.classList.remove('on')); popKnob.style.transform = ''; };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(type, lift);
    const hitArea = root.querySelector('.kartSteer');
    const ring = hitArea.querySelector('.kartRing'), kartKnob = ring.querySelector('.kartKnob');
    let center = 0, kartTravel = 0;
    const turn = (e) => {
      const dx = e.clientX - center;
      const leftThreshold = steer === K.L ? 4 : 8;
      const rightThreshold = steer === K.R ? 4 : 8;
      steer = dx <= -leftThreshold ? K.L : dx >= rightThreshold ? K.R : 0;
      hitArea.dataset.turn = steer === K.L ? 'l' : steer === K.R ? 'r' : '';
      kartKnob.style.transform = `translateX(${Math.max(-kartTravel, Math.min(kartTravel, dx))}px)`;
    };
    hitArea.addEventListener('pointerdown', (e) => {
      if (steerPointer !== null || e.button !== 0) return;
      e.preventDefault();
      steerPointer = e.pointerId;
      const bounds = ring.getBoundingClientRect();
      center = bounds.left + bounds.width / 2;
      kartTravel = bounds.width * .23;
      capture(hitArea, e.pointerId);
      turn(e);
    });
    hitArea.addEventListener('pointermove', (e) => { if (e.pointerId === steerPointer) turn(e); });
    const stopTurning = (e) => {
      if (e.pointerId !== steerPointer) return;
      steer = 0; steerPointer = null;
      kartKnob.style.transform = '';
      hitArea.removeAttribute('data-turn');
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) hitArea.addEventListener(type, stopTurning);
    // DRIVE 外圈：手指在 DRIVE 上＝油門；滑出 DRIVE 到外圈左右兩側（水平 ±60° 內）＝往那邊甩尾。直接按在外圈上也算
    const drive = root.querySelector('.kDrive'), gasBtn = drive.querySelector('.kGas');
    let gx = 0, gy = 0, inner = 0;
    const slide = (e) => {
      const dx = e.clientX - gx, dy = e.clientY - gy, r = Math.hypot(dx, dy);
      drift = r >= inner * (drift ? .85 : 1) && Math.abs(dx) >= r * .5 ? (dx < 0 ? K.L : K.R) : 0;   // 已在甩：回到 DRIVE 邊緣內一點才放開，避免手抖斷掉
      drive.dataset.drift = drift === K.L ? 'l' : drift === K.R ? 'r' : '';
    };
    drive.addEventListener('pointerdown', (e) => {
      if (gasPointer !== null || e.button !== 0) return;
      e.preventDefault();
      const b = drive.getBoundingClientRect();
      gx = b.left + b.width / 2; gy = b.top + b.height / 2; inner = gasBtn.offsetWidth / 2;
      gasPointer = e.pointerId; gas = K.U; gasBtn.classList.add('on'); capture(drive, e.pointerId); slide(e);
    });
    drive.addEventListener('pointermove', (e) => { if (e.pointerId === gasPointer) slide(e); });
    const gasUp = (e) => {
      if (e.pointerId !== gasPointer) return;
      gasPointer = null; gas = drift = 0; gasBtn.classList.remove('on'); drive.removeAttribute('data-drift');
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) drive.addEventListener(type, gasUp);
    root.querySelectorAll('[data-k]').forEach((el) => {
      const bit = K[el.dataset.k];
      if (el.closest('.pop-controls')) el.addEventListener('click', (e) => { if (!e.detail) popPress |= bit; });
      el.addEventListener('pointerdown', (e) => {
        if (btn.has(bit) || e.button !== 0) return;
        e.preventDefault();
        btn.set(bit, { el, id: e.pointerId }); el.classList.add('on'); capture(el, e.pointerId);
        if (el.closest('.pop-controls')) popPress |= bit;
      });
      const off = (e) => {
        if (btn.get(bit)?.id !== e.pointerId) return;
        btn.delete(bit); el.classList.remove('on');
      };
      el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', off);
    });
  };
  const touchBits = () => {
    let bits = 0;
    for (const bit of btn.keys()) bits|=bit;
    if (!document.body.classList.contains('kartOn')) return bits | stick | dpad | dpadAssist;
    bits |= steer | gas;
    if (drift) bits = (bits & ~(K.L | K.R)) | drift | K.J;   // 外圈甩尾：方向以外圈為準（左手同時按反方向也不會抵銷成直走）
    if (bits&K.D) return bits&~(K.U|K.J);
    return bits&K.J ? bits|K.U : bits;
  };

  Q.inputP1 = () => kb[0] | touchBits();
  Q.inputP2 = () => kb[1];
  Q.inputAny = () => kb[0] | kb[1] | touchBits(); // 線上模式：哪組鍵都能操作自己
  Q.takePopPress = (seat) => {
    const presses = (seat !== 1 ? popKeys[0] | popPress : 0) | (seat !== 0 ? popKeys[1] : 0);
    if (seat !== 1) popKeys[0] = popPress = 0;
    if (seat !== 0) popKeys[1] = 0;
    return presses;
  };
  Q.isTouch = matchMedia('(pointer: coarse)').matches;

  // ===== 音效：Web Audio 即時合成（不用音檔；背景音樂才用 mp3）=====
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
    strip: () => { for (let i = 0; i < 3; i++) hiss(0.09, 0.35, 1800 + i * 900, 5000, 'bandpass', 0.1 + i * 0.1, 1.5); tone(1200, 2400, 0.35, 'sine', 0.1, 0.45, 40); },   // 唰唰唰扯衣服＋口哨
    dark: () => { [55, 82, 110].forEach((f) => tone(f, f * 0.94, 1.4, 'sawtooth', 0.08, 0.05, 3)); hiss(1.2, 0.18, 300, 2000, 'bandpass', 0.1, 0.8); },   // 暗黑低吼和弦
  };
  // 技能：各招自己的招牌聲（鍵 = 角色 id＋技能號；魔王招式表用 boss1、boss2）
  const SK_SFX = {
    xin1: () => { tone(900, 600, 0.04, 'square', 0.1); tone(600, 900, 0.05, 'square', 0.08, 0.07); },                                    // 上膛喀嚓
    xin2: () => { hiss(0.14, 0.22, 2000, 5000, 'bandpass', 0, 3); tone(400, 1200, 0.08, 'square', 0.09, 0.13); },                      // 貼紙機吐紙＋啵
    niu1: () => { hiss(0.4, 0.3, 300, 120, 'lowpass'); chime([60, 64, 67], 0.1, 'triangle', 0.1, 0.18); },                             // 摀耳朵「啦啦啦」
    niu2: () => { tone(700, 480, 0.55, 'sawtooth', 0.07, 0, 40); tone(620, 420, 0.5, 'sawtooth', 0.05, 0.06, 30); },                   // 哇～～大哭
    geng1: () => chime([72, 76, 79, 83, 86, 91], 0.05, 'sine', 0.08, 0.45),                                                             // 豎琴滑音：女神降臨
    geng2: () => { tone(110, 108, 0.9, 'sine', 0.22); chime([79, 82, 86], 0.12, 'sine', 0.07, 0.6); hiss(0.7, 0.1, 400, 3000, 'bandpass', 0, 2); },   // 法陣低鳴＋神祕三音
    jing1: () => { tone(320, 170, 0.6, 'triangle', 0.1, 0, 8); tone(90, 70, 0.6, 'sawtooth', 0.04, 0.5, 6); },                       // 打哈欠＋打呼
    jing2: () => { hiss(0.15, 0.2, 600, 2000, 'bandpass', 0, 2); tone(160, 60, 0.12, 'square', 0.2, 0.17); },                         // 舉章＋咚
    ami1: () => { chime([84, 79, 88], 0.06, 'square', 0.05, 0.08); hiss(0.08, 0.12, 4000, 4000, 'highpass', 0.18); },                 // 電腦嗶嗶啵
    ami2: () => { hiss(0.9, 0.25, 700, 250, 'bandpass', 0, 0.8); hiss(0.6, 0.06, 3000, 1500, 'highpass', 0.1); },                     // 呼～吐煙
    xian1: () => { tone(1200, 2400, 0.12, 'sine', 0.1); tone(600, 900, 0.25, 'sine', 0.08, 0.1, 20); chime([88, 93], 0.06, 'sine', 0.07, 0.3); },   // 眨眼閃光＋啾
    xian2: () => { for (let i = 0; i < 3; i++) tone(1000, 1000, 0.05, 'square', 0.06, i * 0.25); },                                  // 滴、滴、滴（接著爆）
    wen1: () => { tone(1900, 1900, 0.3, 'sine', 0.12, 0, 60); tone(880, 880, 0.15, 'triangle', 0.08, 0.32); },                        // 哨子＋叮：上課了
    wen2: () => { tone(330, 350, 0.45, 'sawtooth', 0.1, 0, 15); hiss(0.4, 0.15, 3000, 8000, 'highpass', 0.2); chime([84, 88], 0.08, 'square', 0.05, 0.15); },   // 派對喇叭＋彩帶
    qi1: () => chime([76, 81], 0.1, 'triangle', 0.08, 0.2),                                                                              // 「來～拍照」
    kai1: () => { chime([67, 71, 74], 0.1, 'square', 0.07, 0.2); tone(400, 700, 0.3, 'triangle', 0.1, 0.3); },                       // 益智節目登登登＋問號上揚
    kai2: () => { tone(180, 180, 1.0, 'sine', 0.15, 0, 4); tone(360, 365, 1.0, 'triangle', 0.05); hiss(0.2, 0.12, 6000, 6000, 'highpass'); },   // 反彈罩嗡嗡
    boss1: () => { tone(70, 45, 0.7, 'sine', 0.4); hiss(0.6, 0.3, 600, 100, 'lowpass'); },                                            // 從容不迫：沉沉蓄力
    boss2: () => { hiss(0.5, 0.12, 2500, 1200, 'bandpass', 0, 4); tone(140, 110, 0.6, 'sawtooth', 0.06, 0.1); },                     // 話中有話：低聲耳語
  };
  const skKey = (n) => n && (n.b ? 'boss' + n.k : Q.CHARS[n.c] && Q.CHARS[n.c].id + n.k);
  const bonk = () => { tone(200, 140, 0.1, 'triangle', 0.15); hiss(0.06, 0.12, 900, 400, 'lowpass'); };   // 打了沒用：悶悶一聲
  const SFX = {
    achv: () => { chime([72, 76, 79, 84, 88], 0.08, 'triangle', 0.1, 0.5); tone(1046, 1568, 0.3, 'sine', 0.05, 0.35); },   // 成就解鎖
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
    sk: (e) => { hiss(0.2, 0.12, 800, 4000, 'bandpass', 0, 2); (SK_SFX[skKey(e && e.n)] || (() => chime([79, 84, 88], 0.05, 'triangle', 0.09, 0.2)))(); },   // 共同的出招風聲＋各招招牌聲
    belle: () => { chime([79, 83, 86, 91], 0.07, 'sine', 0.08, 0.5); tone(523, 1046, 0.4, 'triangle', 0.06, 0.2); },                  // 女神光環＋回血
    pose: () => { hiss(0.03, 0.5, 4000, 4000, 'highpass'); tone(2000, 2000, 0.02, 'square', 0.1, 0.04); hiss(0.05, 0.3, 3000, 3000, 'highpass', 0.08); },   // 相機快門喀嚓
    strip: () => { hiss(0.25, 0.4, 1500, 6000, 'bandpass', 0, 1.5); tone(800, 300, 0.2, 'square', 0.08, 0.15); },                     // 唰！扒掉
    clone: () => { tone(220, 60, 0.6, 'sawtooth', 0.08); hiss(0.5, 0.15, 2000, 200, 'lowpass'); },                                     // 黑化分身冒出
    revive: () => chime([72, 76, 79, 84, 88], 0.08, 'triangle', 0.09, 0.4),                                                             // 復活
    potion: () => { for (let i = 0; i < 3; i++) tone(300 - i * 40, 180 - i * 20, 0.1, 'sine', 0.25, i * 0.11); chime([84, 88], 0.08, 'sine', 0.07, 0.3); },   // 咕嚕＋回血
    feather: () => { hiss(0.5, 0.12, 2000, 6000, 'bandpass', 0, 1); chime([88, 91, 96], 0.06, 'sine', 0.06, 0.3); },                   // 羽毛飄起
    shieldOff: () => { hiss(0.2, 0.35, 5000, 2000, 'highpass'); tone(1800, 600, 0.2, 'triangle', 0.08); },                             // 護盾碎掉
    reflect: () => { tone(1500, 1400, 0.2, 'triangle', 0.1); tone(2250, 2100, 0.15, 'sine', 0.06); },                                  // 叮！彈回去
    wave: () => { hiss(0.4, 0.2, 300, 1200, 'bandpass', 0, 1); tone(90, 60, 0.3, 'sine', 0.2); },                                     // 沙發震波
    sofa: () => { hiss(0.2, 0.25, 600, 200, 'lowpass'); tone(150, 100, 0.15, 'sine', 0.2); },                                          // 坐進沙發「噗」
    awe: () => chime([60, 64, 67, 72], 0, 'sine', 0.07, 1.2),                                                                           // 自我感動：聖光和弦
    gate: () => { for (let i = 0; i < 8; i++) tone(180, 160, 0.05, 'square', 0.08, i * 0.06); chime([79], 0, 'triangle', 0.1, 0.4); },   // 小鼓滾奏＋叮
    kgate: (e) => (e && e.n === 'bad' ? tone(150, 140, 0.45, 'sawtooth', 0.12) : chime([84, 88], 0.08, 'triangle', 0.08, 0.3)),          // 揭曉：壞圈嗶～、好圈叮叮
    gpay: () => { tone(700, 300, 0.3, 'square', 0.07); hiss(0.1, 0.15, 3000, 1000, 'bandpass'); },                                    // 扣血
    solved: () => chime([72, 76, 79, 84, 88, 91], 0.06, 'square', 0.07, 0.3),                                                         // 破解
    nope: bonk, immune: bonk, moved: bonk,
    getup: () => hiss(0.12, 0.1, 500, 1500, 'bandpass', 0, 1.5),                                                                       // 爬起來
    mic: () => { tone(60, 60, 1.8, 'sawtooth', 0.05); tone(120, 120, 1.8, 'square', 0.015); for (let i = 0; i < 6; i++) hiss(0.04, 0.25, 5000, 3000, 'highpass', 0.1 + i * 0.22); tone(2400, 2600, 0.9, 'sine', 0.03, 0.6, 30); },   // 麥克風電流：嗡嗡＋劈啪＋一點回授
    kaicut: () => { boom(0.5, 0.9); tone(98, 98, 1.2, 'sawtooth', 0.08); tone(147, 147, 1.2, 'sawtooth', 0.06, 0.05); },                 // 凱哥特寫：低音重擊
    peiname: () => tone(900, 1100, 0.05, 'sine', 0.04),                                                                                // 沛董名字冒出來（很頻繁，輕輕的）
    // 必殺過場：時間停住的「鏘」＋蓄力上揚；過場結束（spgo）才放各角色的招式音效
    sp: () => { boom(0.4, 0.4); tone(1800, 1800, 0.5, 'triangle', 0.08); tone(150, 900, 0.9, 'sawtooth', 0.1, 0.25); hiss(0.9, 0.2, 400, 5000, 'bandpass', 0.25, 1.2); tone(1200, 1200, 0.3, 'square', 0.05, 0.7); },
    spgo: (e) => { boom(0.3, 0.45); const C = e && Q.CHARS[e.n]; (SP_SFX[C && C.sp] || (() => {}))(); },   // n = 施放者角色 → 查他的必殺種類
    paper: () => { boom(0.35, 0.35); for (let i = 0; i < 8; i++) hiss(0.06, 0.2, 3000 + Math.random() * 3000, 2000, 'bandpass', 0.05 + i * 0.05, 2); },   // 蓋章＋紙張亂飛
    booze: () => { hiss(0.35, 0.3, 1500, 400, 'bandpass', 0, 3); for (let i = 0; i < 3; i++) tone(500 + i * 120, 900 + i * 120, 0.06, 'sine', 0.15, 0.1 + i * 0.08); },   // 潑灑＋水滴
    pei: () => tone(180, 900, 0.18, 'sine', 0.3),                                                                                  // 沛董「啵」一聲冒出來
    laugh: () => { [620, 580, 540].forEach((f, i) => tone(f, f * 0.85, 0.11, 'square', 0.08, i * 0.14, 20)); },                   // 哈、哈、哈
    ash: () => { hiss(1.2, 0.35, 900, 200, 'lowpass'); hiss(1.0, 0.1, 4000, 2000, 'highpass', 0.1); },                              // 香灰嘩啦啦落下
    num: (e) => tone(300 + (e && e.n || 1) * 90, 300 + (e && e.n || 1) * 90, 0.15, 'square', 0.08 + (e && e.n || 1) * 0.01),       // 數字越大音越高
    blink: () => { tone(2200, 300, 0.18, 'sine', 0.15); chime([96, 100], 0.05, 'sine', 0.06, 0.12); },                             // 瞬移
    sp3: () => { boom(0.3, 0.5); chime([84, 88, 91, 96], 0.06, 'triangle', 0.12, 0.5); },   // 收招亮相
    armor: () => { tone(260, 180, 0.12, 'square', 0.12); hiss(0.1, 0.25, 2500, 800, 'bandpass'); },                 // 霸體硬吃一下
    gbreak: () => { tone(500, 120, 0.35, 'sawtooth', 0.14); hiss(0.25, 0.3, 3000, 600, 'bandpass', 0, 1.5); },                       // 破防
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
    ui: () => { tone(740, 1110, 0.05, 'square', 0.05); tone(1480, 1480, 0.08, 'triangle', 0.06, 0.03); hiss(0.04, 0.08, 5000, 5000, 'highpass'); },   // 選單按鈕：短促的「啵叮」
    pick: () => { tone(523, 1046, 0.07, 'square', 0.06); chime([79, 84, 91], 0.05, 'triangle', 0.07, 0.18); hiss(0.15, 0.1, 3000, 9000, 'highpass', 0.02); },   // 選角色：上揚三連音＋閃光聲
    start: () => { chime([72, 76, 79], 0.1, 'square', 0.07, 0.15); chime([84], 0, 'square', 0.09, 0.5); hiss(0.6, 0.15, 500, 6000, 'bandpass', 0.3); },   // 開戰
    win: () => chime([72, 76, 79, 84, 79, 84, 88], 0.12, 'square', 0.08, 0.3),                                                    // 勝利小號
    glitch: () => { hiss(0.9, 0.22, 300, 4000, 'bandpass'); tone(110, 40, 0.8, 'sawtooth', 0.1); tone(1760, 220, 0.3, 'square', 0.04, 0.4); },   // 訊號干擾
    line: () => tone(196, 147, 0.4, 'sawtooth', 0.06),
    pzpick: () => SFX.ui(), pzbad: () => SFX.ko(), pzok: () => SFX.pick(),   // 問答選擇、選錯、選對                                                                              // 魔王開口
    coin: () => chime([84, 91], 0.06, 'square', 0.06, 0.12),
    bossland: () => { boom(0.8, 1.2); tone(120, 40, 0.6, 'sine', 0.4); hiss(0.5, 0.3, 900, 150, 'lowpass'); },   // 凱哥落地
    count: (e) => (e && e.n ? tone(660, 660, 0.15, 'square', 0.1) : SFX.start()),   // 倒數 3、2、1；0 = 開始
    kdrift: () => hiss(0.3, 0.12, 1200, 2400, 'bandpass', 0, 2),   // 卡丁車：甩尾輪胎聲
    kboost: () => { hiss(0.5, 0.2, 400, 3000, 'bandpass', 0, 1); tone(220, 660, 0.35, 'sawtooth', 0.08); },   // 加速噴射
    kwall: () => { tone(120, 60, 0.15, 'square', 0.2); hiss(0.12, 0.3, 1200, 300, 'lowpass'); },   // 撞護欄
    kjump: () => { tone(300, 900, 0.35, 'triangle', 0.12); hiss(0.9, 0.18, 500, 3500, 'bandpass', 0, 1); },   // 起飛：上揚＋風聲
    kland: () => { tone(100, 40, 0.22, 'sine', 0.4); hiss(0.16, 0.25, 900, 200, 'lowpass'); },
    kfin: () => SFX.win(),
    kcount: ({ n }) => {
      const hz = n ? 660 : 1320, duration = n ? 0.18 : 0.56;
      tone(hz, hz, duration, 'square', 0.13);
      tone(hz * 1.5, hz * 1.5, duration, 'sine', 0.1);
      if (!n) tone(165, 660, 0.32, 'triangle', 0.18);
    },
    kfall: () => { hiss(0.18, 0.15, 2400, 320, 'bandpass'); tone(380, 88, 0.28, 'triangle', 0.16); },
    kitem: () => { tone(660, 990, 0.08, 'triangle', 0.1); tone(990, 1320, 0.1, 'triangle', 0.08, 0.08); },   // 吃到道具箱
    kbless: () => { chime([72, 76, 79], 0.07, 'sine', 0.08, 0.5); tone(1568, 1568, 0.6, 'sine', 0.04); },   // 神轎到了信徒面前：叮～
    kgang: () => { tone(160, 90, 0.35, 'square', 0.12); hiss(0.3, 0.12, 800, 300, 'lowpass'); },   // 8+9 攔轎：咚
    kmount: () => { hiss(0.3, 0.12, 400, 3200, 'bandpass'); chime([67, 72, 76, 79, 84], 0.05, 'triangle', 0.09, 0.4); },   // 坐騎盲盒：變身
    kuse: () => hiss(0.25, 0.15, 600, 2400, 'bandpass'),                                                    // 丟出道具
    khit: () => { tone(500, 120, 0.5, 'sawtooth', 0.12); hiss(0.4, 0.2, 2000, 400, 'bandpass'); },          // 打轉
    kblock: () => tone(880, 1760, 0.15, 'square', 0.08),                                                    // 護身公文擋掉
    kbump: () => { tone(140, 70, 0.12, 'square', 0.18); hiss(0.08, 0.2, 1000, 300, 'lowpass'); },           // 互撞
    kcop: () => { tone(760, 1080, 0.16, 'sawtooth', 0.13); tone(1080, 760, 0.16, 'sawtooth', 0.13, 0.16); tone(760, 1080, 0.16, 'sawtooth', 0.12, 0.32); },   // 警笛兩段式爆閃
    kthunder: () => { boom(1.05, 0.85); hiss(0.75, 0.32, 3200, 160, 'lowpass', 0.04); tone(78, 34, 0.7, 'sine', 0.25); },   // 雷鳴滾動
    kzap: () => { hiss(0.28, 0.35, 6200, 900, 'bandpass'); tone(1480, 220, 0.22, 'sawtooth', 0.16); boom(0.45, 0.65); },   // 落雷麻痺
    ksplash: () => { hiss(0.42, 0.28, 2800, 700, 'bandpass', 0, 1.1); tone(260, 140, 0.14, 'triangle', 0.08); },   // 積水水漂
    kice: () => { hiss(0.32, 0.16, 4200, 6800, 'highpass'); chime([88, 93, 95], 0.04, 'sine', 0.05, 0.18); },   // 黑冰側滑
    popPlace: () => tone(440, 310, .10, 'sine', .16),
    popBlast: () => { tone(140, 78, .19, 'sine', .19); hiss(.3, .26, 1500, 520, 'bandpass'); },
    popPen: () => tone(940, 420, .1, 'triangle', .13),
    popJump: () => tone(315, 780, .15, 'sine', .16),
    popSlide: () => hiss(.19, .15, 960, 260, 'bandpass'),
    popThrow: () => tone(620, 270, .17, 'triangle', .12),
    popTrap: () => tone(500, 860, .21, 'sine', .14),
    popRescue: () => chime([67, 72, 76], .065, 'sine', .13, .21),
    popPickup: () => chime([74, 81], .035, 'triangle', .11, .12),
    popWarp: () => tone(300, 1200, .18, 'triangle', .12),
    broke: () => { boom(0.6, 0.9); hiss(0.5, 0.2, 2000, 8000, 'highpass'); },
    // 星鴻物語 16-bit 復古互動與交通音效（連動 vol.sfx 與背景靜音）
    townChop: () => { tone(190, 92, 0.08, 'triangle', 0.24); hiss(0.055, 0.16, 1200, 520, 'bandpass', 0, 1.3); },
    townMine: () => { tone(1480, 1320, 0.14, 'triangle', 0.15); tone(2240, 2060, 0.1, 'sine', 0.09); hiss(0.06, 0.13, 3400, 1400, 'highpass'); },
    townCut: () => { hiss(0.11, 0.18, 2000, 4800, 'bandpass', 0, 1.4); tone(520, 740, 0.06, 'triangle', 0.07); },
    townPick: () => { tone(420, 700, 0.07, 'sine', 0.13); },
    townGot: () => chime([72, 79], 0.055, 'triangle', 0.11, 0.16),
    townSlash: (e) => {
      const tier = e?.tier || 0;
      hiss(0.11, tier >= 3 ? 0.24 : 0.18, 900, tier >= 3 ? 4600 : 3000, 'bandpass', 0, 1.4);
      if (tier >= 3) { tone(880, 1480, 0.12, 'triangle', 0.12); tone(1320, 1760, 0.1, 'sine', 0.07, 0.03); }
      else if (tier === 2) tone(620, 960, 0.09, 'triangle', 0.09);
      else tone(260, 150, 0.08, 'triangle', 0.1);
    },
    townHurt: () => { tone(175, 72, 0.16, 'sawtooth', 0.16); hiss(0.1, 0.22, 1100, 320, 'lowpass'); },
    townShield: () => { tone(1240, 1080, 0.14, 'triangle', 0.16); tone(1860, 1720, 0.11, 'sine', 0.1); hiss(0.05, 0.14, 4800, 2600, 'highpass'); },
    townKill: () => chime([72, 76, 84], 0.05, 'triangle', 0.11, 0.2),
    townBus: () => { hiss(0.14, 0.12, 1600, 620, 'bandpass', 0, 1.2); chime([69, 76], 0.07, 'triangle', 0.09, 0.14); },
    townTrain: () => { tone(330, 325, 0.44, 'triangle', 0.13); tone(415, 410, 0.44, 'triangle', 0.1); tone(523, 518, 0.36, 'sine', 0.06, 0.04); },
    townDoor: () => { tone(240, 360, 0.07, 'triangle', 0.11); hiss(0.06, 0.08, 900, 1600, 'bandpass'); },
    townBless: () => chime([72, 76, 79, 84], 0.065, 'sine', 0.1, 0.28),
  };
  const lastSfx = {};   // 同一種音效 45ms 內只響一次：4 人混戰、多段命中不會疊成一團爆音
  Q.sfx = (k, e) => {
    if (!ac || !comp || !SFX[k]) return;
    const t = ac.currentTime;
    if (k !== 'num' && t - (lastSfx[k] ?? -1) < 0.045) return;
    lastSfx[k] = t; SFX[k](e);
  };
  // 星鴻物語雨天細雨環境音（接進 sfxBus，自動遵守音量與背景靜音；冪等啟停不洩漏節點）
  let rainNode = null, rainGain = null;
  Q.ambientRain = (on) => {
    if (!on || !ac || !sfxBus || !noise || !vol.sfx) {
      if (rainNode && rainGain && ac) {
        const n = rainNode, g = rainGain;
        rainNode = rainGain = null;
        try {
          g.gain.cancelScheduledValues(ac.currentTime);
          g.gain.setTargetAtTime(0.0001, ac.currentTime, 0.08);
          n.stop(ac.currentTime + 0.28);
        } catch { /* 已停止 */ }
      }
      return;
    }
    if (rainNode) return;
    try {
      const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      n.buffer = noise; n.loop = true;
      f.type = 'bandpass'; f.frequency.value = 1150; f.Q.value = 0.55;
      g.gain.setValueAtTime(0.0001, ac.currentTime);
      g.gain.linearRampToValueAtTime(0.045, ac.currentTime + 0.45);
      n.connect(f).connect(g).connect(sfxBus);
      n.start();
      rainNode = n; rainGain = g;
    } catch { /* 瀏覽器尚未解鎖音訊 */ }
  };

  // ===== 背景音樂：bgm/ 的 mp3 =====
  // 同一個 <audio> 換歌：手機只要第一次點擊時播過，之後線上對戰由網路訊息開局也能直接換歌播放
  // 接進 Web Audio 的音樂音量線（iPhone 不理 audio.volume，滑桿要靠這條線才調得動）
  const BGM = { menu: 'bgm/retrogamecenter3.mp3?v=2', battle: 'bgm/bgm-000040.mp3?v=2', twist: 'bgm/kai-twist.mp3?v=1',
    door: 'bgm/knock.mp3?v=1', boss: 'bgm/boss.mp3?v=1', kart: 'bgm/kart.mp3?v=4', pop: 'bgm/il-vento-doro.mp3?v=1',
    preboss: 'bgm/beforeboss.mp3?v=1', end: 'bgm/end.mp3?v=1', tbc: 'bgm/tbc.mp3?v=1' };   // 劇情過場：魔王宣戰、結局三幕、To Be Continued
  // mp3 比音效大聲：壓低才不會蓋過打擊聲。依各首平均音量（ffmpeg volumedetect）換算成一樣大聲：menu -19.6dB、battle -21.5、twist -16.5、door -16.9、boss -14.1、preboss -12.3、end -15.3、tbc -20.9
  const LOUD = { menu: 0.4, battle: 0.5, twist: 0.28, door: 0.3, boss: 0.21, kart: 0.21, pop: 0.16, preboss: 0.17, end: 0.24, tbc: 0.46 };
  let el = null, bus = null, want = null, track = null;
  function startMusic() {
    if (!ac || !vol.music || !want || track === want) return;
    ensure();
    if (!el) {
      el = new Audio(); el.loop = true; el.crossOrigin = 'anonymous'; bus = ac.createGain();   // 音樂走 CDN：沒 CORS 接進 Web Audio 會變無聲
      ac.createMediaElementSource(el).connect(bus).connect(musBus);
      // 在首頁就先依序下載三種模式的音樂（離線快取會存起來，下次開不用再下載），開打時不用等
      ['battle', 'pop', 'kart'].reduce((p, k) => p.then(() => fetch(BGM[k])).then((r) => r.blob()).catch(() => {}), Promise.resolve());
    }
    const k = track = want;
    el.src = BGM[k]; el.playbackRate = 1;
    el.play().catch(() => { if (track === k) track = null; });   // 被瀏覽器擋：下次點擊再試
    bus.gain.cancelScheduledValues(ac.currentTime); bus.gain.setValueAtTime(0, ac.currentTime); bus.gain.linearRampToValueAtTime(LOUD[k], ac.currentTime + 0.4);
  }
  function stopMusic() { track = null; if (el) el.pause(); }
  Q.music = {
    play(k) { want = k; startMusic(); },   // 瀏覽器要求第一次點擊後才會出聲
    stop() { want = null; stopMusic(); },   // 劇情過場：音樂突然斷掉
    rate(r) { if (el && el.playbackRate !== r) el.playbackRate = r; },   // 凱哥認真了：音樂加速
    get on() { return vol.music > 0; },
    get track() { return track; },          // 測試用
  };
  // 供按需載入的狂飆空間音樂模組（js/kart-alive.js）共用同一個已解鎖 AudioContext 與音量滑桿
  Q._audioBus = () => (ac ? { ac, sfxBus, musBus, bus, vol, kartLoud: LOUD.kart } : null);
  // 音量：k = 'music' | 'sfx'，v = 0～100。音樂調到 0 就停掉排程（不白算），調回來接著播
  Q.vol = (k, v) => {
    if (v === undefined) return vol[k];
    vol[k] = Math.max(0, Math.min(100, Math.round(+v) || 0)); Q.store.set('vol.' + k, String(vol[k]));
    if (k === 'sfx' && sfxBus) sfxBus.gain.setTargetAtTime(0.9 * vol.sfx / 100, ac.currentTime, 0.02);
    if (k === 'music') { if (musBus) musBus.gain.setTargetAtTime(vol.music / 100, ac.currentTime, 0.02); if (vol.music) startMusic(); else if (track) stopMusic(); }
    return vol[k];
  };
  // 切到背景就暫停，回來再接著播（背景分頁的計時器會被降速，硬播會斷斷續續）
  document.addEventListener('visibilitychange', () => {
    if (ac) document.hidden ? ac.suspend() : ac.resume();
    if (el && track) document.hidden ? el.pause() : el.play().catch(() => {});
  });
})(window.Q);
