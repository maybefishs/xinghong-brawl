// world/items.js — 星鴻物語的道具、配方、採集點、怪物（瀏覽器與 relay-worker 共用同一份；要比 rules.js 先載入）。
// 道具 key 同時是背包欄位、建造費用欄位（rules.js COST_KEYS）、扣款欄位（Players /internal/pay）。
// 圖：道具＝art/world/items.png（5 欄×4 列、每格 32）、採集點＝art/world/nodes.png（每格 64）、怪物＝art/world/mobs.png（每格 48×40、每列 4 格移動＋受擊）
// 新增道具：items.png 補圖 → 這裡加一行（ic＝第幾格）。新增配方／採集點／怪物：只改這裡（前後端自動一致）。
(function (G) {
  const Q = G.Q = G.Q || {};
  // cat：mat 材料、food 食物（heal＝回幾點血）、tool 工具、weapon 武器（atk＝攻擊力）、drop 怪物掉落
  // 木材、石材、磚塊沿用 Players 的欄位（wood/stone/brick），其他道具存在 Players.bag（JSON）
  const ITEMS = {
    bike: { n: '腳踏車', cat: 'vehicle', icon: 'art/world/bike.png', speed: 11 },
    scooter: { n: '機車', cat: 'vehicle', icon: 'art/world/scooter.png', speed: 16 },
    car: { n: '汽車', cat: 'vehicle', icon: 'art/world/car.png', speed: 21 },
    wood: { n: '木材', ic: 0, cat: 'mat' }, stone: { n: '石材', ic: 1, cat: 'mat' }, brick: { n: '磚塊', ic: 2, cat: 'mat' },
    fiber: { n: '草纖維', ic: 3, cat: 'mat' }, ore: { n: '鐵礦', ic: 4, cat: 'mat' }, iron: { n: '鐵錠', ic: 5, cat: 'mat' },
    plank: { n: '木板', ic: 6, cat: 'mat' }, rope: { n: '繩子', ic: 7, cat: 'mat' },
    berry: { n: '野莓', ic: 8, cat: 'food', heal: 2 }, mushroom: { n: '香菇', ic: 9, cat: 'food', heal: 2 },
    skewer: { n: '烤香菇串', ic: 10, cat: 'food', heal: 6 }, bento: { n: '便當', ic: 11, cat: 'food', heal: 14 },
    bandage: { n: '繃帶', ic: 12, cat: 'food', heal: 8 },
    goo: { n: '黏液', ic: 13, cat: 'drop' }, tusk: { n: '山豬獠牙', ic: 14, cat: 'drop' },
    axe: { n: '石斧', ic: 15, cat: 'tool', tool: 'axe', tier: 1 }, pick: { n: '十字鎬', ic: 16, cat: 'tool', tool: 'pick', tier: 1 }, sickle: { n: '鐮刀', ic: 17, cat: 'tool', tool: 'sickle', tier: 1 },
    iaxe: { n: '精鋼斧', icon: 'art/world/gear/iaxe.png', cat: 'tool', tool: 'axe', tier: 2 },
    ipick: { n: '精鋼十字鎬', icon: 'art/world/gear/ipick.png', cat: 'tool', tool: 'pick', tier: 2 },
    isickle: { n: '精鋼鐮刀', icon: 'art/world/gear/isickle.png', cat: 'tool', tool: 'sickle', tier: 2 },
    gaxe: { n: '八卦金鋼斧', icon: 'art/world/gear/gaxe.png', cat: 'tool', tool: 'axe', tier: 3 },
    gpick: { n: '八卦金鋼鎬', icon: 'art/world/gear/gpick.png', cat: 'tool', tool: 'pick', tier: 3 },
    wsword: { n: '木劍', ic: 18, cat: 'weapon', atk: 2, tier: 1 }, isword: { n: '鐵劍', ic: 19, cat: 'weapon', atk: 4, tier: 2 },
    gsword: { n: '八卦玄鐵劍', icon: 'art/world/gear/gsword.png', cat: 'weapon', atk: 6, tier: 3 },
    helm_cap: { n: '順澤宮冠軍帽', icon: 'art/world/gear/helm_cap.png', cat: 'armor', def: 1, slot: 'head', tier: 2 },
    shield_wood: { n: '木製圓盾', icon: 'art/world/gear/shield_wood.png', cat: 'armor', def: 1, slot: 'offhand', tier: 1 },
    shield_iron: { n: '彰化鐵盾', icon: 'art/world/gear/shield_iron.png', cat: 'armor', def: 2, slot: 'offhand', tier: 2 },
  };
  const VEHICLES = Object.keys(ITEMS).filter(k => ITEMS[k].cat === 'vehicle');
  const ownedVehicles = bag => VEHICLES.filter(k => bag?.[k] === 1);
  const COLS = ['wood', 'stone', 'brick'];   // Players 表上的欄位
  const CAT_ORDER = ['vehicle', 'weapon', 'armor', 'tool', 'food', 'mat', 'drop'];   // 道具列自動排序
  // 配方：in 可以有 coins（＝用金幣買）、out 可以有 coins（＝賣掉換金幣）；at:'shop' 要站在建材商店門口；one＝工具類只能有一把
  const R = (id, out, inp, o) => ({ id, out, in: inp, ...o });
  const RECIPES = [
    R('rope', { rope: 1 }, { fiber: 3 }), R('plank', { plank: 2 }, { wood: 2 }),
    R('axe', { axe: 1 }, { wood: 2, stone: 2, rope: 1 }, { one: 1 }), R('pick', { pick: 1 }, { wood: 2, stone: 3, rope: 1 }, { one: 1 }),
    R('sickle', { sickle: 1 }, { wood: 1, stone: 2, fiber: 2 }, { one: 1 }),
    R('wsword', { wsword: 1 }, { wood: 3, rope: 1 }, { one: 1 }), R('isword', { isword: 1 }, { iron: 2, plank: 1, tusk: 1 }, { one: 1 }),
    R('iaxe', { iaxe: 1 }, { iron: 3, plank: 2, rope: 1 }, { one: 1 }),
    R('ipick', { ipick: 1 }, { iron: 3, plank: 2, stone: 2 }, { one: 1 }),
    R('isickle', { isickle: 1 }, { iron: 2, plank: 1, fiber: 3 }, { one: 1 }),
    R('gaxe', { gaxe: 1 }, { iron: 6, brick: 2, tusk: 2 }, { one: 1 }),
    R('gpick', { gpick: 1 }, { iron: 6, stone: 4, tusk: 2 }, { one: 1 }),
    R('gsword', { gsword: 1 }, { iron: 6, plank: 2, tusk: 3, goo: 2 }, { one: 1 }),
    R('helm_cap', { helm_cap: 1 }, { fiber: 4, rope: 2, goo: 1 }, { one: 1 }),
    R('shield_wood', { shield_wood: 1 }, { plank: 4, rope: 2 }, { one: 1 }),
    R('shield_iron', { shield_iron: 1 }, { iron: 4, plank: 2, tusk: 1 }, { one: 1 }),
    R('iron', { iron: 1 }, { ore: 2, wood: 1 }), R('brick', { brick: 1 }, { stone: 2, wood: 1 }),
    R('skewer', { skewer: 1 }, { mushroom: 2, wood: 1 }), R('bandage', { bandage: 1 }, { fiber: 2, goo: 1 }),
    R('bike', { bike: 1 }, { iron: 3, plank: 2, rope: 2 }, { one: 1 }),
    R('buy_bike', { bike: 1 }, { coins: 60 }, { at: 'shop', one: 1 }),
    R('scooter', { scooter: 1 }, { iron: 6, plank: 2, rope: 3 }, { one: 1 }),
    R('buy_scooter', { scooter: 1 }, { coins: 150 }, { at: 'shop', one: 1 }),
    R('car', { car: 1 }, { iron: 12, plank: 4, rope: 4 }, { one: 1 }),
    R('buy_car', { car: 1 }, { coins: 300 }, { at: 'shop', one: 1 }),
    R('buy_bento', { bento: 1 }, { coins: 20 }, { at: 'shop' }), R('buy_wood', { wood: 1 }, { coins: 6 }, { at: 'shop' }),
    R('buy_stone', { stone: 1 }, { coins: 6 }, { at: 'shop' }), R('buy_brick', { brick: 1 }, { coins: 10 }, { at: 'shop' }),
    R('buy_rope', { rope: 1 }, { coins: 8 }, { at: 'shop' }),
    R('sell_tusk', { coins: 6 }, { tusk: 1 }, { at: 'shop' }), R('sell_goo', { coins: 2 }, { goo: 1 }, { at: 'shop' }), R('sell_iron', { coins: 8 }, { iron: 1 }, { at: 'shop' }),
  ];
  const RECIPE = Object.fromEntries(RECIPES.map((r) => [r.id, r]));
  // 採集點：sp＝nodes.png 第幾格、left＝採完留下的那格（沒有＝消失）、tool＝拿著這個工具比較快、多拿 more；need＝一定要有這個工具
  // t＝空手要幾秒（拿對工具 ×0.45）、re＝幾秒長回來、solid＝擋路（採完的樹樁、空莓叢不擋）
  const NODES = {
    tree: { n: '樹', sp: 0, left: 1, tool: 'axe', give: { wood: 2 }, more: { wood: 1 }, t: 1.6, re: 180, solid: 1 },
    rock: { n: '大石頭', sp: 2, tool: 'pick', give: { stone: 2 }, more: { stone: 1 }, t: 1.6, re: 240, solid: 1 },
    ore: { n: '鐵礦石', sp: 3, need: 'pick', tool: 'pick', give: { ore: 2 }, more: { ore: 1 }, t: 1.8, re: 360, solid: 1 },
    grass: { n: '芒草', sp: 4, tool: 'sickle', give: { fiber: 2 }, more: { fiber: 2 }, t: 0.9, re: 90 },
    berry: { n: '野莓叢', sp: 5, left: 6, give: { berry: 2 }, t: 0.6, re: 150, solid: 1 },
    shroom: { n: '香菇', sp: 7, give: { mushroom: 2 }, t: 0.6, re: 200 },
  };
  // 怪物：row＝mobs.png 第幾列、hp、atk＝撞到玩家扣幾點、spd＝追人速度（格/秒）、see＝看到玩家的距離、drop＝必掉、re＝幾秒重生
  // 只出現在野外（安全區不會生、也不會追進去）；生點由 rules.js 依地區決定性產生
  const MOBS = {
    slime: { n: '黏黏', row: 0, hp: 3, atk: 1, spd: 1.7, see: 4.5, drop: { goo: 1 }, re: 60, w: 0.7 },
    boar: { n: '山豬', row: 1, hp: 6, atk: 2, spd: 2.6, dash: 6, see: 6, drop: { tusk: 1 }, re: 120, w: 1 },
    golem: { n: '石頭怪', row: 2, hp: 10, atk: 3, spd: 1.4, see: 5, drop: { stone: 2, ore: 1 }, re: 180, w: 0.9 },
  };
  const HP = 20;   // 玩家血量上限
  const ATK_HAND = 1;

  Q.ITEMS = { ITEMS, VEHICLES, ownedVehicles, COLS, CAT_ORDER, RECIPES, RECIPE, NODES, MOBS, HP, ATK_HAND };
})(typeof window !== 'undefined' ? window : globalThis);
