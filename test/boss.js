// 魔王難度：基準電腦組隊（1～4 人）打凱哥的勝率。直接跑：node test/boss.js 20；測試裡用 require('./boss.js').sim(6)
global.window = global; global.localStorage = global.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };
if (!global.Q || !Q.step) for (const f of ['data', 'game', 'ai']) require('../js/' + f + '.js');
// 回傳 rate[n-1] = n 人隊伍的勝率（0～1）
function sim(N) {
  const rate = [];
  for (let n = 1; n <= 4; n++) {
    let win = 0;
    for (let i = 0; i < N; i++) {
      const team = Array.from({ length: n }, (_, k) => ({ slot: k, c: Q.CAST[(i + k * 3) % Q.CAST.length], cpu: true }));
      const st = Q.newCoop(team), m = {};
      for (let k = 0; k < 60 * 300 && !st.over; k++) {
        for (const f of st.fighters) if (f.cpu && !m[f.slot]) m[f.slot] = Q.aiNew(f.boss ? 'boss' : 'ref');   // 中途冒出來的分身也接電腦；玩家代理用基準電腦（魔王就是對著這組調的）
        const inp = {}; for (const s in m) inp[s] = Q.ai(st, +s, m[s]); Q.step(st, inp); st.events = [];
      }
      if (st.over && st.winTeam === 0) win++;
    }
    rate.push(win / N);
  }
  return rate;
}
module.exports = { sim };
if (require.main === module) sim(+process.argv[2] || 20).forEach((r, i) => console.log(i + 1 + ' 人', Math.round(r * 100) + '%'));
