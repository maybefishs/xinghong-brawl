// chat.js — 全站聊天室＋首頁人數（大富翁 party-talk.js 共用）。輸入框在底部，文字一律 textContent。
window.Q = window.Q || {};
(function (Q) {
  const $ = s => document.querySelector(s);
  const dev = !location.hostname.endsWith('github.io');
  let ws = null, sent = 0, wait = 5000, unread = 0, last = null, playedQ = false, myId = 0, where = '', said = '', invCb = null;
  const statCbs = new Set(), msgCbs = new Set();
  const nick = () => Q.store.get('qsj.nick') || '';
  const send = o => ws && ws.readyState === 1 ? (ws.send(JSON.stringify(o)), true) : false;
  const sayMe = () => { const k = nick() + '|' + where; if (k !== said && send({ t: 'me', n: nick(), p: where })) said = k; };
  function connect() {
    if (!Q.NET?.relay) return;
    ws = new WebSocket(Q.NET.relay.replace(/\/$/, '') + '/chat' + (dev ? '?dev=1' : ''));
    ws.onopen = () => { wait = 5000; said = ''; sayMe(); status(); if (playedQ) sendPlayed(); };
    ws.onmessage = e => {
      let o; try { o = JSON.parse(e.data); } catch { return; }
      if (o.t === 'you' && Number.isInteger(o.id)) myId = o.id;
      if (o.t === 'hist' && Array.isArray(o.m)) { $('#chatList').replaceChildren(); o.m.forEach(m => add(m, false)); }
      if (o.t === 'msg') { add(o, true); if (typeof o.n === 'string' && typeof o.s === 'string') for (const f of msgCbs) f(o); }
      if (o.t === 'stat') { last = o; status(); for (const f of statCbs) f(o); }
      if (o.t === 'inv' && /^\d{4}$/.test(o.r) && invCb) invCb({ n: typeof o.n === 'string' ? o.n.slice(0, 8) : '', r: o.r });
    };
    ws.onclose = () => { ws = null; last = null; myId = 0; status(); for (const f of statCbs) f(null); setTimeout(connect, wait); wait = Math.min(wait * 2, 60000); };
  }
  const COUNTED = 'qsj.counted';
  function sendPlayed() { if (Q.store.get(COUNTED)) { playedQ = false; return; } if (send({ t: 'played' })) { Q.store.set(COUNTED, '1'); playedQ = false; } else playedQ = true; }
  function fmtAt(at) {
    const d = new Date(Number.isFinite(at) ? at : Date.now()), now = new Date();
    const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    return d.toDateString() === now.toDateString() ? hm : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hm;
  }
  const scrollEnd = () => { const l = $('#chatList'); if (l) l.scrollTop = l.scrollHeight; };
  function add(m, fresh) {
    if (typeof m.n !== 'string' || typeof m.s !== 'string') return;
    const at = Number.isFinite(m.at) ? m.at : Date.now();
    const li = document.createElement('li'), b = document.createElement('b'), tm = document.createElement('time');
    b.textContent = m.n + '：'; tm.className = 'chatAt'; tm.dateTime = new Date(at).toISOString(); tm.textContent = fmtAt(at);
    li.append(b, m.s, tm);
    const l = $('#chatList'); l.append(li);
    while (l.children.length > 50) l.firstChild.remove();
    if (!$('#chatPanel').hidden) scrollEnd();
    if (fresh && $('#chatPanel').hidden) { unread++; badge(); }
  }
  function badge() { const b = $('#chatBadge'); b.hidden = !unread; b.textContent = unread > 9 ? '9+' : unread; }
  function status() {
    $('#chatOn').textContent = last ? `線上 ${last.on} 人` : '連線中…';
    $('#chatBtn').classList.toggle('off', !last);
    $('#chatWho').textContent = Q.chat.others()?.map(x => `${Q.chat.title(x)}（${Q.chat.doing(x)}）`).join('、') || '目前只有你';
    const n = nick(), inp = $('#chatInput');
    inp.maxLength = 80; inp.disabled = $('#chatForm button').disabled = !n;
    inp.placeholder = n ? '說點什麼…（80 字內）' : '請先到首頁設定暱稱';
  }
  function open(v) {
    $('#chatPanel').hidden = !v; $('#chatBtn').setAttribute('aria-expanded', v);
    if (v) { unread = 0; badge(); scrollEnd(); if (!Q.isTouch) $('#chatInput').focus({ preventScroll: true }); }
    else { document.body.classList.remove('chatTyping', 'chatTight'); $('#chatInput').blur(); }
  }
  $('#chatBtn').onclick = () => open($('#chatPanel').hidden);
  $('#chatOn').onclick = () => $('#chatOn').setAttribute('aria-expanded', !$('#chatWho').toggleAttribute('hidden'));
  function say(v) {
    if (!nick() || Date.now() - sent < 1000 || !send({ t: 'say', n: nick(), s: v })) return false;
    sent = Date.now(); return true;
  }
  $('#chatForm button').addEventListener('pointerdown', e => e.preventDefault());
  $('#chatForm').onsubmit = e => { e.preventDefault(); const inp = $('#chatInput'), v = inp.value.trim(); if (v && say(v)) inp.value = ''; scrollEnd(); };
  const vv = visualViewport, vk = navigator.virtualKeyboard, body = document.body;
  const fitKeyboard = () => {
    const typing = body.classList.contains('chatTyping'), ih = innerHeight;
    let h = vv?.height || ih, off = vv?.offsetTop || 0;
    const vkH = vk?.boundingRect?.height || 0;
    if (vkH > 0 && h >= ih - 2) h = ih - vkH;
    if (typing && Q.isTouch && h >= ih - 40) h = Math.round(ih * (ih < 500 ? .36 : .48));
    const r = document.documentElement.style;
    r.setProperty('--kbOff', off + 'px'); r.setProperty('--kbH', h + 'px'); r.setProperty('--kbTop', (off + h) + 'px');
    body.classList.toggle('chatTight', typing && h < 210);
    if (typing) scrollEnd();
  };
  const bumpKb = () => { fitKeyboard(); requestAnimationFrame(() => { fitKeyboard(); scrollEnd(); }); setTimeout(() => { fitKeyboard(); scrollEnd(); }, 160); setTimeout(() => { fitKeyboard(); scrollEnd(); }, 320); };
  vv?.addEventListener('resize', fitKeyboard); vv?.addEventListener('scroll', fitKeyboard);
  vk?.addEventListener('geometrychange', fitKeyboard); addEventListener('resize', fitKeyboard);
  addEventListener('pagehide', () => { vv?.removeEventListener('resize', fitKeyboard); vv?.removeEventListener('scroll', fitKeyboard); vk?.removeEventListener('geometrychange', fitKeyboard); removeEventListener('resize', fitKeyboard); });
  $('#chatInput').addEventListener('focus', () => {
    Q.resetTouch();
    if (Q.isTouch || (vv && vv.height < innerHeight * .85)) body.classList.add('chatTyping');
    bumpKb();
  });
  $('#chatInput').addEventListener('blur', () => body.classList.remove('chatTyping', 'chatTight'));
  $('#chatInput').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); open(false); } });
  Q.chat = {
    say, onMsg(cb) { msgCbs.add(cb); return () => msgCbs.delete(cb); }, seen() { unread = 0; badge(); }, onStat(cb) { statCbs.add(cb); cb(last); return () => statCbs.delete(cb); }, played: sendPlayed,
    where(p) { where = p; sayMe(); }, title: x => x.n || '訪客' + x.id % 1000,
    doing: x => ({ play: '對戰中', lobby: '在房間' })[x.p] || '逛首頁',
    others() { return last && Array.isArray(last.ppl) ? last.ppl.filter(x => x.id !== myId) : null; },
    invite(id, r) { return send({ t: 'inv', to: id, r }); }, onInvite(cb) { invCb = cb; },
    connected: () => !!last, syncNick() { sayMe(); status(); },
  };
  status(); connect();
})(window.Q);
