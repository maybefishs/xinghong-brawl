// 生存戰難度：困難電腦組隊 1～4 人，各跑 N 場，印過關率。直接跑：node test/waves.js 30
// 目標：1 人 ≥ 70%、4 人 ≥ 90%（中段關卡要比打凱哥容易）
global.window = global; global.localStorage = global.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };
if (!global.Q || !Q.step) for (const f of ['data', 'game', 'ai']) require('../js/' + f + '.js');
function sim(N, n) {
  let win = 0;
  for (let g = 0; g < N; g++) {
    const team = Array.from({ length: n }, (_, i) => ({ slot: i, c: (g + i * 2) % Q.KAI, cpu: true }));
    const st = Q.newWaves(team), m = {};
    for (let k = 0; k < 60 * 240 && !st.over; k++) {
      for (const f of st.fighters) if (!m[f.slot]) m[f.slot] = Q.aiNew(f.mob ? Q.WAVES.lv : 3);
      const inp = {}; for (const f of st.fighters) inp[f.slot] = Q.ai(st, f.slot, m[f.slot]); Q.step(st, inp); st.events = [];
    }
    if (st.winTeam === 0) win++;
  }
  return win / N;
}
module.exports = { sim };
if (require.main === module) { const N = +process.argv[2] || 30; for (let n = 1; n <= 4; n++) console.log(`${n} 人 ${Math.round(sim(N, n) * 100)}%`); }
