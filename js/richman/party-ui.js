// 星鴻大富翁畫面：把規則吐出來的 events 一件一件演出來，輪到玩家才給按鈕。規則全在 party.js。
// 選角、房間、連線在大亂鬥主程式（main.js 的 richOpen），這頁放在 iframe 裡，兩邊用 H（主程式的 Q.rich）溝通：
//   H.game = { chars, seed, log }：開局和動作清單。規則是純函式，同樣的開局照順序套同樣的動作，每台算出來都一樣，所以連線只傳動作、重連只補清單
//   H.me 我坐第幾位、H.seats[i].n 真人的暱稱、H.host 由我收動作（單人也是）、H.drives(i) 這位要由我代打（電腦、斷線的人）
//   H.put(id) 把動作寫進清單並通知大家、H.send(id) 請房主寫、H.done(去哪) 離開；這邊提供 H.poke() 清單有新動作、H.ask(i, m) 有人要做動作、H.back() 按了返回鍵
(function (Q) {
  'use strict';
  const X = Q.Party, M = Q.PartyMap, T = M.tiles;
  const H = window.parent !== window && window.parent.Q?.rich || solo(), ME = H.me, log = H.game.log;
  const root = document.querySelector('main'), modal = document.querySelector('dialog');
  const colors = ['#0966cc', '#c33532', '#087247', '#8051b9'];
  // 斜 45 度投影：往右一欄＝畫面右下、往下一列＝畫面左下。數字要跟 party.css 的 .pt-floor、底圖 iso.webp 一致
  const WORLD = [1760, 1320], HALF = [64, 40], ORIGIN = [1104, 280];
  const flat = ([c, r]) => [ORIGIN[0] + (c - r) * HALF[0], ORIGIN[1] + (c + r) * HALF[1]];
  const TALK = {   // [被整, 整到人]
    niu:  [['我酒都醒了…', '這杯先欠著'], ['來，喝！', '聽不到聽不到～']],
    geng: [['我早就算到了，只是沒躲掉', '今天流年不利'], ['命盤說你今天破財', '這叫天意']],
    wen:  [['欸～～沛董救我！', '這個不在活動流程裡'], ['活動開始囉！', '大家幫他拍拍手']],
    xin:  [['正能量…先暫停一下', '沒關係，我很好（咬牙）'], ['偷補一槍！', '幫你包起來，不用謝']],
    xian: [['等等，我還沒反應過來', '我的豆花…'], ['哎呀，手又滑了', '慢慢來，比較快']],
    ami:  [['我剛剛在睡覺欸', 'AI 沒跟我說會這樣'], ['蛤？我什麼都沒做啊', 'AI 叫我這樣走的']],
    jing: [['這筆我記下來了', '退件！我要退件！'], ['資料不齊，下一位', '請補件']],
    qi:   [['我的妝都花了啦', '不要拍！'], ['借我拍一張', '粉絲又多一個']],
    kai:  [['有意思', '這是你的選擇'], ['我說過我會過去', '給你選擇']],
  };
  // 本機直接開這一頁：自己跟三台電腦玩，測試用。?c=niu,kai,ami,wen 指定角色、?seed=1 固定亂數，重新整理接著玩
  function solo() {
    const q = new URLSearchParams(location.search), KEY = 'qsj.richman.solo', old = q.has('seed') ? null : JSON.parse(sessionStorage.getItem(KEY) || 'null');
    const game = old || { chars: (q.get('c') || 'ami,geng,wen,niu').split(','), seed: +(q.get('seed') || Math.random() * 4294967296) >>> 0, log: [] };
    return { game, me: 0, seats: [{}, {}, {}, {}], host: true, drives: i => i !== 0, put(id) { game.log.push(id); sessionStorage.setItem(KEY, JSON.stringify(game)); }, done() { sessionStorage.removeItem(KEY); location.reload(); } };
  }
  let s = H.game.from || X.create(H.game.chars, H.game.seed), at = 0, view = null, stats = null, aim = null, full = false, busy = false, sent = false, hurry = false, shownAt = 0, played = null, mood = [];

  // ===== 小工具 =====
  const who = c => Q.CHARS.find(x => x.id === c).def;
  const name = i => i === ME ? '你' : who(s.players[i].c);
  const safe = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');   // 暱稱是別人打的字
  const money = n => '$' + Math.abs(n).toLocaleString('en-US');
  const img = (src, cls = '', alt = '') => '<img class="' + cls + '" alt="' + alt + '" src="art/' + src + '">';
  // 角色只有一張 3×3 姿勢圖（art/rich/doll-*.webp），全部畫面共用；頭像是同一張圖放大站姿的頭
  const POSE = { stand: 0, joy: 1, cry: 2 };   // 第二列是往右下走、第三列是往右上走（背面），由 CSS 的 walk 動畫輪播
  const doll = (c, cls = '', pose = POSE.stand) => '<span class="pt-doll ' + cls + '" data-c="' + c + '" data-pose="' + pose + '" role="img" aria-label="' + who(c) + '" style="background-image:url(art/rich/doll-' + c + '.webp)"></span>';
  const head = (c, cls = 'head') => doll(c, cls + ' pt-head');
  const button = (key, text, cls = '', off = false) => '<button data-key="' + key + '" class="' + cls + '"' + (off ? ' disabled' : '') + '>' + text + '</button>';
  const line = (c, good) => TALK[c][good ? 1 : 0][Math.floor(Math.random() * 2)];
  // 半身像：站立、高興、大哭三格（從同一張姿勢圖切出來，解析度比較高），名牌、對決、主角都用它
  const bust = (c, cls = '', pose = POSE.stand) => '<span class="pt-bust ' + cls + '" data-pose="' + pose + '" role="img" aria-label="' + who(c) + '" style="background-image:url(art/rich/bust-' + c + '.webp)"></span>';
  const ui = (n, cls = '') => img('rich/ui-' + n + '.webp', cls);
  const cardArt = (id, cls = '') => '<span class="pt-card-face ' + cls + '">' + img('rich/card-' + id + '.webp') + '<b>' + X.CARDS[id].n + '</b></span>';
  // 騎乘圖是人和坐騎畫在一起的（手才握得到把手）：ride-<代號> 3×3，野豬機車跑車的正面、背面，飛碟正面背面，踩貢丸（貢丸自己會滾，另外畫）；ride-<代號>-x 是三套變裝，一套一列
  const MOUNTS = ['boar', 'scooter', 'car', 'ufo'];
  const rider = (p, up) => {
    const worn = p.dress && p.ride !== 'ball', k = MOUNTS.indexOf(p.ride), n = worn ? p.dress.k * 4 + k : k < 0 ? 8 : k === 3 ? 6 + up : k + up * 3, cols = worn ? 4 : 3;
    return '<span class="pt-doll pt-body sit" data-c="' + p.c + '" role="img" aria-label="' + who(p.c) + '" style="background:url(art/rich/ride-' + p.c + (worn ? '-x' : '') + '.webp) ' + n % cols * 100 / (cols - 1) + '% ' + Math.floor(n / cols) * 50 + '%/' + cols * 100 + '% 300%"></span>';
  };
  const HANDART = ['rock', 'paper', 'scissors'];
  // 立體骰子：正面是點數，上面跟右面放相鄰的點數
  const pips = n => '<b>' + Array.from({ length: 9 }, (_, i) => '<i class="' + ([[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]][n - 1].includes(i) ? 'dot' : '') + (n === 1 || n === 4 ? ' red' : '') + '"></i>').join('') + '</b>';
  const cube = n => { const [a, b] = [1, 2, 3].filter(x => x !== n && x !== 7 - n); return '<span class="pt-cube">' + [n, 7 - n, a, 7 - a, b, 7 - b].map(pips).join('') + '</span>'; };
  // 變裝後的樣子：一套一列，站、得意、丟臉三格；頭像是同一張圖放大上半身
  const outfit = (c, k, cls = '', pose = POSE.stand) => doll(c, 'worn ' + cls, k * 3 + pose).replace('.webp', '-x.webp');
  // 對局裡的人一律用這兩個，換裝才會每個地方一起換
  const body = (i, cls = '', pose = POSE.stand) => { const p = view.players[i]; return p.dress ? outfit(p.c, p.dress.k, cls, pose) : doll(p.c, cls, pose); };
  const chest = (i, cls = '', pose = POSE.stand) => {
    const p = view.players[i]; if (!p.dress) return bust(p.c, cls, pose);
    return '<span class="pt-bust worn ' + cls + '" role="img" aria-label="' + who(p.c) + '" style="background:url(art/rich/doll-' + p.c + '-x.webp) ' + (pose * 1.5 + .25) / .035 + '% ' + (p.dress.k * 1.5 + .04) / .035 + '%/450% no-repeat"></span>';
  };
  const sprite = (n, cls = '') => img('rich/' + n + '.webp', cls);
  const icon = g => 'god-' + g.k + (X.GODS[g.k].one || g.big ? '' : '-s');
  const idol = (g, laugh) => sprite(icon(g) + (laugh ? '2' : ''), 'pt-idol' + (g.big ? ' big' : ''));   // 神明：平常、登場大笑；大神小神各有各的圖
  const folkArt = (k, act) => sprite('npc-' + k + (act ? '2' : ''));   // 路人和惡人：平常、出手
  const OMENART = ['fx-gold', 'fx-envelope', '', 'fx-poop', 'fx-pot'];
  // 別人要對你做什麼：一張卡，或一位請來的惡人
  const plot = c => { const k = c.split(':')[1]; return k ? { ...X.HIRES[k], art: folkArt(k).replace('class="', 'class="pt-thumb ') } : { ...X.CARDS[c], art: cardArt(c, 'mid') }; };
  const GIFT = img('rich/gift.webp', 'pt-gift', '大紅包');
  const fresh = o => structuredClone(o);

  // ===== 聲音：用主程式已經解鎖的音效線（音量跟設定頁同一個），音樂也請主程式放 =====
  const sing = () => H.music?.(s.ask.k !== 'over' && s.round > X.ROUNDS - 2);   // 最後兩輪加快
  function beep(notes, type = 'triangle', len = .12) {
    const out = window.parent.Q?._audioBus?.(); if (!out || !out.vol.sfx || document.hidden) return;
    notes.forEach((f, k) => {
      const o = out.ac.createOscillator(), g = out.ac.createGain(), t = out.ac.currentTime + k * len * .7;
      o.type = type; o.frequency.value = f; o.connect(g).connect(out.sfxBus);
      g.gain.setValueAtTime(.09, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
      o.start(t); o.stop(t + len);
    });
  }
  const SFX = { step: () => beep([520], 'square', .05), good: () => beep([660, 880, 1100]), bad: () => beep([300, 220, 150], 'sawtooth', .16),
    dice: () => beep([240, 320, 260, 380], 'square', .06), big: () => beep([440, 554, 659, 880], 'square', .14), pop: () => beep([700, 950]),
    haha: () => beep([392, 330, 392, 330, 262, 196], 'sawtooth', .13), bless: () => beep([523, 659, 784, 1046, 1318]), boom: () => beep([140, 90, 60, 45], 'sawtooth', .24), whoosh: () => beep([300, 420, 560, 760], 'sine', .1) };

  // ===== 等待與演出 =====
  // 節奏都在這裡調。每件事依字數停留，看得完才換下一件；跳過只跳眼前這一件，不會連後面一起加速
  const STEP = 280, DICE = 1700;
  const read = (text, min = 1100) => Math.min(3600, Math.max(min, 700 + text.replace(/<[^>]*>/g, '').length * 60));
  let beat = 0;   // 這件事開始的時間，剛出現的瞬間不給跳
  const naps = new Set(), wake = () => [...naps].forEach(end => end());
  const wait = ms => new Promise(done => {
    const id = setTimeout(end, hurry ? ms * .15 : ms);
    naps.add(end);
    function end() { clearTimeout(id); naps.delete(end); done(); }
  });
  const $ = q => root.querySelector(q);
  // 旁白：左邊是誰的事，底色是他的顏色；空字串就收起來
  const say = (text, i = view.turn) => { const el = $('.pt-say'); if (!el) return; el.style.setProperty('--player', i == null ? '#5c0a12' : colors[i % 4]); el.innerHTML = text && (i == null ? '' : chest(i, '', mood[i])) + '<span>' + text + '</span>'; };
  const tell = (text, i) => { say(text, i); return wait(read(text)); };
  // look：band 橫幅（預設）、news 快報、play 出牌、ranks 排名
  async function cut(o, ms = read(o.title + (o.text || '') + (o.quote || ''), 1900)) {
    const el = $('.pt-cut'); if (!el) return;
    const words = '<div class="pt-words"><strong>' + o.title + '</strong>' + (o.text ? '<p>' + o.text + '</p>' : '') + (o.quote ? '<q>' + o.quote + '</q>' : '') + '</div>';
    el.innerHTML = o.look === 'news' ? '<div class="pt-news"><header><b>' + o.head + '</b><span>第 ' + view.round + ' 輪</span></header>' + o.art + words + '</div>'
      : o.look === 'ranks' ? o.art : '<div class="pt-band">' + (o.art || '') + words + '</div>';
    el.className = 'pt-cut on ' + (o.look || 'band') + ' ' + (o.tone || '');
    await wait(ms);
    $('.pt-cut')?.classList.remove('on');
  }
  const hurt = i => body(i, 'pt-face', POSE.cry);
  const cool = i => body(i, 'pt-face', POSE.joy);
  function float(i, amt) {
    const layer = $('.pt-tokens'); if (!layer || !amt) return;
    const el = document.createElement('b');
    el.className = 'pt-float ' + (amt > 0 ? 'good' : 'bad');
    el.textContent = (amt > 0 ? '+' : '−') + money(amt);
    el.style.cssText = spot(view.players[i].pos) + 'margin-left:' + (i - 1.5) * 12 + 'px';
    el.onanimationend = () => el.remove();
    layer.append(el);
  }
  const depth = ([c, r], add = 0) => 'z-index:' + (20 + Math.round((c + r) * 10) + add) + ';';   // 越靠近畫面下方越前面
  const pin = (at, down = 0) => { const [x, y] = flat(at); return 'left:' + x + 'px;top:' + (y + down) + 'px;'; };
  const spot = t => pin(M.at[t], 12) + depth(M.at[t], 500);   // 人和紅包永遠在房子、地名牌前面
  const art = t => 'rich/' + (T[t].art || T[t].kind) + '.webp';
  const lineName = t => M.ZONES[T[t].zone][0];

  // ===== 鏡頭：地圖放在可以捲動的框裡，手指隨時能拖；演出時自動跟著人走 =====
  const cam = { x: 0, y: 0, on: false, at: 0 };
  let Z = 1;   // 地圖縮放：近看時至少填滿螢幕，全圖時整張放進來
  function look(t, jump) {
    const v = $('.pt-view'); if (!v || full) return;
    const clamp = (n, max) => Math.max(0, Math.min(max, Math.round(n)));
    const [x, y] = flat(M.at[t]), wide = v.clientWidth > v.clientHeight;
    cam.x = clamp(x * Z - v.clientWidth / 2, v.scrollWidth - v.clientWidth);
    cam.y = clamp(y * Z - v.clientHeight * (wide ? .54 : .5), v.scrollHeight - v.clientHeight);   // 直式畫面下面有操作區，人放高一點
    if (jump || document.hidden || matchMedia('(prefers-reduced-motion:reduce)').matches) { cam.on = false; v.scrollTo(cam.x, cam.y); }
    else if (!cam.on) { cam.on = true; cam.at = performance.now(); requestAnimationFrame(glide); }
  }
  function glide(now) {   // 依實際時間滑動，舊手機掉幀時鏡頭也跟得上
    const v = $('.pt-view'); if (!v || !cam.on) { cam.on = false; return; }
    const k = 1 - Math.pow(.84, Math.max(1, now - cam.at) / 16.7); cam.at = now;
    const dx = cam.x - v.scrollLeft, dy = cam.y - v.scrollTop, go = n => Math.sign(n) * Math.min(Math.abs(n), Math.max(1, Math.abs(n) * k));
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) { cam.on = false; return; }
    v.scrollTo(v.scrollLeft + go(dx), v.scrollTop + go(dy));
    requestAnimationFrame(glide);
  }
  function lens(t = view.players[ME].pos) {
    const v = $('.pt-view'); if (!v) return;
    v.classList.toggle('full', full);
    Z = full ? Math.min((v.clientWidth - 16) / WORLD[0], (v.clientHeight - 16) / WORLD[1]) : Math.max(1, v.clientWidth / 1600, v.clientHeight / 1320);
    v.firstElementChild.style.zoom = Z;
    look(t, true); mini();
  }
  addEventListener('resize', () => { if (view && !H.over) lens(); });
  const lot = t => T[t].name + '的' + X.HOUSE[view.lots[t].lv];
  const HOW = { car: '被載到', rail: '被轉車台轉到', water: '被水沖到', train: '搭高鐵到', rocket: '被炸到', thread: '被紅線拉到' };
  // 頒獎和黑歷史的統計只看 events：跳過動畫、重連補清單都算得到
  function tally(e) {
    const add = (k, n = 1) => { stats[k][e.i] += n; };
    switch (e.k) {
      case 'pay': if (e.why === 'toll' || e.why === 'lose') add('paid', e.amt); break;
      case 'grab': add('grabs'); break;
      case 'steal': add('stole', e.who.length); break;
      case 'open': add('gifts'); break;
      case 'dress': stats.album.push({ c: H.game.chars[e.i], k: e.look, i: e.i, by: e.by }); break;
      case 'god': if (X.GODS[e.g].bad) add('unlucky'); break;
      case 'tell': if (X.OMENS[e.omen][1] < 0) add('unlucky'); break;
      case 'bad': case 'snatch': case 'detain': add('unlucky');
    }
  }

  // ===== 無框演出：東西從地圖上飛到鏡頭前，演完再飛回去。座標都是螢幕上的位置，只動 transform 和 opacity =====
  const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
  function seat(at) {   // 地圖座標 → 螢幕位置；鏡頭還在滑就用滑到底的位置算
    const v = $('.pt-view'), [x, y] = flat(at);
    return full ? [(v.clientWidth - WORLD[0] * Z) / 2 + x * Z, (v.clientHeight - WORLD[1] * Z) / 2 + y * Z] : [x * Z - (cam.on ? cam.x : v.scrollLeft), y * Z - (cam.on ? cam.y : v.scrollTop)];
  }
  const up = ([x, y], n) => [x, y - n * Z];
  const onTile = t => up(seat(M.at[t]), 40), onMan = i => onTile(view.players[i].pos);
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
  function boom(p, k = 1) { SFX.boom(); shake(); return toss(sprite('fx-boom'), 176 * Z * k, [[p, .2], [p, 1.1, 8], [p, 1.2, 12], [p, 1.5, 16, 0]], 640, 'ease-out'); }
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
  const man = i => $('.pt-tokens')?.querySelector('[data-id="p' + i + '"]');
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
    SFX.whoosh();
    if (o.from) await move(el, [[o.from, mini], [arc(o.from, c.at, 40), .64, 360 * (o.spin ?? 1) * .6], [c.at, 1, 360 * (o.spin ?? 1)]], 800);
    else await move(el, [[c.at, 2.4, -12, 0], [c.at, .92, 4], [c.at, 1]], 320, 'ease-out');
    if (o.b) el.innerHTML = o.b;
    el.classList.add('laugh'); (o.sound || SFX.good)(); o.hit?.(c.at);
    words.className = 'pt-line'; words.innerHTML = caption(o); box.append(words);
    await wait(o.ms || read(o.title + (o.text || '') + (o.quote || ''), 1700));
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
    const { W } = front(), p = view.players[e.i], car = e.how === 'car' || !!e.rig, cargo = body(e.i, '', POSE.cry) + (prop && !car ? sprite(prop, 'pt-with') : '');
    await gaze(p.pos);
    let a = onMan(e.i);
    if (car) {
      const taxi = add(sprite(e.rig || 'fx-taxi'), 208 * Z), stop = [a[0], a[1] + 8 * Z];
      SFX.whoosh(); await move(taxi, [[[W + 160, stop[1]]], [stop]], 640, 'ease-out');
      man(e.i)?.classList.add('away'); await toss(cargo, 104 * Z, [[a, 1], [[a[0], a[1] - 72 * Z], .9], [stop, .4], [stop, .3, 0, 0]], 480, 'ease-in');   // 人先跳上車，車門關上才開走
      SFX.pop(); await move(taxi, [[stop], [stop, 1.08], [stop, 1]], 200);
      await move(taxi, [[stop], [[-200, stop[1]]]], 560, 'ease-in'); taxi.remove();
    } else {
      man(e.i)?.classList.add('away'); SFX.whoosh(); if (e.how === 'rocket') boom(a, .8);
      await toss(cargo, 104 * Z, [[a, 1], [[a[0] + 40, -160], 1.3, e.how === 'rocket' ? 1080 : 0]], 640, 'ease-in');
    }
    p.pos = e.t; tokens(); look(e.t); man(e.i)?.classList.add('away');
    a = onMan(e.i);
    if (!car) await toss(cargo, 104 * Z, [[[a[0], -160], 1.2, e.how === 'rocket' ? -720 : 0], [a, 1]], 520, 'ease-in');
    man(e.i)?.classList.remove('away');
    if (e.how === 'rocket') boom(a, .8); else { SFX.pop(); puff(a); }
  }
  // 拆房子：怪手開進來敲一下
  async function smash(t, dozer) {
    await gaze(t);
    const h = up(seat(M.plot[t]), 24), { W } = front();
    if (!dozer) { boom(h, .8); return wait(200); }
    const el = add(sprite('fx-dozer'), 208 * Z), stop = [h[0] + 128 * Z, h[1] - 8 * Z];
    SFX.whoosh(); await move(el, [[[W + 200, stop[1]]], [stop]], 720, 'ease-out');
    await move(el, [[stop, 1, 0], [stop, 1, 16], [stop, 1, -20]], 360);
    boom(h); move(el, [[stop, 1, -20], [stop, 1, 0], [[W + 240, stop[1]]]], 900, 'ease-in').then(() => el.remove());
  }

  // 一個 event 一段演出。view 是畫面看到的狀態，用規則檔的 replay 一件一件跟著改，全部演完再對齊真正的狀態。
  const set = e => X.replay(view, e);
  const spotOf = i => view.players[i].pos;
  const SHOW = {
    async turn(e) {
      mood = []; played = null; if (e.round !== view.round) await newRound(e.round);
      const worn = view.players[e.i].dress; set(e); paint(); look(spotOf(e.i)); sing();
      if (worn && !view.players[e.i].dress) puff(onMan(e.i));
      if (e.i === ME) SFX.good();
      say(e.i === ME ? '輪到你了' : '輪到' + name(e.i)); await wait(e.i === ME ? 700 : 1000);
    },
    async dice(e) { played = null; rolls++; set(e); SFX.dice(); paint(); say(name(e.i) + (e.slow ? '只能走 1 步' : '擲出 ' + e.d.reduce((a, b) => a + b, 0))); await wait(DICE); },
    async step(e, more) { left = { i: e.i, n: more }; stride(e.i, spotOf(e.i), e.t); set(e); SFX.step(); tokens(); look(e.t); await wait(STEP); },
    async fly(e) {
      const prop = { rocket: 'fx-rocket', thread: 'fx-thread' }[e.how]; say(name(e.i) + (HOW[e.how] || '飛到') + T[e.t].name, e.i);
      await whisk(e, prop); await wait(600);
    },

    // ----- 錢 -----
    async gain(e) {
      set(e); mood[e.i] = POSE.joy; float(e.i, e.amt); coins(up(onMan(e.i), 160), onMan(e.i), Math.min(10, 2 + Math.floor(e.amt / 200))); hud(); SFX.good();
      const text = { salary: '回公司領薪水 ', bet: '押中了，拿 ' }[e.why];
      if (text) await tell(name(e.i) + text + money(e.amt), e.i); else await wait(700);
    },
    async pay(e) {
      if (played === 'treat' && e.why === 'toll') { played = null; await gaze(spotOf(view.turn)); const a = onMan(view.turn); SFX.whoosh(); await toss(sprite('fx-bill'), 144 * Z, [[a, .4], [arc(a, onMan(e.i)), 1.2, 180], [onMan(e.i), .8, 360]], 900); }
      if (e.why === 'tax') { await gaze(spotOf(e.i)); const p = onMan(e.i); SFX.big(); await toss(sprite('fx-bill'), 176 * Z, [[up(p, 400), 2, -24, 0], [p, 1, 8], [p, 1.08, 8], [p, 1, 8]], 560, 'ease-in'); shake(); }
      if (e.why === 'photo') { const p = onMan(e.i), q = [p[0] + 72 * Z, p[1] - 48 * Z]; toss(sprite('fx-camera'), 96 * Z, [[q, .4], [q, 1.1], [q, 1], [q, 1, 0, 0]], 900); await wait(240); SFX.pop(); flash(); }
      set(e); mood[e.i] = POSE.cry; if (e.to != null) mood[e.to] = POSE.joy;
      float(e.i, -e.amt); if (e.to != null) float(e.to, e.amt); coins(onMan(e.i), e.to != null ? onMan(e.to) : null, Math.min(12, 3 + Math.floor(e.amt / 150))); hud();
      const big = e.why === 'toll' || e.why === 'lose';
      if (big || e.i === ME) SFX.bad();
      const text = { tax: () => name(e.i) + '被查稅，課走 ' + money(e.amt), incense: () => name(e.i) + '包紅包給' + name(e.to), tiger: () => '虎爺咬走' + name(e.i) + ' ' + money(e.amt) + '，叼給' + name(e.to), alms: () => '濟公從' + name(e.i) + '口袋摸走 ' + money(e.amt) + '，塞給' + name(e.to),
        rob: () => '強盜搶走' + name(e.i) + ' ' + money(e.amt) + '，全給' + name(e.to),
        photo: () => name(e.to) + '拍到' + name(e.i) + '的' + X.LOOKS[s.players[e.i].c][view.players[e.i].dress?.k ?? 0][0] + '造型，收封口費 ' + money(e.amt) }[e.why];
      if (text) return tell(text(), e.i);
      if (!big) return wait(700);
      const words = name(e.i) + (e.why === 'lose' ? '猜輸，付' : '付') + name(e.to) + ' ' + money(e.amt) + (e.why === 'lose' ? '（雙倍）' : ' 過路費') + (e.broke ? '，錢全部付光了' : '');
      if (e.i !== ME && e.to !== ME && e.amt < 1500) return tell(words, e.i);
      say(''); return cut({ art: hurt(e.i), title: '−' + money(e.amt), text: words, quote: line(s.players[e.i].c, false), tone: e.to === ME ? 'good' : 'bad' });
    },
    async sell(e) { const text = name(e.i) + '賣掉' + lot(e.t) + '抵債'; set(e); paint(); look(e.t); await tell(text, e.i); },
    async share(e) { const { at: c } = front(); view.players.forEach(p => coins(onMan(p.i), c, 5)); await wait(900); view.players.forEach(p => coins(c, onMan(p.i), 5)); set(e); e.diff.forEach((d, i) => float(i, d)); hud(); SFX.dice(); await tell('每人現金變成 ' + money(e.each), null); },
    async rage(e) { set(e); hud(); if (e.n === X.RAGE) await tell(name(e.i) + '火大了！', e.i); },
    async calm(e) { set(e); hud(); await wait(200); },
    async coupon(e) { set(e); SFX.good(); await tell(name(e.i) + '用掉免付券', e.i); },
    async ticket(e) { set(e); SFX.good(); await wait(300); },

    // ----- 神明 -----
    async god(e) {
      const who1 = { k: e.g, big: e.big }, g = X.god(who1), p = view.players[e.i];
      await gaze(e.t ?? spotOf(e.from ?? e.i));
      const from = e.t != null ? onTile(e.t) : e.from != null ? onMan(e.from) : [front().W / 2, -120];
      view.gods = view.gods.filter(x => x.k !== e.g); view.players.forEach(q => { if (q.god?.k === e.g) q.god = null; }); tokens();
      look(p.pos); mood[e.i] = g.bad ? POSE.cry : POSE.joy;
      await visit({ a: idol(who1), b: idol(who1, true), from, to: onMan(e.i), spin: g.bad ? 2 : 1, size: e.big ? 1.24 : 1, grand: e.big, title: rankTag(who1) + g.n + (g.bad ? '纏上' : '跟著') + name(e.i), text: g.d, quote: g.q, tone: g.bad ? 'bad' : 'good', sound: g.bad ? SFX.haha : SFX.bless,
        hit: e.big ? at => { flash(); shake(); if (e.g === 'wealth') coins(at, null, 20); } : g.bad ? shake : undefined });
      set(e); paint(); puff(onMan(e.i)); await wait(400);
    },
    async bye(e) { const mate = view.players[e.i].god, g = X.god(mate), p = onMan(e.i); set(e); paint(); toss(idol(mate), 72 * Z, [[up(p, 32), 1], [up(p, 240), .8, 0, 0]], 900); say(g.n + '離開' + name(e.i) + '了', e.i); await wait(900); },
    async gods(e) { set(e); tokens(); await wait(200); },
    async perk(e) {
      SFX.good(); say('');
      if (e.r) { jolt(e.i, [0, -72, 0, -24, 0].map(y => ({ transform: 'translateY(' + y + 'px)' })), 800); return cheer(e.i, '', e.n); }   // 騎著的時候是人和坐騎一起跳
      await cheer(e.i, e.g ? idol(view.players[e.i].god || { k: e.g }, true) : doll(e.c, '', POSE.joy), e.n);
    },
    async bad(e) {   // 虎姑婆咬不到夥伴也咬不到卡片，就咬人
      mood[e.i] = POSE.cry; hud(); await gaze(spotOf(e.i)); const p = onMan(e.i);
      await visit({ a: idol({ k: e.g }), b: idol({ k: e.g }, true), from: p, to: p, title: '虎姑婆咬了' + name(e.i) + '一口', tone: 'bad', sound: SFX.haha, hit: shake });
    },
    async snatch(e) {
      await gaze(spotOf(e.i)); const p = onMan(e.i); mood[e.i] = POSE.cry; set(e); paint();
      await visit({ a: idol({ k: 'aunt' }, true) + '<span class="pt-prey">' + doll(e.c, '', POSE.cry) + '</span>', from: p, to: p, title: '虎姑婆來了', text: who(e.c) + '被叼走，回到地圖上', tone: 'bad', sound: SFX.haha });
    },

    // ----- 路人、惡人、醫院、看守所 -----
    async folk(e) { set(e); tokens(); await wait(200); },
    async npc(e) {
      const f = X.FOLKS[e.what], p = onTile(e.t), good = ['hit', 'kick', 'meet'].includes(e.how), me = name(e.i);
      set(e); tokens(); mood[e.i] = good ? POSE.joy : POSE.cry; say('');
      if (e.how === 'block') { SFX.bad(); shake(); return cheer(e.i, folkArt('crew'), '前面施工，停！', 1400); }
      if (e.how === 'hit' || e.how === 'kick') { boom(p, .6); say(e.how === 'kick' ? '三太子把' + f.n + '踢飛了' : me + '的' + X.RIDES[view.players[e.i].ride].n + '把野狗撞飛了', e.i); await toss(folkArt(e.what, true), 104 * Z, [[p, 1], [[p[0] + 240 * Z, p[1] - 400 * Z], 1.2, 900, 0]], 1000, 'ease-out'); return wait(500); }
      const [title, text] = { bite: ['野狗咬了' + me, '送醫院'], ticket: ['警察攔下' + me, '罰款，車子拖吊'], beg: ['乞丐纏上' + me, '不給不讓走'], steal: ['扒手摸了' + me, ''], meet: [me + '遇到' + f.n, e.what === 'seer' ? '找一個人來算命' : '找一個人來改造'] }[e.how];
      await visit({ a: folkArt(e.what), b: folkArt(e.what, true), from: p, title, text, quote: f.q, tone: good ? 'good' : 'bad', sound: good ? SFX.bless : SFX.haha, hit: e.how === 'bite' ? shake : undefined, ms: e.i === ME ? undefined : 1600 });
    },
    async hire(e) {
      const h = X.HIRES[e.who]; played = e.who; await gaze(spotOf(e.i)); const from = onMan(e.i);
      await visit({ a: folkArt(e.who), b: folkArt(e.who, true), from, title: name(e.i) + '請了' + h.n, text: '目標：' + name(e.to), quote: h.q, tone: 'bad', sound: SFX.haha });
    },
    async detain(e) {
      const jail = e.where === 'jail'; mood[e.i] = POSE.cry; say(name(e.i) + (jail ? '被抓進看守所' : '被送到' + T[e.t].name), e.i);
      await whisk({ i: e.i, t: e.t, rig: jail ? 'fx-van' : 'fx-ambulance' }); set(e); paint(); SFX.bad(); shake();
      await tell(name(e.i) + (jail ? '要蹲 ' : '住院，要躺 ') + e.left + ' 回合', e.i);
    },
    async stay(e) {
      const jail = e.where === 'jail'; mood[e.i] = POSE.cry; hud(); say(name(e.i) + (jail ? '蹲在看守所' : '躺在醫院') + (e.left ? '，還有 ' + e.left + ' 回合' : '，下回合就能走'), e.i);
      await jolt(e.i, [0, -4, 4, -4, 4, 0].map(x => ({ transform: 'translateX(' + x + 'px)' })), 640); await wait(900); set(e); tokens();
    },
    async free(e) { set(e); paint(); puff(onMan(e.i)); SFX.good(); await tell(name(e.i) + '繳保釋金出來了', e.i); },
    async lose(e) {
      await gaze(spotOf(e.i)); const p = onMan(e.i), n = e.cards.length; set(e); mood[e.i] = POSE.cry; paint(); SFX.bad();
      e.cards.forEach((c, k) => toss('<span class="pt-card-face">' + sprite('card-' + c) + '</span>', 72 * Z, [[p, .4], [[p[0] + (k * 80 - 40) * Z, p[1] - 160 * Z], 1.2, 180], [[p[0] + (k * 200 - 120) * Z, p[1] + 200 * Z], .8, 540, 0]], 1000));
      await tell(name(e.i) + (e.by === 'thief' ? '被摸走' : e.by === 'aunt' ? '被虎姑婆叼走' : '弄丟') + (e.i === ME ? e.cards.map(c => '「' + X.CARDS[c].n + '」').join('') : ' ' + n + ' 張卡'), e.i);
    },
    async ride(e) {
      const { W } = front(); await gaze(spotOf(e.i)); const p = onMan(e.i), old = view.players[e.i].ride; SFX.whoosh();
      if (!e.to) { set(e); tokens(); return toss(sprite('fx-' + old), 112 * Z, [[p, 1], [[-200, p[1] - 80 * Z], 1, -16]], 800, 'ease-in'); }
      const r = X.RIDES[e.to];   // 地圖上撿到的就在腳下，出牌叫來的從旁邊衝進來
      if (e.t == null) await toss(sprite('fx-' + e.to), 144 * Z, e.to === 'ufo' ? [[[p[0], -160]], [p]] : [[[W + 120, p[1]]], [p]], 640, 'ease-out');
      mood[e.i] = POSE.joy; set(e); paint(); SFX.big(); puff(p); jolt(e.i, [{ transform: 'translateY(-96px)' }, { transform: 'none' }], 320, '.pt-body');   // 人從上面跳進座位
      await tell(name(e.i) + r.on + r.n + '，擲 ' + r.dice + ' 顆骰子', e.i);
    },

    // ----- 變裝、算命 -----
    async dress(e) {
      const c = s.players[e.i].c, [n, q] = X.LOOKS[c][e.look]; await gaze(spotOf(e.i));
      const p = onMan(e.i), h = up(p, 16), el = add(sprite('fx-booth'), 176 * Z); SFX.whoosh();
      await move(el, [[[h[0], -200]], [h], [h, 1.08], [h, 1]], 520, 'ease-in'); shake(); SFX.dice();
      await move(el, [0, -8, 8, -8, 8, -4, 4, 0].map(r => [h, 1, r]), 720);
      set(e); mood[e.i] = POSE.cry; paint(); el.innerHTML = sprite('fx-booth2'); SFX.big(); flash(); move(el, [[h, 1], [h, 1.4, 0, 0]], 520, 'ease-out').then(() => el.remove());
      await visit({ a: outfit(c, e.look), b: outfit(c, e.look, '', POSE.cry), from: p, spin: 0, size: 1.12, title: name(e.i) + '變成' + n, text: e.by != null && e.by !== e.i ? name(e.by) + '挑的，要穿 ' + X.STAY + ' 回合' : '要穿 ' + X.STAY + ' 回合', quote: q, tone: 'good', sound: SFX.haha,
        hit: k => { const { S } = front(), a = [k[0] - S * .56, k[1] + S * .32], b = [k[0] + S * .52, k[1] - S * .32]; flash(); toss(sprite('fx-laugh'), S * .48, [[a, .2], [a, 1.1], [a, 1, 4], [a, 1, -4], [a, 1, 4], [a, 1, 0, 0]], 1900); toss(sprite('fx-camera'), S * .36, [[b, .2], [b, 1.1], [b, 1], [b, 1], [b, 1, 0, 0]], 1900); } });
    },
    async tell(e) {
      const [n, amt] = X.OMENS[e.omen], good = amt > 0, slip = '<span class="pt-slip' + (good ? ' good' : amt ? ' bad' : '') + '"><b>' + n + '</b></span>';
      set(e); mood[e.i] = amt < 0 ? POSE.cry : POSE.joy;
      if (played === 'ult') { say(''); (good ? SFX.good : SFX.bad)(); await cheer(e.i, slip, name(e.i) + '：' + n, 1200); return paint(); }
      if (e.die) { rolls++; view.dice = [e.die]; SFX.dice(); board(); say(name(e.i) + '的命，骰到 ' + e.die, e.by); await wait(DICE); }
      await gaze(spotOf(e.i)); const to = onMan(e.i);
      await visit({ a: folkArt('seer', true), b: slip, keep: true, to, title: name(e.i) + '抽到' + n, text: amt ? '接下來 ' + X.STAY + ' 回合，每回合' + (good ? '撿到 ' : '掉 ') + money(amt) : '沒事，當作聊天', tone: amt < 0 ? 'bad' : 'good', sound: amt < 0 ? SFX.haha : SFX.bless });
      paint();
    },
    async omen(e) {
      await gaze(spotOf(e.i)); const p = onMan(e.i), h = up(p, 40), good = X.OMENS[e.omen][1] > 0; mood[e.i] = good ? POSE.joy : POSE.cry; say(name(e.i) + e.say, e.i);
      await toss(sprite(OMENART[e.omen]), 88 * Z, [[up(p, 360), 1.2, -120], [h, 1, 0], [up(h, 16), 1.1, 12], [h, 1, 0]], 720, 'ease-in'); if (good) SFX.good(); else { shake(); SFX.bad(); } puff(h);
      set(e); paint(); await wait(900);
    },
    async final(e) { SFX.big(); say(''); await cut({ art: cool(e.i), title: name(e.i) + '奪冠！', text: '冠軍可以幫最後一名的' + name(e.to) + '挑一套造型上台', tone: 'ult' }, 2800); },

    // ----- 夥伴 -----
    async ally(e) {
      const from = onMan(e.i); view.roam = view.roam.filter(r => r.c !== e.c); tokens(); mood[e.i] = POSE.joy;
      await visit({ a: doll(e.c), b: doll(e.c, '', POSE.joy), from, to: from, title: who(e.c) + '跟' + (e.i === ME ? '你' : name(e.i)) + '走了', text: X.ROLES[e.c].ally, tone: 'good' });
      set(e); paint(); puff(onMan(e.i)); await wait(300);
    },
    async steal(e) {
      await gaze(spotOf(e.i));
      const a = onMan(e.j), b = onMan(e.i), magnet = played === 'poach' ? add(sprite('fx-magnet'), 144 * Z) : null, hold = [b[0] + 80 * Z, b[1] - 24 * Z]; played = null;
      view.players[e.j].allies = []; tokens();
      if (magnet) { SFX.whoosh(); await move(magnet, [[hold, .2], [hold, 1.1], [hold, 1]], 400, 'ease-out'); }
      SFX.big(); await Promise.all(e.who.map((c, k) => wait(k * 120).then(() => toss(doll(c, '', POSE.cry), 80 * Z, [[a, .8], [arc(a, b, 120), 1.4, 360], [b, .8, 720]], 800))));
      magnet?.remove(); set(e); paint();
      const text = name(e.i) + '帶走' + name(e.j) + '的' + e.who.map(who).join('、');
      if (e.i !== ME && e.j !== ME) return tell(text, e.i);
      say(''); await cut({ art: e.j === ME ? hurt(ME) : cool(ME), title: e.j === ME ? '夥伴被帶走了' : '夥伴搶到手', text, quote: line(s.players[e.i].c, true), tone: e.j === ME ? 'bad' : 'good' });
    },
    async shuffle(e) { set(e); paint(); await wait(900); },
    async roam(e) { set(e); tokens(); await wait(200); },

    // ----- 房子 -----
    async wreck(e) {
      const h = up(seat(M.plot[e.t]), 24);
      if (e.by === 'devil') { const a = onMan(view.turn); await toss(idol({ k: 'devil' }, true), 104 * Z, [[a, .6], [up(h, 24), 1.2, 24], [h, 1.2, -24]], 360, 'ease-in'); boom(h, .6); set(e); board(); pop(e.t); return wait(240); }
      if (e.by === 'monster') {
        await gaze(e.t); const q = up(seat(M.plot[e.t]), 64), el = add(sprite('fx-monster'), 240 * Z); SFX.haha();
        await move(el, [[[q[0], -240 * Z]], [q]], 480, 'ease-in'); boom(h, 1.2); set(e); board();
        await move(el, [[q], [up(q, 64), 1, 8], [q], [up(q, 64), 1, -8], [q]], 800); shake(); move(el, [[q], [[q[0], -280 * Z]]], 560, 'ease-in').then(() => el.remove());
        return tell(T[e.t].name + '的房子整棟被踩平', e.i);
      }
      if (e.by === 'thug') { await gaze(e.t); const q = up(seat(M.plot[e.t]), 24); SFX.whoosh(); await toss(folkArt('thug', true), 144 * Z, [[[front().W + 120, q[1]]], [q, 1.2, -16]], 560, 'ease-in'); boom(q); }
      else await smash(e.t, played === 'wreck');
      played = null; set(e); paint(); look(e.t); pop(e.t); SFX.bad(); await tell(T[e.t].name + '的房子少一層', null);
    },
    async build(e) {
      if (e.by === 'angel') { const h = up(seat(M.plot[e.t]), 40); toss(idol({ k: 'angel' }, true), 104 * Z, [[onMan(view.turn), .6], [h, 1.2], [up(h, 80), .8, 0, 0]], 560, 'ease-out'); await wait(200); set(e); board(); pop(e.t); SFX.pop(); return wait(240); }
      set(e); float(e.i, -e.cost); paint(); look(e.t); pop(e.t); SFX.good(); await tell(name(e.i) + '在' + T[e.t].name + '蓋成' + X.HOUSE[e.lv] + '，過路費 ' + money(X.rent(view, e.t)), e.i);
    },
    async buy(e) { set(e); float(e.i, -e.cost); paint(); pop(e.t); SFX.pop(); await tell(name(e.i) + '買下' + T[e.t].name, e.i); },
    async poor(e) { await tell(name(e.i) + '錢不夠，買不起' + T[e.t].name, e.i); },
    async home(e) { say(name(e.i) + '回到自己的房子', e.i); await wait(800); },
    async pass(e) { await tell(name(e.i) + '這次不用付過路費', e.i); },
    async deed(e) {
      await gaze(e.t); const q = up(seat(M.plot[e.t]), 40), a = [q[0] + 72 * Z, q[1] - 88 * Z]; SFX.whoosh(); toss(sprite('fx-deed'), 112 * Z, [[onMan(e.i), .4], [q, 1.1], [q, 1], [q, 1], [q, 1, 0, 0]], 1300);
      await wait(400); await toss(sprite('fx-gavel'), 144 * Z, [[a, 1, 16], [a, 1, 40], [q, 1, -24]], 520, 'ease-in'); boom(q, .6); set(e); paint(); pop(e.t); await tell(T[e.t].name + '被' + name(e.i) + '強制收購', e.i);
    },
    async trade(e) {
      const { S, at: c, W } = front(), house = t => sprite('home' + view.lots[t].lv), A = add(house(e.a), S * .6), B = add(house(e.b), S * .6), gap = Math.min(W * .24, S * .6), l = [c[0] - gap, c[1]], r = [c[0] + gap, c[1]];
      say(name(e.i) + '的' + T[e.a].name + ' ⇄ ' + name(e.j) + '的' + T[e.b].name, e.i); $('.pt-fx').classList.add('on'); SFX.whoosh();
      await Promise.all([move(A, [[[-160, c[1]]], [l]], 480, 'ease-out'), move(B, [[[W + 160, c[1]]], [r]], 480, 'ease-out')]); await wait(700); SFX.big();
      await Promise.all([move(A, [[l], [[c[0], c[1] - S * .5], 1.2, 180], [r, 1, 360]], 800), move(B, [[r], [[c[0], c[1] + S * .3], .8, -180], [l, 1, -360]], 800)]); await wait(900);
      A.remove(); B.remove(); $('.pt-fx')?.classList.remove('on');
      set(e); paint(); await gaze(e.b); pop(e.b); await tell(T[e.b].name + '變成' + name(e.i) + '的', e.i);
    },
    async grab(e) { set(e); paint(); look(e.t); pop(e.t); SFX.big(); say(''); await cut({ art: cool(e.i), title: '整棟搶走！', text: lot(e.t) + '變成' + name(e.i) + '的', quote: line(s.players[e.i].c, true), tone: e.j === ME ? 'bad' : 'good' }); },
    async wrap(e) { set(e); board(); look(e.t); pop(e.t); await tell(T[e.t].name + '被包膜，租金改付給' + name(e.i), e.i); },
    async bloom(e) { const p = onMan(e.i); set(e); paint(); SFX.good(); toss(sprite('fx-tag'), 128 * Z, [[p, .2], [up(p, 96), 1.2, -12], [up(p, 104), 1, 8], [up(p, 96), 1, -8], [up(p, 160), 1, 0, 0]], 1500, 'ease-out'); await tell(name(e.i) + '的過路費雙倍，到下回合為止', e.i); },
    async zone(e) { const z = M.ZONES[e.z][0]; board(); SFX.big(); say(''); await cut({ art: cool(e.i), title: z + '連線！', text: name(e.i) + '在' + z + '的過路費全部雙倍', tone: e.i === ME ? 'good' : 'bad' }); },

    // ----- 卡片 -----
    async draw(e) { set(e); if (e.i !== ME) return; const { W, H } = front(); await visit({ a: cardArt(e.c), size: .64, from: onMan(ME), to: [W * .42, H - 72], title: '拿到「' + X.CARDS[e.c].n + '」', text: X.CARDS[e.c].d, tone: 'good' }); },
    async full(e) { if (e.i === ME) await tell('手牌滿了'); },
    async card(e) {
      SFX.big(); const c = X.CARDS[e.c]; played = e.c; set(e);
      await gaze(spotOf(e.i)); const to = e.to == null ? onMan(e.i) : onMan(e.to);
      await visit({ a: cardArt(e.c), size: .64, from: onMan(e.i), to, title: name(e.i) + (e.to == null ? '出' : '對' + name(e.to) + '出') + '「' + c.n + '」', text: c.d, quote: line(s.players[e.i].c, true), tone: e.to === ME ? 'bad' : 'good', sound: SFX.big, ms: e.i === ME ? 1500 : undefined });
    },
    async nope(e) { played = null; set(e); await visit({ a: sprite('fx-shield'), title: '想得美！', text: name(e.i) + '擋掉' + name(e.by) + '的「' + plot(e.c).n + '」', tone: 'good', sound: SFX.big, hit: p => boom(p, .8) }); },
    async bounce(e) {   // 媽祖接住，丟回去
      const trap = { pit: ['坑', 'pit'], bowl: ['豆花', 'bowl'], cone: ['三角錐', 'fx-cone'] }[e.c], n = trap && e.t != null ? trap[0] : plot(e.c).n; await gaze(spotOf(e.i)); set(e); board(); const from = onMan(e.i), to = onMan(e.j); mood[e.i] = POSE.joy; hud();
      await visit({ a: idol({ k: 'mazu' }), b: idol({ k: 'mazu' }, true), from, to: from, title: '媽祖接住了！', text: e.back ? name(e.j) + '的「' + n + '」原封不動丟回去' : name(e.j) + '的「' + n + '」沒收', quote: e.back ? '你的，還你' : '這個，不行', tone: 'good', grand: true, sound: SFX.bless, hit: flash });
      if (e.back) { const card = e.t != null ? sprite(trap[1]) : e.c.startsWith('hire') ? plot(e.c).art : cardArt(e.c); SFX.whoosh(); await toss(card, 96 * Z, [[from, .6], [arc(from, to, 200), 1.3, 360], [to, .6, 720]], 720); shake(); boom(to, .6); }
    },
    async defuse(e) { const p = onMan(e.i); set(e); tokens(); SFX.bless(); toss(sprite('fx-potato'), 80 * Z, [[p, 1], [[p[0] + 200 * Z, p[1] - 480 * Z], .6, 900, 0]], 900, 'ease-out'); await cheer(e.i, idol({ k: 'mazu' }, true), '山芋丟掉了！'); },
    async slow(e) {
      if (e.n > 1) { await gaze(spotOf(e.i)); const p = [onMan(e.i)[0], onMan(e.i)[1] + 32 * Z]; await toss(sprite('fx-turtle'), 144 * Z, [[[front().W + 120, p[1]]], [[p[0] + 80, p[1]], 1, -4], [p, .8]], 1200, 'ease-out'); }
      set(e); tokens(); SFX.bad(); await tell(name(e.i) + (e.n > 1 ? '接下來 ' + e.n + ' 回合' : '下回合') + '只能走 1 步', e.i);
    },
    async seal(e) {
      await gaze(spotOf(e.i)); const p = up(onMan(e.i), 24), { W } = front(); SFX.whoosh();
      if (e.how === 'sleep') await toss(sprite('fx-gas'), 144 * Z, [[[p[0] - 40 * Z, -160], 1, -180], [p, 1.2, 0], [p, 1.4, 8, 0]], 760, 'ease-in');
      else if (e.how === 'spy') await toss(folkArt('spy', true), 128 * Z, [[[W + 120, p[1]]], [[p[0] + 32 * Z, p[1]], 1.1, -12], [[-160, p[1]]]], 1000);
      else await toss(sprite('fx-seal'), 128 * Z, [[[W + 80, p[1] - 200], 1.4, 720], [p, 1, 0], [p, .5, 0]], 640, 'ease-in');
      set(e); tokens(); shake(); SFX.bad(); await tell(name(e.i) + { seal: '被定住', spy: '被間諜銬住', sleep: '睡著了' }[e.how] + '，下回合動不了', e.i);
    },
    async skip(e) {
      SFX.bad(); say(name(e.i) + { seal: '被定住', spy: '還被銬著', sleep: '還在睡' }[e.how] + '，這回合跳過', e.i); await jolt(e.i, [0, -4, 4, -4, 4, 0].map(x => ({ transform: 'translateX(' + x + 'px)' })), 640); await wait(700);
      const p = up(onMan(e.i), 24); set(e); tokens(); if (e.how !== 'sleep') toss(sprite(e.how === 'spy' ? 'fx-cuffs' : 'fx-seal'), 64 * Z, [[p, 1], [[p[0] - 80, p[1] + 80], .8, -180, 0]], 600); await wait(500);
    },
    async bomb(e) {
      const src = e.from ?? e.by, p = view.players[e.i];
      if (src != null) {
        await gaze(p.pos); if (e.from != null) view.players[e.from].bomb = null; tokens(); SFX.whoosh();
        await toss(sprite('fx-potato'), 112 * Z, [[onMan(src), .6], [arc(onMan(src), onMan(e.i), 200), 1.4, 540], [onMan(e.i), .6, 1080]], 800);
      }
      set(e); tokens(); SFX.pop();
      await tell(src != null ? '山芋丟給' + name(e.i) + '！碰到別人才能甩掉' : name(e.i) + '的山芋剩 ' + e.n + ' 回合', e.i);
    },
    async boom(e) { await gaze(spotOf(e.i)); set(e); mood[e.i] = POSE.cry; tokens(); boom(onMan(e.i), 1.6); man(e.i)?.classList.add('burnt'); await tell('燙手山芋爆炸了！', e.i); },
    async lift(e) {
      const card = '<span class="pt-card-face">' + sprite('card-' + e.c) + '</span>', { W } = front(), thief = played === 'thief'; played = null;
      await gaze(spotOf(e.j)); const hand = add(thief ? folkArt('thief', true) : sprite('fx-hand'), 160 * Z), p = onMan(e.j), hold = [p[0] + 56 * Z, p[1]];
      await move(hand, [[[W + 120, p[1]]], [hold], [hold, .9]], 640, 'ease-out'); SFX.pop(); hand.insertAdjacentHTML('beforeend', '<span class="pt-loot">' + card + '</span>');
      await move(hand, [[hold, .9], [[W + 160, p[1] - 80]]], 480, 'ease-in'); hand.remove(); set(e); paint();
      await tell((thief ? '小偷幫' : '') + name(e.i) + '從' + name(e.j) + '身上摸走' + (e.i === ME || e.j === ME ? '「' + X.CARDS[e.c].n + '」' : '一張卡'), e.i);
    },
    async sweep(e) {
      const el = add(sprite('fx-robot'), 104 * Z); say('掃地機器人出動', e.i);
      for (const t of e.ts) { await gaze(t); const p = onTile(t); SFX.whoosh(); await move(el, [[[p[0] - 160 * Z, p[1] - 80 * Z], .9], [p, 1]], 360); puff(p); SFX.pop(); X.replay(view, { ...e, ts: [t] }); board(); tokens(); await wait(120); }
      el.remove(); await tell('路上的東西全部掃光', e.i);
    },
    async bwei(e) {
      const { S, at: c, H } = front(), flat2 = { yes: [1, 0], laugh: [1, 1], no: [0, 0] }[e.r], a = [c[0] - S * .32, c[1]], b = [c[0] + S * .32, c[1] + 16], face = n => sprite(n ? 'fx-bwei1' : 'fx-bwei0');
      const [A, B] = flat2.map((n, k) => add(face(1 - n), S * .56)); $('.pt-fx').classList.add('on'); say(name(e.i) + '擲筊', e.i); SFX.dice();
      const fall = (el, q, dir) => move(el, [[[q[0], H + 80], .6], [[q[0], q[1] - S * .4], 1.2, 540 * dir], [q, 1, 720 * dir]], 900);
      setTimeout(() => { A.innerHTML = face(flat2[0]); B.innerHTML = face(flat2[1]); }, 640);
      await Promise.all([fall(A, a, 1), fall(B, b, -1)]); shake(); (e.r === 'no' ? SFX.bad : SFX.good)();
      const words = document.createElement('div'), box = $('.pt-fx'); box?.style.setProperty('--x', c[0] + 'px'); box?.style.setProperty('--y', c[1] + 'px'); box?.style.setProperty('--s', S + 'px');
      words.className = 'pt-line'; words.innerHTML = caption({ yes: { title: '聖筊！', text: '神明說好，拿 ' + money(X.BWEI) }, laugh: { title: '笑筊', text: '神明在笑，送一張卡' }, no: { title: '陰筊', text: '神明說不要' } }[e.r]); box?.append(words);
      await wait(1900); A.remove(); B.remove(); words.remove(); box?.classList.remove('on');
    },
    async drop(e) {
      const card = e.what !== 'bowl';
      if (card) { await gaze(e.t); const q = onTile(e.t), a = onMan(e.i); SFX.whoosh(); await toss(sprite(e.what === 'cone' ? 'fx-cone' : 'pit'), 88 * Z, [[a, .4], [arc(a, q, 160), 1.6, 360], [up(q, -24), 1, 720]], 700); puff(up(q, -24)); SFX.pop(); }
      set(e); board(); await wait(card ? 500 : 100);
    },
    async trap(e) {
      mood[e.i] = POSE.cry; hud(); SFX.bad(); look(e.t);
      const text = name(e.i) + { pit: '掉進' + name(e.by) + '挖的坑', bowl: '踩到' + name(e.by) + '的豆花滑倒', cone: '撞上' + name(e.by) + '的三角錐，停下來' }[e.what];
      say(text, e.i);
      await jolt(e.i, e.what === 'pit' ? [{}, { transform: 'translateY(-32px)' }, { transform: 'translateY(56px) scale(.6)', opacity: 0 }, { transform: 'translateY(56px) scale(.6)', opacity: 0 }, { transform: 'translateY(-16px)' }, {}]
        : e.what === 'bowl' ? [{}, { transform: 'translateY(-40px) rotate(180deg)' }, { transform: 'translateY(8px) rotate(400deg)' }, { transform: 'rotate(360deg)' }]
        : [{}, { transform: 'translateX(24px) rotate(16deg)' }, { transform: 'translateX(-8px) rotate(-8deg)' }, {}], 900);
      if (e.what === 'cone') { const q = onTile(e.t); toss(sprite('fx-cone'), 72 * Z, [[q, 1], [[q[0] + 200, q[1] - 200], 1.4, 720, 0]], 700); }
      set(e); board(); await wait(read(text) - 500);
    },

    // ----- 地圖、事件、對決 -----
    async open(e) { set(e); paint(); await visit({ a: GIFT, from: onTile(e.t), title: name(e.i) + '搶到大紅包', text: '拿 ' + money(X.GIFT), tone: 'good', sound: SFX.big, hit: p => coins(p, null, 16) }); },
    async gift(e) { set(e); paint(); pop(e.t); await wait(300); },
    async mounts(e) { set(e); paint(); for (const m of e.at) pop(m.t); await wait(300); },
    async spot(e) { SFX.pop(); say(''); await cut({ art: img(art(e.t), 'pt-place') + cool(e.i), title: T[e.t].name, text: X.SPOTS[e.id].d, tone: 'spot' }); },
    async balloon(e) { rolls++; view.dice = [e.n]; SFX.dice(); paint(); say(name(e.i) + '射中 ' + e.n + ' 顆氣球', e.i); await wait(DICE); },
    async event(e) { SFX.pop(); say(name(e.i) + '翻到', e.i); await cut({ look: 'news', head: e.type === 'fate' ? '命運籤' : '彰化快報', art: img('rich/ev-' + e.type + X.EVENTS[e.type].findIndex(x => x[0] === e.n) + '.webp'), title: e.n, text: e.d, tone: e.type }, read(e.n + e.d, 2600)); },
    async swap(e) { set(e); tokens(); look(spotOf(view.turn)); await tell('大家換位置', null); },
    async ult(e) { const c = s.players[e.i].c, k = Q.KPOWERS[c]; played = 'ult'; set(e); hud(); SFX.big(); say(''); await cut({ art: img('kart/powers/' + c + '.webp', 'pt-power') + cool(e.i), title: k.n, text: X.ROLES[c].ult, quote: k.q, tone: 'ult' }, 2800); },
    async duel(e) { SFX.big(); say(''); arena({ a: e.a, b: e.b, title: '猜拳對決！', text: '賭' + T[e.t].name }); await wait(e.a === ME ? 900 : 1800); },
    async bet() { },
    async rps(e) {
      SFX.dice(); say('');
      arena({ a: e.a, b: e.b, x: e.x, y: e.y, win: e.win, title: e.win == null ? '平手，再來' : name(e.win) + '贏了' + (e.charm ? '（琪琪加持）' : '') });
      await wait(2200);
    },
    async more(e) { arena({ ...foe, title: '再賭一把！', text: name(e.i) + '賭整棟房子' }); SFX.big(); await wait(1500); },
    async stop(e) { await tell(name(e.i) + '見好就收', e.i); },
    async over() { },
  };
  // 對決畫面：猜拳從頭到尾都在這一層，選拳的按鈕疊在上面
  let foe = null;   // 這場對決的雙方
  function arena(o) {
    const el = $('.pt-arena'); if (!el) return;
    if (!o) { el.classList.remove('on'); return; }
    foe = { a: o.a, b: o.b };
    const side = (i, h, cls) => { const won = o.win === i, lost = o.win != null && !won;
      return '<div class="pt-side-' + cls + (won ? ' won' : lost ? ' lost' : '') + '" style="--player:' + colors[i % 4] + '">' + chest(i, '', won ? POSE.joy : lost ? POSE.cry : POSE.stand) + '<b class="pt-name">' + name(i) + '</b>' +
        (h != null ? ui(HANDART[h], 'pt-fist') : o.talk?.[i] != null ? '<q>我這把出' + X.HANDS[o.talk[i]] + '，信不信？</q>' : '') + '</div>'; };
    el.innerHTML = side(o.a, o.x, 'a') + side(o.b, o.y, 'b') + ui('vs', 'pt-vs') + '<div class="pt-duel-title"><strong>' + o.title + '</strong>' + (o.text ? '<p>' + o.text + '</p>' : '') + '</div>';
    el.classList.add('on');
  }
  const board4 = () => X.rank({ ...s, players: view.players, lots: view.lots });
  async function newRound(n) {
    if (n === X.ROUNDS / 2 + 1) {
      const top = board4(), max = Math.max(...top.map(r => r.total));
      SFX.big();
      await cut({ look: 'ranks', art: '<div class="pt-ranking"><h2>中場排名</h2><div>' + top.map((r, k) => '<section style="--player:' + colors[r.i % 4] + '"><em>' + (k ? k + 1 : ui('crown')) + '</em>' + chest(r.i, '', k === 0 ? POSE.joy : k === 3 ? POSE.cry : POSE.stand) + '<b>' + name(r.i) + '</b><i style="--h:' + Math.round(r.total / max * 100) + '%"></i><strong>' + money(r.total) + '</strong><small>' + view.lots.filter(l => l.owner === r.i).length + ' 棟房子</small></section>').join('') + '</div></div>' }, 3000);
    } else if (n === X.ROUNDS - 1) { SFX.big(); await cut({ art: ui('cal', 'pt-place'), title: '最後兩輪！', tone: 'ult' }, 1700); }
    view.round = n; board(); await tell('第 ' + n + ' 輪', null);
  }

  // ===== 畫面 =====
  // 一格分兩層：躺在地上的地磚（tile），跟立在路邊的房子、地標、圖示（stand）
  const state = t => {
    const l = view.lots[t], own = l.owner != null, fee = own ? X.rent(view, t) : 0;
    return { l, own, fee, on: !!aim?.tiles.includes(t), hot: own && fee > X.TOLL[T[t].tier][l.lv], foot: own ? money(fee) : T[t].kind === 'lot' ? money(X.cost(t, 0)) : '' };
  };
  const paintOf = (t, l) => (T[t].zone ? '--zone:' + M.ZONES[T[t].zone][1] + ';' : '') + (l.owner != null ? '--player:' + colors[l.owner % 4] + ';' : '') + (l.wrap ? '--film:' + colors[l.wrap.by % 4] + ';' : '');
  const square = (at, size) => 'left:' + (at[0] * 64 - size / 2) + 'px;top:' + (at[1] * 64 - size / 2) + 'px;';
  function tile(t) {
    const x = T[t], { l, own, on, foot } = state(t);
    const cls = ['tile', 'pt-' + x.kind, own ? 'owned' : '', l.wrap ? 'wrapped' : '', on ? 'aim' : '', aim?.at === t ? 'picked' : '', view.players[view.turn].pos === t ? 'here' : ''].filter(Boolean).join(' ');
    return '<button data-key="' + (on ? 'aim:' : 'town:') + t + '" class="' + cls + '" style="' + square(M.at[t], 60) + 'z-index:' + (M.at[t][0] + M.at[t][1]) + ';' + paintOf(t, l) +
      '" aria-label="' + x.name + (own ? '，' + name(l.owner) + '的' + X.HOUSE[l.lv] + '，過路費 ' + foot : foot ? '，空地 ' + foot : '') + '"></button>';
  }
  function stand(t) {
    const x = T[t], { l, own, on, hot, foot } = state(t), d = view.drops[t], built = !!x.art, at = built ? M.plot[t] : M.at[t];
    const cls = ['pt-stand', 'pt-' + x.kind, own ? 'owned lv' + l.lv : '', l.wrap ? 'wrapped' : '', hot ? 'hot2' : '', on ? 'aim' : ''].filter(Boolean).join(' ');
    return '<div aria-hidden="true">' +
      '<span class="' + cls + '" data-key="' + (on ? 'aim:' : 'town:') + t + '" style="' + pin(at, built ? 36 : 12) + depth(at) + paintOf(t, l) + '">' + img(own ? 'rich/home' + l.lv + '.webp' : art(t), 'pt-build b-' + (x.art || x.kind)) + '</span>' +
      (built ? '<span class="pt-chip ' + cls + '" data-key="' + (on ? 'aim:' : 'town:') + t + '" style="' + pin(at, 40) + paintOf(t, l) + '"><b>' + x.name + '</b>' + (foot ? '<i>' + foot + '</i>' : '') + '</span>' : '') +
      (view.gifts.includes(t) ? '<span class="pt-prop" style="' + spot(t) + '">' + GIFT + '</span>' : '') +
      (d ? '<span class="pt-prop" style="' + pin(M.at[t], 16) + depth(M.at[t], 2) + '">' + img('rich/' + (d.k === 'cone' ? 'fx-cone' : d.k) + '.webp', 'pt-drop', { bowl: '豆花', pit: '坑', cone: '三角錐' }[d.k]) + '</span>' : '') + '</div>';
  }
  // 只換有變的格子，圖片不會閃
  let drawn = [[], []], rolls = 0, left = null;
  function board() {
    if (!$('.pt-floor')) return;
    ['.pt-floor', '.pt-stands'].forEach((q, k) => {
      const el = $(q), now = T.map((_, t) => (k ? stand : tile)(t));
      if (el.children.length !== now.length) el.innerHTML = now.join('');
      else now.forEach((h, t) => { if (h !== drawn[k][t]) el.children[t].outerHTML = h; });
      drawn[k] = now;
    });
    // 骰子只在真的擲出時才重畫，動畫才不會一直重播
    const box = $('.pt-dice'), html = rolls ? view.dice.map(cube).join('') : '';
    if (box.dataset.n !== String(rolls)) { box.dataset.n = rolls; box.innerHTML = html; }
    const day = $('.pt-day'), page = ui('cal') + '<b>' + view.round + '<small>/' + X.ROUNDS + '</small></b>';
    if (day.dataset.n !== String(view.round)) { day.dataset.n = view.round; day.innerHTML = page; }
    mini();
  }
  // 角落的小地圖：跟大地圖同一個角度，格子是屋主的顏色，圓點是人，紅點是大紅包
  function mini() {
    const el = $('.pt-mini'); if (!el) return;
    const dot = (t, size, color, line) => { const [x, y] = flat(M.at[t]); return '<circle cx="' + x + '" cy="' + y + '" r="' + size + '" fill="' + color + '" stroke="' + line + '" stroke-width="16"/>'; };
    el.innerHTML = '<svg viewBox="112 208 1536 992" aria-hidden="true"><g transform="matrix(1 .625 -1 .625 ' + ORIGIN + ')">' + T.map((x, t) => {
      const o = view.lots[t].owner;
      return '<rect x="' + (M.at[t][0] * 64 - 28) + '" y="' + (M.at[t][1] * 64 - 28) + '" width="56" height="56" fill="' + (o != null ? colors[o % 4] : x.kind === 'lot' ? '#f7efd2' : x.kind === 'spot' ? '#ffce46' : '#8fb0a4') + '"/>';
    }).join('') + '</g>' + view.gifts.map(t => t == null ? '' : dot(t, 72, '#ff2e3a', '#ffe9a0')).join('') +
      [...view.players].sort((a, b) => (a.i === ME) - (b.i === ME)).map(p => dot(p.pos, p.i === ME ? 104 : 72, colors[p.i % 4], '#fff')).join('') + '</svg>';
  }
  function pop(t) { $('.pt-stands')?.children[t]?.firstElementChild.classList.add('pop'); }
  // 走路：看下一格在哪個方向，決定正面或背面、要不要左右翻
  let gait = null;
  function stride(i, from, to) {
    const dc = M.at[to][0] - M.at[from][0], dr = M.at[to][1] - M.at[from][1];
    gait = { i, cls: dc > 0 || dr > 0 ? 'walk' : 'walk back', flip: dr > 0 || dc < 0 };
  }
  function tokens() {
    const layer = $('.pt-tokens'); if (!layer) return;
    const put = (id, cls, t, html, shift, color) => {
      let el = layer.querySelector('[data-id="' + id + '"]');
      if (!el) { el = document.createElement('span'); el.dataset.id = id; layer.append(el); }
      el.className = cls; el.style.cssText = spot(t) + 'margin-left:' + shift + 'px;margin-top:' + Math.abs(shift) / 4 + 'px;--player:' + color;
      if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
    };
    for (const p of view.players) {
      const same = view.players.filter(q => q.pos === p.pos), k = same.indexOf(p);
      const walk = gait?.i === p.i ? gait : null, up = !!walk?.cls.includes('back'), sits = p.ride && !p.slow && !(p.ride === 'ball' && p.dress);
      const god = p.god && X.god(p.god), gear = [god && idol(p.god), p.slow && sprite('fx-turtle', 'pt-turtle'), p.ride === 'ball' && !p.slow && sprite('fx-ball', 'pt-ride'), p.omen && sprite(X.OMENS[p.omen.k][1] > 0 ? 'fx-sun' : 'fx-storm', 'pt-omen'),
        p.seal === 'sleep' && '<i class="pt-zzz">Zzz</i>', p.seal === 'spy' && sprite('fx-cuffs', 'pt-cuffs'), p.seal === 'seal' && sprite('fx-seal', 'pt-seal'), p.stay && sprite(p.stay.k === 'jail' ? 'fx-cell' : 'fx-bed', 'pt-' + p.stay.k), p.bomb != null && '<span class="pt-bomb">' + sprite('fx-potato') + '<b>' + p.bomb + '</b></span>'];
      put('p' + p.i, 'pt-token' + (p.i === view.turn ? ' on' : '') + (p.slow ? ' ride' : p.ride ? ' drive on-' + p.ride : '') + (p.stay ? ' in-' + p.stay.k : '') + (god ? god.bad ? ' cursed' : ' blessed' : ''), p.pos,
        (sits ? rider(p, up) : body(p.i, 'pt-body', p.stay ? POSE.cry : mood[p.i] || POSE.stand)) + (left?.i === p.i && left.n > 0 ? '<i class="pt-left">' + left.n + '</i>' : '') + '<span class="pt-tail" style="--n:' + p.allies.length + '">' + p.allies.map(c => doll(c)).join('') + '</span>' + gear.filter(Boolean).join(''),
        (k - (same.length - 1) / 2) * 28, colors[p.i % 4]);
      const el = layer.querySelector('[data-id="p' + p.i + '"]'), man = el.querySelector('.pt-body');
      if (walk) { if (!p.ride || p.slow) man.classList.add(...walk.cls.split(' ')); man.classList.toggle('flip', walk.flip); el.classList.add('go'); }   // 騎著就不踏步
    }
    mini();
    // 走動中的同事、神明、路人：站在格子上，下面寫名字和碰到會怎樣
    const tag = (n, d) => '<b>' + n + '<small>' + d + '</small></b>';
    const walkers = [...view.roam.map(r => ['r' + r.c, r.t, doll(r.c) + tag(who(r.c), X.ROLES[r.c].tag), '']), ...view.gods.map(g => { const x = X.god(g); return ['g' + g.k, g.t, idol(g) + tag(x.n, x.tag), x.bad ? ' bad' : ' good']; }),
      ...view.mounts.map(m => ['m' + m.k, m.t, sprite('fx-' + m.k) + tag(X.RIDES[m.k].n, '擲 ' + X.RIDES[m.k].dice + ' 顆骰子'), '']),
      ...view.folk.map(f => ['f' + f.k, f.t, folkArt(f.k) + tag(X.FOLKS[f.k].n, X.FOLKS[f.k].tag), f.k === 'stylist' || f.k === 'seer' ? ' fun' : ' foe'])];
    layer.querySelectorAll('.pt-roam').forEach(el => { if (!walkers.some(x => x[0] === el.dataset.id)) el.remove(); });
    for (const [id, t, html, cls] of walkers) put(id, 'pt-roam' + cls, t, html, walkers.filter(x => x[1] === t).findIndex(x => x[0] === id) * 48, '#fff');
  }
  let shown = [];   // 上一次的總資產，變多變少名牌會閃一下
  function hud() {
    const el = $('.pt-hud'); if (!el) return;
    const sum = view.players.map(p => X.total(view, p.i)), max = Math.max(...sum), alone = sum.filter(n => n === max).length === 1;
    el.innerHTML = view.players.map(p => '<div data-key="folk:' + p.i + '" class="pt-plate' + (p.i === view.turn ? ' on' : '') + (shown[p.i] != null && shown[p.i] !== sum[p.i] ? sum[p.i] > shown[p.i] ? ' up' : ' down' : '') + '" style="--player:' + colors[p.i % 4] + ';--h:' + Math.round(sum[p.i] / Math.max(1, max) * 100) + '%">' +
      chest(p.i, '', mood[p.i] || POSE.stand) + (alone && sum[p.i] === max ? '<em aria-label="目前第一">' + ui('crown') + '</em>' : '') + '<b>' + name(p.i) + (p.i !== ME && H.seats[p.i].n ? '<i>' + safe(H.seats[p.i].n) + '</i>' : '') + '</b>' +
      '<span class="pt-rage" role="img" aria-label="怒氣 ' + p.rage + '">' + Array.from({ length: X.RAGE }, (_, k) => '<i class="' + (k < p.rage ? 'on' : '') + '"></i>').join('') + '</span>' +
      '<strong>' + money(sum[p.i]) + '</strong><small>' + ui('coin1') + '<span class="pt-sr">現金</span>' + money(p.cash) + '</small>' +
      (p.god ? idol(p.god) : p.stay ? sprite(p.stay.k === 'jail' ? 'fx-cell' : 'fx-bed', 'pt-idol') : '') + (p.bloom ? '<i class="pt-bloom">雙倍</i>' : '') + '</div>').join('');
    shown = sum;
  }
  function paint() { hud(); board(); tokens(); }

  // 先抓好等一下會用到的圖，一次四張；抓過的不重抓
  const fetched = {};
  const grab = n => fetched[n] ||= new Promise(done => { const i = new Image(); i.onload = () => i.decode().then(done, done); i.onerror = done; i.src = 'art/rich/' + n + '.webp'; });
  const preload = names => { const list = names.values(), lane = async () => { for (const n of list) await grab(n); }; return Promise.all([lane(), lane(), lane(), lane()]); };
  function game() {
    shown = [];
    root.innerHTML = '<section class="pt pt-game"><div class="pt-view" tabindex="0" aria-label="彰化地圖，可以拖曳"><div class="pt-world"><div class="pt-floor"></div><div class="pt-stands"></div><div class="pt-tokens"></div></div></div>' +
      '<div class="pt-bar"><div class="pt-day"></div><div class="pt-hud"></div><div class="pt-keys"><button class="pt-mini" data-key="zoom" aria-label="看全圖"></button>' + button('help', ui('book')).replace('<button', '<button aria-label="玩法與設定"') + '</div></div>' +
      '<div class="pt-dice" aria-hidden="true"></div><div class="pt-arena"></div><div class="pt-fx"></div>' +
      '<div class="pt-deck"><p class="pt-say" aria-live="polite"></p><i class="pt-clock"></i><div class="pt-ask"></div></div><div class="pt-cut" aria-live="polite"></div></section>';
    paint(); lens(); panel();
    $('.pt-view').addEventListener('pointerdown', () => { cam.on = false; });
  }
  // 停在這格會怎樣：選路、選格子之前先講清楚
  function brief(t, i = ME) {
    const k = T[t].kind, l = view.lots[t], due = X.toll(view, view.players[i], t);
    if (k === 'spot') return X.SPOTS[T[t].id].d;
    if (k !== 'lot') return { start: '回公司', chance: '翻機會', fate: '翻命運', card: '抽一張卡' }[k];
    if (l.owner == null) return '空地，' + money(X.cost(t, 0)) + ' 買下';
    if (due) return name(due.to) + '的' + X.HOUSE[l.lv] + '，付 ' + money(due.fee);
    return l.owner === i ? '自己的' + X.HOUSE[l.lv] + (l.lv < 3 ? '，可以加蓋' : '') : name(l.owner) + '的' + X.HOUSE[l.lv] + '，這次不用付';
  }
  // 地標選人時，每位對手旁邊的提示
  const NOTE = {
    depot: p => { const t = M.twin(p.pos), due = X.toll(view, p, t); return '送去' + T[t].name + (due ? '，付 ' + money(due.fee) + (due.to === ME ? ' 給你' : '') : ''); },
    glass: p => '人在' + T[p.pos].name,
  };
  const face = (i, key, note = '') => button(key, chest(i) + '<span>' + name(i) + (note ? '<small>' + note + '</small>' : '') + '</span>', 'pt-who').replace('<button', '<button style="--player:' + colors[i % 4] + '"');
  const thumb = t => img(view.lots[t].owner != null ? 'rich/home' + view.lots[t].lv + '.webp' : art(t), 'pt-thumb');
  // 決定框：左上角可以探出一個人或一張卡，下面是按鈕
  const ask = (o, buttons, cls = '') => '<div class="pt-panel ' + cls + '">' + (o.art || '') + '<div class="pt-info">' + (o.title ? '<h2>' + o.title + '</h2>' : '') + (o.quote ? '<q>' + o.quote + '</q>' : '') + (o.text ? '<p>' + o.text + '</p>' : '') + '</div>' + buttons + '</div>';
  const row = (list, cls = '') => '<div class="pt-row ' + cls + '">' + list.join('') + '</div>';
  const npc = (i, pose) => chest(i, 'pt-npc', pose);
  const extra = (k, act) => folkArt(k, act).replace('class="', 'class="pt-npc ');
  // 挑造型：三套並排，直接看到穿起來的樣子
  const looks = (i, key) => row(X.LOOKS[s.players[i].c].map(([n], k) => button('do:' + key + ':' + k, outfit(s.players[i].c, k) + '<span>' + n + '</span>')), 'pt-looks');
  const target = (i, note) => face(i, 'to:' + i, note);
  const worn = i => { const d = view.players[i].dress; return d ? '現在是' + X.LOOKS[s.players[i].c][d.k][0] : ''; };
  const RULE = '穿 ' + X.STAY + ' 回合，碰到誰都要付 ' + money(X.PHOTO) + ' 封口費';
  function panel() {
    const el = $('.pt-ask'); if (!el) return;
    shownAt = Date.now();
    const a = s.ask, p = view.players[ME], list = a.i === ME ? X.options(s) : [], d = s.duel, mine = a.i === ME && !busy && !sent;
    if (!mine) { el.innerHTML = busy ? button('fast', '跳過', 'pt-skip') : ''; return; }
    if (a.k !== 'rps' && a.k !== 'bet') arena(null);
    const stake = () => d.a === ME
      ? (d.stage === 1 ? '贏了免付' : '贏了' + lot(d.t) + '變你的') + '，輸了付 ' + money(d.fee * 2)
      : '贏了收 ' + money(d.fee * 2) + (d.stage === 1 ? '，輸了收不到錢' : '，輸了' + lot(d.t) + '被搶走');
    const show = (o, buttons, cls) => { el.innerHTML = ask(o, buttons, cls); };
    switch (a.k) {
      case 'dice': return show({ art: bust('ami', 'pt-npc'), title: '會停在' + a.to.map((t, k) => T[t].name + (a.to.length > 1 ? '（' + M.WAYS[k] + '）' : '')).join('或'), text: '阿米幫你看過了，要重擲嗎？' }, row([button('do:again', '重擲'), button('do:keep', '就走這個', 'gold')]));
      case 'way': return show({ title: '往哪邊走？', text: '還有 ' + a.left + ' 步' }, row(a.to.map((t, w) => {
        const far = M.ahead(M.FORK, view.gifts[w]);
        return button('do:way:' + w, '<b>' + '↗↙'[w] + ' ' + M.WAYS[w] + '</b>' + thumb(t) + '<span>停在' + T[t].name + '</span><small>' + brief(t) + '</small><small class="pt-far">' + img('rich/gift.webp') + (far <= a.left ? '拿得到！' : far + ' 格外') + '</small>');
      }).reverse(), 'pt-ways'));   // 斜角地圖上南圈在左、北圈在右
      case 'who': return show({ title: '選誰？', text: X.SPOTS[a.id].d }, row(X.options(s).map(id => +id.slice(4)).map(i => face(i, 'do:who:' + i, NOTE[a.id]?.(view.players[i])))));
      case 'ride': if (!aim) { aim = { id: 'ride', title: '高鐵車票 ' + money(X.FARE), text: '搭到任何一格', tiles: list.slice(1).map(id => +id.slice(5)), who: [], exit: button('do:stay', '不搭了') }; board(); } break;
      case 'crown': return show({ art: npc(ME, POSE.joy), title: '冠軍特權', text: '幫最後一名的' + name(a.to) + '挑一套造型上台' }, looks(a.to, 'crown'), 'has-npc');
      case 'jail': return show({ art: sprite('jail', 'pt-thumb'), title: '你在看守所', text: '還要蹲 ' + a.left + ' 回合，關著的時候收不到過路費' }, row([button('do:sit', '繼續蹲'), ...(list.includes('bail') ? [button('do:bail', '繳保釋金<small>' + money(a.fee) + '，馬上出來</small>', 'gold')] : [])]));
      case 'stylist': return aim?.to != null
        ? show({ title: '幫' + name(aim.to) + '挑一套', text: RULE }, looks(aim.to, 'look:' + aim.to) + row([button('back', '換一個人')]))
        : show({ art: extra('stylist', true), title: '今天要改造誰？', quote: X.FOLKS.stylist.q }, row(s.players.map(p => target(p.i, worn(p.i)))), 'has-npc');
      case 'seer': {
        const i = aim?.to, fee = money(X.SEER), sign = k => { const [n, amt] = X.OMENS[k]; return '<span class="pt-slip ' + (amt > 0 ? 'good' : 'bad') + '"><b>' + n + '</b></span><span>塞紅包 ' + fee + '</span><small>每回合' + (amt > 0 ? '撿到 ' : '掉 ') + money(amt) + '</small>'; };
        if (i == null) return show({ art: extra('seer'), title: '要算誰的命？', quote: X.FOLKS.seer.q, text: '吉凶跟著他 ' + X.STAY + ' 回合' }, row(s.players.map(p => target(p.i, p.omen ? '現在是' + X.OMENS[p.omen.k][0] : ''))), 'has-npc');
        const paid = k => list.includes('bribe:' + i + ':' + k) ? [button('do:bribe:' + i + ':' + k, sign(k), 'gold')] : [];
        return show({ title: '算' + name(i) + '的命' }, row([...paid(4), button('do:cast:' + i, sprite('fx-sticks', 'pt-thumb') + '<span>擲骰子</span><small>免費，凶多吉少</small>'), ...paid(0)], 'pt-ways') + row([button('back', '換一個人')]));
      }
      case 'hire': {
        const who = k => list.filter(x => x.startsWith('hire:' + k + ':')).map(x => +x.split(':')[2]), h = aim?.hire;
        if (h) return show({ art: extra(h, true), title: X.HIRES[h].n + '要去找誰？', quote: X.HIRES[h].q, text: X.HIRES[h].d }, row(who(h).map(i => face(i, 'do:hire:' + h + ':' + i, '現金 ' + money(view.players[i].cash)))) + row([button('back', '返回')]), 'has-npc');
        return show({ title: '請一位惡人幫你辦事' }, '<div class="pt-hires">' + Object.entries(X.HIRES).map(([k, x]) => button('hire:' + k, folkArt(k) + '<span><b>' + x.n + '　' + money(x.fee) + '</b><small>' + x.d + '</small></span>', '', !who(k).length)).join('') + '</div>' + row([button('do:leave', '不請了')]));
      }
      case 'toll': return show({ art: npc(a.to, POSE.joy) + thumb(a.t), title: '過路費 <em>' + money(a.fee) + '</em>', text: '踩到' + name(a.to) + '的' + lot(a.t) }, row([button('do:pay', '乖乖付<small>' + money(a.fee) + '</small>'), button('do:duel', '猜拳！<small>贏了免付，輸了付 ' + money(a.fee * 2) + '</small>', 'gold')]) + (list.some(x => x.startsWith('treat:')) ? '<p class="pt-treat">出「他請客」，叫誰付？</p>' + row(list.filter(x => x.startsWith('treat:')).map(x => face(+x.slice(6), 'do:' + x))) : ''), 'has-npc');
      case 'bet': arena({ a: d.a, b: d.b, talk: d.talk, title: '押誰會贏？' }); return show({ title: '押誰會贏？', text: '押中拿 ' + money(X.BET) }, row([d.a, d.b].map(i => face(i, 'do:bet:' + i))));
      case 'rps': arena({ a: d.a, b: d.b, talk: { [d.a === ME ? d.b : d.a]: d.talk[d.a === ME ? d.b : d.a] }, title: '你要出什麼？' }); return show({ text: stake() }, row([0, 2, 1].map(k => button('do:rps:' + k, ui(HANDART[k]) + '<span>' + X.HANDS[k] + '</span>')), 'pt-fists'));
      case 'greed': return show({ art: npc(ME, POSE.joy) + thumb(a.t), title: '贏了，免付！', text: '再賭一把，把' + lot(a.t) + '整棟搶走？' }, row([button('do:stop', '見好就收'), button('do:more', '搶！<small>輸了付 ' + money(a.fee * 2) + '</small>', 'gold')]), 'has-npc');
      case 'nope': return show({ art: npc(a.by, POSE.joy) + plot(a.c).art, title: name(a.by) + (a.c.startsWith('hire') ? '請了' + plot(a.c).n + '來找你！' : '要整你！'), text: plot(a.c).d }, row([button('do:take', '算了，讓他整'), button('do:nope', '想得美！', 'gold')]), 'has-npc');
      case 'pick': return show({ art: bust('geng', 'pt-npc'), title: '沛董幫你偷看', text: '選一張' }, row(a.two.map((k, n) => button('do:pick:' + n, img('rich/ev-' + a.type + k + '.webp', 'pt-thumb') + '<span>' + X.EVENTS[a.type][k][0] + '</span><small>' + X.EVENTS[a.type][k][1] + '</small>')), 'pt-ways'), 'has-npc');
    }
    if (aim) {
      const exit = aim.exit || button('back', '返回'), info = { art: aim.card ? cardArt(aim.card, 'mid') : aim.ult ? img('kart/powers/' + p.c + '.webp', 'pt-power') : '', title: aim.title, quote: aim.quote, text: aim.text };
      if (aim.card === 'dress' && aim.to != null) return show({ title: '幫' + name(aim.to) + '挑一套', text: RULE }, looks(aim.to, 'card:dress:' + aim.to) + row([button('back', '返回')]));
      if (aim.who.length) return show({ ...info, text: aim.text + '。要整誰？' }, row(aim.who.map(i => aim.card === 'dress' ? target(i) : face(i, 'do:' + aim.id + ':' + i))) + row([exit]));
      if (aim.at != null) return show({ art: thumb(aim.at), title: T[aim.at].name, text: brief(aim.at) }, row([exit, button('go', aim.card === 'cone' ? '放在這裡' : '就去這裡', 'gold')]));
      if (aim.tiles.length) return show({ ...info, text: aim.text }, row([exit, button('zoom', full ? '近看' : '看全圖', 'gold')]));
      return show({ ...info, text: aim.text + (aim.why ? '<small>' + aim.why + '</small>' : '') }, row(!aim.go ? [exit] : [exit, button('go', aim.ult ? '放大招！' : '出牌', 'gold')]));
    }
    hand(el, p, list);
  }
  // 跟在你身上的人和神明，一個一顆小牌子，寫現在的好處或壞處
  const buffs = p => {
    const g = p.god && X.god(p.god), chip = (cls, art, text, small) => '<button data-key="folk:' + p.i + '" class="' + cls + '">' + art + '<span>' + text + (small ? '<small>' + small + '</small>' : '') + '</span></button>', o = p.omen && X.OMENS[p.omen.k];
    return [g && chip(g.bad ? 'bad' : 'good', idol(p.god), g.n + '：' + g.tag, '剩 ' + (p.god.left + 1) + ' 回合'),
      o && chip(o[1] > 0 ? 'good' : 'bad', sprite(o[1] > 0 ? 'fx-sun' : 'fx-storm'), o[0] + '：每回合' + (o[1] > 0 ? '+' : '−') + money(o[1]), '剩 ' + p.omen.left + ' 回合'),
      p.dress && chip('bad', chest(p.i), '碰到人付 ' + money(X.PHOTO), '剩 ' + (p.dress.left + 1) + ' 回合'),
      p.ride && chip('good', sprite('fx-' + p.ride), X.RIDES[p.ride].n + '：擲 ' + X.RIDES[p.ride].dice + ' 顆'),
      ...p.allies.map(c => chip('ally', head(c, ''), X.ROLES[c].tag)),
      p.slow && chip('bad', sprite('fx-turtle'), '只能走 1 步'), p.bomb != null && chip('bad', sprite('fx-potato'), '碰到人就甩掉', '剩 ' + p.bomb + ' 回合')].filter(Boolean).join('');
  };
  // 平常的操作列：左邊大招（火圈燒滿才能放）、手牌，右邊擲骰子
  function hand(el, p, list) {
    const can = id => list.some(x => x === id || x.startsWith(id + ':')), ready = p.rage >= X.RAGE, n = p.cards.length;
    el.innerHTML = '<div class="pt-buffs">' + buffs(p) + '</div><div class="pt-main">' +
      button('use:ult', (ready ? ui('flame', 'pt-flame') : '') + img('kart/powers/' + p.c + '.webp') + (ready ? '<span>大招！</span>' : ''), 'pt-ult' + (ready ? ' ready' : '')).replace('<button', '<button aria-label="大招 ' + Q.KPOWERS[p.c].n + '" style="--rage:' + p.rage / X.RAGE + '"') +
      '<div class="pt-hand">' + p.cards.map((c, k) => button('use:card:' + c, cardArt(c), can('card:' + c) ? 'can' : '').replace('<button', '<button style="--k:' + (k - (n - 1) / 2) + '" aria-label="' + X.CARDS[c].n + '，' + X.CARDS[c].d + '"')).join('') + '</div>' +
      button('do:roll', ui('go') + '<span>擲 ' + X.throws(s, p) + ' 顆骰子</span>', 'pt-gobtn') + '</div>';
  }

  function over() {
    H.over = true;
    const order = X.rank(s), champ = order[0], badge = (k, title) => {
      const top = Math.max(...stats[k]), i = stats[k].indexOf(top);
      return top ? '<div>' + chest(i) + '<span><b>' + title[0] + '</b><small>' + name(i) + '　' + title[1](top) + '</small></span></div>' : '';
    };
    root.innerHTML = '<section class="pt-over">' + ui('confetti', 'pt-confetti') + '<div class="pt-final"><h1>' + (champ.i === ME ? '你贏了！' : who(champ.c) + '奪冠') + '</h1><q>' + line(champ.c, true) + '</q>' +
      '<div class="pt-podium">' + order.map((r, k) => '<div class="' + (r.i === ME ? 'me' : '') + '" style="--player:' + colors[r.i % 4] + '">' + (k ? '' : ui('crown', 'pt-crown')) + body(r.i, '', k === 0 ? POSE.joy : k === 3 ? POSE.cry : POSE.stand) + '<em>' + ['冠軍', '第二名', '第三名', '悲情人物'][k] + '</em><b>' + name(r.i) + '</b><strong>' + money(r.total) + '</strong><small>' + X.mine(s, r.i).length + ' 棟房子</small></div>').join('') + '</div></div><div class="pt-extra">' +
      (stats.album.length ? '<h2>本局黑歷史</h2><div class="pt-album">' + stats.album.slice(-6).reverse().map((x, k) => '<figure style="--k:' + (k % 3 - 1) + '">' + outfit(x.c, x.k, '', POSE.cry) + '<figcaption>' + name(x.i) + '<small>' + X.LOOKS[x.c][x.k][0] + (x.by == null ? '' : '<br>' + (x.by === x.i ? '自己' : name(x.by)) + '挑的') + '</small></figcaption></figure>').join('') + '</div>' : '') +
      '<div class="pt-panel"><div class="pt-awards">' + badge('grabs', ['搶屋大盜', n => '搶走 ' + n + ' 棟']) + badge('stole', ['挖角王', n => '帶走 ' + n + ' 位夥伴']) + badge('unlucky', ['衰神代言人', n => '倒楣 ' + n + ' 次']) + badge('paid', ['冤大頭', n => '付了 ' + money(n)]) + badge('gifts', ['紅包獵人', n => '搶到 ' + n + ' 包']) + '</div></div></div><div class="pt-end">' +
      (H.host ? button('again', '再來一局', 'pt-big gold') + '<div class="pt-row">' + button('seat', H.online ? '回房間' : '換角色') + button('home', '回首頁') + '</div>'
        : '<p class="pt-wait">等房主決定下一局…</p><div class="pt-row">' + button('home', '離開房間') + '</div>') + '</div></section>';   // 按鈕固定在看得到的地方，不用捲到最底
    beep([523, 659, 784, 1046, 784, 1046], 'square', .18); sing();
  }
  // ===== 流程 =====
  async function play(events) {
    for (const [k, e] of events.entries()) {
      if (e.k !== 'step' || events[k - 1]?.k !== 'step') { hurry = log.length - at > 1; beat = Date.now(); }   // 走路算同一件事，跳過就直接走到；落後別人兩個動作以上就快轉追上
      if (gait && e.k !== 'step') { gait = null; tokens(); }
      if (!['duel', 'bet', 'rps', 'more', 'luck'].includes(e.k)) arena(null);
      // 頭上的剩餘步數：這一段還會走幾步，加上路口停下來後剩的
      const more = e.k === 'step' ? events.slice(k + 1).filter(x => x.k === 'step' && x.i === e.i).length + (s.ask.left && s.ask.i === e.i && s.ask.k !== 'jail' ? s.ask.left : 0) : 0;
      if (e.k === 'turn' || e.k === 'dice') left = null;
      try { await SHOW[e.k](e, more); } catch (err) { console.error('大富翁演出 ' + e.k, err); set(e); arena(null); }   // 一段演出壞掉就跳過那一段，不能讓整局卡住
    }
  }
  const step = () => { s = X.act(s, log[at++]); s.events.forEach(tally); };
  // 照清單一個一個演。清單演完了，輪到電腦或斷線的人就由我代打；輪到真人就停下來等
  async function pump() {
    if (!view || busy || H.over) return;   // 圖還在載（載好會把清單補完再開演），或正在演（演完自己會接著看清單）
    if (at === log.length && !H.drives(s.ask.i)) return rest();
    busy = true; sent = false; aim = null; clearTimeout(clock); $('.pt-clock')?.classList.remove('on');
    while (s.ask.k !== 'over') {
      if (at === log.length) { if (!H.drives(s.ask.i)) break; H.put(X.cpu(s)); }
      step(); panel(); await play(s.events);
      view = fresh(s); paint(); hurry = false;
      if (s.ask.i !== ME && at === log.length) await wait(400);
    }
    busy = false;
    if (s.ask.k === 'over') { await wait(600); over(); return scrollTo(0, 0); }
    rest();
  }
  // 等人決定。連線時限 40 秒，沒按就幫他選；放著不玩的人之後只等 8 秒，免得大家乾等
  const TIME = 40000, SLOW = 8000, lazy = {};
  let clock = 0;
  function rest() {
    clearTimeout(clock); panel();
    const i = s.ask.i, mine = i === ME, bar = $('.pt-clock');
    if (mine) look(spotOf(ME));
    say(mine ? '' : '等' + name(i) + '決定…', i);
    if (!H.online || (!mine && !H.host)) return;
    const ms = (lazy[i] ? SLOW : TIME) + (mine ? 0 : 15000), no = at;   // 房主多等 15 秒：對方的手機可能還在演
    if (mine) { bar.style.animationDuration = ms + 'ms'; bar.classList.remove('on'); void bar.offsetWidth; bar.classList.add('on'); }
    clock = setTimeout(() => { if (busy || at !== no || at !== log.length) return; lazy[i] = true; if (mine) run(X.cpu(s)); else { H.put(X.cpu(s)); pump(); } }, ms);
  }
  addEventListener('pointerdown', () => { lazy[ME] = false; H.tap?.(); }, true);
  function run(id) {   // 我決定了：我是房主（或單人）就直接寫進清單，不是就請房主寫，等清單回來才演
    if (busy || sent) return;
    aim = null; clearTimeout(clock); $('.pt-clock')?.classList.remove('on');
    if (H.host) { H.put(id); return pump(); }
    sent = true; panel(); H.send(id);
    const no = at; setTimeout(() => { if (sent && at === no && !busy) { sent = false; panel(); } }, 5000);   // 沒收到回音就讓他再按一次
  }
  H.poke = pump;
  H.ask = (i, m) => {   // 房主：別人要做的動作，用最新的局面核對過才寫進清單
    let now = s; for (let k = at; k < log.length; k++) now = X.act(now, log[k]);
    if (m.n !== log.length || now.ask.i !== i || typeof m.id !== 'string' || !X.options(now).includes(m.id)) return;
    lazy[i] = false; H.put(m.id); pump();
  };
  function popup(title, body) {
    modal.innerHTML = '<header><h2>' + title + '</h2>' + button('close', '關閉') + '</header>' + body;
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0; shownAt = Date.now();
  }
  function help() {
    const tile = (cls, art, n, d) => '<div class="' + cls + '">' + art + '<b>' + n + '</b><small>' + d + '</small></div>';
    popup('怎麼玩', '<ul class="pt-help">' +
      '<li><b>擲骰子就好</b>空地自動買，踩回自己的房子或回到公司會加蓋。走到路口選北圈或南圈。</li>' +
      '<li><b>同顏色連線</b>同一條線有兩棟，過路費就雙倍。</li>' +
      '<li><b>夥伴</b>地圖上走動的同事，走過去或停下來碰到，就跟你走，好處馬上生效。別人碰到你，會把你的夥伴全部帶走。</li>' +
      '<li><b>大紅包</b>兩圈各有一個，先到先拿。</li>' +
      '<li><b>猜拳</b>踩到別人的房子可以不付錢改猜拳，連贏兩次整棟搶走。被人送過去的只能付錢。</li>' +
      '<li><b>大招</b>被整、付過路費、猜拳輸，火圈就多一格，三格燒滿就能放。</li>' +
      '<li><b>輸贏</b>' + X.ROUNDS + ' 輪後，現金加房子最值錢的人贏。冠軍可以幫最後一名挑造型上台。</li></ul>' +
      '<h3>神明</h3><p>碰到就跟著你 ' + X.STAY + ' 回合，一次一位。財神、福神、窮神、衰神有大有小，大的厲害很多。歪神碰到別人就換他被纏上。</p><div class="pt-gods">' + Object.entries(X.GODS).flatMap(([k, x]) => x.one ? [{ k }] : [{ k }, { k, big: true }]).map(g => { const x = X.god(g); return tile(x.bad ? 'bad' : 'good', idol(g), x.n, x.d); }).join('') + '</div>' +
      '<h3>坐騎</h3><p>走路只擲 1 顆骰子，騎得越快擲越多。開局每人送一隻，路上走到、出牌也拿得到。住院坐牢就沒了，走路經過公司再補一隻。</p><div class="pt-gods">' + Object.entries(X.RIDES).map(([k, r]) => tile('good', sprite('fx-' + k), r.n, r.d)).join('') + '</div>' +
      '<h3>路人</h3><p>路上隨時有三個，走到就碰上。</p><div class="pt-gods">' + Object.entries(X.FOLKS).map(([k, f]) => tile(k === 'stylist' || k === 'seer' ? 'good' : 'bad', folkArt(k), f.n, f.d)).join('') + '</div>' +
      '<h3>醫院和看守所</h3><p>住院停 ' + X.SICK + ' 回合，坐牢停 ' + X.JAIL + ' 回合，可以花 ' + money(X.BAIL) + ' 保釋。自己走進去的人可以請惡人：</p><div class="pt-gods">' + Object.entries(X.HIRES).map(([k, h]) => tile('bad', folkArt(k), h.n + '　' + money(h.fee), h.d)).join('') + '</div>' +
      (H.vol ? '<h3>聲音</h3>' + [['music', '音樂'], ['sfx', '音效']].map(([k, n]) => '<label class="pt-vol">' + n + '<input type="range" min="0" max="100" step="5" data-vol="' + k + '" value="' + H.vol(k) + '"></label>').join('') : '') + '<div class="pt-row">' + button('leave', '離開這一局') + '</div>');
  }
  const leave = () => popup('要離開嗎？', '<p>' + (!H.online ? '這一局不會保留。' : H.host ? '你是房主，離開後這一局就結束了。' : '離開後由電腦接手你的角色。') + '</p><div class="pt-row">' + button('close', '繼續玩', 'gold') + button('home', '離開') + '</div>');
  H.back = () => modal.open ? modal.close() : s.ask.k === 'over' ? H.done('home') : leave();
  // 點名牌或小牌子：這個人身上跟著誰、各有什麼用
  function folk(i) {
    const p = view.players[i], g = p.god && X.god(p.god), o = p.omen && X.OMENS[p.omen.k], item = (art, n, d) => '<div class="pt-folk">' + art + '<p><b>' + n + '</b>' + d + '</p></div>';
    const list = [g && item(idol(p.god), g.n, g.d + '。剩 ' + (p.god.left + 1) + ' 回合' + (g.bad ? '，碰到別人就換他被纏上' : '')),
      p.stay && item(sprite(p.stay.k === 'jail' ? 'fx-cell' : 'fx-bed'), p.stay.k === 'jail' ? '坐牢中' : '住院中', '還要停 ' + p.stay.left + ' 回合' + (p.stay.k === 'jail' ? '，這段時間收不到過路費' : '')),
      p.dress && item(chest(i), X.LOOKS[p.c][p.dress.k][0] + '造型', '碰到誰都要付 ' + money(X.PHOTO) + ' 封口費'), o && item(sprite(o[1] > 0 ? 'fx-sun' : 'fx-storm'), o[0], '每回合' + (o[1] > 0 ? '撿到 ' : '掉 ') + money(o[1]) + '，剩 ' + p.omen.left + ' 回合'),
      p.ride && item(sprite('fx-' + p.ride), X.RIDES[p.ride].n, X.RIDES[p.ride].d), ...p.allies.map(c => item(bust(c), who(c), X.ROLES[c].ally)),
      p.bomb != null && item(sprite('fx-potato'), '燙手山芋', '剩 ' + p.bomb + ' 回合爆炸，碰到別人就甩給他'), p.slow && item(sprite('fx-turtle'), '烏龜', '還有 ' + p.slow + ' 回合只能走 1 步'), p.seal && item(sprite(p.seal === 'seal' ? 'fx-seal' : p.seal === 'spy' ? 'fx-cuffs' : 'fx-gas'), '動不了', '下回合跳過')].filter(Boolean);
    popup(name(i), item(chest(i), '現金 ' + money(p.cash), '總資產 ' + money(X.total(view, i)) + '，' + X.mine(view, i).length + ' 棟房子') + (list.join('') || '<p>身邊沒有夥伴，也沒有神明。</p>'));
  }
  function town(t) {
    const l = view.lots[t], d = view.drops[t], x = T[t], k = x.kind, own = l.owner != null;
    const rows = k === 'start' ? ['經過公司領 ' + money(X.SALARY) + '、抽一張卡，最好的房子免費加蓋。'] : k === 'card' ? ['停下來抽一張整人卡。'] : k === 'chance' ? ['停下來翻一張機會，好事壞事都只算自己的。'] : k === 'fate' ? ['停下來抽一支命運籤，全場一起中。']
      : k === 'spot' ? [X.SPOTS[x.id].d + '。'] : [own ? name(l.owner) + '的' + X.HOUSE[l.lv] + '，過路費 ' + money(X.rent(view, t)) + '。' : '空地，停下來花 ' + money(X.cost(t, 0)) + ' 買。',
        lineName(t) + '：' + T.filter(y => y.zone === x.zone).map(y => y.name).join('、') + '。同一條線有兩棟，過路費雙倍。',
        '過路費　' + [1, 2, 3].map(n => X.HOUSE[n] + ' ' + money(X.TOLL[x.tier][n])).join('　')];
    if (l.wrap) rows.push('被' + name(l.wrap.by) + '包膜，租金歸' + name(l.wrap.by) + '。');
    if (view.gifts.includes(t)) rows.push('大紅包在這裡，先到先拿 ' + money(X.GIFT) + '。');
    if (d) rows.push(name(d.by) + '在這裡' + { pit: '挖了坑。', bowl: '放了豆花。', cone: '放了三角錐，經過就要停下來。' }[d.k]);
    view.players.filter(p => p.pos === t).forEach(p => rows.push(name(p.i) + '在這裡' + (p.allies.length ? '，帶著' + p.allies.map(who).join('、') : '') + '。'));
    view.roam.filter(r => r.t === t).forEach(r => rows.push(who(r.c) + '在這裡走動，碰到就跟你走：' + X.ROLES[r.c].ally + '。'));
    view.gods.filter(g => g.t === t).forEach(g => rows.push(X.god(g).n + '在這裡，碰到就跟著你 ' + X.STAY + ' 回合：' + X.god(g).d + '。'));
    view.folk.filter(f => f.t === t).forEach(f => rows.push(X.FOLKS[f.k].n + '在這裡：' + X.FOLKS[f.k].d + '。'));
    popup(x.name, (x.art ? '<div class="pt-photo">' + thumb(t) + '</div>' : '') + rows.map(x => '<p>' + x + '</p>').join(''));
  }

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-key]'), key = el?.dataset.key;
    if (key === 'help') return help();
    if (key === 'leave') return leave();
    if (['again', 'seat', 'home'].includes(key)) return H.done(key);
    if (key === 'zoom') { full = !full; lens(); return s.ask.i === ME && !busy ? panel() : undefined; }
    // 演出中只有「跳過」和大圖卡可以點掉，點地圖不會有反應
    if (busy && !modal.open) { if ((key === 'fast' || e.target.closest('.pt-cut, .pt-arena')) && Date.now() - beat > 300) { hurry = true; wake(); } return; }
    if (!key || Date.now() - shownAt < 300) return;
    const [verb, ...rest] = key.split(':'), arg = rest.join(':');
    switch (verb) {
      case 'close': return modal.close();
      case 'town': return town(+arg);
      case 'folk': return folk(+arg);
      case 'to': aim = { tiles: [], who: [], ...aim, to: +arg }; return panel();
      case 'hire': aim = { tiles: [], who: [], hire: arg }; return panel();
      case 'back': aim = null; board(); return panel();
      case 'aim': aim.at = +arg; full = false; board(); lens(aim.at); return panel();
      case 'go': return run(aim.at != null ? aim.id + ':' + aim.at : aim.id);
    }
    if (s.ask.i !== ME || sent) return;
    const list = X.options(s);
    if (verb === 'do' && list.includes(arg)) return run(arg);
    if (verb === 'use') {
      // 先看清楚這張卡做什麼，再決定要不要出
      const id = arg.split(':')[1], card = X.CARDS[id], p = s.players[ME], args = [...new Set(list.filter(x => x.startsWith(arg + ':')).map(x => +x.slice(arg.length + 1).split(':')[0]))], toPlayer = card?.pick === 'player';
      const why = args.length || list.includes(arg) || card?.react || (!card && p.rage < X.RAGE) ? '' : s.played && card ? '這回合出過牌了' : '現在沒有人可以整';
      const go = args.length || list.includes(arg);
      aim = { id: arg, card: card && id, ult: !card, title: card ? card.n : Q.KPOWERS[p.c].n, quote: card ? '' : Q.KPOWERS[p.c].q, text: card ? card.d : X.ROLES[p.c].ult, tiles: toPlayer ? [] : args, who: toPlayer ? args : [], why, go };
      SFX.pop(); board(); panel();
    }
  });

  document.addEventListener('input', e => { if (e.target.dataset.vol) H.vol(e.target.dataset.vol, e.target.value); });

  // 瀏海、圓角的留白：iframe 裡讀不到，跟外面那頁拿
  const edge = window.parent !== window && parent.document.querySelector('#rich');
  const inset = () => { const c = parent.getComputedStyle(edge); for (const [k, side] of [['t', 'Top'], ['r', 'Right'], ['b', 'Bottom'], ['l', 'Left']]) document.body.style.setProperty('--' + k, 'max(8px,' + c['padding' + side] + ')'); };
  if (edge) { inset(); addEventListener('resize', inset); }

  // ===== 開場：先把清單補到最新（重連、重新整理），第一個畫面要用的圖到齊才開演 =====
  stats = Object.fromEntries(['grabs', 'stole', 'unlucky', 'paid', 'gifts'].map(k => [k, [0, 0, 0, 0]])); stats.album = [];
  const need = X.art(H.game.chars);
  Promise.race([preload(need.first), new Promise(done => setTimeout(done, 9000))]).then(() => {
    while (at < log.length) step();
    view = fresh(s); document.body.classList.add('pt-on'); sing(); H.ready?.();
    if (s.ask.k === 'over') return over();
    game(); pump(); preload(need.rest);
  });
})(window.Q);
