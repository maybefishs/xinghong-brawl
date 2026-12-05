// chat.js — 全站聊天室＋首頁人數（線上連線數、累計玩過人數），走 relay-worker 的 /chat。
// 右上角一顆按鈕（跟左上角離開鍵對稱），預設收合；展開的面板在觸控按鈕底下（觸控按鈕 z-index 較高，照樣能按）。
// 輸入框在最上面、新訊息排在它下面，所以面板下半被觸控按鈕蓋到也不影響打字。文字一律 textContent。
window.Q = window.Q || {};
(function (Q) {
  const $ = (s) => document.querySelector(s);
  const dev = !location.hostname.endsWith('github.io');   // 本機測試用另一間，不灌正式聊天與數字
  let ws = null, sent = 0, wait = 5000, unread = 0, statCb = null, last = null, playedQ = false;
  const nick = () => Q.store.get('qsj.nick') || '';
  const send = (o) => { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; };

  function connect() {
    if (!Q.NET || !Q.NET.relay) return;
    ws = new WebSocket(Q.NET.relay.replace(/\/$/, '') + '/chat' + (dev ? '?dev=1' : ''));
    ws.onopen = () => { wait = 5000; status(); if (playedQ && send({ t: 'played' })) playedQ = false; };
    ws.onmessage = (e) => {
      let o; try { o = JSON.parse(e.data); } catch (err) { return; }
      if (o.t === 'hist' && Array.isArray(o.m)) { $('#chatList').replaceChildren(); o.m.forEach((m) => add(m, false)); }
      if (o.t === 'msg') add(o, true);
      if (o.t === 'stat') { last = o; status(); if (statCb) statCb(o); }
    };
    ws.onclose = () => { ws = null; last = null; status(); if (statCb) statCb(null); setTimeout(connect, wait); wait = Math.min(wait * 2, 60000); };   // 斷線：5 秒起跳、最多 1 分鐘重連
  }
  function add(m, fresh) {
    if (typeof m.n !== 'string' || typeof m.s !== 'string') return;
    const li = document.createElement('li'), b = document.createElement('b');
    b.textContent = m.n + '：'; li.append(b, m.s);
    $('#chatList').prepend(li);   // 新的在最上面（緊貼輸入框）
    while ($('#chatList').children.length > 50) $('#chatList').lastChild.remove();
    if (fresh && $('#chatPanel').hidden) { unread++; badge(); }
  }
  function badge() { const b = $('#chatBadge'); b.hidden = !unread; b.textContent = unread > 9 ? '9+' : unread; }
  function status() {
    $('#chatOn').textContent = last ? `線上 ${last.on} 人` : '連線中…';
    $('#chatBtn').classList.toggle('off', !last);
    const n = nick(), inp = $('#chatInput');
    $('#chatNick').textContent = n ? `${n}（改）` : '';
    $('#chatNick').hidden = !n;
    inp.maxLength = n ? 80 : 8;
    inp.placeholder = n ? '說點什麼…（80 字內）' : '先取個暱稱（8 字內）';
  }
  function open(v) {
    $('#chatPanel').hidden = !v; $('#chatBtn').setAttribute('aria-expanded', v);
    if (v) { unread = 0; badge(); $('#chatInput').focus({ preventScroll: true }); } else $('#chatInput').blur();
  }

  $('#chatBtn').onclick = () => open($('#chatPanel').hidden);
  $('#chatNick').onclick = () => { Q.store.del('qsj.nick'); status(); $('#chatInput').focus(); };
  $('#chatForm').onsubmit = (e) => {
    e.preventDefault();
    const inp = $('#chatInput'), v = inp.value.trim();
    if (!v) return;
    if (!nick()) { Q.store.set('qsj.nick', v.slice(0, 8)); inp.value = ''; return status(); }
    if (Date.now() - sent < 1000) return;   // 伺服器每人每秒限一則：太快就先留著字，不要被吃掉
    if (send({ t: 'say', n: nick(), s: v })) { inp.value = ''; sent = Date.now(); }
  };
  $('#chatInput').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); open(false); } });   // Esc 只收聊天，不會離開對戰

  Q.chat = {
    onStat(cb) { statCb = cb; cb(last); },                                  // 首頁人數；null = 連不上
    played() { if (!send({ t: 'played' })) playedQ = true; },               // 每台裝置第一次開打（呼叫端負責只叫一次）
  };
  status(); connect();
})(window.Q);
