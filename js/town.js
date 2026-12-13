// town.js — 星鴻物語（第一批）：16-bit 像素小鎮。2D 俯視、四方向走路、多人同步、建築互動、小米、首次過場。
// 只在玩家點進星鴻物語時才載入（meta.js 動態插入），不影響原本三種遊戲。畫面用 Canvas 2D、最近鄰放大，像素不糊。
window.Q = window.Q || {};
(function (Q) {
  // 角色一格大小：32×32、腳底在第 31 列；每方向 11 格 idle0 idle1 walk0-3 run0-3 hit（Flow 重畫，tools/artkit/chibi.py 產生）
  const M = Q.TOWN_MAP, geo = Q.geography, TS = 32, FW = 32, FH = 32, FOOT = 31, NF = 11, R = 0.3;
  const WALK = 4, RUN = 6.5;   // 每秒幾格；RUN＝伺服器 TOWN.speed（防瞬移上限，test/town.test.js 比對）
  const XIAOMI = 9;   // chars1.png 第 10 列：小米
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const load = (f) => { const i = new Image(); i.src = 'art/town/' + f; return i; };
  const A = { chars: load('chars1.png'), tiles: load('tiles.png') };
  const ART = {};   // 建築、小物件（Colab 像素圖；還沒載到就畫色塊頂著）
  const scenery = k => ART[k] || (ART[k] = load(k.endsWith('.svg') ? k : k + '.png'));
  const ok = (i) => i && i.complete && i.naturalWidth > 0;
  // 第三階段：沙盒世界。規則、世界狀態、素材登錄表都跟伺服器同一份（js/world/rules.js、art/world/assets.json）
  const WR = Q.WR, DEFS = WR.registry(Q.WORLD_ASSETS), W = WR.store(DEFS), CH = WR.CH, WB = WR.WORLD;
  const IMGS = {}, img = (p) => IMGS[p] || (IMGS[p] = (() => { const i = new Image(); i.src = p; return i; })());
  const NICK = new Map();   // 玩家 id → 暱稱（地主、放東西的人顯示用）
  const nick = (id) => id === me.id ? '你' : NICK.get(id) || '玩家' + String(id).slice(0, 3);

  let cv, ctx, waterF = 0, S = 2, run = false, last = 0, t = 0, cam = { ox: 0, oy: 0 };
  // m：0 站著、1 走、2 跑；vx/vy：目前速度（格/秒，有加速度）；hurt：受擊閃到什麼時候
  const me = { x: M.spawn[0] + 0.5, y: M.spawn[1] + 0.5, d: 0, m: 0, vx: 0, vy: 0, c: 0, rx: 0, ry: 0, say: '', sayT: 0, id: '', hurt: 0 };
  const others = new Map();   // id → { n, av, tt, x, y, d, m, rx, ry, say, sayT }
  const npc = { x: 8.5, y: 17.5, d: 0, m: 0, tx: 8.5, ty: 17.5, wait: 2, ph: 0.4 };   // 小米（第一批：在小鎮裡散步，第三批改由後端排程驅動）
  const keys = new Set(), joy = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
  let runTog = Q.store.get('qsj.townRun') === '1';   // 手機「跑」鈕：切換常跑（桌機按住 Shift）
  let ws = null, wsTry = 0, wsTimer = 0, sentAt = 0, sent = '', online = false, talk = null, near = null, tipNow = null;

  // ===== 地面：一個 chunk（16×16 格）一張畫布，看得到的才畫；地形改了只重畫那一塊，水面每 0.5 秒換格 =====
  // 最多留 GR_MAX 塊（世界變大後不會一直吃記憶體）：超過就把離鏡頭最遠的那塊畫布拿來重用
  // 未開放區域（大肚溪以北、濁水溪以南、八卦山稜線以東）：地形照畫，再蓋一層霧＋斜線，整塊都是的就在中間寫「未開放」
  const GR = new Map(), GR_MAX = 48;   // "cx,cy" → { cv, g, f:畫的時候的水面格, water:有沒有水, dirty, cx, cy }
  const ANIM = new Set([WR.T.water, WR.T.sea]);
  function groundChunk(cx, cy) {
    const key = cx + ',' + cy;
    let c = GR.get(key);
    if (!c) {
      let e;
      if (GR.size >= GR_MAX) {   // 重用最遠的畫布
        let far = null, fd = -1; const mx = me.x / CH, my = me.y / CH;
        for (const [k2, v] of GR) { const d = Math.abs(v.cx - mx) + Math.abs(v.cy - my); if (d > fd) { fd = d; far = k2; } }
        e = GR.get(far).cv; GR.delete(far);
      } else { e = document.createElement('canvas'); e.width = e.height = CH * TS; }
      c = { cv: e, g: e.getContext('2d'), f: -1, water: true, dirty: true, cx, cy }; GR.set(key, c);
    }
    if (ok(A.tiles) && (c.dirty || (c.water && c.f !== waterF))) {
      let water = false, lk = 0;
      for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) {
        const x = cx * CH + i, y = cy * CH + j, L = WR.locked(x, y);
        let k = W.tile(x, y);
        if (ANIM.has(k)) { k += waterF; water = true; } else if (!c.dirty) continue;   // 只換水面
        c.g.drawImage(A.tiles, k * TS, 0, TS, TS, i * TS, j * TS, TS, TS);
        if (L) { lk++; c.g.fillStyle = 'rgba(28,30,52,.62)'; c.g.fillRect(i * TS, j * TS, TS, TS); if ((x + y) % 4 === 0) { c.g.fillStyle = 'rgba(255,255,255,.08)'; c.g.fillRect(i * TS, j * TS + 15, TS, 2); } }
      }
      if (c.dirty) geo.paint(c.g, W, cx, cy, TS);
      if (c.dirty && lk === CH * CH && (cx + cy) % 2 === 0) {
        c.g.font = '900 24px system-ui, sans-serif'; c.g.textAlign = 'center'; c.g.fillStyle = 'rgba(255,255,255,.35)'; c.g.fillText('未開放', CH * TS / 2, CH * TS / 2 + 8);
      }
      Object.assign(c, { f: waterF, water, dirty: false });
    }
    return c;
  }
  function dirtyChunk(cx, cy) {
    const c = GR.get(cx + ',' + cy);
    if (c) c.dirty = true;
    Q.map?.invalidate(cx, cy);
  }

  // ===== 世界資料：看得到的 chunk 跟伺服器要；收到就把那一塊整個換成伺服器的版本 =====
  const chunks = Q.regions.requests();
  let viewKey = '', visible = [], nextCheck = 0;
  function resetChunks() { chunks.clear(); viewKey = ''; nextCheck = 0; }
  function wantChunks(x0, y0, x1, y1) {
    if (!ws || ws.readyState !== 1 || !online) return;
    const l = Math.floor(x0 / CH), r = Math.floor(x1 / CH), u = Math.floor(y0 / CH), d = Math.floor(y1 / CH);
    const key = [l,r,u,d].join(','), now = performance.now();
    if (key !== viewKey) {
      viewKey = key; visible = [];
      for (let cy = u - 1; cy <= d + 1; cy++) for (let cx = l - 1; cx <= r + 1; cx++) {
        if (cx * CH < WB.x1 && cy * CH < WB.y1 && (cx + 1) * CH > WB.x0 && (cy + 1) * CH > WB.y0) visible.push([cx, cy]);
      }
      const distance = ([x,y]) => Math.abs(2*x-l-r) + Math.abs(2*y-u-d);
      visible.sort((a,b) => distance(a) - distance(b));
    } else if (now < nextCheck) return;
    nextCheck = now + 1000;
    chunks.send(visible, now, c => ws.send(JSON.stringify({t: 'ch', c})));
  }
  function gotChunk(m) {
    const inC = (x, y) => WR.chunkOf(x, y).join(',') === m.cx + ',' + m.cy;
    for (const o of [...W.objs.values()]) if (inC(o.x, o.y)) W.apply({ e: 'o-', id: o.id });
    for (const k of [...W.tiles.keys()]) { const [x, y] = k.split(',').map(Number); if (inC(x, y)) W.tiles.delete(k); }
    for (const [x, y, v] of m.tl) W.apply({ e: 't', x, y, t: v });
    for (const o of m.o) W.apply({ e: 'o+', o });
    // 玩家離線時若有人釋出土地，新的完整區塊快照裡不會再包含該地。
    const span = CH / WR.LOT;
    for (let j = 0; j < span; j++) for (let i = 0; i < span; i++)
      W.apply({ e: 'l', lx: m.cx * span + i, ly: m.cy * span + j, l: null });
    for (const [lx, ly, l] of m.l) W.apply({ e: 'l', lx, ly, l });
    for (const k of [...W.gone.keys()]) { const [x, y] = k.split(',').map(Number); if (inC(x, y)) W.gone.delete(k); }
    for (const [x, y, ms] of m.g || []) W.apply({ e: 'n', x, y, ms });   // 被採過、還沒長回來的採集點
    chunks.received(m.cx, m.cy);
    dirtyChunk(m.cx, m.cy);
  }
  function worldEvents(evs) {
    for (const ev of evs) {
      W.apply(ev);
      if (ev.e === 't') dirtyChunk(...WR.chunkOf(ev.x,ev.y));
      if (ev.e === 'l') dirtyChunk(...WR.chunkOf(ev.lx * WR.LOT, ev.ly * WR.LOT));
    }
    if (Q.build) Q.build.changed();
  }
  // 建造動作：送出 → 等伺服器回 ok／err（同一個流水號）
  let opN = 0; const pend = new Map();
  function op(o) {
    if (!ws || ws.readyState !== 1 || !online) return Promise.reject(new Error('offline'));
    const q = ++opN; ws.send(JSON.stringify({ t: 'op', q, ...o }));
    return new Promise((ok2, no) => { pend.set(q, { ok: ok2, no }); setTimeout(() => { if (pend.delete(q)) no(new Error('server')); }, 8000); });
  }
  const wallet = (w) => { if (w && Q.prof.wallet) Q.prof.wallet(w); if (Q.build) Q.build.changed(); if (Q.play) Q.play.changed(); };

  // ===== 碰撞：腳下一個小框，四個角都不能踩到擋路的格子（地形、建築、玩家蓋的牆和家具）=====
  const solidAt = (x, y) => W.solid(x, y);
  const hit = (x, y) => solidAt(x - R, y - R * 0.6) || solidAt(x + R, y - R * 0.6) || solidAt(x - R, y + R * 0.3) || solidAt(x + R, y + R * 0.3);

  // ===== 輸入 =====
  const KEY = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'dn', KeyS: 'dn', ShiftLeft: 'run', ShiftRight: 'run' };
  function onKey(e) {
    if (!run || e.target.closest?.('input, textarea')) return;
    const k = KEY[e.code];
    if (e.type === 'keydown') {
      if (e.repeat && !k) return;
      if (!$('#townIntro').hidden) return;
      if (talk) {
        if (['KeyE','Enter','Space'].includes(e.code)) { e.preventDefault(); nextTalk(); }
        return;
      }
      if (Q.map?.isOpen()) { Q.map.key(e); return; }
      if (Q.play?.isOpen() && !['Escape','KeyI','Tab','KeyC'].includes(e.code)) return;
      if (e.code === 'Escape' && Q.build?.isOn()) { Q.build.toggle(false); return; }
    }
    if (k) { e.preventDefault(); if (e.type === 'keydown') keys.add(k); else keys.delete(k); return; }
    if (e.type !== 'keydown') return;
    if (Q.map && Q.map.key(e)) return;     // M 世界地圖（js/world/map.js）
    if (Q.play && Q.play.key(e)) return;   // 道具列 1–8、背包、使用（js/world/play.js）
    if (['KeyE', 'Enter'].includes(e.code) || (e.code === 'Space' && !Q.play)) { e.preventDefault(); act(); }
    if (e.code === 'KeyT') { e.preventDefault(); openSay(); }
    if (e.code === 'KeyB' && Q.build) { e.preventDefault(); Q.build.toggle(); }
    if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey) && Q.build) { e.preventDefault(); Q.build.undo(); }
  }
  addEventListener('keydown', onKey); addEventListener('keyup', onKey);
  function resetInput() {
    keys.clear();
    joy.id = null; joy.x = joy.y = me.vx = me.vy = 0;
    $('#townJoy i').style.translate = '';
  }
  addEventListener('blur', () => { if (run) resetInput(); });
  document.addEventListener('visibilitychange', () => {
    if (run && document.hidden) { resetInput(); Q.map?.saveFog(); }
  });

  function bindJoy(pad) {
    const knob = pad.querySelector('i');
    pad.addEventListener('pointerdown', (e) => { joy.id = e.pointerId; const r = pad.getBoundingClientRect(); joy.ox = r.left + r.width / 2; joy.oy = r.top + r.height / 2; pad.setPointerCapture(e.pointerId); move(e); });
    const move = (e) => {
      if (e.pointerId !== joy.id) return;
      const dx = e.clientX - joy.ox, dy = e.clientY - joy.oy, max = pad.offsetWidth / 2, l = Math.hypot(dx, dy), k = l > max ? max / l : 1;
      joy.x = dx * k / max; joy.y = dy * k / max; knob.style.translate = `${dx * k}px ${dy * k}px`;
    };
    const end = (e) => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; knob.style.translate = ''; };
    pad.addEventListener('lostpointercapture', end);
    pad.addEventListener('pointermove', move); pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
  }

  // ===== 連線：/town WebSocket，第一則訊息送身分；斷線自動重連 =====
  function connect() {
    clearTimeout(wsTimer);
    const tok = Q.prof.token();
    if (!tok || !Q.NET.relay) return setNet(false, '離線：還沒有玩家身分，先回首頁連上伺服器');
    const url = Q.NET.relay.replace(/\/$/, '') + '/town' + (/[?&]relay=local\b/.test(location.search) ? '?dev=1' : '');
    let s; try { s = new WebSocket(url); } catch (e) { return retry(); }
    ws = s;
    s.onopen = () => s.send(JSON.stringify({ t: 'auth', tok }));
    s.onmessage = (ev) => { if (ws === s) recv(JSON.parse(ev.data)); };
    s.onclose = (ev) => { if (ws !== s) return; ws = null; online = false; vehicles = []; dismount(); others.clear(); resetChunks(); for (const p of pend.values()) p.no(new Error('offline')); pend.clear(); if (ev.code === 4002) return setNet(false, '你在另一個視窗進了小鎮'); if (ev.code === 4001) return setNet(false, '身分驗證失敗，回首頁重新整理'); retry(); };
  }
  let vehicles = [];
  function showRun() {
    const b = $('#townRunBtn');
    b.classList.toggle('on', !!me.ride || runTog);
    b.classList.toggle('riding', !!me.ride);
    if (me.ride) b.style.setProperty('--vehicle', 'url(' + new URL(Q.ITEMS.ITEMS[me.ride].icon, document.baseURI).href + ')');
    else b.style.removeProperty('--vehicle');
    b.setAttribute('aria-pressed', String(!!me.ride || runTog));
    b.textContent = me.ride ? '下車' : '跑';
    b.title = me.ride ? '下車（桌機按 V）' : '跑步（桌機按住 Shift）';
  }
  function ride(kind) {
    if (kind && (!online || !vehicles.includes(kind) || Q.play?.have(kind) !== 1)) return false;
    me.ride = kind; me.sit = 0;
    me.m = me.vx = me.vy = 0;
    showRun();
    return true;
  }
  function dismount() {
    if (me.ride) { ride(''); Q.play?.changed(); }
  }
  function retry() { if (!run) return; setNet(false, '連線中斷，重新連線…'); wsTimer = setTimeout(connect, Math.min(16000, 1000 * 2 ** wsTry++)); }
  function setNet(on, msg) { online = on; $('#townNet').textContent = msg || (on ? `線上 ${others.size + 1} 人` : '離線'); $('#townNet').classList.toggle('on', on); }
  function recv(m) {
    if (m.t === 'init') {
      vehicles = Q.ITEMS.VEHICLES.filter(k => m.vehicles?.includes(k)); ride('');
      wsTry = 0; sent = ''; me.id = m.you; Object.assign(me, { x: m.me.x, y: m.me.y, d: m.me.d });
      me.rx = me.x; me.ry = me.y; others.clear();
      for (const p of m.others) { others.set(p.id, { ...p, rx: p.x, ry: p.y }); NICK.set(p.id, p.n); }
      wallet(m.wal);
      return setNet(true);
    }
    if (m.t === 'join') { others.set(m.p.id, { ...m.p, rx: m.p.x, ry: m.p.y }); NICK.set(m.p.id, m.p.n); return setNet(true); }
    if (m.t === 'chunk') { gotChunk(m); if (Q.build) Q.build.changed(); return; }
    if (m.t === 'w') return worldEvents(m.ev);
    if (m.t === 'wal') return wallet(m.wal);
    if (m.t === 'ok' || m.t === 'err') {
      if (m.wal) wallet(m.wal);
      const p = pend.get(m.q); if (!p) return; pend.delete(m.q);
      return m.t === 'ok' ? p.ok(m) : p.no(Object.assign(new Error(m.e), { code: m.e }));
    }
    if (m.t === 'bye') { others.delete(m.id); return setNet(true); }
    if (m.t === 'mv') { const o = others.get(m.id); if (o) Object.assign(o, { x: m.x, y: m.y, d: m.d, m: m.m, ride: vehicles.includes(m.ride) ? m.ride : '' }); return; }
    if (m.t === 'fix') { if (!m.ride) dismount(); me.x = me.rx = m.x; me.y = me.ry = m.y; return; }
    if (m.t === 'say') { const o = m.id === me.id ? me : others.get(m.id); if (o) { o.say = m.s; o.sayT = t + 5; } }
  }
  function sendMove() {
    if (!ws || ws.readyState !== 1 || !online || t - sentAt < WR.MOVE_INTERVAL) return;
    const msg = JSON.stringify({ t: 'mv', x: Math.round(me.x * 100) / 100, y: Math.round(me.y * 100) / 100, d: me.d, m: me.m, ride: me.ride || '' });
    if (msg === sent) return;
    ws.send(msg); sent = msg; sentAt = t;
  }

  // ===== 互動 =====
  const XIAOMI_LINES = [
    '我是小米，星鴻物語的管理員！大家打遊戲賺到的金幣和建材，都可以拿來一起蓋小鎮。',
    '小鎮外面的荒地可以認領！點「建造」→「土地」認領一塊，就能鋪地、砌牆、擺家具，蓋自己的房子。',
    '小鎮裡是公共土地：大家可以擺長椅、路燈、樹這些公共設施，但別人的東西只有他自己能動。',
    '電玩遊樂場可以回到星鴻快打、玩命關頭和爆爆樂；榮譽殿堂看排行，紀念館看圖鑑。',
  ];
  const FORTUNES = ['上上籤：今天的補刀全部命中，下午茶有人請。', '上籤：甩尾過彎特別順，記得多存幾瓶 N₂O。', '中籤：水球放太多會困到自己，留條退路。',
    '中籤：會議很長，但便當很好吃。', '上籤：必殺時機剛剛好，連沛董都誇你。', '下籤（不要緊）：今天適合練習，不適合打排位。', '上上籤：揪團成功，四人到齊。', '中籤：香蕉皮要丟在彎道後面才有效。'];
  // 玩家放的物件：有功能元件（不是純裝飾）的才能互動；站在占地旁邊 1 格內
  const ACTIVE = new Set(['seat', 'bed', 'light', 'sign', 'notice', 'portal', 'fortune', 'storage', 'shop']);
  const fnOf = (d) => (d.fn || []).find((f) => ACTIVE.has(f.type));
  function targets() {
    const list = geo.buildings.map((b) => ({ x: b.door[0] + 0.5, y: b.door[1] + 0.5, b }));
    list.push({ x: npc.x, y: npc.y, npc: 1 });
    for (const o of W.objs.values()) {
      const d = DEFS[o.d]; if (!d || !fnOf(d) || Math.abs(o.x - me.x) > 6 || Math.abs(o.y - me.y) > 6) continue;
      const w = d.w || 1, h = d.h || 1;   // 離占地最近的一點
      list.push({ x: Math.max(o.x, Math.min(o.x + w, me.x)), y: Math.max(o.y, Math.min(o.y + h + 0.4, me.y)), o, d });
    }
    return list;
  }
  function findNear() {
    let best = null, bd = 1.3;
    for (const o of targets()) { const d = Math.hypot(o.x - me.x, o.y - me.y) - (o.o ? 0.3 : 0); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  const PORTAL = { brawl: ['星鴻快打', () => leaveTo('brawl')], kart: ['玩命關頭', () => leaveTo('kart')], pop: ['星鴻爆爆樂', () => leaveTo('pop')], codex: ['星鴻圖鑑', () => openMeta('#btnCodex')], lb: ['排行', () => openMeta('#btnLb')] };
  function useObj(o, d) {
    const f = fnOf(d), name = o.n || d.name, mine = WR.canEdit(W, me.id, o), by = `（${nick(o.ow)}放的）`;
    const edit = mine && Q.build ? [['設定', () => Q.build.edit(o)], ['關閉', () => {}]] : null;
    if (f.type === 'seat') { dismount(); Object.assign(me, { x: o.x + (d.w || 1) / 2, y: o.y + 0.7, d: 0, sit: 1 }); return say(name, ['你坐下來休息了一下。']); }
    if (f.type === 'bed') return say(name, ['（呼……小睡一下，精神飽滿！）']);
    if (f.type === 'light') return mine ? op({ op: 'set', id: o.id, dt: { on: !o.dt.on } }).catch(() => {}) : say(name, [`這盞燈${o.dt.on ? '亮著' : '關著'}。${by}`]);
    if (f.type === 'sign' || f.type === 'notice') return say(name, [o.dt.text || '（上面還沒寫字）', by], false, edit);
    if (f.type === 'portal') { const p = PORTAL[o.dt.to] || PORTAL.brawl; return say(name, [`要去「${p[0]}」嗎？`], false, [['出發', p[1]], ['不要', () => {}]]); }
    if (f.type === 'fortune') return say(name, ['（擲筊……）', FORTUNES[(Math.random() * FORTUNES.length) | 0]]);
    if (f.type === 'shop') return say(o.dt.title || name, ['擺攤交易第二批開放：到時可以自訂商品與價格。', by], false, edit);
    if (f.type === 'storage') return say(name, ['私人倉庫尚未開放。材料暫時保存在你的背包。', by]);
  }
  function act() {
    if (Q.map?.isOpen() || Q.play?.isOpen() || Q.build?.isOn()) return;
    if (talk) return nextTalk();
    const n = near; if (!n) return Q.play && Q.play.use();   // 附近沒有建築／人／物件：採集（js/world/play.js）
    if (n.o) return useObj(n.o, n.d);
    if (n.npc) return say('小米', XIAOMI_LINES, true);
    const b = n.b, wallet = Q.prof.get(), mats = wallet.mats || {};
    if (b.act === 'landmark') return say(b.n, [b.note]);
    if (b.act === 'games') return say(b.n, ['想玩哪一個？玩完回首頁點「星鴻物語」就能回到小鎮。'], false, [
      ['星鴻快打', () => leaveTo('brawl')], ['玩命關頭', () => leaveTo('kart')], ['星鴻爆爆樂', () => leaveTo('pop')]]);
    if (b.act === 'hall') return say(b.n, ['這裡展示大家的排行和成就。'], false, [['看排行', () => openMeta('#btnLb')], ['看成就紀錄', () => openMeta('#btnAchv')]]);
    if (b.act === 'museum') return say(b.n, ['紀念館收藏角色、劇情插畫和大家的回憶。'], false, [['打開星鴻圖鑑', () => openMeta('#btnCodex')]]);
    if (b.act === 'temple') return say('土地公廟', ['（擲筊……）', FORTUNES[(Math.random() * FORTUNES.length) | 0]]);
    if (b.act === 'xiaomi') return say('小米', XIAOMI_LINES, true);
    if (b.act === 'hq') return say(b.n, ['歡迎來到星鴻辦公室！往北走是建材商店，沿著大道出鎮就能採集材料。', `你目前有 ${wallet.coins || 0} 金幣、木材 ${mats.wood || 0}、石材 ${mats.stone || 0}、磚塊 ${mats.brick || 0}。點「建造」可以用金幣和建材蓋東西。`]);
    if (b.act === 'shop') return Q.play ? Q.play.panel('shop') : say(b.n, ['建材商店整理中。']);
    if (b.act === 'site') return say(b.n, ['這塊地要蓋什麼，之後由大家提案、投票決定！小鎮外面的荒地現在就能認領來蓋。']);
    if (b.act === 'home') return say(b.n, ['想要自己的家？走出小鎮，點「建造」→「土地」認領一塊地，就能從地板、牆壁開始蓋。']);
  }
  function leaveTo(mode) { close(); Q.show('title'); const b = document.querySelector(`#title [data-mode=${mode}]`); if (b) b.click(); }
  function openMeta(btn) { close(); Q.backTo = 'town'; const b = $(btn); if (b) b.click(); }
  function say(name, lines, face, choices) {
    talk = { name, lines, i: 0, face, choices }; resetInput(); renderTalk();
  }
  function renderTalk() {
    const box = $('#townTalk');
    if (!talk) { box.hidden = true; return; }
    box.hidden = false;
    $('#townTalkName').textContent = talk.name;
    $('#townTalkText').textContent = talk.lines[talk.i];
    { const fc = $('#townTalkFace'); if (talk.face && !fc.getAttribute('src')) fc.src = 'art/town/xiaomi.png'; fc.hidden = !talk.face; }   // 首頁不先下載小米頭像
    const last = talk.i === talk.lines.length - 1, ch = $('#townTalkChoices');
    ch.replaceChildren(...(last && talk.choices ? talk.choices.map(([n, f]) => { const b = el('button', 'chip', n); b.type = 'button'; b.onclick = (e) => { e.stopPropagation(); talk = null; renderTalk(); f(); }; return b; }) : []));
    $('#townTalkMore').textContent = last ? (talk.choices ? '' : '關閉 ▸') : '下一句 ▸';
  }
  function nextTalk() {
    if (!talk) return;
    if (talk.i < talk.lines.length - 1) talk.i++;
    else if (!talk.choices) { talk = null; if (introDone) Q.store.set('qsj.townIntro', '1'); }
    else return;
    renderTalk();
  }

  // ===== 說話（頭上泡泡）=====
  function openSay() { if (talk) return; const f = $('#townSay'); f.hidden = false; f.querySelector('input').focus(); keys.clear(); }
  function sendSay(text) {
    const s = text.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);
    if (!s) return;
    if (ws && ws.readyState === 1 && online) ws.send(JSON.stringify({ t: 'say', s }));
    else { me.say = s; me.sayT = t + 5; }
  }

  // ===== 首次進入的過場：3D 世界一格一格變成像素 → 小米迎接 =====
  let introDone = false;
  function intro() {
    const box = $('#townIntro'), c = box.querySelector('canvas'), x = c.getContext('2d'), src = new Image();
    box.hidden = false; src.src = 'art/meta/world.webp';
    let k = 0, done = false;
    const finish = () => { if (done) return; done = true; box.hidden = true; introDone = true; say('小米', ['哇！你們真的來了！', '我是小米，這座小鎮的管理員。劇情通關之後，這塊地就交給星鴻夥伴們了。',
      '原本的 3D 世界是競技和冒險；這裡是大家一起生活、一起蓋房子的地方。', '廣場往左上走就是星鴻辦公室。出鎮後採點木材和石頭，打開背包就能合成工具。'], true); };
    box.querySelector('button').onclick = (e) => { e.stopPropagation(); finish(); Q.store.set('qsj.townIntro', '1'); };
    const steps = [160, 96, 64, 40, 24, 16];
    const tick = () => {
      if (done) return;
      if (!ok(src)) return setTimeout(tick, 100);
      const w = steps[Math.min(k, steps.length - 1)], h = Math.round(w * src.height / src.width);
      c.width = w; c.height = h; x.imageSmoothingEnabled = true; x.drawImage(src, 0, 0, w, h);
      if (++k <= steps.length + 2) setTimeout(tick, 320); else finish();
    };
    tick();
  }

  // ===== 畫面 =====
  function fit() {
    const dpr = Math.min(devicePixelRatio || 1, 2) * (Q.GFX?.[Q.gfx] ?? 1);
    cv.width = Math.round(cv.clientWidth * dpr); cv.height = Math.round(cv.clientHeight * dpr);
    S = Math.max(1, Math.round(cv.height / (13 * TS)));   // 整數倍放大：畫面高約 13 格（角色一格高，視野比以前大）
    ctx.imageSmoothingEnabled = false;
  }
  // 站著：兩格呼吸（每人錯開）；走：4 格 8fps；跑：4 格 12fps；受擊：閃一下
  function frameOf(o) {
    const b = o.d * NF;
    if (o.hurt > t) return b + 10;
    if (o.m === 2) return b + 6 + ((t * 12) | 0) % 4;
    if (o.m) return b + 2 + ((t * 8) | 0) % 4;
    return b + (((t + (o.ph || 0)) * 1.6) | 0) % 2;
  }
  // 角色上半身使用同方向的原圖，下半身改成坐姿，前後輪、腳踏與把手分層畫。
  function drawBike(o, c, x, y) {
    const side = o.d === 1 || o.d === 2, back = o.d === 3;
    const ink = '#192238', mint = '#40ddce', light = '#fff4c6', gold = '#ffa73b';
    const phase = o.m ? t * 13 : 0, pedal = Math.round(Math.sin(phase)*2);
    const line = (color, width, ...xy) => {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
      ctx.moveTo(xy[0],xy[1]);
      for (let i=2;i<xy.length;i+=2) ctx.lineTo(xy[i],xy[i+1]);
      ctx.stroke();
    };
    const rect = (color, ...bounds) => { ctx.fillStyle = color; ctx.fillRect(...bounds); };
    ctx.save(); ctx.translate(x,y); ctx.lineJoin = 'round';
    if (o.d === 1) ctx.scale(-1,1);
    if (side) {
      for (const hub of [-9,9]) {
        ctx.fillStyle = '#243149'; ctx.beginPath(); ctx.arc(hub,-6,6,0,2*Math.PI); ctx.fill();
        ctx.strokeStyle = '#c7dfe2'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(hub,-6,4,0,2*Math.PI); ctx.stroke();
        const a = Math.round(Math.cos(phase)*4), b = pedal*2;
        line('#82a4ad',1,hub-a,-6-b,hub+a,-6+b);
      }
      for (const [color,width] of [[ink,4],[mint,2]]) {
        line(color,width,-9,-6,-4,-13,0,-6,-9,-6);
        line(color,width,0,-6,6,-12,-4,-12);
        line(color,width,9,-6,5,-17,8,-17);
      }
      rect(ink,-7,-15,7,3); rect(gold,7,-18,3,3);
    } else {
      rect(ink,-2,-14,4,14); rect('#97aabb',-1,-11,2,9);
      rect(mint,-3,-15,6,6);
      for (const d of [-1,1]) {
        rect(ink,d*5-2,-15,4,6+d*pedal); rect(light,d*5-2,-9+d*pedal,4,2);
      }
    }
    // 只翻轉車架，角色沿用自己的四向圖，不鏡射髮型與配件。
    ctx.save();
    if (o.d === 1) ctx.scale(-1,1);
    const dx = side ? (o.d === 1 ? 2 : -2) : 0;
    const frame = o.d*NF + (pedal > 0 ? 1 : 0);
    ctx.drawImage(A.chars,frame*FW,c*FH,FW,24,dx-FW/2,-37,FW,24);
    ctx.restore();
    if (side) {
      line(ink,4,-3,-14,2,-11+pedal,0,-6+pedal);
      rect(light,-1,-7+pedal,5,2);
      line('#4c4759',3,-1,-19,3,-16,6,-17); rect('#edac7f',5,-18,3,3);
    } else if (back) {
      rect(ink,-4,-15,8,5); rect('#f45d42',-2,-13,4,2);
    } else {
      rect(ink,-9,-17,18,3); rect(mint,-6,-16,12,1);
      rect('#f3b08c',-8,-18,3,3); rect('#f3b08c',5,-18,3,3);
      rect(gold,-4,-15,8,5); rect(light,-3,-14,6,2);
    }
    ctx.restore();
  }
  // 復古紅色速克達。後輪、座墊和車殼先畫，再接上人物坐姿及前方的龍頭。
  function drawScooter(o,c,x,y) {
    const side = o.d === 1 || o.d === 2, back = o.d === 3;
    const ink = '#1a2437', red = '#e74a31', orange = '#ff8651', chrome = '#dce9e9';
    const rect = (color,...box) => { ctx.fillStyle = color; ctx.fillRect(...box); };
    const phase = o.m ? t * 26 : 0;
    ctx.save(); ctx.translate(x,y);
    if (o.d === 1) ctx.scale(-1,1);
    if (side) {
      for (const hub of [-10,10]) {
        for (const [r, color] of [[5,ink],[3,chrome],[2,'#5c7085']]) {
          ctx.fillStyle = color; ctx.beginPath(); ctx.arc(hub,-5,r,0,Math.PI*2); ctx.fill();
        }
        rect('white', hub+Math.round(Math.cos(phase)*2),-5+Math.round(Math.sin(phase)*2),1,1);
      }
      rect(ink,-16,-12,16,7); rect(ink,-13,-15,14,4); rect('#925141',-12,-14,12,2);
      rect(red,-15,-11,14,5); rect(orange,-14,-11,12,2); rect('#fcde87',-16,-10,3,2);
      rect(ink,-6,-7,15,3); rect(chrome,-12,-5,9,2); rect(ink,-11,-4,3,1);
    } else {
      rect(ink,-3,-12,6,12); rect('#677491',-1,-7,2,6);
      rect(ink,-7,-16,14,11); rect(red,-6,-14,12,8);
      rect(ink,-9,-14,3,8); rect(ink,6,-14,3,8);
    }
    ctx.save();
    if (o.d === 1) ctx.scale(-1,1);
    const frame = o.d*NF + (o.m && Math.sin(phase/4)>0 ? 1 : 0);
    ctx.drawImage(A.chars,frame*FW,c*FH,FW,24,(side ? (o.d===1 ? 2 : -2) : 0)-FW/2,-37,FW,24);
    ctx.restore();
    if (side) {
      rect(ink,-4,-14,8,4); rect(ink,1,-12,4,6); rect(chrome,1,-8,6,2);
      rect(ink,6,-17,5,12); rect(red,7,-15,3,10); rect(orange,8,-15,2,6);
      rect(ink,7,-11,8,3); rect(orange,8,-10,7,2);
      rect(ink,5,-20,8,5); rect(orange,6,-19,6,3); rect('#fff7b8',10,-19,3,3);
      rect(ink,1,-19,7,2); rect('#eda377',2,-19,3,3);
      rect(ink,6,-23,1,4); rect(chrome,5,-24,4,2);
    } else if (back) {
      rect(orange,-6,-14,12,3); rect(ink,-5,-12,10,4);
      rect('#ff4438',-4,-11,8,2); rect(chrome,-3,-8,6,3);
    } else {
      rect(ink,-10,-18,20,3); rect(orange,-5,-16,10,7);
      for (const u of [-9,6]) { rect('#f1ac88',u,-18,3,3); rect(chrome,u,-22,3,2); rect(ink,u+1,-20,1,3); }
      rect(ink,-5,-20,10,6); rect(red,-4,-19,8,4); rect('#fff8c4',-3,-19,6,3);
      rect(ink,-4,-11,8,6); rect(red,-3,-10,6,4); rect(orange,-2,-10,4,1);
    }
    ctx.restore();
  }
  // 四向敞篷小車。座椅、駕駛、擋風玻璃及車身依深度繪製，保留玩家原本的臉。
  function drawCar(o, c, x, y) {
    const side = o.d === 1 || o.d === 2, back = o.d === 3;
    const dark = '#14253b', sea = '#08768d', paint = '#11b8be', shine = '#97f9e7';
    const tan = '#f7b96b', cream = '#fff2c0', metal = '#c5dadf';
    const rect = (col,...box) => { ctx.fillStyle = col; ctx.fillRect(...box); };
    ctx.save(); ctx.translate(x,y);
    if (o.d === 1) ctx.scale(-1,1);
    rect('rgba(18,21,33,.36)',side ? -17 : -12,-4,side ? 34 : 24,4);
    rect(dark,-12,-20,23,15); rect(tan,-10,-19,19,10);
    if (side) {
      rect(dark,-10,-24,6,9); rect(tan,-9,-23,4,8);
      rect(dark,5,-21,3,8); rect(metal,4,-21,4,2);
    } else {
      for (const u of [-10,2]) { rect(dark,u,-24,8,10); rect(tan,u+1,-23,6,8); }
    }
    ctx.save();
    if (o.d === 1) ctx.scale(-1,1);
    ctx.drawImage(A.chars,o.d*NF*FW,c*FH,FW,24,-16,-36,FW,24);
    ctx.restore();
    if (side) {
      rect(dark,7,-25,3,5); rect(dark,9,-21,3,6); rect(shine,8,-24,1,4); rect(shine,10,-20,1,4);
      rect(dark,-19,-16,37,12); rect(dark,-17,-18,10,3); rect(dark,17,-14,3,9);
      rect(sea,-18,-14,37,9); rect(paint,-18,-15,35,7); rect(paint,-16,-17,8,3);
      rect(shine,-16,-16,8,1); rect(shine,-8,-14,24,1); rect(sea,-7,-13,1,6);
      rect(cream,-5,-12,4,1); rect(cream,15,-14,4,3); rect('#ff543e',-19,-14,3,3);
      rect(metal,-19,-8,38,2); rect(dark,5,-17,5,3); rect(shine,6,-17,3,1);
      for (const hub of [-11,11]) {
        rect(dark,hub-5,-10,10,9); rect(dark,hub-4,-11,8,11);
        rect(metal,hub-3,-8,6,6); rect('#52657d',hub-2,-7,4,4);
        const phi = o.m ? t*25 : 0;
        rect(cream,hub-1+Math.round(Math.cos(phi)*2),-6+Math.round(Math.sin(phi)*2),2,2);
      }
    } else {
      for (const u of [-12,7]) {
        rect(dark,u,-10,5,10); rect('#475265',u+1,-5,1,4);
        rect(dark,u-2,-20,9,4); rect(paint,u-1,-19,7,2);
      }
      rect(dark,-12,-18,24,14); rect(dark,-13,-16,26,10);
      rect(sea,-12,-15,24,9); rect(paint,-11,-17,22,7); rect(shine,-10,-16,20,1);
      if (back) {
        rect(tan,-10,-19,20,2); rect(dark,-11,-15,22,2);
        rect(cream,-4,-10,8,4);
      } else {
        rect('rgba(147,231,255,.35)',-10,-23,20,6); rect(metal,-10,-23,20,1);
        rect(cream,-4,-16,8,5); rect(dark,-5,-10,10,4); rect(metal,-4,-9,8,1);
      }
      for (const u of [-11,6]) {
        rect(dark,u,-12,5,5); rect(back ? '#ff493f' : cream,u+1,-11,3,3);
        rect(back ? '#ffac55' : '#fff',u+1,-11,2,1);
      }
      rect(metal,-12,-6,24,2); rect(dark,-10,-4,20,1);
    }
    ctx.restore();
  }
  function drawChar(o, c) {
    if (!ok(A.chars)) return;
    const x = Math.round(o.rx * TS), y = Math.round(o.ry * TS);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x, y - 1, 7, 2.5, 0, 0, Math.PI * 2); ctx.fill();
    if (o.ride === 'car') return drawCar(o,c,x,y);
    if (o.ride === 'scooter') return drawScooter(o,c,x,y);
    if (o.ride === 'bike') return drawBike(o,c,x,y);
    ctx.drawImage(A.chars, frameOf(o) * FW, c * FH, FW, FH, x - FW / 2, y - FOOT + (o.sit ? 3 : 0), FW, FH);
    if (Q.play) Q.play.held(ctx, o, x, y);   // 手上拿的工具／武器
  }
  // 物件：圖片底部置中貼齊占地下緣（地板層：貼滿占地）；r=1 左右翻轉；圖還沒載到先畫半透明色塊
  function drawObj(o, alpha) {
    const d = DEFS[o.d], im = img(d.img), w = (d.w || 1) * TS, h = (d.h || 1) * TS, x = o.x * TS, y = o.y * TS;
    if (alpha) ctx.globalAlpha = alpha;
    if (!ok(im)) { ctx.fillStyle = 'rgba(217,203,176,.7)'; ctx.fillRect(x, y, w, h); }
    else if (WR.layerOf(d) === 'floor') ctx.drawImage(im, x, y, w, h);
    else {
      const dx = Math.round(x + w / 2 - im.width / 2), dy = y + h - im.height;
      if (o.r) { ctx.save(); ctx.translate(x + w / 2, 0); ctx.scale(-1, 1); ctx.drawImage(im, Math.round(-im.width / 2), dy); ctx.restore(); }
      else ctx.drawImage(im, dx, dy);
    }
    ctx.globalAlpha = 1;
  }
  function draw() {
    const Wd = cv.width, H = cv.height, Z = TS * S;
    const [bx, by] = Q.build ? Q.build.shift().map((v) => v * Wd / (cv.clientWidth || Wd)) : [0, 0];   // 建造面板打開：中心讓開
    const ox = Math.round(Math.min(WB.x1 * Z - Wd, Math.max(WB.x0 * Z, me.rx * Z - Wd / 2 + bx)));
    const oy = Math.round(Math.min(WB.y1 * Z - H, Math.max(WB.y0 * Z, (me.ry - 0.75) * Z - H / 2 + by)));
    cam = { ox, oy, S };
    const vx0 = Math.floor(ox / Z), vy0 = Math.floor(oy / Z), vx1 = Math.ceil((ox + Wd) / Z), vy1 = Math.ceil((oy + H) / Z);
    wantChunks(vx0, vy0, vx1, vy1);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#2b5b28'; ctx.fillRect(0, 0, Wd, H);
    ctx.setTransform(S, 0, 0, S, -ox, -oy); ctx.imageSmoothingEnabled = false;
    for (let cy = Math.floor(vy0 / CH); cy <= Math.floor(vy1 / CH); cy++) for (let cx = Math.floor(vx0 / CH); cx <= Math.floor(vx1 / CH); cx++)
      if (cx * CH < WB.x1 && cy * CH < WB.y1 && (cx + 1) * CH > WB.x0 && (cy + 1) * CH > WB.y0) ctx.drawImage(groundChunk(cx, cy).cv, cx * CH * TS, cy * CH * TS);
    for (const b of geo.landmarks) if (b.ground) {
      const im = scenery(b.img);
      if (ok(im)) ctx.drawImage(im, b.x * TS, b.y * TS, b.w * TS, b.h * TS);
    }
    // 玩家放的物件：地板層（地板、橋）直接鋪；主層（牆、家具、建築）跟角色一起排前後
    const vis = [];
    for (const o of W.objs.values()) if (o.x >= vx0 - 8 && o.x <= vx1 + 1 && o.y >= vy0 - 1 && o.y <= vy1 + 8 && DEFS[o.d]) vis.push(o);
    for (const o of vis) if (WR.layerOf(DEFS[o.d]) === 'floor') drawObj(o);
    if (Q.build) Q.build.under(ctx, TS);
    // 由上往下畫（腳的位置越下面越晚畫，才會擋住後面的東西）
    const list = [];
    for (const o of vis) if (WR.layerOf(DEFS[o.d]) === 'main') list.push([o.y + (DEFS[o.d].h || 1) - 0.01, () => drawObj(o)]);
    for (const b of geo.buildings) if (!b.ground && b.x + b.w >= vx0 - 2 && b.x <= vx1 + 2 && b.y + b.h >= vy0 - 2 && b.y <= vy1 + 6) list.push([b.y + b.h, () => {
      const im = scenery(b.img), bx = (b.x + b.w / 2) * TS, by = (b.y + b.h) * TS;
      if (ok(im)) {
        // 可穿越的街廊或屋簷不遮住走到後方的玩家。
        const behind = o => Math.abs(o.rx * TS - bx) < im.width/2 + TS/2 && o.ry*TS < by && o.ry*TS > by-im.height;
        if (behind(me) || Array.from(others.values()).some(behind)) ctx.globalAlpha = 0.32;
        ctx.drawImage(im, Math.round(bx - im.width / 2), by - im.height);
        ctx.globalAlpha = 1;
      }
      else { ctx.fillStyle = b.state === 'site' ? '#b58b5a' : '#d9cbb0'; ctx.fillRect(b.x * TS, (b.y - 1) * TS, b.w * TS, (b.h + 1) * TS); }
    }]);
    for (const p of geo.props) if (p.x >= vx0 - 4 && p.x <= vx1 + 2 && p.y >= vy0 - 2 && p.y <= vy1 + 4) list.push([p.y + 1, () => {
      const im = scenery(p.k); if (!ok(im)) return;
      ctx.drawImage(im, Math.round((p.x + (p.w || 1) / 2) * TS - im.width / 2), (p.y + 1) * TS - im.height);
    }]);
    list.push([npc.y, () => drawChar({ ...npc, rx: npc.x, ry: npc.y }, XIAOMI)]);
    for (const o of others.values()) list.push([o.ry, () => drawChar(o, Q.CHARS[o.av] ? o.av : 0)]);
    list.push([me.ry, () => drawChar(me, me.c)]);
    if (Q.play) Q.play.draw(list, vx0, vy0, vx1, vy1);   // 採集點、怪物、掉落物（js/world/play.js）
    list.sort((a, b) => a[0] - b[0]).forEach(([, f]) => f());
    if (Q.play) Q.play.fx(ctx);
    if (Q.build) Q.build.over(ctx, TS);
    // 日夜：照裝置時間蓋一層顏色（黃昏偏橘、晚上偏藍）；晚上路燈和玩家的燈會亮
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const hr = Q.townHour ?? new Date().getHours() + new Date().getMinutes() / 60;
    const night = hr >= 18.5 || hr < 5.5;
    const tint = night ? 'rgba(20,24,72,.38)' : hr >= 17 ? 'rgba(255,128,48,.16)' : hr < 7 ? 'rgba(120,120,200,.18)' : '';
    if (tint) { ctx.fillStyle = tint; ctx.fillRect(0, 0, Wd, H); }
    const sx = (x) => x * Z - ox, sy = (y) => y * Z - oy;
    if (night) {
      ctx.globalCompositeOperation = 'lighter';
      const glow = (x, y, r) => { const g = ctx.createRadialGradient(sx(x), sy(y), 0, sx(x), sy(y), r * Z); g.addColorStop(0, 'rgba(255,200,110,.42)'); g.addColorStop(1, 'rgba(255,200,110,0)'); ctx.fillStyle = g; ctx.fillRect(sx(x) - r * Z, sy(y) - r * Z, r * 2 * Z, r * 2 * Z); };
      for (const p of geo.props) if (p.k === 'lamp') glow(p.x + 0.5, p.y - 1.2, 2.4);
      for (const o of vis) { const d = DEFS[o.d], f = (d.fn || []).find((k) => k.type === 'light'); if (f && o.dt.on) glow(o.x + (d.w || 1) / 2, o.y + (d.h || 1) - (ok(img(d.img)) ? img(d.img).height / TS * 0.8 : 1), d.glow || 2.4); }
      ctx.globalCompositeOperation = 'source-over';
    }
    // 名牌、建築名稱、對話泡泡：用螢幕座標畫字，字才清楚（夜色之後畫，字不會被蓋暗）
    const fs = Math.round(16 * Wd / (cv.clientWidth || Wd));
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    const label = (txt, x, y, col, size = fs) => { ctx.font = `900 ${size}px system-ui, sans-serif`; ctx.lineWidth = Math.max(3, size / 4); ctx.strokeStyle = '#23222e'; ctx.strokeText(txt, x, y); ctx.fillStyle = col; ctx.fillText(txt, x, y); };
    for (const b of geo.buildings) {
      if (b.state === 'soon' && near?.b !== b) continue;
      const im = ART[b.img], top = ok(im) ? b.y + b.h - im.height / TS : b.y - 1;   // 名牌放在建築圖上緣之上
      const x = sx(b.x + b.w / 2), y = sy(top - 0.25);
      // 玩家與載具走過屋簷時，建物名牌不蓋住玩家的頭與暱稱。
      if (Math.abs(x - sx(me.rx)) < (b.n.length + 2)*fs/2 && y >= sy(me.ry) - 40*S - fs && y <= sy(me.ry) + fs) continue;
      if (x > -200 && x < Wd + 200 && y > -50 && y < H + 50) label(b.n + (b.state === 'soon' ? '（準備中）' : ''), x, y, b.id ? '#ffe59b' : '#ffffff', Math.round(fs * 0.9));
    }
    for (const p of WR.PLACES) if (!p.town && !geo.places.some(l => Math.hypot(l.x-p.x,l.y-p.y) < 6)) { const x = sx(p.x + 0.5), y = sy(p.y - 3.2); if (x > -200 && x < Wd + 200 && y > -50 && y < H + 50) label(p.n, x, y, '#ffe9a8', Math.round(fs * 1.5)); }   // 鄉鎮名
    for (const o of vis) if (o.n) { const d = DEFS[o.d], im = img(d.img); label(o.n, sx(o.x + (d.w || 1) / 2), sy(o.y + (d.h || 1) - (ok(im) ? im.height / TS : 1) - 0.25), '#ffe9a8', Math.round(fs * 0.85)); }
    for (const [k, l] of W.lots) if (l.n) { const [lx, ly] = k.split(',').map(Number), x = sx((lx + 0.5) * WR.LOT), y = sy(ly * WR.LOT + 0.6); if (x > -200 && x < Wd + 200 && y > -50 && y < H + 50) label(l.n + (l.use ? '・' + l.use : ''), x, y, '#bff5c8', Math.round(fs * 0.9)); }
    const tag = (o, name, tt) => {
      const x = sx(o.rx), y = sy(o.ry) - (o.ride ? 40 : FOOT) * S - 4;
      label(name, x, y, o === me ? '#ffc93c' : '#ffffff');
      if (tt) label(tt, x, y - fs - 2, '#9fe0ff', Math.round(fs * 0.8));
      if (o.say && o.sayT > t) {
        ctx.font = `700 ${fs}px system-ui, sans-serif`;
        const w = ctx.measureText(o.say).width + fs, by = y - fs * (tt ? 3.2 : 2.2);
        ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#23222e'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(x - w / 2, by - fs * 1.1, w, fs * 1.6, fs / 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#23222e'; ctx.fillText(o.say, x, by + fs * 0.2);
      }
    };
    tag({ rx: npc.x, ry: npc.y }, '小米', '小鎮管理員');
    for (const o of others.values()) tag(o, o.n || '玩家', (Q.achvById[o.tt] || {}).title);
    const P = Q.prof.get(); tag(me, P.nick || '我', (Q.achvById[P.title] || {}).title);
  }

  // ===== 移動手感：起步／煞車有一點加速度（不會瞬間到全速也不會滑）、反向轉身更快、斜走一樣快、
  //       撞牆沿牆滑、差一點點對齊通道時自動往空的那邊推（不會卡在轉角）=====
  const clampX = (v) => Math.min(WB.x1 - 1.5, Math.max(WB.x0 + 1.5, v)), clampY = (v) => Math.min(WB.y1 - 1.5, Math.max(WB.y0 + 1.5, v));
  function facing(ix, iy) {   // 斜走時保持原本朝向，不會左右／上下一直跳
    const ax = Math.abs(ix), ay = Math.abs(iy), hd = ix < 0 ? 1 : 2, vd = iy < 0 ? 3 : 0;
    if (ax > ay * 1.25) return hd;
    if (ay > ax * 1.25) return vd;
    return me.d === hd || me.d === vd ? me.d : ax > ay ? hd : vd;
  }
  function nudge(axis, along) {   // 正面撞到東西：側邊 0.15～0.45 格內有空位就往那邊推
    const s0 = Math.abs(along);
    for (const o of [0.15, 0.3, 0.45]) for (const s of [1, -1]) {
      const p = s * Math.min(o, s0);
      if (axis === 'y' ? !hit(me.x + along, me.y + s * o) && !hit(me.x, me.y + p) : !hit(me.x + s * o, me.y + along) && !hit(me.x + p, me.y)) {
        if (axis === 'y') me.y += p; else me.x += p;
        return;
      }
    }
  }
  function move(dt) {
    let ix = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0) + joy.x, iy = (keys.has('dn') ? 1 : 0) - (keys.has('u') ? 1 : 0) + joy.y;
    const l = Math.hypot(ix, iy), lock = talk || !introDone || Q.map?.isOpen() || Q.play?.isOpen() || Q.play?.busy();
    const running = keys.has('run') || runTog;
    let tx = 0, ty = 0;
    if (!lock && l >= 0.25) {
      const k = Math.min(1, l) / l; ix *= k; iy *= k;   // 搖桿推一半＝走慢一點
      me.d = facing(ix, iy); me.sit = 0;
      const sp = me.ride ? Q.ITEMS.ITEMS[me.ride].speed : running ? RUN : WALK; tx = ix * sp; ty = iy * sp;
    }
    const brake = !tx && !ty, turn = tx * me.vx + ty * me.vy < 0;
    const rate = me.ride === 'car' ? (brake ? 42 : turn ? 36 : 22)
      : me.ride === 'scooter' ? (brake ? 34 : turn ? 30 : 20) : (brake ? 22 : turn ? 28 : 15);
    const a = Math.min(1, rate * dt);
    me.vx += (tx - me.vx) * a; me.vy += (ty - me.vy) * a;
    if (brake && Math.hypot(me.vx, me.vy) < 0.2) me.vx = me.vy = 0;
    const spd = Math.hypot(me.vx, me.vy);
    me.m = spd < 0.4 ? 0 : (me.ride || running) && spd > WALK * 1.05 ? 2 : 1;
    if (!spd) return;
    // 騎乘時把單幀位移分段檢查，手機掉幀也不能跨過一格寬的牆角。
    const count = me.ride ? Math.ceil(spd * dt / R) : 1;
    for (let i=0; i<count; i++) advance(dt/count, ix, iy);
  }
  function advance(dt, ix, iy) {
    const dx = me.vx * dt, dy = me.vy * dt, stuck = hit(me.x, me.y);   // 被蓋住（別人剛放了牆）→ 先讓你走出來
    const mostlyX = Math.abs(ix) > Math.abs(iy) * 2, mostlyY = Math.abs(iy) > Math.abs(ix) * 2;
    if (dx) { const nx = clampX(me.x + dx); if (stuck || !hit(nx, me.y)) me.x = nx; else { me.vx = 0; if (mostlyX) nudge('y', dx); } }
    if (dy) { const ny = clampY(me.y + dy); if (stuck || !hit(me.x, ny)) me.y = ny; else { me.vy = 0; if (mostlyY) nudge('x', dy); } }
  }

  // ===== 每一張：模擬（tick）和畫面（draw）分開 =====
  // 背景分頁沒有 rAF：每秒用 setInterval 推一次模擬（不畫、不移動、怪物停住），切回來從現在接著跑，不會一次補一大段
  function step(now) {
    if (!run) return;
    if ($('#town').hidden) return close();
    gameFrame = requestAnimationFrame(step);
    tick(now);
    draw();
  }
  function tick(now, bg) {
    const dt = Math.max(0, Math.min(bg ? 1 : 0.1, (now - (last || now)) / 1000)); last = Math.max(last, now); t += dt;
    if (bg) { keys.clear(); if (Q.play) Q.play.step(dt, t, true); if (Q.map) Q.map.saveFog(); return; }
    waterF = ((t * 2) | 0) % 2;
    move(dt);
    me.rx = me.x; me.ry = me.y;
    for (const o of others.values()) { const k = Math.min(1, dt * 10); o.rx += (o.x - o.rx) * k; o.ry += (o.y - o.ry) * k; }
    // 小米散步（只在客戶端；第三批改後端）
    if (npc.wait > 0) { npc.wait -= dt; npc.m = 0; } else {
      const dx = npc.tx - npc.x, dy = npc.ty - npc.y, d = Math.hypot(dx, dy);
      if (d < 0.1) { npc.wait = 2 + Math.random() * 3; const a = Math.random() * Math.PI * 2; const tx = 8.5 + Math.cos(a) * 3, ty = 18.5 + Math.sin(a) * 1.2; if (!hit(tx, ty)) [npc.tx, npc.ty] = [tx, ty]; }
      else { const s = Math.min(d, 1.6 * dt); npc.x += dx / d * s; npc.y += dy / d * s; npc.m = 1; npc.d = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 0); }
    }
    if (Q.play) Q.play.step(dt, t);
    if (Q.map) Q.map.step(dt);
    sendMove();
    const n = findNear();
    if (n !== near && !(n && near && n.b === near.b && n.npc === near.npc && n.o === near.o)) near = n;
    // 提示：附近的建築／人／物件優先，沒有就看腳邊的採集點（只在文字變了才動 DOM）
    const tip = near ? (near.npc ? '和小米說話' : near.o ? (near.o.n || near.d.name) : near.b.n + (near.b.state === 'soon' ? '（準備中）' : '')) + (Q.isTouch ? '・點「互動」' : '・按 E')
      : (Q.play && Q.play.tip()) || '';
    if (tip !== tipNow) {
      const button = $('#townAct');
      button.textContent = button.dataset.action = near ? '互動' : Q.play.action();
      tipNow = tip; $('#townTip').textContent = tip; $('#townTip').hidden = !tip; button.classList.toggle('ready', !!tip);
    }
  }
  setInterval(() => { if (run && document.hidden) tick(performance.now(), true); }, 1000);

  let bound = false, gameFrame = 0;
  function open() {
    if (run) {
      if (!$('#town').hidden) return;
      close();
    }
    cv = $('#townCv'); ctx = cv.getContext('2d');
    if (!bound) {
      bound = true;
      bindJoy($('#townJoy'));
      $('#townAct').onclick = act;
      $('#townSayBtn').onclick = openSay;
      $('#townRunBtn').onclick = () => { if (me.ride) return dismount(); runTog = !runTog; Q.store.set('qsj.townRun', runTog ? '1' : ''); showRun(); }; showRun();
      $('#townTalk').onclick = nextTalk;
      const f = $('#townSay');
      f.onsubmit = (e) => { e.preventDefault(); const i = f.querySelector('input'); sendSay(i.value); i.value = ''; f.hidden = true; i.blur(); };
      f.querySelector('input').onblur = () => setTimeout(() => { f.hidden = true; }, 150);
      addEventListener('resize', () => { if (run) { resetInput(); fit(); } });
    }
    Q.show('town');
    document.body.classList.add('townOn');
    const P = Q.prof.get(); me.c = Q.CHARS[P.avatar] ? P.avatar : 0;
    fit(); run = true; last = 0; near = undefined; tipNow = null;
    if (Q.play) Q.play.open();
    setNet(false, '連線中…'); connect();
    if (!Q.store.get('qsj.townIntro')) intro(); else introDone = true;
    gameFrame = requestAnimationFrame(step);
  }
  function close() {
    run = false; cancelAnimationFrame(gameFrame); resetInput(); talk = null; renderTalk(); clearTimeout(wsTimer);
    if (Q.map) { Q.map.close(); Q.map.saveFog(); }
    Q.play?.panel('');
    $('#townSay').hidden = true;
    if (Q.build) Q.build.toggle(false);
    document.body.classList.remove('townOn');
    if (ws) { const s = ws; ws = null; try { s.close(1000); } catch (e) { /* 已關 */ } }
    online = false; vehicles = []; dismount(); others.clear(); resetChunks();
    for (const p of pend.values()) p.no(new Error('offline'));
    pend.clear();
  }
  // 建造模式（js/world/build.js）用的介面
  Q.town = { open, close, _hit: hit, _me: me, _others: others, _step: step, _tick: tick,
    world: { W, ride, resetInput, DEFS, op, nick, me, others, drawObj, img, ok, cam: () => cam, canvas: () => $('#townCv'), say, online: () => online, TS, hit, wallet, t: () => t, near: () => near, act,
      send: (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); else { const [x, y] = M.spawn; me.x = me.rx = x + 0.5; me.y = me.ry = y + 0.5; } } } };   // send：離線時「回小鎮」直接在本機做   // _step：測試用，背景分頁沒有 rAF 時手動推進
})(window.Q);
