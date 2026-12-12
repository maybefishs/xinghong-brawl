// world/play.js — 星鴻物語玩法層：道具列、採集、背包／合成／商店、血量。只在進星鴻物語時載入（meta.js），首頁不受影響。
// 道具、配方、採集點、怪物的定義在 js/world/items.js（前後端同一份）；背包數量以伺服器回傳為準（Q.prof：mats＋bag）。
// 採集點的位置由 rules.js nodeAt 決定（前後端同算），被採過的在 W.gone（伺服器事件 e:'n'）。
// town.js 呼叫的鉤子：key(e)、step(dt,t)、draw(list,…)、fx(ctx)、held(ctx,o,x,y)、busy()、changed()、open()、use()、tip()、panel(tab)
window.Q = window.Q || {};
(function (Q) {
  const IT = Q.ITEMS, ITEMS = IT.ITEMS, WR = Q.WR, Wd = Q.town.world, W = Wd.W, me = Wd.me, TS = Wd.TS;
  const $ = (s) => document.querySelector(s);
  const ICONS = Wd.img('art/world/items.png'), NODE_IM = Wd.img('art/world/nodes.png');
  const ic = (k) => ITEMS[k].ic;
  const ERR = (e) => WR.ERR[e && e.code] || WR.ERR[e && e.message] || '沒有成功，再試一次';

  // ===== 背包（伺服器的數字）=====
  const inv = () => { const P = Q.prof.get(); return { ...(P.bag || {}), ...(P.mats || {}) }; };
  const have = (k) => (k === 'coins' ? Q.prof.get().coins : inv()[k]) || 0;
  const gotText = (g) => Object.entries(g).map(([k, n]) => (k === 'coins' ? '金幣' : ITEMS[k].n) + ' ' + (n > 0 ? '+' : '') + n).join('、');

  // ===== 血量（只在客戶端；倒下＝回小鎮廣場、不掉東西）=====
  let hp = +(Q.store.get('qsj.hp') || IT.HP);
  if (!(hp > 0 && hp <= IT.HP)) hp = IT.HP;
  function setHp(v) { hp = Math.max(0, Math.min(IT.HP, v)); Q.store.set('qsj.hp', String(hp)); renderHp(); }
  function renderHp() { const el = $('#townBar .tbHp'); if (!el) return; el.querySelector('i').style.width = (hp / IT.HP * 100) + '%'; el.querySelector('span').textContent = `${Math.ceil(hp)}/${IT.HP}`; el.classList.toggle('low', hp <= IT.HP / 4); }

  // ===== 道具列：有的東西依類別排（武器→工具→食物→材料→掉落），最多 8 格；1–8 或點一下切換手上拿的；最後一格開背包 =====
  let held = Q.store.get('qsj.held') || '';
  const catRank = (k) => IT.CAT_ORDER.indexOf(ITEMS[k].cat);
  function slots() { const v = inv(); return Object.keys(ITEMS).filter((k) => v[k] > 0).sort((a, b) => catRank(a) - catRank(b)).slice(0, 8); }
  function hold(k) {
    if (ITEMS[k].heal) return eat(k);   // 食物：點一下就吃
    held = held === k ? '' : k; Q.store.set('qsj.held', held);
    renderBar(); toast(held ? '手上：' + ITEMS[held].n : '空手');
  }
  const iconStyle = (k) => `background-position:${-(ic(k) % 5) * 32}px ${-Math.floor(ic(k) / 5) * 32}px`;
  const iconHtml = (k) => `<i class="tIc" style="${iconStyle(k)}"></i>`;
  function renderBar() {
    const bar = $('#townBar'), list = slots(), v = inv();
    if (held && !v[held]) held = '';
    const hpEl = document.createElement('div'); hpEl.className = 'tbHp'; hpEl.title = '血量'; hpEl.innerHTML = '<b>HP</b><em><i></i></em><span></span>';
    const bag = document.createElement('button'); bag.type = 'button'; bag.className = 'tbSlot tbBag'; bag.textContent = '背包'; bag.title = '背包、合成（桌機按 I）';
    bag.onclick = (e) => { e.stopPropagation(); panel(panelTab && !$('#townBag').hidden ? '' : 'bag'); };
    bar.replaceChildren(hpEl, ...Array.from({ length: 8 }, (_, i) => {
      const k = list[i], b = document.createElement('button');
      b.type = 'button'; b.className = 'tbSlot tbNum' + (k && k === held ? ' on' : '');
      b.setAttribute('aria-label', k ? `${i + 1}：${ITEMS[k].n} ×${v[k]}${ITEMS[k].heal ? '（點一下吃）' : ''}` : `${i + 1}：空`);
      b.innerHTML = `<small>${i + 1}</small>` + (k ? iconHtml(k) + `<b>${v[k] > 1 ? v[k] : ''}</b>` : '');
      b.onclick = (e) => { e.stopPropagation(); if (k) hold(k); };
      return b;
    }), bag);
    renderHp();
    if (!$('#townBag').hidden) renderPanel();
  }
  let toastT = 0;
  function toast(s) { const el = $('#townToast'); el.textContent = s; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 1800); }

  // ===== 吃東西：伺服器扣一個 → 回血 =====
  let eating = false;
  function eat(k) {
    if (eating) return;
    if (hp >= IT.HP) return toast('現在不餓（血是滿的）');
    eating = true;
    Wd.op({ op: 'eat', k }).then((r) => { setHp(hp + (r.heal || ITEMS[k].heal)); toast(`吃了${ITEMS[k].n}，血 +${r.heal || ITEMS[k].heal}`); })
      .catch((e) => toast(ERR(e))).finally(() => { eating = false; });
  }

  // ===== 採集：站在採集點旁邊按 E／互動（空白鍵也可以）→ 讀條 → 伺服器確認、發材料 =====
  // 拿對工具（背包裡有就自動用）比較快、拿比較多；鐵礦一定要十字鎬
  const REACH = 1.4;
  const toolFor = (N) => N.tool ? Object.keys(ITEMS).find((k) => ITEMS[k].tool === N.tool && have(k) > 0) || '' : '';
  let target = null, chan = null, pops = [];
  function findTarget() {
    let best = null, bd = REACH;
    const fx = me.d === 1 ? -1 : me.d === 2 ? 1 : 0, fy = me.d === 3 ? -1 : me.d === 0 ? 1 : 0;
    for (let y = Math.floor(me.y - 2); y <= me.y + 2; y++) for (let x = Math.floor(me.x - 2); x <= me.x + 2; x++) {
      const n = W.node(x, y); if (!n || n[0] === '-') continue;
      const dx = x + 0.5 - me.x, dy = y + 0.5 - me.y, d = Math.hypot(dx, dy) - ((dx * fx + dy * fy) > 0 ? 0.3 : 0);   // 面向的那個優先
      if (d < bd) { bd = d; best = { x, y, k: n, N: IT.NODES[n] }; }
    }
    return best;
  }
  function tip() {
    if (chan) return `採集中：${chan.N.n}…`;
    if (!target) return '';
    const N = target.N, tk = toolFor(N), need = N.need && !tk;
    return `${N.n}・${need ? '要先做' + ITEMS[N.need].n : (Q.isTouch ? '點「互動」採集' : '按 E 採集') + (N.tool && !tk ? `（有${ITEMS[Object.keys(ITEMS).find((k) => ITEMS[k].tool === N.tool)].n}更快）` : '')}`;
  }
  function use() {
    if (chan || !target) return;
    const N = target.N, tk = toolFor(N);
    if (N.need && !tk) return toast(`要先做出${ITEMS[N.need].n}（打開背包→合成）`);
    if (!Wd.online()) return toast(WR.ERR.offline);
    chan = { ...target, h: tk, t: 0, dur: N.t * (tk ? 0.45 : 1) };
    me.vx = me.vy = 0;
  }
  function finish(c) {
    Wd.op({ op: 'gather', x: c.x, y: c.y, ...(c.h && { h: c.h }) })
      .then((r) => { const g = r.got || {}; pops.push({ x: c.x + 0.5, y: c.y, s: gotText(g), t: 0 }); })
      .catch((e) => toast(ERR(e)));
  }

  // ===== 背包／合成／商店面板 =====
  let panelTab = '';
  const bagEl = document.createElement('aside');
  bagEl.id = 'townBag'; bagEl.className = 'townBag'; bagEl.hidden = true; bagEl.setAttribute('role', 'dialog'); bagEl.setAttribute('aria-label', '背包');
  $('#town').append(bagEl);
  bagEl.addEventListener('click', (e) => e.stopPropagation());
  bagEl.addEventListener('pointerdown', (e) => e.stopPropagation());
  function panel(tab) {
    panelTab = tab || '';
    bagEl.hidden = !panelTab;
    if (panelTab) renderPanel();
  }
  const SHOP = () => IT.RECIPES.filter((r) => r.at === 'shop'), CRAFT = () => IT.RECIPES.filter((r) => r.at !== 'shop');
  const can = (r) => Object.entries(r.in).every(([k, n]) => have(k) >= n) && !(r.one && Object.keys(r.out).some((k) => have(k) > 0));
  const amt = (k, n) => `<span class="${have(k) >= n ? '' : 'short'}">${k === 'coins' ? '金幣' : ITEMS[k].n} ${n}${k === 'coins' ? '' : `（有 ${have(k)}）`}</span>`;
  function recipeRow(r) {
    const outK = Object.keys(r.out)[0], sell = outK === 'coins', k = sell ? Object.keys(r.in)[0] : outK;
    const owned = r.one && have(outK) > 0;
    return `<li>${iconHtml(k)}<div><b>${sell ? '賣' + ITEMS[k].n : ITEMS[k].n + (r.out[outK] > 1 ? ' ×' + r.out[outK] : '')}</b>`
      + `<p>${sell ? `換金幣 ${r.out.coins}（有 ${have(k)}）` : Object.entries(r.in).map(([a, n]) => amt(a, n)).join('、')}</p></div>`
      + `<button type="button" data-r="${r.id}" ${can(r) ? '' : 'disabled'}>${owned ? '已經有了' : sell ? '賣' : r.in.coins ? '買' : '做'}</button></li>`;
  }
  function renderPanel() {
    const v = inv(), P = Q.prof.get(), tabs = [['bag', '背包'], ['craft', '合成'], ...(panelTab === 'shop' ? [['shop', '建材商店']] : [])];
    let body = '';
    if (panelTab === 'bag') {
      const ks = Object.keys(ITEMS).filter((k) => v[k] > 0).sort((a, b) => catRank(a) - catRank(b));
      body = `<p class="tbCoins">金幣 ${P.coins || 0}・血 ${Math.ceil(hp)}/${IT.HP}</p>` + (ks.length ? `<ul class="tbGrid">${ks.map((k) => `<li><button type="button" data-k="${k}" title="${ITEMS[k].n}${ITEMS[k].heal ? `（吃：血 +${ITEMS[k].heal}）` : ''}" class="${k === held ? 'on' : ''}">${iconHtml(k)}<b>${v[k]}</b><small>${ITEMS[k].n}</small></button></li>`).join('')}</ul>`
        : '<p class="tbEmpty">背包是空的。走出小鎮採集樹木、石頭、芒草，或玩其他模式賺金幣。</p>');
    } else body = `<ul class="tbList">${(panelTab === 'shop' ? SHOP() : CRAFT()).map(recipeRow).join('')}</ul>`;
    bagEl.innerHTML = `<header>${tabs.map(([k, n]) => `<button type="button" data-tab="${k}" class="${k === panelTab ? 'on' : ''}">${n}</button>`).join('')}<button type="button" data-close aria-label="關閉">✕</button></header><div>${body}</div>`;
  }
  bagEl.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.close !== undefined) return panel('');
    if (b.dataset.tab) return panel(b.dataset.tab);
    if (b.dataset.k) return hold(b.dataset.k);
    if (b.dataset.r) {
      b.disabled = true;
      Wd.op({ op: 'craft', r: b.dataset.r }).then((r) => toast(gotText(IT.RECIPE[b.dataset.r].out) + (r.got && r.got.coins ? '' : '・放進背包了'))).catch((er) => { toast(ERR(er)); renderPanel(); });
    }
  });

  // ===== 鍵盤：1–8 道具列、空白鍵＝互動／採集、I／Tab 背包、C 合成、Esc 關面板（B 是建造）=====
  function key(e) {
    if (e.type !== 'keydown') return false;
    const n = /^Digit([1-8])$/.exec(e.code);
    if (n) { const k = slots()[+n[1] - 1]; if (k) hold(k); return true; }
    if (e.code === 'KeyI' || e.code === 'Tab') { e.preventDefault(); panel(bagEl.hidden || panelTab !== 'bag' ? 'bag' : ''); return true; }
    if (e.code === 'KeyC') { panel(bagEl.hidden || panelTab !== 'craft' ? 'craft' : ''); return true; }
    if (e.code === 'Escape' && !bagEl.hidden) { panel(''); return true; }
    if (e.code === 'Space') { e.preventDefault(); Wd.act(); return true; }
    return false;
  }

  // ===== 每一張 =====
  function step(dt) {
    if (chan) { chan.t += dt; if (chan.t >= chan.dur) { const c = chan; chan = null; finish(c); } }
    target = findTarget();
    pops = pops.filter((p) => (p.t += dt) < 1.4);
  }
  // 採集點：可視範圍每一格查 W.node（決定性＋記憶），跟角色一起排前後；採過的畫「剩下的」（樹樁、空莓叢）或不畫
  function draw(list, vx0, vy0, vx1, vy1) {
    if (!Wd.ok(NODE_IM)) return;
    for (let y = vy0 - 1; y <= vy1 + 1; y++) for (let x = vx0 - 1; x <= vx1 + 1; x++) {
      const n = W.node(x, y); if (!n) continue;
      const gone = n[0] === '-', N = IT.NODES[gone ? n.slice(1) : n], sp = gone ? N.left : N.sp;
      if (sp === undefined) continue;
      const shake = chan && chan.x === x && chan.y === y ? Math.sin(chan.t * 40) * 1.5 : 0;
      list.push([y + 0.9, () => ctx().drawImage(NODE_IM, sp * 64, 0, 64, 64, Math.round((x + 0.5) * TS - 32 + shake), (y + 1) * TS - 64 + 2, 64, 64)]);
    }
  }
  const ctx = () => Wd.canvas().getContext('2d');
  function fx(c) {
    if (target && !chan) {   // 目標採集點：腳下一圈虛線
      c.save(); c.strokeStyle = 'rgba(255,233,168,.9)'; c.lineWidth = 2; c.setLineDash([4, 4]);
      c.beginPath(); c.ellipse((target.x + 0.5) * TS, (target.y + 0.85) * TS, 16, 8, 0, 0, Math.PI * 2); c.stroke(); c.restore();
    }
    if (chan) {   // 讀條：角色頭上
      const x = Math.round(me.rx * TS - 16), y = Math.round(me.ry * TS - 40);
      c.fillStyle = '#23222e'; c.fillRect(x - 2, y - 2, 36, 8); c.fillStyle = '#ffc93c'; c.fillRect(x, y, Math.round(32 * Math.min(1, chan.t / chan.dur)), 4);
    }
    for (const p of pops) {   // 拿到的東西往上飄
      c.save(); c.globalAlpha = Math.min(1, 1.6 - p.t); c.font = '900 12px system-ui, sans-serif'; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = '#23222e';
      const y = p.y * TS - 8 - p.t * 24; c.strokeText(p.s, p.x * TS, y); c.fillStyle = '#bff5c8'; c.fillText(p.s, p.x * TS, y); c.restore();
    }
  }

  // ===== 畫：手上拿工具／武器時，圖示畫在角色手邊（朝左右時跟著翻）=====
  function held_(c, o, x, y) {
    if (o !== me || !held || !Wd.ok(ICONS) || !/tool|weapon/.test(ITEMS[held].cat)) return;
    const i = ic(held), sx = (i % 5) * 32, sy = Math.floor(i / 5) * 32, left = o.d === 1;
    c.save(); c.translate(x + (left ? -7 : 7), y - 12 + (chan ? Math.sin(chan.t * 20) * 2 : 0)); if (left) c.scale(-1, 1);
    c.drawImage(ICONS, sx, sy, 32, 32, -8, -8, 16, 16); c.restore();
  }

  Q.play = {
    key, step, draw, fx, held: held_, busy: () => !!chan, use, tip, panel,
    changed: renderBar, open: () => { chan = null; panel(''); renderBar(); }, inv, have, hp: () => hp, setHp,
  };
})(window.Q);
