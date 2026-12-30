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
    let tab = H.online ? 'table' : 'hall', unread = 0, hallNew = 0;   // 這一桌、大廳各有幾則沒看

    // ===== 傳話 =====
    const last = {}, rate = {}, seen = {}, since = {};   // seen：上次聽到他的消息是什麼時候；since：他從什麼時候開始講話
    function hear(from, m) {
      if (!H.host) {
        if (!(Number.isInteger(m.i) && m.i >= 0 && m.i < seats.length && m.i !== ME)) return;
        const x = clean(m);
        if (x?.s && Number.isFinite(m.at)) x.at = m.at;
        return take(m.i, x);
      }
      const x = clean(m); if (!x || !seats.includes(from)) return;
      const sec = Math.floor(Date.now() / 1000); if (rate[from]?.sec !== sec) rate[from] = { sec, n: 0 }; if (++rate[from].n > 300) return;   // 正常用不到這麼多：八個人同時開麥克風，每人大約 70 則
      if (x.s) { if (Date.now() - (last[from] || 0) < 600) return; last[from] = Date.now(); }   // 洗版就擋掉
      x.i = from;
      if (x.s) x.at = Date.now();
      const to = m.to == null ? seats : [].concat(m.to);
      for (const j of seats) if (j !== from && to.includes(j) && (real[j] || j === ME)) { if (j === ME) take(from, x); else NET().sendTo(j, x); }
    }
    const tell = (m, to) => { if (!H.online) return; m = { t: 'tk', ...m, ...(to != null ? { to } : {}) }; if (H.host) hear(ME, m); else NET().send(m); };
    function take(i, m) {
      if (!m) return;
      seen[i] = Date.now();
      if (m.s) return line(i, m.s, m.at);
      if (m.hi) { mark(open, i, m.m); if (m.hi === 1) tell({ hi: 2, m: talks() }, i); if (m.hi === 1 || !lines[i]?.up) call(i); return; }   // 他剛來、剛回來、或說他聽不到我：對他重接
      if (m.m != null) { mark(open, i, m.m); if (!m.m) { mark(live, i, 0); hang(i); } return; }
      if (m.v != null) return mark(live, i, m.v);
      if (m.d) return playBit(i, m.d);
      if (m.o) return answer(i, m);
      const pc = m.a || m.b ? lines[i]?.k === m.k && lines[i].pc : ears[i]?.k === m.k && ears[i].pc;
      if (!pc) return;
      if (m.a) pc.setRemoteDescription({ type: 'answer', sdp: m.a }).then(() => flush(pc)).catch(() => {});
      else later(pc, () => pc.addIceCandidate(JSON.parse(m.c)).catch(() => {}));
    }
    const mark = (set, i, on) => { if (set.has(i) !== !!on) { if (on) { set.add(i); since[i] = Date.now(); } else set.delete(i); ui.changed(); if (i === ME) show(); if (set === live) W.Q.duck?.([...live].some(j => j !== ME)); } };   // 別人在講話，音樂、音效先讓開
    // 每兩秒巡一次：開著麥克風的人每 10 秒報平安，25 秒沒消息就把他的麥克風標誌收掉；順便看說的、聽的兩邊是不是都還活著
    let past = Date.now(), told = Date.now(), away = false;
    function tick() {
      const now = Date.now(); if (now - past > 8000) away = true; past = now;   // 巡邏停了很久：畫面被凍結過（來電、鎖螢幕、切到別的 App）
      if (away && !document.hidden) return back();
      if (now - told > 10000) { told = now; if (talks()) tell({ m: 1 }); }
      for (const i of [...open]) if (i !== ME && now - seen[i] > 25000) { mark(live, i, 0); mark(open, i, 0); if (ears[i]?.pc.connectionState !== 'connected') hang(i); }
      check(); listen(); keep();
    }
    const beat = setInterval(tick, 2000);
    // 回來了：聽的請大家對我重接；說的，麥克風在背景停過、或這五秒全是 0 才重拿，一直有在收就不動它，聲音才不會斷一下
    function back() {
      away = false; for (const i in seen) seen[i] = Date.now();
      if (mic && Date.now() - mic.at > 15000 && (mic.hole || Date.now() - mic.beat > 3000 || Date.now() - mic.loud > 5000)) mic.cut = true;   // 剛拿到的不用再拿一次，有問題 check 看得出來
      check(true); tell({ hi: 1, m: talks() });
    }
    // iPhone 切到別的畫面時，網頁的聲音預設會被系統停掉；標成通話（我開著、或正在要麥克風）或播放（只有聽）才會繼續。要麥克風以前就要先換成通話，標成播放時系統不給麥克風。沒人講話就還給系統，不佔著別的 App 的聲音
    function keep() {
      const type = mic || busy ? 'play-and-record' : Object.keys(ears).length ? 'playback' : 'auto';
      for (const n of new Set([navigator, W.navigator])) if (n.audioSession && n.audioSession.type !== type) try { n.audioSession.type = type; } catch { /* 不給改就照系統的 */ }
    }
    // 路徑比開場白早到就先等一下
    const later = (pc, job) => { if (pc.remoteDescription) { try { job(); } catch { /* 看不懂的路徑就算了 */ } } else (pc.jobs ||= []).push(job); };
    const flush = pc => { const jobs = pc.jobs || []; pc.jobs = []; for (const job of jobs) try { job(); } catch { /* 同上 */ } };

    // ===== 說 =====
    const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
    const lines = {};   // 我對每個人的直連
    let mic = null, busy = false, serial = 0, turn = 0;   // mic 有東西＝他要開著；lost：開著但現在收不到聲音
    const talks = () => mic && !mic.lost ? 1 : 0;
    function call(j, n = 0) {   // n：連續第幾次沒接通
      if (!mic || busy || mic.lost || mic.back || !real[j]) return;   // 麥克風正在重拿：拿到有聲音的，ready 會對每個人重接
      lines[j]?.pc?.close();
      const k = ++serial, one = lines[j] = { k, pc: null, up: false };   // up：直連通了，不用再切小段
      if (!window.RTCPeerConnection) return;
      const pc = one.pc = new RTCPeerConnection(ICE);
      // 斷了、一直沒接通：過一下再接，越隔越久（最久一分鐘）；這段時間聲音走小段
      const again = () => { if (one.over) return; one.over = true; one.up = false; pc.close(); setTimeout(() => { if (lines[j] === one) call(j, Math.min(n + 1, 4)); }, 4000 << n); };
      pc.onicecandidate = e => { if (e.candidate?.candidate) tell({ k, c: JSON.stringify(e.candidate) }, j); };
      pc.onconnectionstatechange = () => { one.up = pc.connectionState === 'connected'; if (one.up) n = 0; if (pc.connectionState === 'failed') again(); };
      setTimeout(() => { if (lines[j] === one && ['new', 'connecting'].includes(pc.connectionState)) again(); }, 20000);
      for (const x of mic.stream.getAudioTracks()) pc.addTrack(x, mic.stream);
      pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => tell({ k, o: pc.localDescription.sdp }, j)).catch(() => {});
    }
    const dev = () => navigator.mediaDevices || W.navigator.mediaDevices, room = () => new (window.AudioContext || window.webkitAudioContext)();
    // 拿一次麥克風，接上「有沒有在講話」和「切小段」。max：最多等多久（重拿的時候系統可能一直不回話）
    async function grab(ac, max) {
      let stream = null;
      try {
        let late = false; const got = dev().getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        got.then(x => { if (late) x.getTracks().forEach(t => t.stop()); }, () => {});
        stream = await (max ? Promise.race([got, new Promise((_, no) => setTimeout(() => { late = true; no(Error('等太久')); }, max))]) : got);
        const src = ac.createMediaStreamSource(stream), tap = ac.createScriptProcessor(2048, 1, 1), mute = ac.createGain(), track = stream.getAudioTracks()[0], t0 = Date.now();   // ponytail: ScriptProcessor 舊但每家瀏覽器都有，要更省電再換 AudioWorklet
        // at 什麼時候拿到　beat 上次有資料進來　loud 上次不是全 0　heard 有過聲音　cut 被系統打斷過　n 連續重拿第幾次　back 重拿的、還沒確定有聲音
        const one = { stream, ac, src, tap, track, at: t0, beat: t0, loud: t0, heard: false, cut: false, n: 0, lost: false, back: false, talking: false };
        let tail = 0, bits = []; mute.gain.value = 0;
        tap.onaudioprocess = e => {
          if (mic !== one) return;
          const a = e.inputBuffer.getChannelData(0), v = loud(a); if (Date.now() - one.beat > 3000) one.hole = true; one.beat = Date.now();   // hole：停過三秒以上，在背景被系統收走過，見 back
          if (v) { if (one.heard && one.beat - one.loud > 300) gaps++; one.loud = one.beat; one.heard = true; if (one.back) ready(one); }
          tail = v > .012 ? 10 : Math.max(0, tail - 1);   // 講完再留半秒，字尾不會被切掉
          if (one.talking !== tail > 0) { one.talking = tail > 0; mark(live, ME, one.talking); tell({ v: one.talking ? 1 : 0 }); }
          const to = Object.keys(lines).filter(j => !lines[j].up).map(Number);
          if (tail && to.length) bits.push(...shrink(a, ac.sampleRate)); else if (!tail) bits.length = 0;
          if (bits.length >= RATE / 6) tell({ d: pack(bits.splice(0)) }, to);
        };
        src.connect(tap); tap.connect(mute); mute.connect(ac.destination);
        const hit = () => { if (Date.now() - one.at > 3000) one.cut = true; };   // 剛打開那一下手機自己會抖一下，不算被打斷（不然會一直重拿）
        track.onended = () => check(); track.onmute = () => { hit(); check(); }; track.onunmute = () => { hit(); check(true); };
        ac.onstatechange = () => { if (ac.state !== 'running') hit(); else if (one.cut) check(true); };
        return one;
      } catch (e) { stream?.getTracks().forEach(t => t.stop()); ac.close(); throw e; }
    }
    function shut(one) {
      one.track.onended = one.track.onmute = one.track.onunmute = one.ac.onstatechange = one.tap.onaudioprocess = null;
      one.stream.getTracks().forEach(x => x.stop()); if (one.ac.state !== 'closed') one.ac.close();
    }
    const DENY = '沒有拿到麥克風的權限。請在瀏覽器的網站設定打開麥克風，再按一次；LINE 裡面不能用的話，改用 Chrome 或 Safari';
    async function start(back) {   // back：剛剛就開著，斷線接回來或再來一局
      if (mic || busy) return;
      if (!dev()?.getUserMedia) return note('這個瀏覽器不能用麥克風。用 Chrome 或 Safari 開遊戲就可以；現在還是聽得到別人說話');
      busy = true; keep(); show(); const my = ++turn, ac = room(); ac.resume?.();   // 要在手指點下去的當下開
      let one = null, why = ''; try { one = await grab(ac); } catch (e) { why = e?.name || '?'; }
      if (my !== turn) { if (one) shut(one); return; }   // 還在問權限就離開了：答應了也不開
      busy = false; mic = one; keep();
      if (one) { mark(open, ME, 1); tell({ m: 1 }); real.forEach((_, j) => call(j)); }
      note(!one ? why === 'NotFoundError' ? '找不到麥克風' : DENY : back ? '麥克風繼續開著，全桌都聽得到你說話' : '麥克風開了，全桌都聽得到你說話' + (/\bLine\//.test(navigator.userAgent) ? '。在 LINE 裡切到別的畫面，聲音會先停，回來自動接上；用 Safari 或 Chrome 開比較不會斷' : ''));
      show();
    }
    // 麥克風還活著嗎？來電、切到別的 App、鎖螢幕、拔耳機之後，手機常常留一條沒聲音的線：圖示亮著、不報錯，但全桌聽不到。發現了就重拿，不用自己關掉再開
    // hand：系統剛放開、畫面剛回來、手指剛碰，馬上試；沒有的話越試越久：被系統拿走的最久 10 秒一次（掛掉電話要快點接回來），只是沒聲音的最久 30 秒一次；二十次還不行就等下一個 hand
    let gaps = 0;   // 有的麥克風降噪很強，沒人講話時本來就全是 0：講話中間斷斷續續出現過三次，以後就不拿安靜當故障
    function check(hand) {
      const one = mic, now = Date.now(); if (!one || busy) return;
      if (!['running', 'closed'].includes(one.ac.state)) one.ac.resume?.()?.catch?.(() => {});
      const dead = one.track.readyState === 'ended' || one.track.muted || one.cut || now - one.beat > 3000, flat = gaps < 3 && now - one.loud > 5000;
      if (!dead && !flat) { if (now - one.at > 20000) one.n = 0; return; }
      if (document.hidden && (one.track.muted || one.track.readyState === 'ended') && !one.lost) lose(one);   // 人在別的畫面、系統不准收音（LINE 裡面就是）：先跟大家說，回來自動接上
      if (one.n && !one.lost) lose(one);
      if (document.hidden || !hand && one.n > 19 || now - one.at < Math.min(dead ? 10000 : 30000, (hand ? 1500 : 2000) << one.n)) return;
      renew();
    }
    function lose(one) {   // 重拿一次還是沒聲音：老實說，別讓大家以為他開著
      one.lost = true; one.talking = false; mark(live, ME, 0); mark(open, ME, 0); tell({ m: 0 }); show();
      if (!document.hidden) note('麥克風現在沒有聲音，說句話試試。如果正在通話，掛掉後會自動接回來');
    }
    async function renew() {
      const old = mic, my = turn, n = old.n + 1; busy = true;
      if (old.talking) { mark(live, ME, 0); tell({ v: 0 }); } shut(old);
      let one = null, no = false; try { const ac = room(); ac.resume?.(); one = await grab(ac, 20000); } catch (e) { no = e?.name === 'NotAllowedError'; /* 其他的多半是還在通話，等一下再試 */ }
      if (my !== turn) { if (one) shut(one); return; }   // 等的時候自己關掉了
      if (no && old.no) { stop(); return note(DENY); }   // 連兩次都說不准：不要一直跳出來問
      busy = false; if (one) { mic = one; one.back = true; one.lost = old.lost; } else { old.at = Date.now(); old.talking = false; old.no = no; }
      mic.n = Math.min(n, 20); show();
    }
    function ready(one) {   // 重拿的麥克風真的有聲音了：對每個人重新接線
      one.back = false; if (one.lost) { one.lost = false; note('麥克風接回來了，全桌都聽得到你說話'); }
      mark(open, ME, 1); tell({ m: 1 }); real.forEach((_, j) => call(j)); show();
    }
    function stop() {
      turn++; const was = busy, one = mic; busy = false; mic = null; if (one) shut(one); keep(); if (!one) { if (was) show(); return; }
      for (const j in lines) { lines[j].pc?.close(); delete lines[j]; }
      open.delete(ME); live.delete(ME); tell({ m: 0 }); ui.changed(); show();
    }

    // ===== 聽 =====
    const ears = {}, mouths = {}, queue = {};   // 別人對我的直連；每個人固定一個 <audio>（手機只准手指碰過的那個出聲，不能一直換新的）；切成小段的聲音排到什麼時候
    const got = {}, asked = {};   // 上次真的收到他的聲音；上次請他重接
    // 大家說話的音量自己一條線（跟音樂、音效分開）：50 是原音的兩倍，100 是四倍（手機的麥克風收進來都偏小聲），後面的壓縮器把大聲的壓住：小聲的人聽得清楚，大聲的人不會爆音。
    // 直連的聲音平常由 <audio> 出聲；要放大，或手機不准網頁改 <audio> 的音量（iPhone），才改走這條線
    let out = null, knob = null, held = false, clock = -1, clockAt = 0, stuck = 0;   // held：喇叭被來電搶走
    const speaker = () => {
      if (!out) { out = new (window.AudioContext || window.webkitAudioContext)(); knob = out.createGain(); const cap = out.createDynamicsCompressor(), post = out.createGain(); for (const [k, v] of Object.entries({ threshold: -12, ratio: 20, attack: 0, knee: 12 })) cap[k].value = v; post.gain.value = 1.2; knob.connect(cap).connect(post).connect(out.destination); out.onstatechange = () => { if (out.state === 'interrupted') held = true; else if (held) { held = false; away = true; } tune(); }; tune(); }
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
    function hang(i) { const x = ears[i]; if (!x) return; x.pc.close(); x.src?.disconnect(); x.el.srcObject = null; delete ears[i]; keep(); }
    const plug = x => { try { x.src = speaker().createMediaStreamSource(x.el.srcObject); } catch { x.src = null; /* 接不上就聽 <audio> 的 */ } tune(); };
    // 換一條新的喇叭線：來電之後，舊的有時候叫不醒，或看起來在跑卻停住了
    function fresh() {
      const old = out; out = null; old.onstatechange = null; old.close(); stuck = 0; clock = -1;
      for (const i in ears) ears[i].src = null; for (const i in queue) delete queue[i];
      speaker(); for (const i in ears) if (ears[i].el.srcObject) plug(ears[i]);
    }
    const play = () => { for (const i in ears) { const { el } = ears[i]; if (el.paused && el.srcObject) el.play().catch(() => {}); } };   // 有的手機要等手指碰一下才准出聲，見 wake
    // 聽的這邊還活著嗎？
    async function listen() {
      const now = Date.now(); play();
      if (out && out.state !== 'running') out.resume?.()?.catch?.(() => {});
      else if (out && now - clockAt > 1500) { if (out.currentTime === clock) fresh(); clock = out.currentTime; clockAt = now; }
      for (const i in ears) {
        const x = ears[i]; if (x.pc.connectionState === 'failed') { hang(i); continue; }
        let n = 0; try { (await x.pc.getStats()).forEach(r => { if (r.type === 'inbound-rtp') n += r.packetsReceived || 0; }); } catch { continue; }
        if (n > (x.n || 0)) got[i] = Date.now(); x.n = n;
      }
      // 他說他正在講話，我卻五秒沒收到半點聲音：跟他打招呼，他就會對我重接
      for (const i of live) if (i !== ME && now - Math.max(got[i] || 0, since[i]) > 5000 && now - (asked[i] || 0) > 10000) { asked[i] = now; tell({ hi: 1, m: talks() }, i); }
    }
    async function answer(i, { k, o }) {
      hang(i); if (!window.RTCPeerConnection) return;
      const pc = new RTCPeerConnection(ICE), el = mouths[i] ||= new Audio(), ear = ears[i] = { k, pc, el, src: null }; el.setAttribute('playsinline', '');
      pc.ontrack = e => { if (ears[i] !== ear) return; el.srcObject = e.streams[0]; plug(ear); play(); keep(); };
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
      src.buffer = buf; src.connect(knob); src.start(queue[i]); queue[i] += buf.duration; got[i] = Date.now();
    }
    const wake = () => {   // 手指碰到畫面：手機只在這時候准我們叫醒聲音
      if (!out) { if (H.online) speaker(); } else if (out.state === 'running') stuck = 0;
      else { if (stuck && Date.now() - stuck > 1500) fresh(); stuck ||= Date.now(); out.resume?.()?.catch?.(() => {}); }
      play(); check(true);
    };
    const seeing = () => { if (!document.hidden) { wake(); tick(); } };

    // ===== 畫面 =====
    // 選角大廳只用聲音，按鈕是它自己的（最下面的 LobbyTalk），這一塊就不放上畫面
    const box = document.createElement('aside'); box.className = 'pt-talk' + (seats.length > 4 ? ' many' : '');
    box.innerHTML = '<div class="pt-talk-keys"><button type="button" data-talk="chat" aria-label="聊天室" aria-expanded="false">' + ui.img('chat') + '<i hidden></i>' + ui.img('mic', 'pt-on-air') + '</button></div>' +
      '<p class="pt-talk-note" aria-live="polite"></p>' +
      '<section class="pt-talk-box" aria-label="聊天室" hidden><header>' + (H.online ? '<button type="button" data-talk="table">這一桌<i hidden></i></button><button type="button" data-talk="hall">大廳<i hidden></i></button>' : '<b>大廳聊天室</b>') + '<button type="button" data-talk="mic"></button><button type="button" data-talk="who" aria-expanded="false">' + (H.online ? '邀請' : ui.img('people')) + '<i></i></button><button type="button" data-talk="vol" aria-label="調整音量">' + ui.img('sound') + '</button><button type="button" data-talk="chat" aria-label="收起聊天室">✕</button></header>' +
      '<div class="pt-knobs" hidden></div><ol></ol><ol hidden></ol><div class="pt-invite" hidden></div><ol class="pt-online" aria-label="其他在線玩家" hidden></ol><form><input autocomplete="off" enterkeyhint="send" aria-label="聊天訊息"><button>送出</button></form></section>';
    if (!H.lobby) document.body.append(box);
    const $ = q => box.querySelector(q), [mine, hall, crowd] = box.querySelectorAll('ol'), panel = $('section'), knobs = $('.pt-knobs'), input = $('form input'), invite = $('.pt-invite'), hint = $('.pt-talk-note'), badge = $('[data-talk=chat] i');
    const HALL = W !== window && W.document.querySelector('#chatList');   // 大廳的訊息以首頁那份為準，這裡只是照著顯示
    // 名單：暱稱、在做什麼。暱稱是別人打的字，append 只會當純文字
    const crew = all => (all?.length ? all : [0]).map(x => { const li = document.createElement('li'), b = document.createElement('b'), i = document.createElement('small'); b.append(x ? W.Q.chat.title(x) : all ? '現在只有你在線上' : '連線中…'); if (x) i.append(W.Q.chat.doing(x)); li.append(b, ...x ? [H.online && !x.p ? pull(x.id) : i] : []); return li; });
    // 邀請：房號、分享連結、點一下名單裡沒在玩的人。每個人都能邀，房主可以把中途加入關起來
    const invited = {}; let paused = 0;   // 伺服器每兩秒只收一則邀請
    function pull(id) {
      const b = document.createElement('button'), done = invited[id] > Date.now(); b.type = 'button'; b.dataset.ask = id; b.textContent = done ? '已邀請' : '邀請'; b.disabled = done || paused > Date.now() || !!H.shut; return b;
    }
    function ask() {
      const code = document.createElement('p'), num = document.createElement('b'), link = document.createElement('button'); num.textContent = H.code || ''; code.append('房號 ', num); link.type = 'button'; link.dataset.ask = 'link'; link.textContent = '分享連結';
      const row = [code, link];
      if (H.host) { const b = document.createElement('button'); b.type = 'button'; b.dataset.ask = 'shut'; b.className = H.shut ? '' : 'on'; b.setAttribute('aria-pressed', !H.shut); b.textContent = H.shut ? '中途加入：關' : '中途加入：開'; row.push(b); } else if (H.shut) { const p = document.createElement('small'); p.textContent = '房主把中途加入關起來了'; row.push(p); }
      return row;
    }
    let fade = 0, peek = '';   // peek：先不看聊天，正在看線上名單（who）或調音量（vol）
    function note(s, i) { if (H.lobby) return ui.note(s); clearTimeout(fade); hint.replaceChildren(); if (i != null) { const b = document.createElement('b'); b.textContent = ui.name(i) + '：'; hint.append(b); } hint.append(s); hint.classList.add('on'); fade = setTimeout(() => hint.classList.remove('on'), 4200); }
    function fmtAt(at) {
      const d = new Date(Number.isFinite(at) ? at : Date.now()), now = new Date();
      const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      return d.toDateString() === now.toDateString() ? hm : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hm;
    }
    const scrollEnd = el => { if (el) el.scrollTop = el.scrollHeight; };
    function line(i, s, at = Date.now()) {
      const li = document.createElement('li'), b = document.createElement('b'), tm = document.createElement('time');
      b.textContent = ui.name(i) + '：'; b.style.color = ui.color(i);
      tm.className = 'pt-chat-at'; tm.dateTime = new Date(Number.isFinite(at) ? at : Date.now()).toISOString(); tm.textContent = fmtAt(at);
      li.append(b, s, tm); mine.append(li);
      while (mine.children.length > 60) mine.firstChild.remove();
      if (!panel.hidden && tab === 'table') scrollEnd(mine);
      ui.bubble(i, s);
      if (i !== ME && (panel.hidden || tab !== 'table')) { unread++; note(s, i); show(); }
    }
    function copy() { if (HALL) { hall.replaceChildren(...[...HALL.children].map(x => document.importNode(x, true))); if (!panel.hidden && tab === 'hall') scrollEnd(hall); } }
    function show() {
      const table = tab === 'table', who = $('[data-talk=who]'), all = W.Q?.chat?.others?.(), n = all?.length ?? 0; mine.hidden = !!peek || !table; hall.hidden = !!peek || table; crowd.hidden = peek !== 'who'; invite.hidden = peek !== 'who' || !H.online; knobs.hidden = peek !== 'vol'; $('form').hidden = peek === 'vol' || peek === 'who' && H.online;
      if (peek === 'who') { crowd.replaceChildren(...crew(all)); if (H.online) invite.replaceChildren(...ask()); }
      for (const k of ['who', 'vol']) { const b = $('[data-talk=' + k + ']'); b.classList.toggle('on', peek === k); b.setAttribute('aria-expanded', peek === k); } who.setAttribute('aria-label', (H.online ? '邀請朋友加入，' : '') + '其他在線玩家 ' + n + ' 人'); who.lastElementChild.textContent = n > 99 ? '99+' : n; who.lastElementChild.hidden = !all;
      if (!panel.hidden && !peek) { if (table) unread = 0; else { hallNew = 0; W.Q?.chat?.seen?.(); } }   // 在這裡看過大廳，首頁就不用再提醒一次
      const count = (b, n) => { if (b) { b.hidden = !n; b.textContent = n > 9 ? '9+' : n; } };
      count(badge, unread + hallNew); count($('[data-talk=table] i'), unread); count($('[data-talk=hall] i'), hallNew);
      for (const b of box.querySelectorAll('[data-talk=chat]')) b.setAttribute('aria-expanded', !panel.hidden);
      for (const k of ['table', 'hall']) $('[data-talk=' + k + ']')?.classList.toggle('on', tab === k && !peek);
      const m = $('[data-talk=mic]');
      if (m) { $('.pt-talk-keys button').className = talks() ? live.has(ME) ? 'on live' : 'on' : ''; m.innerHTML = ui.img(talks() ? 'mic' : 'mic-off') + '<b>' + (talks() ? '說話中' : mic ? '接回中' : '麥克風') + '</b>'; m.className = talks() ? 'on' : mic || busy ? 'wait' : ''; m.setAttribute('aria-label', !H.online ? '麥克風，多人房才能用' : mic ? '關掉麥克風' : '打開麥克風'); m.setAttribute('aria-pressed', !!mic); }
      if (H.lobby) ui.changed();
      const named = table || W.Q?.store?.get('qsj.nick');
      input.disabled = $('form button').disabled = !named;
      input.maxLength = 80; input.placeholder = named ? '說點什麼…' : '請先到首頁設定暱稱';
    }
    const flip = () => { if (!H.online) note('現在是一個人玩，沒有人聽。開多人房一起玩，按這支麥克風全桌都聽得到'); else if (mic) { stop(); note('麥克風關了'); } else start(); };
    box.addEventListener('click', e => {
      const k = e.target.closest('[data-talk]')?.dataset.talk;
      if (k === 'chat') { panel.hidden = !panel.hidden; if (panel.hidden) { panel.classList.remove('typing', 'tight'); input.blur(); } else { hint.classList.remove('on'); copy(); if (matchMedia('(hover:hover)').matches) input.focus({ preventScroll: true }); } }
      if (k === 'table' || k === 'hall') { tab = k; peek = ''; copy(); }
      if (k === 'who' || k === 'vol') { peek = peek === k ? '' : k; if (peek === 'vol') knobs.innerHTML = ui.knobs(); }
      if (k === 'mic') flip();
      const a = e.target.closest('[data-ask]')?.dataset.ask;
      if (a === 'link') H.share?.().then(r => { if (r) note(r === 1 ? '已複製連結，貼給朋友就好' : r); });
      else if (a === 'shut') { H.setShut(!H.shut); show(); }
      else if (a && W.Q.chat.invite(+a || a, H.code)) { invited[a] = Date.now() + 10000; paused = Date.now() + 2100; show(); for (const ms of [2200, 10100]) setTimeout(() => { if (peek === 'who') show(); }, ms); }
      if (k) { show(); if ((k === 'chat' || k === 'table' || k === 'hall') && !panel.hidden && !peek) scrollEnd(tab === 'hall' ? hall : mine); }
    });
    let pvv = null; try { if (W.parent && W.parent !== W) pvv = W.parent.visualViewport || null; } catch {}
    const vv = W.visualViewport || (typeof visualViewport !== 'undefined' ? visualViewport : null);
    const viewVv = pvv || vv, vk = (typeof navigator !== 'undefined' ? navigator.virtualKeyboard : null);
    const fitKb = () => {
      const typing = panel.classList.contains('typing'), ih = innerHeight;
      let h = viewVv?.height || ih, off = viewVv?.offsetTop || 0;
      if (vv && vv.height < h) { h = vv.height; off = vv.offsetTop || 0; }
      const vkH = vk?.boundingRect?.height || 0;
      if (vkH > 0 && h >= ih - 2) h = ih - vkH;
      if (typing && matchMedia('(pointer:coarse)').matches && h >= ih - 40) h = Math.round(ih * (ih < 500 ? .36 : .48));
      box.style.setProperty('--kbOff', off + 'px');
      box.style.setProperty('--kbH', h + 'px');
      panel.classList.toggle('tight', typing && h < 210);
      if (typing) scrollEnd(tab === 'hall' ? hall : mine);
    };
    const bumpKb = () => { fitKb(); requestAnimationFrame(() => { fitKb(); scrollEnd(tab === 'hall' ? hall : mine); }); setTimeout(() => { fitKb(); scrollEnd(tab === 'hall' ? hall : mine); }, 160); setTimeout(() => { fitKb(); scrollEnd(tab === 'hall' ? hall : mine); }, 320); };
    pvv?.addEventListener('resize', fitKb); pvv?.addEventListener('scroll', fitKb);
    if (vv && vv !== pvv) { vv.addEventListener('resize', fitKb); vv.addEventListener('scroll', fitKb); }
    vk?.addEventListener('geometrychange', fitKb); addEventListener('resize', fitKb);
    $('form button').addEventListener('pointerdown', e => e.preventDefault());
    input.addEventListener('focus', () => {
      if (matchMedia('(pointer:coarse)').matches || (viewVv && viewVv.height < innerHeight * .85)) panel.classList.add('typing');
      bumpKb();
    });
    input.addEventListener('blur', () => panel.classList.remove('typing', 'tight'));
    $('form').addEventListener('submit', e => {
      e.preventDefault(); const s = input.value.trim(); if (!s) return;
      peek = '';
      if (tab === 'hall') { if (W.Q?.chat?.say?.(s)) input.value = ''; scrollEnd(hall); return show(); }
      if (Date.now() - (last.me || 0) < 700) return;   // 太快就先留著字
      const at = Date.now(); last.me = at; input.value = ''; line(ME, s.slice(0, 80), at); tell({ s });
    });
    input.addEventListener('keydown', e => { if (e.key === 'Escape') { panel.hidden = true; panel.classList.remove('typing', 'tight'); input.blur(); show(); } });
    if (HALL) { const eye = new MutationObserver(() => { if (!panel.hidden) { copy(); show(); } }); eye.observe(HALL, { childList: true }); addEventListener('pagehide', () => eye.disconnect()); }
    // 有人上線下線：開著聊天室就跟著更新。大廳的人數也是同一份
    // 大廳有人說話：沒開著大廳就亮未讀，順便在旁邊露一句
    const offMsg = H.lobby ? null : W.Q?.chat?.onMsg?.(o => { if (panel.hidden || peek || tab !== 'hall') { hallNew++; if (panel.hidden) note('大廳・' + o.n + '：' + (o.s.length > 40 ? o.s.slice(0, 40) + '…' : o.s)); } show(); });
    const offStat = W.Q?.chat?.onStat?.(() => { if (!panel.hidden) show(); });
    const TOUCH = ['pointerdown', 'touchend', 'click', 'keydown'];   // iPhone 的 pointerdown 不算「手指碰過」，touchend 和 click 才算
    for (const k of TOUCH) addEventListener(k, wake, true); document.addEventListener('visibilitychange', seeing);
    // 選角進遊戲、斷線接回來、再來一局會換一個新畫面：30 秒內還是同一間房，麥克風就接著開。自己按離開會先關掉（party-ui.js、main.js 的 leaveRoom），不會接
    const table = H.code, was = W.Q?.richMic;
    function close() { if (mic && !H.once) W.Q.richMic = { table, at: Date.now() }; stop(); W.Q.duck?.(false); for (const i in ears) hang(i); out?.close(); clearInterval(beat); offStat?.(); offMsg?.(); pvv?.removeEventListener('resize', fitKb); pvv?.removeEventListener('scroll', fitKb); if (vv && vv !== pvv) { vv.removeEventListener('resize', fitKb); vv.removeEventListener('scroll', fitKb); } vk?.removeEventListener('geometrychange', fitKb); removeEventListener('resize', fitKb); for (const k of TOUCH) removeEventListener(k, wake, true); document.removeEventListener('visibilitychange', seeing); removeEventListener('pagehide', close); }
    addEventListener('pagehide', close);
    // 選角大廳會有人進出、遊戲中會有人加入：走掉的人，那條線和標誌一起收掉
    function sit(list) { list.forEach((x, i) => { const old = real[i]; real[i] = !!x.n && i !== ME; if (!seats.includes(i)) seats.push(i); if (old && !real[i]) { lines[i]?.pc?.close(); delete lines[i]; hang(i); mark(live, i, 0); mark(open, i, 0); } }); box.classList.toggle('many', seats.length > 4); }
    if (H.online) { H.hear = hear; H.hi = () => { check(true); tell({ hi: 1, m: talks() }); }; tell({ hi: 1, m: 0 }); if (was) W.Q.richMic = null; if (was?.table === table && Date.now() - was.at < 30000) start(true); }
    show();
    return { state: i => live.has(i) ? 'live' : open.has(i) ? 'open' : '', busy: () => busy && !mic, lost: () => !!mic?.lost, note, show, stop, close, sit, flip, tune, lines, ears };
  };

  // ===== 選角大廳 =====
  // 每種遊戲的多人房都一樣：等人、選角時就能講話，按鈕在「離開房間」旁邊，底列的名牌上會亮小麥克風。
  // main.js：renderLobby 每次重畫都叫 LobbyTalk(room)，離開大廳叫 LobbyTalk()。開打時麥克風還開著，大富翁會接著開，其他遊戲就關掉。
  const CSS = '.lobbyMic{position:relative;display:inline-flex}.lobbyMic button{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;white-space:nowrap}.lobbyMic img{width:24px;height:24px;object-fit:contain}.lobbyMic .on{background:#35c46a;color:#fff}' +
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
      const on = !!talk?.state(room.you), lost = !!talk?.lost();
      key.innerHTML = '<img src="art/rich/ui-mic' + (on ? '' : '-off') + '.webp" alt="">' + (on ? '說話中' : lost ? '接回中' : '麥克風'); key.className = on ? 'on' : ''; key.disabled = !!talk?.busy(); key.setAttribute('aria-pressed', on || lost); key.setAttribute('aria-label', on || lost ? '關掉麥克風' : '打開麥克風');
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
