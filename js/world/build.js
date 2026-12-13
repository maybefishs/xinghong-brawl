// world/build.js — 星鴻物語建造模式：放置／移動／翻轉／拆除／設定功能／鋪地形／土地（認領、命名、用途、授權）／復原。
// 只負責介面：能不能做由 js/world/rules.js 預先判斷（預覽紅綠框），真正寫入一律由伺服器驗證（relay-worker/town.js），失敗就顯示原因。
window.Q = window.Q || {};
(function (Q) {
  const T = Q.town.world, WR = Q.WR, W = T.W, DEFS = T.DEFS, TS = T.TS;
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const CATS = Q.WORLD_ASSETS.cats || {};
  const TOOLS = [['place', '放置'], ['move', '移動'], ['rot', '翻轉'], ['del', '拆除'], ['set', '設定'], ['paint', '鋪地'], ['lot', '土地']];
  const FN_LABEL = { text: '文字', on: '開燈', to: '通往', title: '店名' };
  const PORTAL_N = { brawl: '星鴻快打', kart: '玩命關頭', pop: '星鴻爆爆樂', codex: '星鴻圖鑑', lb: '排行' };
  const panel = $('#townBuild'), err = (e) => WR.ERR[e.code || e.message] || '失敗了：' + (e.code || e.message);
  let on = false, tool = 'place', cat = Object.keys(CATS)[0], pick = null, flip = 0, paintK = 'grass', hover = null, sel = null, lotAt = null;
  let alt = Q.store.get('qsj.buildAlt') === '1';   // 付款路線：金幣（快）／材料（採集、合成、掉落），有材料價的素材才看得到差別

  function toggle(v = !on) {
    if (v && (T.inRoom?.() || T.isTransit?.())) return;
    if (v) { Q.map?.close(); Q.play?.panel(''); T.resetInput(); }
    on = v; panel.hidden = !on; document.body.classList.toggle('townBuilding', on); $('#townBuildBtn').classList.toggle('on', on);
    hover = sel = null; if (on) render();
  }
  const msg = (s, bad) => { const m = $('#tbMsg'); m.textContent = s || ''; m.classList.toggle('bad', !!bad); };
  function wal() {
    const P = Q.prof.get(), m = P.mats || {};
    const b = P.bag || {};
    $('#tbWal').textContent = `金幣 ${P.coins || 0}・木 ${m.wood || 0}・石 ${m.stone || 0}・磚 ${m.brick || 0}・板 ${b.plank || 0}・繩 ${b.rope || 0}`;
  }
  const chip = (txt, act, f) => { const b = el('button', 'chip' + (act ? ' on' : ''), txt); b.type = 'button'; b.onclick = (e) => { e.stopPropagation(); f(); }; return b; };
  function render() {
    const offset = panel.querySelector('.tbCats')?.scrollLeft || 0, toolOffset = $('#tbTools').scrollLeft;
    $('#tbTools').replaceChildren(...TOOLS.map(([k, n]) => chip(n, tool === k, () => { tool = k; sel = null; lotAt = null; render(); })), chip('復原', false, undo));
    $('#tbTools').scrollLeft = toolOffset;
    const box = $('#tbBody'); box.replaceChildren(); $('#tbEdit').hidden = true;
    if (tool === 'place') {
      box.append(el('div', 'chips tbCats', null));
      box.firstChild.replaceChildren(...Object.entries(CATS).map(([k, n]) => chip(n, cat === k, () => { cat = k; render(); })), chip(flip ? '左右翻轉：開' : '左右翻轉：關', flip, () => { flip ^= 1; render(); }),
        chip(alt ? '付款：材料' : '付款：金幣', alt, () => { alt = !alt; Q.store.set('qsj.buildAlt', alt ? '1' : ''); render(); msg(alt ? '用材料蓋：有材料價的素材扣材料（採集、合成、怪物掉落）' : '用金幣蓋（玩其他模式賺的）'); }));
      box.firstChild.scrollLeft = offset;
      const grid = el('div', 'tbItems');
      for (const d of Object.values(DEFS)) {
        if (d.off || (d.cat || 'furn') !== cat) continue;
        const b = el('button', 'tbItem' + (pick === d.id ? ' on' : '')); b.type = 'button';
        const i = el('img'); i.src = d.img; i.alt = '';
        b.append(i, el('b', null, d.name), el('small', null, WR.costShort(WR.costOf(d, alt)) + (d.pub ? '・公共' : '')));
        b.onclick = () => { pick = d.id; render(); msg(`點地面放「${d.name}」${d.pub ? '（小鎮公共土地也能放）' : '（要放在自己的地上）'}`); };
        grid.append(b);
      }
      box.append(grid);
    } else if (tool === 'paint') {
      const c = el('div', 'chips');
      for (const [k, p] of Object.entries(WR.PAINT)) c.append(chip(`${p.n}（${WR.costText(p.cost)}）`, paintK === k, () => { paintK = k; render(); }));
      c.append(chip('恢復原樣', paintK === 'base', () => { paintK = 'base'; render(); }));
      box.append(c, el('p', 'tbHint', '在自己的地上按住拖曳就能一路鋪過去。'));
    } else if (tool === 'lot') lotPanel(box);
    else box.append(el('p', 'tbHint', { move: '點自己的東西選起來，再點新位置。', rot: '點自己的東西左右翻轉。', del: `點自己的東西拆掉：5 分鐘內全額退回，之後退一半。`, set: '點自己的東西改名字、改功能設定（告示牌文字、燈、傳送門…）。' }[tool]));
    wal();
  }

  // ===== 土地 =====
  function lotPanel(box) {
    if (!lotAt) return box.append(el('p', 'tbHint', `點地面看那塊地（${WR.LOT}×${WR.LOT} 格）。小鎮外的荒地可以認領：${WR.costText(WR.RULE.claimCost)}，每人最多 ${WR.RULE.maxLots} 塊。`));
    const [lx, ly] = lotAt, L = W.lot(lx, ly), me = T.me.id, h = el('div', 'tbLot');
    h.append(el('b', null, `土地 ${lx},${ly}`));
    if (WR.isPublicLot(lx, ly)) h.append(el('p', null, '中心小鎮的公共土地：可以擺公共設施（長椅、路燈、樹、攤位、橋…），只能動自己放的東西。'));
    else if (!L) {
      h.append(el('p', null, WR.lotInside(lx, ly) ? '無主荒地。' : '世界邊緣，不能認領。'));
      if (WR.lotInside(lx, ly)) h.append(chip(`認領（${WR.costText(WR.RULE.claimCost)}）`, false, () => run({ op: 'claim', lx, ly }, '認領成功！現在可以在這塊地上蓋東西了')));
    } else if (L.ow !== me) h.append(el('p', null, `地主：${T.nick(L.ow)}${L.n ? '・' + L.n : ''}${L.use ? '・' + L.use : ''}` + (L.co.includes(me) ? '。你被授權可以在這裡蓋。' : '')));
    else {
      const n = el('input'); n.maxLength = 12; n.value = L.n; n.placeholder = '幫這塊地取名字（12 字內）';
      const u = el('select'); for (const x of WR.USES) { const o = el('option', null, x || '（用途）'); o.value = x; o.selected = x === L.use; u.append(o); }
      h.append(el('p', null, '這是你的地。'), n, u, chip('儲存名稱與用途', false, () => run({ op: 'lot', lx, ly, n: n.value, use: u.value }, '存好了')));
      const co = el('div', 'chips');
      for (const id of L.co) co.append(chip(`取消授權：${T.nick(id)}`, false, () => run({ op: 'lot', lx, ly, rm: id }, '已取消授權')));
      const s = el('select'); s.append(el('option', null, '（選一位線上玩家）'));
      for (const [id, o] of T.others) if (!L.co.includes(id)) { const op = el('option', null, o.n || id); op.value = id; s.append(op); }
      h.append(el('p', null, `授權別人一起蓋（最多 ${WR.RULE.maxCo} 人）：`), co, s, chip('授權', false, () => s.value && s.selectedIndex > 0 && run({ op: 'lot', lx, ly, add: s.value }, '已授權')),
        chip('放棄這塊地', false, () => run({ op: 'unclaim', lx, ly }, '已放棄（5 分鐘內全額退回，之後退一半）')));
    }
    box.append(h);
  }

  // ===== 動作 =====
  async function run(o, ok) {
    try { const r = await T.op(o); msg(typeof ok === 'function' ? ok(r) : ok); if (tool === 'lot') render(); else wal(); return r; }
    catch (e) { msg(err(e), true); }
  }
  const undo = () => run({ op: 'undo' }, (r) => '已復原上一步（' + ({ place: '放置', del: '拆除', move: '移動', rot: '翻轉', set: '設定', paint: '鋪地', claim: '認領', unclaim: '放棄土地', lot: '土地設定' }[r.undid] || r.undid) + '）');
  const objAt = (x, y) => { const o = W.occ(x, y, 'main') || W.occ(x, y, 'floor'); return o && o.id ? o : null; };
  const anchor = (d, x, y) => [x - Math.floor(((d.w || 1) - 1) / 2), y - ((d.h || 1) - 1)];   // 游標在占地下緣中間
  function mineObj(x, y) {
    const o = objAt(x, y);
    if (!o) { msg('這裡沒有玩家放的東西', true); return null; }
    if (!WR.canEdit(W, T.me.id, o)) { msg(`這是 ${T.nick(o.ow)} 放的，你不能動`, true); return null; }
    return o;
  }
  function click(x, y) {
    if (tool === 'place') {
      if (!pick) return msg('先在下面選一個素材', true);
      const d = DEFS[pick], [ax, ay] = anchor(d, x, y);
      return run({ op: 'place', d: pick, x: ax, y: ay, r: flip, ...(alt && d.alt && { alt: 1 }) }, `放好了「${d.name}」（${WR.costText(WR.costOf(d, alt))}）`);
    }
    if (tool === 'move') {
      if (!sel) { const o = mineObj(x, y); if (o) { sel = o; msg(`選好「${o.n || DEFS[o.d].name}」，點新位置`); } return; }
      const [ax, ay] = anchor(DEFS[sel.d], x, y), o = sel; sel = null;
      return run({ op: 'move', id: o.id, x: ax, y: ay }, '移好了');
    }
    if (tool === 'lot') { lotAt = WR.lotOf(x, y); return render(); }
    if (tool === 'paint') return;
    const o = mineObj(x, y); if (!o) return;
    if (tool === 'rot') return run({ op: 'rot', id: o.id }, '翻好了');
    if (tool === 'set') return edit(o);
    if (tool === 'del') {
      const back = Date.now() - o.at < WR.RULE.undoMs ? o.pd : WR.scale(o.pd, WR.RULE.refundRate);
      return run({ op: 'del', id: o.id }, `拆掉了，退回 ${WR.costText(back)}`);
    }
  }
  // 設定：名稱＋這個素材的功能元件欄位（欄位格式由 rules.js 的 FN 決定）
  function edit(o) {
    if (!on) toggle(true);
    tool = 'set'; render();
    const d = DEFS[o.d], f = $('#tbEdit'), rows = [];
    f.replaceChildren(el('b', null, `設定：${d.name}`)); f.hidden = false;
    const n = el('input'); n.maxLength = 12; n.value = o.n; n.placeholder = '自訂名稱（12 字內，可空白）'; f.append(n);
    for (const fn of d.fn || []) for (const [k, ty] of Object.entries(WR.FN[fn.type].data || {})) {
      const lab = el('label', null, FN_LABEL[k] || k); let inp;
      if (ty === 'b') { inp = el('input'); inp.type = 'checkbox'; inp.checked = !!o.dt[k]; }
      else if (Array.isArray(ty)) { inp = el('select'); for (const v of ty) { const op = el('option', null, PORTAL_N[v] || v); op.value = v; op.selected = o.dt[k] === v; inp.append(op); } }
      else { inp = el(+ty.slice(1) > 40 ? 'textarea' : 'input'); inp.maxLength = +ty.slice(1); inp.value = o.dt[k] || ''; }
      lab.append(inp); f.append(lab); rows.push([k, ty, inp]);
    }
    const b = el('button', 'chip on', '儲存'); b.type = 'submit'; f.append(b);
    f.onsubmit = (e) => {
      e.preventDefault(); const dt = {};
      for (const [k, ty, inp] of rows) dt[k] = ty === 'b' ? inp.checked : inp.value;
      run({ op: 'set', id: o.id, n: n.value, ...(rows.length && { dt }) }, '設定好了').then((r) => { if (r) f.hidden = true; });
    };
  }

  // ===== 滑鼠／觸控：在地圖上點 =====
  const cv = T.canvas();
  const cellAt = (e) => { const r = cv.getBoundingClientRect(), k = cv.width / r.width, c = T.cam(), z = TS * c.S; return [Math.floor(((e.clientX - r.left) * k + c.ox) / z), Math.floor(((e.clientY - r.top) * k + c.oy) / z)]; };
  let painting = null, paintT = 0;
  function flushPaint() {
    if (!painting || !painting.size) return;
    const c = [...painting].slice(0, WR.RULE.paintMax).map((s) => s.split(',').map(Number)); for (const s of c) painting.delete(s.join(','));
    run({ op: 'paint', k: paintK, c }, `鋪好了 ${c.length} 格`);
  }
  const addPaint = (x, y) => { const e = WR.canPaint(W, T.me.id, x, y, paintK); if (e) return msg(WR.ERR[e], true); painting.add(x + ',' + y); if (painting.size >= WR.RULE.paintMax) flushPaint(); };
  cv.addEventListener('pointermove', (e) => {
    if (!on) return; hover = cellAt(e);
    if (painting && e.buttons) addPaint(...hover);
    if (performance.now() - paintT > 400) { paintT = performance.now(); flushPaint(); }
  });
  cv.addEventListener('pointerdown', (e) => {
    if (!on || e.button > 0) return;
    hover = cellAt(e);
    if (tool === 'paint') { painting = new Set(); addPaint(...hover); return; }
    click(...hover);
  });
  addEventListener('pointerup', () => { if (painting) { flushPaint(); painting = null; } });
  addEventListener('keydown', (e) => { if (on && e.code === 'KeyR' && !e.target.closest?.('input, textarea, select')) { flip ^= 1; if (tool === 'place') render(); } });

  // ===== 畫在地圖上：土地範圍（自己的綠、授權的黃、別人的紅）、游標預覽（能放綠框、不能放紅框）=====
  function under(ctx) {
    if (!on) return;
    const L = WR.LOT * TS, me = T.me.id;
    for (const [k, l] of W.lots) {
      const [lx, ly] = k.split(',').map(Number);
      const c = l.ow === me ? '80,230,120' : l.co.includes(me) ? '255,210,80' : '255,90,90';
      ctx.fillStyle = `rgba(${c},.28)`; ctx.fillRect(lx * L, ly * L, L, L);
      ctx.strokeStyle = `rgba(${c},.9)`; ctx.lineWidth = 2; ctx.strokeRect(lx * L + 1, ly * L + 1, L - 2, L - 2);
    }
    if (hover) {   // 游標附近的地界線
      const [hx, hy] = WR.lotOf(...hover);
      ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) ctx.strokeRect((hx + i) * L + 0.5, (hy + j) * L + 0.5, L - 1, L - 1);
      ctx.setLineDash([]);
    }
    const M = Q.TOWN_MAP; ctx.strokeStyle = 'rgba(120,190,255,.7)'; ctx.lineWidth = 2; ctx.strokeRect(0, 0, M.w * TS, M.h * TS);
  }
  let lastWhy = '';
  function over(ctx) {
    if (!on || !hover) return;
    const [x, y] = hover, me = T.me.id, box = (x0, y0, w, h, good) => { ctx.strokeStyle = good ? '#5dff8a' : '#ff5d5d'; ctx.lineWidth = 2; ctx.strokeRect(x0 * TS + 1, y0 * TS + 1, w * TS - 2, h * TS - 2); };
    let why = '';
    if (tool === 'place' && pick) {
      const d = DEFS[pick], [ax, ay] = anchor(d, x, y);
      why = WR.canPlace(W, d, ax, ay, me);
      T.drawObj({ id: -1, d: pick, x: ax, y: ay, r: flip, dt: {} }, 0.6); box(ax, ay, d.w || 1, d.h || 1, !why);
    } else if (tool === 'move' && sel) {
      const d = DEFS[sel.d], [ax, ay] = anchor(d, x, y);
      why = WR.canPlace(W, d, ax, ay, me, sel.id);
      T.drawObj({ ...sel, x: ax, y: ay }, 0.6); box(ax, ay, d.w || 1, d.h || 1, !why);
    } else if (tool === 'paint') { why = WR.canPaint(W, me, x, y, paintK); box(x, y, 1, 1, !why); }
    else if (tool === 'lot') { const [lx, ly] = WR.lotOf(x, y); box(lx * WR.LOT, ly * WR.LOT, WR.LOT, WR.LOT, true); }
    else { const o = objAt(x, y); if (o) { const d = DEFS[o.d]; box(o.x, o.y, d.w || 1, d.h || 1, WR.canEdit(W, me, o)); } else box(x, y, 1, 1, false); }
    const key = [tool, pick, x, y, why].join();   // 游標移動、換工具時才更新提示（放好之後原地變成「有東西」不要蓋掉成功訊息）
    if (key !== lastWhy) { const moved = !lastWhy.startsWith([tool, pick, x, y].join() + ','); lastWhy = key; if (why && moved) msg(WR.ERR[why], true); }
  }
  function changed() { if (!on) return; wal(); if (tool === 'lot' && lotAt && !panel.contains(document.activeElement)) render(); }

  $('#townBuildBtn').onclick = (e) => { e.stopPropagation(); toggle(); };
  $('#tbClose').onclick = () => toggle(false);
  // 側欄打開時，畫面中心往左移，角色不會被面板蓋住（直向手機是下方面板，往上移）
  const shift = () => { if (!on) return [0, 0]; const r = panel.getBoundingClientRect(); return innerWidth > innerHeight ? [r.width / 2 + 8, 0] : [0, r.height / 2 + 8]; };
  Q.build = { toggle, undo, edit, under, over, changed, shift, isOn: () => on };
})(window.Q);
