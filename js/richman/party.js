// 星鴻大富翁（派對版）規則，地圖在 party-map.js。純函式：不碰畫面、時鐘、儲存、網路。
// act(狀態, 動作) 回傳新狀態，過程依序寫在 events 給畫面播放。輪到誰決定看 s.ask。
(function (Q) {
  'use strict';
  const M = Q.PartyMap, T = M.tiles, N = T.length, { START, FORK, side, next, prev, ahead } = M;
  // ===== 數值全部在這裡調 =====
  const ROUNDS = 10, CASH = 2000, SALARY = 600, GIFT = 800, BET = 200, HAND = 3, RAGE = 3, HOMES = 2;
  // 依地價級：鄉、鎮、市區
  const COST = [[300, 400, 700], [500, 600, 1000], [800, 1000, 1600]];              // 買地、蓋大樓、蓋豪宅
  const TOLL = [[0, 300, 800, 1800], [0, 400, 1000, 2400], [0, 700, 1700, 4000]];   // 空地、透天、大樓、豪宅
  const PIT = 300, BOWL = 200, BUMP = 200, RAM = 600, FEE = 200, TIP = 100, FILM = 500, WRAP = 3;
  const STAY = 3, BITE = 150, ALMS = 300, TAX = .2, BLAST = 6, FUSE = 3, BWEI = 1000;   // 神明待幾回合、虎爺經過一棟咬多少、濟公每回合摸多少、查稅和強盜的比例、沖天炮炸退幾格、山芋第幾回合爆、聖筊獎金
  const SICK = 1, JAIL = 2, BAIL = 500, FOLK = 3, SWEEP = 12, PHOTO = 200;   // 住院停幾回合、坐牢停幾回合、保釋金、路上同時有幾個路人、機器人掃幾格、變裝被拍照的封口費
  const FARE = 300, FINE = 500, BALLOON = 200, INCENSE = 200, PARADE = 6, FLOOD = 3, BEAM = 3;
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
  const HANDS = ['石頭', '布', '剪刀'];   // 後一個贏前一個，石頭贏剪刀
  const HOUSE = ['空地', '透天', '大樓', '豪宅'];
  const COLLEAGUES = ['wen', 'niu', 'geng', 'xin', 'xian', 'ami', 'jing', 'qi'];

  const ROLES = {
    wen:  { ult: '飛到任何一格，再照常擲骰', ally: '每次多走 1 步', tag: '多走 1 步' },
    niu:  { ult: '擲三顆骰子，沿路撞到的人掉錢給你', ally: '碰到別人時撞掉他 $' + BUMP, tag: '幫你撞人' },
    geng: { ult: '幫全場算命，效果三回合，自己必定大吉', ally: '機會命運抽兩張選一張', tag: '命運二選一' },
    xin:  { ult: '別人最貴的房子包膜：先收 $' + FILM + '，三輪租金也歸你', ally: '房子拆不掉，颱風吹不倒', tag: '保護房子' },
    xian: { ult: '這回合沿路灑豆花，踩到就滑倒掉錢', ally: '每回合在身後留一碗豆花', tag: '放豆花' },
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
    earth:  { n: '土地公', one: ['停下就占地', '停在別人的房子，整棟變你的', '這塊地，我說了算'] },
    mazu:   { n: '媽祖', one: ['整人卡全接住', '誰出牌整你、挖坑害你，媽祖都接住丟回去。歪神和山芋也近不了身', '別怕，我接得住'] },
    angel:  { n: '天使', one: ['沿路加蓋', '走過的房子全部加蓋一層，別人的也會', '包工包料，不用謝'] },
    tiger:  { n: '虎爺', one: ['沿路咬屋主', '經過別人的房子，就從屋主身上咬 $' + BITE + ' 回來', '吼～屋主出來，錢留下'] },
    monk:   { n: '濟公', one: ['劫富濟貧', '每回合從現金最多的對手口袋摸 $' + ALMS + ' 給你', '有錢人的口袋，借我摸一下'] },
    prince: { n: '三太子', one: ['多一顆骰子', '踩上風火輪，多擲一顆骰子，擋路的人全部踢飛', '閃開，本太子趕時間'] },
    poor:   { n: '窮神', bad: true, small: ['付錢多五成', '當場掉 $300，付出去的錢都多五成', '兄弟，借點錢花花'], big: ['付錢加倍', '當場分給每位對手 $300，付出去的錢都加倍', '你的就是大家的，來，分一分'] },
    jinx:   { n: '衰神', bad: true, small: ['蓋房常失敗', '當場丟 1 張卡，買地、加蓋有一半機會失敗', '嘿嘿，抽你一張'], big: ['蓋房必失敗', '當場丟一半的卡，買地、加蓋一定失敗', '從今天起，你做什麼都不會成'] },
    devil:  { n: '惡魔', bad: true, one: ['沿路拆房', '走過的房子全部拆一層，自己的也會', '這棟，看了就礙眼'] },
    death:  { n: '死神', bad: true, one: ['倒數住院', '三回合內沒碰到別人甩掉，就直接住院', '時間到了，我會來收'] },
    imp:    { n: '魔神仔', bad: true, one: ['倒退走', '牽著你倒退走', '來～跟我走'] },
    aunt:   { n: '虎姑婆', bad: true, one: ['叼走夥伴', '每回合叼走一位夥伴，沒夥伴就叼卡片', '乖，借我咬一口'] },
  };
  // 一位神明完整的名字和說明；g 是 { k, big }
  const god = g => { const x = GODS[g.k], [tag, d, q] = x.one || (g.big ? x.big : x.small); return { n: (x.one ? '' : g.big ? '大' : '小') + x.n, tag, d, q, bad: !!x.bad }; };
  const GOOD = Object.keys(GODS).filter(k => !GODS[k].bad), BAD = Object.keys(GODS).filter(k => GODS[k].bad);
  // 坐騎：走路擲 1 顆骰子。ram 撞飛野狗，hop 跳過地上的陷阱，plate 有車牌、會被警察攔
  const RIDES = {
    scooter: { n: '機車', on: '騎上', dice: 2, plate: true, d: '擲 2 顆骰子，遇到警察會被拖吊' },
    boar:    { n: '野豬', on: '跨上', dice: 2, ram: true, d: '擲 2 顆骰子，野狗擋路直接撞飛' },
    ball:    { n: '貢丸', on: '踩上', dice: 2, hop: true, d: '擲 2 顆骰子，彈過地上的坑、豆花和三角錐' },
    car:     { n: '跑車', on: '開上', dice: 3, plate: true, ram: true, d: '擲 3 顆骰子，野狗也擋不住，遇到警察會被拖吊' },
    ufo:     { n: '肉圓飛碟', on: '坐上', dice: 3, ram: true, hop: true, d: '擲 3 顆骰子，用飛的，野狗和地上的陷阱都碰不到' },
  };
  const BASIC = Object.keys(RIDES).filter(k => RIDES[k].dice === 2);   // 開局和公司配的
  const diceOf = p => RIDES[p.ride]?.dice || 1;
  // pick：player 選一位對手，tile 選一格；react：輪不到自己出，時候到了會問
  const CARDS = {
    pit:   { n: '挖個坑', d: '在腳下挖坑，下一個經過的人掉進去' },
    wreck: { n: '怪手拆屋', d: '對手最貴的房子拆掉一層', pick: 'player' },
    share: { n: '均富', d: '全場現金平分' },
    dice:  { n: '遙控骰子', d: '往前 1 到 6 格，自己選', pick: 'tile' },
    drag:  { n: '上車！', d: '載對手去你最貴的房子付過路費', pick: 'player' },
    jinx:  { n: '請衰神', d: '讓衰神跟著一位對手', pick: 'player' },
    poach: { n: '挖角', d: '把對手的夥伴全部帶走', pick: 'player' },
    nope:  { n: '想得美', d: '別人整你時，當場擋掉', react: true },
    god:    { n: '請神明', d: '隨機請一位好神明跟著你' },
    turtle: { n: '烏龜', d: '對手騎上烏龜，兩回合都只能走 1 步', pick: 'player' },
    tax:    { n: '查稅', d: '對手的現金被課走兩成', pick: 'player' },
    cone:   { n: '三角錐', d: '放在前面 6 格內，下一個經過的人得停下來', pick: 'tile' },
    seal:   { n: '定身符', d: '貼住對手，他下回合動不了', pick: 'player' },
    thread: { n: '月老紅線', d: '把對手拉到你身邊，夥伴順便帶走', pick: 'player' },
    swap:   { n: '強迫換屋', d: '拿你最便宜的房子，換對手最貴的', pick: 'player' },
    rocket: { n: '沖天炮', d: '把對手炸飛，倒退 ' + BLAST + ' 格', pick: 'player' },
    potato: { n: '燙手山芋', d: '丟給對手，兩回合內沒碰到別人甩掉，就爆炸送醫院', pick: 'player' },
    treat:  { n: '他請客', d: '踩到別人的房子時，叫另一位對手幫你付', react: true },
    bwei:   { n: '擲筊', d: '聖筊拿 $1,000，笑筊抽一張卡，陰筊沒事' },
    steal:  { n: '順手牽羊', d: '從對手手上摸走一張卡', pick: 'player' },
    frame:   { n: '陷害', d: '報警抓對手，關進看守所', pick: 'player' },
    monster: { n: '暴走鬥雞', d: '把對手最貴的房子整棟踩平', pick: 'player' },
    sleep:   { n: '冬眠瓦斯', d: '所有對手睡著，下回合動不了' },
    send:    { n: '送神符', d: '把你身上的歪神踢給對手', pick: 'player' },
    buyout:  { n: '強制收購', d: '照原價買下你腳下這棟別人的房子' },
    ...RIDES,
    robot:   { n: '掃地機器人', d: '掃光前面 ' + SWEEP + ' 格的陷阱、路人和歪神' },
    dress:   { n: '變裝卡', d: '幫對手挑一套造型，穿三回合，碰到誰都要付 $' + PHOTO + ' 封口費', pick: 'player' },
    hike:    { n: '漲租', d: '你的過路費全部雙倍，到你下回合為止' },
  };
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
  // 四大惡人：停在醫院或看守所，花錢請一位去整對手
  const HIRES = {
    thief:  { q: '我只是借一下', n: '小偷', fee: 200, d: '偷他一張卡片給你' },
    robber: { q: '把錢交出來！', n: '強盜', fee: 300, d: '搶他兩成現金給你' },
    spy:    { q: '你的行程我都知道', n: '間諜', fee: 300, d: '絆住他，下回合動不了' },
    thug:   { q: '這棟看起來不太牢喔', n: '流氓', fee: 600, d: '砸他最貴的房子一層，再把人打進醫院' },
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
  const FLAT = ['toll', 'lose', 'ride', 'hire', 'bail', 'bribe', 'deed', 'god', 'share'];   // 過路費算的時候已經加過，其他是自己願意花的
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
  // 地圖上隨時有兩位好神明、兩位歪神、三個路人、一隻坐騎。工程車只停在有地的格子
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
    if (!s.mounts.length) { const spots = vacant(s), ks = Object.keys(RIDES); s.mounts = [{ k: ks[rand(s, ks.length)], t: spots[rand(s, spots.length)] }]; ev(s, 'mounts', { at: s.mounts.map(x => ({ ...x })) }); }
  }
  function slow(s, q, n) { if (q.stay) return; q.slow = Math.max(q.slow, n); ev(s, 'slow', { i: q.i, n: q.slow }); }
  function draw(s, i) {
    const p = s.players[i], keys = Object.keys(CARDS).filter(k => !RIDES[k] || RIDES[k].dice > diceOf(p));   // 坐騎卡只給用得到的人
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
  // 還能加蓋的房子裡等級最高的一棟
  const growable = (s, i) => mine(s, i).filter(t => s.lots[t].lv < 3).sort((a, b) => s.lots[b].lv - s.lots[a].lv || a - b)[0];
  function raise(s, t, price = 0, by) {
    const l = s.lots[t];
    s.players[l.owner].cash -= price;
    ev(s, 'build', { i: l.owner, t, lv: ++l.lv, cost: price, by });
  }
  // 換主人；同商圈湊到第二棟就宣布
  function own(s, t, i, lv) {
    s.lots[t] = { owner: i, lv, wrap: null };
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
  // 輪到誰，誰才會搶夥伴、丟歪神和山芋；被別人搬過來的人只有被搶的份
  function arrive(s, p) {
    const me = cur(s);
    for (const q of foes(s, p.i)) if (q.pos === p.pos && (p === me || q === me)) meet(s, me, p === me ? q : p);
    join(s, p, p.pos);
    const g = s.gods.find(x => x.t === p.pos);
    if (g) bless(s, p.i, g.k, { t: p.pos });
    if (s.gifts.includes(p.pos)) takeGift(s, p);
    const m = s.mounts.find(x => x.t === p.pos);
    if (m && RIDES[m.k].dice > diceOf(p)) { s.mounts = []; drive(s, p, m.k, m.t); }
    const x = s.folk.find(n => n.t === p.pos);
    return !!x && bump(s, p, x.k);
  }
  // 碰上路人；回傳 true 代表走不下去了
  function bump(s, p, k) {
    if (k === 'cop' && !RIDES[p.ride]?.plate && !is(p, 'prince')) return false;
    const say = how => ev(s, 'npc', { i: p.i, what: k, t: p.pos, how }), gone = () => { s.folk = s.folk.filter(x => x.k !== k); };
    if (is(p, 'prince') && k !== 'stylist' && k !== 'seer') { gone(); say('kick'); return false; }
    switch (k) {
      case 'crew': say('block'); return true;
      case 'cop': say('ticket'); drive(s, p, null); charge(s, p.i, FINE, null, 'fine'); return false;
      case 'dog': gone(); if (RIDES[p.ride]?.ram) { say('hit'); return false; } say('bite'); rage(s, p.i); detain(s, p, 'hospital'); return true;
      case 'beggar': gone(); say('beg'); charge(s, p.i, 200, null, 'beg'); return false;
      case 'stylist': case 'seer': if (p !== cur(s)) return false; gone(); say('meet'); s.want = k; return false;   // 先記著，walk 或 land 會停下來問
      case 'thief': gone(); say('steal'); if (!lose(s, p, 1, 'thief')) charge(s, p.i, 300, null, 'thief'); return false;
    }
  }
  // 不走路直接到。被別人送去的，照付那裡的過路費，不能猜拳
  function fly(s, p, t, how) {
    ev(s, 'fly', { i: p.i, from: p.pos, t, how });
    p.pos = t;
    arrive(s, p);
    const due = p === cur(s) || p.stay ? null : toll(s, p, t);
    if (due && !dodge(s, p, t)) charge(s, p.i, due.fee, due.to, 'toll');
  }
  function go(s, left, way) {
    const p = cur(s);
    if (has(p, 'xian') && !s.drops[p.pos]) { s.drops[p.pos] = { k: 'bowl', by: p.i }; ev(s, 'drop', { i: p.i, t: p.pos, what: 'bowl' }); }
    walk(s, left, way);
  }
  // 碰到造型師、算命師：停下來選人，選完把剩下的步數走完
  function pause(s, left, way) { s.ask = { i: s.turn, k: s.want, left, way }; s.want = null; }
  // 走到路口還有步數就先停下來問往哪邊
  function walk(s, left, way = null) {
    const p = cur(s);
    for (; left > 0; left--) {
      const from = p.pos;
      if (from === FORK && way == null && !s.back) { s.ask = { i: p.i, k: 'way', left, to: [0, 1].map(w => end(from, left, w)) }; return; }
      p.pos = s.back ? prev(from) : next(from, way);
      ev(s, 'step', { i: p.i, t: p.pos });
      const l = s.lots[p.pos];
      if (is(p, 'tiger') && l.owner != null && l.owner !== p.i) s.bite[l.owner] = (s.bite[l.owner] || 0) + BITE;
      if (is(p, 'angel') && l.owner != null && l.lv < 3) raise(s, p.pos, 0, 'angel');
      if (is(p, 'devil') && l.owner != null && !has(s.players[l.owner], 'xin')) lower(s, p.pos, 'devil');
      if (s.spill && !s.drops[from]) { s.drops[from] = { k: 'bowl', by: p.i }; ev(s, 'drop', { i: p.i, t: from, what: 'bowl' }); }
      if (p.pos === START) { gain(s, p.i, SALARY, 'salary'); draw(s, p.i); const t = growable(s, p.i); if (t != null) raise(s, t); if (!p.ride) drive(s, p, BASIC[rand(s, BASIC.length)]); }
      let stop = arrive(s, p);
      const d = s.drops[p.pos];
      if (!stop && d && d.by !== p.i && RIDES[p.ride]?.hop) perk(s, p.i, { r: p.ride }, p.ride === 'ball' ? '彈過去！' : '飛過去！');
      else if (!stop && d && d.by !== p.i && is(p, 'mazu')) {   // 陷阱也接，整個端起來砸回主人頭上
        s.drops[p.pos] = null;
        ev(s, 'bounce', { i: p.i, j: d.by, c: d.k, back: d.k !== 'cone', t: p.pos });
        if (d.k !== 'cone') { charge(s, d.by, d.k === 'pit' ? PIT : BOWL, p.i, d.k); rage(s, d.by); }
      } else if (!stop && d && d.by !== p.i) {
        s.drops[p.pos] = null;
        ev(s, 'trap', { i: p.i, by: d.by, t: p.pos, what: d.k });
        if (d.k !== 'cone') charge(s, p.i, d.k === 'pit' ? PIT : BOWL, d.by, d.k);
        if (d.k !== 'bowl') { rage(s, p.i); stop = true; }
      }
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
    if (to === p.i || (s.stamp != null && to !== s.stamp) || s.players[to].stay?.k === 'jail' || s.folk.some(x => x.k === 'crew' && x.t === t)) return null;
    return { to, fee: ten(rent(s, t) / (has(p, 'jing') ? 2 : 1) / (is(p, 'wealth') ? 2 : 1) * greed(p)) };
  }
  // 牌面上的過路費：屋主在同商圈有兩棟以上就雙倍，收錢的人碰上花季再雙倍
  function rent(s, t) {
    const l = s.lots[t];
    return TOLL[T[t].tier][l.lv] * (chain(s, l.owner, T[t].zone) > 1 ? 2 : 1) * (s.players[l.wrap ? l.wrap.by : l.owner].bloom ? 2 : 1);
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
    if (s.want) return pause(s, 0, null);
    s.back = false;
    const bitten = Object.entries(s.bite);
    if (bitten.length) { s.bite = {}; perk(s, p.i, { g: 'tiger' }, '咬到錢了！'); bitten.forEach(([o, amt]) => charge(s, +o, amt, p.i, 'tiger')); }
    switch (kind(t)) {
      case 'card': draw(s, p.i); return finish(s);
      case 'chance': case 'fate': return event(s, kind(t));
      case 'start': return finish(s);
      case 'spot': return visit(s, p, T[t].id);
    }
    if (l.owner == null) {
      if (p.cash >= cost(t, 0)) {
        if (flop(s, p)) return finish(s);
        p.cash -= cost(t, 0);
        ev(s, 'buy', { i: p.i, t, cost: cost(t, 0) });
        own(s, t, p.i, 1);
        extra(s, p, t);
      } else ev(s, 'poor', { i: p.i, t });
      return finish(s);
    }
    const due = toll(s, p, t);
    if (!due) {
      if (l.owner !== p.i) ev(s, 'pass', { i: p.i, t });
      else if (l.lv < 3 && p.cash >= cost(t, l.lv)) { if (flop(s, p)) return finish(s); raise(s, t, cost(t, l.lv)); extra(s, p, t); }
      else ev(s, 'home', { i: p.i, t });
      return finish(s);
    }
    if (dodge(s, p, t)) return finish(s);
    if (has(p, 'jing')) perk(s, p.i, { c: 'jing' }, '打對折！');
    if (is(p, 'poor')) perk(s, p.i, { g: 'poor' }, p.god.big ? '付兩倍！' : '多付五成！');
    if (is(p, 'wealth')) perk(s, p.i, { g: 'wealth' }, '付一半！');
    s.ask = { i: p.i, k: 'toll', t, ...due };
  }

  // ===== 地標：不能買，停下來就發生一件事 =====
  // go 直接發生（回傳 true 代表後面自己會收尾）；hit 要先選一位對手
  const HIRE = '花錢請一位惡人，去整你的對手';
  const hiring = s => { s.ask = { i: s.turn, k: 'hire' }; return options(s).length > 1; };
  const SPOTS = {
    sugar:      { d: '吃冰消火，對手怒氣全部歸零', go: (s, p) => foes(s, p.i).forEach(q => { q.rage = 0; ev(s, 'calm', { i: q.i }); }) },
    buddha:     { d: '大佛保佑你，衰神去找最有錢的對手', go: (s, p) => { if (cursed(p)) leave(s, p); bless(s, rank(s).find(r => r.i !== p.i).i, 'jinx'); } },
    depot:      { d: '轉車台把一位對手轉到另一圈', hit: (s, p, q) => { rage(s, q.i); fly(s, q, M.twin(q.pos), 'rail'); } },
    hospital:   { d: HIRE, go: s => hiring(s) },
    clinic:     { d: HIRE, go: s => hiring(s) },
    market:     { d: '射氣球，骰到幾點就拿幾個 $' + BALLOON, go: (s, p) => { const n = 1 + rand(s, 6); ev(s, 'balloon', { i: p.i, n }); gain(s, p.i, n * BALLOON, 'event'); } },
    mazu:       { d: '神轎抬你衝 ' + PARADE + ' 格，沿路的人各包 $' + INCENSE + ' 給你', go: s => { s.parade = true; walk(s, PARADE); return true; } },
    glass:      { d: '照鏡子，跟一位對手交換位置', hit: (s, p, q) => { [p.pos, q.pos] = [q.pos, p.pos]; ev(s, 'swap', { at: s.players.map(x => x.pos) }); } },
    jail:       { d: HIRE, go: s => hiring(s) },
    hsr:        { d: '付 $' + FARE + '，搭到任何一格', go: (s, p) => { if (p.cash < FARE) return; s.ask = { i: p.i, k: 'ride' }; return true; } },
    canal:      { d: '八堡圳放水，南圈的對手全部沖退 ' + FLOOD + ' 格', go: (s, p) => foes(s, p.i).filter(q => side(q.pos) === 1 && !q.stay).forEach(q => {
      rage(s, q.i); fly(s, q, back(q.pos, FLOOD), 'water');
    }) },
    lighthouse: { d: '燈塔把南圈的大紅包叫到你前面 ' + BEAM + ' 格', go: (s, p) => { let t = end(p.pos, BEAM); while (!empty(s, t)) t = next(t); putGift(s, 1, t); } },
    flower:     { d: '花季到了，你的過路費雙倍，到你下回合為止', go: (s, p) => { p.bloom = true; ev(s, 'bloom', { i: p.i }); } },
  };
  function visit(s, p, id) {
    ev(s, 'spot', { i: p.i, id, t: p.pos });
    if (SPOTS[id].hit && foes(s, p.i).some(q => !q.stay)) s.ask = { i: p.i, k: 'who', id };
    else if (!SPOTS[id].go?.(s, p)) finish(s);
  }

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
      ['誤闖竹林', '魔神仔牽住你的手，接下來倒退走。', (s, p) => bless(s, p.i, 'imp')],
      ['大樂透', '中獎拿 $2,000，親友每人借走 $200。', (s, p) => { gain(s, p.i, 2000, 'event'); foes(s, p.i).forEach(q => charge(s, p.i, 200, q.i, 'event')); }],
      ['打麻將被抓', '警察衝進來，關進看守所。', (s, p) => arrest(s, p, 'jail')],
      ['吃壞肚子', '臭豆腐有問題，送醫院。', (s, p) => arrest(s, p, 'hospital')],
    ],
    fate: [
      ['颱風過境', '每個人最貴的房子少一層。', s => s.players.forEach(p => {
        const t = best(s, p.i);
        if (t != null && is(p, 'luck') && safe(p)) perk(s, p.i, { g: 'luck' }, '沒事！'); else if (t != null && has(p, 'xin')) perk(s, p.i, { c: 'xin' }, '吹不倒！'); else if (t != null) lower(s, t);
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
        const old = s.players.map(p => p.allies), n = old.length;
        s.players.forEach((p, i) => { p.allies = old[(i + n - 1) % n]; });
        ev(s, 'shuffle', { at: s.players.map(p => [...p.allies]) });
      }],
      ['衰神搬家', '衰神去找目前最有錢的人。', s => bless(s, rank(s)[0].i, 'jinx')],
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
      ['尾牙變裝大賽', '每個人都抽一套穿上，墊底的人拿 $1,000 安慰獎。', s => { const last = rank(s).at(-1).i; s.players.forEach(p => dress(s, p, rand(s, 3))); gain(s, last, 1000, 'event'); }],
      ['警察臨檢', '騎機車、開跑車的人罰 $' + FINE + '，車子拖吊。', s => s.players.filter(p => RIDES[p.ride]?.plate).forEach(p => { drive(s, p, null); charge(s, p.i, FINE, null, 'event'); })],
    ],
  };
  const arrest = (s, p, k) => { if (is(p, 'luck') && safe(p)) perk(s, p.i, { g: 'luck' }, '沒事！'); else detain(s, p, k); };
  // 一人發一位神明，不夠發的人就沒有
  function deal(s, pool) {
    const left = [...pool];
    for (const p of s.players) if (left.length) bless(s, p.i, left.splice(rand(s, left.length), 1)[0]);
  }
  function event(s, type) {
    const p = cur(s), n = EVENTS[type].length, a = rand(s, n);
    if (!has(p, 'geng')) return resolve(s, type, a);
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
      const a = s.players[to], b = s.players[by], back = c === 'treat' || (c.startsWith('hire:') ? hirable(c.slice(5), b) : c !== 'buyout' && target(s, a, c, b));
      ev(s, 'bounce', { i: to, j: by, c, back });
      if (back) [by, to] = [to, by]; else c = 'none' + c;
    }
    const p = s.players[by], q = s.players[to];
    switch (c) {
      case 'wreck': lower(s, best(s, to)); break;
      case 'drag': fly(s, q, best(s, by), 'car'); break;
      case 'jinx': bless(s, to, 'jinx'); break;
      case 'send': bless(s, to, p.god.k, { from: by }); break;
      case 'frame': detain(s, q, 'jail'); break;
      case 'dress': dress(s, q, k, by); return ask(s);
      case 'monster': { const x = best(s, to); s.lots[x].lv = 1; lower(s, x, 'monster'); } break;
      case 'buyout': { const x = p.pos, lv = s.lots[x].lv; charge(s, by, worth(x, lv), to, 'deed'); ev(s, 'deed', { i: by, j: to, t: x }); own(s, x, by, lv); } break;
      case 'hire:thief': { const [x] = q.cards.splice(rand(s, q.cards.length), 1); if (p.cards.length < HAND) p.cards.push(x); ev(s, 'lift', { i: by, j: to, c: x }); } break;
      case 'hire:robber': charge(s, to, ten(q.cash * TAX), by, 'rob'); break;
      case 'hire:spy': q.seal = 'spy'; ev(s, 'seal', { i: to, how: 'spy' }); break;
      case 'hire:thug': { const x = best(s, to); if (x != null && !has(q, 'xin')) lower(s, x, 'thug'); detain(s, q, 'hospital'); } break;
      case 'poach': ev(s, 'steal', { i: by, j: to, who: q.allies }); p.allies.push(...q.allies); q.allies = []; break;
      case 'turtle': slow(s, q, 2); break;
      case 'tax': charge(s, to, ten(q.cash * TAX), null, 'tax'); break;
      case 'seal': q.seal = 'seal'; ev(s, 'seal', { i: to, how: 'seal' }); break;
      case 'thread': fly(s, q, p.pos, 'thread'); break;
      case 'rocket': fly(s, q, back(q.pos, BLAST), 'rocket'); break;
      case 'potato': q.bomb = FUSE; ev(s, 'bomb', { i: to, n: FUSE, from: null, by }); break;
      case 'steal': { const [x] = q.cards.splice(rand(s, q.cards.length), 1); if (p.cards.length < HAND) p.cards.push(x); ev(s, 'lift', { i: by, j: to, c: x }); } break;
      case 'treat': charge(s, to, due.fee, due.to, 'toll'); break;
      case 'swap': {
        const a = cheap(s, by), b = best(s, to), la = s.lots[a].lv, lb = s.lots[b].lv;
        ev(s, 'trade', { i: by, j: to, a, b });
        s.lots[a] = { owner: to, lv: la, wrap: null };
        own(s, b, by, lb);
      } break;
    }
    if (c !== 'jinx' && c !== 'send') rage(s, to);
    if (/treat|hire/.test(c)) finish(s); else ask(s);
  }
  const cheap = (s, i) => mine(s, i).sort((a, b) => worth(a, s.lots[a].lv) - worth(b, s.lots[b].lv) || a - b)[0];
  // p 現在能不能對 q 出這張牌；惡人能不能找上 q
  function target(s, p, c, q) {
    if (q.stay && ['drag', 'thread', 'rocket', 'seal', 'turtle', 'frame', 'potato', 'jinx', 'send'].includes(c)) return false;
    switch (c) {
      case 'wreck': case 'monster': return best(s, q.i) != null && !has(q, 'xin');
      case 'send': return cursed(p);
      case 'drag': return best(s, p.i) != null;
      case 'jinx': return !is(q, 'jinx');
      case 'poach': return q.allies.length > 0;
      case 'steal': return q.cards.length > 0;
      case 'turtle': return q.slow < 2;
      case 'seal': return !q.seal;
      case 'potato': return q.bomb == null;
      case 'tax': return q.cash >= 100;
      case 'thread': return q.pos !== p.pos;
      case 'dress': return !q.dress;
      case 'swap': { const a = cheap(s, p.i), b = best(s, q.i); return a != null && b != null && worth(b, s.lots[b].lv) > worth(a, s.lots[a].lv); }
    }
    return true;
  }
  const hirable = (k, q) => k === 'thief' ? q.cards.length > 0 : k === 'robber' ? q.cash >= 500 : !q.stay && !(k === 'spy' && q.seal);
  // 對人出的卡、請來的惡人：對方手上有「想得美」就先問他
  function aim(s, play) {
    s.play = play;
    if (!is(s.players[play.to], 'mazu') && s.players[play.to].cards.includes('nope')) s.ask = { i: play.to, k: 'nope', c: play.c, by: play.by };
    else strike(s);
  }
  // 機器人掃得到的格子：前面幾格裡有陷阱、路人、歪神的
  const dirty = (s, p) => reach(p.pos, SWEEP).filter(t => s.drops[t] || s.folk.some(x => x.t === t) || s.gods.some(g => g.t === t && GODS[g.k].bad));
  function playCard(s, c, arg, k) {
    const p = cur(s);
    p.cards.splice(p.cards.indexOf(c), 1);
    s.played = true;
    ev(s, 'card', { i: p.i, c, to: CARDS[c].pick === 'player' ? arg : null });
    if (c === 'dice') return go(s, ahead(p.pos, arg), side(arg));
    if (c === 'pit' || c === 'cone') { const t = c === 'pit' ? p.pos : arg; s.drops[t] = { k: c, by: p.i }; ev(s, 'drop', { i: p.i, t, what: c }); }
    if (c === 'buyout') return aim(s, { c, by: p.i, to: s.lots[p.pos].owner });
    if (RIDES[c]) drive(s, p, c);
    if (c === 'hike') { p.bloom = true; ev(s, 'bloom', { i: p.i }); }
    if (c === 'sleep') foes(s, p.i).filter(q => !q.stay).forEach(q => { if (is(q, 'mazu')) return perk(s, q.i, { g: 'mazu' }, '吹散了！'); q.seal = 'sleep'; ev(s, 'seal', { i: q.i, how: 'sleep' }); rage(s, q.i); });
    if (c === 'robot') {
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
    if (c === 'share') {
      const each = Math.floor(s.players.reduce((n, q) => n + q.cash, 0) / s.players.length / 10) * 10;
      const diff = s.players.map(q => each - q.cash);
      s.players.forEach(q => { q.cash = each; });
      ev(s, 'share', { each, diff });
    }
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
    Object.assign(s, { played: false, rolled: false, ram: false, spill: false, again: false, parade: false, back: false, bite: {}, want: null, dice: [] });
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
      s.mounts = [];   // 路上的坐騎每輪換一隻
      const old = s.folk.shift();   // 路人每輪換一個，剩下的留在原地
      if (old) ev(s, 'folk', { at: s.folk.map(x => ({ ...x })) });
      fillGods(s);
    }
    begin(s);
  }
  function roll(s) {
    const p = cur(s);
    s.back = is(p, 'imp');
    if (s.back) perk(s, p.i, { g: 'imp' }, '倒退走～');
    if (p.slow) { p.slow--; s.dice = [1]; ev(s, 'dice', { i: p.i, d: [1], slow: true }); return go(s, 1); }
    if (is(p, 'prince')) perk(s, p.i, { g: 'prince' }, '多一顆！');
    s.dice = Array.from({ length: throws(s, p) }, () => 1 + rand(s, 6));
    ev(s, 'dice', { i: p.i, d: s.dice });
    if (has(p, 'wen')) perk(s, p.i, { c: 'wen' }, '多走 1 步！');
    if (has(p, 'ami') && !s.rolled) { s.rolled = true; s.ask = { i: p.i, k: 'dice', to: s.back ? [back(p.pos, steps(s))] : ends(p.pos, steps(s)) }; return; }
    go(s, steps(s));
  }
  const back = (t, n) => { while (n-- > 0) t = prev(t); return t; };
  const throws = (s, p) => p.slow ? 1 : Math.min(4, (s.ram ? 3 : diceOf(p)) + is(p, 'prince'));   // 這回合擲幾顆
  const steps = s => s.dice.reduce((a, b) => a + b, 0) + (has(cur(s), 'wen') ? 1 : 0);

  function create(chars, seed) {
    const s = { v: 5, gifts: [], gods: [], folk: [], mounts: [], rng: seed >>> 0, round: 1, turn: 0, drops: Array(N).fill(null), stamp: null, duel: null, play: null, events: [],
      lots: T.map(() => ({ owner: null, lv: 0, wrap: null })), roam: [],
      players: chars.map((c, i) => ({ i, c, cash: CASH, pos: START, cards: [], rage: 0, allies: [], free: 0, slow: 0, bloom: false, god: null, bomb: null, seal: null, stay: null, ride: null, dress: null, omen: null })) };
    const free = T.map((_, t) => t).filter(t => ahead(START, t) >= 3);
    for (const c of COLLEAGUES) if (!chars.includes(c)) s.roam.push({ c, t: free.splice(rand(s, free.length), 1)[0] });
    s.players.forEach(p => { p.ride = BASIC[rand(s, BASIC.length)]; draw(s, p.i); draw(s, p.i); });
    // 開局送的房子都在鄉下，大家一樣多、一樣值錢
    const country = LOTS.filter(t => T[t].tier === 0);
    for (let k = 0; k < HOMES; k++) for (const p of s.players) s.lots[country.splice(rand(s, country.length), 1)[0]] = { owner: p.i, lv: 1, wrap: null };
    for (const w of [0, 1]) newGift(s, w, START);
    fillGods(s);
    s.events = [];
    begin(s);
    return s;
  }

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
      case 'who': return foes(s, a.i).filter(q => !q.stay).map(q => 'who:' + q.i);
      case 'ride': return ['stay', ...T.flatMap((_, t) => t === p.pos ? [] : ['ride:' + t])];
      case 'toll': return ['pay', 'duel', ...(p.cards.includes('treat') ? foes(s, a.i).filter(q => q.i !== a.to).map(q => 'treat:' + q.i) : [])];
      case 'greed': return ['stop', 'more'];
      case 'jail': return ['sit', ...(p.cash >= a.fee ? ['bail'] : [])];
      case 'hire': return ['leave', ...Object.keys(HIRES).filter(k => p.cash >= HIRES[k].fee).flatMap(k => foes(s, a.i).filter(q => hirable(k, q)).map(q => 'hire:' + k + ':' + q.i))];
      case 'nope': return ['nope', 'take'];
      case 'pick': return ['pick:0', 'pick:1'];
      case 'bet': return ['bet:' + s.duel.a, 'bet:' + s.duel.b];
      case 'rps': return ['rps:0', 'rps:1', 'rps:2'];
    }
    const list = ['roll'];
    if (p.rage >= RAGE) {
      if (p.c === 'wen') T.forEach((_, t) => { if (t !== p.pos) list.push('ult:' + t); });
      else if (p.c === 'ami') reach(p.pos, 12).forEach(t => list.push('ult:' + t));
      else if (p.c !== 'xin' || wrapTarget(s, p.i) != null) list.push('ult');
    }
    if (!s.played) for (const c of new Set(p.cards)) {
      if (c === 'pit') { if (!s.drops[p.pos]) list.push('card:pit'); }
      else if (['share', 'god', 'bwei', 'sleep'].includes(c)) list.push('card:' + c);
      else if (RIDES[c]) { if (RIDES[c].dice > diceOf(p)) list.push('card:' + c); }
      else if (c === 'hike') { if (!p.bloom && mine(s, p.i).length) list.push('card:hike'); }
      else if (c === 'robot') { if (dirty(s, p).length) list.push('card:robot'); }
      else if (c === 'buyout') { const l = s.lots[p.pos]; if (l.owner != null && l.owner !== p.i && p.cash >= worth(p.pos, l.lv)) list.push('card:buyout'); }
      else if (c === 'cone') reach(p.pos, 6).filter(t => !s.drops[t] && empty(s, t)).forEach(t => list.push('card:cone:' + t));
      else if (c === 'dice') reach(p.pos, 6).forEach(t => list.push('card:dice:' + t));
      else if (CARDS[c].pick) for (const q of foes(s, p.i)) if (target(s, p, c, q)) list.push(...(c === 'dress' ? [0, 1, 2].map(n => 'card:dress:' + q.i + ':' + n) : ['card:' + c + ':' + q.i]));
    }
    return list;
  }

  function act(state, id) {
    if (!options(state).includes(id)) throw new Error('現在不能這樣做：' + id);
    const s = structuredClone(state), a = s.ask, [k, x, y, z] = id.split(':');
    s.events = [];
    rand(s, 2);   // 每個決定都推進亂數，電腦連續出拳才不會一直同一拳
    switch (k) {
      case 'roll': case 'again': roll(s); break;
      case 'keep': go(s, steps(s)); break;
      case 'way': walk(s, a.left, +x); break;
      case 'who': SPOTS[a.id].hit(s, cur(s), s.players[+x]); finish(s); break;
      case 'stay': case 'leave': finish(s); break;
      case 'sit': sit(s, cur(s)); break;
      case 'bail': cur(s).stay = null; ev(s, 'free', { i: a.i }); charge(s, a.i, a.fee, null, 'bail'); ask(s); break;
      case 'look': dress(s, s.players[+x], +y, a.i); walk(s, a.left, a.way); break;
      case 'cast': cast(s, s.players[+x], a.i); walk(s, a.left, a.way); break;
      case 'bribe': charge(s, a.i, SEER, null, 'bribe'); tell(s, s.players[+x], +y, a.i); walk(s, a.left, a.way); break;
      case 'crown': dress(s, s.players[a.to], +x, a.i); s.ask = { i: null, k: 'over' }; ev(s, 'over', {}); break;
      case 'hire': ev(s, 'hire', { i: a.i, who: x, to: +y }); charge(s, a.i, HIRES[x].fee, null, 'hire'); aim(s, { c: 'hire:' + x, by: a.i, to: +y }); break;
      case 'ride': charge(s, a.i, FARE, null, 'ride'); fly(s, cur(s), +x, 'train'); land(s); break;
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
    const m = s.mounts.find(n => n.t === t);
    if (m && RIDES[m.k].dice > diceOf(p)) v += 400;
    if (x === 'dog') v += RIDES[p.ride]?.ram ? 0 : -600; else if (x === 'cop') v += RIDES[p.ride]?.plate ? -600 : 0; else if (x === 'stylist' || x === 'seer') v += 300; else if (x && x !== 'crew') v -= 200;
    return v;
  }
  const LIKE = { card: 150, spot: 300 };
  function value(s, p, t) {
    const v = bonus(s, p, t);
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
      case 'who': {
        const say = q => a.id === 'depot' && !q.stay && toll(s, q, M.twin(q.pos))?.to === p.i;
        return 'who:' + (foes(s, p.i).find(say)?.i ?? rank(s).find(r => list.includes('who:' + r.i)).i);
      }
      case 'ride': {
        const to = list.slice(1).map(id => [id, value(s, p, +id.slice(5))]).sort((x, y) => y[1] - x[1])[0];
        return to[1] >= FARE * 3 ? to[0] : 'stay';
      }
      case 'toll': {
        const j = list.length > 2 && a.fee >= 300 && rank(s).find(r => list.includes('treat:' + r.i));
        if (j) return 'treat:' + j.i;
        return chance(p.cash < a.fee ? .8 : .5) ? 'duel' : 'pay';
      }
      case 'stylist': return any(list.filter(id => id.startsWith('look:' + (rank(s).find(r => r.i !== p.i && !s.players[r.i].dress)?.i ?? rank(s).find(r => r.i !== p.i).i) + ':')));
      case 'seer': {
        const no1 = rank(s).find(r => r.i !== p.i).i;
        return p.cash > SEER * 2 && chance(.5) ? chance(.5) ? 'bribe:' + no1 + ':4' : 'bribe:' + p.i + ':0' : 'cast:' + no1;
      }
      case 'jail': return list.includes('bail') && p.cash > a.fee * 2 && chance(.6) ? 'bail' : 'sit';
      case 'hire': {
        const no1 = rank(s).find(r => r.i !== p.i).i, good = list.filter(id => id.endsWith(':' + no1) && HIRES[id.split(':')[1]].fee * 2 < p.cash);
        return good.length && chance(.8) ? any(good) : 'leave';
      }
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
      const [, c, x] = id.split(':');
      if (c === 'share') return s.players.reduce((n, q) => n + q.cash, 0) / s.players.length > p.cash + 300;
      if (c === 'dice') return id === top1(list.filter(o => o.startsWith('card:dice')))[0] && value(s, p, +x) >= 500;
      if (c === 'drag') return +x === top && s.lots[best(s, p.i)].lv > 1;
      if (RIDES[c] || ['poach', 'bwei', 'pit', 'sleep'].includes(c)) return true;
      if (c === 'robot') return dirty(s, p).length > 1;
      if (c === 'hike') return mine(s, p.i).length > 3;
      if (c === 'buyout') return s.lots[p.pos].lv > 1 || p.cash > 1500;
      if (c === 'god') return !p.god || cursed(p);
      if (c === 'cone') return s.lots[+x].owner === p.i && rent(s, +x) >= 400;
      if (c === 'thread') return s.players[+x].allies.length > 0 || cursed(p) || p.bomb != null || s.lots[p.pos].owner === p.i;
      if (c === 'swap') { const a = cheap(s, p.i), b = best(s, +x); return worth(b, s.lots[b].lv) - worth(a, s.lots[a].lv) >= 500; }
      return +x === top;
    });
    return cards.length && chance(.7) ? any(cards) : 'roll';
  }

  // 把一件事套到畫面的狀態上：畫面邊演邊用，測試也拿它跟真正的狀態對答案
  function replay(v, e) {
    const p = v.players[e.i], q = v.players[e.j], l = v.lots[e.t], none = () => ({ owner: null, lv: 0, wrap: null });
    const out = (list, c) => { const k = list.indexOf(c); if (k >= 0) list.splice(k, 1); };
    switch (e.k) {
      case 'turn': v.turn = e.i; v.round = e.round; p.bloom = false; if (e.plain) p.dress = null; peel(v, e.i); break;
      case 'dice': v.dice = e.d; if (e.slow) p.slow--; break;
      case 'step': case 'fly': p.pos = e.t; break;
      case 'swap': e.at.forEach((t, i) => { v.players[i].pos = t; }); break;
      case 'gain': p.cash += e.amt; break;
      case 'pay': p.cash -= e.amt; if (e.to != null) v.players[e.to].cash += e.amt; break;
      case 'share': v.players.forEach(x => { x.cash = e.each; }); break;
      case 'sell': p.cash += worth(e.t, l.lv); v.lots[e.t] = none(); break;
      case 'buy': p.cash -= e.cost; v.lots[e.t] = { owner: e.i, lv: 1, wrap: null }; break;
      case 'build': p.cash -= e.cost; l.lv = e.lv; break;
      case 'wreck': if (e.lv) l.lv = e.lv; else v.lots[e.t] = none(); break;
      case 'grab': case 'deed': l.owner = e.i; l.wrap = null; break;
      case 'trade': v.lots[e.a] = { owner: e.j, lv: v.lots[e.a].lv, wrap: null }; v.lots[e.b] = { owner: e.i, lv: v.lots[e.b].lv, wrap: null }; break;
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
      case 'steal': q.allies = []; p.allies.push(...e.who); break;
      case 'shuffle': v.players.forEach((x, i) => { x.allies = e.at[i]; }); break;
      case 'snatch': out(p.allies, e.c); v.roam.push({ c: e.c, t: e.t }); break;
      case 'draw': p.cards.push(e.c); break;
      case 'lose': e.cards.forEach(c => out(p.cards, c)); break;
      case 'card': out(p.cards, e.c); break;
      case 'nope': out(p.cards, 'nope'); break;
      case 'lift': out(q.cards, e.c); if (p.cards.length < HAND) p.cards.push(e.c); break;
      case 'slow': p.slow = e.n; break;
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
    const gods = Object.keys(GODS).flatMap(k => GODS[k].one ? ['god-' + k] : ['god-' + k, 'god-' + k + '-s']), folk = Object.keys(FOLKS).map(k => 'npc-' + k), hired = Object.keys(HIRES).map(k => 'npc-' + k);
    const fx = ['puff', 'booth', 'booth2', 'camera', 'laugh', 'ambulance', 'van', 'cell', 'bed', 'boom', 'storm', 'sun', 'turtle', 'cone', 'seal', 'cuffs', 'potato', 'rocket', 'hand', 'bill', 'dozer', 'taxi', 'shield', 'magnet', 'bwei0', 'bwei1', 'thread', 'gold', 'envelope', 'poop', 'pot', 'monster', 'robot', 'deed', 'gas', 'gavel', 'tag', 'sticks'];
    const all = new Set([
      'iso', 'frame', 'home1', 'gift', ...['cal', 'crown', 'coin1', 'go', 'book'].map(n => 'ui-' + n), ...chars.flatMap(c => ['bust-' + c, 'doll-' + c, 'ride-' + c]), '|',
      ...T.map(x => x.art || x.kind), ...COLLEAGUES.map(c => 'doll-' + c), ...gods, ...folk, ...Object.keys(RIDES).map(k => 'fx-' + k), ...Object.keys(CARDS).map(c => 'card-' + c),
      'home2', 'home3', 'pit', 'bowl', 'versus', ...['vs', 'flame', 'up', 'rock', 'paper', 'scissors'].map(n => 'ui-' + n), ...gods.map(n => n + '2'), ...folk.map(n => n + '2'), ...fx.map(n => 'fx-' + n),
      ...['chance', 'fate'].flatMap(k => EVENTS[k].map((_, i) => 'ev-' + k + i)), ...hired.flatMap(n => [n, n + '2']), ...chars.flatMap(c => ['doll-' + c + '-x', 'ride-' + c + '-x']), 'stage', 'ui-confetti']);
    const list = [...all], cut = list.indexOf('|');
    return { first: list.slice(0, cut), rest: list.slice(cut + 1) };
  }

  Q.Party = { ROUNDS, RAGE, HAND, GIFT, SALARY, BET, FARE, HOMES, STAY, BWEI, HANDS, HOUSE, CARDS, ROLES, GODS, GOOD, BAD, HIRES, FOLKS, RIDES, throws, LOOKS, PHOTO, OMENS, SEER, SICK, JAIL, BAIL, COLLEAGUES, EVENTS, SPOTS, TOLL,
    art, kind, god, replay, create, act, options, cpu, toll, rent, cost, chain, total, rank, mine, best, worth };
})(window.Q);
