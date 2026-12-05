// 瀏覽器手動檢查用：停掉主迴圈，自己逐格推進並把畫面截下來（預覽視窗在背景時 rAF 會被降速）
// 用法（主控台）：await import('/test/harness.js'); H.go([{slot:0,c:0},{slot:1,c:4}]); H.run(60, {0: 16}); H.close([0, 1]);
window.requestAnimationFrame = () => 0;
const over = () => {
  let o = document.getElementById('hclose');
  if (!o) { o = document.createElement('canvas'); o.id = 'hclose'; o.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:2'; document.body.append(o); }
  return o;
};
window.H = {
  st: null, t: 0,
  go(picks) { this.st = Q.newGame(picks); this.t = 0; document.querySelectorAll('.screen').forEach((s) => { s.hidden = true; }); return this; },
  run(n, inp) {
    for (let i = 0; i < n; i++) {
      Q.step(this.st, typeof inp === 'function' ? inp(i, this.st) : (inp || {}));
      for (const e of this.st.events || []) Q.fx(e);
      this.st.events = []; this.t += 1 / 60; Q.render3d(this.st, this.t, 1 / 60);
    }
    return this;
  },
  place(xs) { this.st.fighters.forEach((f, i) => { f.x = xs[i]; f.y = 704; f.vy = 0; f.vx = 0; }); return this; },
  // 每個指定角色裁一格特寫
  close(slots, zoom = 2.4) {
    const cv = document.querySelector('canvas'), cam = Q._cam(), o = over(), g = o.getContext('2d');
    o.width = cv.width; o.height = cv.height; g.fillStyle = '#666'; g.fillRect(0, 0, o.width, o.height);
    const cw = o.width / slots.length;
    slots.forEach((s, i) => {
      const f = this.st.fighters.find((q) => q.slot === s);
      const v = new THREE.Vector3((f.x - 800) / 100, (704 - f.y) / 100 + 0.8, 0).project(cam);
      const sx = (v.x + 1) / 2 * cv.width, sy = (1 - v.y) / 2 * cv.height, h = cv.height / zoom, w = cw * h / o.height;
      g.drawImage(cv, sx - w / 2, sy - h / 2, w, h, i * cw, 0, cw, o.height);
    });
    return 'ok';
  },
  full() { const cv = document.querySelector('canvas'), o = over(); o.width = cv.width; o.height = cv.height; o.getContext('2d').drawImage(cv, 0, 0); return 'ok'; },
  hide() { const o = document.getElementById('hclose'); if (o) o.remove(); },
};
