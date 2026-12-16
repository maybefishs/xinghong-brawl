// 星鴻小鎮生活引擎：作息位置決定性、路徑可走、對話與好感、自願委託、建築玩法、送禮走 api（BRAWL-20261216-063）
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const root = path.resolve(__dirname, '../..');
global.window = global;
for (const f of ['js/town-map.js', 'js/world/items.js', 'js/world/life/residents.js', 'js/world/life/town-life.js']) require(path.join(root, f));
const { Q } = global, L = Q.LIFE, M = Q.TOWN_MAP;
const TZ = 8 * 3600000, DAY = 86400000;
// 2026-12-16（星期三）台灣時間 h 點
const at = (h, dayOffset = 0) => Date.UTC(2026, 11, 16) - TZ + dayOffset * DAY + h * 3600000;
function make(o = {}) {
  let t = o.t ?? at(10), saved = null;
  const bag = o.bag || {}, p = o.pos || { x: 24, y: 28 };
  const life = L.town.create({ M, now: () => t, store: { load: () => saved, save: (s) => { saved = JSON.parse(JSON.stringify(s)); } },
    inv: () => bag, pos: () => p, player: () => 'u1', api: o.api });
  // talk：先走到那位居民旁邊再說話（引擎只允許跟旁邊的人說話）
  const talk = (k) => { const s = life.stateOf(k); Object.assign(p, { x: s.x + 0.5, y: s.y + 0.5 }); return life.talk(k); };
  return { life, talk, set: (h, d = 0) => { t = at(h, d); }, bag, p, saved: () => saved, reload: () => life.reset() };
}
const runChoice = (spec, label) => { const c = spec.choices.find(([l]) => l.startsWith(label)); assert.ok(c, `找不到選項 ${label}：${spec.choices.map((x) => x[0])}`); return c[1](); };

test('站立點都在可走的格子上，彼此都走得到', () => {
  const g = L.town.makeGrid(M, L.PLACES), keys = Object.keys(L.PLACES);
  for (const k of keys) {
    const p = L.PLACES[k], x = Math.floor(p.x), y = Math.floor(p.y);
    assert.ok(p.hide || !M.solid[y * M.w + x], `${k} 站在實心格上`);
    for (const k2 of keys) { const r = g.path(p, L.PLACES[k2]); assert.ok(r.len < 120, `${k}→${k2} 走不到（${r.len}）`); }
  }
  // 路徑上每個中間點都不是實心格（只有起訖點可以是門口）
  const r = g.path(L.PLACES.homeFu, L.PLACES.museum);
  for (const q of r.pts.slice(1, -1)) assert.equal(M.solid[Math.floor(q.y) * M.w + Math.floor(q.x)], 0);
});

test('作息：同一時刻位置一樣（決定性）、上下班有切換、睡覺看不到', () => {
  const a = make(), b = make();
  for (const h of [3, 6.2, 8, 9.5, 12.1, 13, 16.6, 18.4, 20, 23]) {
    a.set(h); b.set(h);
    assert.deepEqual(a.life.all(), b.life.all(), `${h} 點兩個玩家看到的不一樣`);
  }
  a.set(3); for (const s of a.life.all()) assert.ok(s.hidden, `${s.n} 凌晨三點應該在睡覺`);
  // 午餐時間大家擠在點心攤前，也不能疊在同一格
  for (const h of [12.6, 12.9]) { a.set(h); const v = a.life.all().filter((s) => !s.hidden && !s.walking);
    for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) assert.ok(Math.hypot(v[i].x - v[j].x, v[i].y - v[j].y) > 0.35, `${h} 點 ${v[i].n} 和 ${v[j].n} 疊在一起`); }
  a.set(10.5);
  assert.equal(a.life.stateOf('lin').act, 'work'); assert.equal(a.life.stateOf('lin').place, 'shop'); assert.ok(!a.life.stateOf('lin').hidden);
  assert.equal(a.life.stateOf('chun').act, 'cook');
  assert.ok(a.life.stateOf('kui').hidden, '平日上午小葵在學校');
  a.set(12 + 3 / 3600); const lin = a.life.stateOf('lin');
  assert.equal(lin.place, 'stallFront'); assert.ok(lin.walking && lin.moving, '剛到中午阿林正走去點心攤');
  a.set(12.1); assert.ok(!a.life.stateOf('lin').walking, '幾分鐘後已經到了');
  // 週末不一樣：12/19 星期六小葵上午在電玩遊樂場
  a.set(10, 3); assert.equal(a.life.stateOf('kui').place, 'arcade');
});

test('走路速度合理：每 100 毫秒移動不超過 0.25 格', () => {
  const a = make();
  for (let ms = 0; ms < 20 * 60 * 1000; ms += 100) {
    a.set(12 + ms / 3600000); const s1 = a.life.all();
    a.set(12 + (ms + 100) / 3600000); const s2 = a.life.all();
    s1.forEach((s, i) => { if (!s.hidden && !s2[i].hidden) assert.ok(Math.hypot(s.x - s2[i].x, s.y - s2[i].y) < 0.25, `${s.n} 在 ${ms}ms 瞬移`); });
  }
});

test('對話：每天第一次聊天 +20 好感、同一天不重複加，存檔重開還在', () => {
  const a = make(); a.set(10.5);
  const s1 = a.talk('lin');
  assert.equal(s1.name, '阿林'); assert.ok(s1.lines.length >= 2); assert.match(s1.toasts[0], /好感 \+20/);
  const s2 = a.talk('lin'); assert.equal(s2.toasts.filter((x) => /好感/.test(x)).length, 0);
  for (let i = 0; i < 12; i++) { const s = a.talk('lin'); assert.notEqual(s.lines[0], s.lines[1], '同一天再聊，兩句不能一樣'); }
  assert.equal(a.life.state().rel.lin.pts, 20);
  a.reload(); assert.equal(a.life.state().rel.lin.pts, 20, '重開後好感還在');
  a.set(10.5, 1); a.talk('lin'); assert.equal(a.life.state().rel.lin.pts, 40, '隔天再 +20');
});

test('送禮：沒有伺服器 api 不扣東西也不加好感；有 api 才扣、照喜好加減、一天一次', async () => {
  const a = make({ bag: { plank: 3, goo: 1 } }); a.set(10.5);
  const noApi = a.life.giftMenu('lin'); assert.match(noApi.lines[0], /伺服器/);
  assert.equal(a.life.state().rel.lin?.pts || 0, 0);
  const calls = [];
  const b = make({ bag: { plank: 3, goo: 1 }, api: { gift: (x) => { calls.push(x); return { ok: true }; } } }); b.set(10.5);
  const menu = b.life.giftMenu('lin');
  const done = await runChoice(menu, '木板');
  assert.equal(calls.length, 1); assert.equal(calls[0].npc, 'npc:lin'); assert.equal(calls[0].item, 'plank');
  assert.ok(b.life.state().rel.lin.pts >= 80, '阿林最愛木板'); assert.match(done.toasts[0], /好感 \+/);
  assert.match(b.life.giftMenu('lin').lines[0], /今天已經收過/);
  const c2 = make({ bag: { goo: 1 }, api: { gift: () => ({ ok: true }) } }); c2.set(10.5);
  await runChoice(c2.life.giftMenu('mi'), '黏液'); assert.equal(c2.life.state().rel.mi.pts, 0, '討厭的禮物扣分但不低於 0');
  const fail = make({ bag: { plank: 1 }, api: { gift: () => Promise.reject(new Error('funds')) } }); fail.set(10.5);
  const f = await runChoice(fail.life.giftMenu('lin'), '木板'); assert.match(f.lines[0], /送禮失敗/); assert.equal(fail.life.state().rel.lin?.pts || 0, 0, '伺服器失敗不加好感');
});

test('自願委託：每天換一批、不接沒有懲罰、傳話與去看看可以完成', () => {
  let found = null;
  for (let d = 0; d < 30 && !found; d++) {
    const a = make(); a.set(10.5, d);
    const list = a.life.requests();
    assert.ok(list.length <= L.RESIDENTS.length);
    const relay = list.find((x) => x.q.kind === 'relay' && !a.life.stateOf(x.key).hidden && !a.life.stateOf(x.q.to).hidden), visit = list.find((x) => x.q.kind === 'visit' && !L.PLACES[x.q.place].hide && !a.life.stateOf(x.key).hidden);
    if (relay && visit) found = { a, relay, visit, d };
  }
  assert.ok(found, '30 天內要有傳話跟去看看的委託');
  const { a, relay, visit } = found;
  // 接下傳話
  const s = a.talk(relay.key); const acc = runChoice(s, '委託'); runChoice(acc, '好，交給我');
  const t = a.talk(relay.q.to); assert.ok(t.lines.includes(relay.q.reply), '對方要回話');
  const back = a.talk(relay.key); assert.ok(back.lines.includes(relay.q.done)); assert.ok(back.toasts.some((x) => /委託完成/.test(x)));
  // 去看看：走到地點才算找到
  runChoice(runChoice(a.talk(visit.key), '委託'), '好，交給我');
  Object.assign(a.p, { x: 2, y: 2 });
  assert.equal(a.life.tick().length, 0, '還沒走到');
  Object.assign(a.p, { x: L.PLACES[visit.q.place].x, y: L.PLACES[visit.q.place].y });
  assert.equal(a.life.tick().length, 1);
  assert.ok(a.talk(visit.key).lines.includes(visit.q.done));
  // 隔天：重新一批、昨天沒接的消失，好感不變
  const pts = JSON.stringify(a.life.state().rel); a.set(10.5, found.d + 1);
  assert.ok(a.life.requests().every((x) => x.status === 'open'));
  assert.equal(JSON.stringify(a.life.state().rel), pts, '沒接委託不會扣好感');
});

test('建築玩法：公告欄、紀念館登錄、籤詩講古、阿林情報、點心攤營業時間、敲門', () => {
  const a = make({ bag: { wood: 2, stone: 1, berry: 1 } }); a.set(12.8);   // 小雨 12:30–13:30 在點心攤吃飯
  const hq = a.life.venue('hq'); assert.match(hq.lines[1], /小鎮動態/);
  const m1 = a.life.venue('museum'); assert.match(m1.lines.join(''), /館藏 3\//); assert.equal(a.life.state().rel.yu?.pts || 0, 0, '小雨不在館裡不加好感');
  assert.match(a.life.venue('museum').lines[0], /都登錄過了/);
  a.bag.rope = 1; a.set(14); const m2 = a.life.venue('museum'); assert.ok(m2.toasts.some((x) => /小雨 好感/.test(x)), '小雨在館裡登錄有好感');
  a.set(9); const tp = a.life.venue('temple'); const story = runChoice(tp, '聽阿福伯講古');
  assert.match(story.name, /講古/); assert.equal(a.life.state().stories.n, 1);
  assert.ok(!a.life.venue('temple').choices.some(([l]) => l.startsWith('聽阿福伯')), '講古一天一段');
  a.set(10); const sh = a.life.venue('shop', { findNode: (k, x, y) => ({ x: x + 30, y }) });
  assert.match(runChoice(sh, '哪裡有好木頭').lines[0], /往東/);
  a.set(20); assert.match(a.life.venue('shop').lines[0], /阿林/);
  a.set(14); assert.match(a.life.venue('stall').lines[0], /收起來/);
  a.set(10); assert.match(a.life.venue('stall').lines[0], /今日推薦/);
  a.set(3); assert.match(a.life.venue('home:homeLin').lines[0], /睡覺/);
  a.set(10); assert.match(a.life.venue('home:homeLin').lines[0], /紙條/);
  a.set(20.5); const k = a.life.venue('home:homeLin'); assert.match(k.lines[0], /開了門/);
});

test('反應力挑戰：贏小葵且她在場才加好感，一天一次', () => {
  const a = make(); a.set(17);   // 平日 16:30 後小葵在電玩遊樂場
  const tg = a.life.arcadeTarget();
  assert.ok(tg >= 240 && tg < 380);
  const r1 = a.life.arcadeResult(tg + 50); assert.equal(r1.toasts.length, 0);
  const r2 = a.life.arcadeResult(tg - 10); assert.match(r2.toasts[0], /小葵 好感/);
  assert.equal(a.life.arcadeResult(tg - 20).toasts.length, 0, '一天只加一次');
  assert.equal(a.life.state().arcade.best, tg - 20);
});

test('心事：好感到 3 顆心出現選項，看過就不再出現', () => {
  const a = make(); a.set(10.5);
  a.life.state().rel.lin = { pts: 300, talk: -1, gift: -1, seen: 0, likes: {} };
  const s = a.talk('lin'); const ev = runChoice(s, '♥');
  assert.deepEqual(ev.lines, L.TALK.lin.heart[0]);
  assert.ok(!a.talk('lin').choices.some(([l]) => l.startsWith('♥')));
});

test('資料完整：每位居民的台詞、委託、喜好都對得上道具與地點', () => {
  for (const r of L.RESIDENTS) {
    const T = L.TALK[r.key]; assert.ok(T, r.key);
    for (const p of ['dawn', 'day', 'dusk', 'night']) assert.ok(T.greet[p].length);
    assert.equal(T.tier.length, 4); assert.equal(T.heart.length, 3);
    for (const k of ['loved', 'liked', 'disliked']) for (const it of r[k]) assert.ok(Q.ITEMS.ITEMS[it], `${r.key} ${it}`);
    for (const list of [r.week, r.weekend || []]) { list.forEach(([h, act, pl], i) => { assert.ok(L.ACTS[act], act); assert.ok(L.PLACES[pl], pl); if (i) assert.ok(h > list[i - 1][0]); }); if (list.length) assert.equal(list[0][0], 0); }
    for (const q of L.REQUESTS[r.key]) {
      if (q.to) assert.ok(L.RESIDENTS.some((x) => x.key === q.to) && q.to !== r.key);
      if (q.place) assert.ok(L.PLACES[q.place]);
      if (q.item) assert.ok(Q.ITEMS.ITEMS[q.item]);
      if (q.kind === 'meet') assert.ok(q.h0 < q.h1);
    }
  }
  for (const k of L.EXHIBITS) assert.ok(Q.ITEMS.ITEMS[k]);
});

test('審查修正：不在旁邊不能說話、收據要 ok:true、同步丟錯不加分、存檔壞掉重來、好感顯示實際加減', async () => {
  const a = make(); a.set(10.5);
  Object.assign(a.p, { x: 2, y: 2 });
  const far = a.life.talk('lin'); assert.match(far.lines[0], /不在這裡/); assert.equal(a.life.state().rel.lin?.pts || 0, 0, '隔空說話不加好感');
  a.set(3); assert.match(a.talk('lin').lines[0], /不在這裡/, '睡覺中的人不能說話');
  for (const api of [{ gift: () => ({ ok: false }) }, { gift: () => ({ ok: 1 }) }, { gift: () => { throw new Error('壞掉'); } }, { gift: () => null }]) {
    const b = make({ bag: { plank: 2 }, api }); b.set(10.5);
    const r = await runChoice(b.talk('lin') && b.life.giftMenu('lin'), '木板');
    assert.match(r.lines[0], /送禮失敗/); assert.equal(b.life.state().rel.lin?.gift ?? -1, -1, '沒有明確收據就不算送出');
  }
  const calls = []; const c = make({ bag: { plank: 2 }, api: { gift: (x) => { calls.push(x); return new Promise((ok) => setTimeout(() => ok({ ok: true }), 5)); } } }); c.set(10.5);
  const [r1, r2] = await Promise.all([c.life.give('lin', 'plank'), c.life.give('lin', 'plank')]);
  assert.equal(calls.length, 1, '同時連點只送一份'); assert.match(calls[0].rid, /^gift:u1:npc:lin:\d+$/); assert.match(r2.lines[0], /還在送/);
  assert.match((await c.life.give('lin', 'plank')).lines[0], /今天已經收過/, 'give 本身也擋一天一次'); assert.equal(calls.length, 1);
  for (const bad of [{ v: 1, rel: null }, { v: 1, rel: { lin: { pts: 'x' } } }, '壞', [1]]) {
    const life = L.town.create({ M, now: () => at(10.5), store: { load: () => bad, save: () => {} }, pos: () => ({ x: 0, y: 0 }) });
    assert.doesNotThrow(() => life.book(), JSON.stringify(bad));
  }
  const d = make(); d.set(10.5); d.life.state().rel.lin = { pts: 990, talk: -1, gift: -1, seen: 3, likes: {} };
  assert.ok(d.talk('lin').toasts.some((x) => /好感 \+10/.test(x)), '990 加 20 只顯示實際 +10');
});
test('存檔跟著登入 id：進小鎮時還沒有 id，拿到 id 後讀回自己的檔，不會蓋掉', () => {
  const ls = new Map(); global.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)) };
  require(path.join(root, 'js/world/life/town-life-view.js'));
  const old = { v: 1, rel: { lin: { pts: 500, talk: -1, gift: -1, seen: 0, likes: {} } }, req: { day: -1, list: {} }, stories: { n: 3, day: -1 }, exhibits: ['wood', 'stone'], exDay: -1, exGain: 0, fortune: -1, arcade: { best: 0, win: -1 }, knock: {} };
  ls.set('qsj.life.v1:abc', JSON.stringify(old));
  const toasts = [], me = { id: '', x: 24, y: 28 };
  Q.research = { now: () => at(10.5) };
  const W = { me, toast: (x) => toasts.push(x), say: () => {}, W: { node: () => '' } };
  const v = Q.TownLifeView.create({ world: W, chars: {}, ok: () => false });
  v.step(1);                                   // 第一幀：還沒有 id，讀到訪客空檔
  me.id = 'abc';                               // ws 連上
  const s = v.life.stateOf('lin'); Object.assign(me, { x: s.x + 0.5, y: s.y + 0.5 });
  v.talk('lin');
  const saved = JSON.parse(ls.get('qsj.life.v1:abc'));
  assert.equal(saved.rel.lin.pts, 520, '舊好感 500 + 今天聊天 20'); assert.equal(saved.stories.n, 3); assert.equal(saved.exhibits.length, 2);
  me.id = 'xyz'; v.step(1);                     // 換帳號：不能把 abc 的狀態寫進 xyz
  assert.equal(v.life.state().rel.lin?.pts || 0, 0); assert.equal(JSON.parse(ls.get('qsj.life.v1:abc')).rel.lin.pts, 520);
  delete Q.research;
});

test('存檔數值超出範圍也整份重來：講古、人物誌不會丟錯', () => {
  const base = () => ({ v: 1, rel: {}, req: { day: -1, list: {} }, stories: { n: 0, day: -1 }, exhibits: [], exDay: -1, exGain: 0, fortune: -1, arcade: { best: 0, win: -1 }, knock: {} });
  const bads = [{ stories: { n: 'x', day: -1 } }, { stories: { n: -1, day: -1 } }, { stories: { n: null, day: -1 } }, { stories: { n: 99, day: -1 } },
    { rel: { lin: { pts: 5000, likes: {} } } }, { rel: { lin: { pts: -40, likes: {} } } }, { exhibits: [1, 2] }];
  for (const b of bads) {
    const life = L.town.create({ M, now: () => at(10.5), store: { load: () => ({ ...base(), ...b }), save: () => {} }, pos: () => ({ x: 29.5, y: 11.5 }) });
    assert.doesNotThrow(() => { for (const r of life.book()) '♡'.repeat(10 - r.hearts); life.venue('temple'); }, JSON.stringify(b));
    assert.equal(life.state().stories.n, 0, JSON.stringify(b));
  }
});