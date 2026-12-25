// 星鴻大富翁（派對版）規則，地圖在 party-map.js。純函式：不碰畫面、時鐘、儲存、網路。
// act(狀態, 動作) 回傳新狀態，過程依序寫在 events 給畫面播放。輪到誰決定看 s.ask。
(function (Q) {
  'use strict';
  const M = Q.PartyMap, T = M.tiles, N = T.length, { START, FORK, side, next, prev, ahead } = M;
  // ===== 數值全部在這裡調 =====
  const ROUNDS = 10, CASH = 2000, SALARY = 600, GIFT = 800, BET = 200, HAND = 5, RAGE = 3;
  // 依地價級：鄉、鎮、市區
  const COST = [[300, 400, 700], [500, 600, 1000], [800, 1000, 1600]];              // 買地、蓋大樓、蓋豪宅
  const TOLL = [[0, 300, 800, 1800], [0, 400, 1000, 2400], [0, 700, 1700, 4000]];   // 空地、透天、大樓、豪宅
  const PIT = 300, BOWL = 100, BUMP = 200, RAM = 600, FEE = 200, TIP = 100, FILM = 500, WRAP = 3;
  const STAY = 3, BITE = 150, ALMS = 300, TAX = .2, BLAST = 6, FUSE = 3, BWEI = 1000;   // 神明待幾回合、虎爺經過一棟咬多少、濟公每回合摸多少、查稅和強盜的比例、沖天炮炸退幾格、定時炸彈第幾回合爆、聖筊獎金
  const SICK = 1, JAIL = 2, BAIL = 500, FOLK = 3, HERD = 3, SWEEP = 12, PHOTO = 200;   // 住院停幾回合、坐牢停幾回合、保釋金、路上同時有幾個路人、幾隻坐騎、機器人掃幾格、變裝被拍照的封口費
  const FARE = 300, FINE = 500, BALLOON = 200, INCENSE = 200, PARADE = 6, FLOOD = 3, BEAM = 3;
  const GOODS = 3, CARD = 300, FENCE = 300, WATER = 100, SHOT = 2, MOST = 4;   // 店裡一次擺幾張卡、沒標價的一張多少、黑市收一張多少、水費一棟多少、元氣針多幾顆骰子、一次最多擲幾顆
  const NUKE = 4, SHUT = 1, MART = 300, PACT = 3, DREAM = 2;   // 核彈往前後各炸幾格、查封到下幾輪結束、每多一間連鎖店加多少、結盟幾輪、夢遊幾回合
  const SEER = 800;   // 塞給算命師多少，他就照你說的算
  // 算命結果 [籤, 接下來三回合每回合的錢, 可能發生的事]；DIE 是骰到幾點抽到哪一支，凶多吉少
  const OMENS = [
    ['大吉', 600, ['路邊撿到金項鍊', '欠你錢的人突然良心發現', '刮刮樂中獎']],
    ['小吉', 300, ['冬天外套口袋摸到錢', '老闆找錢找多了', '發票中小獎']],
    ['平', 0, []],
    ['小凶', -300, ['踩到狗屎，鞋子報銷', '手機掉進水溝', '錢包忘在計程車上']],
    ['大凶', -600, ['被花盆砸到頭', '新車被刮一整排', '接到詐騙電話還匯了款']],
  ];
  const DIE = [4, 4, 3, 2, 1, 0];

  const kind = t => T[t].kind;
  const LOTS = T.flatMap((x, t) => x.kind === 'lot' ? [t] : []);
  const PODS = 4;   // 夥伴球有幾種顏色
  const HANDS = ['石頭', '布', '剪刀'];   // 後一個贏前一個，石頭贏剪刀
  const HOUSE = ['空地', '透天', '大樓', '豪宅'];
  const COLLEAGUES = ['wen', 'niu', 'geng', 'xin', 'xian', 'ami', 'jing', 'qi'];

  const ROLES = {
    wen:  { ult: '飛到任何一格，再照常擲骰', ally: '每次多走 1 步', tag: '多走 1 步' },
    niu:  { ult: '擲三顆骰子，沿路撞到的人掉錢給你', ally: '碰到別人時撞掉他 $' + BUMP, tag: '幫你撞人' },
    geng: { ult: '幫全場算命，效果三回合，自己必定大吉', ally: '機會命運抽兩張選一張', tag: '命運二選一' },
    xin:  { ult: '別人最貴的房子包膜：先收 $' + FILM + '，三輪租金也歸你', ally: '房子拆不掉，颱風吹不倒', tag: '保護房子' },
    xian: { ult: '這回合沿路灑豆花，踩到就滑倒掉錢', ally: '每回合在身後放一碗豆花，踩到的人賠你 $' + BOWL, tag: '放豆花' },
    ami:  { ult: '指定點數先走一趟，走完再擲骰', ally: '骰不滿意可重擲一次', tag: '骰子重擲' },
    jing: { ult: '對手各繳補件費，一輪收不到租', ally: '過路費打對折', tag: '過路費半價' },
    qi:   { ult: '對手各付打賞，下回合只能走 1 步', ally: '猜拳平手算你贏', tag: '猜拳平手贏' },
    kai:  { ult: '瞬移到最近的紅包，再照常擲骰' },
  };
  // 神明：走到就跟著你三回合，一個人只能跟一位，每位全場只有一尊。歪神碰到別人就換人跟。
  // small、big 是小神、大神的 [地圖上那一行小字, 完整說明, 台詞]；只有 one 的不分大小
  const GODS = {
    wealth: { n: '財神', small: ['過路費半價', '當場給你 $500，過路費付一半', '小錢也是錢，先拿著'], big: ['過路費全免', '當場給你 $1,000，過路費和機會命運的扣款都不用付', '跟我混，吃香喝辣'] },
    luck:   { n: '福神', small: ['可能多蓋一層', '當場抽 1 張卡，買地、加蓋有一半機會多送一層', '我盡量，不保證喔'], big: ['必定多蓋一層', '當場抽 2 張卡，買地、加蓋都多送一層，機會命運的壞事不算你的', '有我在，穩的啦'] },
    earth:  { n: '土地公', art: 'tudi', one: ['停下就占地', '停在別人的房子，整棟變你的', '來，這塊地歸你'] },
    mazu:   { n: '媽祖', one: ['整人卡全接住', '誰出牌整你、挖坑害你，媽祖都接住丟回去。歪神和定時炸彈也近不了身', '孩子別怕，有我在'] },
    angel:  { n: '天使', one: ['沿路加蓋', '走過的房子全部加蓋一層，別人的也會', '包工包料，不用謝'] },
    tiger:  { n: '虎爺', one: ['沿路咬屋主', '經過別人的房子，就從屋主身上咬 $' + BITE + ' 回來', '吼～屋主出來，錢留下'] },
    monk:   { n: '濟公', one: ['劫富濟貧', '每回合從現金最多的對手口袋摸 $' + ALMS + ' 給你', '有錢人的口袋，借我摸一下'] },
    prince: { n: '三太子', one: ['多一顆骰子', '踩上風火輪，多擲一顆骰子，擋路的人全部踢飛', '閃開，本太子趕時間'] },
    poor:   { n: '窮神', bad: true, small: ['付錢多五成', '當場掉 $300，付出去的錢都多五成', '兄弟，借點錢花花'], big: ['付錢加倍', '當場分給每位對手 $300，付出去的錢都加倍', '你的就是大家的，來，分一分'] },
    jinx:   { n: '衰神', bad: true, small: ['蓋房常失敗', '當場丟 1 張卡，買地、加蓋有一半機會失敗', '嘿嘿，抽你一張'], big: ['蓋房必失敗', '當場丟一半的卡，買地、加蓋一定失敗', '從今天起，你做什麼都不會成'] },
    devil:  { n: '惡魔', bad: true, one: ['沿路拆房', '走過的房子全部拆一層，自己的也會', '這棟，看了就礙眼'] },
    death:  { n: '死神', bad: true, one: ['倒數住院', '三回合內沒碰到別人甩掉，就直接住院', '時間到了，我會來收'] },
    imp:    { n: '魔神仔', bad: true, one: ['倒退走', '牽著你倒退走', '來～跟我走'] },
    aunt:   { n: '虎姑婆', bad: true, one: ['叼走夥伴', '每回合叼走一位夥伴，沒夥伴就叼卡片', '乖，開門，讓姑婆咬一口'] },
  };
  // 一位神明完整的名字和說明；g 是 { k, big }
  const god = g => { const x = GODS[g.k], [tag, d, q] = x.one || (g.big ? x.big : x.small); return { n: (x.one ? '' : g.big ? '大' : '小') + x.n, tag, d, q, bad: !!x.bad }; };
  const idol = g => 'god-' + (GODS[g.k].art || g.k) + (GODS[g.k].one || g.big ? '' : '-s');   // 圖檔名；大神小神各有各的圖
  const GOOD = Object.keys(GODS).filter(k => !GODS[k].bad), BAD = Object.keys(GODS).filter(k => GODS[k].bad);
  // 坐騎：大家都從走路（1 顆骰子）開始，去店裡買、路上撿、出牌才有。at 哪間店賣、fee 多少錢；ram 撞飛野狗，hop 跳過地上的陷阱，plate 有車牌、會被警察攔
  const RIDES = {
    scooter: { n: '機車', on: '騎上', at: 'garage', fee: 500, dice: 2, plate: true, d: '擲 2 顆骰子，遇到警察會被拖吊' },
    boar:    { n: '野豬', on: '跨上', at: 'stable', fee: 600, dice: 2, ram: true, d: '擲 2 顆骰子，野狗擋路直接撞飛' },
    ball:    { n: '貢丸', on: '踩上', at: 'stable', fee: 500, dice: 2, hop: true, d: '擲 2 顆骰子，彈過地上所有的陷阱' },
    car:     { n: '跑車', on: '開上', at: 'garage', fee: 1200, dice: 3, plate: true, ram: true, d: '擲 3 顆骰子，野狗也擋不住，遇到警察會被拖吊' },
    ufo:     { n: '肉圓飛碟', on: '坐上', at: 'stable', fee: 1500, dice: 3, ram: true, hop: true, d: '擲 3 顆骰子，用飛的，野狗和地上的陷阱都碰不到' },
  };
  const diceOf = p => RIDES[p.ride]?.dice || 1;
  // 大富翁4 的 30 張卡片、13 種道具都在這裡，另外加了自己的。
  // pick：player 選一位對手（self 也能選自己），tile 選一格；react：輪不到自己出，時候到了才用。
  // tool：道具店賣的，其他在卡片店；rare：只有黑市商人賣；fee：價錢，沒寫就是 CARD
  const CARDS = {
    dice:    { tool: true, n: '遙控骰子', d: '往前 1 到 6 格，自己選', pick: 'tile' },
    cone:    { tool: true, n: '路障', d: '放在前面 6 格內，下一個經過的人得停下來', pick: 'tile' },
    pit:     { tool: true, n: '挖個坑', d: '在腳下挖坑，下一個經過的人掉進去賠 $' + PIT },
    mine:    { tool: true, fee: 400, n: '地雷', d: '埋在前面 6 格內，下一個踩到的人炸進醫院', pick: 'tile' },
    bomb:    { tool: true, n: '定時炸彈', d: '綁在對手身上，兩回合內沒碰到別人甩掉，就爆炸送醫院', pick: 'player' },
    rocket:  { tool: true, n: '沖天炮', d: '把對手炸飛，倒退 ' + BLAST + ' 格', pick: 'player' },
    missile: { tool: true, fee: 500, n: '飛彈', d: '轟對手站的地方，前後一格的房子拆一層，人都送醫院', pick: 'player' },
    worker:  { tool: true, fee: 400, n: '機器工人', d: '選一棟自己的房子，馬上加蓋一層', pick: 'tile' },
    robo:    { tool: true, n: '機器娃娃', d: '踢光前面 ' + SWEEP + ' 格的陷阱、路人和歪神' },
    ...RIDES,
    dozer:   { tool: true, rare: true, fee: 800, n: '工程車', d: '這回合改開工程車，沿路別人的房子全部拆一層' },
    warp:    { tool: true, rare: true, fee: 600, n: '傳送機', d: '把任何一個人送到任何一格。送自己的話，辦完事還能擲骰', pick: 'player', self: true },
    rewind:  { tool: true, rare: true, fee: 1000, n: '時光機', d: '全場回到上一輪開始的樣子：錢、房子、位置都還原' },
    nuke:    { tool: true, rare: true, fee: 1200, n: '核子飛彈', d: '對手前後 ' + NUKE + ' 格的房子全部夷平，人都送醫院。站太近連自己也炸', pick: 'player' },

    wreck:   { n: '拆除卡', d: '對手最貴的房子拆掉一層', pick: 'player' },
    monster: { fee: 500, n: '怪獸卡', d: '放出暴走鬥雞，把對手最貴的房子整棟踩平', pick: 'player' },
    raze:    { rare: true, fee: 1000, n: '惡魔卡', d: '選一個商圈，整條街的房子全部夷平，自己的也算', pick: 'tile' },
    grow:    { fee: 600, n: '天使卡', d: '選一個商圈，整條街的房子全部加蓋一層，別人的也算', pick: 'tile' },
    seize:   { fee: 400, n: '查封卡', d: '選一個商圈，對手在那裡的房子到下一輪結束都收不到過路費', pick: 'tile' },
    hike:    { n: '漲價卡', d: '你的過路費全部雙倍，到你下回合為止' },
    mart:    { fee: 400, n: '改建卡', d: '自己一棟房子改成連鎖店。每有一間，所有連鎖店的過路費都多 $' + MART, pick: 'tile' },
    buyout:  { n: '購地卡', d: '照原價買下你腳下這棟別人的房子' },
    auction: { fee: 400, n: '拍賣卡', d: '把你腳下這棟別人的房子拍賣掉，錢歸你' },
    swap:    { fee: 500, n: '換地卡', d: '拿你最便宜的房子，換對手最貴的', pick: 'player' },
    switch:  { fee: 500, n: '換屋卡', d: '地還是各自的，上面的樓對調：你最矮的換他最高的', pick: 'player' },
    share:   { n: '均富卡', d: '全場現金平分' },
    split:   { fee: 400, n: '均貧卡', d: '跟一位比你有錢的對手，兩個人的現金平分', pick: 'player' },
    tax:     { n: '查稅卡', d: '對手的現金課兩成，稅金歸你', pick: 'player' },
    steal:   { n: '搶奪卡', d: '從對手手上搶走一張卡', pick: 'player' },
    frame:   { fee: 400, n: '陷害卡', d: '報警抓對手，關進看守所', pick: 'player' },
    turtle:  { n: '烏龜卡', d: '對手騎上烏龜，兩回合都只能走 1 步', pick: 'player' },
    seal:    { n: '停留卡', d: '貼上定身符，對手下回合動不了', pick: 'player' },
    flip:    { n: '轉向卡', d: '選一個人向後轉，下次擲骰倒著走，選自己也可以', pick: 'player', self: true },
    dream:   { fee: 400, n: '夢遊卡', d: '對手閉著眼睛亂走兩回合，不能買東西，也收不到過路費', pick: 'player' },
    sleep:   { fee: 500, n: '冬眠卡', d: '所有對手睡著，下回合動不了' },
    pact:    { n: '同盟卡', d: '跟一位對手結盟三輪，互相不收過路費。出牌或找人衝著盟友去，就破局', pick: 'player' },
    god:     { n: '請神符', d: '隨機請一位好神明跟著你' },
    send:    { n: '送神符', d: '把你身上的歪神踢給對手', pick: 'player' },
    jinx:    { n: '請衰神', d: '讓衰神跟著一位對手', pick: 'player' },
    nope:    { n: '想得美', d: '別人的牌或找來的人衝著你來時，當場擋掉', react: true },
    avenge:  { n: '復仇卡', d: '別人的牌或找來的人衝著你來，他自己也嘗到一樣的下場。嫁禍、上車、紅線、傳送、送神、平分、挖角、買賣對調房地的牌不算', react: true },
    pardon:  { n: '免罪卡', d: '要被關進看守所，或要被催眠夢遊時，自動幫你擋掉', react: true },
    free:    { n: '免費卡', d: '踩到別人的房子時拿出來，過路費不用付', react: true },
    treat:   { n: '嫁禍卡', d: '踩到別人的房子時，叫另一位對手幫你付', react: true },
    drag:    { n: '上車！', d: '載對手去你最貴的房子付過路費', pick: 'player' },
    poach:   { n: '挖角', d: '把對手的夥伴全部帶走', pick: 'player' },
    thread:  { n: '月老紅線', d: '把對手拉到你身邊，夥伴順便帶走', pick: 'player' },
    dress:   { n: '變裝卡', d: '幫對手挑一套造型，穿三回合，碰到誰都要付 $' + PHOTO + ' 封口費', pick: 'player' },
    bwei:    { n: '擲筊', d: '聖筊拿 $1,000，笑筊抽一張卡，陰筊沒事' },
  };
  const price = c => CARDS[c].fee || CARD;
  // 三個地方賣的東西不重複：卡片店賣卡片，道具店賣道具，黑市商人只賣兩家店都沒有的狠貨
  const GOOD_AT = { cards: x => !x.tool && !x.rare, tools: x => x.tool && !x.rare, shop: x => x.rare };
  const stock = id => Object.keys(CARDS).filter(c => !RIDES[c] && GOOD_AT[id](CARDS[c]));
  // 每個人三套丟臉造型 [名字, 換上那一刻說的話]；圖在 art/rich/doll-*-x.webp，一列一套
  const LOOKS = {
    geng: [['天鵝湖', '笑什麼，這叫藝術'], ['得道高僧', '施主，過路費還是要付的'], ['招財貓', '手舉了一天，錢呢？']],
    niu:  [['珍珠奶茶', '半糖少冰，不准插我'], ['殭屍大人', '我沒醉，只是關節比較硬'], ['香蕉人', '誰再剝一次試試看']],
    wen:  [['彰化肉圓', '這個真的不在活動流程裡'], ['歌仔戲小生', '看我這對眉毛，帥不帥'], ['恐龍', '手太短，搆不到卡片']],
    xin:  [['易碎品', '包別人包到自己了'], ['大公雞', '咕咕咕，正能量起床號'], ['人形三角錐', '前方施工，請改道']],
    xian: [['一碗豆花', '不要攪我，會碎'], ['樹懶', '等…等…我…'], ['貴婦', '這條街我買了']],
    ami:  [['棉被捲', '終於可以光明正大睡覺'], ['紙箱機器人', 'AI 說這套很適合我'], ['鬧鐘', '我自己先被吵醒了']],
    jing: [['公文山', '我被自己退的件埋了'], ['女皇', '跪著補件'], ['章魚', '八隻手也蓋不完章']],
    qi:   [['仙人掌', '抱我啊，來啊'], ['花布阿嬤', '乖孫，拍好看一點'], ['孔雀', '這張可以，先別修']],
    kai:  [['舞獅', '這是我的選擇'], ['聖誕樹', '不要插電'], ['大棕熊', '蜂蜜是我的底線']],
  };
  // 花錢請人去整對手：看守所有四大惡人，醫院出救護車，診所打麻醉針（at 是在哪裡請的）
  const HIRES = {
    thief:  { q: '我只是借一下', n: '小偷', fee: 200, d: '偷他一張卡片給你' },
    robber: { q: '把錢交出來！', n: '強盜', fee: 300, d: '搶他兩成現金給你' },
    spy:    { q: '你的行程我都知道', n: '間諜', fee: 300, d: '策反他一位夥伴，跳槽來幫你' },
    thug:   { q: '這棟看起來不太牢喔', n: '流氓', fee: 600, d: '砸他最貴的房子一層，再把人打進醫院' },
    nurse:  { at: 'hospital', q: '不用解釋，躺好', n: '救護車', fee: 500, d: '把他抓來住院，下回合動不了，坐騎也沒了' },
    doctor: { at: 'clinic', q: '一下就不痛了', n: '麻醉針', fee: 300, d: '讓他睡著，下回合動不了' },
  };
  // 路人：走到就碰上
  const FOLKS = {
    dog:    { tag: '會咬人', q: '吼…汪汪汪！', n: '野狗', d: '咬人，走到就送醫院。騎野豬、開跑車、坐飛碟的不怕' },
    cop:    { tag: '專抓車', q: '行照駕照拿出來', n: '警察', d: '專攔機車和跑車，罰 $' + FINE + '，車子拖吊' },
    crew:   { tag: '施工擋路', q: '急什麼急，繞路啦', n: '工程車', d: '擋在路上，走到就得停下來。施工中的房子收不到過路費' },
    beggar: { tag: '伸手要錢', q: '行行好…手錶是撿到的', n: '乞丐', d: '走到就被要走 $200' },
    stylist: { tag: '幫人變裝', q: '親愛的，你這樣不行', n: '造型師', d: '走到就能指定一個人，幫他挑一套丟臉造型穿三回合' },
    seer:   { tag: '算吉凶', q: '我看你印堂發黑…', n: '算命師', d: '走到就能指定一個人算命，吉凶跟著他三回合' },
    thief:  { tag: '摸走卡片', q: '借過，借過', n: '扒手', d: '走到就被摸走一張卡，沒卡就摸走 $300' },
    dealer: { tag: '賣狠貨', q: '好東西都在這，來源不要問', n: '黑市商人', d: '走到就能買別的地方沒賣的狠貨，也收購你手上的卡' },
  };

  const rand = (s, n) => {
    s.rng = (Math.imul(s.rng, 1664525) + 1013904223) >>> 0;
    return Math.floor(s.rng / 4294967296 * n);
  };
  const has = (p, c) => p.allies.includes(c);
  const cost = (t, lv) => COST[T[t].tier][lv];                        // 從 lv 級往上蓋一級的錢
  const worth = (t, lv) => COST[T[t].tier].slice(0, lv).reduce((a, b) => a + b, 0);
  const chain = (s, i, z) => LOTS.filter(t => T[t].zone === z && s.lots[t].owner === i).length;   // 同商圈有幾棟
  const end = (t, left, way) => { while (left-- > 0) t = next(t, way); return t; };
  const ends = (t, left) => [...new Set([0, 1].map(w => end(t, left, w)))];
  const reach = (t, n) => [...new Set(Array.from({ length: n }, (_, k) => ends(t, k + 1)).flat())];
  const mine = (s, i) => s.lots.flatMap((l, t) => l.owner === i ? [t] : []);
  const total = (s, i) => s.players[i].cash + mine(s, i).reduce((n, t) => n + worth(t, s.lots[t].lv), 0);
  const rank = s => s.players.map(p => ({ i: p.i, c: p.c, total: total(s, p.i) })).sort((a, b) => b.total - a.total);
  // 同等級取地圖上最前面的一棟，結果固定
  const best = (s, i) => mine(s, i).sort((a, b) => s.lots[b].lv - s.lots[a].lv || a - b)[0];
  const cur = s => s.players[s.turn];
  const foes = (s, i) => s.players.filter(p => p.i !== i);
  const ev = (s, k, o) => { s.events.push({ k, ...o }); };

  // ===== 錢、怒氣、狀態 =====
  function gain(s, i, amt, why) {
    s.players[i].cash += amt;
    ev(s, 'gain', { i, amt, why });
  }
  const ten = n => Math.round(n / 10) * 10;
  const greed = p => is(p, 'poor') ? p.god.big ? 2 : 1.5 : 1;
  const safe = p => (is(p, 'wealth') || is(p, 'luck')) && p.god.big;
  const FLAT = ['toll', 'lose', 'shop', 'bail', 'bribe', 'deed', 'god', 'share'];   // 過路費算的時候已經加過，其他是自己願意花的
  function charge(s, i, amt, to, why) {
    const p = s.players[i];
    if (why === 'event' && safe(p)) { perk(s, i, { g: p.god.k }, '不用付！'); return 0; }
    if (!FLAT.includes(why)) amt = ten(amt * greed(p));
    if (p.cash < amt) {
      for (const t of mine(s, i).sort((a, b) => s.lots[a].lv - s.lots[b].lv || a - b)) {
        if (p.cash >= amt) break;
        p.cash += worth(t, s.lots[t].lv);
        s.lots[t] = { owner: null, lv: 0, wrap: null };
        ev(s, 'sell', { i, t });
      }
    }
    const paid = Math.min(p.cash, amt);
    p.cash -= paid;
    if (to != null) s.players[to].cash += paid;
    ev(s, 'pay', { i, to, amt: paid, why, broke: paid < amt });
    return paid;
  }
  function rage(s, i) {
    const p = s.players[i];
    if (p.rage < RAGE) { p.rage++; ev(s, 'rage', { i, n: p.rage }); }
  }
  // 夥伴（c）或神明（g）的效果發動了，讓畫面演一下
  const perk = (s, i, by, n) => ev(s, 'perk', { i, ...by, n });
  const is = (p, k) => p.god?.k === k;
  const cursed = p => !!p.god && !!GODS[p.god.k].bad;
  // 神明跟上某人。from 是從誰身上來的（大小和剩幾回合照舊），t 是從哪一格來的，都沒有就是從天而降
  function bless(s, i, k, { from = null, t = null } = {}) {
    const p = s.players[i], old = from != null ? s.players[from].god : s.gods.find(g => g.k === k);
    if (is(p, k)) { p.god.left = STAY; return; }
    if (GODS[k].bad && is(p, 'mazu')) {
      if (s.gods.some(x => x.k === k)) { s.gods = s.gods.filter(x => x.k !== k); ev(s, 'gods', { at: s.gods.map(x => ({ ...x })) }); }
      return perk(s, i, { g: 'mazu' }, '歪神快跑！');
    }
    const g = p.god = { k, big: !GODS[k].one && (old?.k === k ? old.big : rand(s, 3) === 0), left: old?.k === k && from != null ? Math.max(1, old.left) : STAY };
    s.gods = s.gods.filter(x => x.k !== k);
    for (const q of s.players) if (q !== p && is(q, k)) q.god = null;
    ev(s, 'god', { i, g: k, big: g.big, left: g.left, from, t });
    if (GODS[k].bad) rage(s, i);
    if (k === 'mazu' && p.bomb != null) { p.bomb = null; ev(s, 'defuse', { i }); }
    if (k === 'wealth') gain(s, i, g.big ? 1000 : 500, 'god');
    if (k === 'luck') for (let n = g.big ? 2 : 1; n--;) draw(s, i);
    if (k === 'poor') { if (g.big) foes(s, i).forEach(q => charge(s, i, 300, q.i, 'god')); else charge(s, i, 300, null, 'god'); }
    if (k === 'jinx') lose(s, p, g.big ? Math.ceil(p.cards.length / 2) : 1, 'jinx');
  }
  function lose(s, p, n, by) {
    const cards = [];
    while (n-- > 0 && p.cards.length) cards.push(...p.cards.splice(rand(s, p.cards.length), 1));
    if (cards.length) ev(s, 'lose', { i: p.i, cards, by });
    return cards.length;
  }
  // 送醫院、關起來：車子沒了，停在那裡幾回合
  const HOSPITALS = T.flatMap((x, t) => ['hospital', 'clinic'].includes(x.id) ? [t] : []), JAILS = T.flatMap((x, t) => x.id === 'jail' ? [t] : []);
  function detain(s, p, k) {
    const spots = k === 'jail' ? JAILS : HOSPITALS, t = spots.find(x => side(x) === side(p.pos)) ?? spots[0];
    Object.assign(p, { stay: { k, left: k === 'jail' ? JAIL : SICK }, ride: null, slow: 0, seal: null, bomb: null });
    ev(s, 'detain', { i: p.i, where: k, from: p.pos, t, left: p.stay.left });
    p.pos = t;
  }
  function dress(s, p, k, by = null) { p.dress = { k, left: STAY }; ev(s, 'dress', { i: p.i, look: k, by }); rage(s, p.i); }
  // 算命：平就是沒事，其他的從他下一回合開始應驗
  function tell(s, p, k, by, die = null) {
    p.omen = OMENS[k][1] ? { k, left: STAY } : null;
    ev(s, 'tell', { i: p.i, omen: k, by, die });
    if (k > 2 && by !== p.i) rage(s, p.i);
  }
  const cast = (s, p, by) => { const n = rand(s, 6); tell(s, p, DIE[n], by, n + 1); };
  function drive(s, p, k, t) { p.ride = k; ev(s, 'ride', { i: p.i, to: k, t }); }   // t：從地圖上哪一格牽走的
  function leave(s, p) { ev(s, 'bye', { i: p.i, g: p.god.k }); p.god = null; }
  const vacant = s => T.map((_, t) => t).filter(t => t !== START && empty(s, t) && ![...s.gods, ...s.roam, ...s.folk, ...s.mounts].some(x => x.t === t) && !s.gifts.includes(t));
  // 地圖上隨時有兩位好神明、兩位歪神、三個路人、三隻坐騎。工程車只停在有地的格子
  function fillGods(s) {
    let more = false;
    for (const pool of [GOOD, BAD]) {
      const free = pool.filter(k => !s.gods.some(g => g.k === k) && !s.players.some(p => is(p, k)));
      while (free.length && s.gods.filter(g => pool.includes(g.k)).length < 2) {
        const spots = vacant(s), k = free.splice(rand(s, free.length), 1)[0];
        s.gods.push({ k, big: !GODS[k].one && rand(s, 3) === 0, t: spots[rand(s, spots.length)] });
        more = true;
      }
    }
    if (more) ev(s, 'gods', { at: s.gods.map(g => ({ ...g })) });
    more = false;
    for (const free = Object.keys(FOLKS).filter(k => !s.folk.some(x => x.k === k)); s.folk.length < FOLK; more = true) {
      const k = free.splice(rand(s, free.length), 1)[0], spots = vacant(s).filter(t => k !== 'crew' || kind(t) === 'lot');
      s.folk.push({ k, t: spots[rand(s, spots.length)] });
    }
    if (more) ev(s, 'folk', { at: s.folk.map(x => ({ ...x })) });
    more = false;
    for (const free = Object.keys(RIDES).filter(k => !s.mounts.some(x => x.k === k)); s.mounts.length < HERD; more = true) {
      const spots = vacant(s); s.mounts.push({ k: free.splice(rand(s, free.length), 1)[0], t: spots[rand(s, spots.length)] });
    }
    if (more) ev(s, 'mounts', { at: s.mounts.map(x => ({ ...x })) });
  }
  function slow(s, q, n) { if (q.stay) return; q.slow = Math.max(q.slow, n); ev(s, 'slow', { i: q.i, n: q.slow }); }
  function draw(s, i, first = false) {   // first：開局那兩張不會有坐騎，坐騎要自己買或撿
    const p = s.players[i], all = Object.keys(CARDS).filter(k => !RIDES[k] || !first && RIDES[k].dice > diceOf(p)), keys = [...all, ...all.filter(k => !CARDS[k].rare)];   // 坐騎卡只給用得到的人；狠貨抽到的機會少一半
    if (p.cards.length >= HAND) return ev(s, 'full', { i });
    const c = keys[rand(s, keys.length)];
    p.cards.push(c);
    ev(s, 'draw', { i, c });
  }
  function lower(s, t, by) {
    const l = s.lots[t], i = l.owner;
    if (--l.lv === 0) s.lots[t] = { owner: null, lv: 0, wrap: null };
    ev(s, 'wreck', { i, t, lv: s.lots[t].lv, by });
  }
  const zone = t => LOTS.filter(x => T[x].zone === T[t].zone);
  const theirs = (s, i, t) => s.lots[t].owner != null && s.lots[t].owner !== i;
  const flat = (s, t, by) => { s.lots[t].lv = 1; lower(s, t, by); };   // 整棟夷平
  const solid = (s, t) => s.lots[t].owner != null && has(s.players[s.lots[t].owner], 'xin');   // 小昕罩著的拆不掉
  const saved = (s, ts) => { for (const i of new Set(ts.filter(x => solid(s, x)).map(x => s.lots[x].owner))) perk(s, i, { c: 'xin' }, '拆不掉！'); };   // 擋下來就跳出來講一聲，一位屋主一次
  // t 往前往後各 r 格
  function around(t, r) {
    let all = [t];
    while (r--) all = [...new Set(all.flatMap(x => [x, ...T.flatMap((_, y) => next(y, 0) === x || next(y, 1) === x || next(x, 0) === y || next(x, 1) === y ? [y] : [])]))];
    return all;
  }
  // 飛彈、核彈：範圍裡的房子拆、人送醫院，出手的人自己也不例外
  function blast(s, by, t, c) {
    const ts = around(t, c === 'nuke' ? NUKE : 1);
    ev(s, 'blast', { i: by, t, ts, c });
    s.folk = s.folk.filter(x => !ts.includes(x.t)); ts.forEach(x => { s.drops[x] = null; });
    for (const x of ts) if (s.lots[x].owner != null && !solid(s, x)) { if (c === 'nuke') flat(s, x, c); else lower(s, x, c); }
    saved(s, ts);
    for (const q of s.players.filter(q => ts.includes(q.pos) && !q.stay)) if (is(q, 'mazu')) perk(s, q.i, { g: 'mazu' }, '毫髮無傷！'); else detain(s, q, 'hospital');
  }
  // 結盟：互相不收過路費；一個人同時只有一位盟友
  function part(s, i) { const p = s.players[i]; if (p.pal) { s.players[p.pal.i].pal = null; p.pal = null; } }
  function bond(s, i, j, until) { part(s, i); part(s, j); s.players[i].pal = { i: j, until }; s.players[j].pal = { i, until }; }
  const pals = (s, i, j) => s.players[i].pal?.i === j && s.players[i].pal.until >= s.round;
  const spend = (p, c, s, k = c, o) => p.cards.includes(c) && (p.cards.splice(p.cards.indexOf(c), 1), ev(s, k, { i: p.i, ...o }), true);   // 時候到了自動用掉的卡
  // 時光機：每輪開始拍一張照。手上的卡不還原，不然時光機會一直回到手上
  const SHOT_OF = ['lots', 'drops', 'gods', 'folk', 'roam', 'mounts', 'gifts', 'stamp', 'players'];
  const photo = s => structuredClone(Object.fromEntries(SHOT_OF.map(k => [k, s[k]])));
  function restore(s, was) { const hands = s.players.map(p => p.cards); Object.assign(s, structuredClone(was)); s.players.forEach((p, i) => { p.cards = hands[i]; }); }
  // 還能加蓋的房子裡等級最高的一棟
  const growable = (s, i) => mine(s, i).filter(t => s.lots[t].lv < 3).sort((a, b) => s.lots[b].lv - s.lots[a].lv || a - b)[0];
  function raise(s, t, price = 0, by) {
    const l = s.lots[t];
    s.players[l.owner].cash -= price;
    ev(s, 'build', { i: l.owner, t, lv: ++l.lv, cost: price, by });
  }
  // 換主人；同商圈湊到第二棟就宣布
  function own(s, t, i, lv) {
    s.lots[t] = { ...s.lots[t], owner: i, lv, wrap: null };   // 連鎖店招牌、封條跟著房子走
    if (chain(s, i, T[t].zone) === 2) ev(s, 'zone', { i, z: T[t].zone });
  }

  // ===== 地圖上碰到的東西 =====
  function join(s, p, t) {
    const got = s.roam.filter(r => r.t === t);
    if (!got.length) return;
    s.roam = s.roam.filter(r => r.t !== t);
    for (const r of got) { p.allies.push(r.c); ev(s, 'ally', { i: p.i, c: r.c }); }
  }
  function meet(s, p, q) {
    if (q.allies.length) {
      ev(s, 'steal', { i: p.i, j: q.i, who: q.allies });
      p.allies.push(...q.allies);
      q.allies = [];
    }
    if (cursed(p) && !q.stay) bless(s, q.i, p.god.k, { from: p.i });
    if (p.bomb != null && is(q, 'mazu')) perk(s, q.i, { g: 'mazu' }, '炸彈？不收！');
    else if (p.bomb != null && q.bomb == null && !q.stay) { q.bomb = p.bomb; p.bomb = null; ev(s, 'bomb', { i: q.i, n: q.bomb, from: p.i }); }
    if (q.dress) charge(s, q.i, PHOTO, p.i, 'photo');
    if (p.dress) charge(s, p.i, PHOTO, q.i, 'photo');
    if (s.parade) charge(s, q.i, INCENSE, p.i, 'incense');
    if (s.ram) { charge(s, q.i, RAM, p.i, 'ram'); rage(s, q.i); }
    else if (has(p, 'niu')) { perk(s, p.i, { c: 'niu' }, '撞！'); charge(s, q.i, BUMP, p.i, 'bump'); }
  }
  // 北圈、南圈各有一個大紅包
  const empty = (s, t) => !s.players.some(p => p.pos === t);
  function putGift(s, w, t) { s.gifts[w] = t; ev(s, 'gift', { w, t }); }
  function newGift(s, w, from) {
    const spots = vacant(s).filter(t => side(t) === w && ahead(from, t) >= 6);
    putGift(s, w, spots[rand(s, spots.length)]);
  }
  const nearGift = (s, p) => [...s.gifts].sort((a, b) => ahead(p.pos, a) - ahead(p.pos, b))[0];
  function takeGift(s, p) {
    const t = p.pos;
    ev(s, 'open', { i: p.i, t });
    gain(s, p.i, GIFT, 'gift');
    newGift(s, side(t), t);
  }
  // 輪到誰，誰才會搶夥伴、丟歪神和炸彈；被別人搬過來的人只有被搶的份
  function arrive(s, p) {
    const me = cur(s);
    for (const q of foes(s, p.i)) if (q.pos === p.pos && (p === me || q === me)) meet(s, me, p === me ? q : p);
    join(s, p, p.pos);
    const g = s.gods.find(x => x.t === p.pos);
    if (g) bless(s, p.i, g.k, { t: p.pos });
    if (s.gifts.includes(p.pos)) takeGift(s, p);
    const x = s.folk.find(n => n.t === p.pos && !MEET.includes(n.k));
    return !!x && bump(s, p, x.k);
  }
  // 停在那一格才牽得走坐騎，路過不算；比現在騎的慢就不換
  function hop(s, p) {
    const m = s.mounts.find(x => x.t === p.pos);
    if (m && !p.stay && RIDES[m.k].dice > diceOf(p)) { s.mounts = s.mounts.filter(x => x !== m); drive(s, p, m.k, m.t); }
  }
  // 碰上路人；回傳 true 代表走不下去了
  function bump(s, p, k) {
    if (k === 'cop' && !RIDES[p.ride]?.plate && !is(p, 'prince')) return false;
    const say = how => ev(s, 'npc', { i: p.i, what: k, t: p.pos, how }), gone = () => { s.folk = s.folk.filter(x => x.k !== k); };
    if (is(p, 'prince')) { gone(); say('kick'); return false; }
    switch (k) {
      case 'crew': say('block'); return true;
      case 'cop': say('ticket'); drive(s, p, null); charge(s, p.i, FINE, null, 'fine'); return false;
      case 'dog': gone(); if (RIDES[p.ride]?.ram || s.crush) { say('hit'); return false; } say('bite'); rage(s, p.i); detain(s, p, 'hospital'); return true;
      case 'beggar': gone(); say('beg'); charge(s, p.i, 200, null, 'beg'); return false;
      case 'thief': gone(); say('steal'); if (!lose(s, p, 1, 'thief')) charge(s, p.i, 300, null, 'thief'); return false;
    }
  }
  // 停下來做生意的三位：自己走到或搭車到、還站得好好的、而且醒著，才會碰上。先記著，walk 或 land 會停下來問
  const MEET = ['stylist', 'seer', 'dealer'];
  function greet(s) {
    const p = cur(s), x = s.folk.find(n => n.t === p.pos && MEET.includes(n.k));
    if (!x || p.stay || s.asleep) return;
    s.folk = s.folk.filter(n => n !== x);
    ev(s, 'npc', { i: p.i, what: x.k, t: p.pos, how: 'meet' });
    s.want = x.k === 'dealer' ? 'shop' : x.k;
  }
  // 不走路直接到。被別人送去的，照付那裡的過路費，不能猜拳
  function fly(s, p, t, how) {
    ev(s, 'fly', { i: p.i, from: p.pos, t, how });
    p.pos = t;
    arrive(s, p);
    const due = p === cur(s) || p.stay ? null : toll(s, p, t);
    if (due && !dodge(s, p, t)) charge(s, p.i, due.fee, due.to, 'toll');
    if (p !== cur(s)) hop(s, p);
  }
  function go(s, left, way) {
    const p = cur(s);
    if (has(p, 'xian') && !s.drops[p.pos]) { perk(s, p.i, { c: 'xian' }, '豆花伺候！'); s.drops[p.pos] = { k: 'bowl', by: p.i }; ev(s, 'drop', { i: p.i, t: p.pos, what: 'bowl' }); }
    walk(s, left, way);
  }
  // 碰到造型師、算命師、黑市商人：停下來選，選完把剩下的步數走完
  function pause(s, left, way) { const k = s.want; s.want = null; if (SPOTS[k]) enter(s, k, left, way); else s.ask = { i: s.turn, k, left, way }; }
  // 走到路口還有步數就先停下來問往哪邊
  function walk(s, left, way = null) {
    const p = cur(s);
    for (; left > 0; left--) {
      const from = p.pos;
      if (from === FORK && way == null && s.asleep) way = rand(s, 2);
      if (from === FORK && way == null && !s.back) { s.ask = { i: p.i, k: 'way', left, to: [0, 1].map(w => end(from, left, w)) }; return; }
      p.pos = s.back ? prev(from) : next(from, way);
      ev(s, 'step', { i: p.i, t: p.pos });
      const l = s.lots[p.pos];
      if (is(p, 'tiger') && l.owner != null && l.owner !== p.i) s.bite[l.owner] = (s.bite[l.owner] || 0) + BITE;
      if (is(p, 'angel') && l.owner != null && l.lv < 3) raise(s, p.pos, 0, 'angel');
      if (is(p, 'devil') && l.owner != null) { if (solid(s, p.pos)) saved(s, [p.pos]); else lower(s, p.pos, 'devil'); }
      if (s.crush && theirs(s, p.i, p.pos)) { const o = l.owner; if (solid(s, p.pos)) saved(s, [p.pos]); else { lower(s, p.pos, 'dozer'); rage(s, o); } }
      if (s.spill && !s.drops[from]) { s.drops[from] = { k: 'bowl', by: p.i }; ev(s, 'drop', { i: p.i, t: from, what: 'bowl' }); }
      if (p.pos === START) { gain(s, p.i, SALARY, 'salary'); draw(s, p.i); const t = growable(s, p.i); if (t != null) raise(s, t); }
      let stop = arrive(s, p);
      const d = s.drops[p.pos];
      if (!stop && d && d.by !== p.i && RIDES[p.ride]?.hop) perk(s, p.i, { r: p.ride }, p.ride === 'ball' ? '彈過去！' : '飛過去！');
      else if (!stop && d && d.by !== p.i && is(p, 'mazu')) {   // 陷阱也接，整個端起來砸回主人頭上
        s.drops[p.pos] = null;
        ev(s, 'bounce', { i: p.i, j: d.by, c: d.k, back: d.k !== 'cone', t: p.pos });
        if (d.k === 'mine') { if (!s.players[d.by].stay) detain(s, s.players[d.by], 'hospital'); } else if (d.k !== 'cone') charge(s, d.by, d.k === 'pit' ? PIT : BOWL, p.i, d.k);
        if (d.k !== 'cone') rage(s, d.by);
      } else if (!stop && d && d.by !== p.i) {
        s.drops[p.pos] = null;
        ev(s, 'trap', { i: p.i, by: d.by, t: p.pos, what: d.k });
        if (d.k === 'pit' || d.k === 'bowl') charge(s, p.i, d.k === 'pit' ? PIT : BOWL, d.by, d.k);
        if (d.k !== 'bowl') { rage(s, p.i); stop = true; }
        if (d.k === 'mine') detain(s, p, 'hospital');
      }
      greet(s);
      if (s.want) return pause(s, stop ? 0 : left - 1, way);
      if (stop) break;
    }
    land(s);
  }

  // ===== 停下來 =====
  // 誰能收、收多少；沒人收得到就回 null
  function toll(s, p, t) {
    const l = s.lots[t];
    if (l.owner == null) return null;
    const to = l.wrap ? l.wrap.by : l.owner;
    if (to === p.i || (s.stamp != null && to !== s.stamp) || s.players[to].stay?.k === 'jail' || s.players[to].dream || l.shut >= s.round || pals(s, p.i, to) || s.folk.some(x => x.k === 'crew' && x.t === t)) return null;
    return { to, fee: ten(rent(s, t) / (has(p, 'jing') ? 2 : 1) / (is(p, 'wealth') ? 2 : 1) * greed(p)) };
  }
  // 牌面上的過路費：連鎖店看總共幾間往上加；屋主在同商圈有兩棟以上就雙倍，收錢的人碰上花季再雙倍
  function rent(s, t) {
    const l = s.lots[t];
    return (TOLL[T[t].tier][l.lv] + (l.mart ? MART * s.lots.filter(x => x.mart && x.owner === l.owner).length : 0)) * (chain(s, l.owner, T[t].zone) > 1 ? 2 : 1) * (s.players[l.wrap ? l.wrap.by : l.owner].bloom ? 2 : 1);
  }
  // 不用付過路費的三種情況：財神免單、土地公直接占下來、免付券
  function dodge(s, p, t) {
    if (is(p, 'wealth') && p.god.big) { perk(s, p.i, { g: 'wealth' }, '免付！'); return true; }
    if (is(p, 'earth')) {
      const was = s.lots[t].owner;
      perk(s, p.i, { g: 'earth' }, '這塊地歸你！');
      ev(s, 'grab', { i: p.i, j: was, t });
      own(s, t, p.i, s.lots[t].lv);
      if (was !== p.i) rage(s, was);
      return true;
    }
    if (!p.free) return false;
    p.free--;
    ev(s, 'coupon', { i: p.i, t });
    return true;
  }
  // 衰神讓房子蓋不成、福神多送一層；大的必中，小的一半機會
  const hit = (s, p, k) => is(p, k) && (p.god.big || rand(s, 2) === 0);
  function flop(s, p) { if (!hit(s, p, 'jinx')) return false; perk(s, p.i, { g: 'jinx' }, '蓋不成！'); return true; }
  function extra(s, p, t) { if (s.lots[t].lv < 3 && hit(s, p, 'luck')) { perk(s, p.i, { g: 'luck' }, '多送一層！'); raise(s, t); } }
  function land(s) {
    const p = cur(s), t = p.pos, l = s.lots[t];
    if (p.stay) return finish(s);
    hop(s, p);
    greet(s);   // 飛過來的，落地才打招呼
    if (s.want) return pause(s, 0, null);
    s.back = false;
    const bitten = Object.entries(s.bite);
    if (bitten.length) { s.bite = {}; perk(s, p.i, { g: 'tiger' }, '咬到錢了！'); bitten.forEach(([o, amt]) => charge(s, +o, amt, p.i, 'tiger')); }
    switch (kind(t)) {
      case 'chance': case 'fate': return event(s, kind(t));
      case 'start': return finish(s);
      case 'card': draw(s, p.i); return finish(s);
      case 'spot': return s.asleep ? finish(s) : enter(s, T[t].id);
    }
    const offer = () => { if (s.asleep) return finish(s); s.ask = { i: p.i, k: 'lot', t, lv: l.lv, fee: cost(t, l.lv) }; };   // 買地、加蓋都先問
    if (l.owner == null) {
      if (p.cash >= cost(t, 0)) return offer();
      ev(s, 'poor', { i: p.i, t });
      return finish(s);
    }
    const due = toll(s, p, t);
    if (!due) {
      if (l.owner !== p.i) ev(s, 'pass', { i: p.i, t });
      else if (l.lv < 3 && p.cash >= cost(t, l.lv)) return offer();
      else ev(s, 'home', { i: p.i, t });
      return finish(s);
    }
    if (dodge(s, p, t)) return finish(s);
    if (has(p, 'jing')) perk(s, p.i, { c: 'jing' }, '打對折！');
    if (is(p, 'poor')) perk(s, p.i, { g: 'poor' }, p.god.big ? '付兩倍！' : '多付五成！');
    if (is(p, 'wealth')) perk(s, p.i, { g: 'wealth' }, '付一半！');
    if (s.asleep) { charge(s, p.i, due.fee, due.to, 'toll'); rage(s, p.i); return finish(s); }
    s.ask = { i: p.i, k: 'toll', t, ...due };
  }

  // 決定買了：空地買下來，自己的往上蓋一層
  function build(s, { t, fee }) {
    const p = cur(s);
    if (flop(s, p)) return finish(s);
    if (s.lots[t].owner == null) { p.cash -= fee; ev(s, 'buy', { i: p.i, t, cost: fee }); own(s, t, p.i, 1); } else raise(s, t, fee);
    extra(s, p, t);
    finish(s);
  }

  // ===== 特殊建築：不能買，進門有老闆接待，挑一樣或直接走 =====
  // host、q：老闆是誰、開口第一句。
  // 每個選項：fee 價錢；ok 現在能不能選；who 要再選一位對手（回傳這位能不能選）；tile 要再選一格；go 發生什麼事，回傳 true 代表後面自己會收尾
  const sell = at => Object.keys(RIDES).filter(k => RIDES[k].at === at).map(k => ({ k, n: RIDES[k].n, art: 'fx-' + k, fee: RIDES[k].fee, d: RIDES[k].d, ok: (s, p) => RIDES[k].dice > diceOf(p), go: (s, p) => drive(s, p, k) }));
  const hire = k => ({ k, n: HIRES[k].n, art: HIRES[k].at ? { nurse: 'fx-ambulance', doctor: 'svc-sleep' }[k] : 'npc-' + k, fee: HIRES[k].fee, d: HIRES[k].d, who: (s, p, q) => hirable(k, q), go: (s, p, q) => { aim(s, { c: 'hire:' + k, by: p.i, to: q.i }); return true; } });
  const south = (s, i) => mine(s, i).filter(t => side(t) === 1);
  const SPOTS = {
    garage: { host: '車行老闆', q: '看車喔？這台昨天才進的，快到你會怕！', d: '賣機車和跑車', picks: sell('garage') },
    stable: { host: '馴獸師', q: '這隻很乖啦，只咬過三個人。', d: '賣野豬、貢丸和肉圓飛碟', picks: sell('stable') },
    cards:  { host: '卡片店老闆娘', q: '抽一張？不行，這裡只能用買的。', d: '卡片三選一，每次進門都不一樣' },
    tools:  { host: '發明家阿公', q: '放心，大部分都不會爆炸。', d: '道具三選一，每次進門都不一樣' },
    shop:   { host: '黑市商人', q: '好東西都在這，來源不要問。', d: '賣別的地方沒有的狠貨，也收購你手上的卡', picks: [
      { k: 'fence', n: '賣一張卡', art: 'ui-coin1', get: FENCE, d: '隨便抽走你手上一張', ok: (s, p) => p.cards.length > 0, go: (s, p) => { lose(s, p, 1, 'fence'); gain(s, p.i, FENCE, 'fence'); } }] },
    sugar:  { host: '冰店老闆娘', q: '火氣這麼大？來，吃冰！', d: '吃冰消火，或吃辣椒冰棒氣到爆', picks: [
      { k: 'ice', n: '請大家吃冰', art: 'svc-ice', d: '對手的怒氣全部歸零', go: (s, p) => foes(s, p.i).forEach(q => { q.rage = 0; ev(s, 'calm', { i: q.i }); }) },
      { k: 'chili', n: '辣椒冰棒', art: 'svc-chili', fee: 300, d: '你的怒氣直接加滿，下回合就能放大招', ok: (s, p) => p.rage < RAGE, go: (s, p) => { p.rage = RAGE; ev(s, 'rage', { i: p.i, n: RAGE }); } }] },
    buddha: { host: '老和尚', q: '施主，心誠則靈。', d: '拜一拜趕走歪神，或點燈請好神明', picks: [
      { k: 'pray', n: '拜一拜', art: 'god-jinx', d: '趕走你身上的歪神，衰神去找最有錢的對手', go: (s, p) => { if (cursed(p)) leave(s, p); bless(s, rank(s).find(r => r.i !== p.i).i, 'jinx'); } },
      { k: 'lamp', n: '點光明燈', art: 'svc-lamp', fee: 400, d: '請一位好神明跟著你', go: (s, p) => { const free = GOOD.filter(k => !is(p, k)); bless(s, p.i, free[rand(s, free.length)]); } }] },
    depot:  { host: '老站長', q: '轉車台很久沒轉人了，想轉誰？', d: '用轉車台把一位對手轉到另一圈', picks: [
      { k: 'turn', n: '開動轉車台', art: 'svc-turn', d: '把他轉到另一圈', who: (s, p, q) => !q.stay, go: (s, p, q) => { rage(s, q.i); fly(s, q, M.twin(q.pos), 'rail'); } }] },
    hospital: { host: '護理長', q: '掛號了沒？下一位！', d: '叫救護車抓人來住院，或把自己治好', picks: [
      { ...hire('nurse'), n: '叫救護車抓人', d: '「我感覺他有病，應該來檢查看看。」抓去住院，他下回合動不了，坐騎也沒了' },
      { k: 'check', n: '全身檢查', art: 'svc-check', fee: 200, d: '歪神、霉運、烏龜、定時炸彈一次治好', ok: (s, p) => sick(p), go: (s, p) => { cure(p); ev(s, 'cure', { i: p.i }); } }] },
    clinic: { host: '值班醫師', q: '先別動，讓我看看。', d: '幫自己打元氣針，或幫對手打麻醉針', picks: [
      { k: 'shot', n: '元氣針', art: 'svc-shot', fee: 300, d: '你下回合多擲 ' + SHOT + ' 顆骰子，一次最多 ' + MOST + ' 顆', ok: (s, p) => !p.boost && diceOf(p) + is(p, 'prince') < MOST, go: (s, p) => { p.boost = SHOT; ev(s, 'boost', { i: p.i, n: SHOT }); } },
      hire('doctor')] },
    market: { host: '夜市大哥', q: '來喔來喔！射氣球，不中也有獎！', d: '射氣球拿錢，或夾娃娃拿卡片', picks: [
      { k: 'dart', n: '射氣球', art: 'svc-dart', d: '骰到幾點就拿幾個 $' + BALLOON, go: (s, p) => { const n = 1 + rand(s, 6); ev(s, 'balloon', { i: p.i, n }); gain(s, p.i, n * BALLOON, 'event'); } },
      { k: 'claw', n: '夾娃娃', art: 'svc-claw', fee: 200, d: '夾到一張卡片', ok: (s, p) => p.cards.length < HAND, go: (s, p) => draw(s, p.i) }] },
    mazu:   { host: '廟祝', q: '媽祖今天心情很好，你運氣不錯。', d: '搭神轎收紅包，或請媽祖跟著你', picks: [
      { k: 'parade', n: '搭神轎', art: 'svc-parade', d: '往前衝 ' + PARADE + ' 格，沿路的人各包 $' + INCENSE + ' 給你', go: s => { s.parade = true; walk(s, PARADE); return true; } },
      { k: 'beg', n: '請媽祖', art: 'god-mazu', fee: 600, d: '媽祖跟著你，誰整你都接住丟回去', ok: (s, p) => !is(p, 'mazu'), go: (s, p) => bless(s, p.i, 'mazu') }] },
    glass:  { host: '館長', q: '不要摸。摸了，就是你的。', d: '照鏡子跟對手換位置，或讓他當場出糗', picks: [
      { k: 'mirror', n: '照鏡子', art: 'svc-mirror', d: '跟他交換位置', who: (s, p, q) => !q.stay && q.pos !== p.pos, go: (s, p, q) => { [p.pos, q.pos] = [q.pos, p.pos]; ev(s, 'swap', { at: s.players.map(x => x.pos) }); } },
      { k: 'magic', n: '魔鏡', art: 'fx-booth', fee: 300, d: '照出他最丟臉的樣子，穿 ' + STAY + ' 回合', who: (s, p, q) => !q.dress, go: (s, p, q) => dress(s, q, rand(s, 3), p.i) }] },
    jail:   { host: '所長', q: '想保誰出去？出事我不負責。', d: '保一位惡人出來，去整你的對手', picks: Object.keys(HIRES).filter(k => !HIRES[k].at).map(hire) },
    hsr:    { host: '站務員', q: '列車即將進站，請問要去哪裡？', d: '付 $' + FARE + '，搭到任何一格', picks: [
      { k: 'ticket', n: '買車票', art: 'svc-ticket', fee: FARE, d: '搭到任何一格', tile: true, go: (s, p, t) => { fly(s, p, t, 'train'); land(s); return true; } }] },
    canal:  { host: '管水阿伯', q: '這個閥門一轉，下面就慘了喔。', d: '放水沖走對手，或收水費', picks: [
      { k: 'flood', n: '開閘門', art: 'svc-gate', d: '南圈的對手全部沖退 ' + FLOOD + ' 格', ok: (s, p) => foes(s, p.i).some(q => side(q.pos) === 1 && !q.stay), go: (s, p) => foes(s, p.i).filter(q => side(q.pos) === 1 && !q.stay).forEach(q => { rage(s, q.i); fly(s, q, back(q.pos, FLOOD), 'water'); }) },
      { k: 'bill', n: '收水費', art: 'svc-bill', d: '對手在南圈的房子，每棟付你 $' + WATER, ok: (s, p) => foes(s, p.i).some(q => south(s, q.i).length), go: (s, p) => foes(s, p.i).forEach(q => { const n = south(s, q.i).length; if (n) charge(s, q.i, n * WATER, p.i, 'water'); }) }] },
    lighthouse: { host: '老船長', q: '這盞燈，照得到別人看不到的東西。', d: '照出大紅包，或照出一位夥伴', picks: [
      { k: 'beam', n: '照出紅包', art: 'gift', d: '南圈的大紅包叫到你前面 ' + BEAM + ' 格', go: (s, p) => { let t = end(p.pos, BEAM); while (!empty(s, t)) t = prev(t); putGift(s, 1, t); } },
      { k: 'find', n: '照出夥伴', art: 'svc-beam', d: '路上的一顆夥伴球直接歸你', ok: s => s.roam.length > 0, go: (s, p) => { const [r] = s.roam.splice(rand(s, s.roam.length), 1); p.allies.push(r.c); ev(s, 'ally', { i: p.i, c: r.c }); } }] },
    flower: { host: '花農阿嬤', q: '少年仔，買花喔？阿嬤算你便宜。', d: '等花季過路費雙倍，或買花抵過路費', picks: [
      { k: 'bloom', n: '等花季', art: 'fx-tag', d: '你的過路費全部雙倍，到你下回合為止', go: (s, p) => { p.bloom = true; ev(s, 'bloom', { i: p.i }); } },
      { k: 'bouquet', n: '買一束花', art: 'svc-bouquet', fee: 200, d: '送給屋主，下次過路費免付', go: (s, p) => { p.free++; ev(s, 'ticket', { i: p.i }); } }] },
  };
  // 身上有沒有醫院治得好的毛病
  const sick = p => cursed(p) || p.slow > 0 || p.bomb != null || !!p.omen && OMENS[p.omen.k][1] < 0;
  function cure(p) { if (cursed(p)) p.god = null; if (p.omen && OMENS[p.omen.k][1] < 0) p.omen = null; p.slow = 0; p.bomb = null; }
  // 這間店擺出來的東西；賣卡片道具的每次進門都不一樣，記在 ask.goods
  const picks = a => [...(a.goods || []).map(c => ({ k: c, card: c, n: CARDS[c].n, art: 'card-' + c, fee: price(c), d: CARDS[c].d, ok: (s, p) => p.cards.length < HAND, go: (s, p) => { p.cards.push(c); ev(s, 'draw', { i: p.i, c }); } })), ...(SPOTS[a.id].picks || [])];
  // 現在真的選得了的動作
  const deals = (s, p, a) => picks(a).filter(x => (x.fee || 0) <= p.cash && (!x.ok || x.ok(s, p)))
    .flatMap(x => x.who ? foes(s, p.i).filter(q => x.who(s, p, q)).map(q => 'buy:' + x.k + ':' + q.i) : x.tile ? T.flatMap((_, t) => t === p.pos ? [] : ['buy:' + x.k + ':' + t]) : ['buy:' + x.k]);
  function enter(s, id, left = 0, way = null) {
    const p = cur(s), a = { i: p.i, k: 'spot', id, left, way };
    if (GOOD_AT[id]) { const all = stock(id); a.goods = Array.from({ length: GOODS }, () => all.splice(rand(s, all.length), 1)[0]); }
    ev(s, 'spot', { i: p.i, id, t: p.pos, goods: a.goods });
    if (deals(s, p, a).length) s.ask = a; else on(s, a);
  }
  const on = (s, a) => a.left || T[cur(s).pos].id !== a.id ? walk(s, a.left, a.way) : finish(s);   // 在路上碰到黑市商人：買完把剩下的步數走完，還要處理腳下那一格

  // ===== 猜拳 =====
  function duel(s) {
    const d = s.duel, bettor = s.players.find(p => p.i !== d.a && p.i !== d.b && d.bets[p.i] == null);
    if (d.stage === 1 && bettor) s.ask = { i: bettor.i, k: 'bet' };
    else if (d.pick[d.a] == null) s.ask = { i: d.a, k: 'rps' };
    else if (d.pick[d.b] == null) s.ask = { i: d.b, k: 'rps' };
    else settle(s);
  }
  const boast = s => { const d = s.duel; d.pick = {}; d.talk = { [d.a]: rand(s, 3), [d.b]: rand(s, 3) }; };
  function settle(s) {
    const d = s.duel, a = s.players[d.a], b = s.players[d.b], x = d.pick[d.a], y = d.pick[d.b];
    const tie = x === y;
    const win = tie ? (has(a, 'qi') ? d.a : has(b, 'qi') ? d.b : null) : (x - y + 3) % 3 === 1 ? d.a : d.b;
    ev(s, 'rps', { a: d.a, b: d.b, x, y, win, stage: d.stage, charm: tie && win != null });
    if (win == null) { boast(s); return duel(s); }
    if (d.stage === 1) for (const [i, on] of Object.entries(d.bets)) if (on === win) gain(s, +i, BET, 'bet');
    if (win === d.b) {
      s.duel = null;
      charge(s, d.a, d.fee * 2, d.b, 'lose');
      rage(s, d.a);
      return finish(s);
    }
    if (d.stage === 1) { s.ask = { i: d.a, k: 'greed', t: d.t, fee: d.fee, to: d.b }; return; }
    const was = s.lots[d.t].owner;
    s.duel = null;
    ev(s, 'grab', { i: d.a, j: was, t: d.t });
    own(s, d.t, d.a, s.lots[d.t].lv);
    rage(s, was);
    finish(s);
  }

  // ===== 機會（只影響自己）與命運（影響全場） =====
  const EVENTS = {
    chance: [
      ['發票中獎', '對中了，拿 $1,000。', (s, p) => gain(s, p.i, 1000, 'event')],
      ['過路費免付券', '下次踩到別人的房子不用付。', (s, p) => { p.free++; ev(s, 'ticket', { i: p.i }); }],
      ['整人靈感', '抽兩張整人卡。', (s, p) => { draw(s, p.i); draw(s, p.i); }],
      ['建商贊助', '你最貴的房子免費加蓋，沒得蓋就拿 $500。', (s, p) => {
        const t = growable(s, p.i);
        if (t == null) gain(s, p.i, 500, 'event'); else raise(s, t);
      }],
      ['貴人報路', '直接飛到最近的大紅包。', (s, p) => fly(s, p, nearGift(s, p))],
      ['闖紅燈被拍', '罰 $400。', (s, p) => charge(s, p.i, 400, null, 'event')],
      ['請大家喝飲料', '每人給 $100。', (s, p) => foes(s, p.i).forEach(q => charge(s, p.i, 100, q.i, 'event'))],
      ['拜土地公', '土地公跟著你走，停在誰的房子就占下來。', (s, p) => bless(s, p.i, 'earth')],
      ['誤闖竹林', '魔神仔牽住你的手，接下來倒退走。', (s, p) => cover(s, p) || bless(s, p.i, 'imp')],
      ['大樂透', '中獎拿 $2,000，親友每人借走 $200。', (s, p) => { gain(s, p.i, 2000, 'event'); foes(s, p.i).forEach(q => charge(s, p.i, 200, q.i, 'event')); }],
      ['打麻將被抓', '警察衝進來，關進看守所。', (s, p) => arrest(s, p, 'jail')],
      ['吃壞肚子', '臭豆腐有問題，送醫院。', (s, p) => arrest(s, p, 'hospital')],
    ],
    fate: [
      ['颱風過境', '每個人最貴的房子少一層。', s => s.players.forEach(p => {
        const t = best(s, p.i);
        if (t == null || cover(s, p)) return;
        if (has(p, 'xin')) perk(s, p.i, { c: 'xin' }, '吹不倒！'); else lower(s, t);
      })],
      ['神轎遶境', '每個人都有一棟房子免費加蓋。', s => s.players.forEach(p => {
        const t = mine(s, p.i).filter(x => s.lots[x].lv < 3).sort((a, b) => s.lots[a].lv - s.lots[b].lv || a - b)[0];
        if (t != null) raise(s, t);
      })],
      ['大風吹', '路上的人全部交換位置。', s => {
        const free = s.players.filter(p => !p.stay), at = free.map(p => p.pos);
        free.forEach((p, i) => { p.pos = at[(i + 1) % at.length]; });
        ev(s, 'swap', { at: s.players.map(p => p.pos) });
      }],
      ['普發現金', '每人 $500，最窮的人再多 $1,000。', s => {
        const last = rank(s).at(-1).i;
        s.players.forEach(p => gain(s, p.i, p.i === last ? 1500 : 500, 'event'));
      }],
      ['跳槽潮', '夥伴全部跑去跟下一位。', s => {
        const go = s.players.map(p => p.allies.length && cover(s, p) ? [] : p.allies), n = go.length;
        s.players.forEach((p, i) => { p.allies = [...(go[i] === p.allies ? [] : p.allies), ...go[(i + n - 1) % n]]; });
        ev(s, 'shuffle', { at: s.players.map(p => [...p.allies]) });
      }],
      ['衰神搬家', '衰神去找目前最有錢的人。', s => { const p = s.players[rank(s)[0].i]; if (!cover(s, p)) bless(s, p.i, 'jinx'); }],
      ['房屋稅', '每一層樓繳 $100。', s => s.players.forEach(p => {
        const n = mine(s, p.i).reduce((x, t) => x + s.lots[t].lv, 0);
        if (n) charge(s, p.i, n * 100, null, 'event');
      })],
      ['神明生日', '每個人都請到一位好神明。', s => deal(s, GOOD)],
      ['鬼門開', '每個人都被歪神纏上。', s => deal(s, BAD)],
      ['天公請客', '神明全部回天上吃飯。', s => {
        s.players.forEach(p => { if (p.god) leave(s, p); });
        s.gods = []; ev(s, 'gods', { at: [] });
      }],
      ['尾牙變裝大賽', '每個人都抽一套穿上，墊底的人拿 $1,000 安慰獎。', s => { const last = rank(s).at(-1).i; s.players.forEach(p => cover(s, p) || dress(s, p, rand(s, 3))); gain(s, last, 1000, 'event'); }],
      ['警察臨檢', '騎機車、開跑車的人罰 $' + FINE + '，車子拖吊。', s => s.players.filter(p => RIDES[p.ride]?.plate && !cover(s, p)).forEach(p => { drive(s, p, null); charge(s, p.i, FINE, null, 'event'); })],
    ],
  };
  const cover = (s, p) => is(p, 'luck') && safe(p) && (perk(s, p.i, { g: 'luck' }, '沒事！'), true);   // 大福神：壞事不算
  const arrest = (s, p, k) => { if (cover(s, p)) return; if (k !== 'jail' || !spend(p, 'pardon', s)) detain(s, p, k); };
  // 一人發一位神明，不夠發的人就沒有
  function deal(s, pool) {
    const left = [...pool];
    for (const p of s.players) if (left.length && !(pool === BAD && cover(s, p))) bless(s, p.i, left.splice(rand(s, left.length), 1)[0]);
  }
  function event(s, type) {
    const p = cur(s), n = EVENTS[type].length, a = rand(s, n);
    if (!has(p, 'geng') || s.asleep) return resolve(s, type, a);
    perk(s, p.i, { c: 'geng' }, '兩張挑一張！');
    s.ask = { i: p.i, k: 'pick', type, two: [a, (a + 1 + rand(s, n - 1)) % n] };
  }
  function resolve(s, type, k) {
    const [n, d, f] = EVENTS[type][k];
    ev(s, 'event', { i: s.turn, type, n, d });
    f(s, cur(s));
    finish(s);
  }

  // ===== 整人卡與大招 =====
  // 媽祖接住的牌，能丟回去就丟回去，丟不回去就當場作廢
  function strike(s) {
    let { c, by, to, toll: due, k } = s.play;
    s.play = null;
    if (is(s.players[to], 'mazu')) {
      const a = s.players[to], b = s.players[by], back = c === 'treat' || !['buyout', 'auction'].includes(c) && canHit(s, a, c, b);
      ev(s, 'bounce', { i: to, j: by, c, back });
      if (back) [by, to] = [to, by]; else c = 'none' + c;
    }
    if (pals(s, by, to) && !c.startsWith('none')) { part(s, by); ev(s, 'betray', { i: by, j: to }); }
    hurt(s, c, by, to, k, due);
    const q = s.players[to];   // 復仇卡：他自己也嘗一次
    if (!NO_GRUDGE.test(c) && by !== to && canHit(s, q, c, s.players[by]) && spend(q, 'avenge', s, 'avenge', { j: by, c })) hurt(s, c, to, by, k);
    if (/treat|hire/.test(c)) finish(s); else ask(s);
  }
  const NO_GRUDGE = /^none|treat|poach|swap|switch|buyout|auction|drag|send|split|warp|thread/;   // 這些沒有「一樣的下場」可以還
  const canHit = (s, p, c, q) => c.startsWith('hire:') ? hirable(c.slice(5), q) : target(s, p, c, q);
  function hurt(s, c, by, to, k, due) {
    const p = s.players[by], q = s.players[to];
    switch (c) {
      case 'wreck': lower(s, best(s, to)); break;
      case 'drag': fly(s, q, best(s, by), 'car'); break;
      case 'jinx': return bless(s, to, 'jinx');
      case 'send': return bless(s, to, p.god.k, { from: by });
      case 'frame': if (!spend(q, 'pardon', s)) detain(s, q, 'jail'); break;
      case 'dress': return dress(s, q, k, by);
      case 'monster': flat(s, best(s, to), 'monster'); break;
      case 'missile': case 'nuke': blast(s, by, q.pos, c); break;
      case 'buyout': { const x = p.pos, lv = s.lots[x].lv; charge(s, by, worth(x, lv), to, 'deed'); ev(s, 'deed', { i: by, j: to, t: x }); own(s, x, by, lv); } break;
      case 'auction': { const x = p.pos, amt = worth(x, s.lots[x].lv); s.lots[x] = { owner: null, lv: 0, wrap: null }; p.cash += amt; ev(s, 'auction', { i: by, j: to, t: x, amt }); } break;
      case 'hire:robber': charge(s, to, ten(q.cash * TAX), by, 'rob'); break;
      case 'hire:spy': { const c = q.allies.shift(); p.allies.push(c); ev(s, 'steal', { i: by, j: to, who: [c] }); } break;
      case 'hire:nurse': detain(s, q, 'hospital'); break;
      case 'hire:doctor': q.seal = 'sleep'; ev(s, 'seal', { i: to, how: 'sleep' }); break;
      case 'hire:thug': { const x = best(s, to); if (x != null) { if (solid(s, x)) saved(s, [x]); else lower(s, x, 'thug'); } detain(s, q, 'hospital'); } break;
      case 'poach': ev(s, 'steal', { i: by, j: to, who: q.allies }); p.allies.push(...q.allies); q.allies = []; break;
      case 'turtle': slow(s, q, 2); break;
      case 'tax': charge(s, to, ten(q.cash * TAX), by, 'tax'); break;
      case 'split': even(s, [by, to]); break;
      case 'seal': q.seal = 'seal'; ev(s, 'seal', { i: to, how: 'seal' }); break;
      case 'flip': q.flip = true; ev(s, 'flip', { i: to }); break;
      case 'dream': if (!spend(q, 'pardon', s)) { q.dream = DREAM; ev(s, 'dream', { i: to, n: DREAM, by }); } break;
      case 'thread': fly(s, q, p.pos, 'thread'); break;
      case 'warp': fly(s, q, k, 'warp'); break;
      case 'rocket': fly(s, q, back(q.pos, BLAST), 'rocket'); break;
      case 'bomb': q.bomb = FUSE; ev(s, 'bomb', { i: to, n: FUSE, from: null, by }); break;
      case 'steal': case 'hire:thief': { const [x] = q.cards.splice(rand(s, q.cards.length), 1); if (p.cards.length < HAND) p.cards.push(x); ev(s, 'lift', { i: by, j: to, c: x }); } break;
      case 'treat': charge(s, to, due.fee, due.to, 'toll'); break;
      case 'swap': {
        const a = cheap(s, by), b = best(s, to), lb = s.lots[b].lv;
        ev(s, 'trade', { i: by, j: to, a, b });
        s.lots[a] = { ...s.lots[a], owner: to, wrap: null };
        own(s, b, by, lb);
      } break;
      case 'switch': { const a = low(s, by), b = best(s, to), A = s.lots[a], B = s.lots[b]; [A.lv, B.lv] = [B.lv, A.lv]; ev(s, 'switch', { i: by, j: to, a, b }); } break;
    }
    rage(s, to);
  }
  // 現金平分：均富是全場，均貧是兩個人
  function even(s, who) {
    const each = Math.floor(who.reduce((n, i) => n + s.players[i].cash, 0) / who.length / 10) * 10, diff = s.players.map(q => who.includes(q.i) ? each - q.cash : 0);
    who.forEach(i => { s.players[i].cash = each; });
    ev(s, 'share', { each, diff, who });
  }
  const low = (s, i) => mine(s, i).sort((a, b) => s.lots[a].lv - s.lots[b].lv || T[b].tier - T[a].tier || a - b)[0];   // 最矮的樓；一樣矮就挑地段好的，換過來才賺
  const cheap = (s, i) => mine(s, i).sort((a, b) => worth(a, s.lots[a].lv) - worth(b, s.lots[b].lv) || a - b)[0];
  // p 現在能不能對 q 出這張牌；惡人能不能找上 q
  function target(s, p, c, q) {
    if (q.stay && ['drag', 'thread', 'rocket', 'seal', 'turtle', 'frame', 'bomb', 'jinx', 'send', 'missile', 'nuke', 'flip', 'dream', 'warp'].includes(c)) return false;
    switch (c) {
      case 'wreck': case 'monster': return best(s, q.i) != null && !has(q, 'xin');
      case 'send': return cursed(p);
      case 'drag': return best(s, p.i) != null;
      case 'jinx': return !is(q, 'jinx');
      case 'poach': return q.allies.length > 0;
      case 'steal': return q.cards.length > 0;
      case 'turtle': return q.slow < 2;
      case 'seal': return !q.seal;
      case 'bomb': return q.bomb == null;
      case 'flip': return !q.flip;
      case 'dream': return !q.dream;
      case 'pact': return !pals(s, p.i, q.i);
      case 'split': return q.cash > p.cash + 100;
      case 'switch': { const a = low(s, p.i), b = best(s, q.i); return a != null && b != null && s.lots[b].lv > s.lots[a].lv; }
      case 'tax': return q.cash >= 100;
      case 'thread': return q.pos !== p.pos;
      case 'dress': return !q.dress;
      case 'swap': { const a = cheap(s, p.i), b = best(s, q.i); return a != null && b != null && worth(b, s.lots[b].lv) > worth(a, s.lots[a].lv); }
    }
    return true;
  }
  const hirable = (k, q) => k === 'thief' ? q.cards.length > 0 : k === 'robber' ? q.cash >= 500 : k === 'spy' ? q.allies.length > 0 : !q.stay && !(k === 'doctor' && q.seal);
  // 對人出的卡、請來的惡人：對方手上有「想得美」就先問他
  function aim(s, play) {
    s.play = play;
    if (!is(s.players[play.to], 'mazu') && s.players[play.to].cards.includes('nope')) s.ask = { i: play.to, k: 'nope', c: play.c, by: play.by };
    else strike(s);
  }
  // 機器娃娃踢得到的格子：前面幾格裡有陷阱、路人、歪神的
  const dirty = (s, p) => reach(p.pos, SWEEP).filter(t => s.drops[t] || s.folk.some(x => x.t === t) || s.gods.some(g => g.t === t && GODS[g.k].bad));
  function playCard(s, c, arg, k) {
    const p = cur(s);
    p.cards.splice(p.cards.indexOf(c), 1);
    s.played = true;
    ev(s, 'card', { i: p.i, c, to: CARDS[c].pick === 'player' ? arg : null });
    if (c === 'dice') return go(s, ahead(p.pos, arg), side(arg));
    if (c === 'pit' || c === 'cone' || c === 'mine') { const t = c === 'pit' ? p.pos : arg; s.drops[t] = { k: c, by: p.i }; ev(s, 'drop', { i: p.i, t, what: c }); }
    if (c === 'buyout' || c === 'auction') return aim(s, { c, by: p.i, to: s.lots[p.pos].owner });
    if (c === 'pact') { const until = s.round + PACT; bond(s, p.i, arg, until); ev(s, 'pact', { i: p.i, j: arg, until }); return ask(s); }
    if (c === 'warp' && arg === p.i) { s.again = true; fly(s, p, k, 'warp'); return land(s); }
    if (c === 'flip' && arg === p.i) { p.flip = true; ev(s, 'flip', { i: p.i }); return ask(s); }
    if (c === 'dozer') { s.crush = true; ev(s, 'crush', { i: p.i }); }
    if (c === 'worker') raise(s, arg, 0, 'worker');
    if (c === 'mart') { s.lots[arg].mart = true; ev(s, 'mart', { i: p.i, t: arg }); }
    if (c === 'grow') zone(arg).filter(x => s.lots[x].owner != null && s.lots[x].lv < 3).forEach(x => raise(s, x, 0, 'angel'));
    if (c === 'raze') { const ts = zone(arg).filter(x => s.lots[x].owner != null && !solid(s, x)), who = new Set(ts.map(x => s.lots[x].owner)); ts.forEach(x => flat(s, x, 'raze')); saved(s, zone(arg)); who.forEach(i => { if (i !== p.i) rage(s, i); }); }
    if (c === 'seize') { const ts = zone(arg).filter(x => theirs(s, p.i, x)), until = s.round + SHUT; ts.forEach(x => { s.lots[x].shut = until; }); ev(s, 'shut', { i: p.i, ts, until }); new Set(ts.map(x => s.lots[x].owner)).forEach(i => rage(s, i)); }
    if (c === 'rewind') { restore(s, s.past); ev(s, 'rewind', { i: p.i, to: structuredClone(s.past) }); return ask(s); }
    if (RIDES[c]) drive(s, p, c);
    if (c === 'hike') { p.bloom = true; ev(s, 'bloom', { i: p.i }); }
    if (c === 'sleep') foes(s, p.i).filter(q => !q.stay).forEach(q => { if (is(q, 'mazu')) return perk(s, q.i, { g: 'mazu' }, '吹散了！'); q.seal = 'sleep'; ev(s, 'seal', { i: q.i, how: 'sleep' }); rage(s, q.i); });
    if (c === 'robo') {
      const ts = dirty(s, p);
      s.gods = s.gods.filter(g => !(GODS[g.k].bad && ts.includes(g.t))); s.folk = s.folk.filter(x => !ts.includes(x.t)); ts.forEach(t => { s.drops[t] = null; });
      ev(s, 'sweep', { i: p.i, ts });
    }
    if (c === 'god') { const free = GOOD.filter(k => !is(p, k)); bless(s, p.i, free[rand(s, free.length)]); }
    if (c === 'bwei') {
      const r = ['yes', 'yes', 'laugh', 'no'][rand(s, 4)];
      ev(s, 'bwei', { i: p.i, r });
      if (r === 'yes') gain(s, p.i, BWEI, 'bwei'); else if (r === 'laugh') draw(s, p.i);
    }
    if (c === 'share') even(s, s.players.map(q => q.i));
    if (CARDS[c].pick === 'player') return aim(s, { c, by: p.i, to: arg, k });
    ask(s);
  }
  function ult(s, arg) {
    const p = cur(s);
    p.rage = 0;
    ev(s, 'ult', { i: p.i });
    switch (p.c) {
      case 'wen': s.again = true; fly(s, p, arg); return land(s);
      case 'kai': s.again = true; fly(s, p, nearGift(s, p)); return land(s);
      case 'ami': s.again = true; return go(s, ahead(p.pos, arg), side(arg));
      case 'niu': s.ram = true; break;
      case 'xian': s.spill = true; break;
      case 'geng': s.players.forEach(q => q === p ? tell(s, p, 0, p.i) : cast(s, q, p.i)); break;
      case 'xin': {
        const t = wrapTarget(s, p.i);
        s.lots[t].wrap = { by: p.i, left: WRAP };
        ev(s, 'wrap', { i: p.i, t });
        charge(s, s.lots[t].owner, FILM, p.i, 'film');
      } break;
      case 'jing': foes(s, p.i).forEach(q => charge(s, q.i, FEE, p.i, 'fee')); s.stamp = p.i; break;
      case 'qi': foes(s, p.i).forEach(q => { charge(s, q.i, TIP, p.i, 'tip'); slow(s, q, 1); }); break;
    }
    ask(s);
  }
  const wrapTarget = (s, i) => s.lots.map((l, t) => t).filter(t => s.lots[t].owner != null && s.lots[t].owner !== i && s.lots[t].wrap?.by !== i)
    .sort((a, b) => s.lots[b].lv - s.lots[a].lv || a - b)[0];

  // ===== 回合 =====
  const ask = s => { if (cur(s).stay) finish(s); else s.ask = { i: s.turn, k: 'turn' }; };   // 出的牌被媽祖丟回來，自己可能已經被抓走
  function snatch(s, p) {
    if (p.allies.length) {
      const [c] = p.allies.splice(rand(s, p.allies.length), 1), spots = vacant(s);
      const t = spots[rand(s, spots.length)];
      s.roam.push({ c, t });
      return ev(s, 'snatch', { i: p.i, c, t });
    }
    if (lose(s, p, 1, 'aunt')) return;
    ev(s, 'bad', { i: p.i, g: 'aunt', n: '咬了一口' });
    charge(s, p.i, 200, null, 'bad');
  }
  // 躺著或蹲著過一回合
  function sit(s, p) {
    const { k } = p.stay, left = --p.stay.left;
    if (!left) p.stay = null;
    ev(s, 'stay', { i: p.i, where: k, left });
    finish(s);
  }
  // 包膜每輪回本人少一輪，到期就撕掉
  const peel = (s, i) => { for (const l of s.lots) if (l.wrap?.by === i && --l.wrap.left <= 0) l.wrap = null; };
  function begin(s) {
    const p = cur(s);
    Object.assign(s, { played: false, rolled: false, ram: false, crush: false, asleep: false, spill: false, again: false, parade: false, back: false, bite: {}, want: null, extra: 0, dice: [] });
    p.bloom = false;
    if (p.dress && p.dress.left-- <= 0) p.dress = null;
    ev(s, 'turn', { i: p.i, round: s.round, plain: !p.dress });
    if (s.stamp === p.i) s.stamp = null;
    peel(s, p.i);
    if (p.omen) {
      const { k } = p.omen, [, amt, say] = OMENS[k];
      if (!--p.omen.left) p.omen = null;
      ev(s, 'omen', { i: p.i, omen: k, say: say[rand(s, say.length)], left: p.omen?.left || 0 });
      if (amt > 0) gain(s, p.i, amt, 'omen'); else charge(s, p.i, -amt, null, 'omen');
    }
    if (p.stay) {
      if (p.stay.k === 'jail') { s.ask = { i: p.i, k: 'jail', fee: BAIL, left: p.stay.left }; return; }
      return sit(s, p);
    }
    if (p.god && p.god.left-- <= 0) {
      const { k } = p.god;
      leave(s, p);
      if (k === 'death') { detain(s, p, 'hospital'); return finish(s); }
    }
    if (p.bomb != null) {
      if (--p.bomb > 0) ev(s, 'bomb', { i: p.i, n: p.bomb, from: null });
      else { p.bomb = null; ev(s, 'boom', { i: p.i }); rage(s, p.i); detain(s, p, 'hospital'); return finish(s); }
    }
    if (p.seal) { const how = p.seal; p.seal = null; ev(s, 'skip', { i: p.i, how }); return finish(s); }
    if (is(p, 'aunt')) snatch(s, p);
    if (is(p, 'monk')) { perk(s, p.i, { g: 'monk' }, '劫富濟貧！'); charge(s, foes(s, p.i).sort((a, b) => b.cash - a.cash)[0].i, ALMS, p.i, 'alms'); }
    if (p.boost) { s.extra = p.boost; p.boost = 0; ev(s, 'boost', { i: p.i, n: 0 }); }
    if (p.dream) { s.asleep = true; ev(s, 'dream', { i: p.i, n: --p.dream }); return roll(s); }
    ask(s);
  }
  function finish(s) {
    if (s.again && !cur(s).stay) { s.again = false; return ask(s); }
    if (++s.turn === s.players.length) {
      s.turn = 0;
      if (++s.round > ROUNDS) { s.round = ROUNDS; const r = rank(s); s.ask = { i: r[0].i, k: 'crown', to: r.at(-1).i }; return ev(s, 'final', { i: r[0].i, to: r.at(-1).i }); }
      for (const r of s.roam) r.t = end(r.t, 1 + rand(s, 3), rand(s, 2));
      ev(s, 'roam', { at: s.roam.map(r => ({ ...r })) });
      for (const p of s.players) join(s, p, p.pos);
      s.mounts.shift();   // 路上的坐騎每輪換一隻，剩下的留在原地
      const old = s.folk.shift();   // 路人每輪換一個，剩下的留在原地
      if (old) ev(s, 'folk', { at: s.folk.map(x => ({ ...x })) });
      fillGods(s);
      s.past = s.now; s.now = photo(s);
    }
    begin(s);
  }
  // n：擲幾顆。有坐騎的人可以少擲幾顆，比較好控制要停在哪
  function roll(s, n = throws(s, cur(s))) {
    const p = cur(s);
    if (!s.rolled) {   // 重擲的時候方向不變
      s.back = is(p, 'imp') !== !!p.flip;
      p.flip = false;
      if (is(p, 'imp')) perk(s, p.i, { g: 'imp' }, s.back ? '倒退走～' : '轉回正面了！');
    }
    if (p.slow) { p.slow--; s.dice = [1]; ev(s, 'dice', { i: p.i, d: [1], slow: true }); return go(s, 1); }
    if (is(p, 'prince') && n === throws(s, p)) perk(s, p.i, { g: 'prince' }, '多一顆！');
    s.dice = Array.from({ length: n }, () => 1 + rand(s, 6));
    ev(s, 'dice', { i: p.i, d: s.dice, plus: steps(s) - s.dice.reduce((a, b) => a + b, 0) });   // plus：雯雯多走的 1 步，畫面跟點數一起加給大家看
    if (has(p, 'ami') && !s.rolled && !s.asleep) { s.rolled = true; s.ask = { i: p.i, k: 'dice', to: s.back ? [back(p.pos, steps(s))] : ends(p.pos, steps(s)) }; return; }
    march(s);
  }
  const back = (t, n) => { while (n-- > 0) t = prev(t); return t; };
  const throws = (s, p) => p.slow ? 1 : Math.min(MOST, (s.ram ? 3 : Math.max(s.crush && p.i === s.turn ? 2 : 1, diceOf(p))) + is(p, 'prince') + (p.i === s.turn ? s.extra : 0));   // 這回合擲幾顆
  const march = s => { const p = cur(s); if (has(p, 'wen')) perk(s, p.i, { c: 'wen' }, '多走 1 步！'); go(s, steps(s)); };
  const steps = s => s.dice.reduce((a, b) => a + b, 0) + (has(cur(s), 'wen') ? 1 : 0);

  function create(chars, seed) {
    const s = { v: 8, gifts: [], gods: [], folk: [], mounts: [], rng: seed >>> 0, round: 1, turn: 0, drops: Array(N).fill(null), stamp: null, duel: null, play: null, events: [],
      lots: T.map(() => ({ owner: null, lv: 0, wrap: null })), roam: [],
      players: chars.map((c, i) => ({ i, c, cash: CASH, pos: START, cards: [], rage: 0, allies: [], free: 0, slow: 0, bloom: false, god: null, bomb: null, seal: null, stay: null, ride: null, boost: 0, flip: false, dream: 0, pal: null, dress: null, omen: null })) };
    const free = T.map((_, t) => t).filter(t => ahead(START, t) >= 3);
    s.pod = {};   // 夥伴裝在球裡，踩到才知道是誰。每局重新抽順序，看顏色猜不到
    for (const left = COLLEAGUES.filter(c => !chars.includes(c)); left.length;) {
      const c = left.splice(rand(s, left.length), 1)[0];
      s.pod[c] = s.roam.length % PODS; s.roam.push({ c, t: free.splice(rand(s, free.length), 1)[0] });
    }
    s.players.forEach(p => { draw(s, p.i, true); draw(s, p.i, true); });
    for (const w of [0, 1]) newGift(s, w, START);
    fillGods(s);
    s.past = null; s.now = photo(s);
    s.events = [];
    begin(s);
    return s;
  }

  // 要選一塊地的卡，哪些地能選
  const SITES = {
    worker: (s, i, t) => s.lots[t].owner === i && s.lots[t].lv < 3,
    mart: (s, i, t) => s.lots[t].owner === i && !s.lots[t].mart,
    grow: (s, i, t) => s.lots[t].owner === i && zone(t).some(x => s.lots[x].owner === i && s.lots[x].lv < 3),
    seize: (s, i, t) => theirs(s, i, t) && !(s.lots[t].shut > s.round),
    raze: (s, i, t) => theirs(s, i, t) && !solid(s, t),
  };
  // 目前能做的事。畫面、電腦、檢查都只看這一份。
  function options(s) {
    const a = s.ask, p = s.players[a.i];
    switch (a.k) {
      case 'over': return [];
      case 'crown': return [0, 1, 2].map(n => 'crown:' + n);
      case 'stylist': return s.players.flatMap(q => [0, 1, 2].map(n => 'look:' + q.i + ':' + n));
      case 'seer': return s.players.flatMap(q => ['cast:' + q.i, ...(p.cash >= SEER ? ['bribe:' + q.i + ':0', 'bribe:' + q.i + ':4'] : [])]);
      case 'dice': return ['keep', 'again'];
      case 'way': return ['way:0', 'way:1'];
      case 'spot': return ['leave', ...deals(s, p, a)];
      case 'lot': return ['skip', 'build'];
      case 'toll': return ['pay', 'duel', ...(p.cards.includes('free') ? ['free'] : []), ...(p.cards.includes('treat') ? foes(s, a.i).filter(q => q.i !== a.to).map(q => 'treat:' + q.i) : [])];
      case 'greed': return ['stop', 'more'];
      case 'jail': return ['sit', ...(p.cash >= a.fee ? ['bail'] : [])];
      case 'nope': return ['nope', 'take'];
      case 'pick': return ['pick:0', 'pick:1'];
      case 'bet': return ['bet:' + s.duel.a, 'bet:' + s.duel.b];
      case 'rps': return ['rps:0', 'rps:1', 'rps:2'];
    }
    const list = ['roll', ...(p.slow ? [] : Array.from({ length: throws(s, p) - 1 }, (_, k) => 'roll:' + (k + 1)))];   // roll 是全部一起擲
    if (p.rage >= RAGE) {
      if (p.c === 'wen') T.forEach((_, t) => { if (t !== p.pos) list.push('ult:' + t); });
      else if (p.c === 'ami') reach(p.pos, 12).forEach(t => list.push('ult:' + t));
      else if (p.c !== 'xin' || wrapTarget(s, p.i) != null) list.push('ult');
    }
    if (!s.played) for (const c of new Set(p.cards)) {
      if (c === 'pit') { if (!s.drops[p.pos]) list.push('card:pit'); }
      else if (['share', 'god', 'bwei', 'sleep', 'dozer'].includes(c)) list.push('card:' + c);
      else if (RIDES[c]) { if (RIDES[c].dice > diceOf(p)) list.push('card:' + c); }
      else if (c === 'hike') { if (!p.bloom && mine(s, p.i).length) list.push('card:hike'); }
      else if (c === 'robo') { if (dirty(s, p).length) list.push('card:robo'); }
      else if (c === 'rewind') { if (s.past) list.push('card:rewind'); }
      else if (c === 'buyout' || c === 'auction') { if (theirs(s, p.i, p.pos) && (c === 'auction' || p.cash >= worth(p.pos, s.lots[p.pos].lv))) list.push('card:' + c); }
      else if (c === 'cone' || c === 'mine') reach(p.pos, 6).filter(t => !s.drops[t] && empty(s, t)).forEach(t => list.push('card:' + c + ':' + t));
      else if (SITES[c]) LOTS.filter(t => SITES[c](s, p.i, t)).forEach(t => list.push('card:' + c + ':' + t));
      else if (c === 'warp') for (const q of s.players) { if (!q.stay) T.forEach((_, t) => { if (t !== q.pos) list.push('card:warp:' + q.i + ':' + t); }); }
      else if (c === 'dice') reach(p.pos, 6).forEach(t => list.push('card:dice:' + t));
      else if (CARDS[c].pick) for (const q of CARDS[c].self ? s.players : foes(s, p.i)) if (target(s, p, c, q)) list.push(...(c === 'dress' ? [0, 1, 2].map(n => 'card:dress:' + q.i + ':' + n) : ['card:' + c + ':' + q.i]));
    }
    return list;
  }

  function act(state, id) {
    if (!options(state).includes(id)) throw new Error('現在不能這樣做：' + id);
    const s = structuredClone(state), a = s.ask, [k, x, y, z] = id.split(':');
    s.events = [];
    rand(s, 2);   // 每個決定都推進亂數，電腦連續出拳才不會一直同一拳
    switch (k) {
      case 'roll': roll(s, x ? +x : undefined); break;
      case 'again': perk(s, a.i, { c: 'ami' }, '不算，重擲！'); roll(s, s.dice.length); break;
      case 'free': spend(cur(s), 'free', s, 'card', { c: 'free', to: null }); ev(s, 'pass', { i: a.i, t: a.t }); finish(s); break;
      case 'keep': march(s); break;
      case 'way': walk(s, a.left, +x); break;
      case 'build': build(s, a); break;
      case 'skip': ev(s, 'shun', { i: a.i, t: a.t }); finish(s); break;
      case 'leave': on(s, a); break;
      case 'buy': {
        const p = cur(s), o = picks(a).find(q => q.k === x), arg = y == null ? null : +y;
        ev(s, HIRES[x] ? 'hire' : 'deal', { i: p.i, id: a.id, who: x, to: o.who ? arg : null });
        if (o.fee) charge(s, p.i, o.fee, null, 'shop');
        if (o.go(s, p, o.who ? s.players[arg] : arg) !== true) on(s, a);
      } break;
      case 'sit': sit(s, cur(s)); break;
      case 'bail': cur(s).stay = null; ev(s, 'free', { i: a.i }); charge(s, a.i, a.fee, null, 'bail'); ask(s); break;
      case 'look': dress(s, s.players[+x], +y, a.i); walk(s, a.left, a.way); break;
      case 'cast': cast(s, s.players[+x], a.i); walk(s, a.left, a.way); break;
      case 'bribe': charge(s, a.i, SEER, null, 'bribe'); tell(s, s.players[+x], +y, a.i); walk(s, a.left, a.way); break;
      case 'crown': dress(s, s.players[a.to], +x, a.i); s.ask = { i: null, k: 'over' }; ev(s, 'over', {}); break;
      case 'card': playCard(s, x, y == null ? null : +y, +z); break;
      case 'ult': ult(s, x == null ? null : +x); break;
      case 'pay': charge(s, a.i, a.fee, a.to, 'toll'); rage(s, a.i); finish(s); break;
      case 'treat': { const p = cur(s); p.cards.splice(p.cards.indexOf('treat'), 1); ev(s, 'card', { i: p.i, c: 'treat', to: +x }); aim(s, { c: 'treat', by: p.i, to: +x, toll: a }); } break;
      case 'duel': s.duel = { a: a.i, b: a.to, t: a.t, fee: a.fee, stage: 1, bets: {} }; boast(s); ev(s, 'duel', { a: a.i, b: a.to, t: a.t }); duel(s); break;
      case 'bet': s.duel.bets[a.i] = +x; ev(s, 'bet', { i: a.i, on: +x }); duel(s); break;
      case 'rps': s.duel.pick[a.i] = +x; duel(s); break;
      case 'stop': s.duel = null; ev(s, 'stop', { i: a.i }); finish(s); break;
      case 'more': s.duel.stage = 2; boast(s); ev(s, 'more', { i: a.i }); duel(s); break;
      case 'nope': s.players[a.i].cards.splice(s.players[a.i].cards.indexOf('nope'), 1); ev(s, 'nope', { i: a.i, by: a.by, c: a.c }); if (s.play.toll) s.ask = s.play.toll; else if (a.c.startsWith('hire')) finish(s); else ask(s); s.play = null; break;
      case 'take': strike(s); break;
      case 'pick': resolve(s, a.type, a.two[+x]); break;
    }
    return s;
  }

  // ===== 電腦：會衝動、會記恨第一名，不會算太精 =====
  // bonus：路過就拿得到的好處；value：再加上停下來的好壞
  function bonus(s, p, t) {
    let v = s.gifts.includes(t) ? GIFT : 0;
    if (s.roam.some(r => r.t === t)) v += 300;
    if (s.players.some(q => q.i !== p.i && q.pos === t && !q.stay && (q.allies.length || cursed(p) || p.bomb != null))) v += 400;
    const g = s.gods.find(x => x.t === t);
    if (g) v += GODS[g.k].bad ? -300 : 500;
    const x = s.folk.find(n => n.t === t)?.k;
    if (x === 'dog') v += RIDES[p.ride]?.ram ? 0 : -600; else if (x === 'cop') v += RIDES[p.ride]?.plate ? -600 : 0; else if (['stylist', 'seer', 'dealer'].includes(x)) v += 300; else if (x && x !== 'crew') v -= 200;
    return v;
  }
  const LIKE = { spot: 300 };
  function value(s, p, t) {
    const m = s.mounts.find(n => n.t === t), v = bonus(s, p, t) + (!p.ride && ['garage', 'stable'].includes(T[t].id) || m && RIDES[m.k].dice > diceOf(p) ? 400 : 0);
    if (kind(t) !== 'lot') return v + (LIKE[kind(t)] || 100);
    const l = s.lots[t], due = toll(s, p, t);
    if (due) return v - due.fee;
    if (l.owner == null) return v + (p.cash >= cost(t, 0) ? 300 : 0);
    return v + (l.owner === p.i && l.lv < 3 && p.cash >= cost(t, l.lv) ? l.lv * 400 : 0);
  }
  function cpu(s) {
    const a = s.ask, p = s.players[a.i], list = options(s);   // 不幫電腦避開媽祖：牌被丟回自己臉上才好笑
    let seed = s.rng ^ 0x5bd1e995;
    const chance = x => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296 < x; };
    const any = arr => arr.find((_, k) => chance(1 / (arr.length - k)));
    switch (a.k) {
      case 'dice': return Math.max(...a.to.map(t => value(s, p, t))) < 0 ? 'again' : 'keep';
      case 'way': {
        const [n, m] = [0, 1].map(w => {
          let v = value(s, p, a.to[w]) - ahead(a.to[w], s.gifts[w]) * 10;
          for (let k = 1; k < a.left; k++) v += bonus(s, p, end(p.pos, k, w));
          return v;
        });
        return 'way:' + +(m > n);
      }
      case 'spot': {   // 坐騎挑最快的買；要選人就找轉過去會付我錢的，不然找第一名；車票要夠划算才買
        const good = picks(a).filter(x => (x.fee || 0) * (RIDES[x.k] ? 1.5 : 2) <= p.cash).flatMap(x => {
          const ids = list.filter(id => id.split(':')[1] === x.k), to = id => +id.split(':')[2];
          if (x.who) return (ids.find(id => a.id === 'depot' && toll(s, s.players[to(id)], M.twin(s.players[to(id)].pos))?.to === p.i) || rank(s).map(r => 'buy:' + x.k + ':' + r.i).find(id => ids.includes(id))) ?? [];
          if (x.tile) { const [id, v] = ids.map(id => [id, value(s, p, to(id))]).sort((m, n) => n[1] - m[1])[0] || []; return v >= FARE * 3 ? id : []; }
          return ids;
        });
        if (!good.length || !chance(.85)) return 'leave';
        return RIDES[good[0].split(':')[1]] ? good.sort((m, n) => RIDES[n.split(':')[1]].dice - RIDES[m.split(':')[1]].dice)[0] : any(good);
      }
      case 'toll': {
        if (list.includes('free') && a.fee >= 400) return 'free';
        const j = list.length > 2 && a.fee >= 300 && rank(s).find(r => list.includes('treat:' + r.i));
        if (j) return 'treat:' + j.i;
        return chance(p.cash < a.fee ? .8 : .5) ? 'duel' : 'pay';
      }
      case 'stylist': return any(list.filter(id => id.startsWith('look:' + (rank(s).find(r => r.i !== p.i && !s.players[r.i].dress)?.i ?? rank(s).find(r => r.i !== p.i).i) + ':')));
      case 'seer': {
        const no1 = rank(s).find(r => r.i !== p.i).i;
        return p.cash > SEER * 2 && chance(.5) ? chance(.5) ? 'bribe:' + no1 + ':4' : 'bribe:' + p.i + ':0' : 'cast:' + no1;
      }
      case 'lot': return p.cash - a.fee >= 200 || chance(.6) ? 'build' : 'skip';
      case 'jail': return list.includes('bail') && p.cash > a.fee * 2 && chance(.6) ? 'bail' : 'sit';
      case 'greed': return chance(s.lots[a.t].lv > 1 ? .7 : .5) ? 'more' : 'stop';
      case 'nope': return chance(.7) ? 'nope' : 'take';
      case 'rps': { const say = s.duel.talk[a.i]; return chance(.4) ? 'rps:' + say : any(list); }   // 放話大約六成是真的
      case 'turn': break;
      default: return any(list);
    }
    const top = rank(s).find(r => r.i !== p.i).i;
    const top1 = ids => ids.map(id => [id, value(s, p, +id.split(':').at(-1))]).sort((x, y) => y[1] - x[1])[0];
    const ults = list.filter(id => id.startsWith('ult'));
    if (ults.length) {
      if (ults[0] === 'ult') { if (p.c !== 'xin' || s.lots[wrapTarget(s, p.i)].lv > 1 || s.round > 5) return 'ult'; }
      else { const [id, v] = top1(ults); if (v >= 600 || chance(.25)) return id; }
    }
    const cards = list.filter(id => id.startsWith('card')).filter(id => {
      const [, c, x, y] = id.split(':');
      if (c === 'share') return s.players.reduce((n, q) => n + q.cash, 0) / s.players.length > p.cash + 300;
      if (c === 'dice') return id === top1(list.filter(o => o.startsWith('card:dice')))[0] && value(s, p, +x) >= 500;
      if (c === 'drag') return +x === top && s.lots[best(s, p.i)].lv > 1;
      if (RIDES[c] || ['poach', 'bwei', 'pit', 'sleep', 'mart', 'worker', 'grow'].includes(c)) return true;
      if (c === 'mine') return !s.lots[+x].owner || s.lots[+x].owner === p.i;
      if (c === 'dozer') return reach(p.pos, 8).some(t => theirs(s, p.i, t));
      if (c === 'auction') return s.lots[p.pos].lv > 1 || p.cash < 1000;
      if (c === 'seize') return s.lots[+x].owner === top;
      if (c === 'raze') return zone(+x).reduce((n, t) => n + (s.lots[t].owner == null ? 0 : (theirs(s, p.i, t) ? 1 : -2) * worth(t, s.lots[t].lv)), 0) >= 1000;
      if (c === 'rewind') return total(s, p.i) < s.past.players[p.i].cash + s.past.lots.reduce((n, l, t) => n + (l.owner === p.i ? worth(t, l.lv) : 0), 0) - 500;
      if (c === 'warp') return +x === top && toll(s, s.players[top], +y)?.to === p.i && rent(s, +y) >= 400;
      if (c === 'flip' || c === 'switch' || c === 'split') return +x === top;
      if (c === 'nuke' || c === 'missile') { const ts = around(s.players[+x].pos, c === 'nuke' ? NUKE : 1); return +x === top && !ts.includes(p.pos) && !ts.some(t => s.lots[t].owner === p.i && s.lots[t].lv > 1); }
      if (c === 'robo') return dirty(s, p).length > 1;
      if (c === 'hike') return mine(s, p.i).length > 3;
      if (c === 'buyout') return s.lots[p.pos].lv > 1 || p.cash > 1500;
      if (c === 'god') return !p.god || cursed(p);
      if (c === 'cone') return s.lots[+x].owner === p.i && rent(s, +x) >= 400;
      if (c === 'thread') return s.players[+x].allies.length > 0 || cursed(p) || p.bomb != null || s.lots[p.pos].owner === p.i;
      if (c === 'swap') { const a = cheap(s, p.i), b = best(s, +x); return worth(b, s.lots[b].lv) - worth(a, s.lots[a].lv) >= 500; }
      return +x === top;
    });
    if (cards.length && chance(.7)) { const c = any([...new Set(cards.map(id => id.split(':')[1]))]); return any(cards.filter(id => id.split(':')[1] === c)); }
    const most = throws(s, p);   // 有坐騎：一半的時候會算一下擲幾顆比較好
    if (p.slow || most === 1 || p.flip || is(p, 'imp') || chance(.5)) return 'roll';
    const hope = n => ODDS[n].reduce((v, w, k) => v + w * Math.max(...ends(p.pos, k).map(t => value(s, p, t))), n * 90);
    const n = Array.from({ length: most }, (_, k) => k + 1).sort((x, y) => hope(y) - hope(x))[0];
    return n === most ? 'roll' : 'roll:' + n;
  }
  // 擲 n 顆，每個總和的機率
  const ODDS = [[1]];
  for (let n = 1; n < 5; n++) { ODDS[n] = []; ODDS[n - 1].forEach((w, k) => { for (let f = 1; f < 7; f++) ODDS[n][k + f] = (ODDS[n][k + f] || 0) + w / 6; }); }

  // 把一件事套到畫面的狀態上：畫面邊演邊用，測試也拿它跟真正的狀態對答案
  function replay(v, e) {
    const p = v.players[e.i], q = v.players[e.j], l = v.lots[e.t], none = () => ({ owner: null, lv: 0, wrap: null });
    const out = (list, c) => { const k = list.indexOf(c); if (k >= 0) list.splice(k, 1); };
    switch (e.k) {
      case 'turn': v.turn = e.i; v.round = e.round; v.crush = false; p.bloom = false; if (e.plain) p.dress = null; peel(v, e.i); break;
      case 'dice': v.dice = e.d; p.flip = false; if (e.slow) p.slow--; break;
      case 'step': case 'fly': p.pos = e.t; break;
      case 'swap': e.at.forEach((t, i) => { v.players[i].pos = t; }); break;
      case 'gain': p.cash += e.amt; break;
      case 'pay': p.cash -= e.amt; if (e.to != null) v.players[e.to].cash += e.amt; break;
      case 'share': e.who.forEach(i => { v.players[i].cash = e.each; }); break;
      case 'sell': p.cash += worth(e.t, l.lv); v.lots[e.t] = none(); break;
      case 'buy': p.cash -= e.cost; v.lots[e.t] = { owner: e.i, lv: 1, wrap: null }; break;
      case 'build': p.cash -= e.cost; l.lv = e.lv; break;
      case 'wreck': if (e.lv) l.lv = e.lv; else v.lots[e.t] = none(); break;
      case 'grab': case 'deed': l.owner = e.i; l.wrap = null; break;
      case 'trade': Object.assign(v.lots[e.a], { owner: e.j, wrap: null }); Object.assign(v.lots[e.b], { owner: e.i, wrap: null }); break;
      case 'switch': { const a = v.lots[e.a], b = v.lots[e.b]; [a.lv, b.lv] = [b.lv, a.lv]; } break;
      case 'auction': p.cash += e.amt; v.lots[e.t] = none(); break;
      case 'mart': l.mart = true; break;
      case 'shut': e.ts.forEach(t => { v.lots[t].shut = e.until; }); break;
      case 'blast': v.folk = v.folk.filter(x => !e.ts.includes(x.t)); e.ts.forEach(t => { v.drops[t] = null; }); break;
      case 'pact': bond(v, e.i, e.j, e.until); break;
      case 'betray': part(v, e.i); break;
      case 'flip': p.flip = true; break;
      case 'crush': v.crush = true; break;
      case 'dream': p.dream = e.n; break;
      case 'avenge': case 'pardon': out(p.cards, e.k); break;
      case 'rewind': restore(v, e.to); break;
      case 'wrap': l.wrap = { by: e.i, left: WRAP }; break;
      case 'rage': p.rage = e.n; break;
      case 'ult': case 'calm': p.rage = 0; break;
      case 'bloom': p.bloom = true; break;
      case 'coupon': p.free--; break;
      case 'ticket': p.free++; break;
      case 'tell': p.omen = OMENS[e.omen][1] ? { k: e.omen, left: STAY } : null; break;
      case 'omen': p.omen = e.left ? { k: e.omen, left: e.left } : null; break;
      case 'god': v.gods = v.gods.filter(g => g.k !== e.g); v.players.forEach(x => { if (is(x, e.g)) x.god = null; }); p.god = { k: e.g, big: e.big, left: e.left }; break;
      case 'bye': p.god = null; break;
      case 'gods': v.gods = e.at; break;
      case 'folk': v.folk = e.at; break;
      case 'mounts': v.mounts = e.at; break;
      case 'npc': if (e.how === 'kick' || e.what !== 'crew' && e.what !== 'cop') v.folk = v.folk.filter(x => x.k !== e.what); break;
      case 'sweep': v.gods = v.gods.filter(g => !(GODS[g.k].bad && e.ts.includes(g.t))); v.folk = v.folk.filter(x => !e.ts.includes(x.t)); e.ts.forEach(t => { v.drops[t] = null; }); break;
      case 'drop': v.drops[e.t] = { k: e.what, by: e.i }; break;
      case 'trap': v.drops[e.t] = null; break;
      case 'open': v.gifts = v.gifts.map(t => t === e.t ? null : t); break;
      case 'gift': v.gifts[e.w] = e.t; break;
      case 'roam': v.roam = e.at; break;
      case 'ally': v.roam = v.roam.filter(r => r.c !== e.c); p.allies.push(e.c); break;
      case 'steal': q.allies = q.allies.filter(c => !e.who.includes(c)); p.allies.push(...e.who); break;
      case 'shuffle': v.players.forEach((x, i) => { x.allies = e.at[i]; }); break;
      case 'snatch': out(p.allies, e.c); v.roam.push({ c: e.c, t: e.t }); break;
      case 'draw': p.cards.push(e.c); break;
      case 'lose': e.cards.forEach(c => out(p.cards, c)); break;
      case 'card': out(p.cards, e.c); break;
      case 'nope': out(p.cards, 'nope'); break;
      case 'lift': out(q.cards, e.c); if (p.cards.length < HAND) p.cards.push(e.c); break;
      case 'slow': p.slow = e.n; break;
      case 'boost': p.boost = e.n; break;
      case 'cure': cure(p); break;
      case 'seal': p.seal = e.how; break;
      case 'skip': p.seal = null; break;
      case 'bomb': if (e.from != null) v.players[e.from].bomb = null; p.bomb = e.n; break;
      case 'boom': case 'defuse': p.bomb = null; break;
      case 'bounce': if (e.t != null) v.drops[e.t] = null; break;
      case 'ride': p.ride = e.to; if (e.t != null) v.mounts = v.mounts.filter(m => m.t !== e.t); break;
      case 'dress': p.dress = { k: e.look, left: STAY }; break;
      case 'detain': Object.assign(p, { stay: { k: e.where, left: e.left }, pos: e.t, ride: null, slow: 0, seal: null, bomb: null }); break;
      case 'stay': p.stay = e.left ? { k: e.where, left: e.left } : null; break;
      case 'free': p.stay = null; break;
    }
  }

  // 遊戲會用到的圖（art/rich/），照用到的先後排。first：第一個畫面就要的；選角畫面先抓這份清單，進場就不會一塊一塊跳出來
  function art(chars = []) {
    const gods = Object.keys(GODS).flatMap(k => GODS[k].one ? [idol({ k })] : [idol({ k, big: true }), idol({ k })]), folk = Object.keys(FOLKS).map(k => 'npc-' + k), hired = Object.keys(HIRES).filter(k => !HIRES[k].at).map(k => 'npc-' + k), shop = Object.values(SPOTS).flatMap(x => (x.picks || []).map(y => y.art));
    const fx = ['puff', 'booth', 'booth2', 'camera', 'laugh', 'ambulance', 'van', 'cell', 'bed', 'boom', 'storm', 'sun', 'turtle', 'cone', 'seal', 'bomb', 'rocket', 'hand', 'bill', 'dozer', 'taxi', 'shield', 'magnet', 'bwei0', 'bwei1', 'thread', 'gold', 'envelope', 'poop', 'pot', 'monster', 'robo', 'deed', 'gas', 'gavel', 'tag', 'sticks', 'missile', 'nuke', 'mine', 'clock', 'warp', 'tape', 'mart', 'pact', 'uturn', 'moon', 'key', 'fist'];
    const all = new Set([
      'map', 'frame', 'plot', 'home1', 'gift', 'dice', 'dice-bowl', ...['cal', 'crown', 'coin1', 'book'].map(n => 'ui-' + n), ...chars.flatMap(c => ['bust-' + c, 'doll-' + c]), '|', ...new Set(M.land.map(x => 'land-' + x[0])), ...chars.flatMap(c => ['ride-' + c, 'stay-' + c, 'sleep-' + c, 'dozer-' + c]),
      ...T.map(x => x.art || x.kind), ...Array.from({ length: PODS }, (_, k) => 'pod' + k), ...COLLEAGUES.map(c => 'doll-' + c), ...gods, ...folk, ...Object.keys(RIDES).map(k => 'fx-' + k), ...Object.keys(CARDS).map(c => 'card-' + c),
      'home2', 'home3', 'pit', 'bowl', 'versus', ...['vs', 'flame', 'up', 'rock', 'paper', 'scissors'].map(n => 'ui-' + n), ...gods.map(n => n + '2'), ...folk.map(n => n + '2'), ...fx.map(n => 'fx-' + n), ...Array.from({ length: PODS }, (_, k) => 'pod' + k + 'x'),
      ...['chance', 'fate'].flatMap(k => EVENTS[k].map((_, i) => 'ev-' + k + i)), ...hired.flatMap(n => [n, n + '2']), ...chars.flatMap(c => ['doll-' + c + '-x', 'ride-' + c + '-x']), ...shop, ...Object.keys(SPOTS).map(k => 'room-' + k), 'stage', 'ui-confetti']);
    const list = [...all], cut = list.indexOf('|');
    return { first: list.slice(0, cut), rest: list.slice(cut + 1) };
  }

  Q.Party = { ROUNDS, RAGE, HAND, GIFT, SALARY, BET, FARE, SHOT, STAY, BWEI, HANDS, HOUSE, CARDS, ROLES, GODS, GOOD, BAD, HIRES, FOLKS, RIDES, throws, LOOKS, PHOTO, OMENS, SEER, SICK, JAIL, BAIL, COLLEAGUES, EVENTS, SPOTS, picks, price, stock, zone, pals, SITES, NUKE, TOLL,
    art, kind, god, idol, replay, create, act, options, cpu, toll, rent, cost, chain, total, rank, mine, best, worth };
})(window.Q);
