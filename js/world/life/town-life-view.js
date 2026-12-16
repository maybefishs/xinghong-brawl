// 星鴻小鎮生活：畫面與掛載（Life 席，BRAWL-20261216-063）。邏輯在 town-life.js，這裡只畫居民、接對話框、兩個面板（人物誌、反應力挑戰）。
// 掛載方式跟 FieldTrips 一樣由整合席在 town.js 呼叫（docs/life/npc-daily-life.md「整合步驟」）：
//   const life = Q.TownLifeView?.create({ world: Q.town.world, chars: A.chars, ok, size: TS, foot: FOOT, row: XIAOMI, api, extra });
//   tick：life.step(dt)　畫：const tags = life.visible(list, ctx, vx0, vy0, vx1, vy1)　互動：life.near(x, y) → life.talk(key)　建築：life.venue(id)
// 外觀：還沒有獨立人物圖，沿用小米四方向走路圖＋色相區分（同 field.js 的做法），名字標籤一定會畫。
(function (root) {
  const Q = root.Q = root.Q || {};
  const NF = 11;
  const $el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function create(o) {
    const Wd = o.world, size = o.size || 32, foot = o.foot || 31, row = o.row ?? 9, chars = o.chars, ok = o.ok || ((i) => i && i.complete && i.naturalWidth);
    // 存檔跟著登入 id：進小鎮時 ws 還沒給 id（''），之後拿到 id 或換帳號就重新讀那個 id 的檔。
    // 寫入一律寫回「讀進來的那個鍵」，不會把訪客或上一個帳號的狀態蓋到新帳號上。
    const storeKey = () => 'qsj.life.v1:' + (Wd.me.id || 'guest');
    let key = storeKey();
    const life = Q.LIFE.town.create({
      M: Q.TOWN_MAP,
      now: () => (Q.research && Q.research.now ? Q.research.now() : Date.now()),
      hour: () => Q.townHour,
      weather: () => Q.townWeather,
      store: { load: () => { key = storeKey(); try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } }, save: (s) => { try { localStorage.setItem(key, JSON.stringify(s)); } catch (e) { /* 存不了就只在這次有效 */ } } },
      inv: () => (Q.play && Q.play.inv ? Q.play.inv() : {}),
      pos: () => ({ x: Wd.me.x, y: Wd.me.y }),
      player: () => Wd.me.id || 'guest',
      api: o.api,
    });
    const extra = o.extra || {};
    let tickT = 0, t = 0;

    // ===== 對話框：引擎回傳 spec → town.js 的 say() =====
    // key：從「跟某人說話」開啟時才帶，才會加上整合席給這位居民的額外選項（例如小米的研究工作室）
    function show(r, key) {
      if (!r) return;
      if (typeof r.then === 'function') return r.then((x) => show(x), () => Wd.toast('連線問題，請再試一次'));
      if (r.panel === 'book') return openBook();
      if (r.panel === 'arcade') return openArcade();
      if (r.toasts && r.toasts.length) Wd.toast(r.toasts.join('／'));
      const choices = [...((key && extra[key]) || []), ...r.choices].map(([label, f]) => [label, () => { if (f) show(f()); }]);
      Wd.say(r.name, r.lines.flatMap((l) => l.split('\n')), r.name === '小米', choices);   // 目前只有小米有頭像
    }
    // 登入 id 跟讀進來的存檔不一樣了（剛拿到 id、換帳號）：丟掉記憶體狀態，下次用到時讀新 id 的檔
    const sync = () => { if (storeKey() !== key) { key = storeKey(); life.reset(); } };
    const talk = (key) => { sync(); show(life.talk(key), key); };
    const venue = (id, ctx) => { sync(); const r = life.venue(id, { findNode, ...ctx }); if (!r) return false; show(r); return true; };

    // 阿林情報：用真實世界資料找最近還能採的樹或石頭（W.node：'' 沒有、'tree' 可採、'-tree' 採完還沒長回來）
    function findNode(kind, x0, y0) {
      const W = Wd.W, cx = Math.floor(x0), cy = Math.floor(y0);
      for (let r = 1; r <= 72; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += (Math.abs(dy) === r ? 1 : 2 * r)) {
        const x = cx + dx, y = cy + dy; if (W.node(x, y) === kind) return { x: x + 0.5, y: y + 0.5 };
      }
      return null;
    }

    // ===== 每張：0.5 秒檢查一次委託（走到地點），提示用 toast =====
    function step(dt) {
      t += dt; sync();
      if ((tickT -= dt) > 0) return;
      tickT = 0.5;
      for (const e of life.tick()) Wd.toast(e.toast);
    }
    const near = (x, y) => life.nearest(x, y, 1.4);

    // ===== 畫居民：小米走路圖＋色相，依引擎狀態挑影格；有委託的頭上一個「！」=====
    const sheets = new Map();
    function sheet(r) {
      if (sheets.has(r.key)) return sheets.get(r.key);
      const c = document.createElement('canvas'); c.width = chars.naturalWidth; c.height = size;
      const g = c.getContext('2d'); if (r.hue && 'filter' in g) g.filter = `hue-rotate(${r.hue}deg) saturate(1.15)`;
      g.drawImage(chars, 0, row * size, c.width, size, 0, 0, c.width, size);
      sheets.set(r.key, c); return c;
    }
    function sprite(ctx, s, mark, label) {
      if (!ok(chars)) return;
      const x = Math.round(s.x * size), y = Math.round(s.y * size);
      const fr = s.d * NF + (s.moving ? 2 + Math.floor(t * 8) % 4 : Math.floor(t * 2) % 2);
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x, y - 1, 7, 2.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.drawImage(sheet(s), fr * size, 0, size, size, x - size / 2, y - foot + (s.sit ? 3 : 0), size, size);
      if (mark) {   // 委託泡泡：黃底「！」（回報中是綠底），在頭的右上方、不壓到名字標籤，跟著上下飄
        const bx = x + 12, by = y - foot + 8 + Math.round(Math.sin(t * 4) * 1.5);
        ctx.fillStyle = '#23222e'; ctx.fillRect(bx - 5, by - 7, 10, 12); ctx.fillStyle = mark === 'open' ? '#ffc93c' : '#9fe6a0'; ctx.fillRect(bx - 4, by - 6, 8, 10);
        ctx.fillStyle = '#23222e'; ctx.fillRect(bx - 1, by - 5, 2, 5); ctx.fillRect(bx - 1, by + 1, 2, 2);
      }
      if (label) {   // 沒有整合席的名字標籤時自己畫（測試頁用）
        ctx.font = '900 7px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 2; ctx.strokeStyle = '#23222e'; ctx.fillStyle = '#ffe9a8';
        ctx.strokeText(s.n, x, y - foot - 2); ctx.fillText(s.n, x, y - foot - 2);
      }
      ctx.restore();
    }
    // 跟 FieldTrips.visible 同介面：推進排序清單、回傳名字標籤 [{p:{rx,ry}, name, status}]
    // skip：正在外出採集（伺服器重播走路）的居民名字，小鎮裡不再畫第二個
    function visible(list, ctx, vx0, vy0, vx1, vy1, selfLabel, skip) {
      sync();
      const marks = {}; for (const q of life.requests()) marks[q.key] = q.status === 'open' ? 'open' : (q.status === 'delivered' || q.status === 'found') ? 'back' : '';
      const tags = [];
      for (const s of life.all()) {
        if (s.hidden || (skip && skip.has(s.n)) || s.x < vx0 - 1 || s.x > vx1 + 1 || s.y < vy0 - 1 || s.y > vy1 + 2) continue;
        list.push([s.y, () => sprite(ctx, s, marks[s.key], selfLabel)]);
        tags.push({ p: { rx: s.x, ry: s.y }, name: s.n, status: s.walking ? '移動中' : s.actN, key: s.key });
      }
      return tags;
    }

    // ===== 人物誌（榮譽殿堂／公告欄）：6 位居民的好感、生日、已知喜好、現在在哪 =====
    let panelEl = null;
    function panel(title, body) {
      closePanel();
      panelEl = $el('div', 'lifePanel'); panelEl.setAttribute('role', 'dialog'); panelEl.setAttribute('aria-label', title);
      const head = $el('header'); head.append($el('b', '', title)); const x = $el('button', 'lifeX', '✕'); x.type = 'button'; x.setAttribute('aria-label', '關閉'); x.onclick = closePanel; head.append(x);
      panelEl.append(head, body);
      ['click', 'pointerdown', 'keydown'].forEach((ev) => panelEl.addEventListener(ev, (e) => e.stopPropagation()));
      (document.querySelector('#town') || document.body).append(panelEl);
      Wd.resetInput && Wd.resetInput();
      return panelEl;
    }
    function closePanel() { if (panelEl) { panelEl.remove(); panelEl = null; } }
    const LIKEN = { loved: '最愛', liked: '喜歡', neutral: '普通', disliked: '不喜歡' };
    function openBook() {
      sync();
      const list = $el('ul', 'lifeBook');
      for (const r of life.book()) {
        const li = $el('li'); li.style.setProperty('--hue', r.hue + 'deg');
        const hearts = $el('span', 'lifeHearts'); hearts.textContent = '♥'.repeat(r.hearts) + '♡'.repeat(10 - r.hearts); hearts.setAttribute('aria-label', `好感 ${r.hearts} 顆心`);
        if (r.hearts < 10) hearts.textContent += `  下一顆 ${r.pts % 100}/100`;
        const likes = Object.entries(r.likes).map(([k, v]) => `${(Q.ITEMS.ITEMS[k] || {}).n || k}（${LIKEN[v]}）`).join('、') || '還不知道，送送看吧';
        li.append($el('b', '', `${r.n}・${r.title}`), hearts, $el('p', '', r.personality), $el('small', '', `生日 ${r.birthday}｜${r.where}｜今天${r.talked ? '聊過了' : '還沒聊'}・${r.gifted ? '送過禮' : '還沒送禮'}`), $el('small', '', '已知喜好：' + likes));
        list.append(li);
      }
      panel('小鎮人物誌', list);
    }

    // ===== 反應力挑戰（電玩遊樂場，小葵）：燈變綠就按，量毫秒 =====
    function openArcade() {
      sync();
      const box = $el('div', 'lifeArcade'), lamp = $el('button', 'lifeLamp', '準備'), info = $el('p', '', `小葵今天的紀錄：${life.arcadeTarget()} 毫秒。燈變綠就按！`);
      lamp.type = 'button';
      let state = 'idle', go = 0, timer = 0;
      const arm = () => { state = 'wait'; lamp.className = 'lifeLamp wait'; lamp.textContent = '等一下…'; timer = setTimeout(() => { state = 'go'; go = performance.now(); lamp.className = 'lifeLamp go'; lamp.textContent = '按！'; }, 900 + Math.random() * 1800); };
      lamp.onclick = () => {
        if (state === 'idle' || state === 'done') return arm();
        if (state === 'wait') { clearTimeout(timer); state = 'done'; lamp.className = 'lifeLamp'; lamp.textContent = '太早了！再一次'; return; }
        const ms = Math.round(performance.now() - go), r = life.arcadeResult(ms); state = 'done';
        lamp.className = 'lifeLamp'; lamp.textContent = `${ms} ms・再一次`; info.textContent = r.msg + `（你的最佳：${r.best} 毫秒）`;
        if (r.toasts.length) Wd.toast(r.toasts.join('／'));
      };
      box.append(info, lamp);
      panel('小葵的反應力挑戰', box);
    }

    return { step, visible, near, talk, venue, show, life, openBook, openArcade, closePanel, isOpen: () => !!panelEl };
  }
  Q.TownLifeView = Object.freeze({ create });
})(typeof window !== 'undefined' ? window : globalThis);
