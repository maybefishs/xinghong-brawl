// net.js — PeerJS 薄包裝：房主 / 加入、心跳、斷線偵測。訊息一律是 JSON 字串。
window.Q = window.Q || {};
(function (Q) {
  const PREFIX = 'qsj7brawl-';
  const TIMEOUT = 5000; // 超過 5 秒沒收到任何訊息就當斷線
  let peer = null, conns = {}, hostConn = null, hb = null;

  const send = (c, m) => { try { if (c && c.open) c.send(typeof m === 'string' ? m : JSON.stringify(m)); } catch (e) { /* 斷線中 */ } };
  const NOLINK = '找到房間了，但兩台裝置的網路無法直接互連。請兩台都連同一個 Wi-Fi 再試';
  const errText = (e) => ({
    'peer-unavailable': '找不到這個房號（請確認房號，且房主停在房間畫面）',
    'negotiation-failed': NOLINK,
    'network': '網路連線失敗',
    'server-error': '配對伺服器暫時無法使用，請稍後再試',
    'browser-incompatible': '這個瀏覽器不支援連線對戰',
  }[e.type] || `連線錯誤（${e.type || e}）`);
  const needPeer = () => !!window.Peer;
  const SOFT = ['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'];   // 只影響配對伺服器的錯誤
  // 直連靠公開 STUN 找路；行動網路、嚴格路由器打不通時要靠 TURN 中繼轉送。
  // 中繼要帳號密碼：向 Q.NET.turn（Cloudflare Worker）拿 2 小時有效的臨時通行證，最多等 4 秒，拿不到就照舊只試直連。
  const STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }];
  let iceP = null, iceExp = 0, gen = 0;   // gen：每次 close() 加一，等通行證期間被關掉就不再開連線
  const opt = () => {
    const url = Q.NET && Q.NET.turn;
    if (!url) return Promise.resolve({ config: { iceServers: STUN } });
    if (!iceP || Date.now() > iceExp) {
      iceExp = Date.now() + 3600e3;   // 通行證 2 小時，1 小時就換新的
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 4000);
      iceP = fetch(url, { signal: ac.signal, cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((j) => (Array.isArray(j.iceServers) && j.iceServers.length ? j.iceServers : Promise.reject('empty')))
        .catch(() => { iceP = null; return STUN; })
        .finally(() => clearTimeout(t));
    }
    return iceP.then((ice) => ({ config: { iceServers: ice } }));
  };
  // 手機房主切去 LINE 傳房號時瀏覽器會暫停，回來後立刻重新向配對伺服器報到，別人才找得到房間
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && peer && peer.disconnected && !peer.destroyed) try { peer.reconnect(); } catch (e) { /* 下次再試 */ }
  });

  Q.net = {
    // h: { ready(code), join(conn)→slot|-1, data(slot,msg), leave(slot), error(text) }
    host(h) {
      Q.net.close();
      if (!needPeer()) return h.error('連線元件載入失敗，請確認網路後重新整理');
      const my = gen;
      opt().then((OPT) => { if (my === gen) hostWith(h, OPT); });
    },
    // h: { data(msg), close(), error(text), status(text) }
    join(code, h) {
      Q.net.close();
      if (!needPeer()) return h.error('連線元件載入失敗，請確認網路後重新整理');
      const my = gen;
      opt().then((OPT) => { if (my === gen) joinWith(code, h, OPT); });
    },
    broadcast(m) { const s = typeof m === 'string' ? m : JSON.stringify(m); for (const c of Object.values(conns)) send(c, s); },
    send(m) { send(hostConn, m); },
    close() {
      gen++; clearInterval(hb); hb = null;
      const p = peer; peer = null; conns = {}; hostConn = null;
      if (p) try { p.destroy(); } catch (e) { /* 已關閉 */ }
    },
  };

  function hostWith(h, OPT) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    peer = new Peer(PREFIX + code, OPT);
    let up = false;
    peer.on('open', () => { if (!up) h.ready(code); up = true; });
    peer.on('disconnected', () => { if (peer && up) try { peer.reconnect(); } catch (e) { /* 下次心跳再試 */ } });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && !up) return Q.net.host(h); // 房號撞到，換一個
      if (up && SOFT.includes(e.type)) return;   // 房間已開：配對伺服器斷線不影響已連上的玩家，等 disconnected 自動重連
      h.error(errText(e));
    });
    peer.on('connection', (c) => {
      c.on('open', () => {
        const slot = h.join(c);
        if (slot < 0) { send(c, { t: 'full' }); setTimeout(() => c.close(), 500); return; }
        c.slot = slot; c.last = performance.now(); conns[slot] = c;
        send(c, { t: 'you', slot });
      });
      c.on('data', (d) => {
        c.last = performance.now();
        if (c.slot == null) return;
        let m; try { m = JSON.parse(d); } catch (e) { return; }
        if (m && typeof m === 'object') h.data(c.slot, m);
      });
      c.on('close', () => drop(c));
    });
    const drop = (c) => { if (c.slot == null || conns[c.slot] !== c) return; delete conns[c.slot]; h.leave(c.slot); };
    hb = setInterval(() => {
      const now = performance.now();
      for (const c of Object.values(conns)) { if (now - c.last > TIMEOUT) { drop(c); c.close(); } else send(c, '{"t":"p"}'); }
    }, 1000);
  }

  function joinWith(code, h, OPT) {
    peer = new Peer(OPT);
    const t0 = performance.now();
    let last = t0, opened = false;
    const answered = () => { const pc = hostConn && hostConn.peerConnection; return !!(pc && pc.remoteDescription); };   // 房主有回應＝房間存在
    const fail = (t) => { Q.net.close(); h.error(t); };
    const dial = () => {
      if (!peer || opened) return;
      const c = hostConn = peer.connect(PREFIX + code, { reliable: true });
      c.on('open', () => { if (c === hostConn) { opened = true; last = performance.now(); } });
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
      const now = performance.now();
      if (opened && now - last > TIMEOUT) { Q.net.close(); h.close(); return; }
      if (!opened && now - t0 > 25000) { fail(answered() ? NOLINK : errText({ type: 'peer-unavailable' })); return; }
      send(hostConn, '{"t":"p"}');
    }, 1000);
  }
})(window.Q);
