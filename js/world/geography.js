// 公共地標、跨河橋梁、台鐵軌道與幹道圖層。地表、權限、碰撞、區域仍由 WR 與伺服器決定。
(function (Q) {
  const M = Q.TOWN_MAP, R = Q.WR, CH = R.CH, TR = Q.TRANSIT;
  const site = k => M.buildings.find(b => b.k === k);
  const stop = M.props.find(p => p.k === 'lamp' && p.x === 10 && p.y === 16);
  const oldStreet = R.PLACES.find(p => p.id === 'lukang');
  const landmarks = [
    { ...site('site1'), id: 'tra', n: '彰化火車站', area: '彰化市', enter: 'tra', note: '台鐵縱貫線山海線交會大站。可進站候車、看時刻表並直接搭火車暢遊彰化各站。' },
    { id: 'bus', n: '彰化客運', area: '彰化市', x: stop.x, y: stop.y, w: 1, h: 1, note: '彰化客運總站。6900 鹿港線、6904 和美線、6906 伸港線、6912 員林高鐵線、6916 溪湖線定時發車經過！' },
    { id: 'minsheng', n: '民生地下道', area: '彰化市', x: 23, y: 3, w: 2, h: 8, ground: true, note: '穿過台鐵鐵路下方的立體地下道，免等平交道直通北側幹道與大肚溪橋。' },
    { ...site('site2'), id: 'buddha', n: '八卦山大佛', area: '彰化市', note: '登上八卦山大佛參拜眺望，可驅散大範圍彰化平原迷霧並獲得精力庇佑！' },
    { id: 'lukang-street', n: '鹿港老街', area: '鹿港鎮', x: oldStreet.x + 2, y: oldStreet.y - 1, w: 5, h: 1, enter: 'lukang-street', note: '紅磚古厝與美食老街！可走進老街品嚐麵茶蚵仔煎回滿體力、拿旅遊元氣。' },
    { id: 'hsr', n: '高鐵彰化站', area: '田中鎮', x: 45, y: 177, w: 5, h: 1, enter: 'hsr', note: '田中站區高鐵大廳！可進站休息回血、查班次並搭乘高鐵快捷接駁車。' },
    // 彰化縱貫線沿線主要火車站（位於 OLD 建地區外，不覆蓋任何玩家土地）
    { id: 'tra_yuanlin', n: '員林火車站', area: '員林市', x: 56, y: 108, w: 3, h: 1, icon: 'tra.svg', enter: 'tra_yuanlin', door: [56, 110], note: '員林市中心大站，可進站候車並搭乘南北向台鐵區間車。' },
    { id: 'tra_tianzhong', n: '田中火車站', area: '田中鎮', x: 56, y: 176, w: 3, h: 1, icon: 'tra.svg', enter: 'tra_tianzhong', door: [56, 178], note: '台鐵田中站，鄰近高鐵彰化站，可進站搭火車往返彰化與二水。' },
    { id: 'tra_ershui', n: '二水火車站', area: '二水鄉', x: 96, y: 210, w: 3, h: 1, icon: 'tra.svg', enter: 'tra_ershui', door: [96, 212], note: '縱貫線與集集線交會站，可進站搭乘北上區間車返回彰化。' },
    // 省道加油站與彰化在地特色地標（全數位於 OLD 建地區外，具實際效果或可進入室內）
    { id: 'gas_yuanlin', n: '員林台1加油站', area: '員林市', x: 50, y: 108, w: 3, h: 1, icon: 'gas.png', door: [51, 109], note: '台1線省道補給加油站！可免費加油保養載具、回滿體力並獲得滿油順行加速。' },
    { id: 'gas_lukang', n: '鹿港台17加油站', area: '鹿港鎮', x: -82, y: 14, w: 3, h: 1, icon: 'gas.png', door: [-81, 15], note: '西濱台17線鹿港補給站！免費加油保養、回滿體力並獲得順行加速。' },
    { id: 'gas_shengang', n: '伸港中彰加油站', area: '伸港鄉', x: -55, y: -66, w: 3, h: 1, icon: 'gas.png', door: [-54, -65], note: '中彰大橋南端伸港補給站！過橋前先免費加油保養並確認往台中方向路況。' },
    { id: 'lighthouse', n: '王功漁港燈塔', area: '芳苑鄉', x: -172, y: 152, w: 2, h: 1, icon: 'lighthouse.png', door: [-171, 153], note: '芳苑王功黑白條紋燈塔！登塔遠眺台灣海峽可驅散西海岸大範圍迷霧並恢復體力。' },
    { id: 'sugar_factory', n: '溪湖糖廠', area: '溪湖鎮', x: -38, y: 110, w: 3, h: 1, icon: 'sugar-factory.png', enter: 'sugar_factory', door: [-37, 111], note: '百年溪湖糖廠與五分車園區！可進入糖廠販賣部吃免費枝仔冰回血加速。' },
    { id: 'flower_garden', n: '田尾公路花園', area: '田尾鄉', x: 35, y: 159, w: 3, h: 1, icon: 'flower-garden.png', door: [36, 160], note: '花卉之鄉田尾公路花園！賞花散步可回滿體力並獲得花香元氣加速。' },
    { id: 'daodong', n: '和美道東書院', area: '和美鎮', x: -42, y: -60, w: 3, h: 1, icon: 'daodong.png', enter: 'daodong', door: [-41, -59], note: '彰化國定古蹟道東書院！可步入書院講堂靜心休憩回滿體力、查看彰化全縣風土。' },
  ].map(b => ({ ...b, act: 'landmark', state: 'open', img: b.icon || (b.id + '.svg'),
    door: b.door || [b.x + Math.floor(b.w / 2), b.y + b.h] }));
  const buildings = M.buildings.filter(b => !landmarks.some(l => l.k === b.k)).concat(landmarks);
  const props = M.props.filter(p => p !== stop);
  const places = landmarks.map(b => ({id: b.id, n: b.n, area: b.area, img: b.img, x: b.door[0], y: b.door[1]}));

  // 只建立幹道附近區塊的索引。精細地面與兩種地圖使用同一組中心線和路肩。
  const chunks = new Map(), cells = new Map();
  const key = (x, y) => x * 65536 + y;
  const centerOf = (x,y) => [x + (x === 23 && y >= -3 && y <= 38 ? 1 : .5), y + (y === 17 ? 1 : .5)];
  for (const [name, points] of Q.highways) {
    const road = { name, points, main: name.startsWith('台') };
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i-1], [u, v] = points[i];
      const n = Math.max(Math.abs(u-x), Math.abs(v-y));
      for (let j = 0; j <= n; j++) {
        const a = x + Math.sign(u-x)*j, b = y + Math.sign(v-y)*j;
        const [mx,my] = centerOf(a,b);
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
          const tx = a + dx, ty = b + dy, k = key(tx,ty), index = key(...R.chunkOf(tx,ty));
          if (!chunks.has(index)) chunks.set(index, new Set());
          chunks.get(index).add(road);
          if (Math.hypot(tx+.5-mx, ty+.5-my) > (road.main ? 1.125 : 1)) continue;
          const center = !(dx || dy), prev = cells.get(k);
          if (!prev || (center && !prev.center) || (center === prev.center && road.main && !prev.road.main))
            cells.set(k, { road, center });
        }
      }
    }
  }
  function clear(w, x, y) {
    return (!R.inTown(x,y) || R.baseTile(x,y) === R.T.dirt) && !w.lot(...R.lotOf(x,y)) &&
      !w.tiles.has(x+','+y) && !w.solid(x,y) && !R.nodeAt(x,y) && !R.mobAt(x,y);
  }
  function at(w, x, y) {
    const cell = cells.get(key(x,y));
    return cell && clear(w,x,y) ? cell.road : null;
  }

  // 台鐵軌道路段繪製（枕木＋雙鋼軌＋石碴路基）
  function drawRailPath(g, pts, ts) {
    if (!pts || pts.length < 2) return;
    g.save();
    g.lineJoin = 'round'; g.lineCap = 'butt';
    const path = new Path2D();
    path.moveTo((pts[0][0] + 0.5) * ts, (pts[0][1] + 0.5) * ts);
    for (let i = 1; i < pts.length; i++) path.lineTo((pts[i][0] + 0.5) * ts, (pts[i][1] + 0.5) * ts);
    // 碎石路基
    g.strokeStyle = 'rgba(130, 122, 108, 0.85)'; g.lineWidth = 22; g.stroke(path);
    // 枕木（虛線模擬）
    g.strokeStyle = '#5c4128'; g.lineWidth = 16; g.setLineDash([4, 6]); g.stroke(path);
    // 雙鋼軌
    g.setLineDash([]);
    g.strokeStyle = '#33404f'; g.lineWidth = 10; g.stroke(path);
    g.strokeStyle = '#9aa8b8'; g.lineWidth = 8; g.stroke(path);
    g.strokeStyle = '#5a5042'; g.lineWidth = 4; g.stroke(path);
    g.restore();
  }

  // 大肚溪跨河橋梁繪製（橋墩、橋面、兩側護欄、鐵路鋼桁架）
  function paintBridges(g, cx, cy, ts) {
    const x0 = cx * CH, y0 = cy * CH, x1 = x0 + CH, y1 = y0 + CH;
    for (const b of R.BRIDGES || []) {
      const sp = R.bridgeSpan(b);
      if (b.x + b.w <= x0 - 1 || b.x >= x1 + 1 || sp.y1 < y0 - 1 || sp.y0 > y1 + 1) continue;
      const bx = b.x * ts, by = sp.y0 * ts, bw = b.w * ts, bh = (sp.y1 - sp.y0 + 1) * ts;
      g.save();
      g.translate(-x0 * ts, -y0 * ts);
      // 橋墩陰影
      g.fillStyle = 'rgba(16, 28, 46, 0.35)';
      g.fillRect(bx - 4, by, bw + 8, bh);
      if (b.rail) {
        // 鐵路鋼桁架橋
        g.fillStyle = '#4c5b6e'; g.fillRect(bx + 2, by, bw - 4, bh);
        g.fillStyle = '#2d3a4a';
        for (let py = sp.y0; py <= sp.y1; py++) {
          g.fillRect(bx + 2, py * ts, 5, ts);
          g.fillRect(bx + bw - 7, py * ts, 5, ts);
          g.fillRect(bx + 2, py * ts + 14, bw - 4, 3);
        }
      } else {
        // 道路跨河大橋
        g.fillStyle = '#d8ccb2'; g.fillRect(bx - 2, by, bw + 4, bh);
        g.fillStyle = '#536073'; g.fillRect(bx + 3, by, bw - 6, bh);
        g.fillStyle = '#8b99a8';
        for (let py = sp.y0; py <= sp.y1; py++) {
          g.fillRect(bx - 2, py * ts + 2, 5, ts - 4);
          g.fillRect(bx + bw - 3, py * ts + 2, 5, ts - 4);
        }
        g.strokeStyle = '#ffdc6d'; g.lineWidth = 3; g.setLineDash([12, 10]);
        g.beginPath(); g.moveTo(bx + bw / 2, by); g.lineTo(bx + bw / 2, by + bh); g.stroke();
        // 北端台中交界警示線
        g.setLineDash([]);
        g.fillStyle = '#f5a623'; g.fillRect(bx + 2, by, bw - 4, 6);
        g.fillStyle = '#1f2636';
        for (let sx = bx + 2; sx < bx + bw - 4; sx += 12) g.fillRect(sx, by, 6, 6);
      }
      g.restore();
    }
  }

  function paint(g, w, cx, cy, ts) {
    const roads = chunks.get(key(cx,cy));
    const x = cx * CH, y = cy * CH;
    if (roads) {
      g.save();
      g.translate(-x*ts, -y*ts);
      g.beginPath();
      for (let i=x; i<x+CH; i++) for (let j=y; j<y+CH; j++)
        if (clear(w,i,j)) g.rect(i*ts,j*ts,ts,ts);
      g.clip();
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (const r of roads) {
        if (!r.path) {
          r.path = new Path2D();
          const xy = r.points.map(([u,v]) => centerOf(u,v).map(c => c*ts));
          r.path.moveTo(...xy[0]);
          for (let i=1; i<xy.length-1; i++) {
            const [a,b] = xy[i], [x0,y0] = xy[i-1], [x1,y1] = xy[i+1];
            const m = Math.min(.5, ts*.5 / Math.hypot(a-x0,b-y0));
            const n = Math.min(.5, ts*.5 / Math.hypot(a-x1,b-y1));
            r.path.lineTo(a + (x0-a)*m, b + (y0-b)*m);
            r.path.quadraticCurveTo(a,b,a + (x1-a)*n,b + (y1-b)*n);
          }
          r.path.lineTo(...xy[xy.length-1]);
        }
      }
      // 先畫所有路肩再鋪柏油，讓交會處連通。虛線從路頭起算，跨區塊不跳動。
      for (const [width, color] of [[72,'#605742'],[68,'#ccbc95'],[60,'#414b5a'],[52,'#fff0cb'],[48,'#596478'],[40,'#626e81']]) {
        g.strokeStyle = color;
        for (const r of roads) { g.lineWidth = width - (r.main ? 0 : 8); g.stroke(r.path); }
      }
      g.lineCap = 'butt'; g.setLineDash([16,16]); g.lineWidth = 3;
      for (const r of roads) { g.strokeStyle = r.main ? '#ffdc6d' : '#e7eddc'; g.stroke(r.path); }
      g.restore();
    }
    paintBridges(g, cx, cy, ts);
    if (TR) {
      g.save();
      g.translate(-x * ts, -y * ts);
      drawRailPath(g, TR.RAIL_MAIN, ts);
      drawRailPath(g, TR.RAIL_JIJI, ts);
      g.restore();
    }
  }
  Q.geography = { buildings, props, places, landmarks, at, paint };
})(window.Q);
