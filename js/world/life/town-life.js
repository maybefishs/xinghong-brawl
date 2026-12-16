// 星鴻小鎮生活引擎（Life 席，BRAWL-20261216-063）：居民作息與移動、對話、好感度、自願委託、建築玩法。
// 純邏輯、不碰 DOM：位置完全由「伺服器時間」決定（同一時刻每個玩家看到的居民在同一個地方），Node 測試可直接跑。
// 共用經濟（送禮扣物品、委託給金幣／道具、點心攤點餐）一律走注入的 api；api 沒提供就顯示「等伺服器整合」，不在客戶端自己發東西。
// 資料需求見 docs/life/npc-daily-life.md；畫面與掛載見 town-life-view.js。
(function (root) {
  const Q = root.Q = root.Q || {};
  const L = Q.LIFE = Q.LIFE || {};
  const DAY = 86400000, HOUR = 3600000, TZ = 8 * HOUR;
  const SPEED = 1.9;     // 居民走路速度（格／秒），比玩家慢一點，追得上
  const WANDER_MS = 6000;
  // 好感度：0–1000 點，每 100 點一顆心。對話每天第一次、送禮每天一次；不會因為沒來而下降（世界憲章第 1 條：沒有懲罰）
  const AFF = { max: 1000, heart: 100, talk: 20, gift: { loved: 80, liked: 45, neutral: 20, disliked: -20 }, birthday: 3, lucky: 1.5,
    request: 60, relayTarget: 15, visit: 15, exhibit: 15, exhibitCap: 3, story: 10, arcade: 30, event: 10, guess: 15 };
  const HEART_EVENTS = [3, 6, 9];

  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // 台灣時間：day＝從 1970-01-01 起第幾天（台灣日界），wd＝星期（0 日）
  function clock(now, hourOverride) {
    const day = Math.floor((now + TZ) / DAY), d = new Date(now + TZ);
    const hour = Number.isFinite(hourOverride) ? clamp(hourOverride, 0, 23.999) : ((now + TZ) % DAY) / HOUR;
    return { day, hour, wd: (day + 4) % 7, month: d.getUTCMonth() + 1, date: d.getUTCDate(), at: day * DAY - TZ + hour * HOUR };
  }
  // ===== 小鎮環境：時間、天氣、光影、季節的唯一來源（town.js 晝夜光影與居民作息都用這個）=====
  // 天氣每 6 分鐘換一格，同一時刻所有玩家一樣；序列沿用 1215 版 town.js 的設計
  const WEATHER_SEQ = ['sunny', 'breeze', 'sunny', 'rain', 'sunny', 'mist'], WEATHER_MS = 360000;
  const weatherAt = (ms) => WEATHER_SEQ[((Math.floor(ms / WEATHER_MS) % WEATHER_SEQ.length) + WEATHER_SEQ.length) % WEATHER_SEQ.length];
  const seasonOf = (m) => m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter';
  // env(伺服器時間, { hour, weather })：hour／weather 是測試覆寫（Q.townHour／Q.townWeather）
  function env(ms, o = {}) {
    const c = clock(ms, o.hour), hr = c.hour;
    const night = hr >= 18.5 || hr < 5.5, dusk = !night && hr >= 16.5, dawn = !night && hr < 7.5;
    return { ...c, ms, weather: o.weather || weatherAt(ms), night, dusk, dawn, season: seasonOf(c.month) };
  }
  const period = (h) => h >= 5 && h < 9 ? 'dawn' : h >= 9 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'dusk' : 'night';
  const tierOf = (pts) => { const h = Math.floor(pts / AFF.heart); return h >= 8 ? 3 : h >= 5 ? 2 : h >= 2 ? 1 : 0; };
  const DIR8 = ['東', '東南', '南', '西南', '西', '西北', '北', '東北'];

  // ===== 走路：小鎮格子上的四方向最短路（快取）=====
  function makeGrid(M, places) {
    const w = M.w, h = M.h, open = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) open[i] = M.solid[i] ? 0 : 1;
    for (const p of Object.values(places)) { const x = clamp(Math.floor(p.x), 0, w - 1), y = clamp(Math.floor(p.y), 0, h - 1); open[y * w + x] = 1; }
    const cache = new Map();
    function path(a, b) {
      const key = a.x + ',' + a.y + '>' + b.x + ',' + b.y;
      if (cache.has(key)) return cache.get(key);
      const sx = clamp(Math.floor(a.x), 0, w - 1), sy = clamp(Math.floor(a.y), 0, h - 1), tx = clamp(Math.floor(b.x), 0, w - 1), ty = clamp(Math.floor(b.y), 0, h - 1);
      const prev = new Int32Array(w * h).fill(-1), q = [sy * w + sx]; prev[q[0]] = q[0];
      for (let i = 0; i < q.length && prev[ty * w + tx] < 0; i++) {
        const c = q[i], cx = c % w, cy = (c - cx) / w;
        for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy, n = ny * w + nx;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || !open[n] || prev[n] >= 0) continue;
          prev[n] = c; q.push(n);
        }
      }
      const pts = [{ x: b.x, y: b.y }];
      if (prev[ty * w + tx] >= 0) { for (let c = prev[ty * w + tx]; c !== sy * w + sx; c = prev[c]) pts.push({ x: c % w + 0.5, y: Math.floor(c / w) + 0.5 }); }
      pts.push({ x: a.x, y: a.y }); pts.reverse();
      let len = 0; for (let i = 1; i < pts.length; i++) { pts[i].s = len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); }
      pts[0].s = 0;
      const r = { pts, len }; cache.set(key, r); return r;
    }
    return { path, open: (x, y) => x >= 0 && y >= 0 && x < w && y < h && open[Math.floor(y) * w + Math.floor(x)] === 1 };
  }
  const dirOf = (dx, dy) => Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 0);

  function create(opts) {
    const M = opts.M, P = L.PLACES, ACTS = L.ACTS, TALK = L.TALK;
    const RES = L.RESIDENTS, byKey = Object.fromEntries(RES.map((r) => [r.key, r]));
    const grid = makeGrid(M, P);
    const now = opts.now || (() => Date.now()), hourOverride = opts.hour || (() => undefined), weatherOverride = opts.weather || (() => undefined);
    const wx = (at) => weatherOverride() || weatherAt(at);
    const store = opts.store || { load: () => null, save: () => {} };
    const api = opts.api || {};
    const inv = opts.inv || (() => ({})), pos = opts.pos || (() => ({ x: -999, y: -999 })), player = opts.player || (() => 'local');
    const ITEMS = (Q.ITEMS && Q.ITEMS.ITEMS) || {};
    const iname = (k) => (ITEMS[k] && ITEMS[k].n) || k;

    // ===== 存檔（本機：localStorage；伺服器整合後換成 Players，見資料需求 R1）=====
    let S = null;
    function st() {
      if (S) return S;
      let raw = null; try { raw = store.load(); } catch (e) { raw = null; }
      S = valid(raw) ? raw : fresh();
      return S;
    }
    const fresh = () => ({ v: 1, rel: {}, req: { day: -1, list: {} }, stories: { n: 0, day: -1 }, exhibits: [], exDay: -1, exGain: 0, fortune: -1, arcade: { best: 0, win: -1 }, knock: {} });
    const obj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
    // 本機存檔可能被改壞：結構不對就整份重來（不會影響伺服器上的任何東西）
    function valid(s) {
      if (!obj(s) || s.v !== 1 || !obj(s.rel) || !obj(s.req) || !obj(s.req.list) || !obj(s.stories) || !Array.isArray(s.exhibits) || !obj(s.arcade) || !obj(s.knock)) return false;
      const int = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
      return int(s.stories.n, 0, L.STORIES.length) && s.exhibits.every((x) => typeof x === 'string') && Number.isFinite(s.arcade.best) &&
        Object.values(s.rel).every((r) => obj(r) && int(r.pts, 0, AFF.max) && int(r.seen || 0, 0, 3) && obj(r.likes));
    }
    const save = () => store.save(S);
    const rel = (k) => st().rel[k] || (st().rel[k] = { pts: 0, talk: -1, gift: -1, seen: 0, likes: {} });
    // 回傳實際加減的點數（碰到 0 或 1000 上限時會比名目少）
    function addAff(k, n) {
      const r = rel(k), before = Math.floor(r.pts / AFF.heart), old = r.pts;
      r.pts = clamp(r.pts + Math.round(n), 0, AFF.max);
      const after = Math.floor(r.pts / AFF.heart);
      return { hearts: after, up: after > before, n: r.pts - old };
    }
    const affText = (name, g) => `${name} 好感 ${g.n >= 0 ? '+' : ''}${g.n}${g.up ? `（♥${g.hearts}）` : ''}`;

    // ===== 作息 → 位置 =====
    const sched = (r, wd) => (wd === 0 || wd === 6) && r.weekend ? r.weekend : r.week;
    function schedSeg(r, c) {
      const list = sched(r, c.wd);
      let i = 0; for (let j = 0; j < list.length; j++) if (list[j][0] <= c.hour) i = j;
      const prev = i > 0 ? list[i - 1] : (() => { const y = sched(r, (c.wd + 6) % 7); return y[y.length - 1]; })();
      const [h, act, place] = list[i];
      return { act, place, from: prev[2], start: c.day * DAY - TZ + h * HOUR };
    }
    // ===== 活動（第二層）：當天有活動、這位居民有參加，就蓋掉那段作息 =====
    const bdayOf = (c) => RES.find((x) => x.birthday[0] === c.month && x.birthday[1] === c.date);
    function eventsOn(c) {
      const out = [];
      for (const e of L.EVENTS || []) {
        if (e.wd != null && e.wd !== c.wd) continue;
        let name = '';
        if (e.birthday) { const b = bdayOf(c); if (!b) continue; name = b.n; }
        out.push({ ...e, n: e.n.replace('{name}', name), desc: e.desc.replace('{name}', name), start: c.day * DAY - TZ + e.h0 * HOUR, end: c.day * DAY - TZ + e.h1 * HOUR, day: c.day });
      }
      return out;
    }
    const joins = (e, r) => e.who === 'all' || e.who.includes(r.key);
    const roleOf = (e, r) => (e.roles && e.roles[r.key]) || [e.act, e.place];
    const atHour = (c, h) => ({ ...c, hour: h, at: c.day * DAY - TZ + h * HOUR });
    function baseSeg(r, c) {
      const s = schedSeg(r, c);
      for (const e of eventsOn(c)) {
        if (!joins(e, r)) continue;
        const [act, place] = roleOf(e, r);
        // 出發點＝活動開始前一刻「實際」在哪（前面可能還有另一場活動，例如週六生日慶生接夜市）
        if (c.hour >= e.h0 && c.hour < e.h1) return { act, place, from: baseSeg(r, atHour(c, e.h0 - 1e-6)).place, start: e.start, ev: e.id };
        // 活動結束，從活動地點走回原本的行程（行程剛好在散場那一刻開始也算，例如 22:00 回家睡覺）
        if (c.hour >= e.h1 && s.start <= e.end) return { ...s, from: place, start: e.end };
      }
      return s;
    }
    // ===== 天氣（第三層）：下雨時露天的人改去自己的躲雨處，雨停再回去 =====
    // 某時刻「實際要去哪裡」：露天地點遇到雨 → 躲雨處
    const shelterOf = (r) => r.rain && P[r.rain] ? r.rain : r.home;
    const wet = (r, place, at) => P[place] && P[place].out && wx(at) === 'rain' && shelterOf(r) !== place;
    function segAt(r, c) {
      const b = baseSeg(r, c);
      const fromAt = (at, place) => wet(r, place, at) ? shelterOf(r) : place;   // 出發點在當時是不是也在躲雨
      if (!(P[b.place] && P[b.place].out)) return { ...b, from: fromAt(b.start - 1, b.from) };
      const rainNow = wx(c.at) === 'rain';
      // 從現在往回找，最後一次「下雨／沒下雨」切換的時刻（不早於這段行程開始）
      let w = Math.floor(c.at / WEATHER_MS);
      const w0 = Math.floor(b.start / WEATHER_MS);
      if (!weatherOverride()) while (w > w0 && (wx((w - 1) * WEATHER_MS) === 'rain') === rainNow) w--;
      const switched = !weatherOverride() && w > w0, start = switched ? w * WEATHER_MS : b.start;
      const from = switched ? (rainNow ? b.place : shelterOf(r)) : fromAt(b.start - 1, b.from);
      return rainNow ? { act: 'shelter', place: shelterOf(r), from, start, ev: b.ev, was: b.place } : { ...b, from, start };
    }
    function along(path, d) {
      const pts = path.pts; d = clamp(d, 0, path.len);
      let i = 1; while (i < pts.length - 1 && pts[i].s < d) i++;
      const a = pts[i - 1], b = pts[i], seg = (b.s - a.s) || 1, f = clamp((d - a.s) / seg, 0, 1);
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, d: dirOf(b.x - a.x, b.y - a.y) };
    }
    function wanderPoint(r, place, k, rad) {
      if (!rad || k < 0) return { x: place.x, y: place.y };
      const h = hash(r.key + ':' + k), a = (h % 360) * Math.PI / 180, d = ((h >>> 9) % 100) / 100 * rad;
      const x = place.x + Math.cos(a) * d, y = place.y + Math.sin(a) * d * 0.6;
      return grid.open(x, y) ? { x, y } : { x: place.x, y: place.y };
    }
    // 某位居民在某時刻的狀態：位置、方向、走路中、看不看得到、在做什麼
    // 同一個地點每位居民站不同位置（圍一圈），不會疊在一起；長椅只沿著椅子左右錯開
    function spot(r, key) {
      const p = P[key], i = RES.indexOf(r);
      if (p.hide || p.home) return p;
      // 同一地點錯開兩排（單號後排、雙號前排），同排相隔 1.6 格，頭上的名字標籤才不會疊在一起
      const q = p.sit ? { x: p.x + (i % 2 ? 0.45 : -0.45), y: p.y } : { x: p.x + (i - 2.5) * 0.8, y: p.y + (i % 2 ? 0.5 : -0.3) };
      return grid.open(q.x, q.y) ? { ...p, ...q } : p;
    }
    function stateOf(r, c) {
      c = c || clock(now(), hourOverride());
      const s = segAt(r, c), A = ACTS[s.act], to = spot(r, s.place), from = spot(r, s.from);
      const path = grid.path(from, to), travel = path.len / SPEED * 1000, el = c.at - s.start;
      const base = { key: r.key, id: r.id, n: r.n, title: r.title, act: s.act, place: s.place, actN: A.n, placeN: to.n, hue: r.hue, ev: s.ev };
      if (el < travel) { const p = along(path, el / 1000 * SPEED); return { ...base, x: p.x, y: p.y, d: p.d, moving: true, hidden: false, walking: true }; }
      if (A.hide || to.hide) return { ...base, x: to.x, y: to.y, d: 0, moving: false, hidden: true };
      if (to.sit) return { ...base, x: to.x, y: to.y, d: 0, moving: false, hidden: false, sit: true };
      const t = el - travel, k = Math.floor(t / WANDER_MS), a = wanderPoint(r, to, k - 1, A.wander), b = wanderPoint(r, to, k, A.wander);
      const dist = Math.hypot(b.x - a.x, b.y - a.y), f = dist ? clamp((t - k * WANDER_MS) / (dist / 0.9 * 1000), 0, 1) : 1;
      return { ...base, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, d: f < 1 ? dirOf(b.x - a.x, b.y - a.y) : (s.act === 'cook' ? 0 : dirOf(b.x - a.x, b.y - a.y) || 0), moving: f < 1, hidden: false };
    }
    const all = (c) => RES.map((r) => stateOf(r, c));
    const AWAY = { sleep: '在家睡覺', school: '去上學了', scout: '去野外探路了' };
    function where(k, c) { const s = stateOf(byKey[k], c); return s.walking ? `正走去${P[s.place].n}` : s.hidden ? (AWAY[s.act] || `不在小鎮裡`) : `在${s.placeN}${s.actN}`; }
    function nearest(x, y, range = 1.4) {
      let best = null, bd = range;
      for (const s of all()) { if (s.hidden) continue; const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = s; } }
      return best;
    }
    const onDuty = (k, act, place) => { const s = stateOf(byKey[k]); return !s.hidden && !s.walking && s.act === act && s.place === place; };

    // ===== 每日自願委託 =====
    function requests(c) {
      c = c || clock(now(), hourOverride());
      const R = st().req;
      if (R.day !== c.day) { R.day = c.day; R.list = {}; }
      const out = [];
      for (const r of RES) {
        const pool = (L.REQUESTS[r.key] || []).filter((q) => q.kind !== 'fetch' || api.turnin);
        const h = hash(r.key + '#' + c.day);
        if (!pool.length || h % 100 >= 65) continue;   // 大約 2/3 的居民今天有事想拜託
        const q = pool[(h >>> 8) % pool.length], s = R.list[r.key] || { status: 'open' };
        out.push({ key: r.key, n: r.n, q, status: s.status, step: s.step || 0 });
      }
      return out;
    }
    const reqOf = (k) => requests().find((x) => x.key === k);
    function setReq(k, status, step) { st().req.list[k] = { status, step: step || 0 }; save(); }
    // 每 0.5 秒由畫面呼叫：檢查「去看看」有沒有走到
    function tick() {
      const p = pos(), out = [];
      eventTick(p, out);
      for (const x of requests()) {
        if (x.status !== 'accepted' || x.q.kind !== 'visit') continue;
        const pl = P[x.q.place];
        if (Math.hypot(pl.x - p.x, pl.y - p.y) < 1.8) { setReq(x.key, 'found'); out.push({ toast: `${x.q.found}（回去跟${x.n}說）` }); }
      }
      return out;
    }

    // ===== 對話 =====
    const pick = (arr, salt) => arr[hash(salt) % arr.length];
    function fill(line, c) { return line.replace(/\{(\w+)\}/g, (_, k) => byKey[k] ? `${byKey[k].n}現在${where(k, c)}` : ''); }
    // 只能跟看得到、而且在旁邊的人說話（走路中可以，像在路上叫住對方）
    const TALK_RANGE = 2.5;
    function canTalk(s) { const p = pos(); return !s.hidden && Math.hypot(s.x - p.x, s.y - p.y) <= TALK_RANGE; }
    function talk(k) {
      const r = byKey[k], T = TALK[k], c = clock(now(), hourOverride()), s = stateOf(r, c), R = rel(k), tier = tierOf(R.pts);
      if (!canTalk(s)) return spec(r.n, [`（${r.n}不在這裡。${r.n}${where(k, c)}）`], [['好', null]]);
      const lines = [], toasts = [];
      const salt = k + c.day + ':' + (R.n = (R.n || 0) + 1);
      // 第一句：今天第一次見面打招呼（偶爾聊天氣、季節）；之後聊正在做的事（活動、躲雨用通用台詞）
      const E = L.ENV_TALK || {}, w = wx(c.at), hello = E[w] && w !== 'sunny' && hash(salt + 'w') % 2 ? E[w] : hash(salt + 's') % 4 === 0 && E[seasonOf(c.month)] ? E[seasonOf(c.month)] : T.greet[period(c.hour)];
      lines.push(R.talk === c.day ? pick(T.act[s.act] || E[s.act] || T.greet[period(c.hour)], salt + 'a') : pick(hello, salt));
      if (R.talk !== c.day) {
        R.talk = c.day; toasts.push(affText(r.n, addAff(k, AFF.talk)));
        lines.push(pick(T.tier[tier], salt + 't'));
      } else lines.push(hash(salt + 'g') % 2 ? fill(pick(T.gossip, salt + 'g'), c) : pick(T.tier[tier], salt + 'b'));   // 第二句換話題，不跟第一句重複
      // 委託：別人託你帶話給我、我自己的委託
      for (const x of requests(c)) {
        if (x.q.kind === 'relay' && x.q.to === k && x.status === 'accepted') { lines.push(`（你轉達了${x.n}的話）`, x.q.reply); setReq(x.key, 'delivered'); addAff(k, AFF.relayTarget); toasts.push(`回去跟${x.n}說`); }
      }
      const mine = reqOf(k);
      if (mine) {
        const q = mine.q;
        if (mine.status === 'delivered' || mine.status === 'found') { lines.push(q.done); finishReq(k, toasts); }
        else if (mine.status === 'accepted' && q.kind === 'show' && (inv()[q.item] || 0) > 0) { lines.push(`（你拿出${iname(q.item)}給${r.n}看）`, q.done); finishReq(k, toasts); }
        else if (mine.status === 'accepted' && q.kind === 'meet' && c.hour >= q.h0 && c.hour < q.h1 && s.place === q.place && !s.walking) { lines.push(q.done); finishReq(k, toasts); }
      }
      save();
      return spec(r.n, lines, choicesFor(k), toasts);
    }
    function finishReq(k, toasts) { setReq(k, 'done'); toasts.push('委託完成！' + affText(byKey[k].n, addAff(k, AFF.request))); }
    function choicesFor(k) {
      const R = rel(k), mine = reqOf(k), list = [];
      if (mine && mine.status === 'open') list.push([`委託：${mine.q.ask.slice(0, 14)}…`, () => offer(k)]);
      else if (mine && mine.status === 'accepted') list.push(['委託進度', () => spec(byKey[k].n, [`還記得嗎？${mine.q.ask}`, hint(mine)], [['好', null]])]);
      const me = stateOf(byKey[k]), cc = clock(now(), hourOverride());
      if (me.act === 'chess' && !me.walking && st().chess !== cc.day) list.push(['猜這盤誰會贏', () => chessGuess()]);
      list.push(['送禮', () => giftMenu(k)]);
      const ev = HEART_EVENTS.findIndex((h, i) => R.pts >= h * AFF.heart && R.seen <= i);
      if (ev >= 0) list.push([`♥ ${byKey[k].n}的心事`, () => heartEvent(k, ev)]);
      list.push(['聊聊其他人', () => { const c = clock(now(), hourOverride()); return spec(byKey[k].n, [fill(pick(TALK[k].gossip, k + c.at), c)], choicesFor(k)); }]);
      list.push(['再見', null]);
      return list;
    }
    function hint(x) {
      const q = x.q;
      return q.kind === 'relay' ? `去找${byKey[q.to].n}（${where(q.to)}）。` : q.kind === 'visit' ? `去${L.PLACES[q.place].n}看看。` :
        q.kind === 'meet' ? `${fmtH(q.h0)}–${fmtH(q.h1)} 到${L.PLACES[q.place].n}。` : `把${iname(q.item)}帶在身上來找我（不會拿走）。`;
    }
    const fmtH = (h) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
    function offer(k) {
      const x = reqOf(k);
      return spec(byKey[k].n, [x.q.ask, '（這是自願的，不接也沒關係）'], [['好，交給我', () => { setReq(k, 'accepted'); return spec(byKey[k].n, [hint(x)], [['好', null]], ['接下委託']); }], ['今天先不要', null]]);
    }
    function heartEvent(k, i) { const R = rel(k); R.seen = i + 1; save(); return spec(byKey[k].n, TALK[k].heart[i], [['……', null]]); }

    // ===== 送禮（扣物品＝共用經濟 → api.gift；沒有就說明要等伺服器）=====
    function reactionOf(k, item) { const r = byKey[k]; return r.loved.includes(item) ? 'loved' : r.liked.includes(item) ? 'liked' : r.disliked.includes(item) ? 'disliked' : 'neutral'; }
    function giftMenu(k) {
      const r = byKey[k], R = rel(k), c = clock(now(), hourOverride());
      if (R.gift === c.day) return spec(r.n, ['今天已經收過你的禮物了，明天再說吧！'], [['好', null]]);
      if (!api.gift) return spec(r.n, ['（送禮會從背包拿走東西，要等伺服器支援才能用。）'], [['好', null]]);
      const have = Object.entries(inv()).filter(([key, n]) => n > 0 && ITEMS[key] && !ITEMS[key].ride).map(([key]) => key).slice(0, 8);
      if (!have.length) return spec(r.n, ['（背包裡沒有可以送的東西）'], [['好', null]]);
      return spec(r.n, ['要送什麼呢？'], [...have.map((it) => [`${iname(it)}${R.likes[it] ? '（' + LIKEN[R.likes[it]] + '）' : ''}`, () => give(k, it)]), ['算了', null]]);
    }
    const LIKEN = { loved: '最愛', liked: '喜歡', neutral: '普通', disliked: '不喜歡' };
    // 共用經濟一律等伺服器明確收據 { ok: true }；同步丟錯、回傳 ok 不是 true、連線失敗都當失敗，不加好感
    const okReceipt = (x) => !!x && x.ok === true;
    const callApi = (f, payload) => Promise.resolve().then(() => f(payload)).then((x) => { if (!okReceipt(x)) throw new Error((x && x.error) || '伺服器沒有確認'); return x; });
    let giving = false, buying = false;
    // 回傳 Promise<spec>：伺服器扣掉 1 個再算好感。rid＝玩家:居民:日，重送由伺服器去重；一天一次、同時只送一份
    function give(k, item) {
      const r = byKey[k], c = clock(now(), hourOverride());
      if (rel(k).gift === c.day) return Promise.resolve(spec(r.n, ['今天已經收過你的禮物了，明天再說吧！'], [['好', null]]));
      if (giving || !api.gift) return Promise.resolve(spec(r.n, [giving ? '（上一份禮物還在送）' : '（送禮要等伺服器支援才能用。）'], [['好', null]]));
      giving = true;
      return callApi(api.gift, { npc: r.id, item, day: c.day, rid: `gift:${player()}:${r.id}:${c.day}` }).then(() => {
        const R = rel(k), re = reactionOf(k, item), bday = r.birthday[0] === c.month && r.birthday[1] === c.date;
        let n = AFF.gift[re]; if (n > 0 && bday) n *= AFF.birthday; if (n > 0 && luckyOf(c) === k) n *= AFF.lucky;
        R.gift = c.day; R.likes[item] = re; const g = addAff(k, n); save();
        return spec(r.n, [bday && n > 0 ? TALK[k].gift.birthday[0] : pick(TALK[k].gift[re], k + item + c.day)], [['不客氣', null]],
          [`送出${iname(item)}・` + affText(r.n, g)]);
      }, (e) => spec(r.n, [`（送禮失敗：${e && e.message || '連線問題'}）`], [['好', null]])).finally(() => { giving = false; });
    }

    // ===== 活動：在活動地點附近就算參加，每場一次，參加的人好感 +10（自願，不來沒有懲罰）=====
    function eventTick(p, out) {
      const c = clock(now(), hourOverride()), S0 = st();
      for (const e of eventsOn(c)) {
        if (c.at < e.start || c.at >= e.end || wx(c.at) === 'rain') continue;   // 下雨大家都去躲雨了，等雨停再算
        const pl = P[e.place]; if (Math.hypot(pl.x - p.x, pl.y - p.y) > 3) continue;
        if (!obj(S0.evDone)) S0.evDone = {};
        const id = e.day + ':' + e.id; if (S0.evDone[id]) continue;
        const here = RES.filter((r) => joins(e, r)).map((r) => stateOf(r, c)).filter((s) => !s.hidden && !s.walking && s.ev === e.id && s.act !== 'shelter');
        if (!here.length) continue;
        for (const k of Object.keys(S0.evDone)) if (+k.split(':')[0] < c.day - 7) delete S0.evDone[k];
        S0.evDone[id] = 1;
        const up = here.map((s) => [s.n, addAff(s.key, AFF.event).n]).filter(([, n]) => n > 0);
        save();
        out.push({ toast: `參加了${e.n}！` + up.map(([n, g]) => `${n} +${g}`).join('、') });
      }
    }
    // 下棋猜勝負：一天一次，結果由日期決定（所有玩家同一天看到同一盤）
    function chessGuess() {
      const c = clock(now(), hourOverride()), win = hash('chess#' + c.day) % 2 ? 'fu' : 'lin';
      const pickWin = (k) => () => {
        const S0 = st(); if (S0.chess === c.day) return spec('廟口棋局', ['今天已經猜過了，明天再來！'], [['好', null]]);
        S0.chess = c.day; const ok = k === win, toasts = [];
        if (ok) for (const x of ['fu', 'lin']) toasts.push(affText(byKey[x].n, addAff(x, AFF.guess)));
        save();
        return spec('廟口棋局', [`……將軍！這盤${byKey[win].n}贏了。`, ok ? `${byKey[win].n}：「你眼光不錯喔！」` : `${byKey[k].n}：「唉，下次一定贏。」`], [['好', null]], toasts);
      };
      return spec('廟口棋局', ['阿福伯和阿林下得正激烈。你覺得這盤誰會贏？'], [['阿福伯', pickWin('fu')], ['阿林', pickWin('lin')], ['不猜了', null]]);
    }
    const WD = '日一二三四五六';
    function week(c) {
      const out = [];
      for (let d = 0; d < 7; d++) for (const e of eventsOn(clock(c.at + d * DAY))) out.push(`${d ? '週' + WD[(c.wd + d) % 7] : '今天'} ${fmtH(e.h0)} ${e.n}`);
      return out;
    }

    // ===== 建築玩法（每棟不一樣，都不是回血加速）=====
    const FORTUNES = ['大吉：今天說的話別人都聽得進去。', '吉：走路會撿到好心情。', '中吉：先做最小的那件事，其他會跟著順。', '小吉：午餐吃飽一點，下午有好事。',
      '吉：今天適合送禮給沒想到的人。', '中吉：繞一點遠路，會遇到老朋友。', '大吉：手上的工作今天特別順。', '小吉：記得喝水，土地公說的。'];
    const luckyOf = (c) => RES[hash('lucky#' + c.day) % RES.length].key;
    function venue(id, ctx = {}) {
      const c = clock(now(), hourOverride());
      if (id === 'hq') {   // 委託公告欄＋小鎮動態
        const rq = requests(c), ST = { open: '還沒人接', accepted: '進行中', delivered: '回報中', found: '回報中', done: '完成' };
        return spec('星鴻總部・小鎮委託板', [
          rq.length ? rq.map((x) => `${x.n}：「${x.q.ask}」（${ST[x.status]}）`).join('\n') : '今天大家都沒有要拜託的事，自由行動吧！',
          '小鎮動態：' + RES.map((r) => `${r.n}${where(r.key, c)}`).join('；'),
          '本週活動：' + (week(c).join('；') || '這週沒有活動'),
          '委託都是自願的，想幫就去找本人說話。'], [['打開人物誌', () => ({ panel: 'book' })], ['關閉', null]]);
      }
      if (id === 'hall') return { panel: 'book' };   // 人物誌（好感、生日、喜好、目前位置）
      if (id === 'museum') return museum(c);
      if (id === 'temple') return temple(c);
      if (id === 'arcade') return { panel: 'arcade' };
      if (id === 'shop') return shop(c, ctx);
      if (id === 'stall') return stall(c);
      if (id.startsWith('home:')) return knock(id.slice(5), c);
      return null;
    }
    function museum(c) {
      const S0 = st(); if (S0.exDay !== c.day) { S0.exDay = c.day; S0.exGain = 0; }
      const have = inv(), fresh = L.EXHIBITS.filter((k) => (have[k] || 0) > 0 && !S0.exhibits.includes(k));
      const yu = onDuty('yu', 'work', 'museum'), toasts = [], lines = [];
      if (fresh.length) {
        S0.exhibits.push(...fresh);
        lines.push(`你出示了：${fresh.map(iname).join('、')}。小雨幫你把它們登錄成展品（東西還是你的）。`);
        const before = S0.exhibits.length - fresh.length;
        for (const [n, title] of L.EXHIBIT_MILESTONES) if (before < n && S0.exhibits.length >= n) { lines.push(`🎖 達成「${title}」！紀念館多了一面寫著你名字的牌子。`); toasts.push(`稱號：${title}`); }
        if (yu) { const n = Math.min(fresh.length, AFF.exhibitCap - S0.exGain); if (n > 0) { S0.exGain += n; const g = addAff('yu', n * AFF.exhibit); toasts.push(affText('小雨', g)); } }
      } else lines.push(L.EXHIBITS.some((k) => (have[k] || 0) > 0) ? '背包裡的東西都登錄過了。出去找找沒見過的吧！' : '背包裡沒有能登錄的東西。採集、打怪拿到的材料都可以拿來給小雨看（不會被拿走）。');
      const miss = L.EXHIBITS.filter((k) => !S0.exhibits.includes(k));
      lines.push(`館藏 ${S0.exhibits.length}/${L.EXHIBITS.length}${miss.length ? `。還缺：${miss.slice(0, 5).map(iname).join('、')}${miss.length > 5 ? '…' : ''}` : '，全部收齊了！'}`);
      if (!yu) lines.push(`（小雨${where('yu', c)}；她在館裡時登錄會更開心）`);
      save();
      return spec('星鴻紀念館・展品登錄', lines, [['關閉', null]], toasts);
    }
    function temple(c) {
      const S0 = st(), lines = [], toasts = [];
      const f = FORTUNES[hash(player() + '#' + c.day) % FORTUNES.length], lucky = byKey[luckyOf(c)];
      if (S0.fortune !== c.day) { S0.fortune = c.day; lines.push('（你抽了今天的籤）'); }
      lines.push(f, `今天的貴人是「${lucky.n}」：今天送禮給${lucky.n}，好感多一半。（${lucky.n}${where(lucky.key, c)}）`);
      const choices = [];
      if (onDuty('fu', 'pray', 'temple')) {
        if (S0.stories.n >= L.STORIES.length) lines.push('阿福伯：「我會的都講完啦！你要幫我講給別人聽喔。」');
        else if (S0.stories.day === c.day) lines.push('阿福伯：「今天講過了，明天再來，故事要慢慢聽。」');
        else choices.push(['聽阿福伯講古', () => {
          const s = L.STORIES[S0.stories.n]; S0.stories.n++; S0.stories.day = c.day; const g = addAff('fu', AFF.story); save();
          return spec(`阿福伯講古：${s.t}`, [...s.lines, `（講古集 ${S0.stories.n}/${L.STORIES.length}）`], [['謝謝阿福伯', null]], [affText('阿福伯', g)]);
        }]);
      } else lines.push(`（阿福伯${where('fu', c)}，講古要等他在廟裡）`);
      choices.push(['關閉', null]); save();
      return spec('土地公廟・今日籤詩', lines, choices, toasts);
    }
    // 阿林在店裡時：用真實世界資料找最近還沒被採的樹或石頭（越熟講得越準）
    function shop(c, ctx) {
      if (!onDuty('lin', 'work', 'shop')) return spec('建材商店', [`阿林${where('lin', c)}。`, '（他在店裡時可以問他哪裡有好木頭、好石頭。）'], [['關閉', null]]);
      const tell = (kind) => () => {
        const p = pos(), f = ctx.findNode ? ctx.findNode(kind, p.x, p.y) : null, h = Math.floor(rel('lin').pts / AFF.heart);
        if (!f) return spec('阿林', ['……這附近沒看到能採的，過幾個鐘頭再問我。'], [['好', null]]);
        const a = Math.atan2(f.y - p.y, f.x - p.x), dir = DIR8[(Math.round(a / (Math.PI / 4)) + 8) % 8], d = Math.round(Math.hypot(f.x - p.x, f.y - p.y));
        return spec('阿林', [h >= 3 ? `往${dir}走大概 ${d} 格，那邊有${kind === 'tree' ? '一棵長得不錯的樹' : '一顆好石頭'}。` : `往${dir}邊去看看。（再熟一點他會講得更清楚）`], [['謝了', null]]);
      };
      return spec('建材商店・阿林的林相情報', ['阿林：「要找什麼？」'], [['哪裡有好木頭', tell('tree')], ['哪裡有好石頭', tell('rock')], ['沒事', null]]);
    }
    const DISHES = ['蘿蔔糕', '肉圓', '米糕', '筒仔米糕', '碗粿', '麵線糊', '炒米粉', '鹹粥', '爌肉飯', '芋粿巧'];
    function stall(c) {
      const dish = DISHES[c.day % DISHES.length], here = onDuty('chun', 'cook', 'stall'), lines = [];
      if (!here) return spec('阿春姨點心攤', [`（攤子收起來了。阿春姨${where('chun', c)}）`, '營業時間：平日 5:00–13:00、15:00–19:00。'], [['關閉', null]]);
      lines.push(`今日推薦：${dish}`, '阿春姨：「要吃自己說！」', `小道消息：${fill(pick(TALK.chun.gossip, 'stall' + c.at), c)}`);
      const choices = [];
      choices.push(api.buy ? ['點一份', () => { if (buying) return spec('阿春姨', ['（上一份還在做）'], [['好', null]]); buying = true;   // rid 每次點餐一個，網路重送沿用同一個
        return callApi(api.buy, { dish, day: c.day, rid: `buy:${player()}:${c.day}:${Date.now()}` }).then(() => spec('阿春姨', ['拿去，趁熱吃！'], [['謝謝', null]]), (e) => spec('阿春姨', [`（點餐沒成功：${e && e.message || '連線問題'}）`], [['好', null]])).finally(() => { buying = false; }); }] : ['點一份（要等伺服器）', () => spec('阿春姨', ['（點餐會花金幣，要等伺服器支援。）'], [['好', null]])]);
      choices.push(['跟阿春姨聊天', () => talk('chun')], ['關閉', null]);
      return spec('阿春姨點心攤', lines, choices);
    }
    function knock(placeKey, c) {
      const who = RES.filter((r) => r.home === placeKey), lines = [], S0 = st();
      if (!who.length) return null;
      for (const r of who) {
        const s = stateOf(r, c);
        if (s.place === placeKey && s.act === 'sleep' && !s.walking) lines.push(`（${r.n}在裡面睡覺，傳來打呼聲……）`);
        else if (s.place === placeKey && !s.walking) {
          lines.push(`${r.n}開了門：「${pick(TALK[r.key].greet[period(c.hour)], r.key + c.day + 'k')}」`);
          if (S0.knock[r.key] !== c.day) { S0.knock[r.key] = c.day; lines.push(`（拜訪 ${affText(r.n, addAff(r.key, AFF.visit))}）`); }
        } else lines.push(`門上貼著紙條：「${r.n}${where(r.key, c)}，有事去那邊找我。」`);
      }
      save();
      return spec(L.PLACES[placeKey].n, lines, [['關閉', null]]);
    }

    // ===== 電玩遊樂場：小葵的反應力挑戰 =====
    const arcadeTarget = (c) => 240 + hash('kui#' + (c || clock(now(), hourOverride())).day) % 140;
    function arcadeResult(ms) {
      const c = clock(now(), hourOverride()), A = st().arcade, target = arcadeTarget(c), kui = !stateOf(byKey.kui, c).hidden && stateOf(byKey.kui, c).place === 'arcade';
      const best = !A.best || ms < A.best; if (best) A.best = ms;
      let msg = ms < target ? `${ms} 毫秒！比小葵今天的 ${target} 毫秒還快！` : `${ms} 毫秒。小葵今天是 ${target} 毫秒，再試一次？`;
      const toasts = [];
      if (ms < target && A.win !== c.day && kui) { A.win = c.day; const g = addAff('kui', AFF.arcade); toasts.push(affText('小葵', g)); msg += ' 小葵：「……下次我一定贏回來！」'; }
      else if (ms < target && !kui) msg += '（小葵不在，她回來會看到排行榜的。）';
      save();
      return { msg, best: A.best, target, toasts };
    }

    // ===== 人物誌 =====
    function book() {
      const c = clock(now(), hourOverride());
      return RES.map((r) => { const R = rel(r.key); return { key: r.key, n: r.n, title: r.title, personality: r.personality, hearts: Math.floor(R.pts / AFF.heart), pts: R.pts,
        birthday: `${r.birthday[0]}/${r.birthday[1]}`, likes: { ...R.likes }, where: where(r.key, c), talked: R.talk === c.day, gifted: R.gift === c.day, hue: r.hue }; });
    }

    function spec(name, lines, choices, toasts) { return { name, lines, choices: choices || [['好', null]], toasts: toasts || [] }; }
    return { clock: () => clock(now(), hourOverride()), stateOf: (k, c) => stateOf(byKey[k], c), all, where, nearest, talk, venue, requests, tick, giftMenu, give, arcadeResult, arcadeTarget, book,
      state: st, reset: () => { S = null; }, AFF };
  }

  L.town = { create, clock, env, weatherAt, hash, makeGrid, AFF, period, tierOf, WEATHER_MS };
  L.env = env;
})(typeof window !== 'undefined' ? window : globalThis);
