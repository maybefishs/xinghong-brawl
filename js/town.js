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
  const scenery = k => ART[k] || (ART[k] = load(/\.(svg|png)$/i.test(k) ? k : k + '.png'));
  const ok = (i) => i && i.complete && i.naturalWidth > 0;
  // 第三階段：沙盒世界。規則、世界狀態、素材登錄表都跟伺服器同一份（js/world/rules.js、art/world/assets.json）
  const WR = Q.WR, TR = Q.TRANSIT, INT = Q.interior, DEFS = WR.registry(Q.WORLD_ASSETS), W = WR.store(DEFS), CH = WR.CH, WB = WR.WORLD;
  const isPubRide = (k) => !!TR?.PUBLIC_RIDES.includes(k);
  const IMGS = {}, img = (p) => IMGS[p] || (IMGS[p] = (() => { const i = new Image(); i.src = p; return i; })());
  const trips = Q.FieldTrips?.create({ ...A, img, ok, row:XIAOMI, size:TS, foot:FOOT });
  const NICK = new Map();   // 玩家 id → 暱稱（地主、放東西的人顯示用）
  const nick = (id) => id === me.id ? '你' : NICK.get(id) || '玩家' + String(id).slice(0, 3);

  let cv, ctx, waterF = 0, S = 3, run = false, last = 0, t = 0, cam = { ox: 0, oy: 0 };
  // 室內空間、公車／火車搭乘、地標祝福增益（不改資料庫、不新增封包）
  let room = null, roomPos = { x: 0, y: 0 }, outPos = null, transitId = '', buffUntil = 0;
  // m：0 站著、1 走、2 跑；vx/vy：目前速度（格/秒，有加速度）；hurt：受擊閃到什麼時候
  const me = { x: M.spawn[0] + 0.5, y: M.spawn[1] + 0.5, d: 0, m: 0, vx: 0, vy: 0, c: 0, rx: 0, ry: 0, say: '', sayT: 0, id: '', hurt: 0 };
  const others = new Map();   // id → { n, av, tt, x, y, d, m, rx, ry, say, sayT }
  // 小鎮居民（小米、阿林、小雨、阿春姨、阿福伯、小葵）：作息、好感、自願委託、建築玩法都在 js/world/life/town-life*.js。
  // 等 Q.town.world 建好才建立；送禮、點餐要伺服器 api（Q.lifeApi），沒有就顯示「要等伺服器」。
  let lifeView = null;
  const life = () => lifeView || (lifeView = Q.TownLifeView && Q.town?.world ? Q.TownLifeView.create({
    world: Q.town.world, chars: A.chars, ok, size: TS, foot: FOOT, row: XIAOMI, api: Q.lifeApi,
    extra: { mi: [
      ['研究工作室與交換', () => Q.research.open()],
      ['小鎮怎麼玩？', () => say('小米', XIAOMI_LINES, true)],
      ['打開彰化全縣地圖', () => Q.map?.open('changhua')],
    ] },
  }) : null);
  // 建築門口：先問要用生活玩法還是進去（原本室內功能都保留）
  const LIFE_DOOR = { hq: ['hq', '小鎮委託板'], hall: ['hall', '小鎮人物誌'], museum: ['museum', '展品登錄'], temple: ['temple', '今日籤詩・聽講古'],
    games: ['arcade', '小葵的反應力挑戰'], shop: ['shop', '問阿林哪裡有好木頭'] };
  const HOME_OF = { '5,31': 'homeFu', '10,31': 'homeChun', '14,31': 'homeLin', '34,32': 'homeYu' };
  const STALL = { x: 19.5, y: 23.1 };   // 阿春姨點心攤前（攤位本身是實心道具）
  let lifeSkip = new Set();   // 正在外出採集（伺服器重播）的居民，小鎮裡就不再畫一個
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
    if (Q.research?.isOpen()) {
      if (e.type === 'keydown' && e.code === 'Escape') Q.research.close();
      return;
    }
    if (!run || e.target.closest?.('input, textarea')) return;
    const k = KEY[e.code];
    if (e.type === 'keydown') {
      if (e.repeat && !k) return;
      if (!$('#townIntro').hidden) return;
      if (talk) {
        if (e.code === 'Escape' && room) { talk = null; renderTalk(); return; }
        if (['KeyE','Enter','Space'].includes(e.code)) { e.preventDefault(); nextTalk(); }
        return;
      }
      if (Q.map?.isOpen()) { Q.map.key(e); return; }
      if (Q.play?.isOpen() && !['Escape','KeyI','Tab','KeyC','KeyP'].includes(e.code)) return;
      if (e.code === 'Escape' && room && !Q.play?.isOpen()) { leaveRoom(); return; }
      if (e.code === 'Escape' && Q.build?.isOn()) { Q.build.toggle(false); return; }
    }
    if (k) { e.preventDefault(); if (e.type === 'keydown') keys.add(k); else keys.delete(k); return; }
    if (e.type !== 'keydown') return;
    if (Q.map && Q.map.key(e)) return;     // M 世界地圖（js/world/map.js）
    if (Q.play && Q.play.key(e)) return;   // 道具列 1–8、背包、使用（js/world/play.js）
    if (['KeyE', 'Enter'].includes(e.code) || (e.code === 'Space' && !Q.play)) { e.preventDefault(); act(); }
    if (e.code === 'KeyT') { e.preventDefault(); openSay(); }
    if (e.code === 'KeyB' && Q.build && !room && !transitId) { e.preventDefault(); Q.build.toggle(); }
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
    else if (run && online) syncSchedule();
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
  // 沿用本站 HTTP Date，避免手機時間錯誤使班次整段偏移。不更動 Worker 的封包。
  let sample = 0;
  async function syncSchedule() {
    const id = ++sample, start = performance.now();
    try {
      const response = await fetch(location.origin + location.pathname, { method: 'HEAD', cache: 'no-store' });
      const end = performance.now(), date = Date.parse(response.headers.get('Date'));
      if (!run || id !== sample || !response.ok || !Number.isFinite(date) || end - start > 1200) return;
      const midpoint = (start + end) / 2;
      // HTTP Date 只精確到秒。固定取該秒中點，避免小幅時差也超出班次驗證窗。
      const age = Number(response.headers.get('Age') || 0);
      if (age >= 0) TR?.syncTime(date + age * 1000 + 500, midpoint);
    } catch { /* 離線時沿用上次校時 */ }
  }
  function connect() {
    syncSchedule();
    clearTimeout(wsTimer);
    const tok = Q.prof.token();
    if (!tok || !Q.NET.relay) return setNet(false, '離線：還沒有玩家身分，先回首頁連上伺服器');
    const url = Q.NET.relay.replace(/\/$/, '') + '/town' + (/[?&]relay=local\b/.test(location.search) ? '?dev=1' : '');
    let s; try { s = new WebSocket(url); } catch (e) { return retry(); }
    ws = s;
    s.onopen = () => s.send(JSON.stringify({ t: 'auth', tok }));
    s.onmessage = (ev) => { if (ws === s) recv(JSON.parse(ev.data)); };
    s.onclose = (ev) => { if (ws !== s) return; ws = null; online = false; trips?.clear(); Q.research?.reset(); vehicles = []; transitId = ''; dismount(); others.clear(); resetChunks(); for (const p of pend.values()) p.no(new Error('offline')); pend.clear(); if (ev.code === 4002) return setNet(false, '你在另一個視窗進了小鎮'); if (ev.code === 4001) return setNet(false, '身分驗證失敗，回首頁重新整理'); retry(); };
  }
  let vehicles = [];
  function showRun() {
    const b = $('#townRunBtn');
    const riding = !!me.ride || !!transitId;
    b.classList.toggle('on', riding || runTog);
    b.classList.toggle('riding', !!me.ride && !isPubRide(me.ride));
    if (me.ride && !isPubRide(me.ride) && Q.ITEMS.ITEMS[me.ride]?.icon) b.style.setProperty('--vehicle', 'url(' + new URL(Q.ITEMS.ITEMS[me.ride].icon, document.baseURI).href + ')');
    else b.style.removeProperty('--vehicle');
    b.setAttribute('aria-pressed', String(riding || runTog));
    b.textContent = riding ? '下車' : '跑';
    b.title = riding ? '下車（桌機按 V）' : '跑步（桌機按住 Shift）';
  }
  function ride(kind) {
    if (transitId) alightTransit();
    if (kind && (room || !online || !vehicles.includes(kind) || Q.play?.have(kind) !== 1)) return false;
    me.ride = kind; me.sit = 0;
    me.m = me.vx = me.vy = 0;
    showRun();
    return true;
  }
  function boardTransit(vid, stopId) {
    if (!TR || !online || transitId) return false;
    const v = TR.vehicleById(vid);
    if (!TR.canBoard(v, me.x, me.y, stopId)) {
      toast('班車未停靠本站，請重新確認班次');
      return false;
    }
    if (room) { room = null; outPos = null; }
    if (Q.build?.isOn()) Q.build.toggle(false);
    transitId = v.id;
    me.ride = v.kind;
    me.sit = 0;
    me.x = me.rx = v.x; me.y = me.ry = v.y; me.d = v.d; me.m = v.moving ? 2 : 0;
    me.vx = me.vy = 0;
    showRun();
    Q.play?.changed();
    sendMove(true);
    Q.sfx?.(v.kind === 'train' ? 'townTrain' : 'townBus');
    toast(`已搭上${v.name}（按 V 或點「下車」隨時下車）`);
    return true;
  }
  function alightTransit() {
    if (!transitId) return false;
    const v = TR ? TR.vehicleById(transitId) : null;
    const [ex, ey] = v ? TR.alightPoint(v) : [Math.floor(me.x), Math.floor(me.y)];
    transitId = '';
    me.ride = ''; me.m = me.vx = me.vy = 0;
    me.x = me.rx = ex + 0.5; me.y = me.ry = ey + 0.5; me.d = 0;
    showRun();
    Q.play?.changed();
    sendMove(true);
    toast('已下車' + (v?.stop ? '・' + v.stop.n : ''));
    return true;
  }
  function dismount() {
    if (transitId) return alightTransit();
    if (me.ride) { ride(''); Q.play?.changed(); }
  }
  function enterRoom(roomId, title, doorPos) {
    if (!INT) return;
    if (transitId) alightTransit();
    if (me.ride) dismount();
    if (Q.build?.isOn()) Q.build.toggle(false);
    Q.map?.close(); Q.play?.panel('');
    if (doorPos) { me.x = me.rx = doorPos[0] + 0.5; me.y = me.ry = doorPos[1] + 0.5; sendMove(true); }
    room = INT.roomFor(roomId, title);
    outPos = [me.x, me.y];
    roomPos = { x: room.spawn[0], y: room.spawn[1] };
    me.d = 3; me.m = me.vx = me.vy = 0;
    resetInput();
    Q.sfx?.('townDoor');
    Q.ambientRain?.(false);
    toast(`進入「${room.title}」（走到底部黃色門墊或按 Esc 離開）`);
  }
  function leaveRoom() {
    if (!room) return;
    const prev = room.title;
    room = null;
    if (outPos) { me.x = me.rx = outPos[0]; me.y = me.ry = outPos[1]; outPos = null; }
    me.d = 0; me.m = me.vx = me.vy = 0;
    resetInput();
    Q.sfx?.('townDoor');
    toast(`離開「${prev}」`);
  }
  function toast(s) {
    const el2 = $('#townToast'); if (!el2) return;
    el2.textContent = s; el2.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { el2.hidden = true; }, 2200);
  }
  function applyBuff(heal, speedSec, msg) {
    if (heal && Q.play?.setHp) Q.play.setHp(Q.ITEMS.HP);
    if (speedSec) buffUntil = Math.max(buffUntil, t + speedSec);
    if (heal || speedSec) Q.sfx?.('townBless');
    if (msg) toast(msg);
  }
  function retry() { if (!run) return; setNet(false, '連線中斷，重新連線…'); wsTimer = setTimeout(connect, Math.min(16000, 1000 * 2 ** wsTry++)); }
  function setNet(on, msg) { online = on; $('#townNet').textContent = msg || (on ? `線上 ${others.size + 1} 人` : '離線'); $('#townNet').classList.toggle('on', on); }
  function recv(m) {
    if (m.t === 'init') {
      vehicles = Q.ITEMS.VEHICLES.filter(k => m.vehicles?.includes(k)); ride('');
      wsTry = 0; sent = ''; me.id = m.you; Object.assign(me, { x: m.me.x, y: m.me.y, d: m.me.d });
      me.rx = me.x; me.ry = me.y; others.clear();
      for (const p of m.others) { others.set(p.id, { ...p, rx: p.x, ry: p.y }); NICK.set(p.id, p.n); }
      Q.play?.resetGear();
      wallet(m.wal);
      setNet(true);
      Q.research?.sync();
      return;
    }
    if (m.t === 'research') return Q.research?.shared(m);
    if (m.t === 'join') { others.set(m.p.id, { ...m.p, rx: m.p.x, ry: m.p.y }); NICK.set(m.p.id, m.p.n); return setNet(true); }
    if (m.t === 'chunk') { gotChunk(m); if (Q.build) Q.build.changed(); return; }
    if (m.t === 'w') {
      worldEvents(m.ev);
      if (m.walk && trips?.receive(m)) Q.research?.tripChanged?.();
      return;
    }
    if (m.t === 'wal') { wallet(m.wal); Q.research?.walletChanged(); return; }
    if (m.t === 'ok' || m.t === 'err') {
      if (m.wal) wallet(m.wal);
      if (m.research) Q.research?.receive(m.research);
      const p = pend.get(m.q); if (!p) return; pend.delete(m.q);
      return m.t === 'ok' ? p.ok(m) : p.no(Object.assign(new Error(m.e), { code: m.e }));
    }
    if (m.t === 'bye') { others.delete(m.id); return setNet(true); }
    if (m.t === 'mv') { const o = others.get(m.id); if (o) Object.assign(o, { x: m.x, y: m.y, d: m.d, m: m.m, ride: (vehicles.includes(m.ride) || isPubRide(m.ride)) ? m.ride : '' }); return; }
    if (m.t === 'fix') {
      if (!m.ride) {
        if (transitId) toast('班車已離站或連線不同步，請重新搭乘');
        transitId = ''; dismount();
      }
      me.x = me.rx = m.x; me.y = me.ry = m.y;
      if (room) outPos = [m.x, m.y];
      return;
    }
    if (m.t === 'say') { const o = m.id === me.id ? me : others.get(m.id); if (o) { o.say = m.s; o.sayT = t + 5; } }
  }
  function sendMove(force) {
    if (!ws || ws.readyState !== 1 || !online || (!force && t - sentAt < WR.MOVE_INTERVAL)) return;
    const msg = JSON.stringify({ t: 'mv', x: Math.round(me.x * 100) / 100, y: Math.round(me.y * 100) / 100, d: me.d, m: me.m, ride: me.ride || '' });
    if (!force && msg === sent) return;
    // 剛走到站牌後立即上車，第一包可能落在伺服器 40ms 節流期內。
    // 下一個正常移動週期再確認一次，停靠時也不會永遠漏掉上車。
    ws.send(msg); sent = force && transitId ? '' : msg; sentAt = t;
  }

  // ===== 互動 =====
  const XIAOMI_LINES = [
    '我是小米，星鴻物語的管理員！大家打遊戲賺到的金幣和建材，都可以拿來一起蓋小鎮。',
    '小鎮外面的荒地可以認領！點「建造」→「土地」認領一塊，就能鋪地、砌牆、擺家具，蓋自己的房子。',
    '小鎮裡是公共土地：大家可以擺長椅、路燈、樹這些公共設施，但別人的東西只有他自己能動。',
    '電玩遊樂場可以回到星鴻快打、星鴻狂飆和爆爆樂；榮譽殿堂看排行，紀念館看圖鑑。',
    '小鎮住了六位居民，每個人都有自己的作息。常聊天會變熟；大家拜託的事都是自願的，想幫再幫。建築門口也各有玩法，走過去看看！',
  ];
  const FORTUNES = ['上上籤：今天的補刀全部命中，下午茶有人請。', '上籤：甩尾過彎特別順，記得多存幾瓶 N₂O。', '中籤：水球放太多會困到自己，留條退路。',
    '中籤：會議很長，但便當很好吃。', '上籤：必殺時機剛剛好，連沛董都誇你。', '下籤（不要緊）：今天適合練習，不適合打排位。', '上上籤：揪團成功，四人到齊。', '中籤：香蕉皮要丟在彎道後面才有效。'];
  // 玩家放的物件：有功能元件（不是純裝飾）的才能互動；站在占地旁邊 1 格內
  const ACTIVE = new Set(['seat', 'bed', 'light', 'sign', 'notice', 'portal', 'fortune', 'storage', 'shop']);
  const fnOf = (d) => (d.fn || []).find((f) => ACTIVE.has(f.type));
  function targets() {
    const list = [];
    // 正在經過或停靠中的公車（優先讓你直接按互動上車）
    if (TR) for (const v of TR.vehiclesAt()) {
      if (v.kind === 'bus' && TR.canBoard(v, me.x, me.y)) list.push({ x: v.x, y: v.y, transit: v, pri: 0.7 });
    }
    for (const b of geo.buildings) list.push({ x: b.door[0] + 0.5, y: b.door[1] + 0.5, b });
    // 未另設獨立建物的台鐵小站（花壇、大村、永靖、社頭）仍可進月台搭車
    if (TR) for (const st of TR.RAIL_STATIONS) {
      if (geo.buildings.some((b) => b.id === st.id)) continue;
      list.push({ x: st.exit[0] + 0.5, y: st.exit[1] + 0.5, station: st });
    }
    // 大肚溪 4 座道路跨河橋梁北端台中交界檢查點
    for (const br of WR.BRIDGES || []) {
      if (br.rail) continue;
      const sp = WR.bridgeSpan(br);
      list.push({ x: br.x + br.w / 2, y: sp.y0 + 0.5, bridge: br });
    }
    // 附近線上玩家（互動涵蓋打招呼與自由說話）
    for (const [id, o] of others) {
      if (Math.hypot(o.rx - me.x, o.ry - me.y) < 2.2) list.push({ x: o.rx, y: o.ry, peer: { id, ...o } });
    }
    // 居民（站著、走著都能搭話）與阿春姨點心攤
    const lv = life();
    if (lv) {
      for (const s of lv.life.all()) if (!s.hidden && !lifeSkip.has(s.n) && Math.abs(s.x - me.x) < 3 && Math.abs(s.y - me.y) < 3) list.push({ x: s.x, y: s.y, res: s.key, rn: s.n, pri: 0.2 });
      list.push({ x: STALL.x, y: STALL.y, stall: 1 });
    }
    for (const o of W.objs.values()) {
      const d = DEFS[o.d];
      const isDoor = o.d === 'door';
      if (!d || (!fnOf(d) && !isDoor) || Math.abs(o.x - me.x) > 6 || Math.abs(o.y - me.y) > 6) continue;
      const w = d.w || 1, h = d.h || 1;
      list.push({ x: Math.max(o.x, Math.min(o.x + w, me.x)), y: Math.max(o.y, Math.min(o.y + h + 0.4, me.y)), o, d, isDoor });
    }
    return list;
  }
  function findNear() {
    if (room) {
      const sp = INT.nearSpot(room, roomPos.x, roomPos.y);
      if (sp) return { spot: sp };
      if (INT.atExit(room, roomPos.x, roomPos.y)) return { exit: 1 };
      return null;
    }
    let best = null, bd = 1.6;
    for (const o of targets()) {
      const d = Math.hypot(o.x - me.x, o.y - me.y) - (o.pri || (o.o ? 0.3 : 0));
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }
  function transitMenu(stopId, title, kind, extra) {
    const trips = TR ? TR.nextAtStop(stopId, TR.now(), kind, true) : [];
    // 每個按鈕固定一條線的一個方向。點擊時再檢查畫面上的那班車仍停靠本站。
    const choices = trips.map((_, i) => ['', () => boardTransit(trips[i].vid, stopId)]);
    choices.push(extra, ['關閉', () => {}]);
    say(title, [trips.length ? '班車停靠本站時，點選班次上車。' : '目前查無班次。'], false, choices);
    let nextUpdate = 0;
    talk.refresh = () => {
      const now = TR.now();
      if (now < nextUpdate) return;
      nextUpdate = now + 200;
      const live = TR.nextAtStop(stopId, now, kind, true);
      const buttons = $('#townTalkChoices').children;
      trips.forEach(({ routeId, dirLabel }, i) => {
        const a = live.find(v => v.routeId === routeId && v.dirLabel === dirLabel);
        if (!a) { buttons[i].disabled = true; buttons[i].textContent = '班次已變更'; return; }
        trips[i] = a;
        const line = kind === 'bus' ? a.code + ' ' + a.dirLabel : (a.routeId === 'train_jiji' ? '集集線 ' : '') + a.dirLabel.slice(0, 2) + '區間車';
        const state = a.atPlatform ? '上車 ' + a.dwellLeft + '秒' : '還有 ' + a.etaSec + '秒';
        buttons[i].textContent = line + '・' + state;
        buttons[i].disabled = !online || !a.atPlatform;
      });
    };
    if (trips.length) talk.refresh();
    else delete talk.refresh;
  }
  function openBusMenu(stopId, title) {
    transitMenu(stopId, title || '彰化客運站牌', 'bus', ['說話', openSay]);
  }
  function openTrainMenu(stationId, title) {
    transitMenu(stationId, title || '台鐵月台', 'train', ['查看彰化地圖', () => Q.map?.open('changhua')]);
  }
  function useRoomSpot(sp) {
    const wallet = Q.prof.get(), mats = wallet.mats || {};
    if (sp.act === 'train_board') return openTrainMenu(sp.stationId, room.title + '・月台');
    if (sp.act === 'train_board_info') return openTrainMenu(sp.stationId, room.title + '・時刻表');
    if (sp.act === 'bus_info') return openBusMenu(sp.stopId, room.title);
    if (sp.act === 'hsr_gate') return say('高鐵彰化站檢票口', ['北上台中站、南下雲林站即將於跨縣市版本開放！', '目前可由大廳旁搭乘彰化客運 7 路高鐵快捷公車往返田中、北斗、田尾、永靖與員林。'], false, [
      ['看 7 路高鐵快捷公車', () => openBusMenu('hsr', '高鐵彰化站公車月台')],
      ['看台灣世界地圖', () => Q.map?.open('taiwan')],
      ['關閉', () => {}],
    ]);
    if (sp.act === 'roundhouse_tour') {
      const c = Q.map?.revealArea(36, -32, 4) || 0;
      applyBuff(true, 45, c ? `參觀百年扇形車庫與蒸汽火車頭！已揭開 ${c} 塊北彰視野並恢復體力！` : '全台唯一保存完整的扇形車庫與國寶蒸汽火車頭！體力已恢復！');
      return say('彰化扇形車庫導覽', ['建於 1922 年的國定古蹟彰化扇形車庫，12 股放射狀軌道圍繞著中央轉車台，館內珍藏 CK124 等國寶級蒸汽火車頭。', '走出車庫往南即可抵達彰化火車站與民生地下道！']);
    }
    if (sp.act === 'glass_bless') {
      const c = Q.map?.revealArea(-86, 2, 4) || 0;
      applyBuff(true, 90, `琉璃媽祖庇佑！體力全滿＋90 秒庇佑加速${c ? `（揭開 ${c} 塊鹿港濱海視野）` : ''}！`);
      return say('玻璃媽祖廟・琉璃祈福', ['（擲筊……聖筊！七萬片琉璃折射出璀璨藍光！）', FORTUNES[(Math.random() * FORTUNES.length) | 0]]);
    }
    if (sp.act === 'open_shop') return Q.play ? Q.play.panel('shop') : say('建材商店', ['商店整理中。']);
    if (sp.act === 'open_craft') return Q.play ? Q.play.panel('craft') : say('工作台', ['合成台整理中。']);
    if (sp.act === 'open_map') return Q.map?.open('changhua');
    if (sp.act === 'hq_board') return say('星鴻公告欄', [`目前持有 ${wallet.coins || 0} 金幣、木材 ${mats.wood || 0}、石材 ${mats.stone || 0}、磚塊 ${mats.brick || 0}。`, '彰化全縣 26 鄉鎮百大真實地標、台鐵縱貫線＋集集線 9 站與彰化客運／員林客運 6 條定時路線皆已上線！'], false, [
      ['跟大家說話', openSay], ['打開彰化地圖', () => Q.map?.open('changhua')], ['關閉', () => {}],
    ]);
    if (sp.act === 'temple_bless') {
      applyBuff(true, 90, '土地公庇佑！體力回滿＋步行加速 90 秒');
      return say('土地公廟・求籤', ['（擲筊……聖筊！）', FORTUNES[(Math.random() * FORTUNES.length) | 0], '已獲得神明庇佑：體力全滿，步行更輕快！']);
    }
    if (sp.act === 'rest') { applyBuff(true, 0, sp.msg); return say(sp.n, [sp.msg]); }
    if (sp.act === 'buff') { applyBuff(sp.heal, sp.speedSec, sp.msg); return say(sp.n, [sp.msg]); }
    if (sp.act === 'portal') return leaveTo(sp.to);
    if (sp.act === 'meta') return openMeta(sp.btn);
    if (sp.act === 'say_prompt') return say(sp.n, [sp.msg], false, [['自由說話…', openSay], ['嗨大家好！', () => sendSay('嗨大家好！')], ['關閉', () => {}]]);
  }
  const PORTAL = { brawl: ['星鴻快打', () => leaveTo('brawl')], kart: ['星鴻狂飆', () => leaveTo('kart')], pop: ['星鴻爆爆樂', () => leaveTo('pop')], codex: ['星鴻圖鑑', () => openMeta('#btnCodex')], lb: ['排行', () => openMeta('#btnLb')] };
  function useObj(o, d) {
    if (o.d === 'door') return enterRoom('home', o.n || `${nick(o.ow)}的家`, [o.x, o.y + 1]);
    const f = fnOf(d), name = o.n || d.name, mine = WR.canEdit(W, me.id, o), by = `（${nick(o.ow)}放的）`;
    const edit = mine && Q.build ? [['設定', () => Q.build.edit(o)], ['關閉', () => {}]] : null;
    if (f.type === 'seat') { dismount(); Object.assign(me, { x: o.x + (d.w || 1) / 2, y: o.y + 0.7, d: 0, sit: 1 }); applyBuff(true, 0); return say(name, ['你坐下來休息了一下，體力恢復了！']); }
    if (f.type === 'bed') { applyBuff(true, 0, '小睡一下，體力全部補滿！'); return say(name, ['（呼……小睡一下，精神飽滿、體力全滿！）']); }
    if (f.type === 'light') return mine ? op({ op: 'set', id: o.id, dt: { on: !o.dt.on } }).catch(() => {}) : say(name, [`這盞燈${o.dt.on ? '亮著' : '關著'}。${by}`]);
    if (f.type === 'sign' || f.type === 'notice') return say(name, [o.dt.text || '（上面還沒寫字）', by], false, edit);
    if (f.type === 'portal') { const p = PORTAL[o.dt.to] || PORTAL.brawl; return say(name, [`要去「${p[0]}」嗎？`], false, [['出發', p[1]], ['不要', () => {}]]); }
    if (f.type === 'fortune') { applyBuff(true, 60); return say(name, ['（擲筊……）', FORTUNES[(Math.random() * FORTUNES.length) | 0]]); }
    if (f.type === 'shop') return say(o.dt.title || name, ['擺攤交易第二批開放：到時可以自訂商品與價格。', by], false, edit);
    if (f.type === 'storage') {
      const inv = Q.play ? Q.play.inv() : {};
      const owned = Object.entries(inv).filter(([, n]) => n > 0).map(([k, n]) => `${Q.ITEMS.ITEMS[k]?.n || k} ×${n}`);
      return say(name, [owned.length ? `目前隨身與儲物清單：${owned.slice(0, 10).join('、')}${owned.length > 10 ? '…' : ''}` : '目前背包與儲物櫃都是空的，出鎮採集材料吧！', by], false, [
        ['打開背包整理', () => Q.play?.panel('bag')],
        ['打開合成台', () => Q.play?.panel('craft')],
        ...(edit ? [edit[0]] : []),
        ['關閉', () => {}],
      ]);
    }
  }
  function openQuickTalk() {
    say('互動・說話', ['要跟大家說點什麼嗎？'], false, [
      ['自由輸入說話…', openSay],
      ['「大家好！」', () => sendSay('大家好！')],
      ['「一起搭公車或火車嗎？」', () => sendSay('一起搭公車或火車嗎？')],
      ['「來逛彰化！」', () => sendSay('來逛彰化！')],
      ['取消', () => {}],
    ]);
  }
  function act() {
    if (Q.map?.isOpen() || Q.play?.isOpen() || Q.build?.isOn()) return;
    if (talk) return nextTalk();
    if (transitId) return alightTransit();
    if (room) {
      const n = near;
      if (n?.spot) return useRoomSpot(n.spot);
      if (n?.exit) return leaveRoom();
      return say(room.title, ['要做什麼呢？'], false, [['說一句話…', openSay], ['離開建築', leaveRoom], ['繼續逛', () => {}]]);
    }
    const n = near;
    if (!n) {
      if (Q.play && Q.play.tip()) return Q.play.use();   // 有採集點／怪物時優先採集或攻擊
      return openQuickTalk();                            // 平地無目標時，互動直接涵蓋說話功能
    }
    if (n.transit) return boardTransit(n.transit.id);
    if (n.peer) return say(n.peer.n || '夥伴', [`站在 ${n.peer.n || '夥伴'} 旁邊，要互動一下嗎？`], false, [
      ['打招呼「嗨！」', () => sendSay(`嗨 ${n.peer.n || ''}！`)],
      ['自由說話…', openSay],
      ['揪團「一起搭車吧！」', () => sendSay('一起搭公車或火車吧！')],
      ['取消', () => {}],
    ]);
    if (n.bridge) return say(n.bridge.n, [n.bridge.note, `此橋北端即為${n.bridge.to}交界；大肚溪北岸其餘水域皆無法通行，只有指定橋梁能前往台中。`], false, [
      ['查看台灣地圖（台中預告）', () => Q.map?.open('taiwan')],
      ['說話留念', openSay],
      ['關閉', () => {}],
    ]);
    if (n.station) return enterRoom(n.station.id, n.station.n, n.station.exit);
    if (n.o) return useObj(n.o, n.d);
    if (n.res) return life().talk(n.res);
    if (n.stall) return life().venue('stall');
    const b = n.b;
    if (b.enter) return enterRoom(b.enter, b.n, b.door);
    if (b.id === 'bus') return openBusMenu('bus', '彰化客運總站');
    if (b.id === 'buddha') return say('八卦山大佛', [b.note], false, [
      ['登高遠眺（揭開大範圍迷霧）', () => { const c = Q.map?.revealArea(24, 18, 5) || 0; toast(c ? `居高臨下！已揭開 ${c} 塊彰化平原視野！` : '整片彰化平原已經一目了然！'); }],
      ['參拜祈福（回滿血＋庇佑加速）', () => applyBuff(true, 90, '大佛庇佑！體力全滿，獲得 90 秒精力加速！')],
      ['大喊一聲（說話）', openSay],
      ['離開', () => {}],
    ]);
    if (b.id === 'minsheng') {
      applyBuff(false, 30, '穿過民生地下道！免等平交道、順行加速 30 秒');
      return say('民生地下道', [b.note, '台鐵鐵軌從地下道正上方跨越，南接市區、北通大肚溪橋。'], false, [
        ['打開彰化地圖', () => Q.map?.open('changhua')],
        ['說話', openSay],
        ['繼續前進', () => {}],
      ]);
    }
    if (b.id === 'gas_yuanlin' || b.id === 'gas_lukang' || b.id === 'gas_shengang') {
      return say(b.n, [b.note], false, [
        ['免費加油保養（回血＋滿油加速 90 秒）', () => applyBuff(true, 90, `${b.n}保養完成！體力回滿、獲得 90 秒滿油順行加速！`)],
        ['查看彰化地圖', () => Q.map?.open('changhua')],
        ['說話', openSay],
        ['離開', () => {}],
      ]);
    }
    if (b.id === 'lighthouse') {
      return say('王功漁港燈塔', [b.note], false, [
        ['登塔遠眺（揭開西海岸迷霧）', () => { const c = Q.map?.revealArea(-165, 165, 5) || 0; toast(c ? `海天一色！已揭開 ${c} 塊西海岸王功與大城視野！` : '西海岸視野已經全部明朗！'); }],
        ['吹海風休憩（回滿體力＋加速）', () => applyBuff(true, 75, '王功海風好涼爽！體力回滿＋加速 75 秒！')],
        ['看 6900 鹿港王功公車', () => openBusMenu('wanggong', '王功公車站')],
        ['離開', () => {}],
      ]);
    }
    if (b.id === 'flower_garden') {
      return say('田尾公路花園', [b.note], false, [
        ['漫步賞花（回滿體力＋花香加速 60 秒）', () => applyBuff(true, 60, '田尾花海好香！體力回滿、獲得 60 秒花香元氣！')],
        ['看 7 路高鐵快捷公車', () => openBusMenu('tianwei', '田尾公路花園公車站')],
        ['說話', openSay],
        ['離開', () => {}],
      ]);
    }
    if (b.id === 'shunze_temple') {
      return say(b.n, [b.note], false, [
        ['領取順澤宮冠軍帽庇佑（回血＋120 秒冠軍加速）', () => { const c = Q.map?.revealArea(b.x, b.y, 4) || 0; applyBuff(true, 120, `戴上埔鹽順澤宮冠軍帽！體力全滿＋冠軍加速 120 秒${c ? `（揭開 ${c} 塊迷霧）` : ''}！`); }],
        ['抽支平安籤', () => { applyBuff(true, 90); say(b.n + '・求籤', ['（擲筊……聖筊！）', FORTUNES[(Math.random() * FORTUNES.length) | 0]]); }],
        ['說話', openSay],
        ['離開', () => {}],
      ]);
    }
    if (b.cat === 'skybridge') {
      return say(b.n, [b.note], false, [
        ['登橋遠眺（揭開周圍大範圍迷霧＋高架加速 60 秒）', () => { const c = Q.map?.revealArea(b.x, b.y, 4) || 0; applyBuff(true, 60, `走上${b.n}！視野大開${c ? `（揭開 ${c} 塊迷霧）` : ''}，獲得 60 秒高架順行加速！`); }],
        ['打開彰化全縣地圖', () => Q.map?.open('changhua')],
        ['說話留念', openSay],
        ['離開', () => {}],
      ]);
    }
    if (b.cat === 'hospital') {
      return say(b.n, [b.note], false, [
        ['免費看診急救（體力回滿＋康復加速 60 秒）', () => applyBuff(true, 60, `${b.n}照護完成！體力回滿 20/20，獲得 60 秒活力恢復加速！`)],
        ['打開彰化地圖', () => Q.map?.open('changhua')],
        ['說話', openSay],
        ['離開', () => {}],
      ]);
    }
    if (b.cat === 'temple') {
      return say(b.n, [b.note], false, [
        ['參拜求籤祈福（回血＋揭開迷霧＋75 秒庇佑）', () => { const c = Q.map?.revealArea(b.x, b.y, 3) || 0; applyBuff(true, 75, `${b.n}祈福完成！${c ? `揭開 ${c} 塊迷霧，` : ''}體力全滿＋加速 75 秒！`); say(b.n + '・求籤', ['（擲筊……聖筊！）', FORTUNES[(Math.random() * FORTUNES.length) | 0]]); }],
        ['打開彰化地圖', () => Q.map?.open('changhua')],
        ['說話', openSay],
        ['離開', () => {}],
      ]);
    }
    if (b.cat === 'lukang_st') {
      return say(b.n, [b.note], false, [
        ['品嚐老街美食／逛店（回滿體力＋75 秒元氣加速）', () => applyBuff(true, 75, `在${b.n}吃飽逛足！體力全滿、獲得 75 秒老街元氣加速！`)],
        ['看 6900／6906 鹿港公車', () => openBusMenu('lukang-street', '鹿港老街公車站')],
        ['說話', openSay],
        ['離開', () => {}],
      ]);
    }
    if (b.cat === 'market') {
      return say(b.n, [b.note], false, [
        ['大啖彰化在地小吃（回滿體力＋75 秒美食加速）', () => applyBuff(true, 75, `在${b.n}大快朵頤！體力回滿、獲得 75 秒美食元氣加速！`)],
        ['說話', openSay],
        ['離開', () => {}],
      ]);
    }
    if (b.cat === 'school') {
      return say(b.n, [b.note], false, [
        ['打卡進修（回滿體力＋60 秒輕快步行）', () => applyBuff(true, 60, `在${b.n}完成進修打卡！體力回滿、步伐輕快 60 秒！`)],
        ['打開彰化全縣地圖', () => Q.map?.open('changhua')],
        ['打開星鴻圖鑑', () => openMeta('#btnCodex')],
        ['離開', () => {}],
      ]);
    }
    if (b.cat === 'industry') {
      return say(b.n, [b.note], false, [
        ['產業巡禮（回滿體力＋60 秒職人加速）', () => applyBuff(true, 60, `參觀${b.n}收穫滿滿！體力全滿、獲得 60 秒職人加速！`)],
        ['打開合成工作台', () => Q.play?.panel('craft')],
        ['打開彰化地圖', () => Q.map?.open('changhua')],
        ['離開', () => {}],
      ]);
    }
    if (b.cat === 'tourism') {
      return say(b.n, [b.note], false, [
        ['景點拍照打卡（揭開周圍迷霧＋回血＋45 秒加速）', () => { const c = Q.map?.revealArea(b.x, b.y, 3) || 0; applyBuff(true, 45, `${b.n}打卡成功！${c ? `揭開 ${c} 塊彰化視野，` : ''}獲得 45 秒旅人加速！`); }],
        ['打開彰化地圖', () => Q.map?.open('changhua')],
        ['說話留念', openSay],
        ['離開', () => {}],
      ]);
    }
    if (b.act === 'landmark') return say(b.n, [b.note], false, [['說話', openSay], ['關閉', () => {}]]);
    if (b.act === 'games') return lifeDoor(b, 'arcade');
    if (b.act === 'hall') return lifeDoor(b, 'hall');
    if (b.act === 'museum') return lifeDoor(b, 'museum');
    if (b.act === 'temple') return lifeDoor(b, 'temple');
    if (b.act === 'xiaomi') return enterRoom('studio', b.n, b.door);
    if (b.act === 'hq') return lifeDoor(b, 'hq');
    if (b.act === 'shop') return lifeDoor(b, 'shop');
    if (b.act === 'home') return lifeDoor(b, 'home');
    if (b.act === 'site') return say(b.n, ['這塊地要蓋什麼，之後由大家提案、投票決定！小鎮外面的荒地現在就能認領來蓋。']);
  }
  function lifeDoor(b, roomId) {
    const lv = life(), home = b.act === 'home' ? HOME_OF[b.door.join(',')] : '', d = LIFE_DOOR[b.act];
    if (!lv || (!d && !home)) return enterRoom(roomId, b.n, b.door);
    const label = home ? `敲門拜訪${Q.LIFE.PLACES[home].n.replace(/家$/, '')}` : d[1];
    say(b.n, ['要做什麼呢？'], false, [
      [label, () => lv.venue(home ? 'home:' + home : d[0])],
      [home ? '進去（休息、合成）' : '進去逛逛', () => enterRoom(roomId, b.n, b.door)],
      ['離開', () => {}],
    ]);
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
    const finish = () => { if (done) return; done = true; box.hidden = true; introDone = true; say('小米', ['哇！你們真的來了！', '我是小米，這座小鎮的管理員。這塊地現在交給星鴻夥伴們了，想怎麼蓋就怎麼蓋！',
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
    // 牧場物語／饑荒比例：手機橫向約 6.5 格高、桌機約 8～8.8 格高（每格 56–96 CSS px，整數倍像素清晰不糊）
    const targetTiles = cv.clientHeight <= 480 ? 6.5 : cv.clientHeight <= 760 ? 8 : 8.8;
    S = Math.max(2, Math.round(cv.height / (targetTiles * TS)));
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
  // 高細節 16-bit 四向載具像素圖（載入前自動退回下方既有向量畫法，0 破圖）
  function rideSprite(kind, d) {
    const face = d === 0 ? 'front' : d === 3 ? 'back' : 'side';
    return img('art/world/ride/' + kind + '_' + face + '.png');
  }
  function drawRideSprite(kind, o, c, x, y) {
    const im = rideSprite(kind, o.d);
    if (!ok(im)) return false;
    const side = o.d === 1 || o.d === 2, back = o.d === 3;
    const bob = o.m ? Math.round(Math.sin(t * (kind === 'car' ? 28 : 20)) * 1) : 0;
    ctx.save();
    ctx.translate(x, y + bob);
    // 接地陰影
    ctx.fillStyle = 'rgba(18,21,33,.34)';
    ctx.beginPath();
    ctx.ellipse(0, -2, kind === 'car' ? (side ? 22 : 16) : (side ? 16 : 10), 4, 0, 0, Math.PI * 2);
    ctx.fill();
    // 車體繪製（朝左時水平翻轉側面圖，角色沿用四向原圖不鏡射髮型）
    const drawBody = () => {
      ctx.save();
      if (side && o.d === 1) ctx.scale(-1, 1);
      ctx.drawImage(im, Math.round(-im.width / 2), -im.height + 2);
      ctx.restore();
    };
    const drawRider = (dx, dy, h = 22) => {
      const frame = o.d * NF + (o.m && Math.sin(t * 14) > 0 ? 1 : 0);
      ctx.drawImage(A.chars, frame * FW, c * FH, FW, h, Math.round(dx - FW / 2), dy, FW, h);
    };
    if (kind === 'car') {
      drawBody();
      // 敞篷小車駕駛露出頭與肩膀，坐在棕色座椅中央
      const rx = side ? (o.d === 1 ? 3 : -3) : 0;
      drawRider(rx, side ? -35 : back ? -37 : -36, 18);
    } else if (kind === 'scooter') {
      drawBody();
      const rx = side ? (o.d === 1 ? 4 : -4) : 0;
      drawRider(rx, side ? -38 : back ? -41 : -43, 22);
    } else {
      // 腳踏車
      drawBody();
      const rx = side ? (o.d === 1 ? 4 : -4) : 0;
      drawRider(rx, side ? -37 : -41, 22);
    }
    ctx.restore();
    return true;
  }
  // 角色上半身使用同方向的原圖，下半身改成坐姿，前後輪、腳踏與把手分層畫。
  function drawBike(o, c, x, y) {
    if (drawRideSprite('bike', o, c, x, y)) return;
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
    if (drawRideSprite('scooter', o, c, x, y)) return;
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
    if (drawRideSprite('car', o, c, x, y)) return;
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
  function transitSprite(kind, d, livery) {
    const face = d === 0 ? 'front' : d === 3 ? 'back' : 'side';
    return scenery((livery || kind) + '-' + face + '.png');
  }
  function transitLabelHeight(kind, d, livery) {
    const im = transitSprite(kind, d, livery);
    return Math.max(40, (ok(im) ? im.height : 32) + 8);
  }
  function drawBus(v) {
    const x = Math.round(v.x * TS), y = Math.round(v.y * TS);
    const side = v.d === 1 || v.d === 2, dark = '#172236', cream = '#fff8dc';
    const im = transitSprite(v.kind, v.d, v.livery);
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(18,21,33,.36)';
    ctx.fillRect(side ? -30 : -14, -4, side ? 60 : 28, 6);
    if (ok(im)) {
      if (side && v.d === 1) ctx.scale(-1, 1);
      ctx.drawImage(im, Math.round(-im.width / 2), -im.height + 2);
      // 路線辨識色標（車頂右側燈箱）
      ctx.fillStyle = v.color;
      if (side) ctx.fillRect(Math.round(im.width / 2) - 14, -im.height + 6, 8, 4);
      else if (v.d === 0) ctx.fillRect(-8, -im.height + 14, 16, 4);
    } else if (side) {
      if (v.d === 1) ctx.scale(-1, 1);
      ctx.fillStyle = dark; ctx.fillRect(-26, -28, 52, 22);
      ctx.fillStyle = cream; ctx.fillRect(-24, -26, 48, 8);
      ctx.fillStyle = v.color; ctx.fillRect(-24, -18, 48, 10);
      ctx.fillStyle = '#7ad5ff';
      for (let wx = -20; wx <= 14; wx += 11) ctx.fillRect(wx, -24, 8, 7);
      ctx.fillStyle = '#ffeb85'; ctx.fillRect(22, -14, 3, 4);
      ctx.fillStyle = '#ff5442'; ctx.fillRect(-25, -14, 3, 4);
      for (const hx of [-15, 14]) {
        ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(hx, -6, 5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c5dadf'; ctx.beginPath(); ctx.arc(hx, -6, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      ctx.fillStyle = dark; ctx.fillRect(-14, -30, 28, 25);
      ctx.fillStyle = cream; ctx.fillRect(-12, -28, 24, 9);
      ctx.fillStyle = v.color; ctx.fillRect(-12, -19, 24, 11);
      ctx.fillStyle = '#7ad5ff'; ctx.fillRect(-10, -26, 20, 8);
      ctx.fillStyle = v.d === 3 ? '#ff5442' : '#ffeb85';
      ctx.fillRect(-10, -13, 5, 4); ctx.fillRect(5, -13, 5, 4);
      ctx.fillStyle = dark; ctx.fillRect(-12, -6, 5, 5); ctx.fillRect(7, -6, 5, 5);
    }
    ctx.restore();
  }
  function drawTrain(v) {
    const x = Math.round(v.x * TS), y = Math.round(v.y * TS);
    const side = v.d === 1 || v.d === 2, dark = '#162133';
    const im = transitSprite(v.kind, v.d, v.livery);
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(15,20,34,.4)';
    ctx.fillRect(side ? -52 : -15, -4, side ? 104 : 30, 6);
    if (ok(im)) {
      if (side && v.d === 1) ctx.scale(-1, 1);
      ctx.drawImage(im, Math.round(-im.width / 2), -im.height + 2);
    } else if (side) {
      if (v.d === 1) ctx.scale(-1, 1);
      ctx.fillStyle = dark; ctx.fillRect(-44, -30, 88, 24);
      ctx.fillStyle = '#dde7f0'; ctx.fillRect(-42, -28, 84, 20);
      ctx.fillStyle = '#2b6cb0'; ctx.fillRect(-42, -16, 84, 7);
      ctx.fillStyle = '#f5a623'; ctx.fillRect(-42, -18, 84, 2);
      ctx.fillStyle = '#6ec3ff';
      for (let wx = -36; wx <= 30; wx += 14) ctx.fillRect(wx, -25, 10, 7);
      ctx.fillStyle = '#fff39e'; ctx.fillRect(40, -16, 3, 5);
      ctx.fillStyle = '#2a3748';
      for (const hx of [-30, -10, 10, 30]) ctx.fillRect(hx - 4, -8, 8, 5);
    } else {
      ctx.fillStyle = dark; ctx.fillRect(-15, -36, 30, 32);
      ctx.fillStyle = '#dde7f0'; ctx.fillRect(-13, -34, 26, 28);
      ctx.fillStyle = '#2b6cb0'; ctx.fillRect(-13, -18, 26, 9);
      ctx.fillStyle = '#f5a623'; ctx.fillRect(-13, -20, 26, 2);
      ctx.fillStyle = '#6ec3ff'; ctx.fillRect(-10, -31, 20, 10);
      ctx.fillStyle = v.d === 3 ? '#ff5442' : '#fff39e';
      ctx.fillRect(-10, -13, 5, 4); ctx.fillRect(5, -13, 5, 4);
    }
    ctx.restore();
  }
  function drawChar(o, c) {
    if (!ok(A.chars)) return;
    if (isPubRide(o.ride)) {
      // 搭乘公車／火車的乘客：只露出車窗上的角色頭像標誌（車體由班車統一繪製）
      const x = Math.round(o.rx * TS), y = Math.round(o.ry * TS);
      ctx.drawImage(A.chars, o.d * NF * FW, c * FH, FW, 18, x - FW / 2, y - 42, FW, 18);
      return;
    }
    const x = Math.round(o.rx * TS), y = Math.round(o.ry * TS);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x, y - 1, 7, 2.5, 0, 0, Math.PI * 2); ctx.fill();
    if (o.ride === 'car') return drawCar(o,c,x,y);
    if (o.ride === 'scooter') return drawScooter(o,c,x,y);
    if (o.ride === 'bike') return drawBike(o,c,x,y);
    const pose = o === me && Q.play?.pose ? Q.play.pose() : { dx: 0, dy: 0 };
    const cx = x + (pose.dx || 0), cy = y + (pose.dy || 0);
    ctx.drawImage(A.chars, frameOf(o) * FW, c * FH, FW, FH, cx - FW / 2, cy - FOOT + (o.sit ? 3 : 0), FW, FH);
    if (o.hurt > t) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 82, 82, 0.9)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy - 12, 13, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    if (Q.play) Q.play.held(ctx, o, cx, cy);   // 手上拿的工具／武器／裝備與動作動畫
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
    const Wd = cv.width, H = cv.height, Z = TS * S, nowMs = TR?.now() ?? Date.now();
    const fs = Math.round(16 * Wd / (cv.clientWidth || Wd));
    const label = (txt, x, y, col, size = fs) => { ctx.font = `900 ${size}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, size / 4); ctx.strokeStyle = '#23222e'; ctx.strokeText(txt, x, y); ctx.fillStyle = col; ctx.fillText(txt, x, y); };
    // ===== 室內畫面模式 =====
    if (room && INT) {
      const rw = room.w * Z, rh = room.h * Z;
      const ox = Math.round(rw <= Wd ? (rw - Wd) / 2 : Math.min(rw - Wd, Math.max(0, roomPos.x * Z - Wd / 2)));
      const oy = Math.round(rh <= H ? (rh - H) / 2 : Math.min(rh - H, Math.max(0, (roomPos.y - 0.5) * Z - H / 2)));
      cam = { ox, oy, S };
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#181c28'; ctx.fillRect(0, 0, Wd, H);
      ctx.setTransform(S, 0, 0, S, -ox, -oy); ctx.imageSmoothingEnabled = false;
      INT.draw(ctx, room, TS, nowMs);
      drawChar({ ...me, rx: roomPos.x, ry: roomPos.y, ride: '' }, me.c);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const sx = (x) => x * Z - ox, sy = (y) => y * Z - oy;
      label(room.title, sx(room.w / 2), sy(0.8), '#ffeb99', Math.round(fs * 1.05));
      for (const d of room.decor || []) if (d.label) label(d.label, sx(d.x + d.w / 2), sy(d.y + 0.35), '#ffffff', Math.round(fs * 0.78));
      label('出口', sx(room.exit[0] + room.exit[2] / 2), sy(room.exit[1] + 0.65), '#23222e', Math.round(fs * 0.78));
      const P = Q.prof.get(), px = sx(roomPos.x), py = sy(roomPos.y) - FOOT * S - 4;
      label(P.nick || '我', px, py, '#ffc93c');
      if (me.say && me.sayT > t) {
        ctx.font = `700 ${fs}px system-ui, sans-serif`;
        const w = ctx.measureText(me.say).width + fs, by = py - fs * 2.2;
        ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#23222e'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(px - w / 2, by - fs * 1.1, w, fs * 1.6, fs / 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#23222e'; ctx.fillText(me.say, px, by + fs * 0.2);
      }
      return;
    }
    const [bx, by] = Q.build ? Q.build.shift().map((v) => v * Wd / (cv.clientWidth || Wd)) : [0, 0];   // 建造面板打開：中心讓開
    const shake = Q.play?.pose ? Math.round(Q.play.pose().shake * S) : 0;
    const ox = Math.round(Math.min(WB.x1 * Z - Wd, Math.max(WB.x0 * Z, me.rx * Z - Wd / 2 + bx))) + shake;
    const oy = Math.round(Math.min(WB.y1 * Z - H, Math.max(WB.y0 * Z, (me.ry - 0.75) * Z - H / 2 + by))) + Math.round(shake * 0.5);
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
        // 只有玩家真的走到建物後方（北側）時才淡化屋簷，站在正面或側門互動時維持完整清晰。
        const behind = o => Math.abs(o.rx * TS - bx) < im.width / 2 + TS * 0.2 && o.ry * TS < by - TS * 0.7 && o.ry * TS > by - im.height;
        if (behind(me) || Array.from(others.values()).some(behind)) ctx.globalAlpha = 0.32;
        ctx.drawImage(im, Math.round(bx - im.width / 2), by - im.height);
        ctx.globalAlpha = 1;
      }
      else { ctx.fillStyle = b.state === 'site' ? '#b58b5a' : '#d9cbb0'; ctx.fillRect(b.x * TS, (b.y - 1) * TS, b.w * TS, (b.h + 1) * TS); }
    }]);
    // 未另列固定佔地建物的台鐵車站（如花壇站位於 OLD 建地區內）：若該格未被玩家認領，則繪製專屬站體像素圖
    if (TR) for (const st of TR.RAIL_STATIONS) {
      if (geo.buildings.some((b) => b.id === st.id)) continue;
      if (st.x + 2 < vx0 - 2 || st.x - 2 > vx1 + 2 || st.y < vy0 - 2 || st.y > vy1 + 6) continue;
      if (W.lot(...WR.lotOf(st.x, st.y))) continue;
      list.push([st.y, () => {
        const im = scenery(st.id + '.png');
        if (!ok(im)) return;
        const bx = (st.x + 0.5) * TS, by = st.y * TS;
        ctx.drawImage(im, Math.round(bx - im.width / 2), by - im.height);
      }]);
    }
    for (const p of geo.props) if (p.x >= vx0 - 4 && p.x <= vx1 + 2 && p.y >= vy0 - 2 && p.y <= vy1 + 4) list.push([p.y + 1, () => {
      const im = scenery(p.k); if (!ok(im)) return;
      ctx.drawImage(im, Math.round((p.x + (p.w || 1) / 2) * TS - im.width / 2), (p.y + 1) * TS - im.height);
    }]);
    // 動態定時公車與台鐵區間車
    const activeTransit = TR ? TR.vehiclesAt(nowMs) : [];
    for (const v of activeTransit) {
      if (v.x < vx0 - 4 || v.x > vx1 + 4 || v.y < vy0 - 4 || v.y > vy1 + 4) continue;
      list.push([v.y - 0.05, () => v.kind === 'train' ? drawTrain(v) : drawBus(v)]);
    }
    const workers = trips?.visible(list,ctx,Q.research?.now() ?? nowMs,vx0,vy0,vx1,vy1) || [];
    lifeSkip = trips?.away ? trips.away(Q.research?.now() ?? nowMs) : new Set(workers.map((w) => w.name));   // 不論在不在畫面裡
    const residents = life()?.visible(list, ctx, vx0, vy0, vx1, vy1, false, lifeSkip) || [];
    for (const o of others.values()) list.push([o.ry, () => drawChar(o, Q.CHARS[o.av] ? o.av : 0)]);
    list.push([me.ry, () => drawChar(me, me.c)]);
    if (Q.play) Q.play.draw(list, vx0, vy0, vx1, vy1);   // 採集點、怪物、掉落物（js/world/play.js）
    list.sort((a, b) => a[0] - b[0]).forEach(([, f]) => f());
    if (Q.play) Q.play.fx(ctx);
    if (Q.build) Q.build.over(ctx, TS);
    // ===== 彰化晝夜、動態天氣與光影系統（依統一時間決定性同步，支援 Q.townHour / Q.townWeather 測試覆寫）=====
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // 時間與天氣只有一個來源：Q.LIFE.env（台灣時間＋伺服器時間），跟居民作息、避雨一致（BRAWL-20261216-065）
    const E = Q.LIFE?.env ? Q.LIFE.env(Q.research?.now() ?? nowMs, { hour: Q.townHour, weather: Q.townWeather }) : null;
    const hr = E ? E.hour : (Q.townHour ?? new Date().getHours() + new Date().getMinutes() / 60);
    const weather = E ? E.weather : (Q.townWeather || 'sunny');
    const night = E ? E.night : (hr >= 18.5 || hr < 5.5), dusk = E ? E.dusk : (!night && hr >= 16.5), dawn = E ? E.dawn : (!night && hr < 7.5);
    // 1. 晝夜環境色溫漸層
    if (night) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(12, 18, 56, 0.48)');
      g.addColorStop(1, 'rgba(20, 28, 76, 0.34)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, Wd, H);
    } else if (dusk) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(130, 56, 118, 0.14)');
      g.addColorStop(0.55, 'rgba(255, 128, 54, 0.20)');
      g.addColorStop(1, 'rgba(255, 168, 72, 0.14)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, Wd, H);
    } else if (dawn) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(130, 150, 220, 0.16)');
      g.addColorStop(1, 'rgba(255, 214, 150, 0.14)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, Wd, H);
    } else if (weather === 'sunny') {
      // 白天晴朗右上暖陽斜射光束
      const sun = ctx.createLinearGradient(Wd, 0, Wd * 0.25, H * 0.85);
      sun.addColorStop(0, 'rgba(255, 245, 195, 0.11)');
      sun.addColorStop(1, 'rgba(255, 245, 195, 0)');
      ctx.fillStyle = sun; ctx.fillRect(0, 0, Wd, H);
    }
    if (weather === 'rain') {
      ctx.fillStyle = night ? 'rgba(16, 26, 52, 0.16)' : 'rgba(32, 52, 82, 0.16)';
      ctx.fillRect(0, 0, Wd, H);
    }
    const sx = (x) => x * Z - ox, sy = (y) => y * Z - oy;
    // 2. 動態點光源、公車／火車遠光燈與王功燈塔旋轉探照光束（黃昏與夜晚亮起）
    if (night || dusk) {
      const strength = night ? 1 : 0.55;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glow = (x, y, r, col = '255,200,110', a = 0.44) => {
        const gx = sx(x), gy = sy(y), rad = r * Z;
        if (gx + rad < 0 || gx - rad > Wd || gy + rad < 0 || gy - rad > H) return;
        const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, rad);
        g.addColorStop(0, `rgba(${col},${(a * strength).toFixed(2)})`);
        g.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = g; ctx.fillRect(gx - rad, gy - rad, rad * 2, rad * 2);
      };
      for (const p of geo.props) if (p.k === 'lamp') glow(p.x + 0.5, p.y - 1.2, 2.6);
      for (const o of vis) {
        const d = DEFS[o.d], f = (d.fn || []).find((k) => k.type === 'light');
        if (f && o.dt.on) {
          const isLantern = o.d === 'lantern_arch';
          glow(o.x + (d.w || 1) / 2, o.y + (d.h || 1) - (ok(img(d.img)) ? img(d.img).height / TS * 0.7 : 1), d.glow || 2.6, isLantern ? '255,120,70' : '255,200,110', isLantern ? 0.52 : 0.44);
        } else if (o.d === 'food_cart' || o.d === 'boba_stand') {
          glow(o.x + 1, o.y + 0.2, 2.4, '255,190,95', 0.36);
        }
      }
      // 彰化特色夜間地標光影（精誠夜市、鹿港老街、玻璃媽祖廟藍光、王功燈塔探照光束）
      for (const b of geo.buildings) {
        if (b.x + b.w < vx0 - 6 || b.x > vx1 + 6 || b.y + b.h < vy0 - 6 || b.y > vy1 + 6) continue;
        if (b.id === 'glass_museum') glow(b.x + b.w / 2, b.y, 4.5, '90,210,255', 0.48);
        else if (b.id === 'jingcheng_nightmarket' || b.cat === 'lukang_st' || b.id === 'lukang-street') glow(b.x + b.w / 2, b.y, 3.2, '255,165,85', 0.38);
        else if (b.id === 'buddha') glow(b.x + b.w / 2, b.y - 1.5, 4.2, '255,220,120', 0.42);
        else if (b.id === 'lighthouse') {
          const lx = sx(b.x + b.w / 2), ly = sy(b.y - 2.6), ang = (nowMs / 1800) % (Math.PI * 2), beam = 8.5 * Z;
          ctx.save(); ctx.translate(lx, ly); ctx.rotate(ang);
          const bg = ctx.createLinearGradient(0, 0, beam, 0);
          bg.addColorStop(0, `rgba(255,248,180,${(0.45 * strength).toFixed(2)})`);
          bg.addColorStop(1, 'rgba(255,248,180,0)');
          ctx.fillStyle = bg;
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(beam, -beam * 0.22); ctx.lineTo(beam, beam * 0.22); ctx.closePath(); ctx.fill();
          ctx.restore();
          glow(b.x + b.w / 2, b.y - 2.6, 2.2, '255,245,170', 0.55);
        }
      }
      // 行駛中公車與火車車頭遠光燈光錐
      for (const v of activeTransit) {
        if (v.x < vx0 - 5 || v.x > vx1 + 5 || v.y < vy0 - 5 || v.y > vy1 + 5) continue;
        const vx = sx(v.x), vy = sy(v.y - 0.35);
        const dirA = [Math.PI / 2, Math.PI, 0, -Math.PI / 2][v.d] || 0;
        const len = (v.kind === 'train' ? 4.4 : 3.2) * Z;
        ctx.save(); ctx.translate(vx, vy); ctx.rotate(dirA);
        const hg = ctx.createLinearGradient(0, 0, len, 0);
        hg.addColorStop(0, `rgba(255,246,190,${(0.42 * strength).toFixed(2)})`);
        hg.addColorStop(1, 'rgba(255,246,190,0)');
        ctx.fillStyle = hg;
        ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(len, -len * 0.36); ctx.lineTo(len, len * 0.36); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
    // 3. 動態天氣粒子（雨絲水花／微風落葉花瓣／清晨薄霧）
    if (weather === 'rain') {
      ctx.save();
      ctx.strokeStyle = night ? 'rgba(170, 210, 255, 0.42)' : 'rgba(205, 232, 255, 0.52)';
      ctx.lineWidth = Math.max(1.2, S * 0.45);
      const count = Math.min(72, Math.round(Wd / 18));
      for (let i = 0; i < count; i++) {
        const seed = i * 97.31;
        const rx = ((seed * 37 + nowMs * 0.28) % (Wd + 120)) - 60;
        const ry = ((seed * 53 + nowMs * 0.85) % (H + 80)) - 40;
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 7 * S * 0.5, ry + 15 * S * 0.5); ctx.stroke();
        if ((i + Math.floor(nowMs / 180)) % 9 === 0) {
          ctx.beginPath(); ctx.ellipse(rx, ry + 16 * S * 0.5, 4 * S * 0.5, 1.8 * S * 0.5, 0, 0, Math.PI * 2); ctx.stroke();
        }
      }
      ctx.restore();
    } else if (weather === 'breeze') {
      ctx.save();
      const count = Math.min(24, Math.round(Wd / 48));
      for (let i = 0; i < count; i++) {
        const seed = i * 61.7;
        const px = ((seed * 41 + nowMs * 0.065) % (Wd + 80)) - 40;
        const py = ((seed * 29 + nowMs * 0.032 + Math.sin(nowMs / 500 + i) * 18) % (H + 60)) - 30;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 188, 206, 0.78)' : 'rgba(136, 214, 112, 0.76)';
        ctx.fillRect(Math.round(px), Math.round(py), Math.max(3, S * 1.4), Math.max(2, S * 0.9));
      }
      ctx.restore();
    } else if (weather === 'mist' || dawn) {
      ctx.save();
      const drift = (nowMs * 0.015) % Wd;
      const mg = ctx.createLinearGradient(0, 0, 0, H);
      mg.addColorStop(0, 'rgba(235, 244, 255, 0.16)');
      mg.addColorStop(0.5, 'rgba(235, 244, 255, 0.08)');
      mg.addColorStop(1, 'rgba(235, 244, 255, 0.18)');
      ctx.fillStyle = mg; ctx.fillRect(0, 0, Wd, H);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
      for (let i = 0; i < 4; i++) {
        const mx = ((i * Wd * 0.34 + drift) % (Wd + 260)) - 130;
        ctx.beginPath(); ctx.ellipse(mx, H * (0.2 + i * 0.22), 140, 32, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    Q.townEnv = { hr, weather, night, dusk, dawn };
    Q.ambientRain?.(weather === 'rain');
    // 附近公車或火車剛停靠進站時播一次提示音／火車鳴笛
    for (const v of activeTransit) {
      if (!v.stop || Math.hypot(v.x - me.x, v.y - me.y) > 8) continue;
      const key = v.id + '@' + v.stop.id;
      if (draw._heard !== key) { draw._heard = key; Q.sfx?.(v.kind === 'train' ? 'townTrain' : 'townBus'); }
      break;
    }
    // 名牌、建築名稱、班車牌、橋名與對話泡泡
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    for (const b of geo.buildings) {
      if (b.state === 'soon' && near?.b !== b) continue;
      const im = ART[b.img], top = ok(im) ? b.y + b.h - im.height / TS : b.y - 1;   // 名牌放在建築圖上緣之上
      const x = sx(b.x + b.w / 2), y = sy(top - 0.25);
      // 玩家與載具走過屋簷時，建物名牌不蓋住玩家的頭與暱稱。
      if (Math.abs(x - sx(me.rx)) < (b.n.length + 2)*fs/2 && y >= sy(me.ry) - 40*S - fs && y <= sy(me.ry) + fs) continue;
      if (x > -200 && x < Wd + 200 && y > -50 && y < H + 50) label(b.n + (b.state === 'soon' ? '（準備中）' : ''), x, y, b.id ? '#ffe59b' : '#ffffff', Math.round(fs * 0.9));
    }
    for (const v of activeTransit) {
      if (v.x < vx0 - 4 || v.x > vx1 + 4 || v.y < vy0 - 4 || v.y > vy1 + 4) continue;
      const tagTxt = v.stop ? `${v.code}・停靠 ${v.stop.n}` : `${v.code} 往${v.nextStop ? v.nextStop.n : ''}`;
      label(tagTxt, sx(v.x), sy(v.y) - transitLabelHeight(v.kind, v.d, v.livery) * S, v.kind === 'train' ? '#9be0ff' : '#ffe88c', Math.round(fs * 0.82));
    }
    for (const br of WR.BRIDGES || []) {
      const sp = WR.bridgeSpan(br), x = sx(br.x + br.w / 2), y = sy(sp.mid);
      if (x > -200 && x < Wd + 200 && y > -50 && y < H + 50) label(br.n, x, y, '#bfe8ff', Math.round(fs * 0.85));
    }
    if (TR) for (const st of TR.RAIL_STATIONS) {
      if (geo.buildings.some((b) => b.id === st.id)) continue;
      const x = sx(st.exit[0] + 0.5), y = sy(st.exit[1] - 0.8);
      if (x > -200 && x < Wd + 200 && y > -50 && y < H + 50) label(st.n, x, y, '#9fe0ff', Math.round(fs * 0.85));
    }
    for (const p of WR.PLACES) if (!p.town && !geo.places.some(l => Math.hypot(l.x-p.x,l.y-p.y) < 6)) { const x = sx(p.x + 0.5), y = sy(p.y - 2.6); if (x > -200 && x < Wd + 200 && y > -50 && y < H + 50) label(p.n, x, y, '#ffe9a8', Math.round(fs * 1.25)); }   // 鄉鎮名
    for (const o of vis) if (o.n) { const d = DEFS[o.d], im = img(d.img); label(o.n, sx(o.x + (d.w || 1) / 2), sy(o.y + (d.h || 1) - (ok(im) ? im.height / TS : 1) - 0.25), '#ffe9a8', Math.round(fs * 0.85)); }
    for (const [k, l] of W.lots) if (l.n) { const [lx, ly] = k.split(',').map(Number), x = sx((lx + 0.5) * WR.LOT), y = sy(ly * WR.LOT + 0.6); if (x > -200 && x < Wd + 200 && y > -50 && y < H + 50) label(l.n + (l.use ? '・' + l.use : ''), x, y, '#bff5c8', Math.round(fs * 0.9)); }
    const tag = (o, name, tt) => {
      const height = isPubRide(o.ride) ? transitLabelHeight(o.ride, o.d) : o.ride ? 42 : FOOT;
      const x = sx(o.rx), y = sy(o.ry) - height * S - 4 - (isPubRide(o.ride) ? fs : 0);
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
    Q.research?.draw(label, sx, sy, fs, Wd, H);
    for (const worker of workers) tag(worker.p,worker.name,worker.status);
    for (const r of residents) tag(r.p, r.name, r.status);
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
  // 面板與實際移動共用同一個當前速限（格／秒）。
  const isRunning = () => keys.has('run') || runTog;
  function moveSpeed() {
    if (isPubRide(me.ride)) return TR?.SPEED?.[me.ride] ?? 0;
    const running = isRunning();
    if (room) return running ? RUN * 0.85 : buffUntil > t ? 5.2 : WALK;
    if (me.ride) return Q.ITEMS.ITEMS[me.ride].speed;
    return running ? RUN : buffUntil > t ? 5.6 : WALK;
  }
  function move(dt) {
    const running = isRunning();
    // 搭乘公車／火車中：角色位置直接同步班車路線，不手動推車
    if (transitId && TR) {
      const v = TR.vehicleById(transitId);
      if (!v) return alightTransit();
      me.x = me.rx = v.x; me.y = me.ry = v.y; me.d = v.d; me.m = v.moving ? 2 : 0; me.vx = me.vy = 0;
      return;
    }
    let ix = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0) + joy.x, iy = (keys.has('dn') ? 1 : 0) - (keys.has('u') ? 1 : 0) + joy.y;
    const l = Math.hypot(ix, iy), lock = talk || !introDone || Q.map?.isOpen() || Q.play?.isOpen() || Q.play?.busy();

    // 室內走動
    if (room && INT) {
      let tx = 0, ty = 0;
      if (!lock && l >= 0.25) {
        const k = Math.min(1, l) / l; ix *= k; iy *= k;
        me.d = facing(ix, iy);
        const sp = moveSpeed();
        tx = ix * sp; ty = iy * sp;
      }
      me.vx += (tx - me.vx) * Math.min(1, 20 * dt);
      me.vy += (ty - me.vy) * Math.min(1, 20 * dt);
      const spd = Math.hypot(me.vx, me.vy);
      me.m = spd < 0.4 ? 0 : running && spd > WALK * 1.05 ? 2 : 1;
      if (spd) {
        const nx = roomPos.x + me.vx * dt, ny = roomPos.y + me.vy * dt;
        if (!INT.solid(room, nx, roomPos.y)) roomPos.x = nx; else me.vx = 0;
        if (!INT.solid(room, roomPos.x, ny)) roomPos.y = ny; else me.vy = 0;
        if (INT.atExit(room, roomPos.x, roomPos.y) && iy > 0.25) leaveRoom();
      }
      return;
    }
    let tx = 0, ty = 0;
    if (!lock && l >= 0.25) {
      const k = Math.min(1, l) / l; ix *= k; iy *= k;   // 搖桿推一半＝走慢一點
      me.d = facing(ix, iy); me.sit = 0;
      const sp = moveSpeed(); tx = ix * sp; ty = iy * sp;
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
    talk?.refresh?.();
    waterF = ((t * 2) | 0) % 2;
    move(dt);
    me.rx = me.x; me.ry = me.y;
    for (const o of others.values()) { const k = Math.min(1, dt * 10); o.rx += (o.x - o.rx) * k; o.ry += (o.y - o.ry) * k; }
    // 小米散步（只在客戶端；第三批改後端）
    life()?.step(dt);   // 居民位置由伺服器時間決定；這裡只檢查「去看看」委託有沒有走到
    if (Q.play) Q.play.step(dt, t);
    if (Q.map) Q.map.step(dt);
    sendMove();
    const n = findNear();
    if (n !== near && !(n && near && n.b === near.b && n.res === near.res && n.stall === near.stall && n.o === near.o && n.spot === near.spot && n.transit?.id === near.transit?.id && n.peer?.id === near.peer?.id && n.bridge?.id === near.bridge?.id && n.station?.id === near.station?.id && n.exit === near.exit)) near = n;
    // 提示：搭車狀態 → 室內互動 → 附近公車／人／建築／橋梁／物件 → 採集／攻擊
    const tv = transitId && TR ? TR.vehicleById(transitId) : null;
    const actHint = Q.isTouch ? '・點「互動」' : '・按 E';
    let tip = '';
    if (tv) {
      tip = `搭乘中：${tv.name}｜${tv.stop ? '停靠 ' + tv.stop.n : '下一站 ' + (tv.nextStop ? tv.nextStop.n + '（' + tv.etaSec + '秒）' : '')}（按 V／互動下車）`;
    } else if (near) {
      const labelTxt = near.spot ? near.spot.n : near.exit ? '離開建築' : near.transit ? `搭上 ${near.transit.code} ${near.transit.name}` : near.peer ? `和 ${near.peer.n || '夥伴'} 互動／說話` : near.bridge ? `${near.bridge.n}（台中交界）` : near.station ? `進入 ${near.station.n}` : near.res ? `和${near.rn}說話` : near.stall ? '阿春姨點心攤' : near.o ? (near.isDoor ? '進入屋內' : (near.o.n || near.d.name)) : (near.b.enter || ['games','hall','museum','temple','xiaomi','hq','shop','home'].includes(near.b.act) ? '進入 ' + near.b.n : near.b.n);
      tip = labelTxt + actHint;
    } else if (!room) {
      tip = (Q.play && Q.play.tip()) || '';
    }
    if (tip !== tipNow) {
      const button = $('#townAct');
      button.textContent = button.dataset.action = tv ? '下車' : near ? '互動' : (room ? '互動' : Q.play.action());
      tipNow = tip; $('#townTip').textContent = tip; $('#townTip').hidden = !tip; button.classList.toggle('ready', !!tip);
    }
  }
  setInterval(() => { if (run && document.hidden) tick(performance.now(), true); }, 1000);

  let bound = false, gameFrame = 0;
  function open() {
    Q.chat?.played();   // 只玩星鴻物語也算進首頁「累計玩過」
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
    me.id = '';
    fit(); run = true; last = 0; near = undefined; tipNow = null;
    if (Q.play) Q.play.open();
    setNet(false, '連線中…'); connect();
    if (!Q.store.get('qsj.townIntro')) intro(); else introDone = true;
    gameFrame = requestAnimationFrame(step);
  }
  function close() {
    Q.ambientRain?.(false);
    sample++; run = false; cancelAnimationFrame(gameFrame); resetInput(); talk = null; renderTalk(); clearTimeout(wsTimer);
    if (Q.map) { Q.map.close(); Q.map.saveFog(); }
    trips?.clear();
    lifeView?.closePanel();
    Q.research?.reset();
    Q.play?.panel('');
    $('#townSay').hidden = true;
    if (Q.build) Q.build.toggle(false);
    document.body.classList.remove('townOn');
    if (ws) { const s = ws; ws = null; try { s.close(1000); } catch (e) { /* 已關 */ } }
    online = false; vehicles = []; room = null; outPos = null; transitId = ''; buffUntil = 0; dismount(); others.clear(); resetChunks();
    for (const p of pend.values()) p.no(new Error('offline'));
    pend.clear();
  }
  // 建造模式（js/world/build.js）用的介面
  Q.town = { open, close, _hit: hit, _me: me, _others: others, _step: step, _tick: tick, _room: () => room, _enterRoom: enterRoom, _leaveRoom: leaveRoom, _boardTransit: boardTransit, _alightTransit: alightTransit, _transitId: () => transitId,
    world: { W, tripPreview: { available:trips?.available, play:trips?.preview }, toast, moveSpeed, ride, dismount, isTransit: () => !!transitId, inRoom: () => !!room, resetInput, DEFS, op, nick, me, others, drawObj, img, ok, cam: () => cam, canvas: () => $('#townCv'), say, online: () => online, TS, hit, wallet, t: () => t, near: () => near, act,
      send: (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); else { const [x, y] = M.spawn; me.x = me.rx = x + 0.5; me.y = me.ry = y + 0.5; } } } };   // send：離線時「回小鎮」直接在本機做   // _step：測試用，背景分頁沒有 rAF 時手動推進
})(window.Q);
