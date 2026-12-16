// meta.js — 首頁玩家卡、玩家資料、成就紀錄、榮譽排行榜、星鴻圖鑑（畫面）。資料一律從 Q.prof（profile.js）拿，不另外記。
window.Q = window.Q || {};
(function (Q) {
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; for (const k of kids) if (k != null) e.append(k); return e; };
  const img = (src, alt = '') => { const i = new Image(); i.src = src; i.alt = alt; i.loading = 'lazy'; i.decoding = 'async'; return i; };
  const P = () => Q.prof.get();
  const MAIN = Q.CAST.filter((c) => c < 8);
  const charId = (c) => Q.CHARS[c].id;
  const titleName = (id) => (Q.achvById[id] || {}).title || '';
  const fmtDate = (ms) => { const d = new Date(ms); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`; };
  const tabs = (box, list, cur, pick) => {   // 分頁籤：role=tab、方向鍵可切
    box.replaceChildren(...list.map((t) => {
      const b = el('button', 'chip' + (t.k === cur ? ' on' : ''), t.n); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', t.k === cur);
      b.onclick = () => pick(t.k); return b;
    }));
  };

  // ===== 首頁玩家卡 =====
  let avaFor = -1;
  function homeCard(p) {
    $('#meNick').textContent = p.nick || Q.store.get('qsj.nick') || '新玩家';
    $('#meTitle').textContent = titleName(p.title) || (p.coins ? `金幣 ${p.coins}` : '點這裡設定暱稱與頭像');
    const n = Q.prof.achvDone(), all = Q.ACHV.length;
    $('#meAchv').textContent = `成就 ${n}/${all}`;
    $('#meBar').style.width = Math.round(n / all * 100) + '%';
    if (avaFor !== p.avatar) { avaFor = p.avatar; $('.meAva').replaceChildren(Q.headEl(p.avatar, 40)); }
  }
  Q.prof.onChange(homeCard);
  $('#meCard').onclick = () => { renderProfile(); Q.show('profile'); };
  $('#btnAchv').onclick = () => { renderAchv(); Q.show('achvScr'); };
  $('#btnLb').onclick = () => { renderLb(); Q.show('lbScr'); };
  $('#btnCodex').onclick = () => { renderCodex(); Q.show('codex'); };
  // 星鴻物語：劇情通關才開；第一次點才下載小鎮程式（版本號跟 meta.js 一樣，換版就換快取）
  let townLoading = null;
  const VER = (/[?&]v=(\w+)/.exec(document.querySelector('script[src*="meta.js"]')?.src || '') || [])[1] || '';
  // 每個資源只裝入一次。某一支失敗時保留其他已經執行的模組，避免重複綁定 UI。
  const resources = new Map();
  function loadOnce(path, ready) {
    if (resources.has(path)) return resources.get(path);
    const url = path + '?v=' + VER;
    const task = path.endsWith('.json') ? fetch(url).then(r => {
      if (!r.ok) throw new Error(path);
      return r.json();
    }).then(data => { Q.WORLD_ASSETS = data; }) : new Promise((ok, no) => {
      const css = path.endsWith('.css'), el = document.createElement(css ? 'link' : 'script');
      el.crossOrigin = 'anonymous';
      if (css) { el.rel = 'stylesheet'; el.href = url; }
      else { el.async = false; el.src = url; }
      el.onerror = () => { el.remove(); no(new Error(path)); };
      el.onload = () => !ready || Q[ready] ? ok() : el.onerror();
      (css ? document.head : document.body).append(el);
    });
    resources.set(path, task.catch(err => { resources.delete(path); throw err; }));
    return resources.get(path);
  }
  // 進小鎮要下載的檔案：唯一清單（loadTown、閒置預載、test/perf-budget.test.js 的大小預算都讀這裡）。
  // 一層一層載：同一層平行，上一層全部就緒才執行下一層相依程式，斷線不會留下半個 Q.town。
  const TOWN_STAGES = [
    [['css/town.css'], ['art/world/assets.json'],
      ['js/town-map.js', 'TOWN_MAP'], ['js/world/items.js', 'ITEMS'],
      ['js/world/regions.js', 'regions'], ['js/world/highways.js', 'highways'],
      ['js/world/transit.js', 'TRANSIT'], ['js/world/contract.js', 'WORLD_V1'],
      ['js/world/life/forage.js', 'FORAGE'], ['js/world/life/field.js', 'FieldTrips'],
      ['js/world/life/schedule.js', 'LIFE'], ['js/world/life/studio.css'],
      // 小鎮居民作息、好感、自願委託、建築玩法（Life 063）
      ['js/world/life/residents.js'], ['js/world/life/town-life.js'],
      ['js/world/life/town-life-view.js', 'TownLifeView'], ['js/world/life/town-life.css']],
    [['js/world/rules.js', 'WR']], [['js/world/landmarks.js', 'LANDMARKS']], [['js/world/geography.js', 'geography']],
    [['js/world/interior.js', 'interior']], [['js/town.js', 'town']], [['js/world/art.js', 'WorldArt']],
    [['js/world/life/studio.js']], [['js/world/research.js', 'research']],
    [['js/world/build.js', 'build'], ['js/world/play.js', 'play'], ['js/world/map.js', 'map']],
  ];
  async function loadTown() {
    for (const stage of TOWN_STAGES) await Promise.all(stage.map(([path, ready]) => loadOnce(path, ready)));
  }
  // 已解鎖的玩家停在標題畫面、瀏覽器閒下來時，用原生 prefetch 先把小鎮檔案抓進快取：只下載不執行，
  // 點「星鴻物語」就不用等網路。省流量模式、不在標題畫面（對戰中）都不做；每次開頁最多一次。（BRAWL-20261217-069）
  let prefetched = false;
  function prefetchTown() {
    if (prefetched || !Q.kaiOpen() || $('#title').hidden || navigator.connection?.saveData) return;
    prefetched = true;
    // 用 fetch 不用 <link rel=prefetch>：預載失敗不能觸發 index.html 的「CDN 壞了就整頁重載」error 監聽，失敗就算了。
    // 同網址、同 CORS 模式（跟 loadOnce 的 crossorigin=anonymous 一樣），HTTP 快取與 Service Worker 都會留給之後真的載入用。
    for (const [path] of TOWN_STAGES.flat()) fetch(path + '?v=' + VER, { mode: 'cors', credentials: 'same-origin', priority: 'low' }).catch(() => {});
  }
  const idle = (f) => setTimeout(() => (window.requestIdleCallback || setTimeout)(f, { timeout: 4000 }), 5000);
  const worldLock = () => { const w = $('#btnWorld'), open = Q.kaiOpen(); w.classList.toggle('soon', !open); w.setAttribute('aria-disabled', String(!open)); $('#btnWorld small').textContent = open ? '小鎮開放中' : '劇情通關後解鎖'; };
  worldLock(); idle(prefetchTown);
  new MutationObserver(() => { if (!$('#title').hidden) { worldLock(); idle(prefetchTown); } }).observe($('#title'), { attributes: true, attributeFilter: ['hidden'] });
  $('#btnWorld').onclick = () => {
    if (!Q.kaiOpen()) { const b = $('#btnWorld small'); b.textContent = '先把劇情模式打通吧！'; setTimeout(worldLock, 2400); return; }
    if (townLoading) return;
    $('#btnWorld small').textContent = '載入中…';
    townLoading = loadTown().then(() => {
      worldLock();
      if (!$('#title').hidden && Q.kaiOpen()) Q.town.open();
    }, () => { $('#btnWorld small').textContent = '載入失敗，再點一次'; })
      .finally(() => { townLoading = null; });
  };

  // ===== 玩家資料 =====
  let showCode = false;
  function renderProfile() {
    const p = P();
    $('#profAva').replaceChildren(Q.headEl(p.avatar, 96));
    const nick = $('#profNick'); if (document.activeElement !== nick) nick.value = p.nick || Q.store.get('qsj.nick') || '';
    const sel = $('#profTitle');
    sel.replaceChildren(el('option', '', '（不裝備稱號）'), ...Q.prof.titles().map((a) => { const o = el('option', '', a.title); o.value = a.id; return o; }));
    sel.options[0].value = ''; sel.value = p.title || '';
    const m = p.mats || {};
    $('#profWallet').replaceChildren(...[['coin', '金幣', p.coins], ['wood', '木材', m.wood], ['stone', '石材', m.stone], ['brick', '磚塊', m.brick]]
      .map(([k, n, v]) => el('span', 'w ' + k, el('i', '', ''), el('b', '', String(v || 0)), el('small', '', n))));
    const pickable = [...Q.CAST, ...(Q.kaiOpen() ? [Q.KAI] : [])];
    $('#profPick').replaceChildren(...pickable.map((c) => {
      const b = el('button', 'ava' + (c === p.avatar ? ' on' : ''), Q.headEl(c, 40)); b.type = 'button';
      b.setAttribute('aria-label', Q.nameOf(c)); b.setAttribute('aria-pressed', c === p.avatar);
      b.onclick = () => Q.prof.set({ avatar: c, fav: c }).catch(() => {}).finally(renderProfile);
      return b;
    }));
    const S = p.stats, rate = (w, g) => g ? Math.round(w / g * 100) + '%' : '—';
    $('#profStats').replaceChildren(...[
      ['星鴻快打', `${S.brawl.games} 場・勝 ${S.brawl.wins}（${rate(S.brawl.wins, S.brawl.games)}）・最長連勝 ${S.brawl.best}`],
      ['玩命關頭', `${S.kart.games} 場・冠軍 ${S.kart.champ}`],
      ['星鴻爆爆樂', `${S.pop.games} 場・勝 ${S.pop.wins}・擊破 ${S.pop.kos}`],
      ['劇情模式', `${S.story.games} 場・過關 ${S.story.wins}${p.story.clear ? '・已通關' : ''}`],
      ['多人遊玩', `${(S.multi || {}).games || 0} 場`],
    ].flatMap(([k, v]) => [el('dt', '', k), el('dd', '', v)]));
    const code = Q.prof.code();
    $('#profCode').textContent = !code ? '連上伺服器後產生' : showCode ? code : code.replace(/[0-9A-Z]/g, '•');
    $('#profShow').textContent = showCode ? '隱藏' : '顯示';
    $('#profShow').disabled = $('#profCopy').disabled = !code;
  }
  $('#profNick').onchange = (e) => Q.prof.set({ nick: e.target.value }).catch(() => {}).finally(() => { renderProfile(); homeCard(P()); });
  $('#profTitle').onchange = (e) => Q.prof.set({ title: e.target.value }).catch(() => { $('#profMsg').textContent = '稱號要連上伺服器才能裝備'; }).finally(renderProfile);
  $('#profShow').onclick = () => { showCode = !showCode; renderProfile(); };
  $('#profCopy').onclick = async () => { try { await navigator.clipboard.writeText(Q.prof.code()); $('#profMsg').textContent = '已複製恢復碼，請存在安全的地方。'; } catch (e) { showCode = true; renderProfile(); $('#profMsg').textContent = '無法自動複製，請手動抄下恢復碼。'; } };
  $('#profRestoreGo').onclick = async () => {
    const v = $('#profRestore').value;
    if (!v.trim()) return;
    $('#profMsg').textContent = '還原中…';
    try { await Q.prof.restore(v); $('#profRestore').value = ''; $('#profMsg').textContent = '還原成功！紀錄已經回來了。'; renderProfile(); }
    catch (e) { $('#profMsg').textContent = e.message; }
  };
  Q.prof.onChange(() => { if (!$('#profile').hidden) renderProfile(); });

  // ===== 成就紀錄 =====
  let achvCat = 'all';
  function renderAchv() {
    const p = P(), cfg = Q.prof.config(), n = Q.prof.achvDone();
    $('#achvSum').textContent = `已完成 ${n}/${Q.ACHV.length}（${Math.round(n / Q.ACHV.length * 100)}%）`;
    tabs($('#achvTabs'), [{ k: 'all', n: '全部' }, ...Q.ACHV_CATS], achvCat, (k) => { achvCat = k; renderAchv(); });
    $('#achvList').replaceChildren(...Q.ACHV.filter((a) => achvCat === 'all' || a.cat === achvCat).map((a) => {
      const got = p.achv[a.id], secret = a.hidden && !got, r = cfg && cfg.achv && cfg.achv[a.id];
      const reward = r ? [r.coins ? `${r.coins} 金幣` : '', ...Object.entries(r.mats || {}).map(([k, v]) => `${{ wood: '木材', stone: '石材', brick: '磚塊' }[k]} ${v}`)].filter(Boolean).join('、') : '';
      const badge = el('i', 'badge'); badge.dataset.cat = a.cat;
      return el('div', 'achv' + (got ? ' got' : '') + (secret ? ' secret' : ''), badge,
        el('div', 'tx', el('b', '', secret ? '？？？' : a.n), el('span', '', secret ? '隱藏成就：達成條件時就會揭曉' : a.d),
          el('small', '', [got ? `${fmtDate(got)} 達成` : '', reward && `獎勵：${reward}`, a.title && !secret ? `稱號「${a.title}」` : ''].filter(Boolean).join('　'))));
    }));
  }

  // ===== 榮譽排行榜 =====
  const BOARDS = [
    { k: 'brawl.wins', n: '快打勝場', unit: '勝' }, { k: 'brawl.rate', n: '快打勝率', pct: 1 }, { k: 'brawl.streak', n: '最長連勝', unit: '連勝' },
    { k: 'kart.champ', n: '車神冠軍', unit: '次' }, { k: 'kart.best', n: '賽道紀錄', time: 1 },
    { k: 'pop.wins', n: '爆爆樂勝場', unit: '勝' }, { k: 'pop.kos', n: '淘汰對手', unit: '次' },
    { k: 'all.achv', n: '成就完成度', unit: '項', allTime: 1 }, { k: 'all.score', n: '綜合積分', unit: '分' },
  ];
  const PERIODS = [{ k: 'week', n: '本週' }, { k: 'month', n: '本月' }, { k: 'all', n: '歷史累計' }];
  const KINDS = [{ k: 'all', n: '全部' }, { k: 'multi', n: '多人' }, { k: 'cpu', n: '含電腦' }, { k: 'solo', n: '單人' }];
  const lbQ = { board: 'all.score', period: 'week', kind: 'all' };
  let lbSeq = 0;
  async function renderLb() {
    const B = BOARDS.find((b) => b.k === lbQ.board);
    tabs($('#lbBoards'), BOARDS, lbQ.board, (k) => { lbQ.board = k; renderLb(); });
    tabs($('#lbPeriod'), PERIODS, lbQ.period, (k) => { lbQ.period = k; renderLb(); });
    tabs($('#lbKind'), KINDS, lbQ.kind, (k) => { lbQ.kind = k; renderLb(); });
    $('#lbPeriod').hidden = $('#lbKind').hidden = !!B.allTime;
    const list = $('#lbList'), seq = ++lbSeq;
    list.replaceChildren(el('li', 'lbEmpty', '讀取中…'));
    try {
      const r = await Q.prof.lb({ ...lbQ, ...(B.time ? { track: 0 } : {}) });
      if (seq !== lbSeq) return;
      const me = P().id;
      list.replaceChildren(...(r.rows.length ? r.rows.map((row, i) => {
        const v = B.pct ? Math.round(row.value * 100) + '%' : B.time ? (row.value / 1000).toFixed(2) + ' 秒' : `${row.value} ${B.unit}`;
        return el('li', 'lbRow' + (row.id === me ? ' me' : '') + (i < 3 ? ' top' + (i + 1) : ''),
          el('span', 'no', String(i + 1)), Q.headEl(Q.CHARS[row.avatar] ? row.avatar : 0, 32),
          el('span', 'who', el('b', '', row.nick), el('small', '', titleName(row.title))),
          el('span', 'val', v), el('small', 'gm', row.games ? `${row.games} 場` : ''),
          el('span', 'off', row.official ? `★${row.official}` : '非正式'));
      }) : [el('li', 'lbEmpty', '這段期間還沒有紀錄，快去搶第一！')]));
    } catch (e) { if (seq === lbSeq) list.replaceChildren(el('li', 'lbEmpty', '連不上排行榜伺服器，請稍後再試。')); }
  }

  // ===== 星鴻圖鑑 =====
  // 每個分類的項目：{ id, n 名稱, pic 圖, open(p) 解鎖條件, page() 內頁 }；沒解鎖顯示剪影＋問號，不露劇情
  const kartOpen = (p) => Q.kaiOpen() || p.stats.kart.games > 0 || p.story.ch >= 1;
  const skillRow = (c, k, s, nm, d) => el('li', '', img(`art/ui/${charId(c)}_${k}.webp`), el('b', '', nm), el('span', '', d));
  function charPage(c) {
    const C = Q.CHARS[c], S = P().stats.chars[c] || { games: 0, wins: 0 };
    const rel = Q.ACHV.filter((a) => ['char_master', 'char_win_any8', 'char_all_play'].includes(a.id) || (a.id === 'story_kai_unlock' && C.id === 'kai') || (a.id === 'egg_peiname' && (C.id === 'wen' || C.id === 'geng') && P().achv[a.id]));
    return [el('div', 'cpArt', img(`art/select/${C.id}-still.webp`, C.def), img(`art/kart/${C.id}-f.webp`, `${C.def}的卡丁車`)),
      el('div', 'cpTx', el('h3', '', C.def, el('small', '', `「${C.title}」`)), el('p', 'role', C.role),
        el('p', 'quote', `招牌台詞：「${C.spName}」`),
        el('ul', 'skills', skillRow(c, 'atk', C.atk, C.atk.n, C.atk.d), skillRow(c, 's1', C.s1, C.s1.n, C.s1.d), skillRow(c, 's2', C.s2, C.s2.n, C.s2.d),
          el('li', 'sp', el('i', 'spIc', '必'), el('b', '', C.spName), el('span', '', C.spDesc))),
        el('p', 'weak', `弱點：${C.weak}`),
        el('p', 'usage', `使用 ${S.games} 場・勝 ${S.wins} 場`),
        el('ul', 'rel', ...rel.map((a) => el('li', P().achv[a.id] ? 'got' : '', (P().achv[a.id] ? '✓ ' : '・') + a.n))))];
  }
  const simple = (pic, title, ...lines) => [el('div', 'cpArt', img(pic, title)), el('div', 'cpTx', el('h3', '', title), ...lines.map((l) => el('p', '', l)))];
  const CODEX = [
    { k: 'chars', n: '主要角色', items: MAIN.map((c) => ({ id: charId(c), n: Q.CHARS[c].def, pic: `art/select/${charId(c)}-head.webp`, open: () => true, page: () => charPage(c) })) },
    { k: 'boss', n: '神秘人物', items: [
      { id: 'kai', n: '凱哥', pic: 'art/select/kai-head.webp', open: () => Q.kaiOpen(), page: () => charPage(Q.KAI) },
      { id: 'shadow', n: '黑化分身', pic: 'art/story/kai_shadow.webp', open: (p) => p.story.clear, page: () => simple('art/story/kai_shadow.webp', '黑化分身', Q.CHARS[Q.KAI].spDesc, `「${Q.STORY.dark}」`) },
      { id: 'thought', n: '雜念', pic: 'art/pop/enemy-0.webp', sheet: 1, open: (p) => p.story.ch >= 3 || p.achv.pop_story_clear, page: () => simple('art/pop/enemy-0.webp', '雜念', '劇情第三章爆爆樂裡四處亂竄的雜念，用水球把它們全部清掉才能前進。') },
    ] },
    { k: 'karts', n: '專屬卡丁車', items: [...MAIN, Q.KAI].map((c) => ({ id: 'k' + c, n: Q.CHARS[c].def + '號', pic: `art/kart/${charId(c)}-fl.webp`,
      open: (p) => kartOpen(p) && (c !== Q.KAI || Q.kaiOpen()),
      page: () => [el('div', 'cpArt karts', ...['f', 'fl', 'l', 'br', 'b'].map((v) => img(`art/kart/${charId(c)}-${v}.webp`))), el('div', 'cpTx', el('h3', '', `${Q.CHARS[c].def}的專屬卡丁車`), el('p', '', '玩命關頭與劇情第一章使用。頭大車小的 Q 版造型，五個角度一次看。'), el('p', 'usage', `冠軍 ${P().stats.kart.champ} 次（全角色合計）`))] })) },
    { k: 'scenes', n: '遊戲場景', items: [
      ...Q.MAPS.map((m, i) => ({ id: 'm' + i, n: m.name, pic: m.thumb, open: () => true, page: () => simple(m.url, m.name, '星鴻快打可以選的對戰地圖。') })),
      { id: 'track', n: '彰化街區・八卦山', pic: 'art/kart/cover.webp', open: kartOpen, page: () => simple('art/kart/cover.webp', '彰化街區・八卦山', '玩命關頭的賽道：彰化市區一路衝上八卦山，跑 3 圈。') },
      { id: 'popmap', n: '星鴻爆爆樂', pic: 'art/pop/cover.webp', open: (p) => Q.kaiOpen() || p.stats.pop.games > 0, page: () => simple('art/pop/cover.webp', '星鴻爆爆樂', '水球對戰的格子地圖，炸箱子撿道具。') },
    ] },
    { k: 'items', n: '技能與道具', items: [
      ...Q.ITEM_KEYS.map((k) => ({ id: 'i' + k, n: Q.ITEMS[k].n, pic: Q.ITEMS[k].img, open: (p) => p.story.ch >= 1 || p.story.clear, page: () => simple(Q.ITEMS[k].img, Q.ITEMS[k].n, Q.ITEMS[k].d, '劇情模式：打贏大亂鬥後依名次挑選。') })),
      ...Object.keys(Q.KITEMS).map((k) => ({ id: 'k' + k, n: Q.KITEMS[k].n, pic: `art/ui/i_${k}.webp`, open: kartOpen, page: () => simple(`art/ui/i_${k}.webp`, Q.KITEMS[k].n, Q.KITEMS[k].d, '玩命關頭：撞破道具箱取得。') })),
      ...Object.keys(Q.POP_ITEM_LABEL || {}).filter((k) => !['banana', 'tack', 'glove'].includes(k)).map((k) => ({ id: 'p' + k, n: Q.POP_ITEM_LABEL[k], pic: `art/pop/items-${k}.webp`,
        open: (p) => p.stats.pop.games > 0, page: () => simple(`art/pop/items-${k}.webp`, Q.POP_ITEM_LABEL[k], '星鴻爆爆樂：炸開箱子撿到的道具。') })),
    ] },
    { k: 'story', n: '劇情插畫', items: [
      ['ch1', '第一章・彰化街區', (p) => p.story.ch >= 1 || p.achv.story_ch1], ['door/scene', '第二章・屋主家門口', (p) => p.story.ch >= 2], ['kai_door', '門後的神秘人', (p) => p.achv.egg_knock || p.story.ch >= 3],
      ['kai_stage', '神秘人的舞台', (p) => p.achv.story_pop || p.story.clear], ['end_kai', '結局・凱哥', (p) => p.story.clear], ['end_photo', '結局・大合照', (p) => p.story.clear], ['tbc', 'To Be Continued', (p) => p.story.clear],
    ].map(([f, n, open]) => ({ id: 's' + f, n, pic: `art/story/${f}.webp`, open, page: () => simple(`art/story/${f}.webp`, n) })) },
    { k: 'eggs', n: '隱藏彩蛋', items: Q.ACHV.filter((a) => a.cat === 'egg').map((a) => ({ id: a.id, n: a.n, pic: '', badge: a.cat, open: (p) => !!p.achv[a.id],
      page: () => [el('div', 'cpArt', el('i', 'badge big', '')), el('div', 'cpTx', el('h3', '', a.n), el('p', '', a.d), el('p', 'usage', `${fmtDate(P().achv[a.id])} 發現`))] })) },
  ];
  let cdx = { k: 'chars', i: 0 };
  function renderCodex() {
    const p = P(), cat = CODEX.find((c) => c.k === cdx.k), all = CODEX.flatMap((c) => c.items), open = all.filter((it) => it.open(p)).length;
    $('#codexSum').textContent = `收集 ${open}/${all.length}`;
    tabs($('#codexTabs'), CODEX, cdx.k, (k) => { cdx = { k, i: 0 }; renderCodex(); });
    $('#codexList').replaceChildren(...cat.items.map((it, i) => {
      const ok = it.open(p), b = el('button', 'cdx' + (i === cdx.i ? ' on' : '') + (ok ? '' : ' locked'));
      b.type = 'button'; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', i === cdx.i);
      if (it.pic) { const i = img(it.pic); if (it.sheet) i.className = 'sheet'; b.append(i); } else { const g = el('i', 'badge'); g.dataset.cat = it.badge; b.append(g); }
      b.append(el('span', '', ok ? it.n : '？？？'));
      b.onclick = () => { cdx.i = i; renderCodex(); };
      return b;
    }));
    const it = cat.items[cdx.i], ok = it.open(p), page = $('#codexPage');
    const nav = el('div', 'cpNav', el('button', '', '◀ 上一頁'), el('span', '', `${cdx.i + 1} / ${cat.items.length}`), el('button', '', '下一頁 ▶'));
    const [prev, , next] = nav.children; prev.type = next.type = 'button';
    prev.onclick = () => { cdx.i = (cdx.i - 1 + cat.items.length) % cat.items.length; renderCodex(); };
    next.onclick = () => { cdx.i = (cdx.i + 1) % cat.items.length; renderCodex(); };
    page.replaceChildren(...(ok ? it.page() : [el('div', 'cpArt locked', it.pic ? img(it.pic) : el('i', 'badge big')), el('div', 'cpTx', el('h3', '', '？？？'), el('p', '', '還沒解鎖。繼續遊玩、推進劇情就會出現。'))]), nav);
    page.dataset.cat = cdx.k;
  }
})(window.Q);
