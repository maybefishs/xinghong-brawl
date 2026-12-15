// 物語限定。物品、使用期限及材料一律以伺服器快照為準。
(function (Q) {
  const { W, me, op, resetInput, online, toast } = Q.town.world;
  let state, panel, refresh, opening = false, generation = 0, clock = 0;
  const now = () => clock ? Math.floor(performance.now() + clock) : Date.now();
  const isOpen = () => opening || !!panel;
  let paging = false, catching = false, seen, epoch = 0;
  function combine(rows, current = []) {
    const unique = new Map(current.map(d => [d.id, d]));
    for (const d of rows || []) unique.set(d.id, d);
    return [...unique.values()];
  }
  // Only the head and fetched pages participate in paging. Pinned private
  // definitions remain available for bag/market rendering regardless of age.
  function includePage(snapshot) {
    const rows = snapshot.catalog || [];
    if (!state.listed) state.listed = new Set();
    for (const d of rows.slice(0, Q.WORLD_V1?.pageSize ?? rows.length)) state.listed.add(d.id);
  }
  // Keep the history cursor independent of the mutation sequence.
  function merge(next) {
    if (!next.page && (!state || !Number.isSafeInteger(next.revision))) {
      state = { ...next };
      if (next.catalog) state.catalog = combine(next.catalog);
      if (Number.isSafeInteger(next.revision)) includePage(next);
      seen = next.revision;
      return;
    }
    if (!state) return;
    if (next.page === 'delta') {
      state.catalog = combine(next.catalog, state.catalog);
      seen = Math.max(seen, next.revision);
      state.revision = Math.max(state.revision, seen);
    } else if (next.page === 'older') {
      state.catalog = combine(state.catalog, next.catalog);
      state.before = next.before;
      includePage(next);
    } else {
      if (next.revision < state.revision) return;
      const before = state.before;
      includePage(next);
      state = { ...state, ...next, before, catalog: combine(next.catalog, state.catalog) };
      if (seen === undefined) seen = next.revision;
      if (isOpen() && seen < next.revision) void catchUp();
    }
  }
  async function catchUp() {
    if (catching) return;
    const start = epoch;
    catching = true;
    try {
      while (epoch === start && isOpen() && state && seen < state.revision) {
        const since = seen;
        await send({ action: 'page', since });
        if (seen <= since) break;
      }
    } catch { /* next sync retries the same cursor */ }
    finally { if (epoch === start) catching = false; }
  }
  async function loadMore() {
    if (paging || !state?.before) return false;
    const start = epoch;
    paging = true;
    try { return !!(await send({ action: 'page', before: state.before })).research; }
    finally { if (epoch === start) paging = false; }
  }
  function receive(next) {
    merge(next);
    clock = next.now - performance.now();
    scanAt = 0;
    refresh?.();
  }
  function shared({ catalog, events, offer, revision, before }) {
    if (!state) return;
    merge({ ...state, catalog, events, offer, revision, before });
    refresh?.();
  }
  const send = request => op({ op: 'research', request });
  async function sync() {
    try {
      const msg = await send({ action: 'sync' });
      return !!msg.research;
    } catch { return false; } // 舊 Worker 仍可玩原本的小鎮。
  }
  function close() {
    generation++;
    panel?.remove();
    panel = refresh = null;
    opening = false;
    resetInput();
  }
  function reset() {
    close();
    epoch++;
    paging = catching = false;
    seen = undefined;
    state = null;
    clock = scanAt = 0;
    targets = [];
  }
  async function open() {
    if (isOpen()) return;
    resetInput();
    const current = ++generation;
    opening = true;
    const ready = online() && await sync();
    if (current !== generation) return;
    opening = false;
    if (!ready) return toast('研究工作室尚未連線，請稍後再試');
    panel = document.createElement('section');
    panel.id = 'townStudio';
    panel.style.cssText = 'position:fixed;inset:0;z-index:1000';
    for (const event of ['pointerdown', 'click']) panel.addEventListener(event, e => e.stopPropagation());
    document.querySelector('#town').append(panel);
    refresh = Q.LIFE.mount(panel, { send, loadMore, getState: () => state, getWallet: () => Q.prof.get(), close });
  }

  // 只在道具生效時搜尋，限制更新頻率；不修改迷霧、蓋章或資源狀態。
  let targets = [], scanAt = 0;
  function scan(at) {
    const { active } = state;
    targets = [];
    const distance = (x, y) => Math.hypot(x + 0.5 - me.x, y + 0.5 - me.y);
    if (active.visit > at) {
      let pick, best = Infinity;
      for (const p of Q.geography.places) {
        const d = distance(p.x, p.y);
        if (d < best && d > 1 && Q.LANDMARKS.discovery(p.id, false) !== 'closed') {
          pick = p;
          best = d;
        }
      }
      if (pick) targets.push({ ...pick, kind: 'visit', color: '#ffdc87' });
    }
    for (const kind of ['survey','timber']) {
      if (!(active[kind] > at)) continue;
      let pick, best = Infinity;
      const cx = Math.floor(me.x), cy = Math.floor(me.y);
      for (let ring = 0; ring <= 32 && ring <= best + 1; ring++) {
        for (let y = cy - ring; y <= cy + ring; y++) {
          const stride = Math.abs(y - cy) === ring ? 1 : 2 * ring;
          for (let x = cx - ring; x <= cx + ring; x += stride) {
            const d = distance(x, y);
            if (d >= best || !Q.WR.inWorld(x, y)) continue;
            const node = W.node(x, y);
            if (kind === 'timber' && node !== 'tree') continue;
            const item = Q.ITEMS.NODES[node];
            if (item && !item.need) { best = d; pick = { x, y, n: item.n }; }
          }
        }
      }
      if (pick) targets.push({ ...pick, kind, color: kind === 'timber' ? '#ace477' : '#83ffda' });
    }
    scanAt = at + 400;
  }
  const arrows = ['→','↘','↓','↙','←','↖','↑','↗'];
  function draw(label, sx, sy, fs, width, height) {
    if (!state || panel) return;
    const at = now();
    if (!Object.values(state.active).some(until => until > at)) return;
    if (at >= scanAt) scan(at);
    let row = 0;
    for (const p of targets) {
      const left = Math.ceil((state.active[p.kind] - at) / 1000);
      if (!(left > 0)) continue;
      const dx = p.x + 0.5 - me.x, dy = p.y + 0.5 - me.y;
      const arrow = arrows[(Math.round(Math.atan2(dy, dx) * 4 / Math.PI) + 8) % 8];
      const x = width * (width / fs < 48 ? 0.5 : 0.4);
      const y = height * 0.24 + row++ * fs * 1.25;
      label(arrow + ' ' + p.n + ' ' + Math.round(Math.hypot(dx, dy)) + ' 格 · ' + left + '秒', x, y, p.color, Math.round(fs * 0.8));
      label('◆', sx(p.x + 0.5), sy(p.y), p.color, fs);
    }
  }
  const redrawStudio = () => refresh?.();
  Q.research = { walletChanged:redrawStudio, tripChanged:redrawStudio, sync, receive, shared, now, open, close, isOpen, reset, draw };
})(window.Q);
