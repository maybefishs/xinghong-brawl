// 星鴻大亂鬥線上對戰中繼（Cloudflare Workers 免費方案，不用綁卡；超過每日免費額度只會暫停，不會扣錢）
// 每個房號一個 Durable Object（Room），房主與玩家都用 WebSocket 連進來，訊息由這裡轉送：
//   房主連 /r/<房號>?as=host&k=<房主密語>：房號被別人用了 → 關閉代碼 4001；同一密語重連 → 取代舊連線
//   玩家連 /r/<房號>?as=join：沒有房主 → 4004；成功 → 通知房主 o<編號>
//   玩家送 X → 房主收到 d<編號>|X；玩家離開 → 房主收到 c<編號>
//   房主送 <編號>|X 給單一玩家、*|X 給全部玩家、k<編號> 踢人
// 兩邊連上都會先收到 ok。房主離線不踢玩家：玩家端 5 秒收不到心跳自己會斷，房主在那之前重連就能繼續。
const ALLOW = ['https://maybefishs.github.io', 'http://localhost:8642'];

export default {
  async fetch(req, env) {
    const m = new URL(req.url).pathname.match(/^\/r\/(\d{4})$/);
    if (!m || req.headers.get('Upgrade') !== 'websocket') return new Response('xinghong relay', { status: m ? 426 : 404 });
    // ponytail: Origin 只擋得住瀏覽器；被濫用最多吃光當日免費額度（遊戲會自動改回直連），不會產生費用
    if (!ALLOW.includes(req.headers.get('Origin') || '')) return new Response('forbidden', { status: 403 });
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(req);
  },
};

export class Room {
  constructor(state) { this.ctx = state; }
  host() { return this.ctx.getWebSockets('host').find((w) => !(w.deserializeAttachment() || {}).dead); }   // 被取代、正在關閉的舊連線不算
  async fetch(req) {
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
  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string') return;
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
    const a = ws.deserializeAttachment() || {};
    if (a.id) { const h = this.host(); if (h) try { h.send('c' + a.id); } catch (e) { /* 房主也在斷線 */ } }
    try { ws.close(); } catch (e) { /* 已關閉 */ }
  }
}
