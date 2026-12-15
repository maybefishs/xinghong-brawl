// 研究工作室只顯示 Town 回傳的結果，不自行增減材料、實例或效果。
(function (Q) {
  const life = Q.LIFE, V = Q.WORLD_V1, items = Q.ITEMS.ITEMS;
  const tabs = { design: '發明', catalog: '配方', instances: '成品', barter: '小米交換' };
  const errors = {
    bad: '請檢查名稱、用途和材料預算。', funds: '材料不夠，先去採集吧！',
    no_item: '找不到這件成品，請更新。', disabled: '這項設計已停用。',
    duplicate: '名稱已有人使用，或你已登錄相同用途與預算的配方。',
    full: '已達容量上限，請沿用現有配方。', stale: '報價已更新，請再確認一次。',
    rid_conflict: '交易編號重複，請更新後確認。', active: '相同效果仍在生效，稍後再使用。',
    busy: '動作太快，請稍候再試。'
  };
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function icon(k) {
    const i = el('i', 'tIc');
    i.setAttribute('aria-hidden', 'true');
    if (!Object.hasOwn(items, k)) return i;
    const item = items[k];
    if (item.icon) {
      i.style.backgroundImage = 'url("' + item.icon + '")';
      i.style.backgroundSize = 'contain';
    } else i.style.backgroundPosition = -(item.ic % 5) * 32 + 'px ' + -Math.floor(item.ic / 5) * 32 + 'px';
    return i;
  }
  function stamp(keys, def) {
    const box = el('span', 'rsStamp');
    box.setAttribute('aria-hidden', 'true');
    if (def && Q.WorldArt?.render) {
      const canvas = el('canvas');
      if (Q.WorldArt.render(canvas, def)) {
        box.append(canvas);
        return box;
      }
    }
    for (const key of keys.slice(0, 2)) box.append(icon(key));
    return box;
  }
  function button(label, action, cls = '') {
    const b = el('button', cls, label);
    b.type = 'button';
    b.dataset.action = action;
    return b;
  }

  life.mount = function mount(root, { send, getState, getWallet, close, loadMore }) {
    let tab = 'design', draft = null, request = null, pending = false, retry = null, pin = '';
    const panel = el('section', 'rsPanel');
    let expiry, page = 0;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', '研究工作室');
    const header = el('header'), wallet = el('div', 'rsWallet'), exit = button('×', 'close');
    exit.setAttribute('aria-label', '關閉研究工作室');
    header.append(el('b', '', '研究工作室'), wallet, exit);
    const nav = el('nav'), body = el('div', 'rsBody'), info = el('div', 'rsInfo');
    nav.setAttribute('aria-label', '工作室分頁');
    for (const [key, label] of Object.entries(tabs)) {
      const b = button(label, 'tab');
      b.dataset.tab = key;
      nav.append(b);
    }
    info.setAttribute('role', 'status');
    const footer = el('footer');
    const replay = button('採集回放','replay');
    let playing=false;
    footer.append(info, replay, button('更新', 'sync'));
    panel.append(header, nav, body, footer);
    root.replaceChildren(panel);
    root.classList.add('rsStudio');

    const form = el('form'), name = el('input'), intent = el('select'), budget = el('select');
    name.name = 'name';
    name.placeholder = '例如 鹿港尋路燈';
    name.maxLength = V.maxName * 2; // DOM 長度採 UTF-16，伺服器按字元計數。
    name.autocomplete = 'off';
    intent.name = 'intent';
    budget.name = 'budget';
    for (const key of V.intents) intent.add(new Option(V.components[key] ?? '尋材與尋訪', key));
    for (let n = 2; n <= V.maxBudget; n++) budget.add(new Option(n + ' 份材料', n));
    function field(label, input) {
      const row = el('label', '', label);
      row.append(input);
      form.append(row);
    }
    field('命名', name);
    field('用途', intent);
    field('預算', budget);
    const preview = button('預覽設計', 'design', 'rsPrimary');
    preview.type = 'submit';
    form.append(preview);
    const paper = el('div', 'rsPaper');
    function notify(text, bad = false) {
      info.textContent = text;
      info.classList.toggle('rsError', bad);
    }
    function materials(cost, inventory = false) {
      const wrap = el('span', 'rsMaterials');
      for (const k of V.materials) {
        if (!inventory && !Object.hasOwn(cost, k)) continue;
        const amount = cost[k] ?? '？';
        const chip = el('span');
        chip.append(icon(k), el('span', '', items[k].n + ' ' + amount));
        if (!inventory && getWallet()?.mats?.[k] < amount) chip.classList.add('rsError');
        wrap.append(chip);
      }
      return wrap;
    }
    function product(def, action, id, cost) {
      const row = el('article', 'rsProduct'), detail = el('div', 'rsDetail');
      if (!def) {
        row.append(el('span', '', '這件成品的配方尚未同步，請更新。'));
        return row;
      }
      const effect = def.components.map(c => V.components[c.kind] + ' ' + c.seconds + ' 秒').join('、');
      detail.append(el('b', '', def.name), el('span', '', effect));
      if (cost) detail.append(materials(cost));
      const b = button(({ register: '登錄配方', craft: '製作', use: '使用', barter: '交換' })[action], action, 'rsPrimary');
      if (id != null) b.dataset.id = id;
      if (def.enabled === false) {
        b.disabled = true;
        b.textContent = '已停用';
      } else if (action !== 'register' && cost && Object.entries(cost).some(([k, n]) => getWallet()?.mats?.[k] < n)) {
        b.disabled = true;
        b.textContent = '缺材料';
      }
      row.append(stamp(def.icons, def), detail, b);
      return row;
    }
    const empty = text => el('p', 'rsEmpty', text);
    function drawDraft() {
      paper.replaceChildren();
      if (draft) {
        paper.append(el('strong', '', '製作 1 件所需材料'), product(draft, 'register', null, draft.cost));
      } else {
        paper.append(stamp(['pick', 'wood']), el('strong', '', '設計探索工具'),
          el('span', '', '選用途和材料上限，先看看能做出什麼。登錄後大家都能製作，只有製作時才扣料。'));
      }
    }
    const visibleRecipes = s => s.listed ? s.catalog.filter(d => s.listed.has(d.id)) : s.catalog.slice();
    function draw() {
      clearTimeout(expiry);
      const s = getState();
      const now = Q.research?.now() ?? s?.now;
      const trips=Q.town?.world?.tripPreview;
      replay.hidden=tab!=='barter' || !s || !trips?.available?.();
      if (replay.hidden) playing=false;
      replay.disabled=pending;
      replay.textContent=playing?'結束回放':'採集回放';
      replay.setAttribute('aria-pressed',String(playing));
      const offset = body.scrollTop;
      wallet.replaceChildren(materials(getWallet()?.mats || {}, true));
      for (const b of nav.children) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
      body.classList.toggle('rsSplit', tab === 'design' || tab === 'barter');
      if (tab === 'design') {
        // 收到他人的配方廣播時保留游標、組字及尚未送出的表單。
        if (body.firstChild !== form) body.replaceChildren(form, paper);
        drawDraft();
      } else {
        const ongoing=playing && body.querySelector('.rsReplay');
        body.replaceChildren();
        if (!s) body.append(empty('等待世界同步，請稍候或按更新。'));
        else if (tab === 'catalog') {
          if (!s.catalog.length) body.append(empty('還沒有配方。到「發明」登錄第一個設計吧！'));
          const rows = visibleRecipes(s).sort((a, b) => Number(b.name === pin) - Number(a.name === pin) || b.createdAt - a.createdAt);
          // 只渲染畫面當頁，既有背包和報價定義仍由研究快取保留。
          page = Math.min(page, Math.max(0, Math.ceil(rows.length / V.pageSize) - 1));
          const start = page * V.pageSize, end = start + V.pageSize;
          if (page) body.append(button('上一頁', 'previous'));
          for (const def of rows.slice(start, end)) body.append(product(def, 'craft', def.id, def.cost));
          if (end < rows.length || (s.before && loadMore)) body.append(button('下一頁', 'next'));
        } else if (tab === 'instances') {
          const active = Object.entries(s.active).filter(([, until]) => until > now);
          if (active.length) {
            const labels = active.map(([kind]) => V.components[kind]);
            body.append(el('strong', 'rsActive', '使用中　' + labels.join('、')));
            const end = Math.min(...active.map(([, until]) => until));
            if (Q.research) expiry = setTimeout(() => {
              if (panel.isConnected) draw();
            }, end - now + 1);
          }
          if (!s.instances.length) body.append(empty('沒有待用成品。可製作配方，或跟小米交換。'));
          for (const it of s.instances) {
            const def = s.catalog.find(d => d.id === it.defId && d.version === it.version);
            body.append(product(def, 'use', it.iid));
          }
        } else {
          const npc = ongoing || el('div', 'rsNPC'), face = el('img'), words = el('div');
          face.src = 'art/town/xiaomi.png';
          face.alt = '';
          words.append(el('strong', '', '小米'), el('p', '', life.schedule(now).dialogue));
          if (playing && !ongoing) trips.play(npc);
          if (!playing) npc.append(face, words);
          const exchange = el('div', 'rsPaper');
          const o = s.offer;
          if (o) exchange.append(el('strong', '', '付出下列材料換 1 件成品'),
            product(s.catalog.find(d => d.id === o.defId), 'barter', o.iid, o.cost));
          else exchange.append(empty('目前沒有可交換的成品，晚點再來看看。'));
          const news = (s.events || []).filter(e => e.source === 'director');
          const recent = news.slice(0, 3).filter(e => e.at === news[0].at);
          if (recent.length) exchange.append(el('span', 'rsNews',
            recent.map(e => e.reason + '，' + e.impact).join('。') + '。'));
          body.append(npc, exchange);
        }
      }
      panel.setAttribute('aria-busy', String(pending));
      body.inert = pending;
      for (const b of [preview, ...nav.children, footer.lastChild]) b.disabled = pending;
      body.scrollTop = offset;
    }

    form.addEventListener('input', () => {
      budget.options[0].disabled = intent.value === 'both';
      if (budget.selectedOptions[0].disabled) budget.value = '3';
      request = draft = null;
      drawDraft();
      notify('');
    });
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (pending) return;
      const title = name.value.trim();
      if (!/^[\p{Script=Han}A-Za-z0-9]+$/u.test(title) || [...title].length < 2 || [...title].length > V.maxName) {
        notify('名稱請用 2 至 ' + V.maxName + ' 個中文字、英文字母或數字。', true);
        name.focus();
        return;
      }
      perform({ action: 'design', name: title, intent: intent.value, budget: Number(budget.value) });
    });

    async function nextPage() {
      const s = getState();
      const end = (page + 1) * V.pageSize;
      pending = true;
      draw();
      try {
        if (visibleRecipes(s).length < end + V.pageSize && s.before && loadMore && await loadMore() === false) {
          throw new Error('page');
        }
        if (!root.contains(panel)) return;
        if (visibleRecipes(getState()).length > end) page++;
        notify('配方第 ' + (page + 1) + ' 頁');
        body.scrollTop = 0;
      } catch {
        notify('載入配方失敗，請稍後再試。', true);
      } finally {
        pending = false;
        if (root.contains(panel)) draw();
      }
    }

    async function perform(req) {
      if (pending) return;
      const key = JSON.stringify(req);
      if (req.action !== 'design' && req.action !== 'sync') {
        req.rid = retry?.key === key ? retry.rid : Array.from(crypto.getRandomValues(new Uint8Array(16)),
          n => n.toString(16).padStart(2, '0')).join('');
        retry = { key, rid: req.rid };
      }
      pending = true;
      notify('正在確認…');
      draw();
      try {
        const reply = await send(req);
        if (!root.contains(panel)) return;
        if (req.rid) retry = null;
        switch (req.action) {
          case 'design':
            draft = reply.draft;
            request = { name: req.name, intent: req.intent, budget: req.budget };
            // 舊版伺服器拒收額外欄位。新版登錄時鎖定已預覽的選材。
            if (Number.isSafeInteger(getState()?.revision)) request.wood = draft.cost.wood;
            notify('設計完成，登錄後開放大家製作。');
            break;
          case 'register':
            pin = req.name;
            page = 0;
            tab = 'catalog';
            request = draft = null;
            name.value = '';
            notify('配方已登錄，現在可以製作。');
            break;
          case 'craft': case 'barter':
            tab = 'instances';
            notify(req.action === 'craft' ? '製作完成！' : '交換完成！');
            break;
          case 'use':
            notify('工具已啟用，回到地圖探索吧！');
            break;
          case 'sync': notify('已更新。'); break;
        }
        if (reply.replay) notify('上次操作已成功，這次沒有重複扣料或發放成品。');
        if (req.action !== 'sync') body.scrollTop = 0;
      } catch (e) {
        const code = e?.code || e?.message;
        if (Object.hasOwn(errors, code)) {
          if (req.rid) retry = null;
          notify(errors[code], true);
        } else notify('尚未確認結果。請按更新查詢，或重試同一操作。', true);
      } finally {
        pending = false;
        if (root.contains(panel)) draw();
      }
    }
    panel.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      const { action, id } = b.dataset;
      if (action === 'close') {
        clearTimeout(expiry);
        return close();
      }
      if (pending || action === 'design') return;
      if (action === 'replay') { playing=!playing; body.scrollTop=0; return draw(); }
      if (action === 'next') return nextPage();
      if (action === 'previous') {
        page = Math.max(0, page - 1);
        notify('配方第 ' + (page + 1) + ' 頁');
        body.scrollTop = 0;
        draw();
      } else if (action === 'tab') {
        tab = b.dataset.tab;
        body.scrollTop = 0;
        notify('');
        draw();
      } else if (action === 'register' && request) perform({ action, ...request });
      else if (action === 'sync') perform({ action });
      else if (id) perform({ action, id });
    });
    draw();
    return draw;
  };
})(window.Q);
