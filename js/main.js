// main.js — 畫面流程、主迴圈、線上房間
(function (Q) {
  const $ = (s) => document.querySelector(s);
  // 3D 引擎（CDN）或 WebGL 不能用時，給明確訊息，不要整頁空白
  try { Q.init3D($('#game')); } catch (e) {
    $('#boot').dataset.err = 1;   // 錯誤訊息不要被載入進度蓋掉
    $('#boot').textContent = '無法載入 3D 畫面：請確認網路連線後重新整理，或改用支援 WebGL 的瀏覽器（Chrome、Safari、Edge）。';
    return;
  }
  let screen = 'title', mode = null; // mode: local | host | client
  let st = null, acc = 0, last = performance.now(), resultTimer = null, tick = 0;
  let picks = [0, 1];               // 本機 P1/P2（對戰電腦時 = 第一台電腦）的角色
  const cfg = { vsCpu: false, n: 0, lv: 2, map: Q.MAP0 };   // 本機：是否對戰電腦、電腦台數、難度、地圖（線上房主也用這些）
  Q.setMap(cfg.map);
  let cpus = {};                    // 本局的電腦：slot → AI 記憶
  let room = null;                  // 線上房間
  let snaps = [], pendingEv = [], lastBits = -1, lastSend = 0;

  function show(id) {
    if (id === 'battle' || screen === 'battle') Q.clearFx();   // 上一局的特效、跳字不帶到下一個畫面
    screen = id;
    document.querySelectorAll('.screen').forEach((e) => { e.hidden = e.id !== id; });
    $('#touch').hidden = !(id === 'battle' && Q.isTouch);
    $('#boot').hidden = true;
    Q.resetTouch();   // 換畫面時手指可能還按著：清掉，下一局不會一開場就自己走
    Q.music.play(id === 'battle' ? 'battle' : 'menu');
    if (id === 'battle') Q.sfx('start');
    else {   // 鍵盤使用者：焦點直接落在這個畫面的主要按鈕
      const b = [...document.querySelectorAll(`#${id} button.big`)].find((x) => x.offsetParent);
      if (b) b.focus({ preventScroll: true });
    }
  }
  const msg = (t) => { $('#onlineMsg').textContent = t || ''; };

  // 角色卡片
  function card(i, sel, onPick) {
    const b = document.createElement('button');
    b.className = 'card' + (sel ? ' sel' : '');
    const C = Q.CHARS[i] || { title: '開戰時抽', spName: '？？？', spDesc: '從場上還沒有的角色裡隨機抽一位' }, n = document.createElement('b'), t = document.createElement('small'), s = document.createElement('small');
    n.textContent = Q.nameOf(i); t.textContent = C.title; s.textContent = C.spName; s.className = 'spn';
    b.title = `${C.title}｜必殺：${C.spName}
${C.spDesc}`;
    b.append(Q.headEl(i, 64), n, t, s);
    if (onPick) b.onclick = () => onPick(i);
    return b;
  }
  function grid(el, sel, onPick) {
    el.replaceChildren(...[...Q.CHARS.keys(), Q.RND].map((i) => card(i, i === sel, onPick)));
  }
  // 選中角色的招式介紹（名字可被玩家改，一律用 textContent）
  function kitInfo(el, i) {
    if (i < 0) return el.replaceChildren();
    if (i === Q.RND) return el.replaceChildren(Object.assign(document.createElement('b'), { textContent: '隨機' }), '｜開戰時從場上還沒有的角色裡抽一位，每局重抽。');
    const C = Q.CHARS[i], n = (t) => Object.assign(document.createElement('i'), { textContent: t });
    el.replaceChildren(Object.assign(document.createElement('b'), { textContent: Q.nameOf(i) }),
      '｜攻擊 ', n(C.atk.n), '・技一 ', n(C.s1.n), '・技二 ', n(C.s2.n), '・必殺 ', n(C.spName),
      document.createElement('br'), `${C.role}。技一：${C.s1.d}。技二：${C.s2.d}。必殺：${C.spDesc}。弱點：${C.weak}。`);
  }


  // 選項按鈕組（電腦台數、難度）
  function chips(el, opts, cur, onPick) {
    el.replaceChildren(...opts.map(([v, t]) => {
      const b = document.createElement('button'); b.className = 'chip' + (v === cur ? ' on' : ''); b.textContent = t;
      b.onclick = () => onPick(v); return b;
    }));
  }
  const lvOpts = Object.entries(Q.AI_LEVELS).map(([v, t]) => [+v, t]);
  // 地圖縮圖按鈕；onPick = null 時只顯示（線上客戶端看房主選的）
  function mapPick(el, cur, onPick) {
    el.replaceChildren(...Q.MAPS.map((m, i) => {
      const b = document.createElement('button'); b.className = 'mapBtn' + (i === cur ? ' on' : '');
      b.disabled = !onPick; b.setAttribute('aria-pressed', i === cur);
      const img = new Image(112, 64); img.src = m.thumb; img.alt = '';
      const n = document.createElement('span'); n.textContent = m.name;
      b.append(img, n); if (onPick) b.onclick = () => onPick(i);
      return b;
    }));
  }
  const pickMap = (i) => { cfg.map = i; Q.store.set('qsj.map', i); Q.setMap(i); };   // 背景馬上換，選單後面就看得到

  // ===== 本機：雙人／對戰電腦（最多 4 人）=====
  function renderSelect() {
    const nMin = cfg.vsCpu ? 1 : 0, nMax = cfg.vsCpu ? 3 : 2;
    cfg.n = Math.max(nMin, Math.min(nMax, cfg.n));
    grid($('#pick1'), picks[0], (i) => { picks[0] = i; renderSelect(); });
    grid($('#pick2'), picks[1], (i) => { picks[1] = i; renderSelect(); });
    kitInfo($('#kit1'), picks[0]); kitInfo($('#kit2'), picks[1]);
    $('#p2Head').textContent = cfg.vsCpu ? '電腦對手的角色（第 2 台起隨機）' : 'P2　方向鍵 移動　J 跳　K 攻擊　O 技一　P 技二　L 必殺　; 防禦';
    $('#p2Head').style.setProperty('--pc', cfg.vsCpu ? '#757575' : '#1e88e5');
    $('#optNLabel').textContent = cfg.vsCpu ? '電腦台數' : '加入電腦';
    const nOpts = []; for (let n = nMin; n <= nMax; n++) nOpts.push([n, n ? n + ' 台' : '不要']);
    chips($('#optN'), nOpts, cfg.n, (v) => { cfg.n = v; renderSelect(); });
    chips($('#optLv'), lvOpts, cfg.lv, (v) => { cfg.lv = v; renderSelect(); });
    mapPick($('#optMap'), cfg.map, (i) => { pickMap(i); renderSelect(); });
  }
  const freeChar = (list) => {             // 隨機挑一個場上還沒有的角色
    const left = Q.CHARS.map((_, i) => i).filter((i) => !list.some((p) => p.c === i));
    return (left.length ? left : Q.CHARS.map((_, i) => i))[Math.floor(Math.random() * (left.length || Q.CHARS.length))];
  };
  // 把選「？」的人換成真的角色：先讓指定角色的人佔位，再從剩下的抽（不重複）
  const roll = (list) => {
    for (const p of list) if (p.c === Q.RND) p.c = -1;
    for (const p of list) if (p.c === -1) p.c = freeChar(list);
    return list;
  };
  // 對戰動作圖已到齊就直接開打；還在下載就讓按鈕顯示「角色載入中…」，下載完自動開打
  const afterArt = (btn, go) => {
    if (Q.battleReady) return go();
    const b = $(btn), label = b.textContent, at = screen;
    b.disabled = true; b.textContent = '角色載入中…';
    Q.battleArt.then(() => { b.disabled = false; b.textContent = label; if (screen === at) go(); });   // 等待中按了返回就不開打
  };
  function startLocal() {
    mode = 'local';
    const list = (cfg.vsCpu ? [picks[0]] : picks).map((c, slot) => ({ slot, c }));
    for (let i = 0; i < cfg.n; i++) list.push({ slot: list.length, c: cfg.vsCpu && i === 0 ? picks[1] : Q.RND, cpu: true });
    roll(list);
    cpus = Object.fromEntries(list.filter((p) => p.cpu).map((p) => [p.slot, Q.aiNew(cfg.lv)]));
    begin(Q.newGame(list));
  }
  function begin(state) {
    st = state; acc = 0; tick = 0; clearTimeout(resultTimer); resultTimer = null;
    hudKey = ''; $('#hud').replaceChildren(); $('#gameText').hidden = true;   // 客戶端等第一張快照時不顯示上一局的 HUD
    show('battle');
    if (Q.isTouch) try { document.documentElement.requestFullscreen().then(() => window.screen.orientation.lock('landscape')).catch(() => {}); } catch (e) { /* 不支援 */ }
  }

  // ===== 線上：房主 =====
  function hostRoom(max) {
    leaveRoom();
    room = { host: true, max, you: 0, phase: 'lobby', players: [{ slot: 0, c: 0, inp: 0 }] };
    msg('建立房間中…');
    Q.net.host({
      ready(code) { room.code = code; msg(''); show('lobby'); renderLobby(); },
      join() {
        if (!room || room.phase !== 'lobby') return -1;
        if (room.players.length >= room.max) {    // 滿了但有電腦：真人優先，讓出一台電腦的位子
          const bot = [...room.players].reverse().find((p) => p.cpu);
          if (!bot) return -1;
          room.players = room.players.filter((p) => p !== bot);
        }
        const slot = [1, 2, 3].find((s) => !room.players.some((p) => p.slot === s));
        room.players.push({ slot, c: slot % 7, inp: 0 });
        setTimeout(pushLobby, 50); renderLobby();
        return slot;
      },
      data(slot, m) {
        const p = room && room.players.find((x) => x.slot === slot);
        if (!p) return;
        if (m.t === 'in') { p.inp = m.b | 0; p.inpT = performance.now(); }
        if (m.t === 'pick' && room.phase === 'lobby' && Number.isInteger(m.c) && m.c >= 0 && m.c <= Q.RND && m.c !== p.c) { p.c = m.c; pushLobby(); renderLobby(); }
      },
      leave(slot) {
        if (!room) return;
        room.players = room.players.filter((p) => p.slot !== slot);
        if (st && mode === 'host' && !st.over) Q.removeSlot(st, slot);
        pushLobby(); renderLobby();
      },
      error(t) { leaveRoom(); show('online'); msg(t); },
    });
  }
  const NAMES = () => Q.CHARS.map((_, i) => Q.nameOf(i));   // 舊版客戶端（快取）要有 names 才肯進大廳，照送
  const lobbyMsg = () => ({ t: 'lobby', max: room.max, code: room.code, names: NAMES(), map: cfg.map, players: room.players.map((p) => ({ slot: p.slot, c: p.c, cpu: !!p.cpu })) });
  function pushLobby() { if (room && room.host && room.phase === 'lobby') Q.net.broadcast(lobbyMsg()); }
  function hostStart() {
    if (room.players.length < 2) return hostToLobby();   // 只剩自己一個人：回大廳（否則永遠分不出勝負）
    room.phase = 'battle'; mode = 'host'; pendingEv = [];
    Q.net.broadcast({ t: 'start', names: NAMES(), map: cfg.map });
    cpus = Object.fromEntries(room.players.filter((p) => p.cpu).map((p) => [p.slot, Q.aiNew(cfg.lv)]));
    begin(Q.newGame(roll(room.players.map((p) => ({ slot: p.slot, c: p.c, cpu: p.cpu })))));   // 複本才抽：回大廳還是「？」，下一局重抽
  }
  function addCpu() {
    if (!room || !room.host || room.phase !== 'lobby' || room.players.length >= room.max) return;
    const slot = [1, 2, 3].find((s) => !room.players.some((p) => p.slot === s));
    room.players.push({ slot, c: freeChar(room.players), inp: 0, cpu: true });
    pushLobby(); renderLobby();
  }
  function delCpu() {
    const bot = room && [...room.players].reverse().find((p) => p.cpu);
    if (!bot) return;
    room.players = room.players.filter((p) => p !== bot);
    pushLobby(); renderLobby();
  }
  function hostToLobby() { room.phase = 'lobby'; mode = null; st = null; pushLobby(); show('lobby'); renderLobby(); }

  // ===== 線上：加入 =====
  function joinRoom(code) {
    if (!/^\d{4}$/.test(code)) return msg('請輸入 4 位數房號');
    leaveRoom();
    room = { host: false, code, you: -1, phase: 'lobby', players: [] };
    msg('連線中…');
    Q.net.join(code, {
      data(m) {
        if (!room) return;
        if (m.t === 'you') room.you = m.slot;
        if (m.t === 'full') { leaveRoom(); show('online'); msg('房間已滿或已經開打'); }
        if (m.t === 'lobby' && Array.isArray(m.players) && Array.isArray(m.names)) {
          Object.assign(room, { phase: 'lobby', players: m.players, max: m.max });
          mode = null; st = null; msg('');
          if (Q.okMap(m.map)) { room.map = m.map; Q.setMap(m.map); }   // 地圖以房主為準
          show('lobby'); renderLobby();
        }
        if (m.t === 'start') { if (Q.okMap(m.map)) Q.setMap(m.map); room.phase = 'battle'; mode = 'client'; snaps = []; begin(null); }
        if (m.t === 's' && mode === 'client' && m.st && Array.isArray(m.ev)) {
          snaps.push({ t: performance.now(), st: m.st }); if (snaps.length > 2) snaps.shift();
          for (const e of m.ev) Q.fx(e);
        }
      },
      close() { if (room) { leaveRoom(); show('online'); msg('與房主的連線中斷了'); } },
      error(t) { leaveRoom(); show('online'); msg(t); },
      status(t) { if (room && room.you < 0) msg(t); },
    });
  }
  function leaveRoom() {
    Q.net.close(); room = null; mode = null; st = null; snaps = [];
    clearTimeout(resultTimer); resultTimer = null; Q.setMap(cfg.map);   // 離開別人的房間：換回自己的地圖
  }

  function renderLobby() {
    if (!room || screen !== 'lobby') return;
    $('#roomCode').textContent = room.code || '----';
    $('#roomMode').textContent = room.max === 2 ? '線上 1v1' : '線上大亂鬥（最多 4 人）';
    const url = location.href.split('#')[0] + '#' + room.code;   // 內嵌框架裡 location.origin 會是 "null"
    const qr = $('#qr');
    if (room.host && location.protocol.startsWith('http') && window.qrcode && qr.dataset.code !== room.code) {
      const q = qrcode(0, 'M'); q.addData(url); q.make(); qr.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0 }); qr.dataset.code = room.code;
    }
    qr.hidden = !room.host || !location.protocol.startsWith('http');
    $('#roomLink').textContent = room.host && location.protocol.startsWith('http') ? url : '';
    $('#players').replaceChildren(...room.players.map((p) => {
      const d = document.createElement('div'); d.className = 'pl'; d.style.setProperty('--pc', Q.PCOLORS[p.slot]);
      const n = document.createElement('span'); n.textContent = `${Q.label(p)} ${Q.nameOf(p.c)}${p.slot === room.you ? '（你）' : ''}`;
      d.append(Q.headEl(p.c, 64), n);
      if (room.host && p.cpu) {             // 房主點電腦可以換角色
        d.classList.add('cpu'); d.title = '點一下換角色';
        d.onclick = () => { p.c = (p.c + 1) % (Q.RND + 1); pushLobby(); renderLobby(); };   // 輪到最後是「？」
        d.tabIndex = 0; d.setAttribute('role', 'button'); d.setAttribute('aria-label', `${n.textContent}：換角色`);
        d.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); d.onclick(); } };
      }
      return d;
    }));
    const me = room.players.find((p) => p.slot === room.you);
    kitInfo($('#kitL'), me ? me.c : -1);
    grid($('#lobbyPick'), me ? me.c : -1, (i) => {
      if (!room) return;
      if (room.host) { room.players[0].c = i; pushLobby(); } else { Q.net.send({ t: 'pick', c: i }); if (me) me.c = i; }
      renderLobby();
    });
    $('#btnStart').hidden = !room.host;
    $('#btnStart').disabled = room.players.length < 2;
    $('#cpuCtl').hidden = !room.host;
    $('#btnAddCpu').disabled = room.players.length >= room.max;
    $('#btnDelCpu').disabled = !room.players.some((p) => p.cpu);
    if (room.host) chips($('#optLvL'), lvOpts, cfg.lv, (v) => { cfg.lv = v; renderLobby(); });
    mapPick($('#optMapL'), room.host ? cfg.map : room.map ?? 0, room.host ? (i) => { pickMap(i); pushLobby(); renderLobby(); } : null);
    $('#lobbyWait').textContent = room.host
      ? (room.players.length < 2 ? '等待朋友加入…傳完房號請回到這個畫面（切走時別人加不進來）。也可以按「＋電腦」先跟電腦打' : room.players.some((p) => p.cpu) && room.players.length >= room.max ? '有人加入時會自動換掉一台電腦' : '')
      : '等待房主開始…';
  }

  // ===== 結算 =====
  function showResult() {
    const s = mode === 'client' ? snaps[snaps.length - 1].st : st;
    const rank = Q.ranking(s), w = rank[0];
    Q.music.play('menu'); Q.sfx('win');
    $('#winner').replaceChildren(s.winner >= 0 ? Q.bodyEl(w.c, 'cheer', 192) : Q.headEl(w.c, 128, 'cry'));
    $('#winText').textContent = s.winner >= 0 ? `${Q.label(w)} ${Q.nameOf(w.c)} 獲勝！` : '平手！';
    let no = 0;   // 同一格被打出場（平手）的人名次相同
    $('#rankList').replaceChildren(...rank.map((f, i) => {
      const p = rank[i - 1];
      if (!(p && f.slot !== s.winner && p.slot !== s.winner && p.out && f.out && p.outT === f.outT)) no = i + 1;
      const li = document.createElement('li'); li.style.setProperty('--pc', Q.PCOLORS[f.slot]);
      li.textContent = `第 ${no} 名　${Q.label(f)} ${Q.nameOf(f.c)}`; return li;
    }));
    $('#resLocal').hidden = mode !== 'local';
    $('#resHost').hidden = mode !== 'host';
    $('#resClient').hidden = mode !== 'client';
    show('result');
  }

  // ===== 血條面板（DOM）：格鬥遊戲式。1v1 左右對稱、從頭像那側往內排；3～4 人一排四格 =====
  // 血條 = 剩餘血量 / Q.HP_MAX（規則在 game.js）；白色殘影慢一拍才追上（看得出剛剛被打掉多少）
  let hudKey = '';
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
  const setVar = (e, k, v) => { if (e.dataset[k] !== v) { e.dataset[k] = v; e.style.setProperty('--' + k, v); } };
  const setTxt = (e, v) => { if (e.textContent !== v) e.textContent = v; };
  function hud(s) {
    const box = $('#hud'), key = s.fighters.map((f) => f.slot + ':' + f.c).join(',');
    if (key !== hudKey) {
      hudKey = key;
      box.classList.toggle('many', s.fighters.length > 2);
      box.replaceChildren(...s.fighters.map((f, i) => {
        const skill = (n, lab) => el('span', 'sk sk' + n, el('em', '', lab));
        const card = el('div', 'hc' + (s.fighters.length <= 2 && i % 2 ? ' R' : ''),
          Q.headEl(f.c, 64),
          el('div', 'hb',
            el('div', 'hn', el('b', '', `${Q.label(f)} ${Q.nameOf(f.c)}`)),
            el('div', 'bar', el('i', 'trail'), el('i', 'hp'), el('span', 'pct')),
            el('div', 'sks', skill(1, '技一'), skill(2, '技二'), el('span', 'sa', el('i', ''), el('em', '', '必殺')))));
        card.style.setProperty('--pc', Q.PCOLORS[f.slot]);
        return card;
      }));
    }
    s.fighters.forEach((f, i) => {
      const d = box.children[i]; if (!d) return;
      const left = f.out ? 0 : Math.max(0, Q.HP_MAX - f.dmg), hp = left / Q.HP_MAX;
      setVar(d, 'hp', hp.toFixed(3));
      d.classList.toggle('low', !f.out && hp < 0.25);
      d.classList.toggle('out', f.out);
      setTxt(d.querySelector('.pct'), f.out ? 'KO' : String(Math.ceil(left)));
      // 技能：剩餘冷卻比例畫成轉圈遮罩，沒好時顯示剩幾秒；必殺：量表從 0 充到滿，滿了閃光
      const kit = Q.kitOf(f.c);
      for (const n of [1, 2]) {
        const e = d.querySelector('.sk' + n), left = f['cd' + n];
        if (kit['s' + n].passive) { setVar(e, 'p', '0'); e.classList.toggle('ok', f.peid > 0); setTxt(e.firstChild, '被動'); continue; }   // 被動技：發動中才亮
        setVar(e, 'p', (left > 0 ? Math.min(1, left / kit['s' + n].cd) : 0).toFixed(2));
        e.classList.toggle('ok', !(left > 0));
        setTxt(e.firstChild, left > 0 ? String(Math.ceil(left)) : n === 1 ? '技一' : '技二');
      }
      const sa = d.querySelector('.sa'), full = !(f.cd > 0);
      setVar(sa, 'p', (full ? 1 : 1 - Math.min(1, f.cd / Q.SP[Q.CHARS[f.c].sp].cd)).toFixed(2));
      sa.classList.toggle('ok', full);
      setTxt(sa.lastChild, full ? '必殺 OK' : '必殺');
      Q.setFace(d.querySelector('.head'), f.c, Q.faceKey(f, s));   // 有表情組的角色依戰況換表情
    });
    padIcons(s);
    $('#gameText').hidden = !s.over;
  }

  // 手機按鈕：換成自己角色的招式圖示；冷卻中變暗＋指針轉一圈＋剩餘秒數；被禁技時技能鍵變灰
  let padC = -1;
  function padIcons(s) {
    if (!Q.isTouch) return;
    const me = mode === 'client' ? room && room.you : 0, f = s.fighters.find((x) => x.slot === me);
    if (!f) return;
    const C = Q.CHARS[f.c], kit = Q.kitOf(f.c), btn = (k) => $(`.pad [data-k="${k}"]`);
    if (padC !== f.c) {
      padC = f.c;
      for (const [k, id, ic, lab] of [['A', C.id, 'atk', C.atk.n], ['Q', C.id, 's1', C.s1.n], ['E', C.id, 's2', C.s2.n], ['S', C.id, 'sp', C.spName],
        ['J', null, 'jump', '跳'], ['V', null, 'dodge', '閃避'], ['B', null, 'block', '防禦']]) {
        const b = btn(k); b.innerHTML = Q.icon(id, ic) + '<i class="cd"></i><b></b>'; b.setAttribute('aria-label', lab);
      }
    }
    for (const [k, left, full] of [['Q', f.cd1, kit.s1.cd], ['E', f.cd2, kit.s2.cd], ['S', f.cd, Q.SP[C.sp].cd], ['V', f.dg, Q.TUNE.dodge.cd * (C.dodgeCd || 1)]]) {
      if (k === 'E' && kit.s2.passive) { btn(k).classList.toggle('lock', !(f.peid > 0)); continue; }   // 被動技：平常變淡，正在吸小耕時亮起
      const b = btn(k), on = left > 0;
      b.classList.toggle('cool', on);
      setVar(b, 'p', on ? Math.min(1, left / full).toFixed(3) : '0');
      setTxt(b.lastChild, on ? String(Math.ceil(left)) : '');
      if (k !== 'V') b.classList.toggle('lock', f.mute > 0);
    }
    btn('S').classList.toggle('ready', !(f.cd > 0));
  }

  // ===== 主迴圈 =====
  function clientState(now) {
    if (!snaps.length) return null;
    const b = snaps[snaps.length - 1];
    if (snaps.length < 2) return b.st;
    const a = snaps[0], k = Math.min(1, (now - b.t) / Math.max(16, b.t - a.t));
    return { ...b.st, fighters: b.st.fighters.map((f) => {
      const o = a.st.fighters.find((x) => x.slot === f.slot);
      return o ? { ...f, x: o.x + (f.x - o.x) * k, y: o.y + (f.y - o.y) * k, z: o.z + (f.z - o.z) * k } : f;
    }) };
  }
  const portrait = matchMedia('(pointer: coarse) and (orientation: portrait)');   // 與 CSS #rotate 同一條件
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (screen !== 'battle') { Q.renderMenu(now / 1000, dt); return; }
    let view = st;
    if (mode === 'local' || mode === 'host') {
      acc += dt;
      if (mode === 'local' && portrait.matches) acc = 0;   // 手機直拿時畫面被「請轉橫向」蓋住：本機對戰先暫停（線上不能停）
      while (acc >= Q.DT) {
        acc -= Q.DT;
        // 對戰電腦時只有一個真人：兩組鍵盤都能操作 P1
        const inputs = mode === 'host' || cfg.vsCpu ? { 0: Q.inputAny() } : { 0: Q.inputP1(), 1: Q.inputP2() };
        // 玩家切到背景後就不再送按鍵：超過 0.5 秒沒收到就當放開，角色不會一直跑出場
        if (mode === 'host') for (const p of room.players) if (p.slot && !p.cpu) inputs[p.slot] = performance.now() - (p.inpT || 0) < 500 ? p.inp : 0;
        for (const k in cpus) inputs[k] = Q.ai(st, +k, cpus[k]);
        Q.step(st, inputs);
        for (const e of st.events) { Q.fx(e); if (mode === 'host') pendingEv.push(e); }
        st.events = [];
        if (mode === 'host' && ++tick % 2 === 0) { // 30Hz 廣播
          Q.net.broadcast(`{"t":"s","st":${Q.snapshot(st)},"ev":${JSON.stringify(pendingEv)}}`);
          pendingEv = [];
        }
      }
    } else if (mode === 'client') {
      const b = Q.inputAny();
      if (b !== lastBits || now - lastSend > 150) { Q.net.send({ t: 'in', b }); lastBits = b; lastSend = now; }
      view = clientState(now);
      // 房主把遊戲切到背景時，房主那邊整局會暫停：超過 1.5 秒沒收到畫面就提示，不要讓人以為當機
      const lag = snaps.length && now - snaps[snaps.length - 1].t > 1500;
      if ($('#waitHost').hidden === !!lag) $('#waitHost').hidden = !lag;
    }
    if (!view) { Q.renderMenu(now / 1000, dt); return; }
    Q.render3d(view, now / 1000, dt);
    hud(view);
    if (view.over && !(view.frz > 0) && !resultTimer) resultTimer = setTimeout(() => { if (screen === 'battle') showResult(); }, 1500);
  }
  requestAnimationFrame(frame);

  // ===== 按鈕 =====
  document.addEventListener('pointerdown', Q.unlockAudio);
  document.addEventListener('keydown', Q.unlockAudio);
  document.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !b.closest('#touch')) Q.sfx('ui'); });
  // 設定：音量拖動即時生效、存本機；音效拉完響一聲試聽
  for (const [id, k] of [['#volMusic', 'music'], ['#volSfx', 'sfx']]) {
    const r = $(id), out = r.nextElementSibling, show = () => { out.textContent = r.value; r.style.setProperty('--v', r.value + '%'); };
    r.value = Q.vol(k); show();
    r.oninput = () => { Q.unlockAudio(); Q.vol(k, r.value); show(); };
    if (k === 'sfx') r.onchange = () => Q.sfx('hit', { n: 300 });
  }
  // Esc：對戰中離開，其他畫面按「返回／離開」
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || screen === 'title') return;
    const b = screen === 'battle' ? $('#btnQuit') : [...document.querySelectorAll(`#${screen} [data-back], #${screen} #btnLeave`)].find((x) => x.offsetParent);
    if (b) b.click();
  });
  const on = (id, f) => { $(id).onclick = f; };
  on('#btnLocal', () => { cfg.vsCpu = false; cfg.n = 0; show('select'); renderSelect(); });
  on('#btnCpu', () => { cfg.vsCpu = true; cfg.n = 1; show('select'); renderSelect(); });
  on('#btnAddCpu', addCpu);
  on('#btnDelCpu', delCpu);
  on('#btnOnline', () => { show('online'); msg(''); });
  on('#btnSettings', () => show('settings'));
  on('#btnFight', () => afterArt('#btnFight', startLocal));
  on('#btnHost2', () => hostRoom(2));
  on('#btnHost4', () => hostRoom(4));
  on('#btnJoin', () => joinRoom($('#codeInput').value.trim()));
  $('#codeInput').onkeydown = (e) => { if (e.key === 'Enter') joinRoom(e.target.value.trim()); };
  on('#btnStart', () => { if (room && room.host && room.players.length >= 2) afterArt('#btnStart', hostStart); });
  on('#btnLeave', () => { leaveRoom(); show('online'); msg(''); });
  on('#btnQuit', () => { if (room) leaveRoom(); show('title'); });
  on('#btnAgain', () => afterArt('#btnAgain', startLocal));
  on('#btnRepick', () => { show('select'); renderSelect(); });
  on('#btnHostAgain', hostStart);
  on('#btnHostLobby', hostToLobby);
  document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => { if (room) leaveRoom(); show('title'); }; });
  Q.initTouch($('#touch'));

  // 掃 QR / 分享連結進來：#1234 自動加入
  // 頁面已經開著時再點房間連結只會改網址 # 後面，不會重新載入 → 也要監聽 hashchange
  const joinFromHash = () => {
    const h = location.hash.slice(1);
    if (!/^\d{4}$/.test(h)) return false;
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* 內嵌框架可能不允許 */ }
    if (room && room.code === h) return true;     // 已經在這個房間
    show('online'); $('#codeInput').value = h; joinRoom(h); return true;
  };
  addEventListener('hashchange', joinFromHash);
  Q.artReady.then(() => { if (!joinFromHash()) show('title'); });   // 角色圖都到了才進標題，避免空場地、隱形角色

  Q._debug = () => ({ screen, mode, st, room, snaps }); // 測試用
})(window.Q);
