// net.js — 線上對戰連線：房主 / 加入、心跳、斷線偵測。訊息一律是 JSON 字串。
// 有設 Q.NET.relay（relay-worker 部署到 Cloudflare 的網址）就先走中繼：任何網路都連得上。
// 中繼連不上（沒設定、當日免費額度用完）才改用 PeerJS 兩台直連（行動網路、嚴格路由器可能打不通）。
window.Q = window.Q || {};
(function (Q) {
  const PREFIX = 'qsj7brawl-';
  const TIMEOUT = 5000;   // 超過 5 秒沒收到任何訊息就當斷線
  const WAIT = 5000;      // 中繼 5 秒內沒回應就改用直連
  let peer = null, ws = null, conns = {}, hostConn = null, hb = null, gen = 0, relayed = '';   // relayed：這次開頁在中繼上連過的房號。gen：每次 close() 加一，舊連線的事件一律不理

  const str = (m) => (typeof m === 'string' ? m : JSON.stringify(m));
  const send = (c, m) => { try { if (c && c.open) c.send(str(m)); } catch (e) { /* 斷線中 */ } };
  const NOLINK = '找到房間了，但兩台裝置的網路無法直接互連。請兩台都連同一個 Wi-Fi 再試';
  const errText = (e) => ({
    'peer-unavailable': '找不到這個房號（請確認房號，且房主停在房間畫面）',
    'negotiation-failed': NOLINK,
    'network': '網路連線失敗',
    'server-error': '配對伺服器暫時無法使用，請稍後再試',
    'browser-incompatible': '這個瀏覽器不支援連線對戰',
  }[e.type] || `連線錯誤（${e.type || e}）`);
  const SOFT = ['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'];   // 只影響配對伺服器的錯誤
  const OPT = { config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }] } };
  const newCode = () => String(1000 + Math.floor(Math.random() * 9000));
  // 自己的頁面剛睡醒（切 App、鎖螢幕、畫面卡住）：計時器晚到，不代表對方這段時間沒消息
  const napped = () => { let at = performance.now(); return () => { const now = performance.now(), slept = now - at > 2500; at = now; return slept; }; };
  const relayUrl = (code, q) => Q.NET.relay.replace(/\/$/, '') + '/r/' + code + '?' + q;
  // 中繼上的每個玩家包成跟 PeerJS 連線一樣的介面（on / send / close / open），房主後面的流程兩種共用
  // 只有多人遊玩才用到的套件（PeerJS 91 KB、房間 QR code 55 KB）：第一次要用才下載，首頁不載（BRAWL-20261217-068）。
  // 相對路徑跟著 <base>（jsDelivr @版號），Service Worker 照常快取；失敗不留快取，下次再試。
  const vendors = {};
  Q.vendor = (file, name) => window[name] ? Promise.resolve() : vendors[file] || (vendors[file] = new Promise((ok, no) => {
    const s = document.createElement('script'); s.crossOrigin = 'anonymous'; s.src = 'vendor/' + file;
    s.onload = () => (window[name] ? ok() : no(new Error(file)));
    s.onerror = () => { s.remove(); no(new Error(file)); };
    document.head.append(s);
  }).catch((e) => { delete vendors[file]; throw e; }));
  const PEERJS = 'peerjs-1.5.4.min.js', LOADFAIL = '連線元件載入失敗，請確認網路後重新整理';
  const fake = (sendRaw, closeFn) => { const L = {}; return { open: true, on(k, f) { (L[k] = L[k] || []).push(f); }, emit(k, v) { for (const f of L[k] || []) f(v); }, send: sendRaw, close: closeFn }; };

  // 手機房主切去 LINE 傳房號時瀏覽器會暫停，回來後立刻重新向配對伺服器報到，別人才找得到房間
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && peer && peer.disconnected && !peer.destroyed) try { peer.reconnect(); } catch (e) { /* 下次再試 */ }
  });

  Q.net = {
    // h: { ready(code, k), join(conn, re, 名字, 第一句)→slot|-1|訊息（先別入座，每秒再問；t:'full' 不收）, key(slot), data(slot,msg), leave(slot), error(text),
    //      link(通不通) 房主自己的線斷了／接回來、stay()→真的話房主斷線再久都一直重連 }
    // o：{ code, k, relay } 回到遊戲時沿用原房號；relay：原本開在中繼上，就只等中繼，不改直連（大家都在中繼上找他）
    host(h, o) { Q.net.close(); if (Q.NET && Q.NET.relay) relayHost(h, gen, o); else peerHost(h, o); },
    // h: { data(msg), close(why), error(text, why),   why：'host' 是房主不在，其他是斷線 status(text), hello()→第一句（回到遊戲：帶原位子＋密語）, relay 這間房開在中繼上 }
    join(code, h) { Q.net.close(); if (Q.NET && Q.NET.relay) relayJoin(code, h, gen); else peerJoin(code, h); },
    sendTo(slot, m) { send(conns[slot], m); },
    broadcast(m) {
      const s = str(m);
      if (ws && ws.host) { if (ws.readyState === 1 && (m.t === 'bye' || Object.keys(conns).length)) ws.send('*|' + s); return; }   // 中繼：送一次，中繼幫忙發給每個人
      for (const c of Object.values(conns)) send(c, s);
    },
    send(m) { send(hostConn, m); },
    onRelay: () => !!ws,
    close() {
      gen++; clearInterval(hb); hb = null;
      const p = peer, w = ws; peer = null; ws = null; conns = {}; hostConn = null;
      if (p) try { p.destroy(); } catch (e) { /* 已關閉 */ }
      if (w) try { w.close(); } catch (e) { /* 已關閉 */ }
    },
  };

  // ===== 房主：兩種連線共用的玩家處理與心跳 =====
  // 新連線先等第一句：{t:'hi', re:{slot,key}}＝回到遊戲（接回原位子）；舊版客戶端不會講，收到心跳或 1.5 秒後照新玩家處理
  function accept(h, c) {
    const take = (re, name, first) => {
      if (c.slot != null || c.dead) return;
      clearTimeout(c.tw);
      const slot = h.join(c, re, name, first);
      if (slot < 0 || slot.t === 'full') { c.dead = true; send(c, slot.t ? slot : { t: 'full' }); setTimeout(() => c.close(), 500); return; }
      if (slot.t) {   // 開打後才來：先挑位子。剛挑過就一定回；要等一下的（hold）記著他挑的
        if (!c.hi) { c.menu = ' '; return; }   // 網路慢，第一句還沒到
        const s = str(slot); if (s !== c.menu || first?.want && !slot.hold) send(c, c.menu = s);
        if (!slot.hold && c.hi) c.hi.want = '';
        return;
      }
      const old = conns[slot];
      if (old && old !== c) { old.slot = null; old.dead = true; send(old, { t: 'moved' }); setTimeout(() => { try { old.close(); } catch (e) { /* 已關閉 */ } }, 500); }   // 舊連線還沒逾時就回來了：換成新的，不算離開。那頭還活著（開了兩個分頁）就叫它別再搶
      c.slot = slot; c.last = performance.now(); conns[slot] = c;
      send(c, { t: 'you', slot, key: h.key && h.key(slot) });
      if (h.back) setTimeout(() => h.back(slot, !!re), 50);
    };
    c.on('open', () => { c.tw = setTimeout(() => take(null), 1500); });
    c.on('data', (d) => {
      c.last = performance.now();
      let m; try { m = JSON.parse(d); } catch (e) { return; }
      if (c.menu && m?.t !== 'hi') { if (c.slot == null) { send(c, '{"t":"p"}'); take(null, performance.now() - c.hiT < 12000 && typeof c.hi?.n === 'string' ? c.hi.n : '', c.hi); } if (c.slot == null || m?.t === 'p') return; }   // 還在挑位子
      if (c.slot == null) { const hi = m?.t === 'hi' ? m : undefined; if (hi) { c.hi = m; c.hiT ??= performance.now(); } take(hi?.re && typeof m.re === 'object' ? m.re : null, typeof hi?.n === 'string' ? m.n : '', hi); if (c.slot == null || hi) return; }
      if (m && typeof m === 'object') h.data(c.slot, m);
    });
    c.on('close', () => { clearTimeout(c.tw); drop(h, c); });
  }
  function drop(h, c) { if (c.slot == null || conns[c.slot] !== c) return; delete conns[c.slot]; h.leave(c.slot); }
  function hostBeat(h, relink) {
    clearInterval(hb);
    const slept = napped();
    hb = setInterval(() => {
      const now = performance.now(), off = slept() || ws && ws.readyState !== 1, all = Object.values(conns);
      if (off) return all.forEach((c) => { c.last = now; });   // 我自己剛睡醒、我自己的線斷了：沒聽到不能怪別人，重新算
      const mute = all.filter((c) => now - c.last > TIMEOUT);
      if (mute.length && mute.length === all.length) relink?.();   // 每個人都沒消息：多半是我的線死了，但瀏覽器還不知道
      for (const c of all) { if (mute.includes(c)) { drop(h, c); c.close(); } else send(c, '{"t":"p"}'); }
    }, 1000);
  }

  // ===== 中繼 =====
  function relayHost(h, my, o) {
    const R = { code: o?.code || newCode(), k: o?.k || Math.random().toString(36).slice(2), cs: {}, up: false, lost: 0 };
    const toPeer = () => { ws = null; peerHost(h, o); };   // 中繼不能用：改開直連房間
    const connect = () => {
      if (my !== gen) return;
      const w = ws = new WebSocket(relayUrl(R.code, 'as=host&k=' + R.k)); w.host = true;
      if (!R.up) setTimeout(() => { if (w === ws && !R.up && my === gen) { try { w.close(); } catch (e) { /* 已關閉 */ } if (!o?.relay) toPeer(); } }, WAIT);
      w.onmessage = (e) => {
        if (w !== ws) return;
        const s = String(e.data);
        if (s === 'ok') { R.lost = 0; if (!R.up) { R.up = true; h.ready(R.code, R.k); } else h.link?.(true); return; }
        const bar = s.indexOf('|'), id = +s.slice(1, bar < 0 ? s.length : bar);
        if (s[0] === 'o') {
          const c = R.cs[id] = fake((m) => { if (R.cs[id] === c && ws && ws.readyState === 1) ws.send(id + '|' + m); },
            () => { c.open = false; if (R.cs[id] !== c) return; delete R.cs[id]; if (ws && ws.readyState === 1) ws.send('k' + id); });   // 編號會重複用：後來的人接手這個編號了，就不能再踢
          accept(h, c); c.emit('open');
        } else if (s[0] === 'd') { const c = R.cs[id]; if (c) c.emit('data', s.slice(bar + 1)); }
        else if (s[0] === 'c') { const c = R.cs[id]; delete R.cs[id]; if (c) { c.open = false; c.emit('close'); } }
      };
      w.onclose = (e) => {
        if (w !== ws || my !== gen) return;
        if (e.code === 4002) { Q.net.close(); return h.error('這個房間已經在另一個分頁接著玩了'); }   // 同一個房主在別處重開：讓給新的，不然兩邊會一直互搶
        if (!R.up && e.code === 4001) { R.code = newCode(); return connect(); }   // 房號撞到換一個
        if (!R.up && !o?.relay) return toPeer();   // 其他失敗改直連
        if (R.up) h.link?.(false);
        if (++R.lost > 15 && !(R.up && h.stay?.())) { Q.net.close(); return h.error('與中繼伺服器的連線中斷了'); }   // 房主網路斷了：每 2 秒重連，30 秒都不行才放棄
        setTimeout(connect, R.lost > 1 ? 2000 : 300);
      };
    };
    connect(); hostBeat(h, () => { const w = ws; if (!R.up || !w) return; h.link?.(false); connect(); try { w.close(); } catch (e) { /* 已關閉 */ } });
  }
  function relayJoin(code, h, my) {
    const w = ws = new WebSocket(relayUrl(code, 'as=join'));
    let opened = false, heard = false, last = performance.now();
    const known = relayed === code || h.relay, slept = napped();   // known：這間房確定開在中繼上，不用去試直連
    const c = hostConn = fake((m) => { if (w.readyState === 1) w.send(m); }, () => w.close()); c.open = false;
    const toPeer = () => { if (w !== ws || my !== gen) return; if (known) { Q.net.close(); return h.error(errText({ type: 'network' })); } ws = null; hostConn = null; try { w.close(); } catch (e) { /* 已關閉 */ } peerJoin(code, h); };
    setTimeout(() => { if (!opened) toPeer(); }, WAIT);
    w.onmessage = (e) => {
      if (w !== ws) return;
      const s = String(e.data);
      if (s === 'ok' || s === '{"t":"p"}') last = performance.now();   // 只認房主每秒報的平安：房主重開房間後，舊連線還是收得到他發給大家的話，但他已經不認得我了
      if (s[0] === '{') heard = true;
      if (s === 'ok') { opened = c.open = true; relayed = code; if (h.hello) send(c, h.hello()); return; }
      let m; try { m = JSON.parse(s); } catch (x) { return; }
      if (m && typeof m === 'object' && m.t !== 'p') h.data(m);
    };
    w.onclose = (e) => {
      if (w !== ws || my !== gen) return;
      if (!opened && e.code === 4004 && known) { Q.net.close(); return h.error(errText({ type: 'peer-unavailable' }), 'host'); }   // 剛剛還在中繼上的房間不見了＝房主正在重開：不去試直連（要空等 25 秒），讓上層過 3 秒再問一次
      if (!opened) return toPeer();   // 這個房號不在中繼上（房主用直連開房）或中繼連不上：改用直連找
      Q.net.close(); h.close();
    };
    hb = setInterval(() => {
      const now = performance.now(); if (slept()) last = Math.max(last, now - TIMEOUT / 2);   // 剛睡醒：再聽兩秒半
      if (opened && now - last > TIMEOUT) { Q.net.close(); h.close(heard ? '' : 'host'); return; }   // 中繼接上了，房主卻一句話都沒有：他的頁面睡著了
      send(hostConn, '{"t":"p"}');
    }, 1000);
  }

  // ===== PeerJS 直連 =====
  function peerHost(h, o, tries = 0) {
    if (!window.Peer) { const my = gen; return Q.vendor(PEERJS, 'Peer').then(() => { if (my === gen) peerHost(h, o, tries); }, () => { if (my === gen) h.error(LOADFAIL); }); }
    const code = o?.code || newCode(), my = gen;
    peer = new Peer(PREFIX + code, OPT);
    let up = false;
    peer.on('open', () => { if (!up) h.ready(code, o?.k); up = true; });
    peer.on('disconnected', () => { if (peer && up) try { peer.reconnect(); } catch (e) { /* 下次心跳再試 */ } });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && !up) {
        try { peer.destroy(); } catch (x) { /* 已關閉 */ }
        if (o?.code && tries < 10) return setTimeout(() => { if (my === gen) peerHost(h, o, tries + 1); }, 2000);   // 回到遊戲：舊連線還佔著原房號，20 秒內等它放掉
        return peerHost(h);   // 房號撞到：換一個
      }
      if (up && SOFT.includes(e.type)) return;   // 房間已開：配對伺服器斷線不影響已連上的玩家，等 disconnected 自動重連
      h.error(errText(e));
    });
    peer.on('connection', (c) => accept(h, c));
    hostBeat(h);
  }
  function peerJoin(code, h) {
    if (!window.Peer) { const my = gen; return Q.vendor(PEERJS, 'Peer').then(() => { if (my === gen) peerJoin(code, h); }, () => { if (my === gen) h.error(LOADFAIL); }); }
    clearInterval(hb);
    peer = new Peer(OPT);
    const t0 = performance.now(), slept = napped();
    let last = t0, opened = false, dialed = t0;
    const answered = () => { const pc = hostConn && hostConn.peerConnection; return !!(pc && pc.remoteDescription); };   // 房主有回應＝房間存在
    const fail = (t) => { Q.net.close(); h.error(t); };
    const dial = () => {
      if (!peer || opened) return;
      dialed = performance.now();
      const c = hostConn = peer.connect(PREFIX + code, { reliable: true });
      c.on('open', () => { if (c === hostConn) { opened = true; last = performance.now(); if (h.hello) send(c, h.hello()); } });
      c.on('data', (d) => { if (c !== hostConn) return; last = performance.now(); let m; try { m = JSON.parse(d); } catch (e) { return; } if (m && typeof m === 'object' && m.t !== 'p') h.data(m); });
      c.on('close', () => { if (peer && c === hostConn && opened) h.close(); });
      c.on('error', () => { if (peer && c === hostConn && !opened) fail(NOLINK); });   // 找到房主但打不通（ICE 失敗）
    };
    peer.on('open', dial);
    peer.on('error', (e) => {
      if (opened && SOFT.includes(e.type)) return;   // 已連上房主後，配對伺服器的錯誤不影響對戰
      // 房主可能剛好切去別的 App 傳房號：20 秒內每 2 秒重找一次
      if (e.type === 'peer-unavailable' && !opened && performance.now() - t0 < 20000) { h.status('還找不到房間，重試中…（請房主回到遊戲畫面）'); setTimeout(dial, 2000); return; }
      fail(errText(e));
    });
    hb = setInterval(() => {
      const now = performance.now(); if (slept()) last = Math.max(last, now - TIMEOUT / 2);
      if (opened && now - last > TIMEOUT) { Q.net.close(); h.close(); return; }
      if (!opened && peer?.open && now - dialed > 5000 && !answered()) dial();   // 房主剛好在重開，撥過去的那一通會石沉大海：再撥
      if (!opened && now - t0 > 25000) { fail(answered() ? NOLINK : errText({ type: 'peer-unavailable' })); return; }
      send(hostConn, '{"t":"p"}');
    }, 1000);
  }
})(window.Q);
