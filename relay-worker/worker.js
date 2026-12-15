// 星鴻大亂鬥線上對戰中繼（Cloudflare Workers 免費方案，不用綁卡；超過每日免費額度只會暫停，不會扣錢）
// 每個房號一個 Durable Object（Room），房主與玩家都用 WebSocket 連進來，訊息由這裡轉送：
//   房主連 /r/<房號>?as=host&k=<房主密語>：房號被別人用了 → 關閉代碼 4001；同一密語重連 → 取代舊連線
//   玩家連 /r/<房號>?as=join：沒有房主 → 4004；成功 → 通知房主 o<編號>
//   玩家送 X → 房主收到 d<編號>|X；玩家離開 → 房主收到 c<編號>
//   房主送 <編號>|X 給單一玩家、*|X 給全部玩家、k<編號> 踢人
// 兩邊連上都會先收到 ok。房主離線不踢玩家：玩家端 5 秒收不到心跳自己會斷，房主在那之前重連就能繼續。
// 全站聊天室：/chat（本機測試 /chat?dev=1，另一間）。同一個 Room 類別、固定名字的實例，JSON 訊息：
//   收 {t:'say', n:暱稱, s:內容}、{t:'played'}（每台裝置第一次開打送一次）
//      {t:'me', n:暱稱, p:''|'lobby'|'play'}（自己的暱稱、在哪：首頁／房間大廳／對戰中）、{t:'inv', to:對方 id, r:房號}（邀請某人進房）
//   送 {t:'hist', m:[{n,s,at}…]}（剛連上）、{t:'you', id}（自己在名單上的 id）、{t:'msg', n, s, at}
//      {t:'stat', on:線上連線數, all:累計玩過人數, ppl:[{id, n, p}…]（在線名單，不含房號）}、{t:'inv', n:邀請人暱稱, r:房號}
// 玩家檔案／成就／排行榜：HTTP JSON /api/*（見檔案後半 Players）
import { Research, ResearchError, validateResearch } from './research.js';
import { WorldAI } from './world-ai.js';
import { pending, deliver } from './supply.js';
import { advance } from './society.js';
import '../js/world/life/schedule.js';
import '../js/world/items.js';   // 星鴻物語道具表（背包欄位、扣款鍵；和前端同一份）
const { ITEMS, COLS } = globalThis.Q.ITEMS;
const ALLOW = ['https://maybefishs.github.io', 'http://localhost:8642', 'http://localhost:8650', 'http://localhost:8651'];   // 8650/8651 是本機測試伺服器
// ===== 獎勵數字：全站唯一來源（客戶端用 GET /api/config 取得，不要在別處寫死）=====
// play=每場基本金幣、win=勝利加碼、multiBonus=線上多人加碼、firstMode=每種模式第一場有效對局一次性獎勵、dailyCoinCap=每人每個 UTC 日對局金幣上限（成就獎勵不受限）
const REWARDS = { play: { brawl: 10, kart: 10, pop: 10, story: 15 }, win: { brawl: 15, kart: 15, pop: 15, story: 25 }, multiBonus: 10, firstMode: 50, dailyCoinCap: 600 };
// 成就表：id → {coins, mats?:{wood,stone,brick}, item?, title?}；一般 20 金幣，困難 50 金幣 + 2 個素材，劇情／傳說 100 金幣 + 稱號
const N = (title) => ({ coins: 20, ...(title && { title }) });
const H = (mat, title) => ({ coins: 50, mats: { [mat]: 2 }, ...(title && { title }) });
const S = (title) => ({ coins: 100, mats: { wood: 1, stone: 1, brick: 1 }, ...(title && { title }) });
// 有稱號的成就與稱號文字要跟 js/achv.js 一致（客戶端顯示用 achv.js；這裡用來驗證能不能裝備）
const ACHV = {
  story_ch1: S(), story_kart: S(), story_pop: S(), story_clear: S('劇情制霸'), story_kai_unlock: S(),
  first_game: N(), games_10: N(), games_50: N(), games_200: H('wood'),
  char_win_any8: H('stone', '八面玲瓏'), char_master: H('brick'), char_all_play: H('wood'),
  brawl_win: N(), brawl_win10: N(), brawl_win50: H('stone'), brawl_comeback: H('brick', '絕地反擊'), brawl_flawless: H('wood'), brawl_triple_ko: N(), brawl_combo10: H('stone'), brawl_sp_ko: N(), brawl_streak5: H('brick'),
  kart_finish: N(), kart_win: N(), kart_win10: H('wood'), kart_all_tracks: H('stone', '彰化車神'), kart_drift_boost: N(), kart_no_wall: H('brick'), kart_comeback: H('wood'),
  pop_win: N(), pop_win10: N(), pop_kos3: N(), pop_double: N('同歸於盡'), pop_rescue: H('stone'), pop_items10: N(), pop_story_clear: S(),
  multi_first: N(), multi_win: N(), multi_10: H('brick'), multi_full_room: H('wood'),
  egg_kai_choice: N('自己選的喔'), egg_knock: N(), egg_peiname: N(), egg_night_owl: N(),
  legend: { coins: 300, title: '星鴻傳奇' },
};
export default {
  async fetch(req, env) {
    const u = new URL(req.url), m = u.pathname.match(/^\/r\/(\d{4})$/), chat = u.pathname === '/chat';
    if (u.pathname.startsWith('/api/')) return api(req, env, u);
    if (u.pathname === '/town') {   // 星鴻物語：永久小鎮（WebSocket），身分在第一則訊息驗證
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('xinghong town', { status: 426 });
      if (!ALLOW.includes(req.headers.get('Origin') || '')) return new Response('forbidden', { status: 403 });
      // 同一份 Players 只能對應一個 Town。隔離測試由 Wrangler 的本機資料目錄負責。
      return env.TOWN.get(env.TOWN.idFromName('town')).fetch(req);
    }
    if (!(m || chat) || req.headers.get('Upgrade') !== 'websocket') return new Response('xinghong relay', { status: m || chat ? 426 : 404 });
    // ponytail: Origin 只擋得住瀏覽器；被濫用最多吃光當日免費額度（遊戲會自動改回直連），不會產生費用
    if (!ALLOW.includes(req.headers.get('Origin') || '')) return new Response('forbidden', { status: 403 });
    return env.ROOM.get(env.ROOM.idFromName(chat ? (u.searchParams.get('dev') ? 'chat-dev' : 'chat') : m[1])).fetch(req);
  },
};

export class Room {
  constructor(state) { this.ctx = state; }
  host() { return this.ctx.getWebSockets('host').find((w) => !(w.deserializeAttachment() || {}).dead); }   // 被取代、正在關閉的舊連線不算
  async fetch(req) {
    if (new URL(req.url).pathname === '/chat') return this.chatJoin();
    const u = new URL(req.url), asHost = u.searchParams.get('as') === 'host', k = u.searchParams.get('k') || '';
    const [client, server] = Object.values(new WebSocketPair());
    const old = this.host();
    this.ctx.acceptWebSocket(server, [asHost ? 'host' : 'j']);
    if (asHost) {
      if (old && (old.deserializeAttachment() || {}).k !== k) server.close(4001, 'taken');
      else {
        if (old) { old.serializeAttachment({ ...old.deserializeAttachment(), dead: 1 }); old.close(4002, 'replaced'); }
        server.serializeAttachment({ k }); server.send('ok');
      }
    } else if (!old) server.close(4004, 'no room');
    else {
      const id = 1 + Math.max(0, ...this.ctx.getWebSockets('j').map((w) => (w.deserializeAttachment() || {}).id || 0));
      server.serializeAttachment({ id }); server.send('ok'); old.send('o' + id);
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  // ===== 全站聊天室 =====
  chatters(skip) { return this.ctx.getWebSockets('chat').filter((w) => w !== skip); }
  cast(o, skip) { const d = JSON.stringify(o); for (const w of this.chatters(skip)) try { w.send(d); } catch (e) { /* 正在斷線 */ } }
  async stat(skip) {
    const cs = this.chatters(skip), ppl = cs.slice(0, 40).map((w) => { const a = w.deserializeAttachment() || {}; return { id: a.id, n: a.n || '', p: a.p || '' }; });   // ponytail: 名單最多 40 人，人多再分頁
    this.cast({ t: 'stat', on: cs.length, all: (await this.ctx.storage.get('all')) || 0, ppl }, skip);
  }
  async chatJoin() {
    const [client, server] = Object.values(new WebSocketPair()), id = 1 + Math.floor(Math.random() * 1e9);
    this.ctx.acceptWebSocket(server, ['chat']); server.serializeAttachment({ last: 0, id });
    server.send(JSON.stringify({ t: 'you', id }));
    server.send(JSON.stringify({ t: 'hist', m: (await this.ctx.storage.get('hist')) || [] }));
    await this.stat();
    return new Response(null, { status: 101, webSocket: client });
  }
  async chatMsg(ws, msg) {
    let o; try { o = JSON.parse(msg); } catch (e) { return; }
    const a = ws.deserializeAttachment() || {}, now = Date.now();
    if (o.t === 'played' && !a.played) {   // 每條連線最多算一次（裝置端也只送一次）
      ws.serializeAttachment({ ...a, played: 1 }); await this.ctx.storage.put('all', ((await this.ctx.storage.get('all')) || 0) + 1); return this.stat();
    }
    const clean = (x, max) => String(x || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
    if (o.t === 'me') {   // 暱稱、在哪：有變才更新名單
      const n = clean(o.n, 8), p = ['lobby', 'play'].includes(o.p) ? o.p : '';
      if (n === (a.n || '') && p === (a.p || '')) return;
      ws.serializeAttachment({ ...a, n, p }); return this.stat();
    }
    if (o.t === 'inv') {   // 邀請：每人 2 秒最多一次，只送給指定那個人
      if (!/^\d{4}$/.test(String(o.r)) || now - (a.inv || 0) < 2000) return;
      const to = this.chatters().find((w) => w !== ws && (w.deserializeAttachment() || {}).id === o.to);
      if (!to) return;
      ws.serializeAttachment({ ...a, inv: now });
      try { to.send(JSON.stringify({ t: 'inv', n: a.n || '', r: String(o.r) })); } catch (e) { /* 對方正在斷線 */ }
      return;
    }
    if (o.t !== 'say' || now - (a.last || 0) < 1000) return;   // 每人每秒最多一則
    const n = clean(o.n, 8), s = clean(o.s, 80);
    if (!n || !s) return;
    ws.serializeAttachment({ ...a, last: now });
    const m = { n, s, at: now }, hist = [...((await this.ctx.storage.get('hist')) || []), m].slice(-50);
    await this.ctx.storage.put('hist', hist);
    this.cast({ t: 'msg', ...m });
  }

  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string') return;
    if (this.ctx.getTags(ws).includes('chat')) return this.chatMsg(ws, msg);
    const a = ws.deserializeAttachment() || {};
    if (a.id) { const h = this.host(); if (h) h.send('d' + a.id + '|' + msg); return; }
    if (a.k === undefined || a.dead) return;
    if (msg[0] === 'k') { const id = +msg.slice(1); for (const w of this.ctx.getWebSockets('j')) if ((w.deserializeAttachment() || {}).id === id) w.close(4003, 'kicked'); return; }
    const bar = msg.indexOf('|'); if (bar < 0) return;
    const to = msg.slice(0, bar), d = msg.slice(bar + 1);
    for (const w of this.ctx.getWebSockets('j')) if (to === '*' || (w.deserializeAttachment() || {}).id === +to) try { w.send(d); } catch (e) { /* 正在斷線 */ }
  }
  webSocketClose(ws) { this.gone(ws); }
  webSocketError(ws) { this.gone(ws); }
  gone(ws) {
    if (this.ctx.getTags(ws).includes('chat')) { try { ws.close(); } catch (e) { /* 已關閉 */ } return this.stat(ws); }
    const a = ws.deserializeAttachment() || {};
    if (a.id) { const h = this.host(); if (h) try { h.send('c' + a.id); } catch (e) { /* 房主也在斷線 */ } }
    try { ws.close(); } catch (e) { /* 已關閉 */ }
  }
}

// ===== 玩家檔案、成就、排行榜（/api/*）=====
// 全部走同一個 Durable Object（Players，固定名字 main），SQLite 儲存；免費方案可用，不綁 KV/D1。
// 登入：Authorization: Bearer <id>.<key>，伺服器只存 key 的 SHA-256；key 只在註冊時回傳一次。
// 成就解鎖是客戶端自己回報的，伺服器無法驗證（已接受）；金幣獎勵一律以伺服器的 REWARDS / ACHV 為準。
const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';   // 去掉 0/O/1/I 避免看錯
const MODES = ['brawl', 'kart', 'pop', 'story'], KINDS = ['solo', 'cpu', 'multi'];
const BOARDS = ['brawl.wins', 'brawl.rate', 'brawl.streak', 'kart.champ', 'kart.best', 'pop.wins', 'pop.kos', 'all.achv', 'all.score'];
const MAX_BODY = 8192, TZ = 8 * 3600e3;   // 週／月以台北時間（UTC+8）切

const sha256 = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((x) => x.toString(16).padStart(2, '0')).join('');
const rand = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => ALPHA[b & 31]).join('');   // 字母表剛好 32 個，& 31 不偏
const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; };
const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const cleanNick = (x) => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 8) : '';
const jres = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
class Err { constructor(code, status = 400) { this.code = code; this.status = status; } }

// 外層：CORS、Origin 白名單、本文大小，然後交給 Players
async function api(req, env, u) {
  const org = req.headers.get('Origin') || '', ok = ALLOW.includes(org);
  const cors = { 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '86400', Vary: 'Origin', ...(ok ? { 'Access-Control-Allow-Origin': org } : {}) };
  const out = (o, s) => { const r = jres(o, s); for (const k in cors) r.headers.set(k, cors[k]); return r; };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (!ok) return out({ error: 'forbidden' }, 403);
  let body;
  if (req.method === 'POST') {
    if (+(req.headers.get('Content-Length') || 0) > MAX_BODY) return out({ error: 'too_large' }, 413);
    body = await req.text();
    if (new TextEncoder().encode(body).length > MAX_BODY) return out({ error: 'too_large' }, 413);
  }
  const res = await env.PLAYERS.get(env.PLAYERS.idFromName('main')).fetch(new Request(u, { method: req.method, headers: req.headers, body }));
  const r = new Response(res.body, { status: res.status, headers: { 'Content-Type': 'application/json' } });
  for (const k in cors) r.headers.set(k, cors[k]);
  return r;
}

export class Players {
  constructor(state, env) {
    this.worldAI = new WorldAI(this, env);
    this.ctx = state; this.sql = state.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, key_hash TEXT NOT NULL, nick TEXT NOT NULL, avatar INTEGER NOT NULL DEFAULT 0, fav INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL DEFAULT '',
        story_ch INTEGER NOT NULL DEFAULT 0, story_clear INTEGER NOT NULL DEFAULT 0, coins INTEGER NOT NULL DEFAULT 0, wood INTEGER NOT NULL DEFAULT 0, stone INTEGER NOT NULL DEFAULT 0, brick INTEGER NOT NULL DEFAULT 0,
        items TEXT NOT NULL DEFAULT '{}', stats TEXT NOT NULL DEFAULT '{}', world TEXT NOT NULL DEFAULT '{}', created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS results (id INTEGER PRIMARY KEY AUTOINCREMENT, player TEXT NOT NULL, mid TEXT NOT NULL, mode TEXT NOT NULL, kind TEXT NOT NULL, room TEXT, win INTEGER NOT NULL, place INTEGER NOT NULL, n INTEGER NOT NULL,
        c INTEGER NOT NULL, track INTEGER, ms INTEGER, kos INTEGER NOT NULL, dur REAL NOT NULL, ver TEXT, at INTEGER NOT NULL, valid INTEGER NOT NULL, official INTEGER NOT NULL DEFAULT 0, UNIQUE(player, mid));
      CREATE INDEX IF NOT EXISTS results_mode ON results(mode, valid, at);
      CREATE INDEX IF NOT EXISTS results_room ON results(room, mid);
      CREATE INDEX IF NOT EXISTS results_player ON results(player, at);
      CREATE TABLE IF NOT EXISTS achv (player TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(player, id));
      CREATE TABLE IF NOT EXISTS daily (player TEXT NOT NULL, day TEXT NOT NULL, coins INTEGER NOT NULL, PRIMARY KEY(player, day));
      CREATE TABLE IF NOT EXISTS reg (iph TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS reg_iph ON reg(iph, at);
      CREATE TABLE IF NOT EXISTS ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, player TEXT NOT NULL, at INTEGER NOT NULL, why TEXT NOT NULL, delta TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS ledger_player ON ledger(player, at);`);
    try { this.sql.exec("ALTER TABLE players ADD COLUMN bag TEXT NOT NULL DEFAULT '{}'"); } catch (e) { /* 已經有這欄 */ }   // 星鴻物語背包（木石磚以外的道具）
  }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  one(q, ...a) { return this.all(q, ...a)[0]; }

  async fetch(req) {
    const u = new URL(req.url), p = u.pathname, post = req.method === 'POST';
    try {
      if (p === '/api/config' && req.method === 'GET') return jres({ rewards: REWARDS, achv: ACHV });
      if (p === '/api/lb' && req.method === 'GET') return jres(this.lb(u.searchParams));
      if (p === '/api/register' && post) return jres(await this.register(this.json(await req.text()), req));
      if (p === '/api/me' && req.method === 'GET') return jres({ profile: this.profile(await this.auth(req)) });
      if (p === '/api/profile' && post) { const id = await this.auth(req); return jres({ profile: this.setProfile(id, this.json(await req.text())) }); }
      if (p === '/api/result' && post) { const id = await this.auth(req); return jres(this.result(id, this.json(await req.text()))); }
      if (p === '/internal/resupply' && post) {
        this.lab ??= new Research(this, globalThis.Q.LIFE.schedule);
        const result = deliver(this.lab, this.json(await req.text()), Date.now());
        return result ? jres(result) : jres({error:'bad'},400);
      }
      if (p === '/internal/research' && post) {
        const body = this.json(await req.text());
        this.lab ??= new Research(this, globalThis.Q.LIFE.schedule);
        validateResearch(body);
        if (!this.one('SELECT 1 FROM players WHERE id=?', body.actor)) throw new ResearchError('no_player', 404);
        const { request, actor } = body;
        if (request.action === 'design') {
          const policy = await this.worldAI.design(actor, request);
          return jres(this.lab.run(body, Date.now(), policy));
        }
        let nextShift;
        if (request.action === 'sync') {
          try {
            const policy = this.worldAI.policy();
            nextShift = this.ctx.storage.transactionSync(() => advance(this.lab, Date.now(), policy)).nextAt;
          } catch { console.error('society: batch rolled back'); }
        }
        const response = this.lab.run(body);
        if (request.action === 'sync') {
          response.supply = pending(this.lab);
          response.nextShift = nextShift;
        }
        return jres(response);
      }
      if (p === '/internal/pay' && post) return jres(this.pay(this.json(await req.text())));   // 只有 Town 能呼叫（外部 /api/* 以外的路徑進不來）
      const known = ['/api/config', '/api/lb', '/api/register', '/api/me', '/api/profile', '/api/result'].includes(p);
      return jres({ error: known ? 'method' : 'not_found' }, known ? 405 : 404);
    } catch (e) {
      if (e instanceof Err || e instanceof ResearchError) return jres({ error: e.code }, e.status);
      console.error(e); return jres({ error: 'server' }, 500);
    }
  }
  json(t) { try { const o = JSON.parse(t); if (o && typeof o === 'object' && !Array.isArray(o)) return o; } catch (e) { /* 下面統一回 400 */ } throw new Err('bad_json'); }
  async auth(req) {
    const m = /^Bearer ([2-9A-HJ-NP-Z]{8})\.([2-9A-HJ-NP-Z]{20})$/.exec(req.headers.get('Authorization') || '');
    if (!m) throw new Err('unauthorized', 401);
    const h = await sha256(m[2]), row = this.one('SELECT key_hash FROM players WHERE id=?', m[1]);
    if (!same(row ? row.key_hash : '', h) || !row) throw new Err('unauthorized', 401);
    return m[1];
  }
  profile(id) {
    const r = this.one('SELECT * FROM players WHERE id=?', id), achv = {};
    for (const a of this.all('SELECT id, at FROM achv WHERE player=?', id)) achv[a.id] = a.at;
    return { id, nick: r.nick, avatar: r.avatar, fav: r.fav, title: r.title, story: { ch: r.story_ch, clear: !!r.story_clear }, coins: r.coins, mats: { wood: r.wood, stone: r.stone, brick: r.brick }, bag: JSON.parse(r.bag || '{}'),
      items: JSON.parse(r.items), achv, stats: { ...blankStats(), ...JSON.parse(r.stats) }, created: r.created, world: JSON.parse(r.world) };
  }

  async register(b, req) {
    const iph = await sha256(req.headers.get('CF-Connecting-IP') || 'local'), now = Date.now();
    let id, key = rand(20);
    const kh = await sha256(key);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM reg WHERE at<?', now - 3600e3);
      if (this.one('SELECT COUNT(*) c FROM reg WHERE iph=?', iph).c >= 5) throw new Err('rate_limited', 429);
      this.sql.exec('INSERT INTO reg(iph, at) VALUES(?,?)', iph, now);
      do id = rand(8); while (this.one('SELECT 1 FROM players WHERE id=?', id));
      this.sql.exec('INSERT INTO players(id, key_hash, nick, avatar, stats, created) VALUES(?,?,?,?,?,?)', id, kh, cleanNick(b.nick) || '新玩家', int(b.avatar, 0, 19) ? b.avatar : 0, JSON.stringify(blankStats()), now);
    });
    return { id, key, profile: this.profile(id) };
  }

  setProfile(id, b) {
    const cur = this.profile(id), set = {};
    const nick = cleanNick(b.nick); if (nick) set.nick = nick;
    if (int(b.avatar, 0, 19)) set.avatar = b.avatar;
    if (int(b.fav, 0, 19)) set.fav = b.fav;
    if ('title' in b) {
      if (b.title !== '' && !(typeof b.title === 'string' && cur.achv[b.title] && ACHV[b.title] && ACHV[b.title].title)) throw new Err('bad_title');
      set.title = b.title;
    }
    const s = b.story;
    if (s && typeof s === 'object') {   // 只進不退：章節取大、通關一旦 true 就不會變回 false
      if (int(s.ch, 0, 20)) set.story_ch = Math.max(cur.story.ch, s.ch);
      if (typeof s.clear === 'boolean') set.story_clear = cur.story.clear || s.clear ? 1 : 0;
    }
    const ks = Object.keys(set);
    if (ks.length) this.sql.exec(`UPDATE players SET ${ks.map((k) => k + '=?').join(',')} WHERE id=?`, ...ks.map((k) => set[k]), id);
    return this.profile(id);
  }

  result(id, b) {
    const o = {
      mid: b.mid, mode: b.mode, kind: b.kind, room: b.room == null ? null : b.room, win: b.win, place: b.place, n: b.n, c: b.c, track: b.track == null ? null : b.track, ms: b.ms == null ? null : b.ms,
      kos: b.kos, dur: b.dur, ver: b.ver == null ? '' : b.ver, achv: b.achv == null ? [] : b.achv,
    };
    const idOk = (x, max) => typeof x === 'string' && x.length <= max && /^[A-Za-z0-9_-]+$/.test(x);
    if (!idOk(o.mid, 40) || !MODES.includes(o.mode) || !KINDS.includes(o.kind) || (o.room !== null && !idOk(o.room, 12)) || typeof o.win !== 'boolean' || !int(o.place, 1, 8) || !int(o.n, 1, 8) || !int(o.c, 0, 19)
      || (o.track !== null && !int(o.track, 0, 9)) || (o.ms !== null && !int(o.ms, 20000, 1800000)) || !int(o.kos, 0, 50) || typeof o.dur !== 'number' || !(o.dur >= 0 && o.dur <= 3600)
      || typeof o.ver !== 'string' || o.ver.length > 12 || !Array.isArray(o.achv) || o.achv.length > 50 || o.achv.some((x) => typeof x !== 'string')) throw new Err('bad_result');
    const now = Date.now(), rw = { coins: 0, mats: { wood: 0, stone: 0, brick: 0 }, items: [], achv: [] };
    let valid = false;
    this.ctx.storage.transactionSync(() => {
      if (this.one('SELECT 1 FROM results WHERE player=? AND mid=?', id, o.mid)) { rw.dup = true; return; }
      const last = this.one('SELECT MAX(at) a FROM results WHERE player=? AND valid=1', id).a;
      valid = o.dur >= 20 && !(last && now - last < 15000);   // 防刷：太短、或 15 秒內連送第二場都不算
      const first = valid && !this.one('SELECT 1 FROM results WHERE player=? AND mode=? AND valid=1', id, o.mode);
      this.sql.exec('INSERT INTO results(player, mid, mode, kind, room, win, place, n, c, track, ms, kos, dur, ver, at, valid) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        id, o.mid, o.mode, o.kind, o.room, o.win ? 1 : 0, o.place, o.n, o.c, o.track, o.ms, o.kos, o.dur, o.ver, now, valid ? 1 : 0);
      if (!valid) return;
      if (o.kind === 'multi' && o.room) this.markOfficial(o);
      // 局內獎勵（受每日上限）
      let coins = REWARDS.play[o.mode] + (o.win ? REWARDS.win[o.mode] : 0) + (o.kind === 'multi' ? REWARDS.multiBonus : 0) + (first ? REWARDS.firstMode : 0);
      const day = new Date(now).toISOString().slice(0, 10), used = (this.one('SELECT coins FROM daily WHERE player=? AND day=?', id, day) || { coins: 0 }).coins;
      coins = Math.max(0, Math.min(coins, REWARDS.dailyCoinCap - used));
      this.sql.exec('INSERT INTO daily(player, day, coins) VALUES(?,?,?) ON CONFLICT(player, day) DO UPDATE SET coins=coins+excluded.coins', id, day, coins);
      rw.coins = coins;
      // 成就（不受每日上限，每個 id 只發一次）
      const items = {};
      for (const a of new Set(o.achv)) {
        const d = ACHV[a];   // hasOwn 以外的名字（如 constructor）要擋掉
        if (!d || !Object.hasOwn(ACHV, a) || this.one('SELECT 1 FROM achv WHERE player=? AND id=?', id, a)) continue;
        this.sql.exec('INSERT INTO achv(player, id, at) VALUES(?,?,?)', id, a, now);
        rw.achv.push(a); rw.coins += d.coins || 0;
        for (const k of ['wood', 'stone', 'brick']) rw.mats[k] += (d.mats && d.mats[k]) || 0;
        if (d.item) { rw.items.push(d.item); items[d.item] = (items[d.item] || 0) + 1; }
      }
      // 彙總
      const p = this.one('SELECT items, stats FROM players WHERE id=?', id), st = { ...blankStats(), ...JSON.parse(p.stats) }, it = JSON.parse(p.items);
      for (const k in items) it[k] = (it[k] || 0) + items[k];
      const m = st[o.mode]; m.games++; if (o.win) m.wins++;
      if (o.mode === 'brawl') { st.brawl.streak = o.win ? st.brawl.streak + 1 : 0; st.brawl.best = Math.max(st.brawl.best, st.brawl.streak); }
      if (o.mode === 'kart' && o.place === 1) m.champ++;
      if (o.mode === 'pop') m.kos += o.kos;
      const ch = st.chars[o.c] || (st.chars[o.c] = { games: 0, wins: 0 }); ch.games++; if (o.win) ch.wins++;
      this.sql.exec('UPDATE players SET coins=coins+?, wood=wood+?, stone=stone+?, brick=brick+?, items=?, stats=? WHERE id=?', rw.coins, rw.mats.wood, rw.mats.stone, rw.mats.brick, JSON.stringify(it), JSON.stringify(st), id);
    });
    const res = { profile: this.profile(id) };
    if (rw.dup) return { dup: true, ...res };
    return { valid, rewards: rw, ...res };
  }

  // 同一場（room+mid+mode）至少兩個不同玩家回報、且結果互相吻合才算 official
  markOfficial(o) {
    const rows = this.all('SELECT player, win, place FROM results WHERE room=? AND mid=? AND mode=? AND kind=\'multi\' AND valid=1', o.room, o.mid, o.mode);
    if (new Set(rows.map((r) => r.player)).size < 2) return;
    const ok = o.mode === 'story' ? rows.every((r) => r.win === rows[0].win) : rows.filter((r) => r.win).length <= 1 && rows.filter((r) => r.place === 1).length <= 1;
    if (ok) this.sql.exec('UPDATE results SET official=1 WHERE room=? AND mid=? AND mode=? AND kind=\'multi\' AND valid=1', o.room, o.mid, o.mode);
  }

  // 星鴻物語的扣款／發放（建造、採集、合成、商店）：pay=[[玩家 id, 變動量]…]，同一個交易，有人不夠就整批不動（409 funds）
  //   變動量的 key：coins 或道具（js/world/items.js；wood/stone/brick 是欄位，其他道具存在 bag JSON）
  //   $need {道具:數量}＝至少要有（不扣，例如拿著工具採集）；$max {道具:數量}＝最多只能有（工具只能有一把，409 have）
  //   why='sell'（賣東西）拿到的金幣跟對局金幣共用每日上限（429 cap）
  pay(b) {
    return this.ctx.storage.transactionSync(() => this.payWithin(b));
  }
  // The caller owns the Players transaction, including any inventory or receipt writes.
  payWithin(b) {
    if (!Array.isArray(b.pay) || !b.pay.length || b.pay.length > 4) throw new Err('bad');
    const out = {}, why = String(b.why || '').slice(0, 16), now = Date.now();
    for (const [id, d] of b.pay) {
      const r = typeof id === 'string' && d && typeof d === 'object' && !Array.isArray(d) && this.one('SELECT coins, wood, stone, brick, bag FROM players WHERE id=?', id);
      if (!r) throw new Err('no_player', 404);
      const bag = JSON.parse(r.bag || '{}'), col = (k) => k === 'coins' || COLS.includes(k), get = (k) => (col(k) ? r[k] : bag[k]) || 0;
      const lim = (o) => o && typeof o === 'object' ? Object.entries(o) : [];
      for (const [k, n] of lim(d.$need)) if (!Object.hasOwn(ITEMS, k) || !int(n, 0, 1e6) || get(k) < n) throw new Err('funds', 409);
      for (const [k, n] of lim(d.$max)) if (!Object.hasOwn(ITEMS, k) || !int(n, 0, 1e6) || get(k) > n) throw new Err('have', 409);
      const delta = {};
      for (const [k, x] of Object.entries(d)) {
        if (k[0] === '$') continue;
        if ((k !== 'coins' && !Object.hasOwn(ITEMS, k)) || !int(x, -1e6, 1e6)) throw new Err('bad');
        const v = get(k) + x; if (v < 0) throw new Err('funds', 409);
        if (col(k)) r[k] = v; else if (v) bag[k] = v; else delete bag[k];
        if (x) delta[k] = x;
      }
      if (why === 'sell' && delta.coins > 0) {
        const day = new Date(now).toISOString().slice(0, 10), used = (this.one('SELECT coins FROM daily WHERE player=? AND day=?', id, day) || { coins: 0 }).coins;
        if (used + delta.coins > REWARDS.dailyCoinCap) throw new Err('cap', 429);
        this.sql.exec('INSERT INTO daily(player, day, coins) VALUES(?,?,?) ON CONFLICT(player, day) DO UPDATE SET coins=coins+excluded.coins', id, day, delta.coins);
      }
      this.sql.exec('UPDATE players SET coins=?, wood=?, stone=?, brick=?, bag=? WHERE id=?', r.coins, r.wood, r.stone, r.brick, JSON.stringify(bag), id);
      if (Object.keys(delta).length) this.sql.exec('INSERT INTO ledger(player, at, why, delta) VALUES(?,?,?,?)', id, now, why, JSON.stringify(delta));
      out[id] = { coins: r.coins, mats: { wood: r.wood, stone: r.stone, brick: r.brick }, bag };
    }
    return { w: out };
  }
  lb(q) {
    const board = q.get('board') || '', period = q.get('period') || 'all', kind = q.get('kind') || 'all';
    if (!BOARDS.includes(board) || !['week', 'month', 'all'].includes(period) || !['all', ...KINDS].includes(kind)) throw new Err('bad_query');
    const track = q.get('track') === null ? null : +q.get('track');
    if (board === 'kart.best' && !int(track, 0, 9)) throw new Err('bad_track');
    const t = new Date(Date.now() + TZ), y = t.getUTCFullYear(), mo = t.getUTCMonth(), d = t.getUTCDate();
    const since = period === 'week' ? Date.UTC(y, mo, d - (t.getUTCDay() + 6) % 7) - TZ : period === 'month' ? Date.UTC(y, mo, 1) - TZ : 0;
    const shape = (r) => ({ id: r.id, nick: r.nick, avatar: r.avatar, title: r.title, value: r.value, games: r.games, official: r.official || 0 });
    if (board === 'all.achv') {   // 成就數永遠是全時間
      return { rows: this.all(`SELECT a.player id, p.nick, p.avatar, p.title, COUNT(*) value,
          (SELECT COUNT(*) FROM results WHERE player=a.player AND valid=1) games, (SELECT COALESCE(SUM(official),0) FROM results WHERE player=a.player AND valid=1) official
        FROM achv a JOIN players p ON p.id=a.player GROUP BY a.player ORDER BY value DESC, MAX(a.at), a.player LIMIT 50`).map(shape), board, period: 'all', kind: 'all' };
    }
    const [grp, name] = board.split('.');
    const where = ['r.valid=1', 'r.at>=?'], args = [since];
    if (kind !== 'all') { where.push('r.kind=?'); args.push(kind); }
    if (grp !== 'all') { where.push('r.mode=?'); args.push(grp); }
    let val = 'SUM(r.win)', having = 'value>0', order = 'value DESC, games ASC';
    if (board === 'brawl.rate') { val = 'ROUND(1.0*SUM(r.win)/COUNT(*),3)'; having = 'games>=10'; order = 'value DESC, games DESC'; }
    else if (board === 'kart.champ') val = 'SUM(r.place=1)';
    else if (board === 'pop.kos') val = 'SUM(r.kos)';
    else if (board === 'kart.best') { val = 'MIN(r.ms)'; having = 'value IS NOT NULL'; order = 'value ASC, games ASC'; where.push('r.ms IS NOT NULL', 'r.track=?'); args.push(track); }
    else if (board === 'all.score') {
      val = `SUM(CASE r.mode WHEN 'kart' THEN (CASE r.place WHEN 1 THEN 3 WHEN 2 THEN 2 ELSE 1 END) WHEN 'story' THEN (CASE WHEN r.win=1 THEN 5 ELSE 0 END) ELSE (CASE WHEN r.win=1 THEN 3 ELSE 1 END) END)`;
    }
    const cols = `r.player id, p.nick, p.avatar, p.title, COUNT(*) games, SUM(r.official) official`, from = `FROM results r JOIN players p ON p.id=r.player WHERE ${where.join(' AND ')} GROUP BY r.player`;
    let rows;
    if (name === 'streak') {   // 連勝要看時間順序，SQL 不好寫，撈出來在 JS 算
      const best = {};
      for (const r of this.all(`SELECT r.player, r.win FROM results r WHERE ${where.join(' AND ')} ORDER BY r.player, r.at, r.id`, ...args)) {
        const b = best[r.player] || (best[r.player] = { cur: 0, max: 0 });
        b.cur = r.win ? b.cur + 1 : 0; b.max = Math.max(b.max, b.cur);
      }
      rows = this.all(`SELECT ${cols}, 0 value ${from}`, ...args).map((r) => ({ ...r, value: best[r.id].max })).filter((r) => r.value > 0).sort((a, b) => b.value - a.value || a.games - b.games).slice(0, 50);
    } else rows = this.all(`SELECT ${cols}, ${val} value ${from} HAVING ${having} ORDER BY ${order}, r.player LIMIT 50`, ...args);
    return { rows: rows.map(shape), board, period, kind };
  }
}
const blankStats = () => ({ brawl: { games: 0, wins: 0, streak: 0, best: 0 }, kart: { games: 0, wins: 0, champ: 0 }, pop: { games: 0, wins: 0, kos: 0 }, story: { games: 0, wins: 0 }, chars: {} });

// 星鴻物語（永久小鎮＋沙盒世界）在 town.js
export { Town } from './town.js';
