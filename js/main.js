// main.js — 畫面流程、主迴圈、線上房間
(function (Q) {
  const $ = (s) => document.querySelector(s);
  // 3D 引擎（CDN）或 WebGL 不能用時，給明確訊息，不要整頁空白
  try { Q.init3D($('#game')); } catch (e) {
    $('#boot').dataset.err = 1;   // 錯誤訊息不要被載入進度蓋掉
    $('#boot').textContent = '無法載入 3D 畫面：請確認網路連線後重新整理，或改用支援 WebGL 的瀏覽器（Chrome、Safari、Edge）。';
    return;
  }
  let screen = 'title', mode = null, battleMusic = 'battle', selectedGame = 'brawl';
  let looping = true;   // 主迴圈有沒有在跑
  const ownScreen = (id) => id === 'town' || id === 'rich';   // 星鴻物語、大富翁自己畫，不用 3D 世界
  const POP_CH = Q.CHAPTERS.findIndex((c) => c.k === 'pop');
  document.documentElement.style.setProperty('--pzKai', Q.PZ.kai + 's');   // 敲門答對的穿越秒數：CSS 動畫跟規則同一個數字
  const POP_VERSION = 3;
  // 玩命關頭房：舊版客戶端（沒回報同一版 Q.chaos.V）不能開局。大富翁每台各自算規則，要整個版號一樣
  const popCompat = () => !room?.host || room.players.every((p) => !p.slot || p.cpu || p.popReady && (room.game !== 'rich' || p.rich === RULES) || room.game === 'rich' && p.away) && (!chaosRoom() || Q.chaos.ok(room.players));
  const popUpdateText = () => (room?.game === 'rich' ? '大家的遊戲版本不一樣。請都重新整理，再從大廳開局。' : chaosRoom() ? '有隊友的版本太舊，星鴻狂飆要大家同一版。請他重新整理遊戲，再從大廳開局。'
    : '有隊友仍在使用舊版。請一起重新整理遊戲，再從大廳開局。');
  // 首頁五種玩法。story = 大亂鬥打完接劇情章節；brawl = 只打大亂鬥；kart = 只跑第一章卡丁車。side：不是大亂鬥（線上要同一版、房間寫最多幾人）。玩法全開，劇情通關只解鎖凱哥
  const MODES = {
    story: { name: '劇情模式', cover: 'art/story/ch1.webp' },
    brawl: { name: '星鴻快打', cover: 'art/brawl/cover.webp' },
    kart: { name: '星鴻狂飆', side: 1, map: Q.CHAPTERS[0].map, cover: 'art/kart/cover.webp' },
    pop: { name: '星鴻爆爆樂', side: 1 },
    rich: { name: '星鴻大富翁', side: 1, cover: 'art/rich/cover.webp' },
  };
  const RULES = '41fdc90d';   // 大富翁規則的指紋，test/rich-rejoin.test.js 會算給你看：一樣才接得回同一局
  const game = () => (room ? room.game : selectedGame);   // 線上以房間為準（客戶端收大廳訊息）
  const storyOn = () => game() === 'story' || !!room?.recruit;
  const kartOnly = () => game() === 'kart';
  // 玩命關頭（12/20 起只有一版，docs/DESIGN_CHARTER.md）：街頭事件＋坐騎盲盒，大家從普通卡丁車出發；劇情章節維持經典
  // 網址 ?car=walker|boar 指定起始載具、?seed=123 固定事件順序，只給測試／重現用
  const KQ = new URLSearchParams(location.search), CHAOS_SEED = KQ.has('seed') ? +KQ.get('seed') : 0;
  const KCAR = Q.chaos.isCar(KQ.get('car')) ? KQ.get('car') : 'kart';
  const chaosRoom = () => room?.game === 'kart';   // 玩命關頭房：要大家同一版 Q.chaos.V
  const sideGame = (g) => !!MODES[g]?.side;
  const seatMax = () => selectedGame === 'rich' ? 8 : 4;   // 線上房間幾個人
  const seatColor = (n) => ['#c46200', '#00798a', '#c4267a', '#69482e'][n - 4] || Q.PCOLORS[n];
  let st = null, acc = 0, last = performance.now(), resultTimer = null, twistTimer = null, tick = 0, prevF = null;
  let ks = null;                    // 進行中的劇情過場（ksStart）
  let picks = [0, 1, Q.RND, Q.RND];  // 本機每個位置的角色：P1、P2（單人遊玩時是電腦）、其他電腦
  let act = 0;                      // 選角時正在幫哪個位置選（本機＝位置索引；線上房主＝slot）
  const cfg = { vsCpu: false, n: 0, lv: 2, map: Q.MAP0 };   // 本機：是否對戰電腦、電腦台數、難度、地圖（線上房主也用這些）
  Q.setMap(cfg.map);
  let cpus = {};                    // 本局的電腦：slot → AI 記憶
  let room = null;                  // 線上房間
  let snaps = [], pendingEv = [], lastBits = -1, lastSend = 0;

  function show(id) {
    if (id !== 'result' && ks) ksStop();   // 換畫面（進下一章、回標題、斷線）：劇情過場收掉
    if (twistTimer !== null) { clearTimeout(twistTimer); twistTimer = null; document.body.classList.remove('glitch'); }
    if (id === 'battle' || screen === 'battle') Q.clearFx();
    if (id !== 'battle') {
      document.body.classList.remove('kartOn', 'popOn');
      Q.kartAlive?.dispose?.();
      $('#popCanvas').hidden = $('#popHud').hidden = true;
      if (graphicsLost) $('#graphicsWait').hidden = false;
    }
    if (id === 'title') {
      if (screen !== 'title' && !ticket()?.on) dropTicket();   // 自己回首頁＝不回去了（開機第一次進首頁不算）。別人房裡的大富翁還沒打完就留著，按「回到遊戲」換回自己玩
      clearTimeout(rejoinT); rejoinT = null;
      selectedGame = 'brawl';
      $('#btnBack').hidden = !ticket();
    }
    if (id !== screen && screen === 'rich') { $('#rich').replaceChildren(); Q.rich = null; tab('richIn', ''); awake?.release().catch(() => {}); awake = null; }   // 整頁拿掉：圖、計時器、聲音一起收乾淨
    if (id !== screen) $('#richGuide')?.remove();
    if (id !== screen && screen === 'select') renderFighterStage($('#selectFighter'), -1);
    if (id !== screen && screen === 'lobby') { renderFighterStage($('#lobbyFighter'), -1); Q.LobbyTalk?.(); }
    if (id !== screen) Q.duck(false);
    screen = id;
    if (!looping && !ownScreen(id)) { looping = true; last = performance.now(); requestAnimationFrame(frame); }
    document.body.classList.toggle('battleOn', id === 'battle');
    document.body.classList.toggle('richOn', id === 'rich');
    const inMenu = ['modeMenu', 'select', 'online', 'lobby'].includes(id), g = room?.game || selectedGame;
    if (inMenu || id === 'title') Q.nicks = {};
    if (id === 'online') {
      const rich = selectedGame === 'rich';
      $('#online h2').textContent = MODES[selectedGame].name + '・多人遊玩';
      $('#btnHost2').hidden = rich; $('#btnHost4').classList.toggle('big', rich);
      $('#btnHost2').textContent = sideGame(selectedGame) ? '建立房間：2 人' : '建立房間：1v1';
      $('#btnHost4').textContent = sideGame(selectedGame) ? `建立房間：最多 ${seatMax()} 人` : '建立房間：4 人大亂鬥';
    }
    const popMenu = id === 'modeMenu' && selectedGame === 'pop' || id === 'result' && resultState()?.pop || id === 'lobby' && room?.game === 'pop' ||
      ['select', 'online'].includes(id) && selectedGame === 'pop';
    document.body.classList.toggle('popMenuOn', popMenu);
    if (popMenu) { Q.popView.preload(); loadPopAI().catch(() => {}); }
    // 玩命關頭：一進選單、選角、多人大廳就先下載賽道場景與坐騎圖，按開戰時大多已經在快取裡
    if (inMenu && g === 'kart') Q.kartPreload?.([]);
    if (inMenu && g === 'rich') richPreload();
    if (inMenu) Q.music.warm(g);
    if (id !== 'battle' && $('#keysBox').matches(':popover-open')) $('#keysBox').hidePopover();

    if (['title', 'select', 'online', 'lobby', 'settings'].includes(id)) Q.setMap(room && !room.host && Q.okMap(room.map) ? room.map : cfg.map);   // 章節換過地圖：回選單換回玩家自己選的
    document.querySelectorAll('.screen').forEach((e) => { e.hidden = e.id !== id; });
    $('#touch').hidden = !(id === 'battle' && Q.isTouch);
    $('#skTip').hidden = true;
    $('#boot').hidden = true;
    Q.chat.where(id === 'battle' || id === 'rich' ? 'play' : room ? 'lobby' : '');   // 在線名單上的狀態：對戰中、在房間裡的人不能被邀請
    renderInvite();
    Q.resetTouch();   // 換畫面時手指可能還按著：清掉，下一局不會一開場就自己走
    if (id !== 'twist' && !ks) Q.music.play(id === 'battle' ? battleMusic : 'menu');   // 舞台獨白中音樂是斷的，客戶端晚一步進結算也不能把它接回來   // 反轉過場：沿用按下收下獎勵時換的反轉音樂
    if (id === 'battle') Q.sfx('start');
    else {   // 鍵盤使用者：焦點直接落在這個畫面的主要按鈕
      const b = [...document.querySelectorAll(`#${id} button.big`)].find((x) => x.offsetParent);
      if (b) b.focus({ preventScroll: true });
    }
  }
  Q.show = show;   // meta.js（圖鑑、成就、排行榜、玩家資料）換畫面用
  const msg = (t) => { $('#onlineMsg').textContent = t || ''; };

  // ===== 選角（格鬥遊戲式）：上排角色頭像格，下排每個玩家一張卡 =====
  // players = [{ slot, c, cpu, you }]；cur = 正在選的那位；頭像格上的色塊標出誰選了誰
  const short = (p) => p.cpu ? '電' + (p.slot + 1) : p.you ? '你' : p.n?.slice?.(0, 4) || 'P' + (p.slot + 1);   // 大頭上的小標：誰選了這個角色
  const stillMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const selectArt = (id, kind) => `art/select/${id}-${kind}.webp`;
  const fighterTones = [210, 102, 282, 266, 200, 246, 164, 340, 232];
  let pauseFighterMotion = false;
  const fighterPlayback = new Map();

  function renderFighterStage(stage, fighter, kind = '') {   // kind：卡丁車、大富翁用自己的角色圖
    if (!MODES[kind]?.side || kind === 'pop') kind = '';
    if (stage.dataset.fighter === fighter + kind) return;
    fighterPlayback.get(stage)?.stopLoop();
    fighterPlayback.delete(stage);
    stage.dataset.fighter = fighter + kind;
    stage.hidden = fighter < 0;
    if (fighter === Q.RND || fighter < 0) {
      stage.replaceChildren(...(fighter === Q.RND ? [el('span', 'fighter-random', '？')] : []));
      stage.querySelector('.fighter-random')?.setAttribute('aria-hidden', 'true');
      return;
    }
    const id = Q.CHARS[fighter].id;
    stage.style.setProperty('--fighter-hue', fighterTones[fighter]);
    if (kind === 'kart') return kartStage(stage, id);
    if (kind === 'rich') return richStage(stage, id);
    const still = new Image(288, 384);
    still.src = selectArt(id, 'still');
    still.alt = '';
    const motion = el('button', 'fighter-motion', '暫停');
    motion.type = 'button';
    const figure = el('div', 'fighter-figure', still);
    stage.replaceChildren(figure, motion);
    let loop;
    const stopLoop = () => {
      if (!loop) return;
      loop.onload = loop.onerror = null;
      loop.removeAttribute('src');
      loop = null;
    };
    const sync = () => {
      if (!stage.contains(figure)) return;
      const paused = pauseFighterMotion || stillMotion.matches || document.hidden;
      motion.hidden = stillMotion.matches;
      motion.textContent = pauseFighterMotion ? '播放' : '暫停';
      motion.setAttribute('aria-label', pauseFighterMotion ? '播放角色動畫' : '暫停角色動畫');
      if (paused) {
        if (loop) figure.replaceChildren(still);
        stopLoop();
        return;
      }
      if (loop) return;
      const image = new Image(288, 384);
      image.alt = '';
      loop = image;
      image.onload = () => { if (loop === image && stage.contains(figure)) figure.replaceChildren(image); };
      image.onerror = () => { if (loop === image && stage.contains(figure)) motion.hidden = true; };
      image.src = selectArt(id, 'idle');
    };
    motion.onclick = () => { pauseFighterMotion = !pauseFighterMotion; sync(); };
    fighterPlayback.set(stage, { sync, stopLoop });
    sync();
  }
  // 卡丁車模式：角色坐在自己專屬車上，八個角度自己慢慢轉；手指／滑鼠左右拖可以轉著看
  function kartStage(stage, id) {
    const V = Q.KART.views, pics = V.map(([v]) => `art/kart/${id}-${v}.webp`), img = new Image(288, 288);
    for (const p of new Set(pics)) new Image().src = p;   // 五張先載好，轉起來不閃
    img.alt = Q.CHARS.find((C) => C.id === id).def + '的專屬卡丁車'; img.draggable = false;
    let k = 0, drag = null, timer = 0;
    const show = () => { img.src = pics[k]; img.style.scale = V[k][1] ? '-1 1' : ''; };
    const figure = el('div', 'fighter-figure kart-spin', img), motion = el('button', 'fighter-motion', '暫停');
    motion.type = 'button';
    figure.onpointerdown = (e) => { drag = { x: e.clientX, k }; figure.setPointerCapture(e.pointerId); };
    figure.onpointermove = (e) => { if (drag) { k = (((drag.k - Math.round((e.clientX - drag.x) / 32)) % 8) + 8) % 8; show(); } };
    figure.onpointerup = figure.onpointercancel = () => { drag = null; };
    const stopLoop = () => { clearInterval(timer); timer = 0; };
    const sync = () => {
      if (!stage.contains(figure)) return stopLoop();
      motion.hidden = stillMotion.matches;
      motion.textContent = pauseFighterMotion ? '播放' : '暫停';
      motion.setAttribute('aria-label', pauseFighterMotion ? '播放卡丁車旋轉' : '暫停卡丁車旋轉');
      if (pauseFighterMotion || stillMotion.matches || document.hidden) return stopLoop();
      if (!timer) timer = setInterval(() => { if (!drag) { k = (k + 1) % 8; show(); } }, 400);
    };
    motion.onclick = () => { pauseFighterMotion = !pauseFighterMotion; sync(); };
    show(); stage.replaceChildren(figure, motion);
    fighterPlayback.set(stage, { sync, stopLoop });
    sync();
  }
  // 大富翁：遊戲裡那張娃娃圖（3×3，第一列是站著、得意、大哭），輪流演
  function richStage(stage, id) {
    const doll = el('i', 'rich-doll'), figure = el('div', 'fighter-figure', doll), motion = el('button', 'fighter-motion', '暫停');
    richLib().then(() => { doll.style.backgroundImage = `url(art/rich/${Q.Party.pic('doll-' + id)}.webp)`; }, () => {}); motion.type = 'button';
    let k = 0, timer = 0;
    const stopLoop = () => { clearInterval(timer); timer = 0; };
    const sync = () => {
      if (!stage.contains(figure)) return stopLoop();
      motion.hidden = stillMotion.matches;
      motion.textContent = pauseFighterMotion ? '播放' : '暫停';
      motion.setAttribute('aria-label', pauseFighterMotion ? '播放角色動作' : '暫停角色動作');
      if (pauseFighterMotion || stillMotion.matches || document.hidden) return stopLoop();
      if (!timer) timer = setInterval(() => { k = (k + 1) % 4; doll.dataset.pose = [0, 1, 0, 2][k]; }, 1200);
    };
    motion.onclick = () => { pauseFighterMotion = !pauseFighterMotion; sync(); };
    stage.replaceChildren(figure, motion);
    fighterPlayback.set(stage, { sync, stopLoop });
    sync();
  }
  const syncFighterPlayback = () => fighterPlayback.forEach(({ sync }) => sync());
  stillMotion.addEventListener?.('change', syncFighterPlayback);
  document.addEventListener('visibilitychange', syncFighterPlayback);

  function roster(box, players, cur, onPick, preview = cur?.c, taken = () => false) {
    const list = [...Q.CAST, Q.KAI, Q.RND];   // 隱藏角色：沒解鎖時鎖住（黑影＋？？？）
    box.style.setProperty('--n', list.length);   // 一排放得下全部（格子寬度隨畫面縮）
    const scroll = box.scrollLeft;
    box.replaceChildren(...list.map((i, position) => {
      const C = Q.CHARS[i], locked = C && C.hidden && !Q.kaiOpen();
      const avatar = el('span', 'fighter-avatar');
      avatar.setAttribute('aria-hidden', 'true');
      if (!C) avatar.append(el('span', 'fighter-avatar-symbol', '?'));
      else if (locked) avatar.append(el('span', 'fighter-avatar-symbol', '？'));
      else {
        const head = new Image(160, 160);
        head.src = selectArt(C.id, 'head');
        head.alt = '';
        head.onerror = () => head.replaceWith(Q.headEl(i, 80));
        avatar.append(head);
      }
      const b = el('button', 'tile' + (preview === i ? ' sel' : ''), avatar, el('b', '', Q.nameOf(i)));
      b.type = 'button';
      b.setAttribute('aria-pressed', preview === i);
      const tk = el('span', 'tokens');
      for (const p of players) if (p.c === i) { const t = el('i', '', short(p)); t.style.setProperty('--pc', seatColor(p.slot)); tk.append(t); }
      b.append(tk);
      if (locked) { b.classList.add('locked'); b.querySelector('b').textContent = '？？？'; }
      b.title = locked ? '神秘人物：打贏最終魔王解鎖' : C ? `${C.title}｜必殺：${C.spName}\n${C.spDesc}` : '開戰時從場上還沒有的角色裡隨機抽一位';
      b.setAttribute('aria-label', locked ? '神秘人物：打贏最終魔王解鎖' : C ? `${Q.nameOf(i)}，${C.title}` : '隨機');
      b.disabled = !onPick || locked || taken(i);
      if (onPick) b.onclick = () => {
        const focused = document.activeElement === b;
        onPick(i);
        if (focused) box.children[position]?.focus({ preventScroll: true });
      };
      return b;
    }));
    box.scrollLeft = scroll;
  }
  // h: { pick(p)：點卡片改成幫他選, del(p)：移除電腦, add()：加一台電腦 }，沒給就不能點
  function slotCards(box, players, cur, h) {
    const cards = players.map((p) => {
      // 玩家卡：角色卡圖（名字畫在圖上）；隨機用玩家色底圖＋「？ 隨機」
      const rnd = p.c === Q.RND, who = (!p.cpu && typeof p.n === 'string' && p.n ? p.n.slice(0, 12) : Q.label(p)) + (p.you ? '（你）' : ''),
        d = el('div', 'slot' + (p === cur ? ' act' : '') + (p.cpu ? ' cpu' : ''), el('em', '', who, !p.cpu && typeof p.tt === 'string' && p.tt ? el('small', 'tt', p.tt.slice(0, 8)) : ''), rnd ? el('b', 'rnd', '？ 隨機') : '', el('span', 'nm', Q.nameOf(p.c)));   // nm：手機縮成小籤時才顯示（大卡的名字畫在圖上）
      d.style.setProperty('--pc', seatColor(p.slot));
      d.style.backgroundImage = `url(art/cards/${rnd ? 'p' + (p.slot % 4 + 1) : Q.CHARS[p.c].id}.webp)`;
      d.setAttribute('aria-label', `${who}：${Q.nameOf(p.c)}`);
      if (h.pick && h.pick(p, true)) {
        d.tabIndex = 0; d.setAttribute('role', 'button'); d.setAttribute('aria-label', `${who}：${Q.nameOf(p.c)}，點一下換角色`);
        d.onclick = () => h.pick(p); d.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); d.click(); } };
      }
      if (h.del && h.del(p, true)) {
        const x = el('button', 'x', '✕'); x.setAttribute('aria-label', `移除 ${Q.label(p)}`);
        x.onclick = (e) => { e.stopPropagation(); h.del(p); }; d.append(x);
      }
      return d;
    });
    if (h.add) { const a = el('button', 'slot add', '＋ 加入電腦'); a.onclick = h.add; cards.push(a); }
    box.replaceChildren(...cards);
  }
  // 選中角色的招式介紹：先顯示定位與四招，最後列出弱點。
  function kitInfo(box, i) {
    if (i < 0) return box.replaceChildren();
    const head = (...k) => el('div', 'kHead', ...k);
    if (i === Q.RND) return box.replaceChildren(head(el('b', '', '隨機')), el('p', 'kRnd', '開戰時從場上還沒有的角色裡抽一位，每局重抽。'));
    const C = Q.CHARS[i], row = (lab, n, d) => [el('dt', '', lab), el('dd', '', el('i', '', n), d)];
    box.replaceChildren(head(el('b', '', Q.nameOf(i)), el('span', 'role', C.role)),
      el('dl', '', ...row('攻擊', C.atk.n, C.atk.d), ...row('技一', C.s1.n, C.s1.d), ...row('技二', C.s2.n, C.s2.d), ...row('必殺', C.spName, C.spDesc)),
      el('p', 'weak', '弱點：' + C.weak));
  }
  // 卡丁車模式：介紹角色的個人技（技能徽章、名稱、說明、冷卻）
  function kartKit(box, i) {
    if (i < 0) return box.replaceChildren();
    const head = (...k) => el('div', 'kHead', ...k);
    if (i === Q.RND) return box.replaceChildren(head(el('b', '', '隨機')), el('p', 'kRnd', '開戰時從場上還沒有的角色裡抽一位，每局重抽。'));
    const P = Q.KPOWERS[Q.CHARS[i].id], ic = new Image(96, 96);
    if (!P) return box.replaceChildren(head(el('b', '', Q.nameOf(i))));
    ic.src = `art/kart/powers/${P.ic}.webp`; ic.alt = ''; ic.className = 'skIc';
    box.replaceChildren(head(el('b', '', Q.nameOf(i)), el('span', 'role', '個人技')),
      el('div', 'kSkillInfo', ic, el('div', '', el('h4', '', P.n), el('q', '', P.q), el('p', '', P.d), el('small', '', `冷卻 ${P.cd} 秒・開跑 3 秒後可用`))));
  }
  // 大富翁：必殺、搭檔技能。文字用 js/richman/party.js 的 ROLES，到了才補上
  function richKit(box, i) {
    if (i < 0) return box.replaceChildren();
    if (i === Q.RND) return box.replaceChildren(el('p', 'kRnd', '開局時從還沒人選的角色裡抽一位。'));
    const id = Q.CHARS[i].id, ult = el('p', ''), tag = el('h4', ''), ally = el('p', '');
    const part = (src, ...k) => { const ic = new Image(96, 96); if (src) ic.src = src; ic.alt = ''; ic.className = 'skIc'; return el('div', 'kSkillInfo', ic, el('div', '', ...k)); };
    const label = el('h4', ''), quote = el('q', ''), skill = part('', label, quote, ult);
    richLib().then(() => {
      const R = Q.Party.ROLES[id], power = R.power || Q.KPOWERS[id];
      skill.firstChild.src = power.src || 'art/kart/powers/' + power.ic + '.webp';
      label.textContent = '必殺・' + power.n; quote.textContent = power.q;
      ult.textContent = R.ult; tag.textContent = '搭檔技能・' + R.tag; ally.textContent = R.ally;
    }, () => { ult.textContent = '介紹載入失敗，不影響遊玩。'; });
    box.replaceChildren(skill, part('art/rich/pod0.webp', tag, ally));
  }
  const kitOf = (g) => ({ pop: popKit, kart: kartKit, rich: richKit })[g] || kitInfo;
  function popKit(box, i) {
    box.replaceChildren(el('div', 'kHead', el('b', '', i === Q.RND ? '隨機' : i < 0 ? '星鴻爆爆樂' : Q.nameOf(i))));
  }


  // 選項按鈕組（電腦台數、難度）
  function chips(el, opts, cur, onPick) {
    el.replaceChildren(...opts.map(([v, t]) => {
      const b = document.createElement('button'); b.className = 'chip' + (v === cur ? ' on' : ''); b.textContent = t;
      b.onclick = () => onPick(v); return b;
    }));
  }
  const lvOpts = Object.entries({ 1: '簡單', 2: '普通', 3: '困難' }).map(([v, t]) => [+v, t]);
  // 地圖縮圖按鈕；onPick = null 時只顯示（線上客戶端看房主選的）
  function mapPick(box, cur, onPick) {
    if (!box.childElementCount) box.append(...Q.MAPS.map((m) => {
      const button = el('button', 'mapBtn');
      button.title = m.name;
      button.setAttribute('aria-label', '地圖：' + m.name);
      const image = new Image(112, 64);
      image.src = m.thumb; image.alt = '';
      button.append(image, el('span', '', m.name));
      return button;
    }));
    Array.from(box.children).forEach((button, i) => {
      button.classList.toggle('on', i === cur);
      button.setAttribute('aria-pressed', i === cur);
      button.disabled = !onPick;
      button.onclick = onPick ? () => onPick(i) : null;
    });
  }
  const pickMap = (i) => { cfg.map = i; Q.store.set('qsj.map', i); Q.setMap(i); };   // 背景馬上換，選單後面就看得到

  function renderSelectMap() {
    const fixed = { kart: [Q.CHAPTERS[0].preview, Q.CHAPTERS[0].place], rich: ['art/rich/map.webp', '彰化 26 鄉鎮'] }[selectedGame];   // 卡丁車、大富翁的場地固定
    const map = fixed ? { url: fixed[0], thumb: fixed[0], name: fixed[1] } : Q.MAPS[cfg.map], preview = $('#mapPreview'), current = preview.querySelector('img');
    const pop = selectedGame === 'pop';
    preview.classList.toggle('kart-preview', !!fixed);
    $('#optMap').hidden = pop || !!fixed;
    if (pop) {
      current.hidden = true; preview.classList.add('pop-preview'); preview.style.backgroundImage = '';
      $('#mapPreviewName').textContent = '彰化街區・中央大道、兩側巷道';
      Q.popView.preview().then((src) => {
        if (selectedGame !== 'pop' || !current.isConnected) return;
        current.src = src;
        current.hidden = false;
      });
      return;
    }
    preview.classList.remove('pop-preview');
    current.hidden = false;
    if (current.getAttribute('src') !== map.url) {
      const image = new Image();
      image.alt = ''; image.src = map.url;
      preview.style.backgroundImage = `url(${map.thumb})`;
      current.replaceWith(image);
    }
    $('#mapPreviewName').textContent = map.name;
    if (!fixed) mapPick($('#optMap'), cfg.map, (i) => { pickMap(i); renderSelectMap(); });
  }

  // ===== 本機：單人（對戰電腦）／同一台雙人，最多 4 人 =====
  const humans = () => (cfg.vsCpu ? 1 : 2);
  const localPlayers = () => Array.from({ length: humans() + cfg.n }, (_, i) => ({ slot: i, c: picks[i], cpu: i >= humans() }));
  const selectKit = $('#kitA');
  const kitCue = $('#kitCue');
  function syncKitCue() {
    kitCue.hidden = selectKit.scrollTop + selectKit.clientHeight >= selectKit.scrollHeight - 2;
  }
  selectKit.addEventListener('scroll', syncKitCue, { passive: true });
  new ResizeObserver(syncKitCue).observe(selectKit);

  function renderSelect(preview) {
    const kart = selectedGame === 'kart', rich = selectedGame === 'rich', nMax = 4 - humans(), nMin = rich ? nMax : cfg.vsCpu && !kart ? 1 : 0;   // 卡丁車的對手自動補，電腦是隊友；大富翁固定四個人
    cfg.n = Math.max(nMin, Math.min(nMax, cfg.n));
    const list = localPlayers(); act = Math.min(act, list.length - 1);
    const cur = list[act], fighter = preview ?? cur.c;
    if (!noArt(selectedGame)) for (const p of list) if (Q.CHARS[p.c]) Q.charArt(p.c);   // 選好的角色先在背景下載對戰圖（「？」等開打再抽）
    $('#selMode').textContent = `${MODES[selectedGame].name}・${cfg.vsCpu ? '單人' : '同機雙人'}`;
    $('#optLv').parentElement.hidden = kart || rich;
    $('#btnFight').textContent = rich ? '開始！' : '開戰！';
    if (rich) richPickStyle();
    $('#select').classList.toggle('rich-pick', rich);
    $('#select .rich-guide').hidden = !rich;
    $('#selHint').textContent = rich && !act ? '選你的角色・點電腦的卡片可以指定對手' : `正在幫 ${Q.label(cur)} 選角色` + (list.length > 1 ? '・點下面的卡片換人' : '');
    roster($('#roster'), list, cur, (i) => {   // 選完輪到下一位，畫面仍展示剛選的角色
      if (rich) { if (claim(list, cur, i)) picks = list.map((p) => p.c); }   // 大富翁的對手預設隨機，不用一個一個選
      else { picks[act] = i; if (act < list.length - 1) act++; }
      renderSelect(i);
    }, fighter, rich && ((i) => usedBy(list, cur, i)) || undefined);
    kitOf(selectedGame)(selectKit, fighter);
    selectKit.scrollTop = 0;
    syncKitCue();
    renderFighterStage($('#selectFighter'), fighter, selectedGame);
    slotCards($('#slots'), list, cur, {
      pick: (p, test) => test || ((act = p.slot), renderSelect()),
      del: (p, test) => (test ? p.cpu && p.slot === list.length - 1 && cfg.n > nMin : (cfg.n--, renderSelect())),   // 從最後一台電腦開始拿掉
      add: cfg.n < nMax ? () => { cfg.n++; act = list.length; picks[act] = Q.RND; renderSelect(); } : null,
    });
    chips($('#optLv'), lvOpts, cfg.lv, (v) => { cfg.lv = v; renderSelect(fighter); });
    renderSelectMap();
  }
  const freeChar = (list) => {             // 隨機挑一個場上還沒有的角色
    const left = Q.CAST.filter((i) => !list.some((p) => p.c === i));   // 隱藏角色不進隨機
    return (left.length ? left : Q.CAST)[Math.floor(Math.random() * (left.length || Q.CAST.length))];
  };
  // 把選「？」的人換成真的角色：先讓指定角色的人佔位，再從剩下的抽（不重複）
  const roll = (list) => {
    for (const p of list) if (p.c === Q.RND) p.c = -1;
    for (const p of list) if (p.c === -1) p.c = freeChar(list);
    return list;
  };
  // 大富翁一個角色只能一個人用：真人先選先贏；電腦佔到的話，電腦改成隨機
  const usedBy = (list, p, c) => c !== Q.RND && list.some((x) => x !== p && !x.cpu && x.c === c);
  const claim = (list, p, c) => {
    if (usedBy(list, p, c)) return false;
    if (c !== Q.RND) for (const x of list) if (x !== p && x.c === c) x.c = Q.RND;
    p.c = c; return true;
  };
  // 上場角色（cs）的對戰圖已到齊就直接開打；還在下載就讓按鈕顯示「角色載入中…」，下載完自動開打
  const afterArt = (btn, go, cs) => {
    if (Q.artOK(cs)) return go();
    if (!btn) return Q.artFor(cs).then(go);   // 自動接下一章：沒有按鈕可以顯示載入中
    const b = $(btn), label = b.textContent, at = screen;
    b.disabled = true; b.textContent = '角色載入中…';
    Q.artFor(cs).then(() => { b.disabled = false; b.textContent = label; if (screen === at) go(); });   // 等待中按了返回就不開打
  };
  // 首頁不載入、要用才下載的程式：lazyJs(檔案, 載好會有的 Q.名字)。失敗可以再試
  const lazyJs = (file, key) => { let p = null; return () => Q[key] ? Promise.resolve() : p || (p = new Promise((ok, no) => {
    const s = document.createElement('script');
    s.crossOrigin = 'anonymous';
    s.src = file + (VER ? '?v=' + VER : '');
    s.onload = () => (Q[key] ? ok() : no(new Error(key)));
    s.onerror = () => { s.remove(); no(new Error(key)); };
    document.body.append(s);
  }).catch((e) => { p = null; throw e; })); };
  const loadPopAI = lazyJs('js/pop-ai.js', 'popAI');   // 爆爆樂 AI：進爆爆樂選單或開局才下載
  const loadAI = lazyJs('js/ai.js', 'ai'), aiNew = (want) => ({ want });   // 對打的電腦：首頁顯示完才下載。aiNew 先記難度，程式到了、第一次要動腦時才換成它的記憶
  const noArt = (k) => sideGame(k);   // 卡丁車、爆爆樂、大富翁有自己的圖，不用角色對戰圖

  // ===== 星鴻大富翁 =====
  // 規則和畫面在 js/richman/，整頁放 iframe：樣式不會打架，離開時記憶體整塊還回去
  // 這邊管選角、房間和動作清單，用 Q.rich 跟那頁溝通（欄位說明在 party-ui.js 開頭）。
  // 同一個開局照順序套同樣的動作，每台算出來都一樣，所以連線只傳動作（ra）；接回來的人拿整份清單補到最新。
  const richMap = lazyJs('js/richman/party-map.js', 'PartyMap'), richRules = lazyJs('js/richman/party.js', 'Party');
  const talkLib = lazyJs('js/richman/party-talk.js', 'LobbyTalk');   // 選角大廳的麥克風
  const richLib = () => richMap().then(richRules);
  let richPage = null, richQueue = null, richLanes = 0;
  const richHtml = () => richPage || (richPage = fetch('js/richman/index.html?v=' + VER).then((r) => { if (!r.ok) throw new Error('rich'); return r.text(); }).catch((e) => { richPage = null; throw e; }));
  // 選單、選角、大廳就先下載進場要用的圖，一次三張；離開大富翁就停
  // 選角與房間直接開同一份說明，不開局
  document.querySelectorAll('.rich-guide').forEach((btn) => btn.onclick = async () => {
    const d = document.createElement('dialog'), close = () => { d.remove(); btn.focus(); };
    d.id = 'richGuide'; d.innerHTML = '<button>返回選角</button><iframe title="大富翁玩法說明"></iframe>';
    const [exit, frame] = d.children; d.oncancel = exit.onclick = close; document.body.append(d); d.showModal();
    frame.guide = { v: VER, online: !!room, c: Q.CHARS[room ? room.players.find((p) => p.slot === room.you)?.c : picks[0]]?.id, close, ready() { exit.hidden = true; frame.focus(); } };
    try { const html = await richHtml(); if (d.isConnected) frame.srcdoc = html; } catch { close(); msg('說明載入失敗，請再試一次'); }
  });
  function richPickStyle() {
    if ($('#richPickStyle')) return;
    const link = document.createElement('link');
    link.id = 'richPickStyle'; link.rel = 'stylesheet'; link.crossOrigin = 'anonymous';
    link.href = 'css/rich-pick.css' + (VER ? '?v=' + VER : '');
    link.onerror = () => link.remove();
    document.head.append(link);
  }
  function richPreload() {
    richPickStyle();
    richHtml().catch(() => {});
    richLib().then(() => {
      const A = Q.Party.art(Q.Party.COLLEAGUES);
      richQueue ||= [...A.first, ...A.rest.slice(0, 80)].map((n) => 'art/rich/' + n + '.webp');
      const lane = () => {
        if (game() !== 'rich' || screen === 'title' || screen === 'rich' || !richQueue.length) { richLanes--; return; }
        const i = new Image(); i.onload = i.onerror = lane; i.src = richQueue.shift();
      };
      for (let k = richLanes; k < 3; k++) { richLanes++; lane(); }
    }, () => {});
  }
  function seatNames() {   // 真人的名字，撞名就在後面加位子號碼
    const out = {};
    for (const p of room.players) if (!p.cpu) { const n = (p.slot ? p.nick : Q.prof.badge().n) || 'P' + (p.slot + 1); out[p.slot] = Object.values(out).includes(n) ? n + (p.slot + 1) : n; }
    return out;
  }
  // 進多人房先填名字：每次開網頁問一次，斷線接回不問
  let named = false;
  function askName(go) {
    if (!$('#nickBox').showModal) { named = true; return go(); }   // iOS 15.3 以前沒有 dialog
    const n = Q.prof.badge().n.replace(/^玩家$/, ''), f = $('#nickForm');   // 「玩家」是伺服器給的預設，不算填過
    $('#nickInput').value = n;
    f.onsubmit = (e) => { if (e.submitter?.value === 'no') return; named = true; Q.prof.set({ nick: $('#nickInput').value }).catch(() => {}); go(); };
    $('#nickBox').showModal(); f.querySelector(n ? 'button' : 'input').focus();
  }
  function richGame(list) {   // 不滿四位就補電腦、抽「？」；第幾位＝房間的位子
    list = Array.from({ length: Math.max(3, ...list.map((p) => p.slot)) + 1 }, (_, slot) => list.find((p) => p.slot === slot) || { slot, c: Q.RND, cpu: true });
    return { chars: roll(list).map((p) => Q.CHARS[p.c].id), seed: Math.floor(Math.random() * 4294967296), log: [] };
  }
  const richOk = (g) => Array.isArray(g?.chars) && g.chars.length > 3 && g.chars.length < 9 && g.chars.every((id) => Q.CHARS.some((C) => C.id === id)) && Number.isFinite(g.seed) && Array.isArray(g.log) && g.log.every((x) => typeof x === 'string');
  // 等別人的時候沒碰手機，螢幕會自己關掉，一關就斷線：對局中請手機別關（不支援的瀏覽器就算了）
  let awake = null;
  const stayOn = () => { if (screen === 'rich' && !document.hidden) navigator.wakeLock?.request('screen').then((w) => { if (screen !== 'rich') return w.release(); awake?.release().catch(() => {}); awake = w; }).catch(() => {}); };
  document.addEventListener('visibilitychange', stayOn);
  const tab = (k, v) => { try { const old = sessionStorage.getItem(k); if (v) sessionStorage.setItem(k, v); else if (v === '') sessionStorage.removeItem(k); return old; } catch (e) { return null; } };   // 只跟著這個分頁的小記號
  // 誰的位子現在不是本人在玩（房主說了算）：lost 剛斷線，先等 HOLD 毫秒（暫離中的不用等）；net 還沒回來、left 離開，電腦接管；rest 按暫離、idle 沒動，電腦代打。p.idle：1 沒動、2 暫離
  const HOLD = 8000;
  let seatT = null;
  const seatOff = (p) => p.cpu ? '' : p.away ? p.away === 1 ? 'left' : Date.now() - p.away < HOLD ? p.idle === 2 ? 'rest' : 'lost' : 'net' : p.idle ? p.idle === 2 ? 'rest' : 'idle' : '';
  const seated = (p) => { if (p.bye || p.idle !== 2) p.idle = 0; p.away = p.bye = 0; };   // 接回來了。按了暫離的人可能只是手機自己重連，等他按「我回來了」才還他
  function richSeats() {
    if (!room?.host || !Q.rich || room.off) return;   // room.off：我自己斷線中，別人在不在我不知道，標示先不動
    const fresh = room.players.some((p) => p.away > 1 && Date.now() - p.away < HOLD);   // 要比算標示先看，不然剛好卡在第 8 秒就沒人再來改
    const off = Object.fromEntries(room.players.map((p) => [p.slot, seatOff(p)]).filter((x) => x[1]));
    Q.net.broadcast({ t: 'off', off }); Q.rich.off = off; Q.rich.news?.();
    clearTimeout(seatT); if (fresh) seatT = setTimeout(richSeats, 1000);
  }
  function richDown(why) { if (Q.rich && Q.rich.down !== why) { Q.rich.down = why; Q.rich.news?.(); } }   // 我自己的連線：'' 正常、cut 剛斷、me 我的網路、host 房主不在
  function richEnd(t) { const H = Q.rich; H.end = t; leaveRoom(); H.news?.(); }   // 這一局沒了：在棋盤上講清楚，讓他自己按離開，不要整個畫面突然不見
  function richOpen(g, seats = {}, me = 0) {
    const online = !!room, host = !room || room.host, box = $('#rich');
    const H = Q.rich = {
      game: g, me, online, host, code: room?.code, v: VER, over: false, vol: Q.vol, off: {}, down: '', end: '',
      seats: g.chars.map((_, i) => ({ n: typeof seats[i] === 'string' ? seats[i].slice(0, 12) : '' })),
      drives: (i) => { if (H.end) return false; if (!online) return i !== 0; const p = room?.players.find((x) => x.slot === i); return host && (!p || p.cpu || !room.off && ['net', 'left', 'rest'].includes(seatOff(p))); },   // 房主自己斷線時（room.off）不替別人下決定，等大家接回來
      nap(i, on) { on = +on; if (!host) return Q.net.send({ t: 'idle', on }); const p = online && room?.players.find((x) => x.slot === i); if (p && (p.idle || 0) !== on && !(on === 1 && p.idle === 2)) { p.idle = on; richSeats(); } },
      put(id) { g.log.push(id); if (online && room) Q.net.broadcast({ t: 'ra', n: g.log.length - 1, id }); keepTicket(); },
      send(id) { Q.net.send({ t: 'ra', n: g.log.length, id }); },
      sync() { if (Q.rich === H && online && !host && !H.down && !H.end && !H.over) Q.net.send({ t: 'rs', n: g.log.length, seed: g.seed }); },
      music: (fast) => Q.music.play('bgm/rich' + (fast ? 2 : 1) + '.mp3'),
      tap: () => Q.unlockAudio(),   // iPhone 接完電話聲音會停，要在手指碰到的當下叫醒
      ready() { frame.focus(); },
      done: (what) => setTimeout(() => {   // 等那頁的點擊處理完再拆掉它
        if (Q.rich !== H) return;
        if (H.end) what = 'home';
        if (what === 'again') return online ? hostStart() : startLocal(roll(localPlayers()));
        if (what === 'seat') { if (online) return hostToLobby(); act = 0; show('select'); return renderSelect(); }
        if (!host) keepTicket(); else if (!H.end) dropTicket();   // 被別的分頁接走的，憑證是那邊在用
        if (room) leaveRoom();
        show('title');
      }),
    };
    Q.chat.played(); st = null; loot = null; chap = null; clearTimeout(resultTimer); resultTimer = null;
    show('rich');
    if (!history.state?.battle) history.pushState({ battle: 1 }, '');   // 返回鍵先問要不要離開（見 popstate）
    const frame = document.createElement('iframe');
    frame.title = '星鴻大富翁';
    box.replaceChildren(frame);
    keepTicket(); tab('richIn', String(Date.now())); stayOn();
    richHtml().then((html) => { if (Q.rich === H) frame.srcdoc = html; }, () => {
      if (Q.rich === H) box.replaceChildren(el('div', 'panel center', el('p', '', '載入失敗，請檢查網路後再試一次。'), Object.assign(el('button', 'big', '回首頁'), { onclick: () => H.done('home') })));
    });
  }
  const fightLocal = (btn) => {
    const list = roll(localPlayers());
    const run = () => afterArt(btn, () => startLocal(list), noArt(selectedGame) ? [] : list.map((p) => p.c));
    if (selectedGame === 'pop') return loadPopAI().then(run, () => { const b = btn && $(btn); if (b) b.textContent = '載入失敗，再試一次'; });
    run();
  };   // 先抽「？」，只等上場的角色
  function startLocal(list) {
    mode = 'local';
    if (selectedGame === 'kart') { loot = null; return startChapter(list, 0, {}, '#btnFight'); }   // 不帶劇情寶物
    if (selectedGame === 'rich') return richOpen(richGame(list));
    cpus = Object.fromEntries(list.filter((p) => p.cpu).map((p) => [p.slot, aiNew(cfg.lv)]));
    begin(selectedGame === 'pop' ? Q.pop.newGame(list) : Q.newGame(list));
  }
  function begin(state, coop, chIn, popIn) {
    Q.chat.played();   // 累計玩過的人（每台裝置一次，chat.js 管）
    st = state; acc = 0; tick = 0; prevF = null; clearTimeout(resultTimer); resultTimer = null;
    watch.clear(); kartBeat = '';
    hudKey = ''; $('#hud').replaceChildren(); $('#gameText').hidden = true;   // 客戶端等第一張快照時不顯示上一局的 HUD
    const ch = state ? state.ch : chIn, intro = $('#bossIntro'), pop = !!state?.pop || ch === POP_CH || popIn === 1;
    if (ch === undefined && !(state ? state.coop : coop)) loot = null;
    battleMusic = pop ? 'pop' : ch === undefined ? ((state ? state.coop : coop) ? 'boss' : 'battle') :
      { boss: 'boss', kart: 'kart', puz: 'door' }[Q.CHAPTERS[ch]?.k] || 'battle';
    document.body.classList.toggle('kartOn',ch!==undefined && Q.CHAPTERS[ch].k==='kart');
    document.body.classList.toggle('popOn', pop);
    $('#popCanvas').hidden = $('#popHud').hidden = !pop;
    $('#graphicsWait').hidden = pop || !graphicsLost;
    if (pop) {
      Q.resetInput();
      loadPopAI().catch(() => {});
      Q.popView.start(state?.fighters || []);
    } else loadAI().catch(() => {});
    show('battle');   // 章節／合作關卡：開場字幕（重播動畫）
    if (!history.state?.battle) history.pushState({ battle: 1 }, '');   // 返回鍵先被這層吃掉（見 popstate），不會直接關掉遊戲
    const cIdx = ch ?? (state?.pop?.story ? POP_CH : undefined);   // 爆爆樂狀態不帶章節編號：劇情爆爆樂就是第三章
    intro.hidden = pop ? cIdx === undefined : !(state ? state.coop || ch !== undefined : coop || chIn !== undefined);   // 獨立爆爆樂不顯示
    if (!intro.hidden) {
      const C = Q.CHAPTERS[cIdx], sub = C ? Q.STORY.ch[cIdx] : '';
      if (C?.k === 'kart') intro.replaceChildren(el('b', '', C.startTitle));
      else if (!C) intro.replaceChildren('最終魔王　', el('b', '', '凱哥'));
      else intro.replaceChildren((C.k === 'boss' ? '最終魔王' : C.title) + '　', el('b', '', Q.STORY.chName[cIdx]), ...(sub ? [el('small', '', sub)] : []));
      intro.style.animation = 'none'; void intro.offsetWidth; intro.style.animation = '';
    }
    pzKey = '';
    goLandscape();   // 中途退出全螢幕的話，開打時再轉一次
  }

  // 12/11：手機一打開、第一次點畫面就全螢幕＋鎖橫向（選單、爆爆樂選單也是橫的），不用等開打。
  // ponytail: iPhone Safari 沒有鎖方向的 API，只能靠「請轉成橫向」提示；安裝成 App 的由 app.webmanifest 的 orientation 決定
  function goLandscape() {
    if (!Q.isTouch) return;
    const lock = () => { try { window.screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* 不支援 */ } };
    if (document.fullscreenElement) return lock();
    try { document.documentElement.requestFullscreen().then(lock, lock); } catch (e) { lock(); }
  }
  document.addEventListener('pointerup', goLandscape, { once: true });
  $('#rotate').addEventListener('click', goLandscape);   // 退出全螢幕後又直拿：點提示再轉一次

  // 首頁左下角：版本 = 網址上的 ?v=（每次部署都換，CI 檢查）；最後更新 = 首頁檔案的 Last-Modified（GitHub Pages 部署時間），都不用手動維護
  {
    const v = (($('script[src*="js/main.js"]') || {}).src || '').split('?v=')[1], d = new Date(document.lastModified);
    const p2 = (n) => String(n).padStart(2, '0');
    $('#buildInfo').textContent = `版本 ${v || '—'}　${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} 更新`;
  }

  // ===== 首頁人數：聊天室伺服器即時回報（線上連線數、累計玩過人數）；連不上就整行不顯示，不顯示假數字 =====
  Q.chat.onStat((o) => {
    $('#stats').hidden = !o;
    if (o) { $('#statOn').textContent = o.on; $('#statAll').textContent = o.all; }
  });

  // ===== 線上：房主 =====
  // 回到遊戲：房主保留斷線的人的位子 GRACE 毫秒；房主自己當掉 → 首頁「回到遊戲」用原房號、原密語重開，大家自動接回
  // 大富翁一局很久，整局都留著位子（RICH_KEEP），電腦先代打
  const GRACE = 180000, RICH_KEEP = 7200000;
  const TICKET = 'qsj.back';   // 回到遊戲的憑證：房主／客戶端／本機劇情章節，5 秒更新一次
  let rejoinT = null, tries = 0;   // tries：連續幾次沒接上
  function ticket() {
    try { const b = JSON.parse(Q.store.get(TICKET)); return b && !((b.rich || b.on) && b.v !== RULES) && Date.now() - b.t < (b.as === 'local' ? 1800000 : b.on ? RICH_KEEP : GRACE) ? b : null; } catch (e) { return null; }
  }
  function keepTicket() {
    let b = null;
    const on = Q.rich && !Q.rich.over ? 1 : 0;   // 大富翁打到一半
    if (room && room.code) {
      if (room.host) b = { as: 'host', on, relay: room.relay, code: room.code, k: room.k, max: room.max, game: room.game, recruit: room.recruit, keys: room.keys, c: room.players[0].c,
        resume: Q.rich ? (Q.rich.over ? null : { rich: Q.rich.game, seats: Q.rich.seats.map((x) => x.n) }) : chap && st && st.ch !== undefined ? chap : room.resume };
      else if (room.key) b = { as: 'guest', on, relay: room.relay, code: room.code, slot: room.you, key: room.key, game: room.game, c: (room.players.find((p) => p.slot === room.you) || {}).c };
    } else if (mode === 'local' && Q.rich) { if (Q.rich.over) return Q.store.del(TICKET); b = { as: 'local', rich: Q.rich.game, game: 'rich' };
    } else if (mode === 'local' && chap && screen === 'battle' && st && st.ch !== undefined && !st.over) b = { as: 'local', chap, game: selectedGame };
    if (b) Q.store.set(TICKET, JSON.stringify({ ...b, v: RULES, t: Date.now() }));   // v：大富翁規則改過，舊的動作清單不能接
  }
  function dropTicket() { Q.store.del(TICKET); clearTimeout(rejoinT); rejoinT = null; }
  setInterval(keepTicket, 5000);
  function goBack() {   // 首頁「回到遊戲」
    const b = ticket();
    if (!b) { $('#btnBack').hidden = true; return; }
    selectedGame = MODES[b.game] ? b.game : 'story';
    if (b.as === 'host') { show('online'); return hostRoom(b.max, b); }
    if (b.as === 'guest') { show('online'); $('#codeInput').value = b.code; return joinRoom(b.code); }
    if (b.rich) {
      if (!richOk(b.rich)) return dropTicket();
      mode = 'local'; cfg.vsCpu = true; cfg.n = 3; picks = [Q.CHARS.findIndex((C) => C.id === b.rich.chars[0]), Q.RND, Q.RND, Q.RND];
      return richOpen(b.rich);
    }
    startChapter(b.chap.team, b.chap.ch, b.chap.carry, null);
  }
  const freeSlot = () => [1, 2, 3, 4, 5, 6, 7].find((s) => !room.players.some((p) => p.slot === s));
  function hostRoom(max, back) {   // back：房主的回到遊戲憑證（原房號、密語、每個位子的密語、劇情進度）
    if (!back && !named) return askName(() => hostRoom(max));
    leaveRoom();
    room = { host: true, max: back ? back.max : max, you: 0, phase: 'lobby', game: back ? back.game : selectedGame, recruit: back ? back.recruit : undefined,
      keys: back ? back.keys : {}, resume: back ? back.resume : null, players: [{ slot: 0, c: back ? back.c : 0, inp: 0 }] };
    if (richOk(back?.resume?.rich)) (back.resume.seats || []).forEach((n, slot) => {   // 大富翁：原本的人先當成剛斷線，等他們自己接回來
      if (slot && n) room.players.push({ slot, nick: n, c: Q.CHARS.findIndex((C) => C.id === back.resume.rich.chars[slot]), inp: 0, away: Date.now() });
    });
    msg(back ? '重新開啟房間中…' : '建立房間中…');
    Q.net.host({
      ready(code, k) { room.code = code; room.k = k; room.relay = Q.net.onRelay() ? 1 : 0; act = 0; msg(''); if (richOk(room.resume?.rich)) return hostStart(); show('lobby'); renderLobby(); keepTicket(); },   // 大富翁直接接著玩，不用再按一次開始
      stay: () => !!Q.rich,
      link(ok) {
        if (!room) return;
        richDown(ok ? '' : 'me');
        if (!ok) { if (Q.rich) room.off ||= Date.now(); return; }
        if (Q.rich && room.off) for (const p of room.players) if (p.away >= room.off) p.away = Date.now();   // 我斷線以後才不見的：大家要重新接，再等他們一下。更早就不在的照舊由電腦代打
        room.off = 0; if (!Q.rich) return pushLobby();   // 斷線中已經按了回房間：大家還停在棋盤上，補叫他們回來
        Q.net.broadcast(room.startMsg); richSeats();   // 斷線那一刻寫的動作沒送出去：整份清單再給一次，大家只補少的
      },
      key: (slot) => room && room.keys[slot],
      back(slot, re) { if (re || room?.phase !== 'lobby') resync(slot); },
      join(c, re, name) {
        if (!room) return -1;
        if (re && Number.isInteger(re.slot) && re.slot > 0 && typeof re.key === 'string' && room.keys[re.slot] === re.key) {   // 原位子接回
          const p = room.players.find((x) => x.slot === re.slot);
          if (p && !p.cpu) { seated(p); p.inp = 0; renderLobby(); return re.slot; }
          if ((room.phase === 'lobby' || Q.rich && !p) && (p || room.players.length < room.max)) {   // 大富翁：房主重開房間先開局了，他晚一步也接得回來
            room.players = room.players.filter((x) => x !== p);
            const c = Number.isInteger(re.c) && re.c >= 0 && re.c <= Q.RND ? re.c : Q.CAST[re.slot % Q.CAST.length];
            room.players.push({ slot: re.slot, c: room.game === 'rich' && usedBy(room.players, null, c) ? freeChar(room.players) : c, inp: 0 });
            setTimeout(pushLobby, 50); renderLobby(); return re.slot;
          }
        }
        if (Q.rich && name) {   // 沒有憑證（LINE 閃退改用 Safari 開、清過資料）：用原本的名字進來，就接回他空著的位子
          const p = room.players.find((x) => x.away && Q.rich.seats[x.slot]?.n === name);
          if (p) { seated(p); room.keys[p.slot] = Math.random().toString(36).slice(2); return p.slot; }
        }
        if (room.phase !== 'lobby') return -1;
        if (room.players.length >= room.max) {    // 滿了但有電腦：真人優先，讓出一台電腦的位子
          const bot = [...room.players].reverse().find((p) => p.cpu);
          if (!bot) return -1;
          room.players = room.players.filter((p) => p !== bot);
        }
        const slot = freeSlot();
        room.players.push({ slot, c: room.game === 'rich' ? freeChar(room.players) : Q.CAST[slot % Q.CAST.length], inp: 0 });
        room.keys[slot] = Math.random().toString(36).slice(2);   // 這個位子的密語：斷線後憑它接回
        setTimeout(pushLobby, 50); renderLobby();
        return slot;
      },
      data(slot, m) {
        const p = room && room.players.find((x) => x.slot === slot);
        if (!p) return;
        if (m.t === 'bye') { p.bye = 1; return; }   // 自己按離開：斷線時不保留位子
        if (m.t === 'popReady' && m.v === POP_VERSION) {
          p.popReady = true; p.chaos = m.chaos; p.rich = m.rich; renderLobby();
        }
        if (m.t === 'in') {
          const bits = m.b | 0;
          if (mode === 'host' && st?.pop) {
            const press = (Number.isInteger(m.p) ? m.p : bits & ~p.inp) & Q.pop.inputMask;
            p.popPress = Q.pop.latch(p.popPress || 0, press);
          }
          p.inp = bits; p.inpT = performance.now();
        }
        if (m.t === 'ra') Q.rich?.ask?.(slot, m);   // 大富翁：party-ui.js 核對
        if (m.t === 'rs' && Q.rich && (m.seed !== Q.rich.game.seed || m.n !== Q.rich.game.log.length)) resync(slot);
        if (m.t === 'idle' && Q.rich) Q.rich.nap(slot, m.on === 1 || m.on === 2 ? m.on : 0);
        if (m.t === 'tk') (Q.rich || Q.LobbyTalk)?.hear?.(slot, m);   // 聊天、語音（party-talk.js）
        if (m.t === 'take' && loot && screen === 'loot') takeItem(slot, m.item);
        if (m.t === 'pz' && st && mode === 'host' && st.puz) { if (m.k === -1) Q.puzNext(st, slot); else Q.puzChoose(st, slot, m.k); }   // k = -1：點對話框繼續。驗證在 puzChoose
        if (m.t === 'me') { const s = (v, k) => typeof v === 'string' ? v.trim().slice(0, k) : ''; p.nick = s(m.n, 12); p.tt = s(m.tt, 8); pushLobby(); renderLobby(); }
        if (m.t === 'pick' && room.phase === 'lobby' && Number.isInteger(m.c) && m.c >= 0 && m.c <= Q.RND && m.c !== p.c) {
          if (room.game === 'rich') claim(room.players, p, m.c); else p.c = m.c;   // 沒選到也要回一次大廳，讓他的畫面改回來
          pushLobby(); renderLobby();
        }
      },
      leave(slot) {
        if (!room) return;
        const p = room.players.find((x) => x.slot === slot);
        if (p && Q.rich) { p.away = p.bye ? 1 : Date.now(); return richSeats(); }   // 大富翁：等一下沒回來就由電腦代打。位子整局都留著，自己按離開的也能回來
        if (p && room.phase !== 'lobby' && !p.bye) {   // 對戰中斷線（接電話、切 App、閃退）：先留位子，GRACE 內回來接著玩
          p.away = Date.now(); p.inp = 0;
          setTimeout(() => { if (room && room.players.includes(p) && p.away && Date.now() - p.away >= GRACE - 100) dropPlayer(slot); }, GRACE);
          return;
        }
        dropPlayer(slot);
      },
      error(t) { if (Q.rich) return richEnd(t); leaveRoom(); show('online'); msg(t); },
    }, back && { code: back.code, k: back.k, relay: back.relay });
  }
  function dropPlayer(slot) {   // 真的離隊：從房間、這場、挑寶物順序拿掉
    if (!room) return;
    room.players = room.players.filter((p) => p.slot !== slot);
    if (st && mode === 'host' && !st.over) Q.removeSlot(st, slot);
    if (loot && screen === 'loot' && !loot.taken[slot] && loot.order.includes(slot)) { loot.order = loot.order.filter((s) => s !== slot); pushLoot(); renderLoot(); }   // 挑寶物時離開：跳過他，不然卡住
    pushLobby(); renderLobby(); Q.rich?.poke?.();
  }
  function resync(slot) {   // 回到遊戲的人：補送現在進行到哪（開打訊息、最新畫面、寶物、反轉台詞、劇情過場）
    if (!room) return;
    if (room.phase === 'lobby') return pushLobby();
    const to = (m) => Q.net.sendTo(slot, m);
    if (room.startMsg) to(room.startMsg);
    if (Q.rich) richSeats();
    if (st) to(`{"t":"s","st":${Q.snapshot(st)},"ev":[]}`);
    if (loot) to({ t: 'loot', loot });
    if (screen === 'twist') { to({ t: 'twist', n: tw.people }); to({ t: 'twI', i: tw.i }); }
    if (ks) {
      to({ t: 'ks', s: ks.s, k: 'start', n: ks.n });
      if (ks.i >= 0) to({ t: 'ks', s: ks.s, k: ks.typing ? 'line' : 'full', i: ks.i });
      if (ks.end) to({ t: 'ks', s: ks.s, k: 'end' });
    }
  }
  const NAMES = () => Q.CHARS.map((_, i) => Q.nameOf(i));   // 舊版客戶端（快取）要有 names 才肯進大廳，照送
    const lobbyMsg = () => ({ t: 'lobby', max: room.max, code: room.code, names: NAMES(), map: cfg.map, recruit: room.recruit ? 1 : 0,
    game: room.game, ...(room.game === 'kart' ? { chaos: 1 } : {}),
    players: room.players.map((p) => ({ slot: p.slot, c: p.c, cpu: !!p.cpu, ...(p.slot === 0 ? Q.prof.badge() : { n: p.nick, tt: p.tt }) })) });   // n／tt：暱稱與裝備稱號；chaos／car：混亂版房才有（舊版客戶端不認得，會略過）
  function pushLobby() { if (room && room.host && room.phase === 'lobby') Q.net.broadcast(lobbyMsg()); }
  function hostStart() {
    if (Q.rich) room.players = room.players.filter((p) => !p.bye);   // 再來一局：自己離開的人就不等了
    if (room.players.length < 2 && room.game !== 'rich') return hostToLobby();   // 只剩自己一個人：回大廳（否則永遠分不出勝負）；大富翁有電腦補位
    const pop = room.game === 'pop';
    if (sideGame(room.game) && !popCompat()) return hostToLobby();
    if (room.game === 'kart') { mode = 'host'; loot = null; return startChapter(roll(room.players.map((p) => ({ slot: p.slot, c: p.c, cpu: !!p.cpu }))), 0, {}, '#btnStart'); }
    if (room.game === 'rich') {
      const back = room.resume?.rich, g = richOk(back) ? back : richGame(room.players.map((p) => ({ slot: p.slot, c: p.c, cpu: !!p.cpu }))), seats = { ...room.resume?.seats, ...seatNames() };   // 房主重開時還沒接回來的人，沿用原本的名字
      room.resume = null; room.phase = 'battle'; mode = 'host';
      for (const p of room.players) if (!Q.rich || p.idle !== 2) p.idle = 0;   // 再來一局：還在暫離的人照舊由電腦代打
      Q.net.broadcast(room.startMsg = { t: 'start', names: NAMES(), map: cfg.map, rich: g, seats, v: RULES });   // rich 是同一個物件：有人接回來時送出去的就是最新的清單
      richOpen(g, seats); return richSeats();
    }
    if (pop && !Q.popAI) return loadPopAI().then(hostStart, () => { $('#lobbyWait').textContent = '爆爆樂電腦模組載入失敗，請再試一次。'; });
    room.phase = 'battle'; mode = 'host'; pendingEv = [];
    for (const p of room.players) { p.inp = p.popPress = 0; p.inpT = 0; }
    Q.net.broadcast(room.startMsg = { t: 'start', names: NAMES(), seats: Q.nicks = seatNames(), map: cfg.map, ...(pop ? { pop: 1 } : {}) });
    cpus = Object.fromEntries(room.players.filter((p) => p.cpu).map((p) => [p.slot, aiNew(cfg.lv)]));
    const list = roll(room.players.map((p) => ({ slot: p.slot, c: p.c, cpu: p.cpu })));
    begin(pop ? Q.pop.newGame(list) : Q.newGame(list));   // 複本才抽：回大廳還是「？」，下一局重抽
  }
  function addCpu() {
    if (!room || !room.host || room.phase !== 'lobby' || room.players.length >= room.max) return;
    const slot = freeSlot();
    room.players.push({ slot, c: freeChar(room.players), inp: 0, cpu: true }); act = slot;   // 加完直接輪到幫它選角色
    pushLobby(); renderLobby(); $('#players .act')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  function delCpu(slot) {
    const bot = room && room.players.find((p) => p.cpu && p.slot === slot);
    if (!bot) return;
    room.players = room.players.filter((p) => p !== bot);
    pushLobby(); renderLobby();
  }
  function hostToLobby() {
    for (const p of room.players.filter((x) => x.away)) dropPlayer(p.slot);   // 斷線還沒回來的人：回大廳就先拿掉（之後回來照樣接回大廳）
    room.phase = 'lobby'; room.startMsg = null; mode = null; st = null; pushLobby(); show('lobby'); renderLobby();
  }

  // ===== 線上：加入 =====
  function joinRoom(code) {
    if (!/^\d{4}$/.test(code)) return msg('請輸入 4 位數房號');
    const b = ticket(), re = b && b.as === 'guest' && b.code === code ? { slot: b.slot, key: b.key, c: b.c } : null, relay = !!re && b.relay === 1;
    if (!re && !named) return askName(() => joinRoom(code));
    leaveRoom();
    room = { host: false, code, you: -1, phase: 'lobby', players: [], game: re && MODES[b.game] ? b.game : undefined };   // 比賽中接回收不到大廳訊息：遊戲種類沿用憑證，不然會當成劇情
    msg(re ? '回到遊戲中…' : '連線中…');
    const again = (go) => { clearTimeout(rejoinT); rejoinT = setTimeout(() => { rejoinT = null; go(); }, tries++ ? tries > 20 ? 10000 : 3000 : 500); };
    const retry = (t, why) => {   // 回到遊戲：房主可能也在重開房間，憑證還有效就一直試
      if (room?.key && (Q.rich || screen === 'lobby')) {   // 在大廳、在大富翁的棋盤上：畫面留著，背後慢慢接
        Q.net.close(); richDown(why || (tries ? 'me' : 'cut')); if (!Q.rich) $('#lobbyWait').textContent = '連線中斷，重新連線中…';
        return again(dial);
      }
      leaveRoom(); show('online');
      if (!ticket()) { msg(t); return; }
      msg(why === 'host' ? '房主不在線上，等他回來就會接回去…（按返回可以先離開）' : '連線中斷，重新連線中…（按返回可放棄）'); again(() => joinRoom(code));
    };
    const dial = () => Q.net.join(code, {
      relay: relay || room.relay,
      hello: () => ({ t: 'hi', re: room?.key ? { slot: room.you, key: room.key, c: room.players.find((p) => p.slot === room.you)?.c } : re, n: Q.prof.badge().n }),
      data(m) {
        if (!room) return;
        if (m.t === 'you') {
          const was = room.key; tries = 0;
          room.you = m.slot; room.relay = Q.net.onRelay() ? 1 : 0; if (typeof m.key === 'string') { room.key = m.key; keepTicket(); } Q.net.send({ t: 'popReady', v: POP_VERSION, unlocked: true, chaos: Q.chaos.V, rich: RULES });
          if (was) { room.meSent = 0; richDown(''); setTimeout(() => (Q.rich || Q.LobbyTalk)?.hi?.(), 800); }   // 畫面還在、只是重新接上：麥克風也重新跟大家接
        }
        if (m.t === 'moved') { if (Q.rich) return richEnd('這一局已經在另一個分頁接著玩了'); leaveRoom(); show('online'); return msg('這個房間已經在另一個分頁開著了'); }
        if (m.t === 'bye') { dropTicket(); if (Q.rich) return richEnd('房主離開了，這一局結束'); leaveRoom(); show('online'); msg('房主關閉了房間'); return; }
        if (m.t === 'full') { dropTicket(); if (Q.rich) return richEnd('這一局已經結束，接不回去了'); leaveRoom(); show('online'); return msg(re ? '那一場已經結束了' : '房間已滿或已經開打。原本就在這一局的人，用原本的名字進來就能接回位子'); }
        if (m.t === 'lobby' && Array.isArray(m.players) && Array.isArray(m.names)) {
          Object.assign(room, { phase: 'lobby', players: m.players, max: m.max, recruit: !!m.recruit, game: MODES[m.game] ? m.game : 'story', chaos: m.chaos === 1 });
          mode = null; st = null; msg('');
          if (Q.okMap(m.map)) { room.map = m.map; Q.setMap(m.map); }   // 地圖以房主為準
          if (!room.meSent) { room.meSent = 1; Q.net.send({ t: 'me', ...Q.prof.badge() }); }   // 只送一次：房主收到後會再廣播 lobby
          show('lobby'); renderLobby();
        }
        if (m.t === 'start' && m.rich) {
          if (!richOk(m.rich)) return;
          if (m.v !== RULES) { dropTicket(); leaveRoom(); show('online'); return msg('遊戲剛更新，跟房主的版本不一樣，這一局接不回去。電腦會幫你打完'); }   // 規則不同會算得不一樣
          room.phase = 'battle'; mode = 'client';
          const old = Q.rich?.game;
          if (old && old.seed === m.rich.seed && old.log.every((x, i) => x === m.rich.log[i])) { old.log.push(...m.rich.log.slice(old.log.length)); return Q.rich.poke?.(); }   // 漏了幾步：補上就好
          return richOpen(m.rich, m.seats || {}, room.you);
        }
        if (m.t === 'ra' && Q.rich && typeof m.id === 'string') {
          const log = Q.rich.game.log;
          if (m.n === log.length) { log.push(m.id); Q.rich.poke?.(); } else if (m.n > log.length) Q.net.send({ t: 'rs' });
          return;
        }
        if (m.t === 'off' && Q.rich && m.off && typeof m.off === 'object') { Q.rich.off = m.off; return Q.rich.news?.(); }
        if (m.t === 'tk') return (Q.rich || Q.LobbyTalk)?.hear?.(0, m);
        if (m.t === 'start') {
          if (Q.okMap(m.map)) Q.setMap(m.map);
          room.phase = 'battle'; mode = 'client'; snaps = []; lastBits = -1; Q.nicks = m.seats || {};
          if (Q.CHAPTERS[m.ch]?.k === 'boss') Q.charArt(Q.KAI);   // 客戶端：魔王戰的凱哥（大廳沒先載到時）
          begin(null, !!m.coop, Number.isInteger(m.ch) && Q.CHAPTERS[m.ch] ? m.ch : undefined, m.pop);
          if (m.pop === 1 || m.ch === POP_CH) Q.popView.preload(room.players);
        }
        if (m.t === 'loot' && mode === 'client' && ['battle', 'result', 'loot'].includes(screen) &&
            m.loot && Array.isArray(m.loot.order) && Array.isArray(m.loot.team) && m.loot.taken) {
          const result = resultState();
          if (Q.canClaimMatchLoot(result)) {
            loot = m.loot; if (screen !== 'loot') show('loot'); renderLoot();
          } else if (canContinueWithoutLoot(result) && !m.loot.order.length) loot = m.loot;
        }
        if (m.t === 'twist' && mode === 'client' && Number.isInteger(m.n) && loot &&
            (screen === 'loot' || (['battle', 'result'].includes(screen) && canContinueWithoutLoot(resultState())))) twist(m.n);
        if (m.t === 'twI' && mode === 'client' && Number.isInteger(m.i) && m.i >= 0 && m.i <= tw.lines.length && ['twist', 'loot', 'battle', 'result'].includes(screen)) twShow(m.i);
        if (m.t === 'twLine' && mode === 'client' && screen === 'twist' && typeof m.line === 'string') kaiSay(m.line.slice(0, 64));
        if (m.t === 'ks' && mode === 'client' && ['battle', 'result'].includes(screen) && ['kart', 'stage', 'end'].includes(m.s)) {   // 劇情過場：照房主的進度播
          if (!ks || ks.s !== m.s) { if (ks) ksStop(); ksStart(m.s, m.n === 1 ? 1 : 2); }   // 漏收開場訊息也從這句接上
          if ((m.k === 'line' || m.k === 'full') && Number.isInteger(m.i) && ks.i !== m.i) ksLine(m.i);
          if (m.k === 'full' && ks.i === m.i) ksTyped();   // 房主這句已整句出來（打完或點快進）：客戶端同步整句
          else if (m.k === 'end') ksEnd();
          else if (m.k === 'done') { ksEnd(); ksDone(); }
        }
        if (m.t === 's' && mode === 'client' && m.st && Array.isArray(m.ev)) {
          snaps.push({ t: performance.now(), st: m.st }); if (snaps.length > 2) snaps.shift();
          if (!graphicsLost) for (const e of m.ev) (m.st.pop ? Q.popView.event : Q.fx)(e);
          for (const e of m.ev) Q.prof.ev(e, m.st, room ? room.you : 0);   // 成就追蹤：畫面中斷時照樣記
        }
      },
      close(why) { if (room) retry('與房主的連線中斷了', why); },
      error(t, why) { if (re || room?.key) retry(t, why); else { leaveRoom(); show('online'); msg(t); } },
      status(t) { if (room && room.you < 0) msg(t); },
    });
    dial();
  }
  function leaveRoom() {   // 自己離開先講一聲 bye：對方馬上放掉位子，不用等斷線保留時間
    Q.LobbyTalk?.stop?.();
    if (room && (room.host || room.you >= 0)) (room.host ? Q.net.broadcast : Q.net.send)({ t: 'bye' });
    Q.net.close(); room = null; mode = null; st = null; snaps = []; clearTimeout(rejoinT); rejoinT = null;
    clearTimeout(resultTimer); resultTimer = null; Q.setMap(cfg.map);   // 離開別人的房間：換回自己的地圖
  }

  function renderLobby() {
    if (!room || screen !== 'lobby') return;
    if (!noArt(room.game)) Q.artFor([...room.players.map((p) => p.c), ...(room.game === 'story' || room.recruit ? [Q.KAI] : [])]);   // 等人時先下載房裡角色的對戰圖（有人選「？」就全載；劇情、找隊友會打到凱哥）
    $('#roomCode').textContent = room.code || '----';
    const pop = room.game === 'pop', rich = room.game === 'rich', side = sideGame(room.game), needUpdate = (side || room.recruit) && !popCompat();
    $('#lobby').classList.toggle('pop-lobby', pop);
    $('#lobby').classList.toggle('rich-lobby', rich);
    $('#lobby .rich-guide').hidden = !rich;
    if (rich) richPickStyle();
    $('#roomMode').textContent = room.recruit ? '找真人隊友：一起闖神秘關卡（最多 4 人）' :
      `${MODES[room.game].name}（${room.max === 2 && !side ? '1v1' : `最多 ${room.max} 人`}）`;
    $('#btnShare').hidden = !room.host || !location.protocol.startsWith('http');
    const url = Q.mobile.roomUrl(room.code);
    const qr = $('#qr');
    if (room.host && location.protocol.startsWith('http') && window.qrcode && qr.dataset.code !== room.code) {
      const q = qrcode(0, 'M'); q.addData(url); q.make(); qr.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0 }); qr.dataset.code = room.code;
    } else if (room.host && location.protocol.startsWith('http') && !window.qrcode) Q.vendor('qrcode-generator-1.4.4.js', 'qrcode').then(renderLobby, () => {});   // 首頁不載 QR 套件：第一次開房才下載，到了再補畫
    qr.hidden = !room.host || !location.protocol.startsWith('http');
    // 房主可以幫自己和電腦選角（點電腦的卡片切換）；其他人只選自己
    const list = room.players.map((p) => ({ ...p, you: p.slot === room.you, ...(!room.host ? {} : p.slot === 0 ? Q.prof.badge() : { n: p.nick, tt: p.tt }) })), me = list.find((p) => p.you);
    if (!room.host || !list.some((p) => p.slot === act && (p.you || p.cpu))) act = room.you;
    const cur = list.find((p) => p.slot === act) || me;
    slotCards($('#players'), list, cur, !room.host ? {} : {
      pick: (p, test) => (test ? p.you || p.cpu : ((act = p.slot), renderLobby())),
      del: (p, test) => (test ? p.cpu : delCpu(p.slot)),
      add: room.players.length < room.max ? addCpu : null,
    });
    kitOf(room.game)($('#kitL'), cur ? cur.c : -1);
    renderFighterStage($('#lobbyFighter'), cur ? cur.c : -1, room.game);
    roster($('#lobbyPick'), list, cur, (i) => {
      if (!room || !cur) return;
      const p = room.players.find((x) => x.slot === cur.slot);
      if (!rich) p.c = i; else if (!claim(room.players, p, i)) return;
      if (room.host) pushLobby(); else Q.net.send({ t: 'pick', c: i });
      renderLobby();
    }, undefined, rich && ((i) => usedBy(list, cur, i)) || undefined);
    $('#btnStart').hidden = !room.host;
    $('#btnStart').disabled = needUpdate || (!room.recruit && room.players.length < 2);
    $('#btnStart').textContent = room.recruit ? '出發！' : rich ? '開始！' : '開始對戰';
    $('#btnLeave').textContent = room.recruit && room.host ? '不找了，回去選' : '離開房間';
    $('.mapRow').hidden = !!room.recruit || side;
    $('#cpuCtl').hidden = rich || !room.host || !room.players.some((p) => p.cpu);
    if (room.host) chips($('#optLvL'), lvOpts, cfg.lv, (v) => { cfg.lv = v; renderLobby(); });
    mapPick($('#optMapL'), room.host ? cfg.map : room.map ?? 0, room.host ? (i) => { pickMap(i); pushLobby(); renderLobby(); } : null);
    const n = room.players.length;
    $('#lobbyWait').textContent = needUpdate ? popUpdateText()
      : !room.host ? (room.recruit ? `等房主出發，一起闖${Q.STORY.anon}的關卡…` : '等待房主開始…')
      : n < 2 ? '傳完請回到這裡，別人才加得進來' : room.recruit ? '人到齊就按「出發！」'
      : cur?.cpu ? `正在幫「${Q.label(cur)}」選角色，點下面的人就換`
      : rich ? (list.some((p) => p.cpu) ? '點最下面的電腦，可以幫它選角色' : n < 4 ? '可以開始了，空位由電腦補上' : '') : n >= room.max && room.players.some((p) => p.cpu) ? '有人加入時會自動換掉一台電腦' : '';
    renderInvite();
    talkLib().then(() => Q.LobbyTalk(screen === 'lobby' && room), () => {});
  }

  // ===== 結算 =====
  const resultState = () => mode === 'client' ? snaps[snaps.length - 1]?.st : st;
  const isMultiplayer = () => mode === 'host' || mode === 'client' || (mode === 'local' && !cfg.vsCpu);
  const canContinueWithoutLoot = (s) => storyOn() && isMultiplayer() && Q.isFinishedBrawl(s) && !Q.canClaimMatchLoot(s);
  const canLoot = (s) => storyOn() && Q.canClaimMatchLoot(s);   // 星鴻快打：打完不領獎、不接劇情
  const storyClear = (s) => !!s?.coop && s.winTeam === 0 && Q.CHAPTERS[s.ch]?.k === 'boss';   // 劇情最終章打贏魔王
  function showPopResult(s) {
    $('#result').classList.add('pop-result');
    const story = s.pop.story, won = s.winTeam === 0, proceed = story && won;
    const winner = s.fighters.find((f) => f.slot === s.winner);
    Q.sfx(won || winner ? 'win' : 'ko');
    $('#winner').replaceChildren(winner ? Q.bodyEl(winner.c, 'cheer', 136) : el('div', 'pop-result-mark', story && !won ? '○' : '✦'));
    $('#winText').textContent = story ? (won ? Q.STORY.popClear.title : Q.STORY.popLose) :
      winner ? `${Q.tag(winner)} 獲勝！` : '平手！';
    const rank = story ? s.fighters.filter((f) => !f.gone) : Q.pop.ranks(s);
    $('#rankList').replaceChildren(...rank.map((f) => {
      const row = el('li', '', `${Q.tag(f)}・${f.out ? '淘汰' : f.trapped ? '受困' : '存活'} · ${f.kos} 擊破 · ${f.boxes} 破箱 · ${f.items} 道具`);
      row.style.setProperty('--pc', Q.PCOLORS[f.slot]);
      return row;
    }));
    $('#resLine').textContent = story && won ? Q.STORY.popClear.line.replace('{n}', Q.pop.TUNE.supply) : '';
    $('#btnLoot').hidden = $('#btnLootH').hidden = true;
    $('#btnStoryLocal').hidden = $('#btnStoryHost').hidden = !proceed;
    $('#btnStoryLocal').textContent = $('#btnStoryHost').textContent = Q.STORY.popClear.btn;
    for (const b of ['#btnAgain', '#btnHostAgain']) {
      $(b).hidden = proceed;
      $(b).classList.add('big');
      $(b).textContent = story ? '重試本關' : '再戰・新地圖';
    }
    $('#btnRepick').hidden = $('#btnHostLobby').hidden = story;
    $('#resClientWait').textContent = proceed ? `等待房主前往挑戰${Q.STORY.anon}…` : '等待房主決定下一步…';
    $('#resLocal').hidden = mode !== 'local';
    $('#resHost').hidden = mode !== 'host';
    $('#resClient').hidden = mode !== 'client';
    show('result');
    if (proceed) new Image().src = Q.SCENE_PIC.stage.img + '?v=' + ASSET_VER;   // 按「前往挑戰」才演魔王宣戰：先載好剪影圖
  }
  function showResult() {
    const s = resultState();
    if (mode === 'host') pushBattleState();
    if (!ks) Q.music.play('menu');
    if (s.pop) return showPopResult(s);
    $('#result').classList.remove('pop-result');
    $('#btnRepick').hidden = $('#btnHostLobby').hidden = $('#btnAgain').hidden = $('#btnHostAgain').hidden = false;
    $('#btnStoryLocal').textContent = $('#btnStoryHost').textContent = '前往下一關';
    if (s.coop) {   // 合作關卡：只分成功／失敗，列出隊員和帶的寶物；打贏就解鎖凱哥（存在這台裝置）
      const won = s.winTeam === 0, first = won && !Q.kaiOpen();
      if (won) Q.store.set('qsj.kai', '1');
      Q.sfx(won ? 'win' : 'ko');
      $('#winner').replaceChildren(won ? Q.headEl(Q.KAI, 128, 'cry') : Q.bodyEl(Q.KAI, 'cheer', 192));
      $('#winText').textContent = won ? '挑戰成功！' : '挑戰失敗…';
      $('#rankList').replaceChildren(...s.fighters.filter((f) => !f.boss && f.of === undefined).map((f) => {
        const li = document.createElement('li'); li.style.setProperty('--pc', Q.PCOLORS[f.slot]);
        li.textContent = Q.tag(f) + (f.item ? `　${Q.ITEMS[f.item].n}` : ''); return li;
      }));
      $('#resLine').textContent = (won ? Q.STORY.clear : `凱哥：「${Q.STORY.lose}」`) + (first ? '　★ 解鎖：角色凱哥' : '');
    } else if (s.kart) {   // 玩命關頭：依抵達順序（沒跑完的照結束時的名次）
      const rank = [...s.fighters].sort((a, b) => a.place - b.place), w = rank[0], who = (f) => f.cpu ? `電腦 ${Q.nameOf(f.c)}` : Q.tag(f);
      Q.sfx('win');
      $('#winner').replaceChildren(Q.bodyEl(w.c, 'cheer', 192));
      $('#winText').textContent = `${who(w)} 第一名！`;
      $('#rankList').replaceChildren(...rank.map((f, i) => {
        const li = document.createElement('li'); li.style.setProperty('--pc', Q.PCOLORS[f.slot] || '#888');
        li.textContent = `第 ${i + 1} 名　${who(f)}`; return li;
      }));
      $('#resLine').textContent = '';
    } else {
      const rank = Q.ranking(s), w = rank[0];
      Q.sfx('win');
      $('#winner').replaceChildren(s.winner >= 0 ? Q.bodyEl(w.c, 'cheer', 192) : Q.headEl(w.c, 128, 'cry'));
      $('#winText').textContent = s.winner >= 0 ? `${Q.tag(w)} 獲勝！` : '平手！';
      let no = 0;   // 同一格被打出場（平手）的人名次相同
      $('#rankList').replaceChildren(...rank.map((f, i) => {
        const p = rank[i - 1];
        if (!(p && f.slot !== s.winner && p.slot !== s.winner && p.out && f.out && p.outT === f.outT)) no = i + 1;
        const li = document.createElement('li'); li.style.setProperty('--pc', Q.PCOLORS[f.slot]);
        li.textContent = `第 ${no} 名　${Q.tag(f)}`; return li;
      }));
      $('#resLine').textContent = '';
    }
    const story = !!s.coop || s.ch !== undefined, canClaim = canLoot(s), canContinue = canContinueWithoutLoot(s);
    $('#btnLoot').hidden = $('#btnLootH').hidden = !canClaim;
    $('#btnLoot').textContent = $('#btnLootH').textContent = isMultiplayer() ? '領獎並前往下一關' : '領取獎勵';
    $('#btnStoryLocal').hidden = $('#btnStoryHost').hidden = !canContinue;
    $('#resClientWait').textContent = canClaim ? '等待房主開啟獎勵，挑完會接續下一關…'
      : canContinue ? '等待房主前往下一關…' : '等待房主決定下一步…';
    $('#btnAgain').textContent = $('#btnHostAgain').textContent = s.kart ? '再跑一次' : story ? '再挑戰一次' : '再來一局';
    for (const b of ['#btnAgain', '#btnHostAgain']) $(b).classList.toggle('big', !(canClaim || canContinue));
    $('#resLocal').hidden = mode !== 'local';
    $('#resHost').hidden = mode !== 'host';
    $('#resClient').hidden = mode !== 'client';
    show('result');
  }

  // ===== 大亂鬥獎勵：真人勝出後，真人依名次輪流挑一件（電腦不佔名額） =====
  // loot = { order: [slot…], taken: { slot: item }, grade, team: [{ slot, c, cpu }] }；線上由房主決定、廣播給大家
  let loot = null, chap = null;   // chap = { team, ch, carry }：目前章節、隊伍、進這章時的血量（重來這章用）
  function makeLoot(s) {
    const people = Q.ranking(s).filter((f) => !f.cpu && !f.gone &&
      (mode !== 'host' || room.players.some((p) => p.slot === f.slot)));
    const order = Q.canClaimMatchLoot(s) ? people.map((f) => f.slot) : [];
    return { order, taken: {}, grade: order.length === 1 ? 'S' : null,
      team: s.fighters.filter((f) => f.of === undefined && (f.cpu || people.includes(f)))
        .map((f) => ({ slot: f.slot, c: f.c, cpu: f.cpu })) };
  }
  function startLoot() {
    if (screen !== 'result' || (mode !== 'local' && (mode !== 'host' || !room)) || !canLoot(st)) return;
    loot = makeLoot(st);
    if (mode === 'host') pushLoot();
    show('loot'); renderLoot();
  }
  function continueWithoutLoot() {
    if (screen !== 'result' || mode === 'client' || !canContinueWithoutLoot(st) || twistTimer !== null) return;
    loot = makeLoot(st);
    pushLoot();
    twist();
  }
  const lootTurn = () => loot.order.find((s) => !loot.taken[s]);
  function renderLoot() {
    if (!loot || screen !== 'loot') return;
    const turn = lootTurn(), who = (s) => Q.label({ slot: s }), you = mode === 'host' || mode === 'client' ? room && room.you : turn;
    const mine = turn !== undefined && turn === you;   // 本機：輪到誰就誰按；線上：只有輪到的人能點
    $('#lootHint').textContent = turn === undefined ? '獎勵都分好了！'
      : loot.grade ? `評級 ${loot.grade}！挑一件帶走`
      : `第 ${loot.order.indexOf(turn) + 1} 名 ${who(turn)} 挑` + (mine || mode === 'local' ? '' : '（等他挑）');
    $('#lootCards').replaceChildren(...Q.ITEM_KEYS.map((k) => {
      const I = Q.ITEMS[k], owner = Object.keys(loot.taken).find((s) => loot.taken[s] === k);
      const img = new Image(128, 128); img.src = I.img; img.alt = '';
      const b = el('button', 'item', img, el('span', '', el('b', '', I.n), el('small', '', I.d)));
      if (owner !== undefined) { const t = el('em', '', who(+owner)); t.style.setProperty('--pc', Q.PCOLORS[owner]); b.append(t); }
      b.disabled = owner !== undefined || !mine;
      b.setAttribute('aria-label', `${I.n}：${I.d}` + (owner !== undefined ? `（${who(+owner)} 拿走了）` : ''));
      b.onclick = () => takeItem(turn, k);
      return b;
    }));
    $('#btnLootDone').hidden = turn !== undefined || mode === 'client' || isMultiplayer();
    if (turn === undefined && mode !== 'client') {
      if (isMultiplayer()) twist();
      else $('#btnLootDone').focus({ preventScroll: true });
    }
  }
  function takeItem(slot, k) {   // 本機直接拿；線上：客戶端送給房主，房主驗證輪到他、東西還在才算
    if (screen !== 'loot' || !loot || slot === undefined || lootTurn() !== slot ||
        !Q.ITEMS[k] || Object.values(loot.taken).includes(k)) return;
    if (mode === 'client') {
      if (slot === room?.you) Q.net.send({ t: 'take', item: k });
      return;
    }
    loot.taken[slot] = k; Q.sfx('pick');
    if (mode === 'host') pushLoot();
    renderLoot();
  }
  function pushLoot() { if (mode === 'host' && room) Q.net.broadcast({ t: 'loot', loot }); }

  // ===== 劇情過場（只在劇情模式）：Q.STORY.kart 紅門／stage 魔王宣戰／end 結局三幕 =====
  // 全螢幕 16:9 圖＋下方對話框逐字顯示。房主／本機推進：點一下＝還在打字就整句出來、打完就下一句；不自動往下講；可跳過
  // 房主廣播 {t:'ks', s, k, i, n} 給客戶端照播，客戶端點一下只把自己畫面的字打完（進度跟房主走）。
  // 演完：kart → 第二章、stage → 魔王戰、end → 定格 → 房主／本機按「繼續」→ 通關結算（廣播 done）
  const SC = Q.STORY, ksSeen = new WeakMap();   // st → 這場演過的過場（同一場只演一次；重試是新的一場）
  const ksLead = () => mode !== 'client';
  const ksSend = (k, x = {}) => { if (mode === 'host') Q.net.broadcast({ t: 'ks', s: ks.s, k, ...x }); };
  const ksTimers = () => { clearTimeout(ks.t); clearInterval(ks.ty); };
  const ksN = (s) => s ? s.fighters.filter((f) => f.team === 0 && !f.boss && f.of === undefined && !f.gone).length : 1;   // 隊伍人數（台詞「你／你們」）
  function ksItem(i) {   // 第 i 句：{ say, who, pic }（沒寫 who 用過場預設；沒寫 pic 沿用上一張）
    const S = SC[ks.s], L = S.lines[i];
    if (L === undefined) return null;
    let pic = S.pic;
    for (let j = 0; j <= i; j++) pic = S.lines[j].pic || pic;
    return { who: S.who, ...(typeof L === 'string' ? { say: L } : L), pic };
  }
  function ksComp(kind) {   // 沒有正式插圖：用現有素材拼暫代畫面
    const bg = (src, cls) => { const im = new Image(); im.src = src; im.alt = ''; im.className = 'ksBg ' + cls; return im; };
    const row = (cls, cs, pose) => el('div', 'ksCast ' + cls, ...cs.map((c) => Q.bodyEl(c, pose, 384)));
    if (kind === 'kai') return [bg(Q.MAPS[Q.CHAPTERS.find((c) => c.k === 'boss').map].url, ''), row('solo', [Q.KAI], 'idle')];
    const photo = [bg(MODES.story.cover, 'soft'), row('back', Q.CAST.slice(0, 4), 'cheer'), row('front', Q.CAST.slice(4, 8), 'cheer')];
    return kind === 'photoKai' ? [...photo, el('div', 'ksPeek', Q.bodyEl(Q.KAI, 'wave', 384))] : photo;
  }
  function ksPic(key) {
    if (!ks || ks.pic === key) return;
    const P = Q.SCENE_PIC[key] || {}, im = $('#ksImg'), comp = $('#ksComp'), swap = !!ks.pic;
    ks.pic = key; im.hidden = !P.img; comp.hidden = !!P.img;
    comp.replaceChildren(...(P.img || !P.comp ? [] : ksComp(P.comp)));
    if (P.img) im.src = P.img + '?v=' + ASSET_VER;
    if (swap) $('.ksFrame').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 640, easing: 'ease-out' });   // 換圖：從黑淡入
  }
  function ksStart(s, n) {   // 開演；回傳 false＝這場已演過（呼叫端直接往下接）
    if (ks) return true;
    const S = SC[s];
    if (!S?.lines) return false;
    if (ksLead()) {
      const seen = ksSeen.get(st) || new Set();
      if (!st || seen.has(s)) return false;
      ksSeen.set(st, seen.add(s)); n = ksN(st);
    }
    ks = { s, n: n === 1 ? 1 : 2, i: -1, typing: false, end: false, pic: '' };
    ksSend('start', { n: ks.n });
    if (S.music) Q.music.play(S.music); else Q.music.stop();
    const box = $('#kaiStage');
    ksPic(ksItem(0).pic); $('#ksSay').textContent = '';
    $('#ksBox').hidden = $('#ksTap').hidden = $('#ksGo').hidden = true; $('#ksSkip').hidden = !ksLead();
    box.className = S.fx ? 'fx' : ''; box.dataset.s = s; box.hidden = false; void box.offsetWidth; box.classList.add('dark');   // 淡出到全黑
    ks.t = setTimeout(() => {
      if (S.mic) Q.sfx('mic');
      box.classList.add('show');   // 圖從黑暗中浮現
      if (ksLead()) ks.t = setTimeout(() => ksLine(0), SC.lead * 1000);
    }, 900);
    return true;
  }
  function ksLine(i) {
    if (!ks || ks.end || !ksItem(i)) return;
    const L = ksItem(i);
    ksTimers(); ks.i = i; ks.typing = true; ksSend('line', { i });
    $('#kaiStage').classList.add('dark', 'show');
    ksPic(L.pic);
    const text = Q.said(L.say, ks.n), say = $('#ksSay'); let n = 0;
    $('#ksWho').textContent = L.who; $('#ksWho').hidden = !L.who;
    $('#ksBox').hidden = false; $('#ksTap').hidden = true; say.textContent = '';
    Q.sfx('line');
    ks.ty = setInterval(() => { say.textContent = text.slice(0, ++n); if (n >= text.length) ksTyped(); }, 1000 / SC.cps);   // 逐字
  }
  function ksTyped() {   // 整句出來；等房主／本機點下一句
    if (!ks || ks.i < 0) return;
    ksTimers(); ks.typing = false; $('#ksSay').textContent = Q.said(ksItem(ks.i).say, ks.n); $('#ksTap').hidden = !ksLead();
    if (ksLead()) ksSend('full', { i: ks.i });
  }
  function ksNext() { if (ks && !ks.end) { if (ksItem(ks.i + 1)) ksLine(ks.i + 1); else ksEnd(); } }
  function ksTap() {   // 只有房主／本機能推進；客戶端畫面完全跟房主（點了沒反應）
    if (!ks || ks.end || !ksLead()) return;
    if (ks.typing) ksTyped();
    else if (ksLead() && ks.i >= 0) ksNext();
  }
  function ksEnd() {   // 最後一句講完（或跳過）
    if (!ks || ks.end) return;
    const S = SC[ks.s], box = $('#kaiStage');
    ksTimers(); ks.end = true; ksSend('end');
    if (S.cut) {   // 結局彩蛋：換 tbc 音樂、畫面定格＋To Be Continued；右下「繼續」按了才到通關結算（音樂想聽多久都行）
      Q.music.play('tbc'); box.classList.add('tbc');
      const go = $('#ksGo'); go.hidden = false; go.disabled = !ksLead(); go.textContent = ksLead() ? '繼續 ▶' : '等待房主…';
      return;
    }
    if (S.burst) { box.classList.add('burst'); Q.sfx('kaicut'); Q.sfx('boom'); }   // 紅光爆發＋低頻衝擊＋震動
    ks.t = setTimeout(() => {
      box.classList.add('out');   // 快速淡出到黑畫面
      if (ksLead()) ks.t = setTimeout(() => {
        if (mode === 'host' && !popCompat()) ksStop();   // 有人版本太舊開不了：收掉黑幕，畫面上的提示才看得到
        advanceChapter();   // 下一章：begin → show('battle') 收掉黑幕、放該章音樂
      }, 600);
    }, S.burst ? 700 : 300);
  }
  function ksDone() {   // To Be Continued 按「繼續」：收掉過場 → 通關結算（房主廣播 done，客戶端收到也走這裡）
    if (!ks?.end || !SC[ks.s].cut) return;
    ksSend('done'); ksStop(); showResult();
  }
  function ksStop() {
    if (!ks) return;
    ksTimers(); ks = null;
    const box = $('#kaiStage'); box.classList.add('gone');
    setTimeout(() => { if (!ks) { box.hidden = true; box.className = ''; } }, 400);
  }
  $('#kaiStage').addEventListener('click', (e) => { if (!e.target.closest('button')) ksTap(); });
  document.addEventListener('keydown', (e) => {   // 鍵盤：Enter／空白鍵＝點一下
    if (ks && (e.key === 'Enter' || e.key === ' ') && !e.target.closest?.('button')) { e.preventDefault(); if (!ks.end) ksTap(); else if (ksLead()) ksDone(); }   // To Be Continued：點畫面不跳（怕誤觸），鍵盤等於按「繼續」
  });

  // ===== 劇情反轉：訊號干擾 → 藏鏡人台詞（依真人人數）→ 選擇 =====
  function twist(n) {
    if (!loot || twistTimer !== null) return;
    const people = n ?? loot.team.filter((p) => !p.cpu && (mode !== 'host' || room.players.some((r) => r.slot === p.slot))).length;
    if (mode === 'host') Q.net.broadcast({ t: 'twist', n: people });
    document.body.classList.add('glitch'); Q.sfx('glitch'); Q.music.play('twist'); Q.kartPreload([...Q.CAST, ...loot.team.map((p) => p.c)]);   // 劇情對話時先載卡丁車圖（下一關）   // 從收下獎勵到凱哥剪影結束都是反轉音樂
    tw = { lines: [...Q.STORY.intro, ...Q.STORY.twist[Math.min(4, Math.max(1, people))]].map((x) => Q.said(x, people)), people, i: 0 };
    twistTimer = setTimeout(() => {
      twistTimer = null; document.body.classList.remove('glitch'); show('twist');
      $('#twistEnd').hidden = true; $('#twistTap').hidden = false; $('#twistTap').textContent = mode === 'client' ? '等待房主…' : '點一下繼續';
      // 線上：只有房主點畫面推進，每句都廣播句號，大家畫面同一句（客戶端點了沒反應）
      $('#twist').onclick = mode === 'client' ? null : (e) => { if (!e.target.closest('button')) twShow(tw.i + 1); };
      twShow(tw.i);
    }, 1200);
  }
  let tw = { lines: [], people: 1, i: 0 };
  function twShow(i) {   // 反轉台詞第 i 句；講完了＝選項（客戶端收到房主的 twI 也走這裡）
    tw.i = i;
    if (mode === 'host') Q.net.broadcast({ t: 'twI', i });
    if (screen !== 'twist' || twistTimer !== null) return;   // 客戶端還在訊號干擾：先記著，開場時從這句接
    if (i < tw.lines.length) { $('#twistLine').textContent = `「${tw.lines[i]}」`; return; }
    $('#twist').onclick = null; $('#twistTap').hidden = true; twistChoices(tw.people);
  }
  function twistChoices(n) {
    $('#twistEnd').hidden = false;
    const T = $('#twistTitle'), box = $('#twistBtns');
    if (n === 1 && mode === 'local' && cfg.vsCpu) {   // 單人：可以找電腦隊友，但不強制
      T.textContent = '神秘任務開啟';
      const solo = el('button', 'big', '獨自挑戰'), help = el('button', '', '找電腦隊友'), real = el('button', '', '找真人隊友（線上）'), back = el('button', '', '改天再說');
      real.onclick = recruitRoom;
      solo.onclick = () => kaiGo(loot.team.filter((p) => !p.cpu), Q.STORY.go);
      help.onclick = () => {   // 加 1～3 位電腦隊友（場上還沒有的角色）
        const me = loot.team.filter((p) => !p.cpu), pick = [1, 2, 3].map((k) => el('button', k === 1 ? 'big' : '', `${k} 位電腦隊友`));
        pick.forEach((b, k) => { b.onclick = () => {
          const team = [...me];
          for (let j = 0; team.length < me.length + k + 1; j++) if (!team.some((p) => p.slot === j)) team.push({ slot: j, c: freeChar(team), cpu: true });
          kaiGo(team, Q.STORY.go);
        }; });
        box.replaceChildren(...pick, back); pick[0].focus({ preventScroll: true });
      };
      back.onclick = () => show('title');
      box.replaceChildren(solo, help, real, back);
    } else {
      T.replaceChildren('競爭模式解除', el('small', '', '合作任務開啟'));
      const go = el('button', 'big', mode === 'client' ? '等待房主…' : '進入未知關卡');
      go.disabled = mode === 'client';
      go.onclick = () => kaiGo(loot.team, Q.STORY.go);
      box.replaceChildren(go);
    }
    const b = box.querySelector('button.big'); if (b) b.focus({ preventScroll: true });
  }
  // 找真人隊友：單人打完大亂鬥後，當場開一間「招募房」（最多 4 人）；
  // 房主按「出發！」就帶全隊進第一章（線上章節接力：房主跑規則、廣播 start）
  function recruitRoom() {
    if (!named) return askName(recruitRoom);
    const me = loot.team.find((p) => !p.cpu) || { c: 0 };
    hostRoom(4);
    room.recruit = true; room.players[0].c = me.c;
    $('#twistTap').textContent = '建立房間中…'; $('#twistTap').hidden = false;
  }
  function recruitGo() {
    const team = roll(room.players.map((p) => ({ slot: p.slot, c: p.c, cpu: !!p.cpu })));
    mode = 'host';
    startChapter(team, 0, {}, '#btnStart');
  }
  // 隊伍定好：凱哥補一句（線上客戶端也看到），點一下才進第一章卡丁車
  function kaiSay(line) {
    $('#twistEnd').hidden = true; $('#twistLine').textContent = `「${line}」`;
    $('#twistTap').textContent = mode === 'client' ? '等待房主…' : '點一下繼續'; $('#twistTap').hidden = false;
  }
  function kaiGo(team, line) {
    if (mode === 'host') Q.net.broadcast({ t: 'twLine', line });
    kaiSay(line);
    setTimeout(() => { $('#twist').onclick = () => { $('#twist').onclick = null; startChapter(team, 0, {}, '#twistTap'); }; });   // 下一輪才掛：不吃到按按鈕的這一下
  }
  // 合作關卡：帶著挑到的寶物；電腦隊友困難難度、魔王用魔王 AI
  const coopTeam = (team) => team.map((p) => ({ slot: p.slot, c: p.c, cpu: !!p.cpu, item: (loot && loot.taken[p.slot]) || p.item }));
  // 章節接力由房主移除已離隊成員，再以現有 start／快照通知其餘玩家。
  function startChapter(team, ch = 0, carry = {}, btn = '#twistBtns button') {
    const host = mode === 'host' && room, t = coopTeam(host ? team.filter((p) => room.players.some((r) => r.slot === p.slot)) : team);
    if (host && !popCompat()) {
      if (screen === 'lobby') $('#lobbyWait').textContent = popUpdateText();
      else if (screen === 'twist') $('#twistLine').textContent = popUpdateText();
      else if (screen === 'result') $('#resLine').textContent = popUpdateText();
      return;
    }
    chap = { team: t, ch, carry };
    if (!host) mode = 'local';
    cpus = Object.fromEntries(t.filter((p) => p.cpu).map((p) => [p.slot, aiNew(kartOnly() ? cfg.lv : 'ally')]));
    if (Q.CHAPTERS[ch].k === 'pop' && !Q.popAI) return loadPopAI().then(() => startChapter(team, ch, carry, btn), () => {});
    if (Q.CHAPTERS[ch].k === 'boss') cpus[Q.BOSS.slot] = aiNew('boss');
    afterArt(btn, () => {
      const map = Q.CHAPTERS[ch].map, s = Q.newChapter(t, ch, carry);
      if (s.kart && kartOnly()) Q.chaos.init(s, { car: KCAR, seed: CHAOS_SEED || (Math.random() * 2 ** 32) >>> 0 });   // 只有房主／本機跑，客戶端從快照拿到（每台車的 f.car、坐騎盲盒）
      Q.setMap(map);
      if (s.puz) pzLoad(s.puz.ids, t.map((p) => p.c));
      if (host) {
        room.phase = 'battle'; pendingEv = [];
        for (const p of room.players) { p.inp = p.popPress = 0; p.inpT = 0; }
        Q.net.broadcast(room.startMsg = { t: 'start', names: NAMES(), seats: Q.nicks = seatNames(), map, coop: 1, ch });
      }
      begin(s);
    }, noArt(Q.CHAPTERS[ch].k) ? [] : [...t.map((p) => p.c), ...(Q.CHAPTERS[ch].k === 'boss' ? [Q.KAI] : [])]);   // 魔王戰多等凱哥
  }

  // ===== 第一章解謎畫面：全螢幕劇情圖＋對話框，照規則狀態（st.puz）畫，房主、客戶端同一套 =====
  // 圖：art/story/<題目id>/scene.webp、a1～a4.webp；還沒給圖（或載不到）就用行政大樓地圖＋選的人的表情代替
  const VER = (($('script[src*="js/main.js"]') || {}).src || '').split('?v=')[1] || '';
  const ASSET_VER = window.Q_ASSET_V || VER;
  if (VER && 'serviceWorker' in navigator) navigator.serviceWorker.register(new URL('sw.js?v=' + VER + (ASSET_VER ? '&av=' + ASSET_VER : ''), location.href)).catch(() => {});   // 離線快取：sw.js 開頭有說明
  const pzArt = {};   // 網址 → 'ok'｜'bad'（還在載 = undefined）
  const pzUrl = (q, k, c) => `art/story/${q.id}/${k < 0 ? 'scene' : 'a' + (k + 1) + (q.opts[k].byChar ? '-' + (Q.CHARS[c] || {}).id : '')}.webp`;
  let pzKey = '';
  function pzLoad(ids, cs) {   // cs＝隊上的角色：依角色換圖的選項只載這幾個人的
    for (const id of ids) for (let k = -1; k < 4; k++) for (const c of cs) {
      const q = Q.PUZZLES.find((p) => p.id === id), u = q && pzUrl(q, k, c);
      if (!q || (c !== cs[0] && !(k >= 0 && q.opts[k].byChar))) continue;
      if (u in pzArt) continue;
      pzArt[u] = undefined;
      const im = new Image();
      im.onload = () => { pzArt[u] = 'ok'; pzKey = ''; };
      im.onerror = () => { pzArt[u] = 'bad'; pzKey = ''; };
      im.src = u + '?v=' + ASSET_VER;
    }
  }
  // 這台機器上的真人（同機雙人兩個都算）：選項由還沒輪到選的那個人選
  const pzMine = (s) => (mode === 'client' || mode === 'host' ? [room.you] : s.fighters.filter((f) => f.team === 0 && !f.cpu && f.of === undefined).map((f) => f.slot));
  function pzChoose(k) {
    if (mode === 'client') return Q.net.send({ t: 'pz', k });
    if (!st || !st.puz) return;
    const mine = pzMine(st), me = k === -1 ? mine[0] : mine.find((s) => !Q.puzCan(st, s, k));
    if (me !== undefined) (k === -1 ? Q.puzNext : Q.puzChoose)(st, me, k);   // k = -1：看完反應，點一下繼續
  }
  function renderPuz(s) {
    const P = s.puz, box = $('#pz');
    if (!P) { if (!box.hidden) { box.hidden = true; box.classList.remove('vortex'); $('#pzKai').replaceChildren(); document.body.classList.remove('pzOn'); } return; }   // 漩渦標記要清掉：style.css 用 :has(#pz.vortex) 藏血條
    pzLoad(P.ids, [...new Set(s.fighters.filter((f) => f.team === 0 && f.of === undefined).map((f) => f.c))]);   // 客戶端從快照才知道題目
    const q = Q.PUZZLES.find((p) => p.id === P.ids[P.i]);
    if (!q) return;
    const k = P.ph === 'ask' ? -1 : P.pick, by = s.fighters.find((f) => f.slot === P.by), u = pzUrl(q, k, by ? by.c : 0);
    const o0 = P.pick >= 0 && q.opts[P.pick], n0 = o0 && Array.isArray(o0.say) ? Math.floor((P.t0 - P.t) / Q.PZ.rant) : 0;
    const wait = P.ph === 'show' && P.t <= 1e-6;   // 台詞講完，等人點一下
    // 答對穿越：神秘人一句一句講，點一下換下一句；最後一句再點才捲進隧道（P.go）
    const kaiL = [q.kai].flat(), kaiI = P.ph === 'kai' ? Math.min(kaiL.length - 1, P.li || 0) : kaiL.length - 1;
    const talk = P.ph === 'kai' && !P.go;
    const mine = pzMine(s), why = q.opts.map((_, i) => (mine.some((m) => !Q.puzCan(s, m, i)) ? '' : Q.puzCan(s, mine[0], i)));   // 每個選項：'' 能選、used、lock、wait
    const key = [u, P.ph, P.pick, n0, wait, P.used.join('.'), why.join('.'), pzArt[u], kaiI, P.go].join('|');
    if (key === pzKey && !box.hidden) return;
    pzKey = key; box.hidden = false; document.body.classList.add('pzOn');
    const kai = P.ph === 'kai' || P.ph === 'done';   // 答對：門的畫面轉著縮進隧道（3D 在 world3d.js warpRender）、凱哥講一句；done = 捲完全白，等下一章開打
    box.classList.toggle('vortex', kai);
    box.classList.toggle('warp', kai && !talk);   // 捲進隧道：CSS 閃白、神秘人縮進消失點
    box.classList.toggle('pzShow', P.ph === 'show');   // 看反應：圖片在對話框上方整張顯示（不被蓋住），點畫面繼續
    box.classList.toggle('pzTalk', talk);
    $('#pzNext').hidden = P.ph !== 'show' && !talk; $('#pzNext').textContent = wait || talk ? '點一下繼續 ▼' : '點一下看完';
    if (kai && !$('#pzKai').children.length) $('#pzKai').replaceChildren(el('div', 'talk', Q.bodyEl(Q.KAI, 'wave', 384), Q.bodyEl(Q.KAI, 'cheer', 384)));   // 兩個動作輪流 = 邊講邊比手勢
    if (!kai) $('#pzKai').replaceChildren();
    const o = q.opts[k];
    if (pzArt[u] === 'ok') {   // 第一張是放大模糊的同一張圖：整張圖縮在框裡時，兩側空白用它填
      const im = new Image(), bl = new Image(); im.src = bl.src = u + '?v=' + ASSET_VER; im.alt = bl.alt = ''; bl.className = 'pzBlur'; $('#pzPic').replaceChildren(bl, im);
    }
    else {   // 代替圖：行政大樓地圖；選了之後加上選的人的表情（對：大笑、錯：大哭）
      const bg = new Image(); bg.src = Q.MAPS[Q.CHAPTERS.find((c) => c.k === 'puz').map].url; bg.className = 'pzBg'; bg.alt = '';
      $('#pzPic').replaceChildren(bg, ...(o && by ? [Q.headEl(by.c, 160, o.ok ? 'laugh' : 'cry')] : []));
    }
    const who = kai ? Q.STORY.anon : o ? o.who : '';   // 魔王關前不破梗
    $('#pzWho').hidden = !who; $('#pzWho').textContent = who;
    const n = !kai && o && Array.isArray(o.say) ? Math.min(o.say.length, Math.floor((P.t0 - P.t) / Q.PZ.rant) + 1) : 0;   // 連珠炮：照規則的倒數算出現在講到第幾句
    $('.pzBox').classList.toggle('rant', n > 0);   // 連珠炮：一行一句往上堆，對話框高度固定，舊的從上面推出去
    if (n) $('#pzSay').replaceChildren(...o.say.slice(0, n).map((x) => el('span', 'ln', x)));
    else $('#pzSay').textContent = kai ? `「${Q.said(kaiL[kaiI], s.fighters.filter((f) => f.team === 0 && f.of === undefined).length)}」` : o ? (o.who ? `「${o.say}」` : o.say) : P.ph === 'ask' && why.includes('wait') ? '你這輪選過了，等隊友選。' : q.scene;
    $('#pzOpts').replaceChildren(...(P.ph !== 'ask' ? [] : q.opts.map((x, i) => {
      const b = el('button', why[i] === 'lock' || why[i] === 'wait' ? why[i] : '', `${why[i] === 'lock' ? '🔒 ' : ''}${i + 1}. ${x.n}`);
      b.disabled = !!why[i]; b.onclick = () => pzChoose(i); return b;
    })));
  }
  document.addEventListener('keydown', (e) => {   // 鍵盤：1～4 選；看反應時 Enter／空白鍵繼續
    if (screen !== 'battle' || $('#pz').hidden) return;
    if (/^[1-4]$/.test(e.key)) pzChoose(+e.key - 1);
    else if ((e.key === 'Enter' || e.key === ' ') && $('#pz').matches('.pzShow, .pzTalk')) { e.preventDefault(); pzChoose(-1); }
  });
  $('#pz').addEventListener('click', () => { if ($('#pz').matches('.pzShow, .pzTalk')) pzChoose(-1); });   // 點對話框（或圖）繼續

  // ===== 血條面板（DOM）：格鬥遊戲式。1v1 左右對稱、從頭像那側往內排；3～4 人一排四格 =====
  // 血條 = 剩餘血量 / 各自血量上限 Q.hpMax（規則在 game.js）；白色殘影慢一拍才追上（看得出剛剛被打掉多少）
  let hudKey = '';
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
  const setVar = (e, k, v) => { if (e.dataset[k] !== v) { e.dataset[k] = v; e.style.setProperty('--' + k, v); } };
  const setTxt = (e, v) => { if (e.textContent !== v) e.textContent = v; };
  // ===== 邀請在線玩家 =====
  const invSent = {};
  let invAllTimer = null, invAllLeft = [];
  function sendInvOne(id) {
    if (!room || !room.code) return false;
    const ok = Q.chat.invite(id, room.code);
    if (ok) {
      invSent[id] = Date.now() + 10000;
      setTimeout(renderInvite, 10100);
    }
    return ok;
  }
  function stopInvAll() { clearTimeout(invAllTimer); invAllTimer = null; invAllLeft = []; }
  function renderInvite() {
    const box = $('#invite'), ppl = Q.chat.others();
    const humans = room ? room.players.filter((p) => !p.cpu).length : 0;
    const on = !!(room && room.host && room.code && screen === 'lobby' && room.phase === 'lobby' && humans < room.max);
    if (box.hidden === on) box.hidden = !on;
    if (!on) { stopInvAll(); return; }
    const now = Date.now();
    const countEl = $('#invCount'), allBtn = $('#btnInvAll');
    if (!ppl) {
      if (countEl) countEl.textContent = Q.chat.connected() ? '' : '（連線中…）';
      if (allBtn) allBtn.hidden = true;
      $('#invList').replaceChildren(el('span', 'sub', Q.chat.connected() ? '目前無法取得在線名單' : '正在連線讀取在線玩家…'));
      return;
    }
    const free = ppl.filter((x) => !x.p && !(invSent[x.id] > now));
    if (countEl) countEl.textContent = ppl.length ? `${ppl.length} 人` : '';
    if (allBtn) {
      allBtn.hidden = free.length === 0 && !invAllTimer;
      allBtn.disabled = !!invAllTimer;
      allBtn.textContent = invAllTimer ? `邀請中（剩 ${invAllLeft.length + 1}）…` : `全部邀請（${free.length}）`;
      allBtn.onclick = () => {
        if (invAllTimer || !free.length) return;
        const queue = free.map((x) => x.id);
        const tick = () => {
          const id = queue.shift();
          invAllLeft = queue;
          if (!id || !room || !room.host || screen !== 'lobby') { stopInvAll(); renderInvite(); return; }
          sendInvOne(id);
          if (queue.length) {
            invAllTimer = setTimeout(tick, 2100); // 配合伺服器每 2 秒限流
          } else {
            invAllTimer = null;
          }
          renderInvite();
        };
        tick();
      };
    }
    $('#invList').replaceChildren(...(ppl.length ? ppl.map((x) => {
      const sent = invSent[x.id] > now;
      const nm = Q.chat.title(x);
      const b = el('button', '', x.p ? `${nm}（${Q.chat.doing(x)}）` : sent ? `${nm}（已邀請）` : `＋ 邀請 ${nm}`);
      b.type = 'button';
      b.disabled = !!x.p || sent;
      b.onclick = () => { if (sendInvOne(x.id)) renderInvite(); };
      return b;
    }) : [el('span', 'sub', '現在沒有其他人在線上')]),
    ...(Q.store.get('qsj.nick') ? [] : [Object.assign(el('button', '', '先取暱稱讓對方認得你'), { type: 'button', onclick: () => askName(renderInvite) })]));
  }
  Q.chat.onStat(renderInvite);
  let invT = 0;
  Q.chat.onInvite((o) => {
    if (room && room.code === o.r) return;   // 已經在這個房間
    $('#invTxt').textContent = `${o.n || '有玩家'} 邀請你加入線上房間 ${o.r}`;
    $('#invBox').hidden = false; $('#invBox').dataset.r = o.r;
    clearTimeout(invT); invT = setTimeout(() => { $('#invBox').hidden = true; }, 20000);
    Q.sfx('line');
  });
  $('#invNo').onclick = () => { $('#invBox').hidden = true; };
  $('#invYes').onclick = () => { $('#invBox').hidden = true; joinCode($('#invBox').dataset.r); };
  const pk = (p, a) => Q.keys.txt(p, a)[0], mv = (p) => { const l = Q.keys.txt(p, 'U', 'L', 'D', 'R'); return l.join(l.some((s) => s.length > 1) ? ' ' : ''); };   // 目前按鍵的顯示名（設定頁可改）
  // 電腦版左上「⌨」操作說明：打開時依目前這關（格鬥／卡丁車／敲門）列出按鍵（按鍵對應在 io.js 的 MAP）
  let keysView = null;
  const keysBox = $('#keysBox');
  keysBox.addEventListener('beforetoggle', (e) => {
    Q.resetTouch();
    if (e.newState !== 'open') return;
    const v = keysView || {}, td = (ks) => el('td', '', ...ks.map((k) => el('kbd', '', k)));
    const rows = (v.kart
      ? [['前進', 'U'], ['倒車（往前開時先煞停）', 'D'], ['轉向', 'L', 'R'], ['甩尾（按住＋轉彎，放開衝刺）', 'J'], ['加速（用掉一格）', 'V'], ['個人技', 'S'], ['丟道具', 'A']]
      : [['移動', 'U', 'L', 'D', 'R'], ['跳', 'J'], ['攻擊', 'A'], ['技能一／技能二', 'Q', 'E'], ['必殺', 'S'], ['防禦', 'B'], ['閃避（滑鏟）', 'V']])
      .map(([name, ...as]) => [name, Q.keys.txt(0, ...as), Q.keys.txt(1, ...as)]);   // 按鍵從 Q.keys 讀，設定頁改過就跟著變
    const close = el('button', 'keysClose', '✕ 關閉');
    close.setAttribute('popovertarget', 'keysBox'); close.setAttribute('popovertargetaction', 'hide');
    const renderHelp = (title, ...content) => {
      const heading = el('h3', '', title); heading.id = 'keysTitle';
      const body = el('div', 'keysBody', ...content); body.tabIndex = 0;
      body.setAttribute('role', 'region'); body.setAttribute('aria-label', '操作說明內容');
      keysBox.replaceChildren(el('header', 'keysHeader', heading, close), body);
    };
    if (v.pop) {
      renderHelp('操作說明・爆爆樂',
        el('p', '', '手機：方向環移動。右側按鈕可放水球、切換和使用道具。'),
        el('p', 'pop-copy', ...[0, 1].flatMap((p) => [p ? el('br', '') : '', `P${p + 1}　`, el('span', '', `${mv(p)} 移動`), '、', el('span', '', `${pk(p, 'A')} 放水球`), '、',
          el('span', '', `${pk(p, 'Q')} 切換`), '、', el('span', '', `${pk(p, 'S')} 使用`)])),
        el('p', '', '亮水柱會困住踩進去的角色，淡色殘影可以通過。水柱一碰到其他水球就會連鎖引爆。'),
        el('p', '', '鋼筆遠距引爆，彈簧鞋越過障礙，香蕉皮使人滑行，圖釘引爆碰到的水球，手套將水球往面向方向拋八格。'),
        el('p', '', v.pop.story ? '靠近並按道具鍵，或碰觸隊友的泡泡，就能救援。單人只有一次自救。消滅小怪後，找到藏在紙箱下的出口。'
          : el('span', 'pop-copy', '碰到對手的泡泡可淘汰對手。時間到時查看存活、擊破、破箱和', el('span', '', '道具數'), '。')));
      return;
    }
    if (Q.isTouch && !v.kart && !v.puz) {
      const f = v.fighters && v.fighters.find((fighter) => fighter.slot === meSlots(v)[0]);
      const skills = f ? Object.values(skillTips(f)) : [];
      renderHelp('操作與招式',
        el('p', '', '左手搖桿移動，右手可同時按下攻擊、跳躍或技能。'),
        el('ul', 'skillHelp', ...skills.map(([name, info]) => el('li', '', el('b', '', name), el('span', '', info)))));
      return;
    }
    renderHelp(v.puz ? '操作說明・敲門' : v.kart ? '操作說明・卡丁車' : '操作說明',
      ...(v.puz ? [el('p', '', '選選項：按 1～4，或直接點選項。看反應時：按 Enter、空白鍵，或點畫面繼續。')] : [
        el('table', '', el('tr', '', el('th', '', '動作'), el('th', '', '玩家 1'), el('th', '', '玩家 2')), ...rows.map(([n, a, b]) => el('tr', '', el('td', '', n), td(a), td(b)))),
        el('p', '', '單人或線上：兩組按鍵都能操作自己。同機雙人：玩家 1 用左邊那組、玩家 2 用右邊那組。按鍵可到首頁「設定」更改。')]));
  });
  // 瀏覽器會在 click 前收起外點的操作說明，先記下同一次按壓開始時的狀態。
  let quitPressedWithKeys = false, quitArmed = false;
  $('#btnQuit').addEventListener('pointerdown', () => { quitPressedWithKeys = $('#keysBox').matches(':popover-open'); });
  // 鏡頭跟誰：線上 = 自己；本機兩人（沒有電腦對手）= P1、P2 上下分割；其他 = P1
  const meSlots = (s) => (mode === 'client' ? [room ? room.you : 0] : mode === 'local' && !cfg.vsCpu ? s.fighters.filter((f) => !f.cpu && f.slot < 2 && (s.pop || f.team === 0)).map((f) => f.slot) : [0]);
  // ===== 卡丁車 HUD =====
  const assetVersion = ASSET_VER ? '?v=' + ASSET_VER : new URL(document.currentScript.src).search;
  let kMap = null, kSay = null;   // kSay：狀態廣播（上一格的狀態、目前喊的那句、喊到什麼時候）
  // 只在這台裝置記錄每個分割視窗的跟拍對象。輸入、獎勵與排名仍然屬於原玩家。
  const watch = new Map();
  let kartBeat = '';
  Q.kartCamera = (s, self, next = false) => {
    if (!self.fin || s.over) { watch.delete(self.slot); return self; }
    const live = s.fighters.filter(f => !f.fin && !f.gone).sort((a, b) => Number(!!a.cpu) - Number(!!b.cpu) || a.slot - b.slot);
    if (!live.length) return self;
    const old = live.findIndex(f => f.slot === watch.get(self.slot));
    const target = live[old < 0 ? 0 : (old + Number(next)) % live.length];
    watch.set(self.slot, target.slot);
    return target;
  };
  function kartHud(s) {
    const box = $('#hud'), KC = Q.KART, P = Q.trackPath, F = s.fighters.find((f) => f.slot === meSlots(s)[0]) || s.fighters[0], n = s.fighters.length;
    const key = 'kart:' + s.fighters.map((f) => f.slot + ':' + f.c).join(',');
    if (key !== hudKey) {
      hudKey = key; kSay = null; box.classList.remove('many'); box.classList.add('kart');
      const map = document.createElement('canvas'); map.className = 'kMap'; map.width = map.height = 320;
      box.replaceChildren(el('div', 'kFlash', ''), el('ol', 'kRank', ...s.fighters.map((f) => {
        const li = el('li', f.team === 0 ? 'me' : '', el('span', 'n', ''), Q.headEl(f.c, 32), el('span', 'nm', Q.who(f)));
        li.dataset.slot = f.slot; li.style.setProperty('--pc', Q.PCOLORS[f.slot] || '#546e7a'); li.style.setProperty('--pt', Q.PTEXT[f.slot] || '#fff'); return li;
      })), el('p', 'kTime', ''), el('div', 'kMe', map, el('span', 'kLap', '')),
      el('div', 'kItem', el('img', 'ic'), el('span', 'nm', '')),
      el('div', 'kSkill', el('img', 'ic'), el('i', '', ''), el('b', '', ''), el('span', 'nm', '')),   // 個人技（鍵盤）：道具格右邊，冷卻轉一圈
      el('div', 'kHex', el('img', 'ic'), el('b', '', '')),   // 被別人的技能影響：論命吉凶、補件章、被電到
      el('div', 'kSpd', el('div', 'kNitro', 'N₂O', el('i', '', ''), el('i', '', '')), el('b', 'kSpeed', el('span', '', ''), el('small', '', 'km/h'))),
      el('p', 'kWarn', ''), el('p', 'kCar', ''));   // 前方事件／坐騎盲盒預警、自己載具的狀態
      meSlots(s).forEach((slot, i) => {
        const b = el('button', 'kWatch', '');
        b.type = 'button'; b.dataset.slot = slot; b.hidden = true;
        if (meSlots(s).length > 1 && !i) b.classList.add('upper');
        box.append(b);
      });
      if (!kMap) {   // 小地圖的賽道線只算一次
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of P.S) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
        const k = 272 / Math.max(x1 - x0, z1 - z0), ox = 160 - (x0 + x1) / 2 * k, oz = 160 + (z0 + z1) / 2 * k, path = new Path2D();
        const draw=(p,pts) => pts.forEach(([x,z],i) => p[i?'lineTo':'moveTo'](ox+x*k,oz-z*k));
        const loop=new Path2D(), office=new Path2D(), shortcut=new Path2D();
        draw(path,P.shared); draw(loop,P.loop); draw(office,P.office);
        if (Q.kartShortcut) draw(shortcut, [[Q.kartShortcut.A.x, Q.kartShortcut.A.z], [Q.kartShortcut.B.x, Q.kartShortcut.B.z]]);
        kMap = { k, ox, oz, path, loop, office, shortcut };
      }
    }
    if (!document.body.classList.contains('kartOn')) Q.resetTouch();
    document.body.classList.add('kartOn');
    for (const li of box.querySelector('.kRank').children) { const f = s.fighters.find((x) => x.slot === +li.dataset.slot); if (f) { li.style.order = f.rank; setTxt(li.firstChild, String(f.rank)); if (li.dataset.r !== String(f.rank)) li.dataset.r = f.rank; } }   // data-r：前三名號碼金銀銅
    for (const b of box.querySelectorAll('.kWatch')) {
      const self = s.fighters.find(f => f.slot === +b.dataset.slot);
      const target = self && Q.kartCamera(s, self);
      b.hidden = target === self;
      if (b.hidden) continue;
      const many = s.fighters.filter(f => !f.fin && !f.gone).length > 1;
      b.disabled = !many;
      setTxt(b, '觀戰 ' + Q.who(target) + (many ? '　切換 ›' : ''));
      b.onclick = () => Q.kartCamera(s, self, true);
    }
    const rt = F.fin || (s.intro > 0 ? 0 : s.t), cs = Math.floor(rt * 100);   // 計時（分:秒:百分秒），完賽就停在完賽時間
    setTxt(box.querySelector('.kTime'), [Math.floor(cs / 6000), Math.floor(cs / 100) % 60, cs % 100].map((v) => String(v).padStart(2, '0')).join(':'));
    setTxt(box.querySelector('.kSpeed span'), (Math.abs(F.v || 0) * 3.6).toFixed(1));
    setTxt(box.querySelector('.kLap'), F.fin ? s.cx ? `完賽 第${F.place}名` : `完賽！護盾 +${Math.round((KC.bonus[F.place - 1] || 0) * 100)}%` : `${Q.trackLap(F.prog)}/${KC.laps}圈`);
    const I = F.it && (Q.KITEMS[F.it] || Q.CHAOS_ITEMS?.[F.it]), ki = box.querySelector('.kItem');   // 道具格：有道具才亮；加速格：存滿的格子全藍、正在充的那格照比例
    const itemPic = I ? `art/ui/i_${F.it}.webp${assetVersion}` : '';
    const cxs = s.cx, kw = box.querySelector('.kWarn'), kc = box.querySelector('.kCar');
    let warn = '';
    if (cxs) for (const e of cxs.ev) {   // 前方 90 公尺內最近的事件
      const d = e.s - F.prog, E = Q.KEVENTS[e.k];
      if (e.k === 'gang' && F.car !== 'jiao') continue;   // 8+9 只攔神轎
      if (d > -2 && d < 90 && !e.down) { warn = `${E.ic} ${Math.max(0, Math.round(d))} 公尺 ${E.hint || E.n + '！'}${e.k === 'police' ? `限速 ${Math.round(E.limit * KC.vmax * 3.6)}` : e.k === 'camera' ? `限速 ${Math.round(E.limit * 3.6)}` : e.k === 'gang' ? '鑽空隙！' : ''}`; break; }
    }
    if (!warn && cxs?.mb?.length) {   // 沒有事件時：前方 70 公尺內有還沒被吃掉的坐騎盲盒就提示
      const L = Q.trackPath.L, here = F.prog - (Q.trackLap(F.prog) - 1) * L;
      const d = Math.min(...cxs.mb.filter((b) => !(b.t > 0)).map((b) => (b.s - here + L) % L));
      if (d < 70) warn = `🎁 ${Math.round(d)} 公尺 坐騎盲盒！`;
    }
    const mine = meSlots(s);
    const crash = cxs && [...cxs.ev, ...cxs.cross].find(e => e.fellAt != null && mine.includes(e.hitBy) && s.t - e.fellAt < 2.8);
    if (F.fin) warn = '';
    if (crash && s.t - crash.fellAt < .56) warn = '';
    else if (crash) warn = crash.down ? '厚 你怎麼開這麼快' : crash.side > 0 ? '你怎麼開車的' : '要禮讓行人欸';
    kw.classList.toggle('scold', !!crash);
    setTxt(kw, warn); kw.hidden = !warn;
    // 狀態廣播：狀態「一變」才用口語短句喊一次、2.6 秒後收掉；常駐的體力／野性改顯示在下方速度表的量條
    const V = cxs && Q.VEHICLES[F.car], now = performance.now();
    const gangHold = F.hold > 0 && F.car === 'jiao' && cxs?.ev.some((e) => e.k === 'gang' && Math.abs(e.s - F.prog) < 20);
    const hex = F.kmT > 0 ? F.kmk : '';
    const cur = { sk: F.ksa > 0, hex: hex && hex + F.fate, flash: F.blind > 0, cam: F.camFlash > 0, slip: F.slip > 0 && F.spin > 0, car: F.car, it: F.it || '', rush: !!F.rush, bolt: F.bolt > 0, eat: F.eat > 0, pant: F.pant > 0, spin: F.spin > 0, gang: !!gangHold, cop: F.hold > 0 && !gangHold,
      lure: !!(V?.lure && F.wild && !(F.eat > 0) && cxs && Q.chaos.lureOf(s, F)), wild: !!F.wild, low: !!(V?.sta && F.sta < 30) };
    if (kSay && !s.over) {
      const p = kSay.p, on = (k) => cur[k] && !p[k];
      // 變身、被 8+9 攔轎、起飛、落地、神明保佑：world3d 的 kpop 已經在畫面中間跳大字，這裡不重複喊
      const say = cur.car !== p.car ? ''
        : on('sk') && Q.kpow?.of(F)?.q ? `「${Q.kpow.of(F).q}」`
        : cur.hex && cur.hex !== p.hex ? (hex === 'fate' ? `小耕老師幫你算：${Q.KFATE[F.fate]}！` : hex === 'stamp' ? '靖雯超車！被蓋「補件」章，慢一格' : '被琪琪電到，腳軟慢一格～')
        : on('cam') ? '📸 測速照相咔嚓！超速 80 被拍定格！'
        : on('flash') ? '全車包膜閃到眼睛都花了～' : on('slip') ? '踩到豆花芋圓，滑倒啦～'
        : on('rush') ? '前方有信徒！轎班控制不住衝過去啦～' : on('lure') ? '是肉！山豬不聽騎士使喚啦！' : on('bolt') ? '哨子一響！山豬暴衝啦！'
        : on('eat') ? '山豬埋頭狂吃，走不動啦…' : on('cop') ? '警察攔車！乖乖停一下～' : on('spin') ? '打滑啦！轉圈圈～'
        : on('pant') ? '腳軟了！步輪車喘一下…' : on('low') ? '體力快沒了，省著點踩！'
        : V?.v === 'tame' && cur.car === p.car && cur.wild !== p.wild ? (cur.wild ? '放野！山豬看到肉會衝' : '收韁！山豬乖乖的，但慢一點')
        : cur.it && cur.it !== p.it ? `拿到${I?.n || '道具'}啦！` : '';   // 不再教按鍵（玩家嫌開場提示囉嗦）
      if (say) { kSay.t = say; kSay.until = now + 2600; setTxt(kc, say); kc.style.animation = 'none'; void kc.offsetWidth; kc.style.animation = ''; }
    }
    kSay = { ...(kSay || {}), p: cur };
    kc.hidden = F.fin || !!crash || !(kSay.until > now);
    // 個人技格、受影響標記、強光白幕
    const PW = cxs && Q.kpow && Q.kpow.of(F), skd = PW && F.ksk > 0 ? F.ksk / PW.cd : 0, sk = box.querySelector('.kSkill');
    sk.hidden = !PW || Q.isTouch;
    if (PW) {
      const src = `art/kart/powers/${PW.ic}.webp${assetVersion}`;
      if (sk.firstChild.getAttribute('src') !== src) sk.firstChild.src = src;
      setVar(sk.children[1], 'cd', skd.toFixed(3));
      sk.classList.toggle('ready', !skd && !F.fin); sk.classList.toggle('on', F.ksa > 0);
      setTxt(sk.children[2], skd ? String(Math.ceil(F.ksk)) : pk(0, 'S')); setTxt(sk.lastChild, PW.n);
    }
    const hx = box.querySelector('.kHex'), hk = hex === 'fate' ? (F.fate > 0 ? 'good' : F.fate < 0 ? 'bad' : 'even') : hex;
    hx.hidden = !hk || !!F.fin;
    if (hk && hx.dataset.k !== hk + F.fate) {
      hx.dataset.k = hk + F.fate; hx.className = 'kHex ' + (hex === 'fate' ? 'fate ' : '') + hk;
      hx.firstChild.src = `art/kart/powers/${hex === 'fate' ? 'fate' : hex === 'stamp' ? 'stamp' : 'heart'}.webp${assetVersion}`;
      setTxt(hx.lastChild, hex === 'fate' ? `${Q.KFATE[F.fate]}　${F.fate ? (F.fate > 0 ? '+' : '−') + Math.abs(F.fate) : '速度不變'}` : hex === 'stamp' ? '補件' : '被電到 −1');
    }
    if (!hk) delete hx.dataset.k;
    const kf = box.querySelector('.kFlash'), fa = F.fin ? 0 : Math.max(F.blind > 0 ? Math.min(0.94, F.blind / 0.4) : 0, F.camFlash > 0 ? Math.min(0.92, F.camFlash / 0.25) : 0);   // 一次漸入漸退；camFlash 為測速照相快門白閃
    setVar(kf, 'a', fa.toFixed(2)); kf.classList.toggle('on', fa > 0);
    ki.classList.toggle('has', !!I); if (itemPic && ki.firstChild.getAttribute('src') !== itemPic) ki.firstChild.src = itemPic; setTxt(ki.lastChild, I ? I.n : '道具');
    const kn = box.querySelector('.kNitro');   // 量條：卡丁車＝兩格氮氣；步輪車＝體力（兩格各 50）；山豬＝野性亮／收韁暗；神轎沒有
    setTxt(kn.firstChild, (!V || V.v === 'nitro' ? 'N₂O' : V.sta ? '體力' : V.v === 'tame' ? (F.wild ? '野性' : '收韁') : '神轎') + (F.mT > 0 && F.car !== 'kart' ? ` 剩${Math.ceil(F.mT)}秒` : ''));   // 坐騎剩幾秒變回卡丁車
    kn.querySelectorAll('i').forEach((e, i) => {
      const f = !V || V.v === 'nitro' ? (i < F.nb ? 1 : i === F.nb ? F.n || 0 : 0) : V.sta ? Math.min(1, Math.max(0, (F.sta - i * 50) / 50)) : V.v === 'tame' ? (F.wild ? 1 : 0) : 0;
      setVar(e, 'f', f.toFixed(2)); e.classList.toggle('full', f >= 1); e.hidden = !!V?.pray;   // 神轎沒有加速鍵，只留「神轎」字樣
    });
    if (Q.isTouch) {
      const pad = $('.kartPad'), id = Q.CHARS[F.c].id;
      if (pad.dataset.driver !== id) {   // 換駕駛：DRIVE 外圈帶自己角色的代表色
        pad.dataset.driver = id;
        $('#touch').style.setProperty('--me-cc', Q.CH_COL[F.c]);
      }
      const item = pad.querySelector('[data-k="A"]'), ip = item.querySelector('.ic'), want = itemPic || 'art/ui/k_item.webp';   // 有道具：鍵上直接換成那個道具
      item.classList.toggle('has', !!I); if (ip.getAttribute('src') !== want) ip.setAttribute('src', want);
      const itemName = I ? `使用道具，${I.n}` : '道具';
      if (item.getAttribute('aria-label') !== itemName) item.setAttribute('aria-label', itemName);
      const nb = pad.querySelector('.kN2o'); nb.classList.toggle('none', !(F.nb > 0)); setTxt(nb.lastChild, F.nb > 1 ? String(F.nb) : '');   // 加速：存兩格就標 2
      const skb = pad.querySelector('.kSk'); skb.hidden = !PW;
      if (PW) {
        const src = `art/kart/powers/${PW.ic}.webp${assetVersion}`, ic = skb.firstChild;
        if (ic.getAttribute('src') !== src) ic.setAttribute('src', src);
        setVar(skb, 'cd', skd.toFixed(3)); skb.classList.toggle('ready', !skd && !F.fin);
        if (skb.getAttribute('aria-label') !== '個人技：' + PW.n) skb.setAttribute('aria-label', '個人技：' + PW.n);
      }
      pad.querySelector('.kDrive').classList.toggle('hot', !!F.dr && F.dc >= KC.driftCharge);   // 甩夠久（放開會加速）：外圈變橘
    }
    const g = box.querySelector('.kMap').getContext('2d'), M = kMap;
    g.clearRect(0, 0, 320, 320); g.lineJoin = 'round';
    g.strokeStyle = 'rgba(35,34,46,.6)'; g.lineWidth = 24; g.stroke(M.path);
    const branch=Q.trackLap(F.prog)===KC.laps ? M.office : M.loop;
    g.stroke(branch); g.strokeStyle='#fff'; g.lineWidth=12; g.stroke(M.path);
    g.strokeStyle=branch===M.office ? '#dce978' : '#fff'; g.stroke(branch);
    if (s.cx && branch === M.loop && M.shortcut) {   // 混亂版前兩圈顯示跨草地真捷徑金色虛線
      g.save(); g.setLineDash([16, 12]); g.strokeStyle = '#ffd54f'; g.lineWidth = 10; g.stroke(M.shortcut); g.restore();
    }
    for (const f of [...s.fighters].sort((a, b) => (a === F) - (b === F))) {   // 自己畫在最上面
      g.beginPath(); g.arc(M.ox + f.x * M.k, M.oz - f.z * M.k, f === F ? 16 : 10, 0, 7);
      g.fillStyle = f.team === 0 ? Q.PCOLORS[f.slot] : '#78909c'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#23222e'; g.stroke();
    }
    const E = Q.BOSS.entry, cnt = s.intro > 0 ? (s.intro <= E.count ? String(Math.max(1, Math.ceil(s.intro - 1e-6))) : '') : s.t < E.go ? '開始！' : '';
    // 與顯示同一拍，包含客戶端快照，避免事件及畫面各播一次。
    if (cnt && cnt !== kartBeat) Q.sfx('kcount', { n: Number(cnt) || 0 });
    kartBeat = cnt;
    setTxt($('#gameText'), cnt || `第 ${F.place || F.rank} 名！`);
    $('#gameText').hidden = !cnt && !s.over;
  }
  function hud(s) {
    if (s.kart) return kartHud(s);
    if (document.body.classList.contains('kartOn')) { Q.resetTouch(); Q.kartAlive?.dispose?.(); }
    $('#hud').classList.remove('kart'); document.body.classList.remove('kartOn');
    const fs = s.fighters.filter((f) => f.of === undefined);   // 黑化分身不列血條（魔王在最後 = 最右）
    const box = $('#hud'), key = fs.map((f) => f.slot + ':' + f.c).join(',');
    if (key !== hudKey) {
      hudKey = key;
      box.classList.toggle('many', fs.length > 2);
      box.replaceChildren(...fs.map((f, i) => {
        const T = skillTips(f), tipOn = (e, k) => { if (T[k]) { e.dataset.tipT = T[k][0]; e.dataset.tipD = T[k][1]; } return e; };
        const skill = (n, lab) => tipOn(el('span', 'sk sk' + n, el('em', '', lab)), n === 1 ? 'Q' : 'E');
        const card = el('div', 'hc' + (fs.length <= 2 && i % 2 ? ' R' : '') + (f.boss ? ' boss' : ''),
          Q.headEl(f.c, 64),
          el('div', 'hb',
            el('div', 'hn', el('b', '', Q.tag(f))),
            el('div', 'bar', el('i', 'trail'), el('i', 'hp'), el('span', 'pct')),
            el('div', 'sks', skill(1, '技一'), skill(2, '技二'), tipOn(el('span', 'sa', el('i', ''), el('em', '', '必殺')), 'S'))));
        card.style.setProperty('--pc', Q.PCOLORS[f.slot]);
        return card;
      }));
    }
    fs.forEach((f, i) => {
      const d = box.children[i]; if (!d) return;
      const left = f.out ? 0 : Math.max(0, Q.hpMax(f) - f.dmg), hp = left / Q.hpMax(f);
      setVar(d, 'hp', hp.toFixed(3));
      d.classList.toggle('low', !f.out && hp < 0.25);
      d.classList.toggle('out', f.out);
      setTxt(d.querySelector('.pct'), f.out ? 'KO' : String(Math.ceil(left)));
      // 技能：剩餘冷卻比例畫成轉圈遮罩，沒好時顯示剩幾秒；必殺：量表從 0 充到滿，滿了閃光
      const kit = Q.kitOf(f.c, f.boss);
      for (const n of [1, 2]) {
        const e = d.querySelector('.sk' + n), left = f['cd' + n];
        if (kit['s' + n].passive) { setVar(e, 'p', '0'); e.classList.toggle('ok', f.peid > 0); setTxt(e.firstChild, '被動'); continue; }   // 被動技：發動中才亮
        setVar(e, 'p', (left > 0 ? Math.min(1, left / kit['s' + n].cd) : 0).toFixed(2));
        e.classList.toggle('ok', !(left > 0));
        setTxt(e.firstChild, left > 0 ? String(Math.ceil(left)) : n === 1 ? '技一' : '技二');
      }
      const sa = d.querySelector('.sa'), full = !(f.cd > 0);
      setVar(sa, 'p', (full ? 1 : 1 - Math.min(1, f.cd / Q.SP[Q.CHARS[f.c].sp].cd)).toFixed(2));
      sa.classList.toggle('ok', full);
      setTxt(sa.lastChild, full ? '必殺 OK' : '必殺');
      Q.setFace(d.querySelector('.head'), f.c, Q.faceKey(f, s));   // 有表情組的角色依戰況換表情
    });
    padIcons(s);
    const E = Q.BOSS.entry, cnt = s.intro > 0 ? (s.intro <= E.count ? String(Math.ceil(s.intro - 1e-6)) : '') : s.ent && s.t < E.go ? '開始！' : '';   // 魔王戰開場倒數
    setTxt($('#gameText'), cnt || 'GAME!');
    $('#gameText').hidden = cnt ? false : !s.over || !!s.puz;   // 解謎過關不喊 GAME!
  }

  // 技能說明（招名、冷卻、效果）：全部讀角色設定檔。電腦滑鼠移到血條旁的技能格、手機長按技能鍵就跳出來
  function skillTips(f) {
    const C = Q.CHARS[f.c], kit = Q.kitOf(f.c, f.boss), cd = (s) => (s.cd ? `（冷卻 ${s.cd} 秒）` : '');
    const sk = (n, lab) => { const s = kit['s' + n]; return [`${lab}・${s.n || C['s' + n].n}${s.passive ? '（被動）' : cd(s)}`, s.info || C['s' + n].d]; };
    const T = { A: [`普攻・${C.atk.n}`, C.atk.d], Q: sk(1, '技一'), E: sk(2, '技二') };
    if (!f.boss) T.S = [`必殺・${C.spName}（集滿能量）`, C.spDesc];   // 魔王不放一般必殺
    return T;
  }
  const tipBox = $('#skTip');
  function showTip(e) {
    tipBox.replaceChildren(el('b', '', e.dataset.tipT), el('span', '', e.dataset.tipD)); tipBox.hidden = false;
    const r = e.getBoundingClientRect(), w = tipBox.offsetWidth, h = tipBox.offsetHeight;
    tipBox.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    tipBox.style.top = (r.top > innerHeight / 2 ? r.top - h - 8 : r.bottom + 8) + 'px';   // 下半部的按鈕往上開、上方血條往下開
  }
  const hideTip = () => { tipBox.hidden = true; };
  const tipEl = (e) => e.target.closest && e.target.closest('[data-tip-t]');
  document.addEventListener('pointerover', (e) => { const t = tipEl(e); if (t && e.pointerType === 'mouse') showTip(t); });
  document.addEventListener('pointerout', (e) => { const t = tipEl(e); if (t && e.pointerType === 'mouse' && !t.contains(e.relatedTarget)) hideTip(); });
  document.addEventListener('contextmenu', (event) => {
    if (screen === 'battle' && event.target.id === 'game') event.preventDefault();
  });

  // 手機按鈕：換成自己角色的招式圖示；冷卻中變暗＋指針轉一圈＋剩餘秒數；被禁技時技能鍵變灰
  let padC = -1;
  function padIcons(s) {
    if (!Q.isTouch) return;
    const me = mode === 'client' ? room && room.you : 0, f = s.fighters.find((x) => x.slot === me);
    if (!f) return;
    const C = Q.CHARS[f.c], kit = Q.kitOf(f.c, f.boss), btn = (k) => $(`.pad [data-k="${k}"]`);
    if (padC !== f.c) {   // 12/11：圖示換成 Colab 畫的 3D Q 版招式道具（art/ui/），必殺鍵放自己的大頭，按鍵底色是自己角色的代表色；圖載不到就退回原本的向量圖示
      padC = f.c; $('#touch').style.setProperty('--me-cc', Q.CH_COL[f.c]);
      for (const [k, id, ic, lab] of [['A', C.id, 'atk', C.atk.n], ['Q', C.id, 's1', C.s1.n], ['E', C.id, 's2', C.s2.n], ['S', C.id, 'sp', C.spName],
        ['J', null, 'jump', '跳'], ['V', null, 'dodge', '閃避'], ['B', null, 'block', '防禦']]) {
        const b = btn(k), pic = ic === 'sp' ? Q.headEl(f.c, 96) : new Image();
        if (ic !== 'sp') { pic.alt = ''; pic.src = `art/ui/${id ? id + '_' : ''}${ic}.webp${assetVersion}`; pic.onerror = () => pic.replaceWith(document.createRange().createContextualFragment(Q.icon(id, ic))); }
        pic.classList.add('ic');
        b.replaceChildren(pic); b.insertAdjacentHTML('beforeend', '<i class="cd"></i><b></b>'); b.setAttribute('aria-label', lab);
      }
    }
    for (const [k, left, full] of [['Q', f.cd1, kit.s1.cd], ['E', f.cd2, kit.s2.cd], ['S', f.cd, Q.SP[C.sp].cd], ['V', f.dg, Q.TUNE.dodge.cd * (C.dodgeCd || 1)]]) {
      if (k === 'E' && kit.s2.passive) { btn(k).classList.toggle('lock', !(f.peid > 0)); continue; }   // 被動技：平常變淡，正在吸沛董時亮起
      const b = btn(k), on = left > 0;
      b.classList.toggle('cool', on);
      setVar(b, 'p', on ? Math.min(1, left / full).toFixed(3) : '0');
      setTxt(b.lastChild, on ? String(Math.ceil(left)) : '');
      if (k !== 'V') b.classList.toggle('lock', f.mute > 0);
    }
    btn('S').classList.toggle('ready', !(f.cd > 0));
  }

  // ===== 主迴圈 =====
  function clientState(now) {
    if (!snaps.length) return null;
    const b = snaps[snaps.length - 1];
    if (snaps.length < 2) return b.st;
    const a = snaps[0], k = Math.min(1, (now - b.t) / Math.max(16, b.t - a.t));
    return { ...b.st, fighters: b.st.fighters.map((f) => {
      const o = a.st.fighters.find((x) => x.slot === f.slot);
      if (o && b.st.pop && (f.trapped || Math.hypot(f.x - o.x, f.y - o.y) > 1)) return f;
      return o ? { ...f, x: o.x + (f.x - o.x) * k, y: o.y + (f.y - o.y) * k, z: o.z + (f.z - o.z) * k, ...(f.h !== undefined && o.h !== undefined ? { h: o.h + Math.atan2(Math.sin(f.h - o.h), Math.cos(f.h - o.h)) * k, gy: o.gy + (f.gy - o.gy) * k } : {}) } : f;   // 卡丁車車頭方向：繞最短的那一邊補間
    }) };
  }
  // 規則固定 60Hz，螢幕 120／144Hz 或 rAF 抖動時，有的畫面跑 0 步、有的跑 2 步 → 角色一頓一頓。
  // 畫面改畫「上一步 → 這一步」之間的位置（晚 1 步 ≈ 16ms，換來等速移動）；瞬移（>200px）、卡丁車、靜止中不補間
  function smooth(s, a) {
    if (!prevF || s.kart || s.frz > 0 || a <= 0) return s;
    const b = 1 - a;
    const limit = s.pop ? 1 : 200;
    return { ...s,
      fighters: s.fighters.map((f) => { const o = prevF.get(f.slot); return o && !(s.pop && f.trapped) && Math.abs(f.x - o.x) < limit && Math.abs(f.y - o.y) < limit ? { ...f, x: o.x + (f.x - o.x) * a, y: o.y + (f.y - o.y) * a, z: o.z + (f.z - o.z) * a, walk: o.walk + (f.walk - o.walk) * a } : f; }),
      projs: (s.projs || []).map((p) => ({ ...p, x: p.x - p.vx * Q.DT * b, y: p.y - (p.vy || 0) * Q.DT * b })) };
  }
  function pushBattleState() {
    Q.net.broadcast(`{"t":"s","st":${Q.snapshot(st)},"ev":${JSON.stringify(pendingEv)}}`);
    pendingEv = [];
  }
  let graphicsLost = false;
  const graphicsWait = $('#graphicsWait'), canvas = $('#game');
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    graphicsLost = true;
    if (document.body.classList.contains('popOn')) return;
    graphicsWait.hidden = false;
    Q.resetInput();
    if (screen === 'battle' && mode === 'client') Q.net.send({ t: 'in', b: 0 });
  });
  canvas.addEventListener('webglcontextrestored', () => {
    graphicsLost = false;
    graphicsWait.hidden = true;
    last = performance.now();
    acc = 0;
    lastBits = -1;
  });
  const portrait = matchMedia('(pointer: coarse) and (orientation: portrait)');   // 與 CSS #rotate 同一條件
  portrait.addEventListener('change', Q.resetTouch);
  document.addEventListener('visibilitychange', () => {
    if (st?.pop) { last = performance.now(); acc = 0; }
  });
  // 120／144Hz 手機每次 rAF 都重畫 → 顯卡工作量翻倍、一頓一頓。規則本來就是 60Hz，間隔不到 10ms 的那張跳過（90Hz 照畫）
  // 對戰中最近 90 張有一半以上超過 24ms（低於約 40fps）→ 降一級解析度（Q.gfx 最多到 3，只降不升，同一次開啟都有效）
  let drawN = 0, slowN = 0, fpsN = 0, fpsT = 0;
  const fpsEl = /[?&]fps\b/.test(location.search) && document.body.appendChild(document.createElement('div'));   // 網址加 ?fps 顯示每秒張數，手機回報卡頓用
  if (fpsEl) fpsEl.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:999;padding:4px 8px;border-radius:8px;background:#000a;color:#fff;font:700 .8rem/1 monospace;pointer-events:none';
  function frame(now) {
    if (ownScreen(screen)) { looping = false; return; }   // 空轉也會逼瀏覽器每格重算那頁的動畫；show() 換畫面時接回來
    requestAnimationFrame(frame);
    if (now - last < 10) return;
    const elapsed = Math.max(0, (now - last) / 1000), dt = Math.min(0.1, elapsed);
    last = now;
    if (fpsEl && ++fpsN === 30) { fpsEl.textContent = `${Math.round(30000 / (now - fpsT))} fps · 畫質 ${Q.gfx}`; fpsT = now; fpsN = 0; }
    if (screen === 'battle' && elapsed < .2 && Q.gfx < Q.GFX.length - 1) {   // 切背景、讀圖的長停頓不算
      drawN++; if (elapsed > .024) slowN++;
      if (drawN >= 90) { if (slowN > 45) { Q.gfx++; Q.onGfx?.(); } drawN = slowN = 0; }
    }
    if (graphicsLost && !document.body.classList.contains('popOn')) return;
    if (screen !== 'battle') {
      if (!document.body.classList.contains('popMenuOn')) Q.renderMenu(now / 1000, dt);
      return;
    }
    let view = st;
    if (mode === 'local' || mode === 'host') {
      if (!st.mid) st.mid = Q.prof.newMid();   // 這一場的編號：跟著畫面同步給客戶端，伺服器用來對同一場的多方回報、防重複結算
      // 爆爆樂留住前景掉幀的時間，避免低幀率拉長水球秒數。分批追上，隱藏分頁時暫停。
      if (st.pop) acc = document.hidden ? 0 : acc + elapsed;
      else acc += dt;
      if (mode === 'local' && (portrait.matches || $('#keysBox').matches(':popover-open'))) {
        acc = 0;
        if (st.pop) Q.takePopPress();
      }
      let budget = st.pop ? Math.min(acc, 1) : acc;
      let popBroadcast = false;
      while (st.pop ? Q.pop.due(budget, Q.DT) : budget >= Q.DT) {
        acc = Math.max(0, acc - Q.DT);
        budget -= Q.DT;
        // 對戰電腦時只有一個真人：兩組鍵盤都能操作 P1
        const oneKeyboard = mode === 'host' || cfg.vsCpu;
        const inputs = {};
        if (st.pop && Q.pop.due(acc, Q.DT)) {
          // 追上舊畫面的時間時沿用上一筆按住的鍵。新按下的水球和道具從當前這一步開始。
          for (const f of st.fighters) if (!f.cpu) inputs[f.slot] = f.prev;
        } else {
          inputs[0] = oneKeyboard ? Q.inputAny() : Q.inputP1();
          if (!oneKeyboard) inputs[1] = Q.inputP2();
          if (st.pop) {
            inputs[0] = Q.pop.input(inputs[0], Q.takePopPress(oneKeyboard ? undefined : 0));
            if (!oneKeyboard) inputs[1] = Q.pop.input(inputs[1], Q.takePopPress(1));
          }
          // 玩家切到背景後就不再送按鍵：超過 0.5 秒沒收到就當放開，角色不會一直跑出場
          if (mode === 'host') for (const p of room.players) if (p.slot && !p.cpu) {
            const active = performance.now() - (p.inpT || 0) < 500, held = active ? p.inp : 0;
            // 0.5 秒過期只管「按住」；單按的水球／道具是已送達的事件，主機卡頓時也照樣生效
            inputs[p.slot] = st.pop ? Q.pop.input(held, p.popPress) : held;
            p.popPress = 0;
          }
        }
        for (const f of st.fighters) if (f.cpu && !cpus[f.slot]) cpus[f.slot] = aiNew(f.boss ? 'boss' : 'ref');   // 黑化分身（魔王、凱哥戰勝自己）中途才出現：用基準電腦
        for (const k in cpus) inputs[k] = st.pop ? (Q.popAI ? Q.popAI(st, +k, cfg.lv) : 0) : Q.ai ? Q.ai(st, +k, cpus[k].lv ? cpus[k] : cpus[k] = Q.aiNew(cpus[k].want)) : 0;
        prevF = new Map(st.fighters.map((f) => [f.slot, { x: f.x, y: f.y, z: f.z, walk: f.walk }]));
        Q.step(st, inputs);
        for (const e of st.events) { (st.pop ? Q.popView.event : Q.fx)(e); Q.prof.ev(e, st, 0); if (mode === 'host') pendingEv.push(e); }
        st.events = [];
        if (mode === 'host' && ++tick % 2 === 0) {
          if (st.pop) popBroadcast = true;
          else pushBattleState(); // 30Hz 廣播
        }
      }
      if (popBroadcast) pushBattleState();
      view = smooth(st, Math.min(1, acc / Q.DT));
    } else if (mode === 'client') {
      const b = Q.inputAny();
      const pop = document.body.classList.contains('popOn'), p = pop ? Q.takePopPress() : 0;
      if (p || b !== lastBits || now - lastSend > 150) {
        Q.net.send(pop ? { t: 'in', b, p } : { t: 'in', b });
        lastBits = b; lastSend = now;
      }
      view = clientState(now);
      // 房主把遊戲切到背景時，房主那邊整局會暫停：超過 1.5 秒沒收到畫面就提示，不要讓人以為當機
      const lag = snaps.length && now - snaps[snaps.length - 1].t > 1500;
      if ($('#waitHost').hidden === !!lag) $('#waitHost').hidden = !lag;
    }
    if (!view) {
      if (!document.body.classList.contains('popOn')) Q.renderMenu(now / 1000, dt);
      return;
    }
    keysView = view;
    Q.prof.tick(view, mode === 'client' ? (room ? room.you : 0) : 0);
    renderPuz(view);
    if (view.pop) {
      Q.popView.render(view, now / 1000, meSlots(view));
      Q.popView.hud(view, meSlots(view));
    } else {
      Q.render3d(view, now / 1000, dt, meSlots(view));
      Q.music.rate(view.rage ? 1.15 : 1);
      hud(view);
    }
    if (view.over && !(view.frz > 0) && !resultTimer) {
      // 成就、戰績、獎勵：每一場只在這裡結算一次（劇情章節、卡丁車、爆爆樂、大亂鬥都會經過這裡）
      Q.prof.end(view, { me: mode === 'client' ? (room ? room.you : 0) : 0, game: storyOn() ? 'story' : game(), online: mode === 'host' || mode === 'client', room: room && room.code });
      if (view.kart && !kartOnly()) {   // 劇情玩命關頭：看完抵達名次 → 紅門過場 → 第二章（客戶端等房主訊息）
        new Image().src = Q.SCENE_PIC.door.img + '?v=' + ASSET_VER;
        resultTimer = setTimeout(() => { if (screen === 'battle' && mode !== 'client' && st && st.kart) ksStart('kart') || advanceChapter(); }, 4000);
      }
      else if (!view.puz) resultTimer = setTimeout(() => {   // 玩命關頭：看完抵達畫面再結算；打贏魔王：先演結局三幕（客戶端也自己開演，台詞跟房主）
        if (screen === 'battle' && twistTimer === null) storyClear(view) ? ksStart('end', ksN(view)) : showResult();
      }, view.kart ? 4000 : 1500);
      else { resultTimer = -1; if (mode !== 'client') advanceChapter(); }
    }
  }
  requestAnimationFrame(frame);

  // ===== 按鈕 =====
  document.addEventListener('pointerdown', Q.unlockAudio);
  document.addEventListener('keydown', Q.unlockAudio);
  // 兩指同時操作不准縮放畫面：iOS Safari 不理 user-scalable=no，CSS touch-action 也擋不全，所以 JS 再擋一次
  for (const k of ['gesturestart', 'gesturechange']) document.addEventListener(k, (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  // 選單點擊：音效＋點的位置冒出光圈與火花（對戰的觸控按鈕不算）。捕獲階段先跑：按鈕自己的處理可能把它從畫面換掉
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button, .slot[role=button]');
    if (!b || b.closest('#touch')) return;
    const pick = b.classList.contains('tile');
    Q.sfx(pick ? 'pick' : 'ui');
    const r = b.getBoundingClientRect(), fx = el('div', 'clickfx' + (pick ? ' pick' : ''));
    fx.style.left = (e.detail ? e.clientX : r.left + r.width / 2) + 'px';   // 鍵盤按的（detail 0）：從按鈕中間冒
    fx.style.top = (e.detail ? e.clientY : r.top + r.height / 2) + 'px';
    for (let i = 0; i < 8; i++) { const s = el('i', ''); s.style.setProperty('--a', i * 45 + 'deg'); fx.append(s); }
    document.body.append(fx); setTimeout(() => fx.remove(), 600);
  }, true);
  // 設定：音量拖動即時生效、存本機；音效拉完響一聲試聽
  for (const [id, k] of [['#volMusic', 'music'], ['#volSfx', 'sfx']]) {
    const r = $(id), out = r.nextElementSibling, show = () => { out.textContent = r.value; r.style.setProperty('--v', r.value + '%'); };
    r.value = Q.vol(k); show();
    r.oninput = () => { Q.unlockAudio(); Q.vol(k, r.value); show(); };
    if (k === 'sfx') r.onchange = () => Q.sfx('hit', { n: 300 });
  }
  // 設定：電腦按鍵。點格子 → 等下一個按鍵（Esc 取消）；鍵已被別的動作用掉就對調。選角頁那行提示也跟著更新
  const KEY_ACTS = [['U', '上／前進'], ['D', '下／倒車'], ['L', '左'], ['R', '右'], ['J', '跳／甩尾'], ['A', '攻擊／道具／放水球'], ['Q', '技能一／切換道具'],
    ['E', '技能二'], ['S', '必殺／使用道具'], ['B', '防禦'], ['V', '閃避／加速']];
  let keyWait = null;
  const keysetHint = $('#keysetHint'), keysetTip = keysetHint.textContent;
  function renderKeys(msg) {
    $('#keysetBody').replaceChildren(...KEY_ACTS.map(([a, name]) => el('tr', '', el('th', '', name), ...[0, 1].map((p) => {
      const b = el('button', 'keycap', keyWait && keyWait.p === p && keyWait.a === a ? '按一個鍵…' : pk(p, a));
      b.type = 'button'; b.dataset.k = p + a; b.setAttribute('aria-label', `玩家 ${p + 1} ${name}：${pk(p, a)}`);
      if (b.textContent === '按一個鍵…') b.classList.add('wait');
      b.onclick = () => { keyWait = { p, a }; renderKeys(); $('#keysetBody').querySelector('.wait').focus(); };
      return el('td', '', b);
    }))));
    keysetHint.textContent = msg || keysetTip;
    $('#keysetReset').disabled = Q.keys.isDefault();
    const k = (a) => `${pk(0, a)} 或 ${pk(1, a)}`;
    $('#keysLine').textContent = `鍵盤：${mv(0)} 或 ${mv(1)} 移動　${k('J')} 跳　${k('A')} 攻擊　${pk(0, 'Q')}／${pk(0, 'E')} 或 ${pk(1, 'Q')}／${pk(1, 'E')} 技能　${k('S')} 必殺　${k('B')} 防禦　${k('V')} 閃避（滑鏟）`;
  }
  document.addEventListener('keydown', (e) => {   // 捕獲階段先攔：改鍵時這一下不會被當成遊戲操作或「離開」
    if (!keyWait) return;
    const { p, a } = keyWait; keyWait = null;
    if (screen !== 'settings') return renderKeys();   // 已離開設定頁：取消，這一下照常
    e.preventDefault(); e.stopImmediatePropagation();
    renderKeys(e.code === 'Escape' || Q.keys.set(p, a, e.code) ? '' : `「${Q.keys.label(e.code)}」不能用，換一個鍵。`);
    $(`#keysetBody [data-k="${p}${a}"]`).focus();
  }, true);
  $('#settings [data-back]').addEventListener('click', () => { if (keyWait) { keyWait = null; renderKeys(); } });   // 離開設定頁就取消等待
  $('#keysetReset').onclick = () => { keyWait = null; Q.keys.reset(); renderKeys('已恢復預設按鍵。'); };
  renderKeys();
  // Esc：對戰中離開，其他畫面按「返回／離開」
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || screen === 'title' || $('#keysBox').matches(':popover-open')) return;   // 操作說明開著：Esc 只關說明
    // 物語有自己的 Esc 處理，先關閉當前面板，不要同時離開小鎮。
    if (screen === 'town' && (Q.town?.world?.inRoom?.() || Q.map?.isOpen() || Q.play?.isOpen() || Q.build?.isOn())) return;
    const b = screen === 'battle' ? $('#btnQuit') : [...document.querySelectorAll(`#${screen} [data-back], #${screen} #btnLeave`)].find((x) => x.offsetParent);
    if (b) b.click();
  });
  const on = (id, f) => { $(id).onclick = f; };
  function advanceChapter() {
    if (!chap || !st || !st.over) return;
    const next = Q.nextChapter(chap.ch);
    if (next >= 0) startChapter(chap.team, next, Q.carryOut(st), null);
  }
  function selectLocal(vsCpu) {
    cfg.vsCpu = vsCpu;
    cfg.n = vsCpu && selectedGame !== 'kart' ? 1 : 0;
    if (selectedGame === 'rich') picks = [picks[0], Q.RND, Q.RND, Q.RND];
    act = 0;
    show('select');
    renderSelect();
  }
  function openOnline() {
    show('online');
    msg('');
  }
  // 首頁五種玩法 → 模式選單（單人／同機雙人／線上）
  document.querySelectorAll('#title [data-mode]').forEach((b) => { b.onclick = () => {
    const g = b.dataset.mode, M = MODES[g];
    selectedGame = g;
    $('#modeHeading').textContent = M.name;
    const art = $('#modeMenu .pop-menu-art');
    if (M.cover) { art.style.setProperty('--mode-cover', `url("${M.cover}")`); art.style.setProperty('--mode-thumb', `url("${M.cover.replace('.webp', '-s.webp')}")`); }   // 首頁卡片只載小張（-s），點進來才載大張；大張還沒到先墊小張
    else { art.style.removeProperty('--mode-cover'); art.style.removeProperty('--mode-thumb'); }
    show('modeMenu');
    $('#modeLocal').hidden = !!Q.isTouch || g === 'rich';   // 大富翁不做同機雙人：手牌會被看光
    $('#modeSolo').focus({ preventScroll: true });
  }; });
  on('#modeSolo', () => selectLocal(true));
  on('#modeLocal', () => { if (Q.isTouch) return; selectLocal(false); });
  on('#modeOnline', () => openOnline());
  on('#btnSettings', () => show('settings'));
  on('#btnFight', () => fightLocal('#btnFight'));
  on('#btnHost2', () => hostRoom(2));
  on('#btnHost4', () => hostRoom(seatMax()));
  on('#btnJoin', () => joinRoom($('#codeInput').value.trim()));
  $('#codeInput').onkeydown = (e) => { if (e.key === 'Enter') joinRoom(e.target.value.trim()); };
  on('#btnBack', goBack);
  addEventListener('popstate', () => {   // 對戰中按返回：等於按一下左上 ✕（線上、劇情要按兩下才離開）
    if (screen !== 'battle' && screen !== 'rich') return;
    history.pushState({ battle: 1 }, '');
    if (screen === 'rich') return Q.rich.back ? Q.rich.back() : Q.rich.done('home');
    $('#btnQuit').click();
  });
  on('#btnStart', () => {
    if (room && room.host && room.resume) { const r = room.resume; room.resume = null; mode = 'host'; return startChapter(r.team, r.ch, r.carry, '#btnStart'); }   // 房主重開房間：從斷掉的那一章接著打
    if (room && room.host && room.recruit) recruitGo(); else if (room && room.host && room.players.length >= 2) afterArt('#btnStart', hostStart, noArt(room.game) ? [] : room.players.map((p) => p.c)); });
  on('#btnLeave', () => {
    if (room && room.host && room.recruit && loot) { leaveRoom(); mode = 'local'; show('twist'); $('#twistTap').hidden = true; twistChoices(1); return; }   // 招募房不找了：回到神秘任務的選項
    leaveRoom(); show('online'); msg('');
  });
  on('#btnShare', async () => {   // 手機叫出分享選單（LINE 等）；電腦版複製連結
    const url = Q.mobile.roomUrl(room.code), title = ['pop', 'rich'].includes(room.game) ? MODES[room.game].name : '星鴻彰化大亂鬥';
    const text = room.recruit ? `來幫我打${Q.STORY.anon}！${title}` : room.game === 'rich' ? `來玩${title}，看誰先翻臉！` : `來跟我對戰！${title}`;
    try { if (navigator.share) return await navigator.share({ title, text, url }); } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(`${text} ${url}`); $('#btnShare').textContent = '已複製連結！'; setTimeout(() => { $('#btnShare').textContent = '分享邀請連結'; }, 2000); } catch (e) { $('#lobbyWait').textContent = url; /* 不能複製：把連結寫出來給他自己選 */ }
  });
  on('#btnQuit', (event) => {
    const keysBox = $('#keysBox');
    const keysOpen = keysBox.matches(':popover-open');
    const closeHelp = keysOpen || (event.detail > 0 && quitPressedWithKeys);
    quitPressedWithKeys = false;
    if (closeHelp) {
      if (keysOpen) keysBox.hidePopover();
      return;
    }
    if (screen === 'battle' && (room || st?.ch !== undefined) && !quitArmed) {   // 線上、劇情：怕誤觸，按第二下才離開
      quitArmed = true; $('#quitHint').hidden = false;
      setTimeout(() => { quitArmed = false; $('#quitHint').hidden = true; }, 2500);
      return;
    }
    quitArmed = false; $('#quitHint').hidden = true;
    if (room) leaveRoom();
    show('title');
  });
  on('#btnAgain', () => (st && st.ch !== undefined && chap ? startChapter(chap.team, chap.ch, chap.carry, '#btnAgain') : fightLocal('#btnAgain')));
  on('#btnLoot', startLoot);
  on('#btnLootH', startLoot);
  const continueStory = () => st?.pop?.story && st.winTeam === 0 ? (ksStart('stage') || advanceChapter()) : continueWithoutLoot();   // 爆爆樂通關：確認前往 → 先演魔王宣戰
  on('#btnStoryLocal', continueStory);
  on('#btnStoryHost', continueStory);
  on('#ksGo', () => { if (ksLead()) ksDone(); });
  on('#ksSkip', () => { if (ks && ksLead()) ksEnd(); });   // 跳過劇情：直接爆發接魔王戰（客戶端沒有這顆，跟房主走）
  on('#btnLootDone', () => {
    if (screen === 'loot' && mode !== 'client' && loot && lootTurn() === undefined) twist();
  });
  on('#btnRepick', () => { act = 0; show('select'); renderSelect(); });
  on('#btnHostAgain', () => (st && st.ch !== undefined && chap ? startChapter(chap.team, chap.ch, chap.carry, '#btnHostAgain') : afterArt('#btnHostAgain', hostStart, noArt(room.game) ? [] : room.players.map((p) => p.c))));
  on('#btnHostLobby', hostToLobby);
  document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => { if (room) leaveRoom(); if (Q.backTo === 'town' && Q.town && b.closest('#town') === null) { Q.backTo = null; return Q.town.open(); } Q.backTo = null; show('title'); }; });   // 從小鎮打開的圖鑑／排行榜，按返回回小鎮
  Q.initTouch($('#touch'));

  // 掃 QR / 分享連結進來：#1234 自動加入
  // 頁面已經開著時再點房間連結只會改網址 # 後面，不會重新載入 → 也要監聽 hashchange
  function joinCode(h) {
    if (room && room.code === h) return;
    if (screen === 'town') Q.town?.close?.();
    if (room) leaveRoom();
    show('online'); $('#codeInput').value = h; joinRoom(h);
  }   // 房間連結、收到邀請按加入
  const joinFromHash = () => {
    const h = location.hash.slice(1);
    if (!/^\d{4}$/.test(h)) return false;
    const join = () => {
      try { history.replaceState(null, '', location.href.split('#')[0]); } catch { /* 內嵌框架可能不允許 */ }
      joinCode(h);
    };
    if (Q.mobile.offerLineJoin(join)) show('title');
    else join();
    return true;
  };
  addEventListener('hashchange', joinFromHash);
  Q.artReady.then(() => {   // 角色圖都到了才進標題，避免空場地、隱形角色
    const was = +tab('richIn', ''); loadAI().catch(() => {});
    if (joinFromHash()) return;
    show('title');
    if (was && Date.now() - was > 20000 && (ticket()?.on || ticket()?.rich)) goBack();   // 大富翁玩到一半這一頁重新載入（閃退、手滑重新整理）：直接接回去。剛開就又壞掉的不自動接，免得一直重來
  });

  Q._debug = () => ({ screen, mode, st, room, snaps, startChapter }); // 測試用（startChapter：直接跳到某一章）
})(window.Q);
