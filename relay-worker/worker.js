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
const ALLOW = ['https://maybefishs.github.io', 'http://localhost:8642'];

export default {
  async fetch(req, env) {
    const u = new URL(req.url), m = u.pathname.match(/^\/r\/(\d{4})$/), chat = u.pathname === '/chat';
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
