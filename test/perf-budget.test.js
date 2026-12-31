// 效能護欄（BRAWL-20261217-069）：星鴻物語可以一直變大，但不能拖慢大亂鬥首頁、對戰，也不能拖慢進小鎮。
// 超過預算時，先把東西改成「用到才下載」或拆小，不要直接調高數字（真的要調，在 PR 說明為什麼）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const size = (f) => (/\.(js|css|json)$/.test(f) ? Buffer.byteLength(read(f).replace(/\r\n/g, '\n')) : fs.statSync(path.join(root, f)).size);   // 程式用 LF 算：玩家下載的是 repo 裡的 LF 版，Windows 工作目錄的 CRLF 不算
const KB = 1024, MB = 1024 * KB;

const BUDGET = {
  home: 1450 * KB,       // 首頁同步載入的程式＋樣式（2026-12-17 約 1320 KB）
  homeArt: 768 * KB,     // 首頁角色圖：各角色待機＋揮手＋笑臉＋預設地圖（2026-12-17 約 674 KB；對戰圖、表情由 Q.charArt 選到才下載）
  town: 640 * KB,       // 點「星鴻物語」要下載的程式＋樣式＋資料（約 512 KB）
  townImg: 384 * KB,     // 小鎮單張圖（目前最大 chars1.png 約 255 KB）
  townArt: 2 * MB,       // art/town＋art/world 合計（約 1.45 MB）
  kartArt: 18 * MB,      // art/kart 合計（2026-12-20 約 14.7 MB）
  kartImg: 512 * KB,     // art/kart 單張非 .bin 圖片（目前最大 skyline.webp 約 400 KB）
  richArt: 48 * MB,      // art/rich 合計：玩大富翁的人才會下載（2026-12-31 約 25 MB）
  totalMedia: 200 * MB,  // art/＋maps/＋bgm/ 全站靜態媒體（2026-12-31 約 80 MB）。GitHub Pages 整站上限 1 GB
  file: 10 * MB,         // repo 裡任何一個檔案（目前最大 art/kart/scene/changhua.bin 約 8.5 MB）
  lifeFrame: 0.5,        // 每幀算全部居民的平均毫秒數（目前約 0.035）
};

// index.html 裡同步載入的 <script src>、<link rel=stylesheet>
const html = read('index.html');
const homeFiles = [...html.matchAll(/<(?:script[^>]*\ssrc|link[^>]*rel="stylesheet"[^>]*\shref)="([^"?#]+)/g)].map((m) => m[1]).filter((f) => !/^https?:/.test(f));
// town-load.js 的 TOWN_STAGES：進小鎮下載的唯一清單
const meta = read('js/town-load.js');
const stages = meta.slice(meta.indexOf('const TOWN_STAGES'), meta.indexOf('async function loadTown'));
const townFiles = [...stages.matchAll(/\['([^']+\.(?:js|css|json))'/g)].map((m) => m[1]);
const kb = (n) => Math.round(n / KB) + ' KB';

test('首頁：同步載入總量不超過預算', () => {
  assert.ok(homeFiles.length > 10, '讀不到 index.html 的 script 清單');
  const total = homeFiles.reduce((s, f) => s + size(f), 0);
  assert.ok(total <= BUDGET.home, `首頁同步載入 ${kb(total)}，超過 ${kb(BUDGET.home)}：只在某個畫面才用到的東西改成用到才下載（參考 Q.vendor、main.js lazyJs）`);
});

test('首頁：不載入星鴻物語、大富翁、多人連線套件', () => {
  const bad = homeFiles.filter((f) => /^js\/(world\/|town|richman\/|rain)|^css\/town|^art\/world\/|vendor\/(peerjs|qrcode)/.test(f));
  assert.deepEqual(bad, [], `這些只能按需載入：${bad}`);
});

test('首頁角色圖：只載待機、揮手、笑臉，其餘等選到角色才下載', () => {
  const w3 = read('js/world3d.js'), boot = w3.slice(w3.indexOf('Q.artReady = '), w3.indexOf('// 地圖背景圖'));
  assert.match(w3, /const MENU_POSES = \['idle', 'wave'\];/);
  assert.match(boot, /MENU_POSES\.map\(\(k\) => loadPose\(c, k\)\), loadFace\(c, 'smile'\)/, '首頁的 Q.artReady 只能載 MENU_POSES 和笑臉');
  assert.doesNotMatch(boot, /Object\.(keys|entries|values)\(Q\.(POSES|FACESET)/, '首頁不能載整組動作或表情（改用 Q.charArt）');
  const ctx = { window: {} }; ctx.window.Q = ctx.Q = {}; vm.createContext(ctx);
  for (const f of ['js/sprites.js', 'js/poses.js', 'js/poses_xiaogeng.js']) vm.runInContext(read(f), ctx);
  const { POSES, FACESET, SPRITES } = ctx.Q;
  const files = [...Object.values(POSES).flatMap((P) => [P.idle.url, P.wave.url]),
    ...Object.values(FACESET).map((F) => F.smile), ...SPRITES.filter((s, c) => !FACESET[c]?.smile).map((s) => s.url), 'maps/map_01.webp'];
  const total = files.reduce((s, f) => s + size(f), 0);
  assert.ok(total <= BUDGET.homeArt, `首頁角色圖 ${kb(total)}，超過 ${kb(BUDGET.homeArt)}：待機／揮手圖縮小，或把圖移到 Q.charArt`);
});

test('進小鎮：下載總量不超過預算，清單裡每個檔案都存在', () => {
  assert.ok(townFiles.length > 20, '讀不到 town-load.js 的 TOWN_STAGES');
  for (const f of townFiles) assert.ok(fs.existsSync(path.join(root, f)), `TOWN_STAGES 列了不存在的檔案 ${f}`);
  const total = townFiles.reduce((s, f) => s + size(f), 0);
  assert.ok(total <= BUDGET.town, `進小鎮要下載 ${kb(total)}，超過 ${kb(BUDGET.town)}：新地區、新玩法的資料改成走到附近才載，不要全塞進 TOWN_STAGES`);
  const dup = townFiles.filter((f, i) => townFiles.indexOf(f) !== i);
  assert.deepEqual(dup, [], 'TOWN_STAGES 重複列了檔案');
});

test('小鎮美術：單張與合計不超過預算', () => {
  const walk = (d) => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]);
  const files = [...walk('art/town'), ...walk('art/world')];
  const big = files.filter((f) => size(f) > BUDGET.townImg).map((f) => `${f} ${kb(size(f))}`);
  assert.deepEqual(big, [], `單張超過 ${kb(BUDGET.townImg)}：先縮小、合併成圖集或改 WebP`);
  const total = files.reduce((s, f) => s + size(f), 0);
  assert.ok(total <= BUDGET.townArt, `art/town＋art/world 共 ${kb(total)}，超過 ${kb(BUDGET.townArt)}：改成按地區分包`);
});

test('狂飆美術：單張圖與合計不超過預算', () => {
  const walk = (d) => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]);
  const files = walk('art/kart');
  const big = files.filter((f) => !f.endsWith('.bin') && size(f) > BUDGET.kartImg).map((f) => `${f} ${kb(size(f))}`);
  assert.deepEqual(big, [], `art/kart 非 .bin 單張超過 ${kb(BUDGET.kartImg)}：先縮小或轉壓縮 WebP`);
  const total = files.reduce((s, f) => s + size(f), 0);
  assert.ok(total <= BUDGET.kartArt, `art/kart 共 ${kb(total)}，超過 ${kb(BUDGET.kartArt)}：檢查是否混入高面數或重複貼圖`);
});

test('全站靜態媒體與獨立資源版號：總量不超過上限且美術音訊版號與程式解耦', () => {
  const walk = (d) => fs.existsSync(path.join(root, d))
    ? fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name])
    : [];
  const files = [...walk('art'), ...walk('maps'), ...walk('bgm')];
  const total = files.reduce((s, f) => s + size(f), 0);
  assert.ok(total <= BUDGET.totalMedia, `靜態媒體（art/+maps/+bgm/）共 ${(total / MB).toFixed(1)} MB，超過 ${BUDGET.totalMedia / MB} MB`);
  const rich = walk('art/rich').reduce((s, f) => s + size(f), 0);
  assert.ok(rich <= BUDGET.richArt, `art/rich 共 ${(rich / MB).toFixed(1)} MB，超過 ${BUDGET.richArt / MB} MB：玩家進大富翁要等太久`);
  const av = (/<base[^>]*\sdata-av="([^"]+)"/.exec(html) || [])[1];
  assert.match(av || '', /^\d{4}[a-z]+$/, 'index.html 的 <base> 必須有合法的 data-av 資源版號（例如 1220o）');
  assert.match(html, /window\.Q_ASSET_V\s*=/, 'index.html 必須設定 window.Q_ASSET_V');
});

test('repo：沒有超大檔，也不收美術原始檔（原始檔放 Google Drive xinghong-art/）', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter((f) => f && fs.existsSync(path.join(root, f)));
  const raw = files.filter((f) => /\.(blend\d?|fbx|psd|psb|kra|max|mb|ma|xcf|aseprite)$/i.test(f));
  assert.deepEqual(raw, [], '美術原始檔不要進 repo，只放壓縮後的成品');
  const big = files.filter((f) => size(f) > BUDGET.file).map((f) => `${f} ${kb(size(f))}`);
  assert.deepEqual(big, [], `超過 ${BUDGET.file / MB} MB 的檔案：jsDelivr 抓不了、每次 clone 都變慢，先壓縮或拆開`);
});

test('居民：每幀計算全部居民不超過預算', () => {
  global.window = global;
  for (const f of ['js/town-map.js', 'js/world/items.js', 'js/world/life/residents.js', 'js/world/life/town-life.js']) require(path.join(root, f));
  const { Q } = global;
  let t = Date.UTC(2026, 11, 19, 11);   // 週六晚上 19:00（台灣），夜市＝居民最忙
  const life = Q.LIFE.town.create({ M: Q.TOWN_MAP, now: () => t, weather: () => undefined });
  for (let i = 0; i < 200; i++) { t += 50; life.all(); }   // 暖機
  const N = 2000, t0 = performance.now();
  for (let i = 0; i < N; i++) { t += 50; life.all(); }
  const ms = (performance.now() - t0) / N;
  assert.ok(ms < BUDGET.lifeFrame, `每幀算居民平均 ${ms.toFixed(3)} ms，超過 ${BUDGET.lifeFrame} ms：遠處居民改成降頻更新`);
});

// 總空間放得下，不代表玩家下載得快：一局大富翁真的會抓的圖另外設上限。罕見的圖（像病患服）用到才抓，不放進 X.art
test('大富翁：8 人局開場圖不超過 2 MB，整局不超過 24 MB', () => {
  global.window = global;
  for (const f of ['data', 'richman/party-map', 'richman/party']) require('../js/' + f + '.js');
  const fs = require('node:fs'), path = require('node:path'), X = window.Q.Party, size = n => fs.statSync(path.join(__dirname, '../art/rich', n + '.webp')).size;
  const need = X.art(X.COLLEAGUES.slice(0, X.SEATS)), mb = list => list.reduce((a, n) => a + size(n), 0) / 1048576;
  assert.ok(mb(need.first) <= 2, `開場圖 ${mb(need.first).toFixed(2)} MB`);
  assert.ok(mb([...need.first, ...need.rest]) <= 24, `整局 ${mb([...need.first, ...need.rest]).toFixed(2)} MB`);
});
