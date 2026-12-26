// 星鴻大富翁的聊天和語音。左上角一顆聊天鍵（單人也能用，接首頁那間大廳），麥克風收在聊天室最上面那一排；開著的時候聊天鍵會亮綠燈。
// 訊息走房間原本的連線，房主轉發，發話的人是誰由房主蓋章：{ t: 'tk', i: 誰, to: 給誰（沒寫就是全桌） }
//   s 文字　hi 進桌打招呼（1 我來了、斷線接回來也再說一次，2 收到）　m 麥克風開關　v 正在講話　k,o / k,a / k,c 直連的開場白、回話、路徑　d 一小段聲音
// 聲音：誰開麥克風，誰就對每個人各開一條直連（只出不進，所以兩邊同時開也不會打架）。
// 直連接通以前、或兩邊網路接不通時，聲音切成小段走房間連線，所以按下去馬上聽得到，也不用另外租伺服器。
(function (Q) {
  'use strict';
  const W = window.Q.net ? window : window.parent, NET = () => W.Q?.net;
  // ===== 聲音壓縮：16 位元壓成 8 位元（µ-law，電話用的那種），每秒 12000 點 =====
  const RATE = 12000, BIAS = 132;
  const squash = x => {
    const n = Math.min(32635, Math.abs(Math.max(-1, Math.min(1, x)) * 32767 | 0)) + BIAS, e = Math.floor(Math.log2(n)) - 7;
    return ~((x < 0 ? 128 : 0) | e << 4 | n >> e + 3 & 15) & 255;
  };
  const stretch = b => { b = ~b & 255; const e = b >> 4 & 7, n = ((b & 15) << 3) + BIAS << e; return (b & 128 ? BIAS - n : n - BIAS) / 32768; };
  // 麥克風的取樣率每台不同，壓到 12000：每一小段取平均，不會有雜音
  function shrink(input, rate) {
    const step = rate / RATE, out = new Uint8Array(Math.floor(input.length / step));
    for (let k = 0; k < out.length; k++) { let sum = 0, n = 0; for (let j = Math.floor(k * step); j < Math.floor((k + 1) * step); j++) { sum += input[j]; n++; } out[k] = squash(sum / n); }
    return out;
  }
  const pack = u8 => btoa(String.fromCharCode(...u8)), unpack = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const loud = a => { let sum = 0; for (const x of a) sum += x * x; return Math.sqrt(sum / a.length); };

  // 只收看得懂的欄位，長度都有上限：別人送來的東西不能照單全收
  const text = (x, n) => typeof x === 'string' && x.length <= n ? x : null;
  function clean(m) {
    if (typeof m.s === 'string') { const s = m.s.replace(/\s+/g, ' ').trim().slice(0, 80); return s ? { t: 'tk', s } : null; }
    if (m.hi === 1 || m.hi === 2) return { t: 'tk', hi: m.hi, m: m.m ? 1 : 0 };
    if (m.m === 0 || m.m === 1) return { t: 'tk', m: m.m };
    if (m.v === 0 || m.v === 1) return { t: 'tk', v: m.v };
    if (text(m.d, 8000)) return { t: 'tk', d: m.d };
    if (Number.isInteger(m.k)) {
      if (text(m.o, 9000)) return { t: 'tk', k: m.k, o: m.o };
      if (text(m.a, 9000)) return { t: 'tk', k: m.k, a: m.a };
      if (text(m.c, 1000)) return { t: 'tk', k: m.k, c: m.c, b: m.b ? 1 : 0 };   // b：路徑是聽的那邊找到的
    }
    return null;
  }

  Q.RichTalk = function (H, ui) {   // ui：{ name(i), img(名字), color(i), bubble(i, 字), changed(), knobs() 音量拉桿 }
    const ME = H.me, real = H.seats.map((x, i) => !!x.n && i !== ME), seats = H.seats.map((_, i) => i);
    const live = new Set(), open = new Set();   // 正在講話、麥克風開著
    let tab = H.online ? 'table' : 'hall', unread = 0;

    // ===== 傳話 =====
    const last = {}, rate = {}, seen = {};   // seen：上次聽到他的消息是什麼時候
    function hear(from, m) {
      if (!H.host) return Number.isInteger(m.i) && m.i >= 0 && m.i < seats.length && m.i !== ME && take(m.i, clean(m));
      const x = clean(m); if (!x || !seats.includes(from)) return;
      const sec = Math.floor(Date.now() / 1000); if (rate[from]?.sec !== sec) rate[from] = { sec, n: 0 }; if (++rate[from].n > 300) return;   // 正常用不到這麼多：八個人同時開麥克風，每人大約 70 則
      if (x.s) { if (Date.now() - (last[from] || 0) < 600) return; last[from] = Date.now(); }   // 洗版就擋掉
      x.i = from;
      const to = m.to == null ? seats : [].concat(m.to);
      for (const j of seats) if (j !== from && to.includes(j) && (real[j] || j === ME)) { if (j === ME) take(from, x); else NET().sendTo(j, x); }
    }
    const tell = (m, to) => { if (!H.online) return; m = { t: 'tk', ...m, ...(to != null ? { to } : {}) }; if (H.host) hear(ME, m); else NET().send(m); };
    function take(i, m) {
      if (!m) return;
      seen[i] = Date.now();
      if (m.s) return line(i, m.s);
      if (m.hi) { mark(open, i, m.m); if (m.hi === 1) tell({ hi: 2, m: mic ? 1 : 0 }, i); if (mic) call(i); return; }
      if (m.m != null) { mark(open, i, m.m); if (!m.m) { mark(live, i, 0); hang(i); } return; }
      if (m.v != null) return mark(live, i, m.v);
      if (m.d) return playBit(i, m.d);
      if (m.o) return answer(i, m);
      const pc = m.a || m.b ? lines[i]?.k === m.k && lines[i].pc : ears[i]?.k === m.k && ears[i].pc;
      if (!pc) return;
      if (m.a) pc.setRemoteDescription({ type: 'answer', sdp: m.a }).then(() => flush(pc)).catch(() => {});
      else later(pc, () => pc.addIceCandidate(JSON.parse(m.c)).catch(() => {}));
    }
    const mark = (set, i, on) => { if (set.has(i) !== !!on) { if (on) set.add(i); else set.delete(i); ui.changed(); if (i === ME) show(); if (set === live) W.Q.duck?.([...live].some(j => j !== ME)); } };   // 別人在講話，音樂、音效先讓開
    // 開著麥克風的人每 10 秒報一次平安；25 秒沒消息就是斷線了，把他的麥克風標誌收掉
    const beat = setInterval(() => { if (mic) tell({ m: 1 }); for (const i of [...open]) if (i !== ME && Date.now() - seen[i] > 25000) { mark(live, i, 0); mark(open, i, 0); hang(i); } }, 10000);
    // 路徑比開場白早到就先等一下
    const later = (pc, job) => { if (pc.remoteDescription) { try { job(); } catch { /* 看不懂的路徑就算了 */ } } else (pc.jobs ||= []).push(job); };
    const flush = pc => { const jobs = pc.jobs || []; pc.jobs = []; for (const job of jobs) try { job(); } catch { /* 同上 */ } };

    // ===== 說 =====
    const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
    const lines = {};   // 我對每個人的直連
    let mic = null, busy = false, serial = 0, turn = 0;
    function call(j) {
      if (!mic || !real[j]) return;
      lines[j]?.pc?.close();
      const k = ++serial, one = lines[j] = { k, pc: null, up: false };   // up：直連通了，不用再切小段
      if (!window.RTCPeerConnection) return;
      const pc = one.pc = new RTCPeerConnection(ICE);
      pc.onicecandidate = e => { if (e.candidate?.candidate) tell({ k, c: JSON.stringify(e.candidate) }, j); };
      pc.onconnectionstatechange = () => { one.up = pc.connectionState === 'connected'; if (pc.connectionState === 'failed') pc.close(); };
      for (const x of mic.stream.getAudioTracks()) pc.addTrack(x, mic.stream);
      pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => tell({ k, o: pc.localDescription.sdp }, j)).catch(() => {});
    }
    async function start(back) {   // back：剛剛就開著，斷線接回來或再來一局
      if (mic || busy) return;
      const dev = navigator.mediaDevices || W.navigator.mediaDevices;
      if (!dev?.getUserMedia) return note('這個瀏覽器不能用麥克風。用 Chrome 或 Safari 開遊戲就可以；現在還是聽得到別人說話');
      busy = true; show(); const my = ++turn;
      const AC = window.AudioContext || window.webkitAudioContext, ac = new AC(); ac.resume?.();   // 要在手指點下去的當下開
      try {
        const stream = await dev.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (my !== turn) { stream.getTracks().forEach(x => x.stop()); ac.close(); busy = false; return; }   // 還在問權限就離開了：答應了也不開
        const src = ac.createMediaStreamSource(stream), tap = ac.createScriptProcessor(2048, 1, 1), mute = ac.createGain();   // ponytail: ScriptProcessor 舊但每家瀏覽器都有，要更省電再換 AudioWorklet
        let tail = 0, bits = [];
        mic = { stream, ac, talking: false }; mute.gain.value = 0;
        tap.onaudioprocess = e => {
          const a = e.inputBuffer.getChannelData(0); tail = loud(a) > .012 ? 10 : Math.max(0, tail - 1);   // 講完再留半秒，字尾不會被切掉
          if (mic && mic.talking !== tail > 0) { mic.talking = tail > 0; mark(live, ME, mic.talking); tell({ v: mic.talking ? 1 : 0 }); }
          const to = Object.keys(lines).filter(j => !lines[j].up).map(Number);
          if (tail && to.length) bits.push(...shrink(a, ac.sampleRate)); else if (!tail) bits.length = 0;
          if (bits.length >= RATE / 6) tell({ d: pack(bits.splice(0)) }, to);
        };
        src.connect(tap); tap.connect(mute); mute.connect(ac.destination);
        stream.getAudioTracks()[0].onended = () => { stop(); note('麥克風被系統關掉了，再按一次就能繼續說'); };   // 來電、拔耳機
        mark(open, ME, 1); tell({ m: 1 }); real.forEach((yes, j) => { if (yes) call(j); });
        note(back ? '麥克風繼續開著，全桌都聽得到你說話' : '麥克風開了，全桌都聽得到你說話');
      } catch (e) {
        ac.close(); note(e?.name === 'NotFoundError' ? '找不到麥克風' : '沒有拿到麥克風的權限。請在瀏覽器的網站設定打開麥克風，再按一次；LINE 裡面不能用的話，改用 Chrome 或 Safari');
      }
      busy = false; show();
    }
    function stop() {
      turn++; if (!mic) return;
      const { stream, ac } = mic; mic = null;
      stream.getTracks().forEach(x => { x.onended = null; x.stop(); }); ac.close();
      for (const j in lines) { lines[j].pc?.close(); delete lines[j]; }
      open.delete(ME); live.delete(ME); tell({ m: 0 }); ui.changed(); show();
    }

    // ===== 聽 =====
    const ears = {}, queue = {};   // 別人對我的直連；切成小段的聲音排到什麼時候
    // 大家說話的音量自己一條線（跟音樂、音效分開）：50 是原音的兩倍，100 是四倍（手機的麥克風收進來都偏小聲），後面的壓縮器把大聲的壓住：小聲的人聽得清楚，大聲的人不會爆音。
    // 直連的聲音平常由 <audio> 出聲；要放大，或手機不准網頁改 <audio> 的音量（iPhone），才改走這條線
    let out = null, knob = null;
    const speaker = () => {
      if (!out) { out = new (window.AudioContext || window.webkitAudioContext)(); knob = out.createGain(); const cap = out.createDynamicsCompressor(), post = out.createGain(); for (const [k, v] of Object.entries({ threshold: -12, ratio: 20, attack: 0, knee: 12 })) cap[k].value = v; post.gain.value = 1.2; knob.connect(cap).connect(post).connect(out.destination); out.onstatechange = tune; tune(); }
      return out;
    };
    function tune() {
      const v = (H.vol?.('voice') ?? 50) / 25; if (knob) knob.gain.value = v;
      for (const i in ears) {
        const { el, src } = ears[i]; el.volume = Math.min(1, v);
        const bus = !!src && out.state === 'running' && v > 0 && Math.abs(el.volume - v) > .01;   // 那條線還沒開（要手指碰一下）或接不上，就由 <audio> 出聲
        if (bus) src.connect(knob); else src?.disconnect(); el.muted = !v || bus;
      }
    }
    function hang(i) { const x = ears[i]; if (!x) return; x.pc.close(); x.src?.disconnect(); x.el.srcObject = null; delete ears[i]; }
    async function answer(i, { k, o }) {
      hang(i); if (!window.RTCPeerConnection) return;
      const pc = new RTCPeerConnection(ICE), el = new Audio(), ear = ears[i] = { k, pc, el, src: null }; el.setAttribute('playsinline', '');
      pc.ontrack = e => { el.srcObject = e.streams[0]; try { ear.src = speaker().createMediaStreamSource(e.streams[0]); } catch { /* 接不上就聽 <audio> 的 */ } tune(); el.play().catch(() => {}); };   // 有的手機要等手指碰一下才准出聲，見 wake
      pc.onicecandidate = e => { if (e.candidate?.candidate) tell({ k, b: 1, c: JSON.stringify(e.candidate) }, i); };
      try { await pc.setRemoteDescription({ type: 'offer', sdp: o }); flush(pc); await pc.setLocalDescription(await pc.createAnswer()); tell({ k, a: pc.localDescription.sdp }, i); } catch { /* 接不起來就聽小段的 */ }
    }
    function playBit(i, d) {
      const ac = speaker(); if (ac.state !== 'running') { ac.resume?.(); return; }
      let u8; try { u8 = unpack(d); } catch { return; }
      if (!u8.length) return;
      const buf = ac.createBuffer(1, u8.length, RATE), ch = buf.getChannelData(0), src = ac.createBufferSource(), now = ac.currentTime;
      for (let k = 0; k < u8.length; k++) ch[k] = stretch(u8[k]);
      if (!(queue[i] > now)) queue[i] = now + .16;   // 先存一點點，網路抖一下才不會斷
      if (queue[i] > now + 1) return;   // 塞車了：丟掉舊的，不要越拖越久
      src.buffer = buf; src.connect(knob); src.start(queue[i]); queue[i] += buf.duration;
    }
    const wake = () => { if (mic && mic.ac.state !== 'running') mic.ac.resume(); if (out && out.state !== 'running') out.resume(); else if (H.online) speaker(); for (const i in ears) if (ears[i].el.paused && ears[i].el.srcObject) ears[i].el.play().catch(() => {}); };

    // ===== 畫面 =====
    // 選角大廳只用聲音，按鈕是它自己的（最下面的 LobbyTalk），這一塊就不放上畫面
    const box = document.createElement('aside'); box.className = 'pt-talk' + (seats.length > 4 ? ' many' : '');
    box.innerHTML = '<div class="pt-talk-keys"><button type="button" data-talk="chat" aria-label="聊天室" aria-expanded="false">' + ui.img('chat') + '<i hidden></i>' + ui.img('mic', 'pt-on-air') + '</button></div>' +
      '<p class="pt-talk-note" aria-live="polite"></p>' +
      '<section class="pt-talk-box" aria-label="聊天室" hidden><header>' + (H.online ? '<button type="button" data-talk="table">這一桌</button><button type="button" data-talk="hall">大廳</button>' : '<b>大廳聊天室</b>') + '<button type="button" data-talk="mic"></button><button type="button" data-talk="who" aria-expanded="false">' + ui.img('people') + '<i></i></button><button type="button" data-talk="vol" aria-label="調整音量">' + ui.img('sound') + '</button><button type="button" data-talk="chat" aria-label="收起聊天室">✕</button></header>' +
      '<div class="pt-knobs" hidden></div><form><input autocomplete="off" enterkeyhint="send" aria-label="聊天訊息"><button>送出</button></form><ol></ol><ol hidden></ol><ol class="pt-online" aria-label="其他在線玩家" hidden></ol></section>';
    if (!H.lobby) document.body.append(box);
    const $ = q => box.querySelector(q), [mine, hall, crowd] = box.querySelectorAll('ol'), panel = $('section'), knobs = $('.pt-knobs'), input = $('form input'), hint = $('.pt-talk-note'), badge = $('[data-talk=chat] i');
    const HALL = W !== window && W.document.querySelector('#chatList');   // 大廳的訊息以首頁那份為準，這裡只是照著顯示
    // 名單：暱稱、在做什麼。暱稱是別人打的字，append 只會當純文字
    const crew = all => (all?.length ? all : [0]).map(x => { const li = document.createElement('li'), b = document.createElement('b'), i = document.createElement('small'); b.append(x ? W.Q.chat.title(x) : all ? '現在只有你在線上' : '連線中…'); if (x) i.append(W.Q.chat.doing(x)); li.append(b, ...x ? [i] : []); return li; });
    let fade = 0, peek = '';   // peek：先不看聊天，正在看線上名單（who）或調音量（vol）
    function note(s, i) { if (H.lobby) return ui.note(s); clearTimeout(fade); hint.replaceChildren(); if (i != null) { const b = document.createElement('b'); b.textContent = ui.name(i) + '：'; hint.append(b); } hint.append(s); hint.classList.add('on'); fade = setTimeout(() => hint.classList.remove('on'), 4200); }
    function line(i, s) {
      const li = document.createElement('li'), b = document.createElement('b'); b.textContent = ui.name(i) + '：'; b.style.color = ui.color(i); li.append(b, s); mine.prepend(li);
      while (mine.children.length > 60) mine.lastChild.remove();
      ui.bubble(i, s);
      if (i !== ME && (panel.hidden || tab !== 'table')) { unread++; note(s, i); show(); }
    }
    function copy() { if (HALL) hall.replaceChildren(...[...HALL.children].map(x => document.importNode(x, true))); }
    function show() {
      const table = tab === 'table', who = $('[data-talk=who]'), all = W.Q?.chat?.others?.(), n = all?.length ?? 0; mine.hidden = !!peek || !table; hall.hidden = !!peek || table; crowd.hidden = peek !== 'who'; knobs.hidden = peek !== 'vol'; $('form').hidden = peek === 'vol';
      if (peek === 'who') crowd.replaceChildren(...crew(all));
      for (const k of ['who', 'vol']) { const b = $('[data-talk=' + k + ']'); b.classList.toggle('on', peek === k); b.setAttribute('aria-expanded', peek === k); } who.setAttribute('aria-label', '其他在線玩家 ' + n + ' 人'); who.lastElementChild.textContent = n > 99 ? '99+' : n; who.lastElementChild.hidden = !all;
      if (table && !panel.hidden) unread = 0;
      badge.hidden = !unread; badge.textContent = unread > 9 ? '9+' : unread;
      for (const b of box.querySelectorAll('[data-talk=chat]')) b.setAttribute('aria-expanded', !panel.hidden);
      for (const k of ['table', 'hall']) $('[data-talk=' + k + ']')?.classList.toggle('on', tab === k);
      const m = $('[data-talk=mic]');
      if (m) { $('.pt-talk-keys button').className = mic ? live.has(ME) ? 'on live' : 'on' : ''; m.innerHTML = ui.img(mic ? 'mic' : 'mic-off') + '<b>' + (mic ? '說話中' : '麥克風') + '</b>'; m.className = mic ? 'on' : busy ? 'wait' : ''; m.setAttribute('aria-label', !H.online ? '麥克風，多人房才能用' : mic ? '關掉麥克風' : '打開麥克風'); m.setAttribute('aria-pressed', !!mic); }
      if (H.lobby) ui.changed();
      const named = table || W.Q?.store?.get('qsj.nick');
      input.maxLength = named ? 80 : 8; input.placeholder = named ? '說點什麼…' : '先取個暱稱（8 字內）';
    }
    const flip = () => { if (!H.online) note('現在是一個人玩，沒有人聽。開多人房一起玩，按這支麥克風全桌都聽得到'); else if (mic) { stop(); note('麥克風關了'); } else start(); };
    box.addEventListener('click', e => {
      const k = e.target.closest('[data-talk]')?.dataset.talk;
      if (k === 'chat') { panel.hidden = !panel.hidden; if (panel.hidden) input.blur(); else { hint.classList.remove('on'); copy(); if (matchMedia('(hover:hover)').matches) input.focus({ preventScroll: true }); } }
      if (k === 'table' || k === 'hall') { tab = k; peek = ''; copy(); }
      if (k === 'who' || k === 'vol') { peek = peek === k ? '' : k; if (peek === 'vol') knobs.innerHTML = ui.knobs(); }
      if (k === 'mic') flip();
      if (k) show();
    });
    $('form').addEventListener('submit', e => {
      e.preventDefault(); const s = input.value.trim(); if (!s) return;
      peek = '';
      if (tab === 'hall') { if (W.Q?.chat?.say?.(s)) input.value = ''; return show(); }
      if (Date.now() - (last.me || 0) < 700) return;   // 太快就先留著字
      last.me = Date.now(); input.value = ''; line(ME, s.slice(0, 80)); tell({ s });
    });
    input.addEventListener('keydown', e => { if (e.key === 'Escape') { panel.hidden = true; input.blur(); show(); } });
    if (HALL) { const eye = new MutationObserver(() => { if (!panel.hidden) { copy(); show(); } }); eye.observe(HALL, { childList: true }); addEventListener('pagehide', () => eye.disconnect()); }
    // 有人上線下線：開著聊天室就跟著更新。大廳的人數也是同一份
    const offStat = W.Q?.chat?.onStat?.(() => { if (!panel.hidden) show(); });
    addEventListener('pointerdown', wake, true);
    // 選角進遊戲、斷線接回來、再來一局會換一個新畫面：30 秒內還是同一間房，麥克風就接著開。自己按離開會先關掉（party-ui.js、main.js 的 leaveRoom），不會接
    const table = H.code, was = W.Q?.richMic;
    function close() { if (mic && !H.once) W.Q.richMic = { table, at: Date.now() }; stop(); W.Q.duck?.(false); for (const i in ears) hang(i); out?.close(); clearInterval(beat); offStat?.(); removeEventListener('pointerdown', wake, true); removeEventListener('pagehide', close); }
    addEventListener('pagehide', close);
    // 選角大廳會有人進出：走掉的人，那條線和標誌一起收掉
    function sit(list) { real.forEach((old, i) => { real[i] = !!list[i].n && i !== ME; if (old && !real[i]) { lines[i]?.pc?.close(); delete lines[i]; hang(i); mark(live, i, 0); mark(open, i, 0); } }); }
    if (H.online) { H.hear = hear; H.hi = () => tell({ hi: 1, m: mic ? 1 : 0 }); tell({ hi: 1, m: 0 }); if (was) W.Q.richMic = null; if (was?.table === table && Date.now() - was.at < 30000) start(true); }
    show();
    return { state: i => live.has(i) ? 'live' : open.has(i) ? 'open' : '', busy: () => busy, note, stop, close, sit, flip, tune, lines, ears };
  };

  // ===== 選角大廳 =====
  // 每種遊戲的多人房都一樣：等人、選角時就能講話，按鈕在「離開房間」旁邊，底列的名牌上會亮小麥克風。
  // main.js：renderLobby 每次重畫都叫 LobbyTalk(room)，離開大廳叫 LobbyTalk()。開打時麥克風還開著，大富翁會接著開，其他遊戲就關掉。
  const CSS = '.lobbyMic{position:relative;display:inline-flex}.lobbyMic button{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;white-space:nowrap}.lobbyMic img{width:24px;height:24px;object-fit:contain}.lobbyMic [aria-pressed=true]{background:#35c46a;color:#fff}' +
    '.lobbyMic p{position:absolute;z-index:3;left:50%;bottom:calc(100% + 16px);width:max-content;max-width:min(80vw,320px);margin:0;padding:8px 16px;border-radius:16px;background:var(--ink);color:#fff;font-size:1rem;line-height:1.5;transform:translateX(-50%)}.lobbyMic p:empty{display:none}' +
    '#players [data-mic]::after{content:"";flex:none;width:24px;height:24px;border-radius:50%;background:#fff url(art/rich/ui-mic.webp) center/16px no-repeat}#players [data-mic=live]::after{background-color:#7dffa8;box-shadow:0 0 0 4px #35c46a}';
  let now = null;
  Q.LobbyTalk = function (room) {
    if (now && now.room !== room) { now.talk.close(); now.wrap.remove(); now = null; Q.LobbyTalk.hear = Q.LobbyTalk.hi = Q.LobbyTalk.stop = null; }
    if (!room || !(room.you >= 0)) return;
    const seats = () => Array.from({ length: 8 }, (_, i) => ({ n: room.players.some(p => p.slot === i && !p.cpu) ? '1' : '' }));
    if (now) { now.talk.sit(seats()); return now.paint(); }
    const wrap = document.createElement('span'), key = document.createElement('button'), hint = document.createElement('p'), css = document.createElement('style');
    let talk = null, fade = 0;
    wrap.className = 'lobbyMic'; key.type = 'button'; key.id = 'btnMic'; hint.setAttribute('role', 'status'); css.textContent = CSS; wrap.append(css, key, hint);
    const paint = () => {
      const on = !!talk?.state(room.you);
      key.innerHTML = '<img src="art/rich/ui-mic' + (on ? '' : '-off') + '.webp" alt="">' + (on ? '說話中' : '麥克風'); key.disabled = !!talk?.busy(); key.setAttribute('aria-pressed', on); key.setAttribute('aria-label', on ? '關掉麥克風' : '打開麥克風');
      room.players.forEach((p, i) => { const c = document.querySelector('#players').children[i], s = !p.cpu && talk?.state(p.slot); if (c) if (s) c.dataset.mic = s; else delete c.dataset.mic; });
    };
    const H = { me: room.you, online: true, host: room.host, code: room.code, lobby: true, once: room.game !== 'rich', vol: Q.vol, seats: seats() };
    talk = Q.RichTalk(H, { img: () => '', name: () => '', color: () => '', bubble() {}, changed: paint, note(s) { clearTimeout(fade); hint.textContent = s.replace('全桌', '全房間'); fade = setTimeout(() => { hint.textContent = ''; }, 4200); } });
    key.onclick = () => talk.flip();
    now = { room, talk, wrap, paint }; Q.LobbyTalk.hear = H.hear; Q.LobbyTalk.hi = H.hi; Q.LobbyTalk.stop = () => { Q.richMic = null; talk.stop(); };   // 自己離開：連「接著開」的記號也清掉
    document.querySelector('#btnLeave').after(wrap); paint();
  };
  Object.assign(Q.RichTalk, { squash, stretch, shrink, pack, unpack, clean, RATE });
})(window.Q);
