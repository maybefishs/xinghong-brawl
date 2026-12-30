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
  for (const k of ['lost', 'net', 'left', 'idle', 'rest']) { assert.match(ui, new RegExp('OFF = \\{[^}]*' + k + ':')); assert.match(ui, new RegExp('GONE = \\{[^}]*' + k + ':')); }
  assert.match(ui, /class="pt-off'/); assert.match(css, /\.pt-off\{/); assert.match(css, /\.pt-off\.cut\{/); assert.match(css, /\.pt-net\{/); assert.match(main, /t: 'off', off/); assert.match(main, /m\.t === 'off'/);
  assert.match(main, /drives: \(i\) => \{ if \(H\.end\) return false;/, '被別的分頁接走、房間沒了，舊畫面不可以自己把整局打完');
  assert.match(main, /room\.off = 0; if \(!Q\.rich\) return pushLobby\(\);[^\n]*\n\s*Q\.net\.broadcast\(room\.startMsg\)/, '房主閃斷那一刻寫的動作沒送出去，接回來要補');
  assert.match(index, /noCdn && document\.readyState !== 'complete'/, '開好以後才斷線，不可以整頁重新整理');
});
test('暫離和斷線分得出來：暫離是電腦代打，斷線、離開是電腦接管；暫離只有自己按才結束', () => {
  const vm = require('node:vm'), ui = read('js/richman/party-ui.js'), main = read('js/main.js').replace(/\r/g, ''), cut = (s, a, b) => s.slice(s.indexOf(a), s.indexOf(b, s.indexOf(a)));
  const OFF = vm.runInNewContext('(' + /const OFF = (\{[^}]*\})/.exec(ui)[1] + ')');
  assert.equal(OFF.rest, '電腦代打（暫離）'); assert.equal(OFF.net, '電腦接管（斷線）'); assert.match(OFF.idle, /代打/); assert.match(OFF.left, /接管/); assert.equal(new Set(Object.values(OFF)).size, 5);
  let now = 1e6; const box = { Date: { now: () => now }, Q: {}, sent: [], host: true, online: true, H: {} };
  box.room = { host: true, off: 0, players: [{ slot: 0 }, { slot: 1 }, { slot: 2, cpu: true }] }; box.richSeats = () => box.sent.push(box.room.players.map(p => vm.runInContext('seatOff', box)(p)).join());
  vm.createContext(box); vm.runInContext(cut(main, 'const HOLD', 'let seatT') + cut(main, 'const seatOff', 'function richSeats') + 'var U = {' + cut(main, 'drives: (i) =>', 'put(id) {') + '}; var back = seated;', box);
  const { U } = box, [, p] = box.room.players;
  assert.equal(U.drives(1), false); U.nap(1, 1); assert.equal(box.sent.at(-1), ',idle,'); assert.equal(U.drives(1), false, '沒動的人還是等他，只是等得短'); U.nap(1, false); assert.equal(box.sent.at(-1), ',,');
  U.nap(1, 2); assert.equal(box.sent.at(-1), ',rest,'); assert.equal(U.drives(1), true, '暫離馬上由電腦打，不用等時間到'); const n = box.sent.length; U.nap(1, 1); assert.equal(box.sent.length, n, '時間到不可以蓋掉暫離');
  U.nap(0, 2); assert.equal(U.drives(0), true, '房主也可以暫離'); U.nap(0, 0); assert.equal(U.drives(0), false);
  p.away = now; assert.equal(vm.runInContext('seatOff', box)(p), 'rest'); assert.equal(U.drives(1), true);
  let timer = null, told; Object.assign(box, { seatT: null, clearTimeout() { timer = null; }, setTimeout: f => { timer = f; } }); box.Q = { rich: {}, net: { broadcast: m => { told = m.off; } } };
  vm.runInContext(cut(main, 'function richSeats', 'function richDown').replaceAll('richSeats', 'tellAll'), box); box.tellAll(); assert.equal(told[1], 'rest'); assert(timer, '暫離中斷線也要記得八秒後改標'); now += 7990; box.Q.rich.news = () => { now += 20; }; timer(); assert.equal(told[1], 'rest'); assert(timer, '畫面重畫時剛好跨過第八秒也不能漏'); timer(); assert.equal(told[1], 'net'); assert.equal(timer, null); now += 1000; assert.equal(vm.runInContext('seatOff', box)(p), 'net', '暫離當中斷線，要標斷線');
  box.back(p); assert.equal(vm.runInContext('seatOff', box)(p), 'rest', '手機自己重連，人不一定回來了'); p.away = p.bye = 1; box.back(p); assert.equal(vm.runInContext('seatOff', box)(p), '', '自己按離開又回來的，就是人回來了');
  p.away = now; assert.equal(vm.runInContext('seatOff', box)(p), 'lost'); assert.equal(U.drives(1), false, '剛斷線先等他'); now += 9000; assert.equal(U.drives(1), true); box.back(p);
  box.room.off = now; U.nap(1, 2); assert.equal(U.drives(1), false, '房主自己斷線時不替別人決定');
  const nick = /resting\(\) =>|const resting = \(\) => ([^;]+);/.exec(ui)[1]; assert.match(nick, /H\.online/, '單人局不需要暫離'); assert.match(ui, /if \(!resting\(\) && \(lazy\[ME\]/, '碰到畫面不會取消暫離');
  assert.match(ui, /離開這一局"'\) \+ nook\(\)/, '暫離鍵跟著離開鍵'); assert.equal(ui.split('nook()').length, 2, '骰子旁邊不可以再放暫離，會不小心按到');
});
test('動畫名字不可以重複：後面的會蓋掉前面的（畫臉的筆跡曾經被抽籤的翻面動畫蓋掉，畫完就翻過去不見）', () => {
  const all = [...read('css/party.css').matchAll(/@keyframes ([\w-]+)/g)].map(x => x[1]); assert.deepEqual(all.filter((n, i) => all.indexOf(n) !== i), []);
});
test('同一格站好幾個人：更衣室、道具要落在他本人站的位置，不是格子中央', () => {
  const vm = require('node:vm'), ui = read('js/richman/party-ui.js').replace(/\r/g, ''), line = k => ui.split('\n').find(l => l.trim().startsWith('const ' + k + ' '));
  const box = vm.createContext({ Z: .5, jet: null, trek: null, M: { at: [[0, 0], [9, 9]] }, seat: at => [at[0] * 100, at[1] * 100], up: ([x, y], n) => [x, y - n * .5], view: { turn: 0, players: [0, 1, 2, 3].map(i => ({ i, pos: 0 })) } });
  const at = (...i) => vm.runInContext(['SPOTS', 'mates', 'placeOf', 'onTile'].map(line).join('\n') + '\n' + JSON.stringify(i) + '.map(onMan)', vm.createContext({ ...box }));
  const all = at(0, 1, 2, 3); assert.equal(new Set(all.map(String)).size, 4, '四個人四個位置：' + all.join(' ｜ ')); assert.equal(String(all[0]), '0,8', '輪到的人站最前面'); assert(all.every(([x, y]) => Math.abs(x) <= 56 && y <= 8 && y >= -56));
  box.view.players[2].pos = 1; assert.equal(String(at(2)[0]), '900,880', '自己一格就在正中央'); box.trek = { i: 0, on: true }; assert.equal(String(at(0)[0]), '0,-20', '走路時走在路中間');
});
test('選角大廳：房主加一台電腦就直接輪到幫它選角色，電腦那格寫出選了誰', () => {
  const main = read('js/main.js').replace(/\r/g, ''), add = main.slice(main.indexOf('function addCpu'), main.indexOf('function delCpu'));
  assert.match(add, /act = slot;/); assert.match(main, /正在幫「\$\{Q\.label\(cur\)\}」選角色/); assert.match(read('style.css'), /#lobby \.slot\.cpu \.nm \{ display: inline/);
});

test('客端漏掉末筆會主動補齊，同步不會重開出拳、重設倒數或重送舊回合', () => {
  const ui = read('js/richman/party-ui.js'), main = read('js/main.js');
  const chunk = (s,a,b) => s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
  const g = {seed:7, log:[]}, calls=[], H={online:true,host:false,game:g,send:id=>calls.push(id)};
  let interval, resume, pumps=0;
  const env={g,H,guide:null,online:true,host:false,log:g.log,at:0,s:{},sent:true,outgoing:{n:0,id:'rps:2'},
    joint:()=>true,seatsFor:()=>[0,1],pump(){pumps++},Q:{rich:H,net:{send:m=>calls.push(m)}},
    setInterval(cb,ms){interval=cb;assert(ms>0&&ms<=5000)},document:{hidden:false,addEventListener(k,cb){assert.equal(k,'visibilitychange');resume=cb}}};
  H.sync=vm.runInNewContext('({'+chunk(main,'sync() { if (Q.rich === H','music: (fast)')+'}).sync',env);
  vm.runInNewContext(chunk(ui,'const partial = () =>','H.ask = (i, m) =>'),env);
  interval();assert.deepEqual({...calls.shift()},{t:'rs',n:0,seed:7});assert.equal(calls.shift(),'rps:2');
  H.poke();assert.equal(pumps,0);assert.equal(calls.shift(),'rps:2');
  g.log.push('rps:1');assert(vm.runInNewContext('partial()',env));resume();
  assert.equal(calls.shift().n,1);assert.equal(calls.length,0);
  const checkHost=vm.runInNewContext('(m,slot,resync)=>{'+chunk(main,"if (m.t === 'rs'","if (m.t === 'idle'")+'}',env);
  let count=0;const sync=()=>count++;
  checkHost({t:'rs',n:1,seed:7},1,sync);assert.equal(count,0);
  checkHost({t:'rs',n:0,seed:7},1,sync);assert.equal(count,1);
  g.log.push('rps:2');assert(!vm.runInNewContext('partial()',env));H.poke();assert.equal(pumps,1);
  H.down='cut';interval();assert.equal(calls.length,0);
});

// 中途加入：main.js 真正的收人程式，配上真正的 net.js 和規則
function table(o = {}) {
  const main = read('js/main.js'), cut = (a, b) => { const i = main.indexOf(a); assert(i > 0, a); return main.slice(i, main.indexOf(b, i)); };
  const win = { Q: { CHARS: ['xin', 'niu', 'geng', 'jing', 'ami', 'xian', 'wen', 'qi', 'kai'].map(id => ({ id })), RND: 9, CAST: [0] }, structuredClone }; win.window = win;
  const E = vm.createContext(win); for (const f of ['js/richman/party-map.js', 'js/richman/party.js']) vm.runInContext(read(f), E);
  const X = win.Q.Party, game = { chars: ['xin', 'niu', 'geng', 'jing'], seed: 11, log: ['mode:quick'] }, L = lab(), told = [];
  const state = () => game.log.reduce((s, id) => X.act(s, id), X.open(game.chars, game.seed));
  const Qx = { CHARS: win.Q.CHARS, RND: 9, CAST: [0], net: L.net, prof: { badge: () => ({ n: '房主' }) } };
  Qx.rich = { game, over: false, off: {}, seats: ['房主', '小美', '', ''].map(n => ({ n })), put(id) { game.log.push(id); L.net.broadcast({ t: 'ra', n: game.log.length - 1, id }); }, poke() {}, sat: (i, how) => told.push(i + ':' + how),
    door: () => { const s = state(); return o.hold?.() ? { hold: o.hold() } : { n: s.players.length, seats: X.rank(s).map((r, k) => ({ i: r.i, c: s.players[r.i].c, t: r.total, r: k + 1 })), fresh: X.guests(s), cash: X.stake(s) }; } };
  const box = vm.createContext({ Q: Qx, assert, console, setTimeout() {}, Math, Number, String, Object, Date: { now: () => 1e6 }, window: { Q: Qx }, room: { host: true, max: 8, phase: 'battle', game: 'rich', keys: { 1: 'k1' }, startMsg: { t: 'start', rich: game, seats: { 0: '房主', 1: '小美' } }, players: [{ slot: 0, c: 0 }, { slot: 1, c: 1, nick: '小美' }] } });
  vm.runInContext(cut("const RULES = '", '\n') + '\n' + cut('const cast = (g)', '\n') + '\n' + cut('const HOLD = 8000', 'let seatT') + cut('const seated = (p)', '\n') + '\n' + cut('function seatNames()', '  // 進多人房先填名字') + read('js/richman/door.js') + cut('function walkIn(hi, back)', '\n') + '\n' + cut('function richSat(m)', '  function richEnd(t)') +
    'function renderLobby(){} function pushLobby(){} function richSeats(){} const freeSlot = () => 1; var on = {' + cut('join(c, re, name, hi) {', '      data(slot, m) {') + '};', box);
  L.net.host({ ready() {}, key: s => box.room.keys[s], back(s) { L.net.sendTo(s, box.room.startMsg); }, join: box.on.join, data() {}, leave() {}, error() {}, link() {} }, { code: '1234', k: 'me', relay: 1 }); L.last().ok();
  const w = L.last(), v = vm.runInContext('RULES', box), got = i => w.sent.filter(m => m.startsWith(i + '|') || m.startsWith('*|')).map(m => JSON.parse(m.slice(m.indexOf('|') + 1)));
  return { ...L, w, X, game, state, told, room: box.room, H: Qx.rich, v, got, menu: i => got(i).filter(m => m.t === 'seats').at(-1), come: (i, n, x = {}) => { w.say('o' + i); w.say('d' + i + '|' + JSON.stringify({ t: 'hi', re: null, n, v, ...x })); }, want: (i, n, want) => w.say('d' + i + '|' + JSON.stringify({ t: 'hi', want, n, v })), beat: i => w.say('d' + i + '|{"t":"p"}') };
}
test('打到一半有人用房號進來：先看到空位，接手電腦或開新角色，真人的位子不能坐', () => {
  const T = table(); T.come(2, '阿明'); const m = T.menu(2);
  assert.deepEqual(m.bots.map(b => b.i).sort(), [2, 3], '只有兩台電腦能接手'); assert.equal(m.fresh.length, 5); assert(!T.got(2).some(x => x.t === 'you'));
  T.want(2, '阿明', 'bot:1'); T.w.say('d2|' + JSON.stringify({ t: 'hi', want: 'back:1', c: 'niu', slot: 1, n: '阿明', v: T.v })); assert(!T.got(2).some(x => x.t === 'you'), '小美的位子不能搶，訊息裡多寫什麼都一樣'); assert.equal(T.got(2).filter(x => x.t === 'seats').length, 3, '沒坐到也要回他');
  T.want(2, '阿明', 'bot:2'); const you = T.got(2).find(x => x.t === 'you'); assert.equal(you.slot, 2); assert(you.key); assert.equal(T.H.seats[2].n, '阿明'); assert.deepEqual(T.told, ['2:bot']); assert.equal(T.game.log.length, 1, '接手不用動清單');
  T.run(200); assert.equal(T.got(2).at(-1).t, 'start'); assert.equal(T.got(2).at(-1).seats[2], '阿明');
  T.come(3, '阿明'); T.want(3, '阿明', 'new:qi'); assert.equal(T.got(3).find(x => x.t === 'you').slot, 4); assert.equal(T.game.log.at(-1), 'join:qi'); assert.equal(T.H.seats[4].n, '阿明5', '撞名加號碼');
  const two = T.got(2), seat = two.findIndex(x => x.t === 'seat'), ra = two.findIndex(x => x.t === 'ra'); assert(seat >= 0 && seat < ra, '名字要比進場先到'); assert.equal(T.state().players.length, 5);
});
test('還在挑位子的人：位子有變就更新，兩個人搶同一個只有一個坐到；猜拳時挑了，猜完自動進去', () => {
  let hold = ''; const T = table({ hold: () => hold }); T.come(2, '甲'); T.come(3, '乙'); T.want(2, '甲', 'bot:3'); T.beat(3); assert.deepEqual(T.menu(3).bots.map(b => b.i), [2]);
  const n = T.got(3).filter(x => x.t === 'seats').length; T.beat(3); assert.equal(T.got(3).filter(x => x.t === 'seats').length, n, '沒變就不重送'); assert(T.got(3).some(x => x.t === 'p'), '要回平安，不然他會以為斷線');
  T.want(3, '乙', 'bot:3'); assert(!T.got(3).some(x => x.t === 'you')); assert.equal(T.got(3).filter(x => x.t === 'seats').length, n + 1);
  hold = 'duel'; T.want(3, '乙', 'bot:2'); assert.equal(T.menu(3).hold, 'duel'); assert(!T.got(3).some(x => x.t === 'you')); hold = ''; T.beat(3); assert.equal(T.got(3).find(x => x.t === 'you').slot, 2);
});
test('網路慢、心跳比第一句先到：先等他，不會說版本不一樣', () => {
  const T = table(); T.w.say('o2'); T.beat(2); T.beat(2); assert(!T.got(2).some(x => x.t !== 'p'), '第一句還沒到，什麼都不說'); T.w.say('d2|' + JSON.stringify({ t: 'hi', n: '甲', v: T.v })); assert.equal(T.menu(2).bots.length, 2);
});
test('進不去的時候講得出原因；斷線、離開的人位子留著，用原本的名字就回得來', () => {
  const full = T => T.got(2).find(x => x.t === 'full')?.why; let T = table(); T.come(2, '甲', { v: 'old' }); assert.match(full(T), /版本不一樣/); T = table(); T.come(2, '甲', { v: undefined }); assert.match(full(T), /版本不一樣/);
  T = table(); T.room.shut = true; T.come(2, '甲'); assert.match(full(T), /關起來/); T = table(); T.room.players.push({ slot: 2, c: 2, nick: '丙', away: 1 }, { slot: 3, c: 3, nick: '丁', away: 5 }); T.H.seats[3].n = '丁'; T.come(2, '甲'); assert.deepEqual(T.menu(2).bots, [], '離開和斷線的人位子都留著'); assert.equal(T.menu(2).fresh.length, 5);
  T.come(3, '丁'); assert.equal(T.got(3).find(x => x.t === 'you').slot, 3, '同名接回原位');
  T = table(); for (const c of ['ami', 'xian', 'wen', 'qi']) T.game.log.push('join:' + c); for (let k = 2; k < 8; k++) T.room.players.push({ slot: k, c: k, nick: 'p' + k }); T.come(2, '甲'); assert.match(full(T), /坐滿 8 個人/);
  T = table(); T.room.shut = true; T.room.players[1].away = 5; T.come(2, '小美'); assert.equal(T.got(2).find(x => x.t === 'you').slot, 1, '關起來了，原本的人還是回得來');
});
test('遊戲中看得到大廳的未讀，邀請分頁大家都能用', () => {
  const talk = read('js/richman/party-talk.js'), chat = read('js/chat.js'), ui = read('js/richman/party-ui.js');
  assert.match(read('js/main.js'), /room\.you < 0 && !\['you', 'full', 'seats', 'bye'\]\.includes\(m\.t\)\) return;/, '廣播也會送到還沒入座的人，不能讓他用沒有位子的身分開局');
  assert.match(chat, /onMsg\(cb\)/); assert.match(talk, /hallNew\+\+/); assert.match(talk, /count\(badge, unread \+ hallNew\)/); assert.match(talk, /offMsg\?\.\(\)/); assert.match(talk, /data\.ask = 'link'|dataset\.ask = 'link'/); assert.match(ui, /朋友想加入/);
});
