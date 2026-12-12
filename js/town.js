// town.js — 星鴻物語（第一批）：16-bit 像素小鎮。2D 俯視、四方向走路、多人同步、建築互動、小米、首次過場。
// 只在玩家點進星鴻物語時才載入（meta.js 動態插入），不影響原本三種遊戲。畫面用 Canvas 2D、最近鄰放大，像素不糊。
window.Q = window.Q || {};
(function (Q) {
  const M = Q.TOWN_MAP, TS = 32, FW = 64, FH = 64, FOOT = 61, SPEED = 4, R = 0.3;   // 角色格 64×64，腳底在第 61 列（新版美術規範）   // SPEED：每秒幾格（伺服器 TOWN.speed 一致）
  const XIAOMI = 9;   // chars.png 第 10 列：小米
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const load = (f) => { const i = new Image(); i.src = 'art/town/' + f; return i; };
  const A = { chars: load('chars.png'), tiles: load('tiles.png'), face: load('xiaomi.png') };
  const ART = {};   // 建築、小物件（Colab 像素圖；還沒載到就畫色塊頂著）
  for (const k of new Set([...M.buildings.map((b) => b.img), ...M.props.map((p) => p.k)])) ART[k] = load(k + '.png');
  const ok = (i) => i && i.complete && i.naturalWidth > 0;

  let cv, ctx, ground, gctx, waterF = -1, S = 2, run = false, last = 0, t = 0;
  const me = { x: M.spawn[0] + 0.5, y: M.spawn[1] + 0.5, d: 0, m: 0, c: 0, rx: 0, ry: 0, say: '', sayT: 0, id: '' };
  const others = new Map();   // id → { n, av, tt, x, y, d, m, rx, ry, say, sayT }
  const npc = { x: 8.5, y: 17.5, d: 0, m: 0, tx: 8.5, ty: 17.5, wait: 2 };   // 小米（第一批：在小鎮裡散步，第三批改由後端排程驅動）
  const keys = new Set(), joy = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
  let ws = null, wsTry = 0, wsTimer = 0, sentAt = 0, sent = '', online = false, talk = null, near = null;

  // ===== 地面：整張地圖先畫好一次，水面每 0.5 秒換格 =====
  function drawGround(frame) {
    if (!ok(A.tiles)) return false;
    if (!ground) { ground = document.createElement('canvas'); ground.width = M.w * TS; ground.height = M.h * TS; gctx = ground.getContext('2d'); }
    for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) {
      let k = M.tiles[y * M.w + x];
      if (waterF >= 0 && k !== M.T.water) continue;   // 之後只重畫水
      if (k === M.T.water) k += frame;
      gctx.drawImage(A.tiles, k * TS, 0, TS, TS, x * TS, y * TS, TS, TS);
    }
    waterF = frame; return true;
  }

  // ===== 碰撞：腳下一個小框，四個角都不能踩到擋路的格子 =====
  const solidAt = (x, y) => x < 0 || y < 0 || x >= M.w || y >= M.h || M.solid[(y | 0) * M.w + (x | 0)] === 1;
  const hit = (x, y) => solidAt(x - R, y - R * 0.6) || solidAt(x + R, y - R * 0.6) || solidAt(x - R, y + R * 0.3) || solidAt(x + R, y + R * 0.3);

  // ===== 輸入 =====
  const KEY = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'dn', KeyS: 'dn' };
  function onKey(e) {
    if (!run || e.target.closest?.('input, textarea')) return;
    const k = KEY[e.code];
    if (k) { e.preventDefault(); if (e.type === 'keydown') keys.add(k); else keys.delete(k); return; }
    if (e.type !== 'keydown') return;
    if (['KeyE', 'Space', 'Enter'].includes(e.code)) { e.preventDefault(); act(); }
    if (e.code === 'KeyT') { e.preventDefault(); openSay(); }
  }
  addEventListener('keydown', onKey); addEventListener('keyup', onKey);
  addEventListener('blur', () => keys.clear());

  function bindJoy(pad) {
    const knob = pad.querySelector('i');
    pad.addEventListener('pointerdown', (e) => { joy.id = e.pointerId; const r = pad.getBoundingClientRect(); joy.ox = r.left + r.width / 2; joy.oy = r.top + r.height / 2; pad.setPointerCapture(e.pointerId); move(e); });
    const move = (e) => {
      if (e.pointerId !== joy.id) return;
      const dx = e.clientX - joy.ox, dy = e.clientY - joy.oy, max = pad.offsetWidth / 2, l = Math.hypot(dx, dy), k = l > max ? max / l : 1;
      joy.x = dx * k / max; joy.y = dy * k / max; knob.style.translate = `${dx * k}px ${dy * k}px`;
    };
    const end = (e) => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; knob.style.translate = ''; };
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
    s.onclose = (ev) => { if (ws !== s) return; ws = null; online = false; others.clear(); if (ev.code === 4002) return setNet(false, '你在另一個視窗進了小鎮'); if (ev.code === 4001) return setNet(false, '身分驗證失敗，回首頁重新整理'); retry(); };
  }
  function retry() { if (!run) return; setNet(false, '連線中斷，重新連線…'); wsTimer = setTimeout(connect, Math.min(16000, 1000 * 2 ** wsTry++)); }
  function setNet(on, msg) { online = on; $('#townNet').textContent = msg || (on ? `線上 ${others.size + 1} 人` : '離線'); $('#townNet').classList.toggle('on', on); }
  function recv(m) {
    if (m.t === 'init') {
      wsTry = 0; me.id = m.you; Object.assign(me, { x: m.me.x, y: m.me.y, d: m.me.d });
      if (hit(me.x, me.y)) [me.x, me.y] = [M.spawn[0] + 0.5, M.spawn[1] + 0.5];
      me.rx = me.x; me.ry = me.y; others.clear();
      for (const p of m.others) others.set(p.id, { ...p, rx: p.x, ry: p.y });
      return setNet(true);
    }
    if (m.t === 'join') { others.set(m.p.id, { ...m.p, rx: m.p.x, ry: m.p.y }); return setNet(true); }
    if (m.t === 'bye') { others.delete(m.id); return setNet(true); }
    if (m.t === 'mv') { const o = others.get(m.id); if (o) Object.assign(o, { x: m.x, y: m.y, d: m.d, m: m.m }); return; }
    if (m.t === 'fix') { me.x = me.rx = m.x; me.y = me.ry = m.y; return; }
    if (m.t === 'say') { const o = m.id === me.id ? me : others.get(m.id); if (o) { o.say = m.s; o.sayT = t + 5; } }
  }
  function sendMove() {
    if (!ws || ws.readyState !== 1 || !online || t - sentAt < 0.1) return;
    const msg = JSON.stringify({ t: 'mv', x: Math.round(me.x * 100) / 100, y: Math.round(me.y * 100) / 100, d: me.d, m: me.m });
    if (msg === sent) return;
    ws.send(msg); sent = msg; sentAt = t;
  }

  // ===== 互動 =====
  const XIAOMI_LINES = [
    '我是小米，星鴻物語的管理員！大家打遊戲賺到的金幣和建材，都可以拿來一起蓋小鎮。',
    '現在小鎮剛開放，很多地方還是工地。下一批會開放投票、捐建材和個人住宅！',
    '電玩遊樂場可以回到星鴻快打、玩命關頭和爆爆樂；榮譽殿堂看排行榜，紀念館看圖鑑。',
  ];
  const FORTUNES = ['上上籤：今天的補刀全部命中，下午茶有人請。', '上籤：甩尾過彎特別順，記得多存幾瓶 N₂O。', '中籤：水球放太多會困到自己，留條退路。',
    '中籤：會議很長，但便當很好吃。', '上籤：必殺時機剛剛好，連沛董都誇你。', '下籤（不要緊）：今天適合練習，不適合打排位。', '上上籤：揪團成功，四人到齊。', '中籤：香蕉皮要丟在彎道後面才有效。'];
  function targets() {
    const list = M.buildings.map((b) => ({ x: b.door[0] + 0.5, y: b.door[1] + 0.5, b }));
    list.push({ x: npc.x, y: npc.y, npc: 1 });
    return list;
  }
  function findNear() {
    let best = null, bd = 1.3;
    for (const o of targets()) { const d = Math.hypot(o.x - me.x, o.y - me.y); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  function act() {
    if (talk) return nextTalk();
    const n = near; if (!n) return;
    if (n.npc) return say('小米', XIAOMI_LINES, true);
    const b = n.b, wallet = Q.prof.get(), mats = wallet.mats || {};
    if (b.act === 'games') return say(b.n, ['想玩哪一個？玩完回首頁點「星鴻物語」就能回到小鎮。'], false, [
      ['星鴻快打', () => leaveTo('brawl')], ['玩命關頭', () => leaveTo('kart')], ['星鴻爆爆樂', () => leaveTo('pop')]]);
    if (b.act === 'hall') return say(b.n, ['這裡展示大家的排行榜和成就。'], false, [['看排行榜', () => openMeta('#btnLb')], ['看成就紀錄', () => openMeta('#btnAchv')]]);
    if (b.act === 'museum') return say(b.n, ['紀念館收藏角色、劇情插畫和大家的回憶。'], false, [['打開星鴻圖鑑', () => openMeta('#btnCodex')]]);
    if (b.act === 'temple') return say('土地公廟', ['（擲筊……）', FORTUNES[(Math.random() * FORTUNES.length) | 0]]);
    if (b.act === 'xiaomi') return say('小米', XIAOMI_LINES, true);
    if (b.act === 'hq') return say(b.n, ['公告：星鴻物語第一批開放！', `你目前有 ${wallet.coins || 0} 金幣、木材 ${mats.wood || 0}、石材 ${mats.stone || 0}、磚塊 ${mats.brick || 0}。下一批開放共同建設後就能捐出來。`]);
    if (b.act === 'shop') return say(b.n, ['建材商店整理中，下一批開放家具、裝飾兌換。']);
    if (b.act === 'site') return say(b.n, ['這塊地要蓋什麼，之後由大家提案、投票決定！']);
    if (b.act === 'home') return say(b.n, ['個人住宅下一批開放，到時每位玩家都能領一間、自己擺家具。']);
  }
  function leaveTo(mode) { close(); Q.show('title'); const b = document.querySelector(`#title [data-mode=${mode}]`); if (b) b.click(); }
  function openMeta(btn) { close(); Q.backTo = 'town'; const b = $(btn); if (b) b.click(); }
  function say(name, lines, face, choices) {
    talk = { name, lines, i: 0, face, choices }; keys.clear(); renderTalk();
  }
  function renderTalk() {
    const box = $('#townTalk');
    if (!talk) { box.hidden = true; return; }
    box.hidden = false;
    $('#townTalkName').textContent = talk.name;
    $('#townTalkText').textContent = talk.lines[talk.i];
    $('#townTalkFace').hidden = !talk.face;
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
      '原本的 3D 世界是競技和冒險；這裡是大家一起生活、一起蓋房子的地方。', '現在很多地方還是工地，之後蓋什麼由大家決定。先四處逛逛吧！（方向鍵／搖桿移動，E 或「互動」對話）'], true); };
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
    S = Math.max(1, Math.round(cv.height / (11 * TS)));   // 整數倍放大：畫面高約 11 格
    ctx.imageSmoothingEnabled = false;
  }
  function frameOf(o) { const f = o.m ? [1, 0, 2, 0][((t * 8) | 0) % 4] : 0; return o.d * 3 + f; }
  function drawChar(o, c) {
    if (!ok(A.chars)) return;
    const x = Math.round(o.rx * TS), y = Math.round(o.ry * TS);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x, y - 1, 9, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(A.chars, frameOf(o) * FW, c * FH, FW, FH, x - FW / 2, y - FOOT, FW, FH);
  }
  function draw() {
    const W = cv.width, H = cv.height, mw = M.w * TS * S, mh = M.h * TS * S;
    const cx = mw < W ? (mw - W) / 2 : Math.min(mw - W, Math.max(0, me.rx * TS * S - W / 2));
    const cy = mh < H ? (mh - H) / 2 : Math.min(mh - H, Math.max(0, (me.ry - 0.75) * TS * S - H / 2));
    const ox = Math.round(cx), oy = Math.round(cy);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#2b5b28'; ctx.fillRect(0, 0, W, H);
    ctx.setTransform(S, 0, 0, S, -ox, -oy); ctx.imageSmoothingEnabled = false;
    if (ground) ctx.drawImage(ground, 0, 0);
    // 由上往下畫（腳的位置越下面越晚畫，才會擋住後面的東西）
    const list = [];
    for (const b of M.buildings) list.push([b.y + b.h, () => {
      const im = ART[b.img], bx = (b.x + b.w / 2) * TS, by = (b.y + b.h) * TS;
      if (ok(im)) ctx.drawImage(im, Math.round(bx - im.width / 2), by - im.height);
      else { ctx.fillStyle = b.state === 'site' ? '#b58b5a' : '#d9cbb0'; ctx.fillRect(b.x * TS, (b.y - 1) * TS, b.w * TS, (b.h + 1) * TS); }
    }]);
    for (const p of M.props) list.push([p.y + 1, () => {
      const im = ART[p.k]; if (!ok(im)) return;
      ctx.drawImage(im, Math.round((p.x + (p.w || 1) / 2) * TS - im.width / 2), (p.y + 1) * TS - im.height);
    }]);
    list.push([npc.y, () => drawChar({ ...npc, rx: npc.x, ry: npc.y }, XIAOMI)]);
    for (const o of others.values()) list.push([o.ry, () => drawChar(o, Q.CHARS[o.av] ? o.av : 0)]);
    list.push([me.ry, () => drawChar(me, me.c)]);
    list.sort((a, b) => a[0] - b[0]).forEach(([, f]) => f());
    // 日夜：照裝置時間蓋一層顏色（黃昏偏橘、晚上偏藍）
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const hr = new Date().getHours() + new Date().getMinutes() / 60;
    const tint = hr >= 19 || hr < 5 ? 'rgba(20,24,72,.38)' : hr >= 17 ? 'rgba(255,128,48,.16)' : hr < 7 ? 'rgba(120,120,200,.18)' : '';
    if (tint) { ctx.fillStyle = tint; ctx.fillRect(0, 0, W, H); }
    // 名牌、建築名稱、對話泡泡：用螢幕座標畫字，字才清楚（夜色之後畫，字不會被蓋暗）
    const fs = Math.round(16 * W / (cv.clientWidth || W)), sx = (x) => x * TS * S - ox, sy = (y) => y * TS * S - oy;
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    const label = (txt, x, y, col, size = fs) => { ctx.font = `900 ${size}px system-ui, sans-serif`; ctx.lineWidth = Math.max(3, size / 4); ctx.strokeStyle = '#23222e'; ctx.strokeText(txt, x, y); ctx.fillStyle = col; ctx.fillText(txt, x, y); };
    for (const b of M.buildings) {
      const im = ART[b.img], top = ok(im) ? b.y + b.h - im.height / TS : b.y - 1;   // 名牌放在建築圖上緣之上
      const x = sx(b.x + b.w / 2), y = sy(top - 0.25);
      if (x > -200 && x < W + 200 && y > -50 && y < H + 50) label(b.n + (b.state === 'soon' ? '（準備中）' : ''), x, y, b.state === 'site' ? '#ffc93c' : '#ffffff', Math.round(fs * 0.9));
    }
    const tag = (o, name, tt) => {
      const x = sx(o.rx), y = sy(o.ry) - FOOT * S - 4;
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

  // ===== 每一張 =====
  function step(now) {
    if (!run) return;
    if ($('#town').hidden) return close();
    requestAnimationFrame(step);
    const dt = Math.max(0, Math.min(0.1, (now - (last || now)) / 1000)); last = Math.max(last, now); t += dt;
    if (waterF < 0) drawGround(0); else if (((t * 2) | 0) % 2 !== waterF) drawGround(((t * 2) | 0) % 2);
    // 自己移動
    let vx = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0) + joy.x, vy = (keys.has('dn') ? 1 : 0) - (keys.has('u') ? 1 : 0) + joy.y;
    const l = Math.hypot(vx, vy);
    if (talk || l < 0.25) me.m = 0;
    else {
      if (l > 1) { vx /= l; vy /= l; }
      me.d = Math.abs(vx) > Math.abs(vy) ? (vx < 0 ? 1 : 2) : (vy < 0 ? 3 : 0); me.m = 1;
      const nx = me.x + vx * SPEED * dt, ny = me.y + vy * SPEED * dt;
      if (!hit(nx, me.y)) me.x = nx;
      if (!hit(me.x, ny)) me.y = ny;
    }
    me.rx = me.x; me.ry = me.y;
    for (const o of others.values()) { const k = Math.min(1, dt * 10); o.rx += (o.x - o.rx) * k; o.ry += (o.y - o.ry) * k; }
    // 小米散步（只在客戶端；第三批改後端）
    if (npc.wait > 0) { npc.wait -= dt; npc.m = 0; } else {
      const dx = npc.tx - npc.x, dy = npc.ty - npc.y, d = Math.hypot(dx, dy);
      if (d < 0.1) { npc.wait = 2 + Math.random() * 3; const a = Math.random() * Math.PI * 2; const tx = 8.5 + Math.cos(a) * 3, ty = 18.5 + Math.sin(a) * 1.2; if (!hit(tx, ty)) [npc.tx, npc.ty] = [tx, ty]; }
      else { const s = Math.min(d, 1.6 * dt); npc.x += dx / d * s; npc.y += dy / d * s; npc.m = 1; npc.d = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 0); }
    }
    sendMove();
    const n = findNear();
    if (n !== near && !(n && near && n.b === near.b && n.npc === near.npc)) {
      near = n;
      $('#townTip').textContent = n ? (n.npc ? '和小米說話' : n.b.n + (n.b.state === 'soon' ? '（準備中）' : '')) + (Q.isTouch ? '・點「互動」' : '・按 E') : '';
      $('#townTip').hidden = !n; $('#townAct').classList.toggle('ready', !!n);
    }
    draw();
  }

  let bound = false;
  function open() {
    cv = $('#townCv'); ctx = cv.getContext('2d');
    if (!bound) {
      bound = true;
      bindJoy($('#townJoy'));
      $('#townAct').onclick = act;
      $('#townSayBtn').onclick = openSay;
      $('#townTalk').onclick = nextTalk;
      const f = $('#townSay');
      f.onsubmit = (e) => { e.preventDefault(); const i = f.querySelector('input'); sendSay(i.value); i.value = ''; f.hidden = true; i.blur(); };
      f.querySelector('input').onblur = () => setTimeout(() => { f.hidden = true; }, 150);
      addEventListener('resize', () => run && fit());
    }
    Q.show('town');
    document.body.classList.add('townOn');
    const P = Q.prof.get(); me.c = Q.CHARS[P.avatar] ? P.avatar : 0;
    fit(); run = true; last = 0; near = undefined;
    setNet(false, '連線中…'); connect();
    if (!Q.store.get('qsj.townIntro')) intro(); else introDone = true;
    requestAnimationFrame(step);
  }
  function close() {
    run = false; keys.clear(); talk = null; renderTalk(); clearTimeout(wsTimer);
    document.body.classList.remove('townOn');
    if (ws) { const s = ws; ws = null; try { s.close(1000); } catch (e) { /* 已關 */ } }
    online = false; others.clear();
  }
  Q.town = { open, close, _hit: hit, _me: me, _others: others, _step: step };   // _step：測試用，背景分頁沒有 rAF 時手動推進
})(window.Q);
