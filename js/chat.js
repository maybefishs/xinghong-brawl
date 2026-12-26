// chat.js — 全站聊天室＋首頁人數，走 relay-worker 的 /chat。大富翁裡面也用這一份（party-talk.js）
// 右上角一顆按鈕，預設收合；展開的面板在觸控按鈕底下，照樣能按。
// 輸入框在最上面、新訊息排在它下面，所以面板下半被觸控按鈕蓋到也不影響打字。文字一律 textContent。
window.Q = window.Q || {};
(function (Q) {
  const $ = (s) => document.querySelector(s);
  const dev = !location.hostname.endsWith('github.io');   // 本機測試用另一間，不灌正式聊天與數字
  let ws = null, sent = 0, wait = 5000, unread = 0, last = null, playedQ = false, myId = 0, where = '', said = '', invCb = null;
  const statCbs = new Set();
  const nick = () => Q.store.get('qsj.nick') || '';
  const send = (o) => { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; };
  const sayMe = () => { const k = nick() + '|' + where; if (k !== said && send({ t: 'me', n: nick(), p: where })) said = k; };   // 名單上的暱稱、在哪（有變才送）

  function connect() {
    if (!Q.NET || !Q.NET.relay) return;
    ws = new WebSocket(Q.NET.relay.replace(/\/$/, '') + '/chat' + (dev ? '?dev=1' : ''));
    ws.onopen = () => { wait = 5000; said = ''; sayMe(); status(); if (playedQ) sendPlayed(); };
    ws.onmessage = (e) => {
      let o; try { o = JSON.parse(e.data); } catch (err) { return; }
      if (o.t === 'you' && Number.isInteger(o.id)) myId = o.id;
      if (o.t === 'hist' && Array.isArray(o.m)) { $('#chatList').replaceChildren(); o.m.forEach((m) => add(m, false)); }
      if (o.t === 'msg') add(o, true);
      if (o.t === 'stat') { last = o; status(); for (const f of statCbs) f(o); }
      if (o.t === 'inv' && /^\d{4}$/.test(o.r) && invCb) invCb({ n: typeof o.n === 'string' ? o.n.slice(0, 8) : '', r: o.r });
    };
    ws.onclose = () => { ws = null; last = null; myId = 0; status(); for (const f of statCbs) f(null); setTimeout(connect, wait); wait = Math.min(wait * 2, 60000); };   // 斷線：5 秒起跳、最多 1 分鐘重連
  }
  // 累計玩過的人：每台裝置算一次。真的送出才記「已算過」，沒連上就等斷線重連時補送，關掉頁面也還沒記，下次開打或進小鎮再算
  const COUNTED = 'qsj.counted';
  function sendPlayed() { if (Q.store.get(COUNTED)) { playedQ = false; return; } if (send({ t: 'played' })) { Q.store.set(COUNTED, '1'); playedQ = false; } else playedQ = true; }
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
    $('#chatWho').textContent = Q.chat.others()?.map(x => `${Q.chat.title(x)}（${Q.chat.doing(x)}）`).join('、') || '目前只有你';
    const n = nick(), inp = $('#chatInput');
    $('#chatNick').textContent = n ? `${n}（改）` : '';
    $('#chatNick').hidden = !n;
    inp.maxLength = n ? 80 : 8;
    inp.placeholder = n ? '說點什麼…（80 字內）' : '先取個暱稱（8 字內）';
  }
  function open(v) {
    $('#chatPanel').hidden = !v; $('#chatBtn').setAttribute('aria-expanded', v);
    if (v) {
      unread = 0; badge();
      if (!Q.isTouch) $('#chatInput').focus({ preventScroll: true });
    } else $('#chatInput').blur();
  }

  $('#chatBtn').onclick = () => open($('#chatPanel').hidden);
  $('#chatOn').onclick = () => $('#chatOn').setAttribute('aria-expanded', !$('#chatWho').toggleAttribute('hidden'));
  $('#chatNick').onclick = () => { Q.store.del('qsj.nick'); sayMe(); status(); $('#chatInput').focus(); };
  function say(v) {   // 收下了回 true。第一次說的是暱稱；伺服器每秒限一則，太快就先留著字
    if (!nick()) { Q.store.set('qsj.nick', v.slice(0, 8)); sayMe(); status(); return true; }
    if (Date.now() - sent < 1000 || !send({ t: 'say', n: nick(), s: v })) return false;
    sent = Date.now(); return true;
  }
  $('#chatForm').onsubmit = (e) => { e.preventDefault(); const inp = $('#chatInput'), v = inp.value.trim(); if (v && say(v)) inp.value = ''; };
  // 手機打字：鍵盤疊在畫面上（viewport 的 interactive-widget=overlays-content），遊戲不再被擠壓重排而晃動；
  // 打字時聊天室改成鍵盤上方整條寬的面板，高度跟著鍵盤上緣（visualViewport）
  const fitKeyboard = () => document.documentElement.style.setProperty('--kbTop', (visualViewport?.height || innerHeight) + 'px');
  visualViewport?.addEventListener('resize', fitKeyboard);
  $('#chatInput').addEventListener('focus', () => {
    Q.resetTouch(); fitKeyboard();
    if (Q.isTouch) document.body.classList.add('chatTyping');
  });
  $('#chatInput').addEventListener('blur', () => document.body.classList.remove('chatTyping'));
  $('#chatInput').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); open(false); } });   // Esc 只收聊天，不會離開對戰

  Q.chat = {
    say,
    onStat(cb) { statCbs.add(cb); cb(last); return () => statCbs.delete(cb); },   // null = 連不上
    played: sendPlayed,   // 開打或進小鎮就叫；已算過的裝置不會重複算
    where(p) { where = p; sayMe(); },   // 自己在哪：''（選單）、'lobby'（線上房間）、'play'（對戰中）
    title: (x) => x.n || '訪客' + x.id % 1000,
    doing: (x) => ({ play: '對戰中', lobby: '在房間' })[x.p] || '逛首頁',
    others() { return last && Array.isArray(last.ppl) ? last.ppl.filter((x) => x.id !== myId) : null; },   // 在線名單（不含自己）；null = 沒連上或伺服器是舊版（沒有名單）
    invite(id, r) { return send({ t: 'inv', to: id, r }); },
    onInvite(cb) { invCb = cb; },
    openNick() { open(true); },   // 還沒取暱稱：打開聊天室讓他取
    connected() { return !!last; },   // 是否已連上在線名單
    syncNick() { sayMe(); status(); },   // 玩家資料改完暱稱立即同步
  };
  status(); connect();
})(window.Q);
