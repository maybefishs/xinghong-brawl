// 星鴻大富翁畫面：把規則吐出來的 events 一件一件演出來，輪到玩家才給按鈕。規則全在 party.js。
// 選角、房間、連線在大亂鬥主程式（main.js 的 richOpen），這頁放在 iframe 裡，兩邊用 H（主程式的 Q.rich）溝通：
//   H.game = { chars, seed, log }：開局和動作清單。規則是純函式，同樣的開局照順序套同樣的動作，每台算出來都一樣，所以連線只傳動作、重連只補清單
//   H.me 我坐第幾位、H.seats[i].n 真人的暱稱、H.host 由我收動作（單人也是）、H.drives(i) 這位要由我代打（電腦、斷線的人）
//   H.put(id) 把動作寫進清單並通知大家、H.send(id) 請房主寫、H.done(去哪) 離開；這邊提供 H.poke() 清單有新動作、H.ask(i, m) 有人要做動作、H.back() 按了返回鍵
(function (Q) {
  'use strict';
  const X = Q.Party, M = Q.PartyMap, T = M.tiles;
  const guide = window.frameElement?.guide;
  function handbook() {
    const c = X.COLLEAGUES.includes(guide.c) ? guide.c : X.COLLEAGUES[0], chars = [...new Set([c, ...X.COLLEAGUES])].slice(0, 4);
    return { me: 0, online: guide.online, game: { chars, seed: 1, log: [] }, seats: chars.map(() => ({})) };
  }
  const H = guide ? handbook() : window.parent !== window && window.parent.Q?.rich || solo(), ME = H.me, log = H.game.log;
  const root = document.querySelector('main'), modal = document.querySelector('dialog');
  const colors = ['#0966cc', '#c33532', '#087247', '#8051b9', '#c46200', '#00798a', '#c4267a', '#69482e'];   // 最多八個人
  // 分隊對抗：名牌、棋子、房子全部換成隊伍的顏色，一眼看得出誰跟誰一隊
  const HUES = [...colors], TEAM = ['紅隊', '藍隊'], SHADES = [['#c33532', '#8f1f3d', '#b5305a', '#a8480a'], ['#0966cc', '#0b7494', '#3b4cb8', '#2b5f8a']];
  const dye = () => { const n = [0, 0]; view.players.forEach((p, i) => { colors[i] = p.team == null ? HUES[i] : SHADES[p.team][n[p.team]++]; }); };
  const score = (v, br) => X.sides(v).map((n, k) => '<span class="pt-keep">' + TEAM[k] + '平均 ' + money(n) + (k || br ? '' : '，') + '</span>').join(br || '');
  const verdict = v => score(v) + (([a, b]) => a === b ? '，<span class="pt-keep">平手就比誰最有錢</span>' : '')(X.sides(v));
  // 斜 45 度投影：往右一欄＝畫面右下、往下一列＝畫面左下。數字要跟 party.css 的 .pt-floor、底圖 map.webp 一致
  const CELL = 192, HALF = [CELL, CELL * .625], ORIGIN = [3168, 528], CROP = [592, 544, 4800, 3120];   // CROP：看全圖時只框彰化本體 [左, 上, 寬, 高]
  const flat = ([c, r]) => [ORIGIN[0] + (c - r) * HALF[0], ORIGIN[1] + (c + r) * HALF[1]];
  const SOUND = Q.RichSound;
  // H.off = { 第幾位: 原因 } 這位現在不是本人在玩；H.down 我自己的連線（'' 正常、cut 剛斷、me 我的網路、host 房主不在）；H.end 這一局為什麼沒了；H.nap(i, 0 本人在玩／1 放著沒動／2 按了暫離)。主程式一有變化就叫 H.news()
  // 接管：人不在線上。代打：人還連著，自己按了暫離或放著沒動。兩種顏色不同（CSS 的 .cut）
  const OFF = { lost: '斷線中', net: '電腦接管（斷線）', left: '電腦接管（離開）', idle: '電腦代打（沒動）', rest: '電腦代打（暫離）' }, GONE = { lost: '斷線了，等他一下', net: '還沒回來，電腦先接管', left: '離開了，由電腦接管', idle: '一直沒動，電腦先代打', rest: '暫離一下，電腦先代打' };
  const gone = i => OFF[H.off?.[i]] ? H.off[i] : '';
  const offTag = (i, short) => { const k = gone(i), el = short ? 'i' : 'small'; return k ? '<' + el + ' class="pt-off' + (k === 'rest' || k === 'idle' ? '' : ' cut') + '">' + (short ? OFF[k].replace('電腦', '') : OFF[k].replace('電腦', '<i>電腦</i>')) + '</' + el + '>' : ''; };
  // 前兩句被整，後兩句整到人。第幾句就是語音檔 talk-<誰>-<幾>，改字要重錄
  const TALK = {
    niu:  ['我酒都醒了！', '這杯先欠著！', '來，喝！', '聽不到聽不到！'],
    geng: ['我早就算到了，只是沒躲掉。', '今天流年不利。', '命盤說你今天破財。', '這叫天意。'],
    wen:  ['欸，沛董救我！', '這個不在活動流程裡！', '活動開始囉！', '大家幫他拍拍手！'],
    xin:  ['正能量，先暫停一下。', '沒關係，我很好。', '偷補一槍！', '幫你包起來，不用謝！'],
    xian: ['等等，我還沒反應過來。', '我的豆花。', '哎呀，手又滑了。', '慢慢來，比較快。'],
    ami:  ['我剛剛在睡覺欸。', 'AI 沒跟我說會這樣。', '蛤？我什麼都沒做啊。', 'AI 叫我這樣走的。'],
    jing: ['這筆我記下來了。', '退件！我要退件！', '資料不齊，下一位。', '請補件。'],
    qi:   ['我的妝都花了啦！', '不要拍！', '借我拍一張。', '粉絲又多一個。'],
    kai:  ['有意思。', '這是你的選擇。', '我說過我會過去。', '給你選擇。'],
  };
  // 本機直接開這一頁：自己跟三台電腦玩，測試用。?c=niu,kai,ami,wen 指定角色、?seed=1 固定亂數，重新整理接著玩
  function solo() {
    const q = new URLSearchParams(location.search), KEY = 'qsj.richman.solo.0101d', old = q.has('seed') ? null : JSON.parse(sessionStorage.getItem(KEY) || 'null');
    const game = old || { chars: (q.get('c') || 'ami,geng,wen,niu').split(','), seed: +(q.get('seed') || Math.random() * 4294967296) >>> 0, log: [] };
    return { game, me: 0, seats: game.seats || game.chars.map(() => ({})), host: true, drives: i => i !== 0, put(id) { game.log.push(id); sessionStorage.setItem(KEY, JSON.stringify(game)); }, done() { sessionStorage.removeItem(KEY); location.reload(); } };
  }
  let s = H.game.from || X.open(H.game.chars, H.game.seed), at = 0, view = null, stats = null, aim = null, full = false, busy = false, sent = false, hurry = false, shownAt = 0, played = null, mood = [];

  // ===== 小工具 =====
  const who = c => Q.CHARS.find(x => x.id === c).def;
  const alias = i => (view || s).players[i].alias;   // 猜拳輸了被改的怪名字
  const called = i => alias(i) || H.seats[i]?.n || (i === ME ? '你' : who((view || s).players[i].c)), nick = i => safe(called(i));   // 掛在人身上、名牌、排名用的：連線時是玩家自己取的名字
  const name = i => i === ME ? '你' : nick(i);   // 旁白用的，講到自己就說「你」
  const safe = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');   // 暱稱是別人打的字
  const money = n => '$' + Math.abs(n).toLocaleString('en-US');
  const img = (src, cls = '', alt = '') => '<img class="' + cls + '" alt="' + alt + '" src="art/' + src + '">';
  // 角色只有一張 3×3 姿勢圖（art/rich/doll-*.webp），全部畫面共用；頭像是同一張圖放大站姿的頭
  const POSE = { stand: 0, joy: 1, cry: 2, rich: 9, broke: 10, robbed: 11, mad: 12, champ: 13 };   // 9 起是專屬反應（act-*.webp）。 第二列是往右下走、第三列是往右上走（背面），由 CSS 的 walk 動畫輪播
  const pic = n => 'url(art/rich/' + X.pic(n) + '.webp)';
  const doll = (c, cls = '', pose = POSE.stand) => '<span class="pt-doll ' + cls + '" data-c="' + c + '" data-pose="' + pose + '" role="img" aria-label="' + who(c) + '" style="background-image:' + pic('doll-' + c) + '"></span>';
  // 專屬反應：收大錢、踩豪宅、房子被搶、準備報復、奪冠兩格（輪流播）。只有原本的打扮有畫；變裝、換髮型、臉上有塗鴉、半身像用原本的高興或大哭
  const BASE = [1, 2, 2, 1, 1], base = pose => pose > 8 ? BASE[pose - 9] : pose;
  const act = (c, cls, pose) => '<span class="pt-doll pt-act ' + cls + (pose === POSE.champ ? ' champ' : '') + '" data-c="' + c + '" role="img" aria-label="' + who(c) + '" style="background-image:' + pic('act-' + c) + ';background-position:' + (pose - 9) % 3 * 50 + '% ' + (pose > 11 ? 100 : 0) + '%"></span>';
  // 搭檔裝在球裡：地圖上、跟在後面都是一顆球，踩到或幫上忙的時候才打開，人從裡面跳出來。最後一張是碗的前緣，擋在腳前面
  const pod = (c, open) => sprite('pod' + (view.pod[c] ?? 0) + (open ? 'x' : ''), 'pt-pod');
  const hatch = (c, pose = POSE.joy) => '<span class="pt-hatch">' + pod(c, true) + doll(c, '', pose) + pod(c, true) + '</span>';
  const head = (c, cls = 'head') => doll(c, cls + ' pt-head');
  const button = (key, text, cls = '', off = false) => '<button data-key="' + key + '" class="' + cls + '"' + (off ? ' disabled' : '') + '>' + text + '</button>';
  const line = (c, good) => { const n = (good ? 2 : 0) + Math.floor(Math.random() * 2); return { quote: TALK[c][n], clip: 'talk-' + c + '-' + n }; };
  // 半身像：站立、高興、大哭三格（從同一張姿勢圖切出來，解析度比較高），名牌、對決、主角都用它
  const bust = (c, cls = '', pose = POSE.stand) => '<span class="pt-bust ' + cls + '" data-pose="' + pose + '" role="img" aria-label="' + who(c) + '" style="background-image:' + pic('bust-' + c) + '"></span>';
  const ui = (n, cls = '', alt = '') => img('rich/ui-' + n + '.webp', cls, alt);
  const cardArt = (id, cls = '') => '<span class="pt-card-face ' + cls + '">' + img('rich/card-' + id + '.webp') + '<b>' + X.CARDS[id].n + '</b></span>';
  // 騎乘圖是人和坐騎畫在一起的（手才握得到把手）：ride-<代號> 3×3，野豬機車跑車的正面、背面，飛碟正面背面，踩貢丸（貢丸自己會滾，另外畫）；ride-<代號>-x 是變裝、-h 是惡搞髮型，一套一列
  const MOUNTS = ['boar', 'scooter', 'car', 'ufo'], BED = { jail: 'fx-cell', hospital: 'fx-bed' };
  const style = p => p.dress ? { s: '-x', k: p.dress.k, n: X.LOOKS[p.c].length } : p.out ? { s: '-b', k: 0, n: 2 } : p.hair ? { s: '-h', k: p.hair.k, n: X.HAIRS.length } : p.gown ? { s: '-g', k: 0, n: 2 } : null;   // 現在用哪張圖的第幾套
  // 病患服 -g：上排站、得意、難過，下排是逃院（跑兩格、被抓）。九個人各畫各的，有人住院才下載
  const gowns = c => preload(['doll-' + c + '-g', 'ride-' + c + '-g', ...(c === 'wen' ? ['fly-wen-g'] : []), 'nurse']);
  const cel = (n, k, r = 2, cls = 'pt-reel') => '<span class="' + cls + '" style="background:url(art/rich/' + n + '.webp) ' + k % 3 * 50 + '% ' + (k > 2 ? 100 : 0) + '%/300% ' + r * 100 + '%"></span>';   // 三欄的圖取第 k 格
  // 破產變鬼 -b：上排飄兩格、嚇人，下排偷笑、爬出來、附身。九個人各畫各的，玩這個模式才下載
  const ghoul = i => k => cel('doll-' + view.players[i].c + '-b', k), GLYPH = { soul: 0, strings: 1, house: 2, wisp: 3, lotus: 4, lamp: 5 }, glyph = (n, cls = 'pt-thumb pt-cel') => cel('fx-ghosticons', GLYPH[n], 2, cls);
  const spirits = () => X.MODES[s.mode].knock && preload([...s.players.map(p => 'doll-' + p.c + '-b'), 'fx-gate', 'fx-wisp', 'fx-haunt', 'fx-ghosticons', 'fx-rebirth'], true);
  // 臉上的塗鴉：筆跡畫在 62×62 的方格裡，FACES 記著每張圖每一格的臉在哪（中心橫、直、方格邊長，千分比；歪幾度），所以換姿勢、換裝、騎車都貼得準
  const FACES = Q.PartyFaces;
  const INKS = [['黑', '#17110d'], ['白', '#fff'], ['紅', '#e0262e'], ['橘', '#ff8a1f'], ['黃', '#ffd91a'], ['綠', '#1fa24a'], ['藍', '#1d6fe0'], ['粉紅', '#ff6fae']], NIBS = [['細', 1.6], ['中', 3.2], ['粗', 6.4], ['特粗', 12.8]];
  const strokes = d => d.split('.').filter(Boolean).map((t, n, all) => {
    const [pen, ...q] = t.match(/../g).map((x, k) => k ? [X.GRID.indexOf(x[0]), X.GRID.indexOf(x[1])] : x), mid = (a, b) => (a[0] + b[0]) / 2 + ' ' + (a[1] + b[1]) / 2;
    return '<path pathLength="1" stroke="' + INKS[pen[0]][1] + '" stroke-width="' + NIBS[pen[1]][1] + '" style="--n:' + n + ';--of:' + all.length + '" d="M' + q[0].join(' ') + q.slice(1, -1).map((a, k) => 'Q' + a.join(' ') + ' ' + mid(a, q[k + 2])).join('') + 'L' + q.at(-1).join(' ') + '"/>';
  }).join('');
  const lines = d => '<svg class="pt-ink" viewBox="0 0 61 61" aria-hidden="true">' + strokes(d) + '</svg>';
  const FACE0 = c => FACES['doll-' + c][0][3];   // 畫的時候臉是站姿的角度，其他姿勢跟它比歪多少
  const inked = (html, p, sheet, n, z = 1, x = 0, y = 0) => {   // z、x、y：半身像是從大圖放大切出來的
    const at = (f, cls) => f ? lines(p.ink).replace('"pt-ink"', '"pt-ink' + cls + '" style="left:' + ((f[0] - f[2] / 2) / 10 * z - x * 100).toFixed(1) + '%;top:' + ((f[1] - f[2] / 2) / 10 * z - y * 100).toFixed(1) + '%;width:' + (f[2] / 10 * z).toFixed(1) + '%;rotate:' + (f[3] - FACE0(p.c)) + 'deg"') : '';
    return p.ink ? html.replace('class="', 'class="inked ').replace(/<\/span>$/, at(FACES[sheet]?.[n], '') + (sheet === 'doll-' + p.c ? at(FACES[sheet][4], ' go') : '') + '</span>') : html;
  };
  // 粉紅超跑：六格抬轎的圖，人坐在轎窗後面，跟著轎子一起晃（每一格窗戶的位置寫在 party.css 的 pt-fare）。從背後看是回頭往後看
  const sedan = (p, up) => '<span class="pt-body sit pt-sedan' + (up ? ' rear' : '') + (p.lame ? ' sick' : '') + '" role="img" aria-label="' + who(p.c) + '坐粉紅超跑"><i></i><span class="pt-fare">' + figure(p, '', POSE.joy) + '</span></span>';
  const rider = (p, up = 0) => {
    if (p.ride === 'pink') return sedan(p, up);
    const worn = p.ride !== 'ball' && style(p), k = MOUNTS.indexOf(p.ride), n = worn ? worn.k * 4 + k : k < 0 ? 8 : k === 3 ? 6 + up : k + up * 3, cols = worn ? 4 : 3, rows = worn ? worn.s === '-g' ? 1 : worn.n : 3;
    return inked('<span class="pt-doll pt-body sit' + (worn ? '' : Q.PartyGear(p, INKS, true)) + '" data-c="' + p.c + '" role="img" aria-label="' + who(p.c) + '" style="background:' + pic('ride-' + p.c + (worn ? worn.s : '')) + ' ' + n % cols * 100 / (cols - 1) + '% ' + Math.floor(n / cols) * 100 / (rows - 1 || 1) + '%/' + cols * 100 + '% ' + rows * 100 + '%"></span>', p, 'ride-' + p.c + (worn ? worn.s : ''), n);
  };
  // 雯雯的大招：坐在長翅膀的車裡沿著格子飛。fly-wen 3×2，正面、背面各三格（翅膀舉高、張平、往下拍）；-x 是變裝、-h 是惡搞髮型，一套一格
  const flyer = (p, up) => { const z = style(p), n = 'fly-' + p.c + (z ? z.s : ''); return inked('<span class="pt-doll pt-body sit pt-jet' + (z ? ' one' : up ? ' rear' : '') + '" data-c="' + p.c + '" role="img" aria-label="' + who(p.c) + '開著飛天車" style="background:' + pic(n) + ' ' + (z ? z.k * 50 : 50) + '% ' + (up && !z ? 100 : 0) + '%/300% ' + (z ? 100 : 200) + '%"></span>', p, n, z ? z.k : up ? 4 : 1); };
  // 坐牢、住院：人和籠子、病床畫在同一張圖，左格坐牢、右格住院
  const cell = p => inked('<span class="pt-doll pt-body pt-stay" data-c="' + p.c + '" role="img" aria-label="' + who(p.c) + (p.stay.k === 'jail' ? '坐牢中' : '住院中') + '" style="background:' + pic('stay-' + p.c) + ' ' + (p.stay.k === 'jail' ? 0 : 100) + '% 0/200% 100%"></span>', p, 'stay-' + p.c, +(p.stay.k !== 'jail'));
  // 睡著的樣子：每個人的睡相都不一樣，被麻醉、催眠的時候才會出現
  const sleeper = p => inked('<span class="pt-doll pt-body pt-nap" data-c="' + p.c + '" role="img" aria-label="' + who(p.c) + '睡著了" style="background:url(art/rich/sleep-' + p.c + '.webp) 0 0/100% 100%"></span>', p, 'sleep-' + p.c, 0);
  const HANDART = ['rock', 'paper', 'scissors'], NICE = ['stylist', 'seer', 'dealer', 'crew', 'scam'];   // 碰到不會吃虧的路人
  // 這回合開工程車的人（人和車畫在同一張）
  const digger = p => inked('<span class="pt-doll pt-body sit" data-c="' + p.c + '" role="img" aria-label="' + who(p.c) + '開工程車" style="background:url(art/rich/dozer-' + p.c + '.webp) 0 0/100% 100%"></span>', p, 'dozer-' + p.c, 0);
  // 變裝後的樣子：一套一列，站、得意、丟臉三格；頭像是同一張圖放大上半身
  const suit = (c, z, cls = '', pose = POSE.stand) => '<span class="pt-doll worn' + (z.s === '-h' ? ' hairy' + (z.k === 1 ? '' : ' tall') : '') + ' ' + cls + '" data-c="' + c + '" role="img" aria-label="' + who(c) + '" style="background-image:' + pic('doll-' + c + z.s) + ';background-size:300% ' + z.n * 100 + '%;background-position:' + pose * 50 + '% ' + z.k * 100 / (z.n - 1) + '%"></span>';
  const outfit = (c, k, cls, pose) => suit(c, { s: '-x', k, n: X.LOOKS[c].length }, cls, pose), groom = (c, k, cls, pose) => suit(c, { s: '-h', k, n: X.HAIRS.length }, cls, pose);   // 變裝、惡搞髮型
  // 對局裡的人一律用這兩個，換裝才會每個地方一起換
  const hasHonor = p => !!p.medals && Object.keys(X.HONORS).some(k => X.level(p, k) > 0);
  // 群魔亂舞：挑好身分的壞人，全身、半身、名牌、頒獎臺都換成那個身分的圖，得意的時候用出手那張
  const guise = (n, label, cls = '') => '<span class="' + cls + ' pt-fiend" role="img" aria-label="' + label + '" style="background-image:' + pic(n) + '"></span>';
  const masked = p => p.evil?.id && !p.dress;   // 冠軍幫墊底的壞人換裝，上台就穿那套
  const fiend = (p, cls, pose) => guise(X.EVILS[p.evil.id].art + ([1, 2].includes(base(pose)) && pose !== POSE.cry && pose !== POSE.broke && pose !== POSE.robbed ? '2' : ''), X.EVILS[p.evil.id].n, cls);
  const figure = (p, cls = '', pose = POSE.stand) => { if (masked(p)) return fiend(p, 'pt-doll ' + cls, pose); const z = style(p); if (pose > 8 && !z && !p.ink && !hasHonor(p)) return act(p.c, cls, pose); pose = base(pose); return z ? inked(suit(p.c, z, cls, pose), p, 'doll-' + p.c + z.s, z.k * 3 + pose) : inked(doll(p.c, cls + Q.PartyGear(p, INKS), pose), p, 'doll-' + p.c, pose); };
  const body = (i, cls, pose) => figure(view.players[i], cls, pose);
  // 臉部特寫：畫臉的畫板、被畫的演出、賽後的黑歷史。整塊剛好是筆跡那個方格
  const closeup = (p, d, cls = '') => {
    const z = style(p), [x, y, side] = FACES['doll-' + p.c + (z ? z.s : '')][z ? z.k * 3 : 0], k = 100 / side;
    return '<span class="pt-pad ' + cls + '">' + figure({ ...p, ink: null }).replace('style="', 'style="width:' + k * 1000 + '%;left:' + (side / 2 - x) * k + '%;top:' + (side / 2 - y) * k + '%;') + lines(d || '') + '</span>';
  };
  const chest = (i, cls = '', pose = POSE.stand) => {
    const p = view.players[i], z = style(p); if (masked(p)) return fiend(p, 'pt-bust ' + cls, pose);
    pose = base(pose);
     if (!z) return inked(bust(p.c, cls, pose), p, 'bust-' + p.c, pose);
    const h = z.n * 1.5;
    return inked('<span class="pt-bust worn ' + cls + '" role="img" aria-label="' + who(p.c) + '" style="background:' + pic('doll-' + p.c + z.s) + ' ' + (pose * 1.5 + .25) / .035 + '% ' + (z.k * 1.5 + .04) * 100 / (h - 1) + '%/450% ' + h * 100 + '% no-repeat"></span>', p, 'doll-' + p.c + z.s, z.k * 3 + pose, 1.5, .25, .04);
  };
  const sprite = (n, cls = '') => img('rich/' + n + '.webp', cls);
  const icon = g => 'god-' + g.k + (g.k === 'poor' ? { undefined: '-s', loan: '' }[g.f || undefined] ?? '-' + g.f : X.GODS[g.k].one || g.big ? '' : '-s');   // 語音檔名；圖檔名用 X.idol
  const idol = (g, laugh) => sprite(X.idol(g) + (laugh ? '2' : ''), 'pt-idol' + (g.big || g.k === 'poor' ? ' big' : ''));   // 神明：平常、登場大笑；大神小神各有各的圖
  const pic6 = (n, k, cls = 'pt-prowl') => '<span class="' + cls + '" style="background:url(art/rich/poor-' + n + '.webp) ' + k % 3 * 50 + '% ' + (k > 2 ? 100 : 0) + '%/300% 200%"></span>';   // 窮神的六格圖：dance 變身、pose 收尾、walk 在路上（找人、走兩步、發現、撲上去、吃便當）
  const reds = () => [...view.gifts, ...view.fakes.map(f => f.t)];   // 假紅包混在真的裡面，畫面上不能分得出來
  const minion = g => g.startsWith('god-') ? idol({ k: g.slice(4) }) : folkArt(g), minionName = g => g.startsWith('god-') ? X.god({ k: g.slice(4) }).n : X.FOLKS[g].n;   // 壞人收的小弟：歪神或路人
  const CURSE = { punk: 'npc-punk', poor: 'god-poor', thief: 'npc-thief', imp: 'god-imp', devil: 'god-devil', beggar: 'npc-beggar', scam: 'npc-scam' };   // 壞人的聲音。野狗只有叫聲
  const folkArt = (k, act) => X.HIRES[k]?.art ? sprite(X.HIRES[k].art) : sprite('npc-' + k + (act ? '2' : ''));   // 路人和惡人：平常、出手；救護車、麻醉針、放氣、加料沒有人物圖
  const OMENART = ['fx-gold', 'fx-envelope', '', 'fx-poop', 'fx-pot'];
  // 別人要對你做什麼：一張卡，或一位請來的惡人
  const plot = c => { const k = c.split(':')[1]; return k ? { ...X.HIRES[k], art: folkArt(k).replace('class="', 'class="pt-thumb ') } : { ...X.CARDS[c], art: cardArt(c, 'mid') }; };
  const GIFT = img('rich/gift.webp', 'pt-gift', '大紅包');
  const fresh = o => structuredClone(o);

  // ===== 聲音 =====
  const spare = () => Math.max(1, Math.ceil(s.mins - (+H.game.spent || 0) / 60000));   // 計時局還剩幾分鐘。真正喊停的是房主寫進清單的 'bell'
  const lurkers = () => preload([...view.players.map(p => 'role-' + p.c), ...view.players.map(p => 'wolf-' + p.c), ...Object.keys(X.EVILS).map(k => 'ult-' + k)].map(n => 'gag-' + n).concat('fx-night', 'room-night', 'fx-dawn'), true);   // 只有群魔亂舞會用到的圖，開局後在背後抓
  const sing = () => { H.music?.(s.ask.k !== 'over' && (s.mins ? !!s.last || spare() <= 3 : s.gate != null || s.round > (s.last || 16) - 2)); };   // 最後兩輪、最後三分鐘換成趕時間的版本；不限輪數的從第 15 輪開始
  const modeArt = k => img('rich/' + (X.MODES[k].art || 'mode-' + k) + '.webp', 'pt-place');
  const sfx = (n, rate) => { if (!hurry) SOUND.play(n, rate); }, speak = n => { if (n && !hurry) SOUND.voice(n); };
  const ENGINE = { scooter: 'scooter', car: 'car', boar: 'boar', ball: 'bounce', ufo: 'ufo', pink: 'temple' };
  // 會用到的聲音，照重要的先抓
  const judgeArt = (i, lost = false, cls = '') => '<span class="pt-judge-art' + (lost ? ' lost' : '') + (cls ? ' ' + cls : '') + '" role="img" aria-label="' + who(view.players[i].c) + (lost ? '假髮飛走' : '審判長') + '" style="background-image:' + pic('judge-' + view.players[i].c) + '"></span>';
  const COURT_DESTS = { jail: '二林監獄', hospital: '彰基醫院', clinic: '員基醫院' };
  // 一人一張圖集。前六格是指控，另六格是該案的目擊者或美顏照。
  const COURT_ACTS = {
    indecent: { cell: 0, reaction: 7, sound: 'camera' },
    order:    { cell: 1, reaction: 8, sound: 'laugh' },
    fraud:    { cell: 2, reaction: 6, sound: 'broke' },
    dizzy:    { cell: 3, reaction: 9, sound: 'warp' },
    nervous:  { cell: 4, reaction: 10, sound: 'gas' },
    mental:   { cell: 5, reaction: 11, sound: 'coin' },
  };
  // 法官與場景圖集同序，每人的喊冤台詞按照被告動作格排列。
  const COURT_PLEAS = {
    ami:  ['買兩包才送飛吻！','骰子聽不見啊！','約會前我有睡飽啊！','它真的有震動啦！','我在等它骰出六！','它昨天還有一千塊！'],
    geng: ['這身是神明指定的！','我是叫大家來收驚！','那是我上輩子的頭髮！','飯熟了，運就來了！','我抽到下下籤啦！','牠自己要算雞運的！'],
    jing: ['每張都有開發票！','我在趕月底結案！','我哪知道印章會沾臉！','誰把熱狗換掉了！','我連上廁所都要補件！','牠藏了那麼多零錢！'],
    kai:  ['這叫開運紅包場！','我在通知大家搶紅包！','帽子戴好就一樣了！','我在存壓歲錢！','紅包先借我擦一下！','我跟它是真心的！'],
    niu:  ['比賽又沒說要真肌肉！','我只加了一點重量！','珍珠是後來才黏的！','教練說要多練胸！','我真的有點微冰！','鮮奶茶當然要現擠！'],
    qi:   ['是紅鶴先穿粉紅的！','安可也是你們喊的！','睫毛掉了也算詐欺？','牠剛剛有跟我合唱！','我跳的是夾腿舞！','鏡子裡那位答應了！'],
    wen:  ['超人也穿在外面啊！','我是怕團員走丟！','照片是上山前拍的！','這雙走餓了還能吃！','最近的廁所還有幾公里？','它真的燒到冒煙了！'],
    xian: ['不然兩手怎麼找零！','豆花好了要通知客人！','我拍完才翻車的！','這碗有扣安全帶！','先幫我接一下豆花！','這顆粉圓還有救！'],
    xin:  ['工地規定要放三角錐！','我有照施工時間啊！','這是水泥，洗了就好！','我在試氣密啊！','我只想拆個膜啊！','雞是易碎品啊！'],
  };
  const courtIndex = Object.keys(COURT_PLEAS);
  // 兩院共用處分等級與既有動作 ID。指控內容依去處、被告決定，重連不再抽一次。
  // 彰基原圖的笑點直接放在案名裡，讓選案的人知道會演哪一件事。
  const HOSPITAL_STORIES = {
    ami: ['拿拖鞋接電話','坐馬桶等六點','幫錢包做急救'],
    geng: ['用電鍋算命','抱籤筒找廁所','幫雞看手相'],
    jing: ['把印泥當番茄醬','上廁所還在補件','替撲滿做健檢'],
    kai: ['逼撲滿吞紅包','拿紅包擦屁股','向紅包求婚'],
    niu: ['拿珍奶練臥推','喝微冰喝到腿軟','抱乳牛擠奶茶'],
    qi: ['抓魚來合唱','憋尿跳安可曲','向鏡子求婚'],
    wen: ['穿麵包去爬山','憋尿衝下山','幫包子量體溫'],
    xian: ['戴碗騎機車','憋尿還端三碗','幫粉圓動手術'],
    xin: ['幫磚頭打氣','把雙腿包在一起','幫雞貼保護膜'],
  };
  const CLINIC_CASES = {
    dizzy: { pose: 'foot', sound: 'fall', reaction: 7, motion: 'tumble', stories: {
      ami: ['睡著還練跨欄','我夢裡有跳過去！'], geng: ['跌倒也要算命','我算到會跌，沒算到今天！'],
      jing: ['滑倒還在蓋章','這張先蓋，等等再扶我！'], kai: ['假摔討紅包','這包是慰問金！'],
      niu: ['摔倒先救珍奶','人有健保，珍奶沒有！'], qi: ['假摔還找鏡頭','跌倒也有我的好看角度！'],
      wen: ['帶頭示範滑倒','我說跟著走，沒說跟著摔！'], xian: ['拿豆花拖地','地板自己要加糖的！'],
      xin: ['吹泡泡摔進工地','我有戴隱形安全帽！'],
    } },
    nervous: { sound: 'car', reaction: 8, motion: 'race', stories: {
      ami: ['夢遊騎機車','是枕頭叫的車！','scooter'], geng: ['騎野豬去收驚','牠比我還需要收驚！','boar'],
      jing: ['騎車追著人補件','你簽完我就煞車！','scooter'], kai: ['坐花轎搶紅包','我只說要紅的車！','pink'],
      niu: ['騎野豬送珍奶','牠自己勾選急件的！','boar'], qi: ['開跑車躲粉絲','後面那個是我經紀人！','car'],
      wen: ['帶團飆機車','最後一台記得關燈！','scooter'], xian: ['開怪手送豆花','他說要超大碗的！','dozer'],
      xin: ['開怪手搶車位','我只是把格子挖大一點！','dozer'],
    } },
    mental: { sound: 'hop', reaction: 9, motion: 'balance', stories: {
      ami: ['拿肉圓當水床','誰把我的床淋醬油！','ufo'], geng: ['坐貢丸練打坐','師父說心要圓！','ball'],
      jing: ['坐肉圓去催件','這件今天一定要送達！','ufo'], kai: ['拿貢丸當坐騎','這顆有保第三責任險！','ball'],
      niu: ['坐貢丸練核心','教練說要用瑜伽球！','ball'], qi: ['踩肉圓走秀','伸展台怎麼還有餡！','ufo'],
      wen: ['爬貢丸當攻頂','山友都在山腳等我！','ball'], xian: ['把貢丸當粉圓','我就多煮了兩分鐘！','ball'],
      xin: ['坐肉圓驗防水','醬汁沒滲進去，合格！','ufo'],
    } },
  };
  const courtCell = (i, rows = 4) => i % 3 * 50 + '% ' + Math.floor(i / 3) * 100 / (rows - 1) + '%';
  const courtFilm = c => 'cine/court-' + c + '.webp';
  function courtCase(dest, charge, c) {
    const info = X.COURT_CASES[dest === 'jail' ? 'jail' : 'hospital'][charge];
    if (dest === 'clinic') {
      const { stories, pose, sound, reaction, motion } = CLINIC_CASES[charge];
      const [n, reply, ride = pose] = stories[c];
      return { n, reply, sound, reaction, motion, file: sceneFile('skid', c), cell: skidCells.indexOf(ride), rows: 3, d: info.d };
    }
    const act = COURT_ACTS[charge];
    const n = dest === 'hospital' ? HOSPITAL_STORIES[c][act.cell - COURT_ACTS.dizzy.cell] : info.n;
    return { ...act, n, reply: COURT_PLEAS[c][act.cell], motion: charge, file: courtFilm(c), rows: 4, d: info.d };
  }
  const caseFor = (e, b = e.b) => courtCase(e.dest, e.charge, view.players[b].c);
  const courtBench = 'art/rich/court-acts.webp';
  const filmCache = new Map();
  function loadFilm(path) {
    const file = new URL(path, document.baseURI).href;
    if (!filmCache.has(file)) {
      const im = new Image();
      im.src = file;
      filmCache.set(file, im.decode().then(() => true, () => { filmCache.delete(file); return false; }));
    }
    return filmCache.get(file);
  }
  const preloadScenes = files => Promise.all(files.map(loadFilm));
  // CDN 單檔失敗時改向遊戲本站取原圖，成功的圖層不必跟著重抓。
  async function courtSource(file) {
    const url = new URL(file, document.baseURI);
    if (await loadFilm(url.href)) return url.href;
    if (parent === window || url.origin === parent.location.origin) return null;
    const backup = new URL(file, parent.location.href);
    return await loadFilm(backup.href) ? backup.href : null;
  }
  function prepareCourt(c) {
    loadFilm(courtFilm('sets'));
    loadFilm(courtBench);
    if (c) loadFilm(courtFilm(c));
  }
  // 選案、演出、上訴共用同一格。各層獨立換圖，慢到的圖只能更新原本那一場。
  function courtSprite(cls, file, cell, rows, fallback = '') {
    return '<i class="' + cls + '" data-film="' + file + '" style="background-position:' + courtCell(cell,rows) +
      ';background-size:300% ' + rows * 100 + '%">' + fallback + '</i>';
  }
  const courtHero = (act, cls, fallback) => courtSprite(cls, act.file, act.cell, act.rows, fallback);
  function showFilms(root) {
    for (const el of root.querySelectorAll('[data-film]')) {
      const file = el.dataset.film;
      courtSource(file).then(url => {
        if (!url || !el.isConnected) return;
        el.replaceChildren();
        el.style.backgroundImage = 'url("' + url + '")';
        el.classList.add('loaded');
      });
    }
  }
  async function courtAct(e) {
    const el = $('.pt-cut');
    if (!el || hurry) return;
    const a = view.players[e.a].c, b = view.players[e.b].c, act = caseFor(e);
    const j = courtIndex.indexOf(a), place = courtIndex.indexOf(b), sets = courtFilm('sets');
    // 押送在上訴之後才需要，不能讓它或場景圖拖掉整場指控。
    prepareCourt(b);
    const ready = loadFilm(act.file);
    loadFilm(sceneFile('escort', b));
    await Promise.race([ready, wait(800)]);
    if (hurry || !el.isConnected) return;
    const judge = courtSprite('pt-point', courtBench, j, 3, judgeArt(e.a));
    const hero = courtHero(act, 'pt-performance', doll(b,'',e.charge === 'order' ? POSE.joy : POSE.cry));
    const proof = e.charge === 'fraud';
    const witness = courtSprite(proof ? 'pt-photo' : 'pt-witness', courtFilm(b), act.reaction, 4);
    const extra = {
      order: '<div class="pt-echo"><i></i><i></i><i></i></div>',
      dizzy: '<i class="pt-ring"></i>',
    };
    el.innerHTML = '<section class="pt-court-act act-' + act.motion + '" data-accused="' + b + '" data-dest="' + e.dest + '">' +
      '<div class="pt-shot-bg"></div><div class="pt-shot-scene">' +
        (proof ? '<div class="pt-proof">' + witness + '</div>' : witness) +
        '<div class="pt-star">' + hero + '</div>' + (extra[act.motion] || '') +
        '<div class="pt-preside">' + judge + '</div>' +
      '</div><strong>' + act.n + '</strong>' +
      '<footer><b>' + nick(e.a) + '</b><em>指控</em><b>' + nick(e.b) + '</b></footer></section>';
    const stage = el.firstElementChild;
    showFilms(stage);
    courtSource(sets).then(url => {
      if (url && stage.isConnected) stage.style.setProperty('--scene', 'url("' + url + '") ' + courtCell(place,3) + '/300% 300%');
    });
    el.className = 'pt-cut on court-act';
    try {
      sfx(act.sound);
      await wait(3600);
    } finally {
      el.classList.remove('on','court-act');
      stage.remove();
    }
  }

  let courtTimer = 0, courtCd = 0;
  function stopCourtClock() { clearTimeout(courtTimer); clearInterval(courtCd); courtTimer = courtCd = 0; $('.pt-court-cd')?.remove(); }
  function startCourtClock(ms) {
    stopCourtClock();
    const end = Date.now() + ms, bar = $('.pt-clock');
    if (bar) { bar.style.animationDuration = ms + 'ms'; bar.classList.remove('on'); void bar.offsetWidth; bar.classList.add('on'); }
    const box = $('.pt-arena .pt-duel-title');
    let cd = box?.querySelector('.pt-court-cd');
    if (box && !cd) { cd = document.createElement('i'); cd.className = 'pt-court-cd'; box.append(cd); }
    const tickCd = () => { if (!cd?.isConnected) return stopCourtClock(); const left = Math.max(0, Math.ceil((end - Date.now()) / 1000)); cd.textContent = left + ' 秒'; cd.classList.toggle('hot', left <= 2); };
    tickCd(); courtCd = setInterval(tickCd, 120);
  }
  const clips = chars => [...new Set(['roll', 'clink', 'gulp', 'hop', 'coin', 'pay', 'cash', 'up', 'lose', 'whoosh', 'poof', 'win', 'boom', 'door', 'card', 'pick', 'build', 'bless', 'evil', 'curse', 'gong', 'wreck', 'fall', 'hit', 'slip', 'ambulance', 'police', 'cell', 'monitor', 'dog', 'scooter', 'car', 'boar', 'bounce', 'ufo',
    ...chars.flatMap(c => [0, 1, 2, 3].map(n => 'talk-' + c + '-' + n)), ...X.COLLEAGUES.map(c => 'talk-' + c + '-2'), 'say-turn', 'say-go', ...Object.keys(X.SPOTS).filter(k => k !== 'court').map(k => 'spot-' + k), ...Object.keys(X.GODS).flatMap(k => X.GODS[k].one ? ['god-' + k] : ['god-' + k, 'god-' + k + '-s']), ...['cop', 'crew', 'beggar', 'stylist', 'seer', 'thief', 'punk', 'punk-go', 'punk-no', 'scam', 'scam-run'].map(k => 'npc-' + k), ...['thief', 'robber', 'spy', 'thug', 'nurse'].map(k => 'hire-' + k), 'npc-farmer', 'npc-ball', 'elope',
    ...chars.flatMap(c => ['ult-' + c, ...X.LOOKS[c].map((x, n) => 'look-' + c + '-' + (x[2] || n))]), ...['half', 'last', 'duel', 'more', 'grab', 'gift', 'yes', 'laugh', 'no', 'zone', 'nope', 'pact', 'betray', 'avenge', 'rewind', 'nuke', 'dream', 'prank', 'name', 'hair', 'poop', 'ink', 'dark', 'dawn', 'sue', 'vote', 'final', 'guilty', 'free', 'caught', 'fair', 'jester', 'truth'].map(n => 'say-' + n), ...['s', 'baby', 'court', 'king', 'truck', 'morph', 'enter', 'lock'].map(n => 'god-poor-' + n), ...Object.keys(X.NEWS).map(k => 'news-' + k), 'god-mazu-back', 'god-mazu-no',
    'nuke', 'missile', 'mine', 'fuse', 'cuffs', 'tiger', 'ghost', 'temple', 'crackers', 'camera', 'laugh', 'cheer', 'train', 'water', 'rooster', 'robot', 'dozer', 'gas', 'snore', 'bwei', 'gavel', 'shuffle', 'warp', 'rewind', 'scissors', 'down', 'heart', 'lock', 'shield', 'turtle', 'storm', 'taxi', 'injection', 'ice', 'firework', 'broke', 'shop', 'stamp', 'gasp', 'morph', 'ink', 'film'])];

  // ===== 等待與演出 =====
  // 節奏都在這裡調。每件事依字數停留，看得完才換下一件；跳過只跳眼前這一件，不會連後面一起加速
  const STEP = 320;   // 走一格
  const read = (text, min = 1100) => Math.min(3600, Math.max(min, 700 + text.replace(/<[^>]*>/g, '').length * 60));
  // 大招進場約 320ms，留足看圖和讀招式的時間。追趕進度、點擊跳過仍由 wait 處理。
  const showcase = o => cut(o, Math.max(4400, Math.min(5600, 1600 + (o.title + o.text + o.quote).length * 72)));
  let beat = 0;   // 這件事開始的時間，剛出現的瞬間不給跳
  const naps = new Set(), wake = () => [...naps].forEach(end => end());
  const wait = ms => new Promise(done => {
    const id = setTimeout(end, hurry ? ms * .15 : ms);
    naps.add(end);
    function end() { clearTimeout(id); naps.delete(end); done(); }
  });
  const heard = () => hurry ? 0 : wait(Math.min(2400, SOUND.left()));   // 語音還沒講完就等它講完
  const $ = q => root.querySelector(q);
  // 旁白：左邊是誰的事，底色是他的顏色；空字串就收起來
  let said = null;   // 旁白最後講的那句：他斷線、回來時照原句重寫一次，標示才會跟著變
  const say = (text, i = view.turn) => { said = [text, i]; const el = $('.pt-say'); if (!el) return; el.style.setProperty('--player', i == null ? '#5c0a12' : colors[i]); el.innerHTML = text && (i == null ? '' : chest(i, '', mood[i])) + '<span>' + text + (i != null ? offTag(i) : '') + '</span>'; };
  const tell = (text, i) => { say(text, i); return wait(read(text)); };
  // look：band 橫幅（預設）、news 快報、play 出牌、ranks 排名
  async function cut(o, ms = read(o.title + (o.text || '') + (o.quote || ''), 1900)) {
    const el = $('.pt-cut'); if (!el) return;
    const words = '<div class="pt-words"><strong>' + o.title + '</strong>' + (o.text ? '<p>' + o.text + '</p>' : '') + (o.quote ? '<q>' + o.quote + '</q>' : '') + '</div>';
    el.innerHTML = o.look === 'news' ? '<div class="pt-news"><header><b>' + o.head + '</b><span>第 ' + view.round + ' 輪</span></header>' + o.art + words + '</div>'
      : ['ranks', 'votes'].includes(o.look) ? o.art : '<div class="pt-band">' + (o.art || '') + words + '</div>';
    el.className = 'pt-cut on ' + (o.look || 'band') + ' ' + (o.tone || '');
    if (o.look === 'news' && ['chance', 'fate'].includes(o.tone) && !still() && !hurry) {
      const ticket = o.tone === 'chance';
      el.insertAdjacentHTML('beforeend', ticket ? '<div class="pt-ticket">機會券</div>' : '<div class="pt-lots"><i></i><i>命運</i><i></i></div>');
      el.classList.add('draw');
    }
    speak(o.clip); await wait(ms); await heard(); while (holding) await wait(160);   // 正按著身分牌，等他看完
    $('.pt-cut')?.classList.remove('on');
  }
  // 保留角色原本的站姿和裝扮。跳高、側傾和拍點由每位角色的個性決定。
  const beats = { niu: [16, 16, 560], geng: [8, -4, 640], wen: [32, 8, 480], xin: [24, -12, 480],
    xian: [8, 8, 720], ami: [16, -8, 640], jing: [12, 4, 400], qi: [24, 16, 640], kai: [12, -4, 480] };
  function react(i, happy, figure, victory = false) {
    if (still() || hurry || i == null) return;
    const [height, angle, ms] = beats[view.players[i].c];
    const el = figure || man(i)?.querySelector('.pt-body,.pt-ride');
    const motion = happy ? [[0, 0], [4, -angle / 2], [-height, angle], [0, -angle / 2], [0, 0]]
      : [[0, 0], [4, -angle], [8, angle / 2], [8, -angle / 2], [0, 0]];
    el?.animate(motion.map(([y, a]) => ({ translate: '0 ' + y * (victory ? 2 : 1) + 'px', rotate: a + 'deg' })),
      { duration: ms, easing: 'ease-in-out', iterations: victory ? 3 : 1 });
  }
  const hurt = i => body(i, 'pt-face', POSE.cry);
  const cool = i => body(i, 'pt-face', POSE.joy);
  function float(i, amt) {
    const layer = $('.pt-tokens'); if (!layer || !amt) return;
    const el = document.createElement('b');
    el.className = 'pt-float ' + (amt > 0 ? 'good' : 'bad');
    el.textContent = (amt > 0 ? '+' : '−') + money(amt);
    el.style.cssText = spot(view.players[i].pos) + 'margin-left:' + (i % 4 - 1.5) * 12 + 'px';
    el.onanimationend = () => el.remove();
    layer.append(el);
  }
  const square = (at, size) => 'left:' + (at[0] * CELL - size / 2) + 'px;top:' + (at[1] * CELL - size / 2) + 'px;';   // 地磚座標
  const depth = ([c, r], add = 0) => 'z-index:' + (20 + Math.round((c + r) * 10) + add) + ';';   // 越靠近畫面下方越前面
  const pin = (at, down = 0) => { const [x, y] = flat(at); return 'left:' + x + 'px;top:' + (y + down) + 'px;'; };
  const spot = (t, up = 0) => pin(M.at[t], 16) + depth(M.at[t], 500 + Math.round(up / 6));   // 人和紅包永遠在房子前面；同一格裡站得越下面越前面
  const art = t => 'rich/' + (T[t].art || T[t].kind) + (T[t].id === 'merit' && view && X.altar(view) ? X.altar(view) + 1 : '') + '.webp';   // 普天宮跟著全場的香油錢翻新：putian、putian2、putian3
  // 路：一格一張圖，跟著地磚的矩陣一起壓平。圖比一格大 16，邊緣互相疊住才看不到縫
  const ROADS = '<div class="pt-roads" aria-hidden="true">' + M.roads.map(r => '<i style="' + square(r.at, 208) + 'background-image:url(art/rich/' + r.art + '.webp);rotate:' + r.turn * 90 + 'deg"></i>').join('') + '</div>';
  const LAND = '<div class="pt-land" aria-hidden="true">' + M.land.map(([n, p, size]) => '<img src="art/rich/land-' + n + '.webp" alt="" draggable="false" class="' + (size > 0 ? 'field' : '') + '" style="' + pin(p) + 'width:' + Math.abs(size) + 'px;' + (size > 0 ? '' : depth(p)) + '">').join('') + '</div>';
  const lineName = t => M.ZONES[T[t].zone];

  // ===== 鏡頭：地圖放在可以捲動的框裡，手指隨時能拖；演出時自動跟著人走 =====
  const cam = { x: 0, y: 0, on: false, at: 0, held: false };   // held：玩家自己在拖地圖，走路時就不搶鏡頭
  const WORLD = [0, 0, 5760, 4720];
  let Z = 1, mag = 1, pinch = null;   // Z：地圖現在縮放幾倍；mag：玩家用兩指調過的倍率，調過就一直照他的；pinch：手指正在縮放
  const gap = { r: 0, b: 0, t: 0 };   // 選格子的時候，右邊（直式是下面）被選單蓋住多少
  function look(t, jump) { cam.held = false; pan(['hospital', 'clinic'].includes(T[t].id) ? [M.at[t][0] + .5, M.at[t][1] - .5] : M.at[t], jump); }   // 醫院：鏡頭往右半格，躺在醫院那邊的人才看得到
  function pan(at, jump) {
    const v = $('.pt-view'); if (!v || full || pinch) return;
    const clamp = (n, max) => Math.max(0, Math.min(max, Math.round(n)));
    const wide = v.clientWidth > v.clientHeight, [x, y] = flat(at), high = wide && (trek ? trek.i === 'h' : view.hunt && String(at) === String(M.at[view.hunt.t]));   // 窮神頭上掛著牌子，橫式畫面要再放低一點，不然會被名牌蓋住
    cam.x = clamp(x * Z - v.clientWidth / 2, v.scrollWidth - v.clientWidth);
    cam.y = clamp(y * Z - v.clientHeight * (high ? .66 : wide ? .54 : .5), v.scrollHeight - v.clientHeight);   // 直式畫面下面有操作區，人放高一點
    if (jump || document.hidden || matchMedia('(prefers-reduced-motion:reduce)').matches) { cam.on = false; v.scrollTo(cam.x, cam.y); }
    else if (!cam.on) { cam.on = true; cam.at = performance.now(); cam.p = [v.scrollLeft, v.scrollTop]; cam.v = [0, 0]; requestAnimationFrame(glide); }
  }
  function glide(now) {   // 像用彈簧拉著鏡頭：慢慢起步、輕輕停下，不會一下子甩過去。依實際時間算，舊手機掉幀也跟得上
    const v = $('.pt-view'); if (!v || !cam.on) { cam.on = false; return; }
    const dt = Math.max(0, Math.min(.05, (now - cam.at) / 1000)), W = 10; cam.at = now;
    const pull = (pos, to, k) => { cam.v[k] += (W * W * (to - pos) - 2 * W * cam.v[k]) * dt; return pos + cam.v[k] * dt; };
    cam.p = [pull(cam.p[0], cam.x, 0), pull(cam.p[1], cam.y, 1)]; v.scrollTo(...cam.p);
    if (Math.hypot(cam.x - cam.p[0], cam.y - cam.p[1]) < 1 && Math.hypot(...cam.v) < 12) { cam.on = false; return v.scrollTo(cam.x, cam.y); }
    requestAnimationFrame(glide);
  }
  // ===== 走路：沿著路一口氣走完，中間不停格。起步加速、轉彎走圓角、最後一格煞住，鏡頭看著前面那段路一起走 =====
  let trek = null;   // { i（h 是窮神，k 是搶了車的 8+9）, path: 一格一格的座標, goal: 正要走到第幾格, at: 走到第幾格（小數）, v: 速度, on: 到了還要繼續走 }
  const mix = (a, b, f) => a.map((n, k) => n + (b[k] - n) * f);
  function along({ path }, at) {
    const k = Math.round(at), d = at - k, a = path[k - 1], b = path[k], c = path[k + 1], R = .32;
    if (a && c && Math.abs(d) < R) { const t = (d + R) / R / 2; return mix(mix(mix(b, a, R), b, t), mix(b, mix(b, c, R), t), t); }
    return d < 0 ? mix(b, a, -d) : c ? mix(b, c, d) : b;
  }
  // 雙心池塘綁在一起的兩個人，地圖上真的有一條紅線連著，走到哪拉到哪
  const waist = i => { const p = view.players[i], q = flat(trek?.i === i ? along(trek, still() ? Math.round(trek.at) : trek.at) : M.at[p.pos]), o = placeOf(p); return [q[0] + o[0], q[1] + o[1] - 32]; };
  function cords() {
    const layer = $('.pt-tokens'); if (!layer) return;
    for (const p of view.players) {
      const on = p.heart && p.heart.i > p.i && !(jet && [p.i, p.heart.i].includes(jet.i)); let el = layer.querySelector('.pt-cord[data-of="' + p.i + '"]');
      if (!on) { el?.remove(); continue; }
      if (!el) { layer.insertAdjacentHTML('afterbegin', '<svg class="pt-cord" data-of="' + p.i + '"><path/><path/></svg>'); el = layer.firstChild; }
      const a = waist(p.i), b = waist(p.heart.i), m = mix(a, b, .5), d = 'M' + a.map(Math.round) + 'Q' + Math.round(m[0]) + ',' + Math.round(m[1] + Math.min(96, 24 + Math.hypot(b[0] - a[0], b[1] - a[1]) * .12)) + ' ' + b.map(Math.round);
      for (const x of el.children) x.setAttribute('d', d);
    }
  }
  function trace() { cords(); tug(); }
  function tug() {   // 棋子已經排在下一格，這裡把它拉回路上現在的位置
    const el = trek && man(trek.i); if (!el) return;
    const p = flat(along(trek, still() ? Math.round(trek.at) : trek.at)), q = flat(M.at[spotOf(trek.i)]);
    el.style.translate = (p[0] - q[0]).toFixed(1) + 'px ' + (p[1] - q[1]).toFixed(1) + 'px';
  }
  function march() {
    const me = trek, p = view.players[me.i] || {}, ride = me.i === 'k' || me.i !== 'h' && view.crush || p.ride && !p.slow, pace = me.i === 'k' ? punk.ms : jet?.i === me.i ? jet.ms : sprint?.i === me.i ? sprint.ms : STEP * (me.i === ME ? 1 : .72) * (ride ? .8 : p.slow ? 1.6 : 1); let last = performance.now(), foot = 0;
    const tick = now => {
      if (trek !== me) return;
      const dt = Math.max(0, Math.min(64, now - last)); last = now;
      me.v = hurry ? 6 : Math.min(1, me.v + dt / 200, me.on ? 1 : .24 + (me.goal - me.at) * 1.6);
      me.at = Math.min(me.goal + (me.on ? .5 : 0), me.at + dt / pace * me.v);
      trace(); if (!cam.held) pan(along(me, Math.min(me.path.length - 1, me.at + .8 * Math.min(1, me.v))));
      if (me.at - foot >= .5) { foot = me.at; if (jet?.i !== me.i) dust(along(me, me.at), ride, p.lame && p.ride !== 'pink'); }
      if (me.at >= me.goal) me.ok?.();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  const arrive = me => new Promise(done => {   // 分頁在背景時畫面不會動，時間到就當作走到了
    const id = setTimeout(end, document.hidden ? STEP : STEP * 5);
    me.ok = end;
    function end() { clearTimeout(id); me.ok = null; me.at = Math.max(me.at, me.goal); done(); }
  });
  // 腳下揚起的灰：泥土路、卵石路走路就有，柏油路只有車子才有
  const DUST = { farm: '#b98a55', cobble: '#b5ae9e', garden: '#a5b46c', board: '#d3ab72', brick: '#d79c80' };
  function dust(at, loud, gas) {   // gas：輪胎漏的白煙
    const layer = $('.pt-tokens'), color = DUST[M.roads.find(r => r.at[0] === Math.round(at[0]) && r.at[1] === Math.round(at[1]))?.art.split('-')[1]];
    if (!layer || hurry || still() || !color && !loud) return;
    const el = document.createElement('i'); el.className = 'pt-dust' + (gas ? ' gas' : ''); el.style.cssText = pin(at, 24) + depth(at, 480) + '--dust:' + (color || '#d5d8dc'); el.onanimationend = () => el.remove(); layer.append(el);
  }
  // 走一格。next：緊接著要走的下一格，沒有就是停在這格；go：把位置改過去
  async function pace(i, t, next, go, rate) {
    const from = spotOf(i), fresh = trek?.i !== i;
    if (fresh) trek = { i, path: [M.at[from]], goal: 0, at: 0, v: .24 };
    const me = trek; me.path[++me.goal] = M.at[t]; me.on = next != null; if (me.on) me.path[me.goal + 1] = M.at[next];
    const air = jet?.i === i; stride(i, from, t); go(); if (!air) sfx('hop', rate); tokens(); if (fresh) { cam.held = false; march(); }
    await arrive(me); if (!air) tread(t, !me.on); if (!me.on) { trek = null; gait = null; tokens(); }
  }
  const tread = (t, big) => { if (!hurry && !still()) $('.pt-floor')?.children[t]?.animate([{ opacity: big ? 1 : .64, transform: 'scale(.8)' }, { opacity: 0, transform: 'scale(' + (big ? 1.6 : 1.1) + ')' }], { duration: big ? 560 : 400, easing: 'ease-out', pseudoElement: '::after' }); };
  // 平常近看一條路看得到五、六格，走起來才有在旅行的感覺；fit 是整張放進來，snug 是近看時最遠能退到哪裡
  const usual = v => Math.sqrt(v.clientWidth * v.clientHeight) / 830, fit = v => Math.max(gap.t ? .048 : .136, Math.min((v.clientWidth - gap.r - 16) / CROP[2], (v.clientHeight - gap.b - (gap.t || 64) - 16) / CROP[3])), snug = v => Math.max(fit(v), v.clientWidth / WORLD[2], v.clientHeight / WORLD[3]);
  function scale() {
    const v = $('.pt-view'), map = v.firstElementChild;
    Z = full ? fit(v) : Math.max(snug(v), usual(v) * mag);
    v.classList.toggle('full', full); v.classList.toggle('far', full || Z < .5); v.classList.toggle('tiny', Z < .16);
    v.style.padding = (full ? gap.t || 64 : gap.t) + 'px ' + gap.r + 'px ' + gap.b + 'px 0'; map.style.cssText = '--z:' + Z; map.firstElementChild.style.zoom = Z;
    if (aim?.tiles.length) {
      arrangePins();
      const room = full && v.clientHeight - gap.b - gap.t - CROP[3] * Z >= 144;
      map.classList.toggle('keyed', room);
    } else map.classList.remove('keyed');
  }
  function lens(t = view.players[ME].pos) {
    const v = $('.pt-view'); if (!v) return;
    scale(); if (full) { const [x, y] = flat(M.at[t]); v.scrollTo((x - CROP[0]) * Z - v.clientWidth / 2, (y - CROP[1]) * Z - v.clientHeight / 2); }   // 小手機放不下整張，先滑到自己在的地方
    look(t, true); mini();
  }
  addEventListener('resize', () => { if (!view || H.over) return; if (aim?.tiles.length) { gap.r = gap.b = 0; frameUp(); } else lens(); });
  // 面板裡還有東西要往下捲才看得到：底部淡出
  const peek = () => root.querySelectorAll('.pt-room .pt-goods,.pt-room .pt-row:has(.pt-who),.pt-choices>:is(p,.pt-fates,.pt-oath)').forEach(e => e.classList.toggle('more', e.scrollHeight - e.scrollTop - e.clientHeight > 8));
  new MutationObserver(peek).observe(root, { childList: true, subtree: true }); root.addEventListener('scroll', peek, true); addEventListener('resize', peek);
  // 地圖左上角現在在螢幕的哪裡。鏡頭還在滑就用滑到底的位置算
  function corner() {
    const v = $('.pt-view'); if (!full) return cam.on ? [-cam.x, gap.t - cam.y] : [-v.scrollLeft, gap.t - v.scrollTop];
    return [Math.max(0, (v.clientWidth - gap.r - CROP[2] * Z) / 2) - v.scrollLeft, Math.max(gap.t || 64, (v.clientHeight + (gap.t || 64) - gap.b - CROP[3] * Z) / 2) - v.scrollTop];
  }
  const under = p => { const o = corner(), c = full ? CROP : WORLD; return [0, 1].map(k => (p[k] - o[k]) / Z + c[k]); };   // 螢幕上這一點是地圖的哪裡
  // 縮放到 z 倍，讓地圖上的 spot 剛好在螢幕的 p。縮到放得進整張就變成看全圖
  function zoomTo(z, p, spot) {
    const v = $('.pt-view'); tour = false; cam.on = false; cam.held = true;
    full = z < snug(v); mag = full ? 1 : Math.min(2, z / usual(v)); scale();
    const c = full ? CROP : WORLD; v.scrollTo((spot[0] - c[0]) * Z - p[0], (spot[1] - c[1]) * Z - p[1] + (full ? gap.t || 64 : gap.t));
  }
  // 兩指縮放：手指還在動的時候只拉大拉小這張圖，放開才真的換大小，舊手機也不會卡
  function pinchable(v) {
    const map = v.firstElementChild, on = (k, f) => v.addEventListener(k, f, { passive: false });
    const hand2 = e => { const [a, b] = e.touches; return { d: Math.max(24, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)), p: [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2] }; };
    on('touchstart', e => {
      if (e.touches.length !== 2) return;
      e.preventDefault(); clearTimeout(press); cam.on = false; v.style.overflow = 'hidden';   // 停掉還在滑的捲動，不然會跟縮放搶
      const { d, p } = hand2(e), o = corner(); pinch = { d, z: Z, from: p, p, r: 1, spot: under(p) };
      map.style.transformOrigin = p.map((n, k) => n - o[k] + 'px').join(' ');
    });
    on('touchmove', e => {
      if (!pinch || e.touches.length < 2) return;
      e.preventDefault(); const { d, p } = hand2(e), max = usual(v) * 2 / pinch.z, min = fit(v) * .9 / pinch.z;
      pinch.p = p; pinch.r = Math.max(min, Math.min(max, d / pinch.d));
      map.style.transform = 'translate(' + (p[0] - pinch.from[0]) + 'px,' + (p[1] - pinch.from[1]) + 'px) scale(' + pinch.r + ')';
    });
    for (const k of ['touchend', 'touchcancel']) on(k, e => {
      if (!pinch || e.touches.length > 1) return;
      const { z, r, p, spot } = pinch; pinch = null; v.style.overflow = ''; map.style.transform = map.style.transformOrigin = ''; zoomTo(z * r, p, spot); held = true; setTimeout(() => { held = false; }, 80);
    });
    on('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); const p = [e.clientX, e.clientY]; zoomTo(Z * Math.exp(-e.deltaY / 240), p, under(p)); });   // 電腦：觸控板兩指、按著 Ctrl 滾滾輪
  }
  const lot = t => T[t].name + '的' + X.HOUSE[view.lots[t].lv];
  const HOW = { warp: '被傳送到', car: '被載到', rail: '被轉車台轉到', water: '被水沖到', train: '搭高鐵到', rocket: '被炸到', thread: '被紅線拉到', ufo: '被外星人丟到', poor: '被窮神拖回', stage: '到場開趴，地點在', punk: '被撞飛到', imp: '被魔神仔牽到', wisp: '被鬼火嚇退到' };
  // 頒獎和黑歷史的統計只看 events 和 s：跳過動畫、重連補清單都算得到。補清單的時候 view 還沒有，這裡不能用
  function tally(e) {
    const add = (k, n = 1) => { stats[k][e.i] += n; };
    switch (e.k) {
      case 'join': for (const k of ['grabs', 'stole', 'unlucky', 'paid', 'gifts']) stats[k][e.i] = 0; break;
      case 'pay':
        if (e.why === 'toll' || e.why === 'lose') {
          add('paid', e.amt);
          if (e.to === ME) stats.got += e.amt;
          if (e.i === ME && e.to != null) {
            const c = s.players[e.to].c; stats.rivals[c] = (stats.rivals[c] || 0) + e.amt;
          }
        }
        break;
      case 'grab': add('grabs'); break;
      case 'steal': add('stole', 1); break;
      case 'open': add('gifts'); break;
      case 'dress': stats.album.push({ c: s.players[e.i].c, k: e.look, i: e.i, by: e.by }); break;
      case 'hair': stats.album.push({ c: s.players[e.i].c, h: e.n, i: e.i, by: e.by }); break;
      case 'ink': if (e.d) stats.album.push({ ink: { ...s.players[e.i], ink: e.d }, i: e.i, by: e.by }); break;
      case 'god': if (X.GODS[e.g].bad) add('unlucky'); break;
      case 'tell': if (X.OMENS[e.omen][1] < 0) add('unlucky'); break;
      case 'lame': if (e.on) add('unlucky'); break;
      case 'lure': case 'bad': case 'snatch': case 'detain': case 'woe': add('unlucky');
    }
  }

  // ===== 擲骰子：飛進公雞碗打轉，停下來總點數才跳出來。dice.webp 一列六格：第一列 1～6 點，下面兩列是翻滾中的樣子 =====
  const SEAT = [[[0, 0]], [[-38, 4], [38, -4]], [[0, -30], [-44, 20], [44, 20]], [[-38, -24], [38, -28], [-44, 24], [44, 20]]];
  const cellOf = n => n % 6 * 20 + '% ' + Math.floor(n / 6) * 50 + '%';
  async function throwDice(d, text, i) {
    const box = $('.pt-dice'); if (!box) return;
    const spin = i === ME ? 800 : 480, gap = i === ME ? 96 : 64;
    say('', i);
    box.innerHTML = sprite('dice-bowl', 'pt-bowl') + '<div>' + d.map((n, k) => { const [x, y] = SEAT[d.length - 1][k]; return '<i style="left:' + x + 'px;top:' + y + 'px;background-position:' + cellOf(n - 1) + '"></i>'; }).join('') + '</div><b>' + text + '</b>';
    box.className = 'pt-dice on'; sfx('roll');
    if (!still()) box.querySelectorAll('i').forEach((el, k) => {   // 從右下角丟進來，繞著碗邊轉兩圈
      const ms = spin + k * gap, turn = f => { const a = f * 12.6 + k * 2, r = 72 * (1 - f); return 'translate(' + Math.round(Math.cos(a) * r) + 'px,' + Math.round(Math.sin(a) * r * .5) + 'px)'; };
      el.animate([{ transform: 'translate(320px,320px) scale(1.6)' }, ...[.2, .32, .44, .56, .68, .8, .92].map(f => ({ transform: turn(f) })), { transform: 'none' }], { duration: ms, easing: 'cubic-bezier(.2,.6,.4,1)' });
      el.animate(Array.from({ length: 13 }, (_, f) => ({ backgroundPosition: cellOf(6 + (f * 5 + k * 3) % 12), easing: 'step-end' })), { duration: ms / 2, iterations: 2 });
    });
    for (let k = 0; k < d.length; k++) { await wait(k ? gap : spin); sfx('clink', 1 + k * .12); }
    box.querySelectorAll('i').forEach(el => el.getAnimations().forEach(x => x.finish()));
    box.classList.add('done');
    await wait(i === ME ? 720 : 400); box.className = 'pt-dice';
  }

  // ===== 無框演出：東西從地圖上飛到鏡頭前，演完再飛回去。座標都是螢幕上的位置，只動 transform 和 opacity =====
  const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
  const seat = at => { const o = corner(), c = full ? CROP : WORLD; return flat(at).map((n, k) => o[k] + (n - c[k]) * Z); };   // 地圖座標 → 螢幕位置
  const up = ([x, y], n) => [x, y - n * Z];
  const onTile = t => up(seat(M.at[t]), 40), onMan = i => { const p = view.players[i], at = onTile(p.pos), to = placeOf(p); return at.map((n, k) => n + to[k] * Z); };   // 同一格站好幾個人時，要對準他本人站的位置
  function front() {   // 鏡頭前：直式在上面三分之一，橫式在左邊三分之一，字放另一邊
    const v = $('.pt-view'), W = v.clientWidth, H = v.clientHeight, wide = W > H;
    return { W, H, S: Math.round(wide ? Math.min(W * .32, H * .5) : Math.min(W * .64, H * .36)), at: wide ? [W * .36, H * .46] : [W * .5, H * .36] };
  }
  function add(html, size, cls = '') {
    const el = document.createElement('span');
    el.className = 'pt-actor ' + cls; el.innerHTML = html;
    el.style.cssText = 'width:' + size + 'px;height:' + size + 'px;margin:' + -size / 2 + 'px';
    $('.pt-fx')?.append(el);
    return el;
  }
  // path 的每一站是 [位置, 大小, 角度, 透明度]；跳過或關掉動畫效果時直接到終點
  const frame = ([p, k = 1, r = 0, o = 1]) => ({ transform: 'translate(' + p[0] + 'px,' + p[1] + 'px) scale(' + k + ') rotate(' + r + 'deg)', opacity: o });
  async function move(el, path, ms, easing = 'ease-in-out') {
    const run = el.animate((still() ? [path.at(-1), path.at(-1)] : path).map(frame), { duration: hurry ? ms * .15 : ms, easing, fill: 'both' });
    await wait(ms); run.finish();
  }
  async function toss(html, size, path, ms, easing) { const el = add(html, size); await move(el, path, ms, easing); el.remove(); }
  const arc = (a, b, high = 120) => [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - high * Z];
  const shake = () => { if (!still()) $('.pt-view')?.animate([0, -8, 8, -4, 4, 0].map(x => ({ transform: 'translateX(' + x + 'px)' })), 320); };
  function boom(p, k = 1) { sfx('boom'); shake(); return toss(sprite('fx-boom'), 176 * Z * k, [[p, .2], [p, 1.1, 8], [p, 1.2, 12], [p, 1.5, 16, 0]], 640, 'ease-out'); }
  // 新搭檔來了，原本那位回到球裡
  const bye = async e => { if (e.old) { const a = onMan(e.i); view.players[e.i].allies = []; tokens(); say(who(e.old) + '讓位，回到球裡', e.i); await toss(pod(e.old), 72 * Z, [[a, .8], [[a[0] - 160 * Z, a[1] - 120 * Z], 1, -360], [[a[0] - 320 * Z, a[1] + 40 * Z], 0, -720]], 720); } };
  const puff = p => toss(sprite('fx-puff'), 120 * Z, [[p, .4, 0, .9], [p, 1.4, 24, 0]], 480, 'ease-out');
  // 錢幣從 a 飛到 b；沒有 b 就往四面八方噴
  function coins(a, b, n = 8) {
    if (still()) return;
    for (let k = 0; k < n; k++) {
      const el = add(ui('coin1'), 32), turn = Math.random() * 6.28, q = b || [a[0] + Math.cos(turn) * 200, a[1] + Math.sin(turn) * 120 + 96], mid = arc(a, q, 60 + Math.random() * 80);
      el.animate([[a, .4], [[mid[0] + Math.random() * 64 - 32, mid[1]], 1, 180], [q, .8, 360, b ? 1 : 0]].map(frame), { duration: 720, delay: k * 48, easing: 'ease-in-out', fill: 'both' }).onfinish = () => el.remove();
    }
  }
  const flash = () => { if (still()) return; const el = document.createElement('i'); el.className = 'pt-flash'; $('.pt-fx')?.append(el); el.onanimationend = () => el.remove(); };
  const man = i => $('.pt-tokens')?.querySelector('[data-id="' + (typeof i === 'string' ? i : 'p' + i) + '"]');
  const jolt = (i, frames, ms, who = '.pt-body,.pt-ride') => { if (!still()) man(i)?.querySelectorAll(who).forEach(x => x.animate(frames, { duration: ms, easing: 'ease-in-out' })); return wait(ms); };
  const gaze = async t => { look(t); if (cam.on) await wait(440); };
  const rankTag = g => X.GODS[g.k].one ? '' : '<i class="pt-size' + (g.big ? ' big' : '') + '">' + (g.big ? '大' : '小') + '</i>';
  const caption = o => '<strong>' + o.title + '</strong>' + (o.text ? '<p>' + o.text + '</p>' : '') + (o.quote ? '<q>' + o.quote + '</q>' : '');
  // 登場：a 從 from 轉著飛到鏡頭前，換成 b 的樣子講一句話，再縮小飛到 to。沒有 from 就直接砸出來，沒有 to 就淡掉，keep 是用 b 的樣子飛回去
  async function visit(o) {
    const box = $('.pt-fx'); if (!box) return;
    say('');
    const c = front(), size = c.S * (o.size || 1), el = add(o.a, size, 'star'), mini = 72 * Z / size, words = document.createElement('div');
    box.style.setProperty('--x', c.at[0] + 'px'); box.style.setProperty('--y', c.at[1] + 'px'); box.style.setProperty('--s', c.S + 'px');
    box.classList.add('on'); if (o.tone) box.classList.add(o.tone); if (o.grand) box.classList.add('grand');
    sfx('whoosh');
    if (o.from) await move(el, [[o.from, mini], [arc(o.from, c.at, 40), .64, 360 * (o.spin ?? 1) * .6], [c.at, 1, 360 * (o.spin ?? 1)]], 800);
    else await move(el, [[c.at, 2.4, -12, 0], [c.at, .92, 4], [c.at, 1]], 320, 'ease-out');
    if (o.b) el.innerHTML = o.b;
    el.classList.add('laugh'); sfx(o.sound || 'up'); speak(o.clip); o.hit?.(c.at);
    words.className = 'pt-line'; words.innerHTML = caption(o); box.append(words);
    await wait(o.ms || read(o.title + (o.text || '') + (o.quote || ''), o.minMs ?? 1700)); await heard();
    words.remove(); el.classList.remove('laugh'); box.classList.remove('on', 'good', 'bad', 'grand');
    if (o.to) { if (o.b && !o.keep) el.innerHTML = o.a; await move(el, [[c.at, 1], [arc(c.at, o.to, 0), .56], [o.to, mini]], 440, 'ease-in'); } else await move(el, [[c.at, 1], [c.at, 1.2, 0, 0]], 200);
    el.remove();
  }
  // 發功：小小一隻跳到主人頭上，喊一句
  async function cheer(i, art, text, ms = 1100) {
    await gaze(view.players[i].pos);
    const p = onMan(i), el = add(art + '<b>' + text + '</b>', 96 * Z, 'cheer');
    await move(el, [[p, .3], [up(p, 104), 1.2], [up(p, 88), 1]], 280, 'ease-out');
    await wait(ms - 280); el.remove();
  }
  // 被送走：人離開畫面，鏡頭跟過去，再落到新的格子上。車子是橫著開走，其他是往上飛
  async function whisk(e, prop) {
    const { W } = front(), p = view.players[e.i], car = e.how === 'car' || !!e.rig, cargo = body(e.i, '', POSE.cry) + (prop && !car ? sprite(prop, 'pt-with' + (e.how === 'ufo' ? ' over' : '')) : '');
    await gaze(p.pos);
    let a = onMan(e.i);
    if (car) {
      const taxi = add(sprite(e.rig || 'fx-taxi'), 208 * Z), stop = [a[0], a[1] + 8 * Z];
      sfx('whoosh'); await move(taxi, [[[W + 160, stop[1]]], [stop]], 640, 'ease-out');
      man(e.i)?.classList.add('away'); await toss(cargo, 104 * Z, [[a, 1], [[a[0], a[1] - 72 * Z], .9], [stop, .4], [stop, .3, 0, 0]], 480, 'ease-in');   // 人先跳上車，車門關上才開走
      sfx('poof'); await move(taxi, [[stop], [stop, 1.08], [stop, 1]], 200);
      await move(taxi, [[stop], [[-200, stop[1]]]], 560, 'ease-in'); taxi.remove();
    } else {
      man(e.i)?.classList.add('away'); sfx('whoosh'); if (e.how === 'rocket') boom(a, .8);
      await toss(cargo, 104 * Z, [[a, 1], [[a[0] + 40, -160], 1.3, e.how === 'rocket' ? 1080 : 0]], 640, 'ease-in');
    }
    p.pos = e.t; tokens(); look(e.t); man(e.i)?.classList.add('away');
    a = onMan(e.i);
    if (car) await wait(380);   // 人還藏著的時候先移到新的格子，不然會看到他在路上滑過去
    else await toss(cargo, 104 * Z, [[[a[0], -160], 1.2, e.how === 'rocket' ? -720 : 0], [a, 1]], 520, 'ease-in');
    man(e.i)?.classList.remove('away');
    if (e.how === 'rocket') boom(a, .8); else { sfx('poof'); if (!e.rig) puff(a); }
  }
  // 拆房子：怪手開進來敲一下
  async function smash(t, dozer) {
    await gaze(t);
    const h = up(seat(M.plot[t]), 24), { W } = front();
    if (!dozer) { boom(h, .8); return wait(200); }
    const el = add(sprite('fx-dozer'), 208 * Z), stop = [h[0] + 128 * Z, h[1] - 8 * Z];
    sfx('whoosh'); await move(el, [[[W + 200, stop[1]]], [stop]], 720, 'ease-out');
    await move(el, [[stop, 1, 0], [stop, 1, 16], [stop, 1, -20]], 360);
    boom(h); move(el, [[stop, 1, -20], [stop, 1, 0], [[W + 240, stop[1]]]], 900, 'ease-in').then(() => el.remove());
  }

  // 更衣室從天上掉下來，搖一搖，出來就換了樣子
  async function booth(e) {
    await gaze(spotOf(e.i)); const p = onMan(e.i), h = up(p, 16), el = add(sprite('fx-booth'), 176 * Z); sfx('whoosh');
    await move(el, [[[h[0], -200]], [h], [h, 1.08], [h, 1]], 520, 'ease-in'); shake(); sfx('roll');
    await move(el, [0, -8, 8, -8, 8, -4, 4, 0].map(r => [h, 1, r]), 720);
    set(e); mood[e.i] = POSE.cry; paint(); el.innerHTML = sprite('fx-booth2'); sfx('win'); flash(); move(el, [[h, 1], [h, 1.4, 0, 0]], 520, 'ease-out').then(() => el.remove()); return p;
  }
  const mock = k => { const { S } = front(), a = [k[0] - S * .56, k[1] + S * .32], b = [k[0] + S * .52, k[1] - S * .32]; flash(); toss(sprite('fx-laugh'), S * .48, [[a, .2], [a, 1.1], [a, 1, 4], [a, 1, -4], [a, 1, 4], [a, 1, 0, 0]], 1900); toss(sprite('fx-camera'), S * .36, [[b, .2], [b, 1.1], [b, 1], [b, 1], [b, 1, 0, 0]], 1900); };   // 旁邊有人狂笑、有人拍照
  // 變身用的月亮、緞帶、星星
  const MOON = '<svg class="mg-moon" viewBox="0 0 100 100" aria-hidden="true"><path d="M70 6A47 47 0 1 0 95 62A38 38 0 1 1 70 6Z"/><circle cx="17" cy="52" r="4"/><circle cx="30" cy="77" r="5"/><circle cx="24" cy="33" r="3"/></svg>';
  const ribbon = near => '<svg class="mg-ribbon" viewBox="0 0 100 100" aria-hidden="true">' + [0, 1, 2, 3, 4].map(k => {   // 由腳往頭繞五圈，後半圈在身體後面、前半圈在前面
    const y = 92 - k * 17, r = 42 - k * 4, d = near ? 'M' + (50 - r) + ' ' + y + 'A' + r + ' 9 0 0 0 ' + (50 + r) + ' ' + (y - 8) : 'M' + (50 + r) + ' ' + (y - 8) + 'A' + r + ' 9 0 0 0 ' + (54 - r) + ' ' + (y - 17);
    return ['', 'hi'].map(cls => '<path class="' + cls + '" pathLength="1" style="--k:' + (k * 2 + !near) + '" d="' + d + '"/>').join('');
  }).join('') + '</svg>';
  const TWINKLE = Array.from({ length: 16 }, (_, k) => '<b class="mg-star" style="left:' + (k * 61 % 132 - 16) + '%;top:' + (k * 37 % 116 - 8) + '%;--k:' + k % 8 + '"></b>').join('');
  // 魔法少女那一套：舉起破碗喊口號，全身發光踮腳轉圈，緞帶一圈一圈纏上來，抱住自己再張開
  const SPELL = '窮神力量，變身！', twirler = () => ribbon(0) + pic6('dance', 0, 'mg-old') + '<span class="mg-spin"><i></i><i></i></span>' + pic6('dance', 4, 'mg-hug') + pic6('dance', 5, 'mg-open') + ribbon(1);
  async function twirl(el, from, to, before, after) {
    const tune = hurry ? null : SOUND.play('morph'), step = n => { el.dataset.step = n; }; step(1); speak('god-poor-morph'); before();
    await move(el, [from, to], 360, 'ease-out'); await wait(590); after();
    step(2); await wait(2060); step(3); await wait(300); step(4); await wait(320); if (hurry) tune?.then(x => x?.stop());
  }
  const WHY = { rich: '總資產第一', idle: '兩回合沒走幾步', buy: '一直買地', bait: '背上掛著便當' };
  // 窮神登場：這局第一次整個畫面都是他的舞台，在月亮前面變身，砰一聲亮相喊口號。之後再來就直接從縣市交界走進彰化
  async function debut(e) {
    const h = e.at, gate = M.GATES[e.gate]; say(''); if (e.first) await grand(); else sfx('curse');
    // 從外縣市的路上走進來
    const [x, y] = gate.step, at = M.at[gate.t], me = { i: 'h', path: [3, 2, 1, 0].map(k => [at[0] + x * k, at[1] + y * k]), goal: 3, at: 0, v: .24 };
    set(e); look(gate.t, true); trek = me; veer = x > 0 || y < 0; tokens(); march(); await arrive(me); trek = null; tokens(); puff(onTile(gate.t));
    await tell('窮神從' + gate.name + (e.first ? '來了' : '又來了') + (h.to == null ? '' : '，盯上' + name(h.to) + '：' + WHY[h.why]), h.to);
  }
  async function grand() {
    const c = front(), layer = document.createElement('div'), words = document.createElement('div');
    layer.className = 'pt-debut'; layer.innerHTML = TWINKLE; words.className = 'pt-line'; words.innerHTML = '<strong>' + SPELL + '</strong>'; $('.pt-deck').before(layer);
    for (const [k, v] of [['--x', c.at[0]], ['--y', c.at[1]], ['--s', c.S]]) layer.style.setProperty(k, v + 'px');
    if (!still()) { const el = add(twirler(), c.S * 1.24, 'magic'); layer.append(el); await twirl(el, [c.at, .2], [c.at, 1], () => layer.append(words), () => words.remove()); el.remove(); }
    layer.classList.add('bang'); layer.insertAdjacentHTML('beforeend', sprite('poor-hero', 'pt-hero') + '<h2><span>我要代替窮人</span><span>來懲罰你！</span></h2>' + (still() ? '' : '<i class="pt-flash"></i>')); sfx('gong'); speak('god-poor-enter');
    await wait(3000); await heard(); layer.classList.add('bye'); await wait(240); layer.remove();
  }
  // 窮神大王的十顆骰子：從天上砸下來排成兩排
  async function hail(d, text) {
    const { at: c, S } = front(), box = $('.pt-fx'), z = S * .22; say(''); box.classList.add('on', 'bad'); sfx('roll');
    const els = d.map((n, k) => { const el = add('<i class="pt-die" style="background-position:' + cellOf(n - 1) + '"></i>', z), p = [c[0] + (k % 5 - 2) * z * 1.04, c[1] + (Math.floor(k / 5) - .5) * z * 1.12];
      move(el, [[[p[0] + (k % 2 ? 160 : -160), -z], 1.6, -540], [p, 1, 0]], 480 + k * 72, 'ease-in').then(() => { if (box.isConnected) { sfx('clink', .8 + k * .06); shake(); } }); return el; });
    await wait(1360); const n = document.createElement('div'); n.className = 'pt-line'; n.innerHTML = '<strong>' + text + '</strong>'; box.append(n); sfx('broke'); await wait(1300);
    n.remove(); els.forEach(el => el.remove()); box.classList.remove('on', 'bad');
  }

  // 天災的天氣：蓋在地圖上的一層，一直演到換下一個人。tour：為了看災情暫時切到全圖，演完切回來
  const SKY = { typhoon: 'storm', quake: 'nuke', flood: 'water', meteor: 'gong', flu: 'gas', alien: 'ufo', crowd: 'cheer', sale: 'shuffle', rain: 'win' };
  const FALL = { flu: () => sprite('fx-virus'), rain: () => sprite('fx-envelope'), tax: () => sprite('fx-bill'), sale: k => sprite('card-' + Object.keys(X.CARDS)[k * 3]) };
  let tour = false;
  function sky(id) {
    $('.pt-sky')?.remove(); $('.pt-view')?.classList.toggle('quake', id === 'quake' && !still());
    if (!id || still()) return;
    const el = document.createElement('i'); el.className = 'pt-sky ' + id;
    if (FALL[id]) el.innerHTML = Array.from({ length: 12 }, (_, k) => '<span style="left:' + k * 37 % 96 + '%;animation-delay:-' + k * .36 + 's">' + FALL[id](k) + '</span>').join('');
    $('.pt-view')?.after(el);
  }
  const closed = l => l.wet === l.shut ? '淹水中' : '查封中';

  // 一個 event 一段演出。view 是畫面看到的狀態，用規則檔的 replay 一件一件跟著改，全部演完再對齊真正的狀態。
  const set = e => X.replay(view, e);
  async function duo(i, ult = false) {
    const p = view.players[i], skill = X.combo(p);
    if (!skill) return;
    const c = p.c, art = '<div class="pt-pair">' + body(i, '', ult ? POSE.mad : POSE.champ) + doll(c, '', POSE.joy) + powerIcon(c) + '</div>';
    say(''); sfx('win');
    const present = ult ? showcase : cut;
    await present({ art, title: skill.n, text: ult ? skill.ult : name(i) + ' ＋ ' + who(c) + '<br>' + skill.ally, quote: ult ? '組合大招' : '搭檔和大招都升級了！', clip: ult ? 'ult-' + c : null, tone: 'ult duo' });
  }
  const spotOf = i => i === 'h' ? view.hunt.t : i === 'k' ? punk.t : view.players[i].pos;
  let sprint = null;   // 牛牛放大招跑圈：{ i, ms 一格多久 }
  let jet = null;   // 開著飛天車的人：{ i, ms 一格多久, up 背對鏡頭, flip 往左 }
  const TUMBLE = [[0, 0, 0], [40, -200, 360], [64, -240, 540], [40, -120, 660], [0, 0, 720], [0, -24, 720], [0, 0, 720]].map(([x, y, r]) => ({ transform: 'translate(' + x + 'px,' + y + 'px) rotate(' + r + 'deg)' }));   // 被撞飛，翻兩圈掉回來
  // ===== 地圖上的動作片：一張圖切成好幾格照順序換，人沿著路自己動。座標是地圖的，鏡頭跟著跑 =====
  const emblem = (k, cls = 'pt-emblem') => '<span class="' + cls + '" style="background:url(art/rich/honors.webp) ' + k % 4 * 100 / 3 + '% ' + Math.floor(k / 4) * 100 / 3 + '%/400% 400%"></span>';
  const sceneFile = (kind, c) => 'cine/' + kind + '-' + c + '.webp';
  const sceneFrame = (file, x, y, cols = 2, cls = 'pt-reel') => '<span class="' + cls + '" style="background:url(' + file + ') ' + x * 100 / (cols - 1) + '% ' + y * 50 + '%/' + cols * 100 + '% 300%"></span>';
  const skidCells = ['foot','boar','scooter','car','ball','ufo','pink','dozer','wrap'];
  const skid = (c, ride, cls) => {
    const k = skidCells.indexOf(ride || 'foot');
    return sceneFrame(sceneFile('skid', c), k % 3, Math.floor(k / 3), 3, cls);
  };
  const spotlight = (y, cls = 'pt-reel') => sceneFrame(sceneFile('escort', 'fx'), 0, y, 2, cls + ' pt-spotlight');
  const skillOf = c => X.ROLES[c].power || Q.KPOWERS[c];
  const powerIcon = (c, cls = '') => X.ROLES[c].power ? '<img class="' + cls + '" alt="" src="' + X.ROLES[c].power.src + '">' : img('kart/powers/' + c + '.webp', cls);
  // 讓相機和棋子讀取同一段動畫進度。一般鏡頭的緩動跟不上高速轉彎。
  async function followActor(el, a, b, frames, ms) {
    const motion = move(el, frames, ms, 'linear');
    const run = el.getAnimations().at(-1);
    let raf;
    const tick = () => {
      if (cam.held || !el.isConnected || hurry || still()) return;
      const progress = run?.effect.getComputedTiming().progress ?? 1;
      pan(mix(M.at[a], M.at[b], progress), true);
      if (progress < 1) raf = requestAnimationFrame(tick);
    };
    tick();
    try { await motion; }
    finally { cancelAnimationFrame(raf); if (!cam.held) pan(M.at[b], true); }
  }
  async function parade(e, path) {
    const c = view.players[e.i].c, place = e.escort, file = sceneFile(place ? 'escort' : 'skid', c);
    const row = ['jail','hospital','clinic'].indexOf(place);
    const draw = k => place ? sceneFrame(file, k, row) : skid(c, e.ride);
    const shot = await Promise.race([preloadScenes([file]).then(([ok]) => ok), wait(1000).then(() => false)]);
    if (hurry) return;
    pan(M.at[e.from], true); cam.held = false;
    const el = cast(shot ? draw : body(e.i, 'pt-face', POSE.cry), 0, floor(e.from), place ? 272 : 208);
    el.classList.add(place ? 'pt-escort' : 'pt-skid');
    el.dataset.action = place || e.ride || 'foot';
    const stop = shot && place && !still() ? loop(el, [0, 1], 216) : null;
    man(e.i)?.classList.add('away');
    try {
      await wait(304);
      let a = floor(e.from);
      const ms = place ? Math.max(112, Math.min(280, 3200 / path.length)) : 144;
      for (const [n, t] of path.entries()) {
        if (hurry || !el.isConnected) break;
        const b = floor(t), mid = mix(a, b, .5);
        el.dataset.t = t; turnTo(el, a, b); tread(t, false);
        if (!place || place === 'clinic') dust(M.at[n ? path[n - 1] : e.from], true);
        const bounce = place === 'jail' ? 16 : place === 'hospital' ? 0 : 8;
        const tilt = place ? 0 : (n % 2 ? 1 : -1) * (e.ride === 'ball' ? 32 : e.ride === 'pink' ? 16 : 8);
        await followActor(el, n ? path[n - 1] : e.from, t, [[a], [[mid[0], mid[1] - bounce], 1, tilt], [b]], ms);
        a = b;
      }
      if (!place) { shake(); sfx('hit'); }
      await wait(400);
    } finally { stop?.(); el.remove(); man(e.i)?.classList.remove('away'); }
  }
  const SHEET = { scam: [3, 2], bite: [2, 3], jab: [2, 2], love: [3, 4], morph: [3, 3], prank: [3, 3], rite: [3, 3], backoff: [3, 3] };   // 動作圖切成幾欄幾列，沒寫的是 3×2
  const reel = (n, k) => { const [c, r] = SHEET[n.split('-')[0]] || (X.FOLKS[n] ? [3, 3] : [3, 2]); return '<span class="pt-reel' + (c === 2 ? ' wide' : '') + '" style="background:url(art/rich/gag-' + n + '.webp) ' + k % c * 100 / (c - 1) + '% ' + Math.floor(k / c) * 100 / (r - 1) + '%/' + c * 100 + '% ' + r * 100 + '%"></span>'; };
  // 每位同事挨揍（hit：飛出去、摔平、嚇壞、爬起來、跑、跑，跟壞人圖的後六格一樣）和被狗咬（bite：咬住、拖、拖、拖、騎車被咬、被扯下車）都有專用的圖。變裝、換髮型、臉上有塗鴉的人沒有，拿現在的樣子轉個方向來演
  const LEAN = { hit: [40, 88, 0, 48, -12, 12], bite: [-8, -84, -76, -88, 0, -56] };
  const star = (i, kind) => { const p = view.players[i]; return style(p) || p.ink ? k => '<span class="pt-reel' + (kind === 'bite' ? ' wide' : '') + '"><i style="rotate:' + LEAN[kind][k] + 'deg">' + (kind === 'bite' && k === 4 ? rider(p) : body(i, '', POSE.cry)) + '</i>' + (kind === 'bite' ? reel('dogpull', k % 4) : '') + '</span>' : k => reel(kind + '-' + p.c, k); };
  // 使壞（prank）：溜過去、放氣、偷笑｜加料、加更多、送便當｜被野豬拖著跑兩格、野豬吃肉。傷心（sad）：跪地、捶地、舉手投降、上銬走兩格。每人各一張，變裝的人拿現在的樣子演
  const stunt = (i, kind) => { const p = view.players[i]; return rited(p) ? k => reel(kind + '-' + p.c, k) : k => '<span class="pt-reel"><i>' + (kind === 'prank' && k > 5 ? rider({ ...p, ride: 'boar' }) : body(i, '', kind === 'sad' ? POSE.cry : POSE.joy)) + '</i></span>'; };
  // 牛牛的大招灌酒。booze 她自己：舉瓶、灌、灌滿、哈～、衝過去抓人、大笑。pour 兩個人畫在一起：揪住、灌、灌到臉鼓起來，再來是對方自己：往左晃、往右晃、醉倒
  // 兩個人只要有一個換了樣子，就拿現在的樣子加一支酒瓶來演
  const tipsy = (p, face, at, lean, tip) => '<i style="left:' + at + '%;rotate:' + lean + 'deg">' + body(p.i, '', face) + '</i>' + (tip ? sprite('fx-bottle', 'pt-bottle').replace('<img', '<img style="left:' + tip[0] + '%;top:' + tip[1] + '%;rotate:' + tip[2] + 'deg"') : '');
  const swig = i => { const p = view.players[i]; return rited(p) ? k => reel('booze-niu', k) : k => '<span class="pt-reel">' + tipsy(p, k === 4 ? POSE.mad : POSE.joy, 12, [0, -16, -20, 8, 12, -8][k], [[55, 26, 12], [42, 24, -128], [42, 21, -144], [56, 42, 12], [55, 20, 24], [52, 24, 176]][k]) + '</span>'; };
  const soak = (i, by) => { const p = view.players[i], q = view.players[by]; return rited(p) && rited(q) && p.c !== 'niu' ? k => reel('pour-' + p.c, k) : k => '<span class="pt-reel">' + (k < 3 ? tipsy(q, POSE.joy, k ? 0 : -16, 8) + tipsy(p, POSE.cry, 40, [12, 16, 20][k], [[22, 20, 24], [52, 38, 112], [59, 28, 136]][k]) : tipsy(p, POSE.cry, 12, [-16, 16, 88][k - 3])) + '</span>'; };
  const pose = (el, k) => { const now = el.firstElementChild, t = document.createElement('template'); t.innerHTML = el.shot(k); const next = t.content.firstElementChild; if (now?.matches('.pt-reel:empty') && next.matches('.pt-reel:empty')) now.style.background = next.style.background; else el.replaceChildren(next); };   // 同一張圖只換位置，才不會閃
  const loop = (el, ks, ms) => { let n = 0; pose(el, ks[0]); const id = setInterval(() => el.isConnected ? pose(el, ks[++n % ks.length]) : clearInterval(id), hurry ? ms / 4 : ms); return () => clearInterval(id); };
  const floor = t => { const [x, y] = flat(M.at[t]); return [x, y + 24]; };   // 這一格的地面，演員的腳踩在這裡
  function cast(shot, k, at, size = 168) {
    const el = document.createElement('span'); el.className = 'pt-actor'; el.shot = typeof shot === 'string' ? () => shot : shot; pose(el, k);
    el.style.cssText = 'z-index:1300;width:' + size + 'px;height:' + size + 'px;margin:' + -size * .96 + 'px 0 0 ' + -size / 2 + 'px';
    $('.pt-tokens').append(el); el.animate([frame([at])], { duration: 1, fill: 'both' }); return el;
  }
  const turnTo = (el, a, b) => el.classList.toggle('flip', b[0] < a[0]);   // 圖都是朝畫面右邊畫的，往左就翻面
  // 從 t 出發、往畫面下方走的那條路，臉才看得到；other 是反方向那條
  function trail(t, other) {
    const go = f => { const a = [t]; while (a.length < 5) a.push(f(a.at(-1))); return a; }, low = a => M.at[a[2]][0] + M.at[a[2]][1], a = go(x => M.next(x, 0)), b = go(M.prev);
    return low(a) > low(b) !== !!other ? a : b;
  }
  async function dash(el, ts, ms = 300, gone = false, from = floor(ts[0])) {   // 一格一格跑，一步跳一下；gone：最後一格淡掉
    for (let k = 1; k < ts.length; k++) {
      const a = k === 1 ? from : floor(ts[k - 1]), b = floor(ts[k]), m = mix(a, b, .5); turnTo(el, a, b); pan(M.at[ts[k]]); dust(M.at[ts[k - 1]], true);
      await move(el, [[a], [[m[0], m[1] - 24]], [b, 1, 0, gone && k === ts.length - 1 ? 0 : 1]], ms, 'linear');
    }
  }
  const shiverMan = i => jolt(i, [0, -8, 8, -8, 8, 0].map(x => ({ transform: 'translateX(' + x + 'px)' })), 640);
  const shiver = (el, p, ms) => move(el, Array.from({ length: Math.round(ms / 48) }, (_, k) => [[p[0] + (k % 2 ? 5 : -5), p[1]]]), ms, 'linear');
  async function fall(el, a, b, k) {   // 飛出去，摔平，彈一下
    const m = mix(a, b, .5); turnTo(el, a, b); await move(el, [[a], [[m[0], m[1] - 136], 1.08], [b]], 480, 'ease-in');
    pose(el, k); sfx('hit'); shake(); await move(el, [[b], [[b[0], b[1] - 24]], [b]], 200); await wait(560);
  }
  // 壞人挨揍：飛出去摔平，坐起來嚇得發抖，連滾帶爬逃個幾格，不見了。他站在 ts[0]
  async function routed(el, ts) {
    const a = floor(ts[0]), b = mix(a, floor(ts[1]), .64); pose(el, 3); await fall(el, a, b, 4);
    pose(el, 5); await shiver(el, b, 800); pose(el, 6); await move(el, [[b], [b]], 240);
    const stop = loop(el, [7, 8], 120); sfx('whoosh'); await dash(el, ts.slice(0, 4), 340, true, b); stop(); el.remove();
  }
  // 玩家挨揍：飛到隔壁那格摔平，嚇到發抖，再邊叫邊跑回自己的位置
  async function floored(i, ts) {
    const a = floor(ts[0]), b = floor(ts[1]), el = cast(star(i, 'hit'), 0, a); man(i)?.classList.add('away'); turnTo(el, a, b);
    await fall(el, a, b, 1); pose(el, 2); await shiver(el, b, 720); pose(el, 3); await wait(200);
    const stop = loop(el, [4, 5], 120); await dash(el, [ts[1], ts[0]], 480); stop(); el.remove(); man(i)?.classList.remove('away');
  }
  // 牛牛揍人：助跑、拳頭往後拉到底、一拳轟出去，收拳再吹一口氣。at 是挨揍的人站的地方，d 是他要往哪邊飛
  async function slug(at, d, shot, hit) {
    const x = n => [at[0] - d * n * 1.16, at[1] - n * .28], el = cast(shot, 0, x(376)); el.classList.toggle('flip', d < 0); sfx('whoosh');
    await move(el, [[x(376), 1, 0, 0], [up1(x(304), 24)], [x(240)], [up1(x(176), 24)], [x(120)]], 480, 'linear');
    pose(el, 1); await move(el, [[x(120)], [x(152)], [x(160)], [x(160)]], 440, 'ease-out');
    pose(el, 2); await move(el, [[x(160)], [x(112)]], 80, 'linear');
    pose(el, 3); sfx('wreck'); shake(); flash(); const done = hit(); await move(el, [[x(96), 1.08], [x(80)], [x(80)]], 360, 'ease-out');
    pose(el, 4); await move(el, [[x(80)], [x(72)]], 240, 'ease-out');
    pose(el, 5); await wait(1100); await move(el, [[x(72)], [x(72), .9, 0, 0]], 160); el.remove(); await done;
  }
  const up1 = ([x, y], n) => [x, y - n], toward = (t, to) => floor(to)[0] < floor(t)[0] ? -1 : 1;
  let lead = null;   // 正在演的那個人，跟對手一起放大一點
  // 一段戲：鏡頭先過去，演完再回來。走到一半碰上的，走路的鏡頭先放手
  async function scene(i, t, play) { await gaze(t); say(said[0], said[1]); cam.held = true; lead = i; tokens(); await play(trail(t)); cam.held = false; lead = null; tokens(); look(t); }
  // 大招開場：牛牛先自己乾一口
  async function toast(i) {
    const t = spotOf(i); say(name(i) + '先乾為敬！', i);
    await scene(i, t, async () => {
      const at = floor(t), el = cast(swig(i), 0, at); man(i)?.classList.add('away'); sfx('up'); await move(el, [[at, .9], [up1(at, 16), 1.04], [at]], 480);
      const stop = loop(el, [1, 2], 240); sfx('gulp'); await shiver(el, at, 1200); stop();
      pose(el, 3); sfx('laugh'); await move(el, [[at], [at, 1.08], [at]], 320); await wait(640); el.remove(); man(i)?.classList.remove('away');
    });
  }
  // 沿路抓人灌：衝過去揪住領子，瓶口塞進嘴裡灌到臉鼓起來。對方晃兩下醉倒，她在旁邊笑
  async function pour(e, ts) {
    const at = floor(ts[0]), d = toward(ts[0], ts[1]), x = n => [at[0] - d * n, at[1]], flip = el => { el.classList.toggle('flip', d < 0); return el; };
    man(e.to)?.classList.add('away');
    const she = flip(cast(swig(e.to), 4, x(320))); sfx('whoosh'); await move(she, [[x(320), 1, 0, 0], [up1(x(256), 24)], [x(192)], [up1(x(136), 24)], [x(80)]], 480, 'linear');
    she.style.visibility = 'hidden'; man(e.i)?.classList.add('away');
    const both = flip(cast(soak(e.i, e.to), 0, x(40), 184)); sfx('hit'); await move(both, [[x(40), 1.08], [x(40)]], 160); await wait(480);
    const stop = loop(both, [1, 2], 240); sfx('gulp'); await shiver(both, x(40), 1200); stop(); both.remove();
    pose(she, 5); she.style.visibility = ''; move(she, [[x(80)], [x(104)]], 240); sfx('laugh');
    const he = flip(cast(soak(e.i, e.to), 3, at)), sway = loop(he, [3, 4], 320); await move(he, [[at], [x(-16)], [x(8)], [x(-16)], [at]], 1120); sway();
    pose(he, 5); sfx('hit'); shake(); await move(he, [[at], [up1(at, 16)], [at]], 200); await wait(960);
    await Promise.all([move(she, [[x(104)], [x(104), .9, 0, 0]], 160), move(he, [[at], [at, .9, 0, 0]], 160)]); she.remove(); he.remove();
    for (const i of [e.i, e.to]) man(i)?.classList.remove('away');
  }
  async function crash(e) {
    const t = spotOf(e.i), ult = e.why === 'ram'; mood[e.to] = POSE.joy; mood[e.i] = POSE.cry; tokens(); say(ult ? name(e.to) + '抓住' + name(e.i) + '灌酒！' : '牛牛一拳揍飛' + name(e.i), e.i);
    if (ult) return scene(e.i, t, ts => pour(e, ts));
    await scene(e.i, t, ts => slug(floor(t), toward(t, ts[1]), k => reel('niu', k), () => floored(e.i, ts)));
  }
  // 狗咬人：退兩步助跑，一口咬住腿，一路拖過三格，丟下他叼著褲管跑掉。騎車的先被扯下車。人就躺在被拖到的地方等救護車
  async function mauled(e, ts) {
    const q = view.players[e.i], moto = q.ride === 'scooter' && !q.slow, a = floor(ts[0]), near = mix(a, floor(ts[1]), .5), el = cast(k => reel('dog', k), 0, a);
    let stop = loop(el, [0, 1], 110); sfx('dog'); await dash(el, [ts[0], ts[1]], 360); await dash(el, [ts[1], ts[0]], 200); stop(); el.remove();
    const bit = cast(star(e.i, 'bite'), moto ? 4 : 0, near); turnTo(bit, a, near); man(e.i)?.classList.add('away'); sfx('hit'); shake(); sfx('dog'); await shiver(bit, near, moto ? 720 : 960);
    if (moto) { pose(bit, 5); sfx('wreck'); await move(bit, [[near], [up1(near, 64)], [near]], 440); shake(); const m = cast(sprite('fx-scooter'), 0, a, 128); move(m, [[a, 1, 80], [a, 1, 88], [a, 1, 80], [a, 1, 80, 0]], 1600).then(() => m.remove()); }
    stop = loop(bit, [1, 2, 3], 170); for (let k = 0; k < 3; k++) setTimeout(() => sfx('dog', 1 + k * .08), hurry ? 0 : k * 620); await dash(bit, ts.slice(0, 4), 620, false, near); stop();
    Object.assign(q, { ride: null, pos: ts[3] }); mood[e.i] = POSE.cry; man(e.i)?.classList.remove('away'); tokens(); bit.remove();
    const away = cast(k => reel('dog', k), 2, floor(ts[3])); await dash(away, ts.slice(3), 440, true); away.remove(); await wait(320);
  }
  // 載具店：偷偷摸到對手的車旁邊放氣，或送加料便當給轎班；修好的時候是師傅換輪胎、轎班排隊打針
  const QUAKE = [0, -6, 6, -6, 6, 0].map(x => ({ transform: 'translateX(' + x + 'px) rotate(' + x / 3 + 'deg)' }));
  async function sabotage(e) {
    const t = spotOf(e.i), pink = view.players[e.i].ride === 'pink'; say(name(e.by) + (pink ? '送便當給' + name(e.i) + '的轎班，裡面加了料' : '溜到' + name(e.i) + '的車旁邊'), e.by);
    await scene(e.i, t, async () => {
      const a = floor(t), x = n => [a[0] - n, a[1] + 16], near = pink ? 168 : 112, el = cast(stunt(e.by, 'prank'), pink ? 3 : 0, x(360));
      if (pink) {
        const stop = loop(el, [3, 4], 240); sfx('evil'); await move(el, [[x(360), 1, 0, 0], [x(280)], [x(280)]], 1200); stop();
        pose(el, 5); await move(el, [[x(280)], [up1(x(224), 16)], [x(near)]], 480); sfx('pick'); await wait(480);
        set(e); mood[e.i] = POSE.cry; tokens(); sfx('gas'); shake(); pose(el, 4); jolt(e.i, QUAKE, 720); await wait(800);
      } else {
        sfx('evil'); await move(el, [360, 320, 280, 240, 200, 160, near].map((n, k) => [up1(x(n), k % 2 * 16), 1, 0, k ? 1 : 0]), 1100, 'linear');
        pose(el, 1); sfx('gas'); jolt(e.i, QUAKE, 960); for (let k = 0; k < 4; k++) setTimeout(() => dust(M.at[t], true, true), k * 200); await shiver(el, x(near), 960);
        set(e); mood[e.i] = POSE.cry; tokens(); sfx('fall'); pose(el, 2); await wait(800);
      }
      pose(el, pink ? 4 : 0); sfx('laugh'); el.classList.add('flip');
      await move(el, [[x(near)], [up1(x(near + 96), 24)], [x(near + 192)], [up1(x(near + 288), 24), 1, 0, 0]], 560, 'linear'); el.remove();
    });
    await tell(name(e.i) + (pink ? '的轎班肚子痛，只能夾著走' : '的輪胎扁了') + '，少擲 1 顆骰子', e.i);
  }
  async function repair(e) {
    const t = spotOf(e.i), pink = view.players[e.i].ride === 'pink'; say(pink ? name(e.i) + '的轎班排隊打針' : '師傅幫' + name(e.i) + '換輪胎', e.i);
    await scene(e.i, t, async () => {
      const a = floor(t), at = pink ? [a[0], a[1] + 16] : [a[0] - 128, a[1] + 16], el = cast(k => reel(pink ? 'jab' : 'tyre', k), 0, at, pink ? 208 : 184);
      const stop = loop(el, pink ? [0, 1, 2, 3] : [0, 1, 2, 3, 4, 5], pink ? 720 : 480); if (pink) man(e.i)?.classList.add('away');
      for (let k = 0; k < 4; k++) { sfx(pink ? 'injection' : 'clink', 1 + k * .08); await wait(720); }
      stop(); el.remove(); man(e.i)?.classList.remove('away'); set(e); mood[e.i] = POSE.joy; tokens(); puff(onMan(e.i)); sfx('up');
    });
    await tell(name(e.i) + (pink ? '的轎班又是一條龍' : '的輪胎換好了') + '，骰子恢復了', e.i);
  }
  // 坐騎店的誘餌
  let wild = null, nabbed = null;   // wild：聞到肉、正拖著主人暴衝的野豬 { i, el, stop }；nabbed：剛吸走農夫、等著被警車載走的人
  const tame = () => { if (!wild) return; wild.stop(); wild.el.remove(); man(wild.i)?.classList.remove('away'); wild = null; };
  async function gallop(e, more) {
    const a = spotOf(e.i), p = floor(a), q = floor(e.t), m = mix(p, q, .5); turnTo(wild.el, p, q); tread(e.t, false); dust(M.at[a], true); if (more % 3 === 2) sfx('boar'); left = { i: e.i, n: more };
    await followActor(wild.el, a, e.t, [[p], [[m[0], m[1] - 24], 1, more % 2 ? 4 : -4], [q]], 176); set(e); tokens();
  }
  const LURED = {
    async meat(e) {
      const at = floor(e.t), el = wild?.el || cast(stunt(e.i, 'prank'), 8, at, 208); wild?.stop(); man(e.i)?.classList.add('away'); pose(el, 8); sfx('hit'); shake(); set(e); board(); say('野豬停下來大口吃肉，不肯走了', e.i);
      await shiver(el, at, 480); for (let k = 0; k < 3; k++) { sfx('boar', 1.2); await move(el, [[at], [up1(at, 8), 1, 3], [at]], 360); }
      el.remove(); man(e.i)?.classList.remove('away'); wild = null; mood[e.i] = POSE.cry; tokens(); await tell(name(e.i) + '的野豬被' + (e.j === e.i ? '自己' : name(e.j)) + '的肉騙走，停在' + T[e.t].name, e.i);
    },
    // 地上只是一顆普通魚丸，貢丸靠近才發光變身成魚丸小姐；貢丸看傻、蹦出手腳，接著單膝下跪、牽手、私奔
    async fish(e) {
      const t = spotOf(e.i), a = floor(t), b = t === e.t ? [a[0] + 144, a[1]] : floor(e.t), way = M.route(t, e.t), love = k => reel('love', k), morph = k => reel('morph', k), up = up1(b, 56); await Promise.all([gaze(t), preload(['gag-morph', 'gag-love'])]); set(e); mood[e.i] = POSE.robbed; board(); tokens();
      const he = cast(morph, 6, a, 200), she = cast(morph, 0, b, 200); turnTo(he, a, b); move(he, [[a, .6]], 1); move(she, [[b, .5]], 1); cam.held = true;
      say(name(e.i) + '的貢丸突然停下來…', e.i); await wait(320); pose(he, 7); sfx('hop'); await move(he, [[a, .6], [up1(a, 32), 1.1], [a]], 320); await wait(240);
      cam.held = false; await gaze(e.t); cam.held = true; await wait(560); pose(she, 1); await move(she, [[b, .5], [b, .6, -6], [b, .6, 6], [b, .8, -6], [b, .8, 6], [b]], 560); sfx('bless');
      flash(); pose(she, 2); await move(she, [[b], [up, 1.08]], 360); pose(she, 3); await wait(200); pose(she, 4); await wait(240); await move(she, [[up, 1.08], [b]], 240); pose(she, 5); dust(M.at[e.t], true); await wait(560); she.shot = love; let stop = loop(she, [3, 4], 400);
      cam.held = false; await gaze(t); cam.held = true; pose(he, 8); sfx('gasp'); const tune = hurry ? null : SOUND.play('elope'); say(name(e.i) + '的貢丸看傻了', e.i); await move(he, [[a], [up1(a, 64), 1.16], [a]], 400); he.shot = love; pose(he, 1); await shiver(he, a, 320); pose(he, 2); await wait(400);
      cam.held = false; await gaze(e.t); cam.held = true; await wait(480); pose(he, 0); if (way.length) await dash(he, [t, ...way], Math.min(200, 640 / way.length)); stop(); he.remove(); she.remove();
      const mid = t === e.t ? mix(a, b, .5) : b, two = cast(love, 5, mid, 312); say('貢丸：魚丸小姐，跟我走吧！', e.i); speak('npc-ball'); await wait(720); pose(two, 9); await wait(680); pose(two, 10); await move(two, [[mid], [up1(mid, 8)], [mid]], 680); pose(two, 8); await move(two, [[mid], [mid, 1.08], [mid]], 800);
      say('貢丸牽著魚丸私奔了！', e.i); stop = loop(two, [6, 7], 160); await dash(two, trail(e.t), 260, true, mid); stop(); two.remove(); cam.held = false; if (hurry) tune?.then(x => x?.stop());
      await gaze(t); const me = cast(stunt(e.i, 'sad'), 0, a); man(e.i)?.classList.add('away'); stop = loop(me, [0, 1], 280); sfx('lose'); await tell(name(e.i) + '的貢丸不要他了，只能用走的', e.i); stop(); me.remove(); man(e.i)?.classList.remove('away'); mood[e.i] = POSE.cry; tokens();
    },
    // 農夫看到飛碟：指著大叫，被光束吸上去。後面的警車在 nab
    async farmer(e) {
      const p = view.players[e.i], a = floor(e.t), at = [a[0] + 136, a[1] + 24], high = [at[0], a[1] - 200]; await gaze(e.t); set(e); board(); cam.held = true; pan(M.at[e.t].map(v => v - .6));
      const him = cast(k => reel('farmer', k), 0, at), ship = cast(() => '<span class="pt-reel"><i>' + rider(p) + '</i></span>', 0, a, 176); man(e.i)?.classList.add('away'); let stop = loop(him, [0, 1], 280); await wait(560); stop();
      pose(him, 2); sfx('gasp'); speak('npc-farmer'); him.insertAdjacentHTML('beforeend', '<q class="pt-shout">就是那個光！<br>就是那個光！</q>'); for (let k = 0; k < 4; k++) await move(him, [[at], [up1(at, 24)], [at]], 440); await heard();
      him.querySelector('q')?.remove(); sfx('ufo'); await move(ship, [[a], [up1(a, 144)], [high]], 960);
      const beam = cast(() => '<i class="pt-beam"></i>', 0, [at[0], at[1] + 16], 256); beam.style.zIndex = 1299; him.style.zIndex = 1301; ship.style.zIndex = 1302; stop = loop(him, [3, 4, 5], 200);
      await move(him, [[at], [up1(at, 48), .92, -16], [up1(at, 112), .64, 24], [up1(at, 184), .24, 90, 0]], 1440, 'ease-in'); stop(); him.remove(); beam.remove(); sfx('poof'); flash();
      await move(ship, [[high], [up1(a, 120)], [a]], 560); ship.remove(); man(e.i)?.classList.remove('away'); cam.held = false; nabbed = e.i;
    },
  };
  // 警車開到，警察下車，把人銬上車載去二林監獄
  async function nab(e) {
    const t = spotOf(e.i), a = floor(t), park = [a[0] + 232, a[1] + 16], cop = [a[0] + 104, a[1] + 8]; await gaze(t); cam.held = true; say('警察來了！綁架農夫，抓去二林監獄！', e.i); sfx('police');
    const van = cast(sprite('fx-van'), 0, park, 216); await move(van, [[[park[0] + 640, park[1]]], [park]], 720, 'ease-out');
    const him = cast(k => reel('cop', k), 0, park), me = cast(stunt(e.i, 'sad'), 2, a); man(e.i)?.classList.add('away'); him.classList.add('flip'); await move(him, [[park, .8, 0, 0], [mix(park, cop, .5)], [cop]], 480); await shiver(me, a, 640); sfx('cuffs'); shake();
    him.classList.remove('flip'); const stop = loop(me, [3, 4], 180); move(him, [[cop], [park, .9, 0, 0]], 1100); await move(me, [[a], [mix(a, park, .8)], [park, .64, 0, 0]], 1100, 'linear'); stop(); me.remove(); him.remove();
    sfx('poof'); await move(van, [[park], [park, 1.08], [park], [[park[0] - 720, park[1]]]], 960, 'ease-in'); van.remove(); cam.held = false; set(e); paint(); man(e.i)?.classList.remove('away'); look(e.t); await wait(400); puff(onMan(e.i)); sfx('cell'); shake();
  }
  // 路人使壞、挨揍，全部在他站的那一格開演
  const FOES = {
    bite: mauled,
    async punch(e, ts, foe) { await dash(foe, ts.slice(0, 2), 320); foe.classList.toggle('flip'); await slug(floor(ts[1]), toward(ts[0], ts[1]), k => reel('niu', k), () => routed(foe, ts.slice(1))); },
    async kick(e, ts, foe) {
      await dash(foe, ts.slice(0, 2), 320); foe.classList.toggle('flip'); const a = floor(ts[0]), b = floor(ts[1]), d = toward(ts[0], ts[1]), el = cast(idol({ k: 'prince' }, true), 0, a, 128); sfx('whoosh');
      await move(el, [[up1(a, 96), .8], [up1(a, 200), 1.2, -d * 40], [up1(mix(a, b, .72), 48), 1.2, d * 40]], 520, 'ease-in'); boom(onTile(ts[1]), 1); sfx('wreck');
      await Promise.all([move(el, [[up1(mix(a, b, .72), 48), 1.2, d * 40], [up1(a, 160), 1.2, -d * 360], [up1(a, 96), .8, -d * 360, 0]], 720).then(() => el.remove()), routed(foe, ts.slice(1))]);
    },
    async hit(e, ts, foe) {   // 野豬、跑車、工程車直接撞過去
      await dash(foe, ts.slice(0, 2), 320); foe.classList.toggle('flip'); const v = mix(floor(ts[0]), floor(ts[1]), .64).map((n, k) => n - floor(ts[0])[k]), go = (n, r = 0) => ({ transform: 'translate(' + v[0] * n + 'px,' + v[1] * n + 'px) rotate(' + r + 'deg)' }); sfx(ENGINE[view.players[e.i].ride] || 'dozer');
      jolt(e.i, [go(0), go(-.32, -8), go(-.32, -8), go(1), go(.8), go(0)], 1200); await wait(560); boom(onTile(ts[1]), 1); sfx('wreck'); await routed(foe, ts.slice(1));
    },
    async brawl(e, ts, foe) {   // 指著鼻子罵，再推一把，拍拍屁股走人
      const a = floor(ts[0]), p = mix(a, floor(ts[1]), .56), q = mix(a, floor(ts[1]), .4), d = toward(ts[0], ts[1]), step = n => ({ transform: 'translateX(' + -d * n + 'px)' }); await dash(foe, ts.slice(0, 2), 280); foe.classList.toggle('flip'); mood[e.i] = POSE.mad; tokens();
      for (let k = 0; k < 2; k++) {
        pose(foe, 0); await shiver(foe, p, 640);
        pose(foe, 1); sfx('hit'); shake(); jolt(e.i, [step(0), step(56), step(40), step(0)], 480); await move(foe, [[p], [q, 1.08], [q], [p]], 480);
      }
      pose(foe, 2); sfx('laugh'); await wait(560); await dash(foe, ts.slice(0, 4), 440, true, p);
    },
    async steal(e, ts, foe) {   // 踮著腳尖靠近，手一伸，抓著錢包就跑
      const a = floor(ts[0]), b = floor(ts[1]), x = n => mix(a, b, n); turnTo(foe, a, b);
      await move(foe, [-.8, -.72, -.6, -.6, -.48, -.4, -.4, -.32].map((n, k) => [up1(x(n), k % 2 * 16), 1, 0, k ? 1 : 0]), 1300);
      pose(foe, 1); sfx('whoosh'); await move(foe, [[x(-.32)], [x(.08), 1.08], [x(.16)]], 240, 'ease-out'); mood[e.i] = POSE.robbed; tokens(); jolt(e.i, [0, -16, 16, -12, 12, 0].map(r => ({ transform: 'rotate(' + r + 'deg)' })), 640);
      pose(foe, 2); sfx('laugh'); await wait(320); await dash(foe, ts.slice(0, 4), 360, true, x(.16));
    },
    async beg(e, ts, foe) {   // 抱住小腿不放，走一步拖一步
      const a = floor(ts[0]), b = floor(ts[1]), d = toward(ts[0], ts[1]), x = n => { const p = mix(a, b, n); return [p[0] - d * 48, p[1] + 8]; }, v = b.map((n, k) => (n - a[k]) * .4), go = (n, y = 0) => ({ transform: 'translate(' + v[0] * n + 'px,' + (v[1] * n - y) + 'px)' }); turnTo(foe, a, b);
      await move(foe, [[x(-.8)], [x(-.2)], [x(0)]], 480, 'ease-in'); sfx('hit'); await shiver(foe, x(0), 480);
      for (let k = 0; k < 2; k++) { pose(foe, 1); jolt(e.i, [go(0), go(.4, 16), go(.72), go(1, 16), go(1), go(0)], 1000); await move(foe, [[x(0)], [x(.16)], [x(.29)], [x(.4)], [x(.4)], [x(0)]], 1000); pose(foe, 0); sfx('hit'); await wait(160); }
      pose(foe, 2); sfx('coin'); await move(foe, [[x(0)], [up1(x(0), 40)], [x(0)]], 400); await dash(foe, ts.slice(0, 4), 400, true, x(0));
    },
    async ticket(e, ts, foe) {   // 吹哨子攔車，罰單一巴掌貼在臉上
      const a = floor(ts[0]), b = floor(ts[1]), p = mix(a, b, .8), q = mix(a, b, .48); turnTo(foe, b, a); await move(foe, [[p, .9, 0, 0], [p]], 160); await shiver(foe, p, 720);
      pose(foe, 1); await move(foe, [[p], [q, 1.08]], 160, 'ease-in'); sfx('stamp'); shake(); const bill = cast(sprite('fx-bill'), 0, up1(a, 48), 72); jolt(e.i, [0, -12, 8, 0].map(r => ({ transform: 'rotate(' + r + 'deg)' })), 400);
      await move(bill, [[up1(a, 48), 1.6], [up1(a, 48), 1, -8], [up1(a, 48), 1, -8]], 320, 'ease-out'); pose(foe, 0); await wait(900); move(bill, [[up1(a, 48), 1, -8], [up1(a, 0), .8, 24, 0]], 320).then(() => bill.remove()); await move(foe, [[p], [p, .9, 0, 0]], 200);
    },
    async jack(e, ts, foe) {   // 從後面衝上來推下車，自己跳上去
      const a = floor(ts[0]), b = floor(ts[1]), q = view.players[e.i], back = mix(a, b, -.4); turnTo(foe, a, b); pose(foe, 0); await move(foe, [[mix(a, b, -1.6), 1, 0, 0], [mix(a, b, -1)], [back]], 480, 'linear');
      pose(foe, 1); sfx('hit'); shake(); move(foe, [[back], [mix(a, b, -.24), 1.08], [back]], 240); const bike = cast(sprite('fx-scooter'), 0, a, 144); q.ride = null; tokens(); const fell = floored(e.i, ts);
      await wait(400); await move(foe, [[back], [up1(a, 120)], [up1(a, 24)]], 400); foe.remove(); bike.remove(); punk = { t: e.t, ms: 200, up: false, flip: false }; tokens(); sfx('scooter'); await fell;
    },
  };
  // 群魔亂舞的壞人在玩家那格動手。FIEND：0 平常、1 出手
  const FIEND = { beggar: k => reel('beggar', k), scam: k => reel('scam', k ? 3 : 0), punk: k => k ? reel('punk', 1) : thug(0), poor: k => pic6('walk', k ? 4 : 3), thief: k => reel('thief', k), dog: k => reel('dog', k), imp: k => sprite('god-imp' + (k ? '2' : '')), devil: k => sprite('god-devil' + (k ? '2' : '')) };
  async function lunge(e, ts, foe) {   // 衝過去撲在他身上；被擋下來就彈開。8+9 是整台車撞過去
    const a = floor(ts[0]), b = floor(ts[1]), x = n => mix(a, b, n), moto = e.id === 'punk'; turnTo(foe, a, b); if (moto) sfx('scooter');
    await move(foe, [[x(-1.6), 1, 0, 0], [x(-1.2)], [x(-.72)]], moto ? 320 : 520, 'linear'); if (!moto && e.id !== 'dog') pose(foe, 1); sfx('whoosh');
    await move(foe, moto ? [[x(-.72)], [x(-.08), 1.08]] : [[x(-.72)], [up1(x(-.36), 88), 1.12, 12], [x(-.04), 1.08]], moto ? 200 : 360, 'ease-in');
    if (e.safe) { sfx('up'); flash(); return move(foe, [[x(-.04), 1.08], [up1(x(-.8), 96), 1, -32], [x(-1.4), .9, -88], [x(-1.4), .9, -88, 0]], 640, 'ease-out'); }
    sfx(moto ? 'wreck' : 'hit'); shake(); if (moto) boom(onMan(e.j), 1);
    jolt(e.j, [0, -20, 20, -16, 16, 0].map(r => ({ transform: 'rotate(' + r + 'deg)' })), 640); await (moto ? move(foe, [[x(-.04), 1.08], [x(.8)], [x(1.6), 1, 0, 0]], 480, 'linear') : shiver(foe, x(-.04), 720));
  }
  const VERB = { punk: '騎車撞向', poor: '纏上', thief: '偷偷靠近', dog: '撲向', imp: '牽走', devil: '盯上', beggar: '抱住', scam: '拉住' };
  // 對一個人下手：扒手、野狗、乞丐有自己的演法，其他的衝過去。被擋下來都是撲空彈開
  const strike = (e, t) => scene(e.j, t, async ts => {
    const own = { thief: 'steal', dog: 'bite', beggar: 'beg' }[e.id], foe = own === 'bite' && !e.safe ? null : cast(FIEND[e.id], 0, floor(t));
    if (e.safe || !own) await lunge(e, ts, foe); else await FOES[own]({ ...e, i: e.j }, ts, foe);
    foe?.remove();
  });
  const gags = list => Promise.race([preload(list.map(n => 'gag-' + n)), wait(4000)]);
  const tallyOf = (n, k) => '<strong style="--k:' + k + '">' + n + ' 票</strong>';
  const ballotOf = (i, k) => '<span style="--k:' + k + ';--player:' + colors[i] + '">' + chest(i) + '<small>' + nick(i) + '</small></span>';
  async function count2(html, end, n, guilty) {
    say(''); sfx('shuffle'); const done = cut({ look: 'votes', art: '<div class="pt-votes">' + html + '<h3 class="' + (guilty ? 'yes' : 'no') + '">' + end + '</h3></div>' }, 2000 + n * 240 + 2000);
    await wait(1200 + n * 240); $('.pt-votes')?.classList.add('done'); sfx('gavel'); speak(guilty ? 'say-guilty' : 'say-free'); if (guilty) shake(); await done;
  }
  // 警察、壞人的樣子，每位同事各一張：亮警徽、抓人、抓錯｜披斗篷、露餡、大笑。換過造型的人拿現在的樣子演
  const rolish = i => { const p = view.players[i]; return rited(p) ? k => reel('role-' + p.c, k) : k => '<span class="pt-reel"><i>' + body(i, '', [POSE.joy, POSE.mad, POSE.cry, POSE.mad, POSE.cry, POSE.joy][k]) + '</i></span>'; };
  const mask = (i, k) => '<span class="pt-mask">' + rolish(i)(k) + '</span>';
  // ----- 群魔亂舞：身分、天黑、公審。身分只在自己的手機上，要按住才看得到；每支手機的聲音、長短都一樣 -----
  const wolfish = (i, k) => { const p = view.players[i]; return '<span class="pt-mask">' + (rited(p) ? reel('wolf-' + p.c, k) : '<span class="pt-reel"><i>' + body(i, '', [POSE.cry, POSE.joy, POSE.mad, POSE.joy, POSE.cry, POSE.mad][k]) + '</i></span>') + '</span>'; };   // 躺地討錢、拍照、保鑣、里長、喊冤、告人，每個人各畫一張
  const COAT = { jester: 0, pap: 1, guard: 2, chief: 3 }, SEAL = { bad: '壞', cop: '警', jester: '碰', pap: '拍', guard: '保', chief: '里', folk: '民' };
  const portrait = (i, r) => r in COAT ? wolfish(i, COAT[r]) : r === 'folk' ? '<span class="pt-mask"><span class="pt-reel"><i>' + body(i, '', POSE.stand) + '</i></span></span>' : mask(i, r === 'bad' ? 3 : 0);
  const partOf = (v, i) => v.players[i].evil ? 'bad' : v.wolf.who[i].outed ? 'jester' : v.wolf.who[i].r, seal = (v, i) => '<i class="pt-seal ' + partOf(v, i) + '">' + SEAL[partOf(v, i)] + '</i>';
  const hiding = i => X.veiled(view).some(p => p.i === i);
  const idcard = r => { const w = view.wolf, pals = r === 'bad' ? X.moles(view).filter(q => q.i !== ME).map(q => name(q.i)) : []; return portrait(ME, r) + '<b>' + X.PARTS[r].n + '</b><small>' + X.PARTS[r].d(w) + (r === 'bad' ? '。目前 ' + money(w.who[ME].black) : '') + (pals.length ? '<br>同夥是' + pals.join('、') : '') + '</small>'; };
  const holdcard = () => '<button class="pt-hold" aria-label="按住看身分"><span class="pt-id back"><b>按住看身分</b></span><span class="pt-id real">' + idcard(view.wolf.who[ME].r) + '</span></button>';
  let holding = false;
  const hold = on => { if (on !== holding) { holding = on; document.body.classList.toggle('pt-peek', on); } };
  const SUE = ['我走到哪都遇到壞人，就是你叫的！', '你每次都裝沒事，最可疑！', '大家看他的臉，心虛了啦！', '不用解釋，我直覺很準！'];
  const PLEA = ['冤枉啊！我也是受害者！', '告我的人才是壞人吧！', '你們抓錯人會賠錢喔！', '好啊，投啊，我沒在怕！'];
  const found = x => ({ save: () => '有人想整' + name(x.j) + '，被你擋下來了', check: () => name(x.j) + (x.yes ? '有前科' : '沒有前科'), tail: () => name(x.j) + (x.to == null ? '整晚沒出門' : x.to === x.j ? '半夜出門，在自己家附近打轉' : '半夜跑去找' + name(x.to)), heir: () => '警察跑了，換你當警察' })[x.k]();
  // 發生過的事。open：整局結束才把誰叫的寫出來
  const diary = (v, open) => v.wolf.log.filter(x => open || x.k !== 'save').map(x => '<p><b>第 ' + x.r + ' 輪</b><span>' + ({
    meet: () => name(x.j) + '遇到' + (x.what === 'gang' ? '兩個壞人合體' : X.FOLKS[x.what].n) + (open ? '，' + (x.by ? '<em>' + x.by.map(name).join('和') + '叫的</em>' : '真的路人') : ''),
    save: () => name(x.i) + '幫' + name(x.j) + '擋下' + x.by.map(name).join('和'),
    sue: () => name(x.i) + '告' + name(x.j) + '，' + (x.guilty ? '<em>有罪</em>' : '放過') + '<small>有罪 ' + x.n[0] + ' 票：' + (x.yes.map(name).join('、') || '沒有人') + '<br>放過 ' + x.n[1] + ' 票：' + (x.no.map(name).join('、') || '沒有人') + '</small>',
    final: () => '最後公審，' + (x.j == null ? '沒有人定罪' : '<em>' + name(x.j) + '有罪</em>') + '<small>' + x.box.map(o => name(o.j) + ' ' + o.n + ' 票：' + o.yes.map(name).join('、')).join('<br>') + '</small>',
  })[x.k]() + '</span></p>').join('');
  // 天黑、投票、喊冤：整個畫面是同一個房間，大家同時選。等的人只看到「還有人在選」，不寫在等誰
  const POLLS = { dark: 15000, jury: 10000, final: 30000, plea: 20000 }, NOPICK = { dark: 'dark:rest', jury: 'jury:0', final: 'final:x', plea: 'plea:mum' }, AWAY = { ...NOPICK, dark: 'dark:idle', jury: 'jury:x' };   // 幾秒、時間到當作選了什麼、人不在當作選了什麼
  const voting = st => !!st.wolf && ['dark', 'jury', 'final'].includes(st.ask.k);
  let due = 0, dueAt = -1;
  const secs = () => dueAt === at ? Math.max(0, Math.ceil((due - Date.now()) / 1000)) + ' 秒' : '';
  function countdown(k) {   // 重畫面板不會重新算
    stopCourtClock(); if (dueAt !== at) { dueAt = at; due = Date.now() + POLLS[k]; }
    const no = at, show = () => { const el = $('.pt-secs'); if (el) el.textContent = secs(); };
    show(); courtCd = setInterval(show, 250);
    courtTimer = setTimeout(() => { if (!busy && !sent && !H.end && !H.down && at === no && at === log.length) run(NOPICK[k]); }, Math.max(0, due - Date.now()));
  }
  function chamber(a, mine, list) {
    const w = view.wolf, me = w.who[ME], t = w.trial, to = aim?.to, can = id => list.includes(id), left = mine ? '<small class="pt-secs">' + secs() + '</small>' : '', box = (title, text, buttons = '') => ask({ title: title + left, text, art: t && a.k !== 'dark' && a.k !== 'final' ? '<span class="pt-dock">' + wolfish(t.j, 4) + '</span>' : '' }, buttons, 'pt-vote');   // 被告站在面板旁邊
    const heads = (who, off) => row(who.map(p => face(p.i, 'to:' + p.i, p.i === ME ? '自己' : '').replace('pt-who"', 'pt-who' + (to === p.i ? ' on' : '') + '" aria-pressed="' + (to === p.i) + '"').replace('<button', off(p.i) ? '<button disabled' : '<button')), 'pt-heads');
    if (a.k === 'dark') {
      if (!mine) return box('還有人在選', '大家選完就天亮');
      const act = X.DUTY[me.r], [verb, n] = { hit: ['半夜整他', X.PAYS.acts - me.acts], check: ['查他有沒有前科', me.left], tail: ['跟拍他', me.left], save: ['今晚保護他'] }[act] || [], go = k => 'dark:' + k + ':' + to;
      return box('天黑了，選一個人', '', heads(X.live(view), i => !list.some(x => x.startsWith('dark:') && x.endsWith(':' + i))) +
        row([...(act ? [button('do:' + go(act), verb + (n == null ? '' : '<small>剩 ' + n + ' 次</small>'), 'gold', !can(go(act)))] : []), ...(me.r === 'bad' ? [] : [button('do:' + go('bet'), '押他是壞人', act ? '' : 'gold', !can(go('bet')))]), button('do:dark:rest', '今晚不動')]));
    }
    if (a.k === 'final') return !mine ? box('還有人在投', '票最多而且至少兩個人投他，就定罪') : box('最後公審，誰是壞人？', '', heads(X.veiled(view), i => i === ME) + row([button('do:final:x', '誰都不投'), button('do:final:' + to, '投他', 'gold', to == null)]));
    const said = '<b>' + name(t.i) + '</b>：' + SUE[t.line] + (t.plea === undefined ? '' : '<br><b>' + name(t.j) + '</b>：' + (t.plea == null ? '（沒說話）' : PLEA[t.plea]));
    if (a.k === 'plea') return mine ? box('你被告了，說句話', said, row(PLEA.map((x, k) => button('do:plea:' + k, x)), 'pt-says')) : box('等' + name(t.j) + '喊冤', said);
    return !mine ? box(t.j === ME ? '大家在投票' : '還有人在投', said) : box(name(t.j) + '有罪嗎？', said, row([button('do:jury:0', '放過'), button('do:jury:1', '有罪', 'gold')]));
  }
  // 合體技：每種身分各有一套六格的招式，從兩邊進場、擺架勢、一起出手、收尾。配對不同，圖和飛出來的東西就不同
  const FLING = { punk: 'fx-scooter', poor: 'fx-bill', thief: 'card-steal', dog: 'npc-dog2', imp: 'fx-puff', devil: 'fx-meteor', beggar: 'fx-pot', scam: 'fx-envelope' }, CRY = { punk: 'scooter', poor: 'broke', thief: 'shuffle', dog: 'dog', imp: 'ghost', devil: 'wreck', beggar: 'coin', scam: 'laugh' };
  async function showdown(a, b, title, text) {
    await gags(['ult-' + a, 'ult-' + b]); const box = $('.pt-fx'); if (!box) return;
    say(''); const { W, H, S, at } = front(), wide = W > H * 1.2, z = Math.min(S * (wide ? 1 : 1.16), W * .48), y = wide ? H * .4 : at[1], prey = X.live(view), words = document.createElement('div');
    box.style.setProperty('--x', W / 2 + 'px'); box.style.setProperty('--y', y + 'px'); box.style.setProperty('--s', z + 'px'); box.classList.add('on', 'bad', 'grand');
    const spot = k => [W * (wide ? k ? .76 : .24 : k ? .75 : .25), y], crew = [a, b].map((id, k) => { const el = add(reel('ult-' + id, 0), z, 'star' + (k ? ' flip' : '')); el.shot = n => reel('ult-' + id, n); return el; });
    const act = (n, ms, high = 16) => Promise.all(crew.map((el, k) => { pose(el, n); return move(el, [[spot(k)], [up1(spot(k), high), 1.08], [spot(k)]], ms); }));
    sfx('gong'); await Promise.all(crew.map((el, k) => move(el, [[[k ? W + z : -z, y], .8], [spot(k), 1.08], [spot(k)]], 480, 'ease-out')));
    for (const id of [a, b]) { sfx(CRY[id]); await act(id === a ? 1 : 2, 440); }
    words.className = 'pt-line gang'; words.innerHTML = caption({ title: title + '！', text }); box.append(words); sfx('evil'); shake(); flash(); speak(CURSE[a] || CURSE[b]);
    const small = Math.min(wide ? z * .56 : 88, W * (wide ? .32 : .92) / prey.length * 1.2), seatOf = k => wide ? [W / 2 + (k - (prey.length - 1) / 2) * W * .32 / prey.length, y + z * .2] : [W * (.04 + .92 * (k + .5) / prey.length), Math.min(H - small, y + z * 1.28)];
    const poor = prey.map((q, k) => { const el = add(body(q.i, '', POSE.cry), small, 'star'); move(el, [[seatOf(k), .4, 0, 0], [seatOf(k)]], 240); return el; });
    for (let n = 0; n < 4; n++) {
      [a, b].forEach((id, k) => { for (let m = 0; m < 3; m++) { const q = seatOf((n * 3 + m + k) % prey.length); toss(sprite(FLING[id]), 72, [[spot(k), .4], [arc(spot(k), q, 80 + m * 32), 1.1, (k ? -1 : 1) * 160], [q, .8, (k ? -1 : 1) * 320, .2]], 520 + m * 80, 'ease-in'); } });
      poor.forEach((el, k) => move(el, [[seatOf(k)], [up1(seatOf(k), 24 + (k + n) % 3 * 16), 1.08, (k + n) % 2 ? 24 : -24], [seatOf(k)]], 480)); sfx(n % 2 ? CRY[b] : 'hit'); if (n % 2) shake(); await act(n % 2 ? 4 : 3, 500, 8);
    }
    sfx('laugh'); pose(crew[0], 5); pose(crew[1], 5); await wait(1100); await heard();
    words.remove(); poor.forEach(el => el.remove()); box.classList.remove('on', 'bad', 'grand'); await Promise.all(crew.map((el, k) => move(el, [[spot(k)], [[k ? W + z : -z, y], .8]], 320, 'ease-in'))); crew.forEach(el => el.remove()); await overview(); played = 'gang';
  }
  const TWISTER = '<svg class="pt-twister" viewBox="0 0 100 100" aria-hidden="true">' + [46, 39, 32, 26, 20, 15, 10, 6].map((r, k) => '<ellipse cx="50" cy="' + (12 + k * 11) + '" rx="' + r + '" ry="' + (r * .24 + 2) + '" style="--k:' + k + '"/>').join('') + '</svg>';
  // 龍捲風從右邊掃到左邊，把路上的人都捲起來轉
  async function twister() {
    const { W, H, S } = front(), all = X.live(view).filter(q => !q.stay), y = H * .44; sky('typhoon'); say(''); sfx('storm'); all.forEach(q => man(q.i)?.classList.add('away'));
    const gale = toss(TWISTER, S * 1.6, [[[W + S, y]], [[-S, y]]], 2800, 'linear');
    all.forEach((q, k) => toss(body(q.i, '', POSE.cry), S * .48, Array.from({ length: 17 }, (_, n) => [[W + S - (W + S * 2) * n / 16 + Math.sin(n * 1.6 + k) * S * .48, y + (k % 3 - 1) * S * .28 + Math.cos(n * 1.6 + k) * S * .12], 1 + Math.cos(n * 1.6 + k) * .24, n * 120]), 2800, 'linear'));
    await gale; sky(); all.forEach(q => man(q.i)?.classList.remove('away'));
  }
  // 中大獎的消息傳開，親友從兩邊衝過來把人圍住
  async function mob(i) {
    const { at: c, S, W } = front(), all = [i, ...X.live(view).filter(q => q.i !== i).map(q => q.i)]; say(''); sfx('cheer');
    await Promise.all(all.map((n, k) => { const side = k % 2 ? -1 : 1, row = k + 1 >> 1, at = k ? [c[0] + side * S * (.24 + row * .14), c[1] + S * (.16 - row * .08)] : c;
      return toss(body(n, '', k ? POSE.joy : POSE.cry), S * .64, k ? [[[side < 0 ? -S : W + S, at[1]]], [at, 1, side * -12], [at, 1.08, side * 8], [at, 1, side * -12], [at, 1.08, side * 8], [at, 1, side * -12], [at, 1, 0, 0]] : [[c, .4], [c], [c, 1, -6], [c, 1, 6], [c, 1, -6], [c, 1, 6], [c, .8, 0, 0]], 2400); }));
  }
  const pass = async (html, sound) => { const { W, S, at: c } = front(); say(''); sfx(sound); await toss(html, S, Array.from({ length: 9 }, (_, k) => [[W + S - (W + S * 2) * k / 8, c[1] - k % 2 * 24], 1, k % 2 ? 4 : -4]), 2400, 'linear'); };   // 一搖一晃從右邊走到左邊
  // 機會命運翻開以後當場演一段；沒寫的，後面的事件自己會演
  const ACTS = {
    闖紅燈被拍: e => scene(e.i, spotOf(e.i), async ts => {   // 閃光燈一亮，嚇到跳起來
      const a = floor(ts[0]), p = up1(mix(a, floor(ts[1]), .72), 24), el = cast(sprite('fx-camera'), 0, p, 112); el.classList.toggle('flip', toward(ts[0], ts[1]) > 0); await move(el, [[p, .2], [p, 1.2], [p]], 280); mood[e.i] = POSE.robbed; tokens();
      for (let k = 0; k < 2; k++) { sfx('camera'); flash(); jolt(e.i, [0, -72, 0].map(y => ({ transform: 'translateY(' + y + 'px)' })), 320); await move(el, [[p, 1.24, -8], [p]], 360); } await wait(320); el.remove();
    }),
    打麻將被抓: e => scene(e.i, spotOf(e.i), async ts => {   // 警察飛撲，把人壓在地上
      const a = floor(ts[0]), b = floor(ts[1]), low = mix(a, b, .3), cop = cast(k => reel('cop', k), 2, mix(a, b, -2)); turnTo(cop, a, b); sfx('police'); say('警察來了，' + name(e.i) + '別跑！', e.i);
      await move(cop, [[mix(a, b, -2), 1, 0, 0], [up1(mix(a, b, -1), 120)], [up1(mix(a, b, -.2), 24)]], 560, 'ease-in'); const el = cast(star(e.i, 'hit'), 0, a); turnTo(el, a, b); man(e.i)?.classList.add('away'); sfx('hit'); shake();
      move(cop, [[up1(mix(a, b, -.2), 24)], [up1(low, 72)], [up1(low, 40)]], 320); await move(el, [[a], [up1(low, 24)], [low]], 320); pose(el, 1); shake(); sfx('cuffs'); await shiver(cop, up1(low, 40), 1100); cop.remove(); el.remove(); man(e.i)?.classList.remove('away');
    }),
    吃壞肚子: e => scene(e.i, spotOf(e.i), async ts => {   // 抱著肚子來回衝，找不到廁所，倒地
      const a = floor(ts[0]), el = cast(star(e.i, 'hit'), 2, a); man(e.i)?.classList.add('away'); sfx('gas'); say(name(e.i) + '：廁所在哪裡！', e.i); await shiver(el, a, 800);
      const stop = loop(el, [4, 5], 100); for (const r of [[0, 1], [1, 0], [0, 1], [1, 0]]) { await dash(el, r.map(k => ts[k]), 300); if (!r[1]) sfx('gas'); } stop(); pose(el, 1); sfx('hit'); shake(); await wait(700); el.remove(); man(e.i)?.classList.remove('away');
    }),
    大樂透: e => mob(e.i), 龍捲風過境: twister, 大風吹: twister, 神轎遶境: () => pass(sprite('svc-parade'), 'temple'), 警察臨檢: () => pass(folkArt('cop', true), 'police'),
    普發現金: () => { sky('rain'); sfx('win'); return wait(900); }, 房屋稅: () => { sky('tax'); sfx('gavel'); return wait(900); },
  };
  const overview = async () => { if (full) return; await wait(400); full = tour = true; lens(); };   // 大家都有份的事，暫時切到全圖看，換人就切回來
  const FALLEN = [{ transform: 'translateY(-480px) rotate(-540deg)' }, { transform: 'none', offset: .64 }, { transform: 'scale(1.24,.7)', offset: .8 }, { transform: 'none' }];   // 從天上掉下來，壓扁一下
  const SWAY = { quake: TUMBLE, typhoon: [0, -32, -20, -36, 0].map(r => ({ transform: 'translateX(' + r + 'px) rotate(' + r + 'deg)' })), flu: [0, -16, -20, 36, 0].map(r => ({ transform: 'rotate(' + r + 'deg)' })) };   // 天災來的時候，每個人怎麼站不穩
  let punk = null;   // 搶了機車的 8+9：{ t 在哪一格, ms 一格多久, up 背對鏡頭, flip 往左 }
  const thug = (k, cls = '') => '<span class="pt-thug ' + cls + '" style="background-position:' + k % 3 * 50 + '% ' + Math.floor(k / 3) * 50 + '%"></span>';   // 九格圖：0～2 正面騎車（狂笑、翹孤輪、壓車）、3～4 背面、5 撞飛、6 伸手搶、7 站著笑、8 飛在半空中
  // ===== 四個景點：左邊是場景和人，右邊是說明和按鈕。揭曉也留在同一個畫面，只換人的動作和右邊的字 =====
  // 每位同事各有一張九格動作 gag-rite-<代號>：許願、丟硬幣、等結果｜嚇壞、更嚇、靈魂出竅｜綁紅線、拉紅線、一起掛彩。變裝、換髮型、臉上有塗鴉的人沒有，拿現在的樣子來演
  const RITE = { pray: [[0], POSE.stand], toss: [[1, 2], POSE.joy], scare: [[3, 4], POSE.robbed], soul: [[5], POSE.robbed], vow: [[6, 7], POSE.joy], hurt: [[8], POSE.cry], glad: [null, POSE.rich], win: [null, POSE.champ], lose: [null, POSE.cry] };
  const rited = p => !style(p) && !p.ink;
  const pilgrim = (i, act) => '<div class="pt-pilgrim" data-i="' + i + '" data-act="' + act + '" style="--player:' + colors[i] + '"><span></span><b>' + name(i) + '</b></div>';
  function direct(m, act = m.dataset.act) {   // 換一段動作
    const p = view.players[m.dataset.i], [ks, mood] = RITE[act], box = m.firstElementChild;
    m.stop?.(); m.stop = null; m.dataset.act = act; box.removeAttribute('style');
    box.shot = k => ks && rited(p) ? reel('rite-' + p.c, k) : body(p.i, '', mood);
    if (ks?.length > 1 && rited(p) && !still()) m.stop = loop(box, ks, { scare: 160, toss: 400 }[act] || 640); else pose(box, ks ? ks[0] : 0);
  }
  // 管理人一張六格 gag-yama：招呼 0、1，動手 2、3，看好戲 4、5，兩格輪流播。沒有管理人的掛木匾、立石碑、擺大石頭，字用程式寫
  const keeper = (n, at, cls = '', q = '') => '<div class="pt-keeper ' + cls + '">' + (q && '<q>' + q + '</q>') + '<span data-n="' + n + '" data-at="' + at + '"></span></div>';
  function tend(el, at) {
    const box = el.querySelector('.pt-keeper>span'); if (!box) return;
    at ??= +box.dataset.at; box.stop?.(); box.shot = k => reel(box.dataset.n, k); box.stop = still() ? pose(box, at) : loop(box, [at, at + 1], 480);
  }
  const verse = k => '<p class="pt-verse ' + k + '">' + X.SHRINES[k].verse.map(x => '<span>' + x + '</span>').join('') + '</p>';
  const dial = () => '<div class="pt-dial"><div class="pt-disc">' + sprite('fate-wheel') + X.FATES.map((f, k) => '<b style="--turn:' + k * 120 + 'deg">' + f.n + '</b>').join('') + '</div>' + keeper('yama', 0, 'pt-yama') + '</div>';
  const bosses = () => '<div class="pt-flips">' + X.COINS.map(c => '<i>' + sprite('coin-' + c) + sprite('coin-' + c + '-b') + '</i>').join('') + '</div>';
  const rite = (k, art, title, text, foot = '') => '<section class="pt-rite ' + k + '" style="background-image:url(art/rich/room-' + k + '.webp)"><div class="pt-tableau">' + art + '</div><div class="pt-choices"><h2>' + title + '</h2><p>' + text + '</p>' + foot + '</div></section>';
  const perform = el => { el.querySelectorAll('.pt-pilgrim').forEach(m => direct(m)); tend(el); };
  let wheelAngle = 0;
  // 全場香油錢離下一階段還差多少，一條長條看完
  const fund = () => { const k = X.altar(view), full = X.ALTAR.at(-1), next = X.ALTAR[k]; return '<div class="pt-fund" style="--n:' + Math.min(1, view.alms / full) + ';--m:' + X.ALTAR[0] / full + '"><i><b>全場香油錢 ' + money(view.alms) + '</b></i><small>' + (next ? '再 ' + money(next - view.alms) + (k ? ' 建醮：最多請媽祖，沒捐遇歪神' : ' 廟翻新：捐過的人功德 +1') : '建醮完成，金碧輝煌') + '</small></div>'; };
  const holy = p => p.merit ? '有 ' + p.merit + ' 點功德' : '還沒有功德';
  function sanctuary(a, mine) {
    const el = $('.pt-shrine'), x = X.SHRINES[a.k];
    if (x && sent && el.firstChild) { el.inert = true; return true; }   // 按下去等回音，畫面先留著
    if (!x || busy || sent) {
      const disc = el.querySelector('.pt-disc');
      if (disc) { const m = new DOMMatrix(getComputedStyle(disc).transform); wheelAngle = Math.atan2(m.b, m.a) * 180 / Math.PI; }
      el.replaceChildren(); return false;
    }
    const wait = verb => '<p class="pt-tip">等' + name(a.i) + verb + '…</p>';
    el.inert = false;
    preload(['fx-knot', ...view.players.map(p => 'gag-rite-' + p.c)]);   // 剛開局就踩到，背景還沒抓完，先抓等一下要上場的人
    el.innerHTML = a.k === 'wheel' ? rite('wheel', dial() + pilgrim(a.i, 'scare'), '閻羅王生死簿', '「' + x.q + '」', '<ul class="pt-fates">' + X.FATES.map(f => '<li><b>' + f.n + '</b>' + f.d + '</li>').join('') + '</ul>' + (mine ? button('do:spin', '停！', 'gold') : wait('喊停')))
      : a.k === 'pond' ? rite('pond', verse('pond') + pilgrim(a.i, 'vow'), mine ? '要跟誰綁在一起？' : '雙心池塘', '三回合內，賺到的對半分，賠掉的各出一半。一個住院或坐牢，另一個也跟著進去。', mine ? '<div class="pt-oath">' + X.foes(view, a.i).map(q => face(q.i, 'do:bind:' + q.i, X.mine(view, q.i).length + ' 棟')).join('') + '</div>' : wait('挑人'))
      : a.k === 'merit' ? rite('merit', verse('merit') + pilgrim(a.i, 'pray'), mine ? '要添香油錢嗎？' : '積陰德功德箱', '<b>' + (mine ? '你' : name(a.i)) + holy(view.players[a.i]) + '</b>。花 ' + X.GRACE + ' 點擋一次災，付不出過路費時也能花 ' + X.TITHE + ' 點打 1 折。', fund() + (mine ? '<div class="pt-offer">' + X.options(s).slice(1).map(id => +id.slice(5)).map(n => button('do:alms:' + n, money(n) + '<small>功德 +' + n / X.PIETY + '</small>', 'gold')).join('') + '</div>' + button('do:alms:0', a.left ? '不捐，再走 ' + a.left + ' 步' : '這次不捐', 'pt-pass-by') : wait('添香油錢')))
      : a.again ? rite('spring', bosses() + verse('spring') + pilgrim(a.i, 'pray'), mine ? '再賭一次？' : '獎金池 ' + money(view.pot), '獎金池現在有 ' + money(view.pot) + '。再擲一次，沒中就再投 ' + money(X.WISH) + '。只能加碼這一次。', mine ? button('do:wish', '再擲一次', 'gold') + button('do:enough', '不擲了', 'pt-pass-by') : wait('想要不要再擲'))
      : rite('spring', bosses() + verse('spring') + pilgrim(a.i, 'pray'), '獎金池 ' + money(view.pot), '四枚硬幣全是頭像，或全是名字，整池拿走。沒中投 ' + money(X.WISH) + ' 進池。', mine ? button('do:wish', '擲硬幣', 'gold') : wait('擲硬幣'));
    perform(el); return true;
  }
  function stage(k, art, title, text) {
    const el = $('.pt-cut'); say('');
    el.className = 'pt-cut on pt-oracle'; el.innerHTML = rite(k, art, title, text); perform(el);
    return Object.assign(el, { tell(title, text) { el.querySelector('h2').innerHTML = title; el.querySelector('.pt-choices p').innerHTML = text; } });   // 名字進來前都跳脫過了
  }
  async function curtain(el, ms) { await wait(ms); el.classList.remove('on'); el.replaceChildren(); }
  async function stopWheel(e) {
    const el = stage('wheel', dial() + pilgrim(e.i, 'scare'), '閻羅王生死簿', '會停在哪裡？'), disc = el.querySelector('.pt-disc');
    disc.style.transform = 'rotate(' + (1080 - 120 * e.result) + 'deg)';
    if (!still() && !hurry) {
      disc.animate([{ transform: 'rotate(' + wheelAngle + 'deg)' }, { transform: disc.style.transform }], { duration: 2400, easing: 'cubic-bezier(.16,.72,.24,1)' });
      sfx('roll'); await wait(2440);
    }
    const f = X.FATES[e.result]; el.querySelectorAll('.pt-disc b')[e.result].classList.add('hit'); tend(el, 2); el.tell(f.n + '！', f.d); sfx('gavel');
    await curtain(el, 1600);
  }
  async function tossWish(e) {
    const el = stage('spring', bosses() + verse('spring') + pilgrim(e.i, 'toss'), '獎金池 ' + money(view.pot), '四枚同一面就整池拿走！'), me = el.querySelector('.pt-pilgrim');
    const flips = el.querySelectorAll('.pt-flips i'), last = flips.length - 1, close = e.faces.slice(0, last).every(f => f === e.faces[0]);   // close：前三枚都一樣，最後一枚轉久一點
    for (const [k, coin] of flips.entries()) {
      const slow = close && k === last, end = (slow ? 2160 : 1080) + (e.faces[k] ? 0 : 180), ms = slow ? 1920 : 720;
      if (slow) el.tell('三枚一樣了！', '就看最後一枚。');
      coin.style.transform = 'rotateX(' + end + 'deg)';
      if (!still() && !hurry) {
        coin.animate([{ transform: 'none' }, { transform: 'translateY(-' + (slow ? 64 : 40) + '%) rotateX(' + end / 2 + 'deg) scale(1.12)', easing: 'ease-in' }, { transform: coin.style.transform }], { duration: ms, easing: 'ease-out' });
        await wait(ms + 40);
      }
      sfx('coin');
    }
    const box = view.pot; set(e); direct(me, e.win ? 'win' : 'lose'); if (e.win) el.querySelector('.pt-flips').classList.add('hit');
    el.tell(e.win ? (e.faces[0] ? '四位老闆到齊！' : '四個名字到齊！') : close ? '就差一枚！' : '沒有同一面',
      e.win ? (e.amt ? name(e.i) + '抱走整池 ' + money(e.amt) + '！' : '可惜獎金池是空的，下次再來。') : e.amt ? name(e.i) + '投了 ' + money(e.amt) + '，獎金池累積 ' + money(box + e.amt) + '。' : name(e.i) + '身上沒錢，神明說先欠著。');
    sfx(e.win ? 'win' : 'fall'); await curtain(el, 2400);
  }
  // 魂魄對調：頭上的魂各自飄到對方身上，回過神來角色已經換了。SOUL 是「靈魂出竅」那格裡魂的輪廓（左上角起算的百分比），把魂從身體上剪下來用。換圖要重量
  const SOUL = {
    geng: [[50,9],[72,9],[72,36],[66,40],[66,48],[57.8,48.5],[57.5,46.5],[59.8,43],[58.3,37.5],[54,34],[54,30],[50,27]],
    niu: [[53.8,27.5],[53.8,17],[57,3],[72,2.5],[83,10],[83,28],[79,34],[74,44.5],[59.5,45],[58.3,43.6],[56.8,43],[56.8,40.2],[58.5,38],[59,34],[58,31],[58,28]],
    xin: [[55.8,28],[55.8,18],[59,7],[80,7],[83,24],[83,30],[78,37],[75,42],[71,48],[62,49.3],[60.8,48.6],[60.8,46.4],[62,44],[63.2,40],[62.5,37.8],[60,36.5],[59.5,32],[58.5,30.5]],
    xian: [[52,28],[52,12],[60,7.5],[78,7.5],[82,18],[80,30],[78,37],[74,40],[71,46],[64,49.5],[57,49],[54.5,48],[54.5,44.6],[59,43.6],[59.5,40],[59,36],[59,31],[56,30]],
    ami: [[53,21],[53,12],[58,5],[76,5],[77.5,28],[75,31],[68,36],[67.5,43],[62,46],[57.2,46],[56.8,44.5],[57,42.4],[59.8,41],[59.6,38],[58.3,34],[61,27.5],[56.5,26.5]],
    jing: [[52.5,24],[52.5,12],[58,6],[72,6],[75,17],[74.5,29.5],[69,32],[65,35.5],[66,41],[62,46],[58.8,47],[58.6,44.8],[60,42.5],[60,39],[57.9,36],[57.3,31],[55.8,28.5]],
    wen: [[48.8,24],[49.5,14],[56,7],[70,7],[76,15],[76,29],[78,33],[77,37.5],[72,40],[68,45],[60,50],[56.5,52.5],[55.2,52],[55.2,50],[56.5,46.5],[56.5,42],[55,40],[52.2,39.5],[51.5,34]],
    qi: [[56,39],[56,28],[57.5,14],[66,7.5],[76,9],[81.5,22],[81.5,37],[78,40],[76,46],[69,50],[65,54],[60.8,55.8],[60.2,54],[60.4,52.5],[60.8,49],[61.2,44],[60.5,41.5],[59,40.2]],
    kai: [[52,14],[54,8],[58,1.5],[71,1.5],[76,8],[77.5,16],[75,22],[76.5,29.5],[72.5,37.5],[66,43.4],[55.2,43.8],[55,40.3],[59.5,39],[61.2,36.5],[58.8,32],[56.8,28.5],[56.8,23],[55.5,20],[54,15]],
  };
  const outline = (c, hole) => { const pts = SOUL[c].map(([x, y]) => x + '% ' + y + '%'); return 'polygon(' + (hole ? 'evenodd,0 0,100% 0,100% 100%,0 100%,0 0,' : '') + [...pts, pts[0]].join() + ')'; };
  async function trade(e) {
    const was = [e.i, e.j].map(name), cash = [e.i, e.j].map(i => view.players[i].cash), el = stage('wheel', keeper('yama', 4, 'back') + pilgrim(e.i, 'soul') + pilgrim(e.j, 'soul'), '魂魄對調', was.join('和') + '的魂飄出來了…'), both = [...el.querySelectorAll('.pt-pilgrim')];
    sfx('gong'); await wait(1000);
    if (!still() && !hurry) {
      const [a, b] = both.map(m => m.getBoundingClientRect().left), way = b - a; sfx('shuffle');
      both.forEach((m, k) => {
        const p = view.players[m.dataset.i], man = m.firstElementChild, ghost = man.cloneNode(true), d = k ? -way : way;
        ghost.className = 'pt-ghost' + (rited(p) ? '' : ' pale'); if (rited(p)) { ghost.style.clipPath = outline(p.c); man.style.clipPath = outline(p.c, true); }
        m.append(ghost); ghost.animate([{ transform: 'none' }, { transform: 'translate(' + d / 2 + 'px,' + (k ? 16 : -24) + '%) scale(1.16)' }, { transform: 'translate(' + d + 'px,0)' }], { duration: 1600, easing: 'ease-in-out', fill: 'forwards' });
      });
      await wait(1640);
    }
    set(e); paint(); el.querySelectorAll('.pt-ghost').forEach(x => x.remove()); flash(); sfx('win');
    both.forEach(m => { m.querySelector('b').innerHTML = name(+m.dataset.i); });   // 電腦的名字跟著角色走
    both.forEach((m, k) => direct(m, view.players[m.dataset.i].cash >= cash[k] ? 'glad' : 'lose'));
    el.tell('換好了！', [e.i, e.j].map((i, k) => was[k] + '變成' + who(view.players[i].c) + '，現金 ' + money(view.players[i].cash)).join('。') + '。');
    await curtain(el, 3200);
  }
  function scatter(m, way, high = 0) {   // 一把錢從這個人身上飛出去
    for (let k = 0; k < 12; k++) { const c = document.createElement('span'); c.className = 'pt-alms'; c.innerHTML = ui('coin1'); m.append(c); c.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(' + way / 2 + 'px,-' + (high + 96 + k % 3 * 24) + 'px) rotate(360deg)', opacity: 1 }, { transform: 'translate(' + way + 'px,-' + high + 'px) rotate(720deg)', opacity: 0 }], { duration: 800, delay: k * 80, fill: 'both', easing: 'ease-in-out' }); }
    return wait(1720);
  }
  // 陰德結算：錢從首富飛到最窮的人手上
  async function karma(e) {
    const el = stage('wheel', keeper('yama', 4, 'back') + pilgrim(e.i, 'scare') + pilgrim(e.to, 'pray'), '陰德結算', '首富' + name(e.i) + '交出一半現金…'), [a, b] = [...el.querySelectorAll('.pt-pilgrim')], way = b.getBoundingClientRect().left - a.getBoundingClientRect().left;
    await wait(720); sfx('pay');
    if (!still() && !hurry) await scatter(a, way);
    set(e); hud(); direct(a, 'lose'); direct(b, 'glad'); el.tell('陰德結算', name(e.to) + '拿到 ' + money(e.amt) + '，' + name(e.i) + '剩 ' + money(view.players[e.i].cash) + '。');
    await curtain(el, 2400);
  }

  // 積陰德：平時添香油錢，頭上多一圈光
  async function donate(e) {
    preload(['room-grace', 'grace-mazu', 'fx-dud', 'fx-release', 'fx-cutbill']);   // 有功德就可能顯靈，先抓好，才不會背景慢一拍
    if (!e.amt) return tell(name(e.i) + '裝作沒看到功德箱', e.i);
    const el = stage('merit', verse('merit') + pilgrim(e.i, 'toss'), '添香油錢 ' + money(e.amt), '「媽祖保佑，平安順利…」'), me = el.querySelector('.pt-pilgrim');
    // 錢要飛進場景裡的功德箱：箱口在底圖的 28.5%、51.6%，底圖照 .pt-rite 的 0 60%/cover 鋪
    const W = el.offsetWidth, H = el.offsetHeight, z = Math.max(W / 1280, H / 714), dad = me.offsetParent;
    sfx('coin'); if (!still() && !hurry) await scatter(me, 365 * z - dad.offsetLeft - me.offsetLeft - me.offsetWidth / 2, dad.offsetTop + me.offsetTop + me.offsetHeight * .4 - 368 * z + .6 * (714 * z - H));
    set(e); paint(); sfx('temple'); direct(me, 'glad'); me.classList.add('lit'); el.tell('功德 ' + e.n + ' 點', '神明都記著，出事時會來擋。<br>全場香油錢 ' + money(view.alms) + '。');
    await curtain(el, 1600);
  }
  // 神明顯靈：壞事已經到眼前，媽祖下來擋掉。每種壞事各有自己的下場：[說明, 壞事的圖, 被擋掉以後的圖（沒有就是逃走）]
  const MIRACLE = {
    god: e => [X.GODS[e.g].n + '剛要上身，媽祖袖子一揮就飛走了。', idol({ k: e.g }, true)],
    poor: () => ['窮神看到神明在，轉頭就跑。', idol({ k: 'poor' }, true)],
    dog: () => ['野狗撲到一半，夾著尾巴跑了。', folkArt('dog', true)],
    blast: e => [(e.c === 'nuke' ? '核彈' : '飛彈') + '掉在面前，啞火了。', sprite('fx-missile'), sprite('fx-dud')],
    hospital: () => ['毫髮無傷，救護車白跑一趟。', sprite('fx-ambulance')],
    evil: () => ['壞人被神明瞪了一眼，手縮回去了。', chest(view.turn)],
    jail: () => ['牢門自己打開，獄卒裝作沒看到。', sprite('fx-cell'), sprite('fx-release')],
    toll: e => ['過路費 ' + money(e.full) + ' 打 1 折，只付 ' + money(e.amt) + '。', sprite('fx-bill'), sprite('fx-cutbill')],
  };
  async function miracle(e) {
    const [text, bad, good] = MIRACLE[e.why](e), cost = view.players[e.i].merit - e.n;
    const el = stage('grace', '<div class="pt-omen ' + e.why + '">' + bad + '</div>' + pilgrim(e.i, 'scare') + sprite('grace-mazu', 'pt-savior'), '這下慘了…', name(e.i) + '嚇到動不了。'), [omen, me] = el.querySelector('.pt-tableau').children;
    sfx('curse'); await wait(960);
    el.classList.add('saved'); sfx('temple'); if (good) omen.innerHTML = good; set(e); direct(me, 'pray'); me.classList.add('lit');
    el.tell('神明顯靈！', text + '<br>花掉 ' + cost + ' 點功德，剩 ' + e.n + ' 點。');
    await wait(960); direct(me, 'glad'); paint(); await curtain(el, 2000); el.classList.remove('saved');
  }

  const SHOW = {
    async join(e) {   // 有人中途加入、開了新角色
      const need = X.art([e.p.c]); await Promise.race([preload(need.first), wait(4000)]); preload(need.rest, true).then(() => SOUND.preload(clips([e.p.c])));
      set(e); paint(); lens(spotOf(e.i)); sfx('win');
      await cut({ art: chest(e.i, '', POSE.joy), title: name(e.i) + '中途加入！', text: '帶著 ' + money(e.p.cash) + ' 和兩張卡，' + (e.p.late ? '下一輪' : '這一輪') + '開始玩' + (e.p.team == null ? '' : '，加入' + TEAM[e.p.team]) });
    },
    wheel: e => stopWheel(e), wish: e => tossWish(e), souls: e => trade(e), merit: e => donate(e), grace: e => miracle(e),
    async hearts(e) { set(e); paint(); sfx('win'); await curtain(stage('pond', pilgrim(e.i, 'vow') + sprite('fx-knot', 'pt-knot') + pilgrim(e.j, 'vow'), '綁好了，甩不掉囉！', name(e.i) + '和' + name(e.j) + '綁在一起三回合：賺賠都對半，住院坐牢也一起。'), 3200); },
    async heartHit(e) { sfx('hit'); await curtain(stage('pond', pilgrim(e.i, 'hurt') + sprite('fx-knot', 'pt-knot') + pilgrim(e.j, 'hurt'), e.where === 'jail' ? '有難同當，一起坐牢！' : '一起掛急診！', name(e.i) + (e.where === 'jail' ? '被抓，紅線另一頭的' : '住院，紅線另一頭的') + name(e.j) + '也被拖下水。'), 2800); },
    async parade(e) {
      set(e); paint(); sfx('gong');
      await curtain(stage('wheel', '<div class="pt-parade">' + X.live(view).map(p => '<div>' + (p.god ? idol(p.god) : sprite('grace-mazu', 'pt-idol')) + pilgrim(p.i, p.god && X.god(p.god).bad ? 'scare' : 'glad') + '<strong>' + (p.god ? X.god(p.god).n : '功德擋下') + '</strong></div>').join('') + '</div>', '百鬼夜行', '一人一尊，神明上身！'), 4400);
    },
    async turn(e) {
      tame(); nabbed = null; mood = []; played = null; punk = null; sky(); if (tour) { tour = full = false; lens(spotOf(e.i)); }
      if (e.round !== view.round) await newRound(e.round);
      const worn = style(view.players[e.i]); set(e); paint(); look(spotOf(e.i)); sing();
      if (worn && !style(view.players[e.i])) puff(onMan(e.i));
      if (e.i === ME) { count = 0; sfx('shop'); speak('say-turn'); }
      say(e.i === ME ? '輪到你了' : '輪到' + name(e.i)); await wait(e.i === ME ? 640 : 480);
    },
    async dice(e) { played = null; set(e); paint(); await throwDice(e.d, e.ghost ? e.steps + ' 格以內' : e.filmed ? '包膜，走 ' + e.steps + ' 步' : e.assist ? e.d.reduce((a,b) => a+b, 0) + '＋1 步' : e.slow ? '走 1 步' : e.d.reduce((a, b) => a + b, 0), e.i); if (view.players[e.i].ride) sfx(ENGINE[view.players[e.i].ride]); },
    async step(e, more, next) {   // next：緊接著要走的下一格，沒有就是停在這格
      if (e.how === 'truck') {   // 窮神毀滅號載著人暴衝。圖是朝畫面左邊開的，往右就翻過來
        const [c, r] = M.at[spotOf(e.i)], [x, y] = M.at[e.t]; if (!rig) { cam.held = false; sfx('dozer'); }
        rig = { i: e.i, flip: x > c || y < r, hit: rig?.hit || [] }; if (e.wild) say('一棟都沒撞到，不肯停車！', e.i); set(e); tokens(); look(e.t); dust(M.at[e.t], true); return wait(240);
      }
      if (wild?.i === e.i) return gallop(e, more);
      left = { i: e.i, n: more }; await pace(e.i, e.t, next, () => set(e), .9 + more % 3 * .08);
      if (next != null) return;
      look(e.t); dust(M.at[e.t], true);
      jolt(e.i, [{ transform: 'none' }, { transform: 'scale(1.16,.8)' }, { transform: 'scale(.94,1.08)' }, { transform: 'none' }], hurry ? 1 : 240);
    },
    async slide(e) {
      left = null; say(name(e.i) + '一路滑到' + T[e.t].name + '！', e.i);
      await parade(e, e.path);
      set(e); paint(); look(e.t); tread(e.t, true);
    },
    async crowd(e) {
      say(name(e.i) + '被拉去' + T[e.venue].name + '開趴', e.i);
      for (const [n,t] of e.path.entries()) {
        if (hurry) break;
        view.players[e.i].pos = t; tokens(); pan(M.at[t]); tread(t, false);
        await wait(n ? 144 : 256);
      }
      set(e); tokens();
    },
    async fly(e) {
      if (e.how === 'wisp') {   // 嚇到倒退跑
        const ts = [e.from]; while (ts.at(-1) !== e.t && ts.length < 8) ts.push(M.prev(ts.at(-1)));
        const el = cast(star(e.i, 'hit'), 2, floor(e.from)), stop = loop(el, [2, 3], 120); man(e.i)?.classList.add('away'); sfx('gasp');
        await dash(el, ts, 280); stop(); el.remove(); set(e); tokens(); man(e.i)?.classList.remove('away'); look(e.t); return tell(name(e.i) + '嚇退 ' + (ts.length - 1) + ' 格', e.i);
      }
      const prop = { rocket: 'fx-rocket', thread: 'fx-thread', ufo: 'fx-alien', poor: X.idol({ k: 'poor', f: view.players[e.i].god?.f }) + '2', imp: 'god-imp2' }[e.how]; say(name(e.i) + (HOW[e.how] || '飛到') + T[e.t].name, e.i);
      const path = e.how === 'stage' && M.route(e.from, e.t);
      if (!path?.length) { await whisk(e, prop); return wait(600); }
      await gaze(e.from); stride(e.i, e.from, path[0]); jet = { i: e.i, ms: Math.max(80, Math.min(240, 4400 / path.length)), up: gait.cls.includes('back'), flip: gait.flip }; gait = null; mood[e.i] = POSE.joy;
      sfx('ufo'); puff(onMan(e.i)); tokens(); await wait(560);
      for (const [k, t] of path.entries()) { if (k % 5 === 0) sfx('whoosh'); await pace(e.i, t, path[k + 1], () => { view.players[e.i].pos = t; }); }
      await wait(400); jet = null; set(e); tokens(); sfx('poof'); puff(onMan(e.i)); await wait(600);
    },

    async lap(e) {   // 牛牛跑一整圈找人灌酒：一段一段跑，抓到人就停下來灌（那段看 pay 的 ram）
      mood[e.i] = POSE.mad; say(name(e.i) + '到處找人喝酒！', e.i); sprint = { i: e.i, ms: Math.max(72, Math.min(120, 2400 / e.path.length)) }; sfx('whoosh');
      for (const [k, t] of e.path.entries()) { if (hurry) break; if (k % 8 === 7) sfx('whoosh'); await pace(e.i, t, e.path[k + 1], () => { view.players[e.i].pos = t; }); }
      sprint = null; set(e); tokens(); look(e.t);
    },
    // ----- 錢 -----
    async gain(e) {
      set(e); mood[e.i] = POSE.joy; float(e.i, e.amt); coins(up(onMan(e.i), 160), onMan(e.i), Math.min(10, 2 + Math.floor(e.amt / 200))); hud(); sfx('coin');
      const text = { plow: '清障賺了 ', salary: '回公司領薪水 ', bet: '押中了，拿 ', fence: view.players[e.i].evil ? '把搶來的賣了 ' : '賣掉一張卡，拿 ', rain: '撿到紅包 ', fish: '收網，賣金魚賺 ', extra: '的搭檔多給 ', bounty: '抓對了，拿 ', fund: '從投資群組領出 ', scrap: '拿走拆下來的 ' }[e.why];
      if (['rain', 'salary', 'bet', 'bounty'].includes(e.why)) { say(name(e.i) + text + money(e.amt), e.i); await wait(e.i === ME ? 960 : 720); } else if (text) await tell(name(e.i) + text + money(e.amt), e.i); else await wait(700);
    },
    async pay(e) {
      if (played === 'treat' && e.why === 'toll') { played = null; await gaze(spotOf(view.turn)); const a = onMan(view.turn); sfx('whoosh'); await toss(sprite('fx-bill'), 144 * Z, [[a, .4], [arc(a, onMan(e.i)), 1.2, 180], [onMan(e.i), .8, 360]], 900); }
      if (played === 'gang' && ['crime', 'evil'].includes(e.why) || ['jest', 'sorry'].includes(e.why)) { set(e); mood[e.i] = POSE.cry; float(e.i, -e.amt); if (e.to != null) float(e.to, e.amt); hud(); sfx('pay'); return wait(200); }   // 合體技一次好多人掉錢，接連跳數字就好
      if (e.why === 'tax') { await gaze(spotOf(e.i)); const p = onMan(e.i); sfx('win'); await toss(sprite('fx-bill'), 176 * Z, [[up(p, 400), 2, -24, 0], [p, 1, 8], [p, 1.08, 8], [p, 1, 8]], 560, 'ease-in'); shake(); }
      if (e.why === 'alien' && played !== 'alien') {   // 倒吊起來抖一抖，錢從口袋掉滿地
        played = 'alien'; await gaze(spotOf(e.i)); const p = onMan(e.i), q = up(p, 88), h = up(p, 232), on = man(e.i); say(name(e.i) + '的口袋被外星人倒過來抖', e.i); on?.classList.add('away');
        const ship = add(sprite('fx-alien'), 176 * Z), it = add(body(e.i, '', POSE.cry), 104 * Z); sfx('ufo');
        await Promise.all([move(ship, [[up(h, 480)], [h]], 560, 'ease-out'), move(it, [[p], [p], [q, 1, 180]], 720)]);
        for (let k = 0; k < 3; k++) { coins(q, null, 6); sfx('coin'); await move(it, [180, 156, 204, 156, 204, 180].map(r => [q, 1, r]), 400); }
        await Promise.all([move(it, [[q, 1, 180], [p, 1, 360]], 360, 'ease-in'), move(ship, [[h], [up(h, 480)]], 480, 'ease-in')]); ship.remove(); it.remove(); on?.classList.remove('away'); shake(); sfx('hit');
      }
      if (e.why === 'photo') { const p = onMan(e.i), q = [p[0] + 72 * Z, p[1] - 48 * Z]; toss(sprite('fx-camera'), 96 * Z, [[q, .4], [q, 1.1], [q, 1], [q, 1, 0, 0]], 900); await wait(240); sfx('camera'); flash(); }
      if (e.why === 'karma') return karma(e);
      if (e.why === 'ram' || e.why === 'bump') await crash(e);
      if (e.why === 'shareRent' || e.why === 'shareToll') {   // 紅線每一筆錢都會跳，帶過就好，不要拖節奏
        set(e); float(e.i, -e.amt); float(e.to, e.amt); coins(onMan(e.i), onMan(e.to), 4); hud(); sfx('pay');
        say(e.why === 'shareRent' ? '紅線分一半給' + name(e.to) + '，' + money(e.amt) : name(e.i) + '被紅線拖累，幫出 ' + money(e.amt), e.i); return wait(640);
      }
      const before = X.rank(view).findIndex(r => r.i === ME);
      const big = e.why === 'toll' || e.why === 'lose', grand = big && (e.amt >= 800 || e.broke);   // 大筆的才有專屬表情，小錢用原本的
      set(e); mood[e.i] = grand ? POSE.broke : POSE.cry; if (e.to != null) mood[e.to] = grand && e.amt ? POSE.rich : POSE.joy; if (grand) tokens();
      float(e.i, -e.amt); if (e.to != null) float(e.to, e.amt); coins(onMan(e.i), e.to != null ? onMan(e.to) : null, Math.min(12, 3 + Math.floor(e.amt / 150))); hud();
      sfx(big && e.amt >= 1000 ? 'broke' : 'pay');
      if (e.deposit && e.why !== 'wish') { board(); return tell(name(e.i) + '的 ' + money(e.deposit) + ' 進獎金池，累積 ' + money(view.pot), e.i); }
      const text = { tax: () => name(e.i) + '被查稅，課走 ' + money(e.amt), purse: () => name(e.to) + '套走' + name(e.i) + '的錢包 ' + money(e.amt), incense: () => name(e.i) + '包紅包給' + name(e.to), water: () => name(e.i) + '繳水費 ' + money(e.amt) + ' 給' + name(e.to), tiger: () => '虎爺咬走' + name(e.i) + ' ' + money(e.amt) + '，叼給' + name(e.to), alms: () => '濟公從' + name(e.i) + '口袋摸走 ' + money(e.amt) + '，塞給' + name(e.to),
        crime: () => name(e.i) + (played === 'fake' ? '被假紅包騙走 ' : '被搶走 ') + money(e.amt),
        gate: () => name(e.i) + '繳普渡金 ' + money(e.amt) + (e.broke ? '，錢不夠' : ''),
        bump: () => name(e.i) + '被牛牛揍飛，賠' + name(e.to) + ' ' + money(e.amt), ram: () => name(e.i) + '被' + name(e.to) + '灌醉，付酒錢 ' + money(e.amt),
        justice: () => name(e.to) + '從' + name(e.i) + '身上搶回 ' + money(e.amt),
        alias: () => name(e.i) + '付 ' + money(e.amt) + ' 改名費', rob: () => '強盜搶走' + name(e.i) + ' ' + money(e.amt) + '，全給' + name(e.to),
        photo: () => name(e.to) + '拍到' + name(e.i) + '的' + X.LOOKS[s.players[e.i].c][view.players[e.i].dress?.k ?? 0][0] + '造型，收封口費 ' + money(e.amt) }[e.why];
      if (text) return tell(text(), e.i);
      if (e.why === 'evil') { say(name(e.to) + '搶走' + name(e.i) + ' ' + money(e.amt), e.i); return wait(e.i === ME || e.to === ME ? 960 : 640); }   // 合體技一次好幾個人繳錢，帶過就好
      if (!big) return wait(700);
      const words = name(e.i) + (e.why === 'lose' ? '輸了，付' : '付') + name(e.to) + ' ' + money(e.amt) + (e.why === 'lose' ? '（雙倍）' : ' 過路費') + (e.broke ? '，錢全部付光了' : '');
      const after = X.rank(view).findIndex(r => r.i === ME);
      const shift = before === after ? '' : ' ・ 你從第 ' + (before + 1) + ' 名變第 ' + (after + 1) + ' 名';
      react(e.i, false); react(e.to, true);
      if (e.i !== ME && e.to !== ME) return tell(words + shift, e.i);
      const won = e.to === ME, label = won ? '收進 +' : '付出 −';
      say(''); return cut({ art: body(ME, 'pt-face', mood[ME]), title: e.amt ? label + money(e.amt) : '沒有現金可付', text: words + shift, ...line(s.players[ME].c, won), tone: won ? 'good' : 'bad' });
    },
    async sell(e) { const text = name(e.i) + '賣掉' + lot(e.t) + '抵債'; set(e); paint(); look(e.t); await tell(text, e.i); },
    async share(e) { const { at: c } = front(); e.who.forEach(i => coins(onMan(i), c, 5)); sfx('coin'); await wait(900); e.who.forEach(i => coins(c, onMan(i), 5)); set(e); e.diff.forEach((d, i) => float(i, d)); hud(); sfx('shuffle'); await tell((e.who.length < view.players.length ? e.who.map(name).join('和') + '的現金平分，' : '') + '每人剩 ' + money(e.each), null); },
    async rage(e) { set(e); hud(); if (e.n === X.RAGE) { mood[e.i] = POSE.mad; tokens(); react(e.i, true); await tell(name(e.i) + '怒氣滿了，大招就緒！', e.i); } },
    async calm(e) { set(e); hud(); await wait(200); },
    async coupon(e) { set(e); sfx('up'); await tell(name(e.i) + '用掉免付券', e.i); },
    async ticket(e) { set(e); sfx('up'); await wait(300); },

    // ----- 神明 -----
    async god(e) {
      const who1 = { k: e.g, big: e.big, f: e.f }, g = X.god(who1), p = view.players[e.i], poor = e.g === 'poor';
      await gaze(e.t ?? spotOf(e.from ?? e.i));
      const from = e.t != null ? onTile(e.t) : e.from != null ? onMan(e.from) : [front().W / 2, -120];
      view.gods = view.gods.filter(x => x.k !== e.g); view.players.forEach(q => { if (q.god?.k === e.g) q.god = null; }); const bait = poor && view.hunt?.why === 'bait' && view.hunt.to === e.i; if (poor) view.hunt = null; tokens();
      look(p.pos); mood[e.i] = g.bad ? POSE.cry : POSE.joy;
      if (poor && e.from != null) {   // 同一格換人、被推過來：笑著跳到下一個人身上
        const to = onMan(e.i), mid = arc(from, to, 160); sfx('curse'); say('');
        await toss(idol(who1, true), 160 * Z, [[from, .6], [mid, 1.4, -8], [mid, 1.4, 8], [to, .6]], 1000); shake(); mood[e.from] = POSE.joy;
        set(e); paint(); return tell(name(e.from) + '把' + g.n + '甩給' + name(e.i) + '了！', e.i);
      }
      await visit({ a: idol(who1), b: poor && !e.f ? pic6('walk', bait ? 5 : 4) : idol(who1, true), from, to: onMan(e.i), spin: g.bad ? 2 : 1, size: e.big || poor ? 1.24 : 1, grand: e.big || poor, title: rankTag(who1) + (poor ? g.n + (bait ? '吃了便當，跟上' : '抓到') + name(e.i) + '了' : e.from == null ? g.n + (g.bad ? '纏上' : '跟著') + name(e.i) : g.bad ? name(e.from) + '把' + g.n + '丟給' + name(e.i) : name(e.i) + '搶走' + name(e.from) + '的' + g.n), text: poor ? '每回合結束就搞一次破壞，再鬧 ' + e.left + ' 次才肯走' : g.d, quote: g.q, tone: g.bad ? 'bad' : 'good', sound: { death: 'gong', imp: 'ghost', tiger: 'tiger', jinx: 'curse', poor: 'curse' }[e.g] || (g.bad ? 'evil' : 'bless'), clip: icon(who1),
        hit: e.big ? at => { flash(); shake(); if (e.g === 'wealth') coins(at, null, 20); } : g.bad ? shake : undefined });
      set(e); paint(); puff(onMan(e.i)); await wait(400);
    },
    // 窮神：每回合結束搞一次破壞，鬧完就變身。這裡只演他動手的那一下，扣錢、拆房子是後面的事件
    async woe(e) {
      const g = { k: 'poor', f: e.f }, me = name(e.i), it = X.god(g).n, [title, text, sound, more = '', side = ''] = {
        spree: () => [it + '拿' + me + '的錢亂買', '買了' + X.JUNK[e.x] + '，花掉 ' + money(e.amt), 'cash', sprite('fx-junk'), 'left'], dump: () => [it + '賤賣' + me + '的房子', T[e.t].name + '只賣三折', 'gavel'], toss: () => [it + '亂丟' + me + '的卡片', '', 'shuffle'], back: () => [it + '拖著' + me + '倒退', '倒退 3 格', 'whoosh'],
        baby: () => [it + '跟' + me + '討零用錢', '拿走 ' + money(e.amt), 'laugh'], loan: () => [it + '來討債了', '擲出幾點，就還幾個 $300', 'evil'], court: () => [me + '的' + T[e.t].name + '被法拍', '整棟沒收，一毛錢都拿不到', 'gavel'], tow: () => [it + '拖走' + me + '的車', '', 'gavel'], fine: () => [it + '開' + me + '罰單', '罰 ' + money(e.amt), 'stamp'],
        dice: () => [it + '要灑錢了', '十顆骰子，一點 $50', 'gong'], wipe: () => [me + '的卡片全變成炸彈', '3 回合後爆炸', 'fuse'], truck: () => [it + '發動了', '專挑房子多的路，沒撞到不停車', 'dozer'] }[e.w]();
      await gaze(spotOf(e.i)); const p = onMan(e.i); mood[e.i] = POSE.cry;
      await visit({ a: idol(g), b: idol(g, true) + (more && '<span class="pt-prey ' + side + '">' + more + '</span>'), from: p, to: p, spin: 0, size: 1.12, grand: ['king', 'truck'].includes(e.f), title, text, tone: 'bad', sound, hit: shake });
      set(e); if (e.w === 'dice') await hail(e.d, '−' + money(e.amt)); else if (e.d) await throwDice(e.d, e.w === 'loan' ? '−' + money(e.amt) : e.d.reduce((a, b) => a + b) + ' 格', e.i);
    },
    // 變身：一趟只有一次，魔法少女那一整套；變回來就噗一聲。舉起破碗喊口號，全身發光踮腳轉圈，緞帶一圈一圈纏上來，抱住自己再張開，最後在月亮前面擺姿勢
    async morph(e) {
      const now = { k: 'poor', f: e.f }, g = X.god(now), box = $('.pt-fx'); await gaze(spotOf(e.i));
      if (!e.f || !box) { set(e); paint(); sfx('poof'); puff(onMan(e.i)); return tell('窮神變回原本的樣子，再鬧 ' + view.players[e.i].god.left + ' 次才走', e.i); }
      const c = front(), p = onMan(e.i), S = c.S * 1.08, mini = 72 * Z / S;
      const el = add(MOON + twirler() + pic6('pose', Object.keys(X.POOR).indexOf(e.f), 'mg-pose') + TWINKLE, S, 'magic');
      const words = document.createElement('div'), write = o => { words.remove(); words.innerHTML = caption(o); box.append(words); }; words.className = 'pt-line';
      for (const [k, v] of [['--x', c.at[0]], ['--y', c.at[1]], ['--s', c.S]]) box.style.setProperty(k, v + 'px');
      say(''); box.classList.add('on', 'bad', 'grand', 'magic'); mood[e.i] = POSE.cry;
      if (!still()) await twirl(el, [p, mini], [c.at, 1], () => write({ title: SPELL }), () => words.remove()); else move(el, [[c.at]], 0);
      el.dataset.step = 5; flash(); shake(); speak(icon(now));
      write({ title: g.n + '，參上！', text: g.d, quote: g.q });
      await wait(read(g.n + g.d + g.q, 2000)); await heard();
      words.remove(); el.remove(); box.classList.remove('on', 'bad', 'grand', 'magic');
      set(e); await toss(idol(now, true), S, [[c.at, 1], [arc(c.at, p, 0), .56], [p, mini]], 440, 'ease-in'); paint(); puff(onMan(e.i)); await wait(200);
    },
    // 窮神自己在地圖上走。頭上隨時掛著他在追誰、還差幾步（看 tokens）
    async hunt(e) {
      const h = e.at, it = X.god({ k: 'poor', f: (view.hunt || h).f }).n, prey = h?.to != null ? name(h.to) : '';
      if (h?.to != null && ['in', 'lock'].includes(e.how)) react(h.to, false);
      if (e.how === 'in') return debut(e);
      if (e.how === 'gone') { await gaze(view.hunt.t); const p = onTile(view.hunt.t); set(e); tokens(); puff(p); sfx('poof'); return tell(it + '被收走了，' + X.REST + ' 輪之後才會再來', null); }
      if (e.how === 'lock') {   // 換人追：首富換人只講一聲，貪心鬼和便當他會停下來大叫
        if (!prey || h.why === 'rich') { set(e); tokens(); if (prey) { say(it + '改追' + prey + '，' + WHY.rich, h.to); await wait(900); } return; }
        await gaze(h.t); set(e); tokens(); const el = man('h'); el?.classList.add('roar'); sfx('curse'); speak('god-poor-lock'); shake();
        await tell(it + '盯上' + prey + '：' + WHY[h.why], h.to); await heard(); return el?.classList.remove('roar');
      }
      if (e.how === 'hop') {   // 被趕走：從身上跳下來，改找別人
        await gaze(spotOf(e.i)); const a = onMan(e.i), b = [a[0] - 64 * Z, a[1]]; mood[e.i] = POSE.joy; set(e); paint(); look(h.t); man('h')?.classList.add('away'); sfx('whoosh');
        await toss(idol({ k: 'poor', f: h.f }, true), 128 * Z, [[a, .5], [up(a, 160), 1.2, 180], [b, 1, 360]], 640); man('h')?.classList.remove('away'); puff(b);
        return tell(it + '被' + name(e.i) + '趕下來了' + (prey ? '，改追' + prey : ''), e.i);
      }
      await gaze(view.hunt.t); if (!e.path.length) return set(e);   // 要追的人就在同一格，直接撲上去
      say(it + '出來找' + prey + '了', h.to); await wait(700); await throwDice(e.d, e.d[0], null);
      const trap = view.drops[e.block];
      for (const [k, t] of e.path.entries()) await pace('h', t, e.path[k + 1], () => { view.hunt.t = t; }, .64);
      set(e); board(); tokens(); look(h.t);
      if (trap) {
        const p = onTile(e.block), [verb, what, art] = { cone: ['撞上', '的路障', 'fx-cone'], pit: ['掉進', '挖的坑', 'pit'], mine: ['踩到', '埋的地雷', 'fx-mine'] }[trap.k]; mood[trap.by] = POSE.joy;
        if (trap.k === 'mine') boom(p, 1.2); else { sfx(trap.k === 'pit' ? 'fall' : 'hit'); shake(); toss(sprite(art), 88 * Z, [[p, 1], [[p[0] + 200 * Z, p[1] - 200 * Z], 1.4, 720, 0]], 700); }
        return tell(it + verb + name(trap.by) + what + '，停下來了', trap.by);
      }
      const n = M.far(h.t, spotOf(h.to)); if (n) await tell(it + '離' + prey + '還有 ' + n + ' 步', h.to);
    },
    async dump(e) { await gaze(e.t); sfx('cash'); set(e); board(); pop(e.t); float(e.i, e.amt); hud(); await tell(T[e.t].name + '三折賣掉，' + name(e.i) + '只拿回 ' + money(e.amt), e.i); },
    async bye(e) { const mate = view.players[e.i].god, g = X.god(mate), p = onMan(e.i); set(e); paint(); toss(idol(mate), 72 * Z, [[up(p, 32), 1], [up(p, 240), .8, 0, 0]], 900); say(g.n + (mate.k === 'poor' && !mate.left ? '鬧夠了，' : '') + '離開' + name(e.i) + '了', e.i); await wait(900); },
    async gods(e) {
      const gone = e.at.length ? [] : view.gods; set(e); tokens(); if (!gone.length) return wait(200);
      sfx('bless'); await Promise.all(gone.map(g => { const p = onTile(g.t); return toss(idol(g, true), 104 * Z, [[p], [up(p, 48), 1.1, -8], [up(p, 800), .6, 8, 0]], 1200, 'ease-in'); }));
    },
    // ----- 群魔亂舞：壞人的一舉一動 -----
    async skin(e) {
      await gaze(spotOf(e.i)); const p = onMan(e.i), a = body(e.i), f = X.EVILS[e.id]; set(e);
      await visit({ a, b: body(e.i, '', POSE.joy), keep: true, from: p, to: p, title: name(e.i) + '變成' + f.n + '！', text: f.d, tone: 'bad', sound: e.id === 'dog' ? 'dog' : 'evil', clip: CURSE[e.id] }); paint(); puff(onMan(e.i));
    },
    // ----- 群魔亂舞。秘密只讓本人看到，別人的畫面不能有任何動靜 -----
    wolf(e) { set(e); },   // 秘密有變動，畫面上什麼都不演
    async roles(e) {
      set(e); if (modal.open) modal.close(); paint(); await Promise.all([gags(view.players.flatMap(p => ['role-' + p.c, 'wolf-' + p.c])), Promise.race([preload(['id-back']), wait(4000)])]); sfx('door');
      await cut({ art: hiding(ME) ? holdcard() : '<span class="pt-hold"><span class="pt-id back"></span></span>', title: e.again ? '壞人抓光了，重新發牌！' : '身分發好了', text: hiding(ME) ? '按住牌看自己是誰，放開就蓋回去' : '又有新的壞人混進來了', tone: 'ult' }, 7000);
    },
    async night() { if (modal.open) modal.close(); say(''); sky('night'); sfx('ghost'); await cut({ art: sprite('fx-night', 'pt-face'), title: '天黑了', clip: 'say-dark', tone: 'ult' }, 1700); },
    async dawn(e) { const x = e.at[ME]; set(e); sky(); paint(); sfx('rooster'); await cut({ art: sprite('fx-dawn', 'pt-face'), title: '天亮了', text: x ? found(x) : '昨晚沒有新消息', clip: 'say-dawn', tone: 'good' }, 2400); },
    async gang(e) { await showdown(e.a, e.b, e.n, '兩個一起來，全場遭殃：' + X.EVILS[e.a].act + '，加' + X.EVILS[e.b].act); set(e); },
    async sue(e) {
      if (modal.open) modal.close(); set(e); say(''); await gags(['wolf-' + view.players[e.i].c, 'wolf-' + view.players[e.j].c]); sfx('gavel');
      await cut({ look: 'court', art: '<span class="pt-duo">' + wolfish(e.i, 5) + wolfish(e.j, 4) + '</span>', title: name(e.i) + '告' + name(e.j) + '！', quote: SUE[e.line], clip: 'say-sue', tone: 'ult' }, 3200);
    },
    async plea(e) { set(e); sfx('gasp'); await cut({ look: 'court', art: wolfish(e.i, 4), title: name(e.i), ...(e.line == null ? { text: '一句話都不說' } : { quote: PLEA[e.line] }), clip: 'say-vote', tone: 'ult' }, 2200); },
    async poll(e) {
      set(e); const all = e.yes.length + e.no.length, side = (list, cls, n, x) => '<section class="' + cls + '"><b>' + n + '</b><div>' + (list.map((i, k) => ballotOf(i, k)).join('') || '<small>沒有人</small>') + '</div>' + tallyOf(x, all) + '</section>';
      await count2('<h2>' + name(e.j) + '有罪嗎？</h2>' + side(e.yes, 'yes', '有罪', e.n[0]) + side(e.no, 'no', '放過', e.n[1]), e.guilty ? '有罪！' : '放過', all, e.guilty);
    },
    async assize() { if (modal.open) modal.close(); say(''); sfx('gavel'); await cut({ look: 'court', art: img('rich/court.webp', 'pt-face'), title: '最後公審', text: '每人投一個，票最多而且至少兩個人投他，就當場定罪', clip: 'say-final', tone: 'ult' }, 3000); },
    async ballot(e) {
      set(e); await count2('<h2>最後公審</h2>' + (e.box.map(o => '<section class="' + (o.j === e.j ? 'yes' : 'no') + '">' + ballotOf(o.j, 0) + '<div>' + o.yes.map((i, k) => ballotOf(i, k + 1)).join('') + '</div>' + tallyOf(o.n, o.yes.length + 1) + '</section>').join('') || '<p>沒有人投票</p>'), e.j == null ? '沒有人定罪' : name(e.j) + '有罪！', e.box.length + 2, e.j != null);
    },
    async expose(e) {
      const f = X.EVILS[e.id], it = e.i === ME ? '你' : name(e.i), won = e.how === 'self'; sky(); await gags(['role-' + view.players[e.i].c]); await gaze(spotOf(e.i));
      await scene(e.i, spotOf(e.i), async ts => {
        const a = floor(ts[0]), el = cast(rolish(e.i), 3, a); man(e.i)?.classList.add('away'); sfx('evil'); await shiver(el, a, 720);
        pose(el, won ? 5 : 4); flash(); shake(); sfx(won ? 'laugh' : 'gasp'); await move(el, [[a], [up1(a, 56), 1.24], [a, 1.12]], 400); await wait(720); el.remove(); man(e.i)?.classList.remove('away');
      });
      const p = onMan(e.i), was = mask(e.i, won ? 5 : 4); set(e); hud();
      await cut({ art: '<span class="pt-duo">' + was + '<span class="pt-mask">' + sprite(f.art) + '</span></span>', title: it + '是壞人！', text: (e.how === 'quit' ? '人跑了，身分曝光。' : won ? '不裝了，自己現身。' : '') + '房子、現金、卡片全部充公，變成' + f.n + '，從 ' + money(X.PAYS.restart) + ' 重新開始', clip: e.how === 'caught' ? 'say-caught' : CURSE[e.id], tone: 'bad' }, 3600); paint(); puff(p);
    },
    async jester(e) { set(e); mood[e.i] = POSE.joy; sfx('laugh'); await cut({ look: 'court', art: wolfish(e.i, 0), title: name(e.i) + '是碰瓷仔！', text: '就等你們判他有罪。' + e.yes.map(name).join('、') + '各賠他 ' + money(X.PAYS.fine), clip: 'say-jester', tone: 'bad' }, 3200); },
    async wronged(e) { set(e); mood[e.i] = POSE.cry; sfx('lose'); await cut({ look: 'court', art: wolfish(e.i, 4), title: '抓錯了，' + name(e.i) + '是好人！', text: e.yes.map(name).join('、') + '各罰 ' + money(X.PAYS.fine) + '，' + name(e.i) + '也要付 ' + money(X.PAYS.fine) + ' 律師費', clip: 'say-fair', tone: 'bad' }, 3200); },
    async reckon(e) {   // 翻牌：一個一個掀，黑錢、押對、擋下的獎金這時候才加
      const sum = view.players.map(p => X.total(view, p.i)), rows = [...e.at].sort((a, b) => sum[a.i] - sum[b.i]), part = (n, t) => n ? '<span>' + t + ' ' + money(n) + '</span>' : ''; say(''); sfx('gong'); speak('say-truth');
      const done = cut({ look: 'votes', art: '<div class="pt-votes flip"><h2>翻牌</h2>' + rows.map((x, k) => '<p style="--k:' + k + ';--player:' + colors[x.i] + '">' + chest(x.i) + '<b>' + nick(x.i) + seal(view, x.i) + '</b><small>' + (part(x.black, '黑錢') + part(x.bets, '押對') + part(x.saves, '擋下') || '沒有獎金') + '</small><strong>' + money(sum[x.i] + x.add) + '</strong></p>').join('') + '</div>' }, 1000 + rows.length * 800 + 2400);
      await wait(1000); for (const x of rows) { sfx(x.add ? 'coin' : 'card'); await wait(800); }
      await done; set(e); hud();
    },
    // 假紅包：看起來跟真的一樣，走過去才知道
    async fake(e) {
      await gags(['scam']); set(e); pop(e.t); played = 'fake'; mood[e.i] = POSE.joy; tokens();
      await scene(e.i, e.t, async ts => {
        const a = floor(ts[0]), b = mix(a, floor(ts[1]), .64), el = cast(k => reel('scam', k), 4, b, 200); sfx('poof'); say('假紅包！詐騙集團首腦跳出來，騙走' + name(e.i) + '的錢', e.i); speak(CURSE.scam);
        await move(el, [[b, .2], [up1(b, 48), 1.16], [b, 1]], 400, 'ease-out'); mood[e.i] = POSE.cry; tokens(); sfx('laugh'); await shiverMan(e.i); await wait(560);
        pose(el, 5); await move(el, [[b], [mix(a, floor(ts[2]), .9)], [mix(a, floor(ts[3]), .9), .9, 0, 0]], 800, 'ease-in'); el.remove();
      });
    },
    // 投資群組：n 是帳面多少，0 是被捲走，null 是領出來
    async fund(e) {
      const old = view.players[e.i].fund?.n; set(e); hud(); if (e.n == null) return;
      if (!e.age && e.n) { sfx('up'); return tell(name(e.i) + '加入投資群組，放了 ' + money(e.n), e.i); }
      await gaze(spotOf(e.i));
      if (e.n) { sfx('up'); mood[e.i] = POSE.joy; tokens(); say(name(e.i) + '的投資漲到 ' + money(e.n) + '，隨時能領', e.i); return cheer(e.i, '<span class="pt-mask">' + reel('scam', 1) + '</span>', money(e.n), 1500); }
      mood[e.i] = POSE.cry; sfx('fall'); await cut({ art: '<span class="pt-mask">' + reel('scam', 5) + '</span>', title: '群組解散了！', text: name(e.i) + '的 ' + money(old || 0) + ' 被捲走', clip: 'npc-scam-run', tone: 'bad' }, 2400); paint();
    },
    async maul(e) {
      mood[e.j] = e.safe ? POSE.stand : POSE.cry; mood[e.i] = POSE.joy;
      say(name(e.i) + VERB[e.id] + name(e.j) + (e.n > 1 ? '，威力 ×' + e.n + '！' : ''), e.j); if (e.id === 'dog') sfx('dog'); else speak(CURSE[e.id]);
      man(e.i)?.classList.add('away'); await strike(e, spotOf(e.j)); man(e.i)?.classList.remove('away');
      if (!e.safe && e.gang.length) { const q = onMan(e.j); say('小弟也來補一下！', e.j); await Promise.all(e.gang.map(async (g, k) => { await wait(k * 160); sfx('hit'); await toss(minion(g), 88 * Z, [[[q[0] + (k % 2 ? -240 : 240) * Z, q[1] - 40 * Z], 1, 0, 0], [up(q, 72), 1.1, k % 2 ? 24 : -24], [q, 1], [[q[0] + (k % 2 ? -120 : 120) * Z, q[1]], .9, 0, 0]], 640); })); }
      set(e); paint();
    },
    async gangup(e) {
      await showdown(e.a, e.b, e.n, name(e.i) + '和' + name(e.j) + '湊在一起：' + X.EVILS[e.a].act + '，加' + X.EVILS[e.b].act); set(e);
    },
    async enlist(e) {
      const g = e.god ? 'god-' + e.god : e.folk, p = onTile(e.t); await gaze(e.t); set(e); tokens(); sfx('up'); mood[e.i] = POSE.joy;
      toss(minion(g), 104 * Z, [[p, .8], [up(p, 96), 1.2, 8], [onMan(e.i), .4]], 720); await tell(name(e.i) + '收了' + minionName(g) + '當小弟，下次整人多搶 ' + money(X.HEAD), e.i); paint();
    },
    async nab(e) {
      say('警察攔下' + name(e.i) + '，搶來的錢沒收一部分', e.i); speak('npc-cop'); const tok = man('fcop'); tok?.classList.add('away');
      await scene(e.i, e.t, async ts => { const foe = cast(k => reel('cop', k), 0, floor(e.t)); await FOES.ticket(e, ts, foe); foe.remove(); }); tok?.classList.remove('away');
    },
    async scold(e) { const p = onTile(e.t), g = { k: 'mazu' }; mood[e.i] = POSE.cry; await visit({ a: idol(g), b: idol(g, true), from: p, to: p, title: '敢惹媽祖！', text: name(e.i) + '被教訓一頓，吐出三成現金', tone: 'good', sound: 'temple', clip: 'god-mazu' }); },
    async fist(e) {
      say(''); const n = X.god(e.god).n; await firstThrow({ a: e.i, b: 'g', saint: e.god, x: e.x });
      arena({ a: e.i, b: 'g', saint: e.god, x: e.x, y: e.y, win: e.win == null ? null : e.win ? e.i : 'g', title: e.win == null ? '平手，再擲一次' : e.win ? '綁走' + n + '！' : '被' + n + '教訓！', text: e.win == null ? '' : e.win ? '下一招威力 ×2' : '吐出三成現金' });
      if (e.win != null) sfx(e.win ? 'evil' : 'bless'); await wait(2200); set(e); paint();
    },
    async justice(e) {
      await gaze(spotOf(e.i)); mood[e.i] = POSE.mad; mood[e.j] = POSE.stand; tokens(); say(name(e.i) + '逮到' + name(e.j) + '了！', e.i); react(e.i, true); sfx('hit'); shake();
      boom(onMan(e.j), .8); await jolt(e.j, [0, -20, 20, -16, 16, 0].map(r => ({ transform: 'rotate(' + r + 'deg)' })), 720); mood[e.i] = POSE.joy;
    },
    async slam(e) {
      sfx('evil'); await cut({ art: body(e.i, 'pt-face', POSE.joy), title: X.EVILS[e.id].slam + '！', text: name(e.i) + '直接找上' + name(e.j) + '，威力加倍', clip: CURSE[e.id], tone: 'ult' }, 2600);
      await whisk(e); set(e); paint(); boom(onMan(e.i), 1.2); sfx('wreck'); await wait(400);
    },
    async smash(e) { mood[e.i] = POSE.joy; set(e); say(name(e.i) + '來砸' + name(view.lots[e.t].owner) + '的店' + (e.n > 1 ? '，一次拆 ' + e.n + ' 層！' : ''), e.i); sfx('evil'); await gaze(e.t); await wait(560); },
    async tape(e) {
      await gaze(e.t); const q = up(seat(M.plot[e.t]), 40); say(name(e.i) + '在' + name(e.j) + '的' + T[e.t].name + '貼封條', e.i); sfx('whoosh');
      await toss(sprite('fx-tape'), 176 * Z, [[onMan(e.i), .4], [up(q, 72), 1.4, -24], [q, 1, 0]], 480, 'ease-in'); sfx('stamp'); shake(); mood[e.i] = POSE.joy; mood[e.j] = POSE.cry; set(e); paint(); pop(e.t);
      await tell('過路費漲到 ' + money(X.rent(view, e.t)) + '，全歸' + name(e.i) + '，直到' + name(e.j) + '自己回來撕', e.i);
    },
    async tear(e) {
      await gaze(e.t); const q = up(seat(M.plot[e.t]), 40); set(e); paint(); sfx('scissors'); toss(sprite('fx-tape'), 160 * Z, [[q, 1], [up(q, 96), 1.1, 40], [[q[0] + 240 * Z, q[1] + 80 * Z], .8, 160, 0]], 720); pop(e.t);
      await tell(name(e.i) + '把封條撕了，過路費恢復正常', e.i);
    },
    async idle(e) { await tell(name(e.i) + '撲了個空', e.i); },

    async perk(e) {
      say('');
      if (e.c === 'niu') return;   // 接下來就演她揮拳，看 crash
      if (e.c === 'wen') {   // 雯雯從背後推一把，人往前踉蹌
        await gaze(spotOf(e.i)); const p = onMan(e.i), el = add(doll('wen', '', POSE.joy) + '<b>' + e.n + '</b>', 104 * Z, 'cheer'), x = n => [p[0] - n * Z, p[1]]; sfx('whoosh');
        await move(el, [[x(240)], [x(120)], [x(136), 1, -16], [x(64), 1.08, 20]], 480); sfx('hit'); move(el, [[x(64), 1.08, 20], [x(88)], [up(x(88), 32)], [x(88), 1, 0, 0]], 640).then(() => el.remove());
        return jolt(e.i, [[0, 0], [64, 32], [40, -16], [16, 8], [0, 0]].map(([m, r]) => ({ transform: 'translateX(' + m + 'px) rotate(' + r + 'deg)' })), 560);
      }
      sfx({ xin: 'shield', jing: 'stamp', kai: 'crackers', geng: 'card', qi: 'laugh' }[e.c] || 'up');
      if (e.r) { jolt(e.i, [0, -72, 0, -24, 0].map(y => ({ transform: 'translateY(' + y + 'px)' })), 800); return cheer(e.i, '', e.n); }   // 騎著的時候是人和坐騎一起跳
      await cheer(e.i, e.g ? idol(view.players[e.i].god || { k: e.g }, true) : hatch(e.c), e.g ? e.n : who(e.c) + '：' + e.n);
    },
    async bad(e) {   // 虎姑婆咬不到搭檔也咬不到卡片，就咬人
      mood[e.i] = POSE.cry; hud(); await gaze(spotOf(e.i));
say('虎姑婆咬了' + name(e.i) + '一口', e.i); speak('god-aunt');
      await scene(e.i, spotOf(e.i), async ts => {
        const a = floor(ts[0]), b = floor(ts[1]), aunt = cast(idol({ k: e.g }), 0, a, 152), el = cast(star(e.i, 'hit'), 2, a), over = up1(a, 72); turnTo(el, a, b); man(e.i)?.classList.add('away'); sfx('ghost');
        await move(aunt, [[mix(a, b, -1.4), 1, 0, 0], [up1(mix(a, b, -.6), 160), 1, -24], [over, 1.1, 16]], 520, 'ease-in'); aunt.innerHTML = idol({ k: e.g }, true); sfx('hit'); shake();
        await Promise.all([shiver(el, a, 1000), move(aunt, [0, 1, 0, 1, 0, 1, 0].map(k => [up1(over, k * 24), 1.1, k ? -12 : 20]), 1000)]); move(aunt, [[over, 1.1, 20], [mix(a, b, -1.4), .9, -16, 0]], 480, 'ease-in').then(() => aunt.remove());
        const stop = loop(el, [4, 5], 100); await dash(el, [ts[0], ts[1]], 360); await dash(el, [ts[1], ts[0]], 360); stop(); el.remove(); man(e.i)?.classList.remove('away');
      });
    },
    async snatch(e) {
      await gaze(spotOf(e.i)); const p = onMan(e.i); mood[e.i] = POSE.cry; set(e); paint();
      await visit({ a: idol({ k: 'aunt' }, true) + '<span class="pt-prey">' + pod(e.c) + '</span>', from: p, to: p, title: '虎姑婆來了', text: '叼走' + who(e.c) + '，丟回路上', tone: 'bad', sound: 'ghost', clip: 'god-aunt' });
    },

    // ----- 路人、惡人、醫院、二林監獄 -----
    async folk(e) { set(e); tokens(); await wait(200); },
    async badge(e) {
      const { i, how, place } = e, p = view.players[i], me = name(i);
      set(e);
      if (how === 'release') { mood[i] = POSE.stand; paint(); puff(onMan(i)); return; }
      paint();
      if (how === 'visit' || how === 'style') {
        const title = X.honor(p, place);
        if (!title || how === 'visit' && !e.up) return;
        sfx('up');
        return cut({ art: figure({ ...p, dress: null, hair: null }, 'pt-face'), title: title.n,
          text: how === 'visit' ? title.d : me + (place === 'jail' ? '的新花臂' : '的新護具'), tone: 'good pt-unlock' }, how === 'style' ? 1600 : i === ME ? 3000 : 1760);
      }
      const words = { dog: '一吠就跑，沒咬到', punk: '讓 8+9 倒退三步', cop: '遇到警察，揮手放行', jinx: '閃瞎了衰神', death: '趕走了死神',
        armor: '把車彈開了', dodge: '側身閃過 8+9', save: '原地急救，免住院', prank: '躲過了整人卡', run: '拄拐杖多走一步', cone: '跨過路障，繼續走' };
      say(how === 'dog' ? '野狗看到' + me + '，吠了兩聲就跑了' : me + words[how], i);
      if (['dog','cop','punk'].includes(how)) {
        const t = e.t ?? p.pos, tok = man('f' + how);
        tok?.classList.add('away');
        try {
          await scene(i, t, async ts => {
            const start = floor(t), end = floor(ts[1]), angry = how === 'punk';
            const shot = k => angry ? reel('backoff', k) : k ? emblem(how === 'cop' ? 12 : 13, 'pt-reel') : reel(how, 0);
            // 直式手機也要留得下最後一個鞠躬動作。
            const span = Math.min(1, $('.pt-view').clientWidth * .4 / (Z * Math.abs(end[0]-start[0]) || 1));
            pan(mix(M.at[t], M.at[ts[1]], span * (angry ? .68 : .44)));
            const foe = cast(shot, 0, mix(start, end, span * .56));
            turnTo(foe, end, start); sfx(angry ? 'whoosh' : 'up');
            await wait(240);
            for (let step = 0; step < (angry ? 3 : 1); step++) {
              const from = mix(start, end, span * (.56 + step * .28)), to = mix(start, end, span * (.84 + step * .28));
              const mid = mix(from, to, .5);
              pose(foe, step * 2 + 1); await move(foe, [[from], [[mid[0],mid[1]-16]]], 144);
              pose(foe, angry ? step * 2 + 2 : 1); await move(foe, [[[mid[0],mid[1]-16]], [to]], 144);
            }
            if (angry) { pose(foe,7); await wait(160); pose(foe,8); }
            await wait(640); foe.remove();
          });
        } finally { tok?.classList.remove('away'); }
        return;
      }
      if (how === 'armor' && e.j != null) {
        const [x,y] = floor(e.from), [u,v] = floor(e.t);
        await jolt(e.j, [{},{translate: (u-x)*.64 + 'px ' + (v-y)*.64 + 'px'},{translate:'0 -24px',rotate:'-12deg'},{}], 640);
      }
      const shield = ['save','armor','death','jinx'].includes(how);
      if (shield) puff(onMan(i));
      sfx(shield ? 'up' : 'whoosh');
      await jolt(i, [{}, shield ? { filter:'brightness(2) drop-shadow(0 0 16px cyan)' } :
        { translate: (how === 'prank' || how === 'dodge' ? '40px' : '0') + ' -32px', rotate:'12deg' },{}], 560);
    },
    async npc(e) {
      const f = X.FOLKS[e.what], p = onTile(e.t), me = name(e.i), q = view.players[e.i], one = folkArt(e.what), two = folkArt(e.what, true);
      set(e); tokens(); mood[e.i] = ['hit', 'kick', 'punch', 'meet'].includes(e.how) ? POSE.joy : POSE.cry; hud();
      if (e.how === 'meet') return visit({ a: one, b: two, from: p, title: me + '遇到' + f.n, text: { seer: '找一個人來算命', stylist: '找一個人來改造', dealer: '看看他大衣裡有什麼', scam: '他說有一檔穩賺不賠' }[e.what], quote: f.q, tone: 'good', sound: e.what === 'dealer' ? 'door' : 'up', clip: e.what === 'dealer' ? 'spot-shop' : 'npc-' + e.what, ms: e.i === ME ? undefined : 1600 });
      const [words, clip] = { bite: ['野狗咬住' + me + '的腿不放'], ticket: ['警察攔下' + me + '，罰款拖吊', 'npc-cop'], beg: ['乞丐抱住' + me + '的腿，不給不讓走', 'npc-beggar'], brawl: ['8+9 找' + me + '吵架，怒氣 +1', 'npc-punk-no'], steal: ['扒手摸走' + me + '的東西', 'npc-thief'], jack: ['8+9 搶了' + me + '的機車', 'npc-punk'],
        hit: [me + '的' + (X.RIDES[q.ride]?.n || '工程車') + '把野狗撞飛了'], kick: ['三太子把' + f.n + '踢飛了'], punch: ['牛牛幫' + me + '一拳揍飛' + f.n] }[e.how];
      say(words, e.i); if (clip) speak(clip); else if (e.how !== 'bite') sfx('evil'); const tok = man('f' + e.what); tok?.classList.add('away');   // 警察開完單還在原地，先藏起來，換會動的上場
      await scene(e.i, e.t, async ts => { const foe = e.how === 'bite' ? null : cast(k => reel(e.what, k), 0, floor(e.t)); await FOES[e.how](e, ts, foe); foe?.remove(); }); tok?.classList.remove('away');
    },
    // 一路沿著格子飆過去，大家都看得到；撞到人，他自己也飛出去。撞不動的（事件的 hard）只有他飛
    async race(e) {
      punk ||= { t: spotOf(e.i) }; punk.ms = Math.max(96, Math.min(200, 4400 / e.path.length)); tokens(); await gaze(punk.t);
      say(e.to == null ? '8+9 騎著' + name(e.i) + '的機車跑了' : '8+9 騎著' + name(e.i) + '的機車，衝向' + name(e.to), e.to ?? e.i); sfx('scooter'); speak('npc-punk-go');
      for (const [k, t] of e.path.entries()) { if (k % 6 === 5) sfx('scooter', 1.2); await pace('k', t, e.path[k + 1], () => { punk.t = t; }, 1.3); }
      const p = onTile(punk.t); punk = null; tokens();
      if (e.to == null) return toss(thug(0), 144 * Z, [[p, 1], [[p[0] + 480 * Z, p[1] + 300 * Z], 1, 0, 0]], 640, 'ease-in');
      if (e.dodge) {
        await Promise.all([jolt(e.to, [{}, {translate:'-48px -40px', rotate:'-16deg'}, {}], 640),
          toss(thug(0), 144 * Z, [[p, 1], [[p[0] + 480 * Z, p[1] + 300 * Z], 1, 0, 0]], 560, 'ease-in')]);
        return;
      }
      boom(p, 1.4); sfx('wreck'); mood[e.to] = e.hard ? POSE.joy : POSE.cry; tokens(); hud();
      await scene(e.to, spotOf(e.to), async ts => {   // 被撞的人往下面飛，8+9 往上面飛，摔平了才知道怕，爬起來就跑
        const back = trail(ts[0], true), fell = e.hard ? 0 : floored(e.to, ts);
        await toss(thug(5, 'still'), 208 * Z, [[p, .8], [[p[0], p[1] - 72 * Z], 1.2, -8], [[p[0], p[1] - 56 * Z], 1.1, 0]], 400, 'ease-out');
        const foe = cast(k => reel('punk', k), 3, floor(ts[0])); await Promise.all([fell, routed(foe, back)]);
      });
      if (!e.hard) await tell(name(e.to) + '被撞飛了', e.to);
    },
    async lame(e) { return e.on ? sabotage(e) : repair(e); },
    async rush(e) {
      const t = spotOf(e.i); await gaze(t); say('野豬聞到肉味，煞不住了！', e.i); sfx('boar'); await jolt(e.i, QUAKE, 640);
      const el = cast(stunt(e.i, 'prank'), 6, floor(t), 208); man(e.i)?.classList.add('away'); wild = { i: e.i, el, stop: loop(el, [6, 7], 120) };
    },
    async lure(e) { await LURED[e.what](e); },
    async temple(e) {
      const t = T.findIndex(x => x.id === 'merit'), top = e.n === X.ALTAR.length; await gaze(t); pan(M.at[t].map(v => v - .5)); await wait(960); set(e); board(); hud(); pop(t); sfx('gong'); flash();
      for (let k = 0; k < 3; k++) { sfx('crackers'); coins(up(onTile(t), 160 + k * 40), null, 10); await wait(480); }
      if (top) await pass(sprite('svc-parade'), 'temple');
      await tell('香油錢滿 ' + money(X.ALTAR[e.n - 1]) + '，' + X.TEMPLE[e.n - 1] + '！' + (top ? name(e.who[0]) + '捐最多，請到媽祖。沒捐的人小心歪神' : e.who.map(name).join('、') + '功德 +1'), e.i);
    },
    async hire(e) {
      const h = X.HIRES[e.who], trick = { flat: [0, 1], spike: [3, 4] }[e.who]; played = e.who; await gaze(spotOf(e.i)); const from = onMan(e.i);
      await visit({ a: trick ? stunt(e.i, 'prank')(trick[0]) : folkArt(e.who), b: trick ? stunt(e.i, 'prank')(trick[1]) : folkArt(e.who, true), from, title: trick ? name(e.i) + '：' + h.n : e.who === 'nurse' ? name(e.i) + '把' + name(e.to) + h.n : name(e.i) + '請了' + h.n, text: e.who === 'nurse' ? '救護車馬上到' : '目標：' + name(e.to), quote: h.q, tone: 'bad', sound: { nurse: 'ambulance', doctor: 'injection' }[e.who] || 'evil', clip: e.who === 'doctor' ? '' : 'hire-' + e.who });
    },
    async detain(e) {
      if (e.where === 'hospital') gowns(view.players[e.i].c);
      const jail = e.where === 'jail'; mood[e.i] = POSE.cry; tame();
      if (jail && nabbed === e.i) { nabbed = null; await nab(e); return tell(name(e.i) + '要蹲 ' + e.left + ' 回合', e.i); } sfx(jail ? 'police' : 'ambulance'); say(name(e.i) + (jail ? '被抓進二林監獄' : '被送到' + T[e.t].name), e.i);
      if (e.escort) {
        await parade(e, M.route(e.from, e.t));
        set(e); paint(); look(e.t); puff(onMan(e.i)); sfx(jail ? 'cell' : 'monitor');
        return wait(480);
      }
      await whisk({ i: e.i, t: e.t, rig: jail ? 'fx-van' : 'fx-ambulance' }); set(e); paint(); puff(onMan(e.i)); sfx(jail ? 'cell' : 'monitor'); shake();
      await tell(name(e.i) + (jail ? '要蹲 ' : '住院，要躺 ') + e.left + ' 回合', e.i);
    },
    async flee(e) {
      sfx(e.ok ? 'slip' : 'cuffs'); look(spotOf(e.i)); await Promise.race([gowns(view.players[e.i].c), wait(2400)]);   // 網路慢就不等，圖到了自己會補上
      await cut({ art: '<span class="pt-chase ' + (e.ok ? 'ok' : 'no') + '">' + cel('nurse', e.ok ? 0 : 2, 1) + suit(view.players[e.i].c, { s: '-g', k: 1, n: 2 }, e.ok ? 'pt-flee' : 'pt-nab', e.ok ? 0 : 2) + '</span>', title: e.ok ? '逃院成功！' : '逃院失敗！', text: name(e.i) + (e.ok ? '穿著病患服跑了，直接付過路費打 ' + X.PITY * 10 + ' 折' : '在門口被護理長抓回去躺'), tone: (e.i === ME) === e.ok ? 'good' : 'bad' }, 2400);
      set(e); if (e.ok) mood[e.i] = POSE.joy; board(); tokens(); if (e.ok) puff(onMan(e.i));
    },
    async stay(e) {
      const jail = e.where === 'jail'; mood[e.i] = POSE.cry; hud(); sfx(jail ? 'cuffs' : 'monitor'); say(name(e.i) + (jail ? '蹲在二林監獄' : '躺在醫院') + (e.left ? '，還有 ' + e.left + ' 回合' : '，下回合就能走'), e.i);
      await jolt(e.i, [0, -4, 4, -4, 4, 0].map(x => ({ transform: 'translateX(' + x + 'px)' })), 640); await wait(900); set(e); tokens();
    },
    async free(e) { set(e); paint(); puff(onMan(e.i)); sfx('cell'); await tell(name(e.i) + (e.why === 'amnesty' ? '遇到大赦，放出來了' : '繳保釋金出來了'), e.i); },
    async lose(e) {
      await gaze(spotOf(e.i)); const p = onMan(e.i), n = e.cards.length; set(e); if (e.by !== 'fence') mood[e.i] = POSE.cry; paint(); sfx('card');
      e.cards.forEach((c, k) => toss('<span class="pt-card-face">' + sprite('card-' + c) + '</span>', 72 * Z, [[p, .4], [[p[0] + (k * 80 - 40) * Z, p[1] - 160 * Z], 1.2, 180], [[p[0] + (k * 200 - 120) * Z, p[1] + 200 * Z], .8, 540, 0]], 1000));
      await tell(name(e.i) + (e.by === 'fence' ? '賣掉' : e.by === 'thief' || e.by === 'evil' ? '被摸走' : e.by === 'aunt' ? '被虎姑婆叼走' : e.by === 'poor' ? '被窮神丟掉' : e.by === 'ghost' ? '被鬼藏走' : '弄丟') + (e.i === ME ? e.cards.map(c => '「' + X.CARDS[c].n + '」').join('') : ' ' + n + ' 張卡'), e.i);
    },
    async ride(e) {
      const { W } = front(); await gaze(spotOf(e.i)); const p = onMan(e.i), old = view.players[e.i].ride; sfx('whoosh');
      if (!e.to && punk) { set(e); mood[e.i] = POSE.cry; paint(); return puff(p); }   // 被 8+9 騎走的，車還在場上
      if (!e.to) { set(e); tokens(); return toss(sprite('fx-' + old), 112 * Z, [[p, 1], [[-200, p[1] - 80 * Z], 1, -16]], 800, 'ease-in'); }
      const r = X.RIDES[e.to];   // 車從旁邊衝進來
      await toss(sprite('fx-' + e.to), 144 * Z, e.to === 'ufo' ? [[[p[0], -160]], [p]] : [[[W + 120, p[1]]], [p]], 640, 'ease-out');
      mood[e.i] = POSE.joy; set(e); paint(); sfx(ENGINE[e.to]); puff(p); jolt(e.i, [{ transform: 'translateY(-96px)' }, { transform: 'none' }], 320, '.pt-body');   // 人從上面跳進座位
      await tell(name(e.i) + r.on + r.n + '，擲 ' + r.dice + ' 顆骰子', e.i);
    },

    // ----- 猜拳贏家整輸家：改名、換髮型、頭上放大便 -----
    async alias(e) {
      const old = nick(e.i), p = view.players[e.i];
      if (e.n == null) { set(e); paint(); sfx('stamp'); puff(onMan(e.i)); return tell(name(e.i) + '改回本名了', e.i); }
      await gaze(p.pos); set(e); mood[e.i] = POSE.cry; paint();
      await visit({ a: body(e.i, '', POSE.cry), from: onMan(e.i), to: onMan(e.i), spin: 0, size: 1.12, title: '「' + safe(e.n) + '」', text: old + '被' + name(e.by) + '改名了，回公司花 ' + money(X.RENAME) + ' 才改得回來', tone: 'good', sound: 'stamp', clip: 'say-name', hit: mock });
    },
    async hair(e) {
      const c = s.players[e.i].c, p = await booth(e); sfx('scissors');
      await visit({ a: groom(c, e.n), b: groom(c, e.n, '', POSE.cry), from: p, to: p, spin: 0, size: 1.24, title: name(e.i) + '變成' + X.HAIRS[e.n], text: name(e.by) + '剪的，要頂 ' + X.HAIR + ' 回合', tone: 'good', sound: 'laugh', clip: 'say-hair', hit: mock });
    },
    async ink(e) {
      const p = view.players[e.i]; await gaze(spotOf(e.i));
      if (!e.d) { sfx('water'); set(e); paint(); puff(up(onMan(e.i), 40)); return tell(name(e.i) + '把臉洗乾淨了', e.i); }
      mood[e.i] = POSE.cry; const shown = closeup(p, e.d, 'fresh') + sprite('fx-pen', 'pt-nib');
      await visit({ a: sprite('fx-pen'), b: shown, from: onMan(e.by), to: onMan(e.i), keep: true, size: 1.12, title: name(e.i) + '被畫臉了', text: name(e.by) + '畫的，去八堡圳或醫院才洗得掉', tone: 'good', sound: 'ink', clip: 'say-ink', ms: 3200, hit: mock }); set(e); paint();
    },
    async poop(e) {
      await gaze(spotOf(e.i)); const p = up(onMan(e.i), 40);
      if (!e.on) { sfx('water'); set(e); tokens(); puff(p); return tell(name(e.i) + '頭上的大便洗掉了', e.i); }
      say(''); sfx('whoosh'); mood[e.i] = POSE.cry; speak('say-poop'); await toss(sprite('fx-poop'), 160 * Z, [[up(p, 480), 1.6, -24, 1], [p, 1, 8], [p, .4, 0]], 720, 'ease-in');
      set(e); paint(); sfx('slip'); shake(); toss(sprite('fx-laugh'), 112 * Z, [[up(p, 72), .2], [up(p, 72), 1.1], [up(p, 72), 1, 8], [up(p, 72), 1, -8], [up(p, 72), 1, 0, 0]], 1800);
      await tell(name(e.by) + '在' + name(e.i) + '頭上放了一坨大便，去八堡圳或醫院才洗得掉', e.i);
    },

    // ----- 變裝、算命 -----
    async dress(e) {
      const c = s.players[e.i].c, [n, q, v = e.look] = X.LOOKS[c][e.look], p = await booth(e);
      await visit({ a: outfit(c, e.look), b: outfit(c, e.look, '', POSE.cry), from: p, to: p, spin: 0, size: 1.12, title: name(e.i) + '變成' + n, text: e.by != null && e.by !== e.i ? name(e.by) + '挑的，要穿 ' + X.STAY + ' 回合' : '要穿 ' + X.STAY + ' 回合', quote: q, tone: 'good', sound: 'laugh', clip: 'look-' + c + '-' + v,
        hit: mock });
    },
    async tell(e) {
      const [n, amt] = X.OMENS[e.omen], good = amt > 0, slip = '<span class="pt-slip' + (good ? ' good' : amt ? ' bad' : '') + '"><b>' + n + '</b></span>';
      set(e); mood[e.i] = amt < 0 ? POSE.cry : POSE.joy;
      if (played === 'ult') { say(''); sfx(good ? 'up' : 'lose'); await cheer(e.i, slip, name(e.i) + '：' + n, 1200); return paint(); }
      if (e.die) await throwDice([e.die], e.die, e.by);
      await gaze(spotOf(e.i)); const to = onMan(e.i);
      await visit({ a: folkArt('seer', true), b: slip, keep: true, to, title: name(e.i) + '抽到' + n, text: amt ? e.say + '，' + (good ? '拿 ' : '賠 ') + money(amt) : '沒事，當作聊天', tone: amt < 0 ? 'bad' : 'good', sound: amt < 0 ? 'evil' : 'bless' });
      paint(); if (!amt) return;
      const h = up(to, 40); say(name(e.i) + e.say, e.i);   // 說到就應驗：東西當場從天上砸下來
      await toss(sprite(OMENART[e.omen]), 88 * Z, [[up(to, 360), 1.2, -120], [h, 1, 0], [up(h, 16), 1.1, 12], [h, 1, 0]], 720, 'ease-in'); if (good) sfx('up'); else { shake(); sfx('lose'); } puff(h);
    },
    async mode(e) { const m = X.MODES[e.id]; set(e); if (m.evil) lurkers(); paint(); spirits(); sfx('gong'); await cut({ art: modeArt(e.id), title: m.n + (e.mins ? '，' + e.mins + ' 分鐘' : ''), text: m.team ? TEAM.map((n, k) => n + '：' + view.players.filter(p => p.team === k).map(p => '<span class="pt-keep">' + name(p.i) + '</span>').join('、')).join('<br>') : m.d, clip: 'say-go', tone: 'ult' }); },
    async bell(e) { set(e); paint(); sing(); sfx('gong'); await cut({ art: modeArt('time'), title: '時間到！', text: '這一輪打完就結算', tone: 'ult' }, 2200); },
    async out(e) {   // 破產：房子賣光，人變成鬼，從南天宮的鬼門爬出來
      look(spotOf(e.i)); sfx('fall'); await cut({ art: body(e.i, 'pt-face', POSE.broke), title: name(e.i) + '破產了！', text: '錢付不出來，房子全沒了' + (e.left > 1 ? '。還有 ' + e.left + ' 個活人' : ''), tone: e.i === ME ? 'bad' : 'good' }, 2600);
      puff(onMan(e.i)); if (e.left < 2) { set(e); paint(); return wait(480); }
      await Promise.race([preload(['doll-' + view.players[e.i].c + '-b', 'fx-gate']), wait(4000)]);
      const t = X.HELL, p = floor(t); set(e); paint(); man(e.i)?.classList.add('away'); await gaze(t);
      const gate = cast(k => cel('fx-gate', k, 1), 0, p, 240); sfx('gong'); await shiver(gate, p, 640); pose(gate, 1); sfx('ghost'); await wait(480); pose(gate, 2); sfx('evil'); shake();
      const el = cast(ghoul(e.i), 4, p, 168); await move(el, [[p, .2, 0, 0], [up1(p, 24), .8], [up1(p, 72), 1.2]], 960, 'ease-out'); el.remove();
      await visit({ a: ghoul(e.i)(4), b: ghoul(e.i)(2), from: up(onTile(t), 72), to: onTile(t), spin: 0, title: '南天宮鬼門開！', text: name(e.i) + '變成鬼，爬出來整人了', tone: 'bad', sound: 'evil', hit: shake });
      gate.remove(); man(e.i)?.classList.remove('away'); tokens(); puff(onMan(e.i)); await wait(320);
    },
    async drift(e) {   // 鬼不走路，直接從房子上面飄過去
      const a = floor(e.from), b = floor(e.t), n = 4, ms = Math.max(640, Math.min(1600, Math.hypot(b[0] - a[0], b[1] - a[1]))) / n;
      await gaze(e.from); const el = cast(ghoul(e.i), 0, a, 136), stop = loop(el, [0, 1], 240); man(e.i)?.classList.add('away'); turnTo(el, a, b); sfx('ghost');
      for (let k = 1; k <= n; k++) { const p = mix(a, b, (k - 1) / n), q = mix(a, b, k / n), m = mix(p, q, .5); pan(mix(M.at[e.from], M.at[e.t], k / n)); await move(el, [[p], [[m[0], m[1] + (k % 2 ? -48 : 32)], 1, k % 2 ? -6 : 6], [q]], ms, 'linear'); }
      stop(); el.remove(); set(e); tokens(); man(e.i)?.classList.remove('away'); look(e.t);
    },
    async spook(e) {   // 從背後飄過去，突然放大
      await gaze(e.t); const a = floor(e.t), b = [a[0] - 80, a[1] + 8], el = cast(ghoul(e.i), 0, b, 144), run = cast(star(e.to, 'hit'), 2, a); run.style.visibility = 'hidden'; man(e.i)?.classList.add('away');
      await move(el, [[[b[0] - 96, b[1] - 24], .8, 0, 0], [b]], 480); pose(el, 2); sfx('evil'); shake(); man(e.to)?.classList.add('away'); run.style.visibility = ''; mood[e.to] = POSE.cry; say('哇啊啊啊！', e.to);
      await Promise.all([move(el, [[b], [up1(b, 16), 1.64], [b, 1.32]], 480, 'ease-out'), shiver(run, a, 960)]); pose(el, 3);
      await tell(name(e.i) + '嚇到' + name(e.to) + '，' + X.SPOOKS[e.what].n, e.to); el.remove(); run.remove(); set(e); for (const i of [e.i, e.to]) man(i)?.classList.remove('away'); tokens();
    },
    async haunt(e) {   // 自己鑽進房子，再叫三隻小鬼來作伴
      await gaze(e.t); const a = floor(e.t), b = flat(M.plot[e.t]), home = [b[0], b[1] + 40], el = cast(ghoul(e.i), 5, a, 144); man(e.i)?.classList.add('away'); turnTo(el, a, home); sfx('ghost');
      const pals = [0, 1, 2].map(k => cast(() => cel('fx-haunt', (e.t + k) % 6), 0, home, 80));
      await Promise.all([move(el, [[a], [up1(mix(a, home, .5), 120), 1.2], [home, .3, 0, 0]], 960), ...pals.map((x, k) => move(x, [[[home[0] + (k - 1) * 200, home[1] - 240], .4, 0, 0], [[home[0] + (1 - k) * 88, home[1] - 88], 1.2, k * 12], [home, .4, 0, 0]], 960))]);
      sfx('evil'); shake(); [el, ...pals].forEach(x => x.remove()); set(e); board(); tokens(); man(e.i)?.classList.remove('away');
      await tell(name(e.i) + '在' + lot(e.t) + '鬧鬼，下一個踩到的人不用付過路費', e.j);
    },
    async boo(e) {
      look(e.t); const a = floor(e.t), b = flat(M.plot[e.t]), home = [b[0], b[1] + 40], el = cast(() => cel('fx-haunt', e.t % 6), 0, home, 136), run = e.free && cast(star(e.i, 'hit'), 2, a); sfx(e.free ? 'evil' : 'poof');
      if (run) { man(e.i)?.classList.add('away'); mood[e.i] = POSE.cry; shake(); }
      await Promise.all([move(el, e.free ? [[home, .2], [mix(home, a, .5), 1.4], [mix(home, a, .4), 1.2]] : [[home, .4], [up1(home, 80), 1], [up1(home, 320), .6, 40, 0]], 800, 'ease-out'), run && shiver(run, a, 880)]);
      set(e); board(); await tell(e.free ? '有鬼！' + name(e.i) + '不敢住，過路費免付' : name(e.i) + '回家把鬼請走了', e.i); el.remove(); if (run) run.remove(); man(e.i)?.classList.remove('away');
    },
    async grudge(e) {
      set(e); hud(); const p = onMan(e.i); sfx('up'); toss(glyph('soul', 'pt-reel'), 72 * Z, [[up(p, 40), .4], [up(p, 144), 1.2], [up(p, 200), 1, 0, 0]], 800, 'ease-out');
      if (e.n >= X.GRUDGE && e.n - e.add < X.GRUDGE) await tell(name(e.i) + '怨氣滿了，可以' + (view.reborn ? '附身' : '投胎或附身'), e.i); else { say((e.add > 1 ? '整到仇人，' : '') + name(e.i) + '的怨氣 +' + e.add, e.i); await wait(720); }
    },
    async hex(e) {
      const from = spotOf(e.i), t = spotOf(e.j), a = floor(from), b = floor(t); await gaze(from); const el = cast(ghoul(e.i), 5, a, 152); man(e.i)?.classList.add('away'); turnTo(el, a, b); sfx('ghost'); pan(M.at[t]);
      await move(el, [[a], [up1(mix(a, b, .5), 160), 1.2], [up1(b, 40), 1.32]], 960); sfx('evil'); await move(el, [[up1(b, 40), 1.32], [up1(b, 72), 1, 180], [up1(b, 32), .1, 540, 0]], 640, 'ease-in'); flash();
      el.remove(); set(e); mood[e.j] = POSE.cry; hud(); tokens(); await shiverMan(e.j); await tell(name(e.i) + '附身在' + name(e.j) + '身上，下次走到哪由' + name(e.i) + '決定', e.j); man(e.i)?.classList.remove('away');
    },
    async steer(e) {
      await gaze(spotOf(e.i)); const a = floor(spotOf(e.i)), b = [a[0] - 72, a[1] - 24], el = cast(ghoul(e.by), 5, b, 152); man(e.by)?.classList.add('away'); sfx('ghost'); mood[e.i] = POSE.cry; tokens();
      await move(el, [[up1(a, 32), .2, 0, 0], [up1(b, 24), 1.2], [b]], 560, 'ease-out'); await tell(name(e.by) + '牽著' + name(e.i) + '往' + T[e.t].name + '走', e.i);
      await move(el, [[b], [up1(b, 80), .8, 0, 0]], 240); el.remove(); set(e); man(e.by)?.classList.remove('away'); tokens();
    },
    async rebirth(e) {
      await gaze(e.t); const a = floor(e.t), el = cast(k => cel('fx-rebirth', k, 1), 0, a, 232), soul = cast(ghoul(e.i), 1, up1(a, 56), 136); man(e.i)?.classList.add('away'); sfx('bless');
      await Promise.all([wait(640).then(() => pose(el, 1)), move(soul, [[up1(a, 200), 1], [up1(a, 120), .8, 8], [up1(a, 48), .3, 0, 0]], 1200)]); pose(el, 2); flash(); soul.remove(); set(e); mood[e.i] = POSE.joy; hud();
      await visit({ a: cel('fx-rebirth', 2, 1), b: body(e.i, '', POSE.joy), keep: true, from: onTile(e.t), to: onTile(e.t), spin: 0, title: '投胎成功！', text: name(e.i) + '帶著 ' + money(X.REBORN) + ' 回來當活人', tone: 'good', sound: 'win' });
      el.remove(); man(e.i)?.classList.remove('away'); paint(); puff(onMan(e.i)); await wait(320);
    },
    async yield(e) { set(e); sfx('fall'); mood[e.i] = POSE.cry; await cut({ art: '<span class="pt-white">' + hurt(e.i) + sprite('fx-flag') + '</span>', title: name(e.i) + '投降了！', text: '舉白旗不玩了，現在就算總資產', tone: e.i === ME ? 'bad' : 'good' }, 2600); },
    async final(e) {
      if (e.why === 'bust') { sfx('fall'); await cut({ art: body(e.to, 'pt-face', POSE.broke), title: name(e.to) + '破產了！', text: '房子賣光還是付不出來，這局到這裡', tone: e.to === ME ? 'bad' : 'good' }, 2400); }
      sfx('win'); say(''); await cut({ art: body(e.i, 'pt-face', POSE.champ), title: s.mode === 'team' ? TEAM[s.players[e.i].team] + '獲勝！' : s.wolf && X.guilty(s, s.players[e.i]) ? '壞人贏了！' : name(e.i) + (e.why === 'goal' ? '當上萬元戶！' : '奪冠！'), clip: 'talk-' + s.players[e.i].c + '-3', text: s.mode === 'team' ? verdict(s) + '。' + name(e.i) + '可以幫墊底的' + name(e.to) + '挑一套造型上台' : (e.why === 'last' ? '玩滿 ' + s.last + ' 輪，總資產最多。' : e.why === 'goal' ? '總資產 ' + money(X.total(s, e.i)) + '，先到 ' + money(X.MODES[s.mode].goal) + '。' : e.why === 'knock' ? '撐到最後一個。' : '總資產最多。') + '冠軍可以幫最後一名的' + name(e.to) + '挑一套造型上台', tone: 'ult' }, 2800);
    },

    // ----- 搭檔（身邊只站得下一位） -----
    async ally(e) {
      const from = onMan(e.i); view.roam = view.roam.filter(r => r.c !== e.c); tokens(); mood[e.i] = POSE.joy;
      await visit({ a: pod(e.c), b: hatch(e.c), from, to: from, title: (e.i === ME ? '' : name(e.i)) + '抽中' + who(e.c) + '！', text: view.players[e.i].c === e.c ? '同角色搭檔，組合技發動！' : X.ROLES[e.c].ally, quote: TALK[e.c][2], clip: 'talk-' + e.c + '-2', tone: 'good', sound: 'poof', hit: p => coins(p, null, 10) });
      await bye(e); set(e); paint(); puff(onMan(e.i)); await wait(300); await duo(e.i);
    },
    async steal(e) {
      await gaze(spotOf(e.i));
      const a = onMan(e.j), b = onMan(e.i), magnet = played === 'poach' ? add(sprite('fx-magnet'), 144 * Z) : null, hold = [b[0] + 80 * Z, b[1] - 24 * Z]; played = null;
      view.players[e.j].allies = []; tokens();
      if (magnet) { sfx('whoosh'); await move(magnet, [[hold, .2], [hold, 1.1], [hold, 1]], 400, 'ease-out'); }
      sfx(e.j === ME ? 'down' : 'win'); await toss(pod(e.c), 72 * Z, [[a, .8], [arc(a, b, 120), 1.4, 360], [b, .8, 720]], 800);
      magnet?.remove(); await bye(e); set(e); paint();
      await duo(e.i);
      const text = name(e.i) + '帶走' + name(e.j) + '的' + who(e.c);
      if (e.i !== ME && e.j !== ME) return tell(text, e.i);
      say(''); await cut({ art: e.j === ME ? hurt(ME) : cool(ME), title: e.j === ME ? '搭檔被帶走了' : '搭檔搶到手', text, ...line(s.players[e.i].c, true), tone: e.j === ME ? 'bad' : 'good' });
    },
    async shuffle(e) {   // 搭檔自己跳起來，一路跑去找下一位
      await overview(); const run = e.at.flatMap((list, to) => list.map(c => [c, view.players.findIndex(q => q.allies.includes(c)), to])).filter(([, a, b]) => a >= 0 && a !== b), z = Math.max(104 * Z, 64);
      view.players.forEach(q => { q.allies = []; }); tokens(); sfx('shuffle');
      await Promise.all(run.map(([c, a, b]) => { const [p, q] = [onMan(a), onMan(b)]; return toss(doll(c, '', POSE.joy), z, Array.from({ length: 9 }, (_, k) => [p.map((v, n) => v + (q[n] - v) * k / 8 - n * k % 2 * z * .4), 1, k % 2 ? 12 : -12]), 1800, 'linear'); }));
      set(e); paint(); run.forEach(([, , b]) => puff(onMan(b))); await tell('搭檔全部跳槽了', null);
      for (const [, , i] of run) await duo(i);
    },
    async roam(e) { set(e); tokens(); await wait(200); },

    // ----- 房子 -----
    async wreck(e) {
      const h = up(seat(M.plot[e.t]), 24);
      if (e.by === 'court') { await gaze(e.t); sfx('gavel'); await toss(sprite('fx-gavel'), 144 * Z, [[up(h, 160), 1.2, -48], [h, 1.2, 16], [h, 1.2, 0]], 480, 'ease-in'); boom(h); set(e); paint(); pop(e.t); return wait(700); }
      if (['missile', 'nuke', 'raze', 'dozer', 'truck', 'typhoon', 'quake', 'meteor'].includes(e.by)) { if (!['nuke', 'truck'].includes(e.by)) await gaze(e.t); if (e.by === 'truck') rig?.hit.push(e.i); sfx('wreck'); boom(h, full ? 2 : .8); set(e); board(); pop(e.t); if (SKY[e.by]) say(name(e.i) + '的' + T[e.t].name + (e.lv ? '少一層' : '整間垮了'), e.i); return wait(SKY[e.by] ? 640 : ['dozer', 'truck'].includes(e.by) ? 200 : 320); }
      if (e.by === 'devil') { const a = onMan(view.turn); await toss(idol({ k: 'devil' }, true), 104 * Z, [[a, .6], [up(h, 24), 1.2, 24], [h, 1.2, -24]], 360, 'ease-in'); boom(h, .6); set(e); board(); pop(e.t); return wait(240); }
      if (e.by === 'monster') {
        await gaze(e.t); const q = up(seat(M.plot[e.t]), 64), el = add(sprite('fx-monster'), 240 * Z); sfx('rooster');
        await move(el, [[[q[0], -240 * Z]], [q]], 480, 'ease-in'); boom(h, 1.2); set(e); board();
        await move(el, [[q], [up(q, 64), 1, 8], [q], [up(q, 64), 1, -8], [q]], 800); shake(); move(el, [[q], [[q[0], -280 * Z]]], 560, 'ease-in').then(() => el.remove());
        return tell(T[e.t].name + '的房子整棟被踩平', e.i);
      }
      if (e.by === 'thug') { await gaze(e.t); const q = up(seat(M.plot[e.t]), 24); sfx('whoosh'); await toss(folkArt('thug', true), 144 * Z, [[[front().W + 120, q[1]]], [q, 1.2, -16]], 560, 'ease-in'); boom(q); }
      else if (e.by === 'evil') { await gaze(e.t); const q = up(seat(M.plot[e.t]), 24); sfx('whoosh'); await toss(body(view.turn, '', POSE.joy), 128 * Z, [[onMan(view.turn), .8], [up(q, 72), 1.2, 24], [q, 1.2, -24]], 480, 'ease-in'); boom(q); }
      else await smash(e.t, played === 'wreck');
      played = null; set(e); paint(); look(e.t); pop(e.t); sfx('wreck'); await tell(T[e.t].name + '的房子少一層', null);
    },
    async build(e) {
      if (e.by === 'angel') { const h = up(seat(M.plot[e.t]), 40); toss(idol({ k: 'angel' }, true), 104 * Z, [[onMan(view.turn), .6], [h, 1.2], [up(h, 80), .8, 0, 0]], 560, 'ease-out'); await wait(200); set(e); board(); pop(e.t); sfx('build'); return wait(240); }
      set(e); float(e.i, -e.cost); paint(); look(e.t); pop(e.t); sfx('build'); react(e.i, true); const own = view.lots[e.t].owner; say((e.by === 'worker' ? '機器工人幫' : '') + name(e.i) + (own === e.i ? '' : '幫隊友' + name(own)) + '在' + T[e.t].name + '蓋成' + X.HOUSE[e.lv] + '，過路費 ' + money(X.rent(view, e.t)), e.i); await wait(e.i === ME ? 1360 : 960);
    },
    async buy(e) { set(e); float(e.i, -e.cost); paint(); look(e.t); pop(e.t); sfx('stamp'); react(e.i, true); say(name(e.i) + '買下' + T[e.t].name, e.i); await wait(e.i === ME ? 960 : 720); },
    async shun(e) { if (e.i !== ME) await tell(name(e.i) + '沒有出手', e.i); },
    async poor(e) { await tell(name(e.i) + '錢不夠，買不起' + T[e.t].name, e.i); },
    async home(e) { const own = view.lots[e.t].owner; say(name(e.i) + (own === e.i ? '回到自己的房子' : '來到隊友' + name(own) + '的房子'), e.i); await wait(800); },
    async pass(e) {
      if (!view.folk.some(f => f.k === 'crew' && f.t === e.t)) return tell(name(e.i) + '這次不用付過路費', e.i);
      speak('npc-crew'); await cheer(e.i, folkArt('crew'), '施工中，免付過路費', 1400);
    },
    async deed(e) {
      await gaze(e.t); const q = up(seat(M.plot[e.t]), 40), a = [q[0] + 72 * Z, q[1] - 88 * Z]; sfx('whoosh'); toss(sprite('fx-deed'), 112 * Z, [[onMan(e.i), .4], [q, 1.1], [q, 1], [q, 1], [q, 1, 0, 0]], 1300);
      await wait(400); await toss(sprite('fx-gavel'), 144 * Z, [[a, 1, 16], [a, 1, 40], [q, 1, -24]], 520, 'ease-in'); boom(q, .6); sfx('gavel'); set(e); paint(); pop(e.t); await tell(T[e.t].name + '被' + name(e.i) + '強制收購', e.i);
    },
    async auction(e) {
      await gaze(e.t); const q = up(seat(M.plot[e.t]), 40), a = [q[0] + 72 * Z, q[1] - 88 * Z]; sfx('gavel');
      for (let k = 0; k < 3; k++) await toss(sprite('fx-gavel'), 144 * Z, [[a, 1, 16], [a, 1, 40], [q, 1, -24]], 360, 'ease-in');
      shake(); set(e); paint(); puff(q); coins(q, onMan(e.i), 12); float(e.i, e.amt); sfx('cash'); await tell(T[e.t].name + '被拍賣掉，' + name(e.i) + '拿走 ' + money(e.amt), e.i);
    },
    async mart(e) {
      await gaze(e.t); const h = up(seat(M.plot[e.t]), 72); sfx('build'); await toss(sprite('fx-mart'), 128 * Z, [[up(h, 320), 1.4, -24], [h, 1, 0], [h, 1.12, 8], [h, 1]], 720, 'ease-in');
      set(e); paint(); pop(e.t); await tell(T[e.t].name + '改成連鎖店，過路費 ' + money(X.rent(view, e.t)), e.i);
    },
    async shut(e) {
      if (e.wet) { sky(); await gaze(e.ts[0]); set(e); board(); e.ts.forEach(pop); return tell(e.ts.map(t => T[t].name).join('、') + '淹水，這一輪不用付過路費', null); }
      sfx('lock');
      for (const t of e.ts) { await gaze(t); const h = up(seat(M.plot[t]), 40); await toss(sprite('fx-tape'), 128 * Z, [[h, 2.4, 24, 0], [h, 1]], 280, 'ease-in'); shake(); X.replay(view, { ...e, ts: [t] }); board(); }
      await tell('房子被查封，到下一輪結束都收不到過路費', e.i ?? null);
    },
    // 飛彈從天上落下來；核彈先一片白，再從中間往外炸
    async blast(e) {
      const nuke = e.c === 'nuke', rock = e.c === 'meteor', r = rock ? -24 : 100; await gaze(e.t); const p = onTile(e.t); sfx('missile'); if (nuke) speak('say-nuke');
      await toss(sprite(rock ? 'fx-meteor' : 'fx-missile'), (rock ? 208 : 144) * Z, [[[p[0] - 200 * Z, -200], nuke ? 1.8 : 1, r], [p, nuke ? 1.4 : .9, r]], nuke ? 1400 : 800, 'ease-in');
      set(e); board(); tokens();
      if (!nuke) { await boom(p, 1.6); return; }
      flash(); sfx('nuke'); shake(); const cloud = [p[0], p[1] - 80 * Z]; toss(sprite('fx-nuke'), 320 * Z, [[p, .2], [cloud, 1.1], [cloud, 1.24], [cloud, 1.4, 0, 0]], 2000, 'ease-out');
      for (const t of e.ts) { boom(onTile(t), .8); await wait(90); }
      await wait(1000);
    },
    async crush(e) { set(e); tokens(); sfx('dozer'); await cheer(e.i, sprite('fx-dozer'), '通通讓開！', 1300); },
    // 換地：房子跟著換主人；換屋：地不動，樓對調
    async exchange(e) {
      const cash = e.c === 'exchangeCash', label = i => cash ? money(view.players[i].cash) : X.mine(view, i).length + ' 棟';
      const a = label(e.i), b = label(e.j), delta = view.players[e.j].cash - view.players[e.i].cash;
      sfx('shuffle');
      await cut({ art: sprite('card-' + e.c, 'pt-place'), title: X.CARDS[e.c].n, text: name(e.i) + ' 拿到 ' + b + '<br>' + name(e.j) + ' 拿到 ' + a, tone: 'ult' });
      if (cash) { coins(onMan(e.i), onMan(e.j), 8); coins(onMan(e.j), onMan(e.i), 8); }
      else await overview();
      set(e); paint();
      if (cash) { float(e.i, delta); float(e.j, -delta); }
      else for (const i of [e.i, e.j]) X.mine(view, i).forEach(t => pop(t));
      await wait(960);
    },
    async trade(e) {
      const { S, at: c, W } = front(), fly = t => img(house(view.lots[t])), A = add(fly(e.a), S * .6), B = add(fly(e.b), S * .6), gap = Math.min(W * .24, S * .6), l = [c[0] - gap, c[1]], r = [c[0] + gap, c[1]];
      say(name(e.i) + '的' + T[e.a].name + ' ⇄ ' + name(e.j) + '的' + T[e.b].name, e.i); $('.pt-fx').classList.add('on'); sfx('whoosh');
      await Promise.all([move(A, [[[-160, c[1]]], [l]], 480, 'ease-out'), move(B, [[[W + 160, c[1]]], [r]], 480, 'ease-out')]); await wait(700); sfx('win');
      await Promise.all([move(A, [[l], [[c[0], c[1] - S * .5], 1.2, 180], [r, 1, 360]], 800), move(B, [[r], [[c[0], c[1] + S * .3], .8, -180], [l, 1, -360]], 800)]); await wait(900);
      A.remove(); B.remove(); $('.pt-fx')?.classList.remove('on');
      const homes = e.k === 'switch', t = homes ? e.a : e.b; set(e); paint(); await gaze(t); pop(t); await tell(homes ? name(e.i) + '的' + T[t].name + '變成' + X.HOUSE[view.lots[t].lv] : T[t].name + '變成' + name(e.i) + '的', e.i);
    },
    async switch(e) { await SHOW.trade(e); },
    async grab(e) { set(e); mood[e.j] = POSE.robbed; mood[e.i] = POSE.rich; paint(); react(e.j, false); react(e.i, true); look(e.t); pop(e.t); sfx('win'); say(''); await cut({ art: body(e.j === ME ? ME : e.i, 'pt-face', mood[e.j === ME ? ME : e.i]), title: '整棟搶走！', text: lot(e.t) + '變成' + name(e.i) + '的', quote: line(s.players[e.i].c, true).quote, clip: 'say-grab', tone: e.j === ME ? 'bad' : 'good' }); },
    async wrap(e) {   // 一捲膜從屋頂左右甩著往下捲，捲到哪裡包到哪裡
      preloadScenes([sceneFile('skid', view.players[e.j].c)]);
      await gaze(e.t); set(e); board(); const now = $('.pt-stands').children[e.t].querySelector('.pt-build');
      if (!still() && !hurry) {
        const was = now.cloneNode(), at = up(seat(M.plot[e.t]), 0), ms = 1600; was.src = 'art/' + house({ lv: view.lots[e.t].lv }); was.classList.add('pt-was'); now.after(was); sfx('film');
        now.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0)' }], { duration: ms }); was.animate([{ clipPath: 'inset(0)' }, { clipPath: 'inset(100% 0 0 0)' }], { duration: ms, fill: 'both' });
        await toss(sprite('fx-film'), 136 * Z, [0, 1, 2, 3, 4, 5, 6].map(k => [[at[0] + (k % 2 ? 72 : -72) * Z, at[1] - (232 - k * 40) * Z], k ? 1 : .6, k % 2 ? 16 : -16]), ms, 'linear'); was.remove(); flash();
      }
      pop(e.t); sfx('up'); tokens();
      await gaze(spotOf(e.j));
      const el = cast(skid(view.players[e.j].c, 'wrap'), 0, floor(spotOf(e.j)), 216);
      man(e.j)?.classList.add('away');
      try {
        sfx('film');
        say(name(e.j) + '也被包了！接下來 ' + X.WRAP + ' 次擲骰各少 1 步', e.j);
        if (!still()) await shiver(el, floor(spotOf(e.j)), 480);
        await wait(1120);
      } finally { el.remove(); man(e.j)?.classList.remove('away'); }
    },
    async bloom(e) { const p = onMan(e.i); set(e); paint(); sfx('up'); toss(sprite('fx-tag'), 128 * Z, [[p, .2], [up(p, 96), 1.2, -12], [up(p, 104), 1, 8], [up(p, 96), 1, -8], [up(p, 160), 1, 0, 0]], 1500, 'ease-out'); await tell(name(e.i) + '的過路費加成到下回合', e.i); },
    async link(e) { board(); sfx('win'); say(''); await gaze(e.t); $('.pt-links')?.classList.add('fresh'); await wait(700); const all = [e.t, ...e.to].map(t => T[t].name).join('、'); await cut({ art: cool(e.i), title: all + '連線！', clip: 'say-zone', text: name(e.i) + '這 ' + (e.to.length + 1) + ' 塊地連在一起，收租加成', tone: e.i === ME ? 'good' : 'bad' }); $('.pt-links')?.classList.remove('fresh'); },

    // ----- 卡片 -----
    async draw(e) { set(e); if (e.i !== ME) return; const { W, H } = front(); await visit({ a: cardArt(e.c), size: .64, from: onMan(ME), to: [W * .42, H - 72], title: '拿到「' + X.CARDS[e.c].n + '」', text: X.CARDS[e.c].d, tone: 'good' }); },
    async full(e) { if (e.i === ME) await tell('手牌滿了'); },
    async card(e) {
      sfx('card'); const c = X.CARDS[e.c]; played = e.c; set(e);
      await gaze(spotOf(e.i)); const to = e.to == null ? onMan(e.i) : onMan(e.to);
      await visit({ a: cardArt(e.c), size: .64, from: onMan(e.i), to, title: name(e.i) + (e.to == null ? '出' : '對' + (e.to === e.i ? '自己' : name(e.to)) + '出') + '「' + c.n + '」', text: c.d, ...line(s.players[e.i].c, true), tone: e.to === ME && e.i !== ME ? 'bad' : 'good', sound: 'card', minMs: 2200 });
    },
    async nope(e) { played = null; set(e); await visit({ a: sprite('fx-shield'), title: '想得美！', text: name(e.i) + '擋掉' + name(e.by) + '的「' + plot(e.c).n + '」', tone: 'good', sound: 'shield', clip: 'say-nope', hit: p => boom(p, .8) }); },
    async bounce(e) {   // 媽祖接住，丟回去
      const trap = dropNames[e.c] && [dropNames[e.c], dropFile(e.c)], n = trap && e.t != null ? trap[0] : plot(e.c).n; await gaze(spotOf(e.i)); set(e); board(); const from = onMan(e.i), to = onMan(e.j); mood[e.i] = POSE.joy; hud();
      await visit({ a: idol({ k: 'mazu' }), b: idol({ k: 'mazu' }, true), from, to: from, title: '媽祖接住了！', text: e.back ? name(e.j) + '的「' + n + '」原封不動丟回去' : (e.j === e.i ? '自己' : name(e.j)) + '的「' + n + '」沒收', quote: e.back ? '你的，還你' : '這個，不行', clip: e.back ? 'god-mazu-back' : 'god-mazu-no', tone: 'good', grand: true, sound: 'bless', hit: flash });
      if (e.back) { const card = e.t != null ? sprite(trap[1]) : e.c.startsWith('hire') ? plot(e.c).art : cardArt(e.c); sfx('whoosh'); await toss(card, 96 * Z, [[from, .6], [arc(from, to, 200), 1.3, 360], [to, .6, 720]], 720); shake(); boom(to, .6); }
    },
    async defuse(e) { const p = onMan(e.i); set(e); tokens(); sfx('bless'); toss(sprite('fx-bomb'), 80 * Z, [[p, 1], [[p[0] + 200 * Z, p[1] - 480 * Z], .6, 900, 0]], 900, 'ease-out'); await cheer(e.i, idol({ k: 'mazu' }, true), '炸彈丟掉了！'); },
    async slow(e) {
      if (e.n > 1) { await gaze(spotOf(e.i)); const p = [onMan(e.i)[0], onMan(e.i)[1] + 32 * Z]; await toss(sprite('fx-turtle'), 144 * Z, [[[front().W + 120, p[1]]], [[p[0] + 80, p[1]], 1, -4], [p, .8]], 1200, 'ease-out'); }
      set(e); tokens(); sfx('turtle'); await tell(name(e.i) + (e.n > 1 ? '接下來 ' + e.n + ' 回合' : '下回合') + '只能走 1 步', e.i);
    },
    async seal(e) {
      await gaze(spotOf(e.i)); const p = up(onMan(e.i), 24), { W } = front(); sfx('whoosh');
      sfx({ sleep: 'gas', seal: 'curse' }[e.how]);
      if (e.how === 'sleep') await toss(sprite('fx-gas'), 144 * Z, [[[p[0] - 40 * Z, -160], 1, -180], [p, 1.2, 0], [p, 1.4, 8, 0]], 760, 'ease-in');
      else await toss(sprite('fx-seal'), 128 * Z, [[[W + 80, p[1] - 200], 1.4, 720], [p, 1, 0], [p, .5, 0]], 640, 'ease-in');
      set(e); tokens(); shake(); if (e.how === 'sleep') sfx('snore'); await tell(name(e.i) + { seal: '被定住', sleep: '睡著了' }[e.how] + '，下回合動不了', e.i);
    },
    async skip(e) {
      sfx(e.how === 'sleep' ? 'snore' : 'curse'); say(name(e.i) + { seal: '被定住', sleep: '還在睡' }[e.how] + '，這回合跳過', e.i); await jolt(e.i, [0, -4, 4, -4, 4, 0].map(x => ({ transform: 'translateX(' + x + 'px)' })), 640); await wait(700);
      const p = up(onMan(e.i), 24); set(e); tokens(); if (e.how !== 'sleep') toss(sprite('fx-seal'), 64 * Z, [[p, 1], [[p[0] - 80, p[1] + 80], .8, -180, 0]], 600); await wait(500);
    },
    async bomb(e) {
      const src = e.from ?? e.by, p = view.players[e.i];
      if (src != null) {
        await gaze(p.pos); if (e.from != null) view.players[e.from].bomb = null; tokens(); sfx('whoosh');
        await toss(sprite('fx-bomb'), 112 * Z, [[onMan(src), .6], [arc(onMan(src), onMan(e.i), 200), 1.4, 540], [onMan(e.i), .6, 1080]], 800);
      }
      set(e); tokens(); sfx('fuse');
      await tell(e.from === null ? name(e.i) + '的卡片全變成炸彈，經過別人才能甩掉' : src != null ? '炸彈綁到' + name(e.i) + '身上！經過別人才能甩掉' : name(e.i) + '的炸彈剩 ' + e.n + ' 回合', e.i);
    },
    async boom(e) { await gaze(spotOf(e.i)); set(e); mood[e.i] = POSE.cry; tokens(); boom(onMan(e.i), 1.6); man(e.i)?.classList.add('burnt'); await tell('定時炸彈爆炸了！', e.i); },
    async lift(e) {
      const card = '<span class="pt-card-face">' + sprite('card-' + e.c) + '</span>', { W } = front(), thief = played === 'thief'; played = null;
      await gaze(spotOf(e.j)); const hand = add(thief ? folkArt('thief', true) : sprite('fx-hand'), 160 * Z), p = onMan(e.j), hold = [p[0] + 56 * Z, p[1]];
      await move(hand, [[[W + 120, p[1]]], [hold], [hold, .9]], 640, 'ease-out'); sfx('poof'); hand.insertAdjacentHTML('beforeend', '<span class="pt-loot">' + card + '</span>');
      await move(hand, [[hold, .9], [[W + 160, p[1] - 80]]], 480, 'ease-in'); hand.remove(); set(e); paint();
      await tell((thief ? '小偷幫' : '') + name(e.i) + '從' + name(e.j) + '身上摸走' + (e.i === ME || e.j === ME ? '「' + X.CARDS[e.c].n + '」' : '一張卡'), e.i);
    },
    async sweep(e) {
      const el = add(sprite('fx-robo'), 104 * Z); say('機器娃娃出動', e.i); sfx('robot');
      for (const t of e.ts) { await gaze(t); const p = onTile(t); await move(el, [[[p[0] - 160 * Z, p[1] - 80 * Z], .9], [p, 1]], 360); puff(p); sfx('hit'); X.replay(view, { ...e, ts: [t] }); board(); tokens(); await wait(120); }
      el.remove(); await tell('路上的東西全部踢光', e.i);
    },
    async bwei(e) {
      const { S, at: c, H } = front(), flat2 = { yes: [1, 0], laugh: [1, 1], no: [0, 0] }[e.r], a = [c[0] - S * .32, c[1]], b = [c[0] + S * .32, c[1] + 16], face = n => sprite(n ? 'fx-bwei1' : 'fx-bwei0');
      const [A, B] = flat2.map((n, k) => add(face(1 - n), S * .56)); $('.pt-fx').classList.add('on'); say(name(e.i) + '擲筊', e.i); sfx('whoosh');
      const fall = (el, q, dir) => move(el, [[[q[0], H + 80], .6], [[q[0], q[1] - S * .4], 1.2, 540 * dir], [q, 1, 720 * dir]], 900);
      setTimeout(() => { A.innerHTML = face(flat2[0]); B.innerHTML = face(flat2[1]); }, 640);
      await Promise.all([fall(A, a, 1), fall(B, b, -1)]); shake(); sfx('bwei'); speak('say-' + e.r);
      const words = document.createElement('div'), box = $('.pt-fx'); box?.style.setProperty('--x', c[0] + 'px'); box?.style.setProperty('--y', c[1] + 'px'); box?.style.setProperty('--s', S + 'px');
      words.className = 'pt-line'; words.innerHTML = caption({ yes: { title: '聖筊！', text: '神明說好，拿 ' + money(X.BWEI) }, laugh: { title: '笑筊', text: '神明在笑，送一張卡' }, no: { title: '陰筊', text: '神明說不要' } }[e.r]); box?.append(words);
      await wait(1900); A.remove(); B.remove(); words.remove(); box?.classList.remove('on');
    },
    async drop(e) {
      if (e.what === 'wisp') {
        await gaze(e.t); const a = floor(e.t), b = [a[0] - 72, a[1] - 8], el = cast(ghoul(e.i), 3, b, 136); man(e.i)?.classList.add('away'); sfx('ghost');
        const fire = cast(k => cel('fx-wisp', k), 1, up1(b, 64), 96); await move(fire, [[up1(b, 64), .2], [up1(a, 120), 1.4, 12], [a, 1]], 720); fire.remove();
        set(e); board(); await tell(name(e.i) + '在' + T[e.t].name + '放了鬼火', e.i); el.remove(); return man(e.i)?.classList.remove('away');
      }
      const card = e.what !== 'bowl';
      if (card) { await gaze(e.t); const q = onTile(e.t), a = onMan(e.i); sfx('whoosh'); await toss(sprite(dropFile(e.what)), 88 * Z, [[a, .4], [arc(a, q, 160), 1.6, 360], [up(q, -24), 1, 720]], 700); puff(up(q, -24)); sfx('poof'); }
      set(e); board(); await wait(card ? 500 : 100);
    },
    async trap(e) {
      if (e.what === 'wisp') {
        look(e.t); const a = floor(e.t), el = cast(k => cel('fx-wisp', k), e.safe ? 5 : 3, a, e.safe ? 96 : 200); set(e); board();
        if (e.safe) { sfx('bless'); await tell(name(e.i) + '有媽祖保佑，鬼火自己熄了', e.i); return el.remove(); }
        const run = cast(star(e.i, 'hit'), 2, a); mood[e.i] = POSE.cry; man(e.i)?.classList.add('away'); sfx('evil'); shake(); say('鬼火！' + name(e.i) + '嚇到腿軟', e.i);
        await Promise.all([move(el, [[a, .3], [up1(a, 40), 1.4], [up1(a, 24), 1.2]], 480, 'ease-out'), shiver(run, a, 960)]);
        el.remove(); run.remove(); return man(e.i)?.classList.remove('away');
      }
      mood[e.i] = POSE.cry; hud(); sfx({ pit: 'fall', bowl: 'slip', mine: 'mine' }[e.what] || 'hit'); look(e.t);
      if (e.plow) {
        set(e); board(); sfx('hit');
        const el = cast(spotlight(2), 0, floor(e.t), 216);
        man(e.i)?.classList.add('away'); if (wild) wild.el.style.visibility = 'hidden';
        try { dust(M.at[e.t], true); shake(); say('野豬開路！', e.i); await wait(960); }
        finally { el.remove(); if (wild) wild.el.style.visibility = ''; else man(e.i)?.classList.remove('away'); }
        return;
      }
      if (e.what === 'bowl') {
        set(e); board(); preloadScenes([sceneFile('skid', view.players[e.i].c)]);
        say('踩到' + (e.by === e.i ? '自己' : name(e.by)) + '的豆花' + (view.drops[e.t] ? '，還剩一碗！' : '！'), e.i);
        return wait(320);
      }
      const who = e.by === e.i ? '自己' : name(e.by), text = name(e.i) + { pit: '掉進' + who + '挖的坑', cone: '撞上' + who + '的路障，停下來', mine: '踩到' + who + '埋的地雷' }[e.what];
      say(text, e.i); if (e.what === 'mine') boom(onTile(e.t), 1.4);
      await jolt(e.i, e.what === 'pit' ? [{}, { transform: 'translateY(-32px)' }, { transform: 'translateY(56px) scale(.6)', opacity: 0 }, { transform: 'translateY(56px) scale(.6)', opacity: 0 }, { transform: 'translateY(-16px)' }, {}]
        : e.what === 'mine' ? TUMBLE
        : [{}, { transform: 'translateX(24px) rotate(16deg)' }, { transform: 'translateX(-8px) rotate(-8deg)' }, {}], 900);
      if (e.what === 'mine') man(e.i)?.classList.add('burnt');
      if (e.what === 'cone') { const q = onTile(e.t); toss(sprite('fx-cone'), 72 * Z, [[q, 1], [[q[0] + 200, q[1] - 200], 1.4, 720, 0]], 700); }
      set(e); board(); await wait(read(text) - 500);
    },

    async flip(e) { await gaze(spotOf(e.i)); const p = onMan(e.i), h = up(p, 88); sfx('whoosh'); set(e); await toss(sprite('fx-uturn'), 112 * Z, [[h, .2], [h, 1.1, -360], [h, 1, -720], [h, .8, -720, 0]], 1100, 'ease-out'); tokens(); await tell(name(e.i) + '下次擲骰要倒著走', e.i); },
    async dream(e) {   // 剛中招，或夢遊的人輪到自己
      await gaze(spotOf(e.i)); set(e); tokens(); sfx('snore');
      if (e.by == null) return tell(name(e.i) + '閉著眼睛走路', e.i);
      const p = up(onMan(e.i), 56); speak('say-dream'); await toss(sprite('fx-moon'), 96 * Z, [[up(p, 320), 1.4, -40], [p, 1, 0], [p, 1.1, 8], [p, 1, 0]], 800, 'ease-in'); await tell(name(e.i) + '夢遊 ' + e.n + ' 回合，自己亂走', e.i);
    },
    async pact(e) { set(e); await visit({ a: sprite('fx-pact'), title: name(e.i) + '和' + name(e.j) + '結盟', text: '到第 ' + e.until + ' 輪為止，互相不收過路費', tone: 'good', sound: 'bless', clip: 'say-pact' }); },
    async betray(e) { set(e); await visit({ a: sprite('fx-pact'), title: name(e.i) + '翻臉了！', text: '跟' + name(e.j) + '的同盟破局', tone: 'bad', sound: 'gasp', clip: 'say-betray', hit: p => boom(p, .8) }); },
    async avenge(e) { set(e); hud(); await visit({ a: sprite('fx-fist'), from: onMan(e.i), to: onMan(e.j), title: name(e.i) + '以牙還牙', text: '「' + plot(e.c).n + '」也輪到' + name(e.j) + '嘗嘗看', tone: 'good', sound: 'hit', clip: 'say-avenge', hit: shake }); },
    async pardon(e) { set(e); hud(); sfx('shield'); await cheer(e.i, sprite('fx-key'), '免罪！', 1500); },
    async rewind(e) {
      const { at: c, S } = front(), el = add(sprite('fx-clock'), S); say(''); $('.pt-fx').classList.add('on'); sfx('rewind'); speak('say-rewind');
      await move(el, [[c, .2, 0], [c, 1, -720], [c, 1.1, -1800]], 1800, 'ease-in'); flash(); el.remove(); $('.pt-fx')?.classList.remove('on');
      set(e); mood = []; paint(); look(spotOf(e.i)); await tell('全場回到上一輪開始的樣子', e.i);
    },
    async boost(e) { set(e); if (!e.n) return; hud(); sfx('injection'); await cheer(e.i, sprite('svc-shot'), '下回合骰子變多！', 1500); },
    async cure(e) { set(e); paint(); puff(onMan(e.i)); sfx('bless'); await cheer(e.i, sprite('svc-check'), '毛病全好了', 1400); },

    // ----- 地圖、事件、對決 -----
    async open(e) { set(e); paint(); await visit({ a: GIFT, from: onTile(e.t), title: name(e.i) + '搶到大紅包', text: '拿 ' + money(X.GIFT), tone: 'good', sound: 'crackers', clip: 'say-gift', hit: p => coins(p, null, 16) }); },
    async gift(e) { set(e); paint(); pop(e.t); await wait(300); },
    // 進店：自己進去就直接看到老闆（panel 的 room），別人進去看一眼他走進哪裡
    async spot(e) {
      if (e.id === 'court') {
        prepareCourt();
        sfx('gavel'); say('');
        await cut({ art: '<span class="pt-judge-cut">' + judgeArt(e.i, false, 'pt-face pt-judge-enter') + sprite('fx-gavel', 'pt-court-gavel') + '</span>', title: name(e.i) + '換上法袍開庭！', quote: '開庭！今天誰要當被告？', tone: 'spot' }, 2200);
        return;
      }
      const x = X.SPOTS[e.id], mine = e.i === ME && s.ask.k === 'spot' && s.ask.i === ME; sfx(e.id === 'mazu' ? 'temple' : e.id === 'hsr' ? 'train' : 'door'); say('');
      if (mine) return speak('spot-' + e.id);
      const place = e.id === 'shop' ? folkArt('dealer', true) : img(art(e.t), 'pt-place');
      await cut({ art: place + chest(e.i, 'pt-face', POSE.joy), title: name(e.i) + '走進' + (e.id === 'shop' ? '黑市' : T[e.t].name), quote: x.q, tone: 'spot', clip: 'spot-' + e.id }, read(T[e.t].name + x.q, 2200));
    },
    async deal(e) {   // 別人買了哪張卡不講破，用出來才知道
      const x = X.SPOTS[e.id].picks?.find(y => y.k === e.who), me = name(e.i); if (e.id === 'arena' || ['flat', 'spike'].includes(e.who)) return wait(200);   // 接下來就演怎麼整，不用先報一次
      sfx(x && !x.fee ? 'shop' : 'cash'); if (e.i === ME) return wait(200);
      if (!x) return tell(me + '買了一張卡', e.i);
      await visit({ a: sprite(x.art), size: .8, to: e.to != null ? onMan(e.to) : onMan(e.i), title: me + '：' + x.n, text: e.to != null ? '對象是' + name(e.to) : x.d, tone: e.to === ME ? 'bad' : 'good', sound: 'pick', ms: 1700 });
    },
    async balloon(e) { await throwDice([e.n], e.n, e.i); sfx('firework'); await tell(name(e.i) + '射中 ' + e.n + ' 顆氣球', e.i); },
    async ring(e) {   // 套圈圈：我自己丟的從按下去的位置落下，別人丟的先看他瞄一趟
      const box = stall({ k: 'ring', row: e.row }), hoop = box.querySelector('.hoop'), won = e.at % 2 && box.children[e.at >> 1], x = n => n * 100 + '%';
      if (e.i !== ME) { say(name(e.i) + '在瞄準', e.i); hoop.animate([{ translate: x(0) }, { translate: x(8), offset: .6 }, { translate: x(e.at) }], { duration: 1500, fill: 'forwards' }); await wait(1500); }
      hoop.style.translate = x(e.at); sfx('whoosh');
      hoop.animate(won ? [{ translate: x(e.at) + ' 0' }, { translate: x(e.at) + ' -40%', offset: .3 }, { translate: x(e.at) + ' 190%' }] : [{ translate: x(e.at) + ' 0' }, { translate: x(e.at) + ' 240%', offset: .6 }, { translate: x(e.at + (e.at > 4 ? .8 : -.8)) + ' 260%', rotate: '80deg', opacity: 0 }], { duration: 480, easing: 'ease-in', fill: 'forwards' });
      await wait(480); if (won) { won.classList.add('won'); sfx('win'); flash(); } else sfx('bounce');
      await tell(name(e.i) + (won ? '套中' + PRIZE[e.what].join(' ') + '！' : '差一點，沒套中'), e.i);
    },
    async fish(e) {   // 撈金魚：n 是撈完以後有幾條
      const n = e.torn ? e.n : e.n - 1, box = stall({ k: 'fish', n }), fish = box.querySelector('.next'), net = box.querySelector('.net'), a = net.getBoundingClientRect(), b = fish.getBoundingClientRect(), to = [b.left + b.width / 2 - a.left - a.width * .4, b.top + b.height / 2 - a.top - a.height * .36].map(v => v + 'px').join(' ');
      net.style.animation = 'none'; net.animate([{ translate: '0 0' }, { translate: to }], { duration: 480, easing: 'ease-in-out', fill: 'forwards' }); await wait(480); sfx('water');
      if (e.torn) {
        net.innerHTML = sprite('fair-torn'); shake(); fish.animate([{ scale: 1 }, { translate: '40px -80px', scale: 1.3, offset: .3 }, { translate: '160px 240px', opacity: 0 }], { duration: 800, fill: 'forwards' }); await wait(400); sfx('lose');
        return tell(name(e.i) + '的紙網破了' + (e.pot ? '，' + money(e.pot) + ' 全部放生' : ''), e.i);
      }
      for (const el of [fish, net]) el.animate({ translate: (el === net ? to : '0 0') .split(' ')[0] + ' -' + (el === net ? 240 - parseFloat(to.split(' ')[1]) : 240) + 'px' }, { duration: 560, easing: 'ease-out', fill: 'forwards' });
      await wait(320); sfx('coin'); await tell(name(e.i) + '撈到第 ' + e.n + ' 條，總共 ' + money(e.pot), e.i);
    },
    async event(e) { sfx('poof'); say(name(e.i) + '翻到「' + e.n + '」', e.i); await cut({ look: 'news', head: e.type === 'fate' ? '命運籤' : '機會券', art: img('rich/' + X.evArt(e.type, X.EVENTS[e.type].findIndex(x => x[0] === e.n)) + '.webp'), title: e.n, text: e.d, tone: e.type }, read(e.n + e.d, 3200)); await ACTS[e.n]?.(e); },
    // 突發新聞：先播報，蓋著的時候把地圖換成全圖，再看哪裡遭殃
    async news(e) {
      if (e.round !== view.round) await newRound(e.round);
      say(''); sfx('gong');
      const card = cut({ look: 'news', head: '突發新聞', art: img('rich/ev-' + e.id + '.webp'), title: e.n, text: e.d, tone: 'live', clip: 'news-' + e.id }, read(e.n + e.d, 3200));
      if (['quake', 'crowd'].includes(e.id)) await overview();
      await card; set(e); sky(e.id); sfx(SKY[e.id]); paint(); if (SWAY[e.id]) view.players.forEach(q => jolt(q.i, SWAY[e.id], 1100));
      if (e.id === 'crowd') { const { W, H, S } = front(); sfx('car'); await toss(sprite('fx-bus'), S, [[[W + S, H * .56]], [[-S, H * .56]]], 2400, 'linear'); } else await wait(1200);
    },
    async virtue(e) { set(e); paint(); sfx('bless'); await cheer(e.i, sprite('grace-mazu'), '功德 +1', 1400); },
    async hands(e) { sfx('shuffle'); await overview(); X.live(view).forEach((p, k, all) => { const a = onMan(p.i), b = onMan(all[(k + 1) % all.length].i); toss(sprite('card-' + (p.cards[0] || 'steal'), 'card'), 72 * Z, [[a, .6], [arc(a, b), 1.2, 180], [b, .6, 360]], 900); }); await wait(960); set(e); paint(); await tell('手牌全部換人', null); },
    async boil(e) { set(e); paint(); sfx('evil'); shake(); await tell('大家怒氣都滿了，誰先放大招？', null); },
    async drain(e) { set(e); board(); hud(); },
    async hot(e) { sky('crowd'); set(e); paint(); await tell('這一輪過路費加一份底租', null); },
    async clear(e) { sfx('storm'); shake(); set(e); paint(); await wait(640); },
    async swap(e) {
      const all = view.players.filter(q => e.at[q.i] !== q.pos).map(q => q.i); sky(); set(e); tokens(); look(spotOf(view.turn)); sfx('fall');
      all.forEach(i => jolt(i, FALLEN, 800)); await wait(520); shake(); sfx('hit'); await tell('大家換位置', null);
    },
    async ult(e) {
      const p = view.players[e.i], c = p.c, k = skillOf(c), combo = X.combo(p);
      played = 'ult'; set(e); hud();
      if (c === 'wen' || c === 'qi') {
        sfx('win'); say('');
        const art = '<span class="pt-hosting">' + spotlight(c === 'wen' ? 0 : 1) + '</span>';
        return showcase({ art, title: combo?.n || k.n, text: X.role(p).ult, quote: k.q, clip: c === 'qi' ? 'ult-qi' : null, tone: 'ult pt-concert' });
      }
      if (combo) await duo(e.i, true);
      else { sfx('win'); say(''); await showcase({ art: powerIcon(c, 'pt-power') + (c === 'niu' && rited(p) ? '<span class="pt-doll pt-face" style="background:none">' + reel('booze-niu', 0) + '</span>' : body(e.i, 'pt-face', POSE.mad)), title: k.n, text: X.ROLES[c].ult, quote: k.q, clip: 'ult-' + c, tone: 'ult' }); }
      if (c === 'niu') await toast(e.i);
    },
    async duel(e) { sfx('gong'); if (!e.dice) speak('say-duel'); say(''); arena({ a: e.a, b: e.b, title: e.dice ? '比大小！' : '猜拳對決！', text: '賭' + T[e.t].name }); await wait(e.a === ME ? 900 : 1800); },
    async trial(e) {
      sfx('gavel'); say('');
      await courtAct(e);
      const info = caseFor(e);
      arena({ a: e.a, b: e.b, court: e, title: '開庭審判！', text: '【' + info.n + '】→ ' + COURT_DESTS[e.dest], shout: info.reply });
      await wait(880);
    },
    async verdict(e) {
      say('');
      if (e.outcome === 'acquit') {
        sfx('gavel');
        const foe = e.to != null ? '<span class="pt-acquit-foe">' + chest(e.to, 'pt-face', POSE.stand) + '<b class="pt-huh">？？？</b></span>' : '';
        await cut({ art: '<span class="pt-judge-cut">' + judgeArt(e.i, false, 'pt-face') + sprite('fx-gavel', 'pt-court-gavel') + foe + '</span>', title: '無罪釋放', tone: 'good' }, 2000);
        return;
      }
      if (e.outcome === 'blocked') { sfx('shield'); say(name(e.to) + (e.by === 'pardon' ? '亮出免罪卡，當庭釋放！' : '有媽祖保佑，當庭釋放！'), e.to); await wait(2200); return; }
      if (e.outcome === 'appeal') { sfx('win'); return; }
      if (e.declined) { arena(null); say(name(e.to) + '不上訴', e.to); await wait(640); }
    },
    async bet() { },
    async rps(e) {
      say(''); if (e.dice) await firstThrow(e); else sfx('scissors');
      if (e.court) {
        arena({ a: e.a, b: e.b, x: e.x, y: e.y, win: e.win, court: e.court, wigFly: e.win === e.b, title: e.win == null ? '平手，再比一次' : e.rehearFail ? '再平手，上訴駁回' : e.charm ? '琪琪：平手算' + name(e.win) + '贏！' : e.win === e.b ? '上訴成功！' : '上訴駁回！', charm: e.charm });
        if (e.win != null) {
          react(e.win, true, $('.pt-arena .won .pt-bust,.pt-arena .won .pt-judge-art'));
          react(e.win === e.a ? e.b : e.a, false, $('.pt-arena .lost .pt-bust,.pt-arena .lost .pt-judge-art'));
        }
        await wait(e.win == null ? 1200 : 1440); return;
      }
      arena({ a: e.a, b: e.b, x: e.x, y: e.y, win: e.win, title: e.win == null ? '平手，再來' : e.charm ? '琪琪：平手算' + name(e.win) + '贏！' : name(e.win) + '贏了', charm: e.charm });
      if (e.win != null) {
        react(e.win, true, $('.pt-arena .won .pt-bust'));
        react(e.win === e.a ? e.b : e.a, false, $('.pt-arena .lost .pt-bust'));
      }
      await wait(2200);
    },
    async more(e) { arena({ ...foe, title: '再賭一把！', text: name(e.i) + '賭整棟房子' }); sfx('gong'); speak('say-more'); await wait(1500); },
    async stop(e) { await tell(name(e.i) + (e.only ? '贏了，過路費免付' : '見好就收'), e.i); },
    async over() { },
  };
  // 擲骰子比大小：先看左邊擲多少，再換右邊
  const pips = d => d[0] + d[1];
  async function firstThrow(e) {   // e.a 永遠是玩家
    sfx('roll'); arena({ a: e.a, b: e.b, saint: e.saint, court: e.court, x: e.x, title: name(e.a) + '擲出 ' + pips(e.x) + ' 點' }); await wait(1300); sfx('roll');
  }
  // 對決畫面：猜拳、擲骰子從頭到尾都在這一層，選拳的按鈕疊在上面
  let foe = null;   // 這場對決的雙方
  function arena(o) {
    const el = $('.pt-arena'); if (!el) return;
    if (!o) { stopCourtClock(); el.classList.remove('on', 'court'); return; }
    foe = { a: o.a, b: o.b };
    const isCourt = !!o.court, exhibit = isCourt && o.x == null && caseFor(o.court, o.b);
    el.classList.toggle('court', isCourt);
    const side = (i, h, cls) => {
      const won = o.win === i, lost = o.win != null && !won, holy = i === 'g' && X.god(o.saint);   // 群魔亂舞：對面是神明
      const artHtml = isCourt && cls === 'a' ? judgeArt(i, !!o.wigFly) + (o.win === i ? sprite('fx-gavel', 'pt-gavel-win') : '') : exhibit ? courtHero(exhibit, 'pt-exhibit', chest(i)) : holy ? guise(X.idol(o.saint) + (won ? '2' : ''), holy.n, 'pt-bust') : chest(i, '', won ? POSE.joy : lost ? POSE.cry : POSE.stand);
      const role = isCourt ? '<em class="pt-role-tag' + (cls === 'b' ? ' foe' : '') + '">' + (cls === 'a' ? '審判長' : '被告') + '</em>' : '';
      const q = cls === 'b' && o.shout ? '<q>' + o.shout + '</q>' : o.talk?.[i] != null ? '<q>我這把出' + X.HANDS[o.talk[i]] + '，信不信？</q>' : '';
      return '<div class="pt-side-' + cls + (won ? ' won' : lost ? ' lost' : '') + '" style="--player:' + (holy ? '#c46200' : colors[i]) + '">' + role + artHtml + '<b class="pt-name">' + (holy ? holy.n : nick(i)) + '</b>' +
        (o.charm && won ? '<span class="pt-charm">' + hatch('qi') + '</span>' : '') + (h == null ? q : Array.isArray(h) ? '<span class="pt-fist pt-throw">' + h.map(n => '<i class="pt-die" style="background-position:' + cellOf(n - 1) + '"></i>').join('') + '<b>' + pips(h) + '</b></span>' : ui(HANDART[h], 'pt-fist')) + '</div>';
    };
    el.innerHTML = side(o.a, o.x, 'a') + side(o.b, o.y, 'b') + ui('vs', 'pt-vs') + '<div class="pt-duel-title"><strong>' + o.title + '</strong>' + (o.text ? '<p>' + o.text + '</p>' : '') + '</div>';
    if (exhibit) showFilms(el);
    el.classList.add('on');
  }
  const board4 = () => X.rank({ ...s, players: view.players, lots: view.lots });
  async function newRound(n) {
    const { goal, yield: quit } = X.MODES[view.mode], { last } = view;
    if (last ? n === Math.floor(last / 2) + 1 : n % 5 === 1) {   // 不限輪數的，每五輪看一次排名
      const top = board4(), max = Math.max(...top.map(r => r.total));
      sfx('gong');
      await cut({ look: 'ranks', clip: last ? 'say-half' : '', art: '<div class="pt-ranking"><h2>' + (last ? '中場排名' : '目前排名') + (view.mode === 'team' ? '<small>' + score(view, '<br>') + '</small>' : '') + '</h2><div>' + top.map((r, k) => '<section style="--k:' + k + ';--player:' + colors[r.i] + '"><em>' + (k ? k + 1 : ui('crown')) + '</em>' + chest(r.i, '', k === 0 ? POSE.joy : k === top.length - 1 ? POSE.cry : POSE.stand) + '<b>' + nick(r.i) + '</b><i style="--h:' + Math.round(r.total / max * 100) + '%"></i><strong>' + money(r.total) + '</strong><small>' + view.lots.filter(l => l.owner === r.i).length + ' 棟房子</small></section>').join('') + '</div></div>' }, 3000);
    } else if (n === last - 1) { sfx('gong'); await cut({ art: ui('cal', 'pt-place'), title: '最後兩輪！', clip: 'say-last', tone: 'ult' }, 1700); }
    view.round = n; board();
    const rate = Math.round(X.hike(view) * X.crowd(view) * 100) / 100, [top] = board4();
    await tell('第 ' + n + ' 輪' + (rate > 1 ? '，過路費 ×' + rate : '') + (n === quit ? '，撐不下去的人可以投降了' : goal ? '，' + name(top.i) + '離目標還差 ' + money(Math.max(0, goal - top.total)) : view.wolf && n === X.START_SUE ? '，可以開始告人了' : ''), null);
  }

  // ===== 畫面 =====
  // 一格分兩層：躺在地上的地磚（tile），跟立在路邊的房子、地標、圖示（stand）
  function preview(a) {
    const lots = s.lots.slice();
    lots[a.t] = { ...lots[a.t], owner: ME, lv: a.lv + 1 };
    return { ...s, lots };
  }
  const state = t => {
    const l = view.lots[t], own = l.owner != null, fee = own ? X.rent(view, t) : 0;
    const offer = !busy && s.ask.k === 'lot' && s.ask.i === ME && (t === s.ask.t || (!s.ask.lv && X.linked(s, s.ask.t, ME).includes(t)));
    return { l, own, fee, offer, on: offer || !!aim?.tiles.includes(t), shut: own && l.shut >= view.round, hot: own && l.haunt == null && fee > X.TOLL[T[t].tier][l.lv], foot: own ? l.haunt != null ? '鬧鬼' : l.shut >= view.round ? closed(l) : (l.wrap?.seal ? '封 ' : '') + money(fee) : T[t].kind === 'lot' ? money(X.cost(t, 0)) : '' };
  };
  const paintOf = l => (l.owner != null ? '--player:' + colors[l.owner] + ';' : '') + (l.wrap ? '--film:' + colors[l.wrap.by] + ';' : '');
  // 走路的格子畫在路面上，路邊圍起來的地（i）才能蓋房子。顏色只代表一件事：這是誰的；沒有主人就沒有顏色
  function tile(t) {
    const marks = aim?.tiles.length ? contents(t) : '';
    const x = T[t], { l, own, on, foot } = state(t), side = [0, 1].map(k => (M.plot[t][k] - M.at[t][k]) * CELL);
    const cls = ['tile', 'pt-' + x.kind, own ? 'owned' : '', l.wrap ? 'wrapped' : '', on ? 'aim' : '', aim?.hit?.includes(t) ? 'picked' : '', view.players[view.turn].pos === t ? 'here' : ''].filter(Boolean).join(' ');
    return '<button data-key="town:' + t + '" class="' + cls + '" style="' + square(M.at[t], 128) + paintOf(l) +
      '" aria-label="' + x.name + (marks ? '，' + marks : '') + (own ? '，' + name(l.owner) + '的' + X.HOUSE[l.lv] + '，過路費 ' + foot : foot ? '，空地 ' + foot : '') + '">' + (x.kind === 'lot' ? '<i style="left:' + side[0] + 'px;top:' + side[1] + 'px"></i>' : '') + '</button>';
  }
  const SIGN = { 1: [32.7, 42.7, 21.6], 2: [46.7, 13.2, 24.7], 3: [38.6, 45.8, 22.3] };   // 房子上的圓招牌：中心橫、直、直徑（百分比），貼上地主的臉
  const owner = l => { const [x, y, d] = SIGN[l.lv]; return '<i class="pt-owner" style="left:' + x + '%;top:' + y + '%;width:' + d + '%;background-image:' + pic('bust-' + view.players[l.owner].c) + '"></i>'; };
  const house = l => 'rich/home' + l.lv + 'b' + (l.wrap && !l.wrap.seal ? 'w' : '') + '.webp';   // 被小昕包膜的房子整棟都是膜
  const dropNames = { bowl: '豆花', pit: '坑', cone: '路障', mine: '地雷', wisp: '鬼火', ...Object.fromEntries(Object.entries(X.LURES).map(([k, x]) => [k, x.n])) };
  const dropFile = k => X.LURES[k] ? 'lure-' + k : { cone: 'fx-cone', mine: 'fx-mine' }[k] || k;
  const dropArt = d => d.k === 'wisp' ? cel('fx-wisp', 0, 2, 'pt-drop pt-wisp') : img('rich/' + dropFile(d.k) + '.webp', 'pt-drop' + (d.k === 'farmer' ? ' tall' : ''), dropNames[d.k]);
  function stand(t) {
    const x = T[t], { l, own, on, hot, shut, foot, offer } = state(t), d = view.drops[t], built = !!x.art, at = built ? M.plot[t] : M.at[t];
    const due = own && owes(view.players[ME], t);
    const predicted = offer && own && !shut ? '過路費 ' + money(X.rent(preview(s.ask), t)) : '';
    const danger = due && due.fee >= Math.min(1000, view.players[ME].cash / 2);
    const cls = ['pt-stand', 'pt-' + x.kind, own ? 'owned lv' + l.lv : '', l.wrap ? 'wrapped' : '', hot ? 'hot2' : '', on ? 'aim' : '', shut && l.wet === l.shut ? 'wet' : '', l.haunt != null ? 'spooked' : ''].filter(Boolean).join(' ');
    return '<div aria-hidden="true">' +
      '<span class="' + cls + '" data-key="town:' + t + '" style="' + pin(at, built ? 72 : 16) + depth(at) + paintOf(l) + '">' + img(own ? house(l) : x.kind === 'lot' ? 'rich/plot.webp' : art(t), 'pt-build b-' + (own ? 'home' : x.kind === 'lot' ? 'plot' : x.art || x.kind)) + (x.kind === 'lot' && !own ? img(art(t), 'pt-mark') : '') + (own ? owner(l) : '') + (l.mart ? sprite('fx-mart', 'pt-sign') : '') + (shut && l.wet !== l.shut || l.wrap?.seal ? sprite('fx-tape', 'pt-tape') : '') + (l.haunt != null ? [0, 1].map(k => cel('fx-haunt', (t + k * 2) % 6, 2, 'pt-imp n' + k)).join('') : '') + (x.id === 'spring' ? '<b class="pt-pot">獎金池 ' + money(view.pot) + '</b>' : x.id === 'merit' ? '<b class="pt-pot">香油錢 ' + money(view.alms) + '</b>' : '') + '</span>' +
      (own ? '<span class="pt-chip ' + cls + (danger ? ' danger' : '') + '" style="' + pin(at, 84) + paintOf(l) + '"><b>' + (l.owner + 1) + '</b>' + (predicted || (danger ? money(due.fee) : foot)) + '</span>' : '') +   // 有主人的只掛過路費，地名點一下或長按再看
      (reds().includes(t) ? '<span class="pt-prop" style="' + spot(t) + '">' + GIFT + '</span>' : '') +
      (d ? '<span class="pt-prop" style="' + pin(M.at[t], 20) + depth(M.at[t], 2) + '">' + dropArt(d) + (d.count > 1 ? '<b class="pt-stack">×' + d.count + '</b>' : '') + '</span>' : '') + '</div>';
  }
  // 選格與落點提示共用同一份路面資訊。房子的標記跟著建地，物件跟著道路。
  function landmarks(t) {
    const d = view.drops[t], here = x => x.t === t, marks = [];
    if (reds().includes(t)) marks.push(['大紅包 ' + money(X.GIFT), GIFT, 'gift']);
    if (d) marks.push([dropNames[d.k] + (d.count > 1 ? '×' + d.count : ''), dropArt(d), 'trap']);
    if (view.lots[t].haunt != null) marks.push(['鬧鬼', glyph('house', 'pt-cel'), 'bad']);
    if (view.hunt?.t === t) marks.push(['窮神', idol({ k: 'poor', f: view.hunt.f }), 'bad']);
    for (const r of view.roam.filter(here)) marks.push(['搭檔球', pod(r.c), 'ball']);
    for (const g of view.gods.filter(here)) marks.push([X.god(g).n, idol(g), X.god(g).bad ? 'bad' : 'good']);
    for (const f of view.folk.filter(here)) marks.push([X.FOLKS[f.k].n, folkArt(f.k), 'folk']);
    return marks;
  }
  const contents = t => landmarks(t).map(m => m[0]).join('、');
  function sign(t) {
    const l = view.lots[t], lot = T[t].kind === 'lot', own = l.owner != null;
    const pos = at => { const [x, y] = flat(at); return '--x:' + x + ';--y:' + y + ';'; };
    if (aim?.tiles.length) {
      const on = aim.tiles.includes(t), now = aim.at === t, key = ' data-key="town:' + t + '"';
      const tag = own ? '<b>' + (l.owner + 1) + '</b><span>' + name(l.owner) + '</span>' : T[t].name;
      const items = landmarks(t).map(([n, art, kind]) => '<i class="' + kind + '">' + art + '<span>' + n + '</span></i>').join('');
      const house = own || on && (lot || !items && aim.tiles.length < 13)
        ? '<strong class="pt-address ' + (own ? 'owned' : 'vacant') + '" style="' + pos(lot ? M.plot[t] : M.at[t]) + paintOf(l) + '">' + tag + '</strong>' : '';
      return '<div' + key + ' class="pt-pin' + (on ? ' aim' : '') + (now ? ' now' : '') + '">' + house +
        (items || now ? '<div class="pt-roadmark" style="' + pos(M.at[t]) + '">' + items + '</div>' : '') + '</div>';
    }
    return lot ? '<b data-key="town:' + t + '" class="' + (own ? 'owned' : '') + '" style="' + pos(M.plot[t]) + paintOf(l) + '">' + T[t].name + '</b>' : '<b hidden></b>';
  }
  // 縮小時相鄰的房子和路面物件可能比一枚座號還近。先固定路面，再找離原位最近的空位。
  function arrangePins() {
    const layer = $('.pt-names'), pins = [...layer.querySelectorAll('.pt-roadmark:not(:empty),.pt-address')];
    const width = layer.clientWidth, height = layer.clientHeight, used = [];
    const boxes = pins.map(el => ({ el, x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }));
    boxes.sort((a, b) => Number(a.el.matches('.pt-address')) - Number(b.el.matches('.pt-address')));
    for (const { el, x, y, w, h } of boxes) {
      if (!w) continue;
      let dx = 0, dy = 0;
      const free = (a, b) => a >= w/2 && a <= width - w/2 && b >= h/2 && b <= height - h/2 &&
        used.every(o => Math.abs(a - o.x) >= (w + o.w)/2 + 2 || Math.abs(b - o.y) >= (h + o.h)/2 + 2);
      if (!free(x, y)) {
        search: for (let r = 4; r <= 64; r += 4) {
          for (const [a, b] of [[0,-r],[0,r],[-r,0],[r,0],[-r,-r],[r,-r],[-r,r],[r,r]]) {
            if (free(x + a, y + b)) { dx = a; dy = b; break search; }
          }
        }
      }
      used.push({ x: x + dx, y: y + dy, w, h });
      el.style.translate = dx || dy ? dx + 'px ' + dy + 'px' : '';
      el.style.setProperty('--line', Math.hypot(dx, dy) + 'px');
      el.style.setProperty('--angle', Math.atan2(-dy, -dx) + 'rad');
    }
  }
  // 連線：隔壁也是同一個人的，兩棟房子中間的路就鋪上他的顏色。大地圖、小地圖畫的是同一份
  const wires = wide => M.links.map(l => { const a = view.lots[l[0]].owner; return a == null || a !== view.lots[l.at(-1)].owner ? '' : [['#fff', 1.6], [colors[a], 1]].map(([c, k]) => '<path d="M' + [M.plot[l[0]], ...l.map(t => M.at[t]), M.plot[l.at(-1)]].map(p => p.map(n => n * CELL).join(' ')).join('L') + '" stroke="' + c + '" stroke-width="' + wide * k + '"/>').join(''); }).join('');
  // 連線的房子，兩頭的路邊轉角各立一盞路燈，旗子是地主的顏色
  const lamps = () => M.links.flatMap(l => { const o = view.lots[l[0]].owner; return o == null || o !== view.lots[l.at(-1)].owner ? [] : [[l[0], l[1]], [l.at(-1), l.at(-2)]].map(([t, n]) => { const at = M.at[t].map((v, k) => v + (Math.round(M.plot[t][k] - v) + M.at[n][k] - v) / 2); return '<span class="pt-lamp" style="' + pin(at, 0) + depth(at) + '--player:' + colors[o] + '">' + sprite('fx-lamp') + '<i></i></span>'; }); }).join('');
  // 只換有變的格子，圖片不會閃
  let drawn = [[], [], []], wired = '', left = null;
  function board() {
    if (!$('.pt-floor')) return;
    ['.pt-floor', '.pt-stands', '.pt-names'].forEach((q, k) => {
      const el = $(q), now = T.map((_, t) => [tile, stand, sign][k](t));
      if (el.children.length !== now.length) el.innerHTML = now.join('');
      else now.forEach((h, t) => { if (h !== drawn[k][t]) el.children[t].outerHTML = h; });
      drawn[k] = now;
    });
    if (aim?.tiles.length) {
      arrangePins();
      const gifts = reds().filter(t => t != null && aim.tiles.includes(t));
      const keys = $('.pt-map-key');
      keys.innerHTML = '<div>屋主' + X.live(view).map(p => '<span style="--player:' + colors[p.i] + '">' + (p.i + 1) + ' ' + name(p.i) + '</span>').join('') + '</div>' +
        (gifts.length ? '<div>' + gifts.map(t => '<button class="pt-jump" data-key="town:' + t + '" aria-pressed="' + (aim.at === t) + '">' + GIFT + T[t].name + ' ' + money(X.GIFT) + '</button>').join('') + '</div>' : '');
    } else if ($('.pt-map-key').firstChild) $('.pt-map-key').replaceChildren();
    const w = wires(32); if (wired !== w) { wired = w; $('.pt-links').innerHTML = w; $('.pt-lamps').innerHTML = lamps(); }
    const day = $('.pt-day'), page = ui('cal') + '<b>' + view.round + (view.last ? '<small>/' + view.last + '</small>' : '') + '</b>';   // 不限輪數的玩法只寫第幾輪
    const note = view.mins ? view.last ? '最後一輪' : '剩 ' + spare() + ' 分' : view.mode === 'team' ? (([a, b]) => a === b ? '平手' : TEAM[+(b > a)] + '領先')(X.sides(view)) : view.wolf ? '筆記本' : view.mode === 'knock' ? view.gate == null ? '破產變鬼' : '普渡金 ' + money(X.dues(view)) : { quick: '比總資產', goal: '搶先一萬', bust: '有人破產', yield: '有人投降' }[view.mode], html = page + '<span' + (view.mins && (view.last || spare() <= 3) || view.gate != null ? ' class="hot"' : '') + '>' + note + '</span>';
    if (view.wolf) { day.dataset.key = 'case'; day.setAttribute('role', 'button'); day.setAttribute('aria-label', '第 ' + view.round + ' 輪，打開筆記本'); }
    if (day.dataset.n !== html) { day.dataset.n = html; day.innerHTML = html; }
    mini();
  }
  // 角落的小地圖：底圖就是大地圖縮小，上面只畫路、有主人的地、連線、人（自己最大、有白圈）、窮神（紫）和大紅包（紅）
  const LANE = T.flatMap((_, t) => (t === M.FORK ? [0, 1] : [0]).map(w => 'M' + M.at[t].map(n => n * CELL).join(' ') + 'L' + M.at[M.next(t, w)].map(n => n * CELL).join(' '))).join('');
  function mini() {
    const el = $('.pt-mini'); if (!el) return;
    const dot = (t, size, color, line) => { const [x, y] = flat(M.at[t]); return '<circle cx="' + x + '" cy="' + y + '" r="' + size + '" fill="' + color + '" stroke="' + line + '" stroke-width="40"/>'; };
    const html = '<svg viewBox="' + CROP.join(' ') + '" aria-hidden="true"><g transform="matrix(1 .625 -1 .625 ' + ORIGIN + ')" fill="none"><path d="' + LANE + '" stroke="#fff6dc" stroke-width="56" stroke-linecap="round"/>' + wires(72) + T.map((x, t) => {
      const o = view.lots[t].owner; return o == null ? '' : '<rect x="' + (M.plot[t][0] * CELL - 80) + '" y="' + (M.plot[t][1] * CELL - 80) + '" width="160" height="160" fill="' + colors[o] + '" stroke="#fff" stroke-width="24"/>';
    }).join('') + '</g>' + reds().map(t => t == null ? '' : dot(t, 72, '#ff2e3a', '#ffe9a0')).join('') +
      (view.hunt ? dot(view.hunt.t, 112, '#5b2a9d', '#ff9be0') : '') + [...view.players].sort((a, b) => (a.i === ME) - (b.i === ME)).map(p => dot(p.pos, p.i === ME ? 144 : 104, colors[p.i], p.evil ? '#17110d' : '#fff')).join('') + '</svg>';
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  }
  function pop(t) { $('.pt-stands')?.children[t]?.firstElementChild.classList.add('pop'); }
  // 走路：看下一格在哪個方向，決定正面或背面、要不要左右翻
  let veer = false;   // 窮神的圖朝畫面右邊，往左走就翻過來，停下來也維持那一面
  let gait = null, rig = null;   // rig：正被窮神毀滅號載著暴衝的人 { i, flip, hit 撞爛的房子是誰的 }
  const RAMPAGE = ['step', 'wreck', 'rage', 'perk'];   // 暴衝途中會發生的事
  function stride(i, from, to) {
    const dc = M.at[to][0] - M.at[from][0], dr = M.at[to][1] - M.at[from][1];
    gait = { i, cls: dc > 0 || dr > 0 ? 'walk' : 'walk back', flip: dr > 0 || dc < 0 }; if (i === 'h') veer = gait.flip;
  }
  // 同一格站好幾個人：在格子裡排開，臉和名字都不會互相蓋住。騎車、坐牢、住院的圖比較大，三個人以上就一起縮小一點；五個人以上排成前後兩排，再小一號。輪到的人站最前面
  const SPOTS = [[], [[0, 0]], [[-72, 0], [72, 0]], [[0, -64], [-88, 16], [88, 16]], [[0, -72], [-112, -8], [112, -8], [0, 56]], ...[[0], [-40, 40], [-80, 80, 0], [-120, 120, -40, 40]].map(row => [[-120, -60], [120, -60], [-40, -68], [40, -68], ...row.map(x => [x, 52])])];
  const wide = p => p.stay || p.ride || p.seal === 'sleep';
  const mates = p => view.players.filter(q => q === p || jet?.i !== p.i && q.pos === p.pos && jet?.i !== q.i).sort((a, b) => (a.i === view.turn) - (b.i === view.turn));   // 跟他站同一格的人（含他自己）
  const placeOf = p => { const all = mates(p), [x, y] = trek?.i === p.i && trek.on ? [0, 0] : SPOTS[all.length][all.indexOf(p)]; return p.stay?.k === 'hospital' ? [x + 184, y - 24] : [x, y]; };   // 他離格子中央多遠；走路時走在路中間，停下來才讓位。住院的躺到醫院那邊，躺在路上會疊到大佛身上
  function tokens() {
    const layer = $('.pt-tokens'); if (!layer) return;
    const put = (id, cls, t, html, [x, y], color) => {
      let el = layer.querySelector('[data-id="' + id + '"]');
      if (!el) { el = document.createElement('span'); el.dataset.id = id; layer.append(el); }
      el.className = cls + (el.classList.contains('away') ? ' away' : ''); el.dataset.t = t; el.style.cssText = spot(t, y) + 'margin-left:' + x + 'px;margin-top:' + y + 'px;--player:' + color;
      if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
    };
    const tag = n => '<b class="pt-tag">' + n + '</b>', foe = view.players[ME].out ? X.nemesis(view, view.players[ME]) : null;
    if (jet && gait?.i === jet.i) { jet.up = gait.cls.includes('back'); jet.flip = gait.flip; }
    for (const p of view.players) {
      const air = jet?.i === p.i, same = mates(p);
      const walk = gait?.i === p.i ? gait : null, up = !!walk?.cls.includes('back'), nap = !p.stay && p.seal === 'sleep', truck = rig?.i === p.i, digs = !truck && view.crush && p.i === view.turn && !p.stay && !nap, sits = digs || !nap && p.ride && !p.slow && !(p.ride === 'ball' && style(p));
      const god = p.god && X.god(p.god), gear = [god && !truck && idol(p.god), p.poop && !truck && sprite('fx-poop', 'pt-turd'), p.slow && !air && sprite('fx-turtle', 'pt-turtle'), p.ride === 'ball' && !p.slow && !digs && !nap && !truck && !air && sprite('fx-ball', 'pt-ride'),
        p.seal === 'sleep' && '<i class="pt-zzz">Zzz</i>', p.seal === 'seal' && sprite('fx-seal', 'pt-seal'), p.bomb != null && '<span class="pt-bomb">' + sprite('fx-bomb') + '<b>' + p.bomb + '</b></span>', p.dream && sprite('fx-moon', 'pt-moon'), p.dream && '<i class="pt-zzz">Zzz</i>', p.flip && sprite('fx-uturn', 'pt-flip'), p.hex != null && glyph('strings', 'pt-strings'), p.merit && !truck && !p.stay && '<i class="pt-halo" style="--m:' + p.merit / X.MERITS + '"></i>'];
      put('p' + p.i, 'pt-token' + (p.out ? ' ghost' : '') + (p.evil ? ' vile' : '') + (p.i === view.turn ? ' on' : '') + (lead === p.i ? ' lead' : '') + (aim?.who.includes(p.i) ? ' aim' : '') + (same.length > 1 ? ' pack' : '') + (same.length > 4 ? ' crowd' : same.length > 2 && same.some(wide) ? ' tight' : '') + (digs || truck ? ' drive on-dozer' : air ? ' drive on-jet' : nap ? '' : p.slow ? ' ride' : p.ride ? ' drive on-' + p.ride : '') + (p.stay ? ' in' : '') + (p.lame ? ' lame' : '') + (god && !truck ? god.bad ? ' cursed' : ' blessed' : '') + (p.god?.k === 'poor' && !truck ? ' haunt' : ''), p.pos,
        (truck ? '<span class="pt-doll pt-body sit" role="img" aria-label="窮神毀滅號載著' + nick(p.i) + '" style="background:url(art/rich/god-poor-truck2.webp) 0 0/100% 100%"></span>' : air ? flyer(p, jet.up) : p.stay ? cell(p) : nap ? sleeper(p) : digs ? digger(p) : sits ? rider(p, up) : body(p.i, 'pt-body', (walk ? base(mood[p.i] || 0) : mood[p.i]) || POSE.stand)) + '<span class="pt-tail" style="--n:' + p.allies.length + '">' + p.allies.map(c => pod(c)).join('') + (p.evil ? [...p.evil.gang.slice(0, 3).map(minion), ...(p.evil.hold ? [idol({ k: p.evil.hold })] : [])].map(x => x.replace('class="', 'class="pt-pod ')).join('') : '') + '</span>' + gear.filter(Boolean).join('') + tag(nick(p.i) + (p.i === foe ? '<small class="pt-foe">仇人</small>' : '') + (p.out ? '<small>鬼</small>' : p.evil ? '<small class="pt-title">' + (p.evil.id ? X.EVILS[p.evil.id].n : '壞人') + '</small>' : '') + (p.medals?.last && X.honor(p, p.medals.last) ? '<small class="pt-title">' + X.honor(p, p.medals.last).n + '</small>' : '') + (p.film ? '<small>包膜 −1 ×' + p.film + '</small>' : '') + (p.lame ? '<small>' + ILL(p)[1] + '</small>' : '') + offTag(p.i)),
        placeOf(p), colors[p.i]);
      const el = layer.querySelector('[data-id="p' + p.i + '"]'), man = el.querySelector('.pt-body');
      for (const c of ['walk', 'back']) man.classList.toggle(c, !!walk && !digs && !truck && !air && (!p.ride || !!p.slow) && walk.cls.includes(c));   // 騎著就不踏步
      man.classList.toggle('flip', truck ? rig.flip : air ? jet.flip : !!walk?.flip); el.classList.toggle('go', !!walk);
      let n = el.querySelector('.pt-left'); const steps = left?.i === p.i ? left.n : 0;   // 頭上還剩幾步。跟人分開換，腳步的動畫才不會每一格重來
      if (!steps) n?.remove(); else { if (!n) { n = document.createElement('i'); n.className = 'pt-left'; el.append(n); } n.textContent = steps; }
    }
    if (punk) { const g = gait?.i === 'k' ? gait : null; if (g) { punk.up = g.cls.includes('back'); punk.flip = g.flip; }
      put('k', 'pt-token pt-racer' + (g ? ' go' : '') + (punk.flip ? ' veer' : '') + (punk.up ? ' rear' : ''), punk.t, thug(0), g ? [0, 0] : [72, 24], '#111'); } else man('k')?.remove();
    // 窮神：頭上永遠掛著他在追誰、還差幾步，六步以內就開始閃
    const h = view.hunt;
    if (!h) man('h')?.remove(); else {
      const go = trek?.i === 'h', crowd = !go && view.players.some(p => p.pos === h.t), n = h.to == null ? null : M.far(h.t, spotOf(h.to)), who1 = { k: 'poor', f: h.f };
      put('h', 'pt-token pt-hunter haunt' + (go ? ' go' : '') + (veer ? ' veer' : '') + (n != null && n <= 6 ? ' near' : ''), h.t, (h.f ? idol(who1) : pic6('walk', 0)) + tag(X.god(who1).n), crowd ? [-96, -32] : [0, 0], '#5b2a9d');
      const el = man('h'), lock = h.to == null ? '<b>找不到人</b>' : chest(h.to) + '<b>' + n + '<small>步</small></b>'; let b = el.querySelector('.pt-lock'); if (!b) { b = document.createElement('span'); b.className = 'pt-lock'; el.append(b); }
      if (b.dataset.html !== lock) { b.innerHTML = lock; b.dataset.html = lock; } b.style.setProperty('--aim', h.to == null ? '#888' : colors[h.to]);
    }
    trace();
    mini();
    // 搭檔球、神明、路人：下面只寫名字，長按看介紹。球裡是誰不講
    const walkers = [...view.roam.map(r => ['r' + r.c, r.t, pod(r.c) + tag('搭檔球'), ' ball']), ...view.gods.map(g => { const x = X.god(g); return ['g' + g.k, g.t, idol(g) + tag(x.n), x.bad ? ' bad' : ' good']; }),
      ...view.folk.map(f => ['f' + f.k, f.t, folkArt(f.k) + tag(X.FOLKS[f.k].n), NICE.includes(f.k) ? ' fun' : ' foe'])];
    layer.querySelectorAll('.pt-roam').forEach(el => { if (!walkers.some(x => x[0] === el.dataset.id)) el.remove(); });
    for (const [id, t, html, cls] of walkers) {   // 那一格已經有人站著，就退到左後面
      const k = walkers.filter(x => x[1] === t).findIndex(x => x[0] === id), busy = view.players.filter(p => p.pos === t).length;
      put(id, 'pt-roam' + cls, t, html, busy ? [-88 + k * 176, busy > 4 ? -168 : busy > 1 ? -104 : -28] : [k * 72, 0], '#fff');
    }
  }
  // 聊天的話冒在人頭上
  function bubble(i, text) {
    const el = man(i); if (!el) return;
    el.querySelector('.pt-bubble')?.remove();
    const q = document.createElement('q'); q.className = 'pt-bubble'; q.textContent = text; el.append(q); setTimeout(() => q.remove(), 4200);
  }
  let talk = null, shown = [];   // 上一次的總資產，變多變少名牌會閃一下
  function hud() {
    const el = $('.pt-hud'); if (!el) return; dye();
    $('.pt-game').classList.toggle('many', view.players.length > 4);   // 中途加入會多人
    const sum = view.players.map(p => X.total(view, p.i)), top = Math.max(...sum.filter((_, i) => !view.players[i].evil)), alone = sum.filter((n, i) => n === top && !view.players[i].evil).length === 1;
    el.innerHTML = view.players.map(p => '<div data-key="folk:' + p.i + '" class="pt-plate' + (p.out ? ' ghost' : '') + (p.evil ? ' vile' : '') + (p.i === ME || [s.duel?.a, s.duel?.b, s.ask.to].includes(p.i) || mood[p.i] ? ' active' : '') + (p.i === view.turn ? ' on' : '') + (gone(p.i) ? ' away' : '') + (aim?.who.includes(p.i) ? ' aim' : '') + (shown[p.i] != null && shown[p.i] !== sum[p.i] ? sum[p.i] > shown[p.i] ? ' up' : ' down' : '') + '" style="--player:' + colors[p.i] + '">' + (p.rage >= X.RAGE ? ui('fire', 'pt-mad') : '') + (p.merit ? '<i class="pt-aura" role="img" aria-label="' + holy(p) + '" style="--m:' + p.merit / X.MERITS + '"></i>' : '') +
      (p.evil ? '<i class="pt-team" aria-label="壞人">惡</i>' : p.team == null ? '' : '<i class="pt-team" aria-label="' + TEAM[p.team] + '">' + TEAM[p.team][0] + '</i>') + chest(p.i, '', mood[p.i] || POSE.stand) + (alone && !p.evil && sum[p.i] === top ? '<em aria-label="目前第一">' + ui('crown') + '</em>' : '') + '<b>' + (p.i + 1) + ' ' + nick(p.i) + '</b>' +
      (p.evil ? '' : p.out ? '<span class="pt-rage soul" role="img" aria-label="怨氣 ' + p.grudge + '">' + Array.from({ length: X.GRUDGE }, (_, k) => glyph('soul', 'pt-cel' + (k < p.grudge ? ' on' : ''))).join('') + '</span>' : '<span class="pt-rage" role="img" aria-label="怒氣 ' + p.rage + '">' + Array.from({ length: X.RAGE }, (_, k) => ui('fire', k < p.rage ? 'on' : '')).join('') + '</span>') +
      (p.out ? '<strong>鬼</strong><small>怨氣 ' + p.grudge + '/' + X.GRUDGE + '</small>' : p.evil ? '<strong aria-label="現金 ' + money(p.cash) + '">' + money(p.cash) + '</strong><small>現金</small>' : '<strong aria-label="總資產 ' + money(sum[p.i]) + '">' + money(sum[p.i]) + '</strong><small>' + ui('coin1') + '<span class="pt-sr">現金</span>' + money(p.cash) + '</small>') +
      (p.evil?.hold ? idol({ k: p.evil.hold }) : p.god ? idol(p.god) : p.stay ? sprite(BED[p.stay.k], 'pt-idol') : '') + (p.bloom ? '<i class="pt-bloom">加成</i>' : '') + offTag(p.i, true) + (talk?.state(p.i) ? '<span class="pt-voice ' + talk.state(p.i) + '">' + ui('mic', '', '麥克風開著') + '</span>' : '') + '</div>').join('');
    shown = sum;
  }
  function paint() { hud(); board(); tokens(); for (const p of view.players) if (p.gown) gowns(p.c); }   // 重整、換魂以後也要有病患服的圖；抓過的不會再抓
  // 暫離：自己按的，按「我回來了」才結束，碰到畫面不算。wish 是我要的；房主那邊不一樣（剛接回來、房主重開過）就再說一次
  let wish = null, dozing = false, acted = 0;   // acted：我上次按下去的時間。按鈕會換位置，連點的第二下不可以按到暫離
  const resting = () => !!H.online && !H.over && !H.end && (wish ?? H.off?.[ME] === 'rest');
  function doze(on) { if (Date.now() - acted < 600) return; acted = Date.now(); wish = on; lazy[ME] = false; if (modal.open) modal.close(); H.nap(ME, on ? 2 : 0); settle(); }
  function settle() {   // 換手：正在選的收起來，換成「我回來了」；回來就把該我決定的還給我
    if (resting() === dozing) return;
    dozing = !dozing; if ($('.pt-brb')) $('.pt-brb').hidden = dozing; if (aim) drop(); clearTimeout(clock); $('.pt-clock')?.classList.remove('on');
    if (busy || at !== log.length || H.drives(s.ask.i)) panel(); else rest();
  }
  // 不是輪到我的時候，右下角放什麼
  const lounge = () => '<div class="pt-lounge">' + (resting() ? '<p><b>電腦幫你玩，大家看得到你暫離</b>' + (H.host ? '你是房主，這個畫面要開著' : '') + '</p>' + button('awake', '我回來了', 'gold') : busy ? button('fast', '跳過', 'pt-skip') : '') + '</div>';
  const nook = () => H.online ? button('rest', sprite('fx-robo') + '暫離', 'pt-yield pt-brb').replace('<button', '<button aria-label="暫離，電腦先幫你玩"' + (resting() ? ' hidden' : '')) : '';   // 放在離開鍵下面，離骰子最遠，才不會誤按
  // 斷線、回來、電腦代打：名牌和頭上掛標示，左上角講一句；跟我自己有關的一直掛在畫面上，直到沒事
  const bulletin = document.createElement('p'); bulletin.className = 'pt-net'; bulletin.setAttribute('role', 'status'); document.body.append(bulletin);
  let was = {}, wasDown = '';
  H.news = () => {
    if (!view) return;
    for (const p of view.players) { const k = gone(p.i); if (k !== (was[p.i] || '') && p.i !== ME) talk?.note(name(p.i) + (k ? GONE[k] : '回來了，換他自己玩')); if (was[p.i] && !k) { lazy[p.i] = false; if (!busy && at === log.length && s.ask.i === p.i) tick(); } was[p.i] = k; }   // 人回來了：決定的時間也恢復成完整的
    if (wasDown && !H.down && !H.end) talk?.note(H.host ? '網路接回來了' : '接回來了，換你自己玩');
    if (wasDown && !H.down && !H.end && !H.host && sent && outgoing?.n === log.length) H.send(outgoing.id);
    if (H.down && inbox) inbox.start = null;
    wasDown = H.down; talk?.show();   // 邀請分頁開著的話，房主開關中途加入要跟著變
    if (wish != null && !H.down && !H.end && !H.over && wish !== (H.off?.[ME] === 'rest')) H.nap(ME, wish ? 2 : 0);
    if (!H.over) settle();
    bulletin.textContent = H.end || { cut: '連線中斷，正在接回去…', me: '你的網路斷了，正在接回去…\n' + (H.host ? '大家先停在這裡等你' : '這段時間由電腦接管'), host: '房主斷線了，等他回來就接著玩' }[H.down] || (gone(ME) === 'idle' ? '你一直沒動，電腦先幫你玩\n點一下畫面就換你' : '');
    if (H.end && !H.over) popup('連線結束了', '<p class="pt-bye">' + safe(H.end) + '</p><div class="pt-row">' + button('home', '回首頁', 'gold') + '</div>');
    if (H.over) { const p = $('.pt-wait'); if (p && H.end) p.textContent = H.end; return; }
    hud(); tokens(); if (said) say(...said);
    if (!busy && at === log.length && joint(s)) collect();
    else if (!busy && at === log.length && H.drives(s.ask.i)) pump();
  };

  // 先抓好等一下會用到的圖，一次四張；抓過的不重抓
  const fetched = {};
  const grab = (n, bg) => fetched[n] ||= new Promise(done => { const i = new Image(); i.onload = () => bg ? done() : i.decode().then(done, done); i.onerror = done; i.src = 'art/rich/' + n + '.webp'; });
  const preload = (names, bg) => { const list = names.values(), lane = async () => { for (const n of list) await grab(n, bg); }; return Promise.all(Array.from({ length: bg ? 2 : 4 }, lane)); };   // bg：開局後在背後抓的，慢慢抓、先不解碼，才不會跟動畫搶
  function game() {
    shown = [];
    root.innerHTML = '<section class="pt pt-game' + (view.players.length > 4 ? ' many' : '') + '"><div class="pt-view" tabindex="0" aria-label="彰化地圖，可以拖曳，兩指可以放大縮小"><div class="pt-map"><div class="pt-world">' + LAND + ROADS + '<svg class="pt-links" width="8" height="8" aria-hidden="true"></svg><div class="pt-floor"></div><div class="pt-stands"></div><div class="pt-lamps"></div><div class="pt-tokens"></div></div><div class="pt-names" aria-hidden="true"></div><div class="pt-map-key"></div></div></div>' +
      '<div class="pt-bar"><div class="pt-day"></div><div class="pt-hud"></div><div class="pt-keys"><button class="pt-mini" data-key="zoom" aria-label="看全圖"></button>' + button('help', ui('book')).replace('<button', '<button aria-label="玩法說明"') + '</div></div>' +
      '<div class="pt-dice" aria-hidden="true"></div><div class="pt-room"></div><div class="pt-shrine"></div><div class="pt-arena"></div><div class="pt-fx"></div>' +
      button('leave', ui('exit'), 'pt-exit').replace('<button', '<button aria-label="離開這一局"') + nook() +
      '<div class="pt-deck"><p class="pt-say" aria-live="polite"></p><i class="pt-clock"></i><div class="pt-ask"></div></div><div class="pt-cut" aria-live="polite"></div></section>';
    drawn = [[], [], []]; wired = ''; paint(); lens(); panel();
    $('.pt-view').addEventListener('pointerdown', () => { cam.on = false; cam.held = true; }); pinchable($('.pt-view'));
  }
  // 停在這格會怎樣：選路、選格子之前先講清楚
  function brief(t, i = ME) {
    return [contents(t), ground(t, i)].filter(Boolean).join('。');
  }
  function ground(t, i) {
    const k = T[t].kind, l = view.lots[t], due = owes(view.players[i], t);
    if (k === 'sight') return X.SHRINES[T[t].id].d;
    if (k === 'spot') return X.SPOTS[T[t].id].d;
    if (l.haunt != null && l.owner !== i) return name(l.owner) + '的' + X.HOUSE[l.lv] + '在鬧鬼，不用付過路費';
    if (l.shut >= view.round) return name(l.owner) + '的' + X.HOUSE[l.lv] + '，' + closed(l) + '免租';
    if (k !== 'lot') return { start: '回公司', chance: '翻機會', fate: '翻命運', card: '抽一張卡' }[k];
    if (l.owner == null) return '空地，' + money(X.cost(t, 0)) + ' 可以買';
    if (l.wrap?.seal && l.owner === i) return '自己的' + X.HOUSE[l.lv] + '，停在這裡就撕掉' + name(l.wrap.by) + '貼的封條';
    if (due) return name(l.owner) + '的' + X.HOUSE[l.lv] + '，付' + (due.to === l.owner ? '' : name(due.to)) + ' ' + money(due.fee);
    if (l.wrap) return name(l.owner) + '的' + X.HOUSE[l.lv] + '，' + name(l.wrap.by) + '代收，這次免付';
    if (l.owner !== i && !X.foe(view, i, l.owner)) return '隊友' + name(l.owner) + '的' + X.HOUSE[l.lv] + (l.lv < 3 ? '，可以幫忙加蓋' : '，不用付');
    return l.owner === i ? '自己的' + X.HOUSE[l.lv] + (l.lv < 3 ? '，可以加蓋' : '') : name(l.owner) + '的' + X.HOUSE[l.lv] + '，這次不用付';
  }
  const owes = (p, t) => { const due = X.toll(view, p, t); return due && { ...due, fee: X.mercy(p, due.fee) }; };   // 踩上去直接付要多少，已經算過折扣
  // 選人時，名字下面的提示：這招對他有多大用處
  const near = p => '人在' + T[p.pos].name, home = p => { const t = X.best(view, p.i); return t == null ? '' : T[t].name + '的' + X.HOUSE[view.lots[t].lv]; }, cash = p => '現金 ' + money(p.cash);
  const property = i => {
    const n = X.mine(view, i).length;
    return n ? n + ' 棟，共 ' + money(X.exchangeValue(view, 'exchangeLots', i)) : '沒有房子';
  };
  const NOTE = {
    exchangeCash: p => money(p.cash), exchangeLots: p => property(p.i),
    turn: p => { const t = M.twin(p.pos), due = owes(p, t); return '送去' + T[t].name + (due ? '，付 ' + money(due.fee) + (due.to === ME ? ' 給你' : '') : ''); },
    mirror: near, missile: near, nuke: near, warp: near, thread: near, rocket: near, bait: p => '離窮神 ' + M.far(view.hunt.t, p.pos) + ' 步', wreck: home, monster: home, swap: home, switch: home, thug: home, tax: cash, split: cash, robber: cash, black: p => '身價 ' + money(X.total(view, p.i)),
    steal: p => p.cards.length + ' 張卡', poach: p => p.allies.map(who).join('、'), thief: p => p.cards.length + ' 張卡',
  };
  const face = (i, key, note = '') => button(key, chest(i) + '<span>' + name(i) + (note ? '<small>' + note + '</small>' : '') + '</span>', 'pt-who').replace('<button', '<button style="--player:' + colors[i] + '"');
  const thumb = t => img(view.lots[t].owner != null ? house(view.lots[t]) : art(t), 'pt-thumb');
  // 決定框：左上角可以探出一個人或一張卡，下面是按鈕
  const ask = (o, buttons, cls = '') => '<div class="pt-panel ' + cls + '">' + (o.art || '') + '<div class="pt-info">' + (o.title ? '<h2>' + o.title + '</h2>' : '') + (o.quote ? '<q>' + o.quote + '</q>' : '') + (o.text ? '<p>' + o.text + '</p>' : '') + '</div>' + buttons + '</div>';
  const row = (list, cls = '') => '<div class="pt-row ' + cls + '">' + list.join('') + '</div>';
  const npc = (i, pose) => chest(i, 'pt-npc', pose);
  const extra = (k, act) => folkArt(k, act).replace('class="', 'class="pt-npc ');
  // 挑造型：三套並排，直接看到穿起來的樣子
  // 畫臉的畫板：挑顏色、粗細，手指直接畫，不給現成的圖樣。面板只畫一次，之後 sketch 只換筆跡（別人斷線重算面板也一樣），畫板才不會在手指下面動
  const brush = { c: 0, w: 1 };   // 上次用的筆，下次接著用
  function easel(el, i, exit = button('back', '返回')) {
    if (el.querySelector('.pt-draw')) return sketch();
    el.innerHTML = '<div class="pt-panel pt-draw">' + closeup(view.players[i], '', 'live') + '<div><h2>在' + name(i) + '臉上塗鴉</h2><div class="pt-inks">' +
      INKS.map(([n, x], k) => '<button data-key="ink:c' + k + '" aria-label="' + n + '色" style="--dye:' + x + '"><i></i></button>').join('') + NIBS.map(([n], k) => '<button class="nib" data-key="ink:w' + k + '" aria-label="' + n + '筆" style="--w:' + [4, 8, 16, 28][k] + 'px"><i></i></button>').join('') + '</div>' +
      row([exit, button('ink:undo', '上一步'), button('ink:wipe', '擦掉'), button('ink:done', '畫好了', 'gold')]) + '</div></div>';
    sketch(); dip(); extend();
  }
  function sketch(d = aim.ink || '') {
    const el = $('.pt-draw'); aim.ink = d; if (!el) return;
    el.querySelector('.pt-pad .pt-ink').innerHTML = strokes(d); if (dry()) el.querySelector('h2').textContent = '沒水了，就這樣吧';
    for (const k of ['undo', 'wipe', 'done']) el.querySelector('[data-key="ink:' + k + '"]').disabled = !d;
  }
  const dry = () => aim.ink.length > X.INKMAX - 8;
  function dip() {   // 換筆：目前的顏色、粗細框起來
    const el = $('.pt-inks'); el.style.setProperty('--pen', INKS[brush.c][1]);
    for (const b of el.children) { const [k, n] = b.dataset.key.slice(4); b.setAttribute('aria-pressed', brush[k] === +n); }
  }
  // 改名：自己打字，懶得想就挑一個現成的。打到一半別人斷線重算面板，不能把字洗掉
  function rename(el, a, again) {
    if (el.querySelector('.pt-rename')) return;
    el.innerHTML = ask({ title: '幫' + name(a.to) + '改名', text: '回公司花 ' + money(X.RENAME) + ' 才改得回來' }, '<form class="pt-rename"><input maxlength="8" autocomplete="off" enterkeyhint="done" aria-label="新名字" placeholder="自己打，最多 8 個字"><button class="gold">就叫這個</button></form>' + row(a.names.map((n, k) => button('do:name:' + k, n))) + again);
    extend();
  }
  const typed = () => { const t = X.tidy($('.pt-rename input')?.value || ''); return t && 'name:~' + t; };
  addEventListener('submit', e => { e.preventDefault(); if (e.target.matches('.pt-rename')) { if (typed()) run(typed()); else e.target.querySelector('input').focus(); } });
  const looks = (i, key) => row(X.LOOKS[s.players[i].c].map(([n], k) => button('do:' + key + ':' + k, outfit(s.players[i].c, k) + '<span>' + n + '</span>')), 'pt-looks');
  const target = (i, note) => face(i, 'to:' + i, note);
  const worn = i => { const d = view.players[i].dress; return d ? '現在是' + X.LOOKS[s.players[i].c][d.k][0] : ''; };
  const GO = { cone: '放在這裡', mine: '埋在這裡', worker: '蓋這棟', mart: '改這棟', raze: '夷平這一區', grow: '加蓋這一區', seize: '查封這一區', warp: '送去這裡' };
  const RULE = '穿 ' + X.STAY + ' 回合，碰到誰都要付 ' + money(X.PHOTO) + ' 封口費';
  // 進到店裡：老闆站左邊招呼，右邊是他的東西。買不起、用不到的會寫原因
  function shop(a, p, list) {
    const x = X.SPOTS[a.id], pick = X.picks(a), chosen = pick.find(y => y.k === aim?.deal), ids = k => list.filter(id => id.split(':')[1] === k);
    const why = y => y.k === p.ride ? '已經騎著了' : (y.fee || 0) > p.cash ? '現金不夠' : y.card && p.cards.length >= X.HAND ? '手牌滿了' : y.who ? '現在沒有人可以選' : '現在用不到';
    const prey = k => { const q = X.LURES[k] && view.players.filter(q => q.ride === X.LURES[k].ride).map(q => name(q.i)); return q ? (q.length ? q.join('、') + '正騎著' : '現在沒人騎') + X.RIDES[X.LURES[k].ride].n + '｜' : ''; };
    const shelf = chosen ? '<h2>' + chosen.n + '</h2><p>' + chosen.d + '。選誰？</p>' + row(ids(chosen.k).map(id => +id.split(':')[2]).map(i => face(i, 'do:buy:' + chosen.k + ':' + i, NOTE[chosen.k]?.(view.players[i])))) + row([button('back', '返回')])
      : '<h2>' + (a.id === 'shop' ? '黑市' : T[p.pos].id === a.id ? T[p.pos].name : x.host) + '<small>' + ui('coin1') + money(p.cash) + '</small></h2>' + (a.goods ? '<p class="pt-quota">' + (a.relief ? '手頭緊，免費挑一件' : a.bought ? '還能再買一件' : '最多買兩件') + '　手牌 ' + p.cards.length + '/' + X.HAND + '</p>' : '') + '<div class="pt-goods">' + pick.map(y => { const can = ids(y.k).length; return button(y.who ? 'deal:' + y.k : y.tile ? 'fare:' + y.k : 'do:buy:' + y.k, sprite(y.art, y.card ? 'card' : '') + '<span><b>' + y.n + '</b><small>' + (can ? (X.RIDES[y.k] && p.ride ? X.RIDES[y.k].dice < X.RIDES[p.ride].dice ? '少 1 顆骰子｜' : '換乘｜' : '') + prey(y.k) + y.d : why(y)) + '</small></span><em>' + (y.fee ? money(y.fee) : y.get ? '拿 ' + money(y.get) : '免費') + '</em>', '', !can); }).join('') + '</div>' + row([button('do:leave', '離開')]);
    return '<div class="pt-host"><q>' + x.q + '</q><b>' + x.host + '</b></div><div class="pt-panel">' + shelf + '</div>';
  }
  // ===== 夜市的套圈圈和撈金魚：自己玩、看別人玩，都是同一個攤子 =====
  const PRIZE = { cash: ['錢袋', money(X.RING.cash)], cards: ['卡片', X.RING.cards + ' 張'], purse: ['首富錢包', money(X.RING.purse)], gold: ['金豬', money(X.RING.gold)] };
  let aiming = null;   // 圈圈正在左右晃的動畫，丟的時候看它晃到第幾格
  function stall(o) {
    const store = $('.pt-room'); aiming = null; if (!o) { store?.classList.remove('on'); return; }
    store.dataset.room = o.k; store.style.backgroundImage = 'url(art/rich/room-' + o.k + '.webp)'; store.classList.add('on');
    store.innerHTML = '<div class="pt-fair ' + o.k + '"' + (o.mine && o.k === 'ring' ? ' data-key="toss"' : '') + '>' + (o.k === 'ring'
      ? o.row.map(w => '<figure>' + sprite('fair-' + w) + '<b>' + PRIZE[w].join('<br>') + '</b></figure>').join('') + '<i class="hoop">' + sprite('fair-ring') + '</i>'
      : X.FISH.map(([amt], n) => n < o.n ? '' : '<i class="f' + n + (n === o.n ? ' next"' + (o.mine ? ' data-key="do:scoop"' : '') : '"') + '>' + sprite('fair-fish' + n) + (n === o.n ? '<b>' + money(amt) + '</b>' : '') + '</i>').join('') + '<i class="net">' + sprite('fair-net') + '</i>') + '</div>';
    if (o.k === 'ring' && o.sway) aiming = store.querySelector('.hoop').animate([{ translate: '0%' }, { translate: '800%' }], { duration: 1360, iterations: Infinity, direction: 'alternate' });
    return store.firstElementChild;
  }
  const throwRing = () => { if (!aiming || busy || sent) return; aiming.pause(); run('ring:' + Math.round(aiming.effect.getComputedTiming().progress * 8)); };

  // ===== 選格子：一開始就把能選的格子全部框進畫面、先指好一格，點別格就換過去，按金色的鍵才算數 =====
  const AREA = ['raze', 'grow', 'seize'];   // 一次打一整區的卡
  const named = i => (aim.id === 'sue' || ['dress', 'warp', 'ink'].includes(aim.card) ? 'to:' : 'do:' + aim.id + ':') + i;   // 選了這個人以後要做什麼
  let before = null;   // 選格子以前的鏡頭：[是不是全圖, 倍率]
  // 先指哪一格：路障、地雷放最近的；自己要去的地方挑買得起的空地；其他挑過路費最高的，送別人就送到我家
  function lure(t) {
    const l = view.lots[t], fee = l.owner == null ? 0 : X.rent(view, t);
    if (['cone', 'mine'].includes(aim.card)) return -M.ahead(t, view.players[ME].pos);   // 先指自己身後最近的，才不會自己踩到
    if (aim.id === 'drift') { const foe = X.nemesis(s, s.players[ME]), w = i => i === foe ? 3 : 0; return Math.max(0, ...X.spooky(s, t).map(id => id === 'wisp' ? 1 : id === 'haunt' ? 1.5 + s.lots[t].lv / 4 + w(l.owner) : 3 + w(+id.split(':')[2]))); }   // 鬼：先指整得到仇人的
    if (aim.id === 'steer') return (owes(view.players[s.turn], t)?.fee || 0) + (view.drops[t] ? 200 : 0);   // 附身：先指他賠最多的
    if (aim.id === 'dir') return X.spoils(s, s.players[ME], t);   // 壞人：先指撈得最多的那格
    if (aim.card && aim.card !== 'warp') return fee;
    if ((aim.to ?? ME) !== ME) return l.owner === ME ? fee : 0;
    return l.owner === ME ? 1 : l.owner != null ? -fee : T[t].kind === 'lot' && X.cost(t, 0) <= view.players[ME].cash ? X.cost(t, 0) : 0;
  }
  function pick() {
    aim.tiles.sort((a, b) => a - b); before ||= [full, mag];
    const target = aim.ult && view.players[ME].c === 'xin' ? X.wrapTarget(view, ME) : null;
    choose(target ?? aim.tiles.reduce((a, b) => lure(b) > lure(a) ? b : a));
    frameUp();
  }
  function choose(t) {
    aim.at = t; aim.hit = AREA.includes(aim.card) ? X.zone(t).filter(x => view.lots[x].owner != null && (aim.card !== 'seize' || X.foe(view, ME, view.lots[x].owner))) : [t];
    $('.pt-view').classList.add('picking'); board(); panel();
    if (full && gap.t && Math.abs(gap.b - ($('.pt-view').clientHeight - clear().foot)) > 1) frameUp();
  }
  // 沒被選單、名牌蓋住的那一塊畫面
  function clear() { const v = $('.pt-view'), W = v.clientWidth, H = v.clientHeight, box = $('.pt-pick').getBoundingClientRect(), wide = W > H, side = wide && H <= 560; return {   // 矮的橫螢幕選單佔掉右半邊；電腦夠高，只佔下面一角
       top: $(wide ? '.pt-hud' : '.pt-bar').getBoundingClientRect().bottom + (wide ? 56 : 16), right: side ? box.left : W, foot: side ? H : box.top }; }
  function frameUp() {
    const v = $('.pt-view'), { top, right, foot } = clear(), p = aim.tiles.map(t => flat(M.at[t])), [x0, y0] = [0, 1].map(k => Math.min(...p.map(q => q[k]))), [x1, y1] = [0, 1].map(k => Math.max(...p.map(q => q[k])));
    gap.r = v.clientWidth - right; gap.b = v.clientHeight - foot; gap.t = top;
    const z = Math.min((right - 32) / (x1 - x0 + 480), (foot - top) / (y1 - y0 + 480), usual(v) * before[1]), near = ['drift', 'steer'].includes(aim.id) && z < .24;   // 鬼要飄去哪、牽人走去哪：格子散得開，手機橫放全部塞進來會小到看不見，改對準指到的那格，其他用拖的
    zoomTo(near ? .24 : z, [right / 2, (top + foot) / 2], near ? flat(M.at[aim.at]) : [(x0 + x1) / 2, (y0 + y1) / 2]);
    reveal(true);
  }
  function reveal(jump) {   // 指到的那格要看得到
    if (full) return;
    const { top, right, foot } = clear(), [x, y] = seat(M.at[aim.at]);
    $('.pt-view').scrollBy({ left: x < 64 || x > right - 64 ? x - right / 2 : 0, top: y < top || y > foot - 24 ? y - (top + foot) / 2 : 0, behavior: jump || still() ? 'auto' : 'smooth' });
  }
  function nudge(d) {   // 箭頭：下一格；打一整區的卡就跳到下一區
    const n = aim.tiles.length; let k = aim.tiles.indexOf(aim.at);
    for (let x = 0; x < n; x++) { k = (k + d + n) % n; if (!AREA.includes(aim.card) || T[aim.tiles[k]].zone !== T[aim.at].zone) break; }
    choose(aim.tiles[k]); reveal();
  }
  function snap(e) {   // 手指點不準沒關係：找最近的那一格
    const far = at => { const [x, y] = seat(at); return Math.hypot(x - e.clientX, y - e.clientY); };
    const [d, t] = aim.tiles.map(t => [Math.min(far(M.at[t]), far(M.plot[t])), t]).sort((a, b) => a[0] - b[0])[0];
    if (d < 96 && t !== aim.at) { SOUND.play('pick'); choose(t); }
  }
  function drop() {   // 選完或反悔：鏡頭回到原本的樣子
    aim = null; $('.pt-view')?.classList.remove('picking');
    if (before) { [full, mag] = before; before = null; gap.r = gap.b = gap.t = 0; lens(); }
    paint();
  }

  let count = 0;   // 這回合想擲幾顆骰子，0 是全部
  // 付款與猜拳都用實際結算金額。兩個選項都得賣的房子只說一次。
  function saleNote(pay, loss) {
    const places = rows => rows.map(r => T[r.t].name).join('、').replace(/、([^、]+)$/, '和$1');
    const extra = loss.sales.slice(pay.sales.length), notes = [];
    if (pay.sales.length) notes.push('現金不夠，得賣掉' + places(pay.sales) + '的房子。');
    if (extra.length) notes.push('輸了' + (pay.sales.length ? '還' : '就') + '得賣掉' + places(extra) + '的房子。');
    return notes.length ? '<small class="pt-risk">' + notes.join('<br>') + '</small>' : '';
  }
  const loseText = q => q.bust ? '輸了就破產' : !q.paid ? '輸了也沒錢可付' : (q.left ? '輸了付 ' : '輸了付光 ') + money(q.paid);
  // 房主只把最後的成品寫進動作清單。草稿以局、玩家、決定序號隔開，重整不補時。
  let sleeveDraft, penTimer, pendingInk;
  const imprint = b => 'imprint:~' + b.d + '~' + b.label;
  const nth = (n = at) => n - log.slice(0, n).filter(X.aside).length;   // 第幾個決定。有人中途加入、時間到不算，正在畫的、時間才不會重來
  function draft(st, n) {
    n = nth(n); const key = 'qsj.print.' + [H.game.seed,st.ask.i,n,st.ask.place].join('.');
    if (sleeveDraft?.key === key) return sleeveDraft;
    clearTimeout(pendingInk); pendingInk = null;
    let old;
    try { old = JSON.parse(sessionStorage.getItem(key)); } catch {}
    const valid = old && Number.isFinite(old.end) && X.can(st, imprint(old));
    return sleeveDraft = { key, n, d: valid ? old.d : '', label: valid ? old.label : '', pen: 0,
      end: Math.min(valid ? old.end : Infinity, Date.now() + X.PRINT_MS + (st.ask.i === ME ? 0 : 1600)) };
  }
  function saveInk(b, push = false) {
    try { sessionStorage.setItem(b.key, JSON.stringify({ d:b.d, label:b.label, end:b.end })); } catch {}
    if (push && !H.host && !pendingInk) pendingInk = setTimeout(() => {
      pendingInk = null;
      if (!busy && !sent && !H.down && !H.end && b === sleeveDraft && nth() === b.n && log.length === at) H.send('!' + imprint(b));
    }, 160);
  }
  function studio(el, a) {
    const b = draft(s, at);
    saveInk(b);
    const pen = n => button('brush:' + n, n < 0 ? '擦' : '<i style="background:' + INKS[n][1] + '"></i>' + INKS[n][0], n === b.pen ? 'gold' : '');
    el.innerHTML = '<section class="pt-panel pt-studio"><div class="pt-info"><h2>' + (a.place === 'jail' ? '幫花臂加料' : '在義肢上簽名') +
      ' <b class="pt-print-time"></b></h2></div><div class="pt-craft"><div class="pt-sketch"></div><div class="pt-stamps">' +
      X.options(s).map(id => button('stamp:' + id.split('~')[2], id.split('~')[2])).join('') +
      '<input aria-label="貼字" maxlength="4" placeholder="貼字" value="' + safe(b.label) + '"></div></div>' +
      row([0,1,2,6,-1].map(pen),'pt-brush') + row([button('wipe','清空'),button('print','印上去','gold')]) + '</section>';
    const pad = $('.pt-sketch'), label = $('.pt-stamps input');
    const paintInk = () => {
      pad.innerHTML = lines(b.d) + '<b>' + safe(b.label) + '</b>';
      saveInk(b,true);
    };
    const draw = e => {
      if (b.ptr !== e.pointerId || Date.now() >= b.end) return;
      const r = pad.getBoundingClientRect(), clamp = f => Math.max(0,Math.min(61,Math.round(f*61)));
      const x = clamp((e.clientX-r.left)/r.width), y = clamp((e.clientY-r.top)/r.height);
      if (b.pen === -1) {
        b.d = b.d.split('.').filter(t => {
          let u, v;
          for (let i=2; i<t.length; i+=2) {
            const px = X.GRID.indexOf(t[i]), py = X.GRID.indexOf(t[i+1]);
            u ??= px; v ??= py;
            const dx = px-u, dy = py-v, f = Math.min(1,Math.max(0,((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy || 1)));
            if (Math.hypot(x-u-dx*f,y-v-dy*f) < 5) return false;
            u = px; v = py;
          }
          return true;
        }).join('.');
      } else {
        const pt = X.GRID[x] + X.GRID[y];
        if (!b.start && b.d.endsWith(pt)) return;
        const next = b.d + (b.start ? (b.d ? '.' : '') + b.pen + '2' : '') + pt;
        if (next.length > X.PRINT_MAX - 16) return;
        b.d = next; b.start = false;
      }
      paintInk();
    };
    pad.onpointerdown = e => { if (!e.isPrimary) return; e.preventDefault(); pad.setPointerCapture(e.pointerId); b.ptr = e.pointerId; b.start = true; draw(e); };
    pad.onpointermove = draw; pad.onlostpointercapture = () => { b.ptr = null; };
    label.oninput = () => { b.label = label.value.replace(/[^\u3400-\u9fff♥a-zA-Z0-9]/gu,'').slice(0,4); paintInk(); };
    el.querySelector('.pt-studio').onclick = e => {
      const btn = e.target.closest('[data-key]'); if (!btn || b.n !== nth() || Date.now() >= b.end) return;
      const [verb,x] = btn.dataset.key.split(':');
      if (verb === 'brush') {
        b.pen = +x;
        el.querySelectorAll('.pt-brush button').forEach(t => t.classList.toggle('gold', t === btn));
      } else if (verb === 'stamp') label.value = b.label = b.label === x ? '' : x;
      else if (verb === 'wipe') { b.d = ''; label.value = b.label = ''; }
      else if (verb === 'print') return run(imprint(b));
      paintInk();
    };
    paintInk();
    clearInterval(penTimer);
    const counter = $('.pt-print-time');
    const update = () => { counter.textContent = Math.max(0,Math.ceil((b.end-Date.now())/1000)) + ' 秒'; if (!counter.isConnected || Date.now() >= b.end) clearInterval(penTimer); };
    penTimer = setInterval(update,200); update();
  }
  function courtroom(list) {
    const up = X.foes(view, ME).filter(q => !q.stay);
    const prompt = !up.length ? '今天休庭！' : aim?.courtTo == null ? '今天要告誰？' : '這次要告什麼？';
    const host = '<div class="pt-host pt-court-host">' + judgeArt(ME, false, 'pt-judge-host') + '<q>' + prompt + '</q><b>審判長・' + nick(ME) + '</b></div>';
    if (!up.length) return host + '<div class="pt-panel pt-court-menu"><h2>彰化地方法院</h2><p>所有對手都在監獄或醫院裡，沒人可審！</p>' + row([button('do:court:acquit', '純過法官癮<small>無罪・領 ' + money(X.COURT_FUN) + '</small>', 'gold')]) + '</div>';
    if (aim?.courtTo == null) {
      return host + '<div class="pt-panel pt-court-menu"><h2>彰化地方法院<small>挑一位被告</small></h2><div class="pt-row pt-court-foes">' +
        up.map(q => button('courtTo:' + q.i, chest(q.i) + '<span><b>' + nick(q.i) + '</b></span>', 'pt-who').replace('<button', '<button style="--player:' + colors[q.i] + '"')).join('') +
        '</div>' + row([button('do:court:acquit:' + up[0].i, '純過法官癮<small>無罪・領 ' + money(X.COURT_FUN) + '</small>')]) + '</div>';
    }
    const q = view.players[aim.courtTo], dest = aim.courtDest || 'jail';
    const destBtns = Object.entries(COURT_DESTS).map(([k, n]) => button('courtDest:' + k, '<b>' + n + '</b>', k === dest ? 'gold' : ''));
    const cases = list.filter(id => id.startsWith('court:' + dest + ':' + q.i + ':')).map(id => {
      const ck = id.split(':')[3];
      const act = courtCase(dest, ck, q.c);
      return button('do:' + id, courtHero(act, 'pt-case-thumb', chest(q.i)) +
        '<span><b>' + act.n + '</b><small>' + act.d + '</small></span>');
    });
    return host + '<div class="pt-panel pt-court-menu"><h2>審判' + nick(q.i) + '</h2><div class="pt-court-dests">' + destBtns.join('') + '</div><div class="pt-goods pt-court-cases">' + cases.join('') + '</div>' +
      row([button('back', '換被告'), button('do:court:acquit:' + q.i, '純過法官癮<small>無罪・領 ' + money(X.COURT_FUN) + '</small>')]) + '</div>';
  }
  // 群魔亂舞的面板：挑身分、這格有什麼可以下手、誰當壞人
  const fists = (key, more = []) => row([0, 2, 1].map(k => button('do:' + key + ':' + k, ui(HANDART[k]) + '<span>' + X.HANDS[k] + '</span>')).concat(more), 'pt-fists');
  const prowl = t => {
    const g = s.gods.find(x => x.t === t), f = s.folk.find(x => x.t === t), pal = X.evils(s).find(q => q.i !== ME && q.pos === t), l = s.lots[t], can = X.raids(s, t), mob = X.foes(s, ME).filter(q => q.pos === t && !q.stay);
    return [pal && name(pal.i) + '也在這裡，兩個壞人湊在一起會出大事', mob.length && mob.map(q => name(q.i)).join('、') + '在這裡，' + X.EVILS[s.players[ME].evil.id].d, g && (g.k === 'mazu' ? '媽祖在這裡，過去會被教訓' : X.god(g).bad ? '收' + X.god(g).n + '當小弟' : '跟' + X.god(g).n + '擲骰比大小，贏了綁走'), f && (f.k === 'cop' ? '警察在這裡，會被罰錢' : '收' + X.FOLKS[f.k].n + '當小弟'),
      can.length && name(l.owner) + '的' + X.HOUSE[l.lv] + '，可以' + can.map(x => ({ smash: '砸店', tape: '貼封條' })[x]).join('或')].filter(Boolean).join('。') || '這格沒有東西可以下手';
  };
  // 鬼停在這格能做什麼
  const scheme = t => { const list = X.spooky(s, t), l = s.lots[t], prey = [...new Set(list.filter(id => id.startsWith('spook')).map(id => +id.split(':')[2]))]; return [prey.length && '嚇' + prey.map(name).join('、'), list.includes('haunt') && '去' + name(l.owner) + '的' + X.HOUSE[l.lv] + '鬧鬼', list.includes('wisp') && '放鬼火'].filter(Boolean).join('，或') || '這格沒有東西可以整'; };
  function panel() {
    const el = $('.pt-ask'), store = $('.pt-room'); if (!el) return;
    shownAt = Date.now();
    const local = decision(s, ME), a = local.ask, p = view.players[ME], list = a.i === ME ? X.options(local) : [], d = s.duel, mine = a.i === ME && !busy && !sent && !resting(), inside = mine && a.k === 'spot' && !aim?.tiles.length, ring = mine && a.k === 'prank' && !!a.only, inCourt = mine && a.k === 'court';   // ring：在擂臺上動手，背景留在店裡
    store.classList.toggle('on', inside || ring || inCourt); store.dataset.room = ring ? 'arena' : inCourt ? 'court' : a.id; if (ring) { store.style.backgroundImage = 'url(art/rich/room-arena.webp)'; store.innerHTML = ''; aim ||= { tiles: [], who: [], prank: a.only }; }   // data-id 只給地圖上的人物，這裡用了的話按鈕會被當成看介紹
    if (sanctuary(a, mine)) { el.innerHTML = mine ? '' : lounge(); return; }
    if (view.wolf && !busy && a.k in POLLS) { const room = a.k === 'dark' ? 'night' : 'court'; store.classList.add('on'); store.dataset.room = room; store.style.backgroundImage = 'url(art/rich/room-' + room + '.webp)'; store.innerHTML = chamber(a, mine, list); el.innerHTML = resting() ? lounge() : ''; return; }
    if (inCourt) { store.style.backgroundImage = 'url(art/rich/room-court.webp)'; store.innerHTML = courtroom(list); showFilms(store); el.innerHTML = ''; return; }
    if (inside) { store.style.backgroundImage = 'url(art/rich/room-' + a.id + '.webp)'; store.innerHTML = shop(a, p, list); el.innerHTML = ''; return; }
    if (!busy && ['ring', 'fish'].includes(a.k)) {
      if (sent && !resting()) { el.innerHTML = ''; return; }   // 已經丟出去了，等房主回覆，攤子不動
      stall({ ...a, mine, sway: true }); el.innerHTML = !mine ? lounge() : a.k === 'ring' ? ask({ title: '套圈圈', text: '圈圈晃到想要的獎品上面就丟，只有一次' }, row([button('toss', '丟！', 'gold')]), 'pt-game1')
        : ask({ title: '第 ' + (a.n + 1) + ' 條 ' + money(X.FISH[a.n][0]), text: '紙網破掉的機會 <b>' + X.FISH[a.n][1] + '%</b>' + (a.n ? '，破了 ' + money(a.pot) + ' 全部放生' : '') }, row([...(a.n ? [button('do:net', '收網<small>拿 ' + money(a.pot) + '</small>')] : []), button('do:scoop', '撈！', 'gold')]), 'pt-game1'); return;
    }
    if (!mine) { el.innerHTML = lounge(); return; }
    if (!['rps', 'bet', 'fist'].includes(a.k)) arena(null);
    const exhibit = d?.court && caseFor(d.court, d.b);
    const stake = () => {
      if (d?.court) return d.b === ME ? '贏了就無罪，' + (p.merit >= X.GRACE ? '輸了會花 ' + X.GRACE + ' 點功德擋下' : '輸了' + (d.court.charge === 'fraud' ? '' : '加付 ' + money(X.WISH) + ' 訴訟費，') + '送' + COURT_DESTS[d.court.dest]) : (d.ties ? '再平手就定案' : '被告贏了就無罪') + '，輸了送' + COURT_DESTS[d.court.dest] + '。他也能改擲骰子，你這拳就不算';
      const loss = X.quote(s, d.a, d.fee * 2);
      if (d.a !== ME) return '贏了收 ' + money(loss.paid) + (d.stage === 1 ? '，輸了收不到錢' : '，輸了就失去' + lot(d.t));
      return (d.stage === 1 ? '贏了免付' : '贏了就搶到' + lot(d.t)) + '，' + loseText(loss) + saleNote({ sales: [] }, loss);
    };
    const show = (o, buttons, cls) => { el.innerHTML = ask(o, buttons, cls); }, ends = ts => ts.map((t, k) => T[t].name + (ts.length > 1 ? '（' + M.WAYS[k] + '）' : '')).join('或');
    switch (a.k) {
      case 'dice': return show({ art: '<span class="pt-npc">' + hatch('ami') + '</span>', title: '會停在' + ends(a.to), text: X.combo(p) ? '還能重擲 ' + (X.combo(p).rerolls - s.rolled + 1) + ' 次' : '阿米幫你看過了，要重擲嗎？' }, row([button('do:again', '重擲'), button('do:keep', '就走這個', 'gold')]));
      case 'step': return show({ title: a.to.length > 2 ? '雯雯幫你多走幾步？' : '雯雯：要多走 1 步嗎？' }, row(a.to.map((ts, k) => button('do:step:' + k, '<b>走 ' + (a.n + k) + ' 步</b>' + thumb(ts[0]) + '<span>停在' + ends(ts) + '</span>' + (ts.length > 1 ? '' : '<small>' + brief(ts[0]) + '</small>'))), 'pt-ways'));
      case 'way': return show({ title: '往哪邊走？', text: '還有 ' + a.left + ' 步' }, row(a.to.map((t, w) => {
        const far = Math.min(...reds().filter(t => t === view.gifts[w] || M.side(t) === w).map(t => M.ahead(M.FORK, t)));   // 假的也算，不然對得出真假
        return button('do:way:' + w, '<b>' + '↗↙'[w] + ' ' + M.WAYS[w] + '</b>' + thumb(t) + '<span>停在' + T[t].name + '</span><small>' + brief(t) + '</small><small class="pt-far">' + img('rich/gift.webp') + (far <= a.left ? '拿得到！' : far + ' 格外') + '</small>');
      }).reverse(), 'pt-ways'));   // 斜角地圖上南圈在左、北圈在右
      case 'lot': {   // 買不買、蓋不蓋，都自己決定
        const x = T[a.t], then = preview(a);
        const fee = X.rent(then, a.t), after = then.lots[a.t], refund = a.lv ? X.buildRefund(p, a.fee) : 0;
        const raised = a.lv ? [] : X.linked(then, a.t, ME).filter(t => X.rent(then, t) > X.rent(s, t));
        const title = a.lv ? (s.lots[a.t].owner === ME ? '' : '幫隊友' + name(s.lots[a.t].owner) + '把') + x.name + (s.lots[a.t].owner === ME ? '要' : '') + '加蓋成' + X.HOUSE[a.lv + 1] + '嗎？' : a.passed ? '要補買剛路過的' + x.name + '嗎？' : '買下' + x.name + '？';
        const rent = after.shut >= s.round ? '解封後的過路費是 ' : after.wrap ? '過路費暫時由' + name(after.wrap.by) + '收，金額是 '
          : a.lv ? '過路費從 ' + money(X.rent(s, a.t)) + ' 漲到 ' : '別人踩到' + x.name + '，你收 ';
        const nearby = raised.map(t => '<br>' + T[t].name + '的過路費也漲到 ' + money(X.rent(then, t))).join('');
        return show({ art: img(a.lv ? house(after) : art(a.t), 'pt-thumb'), title,
          text: rent + money(fee) + nearby + '<small>' + (refund ? '退 ' + money(refund) + '，' : '') + (a.lv ? '蓋' : '買') + '完還有 ' + money(p.cash - a.fee + refund) + ' 現金</small>' },
          row([button('do:skip', a.lv ? '先不蓋' : '不買'), button('do:build', (a.lv ? '加蓋' : '買下') + '<small>' + money(a.fee) + '</small>', 'gold')]));
      }
      case 'evil': {
        if (aim?.who.length) break;
        const v = p.evil, f = X.EVILS[v.id], can = id => list.some(x => x.startsWith(id));
        return show({ art: npc(ME), title: '你是' + f.n, text: '停在玩家那格：' + f.d + '。' + (v.hold ? '<br>綁著' + X.god({ k: v.hold }).n + '，下一招威力 ×2。' : '') + (v.gang.length ? '<br>小弟 ' + v.gang.length + ' 個，下次整人多搶 ' + money(X.HEAD * v.gang.length) + '。' : '') },
          row([button('do:die', '加骰子<small>' + (a.n > 2 ? '加好了' : money(X.MORE)) + '</small>', '', !can('die')), button('do:skin', '換身分<small>' + money(X.SKIN) + '，用抽的</small>', '', !can('skin')), button('slam', f.slam + '<small>' + (v.slam ? '直接找人，' + money(X.SLAM) : '這局用過了') + '</small>', '', !can('slam')), button('do:prowl', '擲 ' + a.n + ' 顆<small>往前往後自己選</small>', 'gold')], 'pt-evil'), 'has-npc');
      }
      case 'dir': {
        if (!aim?.tiles.length) { aim = { id: 'dir', tiles: a.to.map(x => x.t), who: [], exit: ' ' }; return pick(); }
        const o = a.to.find(x => x.t === aim.at);
        return show({ title: T[o.t].name + '<em class="pt-hop">' + (o.way < 0 ? '往回' : '往前') + ' ' + o.n + ' 步</em>', text: prowl(o.t) + '<small>擲出 ' + o.n + ' 點，往前往後自己選。點地圖換一格</small>' },
          row([button('nudge:-1', '◀').replace('<button', '<button aria-label="上一格"'), button('nudge:1', '▶').replace('<button', '<button aria-label="下一格"'), button('go', '就去這裡', 'gold')]), 'pt-pick');
      }
      case 'ghost': {   // 鬼的回合：怨氣滿了先問要不要用
        if (aim?.who.length) break;
        const full = p.grudge >= X.GRUDGE, foe = X.nemesis(s, p);
        return show({ art: npc(ME), title: '你是鬼', text: (full ? '怨氣滿了' + (view.reborn ? '，投胎的名額已經被用掉' : '') : '怨氣 ' + p.grudge + '/' + X.GRUDGE + '，集滿可以' + (view.reborn ? '' : '投胎或') + '附身') + (foe == null ? '' : '。仇人是' + name(foe) + '，整到怨氣加倍') },
          (full ? row([...(list.includes('rebirth') ? [button('do:rebirth', glyph('lotus') + '<span>投胎</span><small>帶 ' + money(X.REBORN) + ' 回來當活人</small>')] : []), ...(list.some(x => x.startsWith('hex')) ? [button('possess', glyph('strings') + '<span>附身</span><small>他下次走到哪由你決定</small>')] : [])], 'pt-ways') : '') +
          row([button('do:float', '擲骰子<small>點數以內想停哪就停哪</small>', 'gold')]), 'has-npc');
      }
      case 'drift': {
        if (!aim?.tiles.length) { aim = { id: 'drift', tiles: a.to, who: [], exit: ' ' }; return pick(); }
        return show({ title: T[aim.at].name, text: scheme(aim.at) },
          row([button('nudge:-1', '◀').replace('<button', '<button aria-label="上一格"'), button('nudge:1', '▶').replace('<button', '<button aria-label="下一格"'), button('go', '飄過去', 'gold')]), 'pt-pick');
      }
      case 'steer': {
        if (!aim?.tiles.length) { aim = { id: 'steer', tiles: a.to.map(x => x.t), who: [], exit: ' ' }; return pick(); }
        const o = a.to.find(x => x.t === aim.at), hint = brief(o.t, s.turn);
        return show({ title: '讓' + name(s.turn) + '走去' + T[o.t].name + '<em class="pt-hop">' + (o.way < 0 ? '往回' : '往前') + ' ' + o.n + ' 步</em>', text: hint },
          row([button('nudge:-1', '◀').replace('<button', '<button aria-label="上一格"'), button('nudge:1', '▶').replace('<button', '<button aria-label="下一格"'), button('go', '就去這裡', 'gold')]), 'pt-pick');
      }
      case 'fist': { const n = X.god(a.g).n; arena({ a: ME, b: 'g', saint: a.g, title: '比大小！', text: '對手是' + n }); return show({ text: '點數大的贏。贏了綁走' + n + '，下一招威力 ×2；輸了吐出三成現金' }, row([button('do:fist', '擲骰子', 'gold')])); }
      case 'raid': {
        const l = s.lots[a.t], n = Math.min(l.lv, p.evil.hold ? 2 : 1), then = { ...s, lots: s.lots.map((x, t) => t === a.t ? { ...x, wrap: { by: ME, left: 0, seal: true } } : x) };
        return show({ art: thumb(a.t), title: name(l.owner) + '在' + T[a.t].name + '的' + X.HOUSE[l.lv], text: '要怎麼弄？' }, row([
          button('do:smash', '砸店<small>' + (list.includes('smash') ? '拆 ' + n + ' 層，馬上拿 ' + money(X.rubble(s, a.t, n)) : '小昕罩著，拆不掉') + '</small>', '', !list.includes('smash')),
          button('do:tape', '貼封條<small>' + (list.includes('tape') ? '過路費 ' + money(X.rent(then, a.t)) + ' 歸你，等屋主回來撕' : '已經貼過了') + '</small>', 'gold', !list.includes('tape'))]));
      }
      case 'mode':
        if (aim?.clock) return show({ art: sprite(X.MODES.time.art, 'pt-thumb'), title: '要玩多久？', text: X.MODES.time.d }, row(X.MODES.time.mins.map(n => button('do:mode:time:' + n, n + ' 分鐘', 'gold'))) + row([button('back', '換玩法')]));
        if (aim?.teams) {
          const side = s.players.map((_, i) => aim.teams[i] ?? i % 2), id = 'mode:team:' + side.join(''), ok = list.includes(id);
          return show({ title: '誰跟誰一隊？', text: ok ? '點人就換隊' : '兩隊人數要一樣，或只差一個人' }, '<div class="pt-squads">' + TEAM.map((n, k) => '<div style="--player:' + SHADES[k][0] + '"><b>' + n + '</b>' + s.players.filter(p => side[p.i] === k).map(p => button('side:' + p.i, chest(p.i) + '<span>' + nick(p.i) + '</span>').replace('<button', '<button aria-label="' + nick(p.i) + '在' + n + '，點一下換隊"')).join('') + '</div>').join('') + '</div>' +
            row([button('back', '換玩法'), button('shuffle', '隨機分'), button('do:' + id, '開始', 'gold').replace('<button', ok ? '<button' : '<button disabled')]));
        }
        const bots = s.players.map(p => +!human(p.i)), real = bots.filter(x => !x).length, evil = 'mode:evil' + (real < X.MODES.evil.evil || real === bots.length ? '' : ':' + bots.join(''));   // 真人滿 4 個，電腦就是公開的老百姓；不到 4 個是練習局
        return show({ title: '擲骰買地，踩到別人的地就付錢', text: '限輪快打以外，越玩過路費越貴' }, row(Object.entries(X.MODES).map(([k, m]) => button(m.mins ? 'clock' : m.team ? 'squad' : m.evil ? 'do:' + evil : 'do:mode:' + k, modeArt(k).replace(' class="pt-place"', m.art ? ' class="icon"' : '') + '<b>' + m.n + '</b>' + (k === 'quick' ? '<i>新手推薦</i>' : '') + '<small>' + (k === 'quick' ? '玩 ' + X.rounds(k, s.players.length) + ' 輪，總資產最高的人贏' : m.team > s.players.length ? '分紅藍兩隊，要 ' + m.team + ' 個人以上才能玩' : m.evil > s.players.length ? '大富翁加狼人殺，要 ' + m.evil + ' 個人以上才能玩' : m.evil > real ? '大富翁加狼人殺。真人不到 ' + m.evil + ' 個是練習局，電腦也會拿到身分' : m.d) + '</small>').replace('<button', (m.team || m.evil) > s.players.length ? '<button disabled' : '<button')), 'pt-modes'));
      case 'spook': {   // 這格有誰、有沒有房子，挑一樣來整
        const prey = [...new Set(list.filter(id => id.startsWith('spook')).map(id => +id.split(':')[2]))], to = prey.length === 1 ? prey[0] : aim?.to, l = s.lots[a.t];
        const house = list.includes('haunt') ? [button('do:haunt', '去' + name(l.owner) + '的' + X.HOUSE[l.lv] + '鬧鬼<small>下一個踩到的人免付過路費</small>')] : [];
        return to == null ? show({ art: npc(ME), title: '要整誰？' }, row(prey.map(i => target(i, '資產 ' + money(X.total(view, i))))) + (house.length ? row(house) : ''), 'has-npc')
          : show({ art: npc(to, POSE.cry), title: '怎麼嚇' + name(to) + '？' }, row(list.filter(id => id.startsWith('spook') && id.endsWith(':' + to)).map(id => { const k = X.SPOOKS[id.split(':')[1]]; return button('do:' + id, sprite(k.art, 'pt-thumb') + '<span>' + k.n + '</span><small>' + k.d + '</small>'); }), 'pt-ways') + (prey.length > 1 ? row([button('back', '換一個人')]) : house.length ? row(house) : ''), 'has-npc');
      }
      case 'scam': return show({ art: extra('scam'), title: '要加入投資群組嗎？', quote: X.FOLKS.scam.q, text: '每回合不是漲五成，就是整筆被捲走。隨時能領出來' }, row([button('do:nah', '不理他'), button('do:invest', '投資 ' + money(X.INVEST), 'gold', !list.includes('invest'))]), 'has-npc');
      case 'crown': return show({ art: npc(ME, POSE.joy), title: '冠軍特權', text: '幫最後一名的' + name(a.to) + '挑一套造型上台' }, looks(a.to, 'crown'), 'has-npc');
      case 'outfit': {
        const jail = a.place === 'jail';
        return show({ title: jail ? '花臂刺哪一隻？' : '挑一套護具', text: '選好就穿到這局結束' },
          row(list.map((id,k) => button('do:' + id, emblem(jail ? 9+k : k ? 8 : 3) + (jail ? ['小貓','小狗'] : ['炫炮金','螢光粉'])[k])), 'pt-styles'));
      }
      case 'imprint': return studio(el, a);
      case 'portal': return show({ title: '從哪間醫院出發？', text: '下回合從門口起步' },
        row(X.HOSPITALS.map(t => button('do:portal:' + t, thumb(t) + T[t].name, p.pos === t ? 'gold' : '')), 'pt-ways'));
      case 'jail': return show({ art: sprite('jail', 'pt-thumb'), title: '你在二林監獄', text: '還要蹲 ' + a.left + ' 回合，關著的時候收不到過路費' }, row([button('do:sit', '繼續蹲'), ...(list.includes('bail') ? [button('do:bail', '繳保釋金<small>' + money(a.fee) + '，馬上出來</small>', 'gold')] : [])]));
      case 'ward': return show({ art: sprite('fx-bed', 'pt-thumb'), title: '你在醫院', text: '逃出去就馬上擲骰子，還會穿著病患服 ' + X.GOWN + ' 回合，直接付過路費打 ' + X.PITY * 10 + ' 折。沒逃掉就躺完這回合' }, row([button('do:sit', '乖乖躺著'), button('do:flee', '逃院<small>成功率 ' + X.FLEE * 100 + '%</small>', 'gold')]));
      case 'stylist': return aim?.to != null
        ? show({ title: '幫' + name(aim.to) + '挑一套', text: RULE }, looks(aim.to, 'look:' + aim.to) + row([button('back', '換一個人')]))
        : show({ art: extra('stylist', true), title: '今天要改造誰？', quote: X.FOLKS.stylist.q }, row(X.live(s).map(p => target(p.i, worn(p.i)))), 'has-npc');
      case 'seer': {
        const i = aim?.to, fee = money(X.SEER), sign = k => { const [n, amt] = X.OMENS[k]; return '<span class="pt-slip ' + (amt > 0 ? 'good' : 'bad') + '"><b>' + n + '</b></span><span>塞紅包 ' + fee + '</span><small>當場' + (amt > 0 ? '撿到 ' : '賠掉 ') + money(amt) + '</small>'; };
        if (i == null) return show({ art: extra('seer'), title: '要算誰的命？', quote: X.FOLKS.seer.q, text: '吉凶當場應驗' }, row(X.live(s).map(p => target(p.i))), 'has-npc');
        const paid = k => list.includes('bribe:' + i + ':' + k) ? [button('do:bribe:' + i + ':' + k, sign(k), 'gold')] : [];
        return show({ title: '算' + name(i) + '的命' }, row([...paid(4), button('do:cast:' + i, sprite('fx-sticks', 'pt-thumb') + '<span>擲骰子</span><small>免費，凶多吉少</small>'), ...paid(0)], 'pt-ways') + row([button('back', '換一個人')]));
      }
      case 'toll': {
        const fee = X.mercy(p, a.fee), holy = X.holy(p, a.fee), pay = X.quote(s, ME, fee), loss = X.quote(s, ME, a.fee * 2);
        const where = s.lots[a.t].owner === a.to ? '你踩到' + name(a.to) + '在' + T[a.t].name + '的' + X.HOUSE[s.lots[a.t].lv] : '你在' + T[a.t].name + '，' + (s.lots[a.t].wrap?.seal ? '這間被貼了封條，雙倍' : '') + '過路費要付給' + name(a.to);
        const label = holy ? '神明打 1 折，' + (pay.bust ? '還是會破產' : '花 ' + X.TITHE + ' 點功德') : pay.bust ? '會破產' : !pay.paid ? '沒錢可付' : pay.paid < fee ? '付光現金' : (fee < a.fee ? X.PITY * 10 + ' 折，剩 ' : '剩 ') + money(pay.left);
        const payButton = pay.paid ? '付 ' + money(pay.paid) : '結算';
        return show({ art: npc(a.to, POSE.joy) + thumb(a.t), title: '過路費 <em>' + money(a.fee) + '</em>', text: where + '。不想付就比一場，贏了免付，' + loseText(loss) + saleNote(pay, loss) },
          row([button('do:pay', payButton + '<small>' + label + '</small>'), button('do:duel', '猜拳', 'gold'), button('do:duel:dice', '擲骰子<small>比誰大</small>', 'gold'), ...(list.includes('free') ? [button('do:free', cardArt('free'), 'pt-pass')] : [])]) + (list.some(x => x.startsWith('treat:')) ? '<p class="pt-treat">出「嫁禍卡」，叫誰付？</p>' + row(list.filter(x => x.startsWith('treat:')).map(x => face(+x.slice(6), 'do:' + x))) : ''), 'has-npc');
      }
      case 'bet': arena(d.court ? { a: d.a, b: d.b, court: d.court, title: '押誰會贏？', text: exhibit.n + ' → ' + COURT_DESTS[d.court.dest], shout: exhibit.reply } : { a: d.a, b: d.b, talk: d.talk, title: '押誰會贏？' }); return show({ title: '押誰會贏？', text: '押中拿 ' + money(X.BET) + (d.court ? '，逾時不押' : '，也可不押注') }, row([...[d.a, d.b].map(i => face(i, 'do:bet:' + i)), button('do:bet:pass', '不押注<small>先觀戰</small>')]));
      case 'rps': arena(d.court ? { a: d.a, b: d.b, court: d.court, title: d.ties ? '最後一次機會' : d.b === ME ? '怎麼上訴？' : '猜拳上訴', text: exhibit.n, shout: d.ties ? '再來一次！' : exhibit.reply } : { a: d.a, b: d.b, talk: { [d.a === ME ? d.b : d.a]: d.talk[d.a === ME ? d.b : d.a] }, title: '你要出什麼？' }); return show({ text: stake() }, fists('rps', list.includes('rps:pass') ? [button('do:rps:dice', '<i class="pt-die"></i><span>擲骰子</span>'), button('do:rps:pass', '不上訴')] : []));
      case 'greed': {
        const loss = X.quote(s, ME, a.fee * 2);
        return show({ art: npc(ME, POSE.joy) + thumb(a.t), title: '贏了，免付！', text: '再贏一次，' + lot(a.t) + '就歸你。' + saleNote({ sales: [] }, loss) },
          row([button('do:stop', '見好就收'), button('do:more', (s.duel.dice ? '再擲' : '再猜') + '一次<small>' + loseText(loss) + '</small>', 'gold')]), 'has-npc');
      }
      case 'prank': {   // 猜拳贏了：改名、換髮型、頭上放大便，挑一種
        const it = name(a.to), c = s.players[a.to].c, exit = a.only ? button('do:cancel', '取消，換別的') : button('back', '返回'), again = row([exit]), choice = (key, art, n, d) => button(key, art + '<b>' + n + '</b><small>' + d + '</small>');
        if (aim?.prank === 'name') return rename(el, a, again);
        if (aim?.prank === 'hair') return show({ title: '幫' + it + '剪頭髮', text: '要頂 ' + X.HAIR + ' 回合' }, row(X.HAIRS.map((n, k) => button('do:hair:' + k, groom(c, k) + '<span>' + n + '</span>')), 'pt-looks') + again);
        if (aim?.prank === 'ink') return easel(el, a.to, a.only ? button('do:cancel', '取消') : exit);
        return show({ art: npc(a.to, POSE.cry), title: '贏了！怎麼整' + it + '？' }, row([...(list.includes('ink:0') ? [choice('prank:ink', sprite('fx-pen', 'pt-thumb'), '畫臉', '親手畫花他')] : []), choice('prank:name', sprite('fx-tag', 'pt-thumb'), '改名', '自己取名字'), choice('prank:hair', sprite('svc-wig', 'pt-thumb'), '換髮型', '剪壞他的頭'), ...(list.includes('poop') ? [choice('do:poop', sprite('fx-poop', 'pt-thumb'), '放大便', '頂在頭上')] : [])], 'pt-ways'));
      }
      case 'nope': return show({ art: npc(a.by, POSE.joy) + plot(a.c).art, title: name(a.by) + (a.c === 'hire:nurse' ? '要把你強制送醫！' : plot(a.c).at === 'garage' ? '要對你「' + plot(a.c).n + '」！' : a.c.startsWith('hire') ? '叫' + plot(a.c).n + '來找你！' : '要整你！'), text: plot(a.c).d }, row([button('do:take', '算了，讓他整'), button('do:nope', '想得美！', 'gold')]), 'has-npc');
      case 'pick': return show({ art: '<span class="pt-npc">' + hatch('geng') + '</span>', title: '沛董幫你偷看', text: '選一張' }, row(a.two.map((k, n) => button('do:pick:' + n, img('rich/' + X.evArt(a.type, k) + '.webp', 'pt-thumb') + '<span>' + X.EVENTS[a.type][k][0] + '</span><small>' + X.EVENTS[a.type][k][1] + '</small>')), 'pt-ways'), 'has-npc');
    }
    if (aim?.id === 'sue') return show(aim.to == null ? { art: npc(ME, POSE.mad), title: '要告誰？', text: '至少兩個人投有罪，而且比放過多，就抓。抓到壞人，投對的各拿 ' + money(X.PAYS.fine) + '，再平分黑錢；抓錯人，投有罪的各罰 ' + money(X.PAYS.fine) + '。整局只能告一次' } : { art: npc(aim.to, POSE.cry), title: '告' + name(aim.to) + '，怎麼說？' }, (aim.to == null ? row(aim.who.map(i => face(i, 'to:' + i))) : row(SUE.map((x, k) => button('do:sue:' + aim.to + ':' + k, x)), 'pt-says')) + row([button('back', '返回')]), 'has-npc');
    if (aim) {
      const exit = aim.exit || button('back', '返回'), info = { art: aim.card ? cardArt(aim.card, 'mid') : aim.ult ? powerIcon(p.c, 'pt-power') : '', title: aim.title, quote: aim.quote, text: aim.text };
      if (aim.card === 'dress' && aim.to != null) return show({ title: '幫' + name(aim.to) + '挑一套', text: RULE }, looks(aim.to, 'card:dress:' + aim.to) + row([button('back', '返回')]));
      if (aim.card === 'ink' && aim.to != null) return easel(el, aim.to);
      if (aim.who.length && X.CARDS[aim.card]?.marketOnly) {
        const cash = aim.card === 'exchangeCash';
        const have = cash ? '你有 ' + money(p.cash) : X.mine(view, ME).length ? '你有 ' + property(ME) : '你還沒有房子';
        return show({ ...info, text: have + '<br>跟誰交換全部' + (cash ? '現金' : '房子') + '？' },
          row(aim.who.map(i => face(i, named(i), NOTE[aim.card](view.players[i])))) + row([exit]));
      }
      if (aim.laps) return show({ ...info, text: '要跑哪一圈？' }, row([0, 1].map(w => { const n = X.lap(view, p, w).prey.length; return button('do:ult:' + w, ['北圈', '南圈'][w] + '<small>' + (n ? '抓得到 ' + n + ' 個人' : '現在沒有人') + '</small>', 'gold'); })) + row([exit]));
      if (aim.who.length) return show({ ...info, text: aim.text + (aim.card === 'pact' ? '。跟誰？' : X.CARDS[aim.card]?.self ? '。選誰？' : '。要整誰？') }, row(aim.who.map(i => face(i, named(i), (NOTE[aim.card] || aim.note)?.(view.players[i])))) + row([exit]));
      if (aim.at != null) {
        const t = aim.at, step = ['cone', 'mine'].includes(aim.card) && [M.ahead(p.pos, t), M.ahead(t, p.pos)];
        const wrap = aim.ult && p.c === 'xin', stage = aim.ult && p.c === 'wen', l = view.lots[t];
        const hint = wrap ? (!X.foe(view, ME, l.owner)
          ? (l.lv === 3 ? '豪宅送一張免付券' : '免費升為' + X.HOUSE[X.wrapLevel(view, l)]) + '。' + (l.owner === ME ? '你' : name(l.owner))
          : X.role(p).rounds + ' 輪內租金歸你。' + name(l.owner)) + '擲骰 ' + X.WRAP + ' 次各少 1 步'
          : stage ? '對手往台前靠近最多 3 格，你到場後再擲骰' : '';
        return show({ art: aim.card ? cardArt(aim.card, 'mid') : thumb(t), title: AREA.includes(aim.card) ? lineName(t) : T[t].name, text: [contents(t), wrap ? name(l.owner) + '的' + X.HOUSE[l.lv] : step ? (step[0] <= step[1] ? '前方 ' + step[0] + ' 格，自己也會踩到' : '身後 ' + step[1] + ' 格') + (l.owner != null ? '，' + name(l.owner) + '的' + X.HOUSE[l.lv] : '') : AREA.includes(aim.card) ? aim.hit.map(x => name(view.lots[x].owner) + '的' + T[x].name).join('、') : ['worker', 'mart'].includes(aim.card) ? '自己的' + X.HOUSE[view.lots[t].lv] : ground(t, aim.to ?? ME)].filter(Boolean).join('。') + '<small>' + (hint || aim.tip || '點地圖或按箭頭換一格') + '</small>' },
          row([exit, ...(aim.tiles.length > 1 ? [button('nudge:-1', '◀').replace('<button', '<button aria-label="上一格"'), button('nudge:1', '▶').replace('<button', '<button aria-label="下一格"')] : []), button('go', wrap ? '包這間' : stage ? '開趴！' : GO[aim.card] || (X.LURES[aim.id?.slice(4)] ? '放在這裡' : '就去這裡'), 'gold')]), 'pt-pick');
      }
      return show({ ...info, text: aim.text + (aim.why ? '<small>' + aim.why + '</small>' : '') }, row(!aim.go ? [exit] : [exit, button('go', aim.ult ? '放大招！' : '出牌', 'gold')]));
    }
    hand(el, p, list);
  }
  // 身上的狀態：一個一顆小圖示，數字是剩幾回合，點下去看說明（folk）
  const ILL = p => p.ride === 'pink' ? ['svc-spike', '轎班拉肚子', '少擲 1 顆骰子，停在彰基或員基打針才會好'] : ['svc-flat', '輪胎漏氣', '少擲 1 顆骰子，回到載具店換輪胎就好'];   // 載具壞掉：圖、名字、怎麼好
  const buffs = p => {
    const chip = (cls, art, n, label) => '<button data-key="folk:' + p.i + '" class="' + cls + '" aria-label="' + label + (n ? '，剩 ' + n : '') + '">' + art + (n ? '<i>' + n + '</i>' : '') + '</button>', g = p.god && X.god(p.god);
    return [p.fund && chip('bad', sprite('npc-scam'), 0, '投資群組，帳面 ' + money(p.fund.n)), view.stamp === p.i && chip('good', sprite('fx-bill'), 0, '全場過路費都歸' + name(p.i)), g && chip(g.bad ? 'bad' : 'good', idol(p.god), p.god.k === 'poor' ? p.god.left : p.god.left + 1, g.n), view.hunt?.to === p.i && chip('bad', pic6('walk', 3), M.far(view.hunt.t, p.pos), '窮神在追你，差幾步'),
      p.dress && chip('bad', chest(p.i), p.dress.left + 1, '變裝'), p.hair && chip('bad', chest(p.i), p.hair.left + 1, X.HAIRS[p.hair.k]), p.gown && chip('good', chest(p.i), p.gown, '病患服，過路費 ' + X.PITY * 10 + ' 折'), p.poop && chip('bad', sprite('fx-poop'), 0, '頭上有大便'), p.ink && chip('bad', sprite('fx-pen'), 0, '臉被畫花'), p.alias != null && chip('bad', sprite('fx-tag'), 0, '被改名'), p.heart && chip('good', sprite('twin-pond'), Math.max(1, p.heart.until - view.round), '跟' + name(p.heart.i) + '賺賠都對半，住院坐牢也一起'), p.pal && chip('good', head(s.players[p.pal.i].c, ''), Math.max(1, p.pal.until - view.round + 1), '跟' + name(p.pal.i) + '結盟'),
      p.hex != null && chip('bad', glyph('strings', 'pt-cel'), 0, '被' + name(p.hex) + '附身'), p.film > 0 && chip('bad', sprite('fx-film'), p.film, '包膜，擲骰少 1 步'), p.ride && chip('good', sprite('fx-' + p.ride), 0, X.RIDES[p.ride].n), p.lame && chip('bad', sprite(ILL(p)[0]), 0, ILL(p)[1] + '，' + ILL(p)[2]), ...p.allies.map(c => '<button data-key="folk:' + p.i + '" class="ally" aria-label="搭檔' + who(c) + '，' + X.role(p, c).ally + '">' + pod(c) + '<span>' + (X.combo(p) ? '★ ' : '') + X.role(p, c).tag + '</span></button>'), p.free > 0 && chip('good', sprite('svc-bouquet'), p.free, '過路費免付'),
      p.slow && chip('bad', sprite('fx-turtle'), p.slow, '烏龜'), p.flip && chip('bad', sprite('fx-uturn'), 0, '倒著走'), p.bomb != null && chip('bad', sprite('fx-bomb'), p.bomb, '定時炸彈')].filter(Boolean).join('');
  };
  // 平常的操作列：左邊一整塊操作盤（大招圓牌鑲在左端，牌架上刻著現金，手牌插在後面，身上的狀態排在上面），右邊擲骰子。有坐騎的人可以選要擲幾顆
  function hand(el, p, list) {
    const can = id => list.some(x => x === id || x.startsWith(id + ':')), ready = p.rage >= X.RAGE, n = p.cards.length, most = X.throws(s, p), k = Math.min(count || most, most), pickable = list.includes('roll:1');
    el.innerHTML = '<div class="pt-main">' +
      button('use:ult', ui('flame', 'pt-flame') + ui('flame', 'pt-flame lit') + powerIcon(p.c) + (ready ? '<span>' + (X.combo(p) ? '組合技！' : '大招！') + '</span>' : ''), 'pt-ult' + (ready ? ' ready' : '')).replace('<button', '<button aria-label="大招 ' + (X.combo(p)?.n || skillOf(p.c).n) + '，怒氣 ' + p.rage + '，滿 ' + X.RAGE + ' 才能放" style="--rage:' + p.rage / X.RAGE + '"') +
      '<div class="pt-rack' + (n ? '' : ' none') + '"><div class="pt-buffs">' + buffs(p) + '</div><div class="pt-hand">' + p.cards.map((c, k) => button('use:card:' + c, cardArt(c), can('card:' + c) ? 'can' : '').replace('<button', '<button style="--k:' + (k - (n - 1) / 2) + '" aria-label="' + X.CARDS[c].n + '，' + X.CARDS[c].d + '"')).join('') + '</div><p class="pt-till"><span>現金</span><b>' + money(p.cash) + '</b></p></div>' +
      '<div class="pt-throw"><div class="pt-lounge">' + (can('sue') ? button('sue', sprite('npc-cop') + '告人', 'pt-yield hot') : '') + (can('cashout') ? button('do:cashout', sprite('npc-scam') + '領出 ' + money(p.fund.n), 'pt-yield') : '') + (can('yield') ? button('yield', sprite('fx-flag') + '投降', 'pt-yield') : '') + '</div>' + (pickable ? '<div class="pt-count" role="group" aria-label="要擲幾顆骰子">' + Array.from({ length: most }, (_, x) => button('count:' + (x + 1), '<i></i>'.repeat(x + 1), x + 1 === k ? 'on' : '').replace('<button', '<button aria-label="擲 ' + (x + 1) + ' 顆" aria-pressed="' + (x + 1 === k) + '"')).join('') + '</div>' : '') +
      button(k < most ? 'do:roll:' + k : 'do:roll', ui('roll') + '<span>' + (p.slow ? '走 1 步' : '擲骰子') + '</span>', 'pt-gobtn') + '</div></div>';
  }

  // 只留本機最近 30 局，單機、連線分開，角色不等於真人。以同局同座號去重，不保存暱稱或房號。
  const won = order => order[0].i === ME || order[0].evil && X.guilty(s, s.players[ME]) || order[0].team != null && order[0].team === s.players[ME].team;
  function record(order) {
    const { chars, seed } = H.game, id = [seed, ME, s.mode, ...chars].join('.'), key = 'qsj.party.history.1.' + (H.online ? 'room' : 'solo');
    const row = { id, place: won(order) ? 1 : order.findIndex(r => r.i === ME) + 1, got: stats.got, paid: stats.paid[ME], rivals: stats.rivals };
    let games = [row], saved = false;
    try {
      const old = JSON.parse(localStorage.getItem(key) || '[]');
      const valid = Array.isArray(old) ? old.filter(x => x && typeof x.id === 'string' && Number.isInteger(x.place) && x.rivals && typeof x.rivals === 'object') : [];
      games = valid.some(x => x.id === id) ? valid : [row, ...valid].slice(0, 30);
      if (games !== valid) localStorage.setItem(key, JSON.stringify(games));
      saved = true;
    } catch { games = [row]; }
    const losses = X.COLLEAGUES.map(c => ({ c, sum: games.reduce((n, g) => n + (Number.isSafeInteger(g.rivals[c]) ? g.rivals[c] : 0), 0) })).sort((a, b) => b.sum - a.sum);
    const rival = losses[0], wins = games.filter(x => x.place === 1).length;
    return '<div class="pt-history"><b>' + (s.mode === 'team' ? '你這隊' + (won(order) ? '贏了' : '輸了') : '你這局第 ' + row.place + ' 名') + ' ・ 過路費含對決</b>收進 ' + money(row.got) + '　付出 ' + money(row.paid) +
      '<small>' + (saved ? '本機' + (H.online ? '連線' : '單機') + '近 ' + games.length + ' 局，奪冠 ' + wins + ' 次' : '本機無法儲存，只顯示這局') +
      (rival.sum ? '<br>付最多給「' + who(rival.c) + '」這個角色，共 ' + money(rival.sum) : '') + '</small></div>';
  }
  function over() {
    H.over = true;
    const order = X.board(s), champ = order[0], bye = line(champ.c, true), badge = (k, title) => {
      const top = Math.max(...stats[k]), i = stats[k].indexOf(top);
      return top ? '<div>' + chest(i) + '<span><b>' + title[0] + '</b><small>' + name(i) + '　' + title[1](top) + '</small></span></div>' : '';
    };
    const mode = X.MODES[s.mode], quit = s.bust != null && name(s.bust), why = { time: s.mins + ' 分鐘到，總資產最多的人贏', knock: '留到最後的人贏', last: '玩滿 ' + s.last + ' 輪，總資產最多的人贏', bust: quit + '破產了，剩下的人比總資產', yield: quit + '投降了，剩下的人比總資產', goal: name(champ.i) + '的總資產先到 ' + money(mode.goal || 0) }[s.why];
    const red = s.mode === 'team' && TEAM[champ.team];   // 哪一隊贏
    const comeback = !red && !s.wolf && stats.beforeRound && stats.beforeRound[0].total > (stats.beforeRound.find(r => r.i === champ.i)?.total ?? Infinity);   // 這一輪才加入的人沒有上一輪的名次
    root.innerHTML = '<section class="pt-over">' + ui('confetti', 'pt-confetti') + '<div class="pt-final"><h1>' + (red ? won(order) ? '你們贏了！' : red + '獲勝' : s.wolf && X.guilty(s, s.players[champ.i]) ? won(order) ? '壞人贏了，就是你！' : '壞人贏了！' : comeback ? name(champ.i) + '逆轉奪冠！' : champ.i === ME ? '你贏了！' : nick(champ.i) + '奪冠') + '</h1><p class="pt-because"><b>' + mode.n + '</b>' + (red ? '玩滿 ' + s.last + ' 輪，' + verdict(s) : (s.wolf ? '<span class="pt-why">' + why + '<br></span>壞人是' + s.players.filter(p => X.guilty(s, p)).map(p => '<span class="pt-keep">' + name(p.i) + '</span>').join('、') : why)) + '</p><q>' + bye.quote + '</q>' +
      '<div class="pt-podium">' + [...order.slice(0, 3), ...order.slice(3).slice(-1)].map((r, k) => '<div class="' + (r.i === ME ? 'me' : '') + '" style="--player:' + colors[r.i] + '">' + (k ? '' : ui('crown', 'pt-crown')) + body(r.i, '', k === 0 ? POSE.champ : k === 3 ? POSE.cry : POSE.stand) + '<em>' + (red && k < 3 ? TEAM[r.team] : ['冠軍', '第二名', '第三名', '悲情人物'][k]) + '</em><b>' + nick(r.i) + (s.wolf ? seal(s, r.i) : '') + '</b><strong>' + (r.out ? '出局' : money(r.total)) + '</strong><small>' + (r.out ? '第 ' + r.out + ' 輪' : s.players[r.i].evil ? '變成' + X.EVILS[s.players[r.i].evil.id].n : X.mine(s, r.i).length + ' 棟房子') + '</small></div>').join('') + '</div>' + (order.length > 4 ? '<div class="pt-rest">' + order.slice(3, -1).map((r, k) => '<div style="--player:' + colors[r.i] + '">' + chest(r.i) + '<b>' + (k + 4) + '. ' + nick(r.i) + (s.wolf ? seal(s, r.i) : '') + '</b><strong>' + (r.out ? '第 ' + r.out + ' 輪出局' : money(r.total)) + '</strong></div>').join('') + '</div>' : '') + '</div><div class="pt-extra">' +
      (s.wolf ? '<h2>真相</h2><div class="pt-panel pt-diary">' + (diary(s, true) || '<p>整局風平浪靜</p>') + '</div>' : '') + record(order) + (stats.album.length ? '<h2>本局黑歷史</h2><div class="pt-album">' + stats.album.slice(-6).reverse().map((x, k) => '<figure style="--k:' + (k % 3 - 1) + '">' + (x.ink ? closeup(x.ink, x.ink.ink) : x.h == null ? outfit(x.c, x.k, '', POSE.cry) : groom(x.c, x.h, '', POSE.cry)) + '<figcaption>' + name(x.i) + '<small>' + (x.ink ? '臉部彩繪' : x.h == null ? X.LOOKS[x.c][x.k][0] : X.HAIRS[x.h]) + (x.by == null ? '' : '<br>' + (x.by === x.i ? '自己' : name(x.by)) + (x.ink ? '畫的' : '挑的')) + '</small></figcaption></figure>').join('') + '</div>' : '') +
      '<div class="pt-panel"><div class="pt-awards">' + badge('grabs', ['搶屋大盜', n => '搶走 ' + n + ' 棟']) + badge('stole', ['挖角王', n => '帶走 ' + n + ' 位搭檔']) + badge('unlucky', ['衰神代言人', n => '倒楣 ' + n + ' 次']) + badge('paid', ['冤大頭', n => '付了 ' + money(n)]) + badge('gifts', ['紅包獵人', n => '搶到 ' + n + ' 包']) + '</div></div></div><div class="pt-end">' +
      (H.host ? button('again', '再來一局', 'pt-big gold') + '<div class="pt-row">' + button('seat', H.online ? '回房間' : '換角色') + button('home', '回首頁') + '</div>'
        : '<p class="pt-wait">等房主決定下一局…</p><div class="pt-row">' + button('home', '離開房間') + '</div>') + '</div></section>';   // 按鈕固定在看得到的地方，不用捲到最底
    hurry = false; react(champ.i, true, $('.pt-podium .pt-doll'), true); sfx('cheer'); speak(bye.clip); sing(); H.news();
  }
  // ===== 流程 =====
  async function play(events) {
    for (const [k, e] of events.entries()) {
      const crash = !!rig && RAMPAGE.includes(e.k); if (rig && !crash) { const { i, hit } = rig; rig = null; tokens(); await tell(hit.length ? '窮神毀滅號撞爛 ' + hit.length + ' 棟房子：' + [...new Set(hit)].map(o => name(o) + ' ' + hit.filter(x => x === o).length + ' 棟').join('、') : '路上沒有房子可以撞，窮神毀滅號白跑一趟', i); }   // 暴衝從頭到尾也算同一件事，停下來才算帳
      if (!crash && (e.k !== 'step' || events[k - 1]?.k !== 'step')) { hurry = log.length - at > 1; beat = Date.now(); }   // 走路算同一件事，跳過就直接走到；落後別人兩個動作以上就快轉追上
      if (gait && e.k !== 'step') { gait = null; tokens(); }
      if (!['fist', 'duel', 'bet', 'rps', 'more', 'luck', 'trial', 'verdict'].includes(e.k)) arena(null);
      if (!['ring', 'fish'].includes(e.k)) stall(null);
      // 頭上的剩餘步數：這一段還會走幾步，加上路口停下來後剩的
      const more = e.k === 'step' ? events.slice(k + 1).filter(x => x.k === 'step' && x.i === e.i && x.how !== 'truck').length + (s.ask.left && s.ask.i === e.i && s.ask.k !== 'jail' ? s.ask.left : 0) : 0;
      if (e.k === 'turn' || e.k === 'dice') left = null;
      const next = events[k + 1], on = e.k === 'step' && next?.k === 'step' && next.i === e.i ? next.t : null;
      if (wild && !['step', 'lure', 'gain', 'draw', 'full', 'build'].includes(e.k) && !e.plow) tame();   // 暴衝中途出別的事（滑倒、地雷、撞狗），野豬演員先收掉，換回本人騎著
      try { await SHOW[e.k](e, more, on); } catch (err) { console.error('大富翁演出 ' + e.k, err); rig = jet = sprint = punk = lead = nabbed = null; tame(); cam.held = false; document.querySelectorAll('.pt-actor').forEach(x => x.remove()); document.querySelectorAll('.pt-tokens .away').forEach(x => x.classList.remove('away')); set(e); arena(null); }   // 一段演出壞掉就跳過那一段，不能讓整局卡住
    }
  }
  // 同一場對決只開一個收件匣。只有房主看得到未公開的決定，湊齊後才依引擎順序寫入原本的動作清單。
  const joint = st => H.online && X.JOINT.includes(st.ask.k);
  const seatsFor = st => {
    if (voting(st)) return X.pending(st);
    const d = st.duel;
    return [...(d.stage === 1 ? d.fans.filter(i => d.bets[i] == null) : []), ...(d.dice ? [] : [d.a, d.b].filter(i => d.pick[i] == null))];
  };
  function decision(st, i) {
    if (!joint(st)) return st;
    if (voting(st)) return seatsFor(st).includes(i) ? { ...st, ask: { ...st.ask, i } } : st;
    const d = st.duel;
    return seatsFor(st).includes(i) ? { ...st, ask: { i, k: i === d.a || i === d.b ? 'rps' : 'bet' } } : st;
  }
  let inbox, outgoing;
  function receive(st, n, i, id) {
    if (!H.host || H.end || n !== log.length || /:gone$/.test(id) || !seatsFor(st).includes(i) || !X.options(decision(st, i)).includes(id)) return;
    if (inbox?.n !== n) inbox = { n, ids: new Map() };
    if (!inbox.ids.has(i)) inbox.ids.set(i, id);
    lazy[i] = false;
    if (!busy && at === n) collect();
  }
  function collect() {
    if (!H.host || H.down || H.end || busy || at !== log.length || !joint(s)) return;
    if (inbox?.n !== at) inbox = { n: at, ids: new Map() };
    const box = inbox, seats = seatsFor(s);
    // CPU 在正確的亂數位置才出拳，不能讓兩台電腦一直出同一拳。
    const pending = seats.filter(i => !box.ids.has(i) && !H.drives(i));
    if (pending.length) {
      box.start ??= Date.now();
      const isCourt = !!s.duel?.court, vote = voting(s);
      const due = i => box.start + (vote ? POLLS[s.ask.k] + (i === ME ? 2000 : 12000) : isCourt ? X.COURT_RPS_MS + (i === ME ? 0 : 6800) : (lazy[i] ? SLOW : TIME) + (i === ME ? 0 : 15000));
      clearTimeout(clock);
      clock = setTimeout(() => {
        if (H.down || H.end || busy || box !== inbox || at !== box.n || at !== log.length) return;
        const late = pending.filter(i => due(i) <= Date.now());
        for (const i of late) { box.ids.set(i, null); if (!isCourt && !vote) lazy[i] = true; }
        if (late.includes(ME)) {
          sent = true; panel(); if (isCourt) stopCourtClock(); $('.pt-clock').classList.remove('on');
          if (!vote) arena({ a: s.duel.a, b: s.duel.b, ...(isCourt && { court: s.duel.court }), title: '時間到，這次由電腦代打' });
        }
        if (!isCourt && !vote) for (const i of late) { lazy[i] = true; H.nap?.(i, true); }
        collect();
      }, Math.max(0, Math.min(...pending.map(due)) - Date.now()));
      return;
    }
    clearTimeout(clock);
    let now = s;
    const actions = seats.map(() => {
      // 代打只看放話與原亂數，不讀先提交的拳或押注。法院逾時（null）旁觀者預設不押注；電腦或暫離（undefined）仍依 X.cpu 決定。
      const got = box.ids.get(now.ask.i);
      const id = got ?? (voting(now) ? proxy(now) : got === null && s.duel?.court && now.ask.k === 'bet' ? 'bet:pass' : X.cpu({ ...now, duel: { ...now.duel, bets: {}, pick: {} } }));
      now = X.act(now, id);
      return id;
    });
    inbox = null;
    actions.forEach(id => H.put(id));
    pump();
  }
  function waitDuel() {
    const mine = decision(s, ME), choosing = mine.ask.i === ME && !sent && !resting();
    if (voting(s)) { say(''); if (choosing) countdown(s.ask.k); else stopCourtClock(); if (H.host) collect(); return; }
    if (!choosing) {
      arena({ a: s.duel.a, b: s.duel.b, ...(s.duel.court && { court: s.duel.court }), title: sent ? '已鎖定，等大家決定' : s.duel.dice ? '等大家押注…' : '大家同時押注與出拳中…' });
      say('');
    }
    if (choosing) {
      const ms = s.duel.court ? X.COURT_RPS_MS : (lazy[ME] ? SLOW : TIME);
      if (s.duel.court) {
        const no = at, fallback = mine.ask.k === 'bet' ? 'bet:pass' : 'rps:' + Math.floor(Math.random() * 3);
        startCourtClock(ms);
        courtTimer = setTimeout(() => { if (busy || sent || H.end || H.down || at !== no || at !== log.length) return; run(fallback); }, ms);
      } else { const bar = $('.pt-clock'); bar.style.animationDuration = ms + 'ms'; bar.classList.add('on'); }
    }
    if (H.host) collect();
  }
  // 代打：真的電腦照自己的想法玩。真人不在的時候只幫忙擲骰子，不告人、不投票、晚上不動手，也不能替他投降；人已經離開的，天黑和最後公審當作跑了
  const human = i => i === ME || !!H.seats[i]?.n, proxy = st => { const { i, k } = st.ask; return !human(i) ? X.cpu(st) : ['dark', 'final'].includes(k) && H.off?.[i] === 'left' ? k + ':gone' : st.wolf && AWAY[k] || X.cpu(st, true); };
  const auto = () => { if (s.ask.k === 'imprint' && sleeveDraft?.n === nth()) return imprint(sleeveDraft); const a = proxy(s); return a === 'yield' && human(s.ask.i) ? 'roll' : a; };
  const step = () => {
    const old = s;
    s = X.act(s, log[at++]);
    if (old.round !== s.round) stats.beforeRound = X.rank(s);
    s.events.forEach(tally);
  };
  // 照清單一個一個演。清單演完了，輪到電腦或斷線的人就由我代打；輪到真人就停下來等
  async function pump() {
    if (!view || busy || H.over || partial()) return;   // 圖還在載（載好會把清單補完再開演），或正在演（演完自己會接著看清單）
    if (at === log.length && (joint(s) || !H.drives(s.ask.i))) return rest();
    if (at < log.length && s.ask.i === ME && !sent && (aim || s.ask.k === 'imprint') && nth() === nth(log.length)) {   // 我正在挑人、畫臉、打字，有人加入或時間到：手上的留著
      const n = s.players.length, rang = s.last; while (at < log.length) step();
      const more = s.players.slice(n); for (const p of more) { const need = X.art([p.c]); preload([...need.first, ...need.rest], true); }
      view = fresh(s); paint(); sing(); for (const p of more) talk?.note(nick(p.i) + '加入'); if (rang !== s.last) talk?.note('時間到，這一輪打完就結算'); if (aim?.teams) panel(); return tick();
    }
    busy = true; sent = false; if (aim) drop(); stopCourtClock(); clearTimeout(clock); $('.pt-clock')?.classList.remove('on');
    while (s.ask.k !== 'over') {
      if (partial()) break;
      if (log.length - at > (s.wolf ? 16 : 8)) { while (at < log.length - 1) step(); view = fresh(s); tame(); rig = jet = sprint = punk = gait = trek = left = nabbed = null; mood = []; arena(null); paint(); }   // 離開了一陣子才接回來：中間的直接跳過，從最新這一步看起
      if (at === log.length) { if (joint(s) || !H.drives(s.ask.i)) break; H.put(auto()); }
      step(); panel(); await play(s.events);
      view = fresh(s); paint(); hurry = false;
      if (s.ask.i !== ME && !joint(s) && at === log.length) await wait(160);
    }
    busy = false;
    if (partial()) { sent = true; panel(); return; }
    if (s.ask.k === 'over') { await wait(600); over(); return scrollTo(0, 0); }
    rest();
  }
  // 等人決定。連線時限 40 秒，沒按就幫他選；放著不玩的人之後只等 8 秒，免得大家乾等
  const TIME = 40000, SLOW = 8000, lazy = {};
  let clock = 0, more = -1;   // more：第幾個決定正在畫臉、打字，時間給兩倍
  function rest() {
    stopCourtClock(); clearTimeout(clock); board(); hud(); panel();
    const late = H.host && s.wolf ? s.players.find(p => s.wolf.who[p.i].bot && human(p.i) && X.can(s, 'man:' + p.i)) : null; if (late) { H.put('man:' + late.i); return pump(); }   // 真人接手了電腦的位子：從現在起能押注、能投票
    if (joint(s)) return waitDuel();
    const i = s.ask.i, mine = i === ME;
    if (mine) { if (!aim?.tiles.length) look(s.ask.k === 'lot' ? s.ask.t : spotOf(ME)); if (s.ask.k === 'prank' && !s.ask.only) speak('say-prank'); }
    say(mine ? '' : '等' + name(i) + (s.ask.k === 'mode' ? '挑玩法…' : '決定…'), i);
    tick();
  }
  function extend() { if (more === nth()) return; more = nth(); tick(); if (!H.host) H.send('~'); }   // 房主那邊的鐘也要一起放慢
  function tick() {
    if (joint(s)) return collect();
    stopCourtClock(); clearTimeout(clock); const i = s.ask.i, mine = i === ME, bar = $('.pt-clock');
    if (s.ask.k === 'rps' && s.duel?.court && mine && !H.end && !sent && !resting()) {
      const no = at;
      startCourtClock(X.COURT_RPS_MS);
      courtTimer = setTimeout(() => { if (busy || sent || H.end || at !== no || at !== log.length) return; run('rps:' + Math.floor(Math.random() * 3)); }, X.COURT_RPS_MS);
      return;
    }
    if (s.ask.k === 'imprint' && (mine || H.host) && !H.end && !sent && !(mine && resting())) {
      const b = draft(s,at);
      saveInk(b);
      clock = setTimeout(() => {
        if (busy || sent || H.end || nth() !== b.n || at !== log.length) return;
        if (mine) run(imprint(b)); else { H.put(imprint(b)); pump(); }
      }, Math.max(0,b.end - Date.now()));
      return;
    }
    if (!H.online || H.end || (mine ? resting() : !H.host)) return;
    if (s.ask.k === 'plea') { if (mine) return countdown('plea'); const no = at; clock = setTimeout(() => { if (H.down) return tick(); if (H.end || busy || at !== no || at !== log.length) return; H.put('plea:mum'); pump(); }, POLLS.plea + 12000); return; }
    const ms = (more === nth() ? TIME * 2 : lazy[i] ? SLOW : TIME) + (mine ? 0 : 15000), no = at;   // 房主多等 15 秒：對方的手機可能還在演
    if (mine) { bar.style.animationDuration = ms + 'ms'; bar.classList.remove('on'); void bar.offsetWidth; bar.classList.add('on'); }
    clock = setTimeout(() => { if (H.down) return tick(); if (H.end || busy || at !== no || at !== log.length) return; lazy[i] = true; H.nap?.(i, true); if (mine) run(aim?.ink ? penned() : typed() || auto()); else { H.put(auto()); pump(); } }, ms);
  }
  addEventListener('pointerdown', () => { if (H.over && (wish || H.off?.[ME] === 'rest')) { wish = false; H.nap(ME, 0); } if (!resting() && (lazy[ME] || gone(ME) === 'idle')) { lazy[ME] = false; H.nap?.(ME, false); if (!busy && at === log.length && s.ask.i === ME) tick(); } H.tap?.(); }, true);
  function run(id) {   // 我決定了：我是房主（或單人）就直接寫進清單，不是就請房主寫，等清單回來才演
    acted = Date.now();
    if (busy || sent || H.end || at !== log.length || (joint(s) && H.down)) return;
    if (aim) drop(); stopCourtClock(); clearTimeout(clock); $('.pt-clock')?.classList.remove('on');
    if (joint(s)) {
      sent = true; panel(); outgoing = { n: at, id };
      if (H.host) receive(s, at, ME, id); else H.send(id);
      if (!busy) waitDuel();
      return;
    }
    if (H.host) { H.put(id); return pump(); }
    sent = true; panel(); H.send(id);
    const no = at; setTimeout(() => { if (sent && at === no && at === log.length && !busy && !H.end) { sent = false; rest(); } }, 5000);   // 沒收到回音就讓他再按一次
  }
  // 計時局：每台各自數，只有房主的算數。記在 H.game 裡，跟著憑證存、跟著清單傳，重開、接回來都接得上。斷線等人、單人切到別的畫面不算；手機睡著一次最多補 90 秒
  let last = Date.now(); if (!H.online) document.addEventListener('visibilitychange', () => { last = Date.now(); });   // 單人玩切走的那段不算，手機整個停住也一樣
  if (!guide) setInterval(() => {
    const now = Date.now(), gone = Math.min(9e4, now - last); last = now;
    if (!view || !s.mins || s.last || H.over || H.end || H.down && (H.host || H.down === 'host') || !H.online && document.hidden) return;
    const was = spare(); H.game.spent = (+H.game.spent || 0) + gone;
    if (spare() !== was) { board(); if (spare() === 3) sing(); }
    if (H.host && !H.down && H.game.spent >= s.mins * 6e4 && X.can(latest(), 'bell')) { H.put('bell'); pump(); }
  }, 1000);
  // 最後一筆漏掉時，不會有下一個序號提醒客端。定期核對長度，進度一致時房主不回傳整局。
  const partial = () => !H.host && joint(s) && log.length > at && log.length - at < seatsFor(s).length;
  if (H.online && !H.host && !guide) {
    const check = () => {
      if (document.hidden || H.down || H.end || H.over) return;
      H.sync();
      if (sent && outgoing?.n === log.length && at === log.length) H.send(outgoing.id);
    };
    setInterval(check, 4000);
    document.addEventListener('visibilitychange', check);
  }
  H.poke = () => {
    // 房主重開時，尚未公開的選擇不在存檔。收到相同進度的同步通知後再送一次。
    if (!H.host && !H.down && !H.end && sent && outgoing?.n === log.length && at === log.length) H.send(outgoing.id);
    // 同一批會分成數則通知。客戶端收齊才重播，避免中間一瞬間又開放出拳。
    if (at !== log.length || H.host) pump();
  };
  const latest = () => { let now = s; for (let k = at; k < log.length; k++) now = X.act(now, log[k]); return now; };   // 畫面還在演，清單可能已經往前走了
  H.door = () => {   // 房主：開打後才來的人能坐哪裡。哪些位子有真人由 main.js 濾掉
    if (!view) return null;
    const now = latest(); if (['crown', 'over'].includes(now.ask.k)) return { hold: 'over' }; if (joint(now) || now.ask.k === 'plea') return { hold: 'duel' };
    return { n: now.players.length, seats: X.board(now).map((r, k) => ({ i: r.i, c: now.players[r.i].c, t: r.total, r: k + 1, out: r.out, team: r.team })), fresh: now.mins && spare() < 3 ? [] : X.guests(now), cash: X.stake(now) };   // 計時局剩兩分鐘就不收新角色，進來也玩不到
  };
  H.sat = (i, how) => {   // 有人坐進來了
    talk?.sit(H.seats); lazy[i] = false; if (!view || i === ME) return;
    if (how === 'bot') { talk?.note(nick(i) + '加入，接手' + who(s.players[i].c)); bubble(i, '換我來！'); }
    if (view.players[i]) { hud(); tokens(); }
    if (H.host && view.wolf?.who[i]?.bot && !busy && at === log.length) pump();
  };
  H.ask = (i, m) => {   // 房主：別人要做的動作，用最新的局面核對過才寫進清單
    let n = log.length; while (n > m.n && X.aside(log[n - 1])) n--;   // 他按下去的同時剛好有人加入、時間到：還是同一個決定
    if (!H.host || m.n !== n || typeof m.id !== 'string' || X.aside(m.id) || H.end) return;   // 加入、時間到只有房主能寫
    const now = latest();
    if (joint(now)) return receive(now, log.length, i, m.id);
    if (now.ask.i !== i) return;
    if (now.ask.k === 'imprint') {
      const incoming = m.id.startsWith('!') ? m.id.slice(1) : m.id;
      if (!X.can(now,incoming)) return;
      const b = draft(now,log.length);
      if (Date.now() >= b.end) { H.put(imprint(b)); pump(); return; }
      if (incoming !== m.id) {
        [,b.d,b.label] = incoming.split('~'); saveInk(b); return;
      }
    }
    if (m.id === '~') { const n = nth(log.length); if (more !== n) { more = n; lazy[i] = false; if (!busy && at === log.length) tick(); } return; }   // 他在畫臉、打字
    if (!X.can(now, m.id)) return;
    lazy[i] = false; H.put(m.id); pump();
  };
  function popup(title, body) {
    modal.innerHTML = '<header><h2>' + title + '</h2>' + button('close', '關閉') + '</header>' + body;
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0; shownAt = Date.now();
  }
  // 音量拉桿：放在聊天室的喇叭裡。大家說話只有多人房才有
  const knobs = () => !H.vol ? '' : [['music', '音樂'], ['sfx', '音效'], ...(H.online ? [['voice', '大家說話']] : [])].map(([k, n]) => '<label class="pt-vol"><span>' + n + '</span><input type="range" min="0" max="100" step="5" data-vol="' + k + '" value="' + H.vol(k) + '"></label>').join('');
  // 說明：先看得懂怎麼玩，其他的分頁查
  const RAID = () => { const w = view.wolf || { n: Math.max(4, view.players.length) }; return '<p>照樣擲骰、買地，最有錢的人贏，只是有壞人混在裡面。壞人拿第一，就是所有壞人一起贏。</p><p><b>發身分</b>：只有自己看得到。4 個人是壞人、警察、碰瓷仔、老百姓各一個，5 個人多一個老百姓，6 個人以上有兩個壞人（互相認識）、一個警察、一個碰瓷仔，剩下的人從狗仔、保鑣、里長、老百姓裡抽，抽到哪些不會講。真人要 4 個以上，電腦一律是老百姓，不選也不投。</p><p><b>白天</b>：走路會突然跳出壞路人。有的是真的，有的是壞人叫來的，看起來一模一樣。</p><p><b>天黑</b>：每人 15 秒選一個人，選完就天亮，不會講誰做了什麼。</p><p><b>告人</b>：第 ' + X.START_SUE + ' 輪起，輪到自己可以先告一個人，整局一次。至少兩個人投有罪，而且比放過多，才會抓。兩次公審隔 ' + X.GAP + ' 輪。抓到壞人，投對的各拿 ' + money(X.PAYS.fine) + '，再平分他的黑錢。抓錯人，投有罪的和他各罰 ' + money(X.PAYS.fine) + '。</p><p><b>最後公審</b>：走完最後一輪，每人投一個，票最多而且至少兩個人投他，就定罪。4 個人整局只有一次定罪機會，中途用掉就沒有最後公審。接著翻牌，黑錢和獎金這時候才加上去。</p><p><b>被抓的壞人</b>：變成八種怪物之一，從 ' + money(X.PAYS.restart) + ' 重新開始，往前往後自己選，停在誰那格就整誰。停到他那格可以搶回一半。</p><p>左上角的日曆是筆記本，記著誰遇到什麼、誰告誰。自己的身分也在裡面，要按住才看得到。有人要看你的手機，就打開「假證件」。</p><h3>七種身分</h3><div class="pt-gods pt-parts">' + Object.entries(X.PARTS).map(([k, p]) => '<div class="' + (k === 'bad' ? 'bad' : 'good') + '"><b>' + p.n + '</b><small>' + p.d(w) + '。</small></div>').join('') + '</div><h3>八種怪物</h3><div class="pt-gods">' + Object.values(X.EVILS).map(f => '<div class="bad">' + sprite(f.art) + '<b>' + f.n + '</b><small>' + f.d + '<br>大招｜' + f.slam + '</small></div>').join('') + '</div>'; };
  const TABS = { play: '玩法', honors: '稱號', gods: '神明', folk: '路人坐騎', card: '卡片道具', shop: '店家景點' };
  function help(tab = 'play') {
    const tile = (cls, art, n, d) => '<div class="' + cls + '">' + art + '<b>' + n + '</b><small>' + d + '</small></div>', tiles = list => '<div class="pt-gods">' + list.join('') + '</div>', god = g => { const x = X.god(g); return tile(x.bad ? 'bad' : 'good', idol(g), x.n, x.d); };
    const list = rows => '<ul class="pt-help">' + rows.map(([pic, n, d]) => '<li>' + pic + '<span><b>' + n + '</b>' + d + '</span></li>').join('') + '</ul>', m = X.MODES[s.mode];
    popup('說明', '<div class="pt-tabs">' + Object.entries(TABS).map(([k, n]) => button('tab:' + k, n, k === tab ? 'gold' : '')).join('') + '</div>' + {
      honors: () => '<p>被送進去才算，被紅線拖進去的不算。每棟分開算，達 ' + X.TIERS.join('、') + ' 次各升一階，之前的能力都保留。</p>' +
        list(Object.entries(X.HONORS).flatMap(([place, tiers], k) => tiers.map((_, n) => {
          const title = X.honor(view.players[ME],place,n+1);
          return [emblem([[1,6,11],[2,3,8],[5,9,10]][k][n]), ['彰基','員基','監獄'][k] + '第 ' + X.TIERS[n] + ' 次｜' + title.n, title.d];
        }))),
      play: () => list([
        [ui('crown'), '這局怎麼贏', guide ? Object.values(X.MODES).map(mode => mode.n + '：' + mode.d).join('<br>') + '<br>' + X.detail + '。快打不漲價，只看人數；破產變鬼另外算：' + X.RUSH : '「' + m.n + '」：' + (s.mins ? '這局 ' + s.mins + ' 分鐘，' : '') + m.d + '。' + (m.knock ? X.RUSH + '。鬼擲骰子，點數以內想停哪就停哪：停在有人的格子就嚇他，停在有主人的房子就鬧鬼，下一個踩到的人免付過路費，停在空的格子就放鬼火，踩到的人嚇退 ' + X.BACKOFF + ' 格。跟著媽祖的人嚇不動。每次作怪拿 1 點怨氣，整到仇人拿 2 點，仇人是拿走你最多錢的人。集滿 ' + X.GRUDGE + ' 點可以投胎，帶 ' + money(X.REBORN) + ' 回來當活人，整局一個名額；也可以附身，挑一個人，他下次走到哪由你決定。' : '') + (m.team ? '招式、卡片、店家都不會整到隊友，颱風、核彈和掉在路上的陷阱照樣會中。' : '') + '總資產是現金加房子。' + (m.hike && !m.knock ? X.detail + '。' : X.crowd(view) > 1 ? '人多，過路費 ×' + Math.round(X.crowd(view) * 100) / 100 + '。' : '') + (m.yield ? '第 ' + m.yield + ' 輪起，輪到自己就能投降。' : '')],
        [img(house({ lv: 1 })), '買地蓋房子', '停在空地可以買，停在自己的房子可以加蓋。別人停在你的房子就要付過路費。' + (view.mode === 'quick' ? '前三輪還沒房子，正常擲骰路過空地有一次補買機會。' : '')],
        [img(house({ lv: 3 })), '隔壁連線', '沿著路走，隔壁那塊也是你的就連線，中間的路會變成你的顏色，兩邊收租都有加成。連線、花季、人潮各加一份底租，合計超過 $2,400 的部分只算四分之一，最後才乘當輪倍率。'],
        [ui('rock'), '不想付錢就比一場', '猜拳或擲骰子比大小，付錢的人自己挑。' + (H.online ? '旁觀者都能押注。' : '') + '贏了免付，再贏一次整棟搶走，輸了付兩倍。過路費被靖雯收走的那一輪，贏她只能免付。贏了還可以整對方：改怪名字、剪怪髮型、頭上放大便、在臉上塗鴉。'],
        [sprite('pod0'), '停下來才算', '神明、路人、搭檔球、店家，停在那一格才碰得到。大紅包和陷阱，路過就會碰到。'],
        [sprite('nantian'), '店家和景點', '停在門口那格就進去，每一間做的事都不一樣，看「店家景點」那頁。'],
        [ui('fire'), '放大招', '被整、付過路費、對決輸都會加火，燒滿三格就能放。'],
        ...(H.online ? [[sprite('fx-robo'), '臨時有事', '按右上角離開鍵下面的「暫離」，電腦先幫你玩，回來按「我回來了」。名牌寫「代打」是暫離或沒動，寫「接管」是斷線或離開。'], [ui('people'), '朋友想加入', '打開聊天室按「邀請」，或把房號 ' + safe(H.code || '') + ' 告訴他，玩到一半也能進來：接手電腦的角色，或開一個新角色。斷線、暫離的人，位子都會留著。']] : []),
      ]) + (guide || m.evil ? '<h3>群魔亂舞</h3>' + RAID() : '') + '<p class="pt-tip">不知道是什麼，按住它就有介紹。地圖可以兩指放大縮小，點小地圖看全彰化。</p>',
      gods: () => '<p>停在神明那格，就跟著你 ' + X.STAY + ' 回合，一次只跟一位。</p>' + tiles(Object.entries(X.GODS).filter(([k]) => k !== 'poor').flatMap(([k, x]) => x.one ? [{ k }] : [{ k }, { k, big: true }]).map(god)) +
        '<h3>窮神</h3><p>第 ' + X.COMES + ' 輪起自己走路來抓人，平常追第一名，附近有連買兩回合或懶得走路的人就先抓他。停在同一格才會被纏上，每回合搞一次破壞，鬧滿 ' + X.WOES + ' 次才走。</p><p>想甩掉他：停到別人那格丟給對方、停在好神明那格、去大佛拜拜，或用送神符。跟著媽祖就不怕。</p>' + tiles([null, ...Object.keys(X.POOR)].map(f => god({ k: 'poor', f }))),
      folk: () => '<h3>搭檔</h3><p>停在彩色球那格就打開，只能帶一位搭檔。抽到跟自己一樣的角色，搭檔能力和大招都會變強。停在別人站的那格，他的搭檔和好神明歸你，你身上的歪神丟給他。</p><h3>同角色組合技</h3>' + list(X.COLLEAGUES.map(c => { const skill = X.COMBOS[c]; return [powerIcon(c), who(c) + '・' + skill.n, skill.ally + '<br>大招｜' + skill.ult]; })) + '<h3>路人</h3>' + tiles(Object.entries(X.FOLKS).map(([k, f]) => tile(NICE.includes(k) ? 'good' : 'bad', folkArt(k), f.n, f.d))) +
        '<h3>坐騎</h3><p>走路擲 1 顆骰子，騎得越快擲越多顆，要用幾顆自己選。住院、坐牢就沒了。</p>' + tiles(Object.entries(X.RIDES).map(([k, r]) => tile('good', sprite('fx-' + k), r.n, r.d + '<br>' + money(r.fee) + '｜' + r.at.map(id => T.find(t => t.id === id).name).join('、')))) +
        '<h3>整別人的坐騎</h3><p>載具店能對別人的車動手腳，坐騎店賣誘餌，放在地圖上等人上鉤。踩進店裡一次，坐騎和整人的各能買一樣。</p>' + tiles([...['flat', 'spike'].map(k => [sprite(X.HIRES[k].art), X.HIRES[k]]), ...Object.entries(X.LURES).map(([k, x]) => [sprite('lure-' + k), x])].map(([pic, x]) => tile('bad', pic, x.n, x.d + '。' + money(x.fee)))),
      card: () => '<p>一回合出一張，手上最多 ' + X.HAND + ' 張。經過公司或停在抽卡格可以抽卡。每次進店最多買 ' + X.LIMIT + ' 張，兩張交換卡只在黑市賣。現金不到 ' + money(X.CARD) + '，卡片店或道具店每輪可免費挑一件。</p>' + [['cards', '卡片'], ['tools', '道具'], ['shop', '黑市']].map(([id, n]) => '<h3>' + n + '</h3>' + tiles(X.stock(id).map(c => tile('good', sprite('card-' + c, 'card'), X.CARDS[c].n, X.CARDS[c].d + '<br>' + money(X.price(c)))))).join(''),
      shop: () => '<h3>四個景點</h3>' + list(T.filter(x => x.kind === 'sight').map(x => [img(art(T.indexOf(x))), x.name, { pond: () => X.SHRINES.pond.d + '換人綁，原本那組就解開。', wheel: () => '按停生死簿，三種結果抽一種。<br>' + X.FATES.map(f => f.n + '：' + f.d).join('。<br>') + '。換魂不換房子。', spring: () => '罰款、敗訴和事件扣的錢都會存進獎金池。' + X.SHRINES.spring.d + '每擲一次的中獎率是 12.5%。', merit: () => X.SHRINES.merit.d + '免罪卡、媽祖這些先擋，都沒有才花功德。' }[x.id]()])) +
        '<h3>店家</h3><p>停下才能進店。卡片和道具最多買兩件，其他服務挑一項。有賣坐騎的店，坐騎可以另外買。</p>' + tiles(T.flatMap((x, t) => x.kind === 'spot' ? [tile('good', img(art(t)), x.name, X.SPOTS[x.id].d)] : [])) +
        '<h3>住院和坐牢</h3><p>住院停 ' + X.SICK + ' 回合，可以逃院，成功率 ' + X.FLEE * 100 + '%，逃掉就馬上擲骰子。逃出來會穿病患服 ' + X.GOWN + ' 回合，直接付過路費打 ' + X.PITY * 10 + ' 折，猜拳和擲骰子照原價。</p><p>坐牢停 ' + X.JAIL + ' 回合，關著的時候收不到過路費，可以花 ' + money(X.BAIL) + ' 保釋。</p>',
    }[tab]());
  }
  const leave = () => popup('要離開嗎？', '<p>' + (!H.online ? '這一局不會保留。' : H.host ? '你是房主，離開後這一局就結束了。' : '離開後由電腦接管。想回來，到首頁按「回到遊戲」。' + (hiding(ME) ? '<br>群魔亂舞按離開，壞人天一黑就露餡，東西全部充公；警察會換人當。' : '')) + (H.online && !resting() ? '<br>只是走開一下，按「暫離」，電腦先幫你玩。' : '') + '</p><div class="pt-row">' + button('close', '繼續玩', 'gold') + (H.online && !resting() ? button('rest', '暫離') : '') + button('home', '離開') + '</div>');
  H.back = () => { if (modal.open) return modal.close(); if (s.ask.k !== 'over') return leave(); talk?.stop(); H.done('home'); };
  // 群魔亂舞的筆記本：只記發生過的事，不幫忙分析。身分和自己查到的要按住牌才看得到
  const item = (art, n, d) => '<div class="pt-folk">' + art + '<p><b>' + n + '</b>' + d + '</p></div>';
  const casebook = () => popup('筆記本', (hiding(ME) ? holdcard() + '<div class="pt-mine"><h3>自己查到的<small>按住牌才看得到</small></h3>' + (view.wolf.who[ME].notes.map(x => '<p>第 ' + x.r + ' 輪，' + found(x) + '</p>').join('') || '<p>還沒有。</p>') + '</div><div class="pt-row">' + button('fakeid', '假證件<small>給別人看的</small>') + button('unmask', '我要現身<small>不裝了</small>') + '</div>' : '') +
    '<h3>大家都知道的事</h3><div class="pt-diary">' + (diary(view) || '<p>還沒有事情發生。</p>') + '</div>');
  // 點名牌或小牌子：這個人身上跟著誰、各有什麼用
  function folk(i) {
    const p = view.players[i], g = p.god && X.god(p.god);
    if (p.evil?.id) { const v = p.evil, f = X.EVILS[v.id];
      return popup(nick(i) + '（壞人）', item(chest(i), f.n, '停在玩家那格：' + f.d) + item(ui('coin1'), '現金 ' + money(p.cash), '停到他那格可以搶回一半') + item(chest(i, '', POSE.joy), '大招・' + f.slam, v.slam ? '還沒用，花 ' + money(X.SLAM) + ' 直接找上任何一個人' : '這局用過了') + (v.hold ? item(idol({ k: v.hold }), '綁著' + X.god({ k: v.hold }).n, '下一招威力 ×2') : '') + v.gang.map(x => item(minion(x), '小弟・' + minionName(x), '下次整人多搶 ' + money(X.HEAD))).join('')); }
    if (p.out) { const foe = X.nemesis(view, p); return popup(nick(i) + '（鬼）', item(chest(i), '第 ' + p.out.round + ' 輪變成鬼', '擲骰子，點數以內想停哪就停哪，專門整人') + item(glyph('soul', 'pt-cel'), '怨氣 ' + p.grudge + '/' + X.GRUDGE, '每次作怪 1 點，整到仇人 2 點。集滿可以' + (view.reborn ? '' : '投胎或') + '附身') + (foe == null ? '' : item(chest(foe), '仇人是' + name(foe), '拿走' + (i === ME ? '你' : '他') + ' ' + money(p.lost[foe])))); }
    const list = [i === ME && view.wolf && '<div class="pt-row">' + button('case', '打開筆記本') + '</div>', p.fund && item(sprite('npc-scam'), '投資群組 ' + money(p.fund.n), '每回合漲五成或整筆被捲走，最晚第三回合一定捲'), p.hex != null && item(glyph('strings', 'pt-cel'), '被' + name(p.hex) + '附身', '下次擲骰，走到哪由' + name(p.hex) + '決定'), ...Object.keys(X.HONORS).map((place,k) => {
      const n = X.level(p,place);
      if (!n) return '';
      const d = Array.from({length:n}, (_,a) => X.honor(p,place,a+1).d).join('<br>');
      const extra = place === 'clinic' && p.medals.run ? '<br>還有 ' + p.medals.run + ' 回合助跑' :
        place === 'hospital' && p.medals.ready > view.round ? '<br>第 ' + p.medals.ready + ' 輪可再急救' : '';
      return item(emblem([1,3,5][k]), X.honor(p,place).n + '・' + ['彰基','員基','監獄'][k] + ' ' + p.medals[place] + ' 次', d + extra);
    }), view.hunt?.to === i && item(pic6('walk', 3), '窮神在追' + (i === ME ? '你' : '他'), WHY[view.hunt.why] + '，還差 ' + M.far(view.hunt.t, p.pos) + ' 步'), g && item(idol(p.god), g.n, g.d + (p.god.k === 'poor' ? '。再鬧 ' + p.god.left + ' 次才走' : '。剩 ' + (p.god.left + 1) + ' 回合') + (g.bad ? '，停在別人那格就能丟給對方' : p.god.k === 'mazu' ? '' : '，別人停在同一格會搶走')),
      p.stay && item(sprite(BED[p.stay.k]), { jail: '坐牢中', hospital: '住院中' }[p.stay.k], '還要停 ' + p.stay.left + ' 回合' + (p.stay.k === 'jail' ? '，這段時間收不到過路費' : p.stay.rent === 0 ? '，住院期間無法收租' : p.stay.rent === .5 ? '，住院期間收租減半' : '')),
      p.hair && item(chest(i), X.HAIRS[p.hair.k], '被人剪的，剩 ' + (p.hair.left + 1) + ' 回合'), p.poop && item(sprite('fx-poop'), '頭上有大便', '去八堡圳或醫院才洗得掉'), p.ink && item(closeup(p, p.ink), '臉被畫花', '去八堡圳或醫院才洗得掉'), p.alias != null && item(sprite('fx-tag'), '被改名「' + safe(p.alias) + '」', '回公司花 ' + money(X.RENAME) + ' 改回來'),
      p.dress && item(chest(i), X.LOOKS[p.c][p.dress.k][0] + '造型', '碰到誰都要付 ' + money(X.PHOTO) + ' 封口費'),
      p.gown && item(chest(i), '病患服', '屋主看他可憐，直接付過路費打 ' + X.PITY * 10 + ' 折，猜拳和擲骰子照原價。剩 ' + p.gown + ' 回合'),
      p.film > 0 && item(sprite('fx-film'), '包膜', '接下來 ' + p.film + ' 次擲骰各少 1 步，至少走 1 步'), p.ride && item(sprite('fx-' + p.ride), X.RIDES[p.ride].n, X.RIDES[p.ride].d), p.lame && item(sprite(ILL(p)[0]), ILL(p)[1], ILL(p)[2]), ...p.allies.map(c => item(hatch(c), X.combo(p)?.n || '搭檔' + who(c), X.role(p, c).ally + (X.combo(p) ? '<br>大招｜' + X.combo(p).ult : ''))),
      p.bomb != null && item(sprite('fx-bomb'), '定時炸彈', '剩 ' + p.bomb + ' 回合爆炸，經過別人就甩給他'), p.heart && item(sprite('twin-pond'), '雙心池塘・' + name(p.heart.i), '賺賠都對半，住院坐牢也一起，到第 ' + p.heart.until + ' 輪' + name(p.heart.anchor) + '行動前'), p.pal && item(sprite('fx-pact'), '跟' + name(p.pal.i) + '結盟', '到第 ' + p.pal.until + ' 輪為止互相不收過路費，出牌或找人衝著他去就破局'), p.dream && item(sprite('fx-moon'), '夢遊', '還要亂走 ' + p.dream + ' 回合，不能買東西，也收不到過路費'), p.flip && item(sprite('fx-uturn'), '向後轉', '下次擲骰倒著走'), p.merit > 0 && item(sprite('grace-mazu'), '功德 ' + p.merit + ' 點', X.SAVES), p.boost && item(sprite('svc-shot'), '元氣針', '下回合多擲 ' + p.boost + ' 顆骰子'), p.free > 0 && item(sprite('svc-bouquet'), '花束 ' + p.free + ' 束', '下次過路費免付'), p.slow && item(sprite('fx-turtle'), '烏龜', '還有 ' + p.slow + ' 回合只能走 1 步'), p.seal && item(sprite(p.seal === 'seal' ? 'fx-seal' : p.seal === 'spy' ? 'fx-cuffs' : 'fx-gas'), '動不了', '下回合跳過')].filter(Boolean);
    popup(nick(i) + (H.seats[i].n || alias(i) ? '（' + (alias(i) && H.seats[i].n ? safe(H.seats[i].n) + '，' : '') + who(p.c) + '）' : ''), item(hasHonor(p) ? figure({ ...p, hair:null, dress:null }, 'pt-sample') : chest(i), '現金 ' + money(p.cash), '總資產 ' + money(X.total(view, i)) + '，' + X.mine(view, i).length + ' 棟房子') + (list.join('') || '<p>身邊沒有搭檔，也沒有神明。</p>'));
  }
  // 長按（或點）地圖上的人、神明、坐騎：是誰、碰到會怎樣
  function intro(id) {
    const k = id.slice(1), show = (n, art, d, quote, clip) => { popup(n, '<div class="pt-photo pt-who1">' + art + '</div>' + (quote ? '<q>' + quote + '</q>' : '') + '<p>' + d + '。</p>'); if (clip) SOUND.voice(clip); };
    switch (id[0]) {
      case 'p': return folk(+k);
      case 'h': { const h = view.hunt; return h && show(X.god({ k: 'poor', f: h.f }).n, h.f ? idol({ k: 'poor', f: h.f }) : pic6('walk', 0), (h.to == null ? '現在找不到人可以追' : '正在追' + name(h.to) + '：' + WHY[h.why] + '，還差 ' + M.far(h.t, spotOf(h.to)) + ' 步') + '。每輪大家走完，他就擲一顆骰子去追人，停在誰那格就跟著誰搞破壞。放路障可以擋他，去大佛拜拜能叫他改追別人', X.god({ k: 'poor' }).q, 'god-poor-s'); }
      case 'r': return show('搭檔球', pod(k), '停在這格就打開，抽中誰就帶誰走。只能帶一位，新的會換掉舊的。抽到跟自己一樣的角色，搭檔能力和大招都會變強。');
      case 'f': return show(X.FOLKS[k].n, folkArt(k), X.FOLKS[k].d, X.FOLKS[k].q, { dog: '', dealer: 'spot-shop' }[k] ?? 'npc-' + k);
      case 'g': { const g = view.gods.find(x => x.k === k), x = g && X.god(g); return g && show(x.n, idol(g), '停在這格就跟著你 ' + X.STAY + ' 回合：' + x.d, x.q, icon(g)); }
    }
  }
  function town(t) {
    const l = view.lots[t], d = view.drops[t], x = T[t], k = x.kind, own = l.owner != null;
    const rows = k === 'start' ? ['經過公司領 ' + money(X.SALARY) + '、抽一張卡，最好的房子免費加蓋。'] : k === 'card' ? ['停下來抽一張整人卡。'] : k === 'chance' ? ['停下來翻一張機會，好事壞事都只算自己的。'] : k === 'fate' ? ['停下來抽一支命運籤，全場一起中。']
      : k === 'sight' ? [(x.id === 'merit' ? '' : '停在這格才算。') + X.SHRINES[x.id].d, x.id === 'spring' && '獎金池現在有 ' + money(view.pot) + '。'].filter(Boolean) : k === 'spot' ? ['停在這格就進去。' + X.SPOTS[x.id].d + '。'] : [own ? name(l.owner) + '的' + X.HOUSE[l.lv] + '，過路費 ' + money(X.rent(view, t)) + '。' : '空地，停下來可以花 ' + money(X.cost(t, 0)) + ' 買。',
        own && X.linked(view, t).length ? '正在跟隔壁' + X.linked(view, t).map(y => T[y].name).join('、') + '連線，收租加成。' : '隔壁是' + M.beside(t).map(y => T[y].name).join('、') + '。兩塊都是同一個人的就連線，收租加成。',
        '過路費　' + [1, 2, 3].map(n => X.HOUSE[n] + ' ' + money(X.TOLL[x.tier][n])).join('　')];
    if (l.mart) rows.push('連鎖店：' + name(l.owner) + '每多開一間，過路費就更貴。');
    if (l.haunt != null) rows.push(name(l.haunt) + '在這裡鬧鬼，下一個踩到的人不用付過路費。屋主自己停上來就把鬼請走。');
    if (l.shut >= view.round) rows.push(closed(l) + '，到第 ' + l.shut + ' 輪結束都收不到過路費。');
    if (l.wrap?.seal) rows.push('被' + name(l.wrap.by) + '貼了封條，過路費兩倍，全歸' + name(l.wrap.by) + '。' + name(l.owner) + '自己停上來就撕掉。'); else if (l.wrap) rows.push('被' + name(l.wrap.by) + '包膜，租金歸' + name(l.wrap.by) + '，剩 ' + l.wrap.left + ' 輪。');
    if (reds().includes(t)) rows.push('大紅包在這裡，先到先拿 ' + money(X.GIFT) + '。');
    if (d) rows.push(X.LURES[d.k] ? name(d.by) + '在這裡放了' + X.LURES[d.k].n + '。' + X.LURES[d.k].d + '。' : name(d.by) + '在這裡' + { pit: '挖了坑。', bowl: '放了豆花，還有 ' + (d.count || 1) + ' 碗。每踩一次賠 ' + money(d.n || X.BOWL) + '。', cone: '放了路障，經過就要停下來。', mine: '埋了地雷，踩到就住院。', wisp: '放了鬼火，踩到會嚇退 ' + X.BACKOFF + ' 格。' }[d.k]);
    view.players.filter(p => p.pos === t).forEach(p => rows.push(name(p.i) + '在這裡' + (p.allies.length ? '，帶著' + p.allies.map(who).join('、') : '') + '。'));
    if (view.hunt?.t === t) rows.push(view.hunt.no === ME ? '窮神在這裡，剛被你趕走，暫時不會跟著你。' : '窮神在這裡，停在這格就會被他跟上。');
    view.roam.filter(r => r.t === t).forEach(() => rows.push('這裡有一顆搭檔球，停在這格就打開。'));
    view.gods.filter(g => g.t === t).forEach(g => rows.push(X.god(g).n + '在這裡，停在這格就跟著你 ' + X.STAY + ' 回合：' + X.god(g).d + '。'));
    view.folk.filter(f => f.t === t).forEach(f => rows.push(X.FOLKS[f.k].n + '在這裡：' + X.FOLKS[f.k].d + '。'));
    popup(x.name, (x.art ? '<div class="pt-photo">' + thumb(t) + '</div>' : '') + rows.map(x => '<p>' + x + '</p>').join(''));
  }

  // 長按：演出中也能看。手指一動就當作在拖地圖
  let press = 0, held = false, down = null;   // held：這一下是長按或縮放的尾巴，不算點擊
  const about = el => { const man = el.closest('[data-id]'), key = el.closest('.pt-stand,.tile,.pt-plate')?.dataset.key; return man ? () => intro(man.dataset.id) : /^town:/.test(key) ? () => town(+key.split(':')[1]) : /^folk:/.test(key) ? () => folk(+key.slice(5)) : null; };
  addEventListener('pointerdown', e => {
    clearTimeout(press); held = false; down = [e.clientX, e.clientY];
    const open = view && !modal.open && e.isPrimary && !e.button && about(e.target);
    if (open) press = setTimeout(() => { held = true; open(); }, 420);
  });
  addEventListener('pointerdown', e => { if (e.isPrimary && !e.button && e.target.closest('[data-key=toss]') && Date.now() - shownAt > 300) { throwRing(); held = true; setTimeout(() => { held = false; }, 400); } });   // 套圈圈：手指碰到的當下就丟
  addEventListener('pointermove', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 10) clearTimeout(press); });
  for (const k of ['pointerup', 'pointercancel', 'blur']) addEventListener(k, () => { clearTimeout(press); hold(false); });
  addEventListener('pointerdown', e => { if (e.target.closest('button.pt-hold')) hold(true); });
  addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && e.target.closest?.('button.pt-hold')) hold(true); }); addEventListener('keyup', () => hold(false));
  addEventListener('gesturestart', e => e.preventDefault(), { passive: false });   // iPhone、iPad：兩指只縮放地圖，不要把整頁放大
  addEventListener('contextmenu', e => { if (!e.target.closest('input')) e.preventDefault(); });   // 按住不放只做遊戲的事，不跳系統選單
  const NOWAY = { exchangeCash: '大家的現金都一樣', exchangeLots: '還沒有人買房子', pit: '這一格還有別人或別的東西', cone: '前後 6 格都有人或有東西', mine: '前後 6 格都有人或有東西', worker: '你沒有可以加蓋的房子', mart: '你沒有可以改的房子', grow: '你沒有可以加蓋的房子', hike: '你還沒有房子，或已經漲價了', seize: '對手沒有可以查封的房子', raze: '對手沒有拆得掉的房子', buyout: '要站在對手的房子上，錢也要夠', auction: '要站在對手的房子上', robo: '前面沒有東西可以掃', bait: '窮神在路上找人的時候才能用', rewind: '第二輪開始才能用', scooter: '你騎的已經一樣快或更快了' };   // 這張卡現在用不了的原因
  // 在臉上畫
  const penned = () => (aim.card ? 'card:ink:' + aim.to : 'ink') + ':~' + aim.ink;
  let pen = null;
  const dab = (e, first) => {
    const r = pen.getBoundingClientRect(), n = (v, z) => Math.max(0, Math.min(61, Math.round(v / z * 61))), x = n(e.clientX - r.left, r.width), y = n(e.clientY - r.top, r.height), z = aim.ink.slice(-2);
    if (aim.ink.length > X.INKMAX - 2 || !first && Math.hypot(X.GRID.indexOf(z[0]) - x, X.GRID.indexOf(z[1]) - y) < 1.4) return;
    aim.ink += X.GRID[x] + X.GRID[y];
  };
  addEventListener('pointerdown', e => {
    const box = !pen && aim && e.isPrimary && e.target.closest('.pt-pad.live'); if (!box) return;
    e.preventDefault(); if (dry()) return; pen = box; box.setPointerCapture?.(e.pointerId); aim.ink += (aim.ink && '.') + brush.c + brush.w; dab(e, true); sketch();
  });
  addEventListener('pointermove', e => { if (!pen || !aim || !e.isPrimary) return; const l = e.getCoalescedEvents?.(); for (const x of l?.length ? l : [e]) dab(x); sketch(); });
  for (const k of ['pointerup', 'pointercancel']) addEventListener(k, e => { if (e.isPrimary) pen = null; });
  const spotsOf = id => X.options(s).filter(x => x.startsWith(id + ':')).map(x => +x.split(':').pop());
  document.addEventListener('click', e => {
    if (held) { held = false; return; }   // 長按放開的那一下不算點擊
    if (e.target === modal) return modal.close();   // 點框外面就關掉
    if (aim?.tiles.length && e.target.closest('.pt-view')) {
      const marker = e.target.closest('.pt-pin,.pt-jump');
      if (!marker) return snap(e);
      const t = Number(marker.dataset.key.slice(5));
      if (aim.tiles.includes(t) && aim.at !== t) { SOUND.play('pick'); choose(t); }
      return;
    }
    const man = e.target.closest('[data-id]'), el = e.target.closest('[data-key]'), at1 = man ? 'who:' + man.dataset.id : el?.dataset.key, hit = aim?.who.length && /^(who:p|folk:)(\d)$/.exec(at1), key = hit && aim.who.includes(+hit[2]) ? named(hit[2]) : at1;   // 選人的時候，直接點地圖上的人或名牌也可以
    if (key === 'help') return help();
    if (key === 'case') return casebook();
    if (key === 'fakeid') return popup('身分證', '<div class="pt-hold show"><span class="pt-id real">' + idcard('folk') + '</span></div>');   // 跟真的老百姓按住看到的一模一樣
    if (key === 'unmask') { const bad = view.wolf.who[ME].r === 'bad', now = !busy && !sent && s.ask.i === ME && X.options(s).includes('reveal'); return popup(bad && now ? '要現身嗎？' : '現在不行', bad && now ? '<p>跟被抓到一樣：房子、現金、卡片、黑錢全部沒收，變成怪物從 ' + money(X.PAYS.restart) + ' 重新開始，馬上就能走。</p><div class="pt-row">' + button('close', '再藏一下', 'gold') + button('do:reveal', '現身') + '</div>' : '<p>只有壞人輪到自己、還沒擲骰子的時候才能現身。</p>'); }
    if (key === 'leave') return leave();
    if (key === 'rest' || key === 'awake') return doze(key === 'rest');
    if (key === 'yield') return popup('要投降嗎？', '<p>舉了白旗這局就結束，馬上算總資產。不管你有多少錢，都排最後一名。</p><div class="pt-row">' + button('close', '再撐一下', 'gold') + button('do:yield', '投降') + '</div>');
    if (['again', 'seat', 'home'].includes(key)) { if (key !== 'again') talk?.stop(); return H.done(key); }
    if (key === 'zoom') { if (aim?.tiles.length) return frameUp(); tour = false; full = !full; return lens(); }
    // 演出中只有「跳過」和大圖卡可以點掉，點地圖不會有反應
    if (busy && !modal.open) { if ((key === 'fast' || e.target.closest('.pt-cut, .pt-arena')) && !e.target.closest('.pt-hold') && Date.now() - beat > 300) { hurry = true; wake(); } return; }
    if (!key || Date.now() - shownAt < 300) return;
    const [verb, ...rest] = key.split(':'), arg = rest.join(':');
    switch (verb) {
      case 'close': return modal.close();
      case 'tab': SOUND.play('pick'); return help(arg);
      case 'do': modal.close(); break;   // 投降的確認框；開著的時候時間到了、換人了，按下去也要收起來
      case 'town': return town(+arg);
      case 'folk': return folk(+arg);
      case 'who': return intro(arg);
      case 'to': aim = { tiles: [], who: [], ...aim, to: +arg };
        if (aim.card === 'warp') { aim = { ...aim, id: 'card:warp:' + arg, who: [], tip: '送' + name(+arg) + '到這裡？數字是屋主座號', tiles: spotsOf('card:warp:' + arg) }; return pick(); }   // 傳送機：先選人再選格子
        return panel();
      case 'deal': case 'prank': aim = { tiles: [], who: [], [verb]: arg }; return panel();
      case 'clock': SOUND.play('pick'); aim = { tiles: [], who: [], clock: true }; return panel();
      case 'squad': case 'shuffle': {   // 隨機分：先排隊再一人一邊，人數一定平均
        SOUND.play('pick');
        const n = s.players.length, order = s.players.map((_, i) => i); if (verb === 'shuffle') for (let k = n; k > 1;) { const j = Math.floor(Math.random() * k--); [order[k], order[j]] = [order[j], order[k]]; }
        const teams = []; order.forEach((i, k) => { teams[i] = k % 2; }); aim = { tiles: [], who: [], teams }; extend(); return panel();
      }
      case 'sue': SOUND.play('pick'); aim = { id: 'sue', tiles: [], who: [...new Set(X.options(s).filter(x => x.startsWith('sue:')).map(x => +x.split(':')[1]))] }; paint(); return panel();
      case 'possess': SOUND.play('pick'); aim = { id: 'hex', tiles: [], who: spotsOf('hex'), title: '附身', text: '他下次擲骰，走到哪由你決定', note: cash }; paint(); return panel();
      case 'slam': { const f = X.EVILS[s.players[ME].evil.id]; SOUND.play('pick'); aim = { id: 'slam', tiles: [], who: spotsOf('slam'), title: f.slam, text: '直接跳到他身上，' + f.d + '，威力加倍', note: cash }; paint(); return panel(); }
      case 'side': if (aim?.teams) { SOUND.play('pick'); aim.teams[arg] = 1 - (aim.teams[arg] ?? arg % 2); } return panel();
      case 'courtTo': prepareCourt(view.players[+arg].c); aim = { tiles: [], who: [], courtTo: +arg, courtDest: 'jail' }; return panel();
      case 'courtDest': if (aim) aim = { ...aim, courtDest: arg }; return panel();
      case 'ink': if (arg === 'done') return run(penned()); if (arg === 'wipe') return sketch(''); if (arg === 'undo') return sketch(aim.ink.replace(/\.?[^.]*$/, '')); brush[arg[0]] = +arg[1]; SOUND.play('pick'); return dip();
      case 'fare': { const x = X.picks(s.ask).find(y => y.k === arg); aim = { id: 'buy:' + arg, tip: x.n + ' ' + money(x.fee) + '，點地圖換一格', tiles: spotsOf('buy:' + arg), who: [] }; return pick(); }
      case 'count': count = +arg; SOUND.play('pick'); return panel();
      case 'back': drop(); return panel();
      case 'toss': return throwRing();
      case 'nudge': SOUND.play('pick'); return nudge(+arg);
      case 'go': return run(aim.at != null ? aim.id + ':' + aim.at : aim.id);
    }
    const local = decision(s, ME);
    if (local.ask.i !== ME || sent) return;
    const list = X.options(local);
    if (verb === 'do' && list.includes(arg)) return run(arg);
    if (verb === 'use') {
      // 先看清楚這張卡做什麼，再決定要不要出
      const id = arg.split(':')[1], card = X.CARDS[id], p = s.players[ME], args = [...new Set(list.filter(x => x.startsWith(arg + ':')).map(x => +x.slice(arg.length + 1).split(':')[0]))], toPlayer = card?.pick === 'player';
      const laps = !card && p.c === 'niu' && args.length > 0, why = args.length || list.includes(arg) || card?.react || (!card && p.rage < X.RAGE) ? '' : s.played && card ? '這回合出過牌了' : NOWAY[id] || '現在沒有人可以整';
      const go = args.length || list.includes(arg);
      SOUND.play('card');
      aim = { id: arg, card: card && id, ult: !card, title: card ? card.n : X.combo(p)?.n || skillOf(p.c).n, quote: card ? '' : skillOf(p.c).q, text: card ? card.d : X.role(p).ult, tiles: toPlayer || laps ? [] : args, who: toPlayer ? args : [], laps, why, go, tip: card ? card.d + '。點地圖換一格' : '' };
      if (aim.tiles.length) pick(); else { paint(); panel(); }
    }
  });

  document.addEventListener('input', e => { const k = e.target.dataset.vol; if (k) { H.vol(k, e.target.value); talk?.tune(); } });

  // 瀏海、圓角的留白：iframe 裡讀不到，跟外面那頁拿。至少留多少由 party.css 決定
  const edge = window.parent !== window && parent.document.querySelector('#rich');
  const inset = () => { const c = parent.getComputedStyle(edge); for (const [k, side] of [['t', 'Top'], ['r', 'Right'], ['b', 'Bottom'], ['l', 'Left']]) document.documentElement.style.setProperty('--s' + k, c['padding' + side]); };
  if (edge) { inset(); addEventListener('resize', () => { inset(); setTimeout(inset, 480); }); }   // 手機剛轉過來那一下，瀏海的數字可能還是舊的，等轉完再量一次

  // ===== 開場：先把清單補到最新（重連、重新整理），第一個畫面要用的圖到齊才開演 =====
  if (guide) {
    document.body.classList.add('pt-on', 'pt-guide'); root.hidden = true;
    view = fresh(s); modal.addEventListener('close', guide.close);
    help(); guide.ready(); return;
  }
  stats = Object.fromEntries(['grabs', 'stole', 'unlucky', 'paid', 'gifts'].map(k => [k, H.game.chars.map(() => 0)])); stats.album = []; stats.got = 0; stats.rivals = {};
  while (at < log.length) step();   // 中途加入的人也要算進來，才知道要載哪些角色
  const need = X.art(s.players.map(p => p.c));
  preloadScenes([sceneFile('escort', 'fx')]);
  Promise.race([preload(need.first), new Promise(done => setTimeout(done, 9000))]).then(() => {
    while (at < log.length) step();
    view = fresh(s); document.body.classList.add('pt-on'); sing(); H.ready?.();
    talk = Q.RichTalk(H, { img: ui, color: i => colors[i], name: called, changed: hud, bubble, knobs });
    if (s.ask.k === 'over') return over();
    game(); spirits(); H.news(); pump(); if (H.came) talk.note(H.came === '接手' ? '你接手' + who(s.players[ME].c) + '，輪到就能玩' : s.players[ME].late === s.round ? '下一輪就輪到你' : '歡迎加入'); preload(need.rest, true).then(() => SOUND.preload(clips(s.players.map(p => p.c))));
    SOUND.preload(['roll', 'clink', 'hop', 'coin', 'pay', 'say-turn', 'say-go']);
  });
})(window.Q);
