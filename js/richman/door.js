// 星鴻大富翁打到一半才來的人：房主這邊決定能坐哪裡（walkIn），來的人這邊挑位子（show）。main.js 用到才下載。
// 接手電腦＝坐那台電腦的位子；開新角色＝在動作清單寫一步 'join:角色'（party.js 的 admit）
(function (Q) {
  'use strict';
  const no = why => ({ t: 'full', why });
  // 回位子號碼，或回一則訊息：還要他挑、要他等一下（hold），或進不來的原因
  function walkIn(hi, room, RULES, seatNames, sat, back) {   // back：憑密語回來的人，直接坐回 { slot, c }。只有 main.js 能給，不看對方送來的內容
    const sit = (slot, id, how) => {   // 名字要比 'join' 那一步先到，大家演到他進場時才叫得出名字
      room.players = room.players.filter(p => p.slot !== slot);
      room.players.push({ slot, c: Q.CHARS.findIndex(C => C.id === id), nick: typeof hi.n === 'string' ? hi.n.trim().slice(0, 12) : '', inp: 0 });
      room.keys[slot] = Math.random().toString(36).slice(2);
      const n = seatNames()[slot], m = { t: 'seat', i: slot, n, how };
      room.startMsg.seats[slot] = n; Q.net.broadcast(m); sat(m); return slot;
    };
    if (back) return sit(back.slot, back.c, 'bot');
    if (!hi) return { t: 'seats', hold: 'load' };   // 他的第一句還沒到
    if (hi.v !== RULES) return no('遊戲剛更新，你跟房主的版本不一樣。重新整理網頁再試一次');
    const [how, x] = String(hi.want || '').split(':');
    if (room.shut) return no('房主把中途加入關起來了，請他打開，或等這局打完');
    const door = Q.rich.over ? { hold: 'over' } : Q.rich.door?.() || { hold: 'load' };
    if (door.hold) return { t: 'seats', hold: door.hold };
    const human = i => room.players.some(p => p.slot === i && !p.cpu);   // 斷線、暫離、按離開的人都還在名單上：位子留給他
    const { n, fresh, cash } = door, bots = door.seats.filter(x => !human(x.i));
    if (!bots.length && !fresh.length) return no(n < 8 ? '這局現在不收新角色，也沒有電腦可以接手。等他們打完再來' : '這局已經坐滿 8 個人了，等他們打完再來');
    const bot = how === 'bot' && bots.find(b => String(b.i) === x), slot = bot ? bot.i : how === 'new' && fresh.includes(x) ? n : -1;
    if (slot < 0) return { t: 'seats', bots, fresh, cash };
    sit(slot, bot ? bot.c : x, bot ? 'bot' : 'new');
    if (!bot) { Q.rich.put('join:' + x); Q.rich.poke(); }
    return slot;
  }

  // ===== 挑位子的畫面。位子的現況由房主每秒看一次，有變才送來 =====
  const HOLDS = { gone: '房主暫時不在，等他回來就能挑', over: '這局剛打完，等房主開下一局', duel: '他們正在對決或投票，等一下就能進去', load: '房主的畫面還在載入，等一下就好' };
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
  let box = null;
  function build() {
    const css = el('style', '', CSS); box = el('div', 'panel multi'); box.id = 'door';
    box.innerHTML = '<h2>他們正在玩，坐哪一個？</h2><p class="msg" id="doorMsg" role="status"></p><div class="ways">' +
      '<div hidden><h3>接手電腦<small>錢和房子都歸你，馬上能玩</small></h3><div id="doorBots" class="seatCards"></div></div>' +
      '<div hidden><h3>新加入<small>從起點出發，下一輪開始玩</small></h3><div id="doorNew" class="seatCards"></div></div></div><div class="row"><button type="button">返回</button></div>';
    box.querySelector('.row button').onclick = () => document.querySelector('#online [data-back]').click();
    document.querySelector('#online').append(css, box);
  }
  function show(m, room, RULES, art) {   // m 沒給就收起來
    if (!m && !box) return;
    if (!box) build();
    box.hidden = !m; document.querySelector('#online .multi').hidden = !!m; if (!m) return;
    const $ = q => box.querySelector(q), text = $('#doorMsg');
    if (m.hold) { if (m.hold === 'gone') room.want = ''; for (const b of box.querySelectorAll('.seatCard')) b.disabled = true; text.textContent = HOLDS[m.hold] || ''; return; }
    if (!Array.isArray(m.bots) || !Array.isArray(m.fresh)) return;
    text.textContent = room.want ? '慢了一步，剛才那個位子有人坐了，再挑一個' : '點一個就進去'; room.want = '';   // 挑了還收到清單，就是沒坐到
    const card = (id, want, how, ...sub) => {
      const i = Q.CHARS.findIndex(C => C.id === id); if (i < 0) return [];
      const pic = new Image(64, 64); pic.src = art(id, 'head'); pic.alt = '';
      const b = el('button', 'seatCard', pic, el('b', '', Q.nameOf(i)), ...sub.map(t => el('small', '', t))); b.type = 'button'; b.setAttribute('aria-label', how + Q.nameOf(i) + '，' + sub.join('，'));
      b.onclick = () => {
        room.want = want; room.came = how; for (const x of box.querySelectorAll('.seatCard')) x.disabled = true;
        text.textContent = '進場中…'; Q.net.send({ t: 'hi', want, n: Q.prof.badge().n, v: RULES });
      };
      return [b];
    }, cash = n => '$' + (+n || 0).toLocaleString('en-US');
    $('#doorBots').replaceChildren(...m.bots.flatMap(x => card(x.c, 'bot:' + x.i, '接手', ...(x.out ? ['已經出局', '當鬼整人'] : [(['紅隊', '藍隊'][x.team] || '第 ' + +x.r + ' 名'), cash(x.t)]))));
    $('#doorNew').replaceChildren(...m.fresh.filter(id => Q.kaiOpen() || !Q.CHARS.find(C => C.id === id)?.hidden).flatMap(id => card(id, 'new:' + id, '新加入', '帶兩張卡', cash(m.cash))));
    for (const q of ['#doorBots', '#doorNew']) $(q).parentElement.hidden = !$(q).children.length;
  }
  const CSS = `
#door .msg { margin: 0; color: var(--ink); font-weight: 700; }
#door h3 { font-size: 1.25rem; }
#door h3 small { margin-left: var(--s1); font-size: 1rem; font-weight: 500; }
.seatCards { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: var(--s1); }
.seatCard { display: grid; justify-items: center; min-width: 0; min-height: 0; padding: var(--s1) 4px; }
.seatCard img { width: 64px; height: 64px; object-fit: contain; }
.seatCard small { font-size: .8rem; font-weight: 700; line-height: 16px; }
@media (max-height: 480px) { #door h2 { font-size: 1.25rem; } #door h3 { margin: var(--s1) 0; } #door h3 small { display: block; margin: 0; } .seatCards { grid-template-columns: repeat(auto-fill, minmax(80px, 1fr)); } .seatCard { padding: 4px; font-size: 1rem; } .seatCard img { width: 48px; height: 48px; } }`;
  Q.RichDoor = { walkIn, show };
})(window.Q);
