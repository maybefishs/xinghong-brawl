// world/play.js — 星鴻物語玩法層：道具列、採集、背包／合成／商店、血量。只在進星鴻物語時載入（meta.js），首頁不受影響。
// 道具、配方、採集點、怪物的定義在 js/world/items.js（前後端同一份）；背包數量以伺服器回傳為準（Q.prof：mats＋bag）。
// 採集點的位置由 rules.js nodeAt 決定（前後端同算），被採過的在 W.gone（伺服器事件 e:'n'）。
// town.js 呼叫的鉤子：key(e)、step(dt,t)、draw(list,…)、fx(ctx)、held(ctx,o,x,y)、busy()、changed()、open()、use()、tip()、panel(tab)
window.Q = window.Q || {};
(function (Q) {
  const IT = Q.ITEMS, ITEMS = IT.ITEMS, WR = Q.WR, Wd = Q.town.world, W = Wd.W, me = Wd.me, TS = Wd.TS;
  const $ = (s) => document.querySelector(s);
  const ICONS = Wd.img('art/world/items.png');
  const VFX_HIT = Wd.img('art/world/vfx_hit.png');
  const ITEM_IMS = {};
  const itemImg = (k) => {
    const src = ITEMS[k]?.icon;
    if (!src) return null;
    return ITEM_IMS[src] || (ITEM_IMS[src] = Wd.img(src));
  };
  let NODE_IM, MOB_IM;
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
  function renderHp() {
    const el = $('#town .tbHp');
    el.setAttribute('aria-valuemax', IT.HP);
    el.setAttribute('aria-valuenow', Math.ceil(hp));
    el.querySelector('i').style.width = (hp / IT.HP * 100) + '%';
    el.querySelector('span').textContent = Math.ceil(hp) + '/' + IT.HP;
    el.classList.toggle('low', hp <= IT.HP / 4);
  }

  // ===== 道具列：有的東西依類別排（武器→工具→食物→材料→掉落），最多 8 格；1–8 或點一下切換手上拿的；最後一格開背包 =====
  let held = '', preference = 'auto', actor = '';
  const gearKey = () => 'qsj.loadout.' + actor;
  function saveGear() {
    if (actor) Q.store.set(gearKey(), JSON.stringify({ preference, held }));
  }
  function loadGear(v) {
    if (!me.id) { actor = ''; preference = 'auto'; held = ''; return; }
    if (actor !== me.id) {
      actor = me.id;
      let saved;
      try { saved = JSON.parse(Q.store.get(gearKey()) || 'null'); } catch { /* 損壞的本機設定沿用自動模式 */ }
      held = saved?.held ?? Q.store.get('qsj.held') ?? '';
      preference = saved?.preference ?? 'auto';
    }
    const valid = k => typeof k === 'string' && Object.hasOwn(ITEMS, k) && v[k] > 0;
    if (preference !== 'hand' && !(valid(preference) && ITEMS[preference].atk)) preference = 'auto';
    if (!valid(held) || ITEMS[held].cat === 'vehicle' || ITEMS[held].heal || ITEMS[held].atk) held = '';
  }
  function equip(k) {
    if (k !== 'auto' && k !== 'hand' && !(ITEMS[k]?.atk && have(k))) return;
    preference = k;
    held = '';
    saveGear();
    renderBar();
  }
  const catRank = (k) => IT.CAT_ORDER.indexOf(ITEMS[k].cat);
  function slots() { const v = inv(); return Object.keys(ITEMS).filter((k) => v[k] > 0).sort((a, b) => catRank(a) - catRank(b)).slice(0, 8); }
  let lastRide = '';
  function toggleVehicle(kind) {
    if (!kind) return toast('可到建材商店買車，或從合成頁組裝');
    if (chan) return toast('採集完成後就能上車');
    if (!Wd.ride(me.ride === kind ? '' : kind)) return toast('請確認已連線並重新進入小鎮');
    if (me.ride) { lastRide = kind; held = ''; saveGear(); }
    if (!bagEl.hidden) panel('');
    renderBar();
    toast(me.ride ? '已上車・' + ITEMS[kind].n + '・再點一次下車' : '已下車');
  }
  const selected = k => !!k && k === (me.ride || held || weapon());
  function hold(k) {
    if (!have(k)) return;
    if (IT.VEHICLES.includes(k)) return toggleVehicle(k);
    if (me.ride) { Wd.ride(''); renderBar(); }
    if (ITEMS[k].atk) return equip(selected(k) && preference === k ? 'hand' : k);
    if (ITEMS[k].heal) return eat(k);   // 食物：點一下就吃
    held = held === k ? '' : k; saveGear();
    renderBar(); toast(held ? '手上：' + ITEMS[held].n : ITEMS[weapon()]?.n || '空手');
  }
  const iconStyle = (k) => ITEMS[k].icon ? "background-image:url(" + ITEMS[k].icon + ");background-size:contain" : `background-position:${-(ic(k) % 5) * 32}px ${-Math.floor(ic(k) / 5) * 32}px`;
  const iconHtml = (k) => `<i class="tIc" style="${iconStyle(k)}"></i>`;
  function renderBar() {
    const bar = $('#townBar'), list = slots(), v = inv();
    loadGear(v);
    if (me.ride && !Wd.isTransit?.() && !v[me.ride]) Wd.ride('');
    const P = Q.prof.get();
    $('#townName').textContent = P.nick || Q.CHARS[me.c]?.name || '星鴻物語';
    $('#townCoins').textContent = P.coins ?? 0;
    $('#townCoins').setAttribute('aria-label', '金幣 ' + (P.coins ?? 0));
    $('#townAvatar').style.backgroundPositionY = (-me.c * 48) + 'px';
    const bag = document.createElement('button'); bag.type = 'button'; bag.className = 'tbSlot tbBag'; bag.setAttribute('aria-label', '背包'); bag.title = '背包、合成（桌機按 I）';
    bag.onclick = (e) => { e.stopPropagation(); panel(panelTab && !$('#townBag').hidden ? '' : 'bag'); };
    bar.replaceChildren(...Array.from({ length: 8 }, (_, i) => {
      const k = list[i], b = document.createElement('button');
      b.type = 'button'; b.className = 'tbSlot tbNum' + (selected(k) ? ' on' : '');
      b.setAttribute('aria-pressed', String(selected(k)));
      b.setAttribute('aria-label', k ? `${i + 1}：${ITEMS[k].n} ×${v[k]}${IT.VEHICLES.includes(k) ? (me.ride === k ? '（下車）' : '（上車）') : ITEMS[k].heal ? '（點一下吃）' : ''}` : `${i + 1}：空`);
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
  // 拿對工具（背包裡有就自動選最高階）比較快、拿比較多；鐵礦一定要十字鎬
  const REACH = 1.4;
  const toolFor = (N) => N.tool ? Object.keys(ITEMS).filter((k) => ITEMS[k].tool === N.tool && have(k) > 0).sort((a, b) => (ITEMS[b].tier || 1) - (ITEMS[a].tier || 1))[0] || '' : '';
  const armorFor = (slot) => Object.keys(ITEMS).filter((k) => ITEMS[k].slot === slot && have(k) > 0).sort((a, b) => (ITEMS[b].def || 0) - (ITEMS[a].def || 0))[0] || '';
  const armorDef = () => (ITEMS[armorFor('head')]?.def || 0) + (ITEMS[armorFor('offhand')]?.def || 0);
  const toolSpeed = (k) => !k ? 1 : (ITEMS[k]?.tier || 1) >= 3 ? 0.33 : (ITEMS[k]?.tier || 1) === 2 ? 0.36 : 0.45;
  let target = null, foe = null, chan = null, pops = [], parts = [], flashes = [], hitShake = 0;
  function spawnBurst(x, y, colors, count, spd = 1.8, life = 0.42, size = 3) {
    for (let i = 0; i < count; i++) {
      if (parts.length >= 90) parts.shift();
      const a = Math.random() * Math.PI * 2, sp = spd * (0.45 + Math.random() * 0.85);
      parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.1, g: 5.5, c: colors[(Math.random() * colors.length) | 0], s: size, t: 0, dur: life * (0.7 + Math.random() * 0.5) });
    }
  }
  function spawnFlash(x, y, scale = 1, tint = '') {
    flashes.push({ x, y, scale, tint, t: 0, dur: 0.22 });
  }
  function gatherPalette(k, toolK) {
    const tier = ITEMS[toolK]?.tier || 1;
    if (k === 'tree') return tier >= 3 ? ['#ffe37b', '#6ef3ff', '#b57b42', '#6fa843'] : ['#d9a066', '#9c6234', '#72b046', '#f2d398'];
    if (k === 'rock' || k === 'ore') return tier >= 2 ? ['#fff1a8', '#78e7ff', '#c9d4e0', '#ff9b42'] : ['#cfd6de', '#8a95a3', '#ffe49e', '#ff9e42'];
    if (k === 'grass') return ['#8be05a', '#4ea83b', '#d2f58a', '#ffffff'];
    if (k === 'berry') return ['#ff6b8b', '#ffa4b8', '#68b847', '#fff2c2'];
    return ['#f0d7b8', '#d9a066', '#fff6e0'];
  }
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
    if (chan) {
      const verb = chan.k === 'tree' ? '砍樹中' : (chan.k === 'rock' || chan.k === 'ore') ? '挖礦中' : chan.k === 'grass' ? '割草中' : '採集中';
      return `${verb}：${chan.N.n}${chan.h ? '（' + ITEMS[chan.h].n + '）' : '（徒手）'}…`;
    }
    if (foe) return `${foe.D.n}・${Q.isTouch ? '點「攻擊」' : '按 E／空白鍵攻擊'}${weapon() ? '' : '（做把木劍更好打）'}`;
    if (!target) return '';
    const N = target.N, tk = toolFor(N), need = N.need && !tk;
    return `${N.n}・${need ? '要先做' + ITEMS[N.need].n : (Q.isTouch ? '點「採集」' : '按 E 採集') + (N.tool && !tk ? `（有${ITEMS[Object.keys(ITEMS).find((k) => ITEMS[k].tool === N.tool)].n}更快）` : tk ? `（${ITEMS[tk].n}）` : '')}`;
  }
  function use() {
    if ((foe || target) && me.ride) { Wd.ride(''); renderBar(); }
    if (foe) return attack(foe);
    if (chan || !target) return;
    const N = target.N, tk = toolFor(N);
    if (N.need && !tk) return toast(`要先做出${ITEMS[N.need].n}（打開背包→合成）`);
    if (!Wd.online()) return toast(WR.ERR.offline);
    const dx = target.x + 0.5 - me.x, dy = target.y + 0.5 - me.y;
    me.d = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 0);
    chan = { ...target, h: tk, t: 0, dur: N.t * toolSpeed(tk), beat: -1 };
    me.vx = me.vy = 0;
  }
  function finish(c) {
    spawnBurst(c.x + 0.5, c.y + 0.45, gatherPalette(c.k, c.h), 12, 2.5, 0.55, 3);
    if (c.h) spawnFlash(c.x + 0.5, c.y + 0.4, (ITEMS[c.h]?.tier || 1) >= 3 ? 1.1 : 0.75);
    Q.sfx?.('townGot');
    Wd.op({ op: 'gather', x: c.x, y: c.y, ...(c.h && { h: c.h }) })
      .then((r) => { const g = r.got || {}; pops.push({ x: c.x + 0.5, y: c.y, s: gotText(g), t: 0 }); })
      .catch((e) => toast(ERR(e)));
  }

  // ===== 怪物（客戶端模擬，只算玩家附近 ACT 格內的；打倒由伺服器確認、發掉落，其他人那邊也會消失）=====
  // 生點：rules.js mobAt（決定性）；狀態：閒晃 → 看到玩家追（山豬會蓄力衝撞）→ 離生點太遠或玩家進安全區就回家、回滿血
  const RULE = WR.RULE, ACT = 16, DROP = 22;
  const mobs = new Map();
  const FAR = 11;
  let scanT = 0, swingT = 0, swingFx = 0, hurtCd = 0, kb = null, regenT = 0;
  const free = (x, y) => !W.solid(Math.floor(x), Math.floor(y)) && !WR.safeAt(Math.floor(x), Math.floor(y));   // 怪物不進安全區
  function scanMobs() {
    const cx = Math.floor(me.x), cy = Math.floor(me.y);
    for (let y = cy - ACT; y <= cy + ACT; y++) for (let x = cx - ACT; x <= cx + ACT; x++) {
      const k = W.mob(x, y); if (!k || k[0] === '-') continue;
      const id = x + ',' + y; if (mobs.has(id)) continue;
      const D = IT.MOBS[k];
      mobs.set(id, { id, sx: x, sy: y, k, D, x: x + 0.5, y: y + 0.5, hp: D.hp, st: 'idle', t: Math.random() * 2, d: 1, tx: 0, ty: 0, hurt: 0, cd: 0, an: Math.random() * 4, ph: '', pt: 0, dcd: 0, dx: 0, dy: 0 });
    }
    for (const [id, m] of mobs) if (!m.dead && (Math.hypot(m.x - me.x, m.y - me.y) > DROP || W.mob(m.sx, m.sy)[0] === '-')) mobs.delete(id);   // 走遠了、或被別人打倒
  }
  function stepMob(m, dt) {
    if (m.hurt > 0) m.hurt -= dt;
    if (m.cd > 0) m.cd -= dt;
    if (m.dead) { m.dt = (m.dt || 0) + dt; if (m.dt > 0.5) mobs.delete(m.id); return; }
    const D = m.D, pdx = me.x - m.x, pdy = me.y - m.y, pd = Math.hypot(pdx, pdy) || 0.01;
    const hx = m.sx + 0.5, hy = m.sy + 0.5, home = Math.hypot(m.x - hx, m.y - hy), safe = WR.safeAt(Math.floor(me.x), Math.floor(me.y));
    if (m.st !== 'back' && pd < D.see && !safe && home < RULE.mobLeash && hp > 0) m.st = 'chase';
    else if (m.st === 'chase' && (pd > D.see * 1.6 || safe || home >= RULE.mobLeash || hp <= 0)) { m.st = 'back'; m.ph = ''; }
    let vx = 0, vy = 0, sp = D.spd;
    if (m.st === 'chase') {
      if (pd > 0.5) { vx = pdx / pd; vy = pdy / pd; }   // 貼到就不再往裡擠（不會跟玩家疊在一起）
      if (D.dash) {   // 山豬：靠近時停下來蓄力 0.45 秒（會抖），再朝那個方向衝 0.5 秒
        m.dcd -= dt;
        if (!m.ph && m.dcd <= 0 && pd < D.dash) { m.ph = 'wind'; m.pt = 0.45; m.dx = vx; m.dy = vy; }
        if (m.ph) { m.pt -= dt; if (m.ph === 'wind') { sp = 0; if (m.pt <= 0) { m.ph = 'dash'; m.pt = 0.5; } } else { vx = m.dx; vy = m.dy; sp = D.spd * 3; if (m.pt <= 0) { m.ph = ''; m.dcd = 1.6; } } }
      }
    } else if (m.st === 'back') {
      if (home < 0.3) { m.st = 'idle'; m.hp = D.hp; m.t = 1; } else { vx = (hx - m.x) / home; vy = (hy - m.y) / home; sp *= 1.3; }
    } else {   // 閒晃：生點附近 2.5 格內走走停停
      m.t -= dt;
      if (m.t <= 0) { if (m.tx) { m.tx = 0; m.t = 1 + Math.random() * 2; } else { const a = Math.random() * Math.PI * 2; m.tx = hx + Math.cos(a) * 2.5; m.ty = hy + Math.sin(a) * 2.5; m.t = 3; } }
      if (m.tx) { const ex = m.tx - m.x, ey = m.ty - m.y, e = Math.hypot(ex, ey); if (e < 0.2) m.tx = 0; else { vx = ex / e; vy = ey / e; sp *= 0.45; } }
    }
    if (m.hurt > 0.1) sp = 0;   // 被打到會頓一下
    if (m.sideT > 0) { m.sideT -= dt; const px = -vy * m.side, py = vx * m.side; vx = px * 0.85 + vx * 0.15; vy = py * 0.85 + vy * 0.15; }   // 卡住：往旁邊繞一下
    const ox = m.x, oy = m.y, nx = m.x + vx * sp * dt, ny = m.y + vy * sp * dt;
    if (sp && free(nx, m.y)) m.x = nx; else if (m.ph === 'dash') m.pt = 0;   // 衝撞撞牆就停
    if (sp && free(m.x, ny)) m.y = ny;
    if (sp && m.st !== 'idle' && !(m.sideT > 0) && Math.abs(m.x - ox) + Math.abs(m.y - oy) < sp * dt * 0.2) { m.sideT = 0.6; m.side = Math.random() < 0.5 ? 1 : -1; }   // ponytail: 不做尋路，卡住就側移 0.6 秒；地形複雜再換 A*
    if (sp && (vx || vy)) { m.an += dt * (m.ph === 'dash' ? 14 : 8); if (Math.abs(vx) > 0.2) m.d = vx < 0 ? 1 : 2; }
    // 撞到玩家：防具減傷、扣血、受擊特效與護盾光環、把玩家往外推、短暫無敵
    if (pd < 0.45 + D.w * 0.35 && m.cd <= 0 && hurtCd <= 0 && hp > 0 && !safe) {
      m.cd = 1; hurtCd = 0.8; chan = null;
      const def = armorDef(), dealt = Math.max(1, D.atk - def);
      setHp(hp - dealt); me.hurt = Wd.t() + 0.38; hitShake = 0.18;
      Q.sfx?.(def ? 'townShield' : 'townHurt');
      spawnFlash(me.x, me.y - 0.35, 0.95, def ? '#6be0ff' : '#ff4d4f');
      spawnBurst(me.x, me.y - 0.35, def ? ['#7be3ff', '#ffffff', '#ffd166'] : ['#ff595e', '#ffca3a', '#ffffff'], 10, 2.3, 0.4, 3);
      pops.push({ x: me.x, y: me.y - 0.8, s: '-' + dealt + (def ? ' 盾防' : ''), t: 0.4, c: def ? '#8ae8ff' : '#ff6b6b' });
      kb = { x: pdx / pd * 3.2, y: pdy / pd * 3.2, t: 0.18 };
      if (m.ph === 'dash') { m.ph = ''; m.dcd = 1.6; }
      if (hp <= 0) knockout();
    }
  }
  function knockout() {   // 倒下：不掉東西，回小鎮廣場、血回滿
    toast('你倒下了……被送回星鴻辦公室（東西都還在）');
    if (me.ride) { Wd.ride(''); renderBar(); }
    Wd.send({ t: 'home' }); setHp(IT.HP); kb = null;
    for (const m of mobs.values()) if (m.st === 'chase') { m.st = 'back'; m.ph = ''; }
  }
  // 舊玩家預設自動選最強。指定裝備或卸下時，顯示與戰鬥共用同一個決策。
  function weapon() {
    if (preference === 'hand') return '';
    if (preference !== 'auto' && have(preference)) return preference;
    const v = inv();
    return Object.keys(ITEMS).filter(k => ITEMS[k].atk && v[k] > 0).sort((a,b) => ITEMS[b].atk - ITEMS[a].atk)[0] || '';
  }
  const damage = () => ITEMS[weapon()]?.atk ?? IT.ATK_HAND;
  function mobTarget() {
    let best = null, bd = 1.6;
    const fx = me.d === 1 ? -1 : me.d === 2 ? 1 : 0, fy = me.d === 3 ? -1 : me.d === 0 ? 1 : 0;
    for (const m of mobs.values()) {
      if (m.dead) continue;
      const dx = m.x - me.x, dy = m.y - me.y, d = Math.hypot(dx, dy) - ((dx * fx + dy * fy) > 0 ? 0.4 : 0);
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }
  function attack(m) {
    if (swingT > 0) return;
    swingT = RULE.swingMs / 1000; swingFx = 0.18;
    const wk = weapon(), tier = ITEMS[wk]?.tier || 0;
    const dmg = damage(), dx = m.x - me.x, dy = m.y - me.y, d = Math.hypot(dx, dy) || 1;
    me.d = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 0);
    m.hp -= dmg; m.hurt = 0.24; m.st = 'chase'; m.ph = '';
    for (const s of [0.5, 0.25]) if (free(m.x + dx / d * s, m.y + dy / d * s)) { m.x += dx / d * s; m.y += dy / d * s; break; }   // 打退一點
    spawnFlash(m.x, m.y - 0.35, tier >= 3 ? 1.35 : tier === 2 ? 1.05 : 0.8, tier >= 3 ? '#6ef3ff' : '');
    spawnBurst(m.x, m.y - 0.35, tier >= 3 ? ['#6ef3ff', '#ffe37b', '#ffffff'] : tier === 2 ? ['#ffffff', '#ffe066', '#ff8c42'] : ['#ffffff', '#ffe599', '#d9a066'], tier >= 3 ? 12 : 8, 2.4, 0.38, 3);
    Q.sfx?.('townSlash', { tier });
    pops.push({ x: m.x, y: m.y - 0.7, s: '-' + dmg + (tier >= 3 ? '!' : ''), t: 0.5, c: tier >= 3 ? '#ffdf59' : tier === 2 ? '#a8f0ff' : '#ffffff' });
    if (m.hp > 0) return;
    m.dead = true;
    Q.sfx?.('townKill');
    spawnBurst(m.x, m.y - 0.3, ['#ffdf59', '#ff7b54', '#ffffff'], 14, 2.8, 0.55, 3);
    Wd.op({ op: 'kill', x: m.sx, y: m.sy }).then((r) => pops.push({ x: m.x, y: m.y - 0.4, s: gotText(r.got || {}), t: 0 })).catch((e) => toast(ERR(e)));
  }
  // ===== 背包／合成／商店面板 =====
  let panelTab = '', shopSession = false;
  const bagEl = document.createElement('aside');
  bagEl.id = 'townBag'; bagEl.className = 'townBag'; bagEl.hidden = true; bagEl.setAttribute('role', 'dialog'); bagEl.setAttribute('aria-label', '背包');
  $('#town').append(bagEl);
  bagEl.addEventListener('click', (e) => e.stopPropagation());
  bagEl.addEventListener('pointerdown', (e) => e.stopPropagation());
  function panel(tab) {
    if (tab) {
      Q.map?.close();
      if (Q.build?.isOn()) Q.build.toggle(false);
      Wd.resetInput();
    }
    if (!tab || tab === 'shop') shopSession = tab === 'shop';
    panelTab = tab || '';
    bagEl.hidden = !panelTab;
    if (panelTab) {
      renderPanel();
      bagEl.querySelector('div').scrollTop = 0;
    }
  }
  const SHOP = () => IT.RECIPES.filter((r) => r.at === 'shop'), CRAFT = () => IT.RECIPES.filter((r) => r.at !== 'shop');
  const can = (r) => Object.entries(r.in).every(([k, n]) => have(k) >= n) && !(r.one && Object.keys(r.out).some((k) => have(k) > 0));
  const amt = (k, n) => `<span class="${have(k) >= n ? '' : 'short'}">${k === 'coins' ? '金幣' : ITEMS[k].n} ${n}${k === 'coins' ? '' : `（有 ${have(k)}）`}</span>`;
  function recipeRow(r) {
    const outK = Object.keys(r.out)[0], sell = outK === 'coins', k = sell ? Object.keys(r.in)[0] : outK;
    const how = IT.VEHICLES.includes(k) ? '・' + ITEMS[k].speed + ' 格／秒，' + (Q.isTouch ? '點車上下車' : 'V 上下車') : '';
    const owned = r.one && have(outK) > 0;
    return `<li>${iconHtml(k)}<div><b>${sell ? '賣' + ITEMS[k].n : ITEMS[k].n + (r.out[outK] > 1 ? ' ×' + r.out[outK] : '')}${how}</b>`
      + `<p>${sell ? `換金幣 ${r.out.coins}（有 ${have(k)}）` : Object.entries(r.in).map(([a, n]) => amt(a, n)).join('、')}</p></div>`
      + `<button type="button" data-r="${r.id}" ${can(r) ? '' : 'disabled'}>${owned ? '已經有了' : sell ? '賣' : r.in.coins ? '買' : '做'}</button></li>`;
  }
  const badge = i => '<i class="tjIcon" aria-hidden="true" style="--slot-index:' + i + '"></i>';
  function character(v) {
    const w = weapon();
    const weapons = Object.keys(ITEMS).filter(k => ITEMS[k].atk && v[k]);
    const armors = Object.keys(ITEMS).filter(k => ITEMS[k].def);
    const tools = Object.keys(ITEMS).filter(k => ITEMS[k].tool);
    const rides = IT.ownedVehicles(v);
    const avatar = '<i class="tjActor" style="--actor:' + me.c + '"></i>';
    const choice = (k,label) => '<button type="button" data-equip="' + k + '" aria-pressed="' + (preference === k) + '">' + (ITEMS[k] ? iconHtml(k) : '') + label + '</button>';
    const slot = (k,label) => '<button type="button" data-k="' + k + '" aria-pressed="' + selected(k) + '">' + iconHtml(k) + label + '</button>';
    return '<section class="tjSheet"><div class="tjProfile">' + avatar + '<b class="tjNick"></b>'
      + '<div>' + badge(0) + '生命 <b data-health></b></div>'
      + '<div>' + badge(1) + '攻擊 <b>' + damage() + (armorDef() ? ' / 防 ' + armorDef() : '') + '</b></div>'
      + '<div>' + badge(2) + '移速 <b data-speed></b></div></div>'
      + '<div class="tjGear"><section><h3>' + badge(3) + '戰鬥裝備 <small>' + (ITEMS[w]?.n || '空手') + '</small></h3>'
      + choice('auto','自動最強') + weapons.map(k => choice(k,ITEMS[k].n + ' ' + ITEMS[k].atk)).join('') + choice('hand','空手') + '</section>'
      + '<section><h3>' + badge(4) + '防具與頭飾 <small>持有自動穿戴減傷</small></h3>'
      + armors.map(k => v[k] ? slot(k, ITEMS[k].n + ' +' + ITEMS[k].def + '防') : '<button type="button" data-make="' + k + '">＋' + ITEMS[k].n + '</button>').join('') + '</section>'
      + '<section><h3>' + badge(4) + '採集工具 <small>採集時自動選用最高階</small></h3>'
      + tools.map(k => v[k] ? slot(k,ITEMS[k].n) : '<button type="button" data-make="' + k + '">＋' + ITEMS[k].n + '</button>').join('') + '</section>'
      + '<section><h3>' + badge(5) + '交通 <small>' + (me.ride ? '乘車中' : '步行中') + '</small></h3>'
      + (Wd.isTransit() ? '<button type="button" data-alight>下車</button>' : rides.map(k => slot(k,me.ride === k ? '下車' : ITEMS[k].n)).join('') || '<button type="button" data-make="bike">組裝腳踏車</button>')
      + '</section></div></section>';
  }
  function updateVitals() {
    if (panelTab !== 'gear') return;
    const speed = bagEl.querySelector('[data-speed]');
    const rate = Wd.moveSpeed();
    const label = Number.isFinite(rate) ? Number(rate.toFixed(2)) + ' 格/秒' : '—';
    if (speed && speed.textContent !== label) speed.textContent = label;
    const health = bagEl.querySelector('[data-health]');
    const value = Math.ceil(hp) + '/' + IT.HP;
    if (health && health.textContent !== value) health.textContent = value;
  }
  function passport() {
    const entries = Q.map.journal();
    return '<div class="tjSummary"><b>彰化足跡</b> 已到訪 ' + entries.filter(e => e.visited).length + ' / ' + entries.length + '　<small>紀錄保存在此裝置</small></div>'
      + '<div class="tjTrips">' + entries.map(({place:p, visited, distance, theme, text, effect}) =>
        '<button type="button" data-guide="' + p.id + '"><img alt="" src="art/town/' + p.img + '"><span><small>' + p.area + ' · ' + theme
        + (visited ? '　✓ 已到訪' : '') + '</small><b>' + p.n + '</b>' + text
        + '<strong>' + effect + '　' + distance + ' 格 ↗</strong></span></button>').join('') + '</div>';
  }
  function renderPanel() {
    const v = inv(), P = Q.prof.get(), tabs = [['gear', '角色'], ['bag', '背包'], ['craft', '合成'], ['research', '研究'], ['trips', '足跡'], ...(shopSession ? [['shop', '建材商店']] : [])];
    let body = '';
    if (panelTab === 'gear') body = character(v);
    else if (panelTab === 'trips') body = passport();
    else if (panelTab === 'bag') {
      const ks = Object.keys(ITEMS).filter((k) => v[k] > 0).sort((a, b) => catRank(a) - catRank(b));
      body = `<p class="tbCoins">金幣 ${P.coins || 0}・血 ${Math.ceil(hp)}/${IT.HP}</p>` + (ks.length ? `<ul class="tbGrid">${ks.map((k) => `<li><button type="button" data-k="${k}" title="${ITEMS[k].n}${ITEMS[k].heal ? `（吃：血 +${ITEMS[k].heal}）` : ''}" class="${selected(k) ? 'on' : ''}">${iconHtml(k)}<b>${v[k]}</b><small>${k === me.ride ? '下車' : ITEMS[k].n}</small></button></li>`).join('')}</ul>`
        : '<p class="tbEmpty">背包是空的。走出小鎮採集樹木、石頭、芒草，或玩其他模式賺金幣。</p>');
    } else body = `<ul class="tbList">${(panelTab === 'shop' ? SHOP() : CRAFT()).map(recipeRow).join('')}</ul>`;
    const offset = bagEl.querySelector('div')?.scrollTop || 0;
    bagEl.innerHTML = `<header>${tabs.map(([k, n]) => `<button type="button" data-tab="${k}" class="${k === panelTab ? 'on' : ''}">${n}</button>`).join('')}<button type="button" data-close aria-label="關閉">✕</button></header><div>${body}</div>`;
    bagEl.setAttribute('aria-label', tabs.find(([key]) => key === panelTab)?.[1] || '背包');
    if (panelTab === 'gear') {
      bagEl.querySelector('.tjNick').textContent = $('#townName').textContent;
      updateVitals();
    }
    bagEl.querySelector('div').scrollTop = offset;
  }
  bagEl.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.close !== undefined) return panel('');
    if (b.dataset.tab === 'research') { panel(''); Q.research.open(); return; }
    if (b.dataset.tab) return panel(b.dataset.tab);
    if (b.dataset.equip) return equip(b.dataset.equip);
    if (b.hasAttribute('data-alight')) { Wd.dismount(); panel(''); return; }
    if (b.dataset.guide) return Q.map.guideTo(b.dataset.guide);
    if (b.dataset.make) {
      panel('craft');
      const recipe = CRAFT().find(r => r.out[b.dataset.make]);
      const row = recipe && bagEl.querySelector('[data-r="' + recipe.id + '"]')?.closest('li');
      if (!row) return toast('目前沒有這項配方');
      row.classList.add('tjTarget');
      row.scrollIntoView({block:'center'});
      return;
    }
    if (b.dataset.k) return hold(b.dataset.k);
    if (b.dataset.r) {
      b.disabled = true;
      Wd.op({ op: 'craft', r: b.dataset.r }).then(r => {
        const vehicle = IT.VEHICLES.find(k => r.got?.[k]);
        toast(vehicle ? '取得' + ITEMS[vehicle].n + '・點快捷欄上車' : gotText(r.got) + (r.got.coins ? '' : '・放進背包了'));
      }).catch(er => { toast(ERR(er)); renderPanel(); });
    }
  });

  // ===== 鍵盤：1–8 道具列、空白鍵＝互動／採集、I／Tab 背包、C 合成、Esc 關面板（B 是建造）=====
  function key(e) {
    if (e.type !== 'keydown') return false;
    if (e.code === 'KeyV') {
      if (Wd.isTransit?.()) { Wd.dismount(); return true; }
      const owned = IT.ownedVehicles(inv());
      toggleVehicle(me.ride || (owned.includes(lastRide) ? lastRide : owned[0]));
      return true;
    }
    const n = /^Digit([1-8])$/.exec(e.code);
    if (n) { const k = slots()[+n[1] - 1]; if (k) hold(k); return true; }
    if (e.code === 'KeyP') { panel(bagEl.hidden || panelTab !== 'gear' ? 'gear' : ''); return true; }
    if (e.code === 'KeyI' || e.code === 'Tab') { e.preventDefault(); panel(bagEl.hidden || panelTab !== 'bag' ? 'bag' : ''); return true; }
    if (e.code === 'KeyC') { panel(bagEl.hidden || panelTab !== 'craft' ? 'craft' : ''); return true; }
    if (e.code === 'Escape' && !bagEl.hidden) { panel(''); return true; }
    if (e.code === 'Space') { e.preventDefault(); Wd.act(); return true; }
    return false;
  }

  // ===== 每一張 =====
  // bg＝背景分頁（town.js 每秒推一次、不畫）：怪物停住不動、不會趁你不在打你；回血、採集進度照算
  function step(dt, t, bg) {
    if (!bg && panelTab === 'gear') updateVitals();
    if (chan) {
      chan.t += dt;
      // 每一次揮斧／敲鎬／割草發力節拍觸發木屑、火星或草葉飛散與對應 16-bit 音效
      const beat = Math.floor(chan.t / 0.34);
      if (beat > chan.beat) {
        chan.beat = beat;
        const sfxK = chan.k === 'tree' ? 'townChop' : (chan.k === 'rock' || chan.k === 'ore') ? 'townMine' : chan.k === 'grass' ? 'townCut' : 'townPick';
        Q.sfx?.(sfxK);
        spawnBurst(chan.x + 0.5, chan.y + 0.45, gatherPalette(chan.k, chan.h), chan.h ? 6 : 4, 1.7, 0.36, 2.5);
        if (chan.h && (chan.k === 'rock' || chan.k === 'ore' || (ITEMS[chan.h]?.tier || 1) >= 2)) {
          spawnFlash(chan.x + 0.5, chan.y + 0.4, (ITEMS[chan.h]?.tier || 1) >= 3 ? 0.7 : 0.5);
        }
      }
      if (chan.t >= chan.dur) { const c = chan; chan = null; finish(c); }
    }
    if ((scanT -= dt) <= 0) { scanT = 0.5; scanMobs(); }   // 怪物：只算附近的（距離啟用），每 0.5 秒重新掃生點
    for (const m of mobs.values()) {   // 畫面外（約 11 格外）閒晃的怪物每 0.25 秒才算一次；在追人的照常每張算
      if (bg) break;
      if (m.st === 'idle' && !m.dead && Math.max(Math.abs(m.x - me.x), Math.abs(m.y - me.y)) > FAR) { m.acc = (m.acc || 0) + dt; if (m.acc < 0.25) continue; stepMob(m, m.acc); m.acc = 0; } else stepMob(m, dt);
    }
    if (swingT > 0) swingT -= dt;
    if (swingFx > 0) swingFx -= dt;
    if (hurtCd > 0) hurtCd -= dt;
    if (hitShake > 0) hitShake = Math.max(0, hitShake - dt);
    if (kb) {   // 被撞：往外推一小段（撞牆就停）
      const s = Math.min(dt, kb.t), nx = me.x + kb.x * s, ny = me.y + kb.y * s;   // 3.2 格/秒 × 0.18 秒 ≈ 推開 0.6 格
      if (!Wd.hit(nx, me.y)) me.x = nx; if (!Wd.hit(me.x, ny)) me.y = ny;
      if ((kb.t -= dt) <= 0) kb = null;
    }
    if (hp < IT.HP && WR.safeAt(Math.floor(me.x), Math.floor(me.y)) && (regenT += dt) >= 2) { regenT = 0; setHp(hp + 1); }   // 安全區慢慢回血
    foe = mobTarget();
    target = foe ? null : findTarget();
    pops = pops.filter((p) => (p.t += dt) < 1.4);
    parts = parts.filter((p) => { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; return p.t < p.dur; });
    flashes = flashes.filter((f) => (f.t += dt) < f.dur);
  }
  // 採集點：可視範圍每一格查 W.node（決定性＋記憶），跟角色一起排前後；採過的畫「剩下的」（樹樁、空莓叢）或不畫
  function draw(list, vx0, vy0, vx1, vy1) {
    for (let y = vy0 - 1; y <= vy1 + 1; y++) for (let x = vx0 - 1; x <= vx1 + 1; x++) {
      const n = W.node(x, y); if (!n) continue;
      const gone = n[0] === '-', N = IT.NODES[gone ? n.slice(1) : n], sp = gone ? N.left : N.sp;
      if (sp === undefined) continue;
      NODE_IM ||= Wd.img('art/world/nodes.png');
      if (!Wd.ok(NODE_IM)) continue;
      const shake = chan && chan.x === x && chan.y === y ? Math.sin(chan.t * 40) * 1.5 : 0;
      list.push([y + 0.9, () => ctx().drawImage(NODE_IM, sp * 64, 0, 64, 64, Math.round((x + 0.5) * TS - 32 + shake), (y + 1) * TS - 64 + 2, 64, 64)]);
    }
    if (mobs.size) MOB_IM ||= Wd.img('art/world/mobs.png');
    if (Wd.ok(MOB_IM)) for (const m of mobs.values()) if (m.x > vx0 - 2 && m.x < vx1 + 2 && m.y > vy0 - 2 && m.y < vy1 + 3) list.push([m.y, () => drawMob(ctx(), m)]);
  }
  // 怪物：mobs.png 每列一種（4 格移動＋受擊），圖朝左，朝右時翻；倒下淡出；受傷時頭上有血條
  function drawMob(c, m) {
    const f = m.hurt > 0 || m.dead ? 4 : Math.floor(m.an) % 4, x = Math.round(m.x * TS), y = Math.round(m.y * TS);
    c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(x, y, 10 + m.D.w * 4, 4, 0, 0, Math.PI * 2); c.fill();
    c.save(); c.translate(x + (m.ph === 'wind' ? Math.sin(m.pt * 80) * 1.5 : 0), y);
    if (m.dead) { c.globalAlpha = Math.max(0, 1 - m.dt * 2); c.scale(1 + m.dt, 1 - m.dt); }
    if (m.d === 2) c.scale(-1, 1);
    c.drawImage(MOB_IM, f * 48, m.D.row * 40, 48, 40, -24, -38, 48, 40); c.restore();
    if (m.hp < m.D.hp && !m.dead) { c.fillStyle = '#23222e'; c.fillRect(x - 13, y - 44, 26, 6); c.fillStyle = '#ff6b6b'; c.fillRect(x - 12, y - 43, Math.round(24 * m.hp / m.D.hp), 4); }
  }
  const ctx = () => Wd.canvas().getContext('2d');
  function fx(c) {
    if (foe) {   // 目標怪物：腳下紅圈
      c.save(); c.strokeStyle = 'rgba(255,107,107,.9)'; c.lineWidth = 2; c.setLineDash([4, 4]);
      c.beginPath(); c.ellipse(foe.x * TS, foe.y * TS, 16, 7, 0, 0, Math.PI * 2); c.stroke(); c.restore();
    }
    if (swingFx > 0) {   // 揮擊：依武器等級繪製斬擊光弧（木劍暖白／鐵劍銀光／八卦玄鐵劍青金雙重劍氣）
      const a = [Math.PI / 2, Math.PI, 0, -Math.PI / 2][me.d], k = 1 - swingFx / 0.18;
      const tier = ITEMS[weapon()]?.tier || 0;
      c.save();
      c.lineCap = 'round';
      c.strokeStyle = tier >= 3 ? 'rgba(110,243,255,.95)' : tier === 2 ? 'rgba(220,245,255,.92)' : 'rgba(255,255,255,.88)';
      c.lineWidth = tier >= 3 ? 5 : 3.5;
      c.beginPath(); c.arc(me.rx * TS, me.ry * TS - 12, tier >= 3 ? 25 : 21, a - 1.2 + k * 0.7, a + 0.3 + k * 0.7); c.stroke();
      if (tier >= 3) {
        c.strokeStyle = 'rgba(255,223,89,.85)'; c.lineWidth = 2.5;
        c.beginPath(); c.arc(me.rx * TS, me.ry * TS - 12, 18, a - 1.0 + k * 0.7, a + 0.25 + k * 0.7); c.stroke();
      }
      c.restore();
    }
    if (chan) {   // 砍樹／挖礦／割草揮擊弧光＋讀條
      const phase = (chan.t % 0.34) / 0.34;
      if (phase > 0.45 && phase < 0.82) {
        const a = [Math.PI / 2, Math.PI, 0, -Math.PI / 2][me.d];
        const tier = ITEMS[chan.h]?.tier || 0;
        c.save(); c.lineCap = 'round';
        c.strokeStyle = chan.k === 'grass' ? 'rgba(155,245,120,.85)' : tier >= 3 ? 'rgba(255,227,123,.9)' : chan.h ? 'rgba(255,255,255,.82)' : 'rgba(255,232,168,.65)';
        c.lineWidth = tier >= 3 ? 3.5 : 2.5;
        const r = chan.h ? 18 : 13;
        c.beginPath(); c.arc(me.rx * TS, me.ry * TS - 12, r, a - 0.85, a + 0.65); c.stroke();
        c.restore();
      }
      const x = Math.round(me.rx * TS - 16), y = Math.round(me.ry * TS - 42);
      c.fillStyle = '#23222e'; c.fillRect(x - 2, y - 2, 36, 8); c.fillStyle = '#ffc93c'; c.fillRect(x, y, Math.round(32 * Math.min(1, chan.t / chan.dur)), 4);
    }
    if (target && !chan) {   // 目標採集點：腳下一圈虛線
      c.save(); c.strokeStyle = 'rgba(255,233,168,.9)'; c.lineWidth = 2; c.setLineDash([4, 4]);
      c.beginPath(); c.ellipse((target.x + 0.5) * TS, (target.y + 0.85) * TS, 16, 8, 0, 0, Math.PI * 2); c.stroke(); c.restore();
    }
    // 受擊星爆閃光（高精細像素 VFX）與護盾波紋
    for (const f of flashes) {
      const k = f.t / f.dur, al = Math.max(0, 1 - k), sc = f.scale * (0.7 + k * 0.55);
      const fx = Math.round(f.x * TS), fy = Math.round(f.y * TS);
      c.save(); c.globalAlpha = al;
      if (f.tint) {
        c.strokeStyle = f.tint; c.lineWidth = 2.5;
        c.beginPath(); c.arc(fx, fy, (10 + k * 14) * f.scale, 0, Math.PI * 2); c.stroke();
      }
      if (Wd.ok(VFX_HIT)) {
        const sz = Math.round(34 * sc);
        c.drawImage(VFX_HIT, fx - sz / 2, fy - sz / 2, sz, sz);
      }
      c.restore();
    }
    // 採集木屑／火星／草葉與受擊飛散粒子
    for (const p of parts) {
      c.save(); c.globalAlpha = Math.max(0, 1 - p.t / p.dur);
      c.fillStyle = '#23222e'; c.fillRect(Math.round(p.x * TS - p.s / 2) - 1, Math.round(p.y * TS - p.s / 2) - 1, p.s + 2, p.s + 2);
      c.fillStyle = p.c; c.fillRect(Math.round(p.x * TS - p.s / 2), Math.round(p.y * TS - p.s / 2), p.s, p.s);
      c.restore();
    }
    for (const p of pops) {   // 拿到的東西／傷害數字往上飄
      c.save(); c.globalAlpha = Math.min(1, 1.6 - p.t); c.font = '900 12px system-ui, sans-serif'; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = '#23222e';
      const y = p.y * TS - 8 - p.t * 24; c.strokeText(p.s, p.x * TS, y); c.fillStyle = p.c || '#bff5c8'; c.fillText(p.s, p.x * TS, y); c.restore();
    }
  }

  // 繪製單件道具圖（同時支援 items.png 精靈表與 art/world/gear/*.png 獨立高細節圖）
  function drawItemIcon(c, k, dx, dy, sz) {
    const it = ITEMS[k]; if (!it) return;
    if (it.icon) {
      const im = itemImg(k);
      if (Wd.ok(im)) c.drawImage(im, dx, dy, sz, sz);
    } else if (Wd.ok(ICONS)) {
      const i = ic(k);
      c.drawImage(ICONS, (i % 5) * 32, Math.floor(i / 5) * 32, 32, 32, dx, dy, sz, sz);
    }
  }
  // 角色發力身體前傾偏移（供 town.js drawChar 呼叫，砍樹／挖礦／採集／揮擊更生動）
  function pose() {
    let dx = 0, dy = 0;
    if (chan) {
      const ph = (chan.t % 0.34) / 0.34;
      const thrust = ph > 0.5 ? Math.sin((ph - 0.5) * Math.PI * 2) * 2.5 : -ph * 1.2;
      if (me.d === 1) dx = -thrust; else if (me.d === 2) dx = thrust; else if (me.d === 3) dy = -thrust * 0.7; else dy = thrust * 0.7;
    } else if (swingFx > 0) {
      const thrust = Math.sin((1 - swingFx / 0.18) * Math.PI) * 3;
      if (me.d === 1) dx = -thrust; else if (me.d === 2) dx = thrust; else if (me.d === 3) dy = -thrust * 0.7; else dy = thrust * 0.7;
    }
    return { dx: Math.round(dx), dy: Math.round(dy), shake: hitShake > 0 ? Math.sin(hitShake * 110) * 2.2 : 0 };
  }

  // ===== 畫：手上拿工具／武器（含砍樹、挖礦、割草、徒手採集與揮劍真實動作）＋ 穿戴頭飾與盾牌 =====
  function held_(c, o, x, y) {
    if (o !== me || me.ride) return;
    const left = o.d === 1, headK = armorFor('head'), shieldK = armorFor('offhand');
    // 1. 頭飾（順澤宮冠軍帽）戴在角色頭頂
    if (headK) {
      c.save();
      c.translate(x, y - 27);
      if (left) c.scale(-1, 1);
      drawItemIcon(c, headK, -7, -7, 14);
      c.restore();
    }
    // 2. 副手防具盾牌（木圓盾／彰化鐵盾）
    if (shieldK) {
      c.save();
      c.translate(x + (left ? 7 : -7), y - 10);
      drawItemIcon(c, shieldK, -6, -6, 12);
      c.restore();
    }
    // 3. 徒手採集動作（沒有工具時，雙手交替伸出採摘野莓／香菇）
    if (chan && !chan.h) {
      const ph = Math.sin(chan.t * 16);
      const reachX = o.d === 1 ? -9 : o.d === 2 ? 9 : ph * 3;
      const reachY = o.d === 3 ? -16 : o.d === 0 ? -7 : -11;
      c.save();
      c.fillStyle = '#23222e'; c.beginPath(); c.arc(x + reachX + ph * 2, y + reachY, 3.8, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#f3b78f'; c.beginPath(); c.arc(x + reachX + ph * 2, y + reachY, 2.5, 0, Math.PI * 2); c.fill();
      c.restore();
      return;
    }
    // 4. 工具／武器手持與揮動旋轉動畫
    const item = chan ? chan.h : swingT > 0 ? weapon() : held || weapon();
    if (!item || !/tool|weapon/.test(ITEMS[item].cat)) return;
    let ang = 0, ox = left ? -8 : 8, oy = -12, sz = 18;
    if (chan) {
      const ph = (chan.t % 0.34) / 0.34;
      // 前半段蓄力高舉 (-1.15 rad)，後半段高速劈下 (+0.95 rad)
      const swing = ph < 0.45 ? -1.15 * (ph / 0.45) : -1.15 + 2.15 * ((ph - 0.45) / 0.55);
      ang = swing;
      ox = (left ? -9 : 9) + (left ? -1 : 1) * Math.max(0, swing) * 3.5;
      oy = -14 + swing * 2.5;
      sz = 20;
    } else if (swingFx > 0) {
      const k = 1 - swingFx / 0.18;
      ang = -1.35 + k * 2.5;
      ox = (left ? -10 : 10) + (left ? -2 : 2) * Math.sin(k * Math.PI);
      oy = -13;
      sz = (ITEMS[item]?.tier || 1) >= 3 ? 22 : 19;
    }
    c.save();
    c.translate(x + ox, y + oy);
    if (left) c.scale(-1, 1);
    c.rotate(ang);
    drawItemIcon(c, item, -sz / 2, -sz / 2, sz);
    c.restore();
  }

  $('#townAvatar').onclick = e => {
    e.stopPropagation();
    e.currentTarget.blur();
    if ($('#townIntro').hidden && $('#townTalk').hidden) panel('gear');
  };
  Q.play = {
    resetGear() { actor = ''; },
    discovered(name) {
      if (panelTab === 'trips') renderPanel();
      toast('彰化足跡・初訪' + name);
    },
    isOpen: () => !bagEl.hidden || !!Q.research?.isOpen(),
    action: () => chan ? '採集中' : foe ? '攻擊' : target ? '採集' : '互動',
    key, step, draw, fx, held: held_, pose, busy: () => !!chan, use, tip, panel,
    changed: renderBar, open: () => { lastRide = ''; chan = kb = target = foe = null; pops = []; parts = []; flashes = []; hitShake = 0; scanT = swingT = swingFx = hurtCd = 0; mobs.clear(); panel(''); renderBar(); }, inv, have, hp: () => hp, setHp, mobs, armorDef,
  };
})(window.Q);
