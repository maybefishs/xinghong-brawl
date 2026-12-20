// 玩命關頭混亂版：線上多人同步驗證（BRAWL-20261218-077 第 4 步）。不進 CI：要本機 Chrome、測試目錄的 Playwright、本席 lab。
// 用法：在本席目錄先開 python -X utf8 dev/team/lab.py（等 READY），另一個終端跑 node test/kart-sync.cjs；全部通過 exit 0。
// 兩個獨立 Chrome：房主桌機 1280x720、客戶端手機橫向 844x390（觸控）。混亂版房（兩位真人、電腦一台，全員從普通卡丁車起跑）跑完整一局，
// 雙方由電腦 AI 透過真的輸入管線開車（房主本機按鍵、客戶端 {t:'in'} 封包）。中途依序斷線四次：
//   D1 客戶端網路中斷 8 秒（setOffline：封包卡住，兩邊 5 秒逾時）  D2 客戶端連線被切斷
//   D3 房主跟中繼的連線被切斷（房主 2 秒後自動重連）              D4 客戶端重新整理後按「回到遊戲」
// 驗：客戶端收到的每一筆畫面都跟房主送出的逐字相同、依序；斷線期間以外一筆不漏；混亂事件雙方一致；終局名次三方（房主狀態、客戶端快照、兩邊結算畫面）一致；
//     每次斷線都接回原位子、畫面恢復、按鍵送得到房主、車繼續跑；房主斷線時客戶端不用重連；兩頁 0 錯誤。
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const repo = path.resolve(__dirname, '..');
const qa = execFileSync('git', ['-C', repo, 'config', '--local', 'brawl.testRoot'], { encoding: 'utf8' }).trim();
const { chromium } = require(require.resolve('playwright', { paths: [qa] }));
const [, url, , , labDir] = execFileSync('python', ['-X', 'utf8', 'dev/team/lab.py', 'info'], { cwd: repo, encoding: 'utf8' }).trim().split(/\s+/);
const BASE = new URL(url).origin + '/';
const SEED = 20261220, LIMIT = { D1: 20000, D2: 10000, D3: 8000, D4: 25000 };   // 接回上限（毫秒）：D1 含 8 秒斷線後的重試
const results = [], errors = [];
let browsers = [];
const ok = (name, cond, info = '') => { results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); return cond; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms, step = 250) => { const t0 = Date.now(); for (;;) { const v = await f().catch(() => false); if (v) return v; if (Date.now() - t0 > ms) return false; await sleep(step); } };

// 兩頁共用：WebSocket 收到的畫面（{"t":"s"}）記成摘要（雜湊、時間、事件）；程式自己關掉的舊連線之後收到的不算（程式也不理）
function boot(nick) {
  for (const k of ['kai', 'counted', 'townIntro']) localStorage.setItem('qsj.' + k, '1');
  localStorage.setItem('qsj.nick', nick);
  const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36) + '.' + s.length; };
  const FX = /^k(cop|fall|meat|bolt|close|eat|item|pant|tow|block|boost|tame)$/;   // 混亂版事件特效
  window.__dig = (s) => {
    const m = JSON.parse(s), st = m.st || {}, cx = st.cx;
    return { h: fnv(s), cross: cx?.cross?.length, walking: cx?.cross?.some(p => p.speed > 0), mounted: st.fighters?.some(f => f.car && f.car !== 'kart'), at: Date.now(), t: st.t, over: !!st.over, ev: cx ? cx.ev.map((e) => [e.id, e.k, e.who, e.born, e.t0, e.s]) : [], fx: (m.ev || []).filter((e) => FX.test(e.k)).map((e) => e.k + ':' + e.n) };
  };
  window.__rx = [];
  const W = window.WebSocket;
  window.WebSocket = function (...a) {
    const w = new W(...a), close = w.close;
    w.close = function (...x) { w.__dead = 1; return close.apply(this, x); };
    w.addEventListener('message', (e) => { const s = String(e.data); if (!w.__dead && s.startsWith('{"t":"s"')) window.__rx.push(window.__dig(s)); });
    (window.__ws = window.__ws || []).push(w);
    return w;
  };
  window.WebSocket.prototype = W.prototype;
  Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
}
// 電腦 AI 代替手指：房主看自己的規則狀態、客戶端看最新快照，結果走原本的按鍵管線（Q.inputAny）
const driveHost = () => { const m = Q.aiNew('ref'); Q.inputAny = () => { const s = Q._debug().st; return s && s.kart && !s.over ? Q.ai(s, 0, m) | 0 : 0; }; };
const driveClient = () => {
  const m = Q.aiNew('ref');
  Q.inputAny = () => {
    const d = Q._debug(), s = d.mode === 'client' && d.snaps.length && d.snaps[d.snaps.length - 1].st;
    try { return s && s.kart && !s.over && d.room && d.room.you > 0 ? Q.ai(s, d.room.you, m) | 0 : 0; } catch (e) { window.__aiErr = String(e); return 0; }
  };
};

(async () => {
  try { await fetch(BASE); } catch (e) { console.error('lab 沒開：先在本席目錄執行 python -X utf8 dev/team/lab.py'); process.exit(2); }
  const ARGS = ['--enable-unsafe-swiftshader', '--host-resolver-rules=MAP localhost 127.0.0.1,MAP * ~NOTFOUND,EXCLUDE 127.0.0.1'];
  const [hb, gb] = browsers = await Promise.all([0, 1].map(() => chromium.launch({ channel: 'chrome', headless: true, args: ARGS })));   // 兩個獨立瀏覽器程序
  const hc = await hb.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
  const gc = await gb.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await hc.addInitScript(boot, 'host'); await gc.addInitScript(boot, 'phone');
  const page = async (c, q) => {
    const p = await c.newPage(); p.setDefaultTimeout(30000);
    p.on('pageerror', (e) => errors.push((c === hc ? 'host: ' : 'phone: ') + e.message));
    await p.goto(BASE + '?relay=local' + q);
    await p.waitForFunction(() => window.Q && Q.chaos && Q._debug && document.querySelector('#title [data-mode=kart]'));
    return p;
  };
  const h = await page(hc, `&chaos=1&car=kart&seed=${SEED}`), g = await page(gc, '');
  const hostTx = [], cliRx = [], wins = [];
  let queue = Promise.resolve();
  const pull = () => (queue = queue.then(async () => {   // 排隊一次一個：定時讀和斷線前讀不會交錯，順序不亂
    hostTx.push(...await h.evaluate(() => window.__tx ? window.__tx.splice(0) : []).catch(() => []));
    cliRx.push(...await g.evaluate(() => window.__rx.splice(0)).catch(() => []));
  }));

  // ---- 開房：房主混亂版（網址 chaos=1、種子固定），客戶端手機加入，房主加一台電腦 ----
  await h.evaluate(() => { document.querySelector('#title [data-mode=kart]').click(); document.querySelector('#modeOnline').click(); document.querySelector('#btnHost4').click(); });
  await h.waitForFunction(() => /^\d{4}$/.test(document.querySelector('#roomCode').textContent));
  const code = await h.evaluate(() => document.querySelector('#roomCode').textContent);
  await g.evaluate((code) => { document.querySelector('#title [data-mode=kart]').click(); document.querySelector('#modeOnline').click(); document.querySelector('#codeInput').value = code; document.querySelector('#btnJoin').click(); }, code);
  await h.waitForFunction(() => document.querySelectorAll('#players .slot:not(.cpu):not(.add)').length >= 2);
  await h.evaluate(() => document.querySelector('#players .slot.add').click());
  await h.waitForFunction(() => Q._debug().room.players.length === 3 && Q.chaos.ok(Q._debug().room.players));
  const you = await g.evaluate(() => Q._debug().room.you);
  ok('0 手機客戶端是觸控版面', await g.evaluate(() => Q.isTouch === true && innerWidth === 844 && innerHeight === 390));
  await h.evaluate(() => {
    window.__tx = [];
    const b = Q.net.broadcast, to = Q.net.sendTo;
    Q.net.broadcast = (m) => { if (typeof m === 'string' && m.startsWith('{"t":"s"')) window.__tx.push(window.__dig(m)); return b(m); };
    Q.net.sendTo = (slot, m) => { if (typeof m === 'string' && m.startsWith('{"t":"s"')) window.__tx.push({ ...window.__dig(m), to: slot }); return to(slot, m); };
  });
  await h.evaluate(driveHost); await g.evaluate(driveClient);
  ok('1 混亂版房、新版客戶端可以開局', await h.evaluate(() => !document.querySelector('#btnStart').disabled));
  await h.evaluate(() => document.querySelector('#btnStart').click());
  await h.waitForFunction(() => Q._debug().st?.cx && document.body.classList.contains('kartOn'));
  await g.waitForFunction(() => Q._debug().mode === 'client' && Q._debug().snaps.length > 0);
  const cars = await h.evaluate(() => Object.fromEntries(Q._debug().st.fighters.map((f) => [f.slot, f.car])));
  ok('2 全員普通卡丁車起跑', cars[you] === 'kart' && Object.values(cars).every(c => c === 'kart'), JSON.stringify(cars));

  const simT = () => h.evaluate(() => Q._debug().st?.t || 0);
  // 接回＝客戶端在比賽畫面、原位子，而且剛處理過一筆比斷線解除時房主時間 T 還新的畫面（斷線前在路上的舊畫面不算）
  const live = (T) => g.evaluate(([you, T]) => { const d = Q._debug(), b = d.snaps[d.snaps.length - 1]; return d.mode === 'client' && d.screen === 'battle' && d.room?.you === you && !!b && b.st.t >= T + 0.1 && performance.now() - b.t < 400; }, [you, T]);
  const seat = () => h.evaluate((you) => { const d = Q._debug(), p = d.room.players.find((x) => x.slot === you), f = d.st.fighters.find((x) => x.slot === you); return { away: p ? p.away : 'none', inpAge: p ? Math.round(performance.now() - (p.inpT || 0)) : -1, prog: f ? f.prog : -1, gone: !!f?.gone, fin: f?.fin }; }, you);
  const poller = setInterval(() => { pull(); }, 1000);
  let shots = 0;
  // 斷線一次：開始 → 解除 → 等客戶端畫面恢復 → 3 秒後看房主那邊這個位子（沒被移除、按鍵送得到、車有前進）
  const disrupt = async (name, label, act) => {
    await until(async () => (await simT()) >= (wins.length ? 0 : 15), 60000);
    await pull();
    const w = { name, start: Date.now() }; wins.push(w);
    await act();
    w.end = Date.now();
    const T = await simT(), back = await until(() => live(T), LIMIT[name] + 5000, 100);
    w.rec = Date.now();
    const s0 = await seat(); await sleep(3000); const s1 = await seat();
    const lag = await g.evaluate(() => document.querySelector('#waitHost').hidden);
    if (!shots++) await g.screenshot({ path: path.join(labDir, 'kart-sync-phone.png') });
    ok(`${name} ${label}：解除後 ${(w.rec - w.end) / 1000}s 接回原位子（上限 ${LIMIT[name] / 1000}s，從斷線起算 ${(w.rec - w.start) / 1000}s）`, back && w.rec - w.end <= LIMIT[name]);
    ok(`${name} 接回後房主那邊：沒被移除、按鍵送得到、車繼續跑、沒有「等待房主」`, s1.away === 0 && !s1.gone && s1.inpAge < 1000 && (s1.fin || s1.prog - s0.prog > 5) && lag, JSON.stringify({ s0, s1, lag }));
    await sleep(5000);
  };
  await disrupt('D1', '客戶端網路中斷 8 秒', async () => { await gc.setOffline(true); await sleep(8000); await gc.setOffline(false); });
  await disrupt('D2', '客戶端連線被切斷', () => g.evaluate(() => window.__ws.filter((w) => w.readyState === 1).forEach((w) => w.close())));
  const wsBefore = await g.evaluate(() => window.__ws.length);
  await disrupt('D3', '房主跟中繼斷線（客戶端不用重連）', () => h.evaluate(() => window.__ws.filter((w) => w.readyState === 1 && /as=host/.test(w.url)).forEach((w) => w.close())));
  ok('D3 房主斷線期間客戶端沒有重連（連線數不變）', (await g.evaluate(() => window.__ws.length)) === wsBefore);
  await disrupt('D4', '客戶端重新整理後按「回到遊戲」', async () => {
    await pull();
    await g.reload();
    await g.waitForFunction(() => window.Q && Q._debug && !document.querySelector('#btnBack').hidden);
    await g.evaluate(driveClient);
    await g.evaluate(() => document.querySelector('#btnBack').click());
  });

  // ---- 跑完：房主結束 → 兩邊都到結算畫面 ----
  const over = await until(() => h.evaluate(() => !!Q._debug().st?.over), 240000, 500);
  ok('3 整局跑完（房主判定結束）', over);
  const res = await until(async () => (await h.evaluate(() => Q._debug().screen)) === 'result' && (await g.evaluate(() => Q._debug().screen)) === 'result', 30000, 500);
  ok('3b 斷線重連過的客戶端跑完也進結算（不卡在終點等房主）', res, JSON.stringify({ host: await h.evaluate(() => Q._debug().screen), phone: await g.evaluate(() => Q._debug().screen) }));
  clearInterval(poller); await sleep(300); await pull();
  await h.screenshot({ path: path.join(labDir, 'kart-sync-host.png') }); await g.screenshot({ path: path.join(labDir, 'kart-sync-phone-result.png') });
  const rank = (p) => p.evaluate(() => [...document.querySelectorAll('#rankList li')].map((li) => li.textContent));
  const hp = await h.evaluate(() => Q._debug().st.fighters.map((f) => [f.slot, f.place]).sort((a, b) => a[0] - b[0]));
  const gp = await g.evaluate(() => Q._debug().snaps.at(-1).st.fighters.map((f) => [f.slot, f.place]).sort((a, b) => a[0] - b[0]));
  const hr = await rank(h), gr = await rank(g);
  ok('4 終局名次：房主狀態＝客戶端最後快照＝兩邊結算畫面', res && JSON.stringify(hp) === JSON.stringify(gp) && hr.length === hp.length && JSON.stringify(hr) === JSON.stringify(gr), JSON.stringify({ hp, gp, hr, gr }));

  // ---- 比對：房主送出的每一筆 vs 客戶端收到的每一筆 ----
  const idx = new Map(); hostTx.forEach((d, i) => { if (!idx.has(d.h)) idx.set(d.h, []); idx.get(d.h).push(i); });
  let prev = -1, bad = 0; const got = new Set();
  for (const d of cliRx) { const i = (idx.get(d.h) || []).find((j) => j > prev); if (i === undefined) bad++; else { got.add(i); prev = i; } }
  ok('4a 客戶端收到三處行穿線、移動行人和換乘坐騎', cliRx.every(d => d.cross === 3) && cliRx.some(d => d.walking) && cliRx.some(d => d.mounted));
  ok('5 客戶端收到的畫面跟房主送出的逐字相同、依序、不重複', cliRx.length > 1000 && bad === 0, `收到 ${cliRx.length} 筆／房主送 ${hostTx.length} 筆，對不上 ${bad}`);
  const lastAt = Math.max(...cliRx.map((d) => d.at)) - 300, outside = (d) => d.at <= lastAt && !wins.some((w) => d.at >= w.start - 300 && d.at <= w.rec);
  const miss = hostTx.map((d, i) => [d, i]).filter(([d, i]) => !d.to && outside(d) && !got.has(i));
  ok('6 斷線期間以外，房主送的畫面客戶端一筆不漏', miss.length === 0, `漏 ${miss.length} 筆${miss.length ? '，例 t=' + miss.slice(0, 5).map(([d]) => d.t).join(',') : ''}`);
  const evMap = (list) => { const m = new Map(); for (const d of list) for (const e of d.ev) if (!m.has(e[0])) m.set(e[0], JSON.stringify(e)); return m; };
  const hev = evMap(hostTx), gev = evMap(cliRx), want = evMap(hostTx.filter(outside));
  const kinds = [...hev.values()].map((s) => JSON.parse(s)[1]).reduce((a, k) => ((a[k] = (a[k] || 0) + 1), a), {});
  const diff = [...gev].filter(([id, s]) => hev.get(id) !== s).length, lost = [...want.keys()].filter((id) => !gev.has(id));
  ok('7 混亂事件雙方一致（id、種類、目標車、出現時間、位置）', hev.size >= 4 && Object.keys(kinds).length >= 2 && diff === 0 && lost.length === 0,
    `房主 ${hev.size} 件 ${JSON.stringify(kinds)}，客戶端看到 ${gev.size} 件，內容不同 ${diff}，沒看到 ${lost.length}`);
  const hfx = hostTx.filter((d) => !d.to && outside(d)).flatMap((d) => d.fx).length, gfx = cliRx.flatMap((d) => d.fx).length, sent = [...got].flatMap((i) => hostTx[i].fx).length;
  ok('8 事件特效（臨檢、摔車、豬肉、暴衝…）客戶端收到的＝房主送的那幾筆，斷線期間以外都有', hfx > 0 && gfx === sent && gfx >= hfx, `房主（斷線期間以外）${hfx} 個、客戶端 ${gfx} 個、對應房主那幾筆 ${sent} 個`);
  // 每次斷線都要真的斷到：斷線開始到接回之間，客戶端至少 0.5 秒沒收到畫面（平常約 33 毫秒一筆；不然這次斷線等於沒測）
  const gaps = wins.map((w) => { const at = [w.start, ...cliRx.map((d) => d.at).filter((t) => t > w.start && t <= w.rec + 500)]; return Math.max(...at.slice(1).map((t, i) => t - at[i])); });
  ok('10 每次斷線客戶端畫面都真的中斷過（≥0.5 秒）', gaps.every((x) => x >= 500), wins.map((w, i) => `${w.name} ${gaps[i]}ms`).join('、'));
  ok('9 客戶端電腦駕駛沒出錯、兩頁 0 錯誤', !(await g.evaluate(() => window.__aiErr)) && errors.length === 0, errors.join(' | '));
  console.log(results.join('\n'));
  console.log('斷線時間軸（相對開局毫秒）：' + wins.map((w) => `${w.name} ${w.start - wins[0].start}→${w.end - wins[0].start}→接回 ${w.rec - wins[0].start}`).join('；'));
  await hb.close(); await gb.close();
  process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
})().catch(async (e) => { console.log(results.join('\n')); console.error('CRASH', e); for (const b of browsers) await b.close().catch(() => {}); process.exit(2); });
