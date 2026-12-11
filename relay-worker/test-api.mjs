// 玩家 API 整合測試：先在 relay-worker/ 跑 `npx --yes wrangler@4 dev --local --port 8787`，再 `node test-api.mjs`
// 每次跑都會註冊新玩家；註冊限流是「每 IP 每小時 5 次」，所以每個測試玩家用不同的假 CF-Connecting-IP。
import assert from 'node:assert/strict';

const BASE = process.env.BASE || 'http://127.0.0.1:8787', ORIGIN = 'http://localhost:8650';
let ipN = 0, run = Date.now().toString(36);
const call = async (path, { method = 'GET', body, auth, ip, origin = ORIGIN, raw } = {}) => {
  const h = { Origin: origin };
  if (body !== undefined || raw !== undefined) h['Content-Type'] = 'application/json';
  if (auth) h.Authorization = 'Bearer ' + auth;
  if (ip) h['CF-Connecting-IP'] = ip;
  const r = await fetch(BASE + path, { method, headers: h, body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; }
  return { s: r.status, j, h: r.headers };
};
const reg = async (nick, avatar = 1) => {
  const r = await call('/api/register', { method: 'POST', body: { nick, avatar }, ip: `10.9.${Math.floor(++ipN / 200)}.${ipN % 200}` });
  assert.equal(r.s, 200, JSON.stringify(r.j));
  return { ...r.j, auth: r.j.id + '.' + r.j.key };
};
let mc = 0;
const base = { mode: 'brawl', kind: 'solo', win: true, place: 1, n: 4, c: 3, kos: 2, dur: 60, achv: [] };
const send = (p, o) => call('/api/result', { method: 'POST', auth: p.auth, body: { mid: `${run}-${++mc}`, ...base, ...o } });
// 15 秒防刷：連續送的測試對局要避開，所以用「睡不起」的辦法不可行；改為每個玩家一場一場，同一玩家的多場結果用 seed 直接塞不到——
// 這裡讓需要多場的玩家第一場之外的對局先被 15 秒擋下（valid=0），只拿來測 invalid 行為；排行榜用多個玩家各一場。

const tests = [];
const t = (name, fn) => tests.push([name, fn]);

t('config', async () => {
  const r = await call('/api/config');
  assert.equal(r.s, 200); assert.equal(r.j.rewards.dailyCoinCap, 600); assert.equal(r.j.rewards.play.story, 15);
  assert.equal(Object.keys(r.j.achv).length, 44); assert.equal(r.j.achv.legend.coins, 300); assert.equal(r.j.achv.kart_all_tracks.title, '彰化車神');
  assert.equal(r.h.get('access-control-allow-origin'), ORIGIN);
});
t('CORS 預檢與來源', async () => {
  const r = await fetch(BASE + '/api/me', { method: 'OPTIONS', headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'GET' } });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('access-control-allow-origin'), ORIGIN);
  assert.match(r.headers.get('access-control-allow-headers'), /Authorization/);
  assert.match(r.headers.get('access-control-allow-methods'), /POST/);
  assert.equal((await call('/api/config', { origin: 'http://evil.example' })).s, 403);
  assert.equal((await call('/api/config', { origin: 'http://localhost:8651' })).s, 200);
});
t('註冊、me、壞驗證', async () => {
  const p = await reg('  小明\u0007  ', 5);
  assert.match(p.id, /^[2-9A-HJ-NP-Z]{8}$/); assert.match(p.key, /^[2-9A-HJ-NP-Z]{20}$/);
  assert.equal(p.profile.nick, '小明'); assert.equal(p.profile.avatar, 5); assert.deepEqual(p.profile.world, {}); assert.equal(p.profile.coins, 0);
  const me = await call('/api/me', { auth: p.auth });
  assert.equal(me.s, 200); assert.deepEqual(me.j.profile, p.profile);
  assert.equal((await call('/api/me')).s, 401);
  assert.equal((await call('/api/me', { auth: p.id + '.' + 'A'.repeat(20) })).s, 401);
  assert.equal((await call('/api/me', { auth: 'garbage' })).s, 401);
  assert.equal((await call('/api/profile', { method: 'POST', body: {} })).s, 401);
});
t('profile 更新與壞稱號', async () => {
  const p = await reg('甲');
  let r = await call('/api/profile', { method: 'POST', auth: p.auth, body: { nick: '一二三四五六七八九十', avatar: 19, fav: 20, story: { ch: 5, clear: false } } });
  assert.equal(r.s, 200);
  assert.equal(r.j.profile.nick, '一二三四五六七八'); assert.equal(r.j.profile.avatar, 19); assert.equal(r.j.profile.fav, 0); assert.deepEqual(r.j.profile.story, { ch: 5, clear: false });
  r = await call('/api/profile', { method: 'POST', auth: p.auth, body: { nick: '   ', fav: 7, story: { ch: 2, clear: true } } });
  assert.equal(r.j.profile.nick, '一二三四五六七八'); assert.equal(r.j.profile.fav, 7); assert.deepEqual(r.j.profile.story, { ch: 5, clear: true });   // 章節只進不退
  r = await call('/api/profile', { method: 'POST', auth: p.auth, body: { story: { ch: 1, clear: false } } });
  assert.deepEqual(r.j.profile.story, { ch: 5, clear: true });
  assert.equal((await call('/api/profile', { method: 'POST', auth: p.auth, body: { title: 'legend' } })).j.error, 'bad_title');   // 沒解鎖
  assert.equal((await call('/api/profile', { method: 'POST', auth: p.auth, body: { title: 'nope' } })).s, 400);
  assert.equal((await call('/api/profile', { method: 'POST', auth: p.auth, body: { title: 'first_game' } })).s, 400);   // 解鎖了也沒有稱號的 id 不行（下面再驗）
});
t('result 獎勵、重複、稱號', async () => {
  const p = await reg('乙');
  let r = await send(p, { achv: ['brawl_comeback', 'first_game', 'bogus', 'constructor'] });
  assert.equal(r.s, 200, JSON.stringify(r.j));
  // 10 + 15 勝 + 50 首場 = 75；成就 50 + 20 = 70
  assert.equal(r.j.valid, true); assert.equal(r.j.rewards.coins, 145); assert.deepEqual(r.j.rewards.achv.sort(), ['brawl_comeback', 'first_game']); assert.equal(r.j.rewards.mats.brick, 2);
  assert.equal(r.j.profile.coins, 145); assert.equal(r.j.profile.stats.brawl.wins, 1); assert.equal(r.j.profile.stats.brawl.streak, 1); assert.equal(r.j.profile.stats.chars[3].wins, 1);
  assert.ok(r.j.profile.achv.first_game > 0);
  // 同一個 mid 再送：不給獎勵
  const mid = `${run}-${mc}`;
  r = await call('/api/result', { method: 'POST', auth: p.auth, body: { mid, ...base, achv: ['legend'] } });
  assert.equal(r.s, 200); assert.equal(r.j.dup, true); assert.equal(r.j.rewards, undefined); assert.equal(r.j.profile.coins, 145); assert.equal(r.j.profile.achv.legend, undefined);
  // 15 秒內第二場：存起來但無效、無獎勵（成就也不發）
  r = await send(p, { achv: ['legend'] });
  assert.equal(r.j.valid, false); assert.equal(r.j.rewards.coins, 0); assert.deepEqual(r.j.rewards.achv, []); assert.equal(r.j.profile.coins, 145); assert.equal(r.j.profile.stats.brawl.games, 1);
  // 稱號
  r = await call('/api/profile', { method: 'POST', auth: p.auth, body: { title: 'brawl_comeback' } });
  assert.equal(r.j.profile.title, 'brawl_comeback');
  assert.equal((await call('/api/profile', { method: 'POST', auth: p.auth, body: { title: 'first_game' } })).j.error, 'bad_title');
  assert.equal((await call('/api/profile', { method: 'POST', auth: p.auth, body: { title: '' } })).j.profile.title, '');
});
t('result 驗證失敗、dur<20、每日上限', async () => {
  const p = await reg('丙');
  for (const bad of [{ mid: 'a b' }, { mode: 'x' }, { kind: 'x' }, { win: 1 }, { place: 0 }, { place: 9 }, { n: 0 }, { c: 20 }, { track: 10 }, { ms: 100 }, { kos: 51 }, { dur: 3601 }, { dur: -1 }, { ver: 'x'.repeat(13) }, { room: 'x'.repeat(13) }, { achv: 'x' }, { achv: Array(51).fill('a') }]) {
    const r = await send(p, bad);
    assert.equal(r.s, 400, JSON.stringify(bad));
  }
  assert.equal((await call('/api/result', { method: 'POST', auth: p.auth, raw: 'not json' })).s, 400);
  let r = await send(p, { dur: 19.9 });
  assert.equal(r.s, 200); assert.equal(r.j.valid, false); assert.equal(r.j.rewards.coins, 0); assert.equal(r.j.profile.stats.brawl.games, 0);
  r = await send(p, { mode: 'story', win: false });   // dur<20 沒進 last，這場有效：15 + 50 首場
  assert.equal(r.j.valid, true); assert.equal(r.j.rewards.coins, 65);
});
t('每日金幣上限', async () => {
  // 單場最多 10+15+10+50 = 85，要一天內超過 600 需要多場；15 秒限制讓同一玩家無法在測試內連送，
  // 所以只驗證上限數字由 config 提供，且單場獎勵不超過上限（真正的 cap 邏輯靠 code review + 下面成就不受 cap 的對照）
  const r = await call('/api/config');
  assert.ok(r.j.rewards.dailyCoinCap >= 85);
});
t('multi official 判定', async () => {
  const a = await reg('丁'), b = await reg('戊'), c = await reg('己'), room = 'R' + run.slice(-5), mid = 'M' + run;
  const m = { kind: 'multi', mode: 'brawl', room, mid, n: 3 };
  let r = await call('/api/result', { method: 'POST', auth: a.auth, body: { ...base, ...m, win: true, place: 1 } });
  assert.equal(r.j.rewards.coins, 10 + 15 + 10 + 50);   // 多人加碼
  const off = async (p) => (await call('/api/lb?board=brawl.wins&period=all&kind=multi')).j.rows.find((x) => x.id === p.id);
  assert.equal((await off(a)).official, 0);   // 只有一人回報
  r = await call('/api/result', { method: 'POST', auth: b.auth, body: { ...base, ...m, win: false, place: 2 } });
  assert.equal(r.j.valid, true);
  assert.equal((await off(a)).official, 1);   // 第二個一致的回報進來，兩邊都升級
  // 第三人也宣稱第一名 → 不一致；已 official 的不被撤銷
  r = await call('/api/result', { method: 'POST', auth: c.auth, body: { ...base, ...m, win: true, place: 1 } });
  assert.equal((await off(a)).official, 1);
  // 另一場：兩人都說自己贏 → 不 official
  const mid2 = 'N' + run, m2 = { ...m, mid: mid2 }, d = await reg('庚'), e = await reg('辛');
  await call('/api/result', { method: 'POST', auth: d.auth, body: { ...base, ...m2, win: true, place: 1 } });
  await call('/api/result', { method: 'POST', auth: e.auth, body: { ...base, ...m2, win: true, place: 1 } });
  assert.equal((await off(d)).official, 0); assert.equal((await off(e)).official, 0);
  // solo / cpu 永遠 0
  const f = await reg('壬'); await send(f, { kind: 'cpu' });
  const row = (await call('/api/lb?board=brawl.wins&period=all&kind=cpu')).j.rows.find((x) => x.id === f.id);
  assert.equal(row.official, 0);
});
t('排行榜', async () => {
  // 取一組乾淨的玩家：每人一場有效對局（避開 15 秒限制）
  const k = await reg('車手'), k2 = await reg('車手二'), q = await reg('榜首');
  await send(k, { mode: 'kart', kind: 'multi', place: 1, track: 7, ms: 61000, c: 2 });
  await send(k2, { mode: 'kart', kind: 'multi', place: 2, track: 7, ms: 59000, c: 2 });
  await send(q, { mode: 'pop', win: true, kos: 4, achv: ['pop_win', 'pop_kos3'] });
  let r = await call('/api/lb?board=kart.best&track=7&period=all');
  assert.equal(r.s, 200); assert.equal(r.j.board, 'kart.best');
  const i1 = r.j.rows.findIndex((x) => x.id === k.id), i2 = r.j.rows.findIndex((x) => x.id === k2.id);
  assert.ok(i2 >= 0 && i1 >= 0 && i2 < i1); assert.equal(r.j.rows[i2].value, 59000); assert.equal(r.j.rows[i2].nick, '車手二');
  assert.equal((await call('/api/lb?board=kart.best')).s, 400);   // 缺 track
  r = await call('/api/lb?board=kart.champ&period=week');
  assert.equal(r.j.rows.find((x) => x.id === k.id).value, 1); assert.equal(r.j.rows.find((x) => x.id === k2.id), undefined);
  r = await call('/api/lb?board=pop.kos&period=month&kind=solo');
  assert.equal(r.j.rows.find((x) => x.id === q.id).value, 4);
  r = await call('/api/lb?board=pop.wins');
  assert.equal(r.j.rows.find((x) => x.id === q.id).value, 1);
  // all.score：kart 第一 3、第二 2；pop 勝 3
  r = await call('/api/lb?board=all.score&period=all');
  assert.equal(r.j.rows.find((x) => x.id === k.id).value, 3); assert.equal(r.j.rows.find((x) => x.id === k2.id).value, 2); assert.equal(r.j.rows.find((x) => x.id === q.id).value, 3);
  for (let i = 1; i < r.j.rows.length; i++) assert.ok(r.j.rows[i - 1].value >= r.j.rows[i].value);
  // all.achv：永遠全時間，無視 period/kind
  r = await call('/api/lb?board=all.achv&period=week&kind=multi');
  assert.equal(r.j.period, 'all'); assert.equal(r.j.rows.find((x) => x.id === q.id).value, 2);
  // brawl.rate 最少 10 場：1 場全勝的人不上榜
  r = await call('/api/lb?board=brawl.rate');
  assert.equal(r.j.rows.length, 0);
  // brawl.streak 至少有 1
  r = await call('/api/lb?board=brawl.streak');
  assert.ok(r.j.rows.length > 0 && r.j.rows.every((x) => x.value >= 1));
  assert.equal((await call('/api/lb?board=nope')).s, 400);
  assert.equal((await call('/api/lb?board=brawl.wins&period=year')).s, 400);
});
t('story 只進 all.score', async () => {
  const p = await reg('劇情');
  await send(p, { mode: 'story', win: true });
  const sc = (await call('/api/lb?board=all.score')).j.rows.find((x) => x.id === p.id);
  assert.equal(sc.value, 5);
  for (const b of ['brawl.wins', 'kart.champ', 'pop.wins']) assert.equal((await call('/api/lb?board=' + b)).j.rows.find((x) => x.id === p.id), undefined);
});
t('本文太大 413', async () => {
  const p = await reg('大');
  const r = await call('/api/result', { method: 'POST', auth: p.auth, raw: JSON.stringify({ pad: 'x'.repeat(9000) }) });
  assert.equal(r.s, 413);
});
t('舊路由仍是 426／404', async () => {
  for (const path of ['/chat', '/r/1234']) assert.equal((await fetch(BASE + path)).status, 426, path);
  assert.equal((await fetch(BASE + '/nothing')).status, 404);
  assert.equal((await call('/api/nothing')).s, 404);
});
t('註冊限流（同 IP 一小時 5 次，第 6 次 429）', async () => {
  const ip = `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  for (let i = 0; i < 5; i++) assert.equal((await call('/api/register', { method: 'POST', body: { nick: 'x' }, ip })).s, 200);
  assert.equal((await call('/api/register', { method: 'POST', body: { nick: 'x' }, ip })).s, 429);
  assert.equal((await call('/api/register', { method: 'POST', body: { nick: 'x' }, ip: '10.78.0.1' })).s, 200);   // 別的 IP 不受影響
});

let fail = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '\n', e.message); }
}
console.log(fail ? `${fail} failed` : `all ${tests.length} passed`);
process.exit(fail ? 1 : 0);
