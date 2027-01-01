// 星鴻大富翁（派對版）規則，地圖在 party-map.js。純函式：不碰畫面、時鐘、儲存、網路。
// act(狀態, 動作) 回傳新狀態，過程依序寫在 events 給畫面播放。輪到誰決定看 s.ask。
(function (Q) {
  'use strict';
  const M = Q.PartyMap, T = M.tiles, N = T.length, { START, FORK, side, next, prev, ahead } = M;
  // ===== 數值全部在這裡調 =====
  const CASH = 2000, SALARY = 600, GIFT = 800, BET = 200, HAND = 5, RAGE = 3;
  // 玩法，開局由房主挑，每種只有一個結束的條件，寫在 d 裡給玩家看：last 玩幾輪，[四個人以下, 五六個人, 七八個人]；bust 有人破產；yield 第幾輪起可以舉白旗，有人投降；goal 總資產先到多少；mins 可以挑幾分鐘，時間到就打完那一輪；knock 破產的人變成鬼，剩一個活人就結束；team 分兩隊比平均，數字是最少幾個人；evil 大富翁加狼人殺，數字是最少幾個人。art 沒有專用的圖，拿現成的來擺。cash 開局現金；hike 開始調漲的輪數
  const SCALE_FROM = 8, SCALE_PERIOD = 3, SCALE_PERCENT = 20, OVERTIME = 15, CROWD = .2;   // CROWD：第五個人起，每多一個人過路費多幾成
  const growth = '越玩過路費越貴，人多漲更快', detail = '第 ' + SCALE_FROM + ' 輪起，每 ' + SCALE_PERIOD + ' 輪加收原租金的 ' + SCALE_PERCENT + '%。第 ' + OVERTIME + ' 輪達兩倍，之後每輪再加五成。五人以上，每多一人過路費多 ' + CROWD * 100 + '%，也更早開始漲';
  const RUSH = '第 4 輪起過路費每輪都漲，人越少漲越快。第一個人變鬼就鬼門大開，活人每回合先繳普渡金 $200，每過一輪再多 $200，住院、坐牢的那回合不用繳';   // 破產變鬼專用，不然電腦對打要四十幾輪才打完
  const MODES = {
    quick: { n: '限輪快打', d: '總資產最高的人贏。4 人以下玩 15 輪，5、6 人 12 輪，7、8 人 10 輪', last: [15, 12, 10] },
    bust:  { n: '破產為止', d: '有人付不出錢就結束。每人 $3,000 開局', bust: true, cash: 3000, hike: SCALE_FROM },
    yield: { n: '有人投降為止', d: '不限輪數，有人舉白旗才結束，投降的人墊底', yield: 5, hike: SCALE_FROM },
    goal:  { n: '搶當萬元戶', d: '每人 $3,000 開局，總資產先到 $10,000 的人贏', goal: 10000, cash: 3000, hike: SCALE_FROM },
    time:  { n: '計時局', d: '時間到，打完那一輪就結算，總資產最高的人贏', mins: [20, 30, 45], art: 'fx-clock', hike: SCALE_FROM },
    knock: { n: '破產變鬼', d: '破產不會出局，變成鬼從南天宮爬出來，回頭整害你破產的人。玩到剩一個活人，他就贏', knock: true, art: 'god-death', hike: 4 },
    team:  { n: '分隊對抗', d: '分紅藍兩隊，隊友互不收過路費，還能幫隊友加蓋。玩完看哪隊平均比較有錢', team: 4, last: [15, 12, 10], art: 'ui-vs', hike: SCALE_FROM },
    evil:  { n: '群魔亂舞', d: '大富翁加狼人殺。壞人混在大家裡面，身分只有自己知道，靠查案、告人、投票把他揪出來。最後翻牌，最有錢的人贏', evil: 4, last: [15, 12, 10], art: 'god-devil', hike: SCALE_FROM },
  };
  const rounds = (mode, n) => MODES[mode].last?.[n > 6 ? 2 : +(n > 4)] ?? null;   // 這種玩法幾個人玩幾輪；不限輪數就是 null
  // 依地價級：鄉、鎮、市區
  const COST = [[300, 500, 900], [500, 800, 1300], [800, 1200, 2000]];              // 買地、蓋大樓、蓋豪宅
  const TOLL = [[0, 300, 700, 1400], [0, 400, 900, 1800], [0, 700, 1400, 2600]];   // 空地、透天、大樓、豪宅
  const PIT = 300, BOWL = 100, SPILL = 150, BUMP = 200, RAM = [350, 250], FEE = [200, 50], TIP = [150, 100], WRAP = 3;   // RAM、FEE、TIP：大招向每個對手收多少，[四個人以下, 五個人以上]，不然人越多越好賺
  const EXTRA = 500, HALF = 1.5;   // 搭檔沛董每抽一次、搭檔琪琪每猜贏一次多拿多少；搭檔靖雯收的過路費乘幾倍
  const STAY = 3, BITE = 150, ALMS = 300, TAX = .2, BLAST = 6, FUSE = 3, BWEI = 1000;   // 神明待幾回合、虎爺經過一棟咬多少、濟公每回合摸多少、查稅和強盜的比例、沖天炮炸退幾格、定時炸彈第幾回合爆、聖筊獎金
  const SICK = 1, JAIL = 2, BAIL = 500, HOLY = 2, FOLK = 6, CLEAR = 12, SWEEP = 12, PHOTO = 200;   // 住院停幾回合、坐牢停幾回合、保釋金、路上同時有幾位好神明（歪神一樣多）、幾個路人、新紅包至少離開紅包的人幾格、機器人掃幾格、變裝被拍照的封口費
  const COURT_FUN = 100, COURT_FINE = 500, COURT_RPS_MS = 5000;   // 法院：過法官癮出席費、詐欺罰款、上訴極速猜拳倒數毫秒數
  const COURT_CASES = {
    jail: {
      indecent: { n: '妨害風化罪', q: '長太醜／穿太少嚇到路人，收押！', d: '坐牢', fee: 200 },
      order:    { n: '違反社維法', q: '笑的太大聲影響安寧，沒收隨身物品！', d: '坐牢、沒收一張卡', fee: 350 },
      fraud:    { n: '詐欺罪', q: '美顏修圖慣犯！收押並罰款 $500 充公！', d: '坐牢、罰 $500', fee: 500 },
    },
    hospital: {
      dizzy:   { n: 'ㄎㄧㄤ起來了', q: '急性發作！強制送醫治療！', d: '住院 1 回合', fee: 200 },
      nervous: { n: '你是不是很緊張', q: '腸胃急症！強制送醫住院！', d: '住院時收租減半', fee: 350, rent: .5 },
      mental:  { n: '我判你有病！', q: '強制精神傷害！強制送醫診療！', d: '住院時不能收租', fee: 500, rent: 0 },
    },
  };
  const FARE = 300, FINE = 500, BALLOON = 200, INCENSE = 200, PARADE = 6, FLOOD = 3, BEAM = 3;
  // 精誠夜市。套圈圈：四樣獎品擺在 1、3、5、7，中間和兩邊是空的，圈圈停在哪裡就套到什麼；purse 是從最有錢的對手口袋掏的。撈金魚：第幾條值多少、撈那一條的時候紙網破掉的機會（百分比），破了前面撈的全部放生
  const RING = { cash: 600, cards: 2, purse: 800, gold: 1500 }, FISH = [[400, 10], [500, 25], [700, 40], [1000, 55], [1400, 65]];
  const GOODS = 3, LIMIT = 2, CARD = 200, FENCE = 200, WATER = 100, SHOT = 2, MOST = 4;   // 店裡一次擺幾張卡、沒標價的一張多少、黑市收一張多少、水費一棟多少、元氣針多幾顆骰子、一次最多擲幾顆
  const FIRST = 3, ODD = 45, LOOT = 1200;   // 突發新聞從第幾輪開始、每輪幾成機會（百分比）、外星人從首富口袋倒出多少
  const NUKE = 4, SHUT = 1, MART = 300, PACT = 3, DREAM = 2;   // 核彈往前後各炸幾格、查封到下幾輪結束、每多一間連鎖店加多少、結盟幾輪、夢遊幾回合
  const TIRED = 15, BROKE = 500, INTEREST = 300, KING = 10;   // 電腦第幾輪起會認輸、現金少於多少會引來大窮神、利息一點多少、窮神大王擲幾顆骰子（一點 $50）
  const COMES = 3, WOES = 5, CALM = 2, REST = 2, LAZY = 3, GREEDY = 2, SNIFF = 8;   // 窮神第幾輪開始出現、一趟鬧幾次就走、鬧幾次才變身、走了以後休息幾輪、連續兩回合加起來只走幾格算龜縮、連續幾回合買地算貪心、幾格內的貪心鬼他聞得到
  const RENAME = 200, HAIR = 5;   // 回公司改回本名多少錢、惡搞髮型頂幾回合
  const SEER = 500;   // 塞給算命師多少，他就照你說的算
  // 算命結果 [籤, 當場撿到或賠掉多少, 可能發生的事]；DIE 是骰到幾點抽到哪一支，凶多吉少
  const OMENS = [
    ['大吉', 1000, ['路邊撿到金項鍊', '欠你錢的人突然良心發現', '刮刮樂中獎']],
    ['小吉', 500, ['冬天外套口袋摸到錢', '老闆找錢找多了', '發票中小獎']],
    ['平', 0, []],
    ['小凶', -500, ['踩到狗屎，鞋子報銷', '手機掉進水溝', '錢包忘在計程車上']],
    ['大凶', -1000, ['被花盆砸到頭', '新車被刮一整排', '接到詐騙電話還匯了款']],
  ];
  const DIE = [4, 4, 3, 2, 1, 0];

  const kind = t => T[t].kind;
  const LOTS = T.flatMap((x, t) => x.kind === 'lot' ? [t] : []);
  const PODS = 4, BALLS = 4;   // 搭檔球有幾種顏色、路上同時有幾顆
  const HANDS = ['石頭', '布', '剪刀'];   // 後一個贏前一個，石頭贏剪刀
  const HOUSE = ['空地', '透天', '大樓', '豪宅'];
  const COLLEAGUES = ['wen', 'niu', 'geng', 'xin', 'xian', 'ami', 'jing', 'qi', 'kai'];   // 球裡可能是誰：九位都抽得到，跟場上的角色同一個人也沒關係

  const wrapSkill = rounds => ({ rounds, ult: '包別人家，' + rounds + ' 輪內租金歸你。包自家免費加蓋，快打直接升豪宅。屋主擲骰 ' + WRAP + ' 次各少 1 步' });
  const ROLES = {
    wen:  { power: { n: '全場跟我嗨', q: '後面的朋友，往前站！', src: 'cine/party-mic.webp' }, ult: '選一格開趴，對手往台前靠近最多 3 格。你到場後再擲骰', ally: '擲完骰子，可以選要不要多走 1 步', tag: '可多走 1 步' },
    niu:  { ult: '自己先乾一口，選北圈或南圈跑一整圈，路上每個對手都抓來灌酒，每人收 $' + RAM[0] + ' 酒錢（5 人以上收 $' + RAM[1] + '）。跑完回到原地再擲骰', ally: '經過別人一拳打掉他 $' + BUMP + '，壞路人直接打飛', tag: '打人打壞人' },
    geng: { ult: '幫全場算命，當場應驗，自己必定抽到好籤', ally: '機會命運抽兩張選一張，再送你 $' + EXTRA, tag: '命運二選一' },
    xin:  { ...wrapSkill(WRAP), ally: '房子拆不掉，颱風吹不倒', tag: '保護房子' },
    xian: { ult: '擲三顆沿路灑豆花，踩到賠你 $' + SPILL + '，連車帶人滑到轉角', ally: '每回合在身後放一碗豆花，踩到的人賠你 $' + BOWL, tag: '放豆花' },
    ami:  { ult: '指定點數先走一趟，走完再擲骰', ally: '骰不滿意可重擲一次', tag: '骰子重擲' },
    jing: { ult: '對手各繳補件費。到你下回合為止，全場的過路費都進你口袋，你也不用付', ally: '過路費少付一半，收的多一半', tag: '過路費少付多收' },
    qi:   { ult: '對手各付打賞，下次只能走 1 步。手上沒免付券就補一張', ally: '猜拳、擲骰平手算你贏，贏了再拿 $' + EXTRA, tag: '對決平手贏' },
    kai:  { ult: '瞬移到最近的紅包，再照常擲骰', ally: '搶到大紅包，再多拿半包', tag: '紅包多半包' },
  };
  // 神明：停在那格就跟著你三回合，一個人只能跟一位，每位全場只有一尊。停在別人那格，可以搶他的好神明、把歪神丟給他。
  // small、big 是小神、大神的 [地圖上那一行小字, 完整說明, 台詞]；只有 one 的不分大小
  const GODS = {
    wealth: { n: '財神', small: ['過路費半價', '當場給你 $500，過路費付一半', '小錢也是錢，先拿著'], big: ['過路費全免', '當場給你 $1,000，過路費和機會命運的扣款都不用付', '跟我混，吃香喝辣'] },
    luck:   { n: '福神', small: ['可能多蓋一層', '當場抽 1 張卡，買地、加蓋有一半機會多送一層', '我盡量，不保證喔'], big: ['必定多蓋一層', '當場抽 2 張卡，買地、加蓋都多送一層，機會命運的壞事不算你的', '有我在，穩的啦'] },
    earth:  { n: '土地公', art: 'tudi', one: ['停下就占地', '停在別人的房子，整棟變你的', '來，這塊地歸你'] },
    mazu:   { n: '媽祖', one: ['整人卡全接住', '誰出牌整你、挖坑害你，媽祖都接住丟回去。歪神和定時炸彈近不了身，別人也搶不走她', '孩子別怕，有我在'] },
    angel:  { n: '天使', one: ['沿路加蓋', '走過的房子全部加蓋一層，別人的也會', '包工包料，不用謝'] },
    tiger:  { n: '虎爺', one: ['沿路咬屋主', '經過別人的房子，就從屋主身上咬 $' + BITE + ' 回來', '吼～屋主出來，錢留下'] },
    monk:   { n: '濟公', one: ['劫富濟貧', '每回合從現金最多的對手口袋摸 $' + ALMS + ' 給你', '有錢人的口袋，借我摸一下'] },
    prince: { n: '三太子', one: ['多一顆骰子', '踩上風火輪，多擲一顆骰子，找麻煩的路人一律踢飛', '閃開，本太子趕時間'] },
    poor:   { n: '窮神', bad: true, one: ['每回合搞破壞', '回合結束就搞破壞：亂買廢物、賤賣房子、丟掉卡片，或拖著你倒退 3 格。鬧 ' + CALM + ' 次就變身一次，鬧滿 ' + WOES + ' 次才走', '兄弟，我是窮神，借點錢花花嘛'] },
    jinx:   { n: '衰神', bad: true, small: ['蓋房常失敗', '當場丟 1 張卡，買地、加蓋有一半機會失敗', '嘿嘿，抽你一張'], big: ['蓋房必失敗', '當場丟一半的卡，買地、加蓋一定失敗', '從今天起，你做什麼都不會成'] },
    devil:  { n: '惡魔', bad: true, one: ['沿路拆房', '走過的房子全部拆一層，自己的也會', '這棟，看了就礙眼'] },
    death:  { n: '死神', bad: true, one: ['倒數住院', '三回合後直接送醫院，除非停在別人那格丟給他', '時間到了，我會來收'] },
    imp:    { n: '魔神仔', bad: true, one: ['鬼牽路', '人講講不聽，鬼牽扣扣行。每次擲骰都被牽去最倒楣的那一格，路口也由不得你', '來～跟我走'] },
    aunt:   { n: '虎姑婆', bad: true, one: ['叼走搭檔', '每回合來叼你的搭檔，沒搭檔就叼卡片', '乖，開門，讓姑婆咬一口'] },
  };
  // 窮神一趟只變身一次：先鬧 CALM 次才變，turns 新招用幾次就變回原本的窮神，odds 變成這種的機會。五種都變過才會重複，看 morph
  const POOR = {
    baby:  { n: '窮神寶寶', turns: 1, odds: 3, one: ['討零用錢', '回合結束只討 $100，最溫和的一種', '給我一塊錢就好，拜託嘛！'] },
    loan:  { n: '大窮神', turns: 1, odds: 1, one: ['利滾利', '擲一顆骰子，一點收 $' + INTEREST + ' 利息，付不出來就賣房子。最愛找現金不到 $' + BROKE + ' 的人', '大窮神駕到！你的就是大家的，來，分一分！'] },
    court: { n: '法拍窮神', turns: 2, odds: 3, one: ['沒收房子', '回合結束隨機法拍你一棟房子，小昕也保不住。沒有房子就沒收坐騎', '三、二、一，成交！這棟我收走。'] },
    king:  { n: '窮神大王', turns: 2, odds: 2, one: ['最兇的一種', '回合結束來一招狠的：擲 ' + KING + ' 顆骰子噴掉現金，或清空手牌再綁上定時炸彈', '跪下！本大王讓你窮到底！'] },
    truck: { n: '窮神毀滅號', turns: 1, odds: 2, one: ['一路撞爛', '回合結束擲 3 顆骰子載著你暴衝，專挑房子多的路，沿路全部夷平，不管是誰的。沒撞到不停車', '閃開閃開！煞車壞掉啦！'] },
  };
  const JUNK = ['充氣紅鶴', '鍍金馬桶座', '沒插頭的電風扇', '花園小矮人', '橡皮大魚', '左腳專用拖鞋'];
  // 猜拳贏家整輸家：系統抽的怪名字（五個字以內，不拿長相、性別開玩笑）、惡搞髮型（圖在 doll-*-h、ride-*-h，一列一種）
  const NAMES = ['放屁大王', '欠錢不還', '手下敗將', '尿床冠軍', '月底吃土', '半夜偷吃', '腳臭警報', '鼻屎獵人', '慣性遲到', '廁所沒紙', '內褲外穿', '隔夜便當', '過期牛奶', '臭襪子精', '打呼冠軍', '輸到脫褲', '便祕三天', '香菜信徒', '免洗餐具', '發票沒中', '哭著回家', '求求放過', '三天沒洗', '踩到狗屎'];
  const HAIRS = ['爆炸頭', '地中海', '鳳梨頭'];
  // 一位神明完整的名字和說明；g 是 { k, big }，窮神多一個 f（變成哪一種）
  const god = g => { const x = POOR[g.f] || GODS[g.k], [tag, d, q] = x.one || (g.big ? x.big : x.small); return { n: (x.one ? '' : g.big ? '大' : '小') + x.n, tag, d, q, bad: !!GODS[g.k].bad }; };
  const idol = g => 'god-' + (GODS[g.k].art || g.k) + (g.f ? '-' + g.f : GODS[g.k].one || g.big ? '' : '-s');   // 圖檔名；大神小神各有各的圖
  const GOOD = Object.keys(GODS).filter(k => !GODS[k].bad), BAD = Object.keys(GODS).filter(k => GODS[k].bad && k !== 'poor');   // 窮神不在路邊等，他自己走路來找人，看 prowl
  // 坐騎：大家都從走路（1 顆骰子）開始。機車抽卡、機會也拿得到，其他的只有去店裡買才有。at 哪幾間店賣（第一間是專賣店）、fee 多少錢；ram 撞飛野狗，hop 跳過地上的陷阱，guard 找麻煩的路人和惡人都近不了身，plate 有車牌、會被警察攔
  const RIDES = {
    scooter: { n: '機車', on: '騎上', at: ['garage', 'depot'], fee: 500, dice: 2, plate: true, d: '擲 2 顆骰子，遇到警察會被拖吊' },
    boar:    { n: '野豬', on: '跨上', at: ['stable', 'hsr'], fee: 600, dice: 2, ram: true, plow: 100, d: '擲 2 顆骰子，撞飛野狗。每清掉一個路障或坑洞賺 $100' },
    ball:    { n: '貢丸', on: '踩上', at: ['stable', 'hsr'], fee: 500, dice: 2, hop: true, d: '擲 2 顆骰子，除豆花外，陷阱都能跳過' },
    car:     { n: '跑車', on: '開上', at: ['garage', 'depot'], fee: 1200, dice: 3, plate: true, ram: true, d: '擲 3 顆骰子，遇到野狗直接撞飛，遇到警察會被拖吊' },
    ufo:     { n: '肉圓飛碟', on: '坐上', at: ['stable'], fee: 1500, dice: 3, ram: true, hop: true, d: '擲 3 顆骰子，閃過野狗和陷阱，豆花除外' },
    pink:    { n: '粉紅超跑', on: '坐上', at: ['garage'], fee: 1800, dice: 3, plate: true, hop: true, guard: true, d: '擲 3 顆骰子，四個轎夫抬著跑，防壞人和陷阱，豆花除外，遇到警察一樣會被拖吊' },
  };
  // lame：輪胎被放風（機車、跑車）或轎班吃壞肚子（粉紅超跑），少一顆骰子，修好或換坐騎為止
  const diceOf = p => (RIDES[p.ride]?.dice || 1) - !!p.lame, guarded = p => !!RIDES[p.ride]?.guard;
  const sells = id => Object.values(RIDES).some(r => r.at.includes(id));   // 這間店有沒有賣坐騎
  const beats = (p, k) => RIDES[k].dice > diceOf(p) || !!RIDES[k].guard && !guarded(p);   // 比現在騎的好才換：跑得快，或多了轎班保護
  // 大富翁4 的 30 張卡片、13 種道具都在這裡，另外加了自己的。
  // pick：player 選一位對手（self 也能選自己），tile 選一格；react：輪不到自己出，時候到了才用。
  // tool：道具店賣的，其他在卡片店；rare：只有黑市商人賣；wild：店裡不賣，只抽得到，數字是抽到的份量（一般的牌 2、狠貨 1）；fee：價錢，沒寫就是 CARD
  const CARDS = {
    dice:    { tool: true, n: '遙控骰子', d: '往前 1 到 6 格，自己選', pick: 'tile' },
    cone:    { tool: true, n: '路障', d: '放在前後 6 格內的空格，下一個經過的人得停下來，自己也會撞到', pick: 'tile' },
    pit:     { tool: true, n: '挖個坑', d: '在腳下挖坑，下一個經過的人掉進去賠 $' + PIT + '，自己也會掉進去' },
    mine:    { tool: true, fee: 300, n: '地雷', d: '埋在前後 6 格內的空格，下一個踩到的人炸進醫院，同一格的人一起炸，自己也會踩到', pick: 'tile' },
    bomb:    { tool: true, n: '定時炸彈', d: '綁在對手身上，兩回合內沒經過別人甩掉就爆炸，同一格的人一起送醫院', pick: 'player' },
    rocket:  { tool: true, n: '沖天炮', d: '把對手炸飛，倒退 ' + BLAST + ' 格', pick: 'player' },
    missile: { tool: true, fee: 400, n: '飛彈', d: '轟對手站的地方，前後一格的房子拆一層，人都送醫院', pick: 'player' },
    worker:  { tool: true, fee: 300, n: '機器工人', d: '選一棟自己的房子，馬上加蓋一層', pick: 'tile' },
    robo:    { tool: true, n: '機器娃娃', d: '踢光前面 ' + SWEEP + ' 格的陷阱、路人和歪神' },
    dozer:   { tool: true, rare: true, fee: 650, n: '工程車', d: '這回合改開工程車，沿路別人的房子全部拆一層' },
    warp:    { tool: true, rare: true, fee: 450, n: '傳送機', d: '把任何一個人送到任何一格。送自己的話，辦完事還能擲骰', pick: 'player', self: true },
    rewind:  { tool: true, rare: true, fee: 800, n: '時光機', d: '全場回到上一輪開始的樣子：錢、房子、位置都還原' },
    nuke:    { tool: true, rare: true, fee: 900, n: '核子飛彈', d: '對手前後 ' + NUKE + ' 格的房子全部夷平，人都送醫院。站太近連自己也炸', pick: 'player' },

    wreck:   { n: '拆除卡', d: '對手最貴的房子拆掉一層', pick: 'player' },
    monster: { fee: 400, n: '怪獸卡', d: '放出暴走鬥雞，把對手最貴的房子整棟踩平', pick: 'player' },
    raze:    { rare: true, fee: 800, n: '惡魔卡', d: '選一區，那裡的房子全部夷平，自己的也算', pick: 'tile' },
    grow:    { fee: 450, n: '天使卡', d: '選一區，那裡的房子全部加蓋一層，別人的也算', pick: 'tile' },
    seize:   { fee: 300, n: '查封卡', d: '選一區，對手在那裡的房子到下一輪結束都收不到過路費', pick: 'tile' },
    hike:    { n: '漲價卡', d: '每棟加收一份底租，到你下回合為止' },
    mart:    { fee: 300, n: '改建卡', d: '自己一棟房子改成連鎖店。每有一間，所有連鎖店的過路費都多 $' + MART, pick: 'tile' },
    buyout:  { n: '購地卡', d: '照原價買下你腳下這棟別人的房子' },
    auction: { fee: 300, n: '拍賣卡', d: '把你腳下這棟別人的房子拍賣掉，錢歸你' },
    exchangeCash: { rare: true, marketOnly: true, fee: 1000, n: '交換資產卡', d: '和一位對手交換所有現金，房子不動', pick: 'player' },
    exchangeLots: { rare: true, marketOnly: true, fee: 1000, n: '交換房產卡', d: '和一位對手交換所有房子，現金不動', pick: 'player' },
    swap:    { fee: 400, n: '換地卡', d: '拿你最便宜的房子，換對手最貴的', pick: 'player' },
    switch:  { fee: 400, n: '換屋卡', d: '地還是各自的，上面的樓對調：你最矮的換他最高的', pick: 'player' },
    share:   { n: '均富卡', d: '全場現金平分' },
    split:   { fee: 250, n: '均貧卡', d: '跟一位比你有錢的對手，兩個人的現金平分', pick: 'player' },
    tax:     { n: '查稅卡', d: '對手的現金課兩成，稅金歸你', pick: 'player' },
    steal:   { n: '搶奪卡', d: '從對手手上搶走一張卡', pick: 'player' },
    frame:   { fee: 300, n: '陷害卡', d: '報警抓對手，關進二林監獄', pick: 'player' },
    turtle:  { n: '烏龜卡', d: '對手騎上烏龜，兩回合都只能走 1 步', pick: 'player' },
    seal:    { n: '停留卡', d: '貼上定身符，對手下回合動不了', pick: 'player' },
    flip:    { n: '轉向卡', d: '選一個人向後轉，下次擲骰倒著走，選自己也可以', pick: 'player', self: true },
    dream:   { fee: 300, n: '夢遊卡', d: '對手閉著眼睛亂走兩回合，不能買東西，也收不到過路費', pick: 'player' },
    sleep:   { fee: 400, n: '冬眠卡', d: '所有對手睡著，下回合動不了' },
    pact:    { n: '同盟卡', d: '跟一位對手結盟三輪，互相不收過路費。出牌或找人衝著盟友去，就破局', pick: 'player' },
    god:     { n: '請神符', d: '隨機請一位好神明跟著你' },
    send:    { n: '送神符', d: '把你身上的歪神踢給對手', pick: 'player' },
    jinx:    { n: '請衰神', d: '讓衰神跟著一位對手', pick: 'player' },
    bait:    { n: '誘餌便當', d: '窮神在路上找人的時候才能用。把便當掛在對手背上，窮神馬上改追他，抓到為止', pick: 'player' },
    scooter: { wild: 8, n: '機車', d: '牽一台機車馬上騎走，一次擲 2 顆骰子。小心，8+9 看到會來搶' },
    nope:    { n: '想得美', d: '別人的牌或找來的人衝著你來時，當場擋掉', react: true },
    avenge:  { n: '復仇卡', d: '別人的牌或找來的人衝著你來，他自己也嘗到一樣的下場。嫁禍、上車、紅線、傳送、送神、平分、挖角、買賣對調房地的牌不算', react: true },
    pardon:  { n: '免罪卡', d: '要被關進二林監獄，或要被催眠夢遊時，自動幫你擋掉', react: true },
    free:    { n: '免費卡', d: '踩到別人的房子時拿出來，過路費不用付', react: true },
    treat:   { n: '嫁禍卡', d: '踩到別人的房子時，叫另一位對手幫你付', react: true },
    drag:    { n: '上車！', d: '載對手去你最貴的房子付過路費', pick: 'player' },
    poach:   { n: '挖角', d: '把對手的搭檔挖來跟你', pick: 'player' },
    thread:  { n: '月老紅線', d: '把對手拉到你這格，搭檔和好神明順便搶走', pick: 'player' },
    dress:   { n: '變裝卡', d: '幫對手挑一套造型，穿三回合，碰到誰都要付 $' + PHOTO + ' 封口費', pick: 'player' },
    ink:     { n: '奇異筆', d: '挑一個對手，親手在他臉上亂畫。去八堡圳或醫院才洗得掉', pick: 'player' },
    bwei:    { n: '擲筊', d: '聖筊拿 $1,000，笑筊抽一張卡，陰筊沒事' },
  };
  const price = c => CARDS[c].fee || CARD;
  // 三個地方賣的東西不重複：卡片店賣卡片，道具店賣道具，黑市商人只賣兩家店都沒有的狠貨
  const GOOD_AT = { cards: x => !x.tool && !x.rare && !x.wild, tools: x => x.tool && !x.rare, shop: x => x.rare };
  const usable = (s, c) => c !== 'bait' || !MODES[s.mode].evil;   // 群魔亂舞的窮神由玩家來當，路上沒有窮神可以引
  const stock = id => Object.keys(CARDS).filter(c => GOOD_AT[id](CARDS[c]));
  // 丟臉造型 [名字, 換上那一刻說的話, 語音代號（沒寫就用第幾套）]；圖在 art/rich/doll-*-x.webp、ride-*-x.webp，一列一套，幾套就幾列
  const LOOKS = {
    geng: [['天鵝湖', '笑什麼，這叫藝術'], ['得道高僧', '施主，過路費還是要付的'], ['招財貓', '手舉了一天，錢呢？']],
    niu:  [['珍珠奶茶', '半糖少冰，不准插我'], ['殭屍大人', '我沒醉，只是關節比較硬'], ['灌酒酒鬼', '不喝，就是不給我面子', 'drunk'], ['蛋頭媽媽', '別敲！媽媽會裂開', 'egg']],
    wen:  [['彰化肉圓', '這個真的不在活動流程裡'], ['歌仔戲小生', '看我這對眉毛，帥不帥'], ['恐龍', '手太短，搆不到卡片']],
    xin:  [['易碎品', '包別人包到自己了'], ['大公雞', '咕咕咕，正能量起床號'], ['人形三角錐', '前方施工，請改道']],
    xian: [['一碗豆花', '不要攪我，會碎'], ['樹懶', '等…等…我…'], ['貴婦', '這條街我買了']],
    ami:  [['棉被捲', '終於可以光明正大睡覺'], ['紙箱機器人', 'AI 說這套很適合我'], ['鬧鐘', '我自己先被吵醒了']],
    jing: [['公文山', '我被自己退的件埋了'], ['女皇', '跪著補件'], ['章魚', '八隻手也蓋不完章']],
    qi:   [['仙人掌', '抱我啊，來啊'], ['花布阿嬤', '乖孫，拍好看一點'], ['孔雀', '這張可以，先別修']],
    kai:  [['舞獅', '這是我的選擇'], ['聖誕樹', '不要插電'], ['大棕熊', '蜂蜜是我的底線']],
  };
  // 花錢請人去整對手：二林監獄有四大惡人，醫院出救護車，診所打麻醉針、車行幫你對別人的車動手腳（at 是在哪裡請的，art 是用哪張圖）
  const HIRES = {
    thief:  { q: '我只是借一下', n: '小偷', fee: 200, d: '偷他一張卡片給你' },
    robber: { q: '把錢交出來！', n: '強盜', fee: 300, d: '搶他兩成現金給你' },
    spy:    { q: '你的行程我都知道', n: '間諜', fee: 300, d: '策反他的搭檔，跳槽來幫你' },
    thug:   { q: '這棟看起來不太牢喔', n: '流氓', fee: 600, d: '砸他最貴的房子一層，再把人打進醫院' },
    nurse:  { at: 'hospital', art: 'fx-ambulance', q: '我覺得他有病，需要檢查看看', n: '強制送醫', fee: 500, d: '派救護車把他抓來住院，下回合動不了，坐騎也沒了' },
    doctor: { at: 'clinic', art: 'svc-sleep', q: '一下就不痛了', n: '麻醉針', fee: 300, d: '讓他睡著，下回合動不了' },
    flat:   { at: 'garage', art: 'svc-flat', q: '我只是幫你檢查胎壓', n: '輪胎放風', fee: 300, d: '偷放對手機車或跑車的氣，他少擲一顆骰子，回到載具店換輪胎才會好' },
    spike:  { at: 'garage', art: 'svc-spike', q: '師傅辛苦了，今天加菜！', n: '轎班餐加料', fee: 400, d: '讓粉紅超跑的轎班拉肚子，他少擲一顆骰子，停在彰基或員基打針才會好' },
  };
  // 坐騎店的誘餌：放在地圖上任何一個空格，只拐騎著 ride 的人（放的人自己也算），別人經過沒事。reach 是幾格內就會被拐走
  const LURES = {
    meat:   { n: '一塊肉', ride: 'boar', reach: 12, fee: 200, d: '騎野豬的人在前面 12 格內擲骰，野豬會直接暴衝過去吃，自己的也會' },
    fish:   { n: '魚丸', ride: 'ball', reach: 6, fee: 300, d: '看起來就是一顆普通的魚丸，只是貢丸靠近時好像怪怪的' },
    farmer: { n: '農夫', ride: 'ufo', reach: 0, fee: 300, d: '肉圓飛碟經過就停下來把他吸走，警察馬上來抓人，關進二林監獄' },
  };
  // 路人：停在那格才碰上，路過沒事
  const FOLKS = {
    dog:    { tag: '會咬人', q: '吼…汪汪汪！', n: '野狗', d: '咬人，停在那格就送醫院。騎野豬、開跑車、坐飛碟、坐粉紅超跑的不怕' },
    cop:    { tag: '專抓車', q: '行照駕照拿出來', n: '警察', d: '停在那格的機車、跑車、粉紅超跑罰 $' + FINE + '，車子拖吊' },
    punk:   { tag: '搶機車', q: '看什麼看？車借我騎一下！', no: '看什麼看？輸贏啦！', n: '8+9', d: '專找騎機車的。停在他那格，機車會被搶走，一路飆去撞離他最近的人，被撞的送醫院。沒騎機車就跟你吵架，怒氣加一格' },
    crew:   { tag: '免過路費', q: '急什麼急，繞路啦', n: '工程車', d: '在房子前面施工，停在那格不用付過路費' },
    beggar: { tag: '伸手要錢', q: '行行好…手錶是撿到的', n: '乞丐', d: '停在那格就被要走 $200' },
    stylist: { tag: '幫人變裝', q: '親愛的，你這樣不行', n: '造型師', d: '停在那格就能指定一個人，幫他挑一套丟臉造型穿三回合' },
    seer:   { tag: '算吉凶', q: '我看你印堂發黑…', n: '算命師', d: '停在那格就能指定一個人算命，吉凶當場應驗' },
    thief:  { tag: '摸走卡片', q: '借過，借過', n: '扒手', d: '停在那格就被摸走一張卡，沒卡就摸走 $300' },
    scam:   { tag: '報明牌', q: '老師帶你賺，穩賺不賠', n: '詐騙集團首腦', d: '停在那格可以拿 $300 加入投資群組。每回合不是漲五成就是被捲款，隨時能領出來，最晚第三回合一定捲走' },
    dealer: { tag: '賣狠貨', q: '好東西都在這，來源不要問', n: '黑市商人', d: '停在那格就能買別的地方沒賣的狠貨，也收購你手上的卡' },
  };

  const rand = (s, n) => {
    s.rng = (Math.imul(s.rng, 1664525) + 1013904223) >>> 0;
    return Math.floor(s.rng / 4294967296 * n);
  };
  const has = (p, c) => p.allies.includes(c);
  const COMBOS = {
    wen:  { n: '再走兩步', steps: 2, travel: 100, tag: '多走 0～2 步', ally: '擲完能多走 1 或 2 步，也能照走', ult: '選一格開趴，對手往台前靠近最多 3 格。你到場領 $100 再擲骰' },
    niu:  { n: '雙牛衝鋒', bump: 250, bonus: 50, tag: '撞人收 $250', ally: '經過對手收 $250，壞路人照樣打飛', ult: '自己先乾一口，選北圈或南圈跑一整圈，路上每個對手都抓來灌酒，每人多收 $50 酒錢。跑完回到原地再擲骰' },
    geng: { n: '好運成雙', extra: 550, odds: 2, tag: '選牌送 $550', ally: '機會命運二選一，再領 $550', ult: '幫全場算命，自己一半機會大吉，另一半小吉' },
    xin:  { n: '金牌工班', refund: 100, tag: '加蓋退 $100', ally: '房子拆不掉，付錢加蓋再退 $100', ...wrapSkill(WRAP + 1) },
    xian: { n: '端不住的他', bowls: 3, stack: 2, tag: '最多掉 3 碗', ally: '每回合沿路掉最多 3 碗豆花，踩到賠你 $' + BOWL, ult: '擲三顆骰子，每格放兩碗。踩到賠 $' + SPILL + ' 滑到轉角，還剩一碗' },
    ami:  { n: '再骰一次', rerolls: 2, range: 15, tag: '可重擲兩次', ally: '每回合最多重擲兩次', ult: '先選前方 15 步內一格，走完再擲骰' },
    jing: { n: '雙倍查帳', rent: 1.6, bonus: 40, tag: '收租多六成', ally: '過路費付一半，收租多六成', ult: '對手各多繳 $40 補件費。到你下回合為止，全場的過路費都進你口袋，你也不用付' },
    qi:   { n: '雙人應援', extra: 600, bonus: 40, tag: '贏了送 $600', ally: '猜拳、擲骰平手算贏，贏了再拿 $600', ult: '每人多付 $40，下次只能走 1 步。手上沒免付券就補一張' },
    kai:  { n: '紅包加碼', gift: 600, bonus: 150, tag: '紅包加 $600', ally: '搶到紅包再拿 $600', ult: '飛到最近的紅包，加碼 $150 後再擲骰' },
  };
  const combo = p => has(p, p.c) ? COMBOS[p.c] : null;
  const role = (p, c = p.c) => c === p.c && combo(p) || ROLES[c];
  const sum = d => d.reduce((a, b) => a + b, 0);
  const cost = (t, lv) => COST[T[t].tier][lv];                        // 從 lv 級往上蓋一級的錢
  const worth = (t, lv) => COST[T[t].tier].slice(0, lv).reduce((a, b) => a + b, 0);
  const linked = (s, t, i = s.lots[t].owner) => i == null ? [] : M.beside(t).filter(x => s.lots[x].owner === i);   // 這塊地歸 i 的話，哪幾個隔壁跟它連線
  const end = (t, left, way) => { while (left-- > 0) t = next(t, way); return t; };
  const ends = (t, left) => [...new Set([0, 1].map(w => end(t, left, w)))];
  const reach = (t, n) => [...new Set(Array.from({ length: n }, (_, k) => ends(t, k + 1)).flat())];
  const mine = (s, i) => s.lots.flatMap((l, t) => l.owner === i ? [t] : []);
  const total = (s, i) => s.players[i].cash + mine(s, i).reduce((n, t) => n + worth(t, s.lots[t].lv), 0);
  // 出局的人（p.out）留在 players 裡，座號才不會亂。規則裡講「大家、對手、第一名、最後一名」一律用 live、foes、rank，都不含出局的
  // 群魔亂舞的壞人（p.evil）也不在裡面：他不買地、不領薪水、不吃卡片和事件，只照壞人那一段的規則跟玩家交手
  const live = s => s.players.filter(p => !p.out && !p.evil), evils = s => s.players.filter(p => p.evil);
  // 還沒露餡的壞人照樣是一般玩家，live、foes、rank 都算他。整局比完（s.why）才在名次上現形
  const moles = s => s.wolf ? s.players.filter(p => s.wolf.who[p.i].r === 'bad' && !p.evil) : [], guilty = (s, p) => !!p.evil || s.why != null && s.wolf?.who[p.i].r === 'bad';
  // 全部的人排名次：破產、投降的人記在 s.bust，一定最後；出局的排在還在場上的後面，越晚出局越前面
  // 分隊對抗先看哪一隊贏，再看個人。sides：兩隊平均每人的總資產 [紅, 藍]，人數差一個也公平；沒分隊是 null
  // 群魔亂舞：最有錢的是壞人，所有壞人一起贏，排在前面；最有錢的是好人，就照錢排
  // 有人破產了，這一回合要不要停：一般玩法整局結束；破產變鬼這個玩法，他只是變成鬼，輪到的人照走，除非倒的是自己，或場上剩不到兩個人。stuck 是 p 這個人不能再動了
  const halt = s => s.bust != null && (!MODES[s.mode].knock || s.broke.includes(cur(s).i) || live(s).filter(p => !s.broke.includes(p.i)).length < 2), stuck = (s, p) => halt(s) || s.broke.includes(p.i);
  function board(s, by = sides(s)) {
    const list = s.players.map(p => ({ i: p.i, c: p.c, team: p.team, evil: guilty(s, p), total: total(s, p.i), out: p.out?.round })).sort((a, b) => (a.i === s.bust) - (b.i === s.bust) || !!a.out - !!b.out || (b.out || 0) - (a.out || 0) || by && by[b.team] - by[a.team] || b.total - a.total);
    return s.why != null && list[0].evil ? [...list.filter(r => r.evil), ...list.filter(r => !r.evil)] : list;
  }
  const rank = s => board(s, null).filter(r => !r.out && !r.evil);   // 只看個人：遊戲中「最有錢、最窮的人」都用這個
  const squad = (s, k) => s.players.filter(p => p.team === k);
  const sides = s => s.players[0].team == null ? null : [0, 1].map(k => { const q = squad(s, k); return Math.round(q.reduce((n, p) => n + total(s, p.i), 0) / q.length); });
  // 同等級取地圖上最前面的一棟，結果固定
  const best = (s, i) => mine(s, i).sort((a, b) => s.lots[b].lv - s.lots[a].lv || a - b)[0];
  const cur = s => s.players[s.turn];
  // 對手：不是自己、也不是隊友。整人、收錢、搶東西都只能衝著對手
  const foe = (s, i, j) => i !== j && (s.players[i].team == null || s.players[i].team !== s.players[j].team);
  const mate = (s, i, j) => i !== j && !foe(s, i, j);
  const foes = (s, i) => live(s).filter(p => foe(s, i, p.i));
  const top = (s, i) => rank(s).find(r => foe(s, i, r.i)).i;   // 最有錢的對手
  const ev = (s, k, o) => { s.events.push({ k, ...o }); if (k === 'pay' && o.to != null) owe(s.players[o.i], o.to, o.amt); };
  const owe = (p, to, amt) => { if (amt) p.lost[to] = (p.lost[to] || 0) + amt; };   // 這局被誰拿走多少現金，鬼的仇人從這裡算

  const WISH = 150, TOGETHER = 3;
  const COINS = ['gordon', 'eric', 'mark', 'daren'];   // 四位老闆各一枚：正面頭像 coin-<誰>，背面英文名 coin-<誰>-b
  // 積陰德：$PIETY 換 1 點功德，最多 MERITS 點。別的保命方法都沒有了才輪到神明，一次花 GRACE 點；過路費付不出現金花 TITHE 點打 1 折
  const PIETY = 200, ALMSBOX = [200, 400, 600], MERITS = 6, GRACE = 3, TITHE = 3;
  // 全場香油錢加起來到這兩個數字，廟就翻新、建醮
  const ALTAR = [1000, 2000], TEMPLE = ['點上光明燈，廟翻新了', '建醮大拜拜，金碧輝煌'];
  const altar = s => ALTAR.filter(n => s.alms >= n).length;
  const SAVES = '歪神、窮神、野狗、飛彈、送醫、坐牢，花 ' + GRACE + ' 點擋一次。過路費付不出現金，也是花 ' + TITHE + ' 點打 1 折。';   // 功德能擋什麼，畫面和說明都引用這句
  // 十八層地獄有專屬的管理人（host、q：是誰、開口第一句）；其他三處不放人，只刻一句話（verse）。池塘不要月老、不要愛心，玩家是朋友，不玩曖昧
  const SHRINES = {
    pond: { verse: ['有福同享', '有難同當'], d: '指定一人綁定三回合。賺到的錢對半分，賠掉的錢各出一半，一個住院或坐牢，另一個也跟著進去。自己買東西花的不算。' },
    wheel: { host: '閻羅王', q: '生死簿翻開了，喊停吧！', d: '按停生死簿，抽中換魂、劫富濟貧或全場神明附身。' },
    spring: { verse: ['誠心投四枚', '同面整池歸'], d: '擲四枚老闆硬幣，全部同一面就拿走整個獎金池。沒中投 $' + WISH + ' 進池，現金不夠就投身上的錢。沒中可以再擲一次，最多一次。' },
    merit: { verse: ['平時有燒香', '急時有神幫'], d: '路過就能添香油錢，$' + PIETY + ' 換 1 點功德，最多 ' + MERITS + ' 點。' + SAVES + '全場捐滿 $' + ALTAR[0] + ' 廟翻新，捐過的人功德加 1 點；捐滿 $' + ALTAR[1] + ' 建醮，捐最多的人請到媽祖，一毛沒捐的人被歪神纏上。' },
  };
  for (const x of T) if (x.kind === 'sight') Object.assign(SHRINES[x.id], { n: x.name, art: x.art });   // 名字和建築圖以地圖為準
  const FATES = [
    { n: '魂魄對調', d: '跟隨機一人換角色、現金和手牌' },
    { n: '陰德結算', d: '首富的現金分一半給最窮的人' },
    { n: '百鬼夜行', d: '全場每人換一尊神明' },
  ];
  const FINES = new Set(['fine', 'event', 'court', 'poor', 'bad', 'omen', 'beg', 'thief', 'loan', 'wish', 'pit', 'bowl', 'ghost', 'smite', 'crime', 'sorry']);
  function linkHearts(s, i, j) {
    for (const p of [s.players[i], s.players[j]]) if (p.heart) s.players[p.heart.i].heart = p.heart = null;
    s.players[i].heart = { i: j, anchor: i, until: s.round + TOGETHER };
    s.players[j].heart = { i, anchor: i, until: s.round + TOGETHER };
  }
  function swapSoul(p, q) {
    // 手上道具和卡片是同一副牌；角色造型跟本人，房產、暱稱、身份與位置留在原座位。
    for (const key of ['c', 'cash', 'cards', 'dress', 'gown']) [p[key], q[key]] = [q[key], p[key]];
  }
  function spin(s) {
    const p = cur(s), i = p.i, result = rand(s, FATES.length);
    ev(s, 'wheel', { i, result });
    if (result === 0) {
      const q = pickOf(s, foes(s, i));
      swapSoul(p, q); ev(s, 'souls', { i, j: q.i });
    } else if (result === 1) {
      const order = rank(s), rich = order[0].i, poor = order.at(-1).i;
      charge(s, rich, Math.floor(s.players[rich].cash / 2), poor, 'karma');
    } else {
      // 同時換神，先結束舊附身，避免同一尊神被第二人領走。沿用免疫及登場能力。窮神有自己的行程（第 COMES 輪才來），不參加：在誰身上就被嚇跑，回路上找人
      const pool = Object.keys(GODS).filter(k => k !== 'poor'), at = s.events.length;
      for (const q of s.players) if (is(q, 'poor')) oust(s, q);
      s.players.forEach(q => { q.god = null; });
      for (const q of live(s)) {
        const k = pickOf(s, pool.filter(x => !immune(q, x)));
        pool.splice(pool.indexOf(k), 1);
        bless(s, q.i, k);
      }
      ev(s, 'parade', { i, gifts: s.events.splice(at) });
    }
    finish(s);
  }
  // 廟升級：第一階段捐過的人都多一點功德；第二階段捐最多的請到媽祖，沒捐的人各跟上一位歪神，衰神先找最有錢的那個
  function consecrate(s, n) {
    const i = s.turn, gave = live(s).filter(p => p.gave).sort((a, b) => b.gave - a.gave || (b.i === i) - (a.i === i)), who = gave.map(p => p.i);
    ev(s, 'temple', { i, n, who });
    if (n === 1) return gave.forEach(p => { p.merit = Math.min(MERITS, p.merit + 1); });
    bless(s, who[0], 'mazu');
    const bad = ['jinx']; for (const left = BAD.filter(k => k !== 'jinx'); left.length;) bad.push(left.splice(rand(s, left.length), 1)[0]);
    for (const { i: j } of rank(s)) if (!s.players[j].gave && bad.length && !cover(s, s.players[j])) bless(s, j, bad.shift());
  }
  function wish(s, again) {
    const p = cur(s), i = p.i, faces = COINS.map(() => rand(s, 2)), win = faces.every(f => f === faces[0]);   // 1 頭像、0 名字，四枚同一面就中（2/16）
    const amt = win ? s.pot : Math.min(p.cash, WISH);
    ev(s, 'wish', { i, faces, win, amt });
    if (win) { s.pot = 0; gain(s, i, amt, 'wish'); }
    else charge(s, i, amt, null, 'wish');
    if (!win && !again && p.cash >= WISH) { s.ask = { i, k: 'spring', t: p.pos, again: true }; return; }   // 沒中可以再賭一次，付得起才問
    finish(s);
  }

  // ===== 錢、怒氣、狀態 =====
  function gain(s, i, amt, why) {
    s.players[i].cash += amt;
    ev(s, 'gain', { i, amt, why });
    halve(s, i, amt);
  }
  // 紅線：綁在一起的人，賺到的分一半過去，賠掉的另一頭補一半（只出得起現金，不賣房子）。兩個人之間的錢，收的那邊分一次就好。自己要花的（買東西、投池子、賄賂）不算
  const SOLO = new Set(['shop', 'bribe', 'wish', 'bail', 'alias', 'deed', 'gate', 'invest']);
  const share = (s, i, to, amt, why) => { if (amt < 1) return; s.players[i].cash -= amt; s.players[to].cash += amt; ev(s, 'pay', { i, to, amt, why, broke: false }); };
  function halve(s, i, amt) { const h = s.players[i].heart; if (h) share(s, i, h.i, Math.min(Math.floor(amt / 2), s.players[i].cash), 'shareRent'); }
  const ten = n => Math.round(n / 10) * 10;
  const safe = p => (is(p, 'wealth') || is(p, 'luck')) && p.god.big;
  // 預告與結算共用。先賣低樓層，同級按地號，逐棟計算被拆掉的連線。
  function quote(s, i, amt) {
    let cash = s.players[i].cash;
    const sales = [];
    if (cash < amt) for (const t of mine(s, i).sort((a, b) => s.lots[a].lv - s.lots[b].lv || a - b)) {
      const value = worth(t, s.lots[t].lv);
      sales.push({ t, value, links: linked(s, t).filter(x => !sales.some(r => r.t === x)) });
      cash += value;
      if (cash >= amt) break;
    }
    const paid = Math.min(cash, amt);
    return { sales, paid, left: cash - paid, bust: paid < amt && !!(MODES[s.mode].bust || MODES[s.mode].knock) };
  }
  const spare = (s, p, why, o, n = GRACE) => p.merit >= n && (p.merit -= n, ev(s, 'grace', { i: p.i, why, n: p.merit, ...o }), true);   // 神明顯靈，擋一次
  // 逃院：成功率、病患服穿幾回合（含逃出來的這回合）、屋主看他可憐打幾折。只有直接付才打折，要比猜拳、比骰子就照原價
  const FLEE = .4, GOWN = 3, PITY = .8;
  const holy = (p, fee) => p.merit >= TITHE && fee > p.cash;   // 付不起原價，神明打 1 折。先看這個，病患服才不會害他付更多
  const mercy = (p, fee) => holy(p, fee) ? ten(fee / 10) : p.gown ? ten(fee * PITY) : fee;   // 直接付過路費真的要付多少；畫面和電腦也看這個
  function charge(s, i, amt, to, why) {
    const p = s.players[i];
    if (why === 'event' && safe(p)) { perk(s, i, { g: p.god.k }, '不用付！'); return 0; }
    if (why === 'toll') { const full = amt; amt = mercy(p, full); if (holy(p, full)) spare(s, p, 'toll', { full, amt }, TITHE); }
    const { sales, paid, left, bust } = quote(s, i, amt);
    for (const { t } of sales) {
      s.lots[t] = { owner: null, lv: 0, wrap: null };
      ev(s, 'sell', { i, t });
    }
    p.cash = left;
    if (to != null) s.players[to].cash += paid;
    const deposit = to == null && FINES.has(why) ? paid : 0;
    s.pot += deposit;
    ev(s, 'pay', { i, to, amt: paid, why, broke: paid < amt, deposit });
    if (!SOLO.has(why)) {
      if (to != null) halve(s, to, paid);
      if (p.heart && p.heart.i !== to && !bust) share(s, p.heart.i, i, Math.min(Math.floor(paid / 2), s.players[p.heart.i].cash), 'shareToll');
    }
    if (bust) { s.bust ??= i; s.broke.push(i); }
    return paid;
  }
  function rage(s, i) {
    const p = s.players[i];
    if (p.rage < RAGE) { p.rage++; ev(s, 'rage', { i, n: p.rage }); }
  }
  // 搭檔（c）或神明（g）的效果發動了，讓畫面演一下
  const perk = (s, i, by, n) => ev(s, 'perk', { i, ...by, n });
  const is = (p, k) => p.god?.k === k;
  const cursed = p => !!p.god && !!GODS[p.god.k].bad;
  // 神明跟上某人。from 是從誰身上來的（大小和剩幾回合照舊），t 是從哪一格來的，都沒有就是從天而降
  function bless(s, i, k, { from = null, t = null, old = from != null ? s.players[from].god : s.gods.find(g => g.k === k) } = {}) {
    if (k === 'poor') return cling(s, i, from);
    const p = s.players[i], poor = is(p, 'poor') && p.god;
    if (immune(p, k)) {
      if (from != null && is(s.players[from], k)) leave(s, s.players[from]);
      if (s.gods.some(x => x.k === k)) { s.gods = s.gods.filter(x => x.k !== k); ev(s, 'gods', { at: s.gods.map(x => ({ ...x })) }); }
      return badge(s, p, k);
    }
    if (is(p, k)) { p.god.left = STAY; return; }
    const kept = GODS[k].bad && (poor || is(p, 'mazu'));   // 媽祖擋歪神；窮神的地盤，別的歪神也不敢來
    if (kept || GODS[k].bad && p.merit >= GRACE) {
      if (s.gods.some(x => x.k === k)) { s.gods = s.gods.filter(x => x.k !== k); ev(s, 'gods', { at: s.gods.map(x => ({ ...x })) }); }
      if (!kept) spare(s, p, 'god', { g: k });
      return kept && perk(s, i, { g: p.god.k }, poor ? '這個人是我的！' : '歪神快跑！');
    }
    const g = p.god = { k, big: !GODS[k].one && (old?.k === k ? old.big : rand(s, 3) === 0), left: old?.k === k && from != null ? Math.max(1, old.left) : STAY };
    s.gods = s.gods.filter(x => x.k !== k);
    for (const q of s.players) if (q !== p && is(q, k)) q.god = null;
    ev(s, 'god', { i, g: k, big: g.big, left: g.left, from, t });
    if (GODS[k].bad) rage(s, i);
    if (k === 'mazu' && p.bomb != null) { p.bomb = null; ev(s, 'defuse', { i }); }
    if (k === 'wealth') gain(s, i, g.big ? 1000 : 500, 'god');
    if (k === 'luck') for (let n = g.big ? 2 : 1; n--;) draw(s, i);
    if (k === 'jinx') lose(s, p, g.big ? Math.ceil(p.cards.length / 2) : 1, 'jinx');
    if (poor) oust(s, p, poor);   // 好神明把窮神擠走
  }
  // ===== 窮神：全場只有一位，趕得走、死不了 =====
  // 不在場的時候，每輪開始從一個縣市交界走進來（descend）。在地圖上就是 s.hunt：每輪大家走完，擲一顆骰子走最短的路去追人（prowl），追到就跳到那個人身上（cling）。
  // 平常追總資產第一名，附近有貪心鬼就先撲過去（quarry）。鬧滿 WOES 次就離場，休息 REST 輪再來（due 是第幾輪可以進場）。
  // hunt：t 在哪一格、to 追誰、why 為什麼（rich 首富、idle 龜縮、buy 連買、bait 便當）、no 剛把他趕走的人、bait 身上掛便當的人；f 變成哪一種、n 這種還剩幾次、left 還會鬧幾次，跳到身上、換人跟都帶著走
  const scene = (s, how, o) => ev(s, 'hunt', { how, at: s.hunt && { ...s.hunt }, ...o });
  function quarry(s) {
    const h = s.hunt, ok = i => i != null && i !== h.no && !s.players[i].stay && !is(s.players[i], 'mazu'), far = i => M.far(h.t, s.players[i].pos);
    const all = rank(s).map(r => r.i).filter(ok), greedy = all.filter(i => s.players[i].vice && far(i) <= SNIFF).sort((a, b) => far(a) - far(b))[0];
    return ok(h.bait) ? { to: h.bait, why: 'bait' } : greedy != null ? { to: greedy, why: s.players[greedy].vice } : { to: all[0] ?? null, why: all.length ? 'rich' : null };
  }
  function track(s) { const h = s.hunt, x = h && quarry(s); if (h && (x.to !== h.to || x.why !== h.why)) { Object.assign(h, x); scene(s, 'lock'); } }
  // 貪心鬼：連續兩回合買地或加蓋，或連續兩回合加起來沒走幾格。住院坐牢的回合不算
  function note(s, p) {
    const n = p.stay ? 9 : s.moved;
    p.spree = s.built ? p.spree + 1 : 0; p.vice = p.lag + n <= LAZY ? 'idle' : p.spree >= GREEDY ? 'buy' : null; p.lag = n;
  }
  function descend(s) {
    const free = M.GATES.filter(g => empty(s, g.t)), gate = pickOf(s, free.length ? free : M.GATES);
    s.hunt = { t: gate.t, to: null, why: null, no: null, bait: null, f: null, n: CALM, left: WOES };
    Object.assign(s.hunt, quarry(s)); scene(s, 'in', { gate: M.GATES.indexOf(gate), first: s.due === COMES });   // first：這局第一次來，畫面演完整的登場
  }
  function prowl(s) {
    const h = s.hunt; if (!h || h.to == null) return;
    const way = M.route(h.t, s.players[h.to].pos), d = way.length ? [1 + rand(s, 6)] : [], path = way.slice(0, d[0]), k = path.findIndex(t => s.drops[t] && s.drops[t].k !== 'bowl' && !LURES[s.drops[t].k]);
    const block = k < 0 ? null : path[k];   // 路障、坑洞、地雷都擋得住他一次
    if (block != null) { path.length = k + 1; s.drops[block] = null; }
    h.t = path.at(-1) ?? h.t; scene(s, 'walk', { d, path, block });
    const got = live(s).filter(p => p.pos === h.t && p.i !== h.no && !p.stay && !is(p, 'mazu')).sort((a, b) => (b.i === h.to) - (a.i === h.to))[0];   // 一樣只看停下來的那一格，路過的人沒事
    if (got) cling(s, got.i, null, h);
  }
  const nap = s => { s.due = s.round + REST + 1; };
  const banish = s => { if (s.hunt) { s.hunt = null; nap(s); scene(s, 'gone'); } };
  // 跳到某人身上。g 是從別人身上過來的那一位，或地圖上的 hunt
  function cling(s, i, from = null, g = s.players[from].god) {
    const q = s.players[i], { f, n, left } = g;
    if (is(q, 'mazu')) return perk(s, i, { g: 'mazu' }, '窮神？不收！');
    if (spare(s, q, 'poor')) { if (s.hunt) { s.hunt.no = i; Object.assign(s.hunt, quarry(s)); scene(s, 'lock'); } return; }   // 在路上被擋，就改追別人
    s.players.forEach(p => { if (is(p, 'poor')) p.god = null; });
    s.hunt = null; q.god = { k: 'poor', big: false, f, n, left };
    ev(s, 'god', { i, g: 'poor', f, n, big: false, left, from, t: from == null ? q.pos : null });
    rage(s, i);
  }
  // 趕走：跳下來繼續在路上找人，抓到下一個之前不會再盯上你
  function oust(s, p, { f, n, left } = p.god) {
    if (is(p, 'poor')) p.god = null;
    if (left <= 0) return nap(s);   // 最後一次鬧到一半被擠走，這趟就到這裡
    s.hunt = { t: p.pos, to: null, why: null, no: p.i, bait: null, f, n: Math.max(1, n), left };
    Object.assign(s.hunt, quarry(s)); scene(s, 'hop', { i: p.i });
  }
  // 回合結束，窮神動手。w 是哪一招；先講，錢和房子的事接在後面一件一件發生
  function haunt(s, p) {
    const g = p.god, i = p.i, own = mine(s, i), dice = n => Array.from({ length: n }, () => 1 + rand(s, 6));
    const say = (w, o) => ev(s, 'woe', { i, f: g.f, w, n: --g.n, left: --g.left, ...o }), fine = (w, amt, o) => { amt = Math.min(p.cash, amt); say(w, { amt, ...o }); charge(s, i, amt, null, 'poor'); };   // 噴到剩零為止，不逼人賣房子
    const w = { baby: 'baby', loan: 'loan', truck: 'truck', court: own.length ? 'court' : p.ride ? 'tow' : 'fine',
      king: g.f === 'king' && pickOf(s, [p.cash >= 100 && 'dice', (p.cards.length || p.bomb == null) && 'wipe'].filter(Boolean)) }[g.f] || pickOf(s, [p.cash >= 100 && 'spree', own.length && 'dump', p.cards.length && 'toss', 'back'].filter(Boolean));
    switch (w) {
      case 'spree': fine(w, Math.max(200, ten(p.cash * .15)), { x: rand(s, JUNK.length) }); break;
      case 'dump': { const t = pickOf(s, own), amt = ten(worth(t, s.lots[t].lv) * .3); say(w, { t, amt }); s.lots[t] = { owner: null, lv: 0, wrap: null }; p.cash += amt; ev(s, 'dump', { i, t, amt }); } break;
      case 'toss': say(w); lose(s, p, 1, 'poor'); break;
      case 'back': say(w); fly(s, p, back(p.pos, 3), 'poor'); rest(s, p); break;
      case 'baby': fine(w, 100); break;
      case 'loan': { const d = dice(1), amt = d[0] * INTEREST; say(w, { d, amt }); charge(s, i, amt, null, 'loan'); } break;
      case 'court': { const t = pickOf(s, own); say(w, { t }); flat(s, t, 'court'); } break;
      case 'tow': say(w); drive(s, p, null); break;
      case 'fine': fine(w, 300); break;
      case 'dice': { const d = dice(KING); fine(w, sum(d) * 50, { d }); } break;
      case 'wipe': say(w); lose(s, p, HAND, 'poor'); p.bomb = FUSE; ev(s, 'bomb', { i, n: FUSE, from: null }); break;
      case 'truck': {
        const d = dice(3), n = sum(d), side = rand(s, 2); say(w, { d });
        // 兩條路都先試開：撞得到比較多棟的那條才走，一棟都沒撞到就繼續開到撞到為止。整張地圖都沒得撞，才照點數停
        const ram = way => { const path = []; let t = p.pos, hit = 0; while (path.length < n || !hit && path.length < T.length) { path.push(t = next(t, way)); if (s.lots[t].owner != null && !solid(s, t)) hit++; } return { path, hit }; };
        const [go] = [ram(side), ram(1 - side)].sort((a, b) => b.hit - a.hit || a.path.length - b.path.length);
        for (const [k, t] of (go.hit ? go.path : go.path.slice(0, n)).entries()) {   // 只管往前衝：不領薪水、不撿東西、不碰人
          p.pos = t; ev(s, 'step', { i, t, how: 'truck', ...(k === n && { wild: true }) });
          const o = s.lots[p.pos].owner;
          if (o == null) continue;
          if (solid(s, p.pos)) saved(s, [p.pos]); else { flat(s, p.pos, 'truck'); if (o !== i) rage(s, o); }
        }
      }
    }
    rage(s, i);
    const h = s.players.find(x => is(x, 'poor'));   // 倒退可能剛好停在別人那格，已經換人跟了
    if (h?.god.left <= 0) leave(s, h); else if (h?.god.n <= 0) morph(s, h);
  }
  function morph(s, p) {
    const g = p.god;
    if (g.f) g.f = null; else {   // forms 是這局依序變過哪些：五種一輪，沒變過的先出；換下一輪也不會馬上又是剛剛那種
      const all = Object.keys(POOR), was = s.forms.slice(s.forms.length - s.forms.length % all.length), left = all.filter(k => !was.includes(k) && k !== s.forms.at(-1));
      s.forms.push(g.f = left.includes('loan') && p.cash < BROKE ? 'loan' : pickOf(s, left.flatMap(k => Array(POOR[k].odds).fill(k))));
    }
    g.n = g.f ? POOR[g.f].turns : g.left;   // 變回來以後，到走為止都不再變
    ev(s, 'morph', { i: p.i, f: g.f, n: g.n });
  }
  function lose(s, p, n, by) {
    const cards = [];
    while (n-- > 0 && p.cards.length) cards.push(...p.cards.splice(rand(s, p.cards.length), 1));
    if (cards.length) ev(s, 'lose', { i: p.i, cards, by });
    return cards.length;
  }
  // 送醫院、關起來：車子沒了，停在那裡幾回合
  const HOSPITALS = T.flatMap((x, t) => ['hospital', 'clinic'].includes(x.id) ? [t] : []), JAILS = T.flatMap((x, t) => x.id === 'jail' ? [t] : []);
  // 只從強制送醫、入獄結算。商店、傳送門和正常經過都不會增加次數。
  const HONORS = {
    hospital: [
      ['急診VIP', '住院少一回合，至少停一回合。原本只停一回合，出院領 $100。'],
      ['跑馬燈的燈', '大小衰神都跟不上你，8+9 撞來也能閃。'],
      ['地獄歸來者', '死神不上身。每三輪能擋一次爆炸或車禍，對手的整人卡有一半機會失效。'],
    ],
    clinic: [
      ['復健科常客', '出院後三回合，擲骰多走一步，路障也攔不住你。'],
      ['醫學鋼鐵人', '對手騎機車、開車或開工程車撞上你，會彈回前一格。'],
      ['重裝改造人', '住院少一回合，至少停一回合。出院可選彰基或員基門口，義肢可以塗鴉。'],
    ],
    jail: [
      [['阿弟仔', '阿妹仔'], '野狗只敢吠，不敢咬。'],
      [['大仔', '姐仔'], '8+9 看到你退三步，不敢搶車或找碴。'],
      [['阿尼基', '阿涅基'], '開車遇到警察直接放行。花臂可以塗鴉。'],
    ],
  };
  const TIERS = [2, 4, 6];
  const level = (p, place) => TIERS.filter(n => (p.medals?.[place] ?? 0) >= n).length;
  const honor = (p, place, n = level(p, place)) => {
    if (!n) return null;
    const [label, d] = HONORS[place][n - 1];
    return { n: Array.isArray(label) ? label[+!['ami', 'geng', 'kai'].includes(p.c)] : label, d };
  };
  const PRINT_MS = 12000;
  const badge = (s, p, how, more = {}) => ev(s, 'badge', { i: p.i, how, medals: { ...p.medals }, ...more });
  const immune = (p, k) => k === 'jinx' && level(p, 'hospital') >= 2 || k === 'death' && level(p, 'hospital') >= 3;
  const pass = (p, k) => level(p, 'jail') >= ({ dog: 1, punk: 2, cop: 3 }[k] ?? Infinity);
  const armored = p => level(p, 'clinic') >= 2;
  const rescue = (s, p) => level(p, 'hospital') === 3 && (p.medals.ready ?? 0) <= s.round;
  const running = (s, p) => p.medals?.run > 0 || s.turn === p.i && s.assist;
  function detain(s, p, k, incident = false, forced = true, targetId = null, stayRent = null) {
    if (p.stay) return;
    if (incident && rescue(s, p)) {
      p.medals.ready = s.round + 3;
      return badge(s, p, 'save');
    }
    if (spare(s, p, k)) return;
    const spots = k === 'jail' ? JAILS : HOSPITALS;
    const hit = targetId ? T.findIndex(x => x.id === targetId) : -1;
    const t = hit >= 0 ? hit : spots.find(x => side(x) === side(p.pos)) ?? spots[0];
    const place = T[t].id;
    let up = false;
    if (forced) {
      const prev = level(p, place);
      p.medals ||= {};
      p.medals[place] = (p.medals[place] || 0) + 1;
      up = level(p, place) > prev;
      if (up) p.medals.last = place;
    }
    const less = !!level(p, 'hospital') || level(p, 'clinic') === 3;
    const left = k === 'jail' ? JAIL : Math.max(1, SICK - Number(less));
    const stay = { k, left, ...(stayRent != null && { rent: stayRent }) };
    Object.assign(p, { stay, ride: null, lame: false, slow: 0, seal: null, bomb: null });
    ev(s, 'detain', { i: p.i, where: k, from: p.pos, t, left: p.stay.left, ...(targetId && { escort: targetId }), ...(stayRent != null && { rent: stayRent }) });
    p.pos = t;
    if (forced) {
      if (immune(p, p.god?.k)) leave(s, p);
      badge(s, p, 'visit', { place, up });
    }
    const q = p.heart && s.players[p.heart.i];   // 紅線另一頭跟著一起去，他自己的免罪卡、媽祖、功德照樣擋得住
    if (q && !q.stay && !blown.includes(q.i)) { ev(s, 'heartHit', { i: p.i, j: q.i, where: k }); if (k === 'jail') arrest(s, q, k, false); else sicken(s, q, incident, false); }   // 被拖進去的不算光榮事蹟的次數
  }
  function dress(s, p, k, by = null) { k %= LOOKS[p.c].length; p.dress = { k, left: STAY }; p.hair = null; ev(s, 'dress', { i: p.i, look: k, by }); rage(s, p.i); }
  // 算命：當場應驗，平就是沒事
  function tell(s, p, k, by, die = null) {
    const [, amt, say] = OMENS[k];
    ev(s, 'tell', { i: p.i, omen: k, by, die, say: say[rand(s, say.length)] || '' });
    if (amt > 0) gain(s, p.i, amt, 'omen'); else if (amt) charge(s, p.i, -amt, null, 'omen');
    if (k > 2 && by !== p.i) rage(s, p.i);
  }
  const cast = (s, p, by) => { const n = rand(s, 6); tell(s, p, DIE[n], by, n + 1); };
  function drive(s, p, k) { p.ride = k; p.lame = false; ev(s, 'ride', { i: p.i, to: k }); if (k === 'scooter') stalk(s, p); }
  const mends = (p, t) => p.lame && (p.ride === 'pink' ? HOSPITALS.includes(t) : T[t].id === 'garage');   // 這格修不修得好：輪胎回到載具店就換（路過也算），轎班要停在醫院才排得到隊
  function mend(s, p) { if (mends(p, p.pos)) { p.lame = false; ev(s, 'lame', { i: p.i, on: false }); } }
  function leave(s, p) { if (is(p, 'poor')) nap(s); ev(s, 'bye', { i: p.i, g: p.god.k }); p.god = null; }
  // 一格最多一樣東西：神明、球、路人、紅包、地上的陷阱都不重疊。bare 是沒放東西（公司門口不放），vacant 是連人都沒有
  const bare = (s, t) => t !== START && !s.fakes.some(f => f.t === t) && s.hunt?.t !== t && !s.drops[t] && !s.gifts.includes(t) && ![s.gods, s.roam, s.folk].some(list => list.some(x => x.t === t));
  const vacant = s => T.map((_, t) => t).filter(t => bare(s, t) && empty(s, t));
  const pickOf = (s, list) => list.length ? list[rand(s, list.length)] : null;   // 路上滿了就沒有
  // 地圖上隨時補滿神明、路人。工程車只停在有地的格子，警察有車可以攔的時候才出來
  function fillGods(s) {
    let more = false;
    for (const pool of [GOOD, BAD]) {
      const free = pool.filter(k => !s.gods.some(g => g.k === k) && !s.players.some(p => is(p, k)));
      while (free.length && s.gods.filter(g => pool.includes(g.k)).length < HOLY) {
        const k = free.splice(rand(s, free.length), 1)[0], t = pickOf(s, vacant(s));
        if (t == null) break;
        s.gods.push({ k, big: !GODS[k].one && rand(s, 3) === 0, t });
        more = true;
      }
    }
    if (more) ev(s, 'gods', { at: s.gods.map(g => ({ ...g })) });
    more = false;
    for (const free = Object.keys(FOLKS).filter(k => !s.folk.some(x => x.k === k) && !(s.wolf && BADS.includes(k)) && (k !== 'cop' || s.players.some(p => RIDES[p.ride]?.plate))); free.length && s.folk.length < FOLK; more = true) {
      const k = free.splice(rand(s, free.length), 1)[0], t = pickOf(s, vacant(s).filter(t => k !== 'crew' || kind(t) === 'lot'));
      if (t == null) break;
      s.folk.push({ k, t });
    }
    if (more) ev(s, 'folk', { at: s.folk.map(x => ({ ...x })) });
  }
  // 8+9 專找騎機車的：輪到誰騎機車、誰剛騎上機車，他就跑到那個人前面 6 步左右的空格等，擲一顆兩顆都走得到。本來就站在前面不遠就不動
  function stalk(s, p) {
    if (s.wolf) return;   // 群魔亂舞的壞路人不站在路上，走路才突然跳出來，看 ambush
    const off = t => Math.abs(ahead(p.pos, t) - 6), now = s.folk.find(x => x.k === 'punk');
    if (now && off(now.t) < 3) return;
    s.folk = s.folk.filter(x => x !== now); if (s.folk.length >= FOLK) s.folk.shift();
    const t = vacant(s).sort((x, y) => off(x) - off(y) || x - y)[0]; if (t != null) s.folk.push({ k: 'punk', t });
    ev(s, 'folk', { at: s.folk.map(x => ({ ...x })) });
  }
  // 搭檔球：九位排好順序放在 bag，路上隨時補到 BALLS 顆，被抽走幾顆下一輪就補幾顆，直到九位都出來過。
  // 顏色出場才決定（pod），跟裡面是誰沒關係；四種顏色都上場以後才會重複
  const rolls = s => ev(s, 'roam', { at: s.roam.map(r => ({ ...r })), pod: { ...s.pod } });
  function putPod(s, c, t) {
    const all = Array.from({ length: PODS }, (_, k) => k), free = all.filter(k => !s.roam.some(r => s.pod[r.c] === k));
    s.pod[c] = pickOf(s, free.length ? free : all); s.roam.push({ c, t });
  }
  function fillPods(s) {
    const n = s.roam.length;
    while (s.bag.length && s.roam.length < BALLS) { const t = pickOf(s, vacant(s)); if (t == null) break; putPod(s, s.bag.pop(), t); }
    if (s.roam.length > n) rolls(s);
  }
  // 身邊只站得下一位搭檔：新的來了，原本那位（old）回到袋子裡排隊
  function pair(s, p, c) { const [old] = p.allies; p.allies = [c]; if (old) s.bag.unshift(old); return old ? { c, old } : { c }; }
  function steal(s, p, q) { const [c] = q.allies; q.allies = []; ev(s, 'steal', { i: p.i, j: q.i, ...pair(s, p, c) }); }
  function slow(s, q, n) { if (q.stay) return; q.slow = Math.max(q.slow, n); ev(s, 'slow', { i: q.i, n: q.slow }); }
  function draw(s, i) {
    const p = s.players[i], keys = Object.keys(CARDS).filter(k => !CARDS[k].marketOnly).filter(k => usable(s, k)).flatMap(k => Array(CARDS[k].wild || 2 - !!CARDS[k].rare).fill(k));   // 狠貨抽到的機會少一半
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
  const theirs = (s, i, t) => s.lots[t].owner != null && foe(s, i, s.lots[t].owner);
  const flat = (s, t, by) => { s.lots[t].lv = 1; lower(s, t, by); };   // 整棟夷平
  const solid = (s, t) => s.lots[t].owner != null && has(s.players[s.lots[t].owner], 'xin');   // 小昕罩著的拆不掉
  const saved = (s, ts) => { for (const i of new Set(ts.filter(x => solid(s, x)).map(x => s.lots[x].owner))) perk(s, i, { c: 'xin' }, '拆不掉！'); };   // 擋下來就跳出來講一聲，一位屋主一次
  // t 往前往後各 r 格
  const around = (t, r) => T.flatMap((_, x) => M.far(t, x) <= r ? [x] : []);
  // 飛彈、核彈：範圍裡的房子拆、人送醫院，出手的人自己也不例外
  function blast(s, by, t, c) {
    const ts = around(t, c === 'nuke' ? NUKE : 1), hero = live(s).find(q => q.i !== by && !q.stay && ts.includes(q.pos) && q.merit >= GRACE && !is(q, 'mazu') && !rescue(s, q));
    if (hero) return spare(s, hero, 'blast', { c, t });   // 範圍裡有積德的人，整顆啞火，旁邊的房子和人也沾光
    ev(s, 'blast', { i: by, t, ts, c });
    s.folk = s.folk.filter(x => !ts.includes(x.t)); ts.forEach(x => { s.drops[x] = null; });
    for (const x of ts) if (s.lots[x].owner != null && !solid(s, x)) { if (c === 'nuke') flat(s, x, c); else lower(s, x, c); }
    saved(s, ts);
    explode(s, live(s).filter(q => ts.includes(q.pos)), by);
  }
  const sicken = (s, q, incident = false, forced = true, targetId = null, stayRent = null) => q.stay || (is(q, 'mazu') ? perk(s, q.i, { g: 'mazu' }, '毫髮無傷！') : detain(s, q, 'hospital', incident, forced, targetId, stayRent));
  // 結盟：互相不收過路費；一個人同時只有一位盟友
  function part(s, i) { const p = s.players[i]; if (p.pal) { s.players[p.pal.i].pal = null; p.pal = null; } }
  function bond(s, i, j, until) { part(s, i); part(s, j); s.players[i].pal = { i: j, until }; s.players[j].pal = { i, until }; }
  const pals = (s, i, j) => s.players[i].pal?.i === j && s.players[i].pal.until >= s.round;
  const spend = (p, c, s, k = c, o) => p.cards.includes(c) && (p.cards.splice(p.cards.indexOf(c), 1), ev(s, k, { i: p.i, ...o }), true);   // 時候到了自動用掉的卡
  // 時光機：每輪開始拍一張照。手上的卡不還原，不然時光機會一直回到手上
  const SHOT_OF = ['pot', 'alms', 'lots', 'drops', 'gods', 'hunt', 'due', 'folk', 'roam', 'bag', 'pod', 'gifts', 'fakes', 'stamp', 'players'];
  const photo = s => structuredClone(Object.fromEntries(SHOT_OF.map(k => [k, s[k]])));
  function restore(s, was) { const hands = s.players.map(p => p.cards); Object.assign(s, structuredClone(was)); s.players.forEach((p, i) => { p.cards = hands[i]; }); }
  // 還能加蓋的房子裡等級最高的一棟
  const growable = (s, i) => mine(s, i).filter(t => s.lots[t].lv < 3).sort((a, b) => s.lots[b].lv - s.lots[a].lv || a - b)[0];
  const buildRefund = (p, price) => Math.min(price, combo(p)?.refund ?? 0);
  function raise(s, t, price = 0, by, i = s.lots[t].owner) {   // i：誰出錢。隊友可以幫忙蓋，房子還是屋主的
    const l = s.lots[t];
    s.players[i].cash -= price;
    ev(s, 'build', { i, t, lv: ++l.lv, cost: price, by });
    const refund = buildRefund(s.players[i], price);
    if (refund) gain(s, i, refund, 'extra');
  }
  // 換主人；隔壁也是他的就連線，宣布一聲
  function own(s, t, i, lv) {
    s.lots[t] = { ...s.lots[t], owner: i, lv, wrap: null };   // 連鎖店招牌、封條跟著房子走
    const to = linked(s, t); if (to.length) ev(s, 'link', { i, t, to });
  }

  // ===== 地圖上碰到的東西 =====
  // 經過或停在別人那格：炸彈丟給他、撞他、收紅包、拍他的造型。住院坐牢的人在屋子裡，碰不到
  function meet(s, p, q) {
    if (p.bomb != null && is(q, 'mazu')) perk(s, q.i, { g: 'mazu' }, '炸彈？不收！');
    else if (p.bomb != null && q.bomb == null) { q.bomb = p.bomb; p.bomb = null; ev(s, 'bomb', { i: q.i, n: q.bomb, from: p.i }); }
    if (q.dress) charge(s, q.i, PHOTO, p.i, 'photo');
    if (p.dress) charge(s, p.i, PHOTO, q.i, 'photo');
    if (s.parade) charge(s, q.i, INCENSE, p.i, 'incense');
    if (has(p, 'niu')) { perk(s, p.i, { c: 'niu' }, '看拳！'); charge(s, q.i, combo(p)?.bump ?? BUMP, p.i, 'bump'); }
  }
  // 停在同一格才搶得到：搭檔跟你走；自己沒有好神明，就把他的好神明搶過來；自己的歪神丟給他。窮神兩邊都算，你停到他那格就換你被跟。媽祖誰都搶不走，歪神也不敢靠近她
  function rob(s, p, q) {
    if (q.allies.length) steal(s, p, q);
    const bad = cursed(p) && !is(p, 'poor') && p.god, his = q.god;
    if (is(p, 'poor')) cling(s, q.i, p.i); else if (is(q, 'poor')) cling(s, p.i, q.i);
    if (is(q, 'mazu')) { if (!p.god || bad) perk(s, q.i, { g: 'mazu' }, bad ? '歪神快跑！' : '搶不走！'); return; }
    if (his && !GODS[his.k].bad && (!p.god || bad)) bless(s, p.i, his.k, { from: q.i, old: his });
    if (bad) bless(s, q.i, bad.k, { from: p.i, old: bad });
  }
  // 北圈、南圈各有一個大紅包
  const empty = (s, t, me) => !s.players.some(p => p !== me && !p.out && p.pos === t);
  function putGift(s, w, t) { s.gifts[w] = t; ev(s, 'gift', { w, t }); }
  function newGift(s, w, from) {
    const half = T.map((_, t) => t).filter(t => t !== START && side(t) === w), free = vacant(s).filter(t => half.includes(t)), far = free.filter(t => ahead(from, t) >= CLEAR);
    putGift(s, w, pickOf(s, [far, free, [from]].find(x => x.length)));   // 遠一點的空格，沒有就近的空格，這圈全滿就留在原位，不能把兩包都擺去另一圈
  }
  const nearGift = (s, p) => [...s.gifts].sort((a, b) => ahead(p.pos, a) - ahead(p.pos, b))[0];
  function takeGift(s, p) {
    const t = p.pos;
    ev(s, 'open', { i: p.i, t });
    gain(s, p.i, GIFT, 'gift');
    if (has(p, 'kai')) { perk(s, p.i, { c: 'kai' }, combo(p)?.gift ? '紅包加碼！' : '再來半包！'); gain(s, p.i, combo(p)?.gift ?? GIFT / 2, 'gift'); }
    newGift(s, s.gifts.indexOf(t), t);
  }
  // p 剛到這一格，誰跟誰碰上。輪到誰，誰才會丟炸彈、搶人；被別人搬過來的人只有被搶的份
  const pairs = (s, p) => { const me = cur(s); return me.evil || me.stay || p.stay ? [] : p !== me ? p.pos === me.pos && foe(s, me.i, p.i) ? [p] : [] : foes(s, p.i).filter(q => q.pos === p.pos && !q.stay); };
  const ROGUES = ['dog', 'punk', 'beggar', 'thief'];   // 壞路人：搭檔牛牛見一個打一個。警察是在執勤，不算
  // 路過就算數的只有這些：跟人擦身而過、牛牛打飛壞路人、拿大紅包
  function arrive(s, p) {
    for (const q of pairs(s, p)) meet(s, cur(s), q);
    const x = has(p, 'niu') && s.folk.find(o => o.t === p.pos && ROGUES.includes(o.k) && !pass(p, o.k));
    if (x) { s.folk = s.folk.filter(o => o !== x); ev(s, 'npc', { i: p.i, what: x.k, t: p.pos, how: 'punch' }); }
    if (s.gifts.includes(p.pos)) takeGift(s, p);
    const f = s.fakes.find(x => x.t === p.pos);   // 假紅包跟真的長得一樣，經過就拿
    if (f) {
      s.fakes = s.fakes.filter(x => x !== f); ev(s, 'fake', { i: p.i, t: f.t }); if (p.cash) charge(s, p.i, Math.min(p.cash, FAKE), f.by === p.i ? null : f.by, 'crime');
      rage(s, p.i);
    }
  }
  // 停下來才算，路過不算：搶同一格的人，再碰上那一格的東西
  function rest(s, p) {
    const l = s.lots[p.pos];
    if (l.haunt != null) { const free = l.owner !== p.i; l.haunt = null; if (free) s.hush = p.i + ':' + p.pos; ev(s, 'boo', { i: p.i, t: p.pos, free }); }   // 屋主自己停上來，是把鬼請走
    if (p === cur(s)) avenge(s, p);
    for (const q of pairs(s, p).sort((a, b) => is(a, 'poor') - is(b, 'poor'))) rob(s, cur(s), q);   // 帶窮神的排最後，才不會剛接手又轉給同一格的別人
    touch(s, p);
  }
  // 那一格的東西：打開搭檔球、神明上身、碰上路人
  function touch(s, p) {
    if (p.stay) return;
    const [ball, g, x] = [s.roam, s.gods, s.folk].map(list => list.find(o => o.t === p.pos));
    if (ball) { s.roam = s.roam.filter(o => o !== ball); ev(s, 'ally', { i: p.i, ...pair(s, p, ball.c) }); }
    if (g) bless(s, p.i, g.k, { t: p.pos });
    if (x) bump(s, p, x.k);
    if (s.hunt?.t === p.pos && s.hunt.no !== p.i && !p.stay) cling(s, p.i, null, s.hunt);
    mend(s, p);
  }
  // 地雷、定時炸彈：同一格的人一起炸，埋的人自己也不例外。地雷是陷阱，傷不到粉紅超跑，就算是同一格的別人踩爆的
  let blown = [];   // 這次爆炸直接炸到的人：各算各的，紅線不再拖第二次，護身的東西才不會白花
  function explode(s, targets, by, mine = false) {
    const hit = targets.filter(q => !q.stay && !(mine && guarded(q) && (perk(s, q.i, { r: q.ride }, '炸不動！'), true)));
    blown = hit.map(q => q.i);
    try { for (const q of hit) sicken(s, q, true, q.i !== by); } finally { blown = []; }
  }
  const burst = (s, t, mineBy = null) => explode(s, live(s).filter(x => x.pos === t), mineBy, mineBy != null);
  // 踩到放在地上的東西，自己放的也算；回傳 true 代表走不下去了
  function takeDrop(s, t) {
    const d = s.drops[t];
    s.drops[t] = d?.count > 1 ? { ...d, count: d.count - 1 } : null;
  }
  function passTile(s, p) {
    if (p.pos === START && s.paidAtStart !== p.i) { s.paidAtStart = p.i; startBonus(s, p); }
    if (T[p.pos].id === 'canal') wash(s, p);
    if (T[p.pos].id === 'garage') mend(s, p);
    arrive(s, p);
  }
  function startBonus(s, p) {
    gain(s, p.i, SALARY, 'salary'); draw(s, p.i);
    const t = growable(s, p.i);
    if (t != null) raise(s, t);
    if (p.alias != null) { charge(s, p.i, RENAME, null, 'alias'); p.alias = null; ev(s, 'alias', { i: p.i, n: null }); }
  }
  // 只沿現在這條直路滑到轉角或岔路。滑行途中不連踩，仍能過起點、撿紅包。
  function slide(s, p) {
    const path = [], i = s.events.length;
    ev(s, 'slide', { i: p.i, from: p.pos, path, ride: s.crush && p === cur(s) ? 'dozer' : p.ride });
    do {
      const a = M.at[p.pos], t = next(p.pos, 0);
      path.push(t); s.events[i].t = t;
      p.pos = t; passTile(s, p);
      if (stuck(s, p) || p.stay || p.pos !== t || t === FORK) break;
      const b = M.at[t], c = M.at[next(t, 0)];
      if (b.some((x, n) => x - a[n] !== c[n] - x)) break;
    } while (path.length < T.length);
  }
  // 坐騎店的誘餌拐不拐得走 p；t 是誘餌在哪一格
  const lured = (s, p, t) => { const d = s.drops[t]; return !!LURES[d?.k] && LURES[d.k].ride === p.ride && !p.stay; };
  // 前面聞得到的肉，最近的那一塊。倒著走、騎烏龜的時候衝不起來
  const smell = (s, p) => p.ride !== 'boar' || p.slow || s.back || is(p, 'mazu') ? null : reach(p.pos, LURES.meat.reach).filter(t => lured(s, p, t)).sort((a, b) => ahead(p.pos, a) - ahead(p.pos, b))[0] ?? null;
  // 走到誘餌旁邊了。回傳 true 代表停在這裡：野豬吃肉、飛碟吸農夫；貢丸私奔，人自己用走的走完
  function tempt(s, p) {
    const t = p.ride === 'ball' ? around(p.pos, LURES.fish.reach).filter(x => lured(s, p, x)).sort((a, b) => M.far(p.pos, a) - M.far(p.pos, b))[0] : lured(s, p, p.pos) ? p.pos : null;
    if (t == null) return false;
    const { k: what, by: j } = s.drops[t]; takeDrop(s, t);
    if (is(p, 'mazu')) { ev(s, 'bounce', { i: p.i, j, c: what, back: false, t }); return false; }
    ev(s, 'lure', { i: p.i, j, t, what });
    if (what === 'fish') p.ride = null;
    if (j !== p.i) rage(s, p.i);
    if (what === 'farmer') arrest(s, p, 'jail');
    return what !== 'fish';
  }
  function trip(s, p) {
    if (tempt(s, p)) return true;
    const t = p.pos, d = s.drops[t], q = d && s.players[d.by];
    if (!d || LURES[d.k] || p.stay) return false;
    if (d.k === 'wisp') {   // 鬼火：會飛的坐騎飛過去，媽祖一瞪就熄，其他人嚇退 BACKOFF 格，退到哪算哪
      if (RIDES[p.ride]?.hop) { perk(s, p.i, { r: p.ride }, '飛過去！'); return false; }
      takeDrop(s, t); ev(s, 'trap', { i: p.i, by: d.by, t, what: d.k, ...(is(p, 'mazu') && { safe: true }) });
      if (is(p, 'mazu')) return false;
      const to = back(t, BACKOFF); ev(s, 'fly', { i: p.i, from: t, t: to, how: 'wisp' }); p.pos = to;
      return true;
    }
    const own = q === p, to = own ? null : d.by;   // 自己放的一樣會踩到，該賠的錢進獎金池
    if (d.k === 'bowl') {
      takeDrop(s, t);
      ev(s, 'trap', { i: p.i, by: d.by, t, what: d.k });
      charge(s, p.i, d.n || BOWL, to, d.k);
      if (!stuck(s, p)) slide(s, p);
      return true;
    }
    const bounty = RIDES[p.ride]?.plow;
    if (bounty && (d.k === 'cone' || d.k === 'pit')) {
      takeDrop(s, t);
      ev(s, 'trap', { i: p.i, by: d.by, t, what: d.k, plow: true });
      if (!own) gain(s, p.i, bounty, 'plow');   // 自己放的自己撞，不算清障
      return false;
    }
    if (d.k === 'cone' && running(s, p)) { badge(s, p, 'cone'); return false; }
    if (RIDES[p.ride]?.hop) { perk(s, p.i, { r: p.ride }, { ball: '彈過去！', ufo: '飛過去！', pink: '抬過去！' }[p.ride]); return false; }
    takeDrop(s, t);
    if (is(p, 'mazu')) {   // 陷阱也接，整個端起來砸回主人頭上
      ev(s, 'bounce', { i: p.i, j: d.by, c: d.k, back: !own && d.k !== 'cone', t });
      if (own) return false;
      if (d.k === 'mine') { if (!q.stay) explode(s, [q], null, true); } else if (d.k !== 'cone') charge(s, d.by, d.k === 'pit' ? PIT : d.n || BOWL, p.i, d.k);
      if (d.k !== 'cone') rage(s, d.by);
      return false;
    }
    ev(s, 'trap', { i: p.i, by: d.by, t, what: d.k });
    if (d.k === 'pit') charge(s, p.i, PIT, to, d.k);
    if (!own) rage(s, p.i);
    if (d.k === 'mine') burst(s, t, d.by);
    return true;
  }
  // 碰上找麻煩的路人。工程車只影響過路費（看 toll），做生意的三位看 greet
  const meek = (p, k) => k === 'crew' || MEET.includes(k) || k === 'cop' && !RIDES[p.ride]?.plate && !is(p, 'prince');   // 碰到也不會對他動手的路人
  function bump(s, p, k) {
    if (meek(p, k)) return;
    const say = how => ev(s, 'npc', { i: p.i, what: k, t: p.pos, how }), kick = is(p, 'prince');
    if (pass(p, k)) return badge(s, p, k, { t: p.pos });
    if (kick || k !== 'cop' && !guarded(p)) s.folk = s.folk.filter(x => x.k !== k);
    if (kick) return say('kick');
    if (guarded(p) && k !== 'cop') return perk(s, p.i, { r: p.ride }, FOLKS[k].n + '閃開！');
    switch (k) {
      case 'cop': say('ticket'); drive(s, p, null); charge(s, p.i, FINE, null, 'fine'); break;
      case 'dog': if (RIDES[p.ride]?.ram || s.crush) { say('hit'); break; } if (spare(s, p, 'dog')) break; say('bite'); rage(s, p.i); detain(s, p, 'hospital'); break;
      case 'punk': if (p.ride === 'scooter') { say('jack'); drive(s, p, null); race(s, p); } else { say('brawl'); rage(s, p.i); } break;
      case 'beggar': say('beg'); charge(s, p.i, 200, null, 'beg'); break;
      case 'thief': say('steal'); if (!lose(s, p, 1, 'thief')) charge(s, p.i, 300, null, 'thief');
    }
  }
  // 8+9 搶了機車，走最短的路去撞最近的人；那個人就在同一格，就繞一格回來撞。只管撞，沿路的東西不碰
  function race(s, p) {
    const q = foes(s, p.i).filter(x => !x.stay).sort((a, b) => M.far(p.pos, a.pos) - M.far(p.pos, b.pos) || ahead(p.pos, a.pos) - ahead(p.pos, b.pos) || a.i - b.i)[0], out = next(p.pos, 0);
    const dodge = q && (level(q, 'hospital') >= 2 || pass(q, 'punk')), shield = q && armored(q);
    const hard = !!q && (dodge || shield || guarded(q) || is(q, 'prince') || is(q, 'mazu') || is(q, 'luck') && safe(q) || q.merit >= GRACE);   // 撞不動的人；畫面也看這個
    ev(s, 'race', { i: p.i, to: q ? q.i : null, hard, dodge: !!dodge, path: q && q.pos !== p.pos ? M.route(p.pos, q.pos) : q ? [out, ...M.route(out, p.pos)] : [out] });
    if (!q) return;   // 大家都躺著或關著，就讓他騎走
    if (dodge || shield) return badge(s, q, shield ? 'armor' : 'dodge');
    if (guarded(q)) return perk(s, q.i, { r: q.ride }, '撞不動！');
    if (is(q, 'prince')) return perk(s, q.i, { g: 'prince' }, '踢飛！');
    if (cover(s, q)) return;
    if (!hard) rage(s, q.i);
    sicken(s, q, true);
  }
  // 做生意的三位：自己走到或搭車到、而且醒著，停在那格才會碰上。先選，選完再算腳下那一格；回傳 true 代表在等他選
  const MEET = ['stylist', 'seer', 'dealer', 'scam'], INVEST = 300;
  function greet(s) {
    const p = cur(s), x = s.folk.find(n => n.t === p.pos && MEET.includes(n.k));
    if (!x || s.asleep || x.k === 'scam' && (p.fund || p.cash < INVEST)) return false;
    s.folk = s.folk.filter(n => n !== x);
    ev(s, 'npc', { i: p.i, what: x.k, t: p.pos, how: 'meet' });
    if (x.k === 'dealer') enter(s, 'shop'); else s.ask = { i: p.i, k: x.k };
    return true;
  }
  // 不走路直接到。被別人送去的，照付那裡的過路費，不能猜拳
  function fly(s, p, t, how) {
    s.paidAtStart = null;
    if (p === cur(s)) s.moved = 9;   // 用飛的不算龜縮
    ev(s, 'fly', { i: p.i, from: p.pos, t, how });
    p.pos = t;
    arrive(s, p); trip(s, p);
    if (p === cur(s) || stuck(s, p)) return;   // 自己飛的，後面由 land 收尾；牌被丟回來的看 hurt
    rest(s, p);
    if (p.stay) return;
    const due = toll(s, p, p.pos);
    if (due && !dodge(s, p, p.pos)) charge(s, p.i, due.fee, due.to, 'toll');
  }
  function go(s, left, way) {
    s.paidAtStart = null;
    const p = cur(s);
    if (has(p, 'xian') && !combo(p) && !s.spill && bare(s, p.pos) && empty(s, p.pos, p)) { perk(s, p.i, { c: 'xian' }, '豆花伺候！'); s.drops[p.pos] = { k: 'bowl', by: p.i }; ev(s, 'drop', { i: p.i, t: p.pos, what: 'bowl' }); }
    walk(s, left, way);
  }
  // 走到路口還有步數就先停下來問往哪邊
  function walk(s, left, way = null) {
    if (!stride(s, left, way)) return;
    if (s.blocked) { s.blocked = false; return finish(s); }
    ambush(s);
    land(s);
  }
  const temple = (s, p) => T[p.pos].id === 'merit' && !s.asleep && !s.prayed && p.merit < MERITS && p.cash >= ALMSBOX[0];   // 廟門口要不要停下來問：滿了、沒錢、夢遊、這回合問過的人直接走過
  function stride(s, left, way, dry) {   // 只管走，不管停下來之後的事；要先問路、問香油錢就回 false。dry：試走，不停下來問
    const p = cur(s);
    for (; left > 0; left--) {
      const from = p.pos;
      if (from === FORK && way == null && s.asleep) way = rand(s, 2);
      if (from === FORK && way == null && !s.back) { s.ask = { i: p.i, k: 'way', left, to: [0, 1].map(w => end(from, left, w)) }; return false; }
      // 已經踏進又走出的地才算路過。遙控指定落點、倒退和夢遊不送補買。
      if (s.mode === 'quick' && s.round <= 3 && !s.offered.includes(p.i) && !s.asleep && !s.back && s.dice.length &&
          s.moved && s.firstPlot == null && kind(from) === 'lot' && s.lots[from].owner == null && !mine(s, p.i).length) s.firstPlot = from;
      const target = s.back ? prev(from) : next(from, way);
      const wall = (s.crush || RIDES[p.ride]?.plate) && foes(s, p.i).find(q => !q.stay && q.pos === target && armored(q));
      if (wall) {
        badge(s, wall, 'armor', { j: p.i, from, t: target });
        s.blocked = !s.moved;
        s.moved++;
        break;
      }
      p.pos = target;
      ev(s, 'step', { i: p.i, t: p.pos }); s.moved++;
      const l = s.lots[p.pos];
      if (is(p, 'tiger') && theirs(s, p.i, p.pos)) s.bite[l.owner] = (s.bite[l.owner] || 0) + BITE;
      if (is(p, 'angel') && l.owner != null && l.lv < 3) raise(s, p.pos, 0, 'angel');
      if (is(p, 'devil') && l.owner != null) { if (solid(s, p.pos)) saved(s, [p.pos]); else lower(s, p.pos, 'devil'); }
      if (s.crush && theirs(s, p.i, p.pos)) { const o = l.owner; if (solid(s, p.pos)) saved(s, [p.pos]); else { lower(s, p.pos, 'dozer'); rage(s, o); } }
      if ((s.spill || s.bowls < (combo(p)?.bowls ?? 0)) && bare(s, from) && empty(s, from)) {
        if (!s.spill) {
          if (!s.bowls) perk(s, p.i, { c: 'xian' }, '豆花接不住啦！');
          s.bowls++;
        }
        const serving = s.spill ? { n: SPILL, ...(s.spill > 1 && { count: s.spill }) } : {};
        s.drops[from] = { k: 'bowl', by: p.i, ...serving };
        ev(s, 'drop', { i: p.i, t: from, what: 'bowl', ...serving });
      }
      passTile(s, p);
      if (trip(s, p)) break;
      if (left > 1 && !dry && temple(s, p)) { s.ask = { i: p.i, k: 'merit', t: p.pos, left: left - 1, ...(way != null && { way }) }; return false; }
    }
    return true;
  }

  // ===== 停下來 =====
  // 這一格算誰的地盤：包膜的人，沒包膜就是屋主
  const holder = l => l.wrap ? l.wrap.by : l.owner;
  // 過路費進誰的口袋：靖雯放大招的那一輪全歸她（她在坐牢、住院或作夢就收不到，照舊給原本的人）
  const payee = (s, l) => { const j = s.players[s.stamp]; return j && !j.stay && !j.dream ? j.i : holder(l); };
  // 誰能收、收多少；沒人收得到就回 null
  function toll(s, p, t) {
    const l = s.lots[t];
    if (l.haunt != null || s.hush === p.i + ':' + t) return null;   // 鬧鬼的房子沒人敢住
    if (l.owner == null || !foe(s, p.i, holder(l)) || l.wrap?.seal && l.owner === p.i) return null;
    const to = payee(s, l);
    if (!foe(s, p.i, to) || s.players[to].stay?.k === 'jail' || s.players[to].dream || l.shut >= s.round || pals(s, p.i, to) || s.folk.some(x => x.k === 'crew' && x.t === t)) return null;
    const stayRent = s.players[to].stay?.rent ?? 1;
    if (stayRent === 0) return null;
    return { to, fee: ten(rent(s, t) * stayRent / (has(p, 'jing') ? 2 : 1) / (is(p, 'wealth') ? 2 : 1)) };
  }
  // 人多的局：一樣的輪數要等更多人走完，所以過路費直接加成，漲價也提早開始
  const extras = s => Math.max(0, s.players.length - 4), crowd = s => 1 + extras(s) * CROWD;
  const hike = s => {
    if (MODES[s.mode].knock) return 1 + Math.max(0, s.round - MODES.knock.hike + 1) * (extras(s) ? 2 / s.players.length : 1);
    const from = MODES[s.mode].hike - extras(s), over = OVERTIME - extras(s) * 2;
    if (!MODES[s.mode].hike || s.round < from) return 1;
    if (s.round >= over) return 2 + (s.round - over) * .5;
    return Math.min(2, (100 + (1 + Math.floor((s.round - from) / SCALE_PERIOD)) * SCALE_PERCENT) / 100);
  };
  // 連線、花季、人潮和搭檔加成相加。高額部分只收四分之一，保留繼續建設的誘因。
  function rent(s, t) {
    const l = s.lots[t];
    const owner = s.players[holder(l)];
    const base = TOLL[T[t].tier][l.lv] + (l.mart ? MART * s.lots.filter(x => x.mart && x.owner === l.owner).length : 0);
    const factor = 1 + Number(linked(s, t).length > 0) + Number(!!owner.bloom) + Number(s.hot === s.round) + (has(owner, 'jing') ? (combo(owner)?.rent ?? HALF) - 1 : 0);
    const gross = base * factor;
    return ten((Math.min(2400, gross) + Math.max(0, gross - 2400) / 4) * hike(s) * crowd(s) * (l.wrap?.seal ? 2 : 1));   // 被貼封條的房子收兩倍
  }
  // 不用付過路費的三種情況：財神免單、土地公直接占下來、免付券
  function dodge(s, p, t) {
    if (is(p, 'wealth') && p.god.big) { perk(s, p.i, { g: 'wealth' }, '免付！'); return true; }
    if (is(p, 'earth') && !mate(s, p.i, s.lots[t].owner)) {   // 隊友的房子被對手包膜，一樣要付錢，但不能占走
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
    const p = cur(s), t = p.pos;
    if (p.stay || halt(s)) return finish(s);
    sink(s);   // 路上被他弄倒的人先變成鬼，落點才不會還算到他
    if (greet(s)) return;
    rest(s, p);
    if (p.stay) return finish(s);   // 被野狗咬進醫院
    s.back = false;
    const bitten = Object.entries(s.bite);
    if (bitten.length) { s.bite = {}; perk(s, p.i, { g: 'tiger' }, '咬到錢了！'); bitten.forEach(([o, amt]) => charge(s, +o, amt, p.i, 'tiger')); }
    switch (kind(t)) {
      case 'sight': if (s.asleep || T[t].id === 'merit' && !temple(s, p)) return finish(s); s.ask = { i: p.i, k: T[t].id, t }; return;
      case 'chance': case 'fate': return event(s, kind(t));
      case 'start': return finish(s);
      case 'card': draw(s, p.i); return finish(s);
      case 'spot': return s.asleep ? finish(s) : enter(s, T[t].id);
    }
    const l = s.lots[t];
    if (l.wrap?.seal && l.owner === p.i) { l.wrap = null; ev(s, 'tear', { i: p.i, t }); }
    const offer = () => { if (s.asleep) return finish(s); s.ask = { i: p.i, k: 'lot', t, lv: l.lv, fee: cost(t, l.lv) }; };   // 買地、加蓋都先問
    if (l.owner == null) {
      if (p.cash >= cost(t, 0)) return offer();
      ev(s, 'poor', { i: p.i, t });
      return finish(s);
    }
    const due = toll(s, p, t);
    if (!due) {
      if (foe(s, p.i, l.owner)) ev(s, 'pass', { i: p.i, t });
      else if (l.lv < 3 && p.cash >= cost(t, l.lv)) return offer();
      else ev(s, 'home', { i: p.i, t });
      return finish(s);
    }
    if (dodge(s, p, t)) return finish(s);
    if (has(p, 'jing')) perk(s, p.i, { c: 'jing' }, '打對折！'); else if (has(s.players[due.to], 'jing')) perk(s, due.to, { c: 'jing' }, combo(s.players[due.to])?.rent ? '多收六成！' : '多收一半！');
    if (is(p, 'wealth')) perk(s, p.i, { g: 'wealth' }, '付一半！');
    if (s.asleep) { charge(s, p.i, due.fee, due.to, 'toll'); rage(s, p.i); return finish(s); }
    s.ask = { i: p.i, k: 'toll', t, ...due };
  }

  // 決定買了：空地買下來，自己的往上蓋一層
  function build(s, { t, fee }) {
    const p = cur(s);
    s.built = true;
    if (flop(s, p)) return finish(s);
    if (s.lots[t].owner == null) { p.cash -= fee; ev(s, 'buy', { i: p.i, t, cost: fee }); own(s, t, p.i, 1); } else raise(s, t, fee, undefined, p.i);
    extra(s, p, t);
    finish(s);
  }

  // ===== 特殊建築：不能買，進門有老闆接待，挑一樣或直接走 =====
  // host、q：老闆是誰、開口第一句。
  // 每個選項：fee 價錢；ok 現在能不能選；who 要再選一位對手（回傳這位能不能選）；tile 要再選一格（free：只能選沒東西也沒人的空格）；go 發生什麼事，回傳 true 代表後面自己會收尾
  const sell = at => Object.keys(RIDES).filter(k => RIDES[k].at.includes(at)).map(k => ({ k, n: RIDES[k].n, art: 'fx-' + k, fee: RIDES[k].fee, d: RIDES[k].d, ok: (s, p) => beats(p, k) || at === 'stable' && p.ride !== k, go: (s, p) => drive(s, p, k) }));
  const hire = k => ({ k, n: HIRES[k].n, art: HIRES[k].art || 'npc-' + k, fee: HIRES[k].fee, d: HIRES[k].d, who: (s, p, q) => hirable(k, q), go: (s, p, q) => { aim(s, { c: 'hire:' + k, by: p.i, to: q.i }); return true; } });
  const lay = k => ({ k, n: LURES[k].n, art: 'lure-' + k, fee: LURES[k].fee, d: LURES[k].d, tile: true, free: true, go: (s, p, t) => { s.drops[t] = { k, by: p.i }; ev(s, 'drop', { i: p.i, t, what: k }); } });
  const south = (s, i) => mine(s, i).filter(t => side(t) === 1);
  // 擂臺的一種整法：挑對手，再像猜拳贏家一樣動手（放大便不用再選）。draft：動手前都還能取消，真的動手才收錢，看 act
  const shame = (k, n, art, d, ok = () => true) => ({ k, n, art, fee: 200, d, draft: k !== 'poop', who: (s, p, q) => ok(q), go: (s, p, q) => { rage(s, q.i); if (k === 'poop') { q.poop = true; ev(s, 'poop', { i: q.i, on: true, by: p.i }); } } });
  const SPOTS = {
    arena:  { host: '裁判長', q: '燈不點不亮，話不說不明！', d: '花 $200 羞辱一位對手：畫臉、放大便、改怪名、換怪髮型，一次選一種', picks: [
      shame('ink', '畫臉', 'fx-pen', '親手在他臉上亂畫', q => !q.ink), shame('poop', '頭上放大便', 'fx-poop', '在他頭上放一坨', q => !q.poop),
      shame('name', '改怪名', 'fx-tag', '想叫他什麼自己打'), shame('hair', '換怪髮型', 'svc-wig', '頂著走 ' + HAIR + ' 回合')] },
    garage: { host: '車行老闆', q: '看車喔？這台昨天才進的，快到你會怕！', d: '賣機車、跑車和粉紅超跑，也能偷偷對別人的車動手腳', picks: [...sell('garage'), hire('flat'), hire('spike')] },
    stable: { host: '馴獸師', q: '這隻很乖啦，只咬過三個人。', d: '賣野豬、貢丸和肉圓飛碟，也賣專門拐走坐騎的誘餌', picks: [...sell('stable'), ...Object.keys(LURES).map(lay)] },
    cards:  { host: '卡片店老闆娘', q: '抽一張？不行，這裡只能用買的。', d: '每次隨機上架三張，最多買兩張' },
    tools:  { host: '發明家阿公', q: '放心，大部分都不會爆炸。', d: '每次隨機上架三件，最多買兩件' },
    shop:   { host: '黑市商人', q: '好東西都在這，來源不要問。', d: '稀有卡最多買兩張，也能賣一張手牌', picks: [
      { k: 'fence', n: '賣一張卡', art: 'ui-coin1', get: FENCE, d: '隨便抽走你手上一張', ok: (s, p) => p.cards.length > 0, go: (s, p) => { lose(s, p, 1, 'fence'); gain(s, p.i, FENCE, 'fence'); } }] },
    sugar:  { host: '冰店老闆娘', q: '火氣這麼大？來，吃冰！', d: '吃冰消火，或吃辣椒冰棒氣到爆', picks: [
      { k: 'ice', n: '請大家吃冰', art: 'svc-ice', d: '對手的怒氣全部歸零', go: (s, p) => foes(s, p.i).forEach(q => { q.rage = 0; ev(s, 'calm', { i: q.i }); }) },
      { k: 'chili', n: '辣椒冰棒', art: 'svc-chili', fee: 300, d: '你的怒氣直接加滿，下回合就能放大招', ok: (s, p) => p.rage < RAGE, go: (s, p) => { p.rage = RAGE; ev(s, 'rage', { i: p.i, n: RAGE }); } }] },
    buddha: { host: '老和尚', q: '施主，心誠則靈。', d: '拜一拜趕走歪神，或點燈請好神明', picks: [
      { k: 'pray', n: '拜一拜', art: 'god-jinx', d: '趕走你身上的歪神，或叫正在追你的窮神改追別人。都沒有就派衰神去找最有錢的對手', go: (s, p) => { if (is(p, 'poor')) { oust(s, p); return; } if (s.hunt?.to === p.i) { Object.assign(s.hunt, { no: p.i, bait: null }); track(s); return; } if (cursed(p)) leave(s, p); bless(s, top(s, p.i), 'jinx'); } },
      { k: 'lamp', n: '點光明燈', art: 'svc-lamp', fee: 400, d: '請一位好神明跟著你', go: (s, p) => { const free = GOOD.filter(k => !is(p, k)); bless(s, p.i, free[rand(s, free.length)]); } }] },
    depot:  { host: '老站長', q: '轉車台很久沒轉人了，想轉誰？', d: '把一位對手轉到另一圈，也賣機車和跑車', picks: [
      { k: 'turn', n: '開動轉車台', art: 'svc-turn', d: '把他轉到另一圈', who: (s, p, q) => !q.stay, go: (s, p, q) => { rage(s, q.i); fly(s, q, M.twin(q.pos), 'rail'); } }, ...sell('depot')] },
    hospital: { host: '護理長', q: '掛號了沒？下一位！', d: '把對手強制送醫，或把自己治好', picks: [
      { ...hire('nurse'), d: '「' + HIRES.nurse.q + '」抓去住院，他下回合動不了，坐騎也沒了' },
      { k: 'check', n: '全身檢查', art: 'svc-check', fee: 200, d: '歪神、霉運、烏龜、定時炸彈、頭上的大便、臉上的塗鴉一次處理好', ok: (s, p) => sick(p), go: (s, p) => { if (is(p, 'poor')) oust(s, p); cure(p); ev(s, 'cure', { i: p.i }); } }] },
    clinic: { host: '值班醫師', q: '先別動，讓我看看。', d: '幫自己打元氣針，或幫對手打麻醉針', picks: [
      { k: 'shot', n: '元氣針', art: 'svc-shot', fee: 300, d: '你下回合多擲 ' + SHOT + ' 顆骰子，一次最多 ' + MOST + ' 顆', ok: (s, p) => !p.boost && diceOf(p) + is(p, 'prince') < MOST, go: (s, p) => { p.boost = SHOT; ev(s, 'boost', { i: p.i, n: SHOT }); } },
      hire('doctor')] },
    market: { host: '夜市大哥', q: '來喔來喔！射氣球，不中也有獎！', d: '射氣球、套圈圈、撈金魚、夾娃娃，挑一攤玩', picks: [
      { k: 'dart', n: '射氣球', art: 'svc-dart', d: '骰到幾點就拿幾個 $' + BALLOON, go: (s, p) => { const n = 1 + rand(s, 6); ev(s, 'balloon', { i: p.i, n }); gain(s, p.i, n * BALLOON, 'event'); } },
      { k: 'ring', n: '套圈圈', art: 'svc-ring', fee: 200, d: '看準了再丟，最大獎 $' + RING.gold.toLocaleString('en-US'), go: (s, p) => { const left = Object.keys(RING); s.ask = { i: p.i, k: 'ring', row: Object.keys(RING).map(() => left.splice(rand(s, left.length), 1)[0]) }; return true; } },
      { k: 'fish', n: '撈金魚', art: 'svc-fish', d: '撈越多賺越多，紙網破了就全部放生', go: (s, p) => { s.ask = { i: p.i, k: 'fish', n: 0, pot: 0 }; return true; } },
      { k: 'claw', n: '夾娃娃', art: 'svc-claw', fee: 200, d: '夾到一張卡片', ok: (s, p) => p.cards.length < HAND, go: (s, p) => draw(s, p.i) }] },
    mazu:   { host: '廟祝', q: '媽祖今天心情很好，你運氣不錯。', d: '搭神轎收紅包，或請媽祖跟著你', picks: [
      { k: 'parade', n: '搭神轎', art: 'svc-parade', d: '往前衝 ' + PARADE + ' 格，沿路的人各包 $' + INCENSE + ' 給你', go: s => { s.parade = true; walk(s, PARADE); return true; } },
      { k: 'beg', n: '請媽祖', art: 'god-mazu', fee: 600, d: '媽祖跟著你，誰整你都接住丟回去', ok: (s, p) => !is(p, 'mazu'), go: (s, p) => bless(s, p.i, 'mazu') }] },
    glass:  { host: '館長', q: '不要摸。摸了，就是你的。', d: '照鏡子跟對手換位置，或讓他當場出糗', picks: [
      { k: 'mirror', n: '照鏡子', art: 'svc-mirror', d: '跟他交換位置', who: (s, p, q) => !q.stay && q.pos !== p.pos, go: (s, p, q) => { [p.pos, q.pos] = [q.pos, p.pos]; ev(s, 'swap', { at: s.players.map(x => x.pos) }); } },
      { k: 'magic', n: '魔鏡', art: 'fx-booth', fee: 300, d: '照出他最丟臉的樣子，穿 ' + STAY + ' 回合', who: (s, p, q) => !q.dress, go: (s, p, q) => dress(s, q, rand(s, LOOKS[q.c].length), p.i) }] },
    jail:   { host: '典獄長', q: '想保誰出去？出事我不負責。', d: '保一位惡人出來，去整你的對手', picks: Object.keys(HIRES).filter(k => !HIRES[k].at).map(hire) },
    court:  { host: '審判長', q: '開庭！被告站出來，有冤快喊！', d: '換裝開庭：指定對手判進二林監獄或彰基／員基（5 秒內上訴，被告挑猜拳或擲骰子），或純過法官癮領 $' + COURT_FUN, picks: [] },
    hsr:    { host: '站務員', q: '列車即將進站，請問要去哪裡？', d: '付 $' + FARE + '，搭到任何一格，也賣野豬和貢丸', picks: [
      { k: 'ticket', n: '買車票', art: 'svc-ticket', fee: FARE, d: '搭到任何一格', tile: true, go: (s, p, t) => { fly(s, p, t, 'train'); land(s); return true; } }, ...sell('hsr')] },
    canal:  { host: '管水阿伯', q: '這個閥門一轉，下面就慘了喔。', d: '放水沖走對手，或收水費。路過就會洗掉大便和塗鴉', picks: [
      { k: 'flood', n: '開閘門', art: 'svc-gate', d: '南圈的對手全部沖退 ' + FLOOD + ' 格', ok: (s, p) => foes(s, p.i).some(q => side(q.pos) === 1 && !q.stay), go: (s, p) => foes(s, p.i).filter(q => side(q.pos) === 1 && !q.stay).forEach(q => { if (q.stay) return; rage(s, q.i); fly(s, q, back(q.pos, FLOOD), 'water'); }) },
      { k: 'bill', n: '收水費', art: 'svc-bill', d: '對手在南圈的房子，每棟付你 $' + WATER, ok: (s, p) => foes(s, p.i).some(q => south(s, q.i).length), go: (s, p) => foes(s, p.i).forEach(q => { const n = south(s, q.i).length; if (n) charge(s, q.i, n * WATER, p.i, 'water'); }) }] },
    lighthouse: { host: '老船長', q: '這盞燈，照得到別人看不到的東西。', d: '照出大紅包，或照出一位搭檔', picks: [
      { k: 'beam', n: '照出紅包', art: 'gift', d: '南圈的大紅包叫到你前面 ' + BEAM + ' 格', go: (s, p) => { let t = end(p.pos, BEAM); while (t !== p.pos && t !== s.gifts[1] && !(bare(s, t) && empty(s, t))) t = prev(t); if (t !== p.pos) putGift(s, 1, t); } },
      { k: 'find', n: '照出搭檔', art: 'svc-beam', d: '路上的一顆搭檔球直接歸你', ok: s => s.roam.length > 0, go: (s, p) => { const [r] = s.roam.splice(rand(s, s.roam.length), 1); ev(s, 'ally', { i: p.i, ...pair(s, p, r.c) }); } }] },
    flower: { host: '花農阿嬤', q: '少年仔，買花喔？阿嬤算你便宜。', d: '等花季加收底租，或買花抵過路費', picks: [
      { k: 'bloom', n: '等花季', art: 'fx-tag', d: '每棟加收一份底租，到你下回合為止', go: (s, p) => { p.bloom = true; ev(s, 'bloom', { i: p.i }); } },
      { k: 'bouquet', n: '買一束花', art: 'svc-bouquet', fee: 200, d: '送給屋主，下次過路費免付', go: (s, p) => { p.free++; ev(s, 'ticket', { i: p.i }); } }] },
  };
  // 套圈圈丟出去了：at 是圈圈停在 0～8 的哪裡，單數才有獎品
  function toss(s, { i, row }, at) {
    const what = at % 2 ? row[at >> 1] : null, rich = top(s, i);
    ev(s, 'ring', { i, at, what, row, to: what === 'purse' ? rich : null });
    if (what === 'purse') { charge(s, rich, Math.min(s.players[rich].cash, RING.purse), i, 'purse'); rage(s, rich); } else if (what === 'cards') for (let n = RING.cards; n--;) draw(s, i); else if (what) gain(s, i, RING[what], 'ring');
    finish(s);
  }
  // 撈一條：先看紙網破不破。五條都撈到就自動收網
  function scoop(s, a) {
    const [amt, risk] = FISH[a.n], torn = rand(s, 100) < risk;
    if (!torn) { a.n++; a.pot += amt; }
    ev(s, 'fish', { i: a.i, n: a.n, torn, amt, pot: a.pot });
    if (torn) finish(s); else if (a.n === FISH.length) net(s, a);
  }
  function net(s, a) { gain(s, a.i, a.pot, 'fish'); finish(s); }
  // 身上有沒有醫院治得好的毛病
  const sick = p => cursed(p) || p.poop || p.ink || p.slow > 0 || p.bomb != null;
  function cure(p) { if (cursed(p)) p.god = null; p.slow = 0; p.bomb = null; p.poop = false; p.ink = null; }
  // 這間店擺出來的東西；賣卡片道具的每次進門都不一樣，記在 ask.goods
  const relief = (s, p, id) => id !== 'shop' && p.cash < CARD && p.relief !== s.round;
  const picks = a => [...(a.goods || []).map(c => ({ k: c, card: c, n: CARDS[c].n, art: 'card-' + c, fee: a.relief ? 0 : price(c), d: CARDS[c].d, ok: (s, p) => p.cards.length < HAND, go: (s, p) => { p.cards.push(c); ev(s, 'draw', { i: p.i, c }); } })), ...(a.bought ? [] : SPOTS[a.id].picks || []).filter(x => !(RIDES[x.k] ? a.rode : a.dirty))];
  // 現在真的選得了的動作
  const deals = (s, p, a) => picks(a).filter(x => (x.fee || 0) <= p.cash && (!x.ok || x.ok(s, p)))
    .flatMap(x => x.who ? foes(s, p.i).filter(q => x.who(s, p, q)).map(q => 'buy:' + x.k + ':' + q.i) : x.tile ? (x.free ? vacant(s) : T.flatMap((_, t) => t === p.pos ? [] : [t])).map(t => 'buy:' + x.k + ':' + t) : ['buy:' + x.k]);
  function enter(s, id) {
    const p = cur(s);
    if (id === 'court') { ev(s, 'spot', { i: p.i, id, t: p.pos }); s.ask = { i: p.i, k: 'court' }; return; }
    const a = { i: p.i, k: 'spot', id };
    if (GOOD_AT[id]) { a.relief = relief(s, p, id); const all = stock(id).filter(c => usable(s, c)); a.goods = Array.from({ length: GOODS }, () => all.splice(rand(s, all.length), 1)[0]); }
    ev(s, 'spot', { i: p.i, id, t: p.pos, goods: a.goods });
    if (id === 'stable' || deals(s, p, a).length) s.ask = a; else on(s, a);
  }
  // 請人動完手：還在載具店的話，回店裡繼續挑
  function stroll(s) { const a = s.browse; s.browse = null; if (a && !cur(s).stay && !halt(s) && deals(s, cur(s), a).length) s.ask = a; else finish(s); }
  const on = (s, a) => T[cur(s).pos].id !== a.id ? land(s) : finish(s);   // 跟黑市商人買完，還要處理腳下那一格

  // ===== 對決：猜拳，或擲骰子比大小（d.dice，一人兩顆比總和）=====
  const pairOf = s => [0, 1].map(() => [1 + rand(s, 6), 1 + rand(s, 6)]), versus = ([a, b], [c, d]) => Math.sign(a + b - c - d);   // 1 前面那位大、-1 後面那位大、0 平手
  function duel(s) {
    const d = s.duel, bettor = s.players.find(p => d.fans.includes(p.i) && d.bets[p.i] == null);
    if (d.stage === 1 && bettor) s.ask = { i: bettor.i, k: 'bet' };
    else if (d.dice) settle(s);   // 擲骰子沒有東西要選，押完直接擲
    else if (d.pick[d.a] == null) s.ask = { i: d.a, k: 'rps' };
    else if (d.pick[d.b] == null) s.ask = { i: d.b, k: 'rps' };
    else settle(s);
  }
  const boast = s => { const d = s.duel; d.pick = {}; d.talk = d.dice ? {} : { [d.a]: rand(s, 3), [d.b]: rand(s, 3) }; };
  function settle(s) {
    const d = s.duel, a = s.players[d.a], b = s.players[d.b], declined = d.pick[d.b] === 'pass';
    if (d.pick[d.b] === 'dice') d.dice = true;   // 法院由被告決定怎麼比，法官先出的拳不算
    const [x, y] = d.dice ? pairOf(s) : [d.pick[d.a], d.pick[d.b]], beat = d.dice ? versus(x, y) : [0, 1, -1][(x - y + 3) % 3], tie = !declined && !beat, dice = d.dice && { dice: true };
    if (d.court) {
      const qa = has(a, 'qi'), qb = has(b, 'qi');
      let win, charm = false, rehearFail = false;
      if (declined) win = d.a;
      else if (tie) {
        if (qa !== qb) { win = qa ? d.a : d.b; charm = true; }
        else if (!d.ties) {
          d.ties = 1;
          ev(s, 'rps', { a: d.a, b: d.b, x, y, win: null, stage: 1, charm: false, rehear: true, court: d.court, ...dice });
          boast(s);
          return duel(s);
        } else { win = d.a; rehearFail = true; }
      } else win = beat > 0 ? d.a : d.b;
      const c = d.court;
      if (!declined) ev(s, 'rps', { a: d.a, b: d.b, x, y, win, stage: 1, charm, rehearFail, court: c, ...dice });
      if (!declined && has(s.players[win], 'qi')) { perk(s, win, { c: 'qi' }, '贏了有賞！'); gain(s, win, combo(s.players[win])?.extra ?? EXTRA, 'extra'); }
      for (const [i, on] of Object.entries(d.bets)) if (on === win) gain(s, +i, BET, 'bet');
      s.duel = null;
      if (win === d.b) {
        ev(s, 'verdict', { i: d.a, to: d.b, outcome: 'appeal', dest: c.dest, cat: c.cat, charge: c.charge, fee: c.fee });
        charge(s, d.a, c.fee, d.b, 'court');
        rage(s, d.a);
        return finish(s);
      }
      const saved = b.merit >= GRACE;   // 等一下神明會擋，比照免罪卡和媽祖：訴訟費、罰款、沒收都免
      const costs = () => { if (!declined && !saved && c.charge !== 'fraud') charge(s, d.b, Math.min(b.cash, WISH), null, 'court'); };   // 上訴失敗的訴訟費進獎金池。真的定罪才收，免罪卡、媽祖、功德擋下的不收；詐欺本來就有罰款
      if (c.dest === 'jail') {
        if (spend(b, 'pardon', s)) { ev(s, 'verdict', { i: d.a, to: d.b, outcome: 'blocked', by: 'pardon', dest: c.dest, cat: c.cat, charge: c.charge }); return finish(s); }
        ev(s, 'verdict', { i: d.a, to: d.b, outcome: 'guilty', declined, dest: c.dest, cat: c.cat, charge: c.charge });
        costs();
        if (saved) ; else if (c.charge === 'order') lose(s, b, 1, 'court');
        else if (c.charge === 'fraud') charge(s, d.b, COURT_FINE, null, 'court');
        detain(s, b, 'jail', false, true, 'jail');
        rage(s, d.b);
        return finish(s);
      }
      if (is(b, 'mazu')) {
        perk(s, b.i, { g: 'mazu' }, '毫髮無傷！');
        ev(s, 'verdict', { i: d.a, to: d.b, outcome: 'blocked', by: 'mazu', dest: c.dest, cat: c.cat, charge: c.charge });
        return finish(s);
      }
      ev(s, 'verdict', { i: d.a, to: d.b, outcome: 'guilty', declined, dest: c.dest, cat: c.cat, charge: c.charge });
      costs();
      sicken(s, b, false, true, c.dest, COURT_CASES.hospital[c.charge].rent ?? null);
      rage(s, d.b);
      return finish(s);
    }
    const win = tie ? (has(a, 'qi') ? d.a : has(b, 'qi') ? d.b : null) : beat > 0 ? d.a : d.b;
    ev(s, 'rps', { a: d.a, b: d.b, x, y, win, stage: d.stage, charm: tie && win != null, ...dice });
    if (win == null) { boast(s); return duel(s); }
    if (has(s.players[win], 'qi')) { perk(s, win, { c: 'qi' }, '贏了有賞！'); gain(s, win, combo(s.players[win])?.extra ?? EXTRA, 'extra'); }
    if (d.stage === 1) for (const [i, on] of Object.entries(d.bets)) if (on === win) gain(s, +i, BET, 'bet');
    if (win === d.b) {
      s.duel = null;
      charge(s, d.a, d.fee * 2, d.b, 'lose');
      rage(s, d.a);
      return prank(s, d.b, d.a);
    }
    if (b.evil) {   // 過路費是付給貼封條的壞人：贏了就免付，封條還在（屋主自己停上去才撕），不能搶房子，也沒有臉可以畫
      s.duel = null; ev(s, 'stop', { i: d.a, only: true });
      return finish(s);
    }
    if (d.stage === 1 && (d.b !== holder(s.lots[d.t]) || mate(s, d.a, s.lots[d.t].owner))) { s.duel = null; ev(s, 'stop', { i: d.a, only: true }); return prank(s, d.a, d.b); }   // 靖雯只是代收，贏她不能拿走別人的房子；隊友被包膜的房子也不能搶
    if (d.stage === 1) { s.ask = { i: d.a, k: 'greed', t: d.t, fee: d.fee, to: d.b }; return; }
    const was = s.lots[d.t].owner;
    s.duel = null;
    ev(s, 'grab', { i: d.a, j: was, t: d.t });
    own(s, d.t, d.a, s.lots[d.t].lv);
    rage(s, was);
    prank(s, d.a, d.b);
  }
  // 整輸家：改怪名（自己打字，或從系統抽的三個挑）、換怪髮型、頭上放大便、畫臉，選一樣。only：在擂臺已經挑好哪一種，shop 是取消時要回去的那一問
  function prank(s, i, to, only = null, shop = null) {
    const pool = NAMES.filter(n => !s.players.some(p => p.alias === n));
    s.ask = { i, k: 'prank', to, names: [0, 1, 2].map(() => pool.splice(rand(s, pool.length), 1)[0]), only, shop };
  }
  // 自己打的名字：看不見的字拿掉（表情符號用的 fe0f、200d 留著），換行變空白，冒號留給動作代號用，最多 8 個字（跟暱稱一樣長），至少要有一個看得見的字。只能用固定清單：用 \p{…} 的話新舊手機算出來不一樣，整局會卡住
  const tidy = t => { const n = [...t.replace(/[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0d\ufeff\uffa0\ufff0-\ufffb\u{e0000}-\u{e0fff}]/gu, '').replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/:/g, '：').trim()].slice(0, 8).join('').trim(); return /[^\s\u200d\ufe0e\ufe0f]/.test(n) ? n : ''; };
  function wash(s, p) { if (p.poop) { p.poop = false; ev(s, 'poop', { i: p.i, on: false }); } if (p.ink) { p.ink = null; ev(s, 'ink', { i: p.i, d: null }); } }
  // 臉上塗鴉，自己拿筆畫（~ 後面是筆跡）。筆跡是 62×62 的方格：每一筆先寫顏色 0～7、粗細 0～3，再來兩個字一點（橫、直，字的順序照 GRID），句點換一筆。DOODLES 是電腦對手畫的，玩家看不到這些圖樣
  const DOODLES = ['01qxzxvCqx.01uCuI.01jB3x.01jE3E.01jI3L.01GBWx.01GEWE.01GIWL.01ace2n7.01C7L2Pc', '01qooslvhxevas9oalchhglhojqo.01QoPsNvIxCvBszoBlChIgNhPjQo.01qnulzn.01uEnChIaGaB.01vECCIIPGPB', '027ghaugIaSg.029hjeujGeQh.01aIcL.01gNhQ.01lSnW.01sUuX.01zUBX.01GSIW.01LNNQ.01QISL', '515G5C9BczgzjznBqCqG5G.51qEvBvGqG.519G9L.51lGlL.51gzcG.51gzlG.515G2I.51n5C5.21ocBc.21ljEj.21u5uj', '71GzECzEvGqElClzlvouvszuEvGz.71szqBozqxsz.71BzzBxzzxBz.719G9G9G9G7G7E9EaEcGcI9J7J3I5C7BcBeEeJaN.71QGQGQGQGSGSEQEPENGNIQJSJWIUCSBNBLELJPN.71jNuSGN'];   // 貓臉、眼鏡小鬍子、一字眉鬍渣、烏龜和王、豬鼻子
  const GRID = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', INKMAX = 2400;
  const PEN = new RegExp('^(ink|card:ink:\\d):~(?=.{4,' + INKMAX + '}$)[0-7][0-3](?:[0-9a-zA-Z]{2})+(?:\\.[0-7][0-3](?:[0-9a-zA-Z]{2})+)*$');
  function ink(s, p, k, by) { p.ink = k[0] === '~' ? k.slice(1) : DOODLES[k]; ev(s, 'ink', { i: p.i, d: p.ink, by }); }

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
      ['貴人報路', '直接飛到最近的大紅包。', (s, p) => { fly(s, p, nearGift(s, p)); rest(s, p); }],
      ['闖紅燈被拍', '罰 $400。', (s, p) => charge(s, p.i, 400, null, 'event')],
      ['請大家喝飲料', '每人給 $100。', (s, p) => foes(s, p.i).forEach(q => charge(s, p.i, 100, q.i, 'event'))],
      ['拜土地公', '土地公跟著你走，停在誰的房子就占下來。', (s, p) => bless(s, p.i, 'earth')],
      ['誤闖竹林', '魔神仔牽住你的手，專門帶你去最倒楣的格子。', (s, p) => cover(s, p) || bless(s, p.i, 'imp')],
      ['大樂透', '中獎拿 $2,000，親友每人借走 $200。', (s, p) => { gain(s, p.i, 2000, 'event'); foes(s, p.i).forEach(q => charge(s, p.i, 200, q.i, 'event')); }],
      ['打麻將被抓', '警察衝進來，關進二林監獄。', (s, p) => arrest(s, p, 'jail')],
      ['吃壞肚子', '臭豆腐有問題，送醫院。', (s, p) => arrest(s, p, 'hospital')],
      ['尾牙抽中機車', '頭獎一台機車，當場騎走。已經騎更好的就折現 $' + RIDES.scooter.fee + '。', (s, p) => beats(p, 'scooter') ? drive(s, p, 'scooter') : gain(s, p.i, RIDES.scooter.fee, 'event')],
      ['房客準時交租', '每棟房子收 $150。沒房子的人領 $300 安慰獎。', (s, p) => gain(s, p.i, mine(s, p.i).length * 150 || 300, 'event'), 'fx-envelope'],
      ['直播賣翻天', '全場都下單，每位對手付你 $150。', (s, p) => foes(s, p.i).forEach(q => charge(s, q.i, 150, p.i, 'event')), 'card-poach'],
      ['紅線停車', '坐騎被拖吊。用走路的人改罰 $300。', (s, p) => { if (!p.ride) charge(s, p.i, 300, null, 'event'); else if (!cover(s, p)) drive(s, p, null); }, 'fx-van'],
      ['忍無可忍', '怒氣直接加滿，下回合就能放大招。', (s, p) => { p.rage = RAGE; ev(s, 'rage', { i: p.i, n: RAGE }); }, 'svc-chili'],
      ['違建檢舉', '你最貴的房子拆一層。沒房子的人罰 $300。', (s, p) => { const t = best(s, p.i); if (t == null) charge(s, p.i, 300, null, 'event'); else if (solid(s, t)) saved(s, [t]); else if (!cover(s, p)) lower(s, t); }, 'card-wreck'],
      ['導航亂報路', '載你去找路上的神明、路人或搭檔球，遇到誰算誰。', (s, p) => { const t = pickOf(s, [...s.gods, ...s.folk.filter(x => !meek(p, x.k)), ...s.roam].map(x => x.t)) ?? pickOf(s, vacant(s)); if (t != null) fly(s, p, t, 'warp'); rest(s, p); }, 'card-warp'],
      ['全身大掃除', '歪神、霉運、大便、塗鴉一次清光，再領 $300。', (s, p) => { if (is(p, 'poor')) oust(s, p); cure(p); ev(s, 'cure', { i: p.i }); gain(s, p.i, 300, 'event'); }, 'svc-check'],
      ['喝到蠻牛', '下回合多擲 ' + SHOT + ' 顆骰子。', (s, p) => { p.boost = SHOT; ev(s, 'boost', { i: p.i, n: SHOT }); }, 'svc-shot'],
      ['鳥屎命中', '頭上中了一坨，帶賽變帶財，領 $700。', (s, p) => { if (!p.poop) { p.poop = true; ev(s, 'poop', { i: p.i, on: true, by: p.i }); } gain(s, p.i, 700, 'event'); }, 'fx-poop'],
      ['信用卡被盜刷', '現金少兩成。', (s, p) => charge(s, p.i, ten(p.cash * TAX), null, 'event'), 'card-tax'],
      ['媽祖托夢', '功德加 1 點。已經滿了就領 $500。', (s, p) => { if (p.merit < MERITS) ev(s, 'virtue', { i: p.i, n: ++p.merit }); else gain(s, p.i, 500, 'event'); }, 'grace-mazu'],
      ['搭檔來投靠', '路上一顆搭檔球自己滾過來。路上沒球就領 $500。', (s, p) => { if (!s.roam.length) return gain(s, p.i, 500, 'event'); const [r] = s.roam.splice(rand(s, s.roam.length), 1); ev(s, 'ally', { i: p.i, ...pair(s, p, r.c) }); }, 'svc-beam'],
      ['上錯車', '跟隨機一位對手交換位置。', (s, p) => { const q = pickOf(s, foes(s, p.i).filter(x => !x.stay)); if (!q) return; [p.pos, q.pos] = [q.pos, p.pos]; ev(s, 'swap', { at: s.players.map(x => x.pos) }); }, 'svc-mirror'],
    ],
    fate: [
      ['龍捲風過境', '每個人最貴的房子少一層。', s => live(s).forEach(p => {
        const t = best(s, p.i);
        if (t == null || cover(s, p)) return;
        if (has(p, 'xin')) perk(s, p.i, { c: 'xin' }, '吹不倒！'); else lower(s, t);
      })],
      ['神轎遶境', '每個人都有一棟房子免費加蓋。', s => live(s).forEach(p => {
        const t = mine(s, p.i).filter(x => s.lots[x].lv < 3).sort((a, b) => s.lots[a].lv - s.lots[b].lv || a - b)[0];
        if (t != null) raise(s, t);
      })],
      ['大風吹', '路上的人全部交換位置。', s => {
        const free = live(s).filter(p => !p.stay), at = free.map(p => p.pos);
        free.forEach((p, i) => { p.pos = at[(i + 1) % at.length]; });
        ev(s, 'swap', { at: s.players.map(p => p.pos) });
      }],
      ['普發現金', '每人 $500，最窮的人再多 $1,000。', s => {
        const last = rank(s).at(-1).i;
        live(s).forEach(p => gain(s, p.i, p.i === last ? 1500 : 500, 'event'));
      }],
      ['跳槽潮', '搭檔全部跑去跟下一位。', s => {
      const ring = live(s).filter(p => !(p.allies.length && cover(s, p))), go = ring.map(p => p.allies);   // 大福神的搭檔不跳槽，其他人照順序往下傳
        ring.forEach((p, i) => { p.allies = go.at(i - 1); });
        ev(s, 'shuffle', { at: s.players.map(p => [...p.allies]) });
      }],
      ['衰神搬家', '衰神去找目前最有錢的人。', s => { const p = s.players[rank(s)[0].i]; if (!cover(s, p)) bless(s, p.i, 'jinx'); }],
      ['房屋稅', '每一層樓繳 $100。', s => live(s).forEach(p => {
        const n = mine(s, p.i).reduce((x, t) => x + s.lots[t].lv, 0);
        if (n) charge(s, p.i, n * 100, null, 'event');
      })],
      ['神明生日', '每個人都請到一位好神明。', s => deal(s, GOOD)],
      ['鬼門開', '歪神全部出籠，見人就纏。', s => deal(s, BAD)],
      ['天公請客', '神明全部回天上吃飯。', s => {
        s.players.forEach(p => { if (p.god) leave(s, p); });
        s.gods = []; ev(s, 'gods', { at: [] }); banish(s);
      }],
      ['尾牙變裝大賽', '每個人都抽一套穿上，墊底的人拿 $1,000 安慰獎。', s => { const last = rank(s).at(-1).i; live(s).forEach(p => cover(s, p) || dress(s, p, rand(s, LOOKS[p.c].length))); gain(s, last, 1000, 'event'); }],
      ['警察臨檢', '騎機車、開跑車、坐粉紅超跑的人罰 $' + FINE + '，車子拖吊。', s => live(s).filter(p => RIDES[p.ride]?.plate && !cover(s, p)).forEach(p => { if (pass(p, 'cop')) return badge(s, p, 'cop'); drive(s, p, null); charge(s, p.i, FINE, null, 'event'); })],
      ['機車行倒店大清倉', '還在用走路的人，每人送一台機車。', s => live(s).filter(p => !p.ride && !p.stay).forEach(p => drive(s, p, 'scooter'))],
      ['尾牙摸彩', '每人出 $300，抽一個人全部抱走。', s => { const i = pickOf(s, live(s)).i; foes(s, i).forEach(q => charge(s, q.i, 300, i, 'event')); }, 'card-bwei'],
      ['全場火大', '冷氣壞掉，每個人的怒氣都加滿。', s => { live(s).forEach(p => { p.rage = RAGE; }); ev(s, 'boil', {}); }, 'svc-chili'],
      ['反方向公車', '路上的人全部換到另一圈。', s => { live(s).filter(p => !p.stay).forEach(p => { p.pos = M.twin(p.pos); }); ev(s, 'swap', { at: s.players.map(p => p.pos) }); }, 'svc-turn'],
      ['手牌大風吹', '每個人的手牌整疊傳給下一位。', s => { const all = live(s), hands = all.map(p => p.cards); all.forEach((p, i) => { p.cards = hands.at(i - 1); }); ev(s, 'hands', { at: s.players.map(p => [...p.cards]) }); }, 'card-steal'],
      ['大赦天下', '住院、坐牢的人全部放出來，外面的人每人領 $300。', s => live(s).forEach(p => { if (p.stay) { p.stay = null; ev(s, 'free', { i: p.i, why: 'amnesty' }); } else gain(s, p.i, 300, 'event'); }), 'fx-release'],
      ['富人稅', '現金最多的人，拿兩成給現金最少的人。', s => { const by = live(s).sort((a, b) => b.cash - a.cash || a.i - b.i), [a] = by, b = by.at(-1); if (a !== b) charge(s, a.i, ten(a.cash * TAX), b.i, 'event'); }, 'card-split'],
      ['消防安檢', '三層的豪宅全部不合格，到下一輪結束都收不到過路費。沒有豪宅就每人領 $200。', s => {
        const all = LOTS.filter(t => s.lots[t].owner != null && s.lots[t].lv === 3), until = s.round + SHUT;
        if (!all.length) return live(s).forEach(p => gain(s, p.i, 200, 'event'));
        const ts = shield(s, all); if (!ts.length) return;
        ts.forEach(t => { s.lots[t].shut = until; }); ev(s, 'shut', { i: null, ts, until });
      }, 'card-seize'],
      ['獎金池開獎', '獎金池的錢全部送給最窮的人。池子是空的就領 $500。', s => { const i = rank(s).at(-1).i, amt = s.pot; if (amt) { s.pot = 0; ev(s, 'drain', {}); } gain(s, i, amt || 500, 'event'); }, 'fx-pot'],
      ['囤貨抽查', '手牌最多的人，每張罰 $200。', s => { const p = live(s).sort((a, b) => b.cards.length - a.cards.length || a.i - b.i)[0]; if (p.cards.length) charge(s, p.i, p.cards.length * 200, null, 'event'); }, 'card-frame'],
      ['好人好事代表', '功德最多的人領 $1,000。全場都沒功德，每人罰 $200。', s => { const p = [...live(s)].sort((a, b) => b.merit - a.merit || a.i - b.i)[0]; if (p.merit) gain(s, p.i, 1000, 'event'); else live(s).forEach(q => charge(s, q.i, 200, null, 'event')); }, 'grace-mazu'],
      ['觀光熱潮', '遊客塞爆彰化，這一輪每棟加收一份底租。', s => { s.hot = s.round; ev(s, 'hot', { round: s.round }); }, 'ev-crowd'],
      ['老天爺洗牌', '路上的神明、路人和陷阱全部清光，重新擺一批。', s => { s.gods = []; s.folk = []; s.drops.fill(null); ev(s, 'clear', {}); fillGods(s); }, 'ev-typhoon'],
    ],
  };
  const evArt = (type, i) => EVENTS[type][i][3] || 'ev-' + type + i;   // 這張機會命運用哪張圖
  // ===== 突發新聞：從第三輪起，每輪開始有機會跳一則，全場一起中；同一則不重複，全部出過才重來 =====
  const homes = s => s.lots.flatMap((l, t) => l.owner != null ? [t] : []);
  const tallest = s => { const top = Math.max(...s.lots.map(l => l.lv)); return top > 1 ? homes(s).filter(t => s.lots[t].lv === top) : []; };
  // 天災打房子：小昕罩著的、大福神跟著的人沒事
  function batter(s, ts, by) {
    saved(s, ts); ts = ts.filter(t => !solid(s, t));
    for (const t of shield(s, ts)) lower(s, t, by);
  }
  // 大福神跟著的屋主，他的房子不算在內
  function shield(s, ts) {
    const ok = live(s).filter(p => ts.some(t => s.lots[t].owner === p.i) && cover(s, p)).map(p => p.i);
    return ts.filter(t => !ok.includes(s.lots[t].owner));
  }
  // n 標題、d 說明；when 現在適不適合出；zone 要挑一條有房子的線，ts 就是那條線上有主人的地
  const NEWS = {
    typhoon: { n: '強颱登陸', zone: true, d: z => z + '的房子通通少一層，地上的陷阱全部吹跑。', go: (s, ts) => { s.drops.fill(null); batter(s, ts, 'typhoon'); } },
    quake: { n: '大地震', when: tallest, d: () => '蓋越高搖越大，全場最高的房子通通少一層。', go: s => batter(s, tallest(s), 'quake') },
    flood: { n: '豪雨淹水', zone: true, d: z => z + '泡在水裡，這一輪收不到過路費。', go(s, ts) {
      ts = ts.filter(t => !(s.lots[t].shut >= s.round)); ts.forEach(t => { s.lots[t].shut = s.lots[t].wet = s.round; });
      ev(s, 'shut', { i: null, ts, until: s.round, wet: true }); live(s).forEach(p => wash(s, p));
    } },
    meteor: { n: '隕石雨', d: () => '掉三顆下來，砸到房子少一層，砸到人送醫院。', go(s) {
      for (let n = 3; n--;) {
        const t = pickOf(s, [...new Set([...homes(s), ...live(s).filter(p => !p.stay).map(p => p.pos)])]); if (t == null) return;
        ev(s, 'blast', { i: null, t, ts: [t], c: 'meteor' });
        s.folk = s.folk.filter(x => x.t !== t); s.drops[t] = null;
        if (s.lots[t].owner != null) batter(s, [t], 'meteor');
        live(s).filter(p => p.pos === t && !p.stay && !cover(s, p)).forEach(p => sicken(s, p));
      }
    } },
    flu: { n: '流感爆發', when: s => live(s).filter(p => !p.stay), d: s => '抓 ' + Math.ceil(live(s).length / 3) + ' 個倒楣鬼發燒，送醫院躺一回合。', go(s) {
      const up = live(s).filter(p => !p.stay);
      for (let n = Math.ceil(live(s).length / 3); n-- && up.length;) { const [p] = up.splice(rand(s, up.length), 1); if (!cover(s, p)) sicken(s, p); }
    } },
    alien: { n: '外星人綁架', when: s => s.players.filter(p => p.i === rank(s)[0].i && !p.stay), d: () => '抓走最有錢的人，口袋倒出 $' + String(LOOT).replace(/(?=\d{3}$)/, ',') + ' 大家分，人隨便丟。', go(s) {
      const p = s.players[rank(s)[0].i], to = foes(s, p.i), t = pickOf(s, vacant(s));
      if (safe(p)) return perk(s, p.i, { g: p.god.k }, '外星人不敢動！');
      to.forEach(q => charge(s, p.i, ten(LOOT / to.length), q.i, 'alien'));
      if (t != null) { ev(s, 'fly', { i: p.i, from: p.pos, t, how: 'ufo' }); p.pos = t; }
    } },
    crowd: { n: '連假人潮', when: homes, d: () => '遊客擠爆彰化，這一輪每棟加收一份底租。', go: s => { s.hot = s.round; } },
    sale: { n: '卡片大放送', d: () => '每個人免費抽兩張整人卡。', go: s => live(s).forEach(p => { draw(s, p.i); draw(s, p.i); }) },
    rain: { n: '紅包雨', d: () => '每個人撿到一包，有大有小，看手氣。', go: s => live(s).forEach(p => gain(s, p.i, [100, 300, 600, 1200][rand(s, 4)], 'rain')) },
  };
  function bulletin(s) {
    if (s.round < FIRST || rand(s, 100) >= ODD) return;
    if (s.told.length === Object.keys(NEWS).length) s.told = [];
    const k = pickOf(s, Object.keys(NEWS).filter(k => !s.told.includes(k) && (!NEWS[k].when && !NEWS[k].zone || (NEWS[k].when || homes)(s).length)));
    if (k == null) return;
    const x = NEWS[k], line = x.zone && T[pickOf(s, homes(s))].zone, ts = x.zone && homes(s).filter(t => T[t].zone === line);   // 房子多的線比較容易中
    s.told.push(k); ev(s, 'news', { id: k, round: s.round, n: x.n, d: x.d(x.zone ? M.ZONES[line] : s) });
    x.go(s, ts);
  }
  const cover = (s, p) => is(p, 'luck') && safe(p) && (perk(s, p.i, { g: 'luck' }, '沒事！'), true);   // 大福神：壞事不算
  const arrest = (s, p, k, forced = true) => { if (cover(s, p)) return; if (k !== 'jail' || !spend(p, 'pardon', s)) detain(s, p, k, false, forced); };
  // 一人發一位神明，不夠發的人就沒有
  function deal(s, pool) {
    const left = [...pool], poor = pool === GOOD && s.players.find(p => is(p, 'poor'));
    if (poor) leave(s, poor); else if (pool === GOOD) banish(s);   // 神明生日，窮神先躲起來
    for (const p of live(s)) if (left.length && !(pool === BAD && cover(s, p))) bless(s, p.i, left.splice(rand(s, left.length), 1)[0]);
  }
  function event(s, type) {
    const p = cur(s), n = EVENTS[type].length, a = rand(s, n);
    if (!has(p, 'geng') || s.asleep) return resolve(s, type, a);
    perk(s, p.i, { c: 'geng' }, '兩張挑一張！'); gain(s, p.i, combo(p)?.extra ?? EXTRA, 'extra');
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
      const a = s.players[to], b = s.players[by], back = c === 'treat' || !['buyout', 'auction', 'exchangeCash', 'exchangeLots'].includes(c) && canHit(s, a, c, b);
      ev(s, 'bounce', { i: to, j: by, c, back });
      if (back) [by, to] = [to, by]; else c = 'none' + c;
    }
    if (pals(s, by, to) && !c.startsWith('none')) { part(s, by); ev(s, 'betray', { i: by, j: to }); }
    if (by !== to && level(s.players[to], 'hospital') === 3 &&
        ['dress', 'ink', 'turtle', 'seal', 'flip', 'dream', 'frame', 'rocket', 'drag', 'warp', 'thread'].includes(c) && !rand(s, 2)) {
      badge(s, s.players[to], 'prank', { c });
      return ask(s);
    }
    hurt(s, c, by, to, k, due);
    const q = s.players[to];   // 復仇卡：他自己也嘗一次
    if (!NO_GRUDGE.test(c) && by !== to && canHit(s, q, c, s.players[by]) && spend(q, 'avenge', s, 'avenge', { j: by, c })) hurt(s, c, to, by, k);
    if (/treat|hire/.test(c)) stroll(s); else ask(s);
  }
  const NO_GRUDGE = /^none|treat|poach|swap|exchangeCash|exchangeLots|switch|buyout|auction|drag|send|split|warp|thread/;   // 這些沒有「一樣的下場」可以還
  const canHit = (s, p, c, q) => c.startsWith('hire:') ? hirable(c.slice(5), q) : target(s, p, c, q);
  const exchangeValue = (s, c, i) => c === 'exchangeCash' ? s.players[i].cash : total(s, i) - s.players[i].cash;
  function exchange(s, { c, i, j }) {
    if (c === 'exchangeCash') {
      const a = s.players[i], b = s.players[j];
      [a.cash, b.cash] = [b.cash, a.cash];
    } else {
      for (const l of s.lots) if (l.owner === i || l.owner === j) {
        l.owner = l.owner === i ? j : i;
        l.wrap = null;
      }
    }
  }
  function hurt(s, c, by, to, k, due) {
    const p = s.players[by], q = s.players[to];
    // 搬人。牌被丟回來搬到自己，一樣算停在那格，只是搶不到人
    const move = (t, how) => { fly(s, q, t, how); if (q === cur(s)) touch(s, q); };
    switch (c) {
      case 'wreck': lower(s, best(s, to)); break;
      case 'drag': move(best(s, by), 'car'); break;
      case 'jinx': return bless(s, to, 'jinx');
      case 'send': return bless(s, to, p.god.k, { from: by });
      case 'frame': if (!spend(q, 'pardon', s)) detain(s, q, 'jail'); break;
      case 'dress': return dress(s, q, k, by);
      case 'ink': ink(s, q, k, by); break;
      case 'bait': Object.assign(s.hunt, { bait: to, no: s.hunt.no === to ? null : s.hunt.no }); Object.assign(s.hunt, quarry(s)); scene(s, 'lock', { by }); break;
      case 'monster': flat(s, best(s, to), 'monster'); break;
      case 'missile': case 'nuke': blast(s, by, q.pos, c); break;
      case 'buyout': { const x = p.pos, lv = s.lots[x].lv; charge(s, by, worth(x, lv), to, 'deed'); ev(s, 'deed', { i: by, j: to, t: x }); own(s, x, by, lv); } break;
      case 'auction': { const x = p.pos, amt = worth(x, s.lots[x].lv); s.lots[x] = { owner: null, lv: 0, wrap: null }; p.cash += amt; ev(s, 'auction', { i: by, j: to, t: x, amt }); } break;
      case 'hire:robber': charge(s, to, ten(q.cash * TAX), by, 'rob'); break;
      case 'hire:spy': case 'poach': steal(s, p, q); break;
      case 'hire:nurse': detain(s, q, 'hospital'); break;
      case 'hire:doctor': q.seal = 'sleep'; ev(s, 'seal', { i: to, how: 'sleep' }); break;
      case 'hire:flat': case 'hire:spike': q.lame = true; ev(s, 'lame', { i: to, on: true, by }); break;
      case 'hire:thug': { const x = best(s, to); if (x != null) { if (solid(s, x)) saved(s, [x]); else lower(s, x, 'thug'); } detain(s, q, 'hospital'); } break;
      case 'turtle': slow(s, q, 2); break;
      case 'tax': charge(s, to, ten(q.cash * TAX), by, 'tax'); break;
      case 'split': even(s, [by, to]); break;
      case 'seal': q.seal = 'seal'; ev(s, 'seal', { i: to, how: 'seal' }); break;
      case 'flip': q.flip = true; ev(s, 'flip', { i: to }); break;
      case 'dream': if (!spend(q, 'pardon', s)) { q.dream = DREAM; ev(s, 'dream', { i: to, n: DREAM, by }); } break;
      case 'thread': move(p.pos, 'thread'); break;
      case 'warp': move(k, 'warp'); break;
      case 'rocket': move(back(q.pos, BLAST), 'rocket'); break;
      case 'bomb': q.bomb = FUSE; ev(s, 'bomb', { i: to, n: FUSE, from: null, by }); break;
      case 'steal': case 'hire:thief': { const [x] = q.cards.splice(rand(s, q.cards.length), 1); if (p.cards.length < HAND) p.cards.push(x); ev(s, 'lift', { i: by, j: to, c: x }); } break;
      case 'treat': charge(s, to, due.fee, due.to, 'toll'); break;
      case 'exchangeCash': case 'exchangeLots': {
        const e = { c, i: by, j: to };
        exchange(s, e); ev(s, 'exchange', e);
      } break;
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
      case 'send': return cursed(p) && (is(p, 'poor') || !is(q, 'poor'));   // 有窮神的人，別的歪神上不了身
      case 'drag': return best(s, p.i) != null;
      case 'jinx': return !is(q, 'jinx') && !is(q, 'poor');
      case 'bait': return !!s.hunt && s.hunt.bait !== q.i;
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
      case 'ink': return !q.ink;
      case 'exchangeCash': return p.cash !== q.cash;
      case 'exchangeLots': return best(s, p.i) != null || best(s, q.i) != null;
      case 'swap': { const a = cheap(s, p.i), b = best(s, q.i); return a != null && b != null && worth(b, s.lots[b].lv) > worth(a, s.lots[a].lv); }
    }
    return true;
  }
  const hirable = (k, q) => !HIRES[k].at && guarded(q) ? false : k === 'thief' ? q.cards.length > 0 : k === 'robber' ? q.cash >= 500 : k === 'spy' ? q.allies.length > 0 : k === 'flat' ? ['scooter', 'car'].includes(q.ride) && !q.lame : k === 'spike' ? q.ride === 'pink' && !q.lame : !q.stay && !(k === 'doctor' && q.seal);
  // 對人出的卡、請來的惡人：對方手上有「想得美」就先問他
  function aim(s, play) {
    s.play = play;
    if (!is(s.players[play.to], 'mazu') && s.players[play.to].cards.includes('nope')) s.ask = { i: play.to, k: 'nope', c: play.c, by: play.by };
    else strike(s);
  }
  // 機器娃娃踢得到的格子：前面幾格裡有陷阱、路人、歪神的
  const dirty = (s, p) => reach(p.pos, SWEEP).filter(t => s.drops[t] || s.hunt?.t === t || s.folk.some(x => x.t === t) || s.gods.some(g => g.t === t && GODS[g.k].bad));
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
    if (c === 'scooter') drive(s, p, c);
    if (c === 'worker') raise(s, arg, 0, 'worker');
    if (c === 'mart') { s.lots[arg].mart = true; ev(s, 'mart', { i: p.i, t: arg }); }
    if (c === 'grow') zone(arg).filter(x => s.lots[x].owner != null && s.lots[x].lv < 3).forEach(x => raise(s, x, 0, 'angel'));
    if (c === 'raze') { const ts = zone(arg).filter(x => s.lots[x].owner != null && !solid(s, x)), who = new Set(ts.map(x => s.lots[x].owner)); ts.forEach(x => flat(s, x, 'raze')); saved(s, zone(arg)); who.forEach(i => { if (i !== p.i) rage(s, i); }); }
    if (c === 'seize') { const ts = zone(arg).filter(x => theirs(s, p.i, x)), until = s.round + SHUT; ts.forEach(x => { s.lots[x].shut = until; }); ev(s, 'shut', { i: p.i, ts, until }); new Set(ts.map(x => s.lots[x].owner)).forEach(i => rage(s, i)); }
    if (c === 'rewind') { restore(s, s.past);
      ev(s, 'rewind', { i: p.i, to: structuredClone(s.past) }); return ask(s); }
    if (c === 'hike') { p.bloom = true; ev(s, 'bloom', { i: p.i }); }
    if (c === 'sleep') foes(s, p.i).filter(q => !q.stay).forEach(q => { if (is(q, 'mazu')) return perk(s, q.i, { g: 'mazu' }, '吹散了！'); q.seal = 'sleep'; ev(s, 'seal', { i: q.i, how: 'sleep' }); rage(s, q.i); });
    if (c === 'robo') {
      const ts = dirty(s, p);
      s.gods = s.gods.filter(g => !(GODS[g.k].bad && ts.includes(g.t))); s.folk = s.folk.filter(x => !ts.includes(x.t)); ts.forEach(t => { s.drops[t] = null; });
      ev(s, 'sweep', { i: p.i, ts }); if (ts.includes(s.hunt?.t)) banish(s);
    }
    if (c === 'god') { const free = GOOD.filter(k => !is(p, k)); bless(s, p.i, free[rand(s, free.length)]); }
    if (c === 'bwei') {
      const r = ['yes', 'yes', 'laugh', 'no'][rand(s, 4)];
      ev(s, 'bwei', { i: p.i, r });
      if (r === 'yes') gain(s, p.i, BWEI, 'bwei'); else if (r === 'laugh') draw(s, p.i);
    }
    if (c === 'share') even(s, live(s).map(q => q.i));
    if (CARDS[c].pick === 'player') return aim(s, { c, by: p.i, to: arg, k });
    ask(s);
  }
  const each = (s, two) => two[+(live(s).length > 4)];
  // 牛牛跑一整圈：中央大街加選好的那一圈，從自己站的地方出發再回來（人在另一圈，就先走最近的路過去）。只抓人，路上的東西都不碰。prey 照遇到的順序，n 是路上第幾步
  function lap(s, p, way) {
    const ring = [START]; do ring.push(next(ring.at(-1), way)); while (ring.at(-1) !== START); ring.pop();
    const gate = ring.includes(p.pos) ? p.pos : [START, FORK].sort((a, b) => M.far(p.pos, a) - M.far(p.pos, b))[0], k = ring.indexOf(gate);
    const path = [...M.route(p.pos, gate), ...ring.slice(k + 1), ...ring.slice(0, k + 1), ...M.route(gate, p.pos)];
    return { path, prey: foes(s, p.i).filter(q => !q.stay && path.includes(q.pos)).map(q => ({ i: q.i, n: path.indexOf(q.pos) })).sort((a, b) => a.n - b.n || a.i - b.i) };
  }
  function ult(s, arg) {
    const p = cur(s);
    const boost = combo(p);
    p.rage = 0;
    ev(s, 'ult', { i: p.i });
    switch (p.c) {
      case 'wen': {
        // 來賓只移位，不吃沿路事件或被迫付租。主持人自己正常落地。
        for (const q of foes(s, p.i)) {
          if (q.stay || q.pos === arg) continue;
          const path = M.route(q.pos, arg).slice(0, -1).slice(0, 3);   // 停在台下，不拉上台搶搭檔
          if (!path.length) continue;
          ev(s, 'crowd', { i: q.i, from: q.pos, path, t: path.at(-1), venue: arg });
          q.pos = path.at(-1);
        }
        if (boost) gain(s, p.i, boost.travel, 'extra');
        s.again = true;
        fly(s, p, arg, 'stage');
        return land(s);
      }
      case 'kai': if (boost) gain(s, p.i, boost.bonus, 'extra'); s.again = true; fly(s, p, nearGift(s, p)); return land(s);
      case 'ami': s.again = true; return go(s, ahead(p.pos, arg), side(arg));
      case 'niu': {
        const { path, prey } = lap(s, p, arg), run = (from, to) => ev(s, 'lap', { i: p.i, from: p.pos, path: path.slice(from, to), t: p.pos = path[to - 1] });
        let at = 0;
        for (const { i, n } of prey) {
          if (n >= at) run(at, at = n + 1);
          charge(s, i, each(s, RAM) + (boost?.bonus || 0), p.i, 'ram'); rage(s, i);
          if (halt(s)) break;
        }
        if (at < path.length) run(at, path.length);   // 最後一格就是出發的地方
      } break;
      case 'xian': s.spill = boost?.stack ?? 1; break;
      case 'geng': live(s).forEach(q => q === p ? tell(s, p, +(rand(s, boost?.odds ?? 3) > 0), p.i) : cast(s, q, p.i)); break;
      case 'xin': {
        const l = s.lots[arg], owner = s.players[l.owner];
        const left = role(p).rounds;
        l.wrap = { by: p.i, left };
        owner.film = WRAP;
        ev(s, 'wrap', { i: p.i, j: owner.i, t: arg, left });
        if (!foe(s, p.i, owner.i)) {   // 自己和隊友的房子都是免費加蓋
          if (l.lv === 3) { p.free++; ev(s, 'ticket', { i: p.i }); }
          else {
            const target = wrapLevel(s, l);
            while (l.lv < target) raise(s, arg);
          }
        }
      } break;
      case 'jing': foes(s, p.i).forEach(q => charge(s, q.i, each(s, FEE) + (boost?.bonus || 0), p.i, 'fee')); s.stamp = p.i; break;
      case 'qi': if (!p.free) { p.free++; ev(s, 'ticket', { i: p.i }); } foes(s, p.i).forEach(q => { charge(s, q.i, each(s, TIP) + (boost?.bonus || 0), p.i, 'tip'); slow(s, q, 1); }); break;
    }
    ask(s);
  }
  const wrapLevel = (s, l) => s.mode === 'quick' ? 3 : Math.min(3, l.lv + 1);
  // 快打比總資產，優先加蓋；其他模式更看重有機會收多少租金。平手照地圖順序。
  const wrapTarget = (s, i) => {
    let bestTile, bestValue = 0;
    for (const t of LOTS) {
      const l = s.lots[t];
      if (l.owner == null) continue;
      const value = !foe(s, i, l.owner) ? (l.lv < 3 ? cost(t, l.lv) * (s.mode === 'quick' ? 4 : 1) : 0)
        : l.wrap?.by === i ? 0 : rent(s, t);
      if (value > bestValue) { bestTile = t; bestValue = value; }
    }
    return bestTile;
  };

  // ===== 回合 =====
  const ask = s => { if (cur(s).stay) finish(s); else s.ask = { i: s.turn, k: 'turn' }; };   // 出的牌被媽祖丟回來，自己可能已經被抓走
  function snatch(s, p) {
    if (p.allies.length) {
      const c = p.allies.pop(), t = pickOf(s, vacant(s)) ?? START;
      putPod(s, c, t);
      return ev(s, 'snatch', { i: p.i, c, t, pod: s.pod[c] });
    }
    if (lose(s, p, 1, 'aunt')) return;
    ev(s, 'bad', { i: p.i, g: 'aunt', n: '咬了一口' });
    charge(s, p.i, 200, null, 'bad');
  }
  // 躺著或蹲著過一回合
  // 出院／出獄只有一條結算路徑。造型只選一次，傳送不會再觸發醫院商店。
  function discharge(s, p, bail = false) {
    const place = T[p.pos].id, a = { i: p.i, place, bail };
    if (place !== 'jail') {
      if (level(p, 'hospital') && SICK === 1) gain(s, p.i, 100, 'extra');
      if (level(p, 'clinic')) p.medals.run = 3;
    }
    if (p.medals) badge(s, p, 'release', { place });
    customize(s, p, a);
  }
  function customize(s, p, a) {
    const { i, place, bail } = a, n = HONORS[place] ? level(p, place) : 0;
    if (n >= 2 && (place === 'clinic' && !p.medals.color || place === 'jail' && !p.medals.tattoo))
      s.ask = { k: 'outfit', i, place, bail };
    else if (n === 3 && place !== 'hospital' && !p.medals[place + 'Print'])
      s.ask = { k: 'imprint', i, place, bail };
    else if (place !== 'jail' && level(p, 'clinic') === 3) s.ask = { k: 'portal', i };
    else if (bail) ask(s);
    else finish(s);
  }
  function sit(s, p) {
    const { k, rent: stayRent } = p.stay, left = --p.stay.left;
    if (!left) p.stay = null;
    s.woe = true; s.moved = 9;   // 躺著過的這回合，窮神不動手，也不算龜縮
    ev(s, 'stay', { i: p.i, where: k, left, ...(left && stayRent != null && { rent: stayRent }) });
    if (left) finish(s); else discharge(s, p);
  }
  // 逃院：逃掉了這回合照常走，沒逃掉就回去躺
  const escape = p => Object.assign(p, { stay: null, gown: GOWN, dress: null, hair: null });   // 換上病患服，身上的變裝和髮型就沒了；之後再被換裝、剪頭髮照樣看得到
  function flee(s, p) {
    const ok = rand(s, 100) < FLEE * 100;
    if (ok) escape(p);
    ev(s, 'flee', { i: p.i, ok });
    if (ok) rouse(s, p); else sit(s, p);
  }
  // 包膜每輪回本人少一輪，到期就撕掉
  const peel = (s, i) => {
    const link = s.players[i].heart;
    if (link?.anchor === i && link.until <= s.round) s.players[link.i].heart = s.players[i].heart = null;
    for (const l of s.lots) if (l.wrap?.by === i && !l.wrap.seal && --l.wrap.left <= 0) l.wrap = null; };
  function begin(s) {
    const p = cur(s);
    Object.assign(s, { assist: false, prayed: false, filmed: false, played: false, rolled: 0, bowls: 0, crush: false, asleep: false, spill: false, again: false, parade: false, back: false, woe: false, moved: 0, firstPlot: null, built: false, hush: null, bite: {}, extra: 0, dice: [] });
    p.bloom = false;
    if (p.dress && p.dress.left-- <= 0) p.dress = null;
    if (p.hair && p.hair.left-- <= 0) p.hair = null;
    if (p.gown) p.gown--;
    ev(s, 'turn', { i: p.i, round: s.round, plain: !p.dress, neat: !p.hair, gown: p.gown });
    if (s.stamp === p.i) s.stamp = null;
    peel(s, p.i);
    if (p.evil) { s.woe = true; s.ask = { i: p.i, k: 'evil', n: DICE }; return; }
    if (p.out) { s.woe = true; s.ask = { i: p.i, k: 'ghost' }; return; }
    if (p.stay) {
      if (p.stay.k === 'jail') { s.ask = { i: p.i, k: 'jail', fee: BAIL, left: p.stay.left }; return; }
      s.ask = { i: p.i, k: 'ward', left: p.stay.left }; return;
    }
    rouse(s, p);
  }
  // 沒被關著的人，擲骰子以前要結算的事。逃院成功的人也從這裡接著走
  function rouse(s, p) {
    if (s.gate != null) { charge(s, p.i, dues(s), null, 'gate'); if (s.bust != null) return finish(s); }
    if (p.fund) {   // 投資群組：漲五成或捲款，第三次一定捲
      if (++p.fund.age > 2 || rand(s, 3) === 0) { p.fund = null; ev(s, 'fund', { i: p.i, n: 0 }); rage(s, p.i); }
      else { p.fund.n = ten(p.fund.n * 1.5); ev(s, 'fund', { i: p.i, n: p.fund.n, age: p.fund.age }); }
    }
    if (p.god && !is(p, 'poor') && p.god.left-- <= 0) {   // 窮神鬧夠了才走，看 haunt
      const { k } = p.god;
      leave(s, p);
      if (k === 'death') { detain(s, p, 'hospital'); if (p.stay) return finish(s); }   // 擋掉了就照常走
    }
    if (p.bomb != null) {
      if (--p.bomb > 0) ev(s, 'bomb', { i: p.i, n: p.bomb, from: null });
      else { p.bomb = null; ev(s, 'boom', { i: p.i }); rage(s, p.i); burst(s, p.pos); if (p.stay) return finish(s); }
    }
    if (p.seal) { const how = p.seal; p.seal = null; ev(s, 'skip', { i: p.i, how }); return finish(s); }
    if (is(p, 'aunt')) snatch(s, p);
    if (is(p, 'monk')) { perk(s, p.i, { g: 'monk' }, '劫富濟貧！'); charge(s, foes(s, p.i).sort((a, b) => b.cash - a.cash)[0].i, ALMS, p.i, 'alms'); }
    if (p.medals?.run) { s.assist = true; p.medals.run--; badge(s, p, 'run'); }
    if (p.boost) { s.extra = p.boost; p.boost = 0; ev(s, 'boost', { i: p.i, n: 0 }); }
    if (p.ride === 'scooter') stalk(s, p);
    if (p.dream) { s.asleep = true; ev(s, 'dream', { i: p.i, n: --p.dream }); return roll(s); }
    ask(s);
  }
  // ===== 破產變鬼：破產的人從南天宮飄出來。照樣擲骰子，點數以內想停哪格就停哪格，不付過路費 =====
  // 停在人身上嚇他（同一招一輪裡不能對同一個人用兩次；媽祖身邊鬼不敢靠近）、停在房子鬧鬼、停在空格放鬼火。
  // 每次作怪拿怨氣，整到仇人拿兩點。集滿 GRUDGE 點：投胎（全場只有一個名額）或附身（那個人下一次擲骰，走到哪由鬼決定）
  const HELL = T.findIndex(x => x.id === 'wheel'), GRUDGE = 6, REBORN = CASH, BACKOFF = 3, FLOAT = 2;
  // 仇人：還在場上的人裡，這局拿走我最多現金的那位
  const nemesis = (s, p) => live(s).filter(q => q.i !== p.i && p.lost[q.i]).sort((a, b) => p.lost[b.i] - p.lost[a.i] || a.i - b.i)[0]?.i ?? null;
  function sour(s, p, j) { const n = j != null && nemesis(s, p) === j ? 2 : 1; p.grudge = Math.min(GRUDGE, p.grudge + n); ev(s, 'grudge', { i: p.i, n: p.grudge, add: n }); }
  // 停在 t 能做的事
  const spooky = (s, t) => [...spooks(s, t), ...(s.lots[t].owner != null && s.lots[t].haunt == null ? ['haunt'] : []), ...(s.lots[t].owner == null && bare(s, t) && empty(s, t) ? ['wisp'] : [])];
  function hover(s) {
    const p = cur(s), list = spooky(s, p.pos);
    if (list.length > 1 || list[0]?.startsWith('spook')) { s.ask = { i: p.i, k: 'spook', t: p.pos }; return; }
    if (list.length) return mischief(s, list[0]);
    ev(s, 'idle', { i: p.i }); finish(s);
  }
  function mischief(s, id) {
    const p = cur(s), t = p.pos, [k, x, y] = id.split(':');
    if (k === 'haunt') { const j = s.lots[t].owner; s.lots[t].haunt = p.i; ev(s, 'haunt', { i: p.i, j, t }); sour(s, p, j); }
    else if (k === 'wisp') { s.drops[t] = { k: 'wisp', by: p.i }; ev(s, 'drop', { i: p.i, t, what: 'wisp' }); sour(s, p); }
    else { const q = s.players[+y]; s.eek.push(x + ':' + y); ev(s, 'spook', { i: p.i, to: q.i, what: x, t }); SPOOKS[x].go(s, q); sour(s, p, q.i); }
    finish(s);
  }
  // 附身的人能把他帶去哪：點數以內，往前（路口兩邊都算）或往後
  const steers = (p, n) => strides(p, Array.from({ length: n }, (_, k) => k + 1));
  const lead = (s, p, n) => { s.ask = { i: p.hex, k: 'steer', to: steers(p, n) }; };   // 被附身：走到哪由鬼決定
  const SCARE = 200;
  const SPOOKS = {
    purse: { n: '摸走錢包', art: 'fx-bill', d: '$' + SCARE + ' 丟進獎金池', ok: q => q.cash > 0, go: (s, q) => charge(s, q.i, Math.min(SCARE, q.cash), null, 'ghost') },
    card:  { n: '藏一張牌', art: 'card-steal', d: '隨機弄丟一張', ok: q => q.cards.length > 0, go: (s, q) => lose(s, q, 1, 'ghost') },
    wall:  { n: '鬼打牆', art: 'fx-uturn', d: '下次擲骰倒著走', ok: q => !q.flip, go: (s, q) => { q.flip = true; ev(s, 'flip', { i: q.i }); } },
    imp:   { n: '叫魔神仔', art: 'god-imp', d: '牽他走到最倒楣的格子', ok: q => !is(q, 'imp') && !is(q, 'poor'), go: (s, q) => bless(s, q.i, 'imp') },
  };
  const spooks = (s, t) => live(s).filter(q => q.pos === t && !is(q, 'mazu')).flatMap(q => Object.keys(SPOOKS).filter(k => SPOOKS[k].ok(q) && !s.eek.includes(k + ':' + q.i)).map(k => 'spook:' + k + ':' + q.i));
  // ===== 群魔亂舞：露餡以後的壞人，還有兩個壞路人一起來的合體技。身分、天黑、公審在下面 =====
  // 露餡的壞人（p.evil）一回合：先問要不要花錢（evil），擲骰，選往前或往後（dir），停下來依序結算：另一個壞人、小弟、玩家、好神（fist）、房子（raid）
  const DICE = 2, MORE = 300, SKIN = 200, SLAM = 600, HEAD = 200, LOOP = 6, HURL = 6;   // 擲幾顆、加買一顆、重抽身分、大招多少錢；小弟補一下多少、魔神仔牽幾格以內、8+9 撞飛幾格
  const FAKE = 400;   // 假紅包騙走多少
  // 八種怪物：d 對一個人下手會怎樣；slam 大招的名字（跳到任何一位玩家身上，威力加倍，一局一次）；go 的 n 是加幾倍。act 是合體的時候他那一招的名字，mass 是對全場做的事，合體技就是兩個人的 mass 加在一起
  const EVILS = {
    punk:  { n: '8+9', art: 'npc-punk', d: '搶走 $500，再把他撞飛 ' + HURL + ' 格', act: '飆車掃街', all: '每人被搶 $100，再往後撞飛 3 格', mass: (s, p, all) => all.forEach(q => { grabCash(s, p, q, 100); if (!q.stay) fly(s, q, back(q.pos, 3), 'punk'); }), slam: '飆車堵人', go: (s, p, q, n) => { grabCash(s, p, q, 500 * n); if (!q.stay) fly(s, q, back(q.pos, HURL), 'punk'); } },
    poor:  { n: '窮神', art: 'god-poor', d: '讓他破財，現金少四分之一，最少 $200', act: '集體破財', all: '每人少 $200', mass: (s, p, all) => all.forEach(q => grabCash(s, p, q, 200)), slam: '登門討債', go: (s, p, q, n) => grabCash(s, p, q, Math.max(200, ten(q.cash / 4)) * n) },
    thief: { n: '扒手', art: 'npc-thief', d: '偷走兩張卡，一張變賣 $250。沒卡就摸走 $300', act: '摸遍全場', all: '每人被偷一張卡，沒卡就少 $150', mass: (s, p, all) => all.forEach(q => { if (lose(s, q, 1, 'evil')) pocket(s, p, 150, 'fence'); else grabCash(s, p, q, 150); }), slam: '貼身跟蹤', go: (s, p, q, n) => { const c = lose(s, q, 2 * n, 'evil'); if (c) pocket(s, p, c * 250, 'fence'); else grabCash(s, p, q, 300 * n); } },
    dog:   { n: '野狗', art: 'npc-dog', d: '咬進醫院，再叼走 $400', act: '狗群出動', all: '隨機咬一個人進醫院，叼走 $400', mass: (s, p, all) => { const q = pickOf(s, all.filter(x => !x.stay)); if (q) { grabCash(s, p, q, 400); detain(s, q, 'hospital'); } }, slam: '聞到肉味', go: (s, p, q, n) => { grabCash(s, p, q, 400 * n); if (!q.stay) detain(s, q, 'hospital'); } },
    imp:   { n: '魔神仔', art: 'god-imp', d: '牽他去 ' + LOOP + ' 格內過路費最貴的房子，過路費歸你', act: '大風吹', all: '每人少 $100，位置全部對調', mass: (s, p, all) => { const go = all.filter(q => !q.stay), at = go.map(q => q.pos); all.forEach(q => grabCash(s, p, q, 100)); if (go.length > 1) { const n = 1 + rand(s, go.length - 1); go.forEach((q, k) => { q.pos = at[(k + n) % at.length]; }); ev(s, 'swap', { at: s.players.map(x => x.pos) }); } }, slam: '半夜上門', go: (s, p, q, n) => {
      const fee = t => toll(s, q, t)?.fee || 0, t = around(q.pos, LOOP).sort((a, b) => fee(b) - fee(a) || a - b)[0], amt = fee(t);
      if (!amt || q.stay) return grabCash(s, p, q, 200 * n);   // 住院、坐牢的人牽不走
      if (t !== q.pos) { ev(s, 'fly', { i: q.i, from: q.pos, t, how: 'imp' }); q.pos = t; }
      grabCash(s, p, q, amt * n);
    } },
    devil: { n: '惡魔', art: 'god-devil', d: '拆掉他最貴的房子一層，那層多少錢蓋的就拿多少', act: '拆屋大隊', all: '全場最貴的房子被拆一層', mass: (s, p, all) => { const t = all.map(q => best(s, q.i)).filter(t => t != null && !solid(s, t)).sort((a, b) => worth(b, s.lots[b].lv) - worth(a, s.lots[a].lv) || a - b)[0]; if (t == null) all.forEach(q => grabCash(s, p, q, 100)); else scrap(s, p, t, 1, 1); }, slam: '從天而降', go: (s, p, q, n) => {
      const t = best(s, q.i); if (t == null) return grabCash(s, p, q, 200 * n);
      if (solid(s, t)) { saved(s, [t]); return; }
      scrap(s, p, t, n, 1);
    } },
    beggar: { n: '乞丐', art: 'npc-beggar', d: '抱著大腿討錢，$200 起跳，他每有一棟房子再多 $50', act: '跪哭全場', all: '每人少 $100，每有一棟房子再少 $50', mass: (s, p, all) => all.forEach(q => grabCash(s, p, q, 100 + 50 * mine(s, q.i).length)), slam: '沿路跪求', go: (s, p, q, n) => grabCash(s, p, q, (200 + 50 * mine(s, q.i).length) * n) },
    scam:  { n: '詐騙集團首腦', art: 'npc-scam', d: '騙走 $300，再擺一個假紅包，跟真的一模一樣', act: '紅包大放送', all: '每人少 $100，路上多三個假紅包', mass: (s, p, all) => { all.forEach(q => grabCash(s, p, q, 100)); for (let k = 0; k < 3; k++) plant(s, p); }, slam: '老師上門', go: (s, p, q, n) => { grabCash(s, p, q, 300 * n); plant(s, p); } },
  };
  // 兩個壞人湊在一起，看身分組成什麼團
  const GANGS = {
    'punk+poor': '討債集團', 'punk+thief': '飛車搶劫', 'punk+dog': '惡犬車隊', 'punk+imp': '鬼火車隊', 'punk+devil': '拆屋車隊',
    'poor+thief': '掏空公司', 'poor+dog': '窮途惡犬', 'poor+imp': '倒楣旅行團', 'poor+devil': '法拍大隊', 'thief+dog': '聲東擊西',
    'thief+imp': '鬼遮眼', 'thief+devil': '趁火打劫', 'dog+imp': '半夜狗吠', 'dog+devil': '地獄惡犬', 'imp+devil': '群魔亂舞',
    'punk+beggar': '碰瓷車隊', 'punk+scam': '車手集團', 'poor+beggar': '丐幫總舵', 'poor+scam': '吸金老鼠會', 'thief+beggar': '聲淚俱下', 'thief+scam': '詐欺雙俠',
    'dog+beggar': '流浪天團', 'dog+scam': '掛羊頭賣狗肉', 'imp+beggar': '鬼哭神號', 'imp+scam': '鬼話連篇', 'devil+beggar': '人間煉獄', 'devil+scam': '靈魂出賣', 'beggar+scam': '苦情詐騙',
  };
  const gangOf = (a, b) => GANGS[Object.keys(EVILS).filter(k => k === a || k === b).join('+')];
  const skins = s => Object.keys(EVILS).filter(k => !s.players.some(q => q.evil?.id === k));   // 一種怪物只能一個人當
  // p 是 null：路上跳出來的，不是露餡的壞人，搶走的現金進獎金池，變賣的東西沒有人拿
  const pocket = (s, p, amt, why) => { if (p) gain(s, p.i, amt, why); };
  const grabCash = (s, p, q, amt) => { if (q.cash) charge(s, q.i, Math.min(q.cash, amt), p ? p.i : null, p ? 'evil' : 'crime'); };   // 只搶現金，不逼人賣房子
  const plant = (s, p) => { const t = pickOf(s, vacant(s)); if (t != null) { s.fakes.push({ t, by: p?.i ?? null }); ev(s, 'plant', { t, by: p?.i ?? null }); } };   // 擺一個假紅包
  const rubble = (s, t, n, rate = .5) => { let amt = 0; for (let { lv } = s.lots[t]; n-- > 0 && lv > 0; lv--) amt += ten(cost(t, lv - 1) * rate); return amt; };   // 拆 n 層拿多少：造價的一半；惡魔對人下手時拿全額
  function scrap(s, p, t, n, rate) {
    const amt = rubble(s, t, n, rate);
    while (n-- > 0 && s.lots[t].owner != null) lower(s, t, 'evil');
    pocket(s, p, amt, 'scrap');
  }
  // 綁著好神就加倍，用掉就放祂走
  const force = p => p.evil.hold ? 2 : 1;
  // 媽祖、功德、江湖地位照樣擋得住
  const dodges = (s, q, id) => is(q, 'mazu') ? (perk(s, q.i, { g: 'mazu' }, '毫髮無傷！'), true) : pass(q, id) ? (badge(s, q, id, { t: q.pos }), true) : spare(s, q, 'evil');
  // 對一位玩家發動身分的招。小弟各補一下
  function maul(s, p, q, n = 1, gang = p.evil.gang) {
    const { id } = p.evil;
    ev(s, 'maul', { i: p.i, j: q.i, id, n, gang });
    const e = s.events.at(-1); e.safe = true;   // 擋下來了：畫面演撲空，不演得手
    if (dodges(s, q, id)) return;
    delete e.safe;
    EVILS[id].go(s, p, q, n);
    if (gang.length) grabCash(s, p, q, HEAD * gang.length);
    rage(s, q.i);
  }
  // 停下來會自己發生的事：合體、收小弟、整同一格的人。hit 是大招跳過去的時候
  function prey(s, p, slam = 1) {
    const t = p.pos, pal = evils(s).find(q => q !== p && q.pos === t), n = force(p) * slam, { gang } = p.evil;
    if (pal) { ev(s, 'gangup', { i: p.i, j: pal.i, a: p.evil.id, b: pal.evil.id, n: gangOf(p.evil.id, pal.evil.id) }); sweep(s, [[p, p.evil.id], [pal, pal.evil.id]]); }
    const mob = foes(s, p.i).filter(q => q.pos === t && !q.stay);
    mob.forEach(q => maul(s, p, q, n, gang));
    if (mob.length) Object.assign(p.evil, { hold: null, gang: [] });
    const g = s.gods.find(x => x.t === t && GODS[x.k].bad), f = s.folk.find(x => x.t === t);
    if (g) { s.gods = s.gods.filter(x => x !== g); p.evil.gang = [...p.evil.gang, 'god-' + g.k]; ev(s, 'enlist', { i: p.i, god: g.k, t }); }
    if (f && f.k !== 'cop') { s.folk = s.folk.filter(x => x !== f); p.evil.gang = [...p.evil.gang, f.k]; ev(s, 'enlist', { i: p.i, folk: f.k, t }); }
    if (f?.k === 'cop' && p.cash) { ev(s, 'nab', { i: p.i, t }); charge(s, p.i, Math.min(p.cash, FINE), null, 'fine'); }
  }
  const saint = (s, t) => s.gods.find(x => x.t === t && !GODS[x.k].bad);
  // 這棟房子能怎麼弄：小昕罩著的拆不掉，貼過封條的不用再貼
  const raids = (s, t) => { const l = s.lots[t]; return l.owner == null ? [] : [!solid(s, t) && 'smash', !l.wrap?.seal && 'tape'].filter(Boolean); };
  function lurk(s, slam) {
    const p = cur(s), was = s.events.length;
    prey(s, p, slam);
    const g = saint(s, p.pos);
    if (g?.k === 'mazu') { ev(s, 'scold', { i: p.i, t: p.pos }); smite(s, p); return raid(s); }   // 媽祖綁不走，惹到祂直接被教訓
    if (g) { s.ask = { i: p.i, k: 'fist', g: { k: g.k, big: g.big } }; return; }
    raid(s, s.events.length === was);
  }
  function raid(s, idle) {
    const p = cur(s), t = p.pos;
    if (raids(s, t).length) { s.ask = { i: p.i, k: 'raid', t }; return; }
    if (idle) ev(s, 'idle', { i: p.i });
    finish(s);
  }
  const smite = (s, p) => { if (p.cash) charge(s, p.i, Math.min(p.cash, Math.max(200, ten(p.cash * .3))), null, 'smite'); };
  // 神明不猜拳，跟好神一律擲骰子比大小：平手再擲一次；贏了綁走祂，輸了吐出三成贓款
  function fist(s) {
    const p = cur(s), { g } = s.ask, [x, y] = pairOf(s), beat = versus(x, y), win = beat ? beat > 0 : null;
    ev(s, 'fist', { i: p.i, god: g, x, y, win, t: p.pos });
    if (win == null) return;
    if (win) { s.gods = s.gods.filter(o => o.k !== g.k); p.evil.hold = g.k; }
    else smite(s, p);
    raid(s);
  }
  // 玩家停到壞人那格：搶回一半贓款
  function avenge(s, p) {
    if (!p.evil && !p.stay) for (const q of evils(s)) if (q.pos === p.pos && q.cash >= 10) { ev(s, 'justice', { i: p.i, j: q.i }); charge(s, q.i, ten(q.cash / 2), p.i, 'justice'); }
  }
  // 擲完能去哪：往前（遇到路口兩邊都算）或往後，一步一步走過去
  function strides(p, sums) {
    const to = [];
    for (const n of sums) for (const way of [0, 1, -1]) { const t = way < 0 ? back(p.pos, n) : end(p.pos, n, way); if (t !== p.pos && !to.some(x => x.t === t)) to.push({ t, n, way }); }
    return to;
  }
  function sneak(s, { n, way }) {
    const p = cur(s);
    while (n-- > 0) { p.pos = way < 0 ? prev(p.pos) : next(p.pos, way); ev(s, 'step', { i: p.i, t: p.pos }); }
    lurk(s);
  }
  // 兩個一起對全場動手：各做各的那一招。擋得住的人整招都沒事
  function sweep(s, crew) {
    const all = live(s).filter(q => !dodges(s, q, crew[0][1]));
    for (const [p, id] of crew) EVILS[id].mass(s, p, all.filter(q => !q.out));
    all.forEach(q => rage(s, q.i));
  }
  // ----- 身分：大富翁加狼人殺（Jeremy 2027-01-01 定案）-----
  // 秘密全部放在 s.wolf，不放在玩家身上：時光機只還原 SHOT_OF 列的東西，所以身分、黑錢、前科、判決都不會倒退。
  // wolf：n 發牌時幾個人（各種次數照這個算）、used 定罪幾次、held 上次公審在第幾輪、jinx[座號] 排隊等著找上門的人、log 發生過的事（by 是誰叫的，整局結束才給看）、picks 這次大家暗中選了什麼、trial 正在審的案子
  // who[座號]：r 身分、black 黑錢、bets 押中幾晚、saves 擋下幾次、acts 動手幾次、left 還能查（跟拍）幾次、last 上一晚找了誰、rec 有沒有前科、sued 告過人了、bot 電腦（公開的老百姓，不選也不投）、gone 上一晚人已經離開、notes 自己查到的
  const CALL = 6, DUO = 8, START_SUE = 4, GAP = 3, HEIR = 4;   // 幾次走路遇到一次壞路人、裡面幾次有一次是兩個一起來、第幾輪起能告人、兩次公審隔幾輪、剩幾輪（幾個人）以上才重新發牌
  const PAYS = { act: 400, acts: 3, bet: 100, save: 500, fine: 300, restart: 1000, tails: 3 };   // 整到人一次、整局幾次；押中一晚；擋下一次；投對拿、投錯罰；露餡後從多少開始；狗仔跟拍幾次
  const villains = n => n > 5 ? 2 : 1, lurking = n => n > 5 ? 150 : 100, checks = n => n > 6 ? 3 : 2, cap = n => n > 5 ? 2 : 1;   // 幾個壞人、沒被抓一晚多少黑錢、警察查幾次、中途最多定罪幾次
  const PARTS = {
    bad:    { n: '壞人', d: w => '晚上可以整一個人，他下次走路就會遇到壞路人。整局最多 ' + PAYS.acts + ' 次，得手一次黑錢 $' + PAYS.act + '。每過一晚沒被抓再拿 $' + lurking(w.n) + '。黑錢最後才算' },
    cop:    { n: '警察', d: w => '晚上可以查一個人有沒有前科，整局 ' + checks(w.n) + ' 次。壞人動過手就有前科，碰瓷仔本來就有' },
    jester: { n: '碰瓷仔', d: () => '想辦法讓大家判你有罪。成功的話，每個投有罪的人賠你 $' + PAYS.fine },
    folk:   { n: '老百姓', d: () => '晚上押誰是壞人，押對一晚最後多 $' + PAYS.bet + '。公審投對了拿 $' + PAYS.fine },
    pap:    { n: '狗仔', d: () => '晚上可以跟拍一個人，看他有沒有出門、去找誰，整局 ' + PAYS.tails + ' 次。警察和保鑣也會出門' },
    guard:  { n: '保鑣', d: () => '每晚保護一個人，不能保自己，也不能連兩晚保同一個。擋下壞人一次，最後多 $' + PAYS.save },
    chief:  { n: '里長', d: () => '公審投票，你一票算兩票' },
  };
  const DUTY = { bad: 'hit', cop: 'check', pap: 'tail', guard: 'save' };   // 每種身分晚上能做的事
  const SUES = 4, PLEAS = 4;   // 告人、喊冤各有幾句現成的話
  const seat = (r, o) => ({ r, black: 0, bets: 0, saves: 0, acts: 0, left: 0, last: null, rec: false, sued: false, bot: false, gone: false, notes: [], ...o });
  const hood = (s, k, o) => ev(s, k, { ...o, wolf: structuredClone(s.wolf) });   // 秘密有變動的事件都帶一份最新的，畫面重播直接照抄
  const veiled = s => s.wolf ? live(s).filter(p => !s.wolf.who[p.i].bot) : [];   // 還沒露餡的真人：能選、能投、能被懷疑的都是這些人
  const staying = s => veiled(s).map(p => p.i).filter(i => !s.wolf.who[i].gone);   // 人還在的。只有天黑才知道誰離開了，同一輪白天才走的算不到
  // 發身分。壞人提早被抓光會再發一次：人數照剩下的人算，之前查到的全部作廢，賺到的獎金留著。已經離開的人只當老百姓，不然剛發到壞人、天亮就露餡
  function seatRoles(s, again = false) {
    const w = s.wolf, left = staying(s), n = left.length, pull = list => list.splice(rand(s, list.length), 1)[0];
    for (const { i } of veiled(s)) if (w.who[i].gone) { const { bets, saves, sued } = w.who[i]; w.who[i] = seat('folk', { bets, saves, sued, gone: true }); }
    const deck = [...Array(villains(n)).fill('bad'), 'cop', 'jester'], pool = n > 5 ? ['pap', 'guard', 'chief', 'folk', 'folk'] : Array(n).fill('folk');
    while (deck.length < n) deck.push(pull(pool));
    Object.assign(w, { n, used: 0, picks: {}, trial: null, key: rand(s, 1e6), deals: w.deals + 1 });
    for (const r of deck) { const i = pull(left), { bets, saves, sued } = w.who[i]; w.who[i] = seat(r, { bets, saves, sued, rec: r === 'jester', left: r === 'cop' ? checks(n) : r === 'pap' ? PAYS.tails : 0 }); }
    hood(s, 'roles', { again });
  }
  function launch(s) {
    if (s.wolf) seatRoles(s);
    s.now = photo(s); begin(s);
  }
  // 走路突然跳出壞路人。真的路人和壞人叫來的走同一段程式：同樣的機率先抽完，再看有沒有人在排隊，圖、聲音、金額都一樣
  const BADS = ['dog', 'punk', 'beggar', 'thief', 'scam'];
  function ambush(s) {
    const p = cur(s), w = s.wolf; if (!w || p.stay || halt(s)) return;
    const odds = rand(s, CALL), pair = rand(s, DUO), by = w.jinx[p.i].shift() || null;
    if (!by && odds) return;
    const gang = by ? by.length > 1 : !pair, k = gang ? 'gang' : pickOf(s, BADS);
    if (gang) { const ids = Object.keys(EVILS), a = ids.splice(rand(s, ids.length), 1)[0], b = pickOf(s, ids); ev(s, 'gang', { j: p.i, a, b, n: gangOf(a, b) }); sweep(s, [[null, a], [null, b]]); }
    else pounce(s, p, k);
    w.log.push({ r: s.round, k: 'meet', j: p.i, what: k, by });
    for (const i of by || []) if (i !== p.i && w.who[i].r === 'bad' && !s.players[i].evil) w.who[i].black += PAYS.act;   // 整自己裝無辜沒有錢
    hood(s, 'wolf');   // 畫面上什麼都不演，兩種情況都要有這一筆
  }
  function pounce(s, p, k) {
    if (has(p, 'niu') && ROGUES.includes(k) && !pass(p, k)) return ev(s, 'npc', { i: p.i, what: k, t: p.pos, how: 'punch' });
    if (k !== 'scam') return bump(s, p, k);
    if (guarded(p)) return perk(s, p.i, { r: p.ride }, FOLKS[k].n + '閃開！');
    ev(s, 'fake', { i: p.i, t: p.pos, jump: true }); if (p.cash) charge(s, p.i, Math.min(p.cash, FAKE), null, 'crime'); rage(s, p.i);
  }
  // ----- 大家同時暗選：天黑（dark）、公審投票（jury）、最後公審（final）。規則一個一個收，畫面上是大家一起選 -----
  const JOINT = ['bet', 'rps', 'dark', 'jury', 'final'];
  const voters = (s, k = s.ask.k) => veiled(s).map(p => p.i).filter(i => k !== 'jury' || i !== s.wolf.trial.j);
  const pending = s => voters(s).filter(i => !(i in s.wolf.picks));   // 還沒選的人
  const poll = (s, k) => { s.wolf.picks = {}; s.ask = { k }; s.ask.i = pending(s)[0]; };
  function pick1(s, i, x, then) { s.wolf.picks[i] = x; const [j] = pending(s); if (j == null) return then(s); s.ask.i = j; hood(s, 'wolf'); }
  // 晚上能選什麼：自己的本事、押注（壞人不能押）、不動。idle 是暫離或沒選，gone 是人已經離開
  function nights(s, i) {
    const me = s.wolf.who[i], act = DUTY[me.r], was = me.last?.r === s.round - 1 ? me.last.j : null, near = veiled(s).map(p => p.i).filter(j => j !== i);
    const on = act === 'hit' ? me.acts < PAYS.acts ? live(s).map(p => p.i).filter(j => j !== was) : [] : act === 'save' ? live(s).map(p => p.i).filter(j => j !== i && j !== was) : act && me.left > 0 ? near : [];
    return [...on.map(j => act + ':' + j), ...(me.r === 'bad' ? [] : near.map(j => 'bet:' + j)), 'rest', 'idle', 'gone'].map(x => 'dark:' + x);
  }
  // 一輪走完，天黑。回傳 false：沒有壞人可抓了，直接下一輪
  function dusk(s) {
    if (!s.wolf) return false;
    if (!moles(s).length) { if (s.last - s.round < HEIR || staying(s).length < HEIR) return false; seatRoles(s, true); }
    ev(s, 'night', { round: s.round }); poll(s, 'dark'); return true;
  }
  // 天亮：每個人只知道自己查到的。at 每個座號一份，別人的畫面不能有任何動靜
  function dawn(s) {
    const w = s.wolf, { who } = w, got = s.players.map(() => null), act = i => w.picks[i]?.split(':')[0], on = i => +w.picks[i].split(':')[1], all = Object.keys(w.picks).map(Number), did = k => all.filter(i => act(i) === k);
    const safe = did('save'), called = {};
    for (const i of [...did('hit'), ...safe]) who[i].last = { j: on(i), r: s.round };
    for (const i of did('hit')) {
      const me = who[i], j = on(i), saver = safe.find(g => on(g) === j); me.acts++; me.rec = true;
      if (saver != null) { who[saver].saves++; got[saver] = { k: 'save', j }; w.log.push({ r: s.round, k: 'save', i: saver, j, by: [i] }); } else (called[j] ||= []).push(i);
    }
    for (const j in called) w.jinx[j].push(called[j]);   // 同一晚找同一個人，就是兩個一起來
    for (const i of all) who[i].gone = act(i) === 'gone';
    for (const i of did('check')) { who[i].left--; got[i] = { k: 'check', j: on(i), yes: who[on(i)].rec }; }
    for (const i of did('tail')) { const j = on(i), out = Object.values(DUTY).includes(act(j)); who[i].left--; got[i] = { k: 'tail', j, to: out ? on(j) : null }; }
    for (const i of did('bet')) if (moles(s).some(p => p.i === on(i))) who[i].bets++;
    for (const { i } of moles(s)) if (!['idle', 'gone'].includes(act(i))) who[i].black += lurking(w.n);
    got.forEach((x, i) => { if (x) who[i].notes.push({ r: s.round, ...x }); });
    const gone = did('gone'), cop = gone.find(i => who[i].r === 'cop'), can = rs => all.filter(i => rs.includes(who[i].r) && !gone.includes(i) && act(i) !== 'idle'), folks = can(['folk']), heir = cop != null && pickOf(s, folks.length ? folks : can(['pap', 'guard', 'chief']));
    if (heir != null && heir !== false) { who[cop].r = 'folk'; Object.assign(who[heir], { r: 'cop', left: checks(w.n) }); got[heir] = { k: 'heir' }; }   // 警察離開了，老百姓暗中接手；這局沒有老百姓就從狗仔、保鑣、里長裡挑
    w.picks = {};
    hood(s, 'dawn', { at: got });
    for (const i of gone) if (who[i].r === 'bad') expose(s, s.players[i], 'quit');
    morrow(s);
  }
  // ----- 公審 -----
  const sueable = (s, i) => { const w = s.wolf; return !!w && !w.who[i].bot && !w.who[i].sued && s.round >= START_SUE && s.round < s.last && s.round - w.held >= GAP && w.used < cap(w.n) && moles(s).length > 0 && veiled(s).length > 2; };
  function sue(s, j, line) {
    const w = s.wolf, { i } = cur(s);
    w.held = s.round; w.who[i].sued = true; w.trial = { i, j, line };
    hood(s, 'sue', { i, j, line }); s.ask = { i: j, k: 'plea' };
  }
  const weigh = (s, list) => list.reduce((n, i) => n + (s.wolf.who[i].r === 'chief' ? 2 : 1), 0);   // 里長一票算兩票
  const sort1 = s => x => Object.keys(s.wolf.picks).filter(i => s.wolf.picks[i] === x).map(Number);
  function verdict(s) {
    const w = s.wolf, { i, j } = w.trial, by = sort1(s), yes = by('1'), no = by('0'), n = [weigh(s, yes), weigh(s, no)], guilty = yes.length > 1 && n[0] > n[1];   // 暫離的人（x）不算；沒投算放過
    w.picks = {}; w.trial = null; w.log.push({ r: s.round, k: 'sue', i, j, yes, no, n, guilty });
    hood(s, 'poll', { i, j, yes, no, n, guilty });   // n 是里長算兩票以後的票數，畫面寫的要跟判決對得上
    if (guilty) convict(s, j, yes);
    ask(s);
  }
  // 最後公審：每人選一個，票最多而且至少兩個人投的那位定罪，平手就沒有
  function ballot(s) {
    const w = s.wolf, by = sort1(s), box = veiled(s).map(p => ({ j: p.i, yes: by(String(p.i)) })).filter(x => x.yes.length).map(x => ({ ...x, n: weigh(s, x.yes) })).sort((a, b) => b.n - a.n), [a, b] = box;
    const hit = a && a.yes.length > 1 && a.n !== b?.n ? a : null, gone = by('gone');
    w.picks = {}; w.log.push({ r: s.round, k: 'final', j: hit?.j ?? null, box });
    hood(s, 'ballot', { j: hit?.j ?? null, box });
    if (hit) convict(s, hit.j, hit.yes);
    for (const i of gone) if (w.who[i].r === 'bad' && !s.players[i].evil) expose(s, s.players[i], 'quit');   // 最後一輪才跑掉的也算被抓
    reckon(s);
  }
  function convict(s, j, yes) {
    const w = s.wolf, me = w.who[j], q = s.players[j]; w.used++; s.past = s.now = null;   // 判決的錢不能倒流
    if (me.r === 'bad') { const bag = me.black; expose(s, q, 'caught'); for (const i of yes) gain(s, i, PAYS.fine + ten(bag / yes.length), 'bounty'); return; }
    if (me.r === 'jester') { me.r = 'folk'; me.outed = true; hood(s, 'jester', { i: j, yes }); for (const i of yes) charge(s, i, PAYS.fine, j, 'jest'); return; }
    me.fair = true; hood(s, 'wronged', { i: j, yes });   // 只說他是好人，不說是什麼身分
    for (const i of [...yes, j]) charge(s, i, PAYS.fine, null, 'sorry');
  }
  // 露餡：房子、現金、卡片全部充公，黑錢也沒了，從此光明正大當壞人。how：caught 被判有罪、self 自己現身、quit 人離開了。變成哪一種現在才抽
  function unmask(v, p, e) { const { pos } = p; bury(v, p); Object.assign(p, { out: null, god: null, pos, cash: PAYS.restart, evil: { id: e.id, gang: [], hold: null, slam: true } }); v.pot += e.pot; }
  function expose(s, p, how) {
    const e = { i: p.i, id: pickOf(s, skins(s)), how, pot: p.cash }; s.wolf.who[p.i].black = 0;
    hood(s, 'expose', e); unmask(s, p, e); s.past = s.now = null;   // 不能倒流，不然又藏回去
  }
  // 最後一輪走完：該審的審完才翻牌，黑錢、押注、保鑣的獎金這時才加上去
  function curtain(s) {
    const w = s.wolf; if (!w) return close(s, s.mins ? 'time' : 'last');
    if (moles(s).length && veiled(s).length > 2 && !(w.n === 4 && w.used)) { ev(s, 'assize', {}); return poll(s, 'final'); }   // 四個人整局只有一次定罪
    reckon(s);
  }
  const bonuses = w => w.who.map((x, i) => ({ i, black: x.black, bets: x.bets * PAYS.bet, saves: x.saves * PAYS.save })).map(x => ({ ...x, add: x.black + x.bets + x.saves }));
  function reckon(s) { const at = bonuses(s.wolf); for (const x of at) s.players[x.i].cash += x.add; ev(s, 'reckon', { at }); close(s, 'last'); }
  // 房子還給銀行，身上的東西全部放掉。畫面重播也用這一份
  function bury(s, p, round = s.round) {
    const i = p.i;
    p.out = { round, total: total(s, i) };
    for (const t of mine(s, i)) s.lots[t] = { owner: null, lv: 0, wrap: null };
    for (const l of s.lots) if (l.wrap?.by === i) l.wrap = null;
    s.drops = s.drops.map(d => d?.by === i ? null : d);
    if (p.heart) s.players[p.heart.i].heart = p.heart = null;
    part(s, i);
    if (p.allies.length) s.bag.unshift(...p.allies);
    if (s.stamp === i) s.stamp = null;
    if (s.hunt?.bait === i) s.hunt.bait = null;
    Object.assign(p, { cash: 0, cards: [], rage: 0, allies: [], free: 0, slow: 0, bloom: false, merit: 0, bomb: null, seal: null, stay: null, ride: null, lame: false, boost: 0, flip: false, dream: 0, film: 0, vice: null, gown: 0, hex: null, grudge: 0, fund: null, dress: null, hair: null, poop: false, ink: null, pos: HELL });
    if (!is(p, 'poor')) p.god = null;   // 窮神會自己跳下來找下一個，見 oust
  }
  const GATE = 200, dues = s => s.gate == null ? 0 : GATE * (s.round - s.gate + 1);   // 普渡金：鬼門開了幾輪就幾個 $200
  function fall(s, p) {
    s.gate ??= s.round;
    ev(s, 'out', { i: p.i, left: live(s).length - 1, round: s.round }); bury(s, p);
    if (is(p, 'poor')) oust(s, p);
    track(s);
    s.past = s.now = null;   // 不能倒流，不然出局的人會活過來。投胎也一樣，倒回去又變成鬼
  }
  // 有人破產：變成鬼，其他人繼續。同時破產的一起出局，全倒就留最後一個。回傳 true 是只剩一個人，比完了
  const reborn = p => Object.assign(p, { out: null, cash: REBORN, grudge: 0 });
  function sink(s) {
    if (s.bust == null || !MODES[s.mode].knock) return false;
    for (const i of s.broke) if (!s.players[i].out && live(s).length > 1) fall(s, s.players[i]);
    s.bust = null; s.broke = [];
    if (cur(s).out) Object.assign(s, { again: false, firstPlot: null });
    if (live(s).length > 1) return false;
    close(s, 'knock'); return true;
  }
  // 比完了：冠軍先幫最後一名挑造型。why：為什麼結束
  function close(s, why) {
    s.why = why;   // 先寫原因，名次才看得到誰是壞人
    const r = board(s), i = r[0].i, to = r.at(-1).i;
    s.ask = { i, k: 'crown', to }; ev(s, 'final', { i, to, why });   // why 留在狀態裡：斷線回來、重看結算，寫的都是同一個原因
  }
  // 有人破產或達標就收工。每個人走完算一次，換輪的新聞發完錢再算一次
  function done(s) {
    if (sink(s)) return 'knock';
    const why = s.bust != null ? 'bust' : rank(s)[0].total >= MODES[s.mode].goal && 'goal';
    if (why) close(s, why);
    return why;
  }
  function finish(s) {
    if (done(s)) return;
    if (s.again && !cur(s).stay) { s.again = false; return ask(s); }
    if (!s.woe && is(cur(s), 'poor') && !cur(s).stay) { s.woe = true; haunt(s, cur(s)); if (done(s)) return; }
    // 落點和事件都結算後才問一次，不取代原本的停格互動。停在景點不問：一格只做一件事，這次機會留到下次。
    const p = cur(s), t = s.firstPlot;
    if (t != null && !s.offered.includes(p.i) && !p.stay && !s.built && !s.asleep && s.ask.k !== 'lot' && kind(p.pos) !== 'sight' &&
        s.lots[t].owner == null && !mine(s, p.i).length && p.cash >= cost(t, 0)) {
      s.offered.push(p.i);
      s.ask = { i: p.i, k: 'lot', t, fee: cost(t, 0), lv: 0, passed: true };
      return;
    }
    note(s, cur(s)); track(s);   // 每個人走完，窮神都重看一次要追誰
    if (++s.turn === s.players.length || s.players[s.turn].late === s.round) {   // 這一輪才中途加入的人都排在最後面，下一輪才輪到他們
      s.turn = 0;
      if (s.round === s.last) return curtain(s);
      if (dusk(s)) return;
      return morrow(s);
    }
    begin(s);
  }
  // 換下一輪
  function morrow(s) {
    prowl(s);
    s.round++; s.eek = [];
    for (const r of s.roam) r.t = pickOf(s, [1, 2, 3].flatMap(n => [0, 1].map(w => end(r.t, n, w))).filter(t => bare(s, t) && empty(s, t))) ?? r.t;   // 球每輪往前滾一到三格，避開有人、有東西的格子：要自己停在那格才算
    rolls(s);
    fillPods(s);
    const old = s.folk.shift();   // 路人每輪換一個，剩下的留在原地
    if (old) ev(s, 'folk', { at: s.folk.map(x => ({ ...x })) });
    fillGods(s);
    const poor = s.round >= s.due && !MODES[s.mode].evil && !s.hunt && !s.players.some(p => is(p, 'poor')); if (poor) descend(s);
    s.past = s.now; s.now = photo(s);   // 剛有人出局就沒有照片可以倒流，看 fall
    if (!poor) bulletin(s);   // 窮神登場的那一輪不播新聞，舞台留給他
    if (done(s)) return;
    begin(s);
  }
  const distance = (s, n) => Math.max(1, n + Number(s.assist) - Number(!!s.filmed));
  // n：擲幾顆。有坐騎的人可以少擲幾顆，比較好控制要停在哪
  function roll(s, n = throws(s, cur(s))) {
    const p = cur(s);
    if (!s.rolled) {
      s.filmed = !!p.film;
      if (s.filmed) p.film--;
    }
    if (!s.rolled) { s.back = !!p.flip; p.flip = false; }   // 重擲的時候方向不變
    const meat = smell(s, p), led = meat == null && is(p, 'imp') ? doom(s, p, n) : null;
    if (led) perk(s, p.i, { g: 'imp' }, '鬼牽扣扣行～');
    if (p.slow) { p.slow--; s.dice = [1]; ev(s, 'dice', { i: p.i, d: [1], slow: true, assist: s.assist, filmed: s.filmed, film: p.film, steps: distance(s, 1) }); return p.hex != null ? lead(s, p, distance(s, 1)) : go(s, distance(s, 1), led?.way); }
    if (is(p, 'prince') && n === throws(s, p)) perk(s, p.i, { g: 'prince' }, '多一顆！');
    s.dice = led ? split(s, led.sum, n) : Array.from({ length: n }, () => 1 + rand(s, 6));
    const n1 = distance(s, sum(s.dice));
    ev(s, 'dice', { i: p.i, d: s.dice, assist: s.assist, filmed: s.filmed, film: p.film, steps: n1 });
    if (p.hex != null) return lead(s, p, n1);
    if (meat != null) { s.prayed = true; ev(s, 'rush', { i: p.i, t: meat }); return go(s, ahead(p.pos, meat), side(meat)); }   // 野豬聞到肉，不管擲幾點都衝過去，路過廟口也不停
    const stops = k => s.back ? [back(p.pos, k)] : ends(p.pos, k);
    if (!s.asleep && !led) {   // 夢遊、被魔神仔牽著走的人沒得選
      if (has(p, 'ami') && s.rolled < (combo(p)?.rerolls ?? 1)) { s.rolled++; s.ask = { i: p.i, k: 'dice', to: stops(n1) }; return; }
      if (has(p, 'wen')) { s.ask = { i: p.i, k: 'step', n: n1, to: Array.from({ length: 1 + (combo(p)?.steps ?? 1) }, (_, k) => stops(n1 + k)) }; return; }
    }
    go(s, n1, led?.way);
  }
  // 魔神仔牽路：擲得到的點數和路口兩邊都先試走一遍（走路、停下來碰到的人和東西、免不免過路費，都用同一套規則），挑走完處境最慘的那一種；一樣慘就走近的
  function doom(s, p, n) {
    const all = [];
    for (let sum = p.slow ? 1 : n; sum <= (p.slow ? 1 : n * 6); sum++) for (const way of s.back ? [0] : [0, 1]) {
      const c = structuredClone({ ...s, past: null, now: null, events: [] }), q = c.players[p.i];
      stride(c, distance(s, sum), way, true);
      if (!q.stay) rest(c, q);
      const spared = !q.stay && toll(c, q, q.pos) && dodge(c, q, q.pos);
      all.push({ sum, way, v: plight(c, q) + (q.stay || spared ? 0 : ground(c, q, q.pos)) });   // 碰到的人 rest 已經算完，不能再用 value 加一次
    }
    return all.reduce((a, b) => b.v < a.v ? b : a);
  }
  // 一個人現在的處境折成錢。甩掉魔神仔只多算 1 元：一樣慘的時候牠寧可繼續跟著你，又不會為了跟著你放過更慘的地方
  const plight = (s, p) => total(s, p.i) + p.cards.length * 200 + p.allies.length * 200 + diceOf(p) * 400 - (p.bomb != null ? 800 : 0) - (p.stay ? 800 : 0) + (!p.god ? 1 : is(p, 'imp') ? 0 : is(p, 'poor') ? -800 : cursed(p) ? -300 : 500);
  // 總點數拆成一顆一顆骰子
  const split = (s, sum, n) => Array.from({ length: n }, (_, k) => {
    const rest = n - k - 1, lo = Math.max(1, sum - rest * 6), d = lo + rand(s, Math.min(6, sum - rest) - lo + 1);
    sum -= d; return d;
  });
  const back = (t, n) => { while (n-- > 0) t = prev(t); return t; };
  const throws = (s, p) => p.slow ? 1 : Math.min(MOST, (s.spill ? 3 : Math.max(s.crush && p.i === s.turn ? 2 : 1, diceOf(p))) + is(p, 'prince') + (p.i === s.turn ? s.extra : 0));   // 這回合擲幾顆

  // 開新的一局，先讓房主（第一位）挑玩法
  // ===== 中途加入（Jeremy 2026-12-31）：開新角色是清單裡的一步 'join:角色'，每台照同樣順序算才會一樣。接手電腦的角色只是換人坐，不用動規則 =====
  const SEATS = 8, LATE = 3, STAKE = CASH / 2;   // 最多幾個人；有輪數的玩法最後幾輪不收新角色；本錢最少給多少，不然最後一名快破產時一進來就輸
  const rookie = (c, i, cash) => ({ i, c, cash, pos: START, cards: [], rage: 0, allies: [], free: 0, slow: 0, bloom: false, merit: 0, gave: 0, god: null, bomb: null, seal: null, stay: null, ride: null, lame: false, boost: 0, flip: false, dream: 0, pal: null, dress: null, alias: null, hair: null, poop: false, ink: null, gown: 0, lost: {}, grudge: 0, hex: null, lag: 9, spree: 0, vice: null, team: null, evil: null, fund: null });
  // 現在還能開哪些角色。猜拳、頒獎時先不收
  const guests = s => [...JOINT, 'plea', 'crown', 'over'].includes(s.ask.k) || s.players.length >= SEATS || s.last && s.round > s.last - LATE || s.gate != null ? [] : COLLEAGUES.filter(c => !s.players.some(p => p.c === c));
  const stake = s => Math.max(STAKE, Math.min(...live(s).map(p => total(s, p.i))));   // 本錢＝目前最後一名的總資產
  // 計時局的時間由房主的手機算（規則裡沒有時鐘），到了就在清單寫一步 'bell'：這一輪變成最後一輪。跟 'join' 一樣不算任何人的決定
  const rings = s => !!s.mins && !s.last && !['mode', 'bet', 'rps', 'crown', 'over'].includes(s.ask.k);
  function admit(s, c) {
    const p = rookie(c, s.players.length, stake(s)), n = s.events.length;
    if (s.ask.k !== 'mode') p.late = s.round;   // 還在挑玩法，就當成一開始就在
    if (s.players[0].team != null) { const [a, b] = [0, 1].map(k => squad(s, k).length), [x, y] = sides(s); p.team = +(a > b || a === b && x > y); }   // 補到人少的那隊；一樣多就補到比較窮的
    s.players.push(p); if (s.wolf) { s.wolf.who.push(seat('folk')); s.wolf.jinx.push([]); }   // 中途加入的固定是老百姓
    draw(s, p.i); draw(s, p.i); s.events.length = n;
    for (const was of [s.past, s.now]) was?.players.push(structuredClone(p));   // 時光倒流用的舊照片也要有他，不然倒回去人就不見了
    ev(s, 'join', { i: p.i, p: structuredClone(p) });
  }
  function open(chars, seed) {
    const s = { v: 21, wolf: null, fakes: [], mins: null, gate: null, eek: [], broke: [], reborn: false, hush: null, pot: 0, alms: 0, offered: [], mode: 'quick', last: null, bust: null, gifts: [], gods: [], hunt: null, due: COMES, folk: [], rng: seed >>> 0, round: 1, turn: 0, forms: [], why: null, drops: Array(N).fill(null), stamp: null, hot: null, told: [], duel: null, play: null, browse: null, events: [],
      lots: T.map(() => ({ owner: null, lv: 0, wrap: null })), roam: [],
      players: chars.map((c, i) => rookie(c, i, CASH)) };
    s.pod = {}; s.bag = [];   // 搭檔裝在球裡，踩到才知道是誰。每局重新排順序，看顏色猜不到
    for (const left = [...COLLEAGUES]; left.length;) s.bag.push(left.splice(rand(s, left.length), 1)[0]);
    fillPods(s);
    s.players.forEach(p => { draw(s, p.i); draw(s, p.i); });
    for (const w of [0, 1]) newGift(s, w, START);
    fillGods(s);
    s.past = null; s.now = photo(s);
    s.events = [];
    s.ask = { i: 0, k: 'mode' };
    return s;
  }
  // arg：計時局是幾分鐘，分隊對抗是每個座號哪一隊（0 紅 1 藍，例如 '0110'），群魔亂舞是哪些座號是電腦（1 是公開的老百姓電腦；沒寫就是練習局，電腦也拿身分）
  const splits = n => Array.from({ length: 2 ** n }, (_, k) => k.toString(2).padStart(n, '0')).filter(x => Math.abs(2 * [...x].filter(c => c === '1').length - n) < 2);
  const robots = n => Array.from({ length: 2 ** n - 1 }, (_, k) => (k + 1).toString(2).padStart(n, '0')).filter(x => [...x].filter(c => c === '0').length >= MODES.evil.evil);
  const setMode = (s, mode, arg) => { const mins = MODES[mode].mins ? +arg || MODES[mode].mins[0] : null, teams = MODES[mode].team && arg; s.mode = mode; s.last = rounds(mode, s.players.length); s.mins = mins; for (const p of s.players) { p.cash = MODES[mode].cash || CASH; p.team = MODES[mode].team ? +(teams ? teams[p.i] : p.i % 2) : null; if (MODES[mode].evil) p.cards = p.cards.map(c => usable(s, c) ? c : 'bwei'); } s.wolf = MODES[mode].evil ? { n: 0, used: 0, held: -9, deals: 0, key: 0, jinx: s.players.map(() => []), log: [], picks: {}, trial: null, who: s.players.map(p => seat('folk', { bot: arg?.[p.i] === '1' })) } : null; if (s.wolf) s.folk = s.folk.filter(x => !BADS.includes(x.k)); s.now = photo(s); };   // 照片要在分好隊、發完錢
  const create = (chars, seed, mode = 'quick') => { const s = open(chars, seed); setMode(s, mode); launch(s); return s; };   // 玩法已經挑好的一局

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
      case 'pond': return foes(s, p.i).map(q => 'bind:' + q.i);
      case 'wheel': return ['spin'];
      case 'spring': return a.again ? ['wish', 'enough'] : ['wish'];
      case 'merit': return [0, ...ALMSBOX.filter(n => p.cash >= n && p.merit + n / PIETY <= MERITS)].map(n => 'alms:' + n);
      case 'outfit': return (a.place === 'jail' ? ['cat', 'dog'] : ['gold', 'pink']).map(k => 'outfit:' + k);
      case 'imprint': return ['imprint:~~讚', 'imprint:~~錢', 'imprint:~~卍', 'imprint:~~♥'];
      case 'portal': return HOSPITALS.map(t => 'portal:' + t);
      case 'mode': return Object.entries(MODES).flatMap(([k, m]) => m.mins ? m.mins.map(n => 'mode:' + k + ':' + n) : m.team ? s.players.length < m.team ? [] : splits(s.players.length).map(x => 'mode:' + k + ':' + x) : m.evil ? s.players.length < m.evil ? [] : ['mode:' + k, ...robots(s.players.length).map(x => 'mode:' + k + ':' + x)] : 'mode:' + k);
      case 'scam': return ['nah', 'invest'];
      case 'dark': return nights(s, a.i);
      case 'plea': return [...Array.from({ length: PLEAS }, (_, n) => 'plea:' + n), 'plea:mum'];
      case 'jury': return ['jury:1', 'jury:0', 'jury:x'];
      case 'final': return [...voters(s).filter(j => j !== a.i).map(j => 'final:' + j), 'final:x', 'final:gone'];
      case 'evil': return ['prowl', ...(a.n === DICE && p.cash >= MORE ? ['die'] : []), ...(p.cash >= SKIN ? ['skin'] : []), ...(p.evil.slam && p.cash >= SLAM ? foes(s, p.i).filter(q => !q.stay).map(q => 'slam:' + q.i) : [])];
      case 'dir': return a.to.map(x => 'dir:' + x.t);
      case 'fist': return ['fist'];
      case 'raid': return raids(s, a.t);
      case 'ghost': return ['float', ...(p.grudge >= GRUDGE ? [...(s.reborn ? [] : ['rebirth']), ...live(s).filter(q => !is(q, 'mazu') && q.hex == null).map(q => 'hex:' + q.i)] : [])];
      case 'drift': return a.to.map(t => 'drift:' + t);
      case 'spook': return spooky(s, a.t);
      case 'steer': return a.to.map(x => 'steer:' + x.t);
      case 'crown': return LOOKS[s.players[a.to].c].map((_, n) => 'crown:' + n);
      case 'stylist': return live(s).flatMap(q => LOOKS[q.c].map((_, n) => 'look:' + q.i + ':' + n));
      case 'seer': return live(s).flatMap(q => ['cast:' + q.i, ...(p.cash >= SEER ? ['bribe:' + q.i + ':0', 'bribe:' + q.i + ':4'] : [])]);
      case 'dice': return ['keep', 'again'];
      case 'step': return a.to.map((_, k) => 'step:' + k);
      case 'way': return ['way:0', 'way:1'];
      case 'spot': return ['leave', ...deals(s, p, a)];
      case 'lot': return ['skip', 'build'];
      case 'toll': return ['pay', 'duel', 'duel:dice', ...(p.cards.includes('free') ? ['free'] : []), ...(p.cards.includes('treat') ? foes(s, a.i).filter(q => q.i !== a.to && q.i !== holder(s.lots[a.t])).map(q => 'treat:' + q.i) : [])];
      case 'greed': return ['stop', 'more'];
      case 'prank': return [...a.names.map((_, n) => 'name:' + n), ...HAIRS.map((_, n) => 'hair:' + n), ...(s.players[a.to].poop ? [] : ['poop']), ...(s.players[a.to].ink ? [] : DOODLES.map((_, n) => 'ink:' + n))].filter(id => !a.only || id.split(':')[0] === a.only).concat(a.only ? 'cancel' : []);
      case 'jail': return ['sit', ...(p.cash >= a.fee ? ['bail'] : [])];
      case 'ward': return ['sit', 'flee'];
      case 'nope': return ['nope', 'take'];
      case 'pick': return ['pick:0', 'pick:1'];
      case 'ring': return Array.from({ length: a.row.length * 2 + 1 }, (_, k) => 'ring:' + k);
      case 'fish': return ['scoop', ...(a.n ? ['net'] : [])];
      case 'bet': return ['bet:' + s.duel.a, 'bet:' + s.duel.b, 'bet:pass'];
      case 'rps': return ['rps:0', 'rps:1', 'rps:2', ...(s.duel.court && a.i === s.duel.b ? ['rps:dice', 'rps:pass'] : [])];
      case 'court': {
        const up = foes(s, a.i).filter(q => !q.stay);
        if (!up.length) return ['court:acquit'];
        return up.flatMap(q => ['court:acquit:' + q.i,
          ...Object.keys(COURT_CASES.jail).map(c => 'court:jail:' + q.i + ':' + c),
          ...['hospital', 'clinic'].flatMap(h => Object.keys(COURT_CASES.hospital).map(c => 'court:' + h + ':' + q.i + ':' + c))]);
      }
    }
    const list = ['roll', ...(p.slow ? [] : Array.from({ length: throws(s, p) - 1 }, (_, k) => 'roll:' + (k + 1)))];   // roll 是全部一起擲
    if (p.rage >= RAGE) {
      if (p.c === 'wen') T.forEach((_, t) => { if (t !== p.pos) list.push('ult:' + t); });
      else if (p.c === 'ami') reach(p.pos, combo(p)?.range ?? 12).forEach(t => list.push('ult:' + t));
      else if (p.c === 'niu') list.push('ult:0', 'ult:1');
      else if (p.c === 'xin') LOTS.forEach(t => { if (s.lots[t].owner != null) list.push('ult:' + t); });
      else list.push('ult');
    }
    if (!s.played) for (const c of new Set(p.cards)) {
      if (c === 'pit') { if (bare(s, p.pos) && empty(s, p.pos, p)) list.push('card:pit'); }
      else if (['share', 'god', 'bwei', 'sleep', 'dozer'].includes(c)) list.push('card:' + c);
      else if (c === 'hike') { if (!p.bloom && mine(s, p.i).length) list.push('card:hike'); }
      else if (c === 'scooter') { if (beats(p, c)) list.push('card:scooter'); }
      else if (c === 'robo') { if (dirty(s, p).length) list.push('card:robo'); }
      else if (c === 'rewind') { if (s.past) list.push('card:rewind'); }
      else if (c === 'buyout' || c === 'auction') { if (theirs(s, p.i, p.pos) && (c === 'auction' || p.cash >= worth(p.pos, s.lots[p.pos].lv))) list.push('card:' + c); }
      else if (c === 'cone' || c === 'mine') around(p.pos, 6).filter(t => bare(s, t) && empty(s, t)).forEach(t => list.push('card:' + c + ':' + t));
      else if (SITES[c]) LOTS.filter(t => SITES[c](s, p.i, t)).forEach(t => list.push('card:' + c + ':' + t));
      else if (c === 'warp') for (const q of live(s)) { if (!q.stay) T.forEach((_, t) => { if (t !== q.pos) list.push('card:warp:' + q.i + ':' + t); }); }
      else if (c === 'dice') reach(p.pos, 6).forEach(t => list.push('card:dice:' + t));
      else if (CARDS[c].pick) for (const q of CARDS[c].self ? live(s) : foes(s, p.i)) if (target(s, p, c, q)) list.push(...(c === 'dress' ? LOOKS[q.c].map((_, n) => 'card:dress:' + q.i + ':' + n) : c === 'ink' ? DOODLES.map((_, n) => 'card:ink:' + q.i + ':' + n) : ['card:' + c + ':' + q.i]));
    }
    if (p.fund) list.push('cashout');
    if (s.wolf?.who[p.i].r === 'bad') list.push('reveal');
    if (sueable(s, p.i)) for (const j of veiled(s).map(q => q.i).filter(j => j !== p.i)) for (let n = 0; n < SUES; n++) list.push('sue:' + j + ':' + n);
    if (s.round >= MODES[s.mode].yield) list.push('yield');
    return list;
  }

  // 自己畫的塗鴉、自己打的名字不可能列在清單上：格式對，就當成第一個選項來查
  const PRINT_MAX = 800;
  const printOK = id => {
    if (id.length > PRINT_MAX || !/^imprint:~[a-zA-Z0-9.]*~[\u3400-\u9fff♥A-Za-z0-9]{0,4}$/u.test(id)) return false;
    const ink = id.split('~')[1];
    return !ink || ink.split('.').every(t => /^[0126]2(?:[a-zA-Z0-9]{2})+$/.test(t));
  };
  const aside = id => id === 'bell' || id.startsWith('join:') || id.startsWith('man:');   // 不是誰的決定：有人加入、時間到、真人接手電腦的位子
  const can = (s, id) => id === 'bell' ? rings(s) : id.startsWith('man:') ? !!s.wolf?.who[id.slice(4)]?.bot && ![...JOINT, 'crown', 'over'].includes(s.ask.k) : id.startsWith('join:') ? guests(s).includes(id.slice(5)) : s.ask.k === 'imprint' ? printOK(id) : options(s).includes(id.startsWith('name:~') && id.length > 6 && tidy(id.slice(6)) === id.slice(6) ? 'name:0' : id.replace(PEN, '$1:0'));

  function act(state, id) {
    if (!can(state, id)) throw new Error('現在不能這樣做：' + id);
    const s = structuredClone(state), a = s.ask, [k, x, y, z] = id.split(':');
    s.events = [];
    if (k === 'join') { admit(s, x); return s; }   // 有人中途加入：不算任何人的決定，原本等誰還是等誰
    if (k === 'bell') { s.last = s.round; ev(s, 'bell', { round: s.round }); return s; }
    if (k === 'man') { s.wolf.who[x].bot = false; hood(s, 'wolf'); return s; }   // 從現在起能押注、能投票，身分是老百姓
    rand(s, 2);   // 每個決定都推進亂數，電腦連續出拳才不會一直同一拳
    const sold = (s, shop, o, to) => { ev(s, HIRES[o.k] ? 'hire' : 'deal', { i: shop.i, id: shop.id, who: o.k, to: o.who ? to : null }); if (o.fee) charge(s, shop.i, o.fee, null, 'shop'); };
    if (a.shop && k !== 'cancel') { const o = picks(a.shop).find(q => q.k === a.only); sold(s, a.shop, o, a.to); o.go(s, cur(s), s.players[a.to]); }   // 擂臺：動手了才收錢、惹毛對方
    switch (k) {
      case 'outfit': case 'imprint': {
        const p = cur(s);
        p.medals[k === 'imprint' ? a.place + 'Print' : a.place === 'jail' ? 'tattoo' : 'color'] = x;
        badge(s, p, 'style', { place: a.place });
        customize(s, p, a); break;
      }
      case 'portal': {
        const p = cur(s);
        if (p.pos !== +x) { ev(s, 'fly', { i: p.i, from: p.pos, t: +x, how: 'warp' }); p.pos = +x; }
        finish(s); break;
      }
      case 'mode': setMode(s, x, y); ev(s, 'mode', { id: x, mins: s.mins, arg: y }); launch(s); break;
      case 'skin': { const p = cur(s); charge(s, p.i, SKIN, null, 'shop'); p.evil.id = pickOf(s, skins(s)); ev(s, 'skin', { i: p.i, id: p.evil.id }); } break;   // 重抽，抽到什麼算什麼
      case 'reveal': expose(s, cur(s), 'self'); s.woe = true; s.ask = { i: a.i, k: 'evil', n: DICE }; break;
      case 'dark': pick1(s, a.i, id.slice(5), dawn); break;
      case 'sue': sue(s, +x, +y); break;
      case 'plea': { const line = s.wolf.trial.plea = x === 'mum' ? null : +x; hood(s, 'plea', { i: a.i, line }); poll(s, 'jury'); } break;
      case 'jury': pick1(s, a.i, x, verdict); break;
      case 'final': pick1(s, a.i, x, ballot); break;
      case 'invest': charge(s, a.i, INVEST, null, 'invest'); cur(s).fund = { n: INVEST, age: 0 }; ev(s, 'fund', { i: a.i, n: INVEST, age: 0 }); land(s); break;
      case 'nah': land(s); break;
      case 'cashout': { const p = cur(s), { n } = p.fund; p.fund = null; ev(s, 'fund', { i: p.i, n: null }); gain(s, p.i, n, 'fund'); } break;
      case 'die': charge(s, a.i, MORE, null, 'shop'); a.n++; break;
      case 'prowl': { const p = cur(s), d = Array.from({ length: a.n }, () => 1 + rand(s, 6)), n = sum(d); s.dice = d; ev(s, 'dice', { i: p.i, d, steps: n, evil: true }); s.ask = { i: p.i, k: 'dir', to: strides(p, [n]) }; } break;
      case 'dir': sneak(s, a.to.find(o => o.t === +x)); break;
      case 'slam': { const p = cur(s), q = s.players[+x]; charge(s, p.i, SLAM, null, 'shop'); p.evil.slam = false; ev(s, 'slam', { i: p.i, j: q.i, id: p.evil.id, from: p.pos, t: q.pos }); p.pos = q.pos; lurk(s, 2); } break;
      case 'fist': fist(s); break;
      case 'smash': { const p = cur(s), n = force(p); p.evil.hold = null; ev(s, 'smash', { i: p.i, t: a.t, n }); const o = s.lots[a.t].owner; scrap(s, p, a.t, n); rage(s, o); finish(s); } break;
      case 'tape': { const l = s.lots[a.t]; l.wrap = { by: a.i, left: 0, seal: true }; ev(s, 'tape', { i: a.i, j: l.owner, t: a.t }); rage(s, l.owner); finish(s); } break;
      case 'float': { const p = cur(s), d = Array.from({ length: FLOAT }, () => 1 + rand(s, 6)); s.dice = d; ev(s, 'dice', { i: p.i, d, steps: sum(d), ghost: true }); s.ask = { i: p.i, k: 'drift', to: around(p.pos, sum(d)).filter(t => t !== p.pos) }; } break;
      case 'drift': { const p = cur(s); ev(s, 'drift', { i: p.i, from: p.pos, t: +x }); p.pos = +x; hover(s); } break;
      case 'spook': case 'haunt': case 'wisp': mischief(s, id); break;
      case 'hex': { const p = cur(s), q = s.players[+x]; p.grudge = 0; q.hex = p.i; ev(s, 'hex', { i: p.i, j: q.i }); s.ask = { i: p.i, k: 'ghost' }; } break;   // 附身完這回合照樣能飄
      case 'rebirth': { const p = cur(s); s.reborn = true; reborn(p); ev(s, 'rebirth', { i: p.i, t: p.pos }); track(s); s.past = s.now = null; ask(s); } break;
      case 'steer': { const o = a.to.find(q => q.t === +x), p = cur(s); p.hex = null; ev(s, 'steer', { i: p.i, by: a.i, t: o.t }); s.back = o.way < 0; go(s, o.n, o.way < 0 ? null : o.way); } break;
      case 'roll': roll(s, x ? +x : undefined); break;
      case 'again': perk(s, a.i, { c: 'ami' }, '不算，重擲！'); roll(s, s.dice.length); break;
      case 'free': spend(cur(s), 'free', s, 'card', { c: 'free', to: null }); ev(s, 'pass', { i: a.i, t: a.t }); finish(s); break;
      case 'keep': go(s, distance(s, sum(s.dice))); break;
      case 'step': if (+x) perk(s, a.i, { c: 'wen' }, '多走 ' + x + ' 步！'); go(s, a.n + +x); break;
      case 'way': walk(s, a.left, +x); break;
      case 'build': build(s, a); break;
      case 'skip': ev(s, 'shun', { i: a.i, t: a.t }); finish(s); break;
      case 'bind': linkHearts(s, a.i, +x); ev(s, 'hearts', { i: a.i, j: +x }); finish(s); break;
      case 'spin': spin(s); break;
      case 'wish': wish(s, a.again); break;
      case 'enough': finish(s); break;
      case 'alms': {
        const p = s.players[a.i]; const was = altar(s); s.prayed = true; s.alms += +x; p.gave += +x; p.cash -= +x; p.merit += x / PIETY; ev(s, 'merit', { i: a.i, amt: +x, n: p.merit });
        for (let n = was; n < altar(s);) consecrate(s, ++n);
        if (a.left) walk(s, a.left, a.way); else finish(s);
      } break;
      case 'leave': on(s, a); break;
      case 'buy': {
        const p = cur(s), o = picks(a).find(q => q.k === x), arg = y == null ? null : +y;
        if (o.draft) { prank(s, p.i, arg, x, a); break; }
        sold(s, a, o, arg);
        const stall = sells(a.id);   // 坐騎一樣、店裡其他的一樣，買完一樣還留在店裡
        if (stall) { a[RIDES[x] ? 'rode' : 'dirty'] = true; if (HIRES[x]) s.browse = a; }
        if (o.go(s, p, o.who ? s.players[arg] : arg) === true) break;
        if (stall && !p.stay && !halt(s) && deals(s, p, a).length) break;   // 轉走的對手踩到地雷，紅線會把自己也拖進醫院
        if (o.card) {
          if (a.relief) p.relief = s.round;
          a.bought = (a.bought || 0) + 1;
          a.goods = a.goods.filter(c => c !== x);
          a.relief = false;
          if (a.bought < LIMIT && deals(s, p, a).length) break;
        }
        on(s, a);
      } break;
      case 'sit': sit(s, cur(s)); break;
      case 'flee': flee(s, cur(s)); break;
      case 'bail': cur(s).stay = null; ev(s, 'free', { i: a.i }); charge(s, a.i, a.fee, null, 'bail'); discharge(s, cur(s), true); break;
      case 'look': dress(s, s.players[+x], +y, a.i); land(s); break;
      case 'cast': cast(s, s.players[+x], a.i); land(s); break;
      case 'bribe': charge(s, a.i, SEER, null, 'bribe'); tell(s, s.players[+x], +y, a.i); land(s); break;
      case 'crown': dress(s, s.players[a.to], +x, a.i); s.ask = { i: null, k: 'over' }; ev(s, 'over', {}); break;
      case 'card': playCard(s, x, y == null ? null : +y, x === 'ink' ? z : +z); break;
      case 'ult': ult(s, x == null ? null : +x); break;
      case 'pay': charge(s, a.i, a.fee, a.to, 'toll'); rage(s, a.i); finish(s); break;
      case 'treat': { const p = cur(s); p.cards.splice(p.cards.indexOf('treat'), 1); ev(s, 'card', { i: p.i, c: 'treat', to: +x }); aim(s, { c: 'treat', by: p.i, to: +x, toll: a }); } break;
      case 'duel': s.duel = { ...(x && { dice: true }), a: a.i, b: a.to, t: a.t, fee: a.fee, stage: 1, bets: {}, fans: live(s).map(p => p.i).filter(i => i !== a.i && i !== a.to) };   // 所有旁觀者皆可押注（也可不押）
        boast(s); ev(s, 'duel', { a: a.i, b: a.to, t: a.t, ...(x && { dice: true }) }); duel(s); break;
      case 'bet': { const on = x === 'pass' ? -1 : +x; s.duel.bets[a.i] = on; ev(s, 'bet', { i: a.i, on }); duel(s); break; }
      case 'rps': s.duel.pick[a.i] = ['pass', 'dice'].includes(x) ? x : +x; duel(s); break;
      case 'court': {
        if (x === 'acquit') {
          ev(s, 'verdict', { i: a.i, to: y != null ? +y : null, outcome: 'acquit', dest: 'acquit' });
          gain(s, a.i, COURT_FUN, 'court');
          finish(s);
          break;
        }
        const cat = x === 'jail' ? 'jail' : 'hospital', info = COURT_CASES[cat][z];
        s.duel = { a: a.i, b: +y, court: { dest: x, cat, charge: z, fee: info.fee }, ties: 0, stage: 1, bets: {}, fans: live(s).map(p => p.i).filter(i => i !== a.i && i !== +y) };
        boast(s);
        ev(s, 'trial', { a: a.i, b: +y, dest: x, cat, charge: z, fee: info.fee });
        duel(s);
        break;
      }
      case 'stop': s.duel = null; ev(s, 'stop', { i: a.i }); prank(s, a.i, a.to); break;
      case 'name': ev(s, 'alias', { i: a.to, n: s.players[a.to].alias = x[0] === '~' ? x.slice(1) : a.names[x], by: a.i }); finish(s); break;
      case 'hair': Object.assign(s.players[a.to], { hair: { k: +x, left: HAIR }, dress: null }); ev(s, 'hair', { i: a.to, n: +x, by: a.i }); finish(s); break;
      case 'poop': s.players[a.to].poop = true; ev(s, 'poop', { i: a.to, on: true, by: a.i }); finish(s); break;
      case 'ink': ink(s, s.players[a.to], x, a.i); finish(s); break;
      case 'cancel': s.ask = a.shop; break;
      case 'more': s.duel.stage = 2; boast(s); ev(s, 'more', { i: a.i }); duel(s); break;
      case 'nope': s.players[a.i].cards.splice(s.players[a.i].cards.indexOf('nope'), 1); ev(s, 'nope', { i: a.i, by: a.by, c: a.c }); if (s.play.toll) s.ask = s.play.toll; else if (a.c.startsWith('hire')) stroll(s); else ask(s); s.play = null; break;
      case 'take': strike(s); break;
      case 'ring': toss(s, a, +x); break;
      case 'scoop': scoop(s, a); break;
      case 'net': net(s, a); break;
      case 'pick': resolve(s, a.type, a.two[+x]); break;
      case 'yield': s.bust = a.i; ev(s, 'yield', { i: a.i }); close(s, 'yield'); break;
    }
    if (s.bust != null && !['crown', 'over'].includes(s.ask.k)) {   // 回合走到一半有人破產，看 halt
      if (!MODES[s.mode].knock) close(s, 'bust');
      else if (halt(s) || [s.ask.i, s.duel?.a, s.duel?.b].some(i => s.broke.includes(i))) { Object.assign(s, { duel: null, play: null, browse: null }); finish(s); }
      else sink(s);
    }
    return s;
  }

  // ===== 電腦：會衝動、會記恨第一名，不會算太精 =====
  // bonus：路過就拿得到的好處；ground：再加上停下來的好壞；value：再加上站在那格的人
  function bonus(s, p, t) {
    let v = s.gifts.includes(t) ? GIFT : 0;
    if (p.bomb != null && foes(s, p.i).some(q => q.pos === t && !q.stay && q.bomb == null && !is(q, 'mazu'))) v += 400;
    return v;
  }
  // 停在那格會碰上的：搭檔球、神明、路人
  function here(s, p, t) {
    const g = s.gods.find(x => x.t === t), x = s.folk.find(n => n.t === t)?.k, ride = RIDES[p.ride];
    return (s.roam.some(r => r.t === t) ? p.allies.length ? 100 : 300 : 0) - (s.hunt?.t === t && s.hunt.no !== p.i && !is(p, 'mazu') ? 800 : 0) + (g ? GODS[g.k].bad ? -300 : 500 : 0)
      + ({ dog: ride?.ram ? 0 : -600, punk: p.ride === 'scooter' ? -500 : 100, cop: ride?.plate ? -600 : 0, beggar: -200, thief: -200, stylist: 300, seer: 300, dealer: 300, scam: 50 }[ride?.guard && x !== 'cop' && !MEET.includes(x) || has(p, 'niu') && ROGUES.includes(x) ? '' : x] || 0);
  }
  const LIKE = { spot: 300, sight: 200 };
  const loot = (p, q) => q.allies.length * 200 + (is(q, 'mazu') ? 0 : (is(p, 'poor') ? 800 : cursed(p) ? 400 : 0) - (is(q, 'poor') && !is(p, 'mazu') ? 800 : 0) + (q.god && !cursed(q) && (!p.god || cursed(p)) ? 400 : 0));   // 停在 q 那格能搶到、丟掉多少
  // 壞人停在 t 大概能撈多少：先試一遍，再加上房子和好神
  function spoils(s, p, t, slam = 1) {
    const c = structuredClone({ ...s, past: null, now: null, events: [] }), q = c.players[p.i]; q.pos = t; prey(c, q, slam);
    const l = c.lots[t], g = saint(c, t);
    return q.cash - p.cash + q.evil.gang.length * 100 + (g ? g.k === 'mazu' ? -p.cash * .3 : 200 - p.cash * .15 : 0) + (raids(c, t).length ? cost(t, l.lv - 1) / 2 : 0);
  }
  const value = (s, p, t) => evils(s).reduce((n, q) => n + (q.pos === t ? q.cash / 2 : 0), 0) + ground(s, p, t) + foes(s, p.i).filter(q => q.pos === t && !q.stay).reduce((n, q) => n + loot(p, q), 0);
  function ground(s, p, t) {   // 只算那一格，不算站在上面的人
    const v = bonus(s, p, t) + here(s, p, t) + (!p.ride && sells(T[t].id) || mends(p, t) ? 400 : 0);
    if (kind(t) !== 'lot') return v + (LIKE[kind(t)] || 100);
    const l = s.lots[t], due = toll(s, p, t);
    if (due) return v - mercy(p, due.fee);
    if (l.owner == null) return v + (p.cash >= cost(t, 0) ? 300 : 0);
    return v + (l.wrap?.seal && l.owner === p.i ? 300 : 0) + (!foe(s, p.i, l.owner) && l.lv < 3 && p.cash >= cost(t, l.lv) ? l.lv * 400 : 0);
  }
  // 誘餌放哪裡：有對手騎著才放。肉放在會付我最多過路費的地方，魚丸、農夫擺在他前面幾格
  function bait(s, p, k, ids) {
    const q = rank(s).map(r => s.players[r.i]).find(q => foe(s, p.i, q.i) && q.ride === LURES[k].ride && !q.stay), at = id => +id.split(':')[2]; if (!q) return null;
    const near = ids.filter(id => ahead(q.pos, at(id)) <= (LURES[k].reach || 6)), rent = id => { const due = toll(s, q, at(id)); return due?.to === p.i ? due.fee : 0; };
    return k === 'meat' ? near.filter(rent).sort((a, b) => rent(b) - rent(a))[0] : near.sort((a, b) => ahead(q.pos, at(a)) - ahead(q.pos, at(b)))[0];
  }
  // 電腦在群魔亂舞怎麼想：只用自己該知道的（自己的身分、自己查到的、公開的判決和投票）。真人暫離的時候不走這裡，直接不選、不投
  function sly(s, i, chance, any) {
    const w = s.wolf, me = w.who[i], bad = me.r === 'bad', all = veiled(s).map(p => p.i).filter(j => j !== i), list = s.ask.k === 'turn' ? [] : options(s);
    const doubt = j => {   // 多可疑。查到有前科的最可疑，出過門的有一點，投錯過人的有一點
      const x = w.who[j]; if (x.fair || x.outed) return -9; if (bad) return x.r === 'bad' ? -9 : 1;
      return me.notes.reduce((n, o) => n + (o.j !== j ? 0 : o.k === 'check' ? (o.yes ? 4 : -2) : o.k === 'tail' ? (o.to == null ? -.5 : 1) : 0), 0) + w.log.reduce((n, o) => n + (o.k !== 'sue' ? 0 : o.j === j && o.r !== s.round ? 1.5 : w.who[o.j].fair && o.yes.includes(j) ? .5 : 0), 0);   // 被告過又沒定罪的，大家會記得
    };
    const worst = list1 => { const max = Math.max(...list1.map(doubt)); return any(list1.filter(j => doubt(j) === max)); }, open1 = all.filter(j => doubt(j) > -9);
    switch (s.ask.k) {
      case 'dark': {
        const can1 = k => list.filter(x => x.startsWith('dark:' + k + ':')), act = DUTY[me.r], go = act ? can1(act) : [], bets = can1('bet');
        if (bad) return go.length && chance(.35) ? (chance(.5) ? go.find(x => x.endsWith(':' + top(s, i))) : null) || any(go) : 'dark:rest';
        const fresh = act === 'check' ? go.filter(x => !me.notes.some(o => o.j === +x.split(':')[2])) : go;
        if (fresh.length && chance(act === 'save' ? .8 : .4)) return any(fresh);
        const j = worst(open1.length ? open1 : all); return bets.length && j != null ? 'dark:bet:' + j : 'dark:rest';
      }
      case 'plea': return any(list);
      case 'jury': { const d = doubt(w.trial.j); return 'jury:' + +chance(d >= 3 ? .95 : d <= -2 ? .05 : bad ? (d > 0 ? .65 : .1) : .5 + d * .1); }
      case 'final': return open1.length && chance(.9) ? 'final:' + worst(open1) : 'final:x';
      case 'turn': { if (!open1.length) return null; const j = worst(open1), d = doubt(j); return chance(d >= 3 ? .6 : .05) ? 'sue:' + j + ':' + any([0, 1, 2, 3]) : null; }
    }
  }
  // proxy：真人不在，幫他玩這一手。不替他告人
  function cpu(s, proxy = false) {
    const a = s.ask, p = s.players[a.i], list = options(s);   // 不幫電腦避開媽祖：牌被丟回自己臉上才好笑
    let seed = s.rng ^ 0x5bd1e995;
    const chance = x => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296 < x; };
    const any = arr => arr.find((_, k) => chance(1 / (arr.length - k)));
    switch (a.k) {
      case 'pond': return 'bind:' + top(s, p.i);
      case 'wheel': return list[0];
      case 'spring': return a.again && (s.pot < WISH * 7 || p.cash < WISH * 4) ? 'enough' : 'wish';   // 八分之一中獎，獎金池有七倍以上才划算
      case 'merit': { const n = p.merit >= GRACE && chance(.5) ? 0 : p.cash > 3000 ? 600 : p.cash > 1800 ? 400 : p.cash > 900 || !p.gave && altar(s) < ALTAR.length && p.cash >= 500 ? 200 : 0; return list.includes('alms:' + n) ? 'alms:' + n : 'alms:0'; }
      case 'portal': case 'outfit': case 'imprint': return any(list);
      case 'mode': return 'mode:quick';
      case 'fist': return any(list);
      case 'scam': return p.cash > INVEST * 3 && chance(.5) ? 'invest' : 'nah';
      case 'raid': return !list.includes('tape') || list.includes('smash') && (p.evil.hold || s.last - s.round < 3 || chance(.4)) ? 'smash' : 'tape';
      case 'dir': return 'dir:' + a.to.map(({ t }) => [t, spoils(s, p, t)]).sort((m, n) => n[1] - m[1])[0][0];
      case 'evil': {   // 大招留給撈得回本的人；快達標就省著花
        const [big] = list.filter(id => id.startsWith('slam')).map(id => [id, spoils(s, p, s.players[+id.slice(5)].pos, 2) - SLAM]).sort((m, n) => n[1] - m[1]);
        if (big?.[1] >= 300) return big[0];
        if (list.includes('die') && p.cash > MORE * 4 && chance(.15)) return 'die';
        return list.length > 1 && p.cash > SKIN * 5 && chance(.08) ? 'skin' : 'prowl';
      }
      case 'ghost': { const foe1 = nemesis(s, p) ?? rank(s)[0].i; return list.includes('rebirth') ? 'rebirth' : list.includes('hex:' + foe1) ? 'hex:' + foe1 : 'float'; }
      case 'drift': case 'spook': {   // 整得到仇人的先挑，再來是第一名；都一樣就隨便挑
        const foe1 = nemesis(s, p), no1 = rank(s)[0].i, w = (id, t) => { const j = id.startsWith('spook') ? +id.split(':')[2] : id === 'haunt' ? s.lots[t].owner : null; return 1 + 2 * (j != null && j === foe1) + (j === no1) * .5 + (id === 'haunt') * s.lots[t].lv * .2; };
        const worthy = a.k === 'spook' ? list.map(id => [id, w(id, a.t)]) : a.to.map(t => ['drift:' + t, Math.max(0, ...spooky(s, t).map(id => w(id, t)))]), max = Math.max(...worthy.map(x => x[1]));
        return any(worthy.filter(x => x[1] === max).map(x => x[0]));
      }
      case 'steer': { const q = cur(s), pain = t => (toll(s, q, t)?.fee || 0) + (s.drops[t] ? 200 : 0); return any(a.to.filter(o => pain(o.t) === Math.max(...a.to.map(x => pain(x.t)))).map(o => 'steer:' + o.t)); }
      case 'dice': return Math.max(...a.to.map(t => value(s, p, t))) < 0 ? 'again' : 'keep';
      case 'step': { const scores = a.to.map(ts => Math.max(...ts.map(t => value(s, p, t)))); return 'step:' + scores.indexOf(Math.max(...scores)); }
      case 'pick': {   // 兩張都先算算看，挑自己跟大家的差距比較大的
        const [n, m] = a.two.map(k => { const c = structuredClone({ ...s, past: null, now: null, events: [] }), v = q => plight(c, q); EVENTS[a.type][k][2](c, c.players[p.i]); return v(c.players[p.i]) - live(c).reduce((x, q) => x + v(q), 0) / live(c).length; });
        return 'pick:' + +(m > n);
      }
      case 'way': {
        const [n, m] = [0, 1].map(w => {
          let v = value(s, p, a.to[w]) - ahead(a.to[w], s.gifts[w]) * 10;
          for (let k = 1; k < a.left; k++) v += bonus(s, p, end(p.pos, k, w));
          return v;
        });
        return 'way:' + +(m > n);
      }
      case 'spot': {   // 要選人就找轉過去會付我錢的，不然找第一名；車票要夠划算才買
        const good = picks(a).filter(x => (x.fee || 0) * (RIDES[x.k] ? 1.5 : 2) <= p.cash).flatMap(x => {
          if (RIDES[x.k] && !beats(p, x.k)) return [];
          const ids = list.filter(id => id.split(':')[1] === x.k), to = id => +id.split(':')[2];
          if (x.who) return (ids.find(id => a.id === 'depot' && toll(s, s.players[to(id)], M.twin(s.players[to(id)].pos))?.to === p.i) || rank(s).map(r => 'buy:' + x.k + ':' + r.i).find(id => ids.includes(id))) ?? [];
          if (LURES[x.k]) return bait(s, p, x.k, ids) ?? [];
          if (x.tile) { const [id, v] = ids.map(id => [id, value(s, p, to(id))]).sort((m, n) => n[1] - m[1])[0] || []; return v >= FARE * 3 ? id : []; }
          return ids;
        });
        if (!good.length || !chance(.85)) return 'leave';
        return any(good);
      }
      case 'toll': {
        if (list.includes('free') && a.fee >= 400) return 'free';
        const j = a.fee >= 300 && rank(s).find(r => list.includes('treat:' + r.i));
        if (j) return 'treat:' + j.i;
        return mercy(p, a.fee) === a.fee && chance(p.cash < a.fee ? .8 : .5) ? any(['duel', 'duel:dice']) : 'pay';
      }
      case 'stylist': return any(list.filter(id => id.startsWith('look:' + (rank(s).find(r => foe(s, p.i, r.i) && !s.players[r.i].dress)?.i ?? top(s, p.i)) + ':')));
      case 'seer': {
        const no1 = top(s, p.i);
        return p.cash > SEER * 2 && chance(.5) ? chance(.5) ? 'bribe:' + no1 + ':4' : 'bribe:' + p.i + ':0' : 'cast:' + no1;
      }
      case 'lot': return p.cash - a.fee >= 200 || chance(.6) ? 'build' : 'skip';
      case 'jail': return list.includes('bail') && p.cash > a.fee * 2 && chance(.6) ? 'bail' : 'sit';
      case 'ward': return chance(.8) ? 'flee' : 'sit';
      case 'greed': return chance(s.lots[a.t].lv > 1 ? .7 : .5) ? 'more' : 'stop';
      case 'nope': return chance(.7) ? 'nope' : 'take';
      case 'fish': return a.n < 2 || a.n < 4 && chance(.4) ? 'scoop' : 'net';
      case 'prank': { const k = any([...new Set(list.map(id => id.split(':')[0]).filter(k => k !== 'cancel'))]); return any(list.filter(id => id.startsWith(k))); }
      case 'court': {
        const up = rank(s).map(r => s.players[r.i]).filter(q => foe(s, p.i, q.i) && !q.stay);
        if (!up.length) return 'court:acquit';
        const q = up[0];
        const nearTier = dest => TIERS.includes((q.medals?.[dest] ?? 0) + 1);
        const safeDests = ['jail', 'hospital', 'clinic'].filter(d => !nearTier(d));
        if (!safeDests.length || chance(.15)) return 'court:acquit:' + q.i;
        const lots = mine(s, q.i).length, lowCash = p.cash < 900;
        const choices = safeDests.flatMap(dest => {
          const cat = dest === 'jail' ? 'jail' : 'hospital';
          return Object.keys(COURT_CASES[cat]).filter(c => {
            if (lowCash && COURT_CASES[cat][c].fee >= 500) return false;
            return list.includes('court:' + dest + ':' + q.i + ':' + c);
          }).map(c => {
            let w = 1;
            if (c === 'order' && q.cards.length) w += 3;
            if (c === 'fraud' && q.cash >= 500) w += 2;
            if ((c === 'mental' || c === 'nervous') && lots) w += 3;
            return { id: 'court:' + dest + ':' + q.i + ':' + c, w };
          });
        });
        if (!choices.length) return 'court:acquit:' + q.i;
        choices.sort((a, b) => b.w - a.w);
        const topW = choices[0].w;
        return any(choices.filter(x => x.w === topW)).id;
      }
      case 'bet': return chance(.2) ? 'bet:pass' : any(list.slice(0, 2));
      case 'rps': { if (list.includes('rps:dice') && chance(.4)) return 'rps:dice'; const say = s.duel.talk[a.i]; return chance(.4) ? 'rps:' + say : any(list.slice(0, 3)); }   // 放話大約六成是真的
      case 'dark': case 'plea': case 'jury': case 'final': return sly(s, a.i, chance, any);
      case 'turn': break;
      default: return any(list);
    }
    // 後期大家都越賺越多，只看「快沒錢」會永遠沒人投降：打到第 TIRED 輪還墊底，又不到第一名的一半，也認輸
    if (list.includes('yield') && chance(.5)) {
      const r = rank(s), me = total(s, p.i);
      if (me < BROKE || s.round >= TIRED && r.at(-1).i === p.i && me * 2 < r[0].total) return 'yield';
    }
    { const id = !proxy && list.some(x => x.startsWith('sue')) && sly(s, a.i, chance, any); if (id) return id; }
    if (p.fund && p.fund.n > INVEST && chance(p.fund.age > 1 ? .9 : .5)) return 'cashout';
    const no1 = top(s, p.i);
    const top1 = ids => ids.map(id => [id, value(s, p, +id.split(':').at(-1))]).sort((x, y) => y[1] - x[1])[0];
    const ults = list.filter(id => id.startsWith('ult'));
    if (ults.length) {
      if (ults[0] === 'ult') return 'ult';
      if (p.c === 'niu') { const [n, m] = [0, 1].map(w => lap(s, p, w).prey.length); if (n || m) return 'ult:' + +(m > n); }
      if (p.c === 'xin') {
        const t = wrapTarget(s, p.i);
        if (t != null) return 'ult:' + t;
      }
      else if (p.c !== 'niu') { const [id, v] = top1(ults); if (v >= 600 || chance(.25)) return id; }
    }
    const cards = list.filter(id => id.startsWith('card')).filter(id => {
      const [, c, x, y] = id.split(':');
      if ((c === 'cone' || c === 'mine') && ahead(p.pos, +x) <= throws(s, p) * 6 + 1) return false;   // 放在這次走得到的地方，等於放給自己踩
      if (c === 'exchangeCash' || c === 'exchangeLots') {
        const gain = i => is(s.players[i], 'mazu') ? -Infinity : exchangeValue(s, c, i) - exchangeValue(s, c, p.i);
        return gain(+x) > 0 && foes(s, p.i).every(q => gain(q.i) <= gain(+x));
      }
      if (c === 'share') return live(s).reduce((n, q) => n + q.cash, 0) / live(s).length > p.cash + 300;
      if (c === 'dice') return id === top1(list.filter(o => o.startsWith('card:dice')))[0] && value(s, p, +x) >= 500;
      if (c === 'drag') return +x === no1 && s.lots[best(s, p.i)].lv > 1;
      if (['poach', 'bwei', 'pit', 'sleep', 'mart', 'worker', 'grow', 'scooter'].includes(c)) return true;
      if (c === 'mine') return !s.lots[+x].owner || s.lots[+x].owner === p.i;
      if (c === 'dozer') return reach(p.pos, 8).some(t => theirs(s, p.i, t));
      if (c === 'auction') return s.lots[p.pos].lv > 1 || p.cash < 1000;
      if (c === 'seize') return s.lots[+x].owner === no1;
      if (c === 'raze') return zone(+x).reduce((n, t) => n + (s.lots[t].owner == null ? 0 : (theirs(s, p.i, t) ? 1 : -2) * worth(t, s.lots[t].lv)), 0) >= 1000;
      if (c === 'rewind') return total(s, p.i) < s.past.players[p.i].cash + s.past.lots.reduce((n, l, t) => n + (l.owner === p.i ? worth(t, l.lv) : 0), 0) - 500;
      if (c === 'warp') return +x === no1 && toll(s, s.players[no1], +y)?.to === p.i && rent(s, +y) >= 400;
      if (c === 'flip' || c === 'switch' || c === 'split') return +x === no1;
      if (c === 'nuke' || c === 'missile') { const ts = around(s.players[+x].pos, c === 'nuke' ? NUKE : 1); return +x === no1 && !live(s).some(q => !foe(s, p.i, q.i) && ts.includes(q.pos)) && !ts.some(t => s.lots[t].owner != null && !foe(s, p.i, s.lots[t].owner) && s.lots[t].lv > 1); }
      if (c === 'robo') return dirty(s, p).length > 1;
      if (c === 'hike') return mine(s, p.i).length > 3;
      if (c === 'buyout') return s.lots[p.pos].lv > 1 || p.cash > 1500;
      if (c === 'god') return !p.god || cursed(p);
      if (c === 'cone') return s.lots[+x].owner === p.i && rent(s, +x) >= 400;
      if (c === 'bait') return +x === no1 && s.hunt.to !== no1;
      if (c === 'thread') return loot(p, s.players[+x]) > 0 || p.bomb != null || s.lots[p.pos].owner === p.i;
      if (c === 'swap') { const a = cheap(s, p.i), b = best(s, +x); return worth(b, s.lots[b].lv) - worth(a, s.lots[a].lv) >= 500; }
      return +x === no1;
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
    if (e.wolf) v.wolf = structuredClone(e.wolf);
    switch (e.k) {
      case 'mode': setMode(v, e.id, e.arg); break;
      case 'bell': v.last = e.round; break;
      case 'out': v.gate ??= e.round; bury(v, p, e.round); break;
      case 'drift': p.pos = e.t; break;
      case 'spook': v.eek.push(e.what + ':' + e.to); break;
      case 'haunt': l.haunt = e.i; break;
      case 'boo': l.haunt = null; if (e.free) v.hush = e.i + ':' + e.t; break;
      case 'grudge': p.grudge = e.n; break;
      case 'hex': p.grudge = 0; q.hex = e.i; break;
      case 'steer': p.hex = null; break;
      case 'rebirth': v.reborn = true; reborn(p); break;
      case 'skin': p.evil.id = e.id; break;
      case 'expose': unmask(v, p, e); break;
      case 'reckon': for (const x of e.at) v.players[x.i].cash += x.add; break;
      case 'plant': v.fakes.push({ t: e.t, by: e.by }); break;
      case 'fake': v.fakes = v.fakes.filter(f => f.t !== e.t); break;
      case 'fund': p.fund = e.n ? { n: e.n, age: e.age } : null; break;
      case 'final': v.why = e.why; break;
      case 'maul': Object.assign(p.evil, { hold: null, gang: [] }); break;
      case 'smash': p.evil.hold = null; break;
      case 'slam': p.evil.slam = false; p.pos = e.t; break;
      case 'enlist': if (e.god) v.gods = v.gods.filter(g => g.k !== e.god); else v.folk = v.folk.filter(x => x.k !== e.folk); p.evil.gang = [...p.evil.gang, e.god ? 'god-' + e.god : e.folk]; break;
      case 'fist': if (e.win) { v.gods = v.gods.filter(g => g.k !== e.god.k); p.evil.hold = e.god.k; } break;
      case 'tape': l.wrap = { by: e.i, left: 0, seal: true }; break;
      case 'tear': l.wrap = null; break;
      case 'join': v.players.push(structuredClone(e.p)); if (v.wolf) { v.wolf.who.push(seat('folk')); v.wolf.jinx.push([]); } break;
      case 'turn': v.turn = e.i; v.round = e.round; v.crush = false; v.hush = null; if (v.stamp === e.i) v.stamp = null; p.bloom = false; if (e.plain) p.dress = null; if (e.neat) p.hair = null; p.gown = e.gown; peel(v, e.i); break;
      case 'dice': v.dice = e.d; if (e.filmed) p.film = e.film; p.flip = false; if (e.slow) p.slow--; break;
      case 'step': case 'slide': case 'crowd': case 'fly': p.pos = e.t; break;
      case 'swap': e.at.forEach((t, i) => { v.players[i].pos = t; }); break;
      case 'gain': p.cash += e.amt; break;
      case 'hearts': linkHearts(v, e.i, e.j); break;
      case 'souls': swapSoul(p, q); break;
      case 'parade': v.players.forEach(x => { x.god = null; }); e.gifts.forEach(g => replay(v, g)); break;
      case 'wish': if (e.win) v.pot = 0; break;
      case 'merit': v.alms += e.amt; p.gave += e.amt; p.cash -= e.amt; p.merit = e.n; break;
      case 'virtue': p.merit = e.n; break;
      case 'hands': v.players.forEach((x, i) => { x.cards = [...e.at[i]]; }); break;
      case 'boil': live(v).forEach(x => { x.rage = RAGE; }); break;
      case 'drain': v.pot = 0; break;
      case 'hot': v.hot = e.round; break;
      case 'clear': v.gods = []; v.folk = []; v.drops.fill(null); break;
      case 'lap': p.pos = e.t; break;
      case 'temple': if (e.n === 1) e.who.forEach(i => { const x = v.players[i]; x.merit = Math.min(MERITS, x.merit + 1); }); break;
      case 'grace': p.merit = e.n; if (e.why === 'dog') v.folk = v.folk.filter(x => x.k !== 'dog'); break;
      case 'pay': v.pot += e.deposit || 0; p.cash -= e.amt; if (e.to != null) { v.players[e.to].cash += e.amt; owe(p, e.to, e.amt); } break;
      case 'share': e.who.forEach(i => { v.players[i].cash = e.each; }); break;
      case 'sell': p.cash += worth(e.t, l.lv); v.lots[e.t] = none(); break;
      case 'buy': p.cash -= e.cost; v.lots[e.t] = { owner: e.i, lv: 1, wrap: null }; break;
      case 'build': p.cash -= e.cost; l.lv = e.lv; break;
      case 'wreck': if (e.lv) l.lv = e.lv; else v.lots[e.t] = none(); break;
      case 'grab': case 'deed': l.owner = e.i; l.wrap = null; break;
      case 'exchange': exchange(v, e); break;
      case 'trade': Object.assign(v.lots[e.a], { owner: e.j, wrap: null }); Object.assign(v.lots[e.b], { owner: e.i, wrap: null }); break;
      case 'switch': { const a = v.lots[e.a], b = v.lots[e.b]; [a.lv, b.lv] = [b.lv, a.lv]; } break;
      case 'auction': p.cash += e.amt; v.lots[e.t] = none(); break;
      case 'mart': l.mart = true; break;
      case 'shut': e.ts.forEach(t => { v.lots[t].shut = e.until; if (e.wet) v.lots[t].wet = e.until; }); break;
      case 'news': if (e.id === 'typhoon') v.drops.fill(null); if (e.id === 'crowd') v.hot = e.round; break;
      case 'blast': v.folk = v.folk.filter(x => !e.ts.includes(x.t)); e.ts.forEach(t => { v.drops[t] = null; }); break;
      case 'pact': bond(v, e.i, e.j, e.until); break;
      case 'betray': part(v, e.i); break;
      case 'flip': p.flip = true; break;
      case 'crush': v.crush = true; break;
      case 'dream': p.dream = e.n; break;
      case 'avenge': case 'pardon': out(p.cards, e.k); break;
      case 'rewind': restore(v, e.to); break;
      case 'wrap': q.film = WRAP; l.wrap = { by: e.i, left: e.left }; break;
      case 'rage': p.rage = e.n; break;
      case 'ult': p.rage = 0; if (p.c === 'jing') v.stamp = p.i; break;
      case 'calm': p.rage = 0; break;
      case 'bloom': p.bloom = true; break;
      case 'coupon': p.free--; break;
      case 'ticket': p.free++; break;
      case 'god': v.gods = v.gods.filter(g => g.k !== e.g); v.players.forEach(x => { if (is(x, e.g)) x.god = null; }); p.god = { k: e.g, big: e.big, left: e.left, ...(e.g === 'poor' && { f: e.f, n: e.n }) }; if (e.g === 'poor') v.hunt = null; break;
      case 'woe': p.god.n = e.n; p.god.left = e.left; break;
      case 'hunt': v.hunt = e.at && { ...e.at }; if (e.block != null) v.drops[e.block] = null; if (e.how === 'hop' && is(p, 'poor')) p.god = null; break;
      case 'morph': p.god.f = e.f; p.god.n = e.n; break;
      case 'dump': p.cash += e.amt; v.lots[e.t] = none(); break;
      case 'alias': p.alias = e.n; break;
      case 'hair': p.hair = { k: e.n, left: HAIR }; p.dress = null; break;
      case 'poop': p.poop = e.on; break;
      case 'ink': p.ink = e.d; break;
      case 'bye': p.god = null; break;
      case 'gods': v.gods = e.at; break;
      case 'folk': v.folk = e.at; break;
      case 'npc': if (e.how === 'kick' || e.what !== 'cop') v.folk = v.folk.filter(x => x.k !== e.what); break;
      case 'sweep': v.gods = v.gods.filter(g => !(GODS[g.k].bad && e.ts.includes(g.t))); v.folk = v.folk.filter(x => !e.ts.includes(x.t)); e.ts.forEach(t => { v.drops[t] = null; }); break;
      case 'drop': v.drops[e.t] = { k: e.what, by: e.i, ...(e.n && { n: e.n }), ...(e.count && { count: e.count }) }; break;
      case 'trap': takeDrop(v, e.t); break;
      case 'open': v.gifts = v.gifts.map(t => t === e.t ? null : t); break;
      case 'gift': v.gifts[e.w] = e.t; break;
      case 'roam': v.roam = e.at; v.pod = e.pod; break;
      case 'ally': v.roam = v.roam.filter(r => r.c !== e.c); p.allies = [e.c]; break;
      case 'steal': q.allies = []; p.allies = [e.c]; break;
      case 'shuffle': v.players.forEach((x, i) => { x.allies = e.at[i]; }); break;
      case 'snatch': out(p.allies, e.c); v.pod[e.c] = e.pod; v.roam.push({ c: e.c, t: e.t }); break;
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
      case 'bounce': if (e.t != null) takeDrop(v, e.t); break;
      case 'ride': p.ride = e.to; p.lame = false; break;
      case 'lame': p.lame = e.on; break;
      case 'lure': takeDrop(v, e.t); if (e.what === 'fish') p.ride = null; break;
      case 'dress': p.dress = { k: e.look, left: STAY }; p.hair = null; break;
      case 'badge': p.medals = { ...e.medals }; break;
      case 'detain': Object.assign(p, { stay: { k: e.where, left: e.left, ...(e.rent != null && { rent: e.rent }) }, pos: e.t, ride: null, lame: false, slow: 0, seal: null, bomb: null }); break;
      case 'stay': p.stay = e.left ? { k: e.where, left: e.left, ...(e.rent != null && { rent: e.rent }) } : null; break;
      case 'free': p.stay = null; break;
      case 'flee': if (e.ok) escape(p); break;
    }
  }

  // 重畫過的圖改用新檔名（檔名加 2）：直接改舊檔要換素材版號，所有人就得重抓整包圖
  const REDO = ['bust-niu', 'doll-niu', 'doll-niu-x', 'ride-niu-x', 'stay-niu'];
  const pic = n => REDO.includes(n) ? n + 2 : n;
  // 遊戲會用到的圖（art/rich/），照用到的先後排。first：第一個畫面就要的；選角畫面先抓這份清單，進場就不會一塊一塊跳出來
  function art(chars = []) {
    const gods = Object.keys(GODS).flatMap(k => GODS[k].one ? [idol({ k })] : [idol({ k, big: true }), idol({ k })]).concat(Object.keys(POOR).map(f => idol({ k: 'poor', f }))), folk = Object.keys(FOLKS).map(k => 'npc-' + k), hired = Object.keys(HIRES).filter(k => !HIRES[k].at).map(k => 'npc-' + k), shop = Object.values(SPOTS).flatMap(x => (x.picks || []).map(y => y.art));
    const fx = ['puff', 'booth', 'booth2', 'camera', 'laugh', 'ambulance', 'van', 'cell', 'bed', 'boom', 'turtle', 'cone', 'seal', 'bomb', 'rocket', 'hand', 'bill', 'dozer', 'taxi', 'shield', 'magnet', 'bwei0', 'bwei1', 'thread', 'gold', 'envelope', 'poop', 'pot', 'monster', 'robo', 'deed', 'gas', 'gavel', 'tag', 'sticks', 'missile', 'nuke', 'mine', 'clock', 'warp', 'tape', 'mart', 'pact', 'uturn', 'moon', 'key', 'fist', 'meteor', 'alien', 'virus', 'bus', 'junk', 'pen'];
    const all = new Set([
      'map', ...new Set(M.roads.map(r => r.art)), 'frame', 'plot', 'home1b', 'gift', 'dice', 'dice-bowl', ...['cal', 'crown', 'coin1', 'book', 'exit', 'chat', 'mic', 'mic-off', 'sound', 'flame', 'fire', 'people', 'roll', 'disc'].map(n => 'ui-' + n), ...chars.flatMap(c => ['bust-' + c, 'doll-' + c]), ...Object.entries(MODES).map(([k, m]) => m.art || 'mode-' + k), '|', ...new Set(M.land.map(x => 'land-' + x[0])), ...chars.flatMap(c => ['ride-' + c, 'stay-' + c, 'sleep-' + c, 'dozer-' + c]),
      ...T.map(x => x.art || x.kind), ...COINS.flatMap(c => ['coin-' + c, 'coin-' + c + '-b']), 'yama', ...Array.from({ length: PODS }, (_, k) => 'pod' + k), ...COLLEAGUES.map(c => 'doll-' + c), ...gods, ...folk, ...Object.keys(RIDES).map(k => 'fx-' + k), ...Object.keys(CARDS).map(c => 'card-' + c),
      'honors', 'court-acts', 'gag-backoff', 'home2b', 'home3b', 'fx-lamp', 'fx-lamp-flag', 'fx-toll', ...chars.map(c => 'act-' + c), 'pit', 'bowl', 'versus', ...['vs', 'up', 'rock', 'paper', 'scissors'].map(n => 'ui-' + n), ...gods.map(n => n + '2'), ...folk.map(n => n + '2'), ...fx.map(n => 'fx-' + n), ...Array.from({ length: PODS }, (_, k) => 'pod' + k + 'x'),
      ...['chance', 'fate'].flatMap(k => EVENTS[k].map((_, i) => evArt(k, i))), ...Object.keys(NEWS).map(k => 'ev-' + k), ...hired.flatMap(n => [n, n + '2']), ...chars.flatMap(c => ['doll-' + c + '-x', 'ride-' + c + '-x', 'doll-' + c + '-h', 'ride-' + c + '-h', 'judge-' + c]), ...shop, ...Object.keys(SPOTS).map(k => 'room-' + k), 'room-ring', 'room-fish', ...Object.keys(SHRINES).map(k => 'room-' + k), 'room-grace', 'grace-mazu', 'fx-plaque', 'fx-stele', 'fx-boulder', 'gag-yama', 'fx-dud', 'fx-release', 'fx-cutbill', 'fate-wheel', 'fx-knot', 'putian2', 'putian3', 'gag-farmer', 'gag-scam', 'gag-love', 'gag-morph', 'gag-tyre', 'gag-jab', 'pink-sf', 'pink-sb', ...chars.flatMap(c => ['gag-prank-' + c, 'gag-sad-' + c]), ...['ring', 'net', 'torn', ...Object.keys(RING), ...FISH.map((_, k) => 'fish' + k)].map(n => 'fair-' + n), 'stage', 'ui-confetti', 'poor-dance', 'poor-pose', 'poor-walk', 'poor-hero', 'poor-stage', 'pink-f', 'pink-b', 'punk-ride', 'fx-flag',
      ...['niu', 'dogpull', ...ROGUES, 'cop', ...chars.flatMap(c => ['hit-' + c, 'bite-' + c, 'rite-' + c])].map(n => 'gag-' + n), ...(chars.includes('niu') ? ['fx-bottle', 'gag-booze-niu', ...chars.filter(c => c !== 'niu').map(c => 'gag-pour-' + c)] : []), ...(chars.includes('xin') ? ['home1bw', 'home2bw', 'home3bw', 'fx-film'] : []), ...(chars.includes('wen') ? ['fly-wen', 'fly-wen-x', 'fly-wen-h'] : [])]);
    const list = [...all].map(pic), cut = list.indexOf('|');
    return { first: list.slice(0, cut), rest: list.slice(cut + 1) };
  }

  Q.Party = { EVILS, GANGS, FAKE, INVEST, moles, guilty, gangOf, evils, villains, PARTS, PAYS, DUTY, SUES, PLEAS, START_SUE, GAP, HEIR, CALL, JOINT, BADS, lurking, checks, cap, veiled, pending, nights, sueable, bonuses, skins, saint, raids, rubble, spoils, MORE, SKIN, SLAM, HEAD, usable, detail, growth, rounds, live, foe, foes, sides, board, SPOOKS, spooky, nemesis, HELL, GRUDGE, REBORN, BACKOFF, aside, crowd, lap, evArt, PIETY, SEATS, LATE, guests, stake, CARD, LURES, ALTAR, TEMPLE, altar, smell, SHRINES, FATES, COINS, WISH, ALMSBOX, MERITS, GRACE, TITHE, SAVES, mercy, TOGETHER, LIMIT, MODES, RUSH, dues, WRAP, wrapLevel, wrapTarget, hike, open, RAGE, HAND, GIFT, SALARY, BET, FARE, SHOT, STAY, BWEI, RING, FISH, HANDS, HOUSE, CARDS, ROLES, COMBOS, combo, role, GODS, POOR, JUNK, NAMES, tidy, HAIRS, DOODLES, GRID, INKMAX, HAIR, RENAME, COMES, WOES, CALM, REST, LAZY, SNIFF, GOOD, BAD, HIRES, FOLKS, RIDES, throws, LOOKS, pic, PHOTO, OMENS, SEER, SICK, JAIL, BAIL, COURT_FUN, COURT_FINE, COURT_RPS_MS, COURT_CASES, FLEE, GOWN, PITY, holy, COLLEAGUES, EVENTS, NEWS, SPOTS, picks, price, stock, zone, pals, SITES, NUKE, TOLL,
    HONORS, TIERS, level, honor, PRINT_MS, PRINT_MAX, HOSPITALS, BOWL, buildRefund, exchangeValue, art, kind, god, idol, replay, create, act, can, options, cpu, toll, rent, cost, quote, linked, total, rank, mine, best, worth };
})(window.Q);
