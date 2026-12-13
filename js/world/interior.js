// world/interior.js — 星鴻物語建築與住宅室內空間：火車站大廳與月台、高鐵大廳、個人住宅、星鴻總部、建材商店、土地公廟、遊樂場、鹿港老街等。
// 進入室內時，玩家在伺服器的世界座標維持在建築門口（不改資料庫、不另增封包、多人同步不中斷）；走出門墊即回到門口。
window.Q = window.Q || {};
(function (Q) {
  const TR = Q.TRANSIT;

  function makeTrainRoom(stationId, title) {
    return {
      id: stationId,
      title,
      w: 14, h: 9,
      spawn: [7, 5.6],
      exit: [6, 8, 2, 1],
      floor: '#dcd6c8', floor2: '#cfc8b8', wall: '#3e5266', trim: '#233242',
      platform: true,
      stationId,
      solids: [
        [0, 0, 14, 2],      // 鐵軌區（不可走下軌道，在月台邊搭車）
        [1, 3, 4, 2],       // 售票處櫃台
        [10, 4, 3, 1],      // 候車長椅
      ],
      decor: [
        { k: 'rail', x: 0, y: 0, w: 14, h: 2 },
        { k: 'yellowLine', x: 0, y: 2, w: 14, h: 0.2 },
        { k: 'counter', x: 1, y: 3, w: 4, h: 2, label: '售票／時刻表' },
        { k: 'bench', x: 10, y: 4, w: 3, h: 1, label: '候車椅' },
        { k: 'gate', x: 6, y: 2, w: 2, h: 1, label: '乘車月台' },
      ],
      spots: [
        { x: 7, y: 2.6, r: 1.6, n: '月台乘車處', act: 'train_board', stationId },
        { x: 3, y: 5.4, r: 1.5, n: '售票口與時刻表', act: 'train_board_info', stationId },
        { x: 11.5, y: 5.4, r: 1.4, n: '候車長椅', act: 'rest', msg: '在月台長椅稍微休息了一下，體力完全恢復！' },
      ],
    };
  }

  const ROOMS = {
    hq: {
      id: 'hq', title: '星鴻總部辦公室', w: 14, h: 9, spawn: [7, 6.2], exit: [6, 8, 2, 1],
      floor: '#e6e0d2', floor2: '#dbd4c4', wall: '#4d6073', trim: '#293747',
      solids: [[2, 2, 4, 2], [9, 2, 3, 2], [5, 5, 4, 1]],
      decor: [
        { k: 'board', x: 5, y: 0.4, w: 4, h: 1.2, label: '星鴻公告欄' },
        { k: 'desk', x: 2, y: 2, w: 4, h: 2, label: '辦公區' },
        { k: 'coffee', x: 9, y: 2, w: 3, h: 2, label: '茶水間咖啡吧' },
        { k: 'table', x: 5, y: 5, w: 4, h: 1, label: '會議桌' },
      ],
      spots: [
        { x: 7, y: 2.3, r: 1.5, n: '星鴻公告欄', act: 'hq_board' },
        { x: 10.5, y: 4.5, r: 1.5, n: '茶水間咖啡機', act: 'buff', heal: true, speedSec: 60, msg: '喝了一杯星鴻手沖咖啡！體力回滿，移動變得更輕快（60 秒）！' },
        { x: 7, y: 6.3, r: 1.4, n: '會議長桌', act: 'say_prompt', msg: '大家都在總部集合！要不要發一句話跟夥伴打招呼？' },
      ],
    },
    shop: {
      id: 'shop', title: '建材商店', w: 12, h: 9, spawn: [6, 6.0], exit: [5, 8, 2, 1],
      floor: '#d9bc8c', floor2: '#cea974', wall: '#6e4f35', trim: '#3b2819',
      solids: [[3, 2, 6, 2], [1, 5, 2, 2], [9, 5, 2, 2]],
      decor: [
        { k: 'counter', x: 3, y: 2, w: 6, h: 2, label: '建材與載具櫃台' },
        { k: 'shelf', x: 1, y: 5, w: 2, h: 2, label: '工具架' },
        { k: 'shelf', x: 9, y: 5, w: 2, h: 2, label: '載具展示' },
      ],
      spots: [
        { x: 6, y: 4.5, r: 1.8, n: '商店櫃台（買賣／載具）', act: 'open_shop' },
        { x: 2.6, y: 6, r: 1.4, n: '工作台（合成）', act: 'open_craft' },
      ],
    },
    temple: {
      id: 'temple', title: '土地公廟正殿', w: 12, h: 9, spawn: [6, 6.0], exit: [5, 8, 2, 1],
      floor: '#b85a47', floor2: '#a64d3b', wall: '#78261d', trim: '#47150f',
      solids: [[3, 2, 6, 2]],
      decor: [
        { k: 'altar', x: 3, y: 2, w: 6, h: 2, label: '福德正神神龕' },
        { k: 'rug', x: 4, y: 4.5, w: 4, h: 2, label: '' },
      ],
      spots: [
        { x: 6, y: 4.5, r: 1.8, n: '香爐祈福求籤', act: 'temple_bless' },
      ],
    },
    arcade: {
      id: 'arcade', title: '星鴻電玩遊樂場', w: 14, h: 9, spawn: [7, 6.0], exit: [6, 8, 2, 1],
      floor: '#2b2848', floor2: '#23203d', wall: '#1a1730', trim: '#100e20',
      solids: [[2, 2, 2, 2], [6, 2, 2, 2], [10, 2, 2, 2]],
      decor: [
        { k: 'cab', x: 2, y: 2, w: 2, h: 2, col: '#ff6b6b', label: '星鴻快打' },
        { k: 'cab', x: 6, y: 2, w: 2, h: 2, col: '#ffc93c', label: '玩命關頭' },
        { k: 'cab', x: 10, y: 2, w: 2, h: 2, col: '#4fd1c5', label: '星鴻爆爆樂' },
      ],
      spots: [
        { x: 3, y: 4.5, r: 1.5, n: '星鴻快打機台', act: 'portal', to: 'brawl' },
        { x: 7, y: 4.5, r: 1.5, n: '玩命關頭機台', act: 'portal', to: 'kart' },
        { x: 11, y: 4.5, r: 1.5, n: '星鴻爆爆樂機台', act: 'portal', to: 'pop' },
      ],
    },
    hall: {
      id: 'hall', title: '榮譽殿堂', w: 12, h: 9, spawn: [6, 6.0], exit: [5, 8, 2, 1],
      floor: '#e5dcc5', floor2: '#d8ceb5', wall: '#5e503f', trim: '#2e261d',
      solids: [[2, 2, 3, 2], [7, 2, 3, 2]],
      decor: [
        { k: 'trophy', x: 2, y: 2, w: 3, h: 2, label: '榮譽排行榜' },
        { k: 'trophy', x: 7, y: 2, w: 3, h: 2, label: '成就展示牆' },
        { k: 'rug', x: 4.5, y: 4.5, w: 3, h: 3, label: '' },
      ],
      spots: [
        { x: 3.5, y: 4.5, r: 1.6, n: '查看榮譽排行榜', act: 'meta', btn: '#btnLb' },
        { x: 8.5, y: 4.5, r: 1.6, n: '查看成就紀錄', act: 'meta', btn: '#btnAchv' },
      ],
    },
    museum: {
      id: 'museum', title: '星鴻紀念館', w: 12, h: 9, spawn: [6, 6.0], exit: [5, 8, 2, 1],
      floor: '#d7e0e6', floor2: '#c8d3db', wall: '#3c4c5c', trim: '#1f2933',
      solids: [[2, 2, 3, 2], [7, 2, 3, 2]],
      decor: [
        { k: 'frame', x: 2, y: 2, w: 3, h: 2, label: '星鴻圖鑑展櫃' },
        { k: 'frame', x: 7, y: 2, w: 3, h: 2, label: '彰化回憶牆' },
      ],
      spots: [
        { x: 3.5, y: 4.5, r: 1.6, n: '打開星鴻圖鑑', act: 'meta', btn: '#btnCodex' },
        { x: 8.5, y: 4.5, r: 1.6, n: '回憶留言牆', act: 'say_prompt', msg: '這裡收藏了所有星鴻夥伴的回憶與插畫！要說句話留念嗎？' },
      ],
    },
    studio: {
      id: 'studio', title: '小米工作室', w: 12, h: 9, spawn: [6, 6.0], exit: [5, 8, 2, 1],
      floor: '#d8e8dc', floor2: '#c9dec9', wall: '#3f6356', trim: '#233b32',
      solids: [[2, 2, 4, 2], [8, 2, 2, 2]],
      decor: [
        { k: 'desk', x: 2, y: 2, w: 4, h: 2, label: '小鎮規劃圖桌' },
        { k: 'shelf', x: 8, y: 2, w: 2, h: 2, label: '工具箱' },
      ],
      spots: [
        { x: 4, y: 4.5, r: 1.7, n: '小鎮規劃圖（打開彰化地圖）', act: 'open_map' },
        { x: 9, y: 4.5, r: 1.5, n: '小米工作台（合成）', act: 'open_craft' },
      ],
    },
    home: {
      id: 'home', title: '星鴻小屋', w: 12, h: 9, spawn: [6, 6.2], exit: [5, 8, 2, 1],
      floor: '#d6ae7b', floor2: '#ca9e68', wall: '#7c5c3e', trim: '#47321f',
      solids: [[1, 2, 3, 2], [8, 2, 3, 2], [4, 5, 3, 1]],
      decor: [
        { k: 'bed', x: 1, y: 2, w: 3, h: 2, label: '床鋪' },
        { k: 'desk', x: 8, y: 2, w: 3, h: 2, label: '合成工作台' },
        { k: 'table', x: 4, y: 5, w: 3, h: 1, label: '餐桌茶點' },
        { k: 'rug', x: 4.5, y: 2.5, w: 3, h: 2, label: '' },
      ],
      spots: [
        { x: 2.5, y: 4.4, r: 1.6, n: '睡一覺（回滿體力）', act: 'rest', msg: '在溫暖的小床小睡一下，體力全部補滿了！' },
        { x: 9.5, y: 4.4, r: 1.6, n: '家用合成台', act: 'open_craft' },
        { x: 5.5, y: 6.3, r: 1.4, n: '餐桌茶點', act: 'buff', heal: true, speedSec: 45, msg: '吃了熱騰騰的家常點心！體力恢復、步伐輕盈（45 秒）！' },
      ],
    },
    hsr: {
      id: 'hsr', title: '高鐵彰化站大廳', w: 14, h: 9, spawn: [7, 6.0], exit: [6, 8, 2, 1],
      floor: '#eceef2', floor2: '#dfe4eb', wall: '#384b61', trim: '#1d2a3a',
      solids: [[1, 2, 4, 2], [9, 2, 4, 2]],
      decor: [
        { k: 'counter', x: 1, y: 2, w: 4, h: 2, label: '高鐵旅人茶水站' },
        { k: 'gate', x: 5.5, y: 1.8, w: 3, h: 1.2, label: '高鐵檢票口' },
        { k: 'counter', x: 9, y: 2, w: 4, h: 2, label: '快捷接駁服務台' },
      ],
      spots: [
        { x: 7, y: 3.3, r: 1.6, n: '高鐵檢票口', act: 'hsr_gate' },
        { x: 3, y: 4.5, r: 1.5, n: '旅人茶水補給', act: 'buff', heal: true, speedSec: 60, msg: '喝了田中好茶，體力完全恢復、獲得旅人元氣（60 秒）！' },
        { x: 11, y: 4.5, r: 1.6, n: '高鐵快捷接駁班次', act: 'bus_info', stopId: 'hsr' },
      ],
    },
    'lukang-street': {
      id: 'lukang-street', title: '鹿港老街商圈', w: 14, h: 9, spawn: [7, 6.0], exit: [6, 8, 2, 1],
      floor: '#c48367', floor2: '#b67458', wall: '#783b2b', trim: '#421d14',
      solids: [[1, 2, 4, 2], [9, 2, 4, 2]],
      decor: [
        { k: 'stall', x: 1, y: 2, w: 4, h: 2, label: '麵茶蚵仔煎老攤' },
        { k: 'stall', x: 9, y: 2, w: 4, h: 2, label: '古早手作工坊' },
        { k: 'rug', x: 5.5, y: 4, w: 3, h: 3, label: '' },
      ],
      spots: [
        { x: 3, y: 4.5, r: 1.6, n: '品嚐鹿港麵茶小吃', act: 'buff', heal: true, speedSec: 75, msg: '熱呼呼的鹿港麵茶配蚵仔煎！體力回滿，獲得老街元氣（75 秒）！' },
        { x: 11, y: 4.5, r: 1.6, n: '老街手作工作台', act: 'open_craft' },
        { x: 7, y: 2.6, r: 1.6, n: '老街公車與景點導覽', act: 'bus_info', stopId: 'lukang-street' },
      ],
    },
  };

  // 為全部台鐵車站建立可進入的室內站體＋月台
  for (const st of (TR ? TR.RAIL_STATIONS : [])) {
    ROOMS[st.id] = makeTrainRoom(st.id, st.n);
  }

  function roomFor(id, customTitle) {
    const r = ROOMS[id] || ROOMS.home;
    return customTitle ? { ...r, title: customTitle } : r;
  }

  function solid(room, x, y) {
    if (x < 0.6 || y < 1.6 || x > room.w - 0.6 || y > room.h - 0.3) {
      // 只有出口門墊可走到底緣觸發離開
      const [ex, ey, ew, eh] = room.exit;
      if (x >= ex && x <= ex + ew && y >= ey - 0.2 && y <= ey + eh) return false;
      return true;
    }
    for (const [rx, ry, rw, rh] of room.solids || []) {
      if (x >= rx && x < rx + rw && y >= ry && y < ry + rh) return true;
    }
    return false;
  }

  function atExit(room, x, y) {
    const [ex, ey, ew] = room.exit;
    return x >= ex - 0.2 && x <= ex + ew + 0.2 && y >= ey - 0.25;
  }

  function nearSpot(room, x, y) {
    let best = null, bd = 2.0;
    for (const sp of room.spots || []) {
      const d = Math.hypot(sp.x - x, sp.y - y);
      if (d <= (sp.r || 1.6) && d < bd) { bd = d; best = sp; }
    }
    return best;
  }

  function draw(ctx, room, ts, nowMs) {
    const W = room.w * ts, H = room.h * ts;
    // 外圍溫暖暗框
    ctx.fillStyle = '#181c28';
    ctx.fillRect(-ts * 4, -ts * 4, W + ts * 8, H + ts * 8);
    // 地板格紋
    for (let j = 0; j < room.h; j++) for (let i = 0; i < room.w; i++) {
      ctx.fillStyle = (i + j) % 2 ? room.floor : room.floor2;
      ctx.fillRect(i * ts, j * ts, ts, ts);
    }
    // 牆面與屋頂線
    if (!room.platform) {
      ctx.fillStyle = room.wall;
      ctx.fillRect(0, 0, W, ts * 1.7);
      ctx.fillStyle = room.trim;
      ctx.fillRect(0, 0, W, 6);
      ctx.fillRect(0, ts * 1.7 - 4, W, 4);
    }
    ctx.strokeStyle = room.trim; ctx.lineWidth = 6;
    ctx.strokeRect(0, 0, W, H);

    // 室內擺設
    for (const d of room.decor || []) {
      const x = d.x * ts, y = d.y * ts, w = d.w * ts, h = d.h * ts;
      if (d.k === 'rail') {
        ctx.fillStyle = '#5a564f'; ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#4e3926';
        for (let px = 4; px < w; px += 12) ctx.fillRect(x + px, y + 10, 6, h - 20);
        ctx.fillStyle = '#8fa0b2';
        ctx.fillRect(x, y + 16, w, 4);
        ctx.fillRect(x, y + h - 20, w, 4);
        // 顯示進站／停靠中的真實台鐵區間車
        if (TR && room.stationId) {
          const next = TR.nextAtStop(room.stationId, nowMs, 'train')[0];
          if (next && next.etaSec <= 10) {
            const p = next.atPlatform ? 0 : (next.etaSec / 10);
            const dir = next.dirLabel.includes('南下') ? 1 : -1;
            const tx = (room.w / 2 - 4) * ts - dir * p * W;
            const tw = 8 * ts, th = h - 10;
            ctx.fillStyle = '#1b263b'; ctx.fillRect(tx - 2, y + 3, tw + 4, th + 4);
            ctx.fillStyle = '#d7e3ee'; ctx.fillRect(tx, y + 5, tw, th);
            ctx.fillStyle = '#2b6cb0'; ctx.fillRect(tx, y + 5 + th * 0.55, tw, th * 0.28);
            ctx.fillStyle = '#f5a623'; ctx.fillRect(tx, y + 5 + th * 0.45, tw, 4);
            for (let wx = tx + 14; wx < tx + tw - 20; wx += 26) {
              ctx.fillStyle = '#6ec3ff'; ctx.fillRect(wx, y + 12, 16, 12);
            }
            if (next.atPlatform) {
              ctx.fillStyle = '#ffeb85'; ctx.fillRect(tx + tw / 2 - 14, y + th - 4, 28, 8);
            }
          }
        }
      } else if (d.k === 'yellowLine') {
        ctx.fillStyle = '#ffca38'; ctx.fillRect(x, y, w, 5);
      } else if (d.k === 'rug') {
        ctx.fillStyle = '#b94e48'; ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#f5d27a'; ctx.lineWidth = 3; ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
      } else if (d.k === 'bed') {
        ctx.fillStyle = '#6c4932'; ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#f5efe2'; ctx.fillRect(x + 4, y + 6, w - 8, h * 0.35);
        ctx.fillStyle = '#d9534f'; ctx.fillRect(x + 4, y + h * 0.4, w - 8, h * 0.52);
      } else if (d.k === 'altar') {
        ctx.fillStyle = '#5c1812'; ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#f5b82e'; ctx.fillRect(x + 6, y + 6, w - 12, h - 14);
        ctx.fillStyle = '#a3281d'; ctx.fillRect(x + w / 2 - 16, y + 10, 32, h - 22);
      } else if (d.k === 'cab') {
        ctx.fillStyle = '#181a2c'; ctx.fillRect(x + 2, y, w - 4, h);
        ctx.fillStyle = d.col || '#ffc93c'; ctx.fillRect(x + 6, y + 4, w - 12, h * 0.48);
        ctx.fillStyle = '#9cf5ff'; ctx.fillRect(x + 10, y + 8, w - 20, h * 0.34);
      } else if (d.k === 'coffee') {
        ctx.fillStyle = '#6c4f38'; ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#d4c3a3'; ctx.fillRect(x + 4, y + 4, w - 8, h - 10);
        ctx.fillStyle = '#333b48'; ctx.fillRect(x + 12, y + 10, 24, 24);
        ctx.fillStyle = '#ff8a5b'; ctx.fillRect(x + 18, y + 16, 12, 8);
      } else if (d.k === 'gate') {
        ctx.fillStyle = '#2f5d80'; ctx.fillRect(x, y + 4, w, h - 8);
        ctx.fillStyle = '#ffdb6e'; ctx.fillRect(x + 4, y + 8, w - 8, 5);
      } else {
        ctx.fillStyle = '#5e432d'; ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#b98d5c'; ctx.fillRect(x + 4, y + 4, w - 8, h - 10);
      }
    }

    // 出口門墊
    const [ex, ey, ew, eh] = room.exit;
    ctx.fillStyle = '#e8b954';
    ctx.fillRect(ex * ts + 4, ey * ts + 4, ew * ts - 8, eh * ts - 6);
    ctx.strokeStyle = '#23222e'; ctx.lineWidth = 2;
    ctx.strokeRect(ex * ts + 4, ey * ts + 4, ew * ts - 8, eh * ts - 6);
  }

  Q.interior = { ROOMS, roomFor, solid, atExit, nearSpot, draw };
})(window.Q);
