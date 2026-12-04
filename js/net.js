// net.js — PeerJS 薄包裝：房主 / 加入、心跳、斷線偵測。訊息一律是 JSON 字串。
window.Q = window.Q || {};
(function (Q) {
  const PREFIX = 'qsj7brawl-';
  const TIMEOUT = 5000; // 超過 5 秒沒收到任何訊息就當斷線
  let peer = null, conns = {}, hostConn = null, hb = null;

  const send = (c, m) => { try { if (c && c.open) c.send(typeof m === 'string' ? m : JSON.stringify(m)); } catch (e) { /* 斷線中 */ } };
  const errText = (e) => ({
    'peer-unavailable': '找不到這個房號',
    'network': '網路連線失敗',
    'server-error': '配對伺服器暫時無法使用，請稍後再試',
    'browser-incompatible': '這個瀏覽器不支援連線對戰',
  }[e.type] || `連線錯誤（${e.type || e}）`);
  const needPeer = () => !!window.Peer;
  const SOFT = ['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'];   // 只影響配對伺服器的錯誤

  Q.net = {
    // h: { ready(code), join(conn)→slot|-1, data(slot,msg), leave(slot), error(text) }
    host(h) {
      Q.net.close();
      if (!needPeer()) return h.error('連線元件載入失敗，請確認網路後重新整理');
      const code = String(1000 + Math.floor(Math.random() * 9000));
      peer = new Peer(PREFIX + code);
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
    },
    // h: { data(msg), close(), error(text) }
    join(code, h) {
      Q.net.close();
      if (!needPeer()) return h.error('連線元件載入失敗，請確認網路後重新整理');
      peer = new Peer();
      let last = performance.now(), opened = false;
      peer.on('open', () => {
        hostConn = peer.connect(PREFIX + code, { reliable: true });
        hostConn.on('open', () => { opened = true; last = performance.now(); });
        hostConn.on('data', (d) => { last = performance.now(); let m; try { m = JSON.parse(d); } catch (e) { return; } if (m && typeof m === 'object' && m.t !== 'p') h.data(m); });
        hostConn.on('close', () => { if (peer) h.close(); });
      });
      peer.on('error', (e) => { if (opened && SOFT.includes(e.type)) return; h.error(errText(e)); });   // 已連上房主後，配對伺服器的錯誤不影響對戰
      hb = setInterval(() => {
        if (opened && performance.now() - last > TIMEOUT) { Q.net.close(); h.close(); return; }
        if (!opened && performance.now() - last > 10000) { Q.net.close(); h.error('連線逾時，請確認房號'); return; }
        send(hostConn, '{"t":"p"}');
      }, 1000);
    },
    broadcast(m) { const s = typeof m === 'string' ? m : JSON.stringify(m); for (const c of Object.values(conns)) send(c, s); },
    send(m) { send(hostConn, m); },
    close() {
      clearInterval(hb); hb = null;
      const p = peer; peer = null; conns = {}; hostConn = null;
      if (p) try { p.destroy(); } catch (e) { /* 已關閉 */ }
    },
  };
})(window.Q);
