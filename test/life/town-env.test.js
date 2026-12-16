// 小鎮統一時鐘與天氣、居民避雨、週末活動（BRAWL-20261216-065）
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const root = path.resolve(__dirname, '../..');
global.window = global;
for (const f of ['js/town-map.js', 'js/world/items.js', 'js/world/life/residents.js', 'js/world/life/town-life.js']) require(path.join(root, f));
const { Q } = global, L = Q.LIFE, M = Q.TOWN_MAP;
const TZ = 8 * 3600000, DAY = 86400000, WMS = 360000;
// 2026-12-16（三）起算的台灣時間
const at = (h, dayOffset = 0) => Date.UTC(2026, 11, 16) - TZ + dayOffset * DAY + h * 3600000;
function make(o = {}) {
  let t = o.t ?? at(10), saved = null, weather = o.weather;
  const p = o.pos || { x: 2, y: 2 };
  const life = L.town.create({ M, now: () => t, weather: () => weather, store: { load: () => saved, save: (s) => { saved = JSON.parse(JSON.stringify(s)); } }, pos: () => p, player: () => 'u1' });
  return { life, p, set: (ms) => { t = ms; }, setW: (w) => { weather = w; } };
}
const runChoice = (spec, label) => { const c = spec.choices.find(([l]) => l.startsWith(label)); assert.ok(c, `找不到選項 ${label}：${spec.choices.map((x) => x[0])}`); return c[1](); };
const rainWindowIn = (h0, h1, d = 0) => { for (let w = Math.ceil(at(h0, d) / WMS); w * WMS < at(h1, d); w++) if (L.town.weatherAt(w * WMS) === 'rain') return w * WMS; return null; };

test('env：天氣與 1215 版 town.js 的公式逐格一致，時間一律台灣時間', () => {
  const OLD = ['sunny', 'breeze', 'sunny', 'rain', 'sunny', 'mist'];
  for (let ms = at(0); ms < at(0, 3); ms += 97000) assert.equal(L.env(ms).weather, OLD[Math.floor(ms / 360000) % OLD.length]);
  const e = L.env(at(19)); assert.equal(e.hour, 19); assert.ok(e.night); assert.equal(e.season, 'winter'); assert.equal(e.wd, 3);
  assert.ok(L.env(at(17)).dusk && !L.env(at(17)).night); assert.ok(L.env(at(6)).dawn); assert.ok(L.env(at(3)).night);
  assert.equal(L.env(at(12), { hour: 20, weather: 'rain' }).weather, 'rain'); assert.ok(L.env(at(12), { hour: 20 }).night, '測試覆寫');
  assert.equal(L.env(Date.UTC(2026, 6, 1)).season, 'summer');
});

test('下雨：露天長椅上的阿福伯走去土地公廟躲雨，雨停走回長椅', () => {
  const r0 = rainWindowIn(12.6, 13.8); assert.ok(r0, '週三中午要有一格雨');   // 阿福伯平日 12:30–14:00 在西邊長椅
  const a = make();
  a.set(r0 - 1000); let s = a.life.stateOf('fu'); assert.equal(s.place, 'bench1'); assert.equal(s.act, 'rest');
  a.set(r0 + 1000); s = a.life.stateOf('fu'); assert.equal(s.act, 'shelter'); assert.equal(s.place, 'temple'); assert.ok(s.walking, '剛下雨，正走去躲雨');
  a.set(r0 + WMS - 1000); s = a.life.stateOf('fu'); assert.ok(!s.walking && Math.hypot(s.x - L.PLACES.temple.x, s.y - L.PLACES.temple.y) < 1.5, '躲到廟前');
  a.set(r0 + WMS + 1000); s = a.life.stateOf('fu'); assert.equal(s.place, 'bench1'); assert.ok(s.walking, '雨停走回長椅');
  // 不在露天的人不受影響：小米在工作室上班
  a.set(r0 + 1000); assert.equal(a.life.stateOf('mi').act, 'work');
});

test('天氣覆寫：Q.townWeather＝rain 時露天的人直接在躲雨處，其他人照常', () => {
  const a = make({ weather: 'rain' }); a.set(at(13.5));
  const fu = a.life.stateOf('fu'); assert.equal(fu.act, 'shelter'); assert.equal(fu.place, 'temple');
  const mi = a.life.stateOf('mi'); assert.equal(mi.act, 'work');
  for (let ms = at(0); ms < at(24); ms += 600000) for (const s of a.life.all()) assert.ok(!(L.PLACES[s.place].out && !s.walking), `${s.n} ${s.place} 下雨還待在露天`);
});

test('週六夜市：大家聚到廣場，阿春姨顧攤、小葵幫忙；在場就算參加，一場一次', () => {
  const a = make({ weather: 'sunny' }); a.set(at(20.5, 3));   // 12/19（六）
  const st = Object.fromEntries(a.life.all().map((s) => [s.key, s]));
  assert.equal(st.mi.act, 'market'); assert.equal(st.mi.place, 'fountain');
  assert.equal(st.chun.act, 'cook'); assert.equal(st.kui.act, 'help');
  assert.equal(a.life.tick().length, 0, '不在廣場不算');
  Object.assign(a.p, { x: L.PLACES.fountain.x, y: L.PLACES.fountain.y });
  const t1 = a.life.tick(); assert.equal(t1.length, 1); assert.match(t1[0].toast, /參加了週六廣場夜市/);
  assert.equal(a.life.state().rel.mi.pts, 10); assert.equal(a.life.tick().length, 0, '同一場不重複');
  a.set(at(22, 3) + 5000); const mi = a.life.stateOf('mi'); assert.notEqual(mi.act, 'market'); assert.ok(mi.walking, '散場走回家');
  a.set(at(20.5, 2)); assert.notEqual(a.life.stateOf('mi').act, 'market', '週五沒有夜市');
  // 下雨：大家躲雨，不算參加
  const b = make({ weather: 'rain', pos: { x: L.PLACES.fountain.x, y: L.PLACES.fountain.y } }); b.set(at(20.5, 3));
  assert.equal(b.life.tick().length, 0);
});

test('週日廟口下棋：阿福伯、阿林在廟前，可以猜勝負一天一次，猜對兩人好感 +15', () => {
  const a = make({ weather: 'sunny' }); a.set(at(9.5, 4));   // 12/20（日）
  const fu = a.life.stateOf('fu'), lin = a.life.stateOf('lin');
  assert.equal(fu.act, 'chess'); assert.equal(lin.act, 'chess'); assert.equal(lin.place, 'temple');
  Object.assign(a.p, { x: fu.x + 0.5, y: fu.y });
  const s = a.life.talk('fu'), g = runChoice(s, '猜這盤誰會贏');
  let r = runChoice(g, '阿福伯');
  const right = r.lines[0].includes('阿福伯贏'); assert.equal(a.life.state().rel.lin?.pts || 0, right ? 15 : 0);
  assert.ok(!a.life.talk('fu').choices.some(([l]) => l.startsWith('猜這盤')), '今天猜過了');
  a.set(at(9.5, 5)); assert.notEqual(a.life.stateOf('fu').act, 'chess', '週一沒有棋局');
});

test('居民生日傍晚：全員到噴水池慶生，公告欄列出本週活動', () => {
  const a = make({ weather: 'sunny' }); a.set(at(18.5, 8));   // 12/24 阿春姨生日（四）
  for (const s of a.life.all()) if (!s.hidden) assert.equal(s.act, s.key === 'chun' ? 'party' : 'party', s.n);
  a.set(at(10)); const board = a.life.venue('hq').lines.join('\n');
  assert.match(board, /本週活動：/); assert.match(board, /週六 19:00 週六廣場夜市/); assert.match(board, /週日 8:00 週日廟口下棋/);
  a.set(at(10, 6)); assert.match(a.life.venue('hq').lines.join('\n'), /週四 18:00 阿春姨的慶生會/);
});

test('下雨時說話會聊天氣，躲雨中說的是躲雨的話', () => {
  const a = make({ weather: 'rain' }); a.set(at(13.5));
  const fu = a.life.stateOf('fu'); Object.assign(a.p, { x: fu.x + 0.5, y: fu.y });
  const seen = new Set(); for (let i = 0; i < 8; i++) seen.add(a.life.talk('fu').lines[0]);
  assert.ok([...seen].some((l) => L.ENV_TALK.shelter.includes(l) || L.ENV_TALK.rain.includes(l)), [...seen].join('／'));
});

test('夜市與慶生大家聚在一起也不疊在同一格', () => {
  const a = make({ weather: 'sunny' });
  for (const [h, d] of [[19.4, 3], [20.2, 3], [21.5, 3], [18.6, 8], [19.6, 8]]) {
    for (let k = 0; k < 10; k++) {
      a.set(at(h, d) + k * 7000); const v = a.life.all().filter((s) => !s.hidden && !s.walking);
      for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) assert.ok(Math.hypot(v[i].x - v[j].x, v[i].y - v[j].y) > 0.35, `${h} 點 ${v[i].n} 和 ${v[j].n} 疊在一起`);
    }
  }
});
test('活動前後走得連續：週六散場走回家、生日遇週六慶生接夜市，不瞬移、不原地消失', () => {
  const bday = Date.UTC(2031, 5, 21) - TZ;   // 小雨生日，週六
  for (const [d0, weather] of [[at(0, 3), 'sunny'], [bday, 'sunny'], [bday, 'rain'], [at(0, 3), undefined]]) {
    const a = make({ weather }); let prev = null;
    for (let ms = d0 + 17.5 * 3600000; ms < d0 + 23 * 3600000; ms += 1000) {
      a.set(ms); const now = Object.fromEntries(a.life.all().map((s) => [s.key, s]));
      if (prev) for (const k in now) {
        const p = prev[k], s = now[k];
        // 每秒最多走 1.9 格；換行程時從站位重新出發，最多再差一個閒晃半徑（既有行為）。瞬移是 5–20 格
        const lim = 1.95 + (L.ACTS[p.act].wander || 0) + 0.3;
        if (!p.hidden && !s.hidden) assert.ok(Math.hypot(s.x - p.x, s.y - p.y) < lim, `${new Date(ms + TZ).toISOString()} ${s.n} 瞬移 ${p.place}→${s.place}`);
        if (!p.hidden && s.hidden) { const t = L.PLACES[s.place]; assert.ok(Math.hypot(t.x - p.x, t.y - p.y) < 1.2, `${new Date(ms + TZ).toISOString()} ${s.n} 在 ${p.place} 原地消失`); }
      }
      prev = now;
    }
  }
});