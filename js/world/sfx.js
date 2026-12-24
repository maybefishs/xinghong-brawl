// 星鴻物語專用的音效：進物語才下載（js/town-load.js），接在 js/io.js 的同一條音效線上
'use strict';
(function (Q) {
  const K = Q._sfxKit, { tone, hiss, chime } = K;
  Object.assign(K.SFX, {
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
  });
  Q.townSfx = true;
})(window.Q);
