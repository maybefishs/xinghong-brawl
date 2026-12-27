// profile.js — 玩家身分與永久紀錄（跨遊戲共用）、比賽追蹤、成就判定、獎勵結算。
// 權威資料在伺服器（relay-worker 的 Players：/api/*）；這台裝置存一份快取（qsj.prof）和還沒送出的戰績（qsj.profQ），連不上時照樣記、之後補送。
// 身分 = 伺服器發的 id ＋ 祕密 key（qsj.cred = "ID.KEY"）。換手機／清掉瀏覽器資料：輸入「恢復碼」（同一組 id＋key）就還原。
// 首頁、房間、聊天室共用暱稱 qsj.nick（同一個來源），劇情通關沿用 qsj.kai。金幣、建材、排行榜一律以伺服器回傳為準。
window.Q = window.Q || {};
(function (Q) {
  const API = (Q.NET && Q.NET.relay || '').replace(/^ws/, 'http').replace(/\/$/, '');
  const KC = 'qsj.cred', KP = 'qsj.prof', KQ = 'qsj.profQ';
  const VER = ((document.querySelector('script[src*="js/profile.js"]') || {}).src || '').split('?v=')[1] || '';
  const MIN_DUR = 20;   // 與伺服器同一條：短於 20 秒的局不算戰績（防刷）
  const blankStats = () => ({ brawl: { games: 0, wins: 0, streak: 0, best: 0 }, kart: { games: 0, wins: 0, champ: 0, tracks: {} },
    pop: { games: 0, wins: 0, kos: 0 }, story: { games: 0, wins: 0 }, multi: { games: 0, wins: 0 }, chars: {} });
  const blank = () => ({ id: '', nick: '', avatar: 0, fav: 0, title: '', story: { ch: 0, clear: false }, coins: 0,
    mats: { wood: 0, stone: 0, brick: 0 }, items: {}, achv: {}, stats: blankStats(), world: {} });
  const read = (k, d) => { try { return JSON.parse(Q.store.get(k)) || d; } catch (e) { return d; } };
  // 伺服器回來的資料蓋在本機上：同名欄位以伺服器為準，本機獨有的（各賽道冠軍、多人場數）保留；成就取聯集（還沒送出的也算）
  const merge = (a, b) => { if (!b || typeof b !== 'object' || Array.isArray(b)) return b === undefined ? a : b; const o = { ...(a && typeof a === 'object' ? a : {}) }; for (const k in b) o[k] = merge(o[k], b[k]); return o; };
  let P = merge(blank(), read(KP, {})), queue = read(KQ, []), cfg = null, busy = false;
  const cbs = [];
  const save = () => { Q.store.set(KP, JSON.stringify(P)); Q.store.set(KQ, JSON.stringify(queue.slice(-50))); for (const f of cbs) try { f(P); } catch (e) { /* 畫面更新失敗不影響存檔 */ } };
  const cred = () => Q.store.get(KC) || '';
  P.nick = Q.store.get('qsj.nick') || P.nick;
  if (Q.kaiOpen()) P.story.clear = true;   // 舊版的劇情通關紀錄

  async function api(path, body, method) {
    if (!API) throw new Error('no_api');
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
    try {
      const r = await fetch(API + path, { method: method || (body ? 'POST' : 'GET'), signal: ctl.signal,
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cred() ? { Authorization: 'Bearer ' + cred() } : {}) },
        body: body ? JSON.stringify(body) : undefined });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { const e = new Error(j.error || 'http_' + r.status); e.status = r.status; throw e; }
      return j;
    } finally { clearTimeout(t); }
  }
  const take = (prof) => {   // 伺服器的玩家資料進來
    if (!prof) return;
    const achv = { ...P.achv, ...prof.achv };
    P = merge(P, prof); P.achv = achv; P.srv = { ...prof.achv };   // srv：伺服器已確認的成就
    if (prof.bag) P.bag = { ...prof.bag };   // 背包整包以伺服器為準（用完的道具伺服器會刪 key，深合併會留舊值）
    if (prof.nick && prof.nick !== Q.store.get('qsj.nick')) Q.store.set('qsj.nick', prof.nick);
    Q.chat?.syncNick?.();
    if (prof.story && prof.story.clear && !Q.kaiOpen()) Q.store.set('qsj.kai', '1');   // 換裝置還原：劇情通關（解鎖凱哥）跟著回來
    save();
  };
  async function sync() {
    if (busy) return; busy = true;
    try {
      if (!cred()) {
        const r = await api('/api/register', { nick: P.nick || Q.store.get('qsj.nick') || '玩家', avatar: P.avatar });
        Q.store.set(KC, r.id + '.' + r.key); take(r.profile);
        // 舊資料帶上去：暱稱、劇情進度、已解成就（還沒有伺服器帳號時記在這台的）
        await api('/api/profile', { nick: P.nick || undefined, avatar: P.avatar, story: P.story }).then((x) => take(x.profile)).catch(() => {});
      } else {
        const nick = Q.store.get('qsj.nick');   // 本機改了暱稱 → 先送上去，再拿伺服器的資料（不然會被舊暱稱蓋回去）
        take((await api(nick && nick !== P.nick ? '/api/profile' : '/api/me', nick && nick !== P.nick ? { nick } : undefined)).profile);
      }
      while (queue.length) {
        // 本機解了但伺服器還沒記到的成就（例如那一場太短不算）：跟著下一筆戰績重送，獎勵伺服器只發一次
        const wait = Object.keys(P.achv).filter((id) => !(P.srv || {})[id]);
        const r = await api('/api/result', { ...queue[0], achv: [...new Set([...queue[0].achv, ...wait])].slice(0, 50) });
        queue.shift(); take(r.profile);
        if (r.rewards && !r.dup) showRewards(r.rewards);
        save();
      }
      if (!cfg) cfg = await api('/api/config').catch(() => null);
    } catch (e) {
      if (e.status === 401) { Q.store.del(KC); }   // 憑證失效（被重設）：下次重新註冊，本機紀錄還在
      else if (e.status === 400 && queue.length) { queue.shift(); save(); }   // 伺服器不收的戰績丟掉，不要卡住後面的
    } finally { busy = false; }
  }

  // ===== 比賽追蹤：main.js 每一步的事件、每一畫面的狀態都丟進來；比賽結束時整理成一場的結算 =====
  let F = null;
  const posKey = (e) => e.x + ',' + e.z;
  function begin(s) {
    F = { mid: s.mid || Math.random().toString(36).slice(2, 10), t0: performance.now(), kos: 0, combo: 0, spKo: 0, killedByChoice: false,
      drifts: 0, walls: 0, worst: 0, knock: false, vsGeng: false, popDouble: false, popEscape: false, hit: new Map(), pay: new Map(), sp: null, trap: {}, done: false };
  }
  const myF = (s, me) => s.fighters.find((f) => f.slot === me);
  function ev(e, s, me) {
    if (!s || !e) return;
    if (!F || F.mid !== (s.mid || F.mid)) begin(s);
    const t = s.t || 0, mine = myF(s, me);
    if (e.k === 'hit' && e.o !== undefined) F.hit.set(posKey(e), { o: e.o, t });
    else if (e.k === 'gpay') F.pay.set(posKey(e), t);
    else if (e.k === 'spcine' && e.n && mine && e.n.c === mine.c) F.sp = { v: e.n.v, t };
    else if (e.k === 'cbend' && e.n && e.n.o === me) F.combo = Math.max(F.combo, e.n.n || 0);
    else if (e.k === 'kdrift' && e.n === me) F.drifts++;
    else if (e.k === 'kwall' && e.n === me) F.walls++;
    else if (e.k === 'pzok' && e.n === 'door') F.knock = true;
    else if (e.k === 'ko') {
      const v = s.fighters.find((f) => f.slot === e.n), h = F.hit.get(posKey(e));
      if (!v) return;
      if (v.slot === me) { const p = F.pay.get(posKey(e)); if (p !== undefined && Math.abs(p - t) < 0.3) F.killedByChoice = true; return; }
      if (h && h.o === me && Math.abs(h.t - t) < 0.3) {
        F.kos++;
        if (mine && Q.CHARS[mine.c]?.id === 'wen' && Q.CHARS[v.c]?.id === 'geng') F.vsGeng = true;
      }
      if (F.sp && F.sp.v === v.c && t - F.sp.t < 6) { F.spKo++; F.sp = null; }
    }
  }
  function tick(s, me) {   // 每畫面一次：只比對幾個欄位
    if (!s || !s.fighters) return;
    if (!F || (s.mid && F.mid !== s.mid)) begin(s);
    const mine = myF(s, me);
    if (s.kart && mine && mine.rank && s.t > 10) F.worst = Math.max(F.worst, mine.rank);   // 開場起跑順序不算
    if (s.pop) for (const f of s.fighters) {
      const was = F.trap[f.slot];
      if (f.trapped && !was) F.trap[f.slot] = { t: s.t, by: f.trappedBy };
      else if (!f.trapped && was) { if (f.slot === me && !f.out) F.popEscape = true; F.trap[f.slot] = null; }
    }
    if (s.pop && mine) {   // 同歸於盡：自己的水球同時困住自己和對手（0.4 秒內）
      const a = F.trap[me];
      if (a && a.by === me) for (const k in F.trap) { const b = F.trap[k]; if (+k !== me && b && b.by === me && Math.abs(b.t - a.t) < 0.4) F.popDouble = true; }
    }
  }
  // 比賽結束（main.js 偵測到 over 的那一刻呼叫一次）：ctx = { me, game, online, room }
  function end(s, ctx) {
    if (!s || !s.fighters) return;
    if (!F || (s.mid && F.mid !== s.mid)) begin(s);
    if (F.done) return; F.done = true;
    const me = ctx.me, f = myF(s, me);
    if (!f) return;
    const people = s.fighters.filter((x) => !x.boss && x.of === undefined), humans = people.filter((x) => !x.cpu).length;
    const story = ctx.game === 'story' ? (s.ch !== undefined ? Q.CHAPTERS[s.ch]?.k : s.coop ? 'boss' : s.pop?.story ? 'pop' : 'intro') : '';
    const mode = story ? 'story' : s.kart ? 'kart' : s.pop ? 'pop' : 'brawl';
    let place = 1, win = false;
    if (s.kart) { place = f.place || f.rank || people.length; win = place === 1; }
    else if (s.coop || s.puz || (s.pop && s.pop.story)) win = s.winTeam === 0 || !!s.puz;
    else if (s.pop) { const r = Q.pop.ranks(s); place = r.findIndex((x) => x.slot === me) + 1 || r.length; win = s.winner === me; }
    else { const r = Q.ranking(s); place = r.findIndex((x) => x.slot === me) + 1 || r.length; win = s.winner === me; }
    const dur = Math.max(s.t || 0, (performance.now() - F.t0) / 1000);
    const kind = humans >= 2 ? 'multi' : people.some((x) => x.cpu) ? 'cpu' : 'solo';
    const m = { mode, story, kind, online: !!ctx.online, win, place, n: people.length, humans, c: f.c,
      hpLeft: f.dmg !== undefined && Q.hpMax ? Math.max(0, 1 - f.dmg / Q.hpMax(f)) : 1, dmg: f.dmg || 0,
      kos: s.pop ? f.kos || 0 : F.kos, combo: F.combo, spKo: F.spKo, killedByChoice: F.killedByChoice,
      drifts: F.drifts, walls: F.walls, worst: F.worst, finished: !!(s.kart && f.fin), items: s.pop ? f.items || 0 : 0,
      popDouble: F.popDouble, popEscape: F.popEscape, knock: F.knock, vsGeng: F.vsGeng, hour: new Date().getHours() };
    if (dur >= MIN_DUR) count(m);
    if (story) { P.story.ch = Math.max(P.story.ch, (s.ch ?? -1) + 1); if (story === 'boss' && win) P.story.clear = true; }
    const got = Q.achvCheck(m, P);
    queue.push({ mid: F.mid, mode, kind, room: ctx.online && ctx.room ? String(ctx.room).slice(0, 12) : undefined, win, place: Math.min(8, Math.max(1, place)),
      n: Math.min(8, Math.max(1, people.length)), c: f.c, track: s.kart ? 0 : undefined, ms: s.kart && f.fin ? Math.round(f.fin * 1000) : undefined,
      kos: Math.min(50, m.kos), dur: Math.min(3600, Math.round(dur)), achv: got, ver: VER });
    save();
    got.forEach((id, i) => setTimeout(() => toast(id), i * 900));
    sync();
    return m;
  }
  function count(m) {   // 本機戰績（規則與伺服器相同，連不上時畫面也對得上）
    const S = P.stats, k = m.mode, X = S[k];
    X.games++; if (m.win) X.wins++;
    if (k === 'brawl') { X.streak = m.win ? X.streak + 1 : 0; X.best = Math.max(X.best, X.streak); }
    if (k === 'kart' || m.story === 'kart') { if (m.place === 1) { S.kart.champ += k === 'kart' ? 1 : 0; S.kart.tracks[0] = 1; } }
    if (k === 'pop') X.kos += m.kos;
    if (m.kind === 'multi') { S.multi.games++; if (m.win) S.multi.wins++; }
    const C = S.chars[m.c] = S.chars[m.c] || { games: 0, wins: 0 }; C.games++; if (m.win) C.wins++;
  }

  // ===== 通知：成就解鎖、獎勵 =====
  const box = () => document.getElementById('toasts') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'toasts' }));
  function pop(cls, kids) {
    const el = document.createElement('div'); el.className = 'toast ' + cls; el.setAttribute('role', 'status'); el.append(...kids);
    box().append(el); setTimeout(() => el.classList.add('out'), 3600); setTimeout(() => el.remove(), 4200);
  }
  function toast(id) {
    const a = Q.achvById[id]; if (!a) return;
    const r = cfg && cfg.achv && cfg.achv[id];
    const b = document.createElement('i'); b.className = 'badge'; b.dataset.cat = a.cat;
    const t = document.createElement('span'); t.innerHTML = '<small>成就解鎖</small><b></b><em></em>';
    t.querySelector('b').textContent = a.n;
    t.querySelector('em').textContent = [r && r.coins ? `+${r.coins} 金幣` : '', a.title ? `稱號「${a.title}」` : ''].filter(Boolean).join('　');
    pop('achv', [b, t]); Q.sfx('achv');
  }
  function showRewards(rw) {
    const m = rw.mats || {}, parts = [rw.coins ? `+${rw.coins} 金幣` : '', m.wood ? `木材 +${m.wood}` : '', m.stone ? `石材 +${m.stone}` : '', m.brick ? `磚塊 +${m.brick}` : ''].filter(Boolean);
    if (!parts.length) return;
    const t = document.createElement('span'); t.textContent = parts.join('　');
    const b = document.createElement('i'); b.className = 'coin';
    pop('reward', [b, t]);
  }

  Q.prof = {
    get: () => P,
    token: () => cred() || '',   // 星鴻物語連線驗證用（ID.KEY）
    badge: () => ({ n: (P.nick || Q.store.get('qsj.nick') || '').slice(0, 12), tt: ((Q.achvById[P.title] || {}).title || '').slice(0, 8) }),   // 多人房間名牌：暱稱＋裝備稱號
    online: () => !!cred() && !!API,
    wallet: (w) => { P.coins = w.coins; P.mats = { ...P.mats, ...w.mats }; if (w.bag) P.bag = { ...w.bag }; save(); },   // 星鴻物語扣款／採集／合成後，伺服器回傳的最新餘額（bag＝木石磚以外的道具，整包取代）
    onChange: (f) => { cbs.push(f); f(P); },
    config: () => cfg,
    sync,
    ev, tick, end,
    newMid: () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4),
    // 恢復碼：XXXXXXXX-XXXXX-XXXXX-XXXXX-XXXXX（id 8 碼＋key 20 碼）
    code: () => { const c = cred().replace('.', ''); return c ? c.slice(0, 8) + '-' + c.slice(8).match(/.{1,5}/g).join('-') : ''; },
    async restore(code) {
      const c = String(code || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
      if (c.length !== 28) throw new Error('恢復碼應該是 28 個英數字');
      const old = cred(); Q.store.set(KC, c.slice(0, 8) + '.' + c.slice(8));
      try { const r = await api('/api/me'); P = merge(blank(), {}); queue = []; take(r.profile); return P; }
      catch (e) { if (old) Q.store.set(KC, old); else Q.store.del(KC); throw new Error(e.status === 401 ? '恢復碼不對，請再確認一次' : '連不上伺服器，請稍後再試'); }
    },
    async set(fields) {   // 暱稱、頭像、常用角色、稱號
      if (fields.nick !== undefined) { const n = String(fields.nick).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 8); if (n) { Q.store.set('qsj.nick', n); P.nick = n; Q.chat?.syncNick?.(); } }
      for (const k of ['avatar', 'fav', 'title']) if (fields[k] !== undefined) P[k] = fields[k];
      save();
      if (cred()) take((await api('/api/profile', fields)).profile);
    },
    lb: (q) => api('/api/lb?' + new URLSearchParams(q)),
    achvDone: () => Q.ACHV.filter((a) => P.achv[a.id]).length,
    titles: () => Q.ACHV.filter((a) => a.title && P.achv[a.id]),
  };
  sync();
  addEventListener('online', sync);
  setInterval(() => { if (queue.length) sync(); }, 60000);
})(window.Q);
