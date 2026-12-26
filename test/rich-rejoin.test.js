// 大富翁斷線接回：中繼連線的判斷、規則指紋、誰被電腦代打要看得到
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), crypto = require('node:crypto');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

// 假的時鐘和 WebSocket，載入真正的 net.js
function lab() {
  let now = 0, id = 0; const jobs = new Map(), socks = [];
  class WS {
    constructor(url) { this.url = url; this.readyState = 0; this.sent = []; socks.push(this); }
    send(m) { this.sent.push(m); }
    close(code = 1000) { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.({ code }); }
    say(m) { this.onmessage?.({ data: m }); }
    ok() { this.readyState = 1; this.say('ok'); }
  }
  const add = (f, ms, every) => { jobs.set(++id, { f, at: now + ms, every }); return id; }, del = (k) => jobs.delete(k);
  const win = { Q: { NET: { relay: 'https://x.test' } } };
  vm.runInNewContext(read('js/net.js'), { window: win, document: { addEventListener() {}, hidden: false }, WebSocket: WS, performance: { now: () => now }, Math, JSON, Object, Promise, Number, String,
    setTimeout: (f, ms = 0) => add(f, ms), setInterval: (f, ms) => add(f, ms, ms), clearTimeout: del, clearInterval: del });
  const run = (ms, tick) => { for (const end = now + ms; now < end;) { now += 100; for (const [k, j] of [...jobs]) if (jobs.has(k) && j.at <= now) { if (j.every) j.at = now + j.every; else jobs.delete(k); j.f(); } tick?.(now); } };
  return { net: win.Q.net, socks, run, sleep(ms) { now += ms; }, last: () => socks.at(-1) };
}
function hosting(o = {}) {
  const L = lab(), log = [], key = {};
  let next = 1;
  L.net.host({ ready: () => log.push('ready'), key: (s) => (key[s] ||= 'k' + s), join: (c, re, n) => { log.push('join:' + (re ? re.slot : 'new') + ':' + n); return re ? re.slot : next++; },
    data: (s, m) => log.push('data:' + s + ':' + m.t), leave: (s) => log.push('leave:' + s), error: (t) => log.push('error:' + t), link: (ok) => log.push('link:' + ok), ...o }, { code: '1234', k: 'me', relay: 1 });
  L.last().ok();
  return { ...L, log };
}
const hi = (re, n = '') => JSON.stringify({ t: 'hi', re, n });
const beat = (w, ids) => { let at = 0; return (now) => { if (now - at >= 1000) { at = now; for (const i of ids) w.say('d' + i + '|{"t":"p"}'); } }; };

test('中繼會把空出來的編號再發給別人：踢掉舊的那條，不可以踢到新來的人', () => {
  const R = hosting(), w = R.last();
  w.say('o1'); w.say('d1|' + hi(null, '小華'));
  w.say('o2'); w.say('d2|' + hi({ slot: 1, key: 'k1' }, '小華'));   // 同一個人用新連線回來：舊的 1 號要關掉
  assert.ok(w.sent.some((m) => m.startsWith('1|') && m.includes('"moved"')), '舊分頁要被告知');
  w.say('c1'); w.say('o1'); w.say('d1|' + hi(null, '美玲'));   // 舊的自己先斷，1 號馬上發給美玲
  R.run(1000);
  assert.ok(!w.sent.includes('k1'), '美玲不能被踢'); assert.ok(!R.log.includes('leave:1'));
});
test('房主自己睡著或自己的線斷了，不能怪別人沒消息', () => {
  const R = hosting(), w = R.last();
  for (const i of [1, 2]) { w.say('o' + i); w.say('d' + i + '|' + hi(null, 'p' + i)); }
  R.run(2000, beat(w, [1, 2])); R.sleep(20000); R.run(3000, beat(w, [1, 2]));
  assert.ok(!R.log.some((x) => x.startsWith('leave')), '睡醒不丟人');
  R.run(8000, beat(w, [1]));
  assert.deepEqual(R.log.filter((x) => x.startsWith('leave')), ['leave:2'], '真的沒消息的人才算離線');
});
test('房主斷線：對局中一直重連不放棄，接回來會通知；在別的分頁重開就讓出來', () => {
  const R = hosting({ stay: () => true });
  R.last().close(1006); assert.ok(R.log.includes('link:false'));
  for (let k = 0; k < 40; k++) { R.run(2100); if (R.last().readyState === 0) R.last().close(1006); }
  assert.ok(!R.log.some((x) => x.startsWith('error')), '斷八十幾秒還在等');
  R.run(2100); R.last().ok(); assert.equal(R.log.at(-1), 'link:true');
  R.last().close(4002); assert.match(R.log.at(-1), /^error:.*另一個分頁/); const n = R.socks.length; R.run(5000); assert.equal(R.socks.length, n, '不再搶回來');
});
test('玩家：房主重開後，舊連線只收得到廣播、收不到平安，要自己重接；房主不在會說是房主', () => {
  const L = lab(), log = [];
  const h = { relay: true, hello: () => ({ t: 'hi' }), data: (m) => log.push(m.t), close: (why) => log.push('close:' + why), error: (t, why) => log.push('error:' + why) };
  L.net.join('1234', h); let w = L.last(); w.ok();
  L.run(4000, () => w.say('{"t":"p"}')); assert.deepEqual(log, []);
  L.run(8000, () => w.say('{"t":"ra"}')); assert.equal(log.at(-1), 'close:');
  L.net.join('1234', h); L.last().close(4004); assert.equal(log.at(-1), 'error:host');
  L.net.join('1234', h); w = L.last(); w.ok(); L.run(7000); assert.equal(log.at(-1), 'close:host', '房主的頁面睡著了');
});
test('規則指紋：改了 party-map.js 或 party.js 就要更新 main.js 的 RULES，不然新舊規則會接到同一局', () => {
  const hash = crypto.createHash('sha256').update(read('js/richman/party-map.js') + read('js/richman/party.js')).digest('hex').slice(0, 8);
  assert.equal(/const RULES = '(\w+)'/.exec(read('js/main.js'))?.[1], hash, "把 js/main.js 的 RULES 改成 '" + hash + "'");
});
test('誰在代打看得到、掉線不會整頁消失', () => {
  const ui = read('js/richman/party-ui.js'), main = read('js/main.js'), css = read('css/party.css'), index = read('index.html');
  for (const k of ['lost', 'net', 'left', 'idle']) { assert.match(ui, new RegExp('OFF = \\{[^}]*' + k + ':')); assert.match(ui, new RegExp('GONE = \\{[^}]*' + k + ':')); }
  assert.match(ui, /class="pt-off"/); assert.match(css, /\.pt-off\{/); assert.match(css, /\.pt-net\{/); assert.match(main, /t: 'off', off/); assert.match(main, /m\.t === 'off'/);
  assert.match(main, /drives: \(i\) => \{ if \(H\.end\) return false;/, '被別的分頁接走、房間沒了，舊畫面不可以自己把整局打完');
  assert.match(main, /room\.off = 0; if \(!Q\.rich\) return pushLobby\(\);[^\n]*\n\s*Q\.net\.broadcast\(room\.startMsg\)/, '房主閃斷那一刻寫的動作沒送出去，接回來要補');
  assert.match(index, /noCdn && document\.readyState !== 'complete'/, '開好以後才斷線，不可以整頁重新整理');
});
