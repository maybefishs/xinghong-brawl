// 成就資料：前端定義與伺服器獎勵表要同一組 id／稱號；判定不重複發放；星鴻傳奇只在全部非隱藏成就完成時解鎖
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
global.window = global;
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
require('../js/data.js');
require('../js/achv.js');

const worker = readFileSync(path.join(__dirname, '../relay-worker/worker.js'), 'utf8');
const table = worker.slice(worker.indexOf('const ACHV = {'), worker.indexOf('};', worker.indexOf('const ACHV = {')));
const serverIds = [...table.matchAll(/(\w+):\s*(?:[NHS]\(|\{)/g)].map((m) => m[1]).filter((id) => id !== 'mats');
// N('稱號') / S('稱號') / H('材料', '稱號') / { ..., title: '稱號' }
const serverTitle = (id) => { const m = table.match(new RegExp(`\\b${id}:\\s*(?:[NS]\\('([^']+)'\\)|H\\('\\w+',\\s*'([^']+)'\\)|\\{[^}]*title:\\s*'([^']+)')`)); return m ? m[1] || m[2] || m[3] : undefined; };

const blank = () => ({ achv: {}, stats: { brawl: { games: 0, wins: 0, streak: 0, best: 0 }, kart: { games: 0, wins: 0, champ: 0, tracks: {} },
  pop: { games: 0, wins: 0, kos: 0 }, story: { games: 0, wins: 0 }, multi: { games: 0, wins: 0 }, chars: {} } });
const match = (o) => ({ mode: 'brawl', story: '', kind: 'cpu', online: false, win: false, place: 2, n: 2, humans: 1, c: 0, hpLeft: 0.5, dmg: 10,
  kos: 0, combo: 0, spKo: 0, killedByChoice: false, drifts: 0, walls: 0, worst: 1, finished: false, items: 0, popDouble: false, popEscape: false,
  knock: false, vsGeng: false, hour: 12, ...o });

test('至少 40 項、id 不重複、每項都有分類', () => {
  assert.ok(Q.ACHV.length >= 40);
  assert.equal(new Set(Q.ACHV.map((a) => a.id)).size, Q.ACHV.length);
  const cats = new Set(Q.ACHV_CATS.map((c) => c.k));
  for (const a of Q.ACHV) assert.ok(cats.has(a.cat), a.id);
});

test('前端成就與伺服器獎勵表同一組 id、稱號一致', () => {
  assert.deepEqual([...serverIds].sort(), Q.ACHV.map((a) => a.id).sort());
  for (const a of Q.ACHV) assert.equal(serverTitle(a.id), a.title, a.id);
});

test('第一場電腦對戰獲勝：解鎖星鴻新人與初嚐勝利，同一場再判定不重複', () => {
  const P = blank();
  P.stats.brawl.games = 1; P.stats.brawl.wins = 1; P.stats.chars[0] = { games: 1, wins: 1 };
  const m = match({ win: true, place: 1 });
  assert.deepEqual(Q.achvCheck(m, P).sort(), ['brawl_win', 'first_game']);
  assert.deepEqual(Q.achvCheck(m, P), []);
});

test('失敗、太早的條件不會誤判', () => {
  const P = blank();
  P.stats.brawl.games = 1; P.stats.chars[0] = { games: 1, wins: 0 };
  const got = Q.achvCheck(match({ hpLeft: 0.02 }), P);
  assert.deepEqual(got, ['first_game']);   // 輸了：沒有勝利、沒有絕地反擊
});

test('星鴻傳奇：還差一項非隱藏成就時不解鎖，補齊才解鎖；隱藏成就不影響', () => {
  const P = blank();
  const normal = Q.ACHV.filter((a) => !a.hidden && a.id !== 'legend');
  for (const a of normal.slice(1)) P.achv[a.id] = 1;
  assert.ok(!Q.achvCheck(match({}), P).includes('legend'));
  P.achv[normal[0].id] = 1;
  assert.deepEqual(Q.achvCheck(match({}), P), ['legend']);
});

test('卡丁車後來居上：曾經最後一名才算', () => {
  const P = blank();
  P.achv.first_game = P.achv.kart_finish = P.achv.kart_win = 1;
  const ok = (worst) => Q.achvCheck(match({ mode: 'kart', place: 1, n: 4, worst, finished: true, walls: 2 }), { ...P, achv: { ...P.achv } });
  assert.ok(!ok(3).includes('kart_comeback'));
  assert.ok(ok(4).includes('kart_comeback'));
});
