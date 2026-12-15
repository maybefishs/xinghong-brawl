// 登錄資料不依賴 DOM。town-map、items、rules、transit 載入後，Town 與地圖共用。
(function (Q) {
  const M = Q.TOWN_MAP, R = Q.WR;
  const site = k => M.buildings.find(b => b.k === k);
  const stop = M.props.find(p => p.k === 'lamp' && p.x === 10 && p.y === 16);
  const oldStreet = R.PLACES.find(p => p.id === 'lukang');
  const CAT_NOTE = {
    station: '台鐵專屬站房：可進站候車、看即時時刻表並免費搭乘台鐵區間車！',
    skybridge: '彰化特色天橋／海空步道：互動可登高遠眺、驅散大範圍周圍迷霧並獲得高架暢行加速 60 秒！',
    lukang_st: '鹿港老街雙側名店：沿老街道路南北兩側林立的紅磚商鋪，品嚐在地古早味美食或工藝巡禮並回滿體力！',
    hospital: '彰化醫療院所：提供免費看診急救，立即回滿體力（HP 20/20）並獲得康復加速 60 秒！',
    temple: '彰化古蹟廟宇：參拜祈福、抽籤詩並驅散周圍迷霧，獲得神明庇佑與體力全滿！',
    market: '彰化人氣夜市／傳統市場：大啖在地名產小吃回滿體力，並獲得 75 秒美食元氣加速！',
    school: '彰化名校／書院／特色圖書館：進修打卡獲得 60 秒輕快步行，並可查閱彰化地圖與圖鑑！',
    industry: '彰化產業園區／工業地標：參觀在地產業並恢復體力，還能快速開啟建材與載具合成台！',
    tourism: '彰化特色觀光景點：拍照打卡驅散周圍迷霧、恢復體力並獲得 45 秒旅人元氣加速！',
  };
  // 彰化 26 鄉鎮既有地標（全數避開 OLD 玩家可認領建地區，門口均位於公有道路或鄉鎮安全區內）
  // 欄位：[id, 名稱, 鄉鎮, 圖檔, 分類, x, y, w, doorX, doorY, 可選室內id]
  const COUNTY_LANDMARKS = [
    ["tra_dacun","大村火車站","大村鄉","tra_dacun.png","station",55,91,3,53,93,"tra_dacun"],
    ["tra_yuanlin","員林火車站","員林市","tra_yuanlin.png","station",56,108,4,54,110,"tra_yuanlin"],
    ["tra_yongjing","永靖火車站","永靖鄉","tra_yongjing.png","station",49,132,3,47,134,"tra_yongjing"],
    ["tra_shetou","社頭火車站","社頭鄉","tra_shetou.png","station",75,152,3,74,154,"tra_shetou"],
    ["tra_tianzhong","田中火車站","田中鎮","tra_tianzhong.png","station",56,176,3,54,178,"tra_tianzhong"],
    ["tra_ershui","二水火車站","二水鄉","tra_ershui.png","station",96,210,3,96,212,"tra_ershui"],
    ["tra_yuanquan","源泉火車站（集集線）","二水鄉","tra_yuanquan.png","station",102,213,3,103,215,"tra_yuanquan"],
    ["lukang_shop_tea","鹿港老街・古早味麵茶舖","鹿港鎮","lukang_shop_tea.png","lukang_st",-85,15,2,-84,16],
    ["lukang_shop_pastry","鹿港老街・百年糕餅洋樓","鹿港鎮","lukang_shop_pastry.png","lukang_st",-79,15,2,-78,16],
    ["lukang_shop_craft","鹿港老街・花燈工藝半邊井","鹿港鎮","lukang_shop_craft.png","lukang_st",-71,15,2,-70,16],
    ["lukang_shop_oyster","鹿港老街・蚵仔煎蝦猴攤","鹿港鎮","lukang_shop_oyster.png","lukang_st",-85,20,2,-84,19],
    ["lukang_shop_tea2","鹿港老街・傳統牛舌餅坊","鹿港鎮","lukang_shop_pastry.png","lukang_st",-79,20,2,-78,19],
    ["lukang_shop_craft2","鹿港老街・木雕藝品館","鹿港鎮","lukang_shop_tea.png","lukang_st",-71,20,2,-70,19],
    ["skybridge_rail","彰化跨軌人行天橋","彰化市","skybridge_rail.png","skybridge",43,-57,3,46,-57],
    ["wanggong_bow_bridge","王功王者之弓橋","芳苑鄉","wanggong_bow_bridge.png","skybridge",-168,148,4,-166,149],
    ["fangyuan_skywalk","芳苑濕地紅樹林海空步道","芳苑鄉","fangyuan_skywalk.png","skybridge",-136,111,4,-134,112],
    ["bagua_arch","八卦山牌樓","彰化市","bagua_arch.png","temple",106,56,3,107,57],
    ["confucius_temple","彰化孔子廟","彰化市","confucius_temple.png","school",44,-61,3,47,-61],
    ["cch_hospital","彰化基督教醫院（彰基）","彰化市","cch_hospital.png","hospital",44,-66,3,47,-66],
    ["showchwan_ch","秀傳紀念醫院","彰化市","showchwan_ch.png","hospital",44,-73,3,47,-73],
    ["ncue_campus","國立彰化師範大學（彰師大）","彰化市","ncue_campus.png","school",42,-44,3,45,-44],
    ["ctu_campus","建國科技大學","彰化市","ctu_campus.png","school",110,68,3,111,67],
    ["jingcheng_nightmarket","精誠夜市","彰化市","jingcheng_nightmarket.png","market",-36,-50,3,-35,-49],
    ["roundhouse","彰化扇形車庫","彰化市","roundhouse.png","tourism",42,-49,4,46,-49,"roundhouse"],
    ["lukang_mazu","鹿港天后宮","鹿港鎮","lukang-mazu.png","temple",-86,12,4,-84,13],
    ["lukang_longshan","鹿港龍山寺","鹿港鎮","lukang_longshan.png","temple",-78,25,3,-77,26],
    ["glass_museum","台灣玻璃館（玻璃媽祖廟）","鹿港鎮","glass_museum.png","tourism",-86,7,3,-85,8],
    ["cb_showchwan","彰濱秀傳紀念醫院","鹿港鎮","cb_showchwan.png","hospital",-79,-19,3,-76,-19],
    ["karisen_rainbow","卡里善之樹（彩虹屋）","和美鎮","karisen_rainbow.png","tourism",-34,-55,3,-33,-54],
    ["ind_quanxing","全興工業區","和美鎮","ind_coastal.png","industry",-48,-62,3,-47,-61],
    ["white_dolphin_house","白色海豚屋（慶安水道）","伸港鄉","white_dolphin_house.png","tourism",-64,-64,3,-61,-64],
    ["shengang_fuan","伸港福安宮","伸港鄉","shengang_fuan.png","temple",-53,-63,3,-52,-62],
    ["fiddler_crab_shore","什股招潮蟹故鄉","伸港鄉","fiddler_crab_shore.png","tourism",-65,-59,3,-62,-59],
    ["clam_barracks","線西蛤蜊兵營","線西鄉","clam_barracks.png","tourism",-78,-32,3,-77,-31],
    ["rouzongjiao_beach","肉粽角沙灘","線西鄉","rouzongjiao_beach.png","tourism",-81,-26,3,-78,-26],
    ["cookie_academy","台灣優格餅乾學院","線西鄉","cookie_academy.png","tourism",-68,-32,3,-67,-31],
    ["ind_changbin","彰濱工業區（線西／伸港）","線西鄉","ind_coastal.png","industry",-82,-38,3,-79,-38],
    ["fuxing_granary","福興穀倉","福興鄉","fuxing_granary.png","tourism",-82,38,3,-81,39],
    ["dairy_village","福興乳牛彩繪村","福興鄉","dairy_village.png","tourism",-92,42,3,-91,43],
    ["lukang_cch","鹿港基督教醫院（鹿基）","福興鄉","lukang_cch.png","hospital",-80,34,3,-81,34],
    ["ind_fuxing","福興工業區","福興鄉","ind_coastal.png","industry",-81,47,3,-80,46],
    ["maxing_carousel","馬興藥草植物園區（旋轉木馬）","秀水鄉","maxing_carousel.png","tourism",-79,37,3,-80,37],
    ["yiyuan_mansion","秀水益源古厝","秀水鄉","yiyuan_mansion.png","temple",-63,19,3,-62,18],
    ["hushanyan_temple","花壇虎山巖（金針花）","花壇鄉","hushanyan_temple.png","temple",108,64,3,109,65],
    ["jasmine_hall","茉莉花壇夢想館","花壇鄉","jasmine_hall.png","tourism",116,74,3,117,75],
    ["bagua_kiln","花壇八卦窯","花壇鄉","bagua_kiln.png","tourism",108,59,3,109,60],
    ["baozang_temple","芬園寶藏寺","芬園鄉","baozang_temple.png","temple",110,51,3,113,51],
    ["tiaoshui_trail","挑水古道","芬園鄉","tiaoshui_trail.png","tourism",116,60,3,115,60],
    ["lychee_park","就是愛荔枝樂園","芬園鄉","lychee_park.png","tourism",116,40,3,115,40],
    ["baiguoshan_park","百果山探索樂園","員林市","baiguoshan_park.png","tourism",70,110,3,71,111],
    ["xingxian_academy","員林興賢書院","員林市","xingxian_academy.png","school",44,114,3,45,115],
    ["police_museum","員林警察故事館","員林市","police_museum.png","tourism",64,114,3,63,114],
    ["tengshan_trail","員林藤山步道","員林市","tengshan_trail.png","tourism",85,113,3,86,114],
    ["yl_cch_hospital","員林基督教醫院（員基）","員林市","yl_cch_hospital.png","hospital",44,104,3,45,105],
    ["longdeng_park","員林龍燈公園","員林市","longdeng_park.png","tourism",35,110,3,36,109],
    ["double_heart_pond","大村雙心池塘","大村鄉","double_heart_pond.png","tourism",44,96,3,47,96],
    ["jinchang_cafe","進昌咖啡烘焙館","大村鄉","jinchang_cafe.png","tourism",63,101,3,62,101],
    ["cundong_library","村東國小繪本圖書館","大村鄉","cundong_library.png","school",64,102,3,63,102],
    ["dayeh_uni","大葉大學","大村鄉","dayeh_uni.png","school",74,110,3,75,111],
    ["chengshin_hq","正新輪胎總部","大村鄉","chengshin_hq.png","industry",25,105,3,26,106],
    ["chengmei_garden","永靖成美文化園","永靖鄉","chengmei_garden.png","tourism",38,134,3,41,134],
    ["yusan_hall","永靖餘三館","永靖鄉","yusan_hall.png","temple",54,132,3,53,132],
    ["mushroom_tribe","魔菇部落休閒農場","埔心鄉","mushroom_tribe.png","tourism",8,108,3,9,109],
    ["luocuo_church","埔心羅厝天主堂","埔心鄉","luocuo_church.png","temple",20,112,3,19,112],
    ["changhua_mohw_hosp","衛生福利部彰化醫院","埔心鄉","changhua_mohw_hosp.png","hospital",21,104,3,20,104],
    ["wu_dough_museum","溪湖巫家捏麵館","溪湖鎮","wu_dough_museum.png","tourism",-48,110,3,-47,111],
    ["military_plane_park","溪湖軍機公園","溪湖鎮","military_plane_park.png","tourism",-32,116,3,-31,117],
    ["xihu_market","溪湖果菜市場","溪湖鎮","xihu_market.png","market",-48,118,3,-47,119],
    ["nanxin_mural","埔鹽南新農村彩繪村","埔鹽鄉","nanxin_mural.png","tourism",-52,88,3,-49,88],
    ["shunze_temple","埔鹽順澤宮（冠軍帽）","埔鹽鄉","shunze_temple.png","temple",-52,101,3,-49,101],
    ["tianzhong_kiln","田中窯創藝園區","田中鎮","tianzhong_kiln.png","tourism",64,178,3,63,178],
    ["gushan_temple","田中鼓山寺","田中鎮","gushan_temple.png","temple",67,187,3,68,188],
    ["qingshuiyan_temple","社頭清水岩寺","社頭鄉","qingshuiyan_temple.png","temple",81,149,3,80,149],
    ["loho_socks_museum","樂活襪之鄉博物館","社頭鄉","loho_socks_museum.png","tourism",65,157,3,68,157],
    ["taiwan_socks_museum","台灣織襪文物館","社頭鄉","taiwan_socks_museum.png","tourism",78,160,3,79,159],
    ["babao_canal_park","二水八堡圳公園","二水鄉","babao_canal_park.png","tourism",106,210,3,105,210],
    ["yuanquan_story_house","二水源泉故事屋","二水鄉","yuanquan_story_house.png","school",106,212,3,105,212],
    ["monkey_edu_hall","二水獼猴生態教育館","二水鄉","monkey_edu_hall.png","tourism",102,202,3,103,203],
    ["beidou_dianan","北斗奠安宮","北斗鎮","beidou_dianan.png","temple",18,176,3,19,177],
    ["beidou_redbrick_mkt","北斗紅磚市場","北斗鎮","beidou_redbrick_mkt.png","market",28,174,3,29,175],
    ["beidou_river_park","北斗河濱公園","北斗鎮","beidou_river_park.png","skybridge",18,174,3,19,175],
    ["yixin_garden","田尾怡心園","田尾鄉","yixin_garden.png","tourism",26,158,3,29,158],
    ["tenway_glasshouse","田尾菁芳園","田尾鄉","tenway_glasshouse.png","tourism",41,161,3,40,161],
    ["rice_castle","台灣穀堡（中興穀堡）","埤頭鄉","rice_castle.png","tourism",-35,175,3,-34,176],
    ["baibao_village","埤頭百寶村","埤頭鄉","baibao_village.png","tourism",-23,173,3,-22,174],
    ["mingdao_greenway","明道大學綠廊＆埤頭工業區","埤頭鄉","mingdao_greenway.png","industry",-29,185,3,-28,184],
    ["xizhou_park","溪州公園（費茲洛公園）","溪州鄉","xizhou_park.png","tourism",14,210,3,13,210],
    ["wanjing_garden","溪州萬景藝苑","溪州鄉","wanjing_garden.png","tourism",2,214,3,3,215],
    ["erlin_cch","二林基督教醫院（二基）","二林鎮","erlin_cch.png","hospital",-102,176,3,-101,177],
    ["erlin_cane_hall","二林蔗農事件文化館","二林鎮","erlin_cane_hall.png","school",-90,174,3,-89,175],
    ["deer_world","鹿世界觀光牧場","二林鎮","deer_world.png","tourism",-104,184,3,-103,185],
    ["erlin_renhe","二林仁和宮","二林鎮","erlin_renhe.png","temple",-94,184,3,-93,185],
    ["erlin_tech_park","二林精密機械產業園區","二林鎮","erlin_tech_park.png","industry",-86,180,3,-85,179],
    ["fangyuan_ind","芳苑工業區","芳苑鄉","fangyuan_ind.png","industry",-122,112,3,-121,113],
    ["taixi_mural","大城台西村彩繪壁畫","大城鄉","taixi_mural.png","tourism",-163,197,3,-164,197],
    ["xigang_harbor","大城西港漁港","大城鄉","xigang_harbor.png","tourism",-181,204,3,-178,204],
    ["zhutang_kapok","竹塘木棉花道","竹塘鄉","zhutang_kapok.png","tourism",-70,210,3,-69,211],
    ["zhutang_cihang","竹塘慈航宮","竹塘鄉","zhutang_cihang.png","temple",-58,210,3,-59,210],
    ["zhutang_banyan","竹塘九龍大榕公","竹塘鄉","zhutang_banyan.png","temple",-66,219,3,-65,218],
  ].map(([id, n, area, icon, cat, x, y, w, dx, dy, enter]) => {
    const roomId = enter || (id === 'jingcheng_nightmarket' ? 'nightmarket' : id === 'glass_museum' ? 'glass_temple' : cat === 'hospital' ? 'hospital' : '');
    return {
    id, n, area, icon, cat, x, y, w, h: 1, door: [dx, dy],
    ...(roomId ? { enter: roomId } : {}),
    note: id === 'roundhouse'
      ? '國定古蹟彰化扇形車庫！全台唯一保存完整的鐵道轉車台車庫，可走進車庫參觀國寶蒸汽火車頭與轉車台調車秀。'
      : id === 'shunze_temple'
      ? '埔鹽順澤宮（冠軍帽發源地）！參拜祈福領取冠軍帽庇佑，立即體力全滿並獲得 120 秒冠軍衝刺加速！'
      : id === 'jingcheng_nightmarket'
      ? '彰化人氣精誠夜市！可走進夜市美食街大啖彰化肉圓、控肉飯與珍奶冰飲回滿體力！'
      : id === 'glass_museum'
      ? '彰濱台灣玻璃館與全球唯一玻璃媽祖廟！可走入藍光琉璃神龕正殿祈福求籤！'
      : (CAT_NOTE[cat] || '彰化在地特色地標！'),
    };
  });
  const landmarks = [
    { ...site('site1'), id: 'tra', n: '彰化火車站', area: '彰化市', icon: 'tra.png', cat: 'station', enter: 'tra', note: '台鐵縱貫線山海線交會大站。可進站候車、看時刻表並直接搭火車暢遊彰化各站。' },
    { id: 'bus', n: '彰化客運', area: '彰化市', x: stop.x, y: stop.y, w: 1, h: 1, icon: 'bus.png', note: '彰化客運總站。6900 鹿港王功線、6904 和美線、6906 線西伸港線、6912 彰化員林線、員客 6736 溪湖二林線定時發車；員林與田中可轉乘 7 路高鐵快捷！' },
    { id: 'minsheng', n: '民生地下道', area: '彰化市', x: 23, y: 3, w: 2, h: 8, icon: 'minsheng.png', ground: true, note: '穿過台鐵鐵路下方的立體地下道，免等平交道直通北側幹道與大肚溪橋。' },
    { ...site('site2'), id: 'buddha', n: '八卦山大佛', area: '彰化市', icon: 'buddha.png', cat: 'temple', note: '登上八卦山大佛參拜眺望，可驅散大範圍彰化平原迷霧並獲得精力庇佑！' },
    { id: 'lukang-street', n: '鹿港老街', area: '鹿港鎮', x: oldStreet.x + 2, y: oldStreet.y - 1, w: 5, h: 1, icon: 'lukang-street.png', cat: 'lukang_st', enter: 'lukang-street', note: '紅磚古厝與美食老街！道路兩側林立老街名店，可走進老街品嚐麵茶蚵仔煎回滿體力、拿旅遊元氣。' },
    { id: 'hsr', n: '高鐵彰化站', area: '田中鎮', x: 45, y: 177, w: 5, h: 1, icon: 'hsr.png', cat: 'station', enter: 'hsr', note: '田中站區花卉意象高鐵大廳！可進站休息回血、查班次並搭乘彰化客運 7 路高鐵快捷接駁車。' },
    // 省道加油站與原有彰化在地特色地標
    { id: 'gas_yuanlin', n: '員林台1加油站', area: '員林市', x: 50, y: 108, w: 3, h: 1, icon: 'gas.png', door: [51, 109], note: '台1線省道補給加油站！可免費加油保養載具、回滿體力並獲得滿油順行加速。' },
    { id: 'gas_lukang', n: '鹿港台17加油站', area: '鹿港鎮', x: -82, y: 14, w: 3, h: 1, icon: 'gas.png', door: [-81, 15], note: '西濱台17線鹿港補給站！免費加油保養、回滿體力並獲得順行加速。' },
    { id: 'gas_shengang', n: '伸港中彰加油站', area: '伸港鄉', x: -55, y: -66, w: 3, h: 1, icon: 'gas.png', door: [-54, -65], note: '中彰大橋南端伸港補給站！過橋前先免費加油保養並確認往台中方向路況。' },
    { id: 'lighthouse', n: '王功漁港燈塔', area: '芳苑鄉', x: -172, y: 152, w: 2, h: 1, icon: 'lighthouse.png', cat: 'tourism', door: [-171, 153], note: '芳苑王功黑白條紋燈塔！登塔遠眺台灣海峽可驅散西海岸大範圍迷霧並恢復體力。' },
    { id: 'sugar_factory', n: '溪湖糖廠', area: '溪湖鎮', x: -38, y: 110, w: 3, h: 1, icon: 'sugar-factory.png', cat: 'tourism', enter: 'sugar_factory', door: [-37, 111], note: '百年溪湖糖廠與五分車園區！可進入糖廠販賣部吃免費枝仔冰回血加速。' },
    { id: 'flower_garden', n: '田尾公路花園', area: '田尾鄉', x: 35, y: 159, w: 3, h: 1, icon: 'flower-garden.png', cat: 'tourism', door: [36, 160], note: '花卉之鄉田尾公路花園！賞花散步可回滿體力並獲得花香元氣加速。' },
    { id: 'daodong', n: '和美道東書院', area: '和美鎮', x: -42, y: -60, w: 3, h: 1, icon: 'daodong.png', cat: 'school', enter: 'daodong', door: [-41, -59], note: '彰化國定古蹟道東書院！可步入書院講堂靜心休憩回滿體力、查看彰化全縣風土。' },
    ...COUNTY_LANDMARKS,
  ].map(b => ({ ...b, act: 'landmark', img: b.icon || (b.id + '.svg'),
    door: b.door || [b.x + Math.floor(b.w / 2), b.y + b.h] }));
  const ids = new Map(), protectedCells = new Map(), lots = new Set();
  const key = (x, y) => x * 65536 + y; // 世界格有界，避免每次查詢都建立字串。
  const at = (x, y) => Number.isInteger(x) && Number.isInteger(y) && R.inWorld(x, y) ? protectedCells.get(key(x, y)) : undefined;
  const lotTouches = (lx, ly) => lots.has(R.lotKey(lx, ly));
  const checkedSource = 'docs/world-art/changhua-transit-geo-audit.md';
  const auditSource = 'docs/world-art/changhua-landmarks-audit.md';
  // 已逐筆對照官方公開來源查核之 92 處彰化真實地標（未列於此且非交通／虛構者自動維持 unverified，不標實景認證）
  const AUDITED_SECTIONS = Object.freeze({
    // 古蹟、宗教廟宇、文化館與歷史聚落（28）
    buddha: 'heritage', bagua_arch: 'heritage', confucius_temple: 'heritage', roundhouse: 'heritage',
    'lukang-street': 'heritage', lukang_mazu: 'heritage', lukang_longshan: 'heritage', daodong: 'heritage',
    shengang_fuan: 'heritage', clam_barracks: 'heritage', fuxing_granary: 'heritage', yiyuan_mansion: 'heritage',
    hushanyan_temple: 'heritage', bagua_kiln: 'heritage', baozang_temple: 'heritage', xingxian_academy: 'heritage',
    police_museum: 'heritage', yusan_hall: 'heritage', luocuo_church: 'heritage', shunze_temple: 'heritage',
    gushan_temple: 'heritage', qingshuiyan_temple: 'heritage', beidou_dianan: 'heritage', beidou_redbrick_mkt: 'heritage',
    erlin_cane_hall: 'heritage', erlin_renhe: 'heritage', zhutang_cihang: 'heritage', zhutang_banyan: 'heritage',
    // 醫療院所（7）
    cch_hospital: 'medical', showchwan_ch: 'medical', cb_showchwan: 'medical', lukang_cch: 'medical',
    yl_cch_hospital: 'medical', changhua_mohw_hosp: 'medical', erlin_cch: 'medical',
    // 大專院校與特色校園（4）
    ncue_campus: 'campus', ctu_campus: 'campus', dayeh_uni: 'campus', cundong_library: 'campus',
    // 產業園區與企業總部（7）
    ind_quanxing: 'industry', ind_changbin: 'industry', ind_fuxing: 'industry', chengshin_hq: 'industry',
    mingdao_greenway: 'industry', erlin_tech_park: 'industry', fangyuan_ind: 'industry',
    // 觀光景點、濕地漁港、觀光工廠、夜市與步道（46）
    skybridge_rail: 'tourism', jingcheng_nightmarket: 'tourism', glass_museum: 'tourism', karisen_rainbow: 'tourism',
    white_dolphin_house: 'tourism', fiddler_crab_shore: 'tourism', rouzongjiao_beach: 'tourism', cookie_academy: 'tourism',
    dairy_village: 'tourism', maxing_carousel: 'tourism', jasmine_hall: 'tourism', tiaoshui_trail: 'tourism',
    lychee_park: 'tourism', baiguoshan_park: 'tourism', tengshan_trail: 'tourism', longdeng_park: 'tourism',
    double_heart_pond: 'tourism', jinchang_cafe: 'tourism', chengmei_garden: 'tourism', mushroom_tribe: 'tourism',
    sugar_factory: 'tourism', wu_dough_museum: 'tourism', military_plane_park: 'tourism', xihu_market: 'tourism',
    nanxin_mural: 'tourism', tianzhong_kiln: 'tourism', loho_socks_museum: 'tourism', taiwan_socks_museum: 'tourism',
    babao_canal_park: 'tourism', yuanquan_story_house: 'tourism', monkey_edu_hall: 'tourism', beidou_river_park: 'tourism',
    flower_garden: 'tourism', yixin_garden: 'tourism', tenway_glasshouse: 'tourism', rice_castle: 'tourism',
    baibao_village: 'tourism', xizhou_park: 'tourism', wanjing_garden: 'tourism', deer_world: 'tourism',
    lighthouse: 'tourism', wanggong_bow_bridge: 'tourism', fangyuan_skywalk: 'tourism', taixi_mural: 'tourism',
    xigang_harbor: 'tourism', zhutang_kapok: 'tourism',
  });
  // 只宣告已有查核依據的官方來源。虛構據點明確標為 fiction，未查核項目維持 unverified。
  const list = Object.freeze(landmarks.map(b => {
    const type = b.cat || (b.id.startsWith('gas_') ? 'fuel' : b.id);
    const transport = ['station', 'bus', 'minsheng'].includes(type);
    const fictional = type === 'fuel' || b.id.startsWith('lukang_shop_');
    const audited = !fictional && !transport && Object.hasOwn(AUDITED_SECTIONS, b.id);
    const source = transport ? checkedSource : audited ? auditSource + '#' + AUDITED_SECTIONS[b.id] : 'geography.js@3c2c9ab';
    const interactions = ['visit'];
    if (b.enter) interactions.push('enter');
    if (type === 'bus' || type === 'station') interactions.push('transit');
    const entry = Object.freeze({
      ...b, state: R.locked(...b.door) ? 'closed' : 'open', n: fictional ? b.n + '（虛構）' : b.n, door: Object.freeze([...b.door]), type, version: 1,
      zone: transport ? 'public' : 'protected', protection: 'fixed',
      expansion: Object.freeze([]), spawn: 'region-open', interactions: Object.freeze(interactions),
      origin: fictional ? 'fiction' : (transport || audited) ? 'geographic' : 'unverified', source
    });
    if (ids.has(b.id)) throw new Error('地標 ID 重複 ' + b.id);
    ids.set(b.id, entry);
    for (const [x, y] of [...R.cells(entry, entry.x, entry.y), entry.door]) {
      if (!Number.isInteger(x) || !Number.isInteger(y) || !R.inWorld(x, y)) throw new Error('地標超界 ' + b.id);
      if (at(x, y) && at(x, y) !== entry) throw new Error('地標重疊 ' + b.id);
      protectedCells.set(key(x, y), entry);
      lots.add(R.lotKey(...R.lotOf(x, y)));
    }
    return entry;
  }));
  function discovery(id, seen) {
    const b = ids.get(id);
    if (!b || b.state === 'closed') return 'closed';
    const visited = typeof seen === 'function' ? seen(...b.door) : typeof seen === 'boolean' ? seen : seen?.has?.(id);
    return visited ? 'seen' : 'unseen';
  }
  function zone(x, y) {
    if (!R.inWorld(x, y) || R.locked(x, y)) return 'protected';
    if (at(x, y)) return at(x, y).zone;
    if (R.bridgeAt(x, y)) return 'public';
    if (R.coreTerrain(x, y)) return 'protected';
    const lot = R.lotOf(x, y);
    if (R.isPublicLot(...lot)) return 'public';
    return R.lotInside(...lot) ? 'free' : 'nature';
  }

  // 不更改 solid 或既有資產。入口、可穿過的地下道與地板都要保留。
  function reserved(x, y) {
    return !Number.isInteger(x) || !Number.isInteger(y) || !R.inWorld(x, y) ||
      !!at(x, y) || R.fixedBase(x, y) || R.coreTerrain(x, y);
  }
  function blockedObject(W, o) {
    if (!o || !Object.hasOwn(W.defs, o.d)) return true;
    return R.cells(W.defs[o.d], o.x, o.y).some(([x, y]) => reserved(x, y));
  }
  // 只接收 Town.plan 算出的內部事件。舊物件和新位置都要檢查，不能藉反向事件覆蓋。
  function denies(W, ev) {
    switch (ev.e) {
      case 'o+': {
        const old = W.objs.get(ev.o.id);
        return !!old || blockedObject(W, ev.o);
      }
      case 'o~': {
        const old = W.objs.get(ev.id);
        return blockedObject(W, old) || blockedObject(W, { ...old, ...ev });
      }
      case 'o-': return blockedObject(W, W.objs.get(ev.id));
      case 't': return reserved(ev.x, ev.y);
      case 'l': return R.isPublicLot(ev.lx, ev.ly) || !R.lotInside(ev.lx, ev.ly);
      case 'n': return false; // 採集、擊退後的計時，不改地形或建物。
      default: return true;
    }
  }
  // 候選版本搭配完整舊存檔跑預檢（受保護格、同層物件互撞、出生點可通行）。呼叫端須先拒絕有衝突的版本，不能複寫玩家資料。
  function conflicts(W, opts) {
    const issues = [];
    const seen = new Map();
    const spawnList = [M.spawn, ...(Array.isArray(opts?.spawns) ? opts.spawns : [])];
    const spawnKeys = new Set(spawnList.filter(p => Array.isArray(p) && Number.isInteger(p[0]) && Number.isInteger(p[1])).map(p => p[0] + ',' + p[1]));
    const reportedSpawn = new Set();
    for (const o of W.objs.values()) {
      if (blockedObject(W, o)) issues.push({ kind: 'object', id: o.id });
      if (!o || !Object.hasOwn(W.defs, o.d)) continue;
      const def = W.defs[o.d];
      const layer = R.layerOf(def);
      const isSolid = R.solidDef(def);
      for (const [x, y] of R.cells(def, o.x, o.y)) {
        const cell = x + ',' + y;
        const lk = layer + ':' + cell;
        if (seen.has(lk)) {
          issues.push({ kind: 'overlap', id: o.id, other: seen.get(lk), cell });
        } else {
          seen.set(lk, o.id);
        }
        if (isSolid && spawnKeys.has(cell) && !reportedSpawn.has(cell + ':' + o.id)) {
          reportedSpawn.add(cell + ':' + o.id);
          issues.push({ kind: 'spawn', id: o.id, cell });
        }
      }
    }
    for (const [k, tv] of W.tiles.entries()) {
      const [x, y] = k.split(',').map(Number);
      if (reserved(x, y)) issues.push({ kind: 'tile', id: k });
      if (spawnKeys.has(k) && typeof tv === 'number' && R.SOLID_T.has(tv)) {
        issues.push({ kind: 'spawn', id: k, cell: k });
      }
    }
    for (const k of W.lots.keys()) {
      const [lx, ly] = k.split(',').map(Number);
      if (denies(W, { e: 'l', lx, ly })) issues.push({ kind: 'lot', id: k });
    }
    if (Array.isArray(opts?.spawns)) {
      for (const p of opts.spawns) {
        if (!Array.isArray(p) || !Number.isInteger(p[0]) || !Number.isInteger(p[1]) || !R.inWorld(p[0], p[1])) {
          issues.push({ kind: 'spawn', id: String(p), cell: String(p) });
        } else if (typeof W.solid === 'function' && W.solid(p[0], p[1])) {
          const cell = p[0] + ',' + p[1];
          if (![...reportedSpawn].some(s => s.startsWith(cell + ':'))) issues.push({ kind: 'spawn', id: cell, cell });
        }
      }
    }
    return issues;
  }
  // 區域擴張離線預檢（依 LANDMARK_POLICY.md）：固定種子、區域版本、來源、合法可通行入口與保護／舊建地無衝突。
  function auditRegion(spec, W) {
    const issues = [];
    if (!spec || typeof spec !== 'object') return Object.freeze({ ok: false, issues: Object.freeze(['invalid-spec']) });
    if (typeof spec.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{1,31}$/.test(spec.id)) issues.push('invalid-id');
    if (!Number.isSafeInteger(spec.seed) || spec.seed < 0) issues.push('invalid-seed');
    if (!Number.isSafeInteger(spec.version) || spec.version < 1) issues.push('invalid-version');
    if (typeof spec.source !== 'string' || !spec.source.trim()) issues.push('missing-source');
    if (!Array.isArray(spec.entry) || spec.entry.length !== 2 || !Number.isInteger(spec.entry[0]) || !Number.isInteger(spec.entry[1])) {
      issues.push('invalid-entry');
    } else {
      const [ex, ey] = spec.entry;
      if (!R.inWorld(ex, ey)) issues.push('entry-out-of-world');
      else if (R.SOLID_T.has(R.baseTile(ex, ey))) issues.push('entry-solid-terrain');
      else if (at(ex, ey) && !at(ex, ey).ground) issues.push('entry-on-landmark');
      else if (W && typeof W.solid === 'function' && W.solid(ex, ey)) issues.push('entry-blocked');
    }
    if (spec.bounds) {
      const { x0, y0, x1, y1 } = spec.bounds;
      if (![x0, y0, x1, y1].every(Number.isInteger) || x0 >= x1 || y0 >= y1) {
        issues.push('invalid-bounds');
      } else {
        const overlapsOld = x0 < R.OLD.x1 && x1 > R.OLD.x0 && y0 < R.OLD.y1 && y1 > R.OLD.y0;
        if (overlapsOld && !spec.allowOldOverlap) issues.push('bounds-overlaps-old-lots');
      }
    }
    return Object.freeze({ ok: issues.length === 0, issues: Object.freeze(issues) });
  }
  const byId = id => ids.get(id) || null;
  const summary = Object.freeze({
    total: list.length,
    geographic: list.filter(b => b.origin === 'geographic').length,
    fiction: list.filter(b => b.origin === 'fiction').length,
    unverified: list.filter(b => b.origin === 'unverified').length,
    protectedCells: protectedCells.size,
    protectedLots: lots.size,
  });
  const stats = () => summary;
  Q.LANDMARKS = Object.freeze({ list, at, byId, stats, discovery, zone, lotTouches, reserved, denies, conflicts, auditRegion, stop });
})(typeof window !== 'undefined' ? window.Q : globalThis.Q);
