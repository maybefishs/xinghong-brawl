// world/play.js — 星鴻物語玩法層：道具列（手上拿什麼）、使用鍵。只在進星鴻物語時載入（meta.js），首頁不受影響。
// 道具、配方、採集點、怪物的定義在 js/world/items.js（前後端同一份）；背包數量以伺服器回傳為準（Q.prof：mats＋bag）。
// town.js 呼叫的鉤子：key(e)、step(dt,t)、draw(list,…)、fx(ctx)、held(ctx,o,x,y)、busy()、changed()
window.Q = window.Q || {};
(function (Q) {
  const IT = Q.ITEMS, ITEMS = IT.ITEMS, Wd = Q.town.world, me = Wd.me, TS = Wd.TS;
  const $ = (s) => document.querySelector(s);
  const ICONS = Wd.img('art/world/items.png');
  const ic = (k) => ITEMS[k].ic;

  // ===== 背包（伺服器的數字）=====
  const inv = () => { const P = Q.prof.get(); return { ...(P.bag || {}), ...(P.mats || {}) }; };
  const have = (k) => inv()[k] || 0;

  // ===== 道具列：有的東西依類別排（武器→工具→食物→材料→掉落），最多 8 格；1–8 或點一下切換手上拿的 =====
  let held = Q.store.get('qsj.held') || '';
  const catRank = (k) => IT.CAT_ORDER.indexOf(ITEMS[k].cat);
  function slots() { const v = inv(); return Object.keys(ITEMS).filter((k) => v[k] > 0).sort((a, b) => catRank(a) - catRank(b)).slice(0, 8); }
  function hold(k) {
    held = held === k ? '' : k; Q.store.set('qsj.held', held);
    renderBar(); toast(held ? '手上：' + ITEMS[held].n : '空手');
  }
  const iconStyle = (k) => `background-position:${-(ic(k) % 5) * 32}px ${-Math.floor(ic(k) / 5) * 32}px`;
  function renderBar() {
    const bar = $('#townBar'), list = slots(), v = inv();
    if (held && !v[held]) held = '';
    bar.replaceChildren(...Array.from({ length: 8 }, (_, i) => {
      const k = list[i], b = document.createElement('button');
      b.type = 'button'; b.className = 'tbSlot' + (k && k === held ? ' on' : '');
      b.setAttribute('aria-label', k ? `${i + 1}：${ITEMS[k].n} ×${v[k]}` : `${i + 1}：空`);
      b.innerHTML = `<small>${i + 1}</small>` + (k ? `<i style="${iconStyle(k)}"></i><b>${v[k] > 1 ? v[k] : ''}</b>` : '');
      b.onclick = (e) => { e.stopPropagation(); if (k) hold(k); };
      return b;
    }));
  }
  let toastT = 0;
  function toast(s) { const el = $('#townToast'); el.textContent = s; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 1600); }

  // ===== 鍵盤：1–8 道具列、空白鍵＝使用手上的東西（沒拿東西＝互動）=====
  function key(e) {
    const n = /^Digit([1-8])$/.exec(e.code);
    if (n) { const k = slots()[+n[1] - 1]; if (k) hold(k); return true; }
    if (e.code === 'Space') { e.preventDefault(); use(); return true; }
    return false;
  }
  function use() { Wd.act(); }

  // ===== 畫：手上拿工具／武器時，圖示畫在角色手邊（朝左右時跟著翻）=====
  function held_(ctx, o, x, y) {
    if (o !== me || !held || !Wd.ok(ICONS) || !/tool|weapon/.test(ITEMS[held].cat)) return;
    const i = ic(held), sx = (i % 5) * 32, sy = Math.floor(i / 5) * 32, left = o.d === 1;
    ctx.save(); ctx.translate(x + (left ? -7 : 7), y - 12); if (left) ctx.scale(-1, 1);
    ctx.drawImage(ICONS, sx, sy, 32, 32, -8, -8, 16, 16); ctx.restore();
  }

  Q.play = {
    key, step() {}, draw() {}, fx() {}, held: held_, busy: () => false,
    changed: renderBar, open: renderBar, inv, have,
  };
})(window.Q);
