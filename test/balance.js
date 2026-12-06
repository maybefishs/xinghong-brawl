// 角色平衡：基準電腦（ai.js LV.ref）互打的循環賽。直接跑：node test/balance.js 30；測試裡用 require('./balance.js').sim(10)
// 量的是「電腦打法」下的強弱，不等於真人手感
global.window = global; global.localStorage = global.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };
if (!global.Q || !Q.step) for (const f of ['data', 'game', 'ai']) require('../js/' + f + '.js');
// 回傳 { rate: 每個角色總勝率（0～1）, W: W[勝者][對手] 勝場數 }；每組 N 場，輪流當 P1／P2
function sim(N) {
  const n = Q.CHARS.length, W = Array.from({ length: n }, () => Array(n).fill(0));
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let i = 0; i < N; i++) {
    const sw = i % 2, st = Q.newGame([{ slot: 0, c: sw ? b : a, cpu: true }, { slot: 1, c: sw ? a : b, cpu: true }]), m = { 0: Q.aiNew('ref'), 1: Q.aiNew('ref') };
    for (let k = 0; k < 60 * 180 && !st.over; k++) {
      for (const f of st.fighters) if (!m[f.slot]) m[f.slot] = Q.aiNew('ref');   // 凱哥戰勝自己的分身中途才出現
      const inp = {}; for (const f of st.fighters) inp[f.slot] = Q.ai(st, f.slot, m[f.slot]); Q.step(st, inp); st.events = [];
    }
    if (!st.over || st.winner < 0) continue;
    const wc = st.fighters.find((f) => f.slot === st.winner).c; W[wc][wc === a ? b : a]++;
  }
  return { rate: W.map((row) => row.reduce((s, w) => s + w, 0) / N / (n - 1)), W };
}
module.exports = { sim };
if (require.main === module) {
  const N = +process.argv[2] || 30, { rate, W } = sim(N), id = (s) => Q.CHARS.findIndex((C) => C.id === s);
  rate.forEach((r, c) => console.log(Q.CHARS[c].def.padEnd(3), String(Math.round(r * 100)).padStart(3) + '%'));
  console.log('琪琪對沛董', Math.round(W[id('qi')][id('geng')] / N * 100) + '%');
}
