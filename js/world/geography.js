// 公共地標與幹道圖層。地表、權限、碰撞、區域仍由 WR 與伺服器決定。
(function (Q) {
  const M = Q.TOWN_MAP, R = Q.WR, CH = R.CH;
  const site = k => M.buildings.find(b => b.k === k);
  const stop = M.props.find(p => p.k === 'lamp' && p.x === 10 && p.y === 16);
  const oldStreet = R.PLACES.find(p => p.id === 'lukang');
  const landmarks = [
    { ...site('site1'), id: 'tra', n: '彰化火車站', area: '彰化市', note: '三民路站前廣場。往東走到北側大道，就能找到民生地下道。' },
    { id: 'bus', n: '彰化客運', area: '彰化市', x: stop.x, y: stop.y, w: 1, h: 1, note: '中正路一段的彰化站。從這裡往西，經鹿港聯絡道可到鹿港老街。' },
    { id: 'minsheng', n: '民生地下道', area: '彰化市', x: 23, y: 3, w: 2, h: 8, ground: true, note: '沿北側大道直走，穿過鐵路下方的汽機車分道，出鎮後接北行幹道。' },
    { ...site('site2'), id: 'buddha', n: '八卦山大佛', area: '彰化市', note: '大佛坐落在彰化市東側的八卦山。從山上向西望，整片彰化平原就在眼前。' },
    { id: 'lukang-street', n: '鹿港老街', area: '鹿港鎮', x: oldStreet.x + 2, y: oldStreet.y - 1, w: 5, h: 1, note: '沿瑤林街和埔頭街漫步，紅磚街屋、騎樓和窄巷都是老鹿港的風景。' },
    { id: 'hsr', n: '高鐵彰化站', area: '田中鎮', x: 45, y: 177, w: 5, h: 1, note: '田中鎮站區路二段。往西走是北斗，往東可經田中到二水。' },
  ].map(b => ({ ...b, act: 'landmark', state: 'open', img: b.id + '.svg',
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
  function paint(g, w, cx, cy, ts) {
    const roads = chunks.get(key(cx,cy));
    if (!roads) return;
    const x = cx * CH, y = cy * CH;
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
  Q.geography = { buildings, props, places, landmarks, at, paint };
})(window.Q);
