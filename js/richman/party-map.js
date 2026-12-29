// 星鴻大富翁的地圖：彰化縣，56 格。中央大街走到員林路口選北圈或南圈，繞回公司算一圈。
// 格子、商圈、地價級、座標、走法只寫在這裡，規則和畫面都讀這一份。
// 座標就是攤平的彰化地圖：[欄, 列] 往東加欄、往南加列，一格大約 2.7 公里；欄 0 是芳苑、大城，列 0 是伸港。
// 畫面斜著看，所以右上是北、左上是海、右下是八卦山。之後加縣市就接著同一套座標往外排：
// 台中在列 -3 以上（底圖在 [10,-1] 留了大肚溪橋）、南投在欄 14 以後（[12,5] 留了山路）、雲林在列 17 以下（[7,16] 留了西螺大橋）。
(function (Q) {
  'use strict';
  // 商圈：沿路挨著的三、四個鄉鎮算一區，卡片和新聞一次打一整區。過路費雙倍不看商圈，看下面的 links
  const ZONES = { yuanlin: '員林線', bagua: '八卦山線', coast: '海線', lukang: '鹿港線', foot: '山腳線', flower: '花田線', erlin: '二林線' };
  // yard 是房子或地標蓋在路的哪一邊：N 路北、W 路西（都在路的後面，不會擋到路上的人）、E 路東（往旁邊挪開）、D 轉角的正後方、H 路東再往北一點（讓開二林監獄）
  const YARD = { N: [0, -.75], W: [-.75, 0], E: [1.05, -.3], D: [-.7, -.7], H: [1.05, -.7] };
  const lot = (id, name, zone, tier, art, yard) => ({ id, name, kind: 'lot', zone, tier, art, yard });   // tier：0 鄉、1 鎮、2 市區
  const spot = (id, name, art, yard) => ({ id, name, kind: 'spot', art, yard });
  const chance = { id: 'chance', name: '機會', kind: 'chance' }, fate = { id: 'fate', name: '命運', kind: 'fate' }, card = { id: 'card', name: '抽卡', kind: 'card' };
  const MAIN = [
    { id: 'hq', name: '公司', kind: 'start', art: 'hq', yard: 'W' }, spot('arena', '分手擂臺', 'arena', 'N'), spot('garage', '載具店', 'garage', 'N'), lot('xihu', '溪湖', 'yuanlin', 1, 'xihu_market', 'N'),
    spot('sugar', '溪湖糖廠', 'sugar-factory', 'N'), lot('puxin', '埔心', 'yuanlin', 0, 'luocuo_church', 'N'), chance, lot('yuanlin', '員林', 'yuanlin', 2, 'tra_yuanlin', 'D'),
  ];
  // 北圈：台1線上彰化市，再走和美、伸港，沿海邊的台17線下鹿港，從秀水、埔鹽繞回來
  const NORTH = [
    spot('court', '彰化地方法院', 'court', 'E'), { ...lot('dacun', '大村', 'bagua', 0, 'tra_dacun', 'W'), site: 'pond', bank: 'E' }, lot('huatan', '花壇', 'bagua', 0, 'jasmine_hall', 'W'), lot('fenyuan', '芬園', 'bagua', 0, 'baozang_temple', 'E'),
    spot('buddha', '八卦山大佛', 'buddha', 'E'), spot('hospital', '彰基', 'cch_hospital', 'E'), lot('changhua', '彰化市', 'bagua', 2, 'confucius_temple', 'N'), { id: 'nantian', name: '南天宮十八層地獄', kind: 'night', art: 'nantian', yard: 'N', site: 'wheel' },
    spot('depot', '扇形車庫', 'roundhouse', 'W'), card, spot('market', '精誠夜市', 'jingcheng_nightmarket', 'N'), lot('hemei', '和美', 'coast', 1, 'daodong', 'N'), lot('shengang', '伸港', 'coast', 0, 'fiddler_crab_shore', 'N'),
    lot('xianxi', '線西', 'coast', 0, 'clam_barracks', 'W'), fate, spot('glass', '玻璃館', 'glass_museum', 'W'), card, spot('mazu', '鹿港天后宮', 'lukang-mazu', 'W'),
    lot('lukang', '鹿港', 'lukang', 2, 'lukang-street', 'W'), lot('fuxing', '福興', 'lukang', 0, 'fuxing_granary', 'W'), chance, lot('xiushui', '秀水', 'lukang', 0, 'yiyuan_mansion', 'E'),
    lot('puyan', '埔鹽', 'lukang', 0, 'shunze_temple', 'E'), spot('cards', '卡片店', 'cards', 'W'),
  ];
  // 南圈：縣道141 沿著八卦山腳到二水，順濁水溪到溪州，台1線上北斗、田尾，再往海邊走竹塘、大城，從芳苑、二林回來
  const SOUTH = [
    spot('clinic', '員基', 'clinic', 'E'), lot('yongjing', '永靖', 'foot', 0, 'chengmei_garden', 'W'), { ...lot('shetou', '社頭', 'foot', 0, 'taiwan_socks_museum', 'E'), site: 'spring', bank: 'W' }, spot('hsr', '高鐵站', 'hsr', 'E'),
    lot('tianzhong', '田中', 'foot', 1, 'tra_tianzhong', 'E'), lot('ershui', '二水', 'foot', 0, 'steam_loco', 'E'), spot('canal', '八堡圳', 'babao_canal_park', 'N'), chance,
    lot('xizhou', '溪州', 'flower', 0, 'xizhou_park', 'W'), lot('beidou', '北斗', 'flower', 1, 'beidou_redbrick_mkt', 'W'), spot('flower', '公路花園', 'flower-garden', 'E'), lot('tianwei', '田尾', 'flower', 0, 'tenway_glasshouse', 'N'),
    lot('pitou', '埤頭', 'flower', 0, 'rice_castle', 'N'), spot('tools', '道具店', 'tools', 'N'), spot('stable', '坐騎店', 'stable', 'N'), card, lot('zhutang', '竹塘', 'erlin', 0, 'zhutang_banyan', 'N'), spot('jail', '二林監獄', 'jail', 'N'),
    lot('dacheng', '大城', 'erlin', 0, 'xigang_harbor', 'W'), { ...lot('fangyuan', '芳苑', 'erlin', 0, 'fangyuan_skywalk', 'W'), site: 'merit', bank: 'H' }, spot('lighthouse', '王功燈塔', 'lighthouse', 'W'), lot('erlin', '二林', 'erlin', 1, 'erlin_cane_hall', 'N'),
    chance, fate,
  ];
  const tiles = [...MAIN, ...NORTH, ...SOUTH], N = tiles.length, C = MAIN.length, L = NORTH.length;
  const START = 0, FORK = C - 1, WAYS = ['北圈', '南圈'];

  // 所在的圈：0 北圈、1 南圈、null 中央大街
  const side = t => t < C ? null : t < C + L ? 0 : 1;
  const next = (t, way) => t === FORK ? C + way * L : t === C + L - 1 || t === N - 1 ? START : t + 1;
  const prev = t => t === START ? C + L - 1 : t === C + L ? FORK : t - 1;
  // 另一圈的同一個位置；人在中央大街就送去南圈
  const twin = t => side(t) === 0 ? t + L : side(t) === 1 ? t - L : C + L + t;
  // 連線：沿著路，下一塊可以蓋房子的地就是隔壁（中間的店不算，過公司就斷開；員林在路口，往北往南各有一個隔壁）。一條是 [這塊, …中間的格子, 隔壁]
  const links = tiles.flatMap((x, t) => x.kind !== 'lot' ? [] : (t === FORK ? [0, 1] : [0]).flatMap(w => {
    const path = [t]; do path.push(next(path.at(-1), w)); while (path.at(-1) !== START && tiles[path.at(-1)].kind !== 'lot');
    return path.at(-1) === START ? [] : [path];
  }));
  const beside = t => links.flatMap(l => l[0] === t ? [l.at(-1)] : l.at(-1) === t ? [l[0]] : []);
  // 往前走最少幾步會到；路口兩邊都算
  const ahead = (from, to) => {
    const d = t => side(t) ? t - L : t;   // 從公司出發的步數
    if (side(from) == null ? to >= from : side(from) === side(to) && to >= from) return d(to) - d(from);
    return C + L - d(from) + d(to);
  };
  // 每走一格往哪個方向；中央大街從公司出發，兩圈從員林路口出發
  const STEP = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }, HOME = [3, 8];
  const walk = (from, path) => [...path].map(k => from = from.map((n, i) => n + STEP[k][i]));
  const main = [HOME, ...walk(HOME, 'EEEEEEE')];
  const at = [...main, ...walk(main[FORK], 'NNNNNNWWWNNWWWSWSWSSSESS'), ...walk(main[FORK], 'SSSSSSWWWNNNWWWSWWWNNNEE')];
  const plot = tiles.map((x, t) => at[t].map((n, i) => n + (YARD[x.yard] || [0, 0])[i]));
  // 池塘、甘露泉和普天宮在建地對街，房子蓋好後仍可看見。
  const bank = tiles.map((x, t) => x.bank ? at[t].map((n, i) => n + YARD[x.bank][i]) : plot[t]);
  // 路面：照當地真的有的路鋪。street 市區柏油路、highway 台1線、county 縣道、brick 鹿港老街紅磚、board 海邊木棧道、farm 田間小路、garden 花園石板、cobble 溪邊卵石路
  // 圖是 art/rich/road-<路面>-<形狀>.webp：i 直路、l 轉彎（上接右）、t 路口（上下加右），turn 是順時針轉幾個 90 度
  const lay = (...runs) => runs.flatMap(([kind, n]) => Array(n).fill(kind));
  const PAVE = [...lay(['street', C]), ...lay(['highway', 6], ['street', 5], ['county', 2], ['board', 4], ['brick', 3], ['farm', 4]), ...lay(['county', 6], ['cobble', 2], ['highway', 2], ['garden', 2], ['farm', 4], ['cobble', 2], ['board', 3], ['county', 3])];
  // 通往外縣市的三條（台中、南投、雲林）：從哪裡接出去、往哪個方向、幾格、什麼路
  const EXITS = [[[10, 2], 'N', 11, 'highway', '台中'], [[10, 5], 'E', 16, 'county', '南投'], [[7, 14], 'S', 12, 'highway', '雲林']];
  const GATES = EXITS.map(([p, d, , , name]) => ({ t: at.findIndex(q => String(q) === String(p)), step: STEP[d], name }));   // 縣市交界：窮神從這裡進彰化
  const SHAPES = { i: 'NS', l: 'NE', t: 'NSE' }, spin = (d, n) => 'NESW'['NESW'.indexOf(d) + n & 3];
  const toward = (a, b) => Object.keys(STEP).find(k => STEP[k][0] === b[0] - a[0] && STEP[k][1] === b[1] - a[1]);
  const roads = at.map((p, t) => {
    const links = [...at.flatMap((q, k) => [0, 1].some(w => next(t, w) === k || next(k, w) === t) ? [toward(p, q)] : []), ...EXITS.filter(x => String(x[0]) === String(p)).map(x => x[1])].sort().join('');
    for (const [shape, dirs] of Object.entries(SHAPES)) for (let turn = 0; turn < 4; turn++) if ([...dirs].map(d => spin(d, turn)).sort().join('') === links) return { at: p, art: 'road-' + PAVE[t] + '-' + shape, turn };
  });
  for (const [from, d, n, kind] of EXITS) for (let k = 1; k <= n; k++) roads.push({ at: from.map((v, i) => v + STEP[d][i] * k), art: 'road-' + kind + '-i', turn: 'NS'.includes(d) ? 0 : 1 });
  // 地景：照當地真的有的東西擺。名字對應 art/rich/land-*.webp，後面是一個個 [欄, 列]。寬度大於 0 是貼在地上的田，小於 0 是立著的東西
  const LAND = {
    rice: [320, [4, 3], [5, 3], [9, 4], [2, 10], [2, 13], [3, 13], [3, 14], [8, 0], [1, 5.4], [12, 6], [9, 15], [10.2, 15.2], [6, -2.1]], gold: [320, [11.4, 15.1], [3, 3], [4, 2], [9, 0], [3, 10], [4, 13], [2, 14], [8, 15], [8.6, -1.2]],
    grape: [320, [13.5, 8], [6, 6], [7, 6], [8, 6], [5, 9]], mums: [320, [6, 9], [8, 10], [9, 11]], purple: [320, [7, 9], [8, 9], [9, 9]], cabbage: [320, [4, 9], [5, 1], [6, 1], [5, 13], [4, 14]],
    pond: [320, [.8, 6.4], [0, 7.4], [-.2, 6.2], [8, 13], [5, -2.1]], guava: [320, [5, 12], [12.2, 9.6], [12.2, 10.8], [12.2, 12]], bales: [320, [3, 4], [11.4, .2], [5, 14.6]],
    park: [720, [7, 4.3]],
    banyan: [-288, [5.3, 4.6], [1.6, 14.6]], bamboo: [-176, [5, 5.6], [6, 15.2]], palm: [-224, [12.4, 3.4], [12.6, 4.2], [12.4, 7.6], [11.3, 9.9], [8.4, 3], [12.4, 14.6]], wood: [-352, [12.6, 1.6], [12.9, 13.6], [13.2, 6]],
    wind: [-224, [2.4, -1.4], [1.2, -.2], [-.3, 4.4], [-.9, 9.2], [-.8, 13]], farm: [-272, [8.3, 5.1], [3.4, 14.9], [8.4, 1], [12.3, 8.4]], shrine: [-168, [4.7, 13.9], [9.1, 12], [5.6, 5.4]],
    oyster: [-288, [-2.3, 6.6], [-3, 7.8], [-2.8, 11.6]], boat: [-176, [-3.2, 5], [-1.6, 1.6], [.4, -2.6], [-3.6, 10.4]],
    hill: [-880, [14.6, 11.2]], bridge: [-640, [7, 17.2]], arches: [-560, [10, -1.6]],
  };
  const land = Object.entries(LAND).flatMap(([n, [size, ...spots]]) => spots.map(p => [n, p, size]));
  // 不管單行道的最短路，窮神追人用：near 隔壁有哪些格、far 差幾步、route 一格一格怎麼走
  const near = tiles.map((_, t) => tiles.flatMap((_, k) => k !== t && [0, 1].some(w => next(t, w) === k || next(k, w) === t) ? [k] : []));
  const steps = tiles.map((_, t) => { const d = Array(N).fill(-1), queue = [t]; d[t] = 0; for (const a of queue) for (const b of near[a]) if (d[b] < 0) { d[b] = d[a] + 1; queue.push(b); } return d; });
  const far = (a, b) => steps[b][a], route = (a, b) => { const out = []; while (a !== b) out.push(a = near[a].find(x => far(x, b) < far(a, b))); return out; };
  Q.PartyMap = { ZONES, WAYS, tiles, START, FORK, links, beside, side, next, prev, twin, ahead, far, route, GATES, at, plot, bank, roads, land };
})(window.Q);
