// 測試頁專用（不上線、不被 index 載入）：在 Life 實驗室把生活模組掛到現有小鎮，用來實機走一圈和截圖。
// 用法：在 http://localhost:8662/?relay=local 進小鎮後，把這個檔案整段貼到主控台執行（實驗室伺服器不提供 /test/ 路徑）。
// 只透過公開介面接：Q.town.world、Q.play.draw/step/use 包一層；正式整合由整合席照 docs/life/npc-daily-life.md 改 town.js。
(async function () {
  const load = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src + '?h=' + Date.now(); s.onload = ok; s.onerror = no; document.head.append(s); });
  if (!Q.LIFE || !Q.LIFE.town) { await load('/js/world/life/residents.js'); await load('/js/world/life/town-life.js'); await load('/js/world/life/town-life-view.js'); }
  if (!document.querySelector('link[data-life]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/js/world/life/town-life.css'; l.dataset.life = 1; document.head.append(l); }
  const Wd = Q.town.world, atlas = Wd.img('art/town/chars1.png');
  // 測試頁沒有伺服器送禮 op：用明確標示的本機假 api（只在實驗室，正式版不給 api＝按鈕顯示「要等伺服器」）
  const devApi = { gift: ({ item }) => { const P = Q.prof.get(); const b = P.bag || {}; if (!(b[item] > 0) && !((P.mats || {})[item] > 0)) throw new Error('背包沒有'); return { ok: true, dev: true }; } };
  const life = Q.TownLifeView.create({ world: Wd, chars: atlas, size: 32, foot: 31, row: 9, api: location.search.includes('lifegift') ? devApi : undefined });
  window.__life = life;
  const ctx = Wd.canvas().getContext('2d'), P = Q.play;
  if (!P.__lifeWrapped) {
    const d0 = P.draw, s0 = P.step, u0 = P.use, t0 = P.tip;
    P.draw = function (list, vx0, vy0, vx1, vy1) { window.__life.visible(list, ctx, vx0, vy0, vx1, vy1, true); return d0.apply(this, arguments); };
    P.step = function (dt) { window.__life.step(dt); return s0.apply(this, arguments); };
    // 互動鍵：附近有居民就先跟居民說話
    P.use = function () { const n = window.__life.near(Wd.me.x, Wd.me.y); if (n && !Wd.inRoom()) { window.__life.talk(n.key); return true; } return u0.apply(this, arguments); };
    P.tip = function () { const n = window.__life.near(Wd.me.x, Wd.me.y); if (n && !Wd.inRoom()) return `跟${n.n}說話`; return t0.apply(this, arguments); };
    P.__lifeWrapped = 1;
  }
  console.log('[life] harness ready', life.life.all().map((s) => `${s.n}:${s.hidden ? '隱藏' : s.actN}`).join(' '));
})();
