// 星鴻物語用戶端。地圖以格為單位，世界邊界可切過一個區塊。
(function (Q) {
  function grid(b, size) {
    const x0 = Math.floor(b.x0 / size), y0 = Math.floor(b.y0 / size);
    const x1 = Math.ceil(b.x1 / size), y1 = Math.ceil(b.y1 / size);
    const width = x1 - x0, count = width * (y1 - y0);
    const index = (x, y) => x < x0 || x >= x1 || y < y0 || y >= y1 ? -1 : (y - y0) * width + x - x0;
    function fog(data, legacy = false) {
      const bytes = new Uint8Array(Math.ceil(count / 8));
      function has(x, y) {
        const i = index(x, y);
        return i >= 0 && !!(bytes[i >> 3] & (1 << (i & 7)));
      }
      function add(x, y) {
        const i = index(x, y);
        if (i < 0 || has(x, y)) return false;
        bytes[i >> 3] |= 1 << (i & 7);
        return true;
      }
      if (legacy) {
        // 1213d 舊檔依「格數除以區塊長」編碼後截斷。用舊座標解碼，保留原檔供回退。
        for (let y = Math.ceil(b.y0 / size); y < y1; y++) for (let x = Math.ceil(b.x0 / size); x < x1; x++) {
          const i = Math.floor((y - b.y0 / size) * ((b.x1 - b.x0) / size) + (x - b.x0 / size));
          if (data[i >> 3] & (1 << (i & 7))) add(x, y);
        }
      } else if (data) bytes.set(data.subarray(0, bytes.length));
      return { bytes, has, add };
    }
    return { x0, y0, x1, y1, count, index, fog };
  }

  function requests() {
    // 未送的區塊不留紀錄。已送未回覆記下重試時間，收到快照後本次連線不用再問。
    const retryAt = new Map(), maxBatch = 16;
    function send(cells, now, transmit) {
      const need = cells.filter(([x,y]) => (retryAt.get(x + ',' + y) ?? 0) <= now);
      for (let i = 0; i < need.length; i += maxBatch) {
        const batch = need.slice(i, i + maxBatch);
        transmit(batch);
        for (const cell of batch) retryAt.set(cell.join(','), now + 4000);
      }
    }
    return { send, received: (x, y) => retryAt.set(x + ',' + y, Infinity), clear: () => retryAt.clear() };
  }
  Q.regions = { grid, requests };
})(window.Q);
