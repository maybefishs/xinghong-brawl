// 雨聲：星鴻狂飆的暴雨天、星鴻物語的雨天才下載（js/world3d.js 的 loadAlive、js/town-load.js），接在 js/io.js 的同一條音效線上
'use strict';
(function (Q) {
  const K = Q._sfxKit;
  // 細雨環境音（接進 sfxBus，自動遵守音量與背景靜音；冪等啟停不洩漏節點）
  let rainNode = null, rainGain = null;
  Q.ambientRain = (on) => {
    if (!on || !K.ac || !K.sfxBus || !K.noise || !K.vol.sfx) {
      if (rainNode && rainGain && K.ac) {
        const n = rainNode, g = rainGain;
        rainNode = rainGain = null;
        try {
          g.gain.cancelScheduledValues(K.ac.currentTime);
          g.gain.setTargetAtTime(0.0001, K.ac.currentTime, 0.08);
          n.stop(K.ac.currentTime + 0.28);
        } catch { /* 已停止 */ }
      }
      return;
    }
    if (rainNode) return;
    try {
      const n = K.ac.createBufferSource(), f = K.ac.createBiquadFilter(), g = K.ac.createGain();
      n.buffer = K.noise; n.loop = true;
      f.type = 'bandpass'; f.frequency.value = 1150; f.Q.value = 0.55;
      g.gain.setValueAtTime(0.0001, K.ac.currentTime);
      g.gain.linearRampToValueAtTime(0.045, K.ac.currentTime + 0.45);
      n.connect(f).connect(g).connect(K.sfxBus);
      n.start();
      rainNode = n; rainGain = g;
    } catch { /* 瀏覽器尚未解鎖音訊 */ }
  };
})(window.Q);
