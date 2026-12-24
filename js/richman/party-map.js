// 星鴻大富翁的地圖：48 格。中央大街走到路口選北圈或南圈，繞回公司算一圈。
// 格子、商圈、地價級、座標、走法只寫在這裡，規則和畫面都讀這一份。
(function (Q) {
  'use strict';
  // 同一商圈有兩棟以上，過路費雙倍
  const ZONES = {
    bagua: ['八卦山線', '#a8481f'], coast: ['海線', '#1f6f9f'], lukang: ['鹿港線', '#a32a35'], xihu: ['溪湖線', '#6a4aa5'],
    yuanlin: ['員林線', '#8f6a00'], river: ['濁水溪線', '#3f6b23'], erlin: ['二林線', '#0c6f66'], flower: ['花田線', '#a93a78'],
  };
  const lot = (id, name, zone, tier, art) => ({ id, name, kind: 'lot', zone, tier, art });   // tier：0 鄉、1 鎮、2 市區
  const spot = (id, name, art) => ({ id, name, kind: 'spot', art });
  const chance = { id: 'chance', name: '機會', kind: 'chance' }, fate = { id: 'fate', name: '命運', kind: 'fate' }, card = { id: 'card', name: '卡片', kind: 'card' };
  const MAIN = [
    { id: 'hq', name: '公司', kind: 'start', art: 'hq' }, lot('puyan', '埔鹽', 'xihu', 0, 'shunze_temple'), chance, lot('xihu', '溪湖', 'xihu', 1, 'xihu_market'),
    spot('sugar', '溪湖糖廠', 'sugar-factory'), lot('puxin', '埔心', 'xihu', 0, 'luocuo_church'), fate, lot('dacun', '大村', 'xihu', 0, 'tra_dacun'),
  ];
  const NORTH = [
    lot('huatan', '花壇', 'bagua', 0, 'jasmine_hall'), chance, lot('fenyuan', '芬園', 'bagua', 0, 'baozang_temple'), spot('buddha', '八卦山大佛', 'buddha'),
    lot('changhua', '彰化市', 'bagua', 2, 'confucius_temple'), spot('depot', '扇形車庫', 'roundhouse'), spot('hospital', '彰基', 'cch_hospital'),
    spot('market', '精誠夜市', 'jingcheng_nightmarket'), lot('hemei', '和美', 'coast', 1, 'daodong'), card, lot('shengang', '伸港', 'coast', 0, 'fiddler_crab_shore'),
    fate, lot('xianxi', '線西', 'coast', 0, 'clam_barracks'), card,
    spot('mazu', '鹿港天后宮', 'lukang-mazu'), lot('lukang', '鹿港', 'lukang', 2, 'lukang-street'), spot('glass', '玻璃館', 'glass_museum'),
    lot('fuxing', '福興', 'lukang', 0, 'fuxing_granary'), chance, lot('xiushui', '秀水', 'lukang', 0, 'yiyuan_mansion'),
  ];
  const SOUTH = [
    lot('yuanlin', '員林', 'yuanlin', 2, 'tra_yuanlin'), spot('jail', '看守所', 'jail'), spot('clinic', '員基', 'clinic'),
    lot('shetou', '社頭', 'yuanlin', 0, 'taiwan_socks_museum'), lot('tianzhong', '田中', 'yuanlin', 1, 'tra_tianzhong'), spot('hsr', '高鐵站', 'hsr'), lot('ershui', '二水', 'yuanlin', 0, 'steam_loco'),
    spot('canal', '八堡圳', 'babao_canal_park'), lot('xizhou', '溪州', 'river', 0, 'xizhou_park'), fate, lot('zhutang', '竹塘', 'river', 0, 'zhutang_banyan'),
    lot('dacheng', '大城', 'river', 0, 'xigang_harbor'), lot('fangyuan', '芳苑', 'erlin', 0, 'fangyuan_skywalk'), spot('lighthouse', '王功燈塔', 'lighthouse'),
    lot('erlin', '二林', 'erlin', 1, 'erlin_cane_hall'), lot('pitou', '埤頭', 'erlin', 0, 'rice_castle'), lot('beidou', '北斗', 'flower', 1, 'beidou_redbrick_mkt'),
    lot('tianwei', '田尾', 'flower', 0, 'tenway_glasshouse'), spot('flower', '公路花園', 'flower-garden'), lot('yongjing', '永靖', 'flower', 0, 'chengmei_garden'),
  ];
  const tiles = [...MAIN, ...NORTH, ...SOUTH], N = tiles.length, C = MAIN.length, L = NORTH.length;
  const START = 0, FORK = C - 1, WAYS = ['北圈', '南圈'];

  // 所在的圈：0 北圈、1 南圈、null 中央大街
  const side = t => t < C ? null : t < C + L ? 0 : 1;
  const next = (t, way) => t === FORK ? C + way * L : t === C + L - 1 || t === N - 1 ? START : t + 1;
  const prev = t => t === START ? C + L - 1 : t === C + L ? FORK : t - 1;
  // 另一圈的同一個位置；人在中央大街就送去南圈
  const twin = t => side(t) === 0 ? t + L : side(t) === 1 ? t - L : C + L + t;
  // 往前走最少幾步會到；路口兩邊都算
  const ahead = (from, to) => {
    const d = t => side(t) ? t - L : t;   // 從公司出發的步數
    if (side(from) == null ? to >= from : side(from) === side(to) && to >= from) return d(to) - d(from);
    return C + L - d(from) + d(to);
  };
  // 八欄十五列的「日」字格位 [欄, 列]
  const at = tiles.map((_, t) => {
    if (t < C) return [t, 7];
    const k = (t - C) % L, [x, y] = k < 7 ? [7, 6 - k] : k < 14 ? [13 - k, 0] : [0, k - 13];
    return [x, side(t) ? 14 - y : y];
  });
  // 房子、地標蓋在路的後面一格，才不會擋到路上的人；三個轉角沒有後面，改蓋在路的右下
  const ASIDE = { dacun: [8.5, 6.5], hsr: [8.5, 12.5], ershui: [8.5, 13.5] };
  const plot = tiles.map((x, t) => { const [c, r] = at[t]; return ASIDE[x.id] || (c === 0 ? [-1, r] : r % 7 === 0 ? [c, r - 1] : [6, r]); });
  Q.PartyMap = { ZONES, WAYS, tiles, START, FORK, side, next, prev, twin, ahead, at, plot };
})(window.Q);
