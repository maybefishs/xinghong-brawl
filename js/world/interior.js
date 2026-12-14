// world/interior.js — 星鴻物語建築與住宅室內空間：使用既有高細節 16-bit 像素地板、帶窗牆面與家具素材（build1／furn2／town）。
// 進入室內時，玩家在伺服器的世界座標維持在建築門口（不改資料庫、不另增封包、多人同步不中斷）；走出門墊即回到門口。
window.Q = window.Q || {};
(function (Q) {
  const TR = Q.TRANSIT;
  const IMGS = {};
  const img = (p) => IMGS[p] || (IMGS[p] = (() => { const i = new Image(); i.src = p; return i; })());
  const ok = (i) => i && i.complete && i.naturalWidth > 0;

  // 既有高細節像素圖路徑對照（均已通過 artkit 驗證）
  const TEX = {
    floor_wood: 'art/world/build1/floor_wood.png',
    floor_tile: 'art/world/build1/floor_tile.png',
    floor_stone: 'art/world/build1/floor_stone.png',
    carpet_red: 'art/world/build1/carpet_red.png',
    rug_blue: 'art/world/furn2/rug_blue.png',
    wall_wood: 'art/world/build1/wall_wood.png',
    wall_wood_win: 'art/world/build1/wall_wood_win.png',
    wall_cream: 'art/world/build1/wall_cream.png',
    wall_cream_win: 'art/world/build1/wall_cream_win.png',
    wall_brick: 'art/world/build1/wall_brick.png',
    wall_brick_win: 'art/world/build1/wall_brick_win.png',
    bed: 'art/world/build1/bed.png',
    table: 'art/world/build1/table.png',
    chair: 'art/world/build1/chair.png',
    counter: 'art/world/build1/counter.png',
    shelf: 'art/world/build1/shelf.png',
    chest: 'art/world/build1/chest.png',
    plant: 'art/world/build1/plant.png',
    arcade: 'art/world/build1/arcade.png',
    sign: 'art/world/build1/sign.png',
    sofa: 'art/world/furn2/sofa.png',
    wardrobe: 'art/world/furn2/wardrobe.png',
    flowerbox: 'art/world/furn2/flowerbox.png',
    bench: 'art/town/bench.png',
    stall: 'art/town/stall.png',
    train_side: 'art/town/train-side.png',
    roundhouse_turntable: 'art/town/roundhouse_turntable.png',
    floor_tatami: 'art/world/furn3/floor_tatami.png',
    floor_check: 'art/world/furn3/floor_check.png',
    floor_terrazzo: 'art/world/furn3/floor_terrazzo.png',
    wall_tile_tw: 'art/world/furn3/wall_tile_tw.png',
    wall_tile_tw_win: 'art/world/furn3/wall_tile_tw_win.png',
    shop_register: 'art/world/furn3/shop_register.png',
    steam_loco: 'art/town/steam_loco.png',
    nightmarket_stall: 'art/town/nightmarket_stall.png',
    hospital_bed: 'art/town/hospital_bed.png',
    glass_altar: 'art/town/glass_altar.png',
    clinic_desk: 'art/town/clinic_desk.png',
    food_cart: 'art/world/furn4/food_cart.png',
    lantern_arch: 'art/world/furn4/lantern_arch.png',
    postbox_tw: 'art/world/furn4/postbox_tw.png',
    pavilion_tw: 'art/world/furn4/pavilion_tw.png',
    snack_table: 'art/world/furn4/snack_table.png',
    boba_stand: 'art/world/furn4/boba_stand.png',
  };

  function makeTrainRoom(stationId, title) {
    return {
      id: stationId,
      title,
      w: 14, h: 9,
      spawn: [7, 5.6],
      exit: [6, 8, 2, 1],
      floorTex: 'floor_tile', floor: '#dcd6c8', floor2: '#cfc8b8',
      wallTex: 'wall_cream', winTex: 'wall_cream_win', trim: '#233242',
      platform: true,
      stationId,
      solids: [
        [0, 0, 14, 2],      // 鐵軌區（不可走下軌道，在月台邊搭車）
        [1, 3, 4, 2],       // 售票處櫃台
        [10, 4, 3, 1],      // 候車長椅
      ],
      rugs: [{ tex: 'rug_blue', x: 5, y: 5, w: 4, h: 2 }],
      props: [
        { tex: 'counter', x: 1, y: 3, w: 2, h: 1 },
        { tex: 'counter', x: 3, y: 3, w: 2, h: 1 },
        { tex: 'sign', x: 5, y: 3, w: 1, h: 1 },
        { tex: 'bench', x: 10, y: 4, w: 1, h: 1 },
        { tex: 'bench', x: 11, y: 4, w: 1, h: 1 },
        { tex: 'bench', x: 12, y: 4, w: 1, h: 1 },
        { tex: 'plant', x: 1, y: 7, w: 1, h: 1 },
        { tex: 'plant', x: 12, y: 7, w: 1, h: 1 },
      ],
      decor: [
        { k: 'rail', x: 0, y: 0, w: 14, h: 2 },
        { k: 'yellowLine', x: 0, y: 2, w: 14, h: 0.2 },
        { k: 'gate', x: 6, y: 2, w: 2, h: 0.9, label: '乘車月台' },
        { k: 'tag', x: 1, y: 3, w: 4, h: 1, label: '售票／時刻表' },
        { k: 'tag', x: 10, y: 4, w: 3, h: 1, label: '候車椅' },
      ],
      spots: [
        { x: 7, y: 2.8, r: 1.7, n: '月台乘車處', act: 'train_board', stationId },
        { x: 3, y: 5.2, r: 1.6, n: '售票口與時刻表', act: 'train_board_info', stationId },
        { x: 11.5, y: 5.4, r: 1.5, n: '候車長椅', act: 'rest', msg: '在月台長椅稍微休息了一下，體力完全恢復！' },
      ],
    };
  }

  const ROOMS = {
    hq: {
      id: 'hq', title: '星鴻總部辦公室', w: 14, h: 9, spawn: [7, 6.2], exit: [6, 8, 2, 1],
      floorTex: 'floor_tile', floor: '#e6e0d2', floor2: '#dbd4c4',
      wallTex: 'wall_cream', winTex: 'wall_cream_win', trim: '#293747',
      solids: [[2, 2, 4, 2], [9, 2, 3, 2], [5, 5, 4, 1]],
      rugs: [{ tex: 'rug_blue', x: 4, y: 4, w: 6, h: 3 }],
      props: [
        { tex: 'shelf', x: 1, y: 2, w: 1, h: 1 },
        { tex: 'table', x: 2, y: 2, w: 2, h: 1 },
        { tex: 'table', x: 4, y: 2, w: 2, h: 1 },
        { tex: 'chair', x: 2, y: 3, w: 1, h: 1 },
        { tex: 'chair', x: 4, y: 3, w: 1, h: 1 },
        { tex: 'sign', x: 7, y: 2, w: 1, h: 1 },
        { tex: 'counter', x: 9, y: 2, w: 3, h: 1 },
        { tex: 'plant', x: 12, y: 2, w: 1, h: 1 },
        { tex: 'sofa', x: 1, y: 6, w: 2, h: 1 },
        { tex: 'table', x: 5, y: 5, w: 2, h: 1 },
        { tex: 'table', x: 7, y: 5, w: 2, h: 1 },
        { tex: 'flowerbox', x: 11, y: 7, w: 2, h: 1 },
      ],
      decor: [
        { k: 'tag', x: 6, y: 1.5, w: 3, h: 1, label: '星鴻公告欄' },
        { k: 'tag', x: 9, y: 2, w: 3, h: 1, label: '茶水間咖啡吧' },
        { k: 'tag', x: 5, y: 5, w: 4, h: 1, label: '會議桌' },
      ],
      spots: [
        { x: 7, y: 2.6, r: 1.6, n: '星鴻公告欄', act: 'hq_board' },
        { x: 10.5, y: 4.4, r: 1.6, n: '茶水間咖啡機', act: 'buff', heal: true, speedSec: 60, msg: '喝了一杯星鴻手沖咖啡！體力回滿，移動變得更輕快（60 秒）！' },
        { x: 7, y: 6.3, r: 1.5, n: '會議長桌', act: 'say_prompt', msg: '大家都在總部集合！要不要發一句話跟夥伴打招呼？' },
      ],
    },
    shop: {
      id: 'shop', title: '建材商店', w: 12, h: 9, spawn: [6, 6.0], exit: [5, 8, 2, 1],
      floorTex: 'floor_wood', floor: '#d9bc8c', floor2: '#cea974',
      wallTex: 'wall_wood', winTex: 'wall_wood_win', trim: '#3b2819',
      solids: [[3, 2, 6, 2], [1, 5, 2, 2], [9, 5, 2, 2]],
      rugs: [{ tex: 'carpet_red', x: 4, y: 5, w: 4, h: 2 }],
      props: [
        { tex: 'shelf', x: 1, y: 2, w: 1, h: 1 },
        { tex: 'counter', x: 3, y: 2, w: 3, h: 1 },
        { tex: 'counter', x: 6, y: 2, w: 3, h: 1 },
        { tex: 'shelf', x: 10, y: 2, w: 1, h: 1 },
        { tex: 'chest', x: 1, y: 5, w: 1, h: 1 },
        { tex: 'table', x: 2, y: 5, w: 1, h: 1 },
        { tex: 'shelf', x: 9, y: 5, w: 1, h: 1 },
        { tex: 'plant', x: 10, y: 6, w: 1, h: 1 },
      ],
      decor: [
        { k: 'tag', x: 3, y: 2, w: 6, h: 1, label: '建材與載具櫃台' },
        { k: 'tag', x: 1, y: 5, w: 2, h: 1, label: '合成工作台' },
        { k: 'tag', x: 9, y: 5, w: 2, h: 1, label: '展示架' },
      ],
      spots: [
        { x: 6, y: 4.5, r: 1.8, n: '商店櫃台（買賣／載具）', act: 'open_shop' },
        { x: 2.6, y: 6, r: 1.5, n: '工作台（合成）', act: 'open_craft' },
      ],
    },
    temple: {
      id: 'temple', title: '土地公廟正殿', w: 12, h: 9, spawn: [6, 6.0], exit: [5, 8, 2, 1],
      floorTex: 'floor_stone', floor: '#b85a47', floor2: '#a64d3b',
      wallTex: 'wall_brick', winTex: 'wall_brick_win', trim: '#47150f',
      solids: [[3, 2, 6, 2]],
      rugs: [{ tex: 'carpet_red', x: 4, y: 4, w: 4, h: 3 }],
      props: [
        { tex: 'flowerbox', x: 1, y: 3, w: 2, h: 1 },
        { tex: 'flowerbox', x: 9, y: 3, w: 2, h: 1 },
        { tex: 'plant', x: 1, y: 7, w: 1, h: 1 },
        { tex: 'plant', x: 10, y: 7, w: 1, h: 1 },
      ],
      decor: [
        { k: 'altar', x: 3, y: 2, w: 6, h: 2, label: '福德正神神龕' },
      ],
      spots: [
        { x: 6, y: 4.5, r: 1.8, n: '香爐祈福求籤', act: 'temple_bless' },
      ],
    },
    arcade: {
      id: 'arcade', title: '星鴻電玩遊樂場', w: 14, h: 9, spawn: [7, 6.0], exit: [6, 8, 2, 1],
      floorTex: 'floor_tile', floor: '#2b2848', floor2: '#23203d',
      wallTex: 'wall_brick', winTex: 'wall_brick_win', trim: '#100e20',
      tint: 'rgba(28, 22, 68, 0.42)',
      solids: [[2, 2, 2, 2], [6, 2, 2, 2], [10, 2, 2, 2]],
      rugs: [{ tex: 'rug_blue', x: 2, y: 5, w: 10, h: 2 }],
      props: [
        { tex: 'arcade', x: 2, y: 2, w: 2, h: 2 },
        { tex: 'arcade', x: 6, y: 2, w: 2, h: 2 },
        { tex: 'arcade', x: 10, y: 2, w: 2, h: 2 },
        { tex: 'sofa', x: 1, y: 7, w: 2, h: 1 },
        { tex: 'sofa', x: 11, y: 7, w: 2, h: 1 },
      ],
      decor: [
        { k: 'tag', x: 2, y: 2, w: 2, h: 1, label: '星鴻快打' },
        { k: 'tag', x: 6, y: 2, w: 2, h: 1, label: '玩命關頭' },
        { k: 'tag', x: 10, y: 2, w: 2, h: 1, label: '星鴻爆爆樂' },
      ],
      spots: [
        { x: 3, y: 4.5, r: 1.6, n: '星鴻快打機台', act: 'portal', to: 'brawl' },
        { x: 7, y: 4.5, r: 1.6, n: '玩命關頭機台', act: 'portal', to: 'kart' },
        { x: 11, y: 4.5, r: 1.6, n: '星鴻爆爆樂機台', act: 'portal', to: 'pop' },
      ],
    },
    hall: {
      id: 'hall', title: '榮譽殿堂', w: 12, h: 9, spawn: [6, 6.0], exit: [5, 8, 2, 1],
      floorTex: 'floor_stone', floor: '#e5dcc5', floor2: '#d8ceb5',
      wallTex: 'wall_cream', winTex: 'wall_cream_win', trim: '#2e261d',
      solids: [[2, 2, 3, 2], [7, 2, 3, 2]],
      rugs: [{ tex: 'carpet_red', x: 4, y: 4, w: 4, h: 4 }],
      props: [
        { tex: 'shelf', x: 2, y: 2, w: 1, h: 1 },
        { tex: 'counter', x: 3, y: 2, w: 2, h: 1 },
        { tex: 'counter', x: 7, y: 2, w: 2, h: 1 },
        { tex: 'shelf', x: 9, y: 2, w: 1, h: 1 },
        { tex: 'plant', x: 1, y: 6, w: 1, h: 1 },
        { tex: 'plant', x: 10, y: 6, w: 1, h: 1 },
      ],
      decor: [
        { k: 'tag', x: 2, y: 2, w: 3, h: 1, label: '榮譽排行榜' },
        { k: 'tag', x: 7, y: 2, w: 3, h: 1, label: '成就展示牆' },
      ],
      spots: [
        { x: 3.5, y: 4.5, r: 1.6, n: '查看榮譽排行榜', act: 'meta', btn: '#btnLb' },
        { x: 8.5, y: 4.5, r: 1.6, n: '查看成就紀錄', act: 'meta', btn: '#btnAchv' },
      ],
    },
    museum: {
      id: 'museum', title: '星鴻紀念館', w: 12, h: 9, spawn: [6, 6.0], exit: [5, 8, 2, 1],
      floorTex: 'floor_tile', floor: '#d7e0e6', floor2: '#c8d3db',
      wallTex: 'wall_cream', winTex: 'wall_cream_win', trim: '#1f2933',
      solids: [[2, 2, 3, 2], [7, 2, 3, 2]],
      rugs: [{ tex: 'rug_blue', x: 3, y: 5, w: 6, h: 2 }],
      props: [
        { tex: 'shelf', x: 2, y: 2, w: 1, h: 1 },
        { tex: 'shelf', x: 4, y: 2, w: 1, h: 1 },
        { tex: 'sign', x: 8, y: 2, w: 1, h: 1 },
        { tex: 'sofa', x: 5, y: 5, w: 2, h: 1 },
        { tex: 'plant', x: 1, y: 2, w: 1, h: 1 },
        { tex: 'plant', x: 10, y: 2, w: 1, h: 1 },
      ],
      decor: [
        { k: 'tag', x: 2, y: 2, w: 3, h: 1, label: '星鴻圖鑑展櫃' },
        { k: 'tag', x: 7, y: 2, w: 3, h: 1, label: '彰化回憶牆' },
      ],
      spots: [
        { x: 3.5, y: 4.5, r: 1.6, n: '打開星鴻圖鑑', act: 'meta', btn: '#btnCodex' },
        { x: 8.5, y: 4.5, r: 1.6, n: '回憶留言牆', act: 'say_prompt', msg: '這裡收藏了所有星鴻夥伴的回憶與插畫！要說句話留念嗎？' },
      ],
    },
    studio: {
      id: 'studio', title: '小米工作室', w: 12, h: 9, spawn: [6, 6.0], exit: [5, 8, 2, 1],
      floorTex: 'floor_wood', floor: '#d8e8dc', floor2: '#c9dec9',
      wallTex: 'wall_cream', winTex: 'wall_cream_win', trim: '#233b32',
      solids: [[2, 2, 4, 2], [8, 2, 2, 2]],
      rugs: [{ tex: 'rug_blue', x: 4, y: 5, w: 4, h: 2 }],
      props: [
        { tex: 'table', x: 2, y: 2, w: 2, h: 1 },
        { tex: 'table', x: 4, y: 2, w: 2, h: 1 },
        { tex: 'chair', x: 3, y: 3, w: 1, h: 1 },
        { tex: 'chest', x: 8, y: 2, w: 1, h: 1 },
        { tex: 'shelf', x: 9, y: 2, w: 1, h: 1 },
        { tex: 'plant', x: 1, y: 7, w: 1, h: 1 },
      ],
      decor: [
        { k: 'tag', x: 2, y: 2, w: 4, h: 1, label: '小鎮規劃圖桌' },
        { k: 'tag', x: 8, y: 2, w: 2, h: 1, label: '小米工作台' },
      ],
      spots: [
        { x: 4, y: 4.5, r: 1.7, n: '小鎮規劃圖（打開彰化地圖）', act: 'open_map' },
        { x: 9, y: 4.5, r: 1.5, n: '小米工作台（合成）', act: 'open_craft' },
      ],
    },
    home: {
      id: 'home', title: '星鴻小屋', w: 12, h: 9, spawn: [6, 6.2], exit: [5, 8, 2, 1],
      floorTex: 'floor_wood', floor: '#d6ae7b', floor2: '#ca9e68',
      wallTex: 'wall_wood', winTex: 'wall_wood_win', trim: '#47321f',
      solids: [[1, 2, 3, 2], [8, 2, 3, 2], [4, 5, 3, 1]],
      rugs: [{ tex: 'rug_blue', x: 4, y: 3, w: 4, h: 3 }],
      props: [
        { tex: 'bed', x: 1, y: 2, w: 2, h: 2 },
        { tex: 'wardrobe', x: 3, y: 2, w: 1, h: 1 },
        { tex: 'sofa', x: 5, y: 2, w: 2, h: 1 },
        { tex: 'table', x: 8, y: 2, w: 2, h: 1 },
        { tex: 'chest', x: 10, y: 2, w: 1, h: 1 },
        { tex: 'table', x: 5, y: 5, w: 2, h: 1 },
        { tex: 'chair', x: 4, y: 5, w: 1, h: 1 },
        { tex: 'plant', x: 1, y: 7, w: 1, h: 1 },
        { tex: 'flowerbox', x: 9, y: 7, w: 2, h: 1 },
      ],
      decor: [
        { k: 'tag', x: 1, y: 2, w: 2, h: 1, label: '溫暖床鋪' },
        { k: 'tag', x: 8, y: 2, w: 3, h: 1, label: '家用合成台' },
        { k: 'tag', x: 4, y: 5, w: 3, h: 1, label: '餐桌茶點' },
      ],
      spots: [
        { x: 2.5, y: 4.4, r: 1.6, n: '睡一覺（回滿體力）', act: 'rest', msg: '在溫暖的小床小睡一下，體力全部補滿了！' },
        { x: 9.5, y: 4.4, r: 1.6, n: '家用合成台', act: 'open_craft' },
        { x: 5.5, y: 6.3, r: 1.4, n: '餐桌茶點', act: 'buff', heal: true, speedSec: 45, msg: '吃了熱騰騰的家常點心！體力恢復、步伐輕盈（45 秒）！' },
      ],
    },
    hsr: {
      id: 'hsr', title: '高鐵彰化站大廳', w: 14, h: 9, spawn: [7, 6.0], exit: [6, 8, 2, 1],
      floorTex: 'floor_tile', floor: '#eceef2', floor2: '#dfe4eb',
      wallTex: 'wall_cream', winTex: 'wall_cream_win', trim: '#1d2a3a',
      solids: [[1, 2, 4, 2], [9, 2, 4, 2]],
      rugs: [{ tex: 'rug_blue', x: 5, y: 4, w: 4, h: 3 }],
      props: [
        { tex: 'counter', x: 1, y: 2, w: 3, h: 1 },
        { tex: 'plant', x: 4, y: 2, w: 1, h: 1 },
        { tex: 'counter', x: 9, y: 2, w: 3, h: 1 },
        { tex: 'sign', x: 12, y: 2, w: 1, h: 1 },
        { tex: 'sofa', x: 1, y: 6, w: 2, h: 1 },
        { tex: 'sofa', x: 11, y: 6, w: 2, h: 1 },
      ],
      decor: [
        { k: 'gate', x: 5.5, y: 1.8, w: 3, h: 1.0, label: '高鐵檢票口' },
        { k: 'tag', x: 1, y: 2, w: 4, h: 1, label: '高鐵旅人茶水站' },
        { k: 'tag', x: 9, y: 2, w: 4, h: 1, label: '快捷接駁服務台' },
      ],
      spots: [
        { x: 7, y: 3.3, r: 1.6, n: '高鐵檢票口', act: 'hsr_gate' },
        { x: 3, y: 4.5, r: 1.5, n: '旅人茶水補給', act: 'buff', heal: true, speedSec: 60, msg: '喝了田中好茶，體力完全恢復、獲得旅人元氣（60 秒）！' },
        { x: 11, y: 4.5, r: 1.6, n: '高鐵快捷接駁班次', act: 'bus_info', stopId: 'hsr' },
      ],
    },
    'lukang-street': {
      id: 'lukang-street', title: '鹿港老街商圈', w: 14, h: 9, spawn: [7, 6.0], exit: [6, 8, 2, 1],
      floorTex: 'floor_terrazzo', floor: '#c48367', floor2: '#b67458',
      wallTex: 'wall_tile_tw', winTex: 'wall_tile_tw_win', trim: '#421d14',
      solids: [[1, 2, 4, 2], [9, 2, 4, 2]],
      rugs: [{ tex: 'carpet_red', x: 5, y: 4, w: 4, h: 3 }],
      props: [
        { tex: 'stall', x: 2, y: 3, w: 2, h: 1 },
        { tex: 'shop_register', x: 10, y: 2, w: 2, h: 1 },
        { tex: 'flowerbox', x: 1, y: 6, w: 2, h: 1 },
        { tex: 'flowerbox', x: 11, y: 6, w: 2, h: 1 },
        { tex: 'bench', x: 6, y: 4, w: 2, h: 1 },
      ],
      decor: [
        { k: 'tag', x: 1, y: 2, w: 4, h: 1, label: '麵茶蚵仔煎老攤' },
        { k: 'tag', x: 9, y: 2, w: 4, h: 1, label: '古早手作工坊' },
      ],
      spots: [
        { x: 3, y: 4.5, r: 1.6, n: '品嚐鹿港麵茶小吃', act: 'buff', heal: true, speedSec: 75, msg: '熱呼呼的鹿港麵茶配蚵仔煎！體力回滿，獲得老街元氣（75 秒）！' },
        { x: 11, y: 4.5, r: 1.6, n: '老街手作工作台', act: 'open_craft' },
        { x: 7, y: 2.6, r: 1.6, n: '老街公車與景點導覽', act: 'bus_info', stopId: 'lukang-street' },
      ],
    },
    sugar_factory: {
      id: 'sugar_factory', title: '溪湖糖廠販賣部', w: 12, h: 9, spawn: [6, 6.0], exit: [5, 8, 2, 1],
      floorTex: 'floor_wood', floor: '#d6ae7b', floor2: '#ca9e68',
      wallTex: 'wall_brick', winTex: 'wall_brick_win', trim: '#4b2319',
      solids: [[2, 2, 3, 2], [7, 2, 3, 2]],
      rugs: [{ tex: 'rug_blue', x: 4, y: 4, w: 4, h: 3 }],
      props: [
        { tex: 'counter', x: 2, y: 2, w: 3, h: 1 },
        { tex: 'shelf', x: 7, y: 2, w: 1, h: 1 },
        { tex: 'table', x: 8, y: 2, w: 2, h: 1 },
        { tex: 'bench', x: 2, y: 6, w: 2, h: 1 },
        { tex: 'flowerbox', x: 8, y: 6, w: 2, h: 1 },
      ],
      decor: [
        { k: 'tag', x: 2, y: 2, w: 3, h: 1, label: '糖廠枝仔冰櫃台' },
        { k: 'tag', x: 7, y: 2, w: 3, h: 1, label: '五分車紀念展' },
      ],
      spots: [
        { x: 3.5, y: 4.4, r: 1.6, n: '品嚐溪湖糖廠枝仔冰', act: 'buff', heal: true, speedSec: 75, msg: '咬下一口古早味紅豆枝仔冰！體力全滿，獲得透心涼加速（75 秒）！' },
        { x: 8.5, y: 4.4, r: 1.6, n: '看溪湖 6736 公車班表', act: 'bus_info', stopId: 'xihu' },
      ],
    },
    daodong: {
      id: 'daodong', title: '和美道東書院講堂', w: 12, h: 9, spawn: [6, 6.0], exit: [5, 8, 2, 1],
      floorTex: 'floor_stone', floor: '#d6c8b2', floor2: '#c9b9a0',
      wallTex: 'wall_brick', winTex: 'wall_brick_win', trim: '#471d18',
      solids: [[3, 2, 6, 2]],
      rugs: [{ tex: 'carpet_red', x: 4, y: 4, w: 4, h: 3 }],
      props: [
        { tex: 'shelf', x: 1, y: 2, w: 1, h: 1 },
        { tex: 'table', x: 3, y: 2, w: 2, h: 1 },
        { tex: 'table', x: 5, y: 2, w: 2, h: 1 },
        { tex: 'table', x: 7, y: 2, w: 2, h: 1 },
        { tex: 'shelf', x: 10, y: 2, w: 1, h: 1 },
        { tex: 'plant', x: 1, y: 7, w: 1, h: 1 },
        { tex: 'plant', x: 10, y: 7, w: 1, h: 1 },
      ],
      decor: [
        { k: 'tag', x: 3, y: 2, w: 6, h: 1, label: '道東書院文昌講堂' },
      ],
      spots: [
        { x: 6, y: 4.4, r: 1.8, n: '靜心研讀（回血＋智慧祈福）', act: 'buff', heal: true, speedSec: 90, msg: '在百年書院靜心片刻！體力全滿，文思泉湧步伐輕快（90 秒）！' },
        { x: 2, y: 4.4, r: 1.5, n: '查閱彰化全縣地圖', act: 'open_map' },
      ],
    },
    roundhouse: {
      id: 'roundhouse', title: '彰化扇形車庫・轉車台', w: 14, h: 9, spawn: [7, 6.4], exit: [6, 8, 2, 1],
      floorTex: 'floor_terrazzo', floor: '#8d8c86', floor2: '#7d7c76',
      wallTex: 'wall_brick', winTex: 'wall_brick_win', trim: '#38231c',
      solids: [[5, 2, 4, 3], [1, 2, 3, 2], [10, 2, 3, 2]],
      props: [
        { tex: 'steam_loco', x: 1, y: 2, w: 3, h: 2 },
        { tex: 'sign', x: 10, y: 3, w: 1, h: 1 },
        { tex: 'bench', x: 1, y: 6, w: 2, h: 1 },
        { tex: 'bench', x: 11, y: 6, w: 2, h: 1 },
        { tex: 'plant', x: 12, y: 2, w: 1, h: 1 },
      ],
      decor: [
        { k: 'turntable', x: 5, y: 2, w: 4, h: 3, label: '百年鐵道轉車台' },
        { k: 'tag', x: 1, y: 2, w: 3, h: 1, label: 'CK124 蒸汽火車頭' },
        { k: 'tag', x: 10, y: 2, w: 3, h: 1, label: '鐵道紀念章台' },
      ],
      spots: [
        { x: 7, y: 5.5, r: 1.8, n: '欣賞轉車台調車秀（回血＋加速 90 秒）', act: 'buff', heal: true, speedSec: 90, msg: '百年轉車台緩緩轉動，蒸汽汽笛鳴響！體力全滿，獲得鐵道迷加速（90 秒）！' },
        { x: 2.5, y: 4.8, r: 1.7, n: '參觀國寶蒸汽火車頭（揭開彰化市視野）', act: 'roundhouse_tour' },
        { x: 11.2, y: 4.6, r: 1.6, n: '鐵道紀念章與全縣地圖', act: 'open_map' },
      ],
    },
    nightmarket: {
      id: 'nightmarket', title: '精誠夜市美食街', w: 14, h: 9, spawn: [7, 6.4], exit: [6, 8, 2, 1],
      floorTex: 'floor_terrazzo', floor: '#504856', floor2: '#463f4c',
      wallTex: 'wall_brick', winTex: 'wall_brick_win', trim: '#2b191d',
      tint: 'rgba(42, 18, 12, 0.18)',
      solids: [[1, 2, 3, 2], [5, 2, 4, 2], [10, 2, 3, 2], [2, 5, 2, 1], [10, 5, 2, 1]],
      props: [
        { tex: 'nightmarket_stall', x: 1, y: 2, w: 3, h: 2 },
        { tex: 'lantern_arch', x: 6, y: 2, w: 2, h: 1 },
        { tex: 'food_cart', x: 5, y: 3, w: 2, h: 1 },
        { tex: 'boba_stand', x: 10, y: 2, w: 3, h: 2 },
        { tex: 'snack_table', x: 2, y: 5, w: 2, h: 1 },
        { tex: 'snack_table', x: 10, y: 5, w: 2, h: 1 },
      ],
      decor: [
        { k: 'tag', x: 1, y: 2, w: 3, h: 1, label: '炭烤香腸地瓜球' },
        { k: 'tag', x: 10, y: 2, w: 3, h: 1, label: '古早味珍奶冰攤' },
        { k: 'tag', x: 2, y: 5, w: 2, h: 1, label: '彰化肉圓控肉飯' },
      ],
      spots: [
        { x: 2.5, y: 4.5, r: 1.7, n: '大啖彰化肉圓與控肉飯（回血＋90 秒加速）', act: 'buff', heal: true, speedSec: 90, msg: '熱呼呼的彰化肉圓配控肉飯！體力全滿，獲得夜市美食元氣（90 秒）！' },
        { x: 11.2, y: 4.5, r: 1.7, n: '來杯古早味珍奶麵茶冰（回血＋75 秒加速）', act: 'buff', heal: true, speedSec: 75, msg: '冰涼古早味珍奶超解渴！體力全滿，腳步輕快（75 秒）！' },
        { x: 7, y: 4.6, r: 1.6, n: '逛夜市攤車（開啟隨身合成台）', act: 'open_craft' },
      ],
    },
    hospital: {
      id: 'hospital', title: '彰化醫院診間', w: 14, h: 9, spawn: [7, 6.2], exit: [6, 8, 2, 1],
      floorTex: 'floor_tile', floor: '#eef5f8', floor2: '#e1edf2',
      wallTex: 'wall_cream', winTex: 'wall_cream_win', trim: '#22475e',
      solids: [[1, 2, 3, 2], [5, 2, 4, 2], [10, 2, 3, 2]],
      rugs: [{ tex: 'rug_blue', x: 5, y: 5, w: 4, h: 2 }],
      props: [
        { tex: 'hospital_bed', x: 1, y: 2, w: 3, h: 2 },
        { tex: 'clinic_desk', x: 5, y: 2, w: 4, h: 2 },
        { tex: 'hospital_bed', x: 10, y: 2, w: 3, h: 2 },
        { tex: 'plant', x: 1, y: 7, w: 1, h: 1 },
        { tex: 'plant', x: 12, y: 7, w: 1, h: 1 },
      ],
      decor: [
        { k: 'tag', x: 5, y: 2, w: 4, h: 1, label: '掛號與診療台' },
        { k: 'tag', x: 1, y: 2, w: 3, h: 1, label: '診療病床 1' },
        { k: 'tag', x: 10, y: 2, w: 3, h: 1, label: '診療病床 2' },
      ],
      spots: [
        { x: 7, y: 4.6, r: 1.9, n: '免費看診急救（體力 20/20＋康復加速 90 秒）', act: 'buff', heal: true, speedSec: 90, msg: '醫師細心照護完成！體力回滿 20/20，獲得 90 秒康復活力加速！' },
        { x: 2.5, y: 4.8, r: 1.6, n: '病床休養（完全恢復體力）', act: 'rest', msg: '在乾淨明亮的診間病床休息片刻，精神百倍！' },
        { x: 11.2, y: 4.8, r: 1.6, n: '查看彰化全縣醫療與地圖', act: 'open_map' },
      ],
    },
    glass_temple: {
      id: 'glass_temple', title: '台灣玻璃館・玻璃媽祖廟', w: 14, h: 9, spawn: [7, 6.2], exit: [6, 8, 2, 1],
      floorTex: 'floor_tile', floor: '#2a4a6e', floor2: '#233f5e',
      wallTex: 'wall_tile_tw', winTex: 'wall_tile_tw_win', trim: '#14334d',
      tint: 'rgba(30, 140, 220, 0.24)',
      solids: [[5, 2, 4, 3], [1, 3, 2, 1], [11, 3, 2, 1]],
      rugs: [{ tex: 'rug_blue', x: 4, y: 5, w: 6, h: 2 }],
      props: [
        { tex: 'glass_altar', x: 5, y: 2, w: 4, h: 3 },
        { tex: 'flowerbox', x: 1, y: 3, w: 2, h: 1 },
        { tex: 'flowerbox', x: 11, y: 3, w: 2, h: 1 },
        { tex: 'plant', x: 1, y: 7, w: 1, h: 1 },
        { tex: 'plant', x: 12, y: 7, w: 1, h: 1 },
      ],
      decor: [
        { k: 'tag', x: 5, y: 1.6, w: 4, h: 1, label: '琉璃媽祖神龕' },
      ],
      spots: [
        { x: 7, y: 5.4, r: 1.9, n: '琉璃媽祖祈福求籤（回血＋開鹿港視野＋90 秒庇佑）', act: 'glass_bless' },
        { x: 2.5, y: 5.0, r: 1.6, n: '欣賞彰濱玻璃工藝', act: 'buff', heal: true, speedSec: 60, msg: '七萬片琉璃折射出璀璨藍光！心情舒暢、體力回滿（60 秒）！' },
        { x: 11.2, y: 5.0, r: 1.6, n: '查看彰化海線地圖', act: 'open_map' },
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
    if (x < 0.6 || y < 1.8 || x > room.w - 0.6 || y > room.h - 0.3) {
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
    ctx.fillStyle = '#141926';
    ctx.fillRect(-ts * 4, -ts * 4, W + ts * 8, H + ts * 8);

    // 1. 高細節 16-bit 像素地板鋪磚
    const fl = room.floorTex ? img(TEX[room.floorTex]) : null;
    for (let j = 0; j < room.h; j++) for (let i = 0; i < room.w; i++) {
      if (ok(fl)) ctx.drawImage(fl, i * ts, j * ts, ts, ts);
      else { ctx.fillStyle = (i + j) % 2 ? room.floor : room.floor2; ctx.fillRect(i * ts, j * ts, ts, ts); }
    }
    if (room.tint) { ctx.fillStyle = room.tint; ctx.fillRect(0, 0, W, H); }

    // 2. 地毯層
    for (const rg of room.rugs || []) {
      const im = img(TEX[rg.tex]);
      for (let j = 0; j < rg.h; j++) for (let i = 0; i < rg.w; i++) {
        if (ok(im)) ctx.drawImage(im, (rg.x + i) * ts, (rg.y + j) * ts, ts, ts);
      }
    }

    // 3. 高細節帶窗像素北牆（月台房型頂部是鐵軌，不畫北牆）
    if (!room.platform) {
      const wl = room.wallTex ? img(TEX[room.wallTex]) : null;
      const wn = room.winTex ? img(TEX[room.winTex]) : null;
      for (let i = 0; i < room.w; i++) {
        const useWin = i > 1 && i < room.w - 2 && i % 3 === 2;
        const im = useWin && ok(wn) ? wn : wl;
        if (ok(im)) ctx.drawImage(im, i * ts, 0, ts, ts * 1.75);
        else { ctx.fillStyle = '#4d6073'; ctx.fillRect(i * ts, 0, ts, ts * 1.75); }
      }
    }
    ctx.strokeStyle = room.trim; ctx.lineWidth = 6;
    ctx.strokeRect(0, 0, W, H);

    // 4. 特殊室內結構（月台鐵軌＋實景進站火車、神龕、檢票口）
    for (const d of room.decor || []) {
      const x = d.x * ts, y = d.y * ts, w = d.w * ts, h = d.h * ts;
      if (d.k === 'rail') {
        ctx.fillStyle = '#5a564f'; ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#4e3926';
        for (let px = 4; px < w; px += 12) ctx.fillRect(x + px, y + 10, 6, h - 20);
        ctx.fillStyle = '#8fa0b2';
        ctx.fillRect(x, y + 16, w, 4);
        ctx.fillRect(x, y + h - 20, w, 4);
        if (TR && room.stationId) {
          const next = TR.nextAtStop(room.stationId, nowMs, 'train')[0];
          if (next && next.etaSec <= 10) {
            const p = next.atPlatform ? 0 : (next.etaSec / 10);
            const dir = (next.dirLabel.includes('南下') || next.dirLabel.includes('東行')) ? 1 : -1;
            const tx = (room.w / 2 - 4) * ts - dir * p * W;
            const tw = 8 * ts, th = h - 10;
            const trIm = img(TEX.train_side);
            if (ok(trIm)) {
              ctx.save();
              ctx.translate(tx + tw / 2, y + h - 4);
              if (dir < 0) ctx.scale(-1, 1);
              const carW = Math.round(tw / 2) + 4, carH = Math.min(h - 6, Math.round(carW * trIm.height / trIm.width));
              ctx.drawImage(trIm, -carW, -carH, carW, carH);
              ctx.drawImage(trIm, 0, -carH, carW, carH);
              ctx.restore();
            } else {
              ctx.fillStyle = '#1b263b'; ctx.fillRect(tx - 2, y + 3, tw + 4, th + 4);
              ctx.fillStyle = '#d7e3ee'; ctx.fillRect(tx, y + 5, tw, th);
              ctx.fillStyle = '#2b6cb0'; ctx.fillRect(tx, y + 5 + th * 0.55, tw, th * 0.28);
              ctx.fillStyle = '#f5a623'; ctx.fillRect(tx, y + 5 + th * 0.45, tw, 4);
              for (let wx = tx + 14; wx < tx + tw - 20; wx += 26) {
                ctx.fillStyle = '#6ec3ff'; ctx.fillRect(wx, y + 12, 16, 12);
              }
            }
            if (next.atPlatform) {
              ctx.fillStyle = '#ffeb85'; ctx.fillRect(tx + tw / 2 - 14, y + th - 4, 28, 8);
            }
          }
        }
      } else if (d.k === 'yellowLine') {
        ctx.fillStyle = '#ffca38'; ctx.fillRect(x, y, w, 5);
      } else if (d.k === 'altar') {
        ctx.fillStyle = '#5c1812'; ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#f5b82e'; ctx.fillRect(x + 6, y + 6, w - 12, h - 14);
        ctx.fillStyle = '#a3281d'; ctx.fillRect(x + w / 2 - 18, y + 10, 36, h - 22);
        ctx.fillStyle = '#ffe58f'; ctx.fillRect(x + w / 2 - 8, y + 16, 16, 18);
      } else if (d.k === 'gate') {
        ctx.fillStyle = '#234a6b'; ctx.fillRect(x, y + 4, w, h - 8);
        ctx.fillStyle = '#ffdb6e'; ctx.fillRect(x + 4, y + 8, w - 8, 5);
      } else if (d.k === 'turntable') {
        const tt = img(TEX.roundhouse_turntable);
        const cx = x + w / 2, cy = y + h / 2, size = Math.min(w, h) + ts * 0.4;
        if (ok(tt)) {
          ctx.drawImage(tt, Math.round(cx - size / 2), Math.round(cy - size / 2), Math.round(size), Math.round(size));
        } else {
          ctx.fillStyle = '#474542'; ctx.beginPath(); ctx.arc(cx, cy, size / 2, 0, Math.PI * 2); ctx.fill();
        }
        const trIm = img(TEX.train_side);
        if (ok(trIm)) {
          const ang = Math.sin((nowMs || Date.now()) / 2400) * 0.35;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(ang);
          const cw = ts * 2.4, ch = Math.round(cw * trIm.height / trIm.width);
          ctx.drawImage(trIm, -cw / 2, -ch / 2, cw, ch);
          ctx.restore();
        }
      }
    }

    // 5. 高細節像素家具（底部置中對齊占地）
    for (const p of room.props || []) {
      const im = img(TEX[p.tex]);
      const bx = (p.x + (p.w || 1) / 2) * ts, by = (p.y + (p.h || 1)) * ts;
      if (ok(im)) ctx.drawImage(im, Math.round(bx - im.width / 2), Math.round(by - im.height));
      else { ctx.fillStyle = '#8b6843'; ctx.fillRect(p.x * ts + 2, p.y * ts + 2, (p.w || 1) * ts - 4, (p.h || 1) * ts - 4); }
    }

    // 6. 出口門墊
    const [ex, ey, ew, eh] = room.exit;
    ctx.fillStyle = '#e8b954';
    ctx.fillRect(ex * ts + 4, ey * ts + 4, ew * ts - 8, eh * ts - 6);
    ctx.strokeStyle = '#23222e'; ctx.lineWidth = 2;
    ctx.strokeRect(ex * ts + 4, ey * ts + 4, ew * ts - 8, eh * ts - 6);
  }

  Q.interior = { ROOMS, roomFor, solid, atExit, nearSpot, draw };
})(window.Q);
