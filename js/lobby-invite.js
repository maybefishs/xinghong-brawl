// 選角大廳的「在線玩家」邀請名單。main.js 的 renderInvite 用到才下載。每次重畫都叫 Q.lobbyInvite(現在的房間, 填名字)
(function (Q) {
  const $ = (s) => document.querySelector(s), el = (tag, cls, ...kids) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
  let at = () => null, askName;   // at()：人在大廳就回那間房，不在就沒有
  const invSent = {};
  let invAllTimer = null, invAllLeft = [];
  function sendInvOne(id) {
    const room = at(); if (!room || !room.code) return false;
    const ok = Q.chat.invite(id, room.code);
    if (ok) {
      invSent[id] = Date.now() + 10000;
      setTimeout(renderInvite, 10100);
    }
    return ok;
  }
  function stopInvAll() { clearTimeout(invAllTimer); invAllTimer = null; invAllLeft = []; }
  function renderInvite() {
    const room = at(), box = $('#invite'), ppl = Q.chat.others();
    const humans = room ? room.players.filter((p) => !p.cpu).length : 0;
    const on = !!(room && room.host && room.code && room.phase === 'lobby' && humans < room.max);
    if (box.hidden === on) box.hidden = !on;
    if (!on) { stopInvAll(); return; }
    const now = Date.now();
    const countEl = $('#invCount'), allBtn = $('#btnInvAll');
    if (!ppl) {
      if (countEl) countEl.textContent = Q.chat.connected() ? '' : '（連線中…）';
      if (allBtn) allBtn.hidden = true;
      $('#invList').replaceChildren(el('span', 'sub', Q.chat.connected() ? '目前無法取得在線名單' : '正在連線讀取在線玩家…'));
      return;
    }
    const free = ppl.filter((x) => !x.p && !(invSent[x.id] > now));
    if (countEl) countEl.textContent = ppl.length ? `${ppl.length} 人` : '';
    if (allBtn) {
      allBtn.hidden = free.length === 0 && !invAllTimer;
      allBtn.disabled = !!invAllTimer;
      allBtn.textContent = invAllTimer ? `邀請中（剩 ${invAllLeft.length + 1}）…` : `全部邀請（${free.length}）`;
      allBtn.onclick = () => {
        if (invAllTimer || !free.length) return;
        const queue = free.map((x) => x.id);
        const tick = () => {
          const id = queue.shift();
          invAllLeft = queue;
          if (!id || !at()?.host) { stopInvAll(); renderInvite(); return; }
          sendInvOne(id);
          if (queue.length) {
            invAllTimer = setTimeout(tick, 2100); // 配合伺服器每 2 秒限流
          } else {
            invAllTimer = null;
          }
          renderInvite();
        };
        tick();
      };
    }
    $('#invList').replaceChildren(...(ppl.length ? ppl.map((x) => {
      const sent = invSent[x.id] > now;
      const nm = Q.chat.title(x);
      const b = el('button', '', x.p ? `${nm}（${Q.chat.doing(x)}）` : sent ? `${nm}（已邀請）` : `＋ 邀請 ${nm}`);
      b.type = 'button';
      b.disabled = !!x.p || sent;
      b.onclick = () => { if (sendInvOne(x.id)) renderInvite(); };
      return b;
    }) : [el('span', 'sub', '現在沒有其他人在線上')]),
    ...(Q.store.get('qsj.nick') ? [] : [Object.assign(el('button', '', '先取暱稱讓對方認得你'), { type: 'button', onclick: () => askName(renderInvite) })]));
  }
  document.head.append(el('style', '', `
.invHead { display: flex; align-items: center; justify-content: space-between; min-height: var(--s4); font-weight: 900; white-space: nowrap; }
.invHead small { font-size: .8rem; color: #5b5a6b; }
.invHead #btnInvAll { min-height: var(--s4); background: linear-gradient(var(--yellow), var(--yellow2)); }
.invList button:not(:disabled) { background: #e3f2fd; }`));
  Q.lobbyInvite = (room, ask) => { at = room; askName = ask; renderInvite(); };
})(window.Q);
