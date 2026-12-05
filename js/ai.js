// ai.js — 電腦對手。只讀遊戲 state，輸出跟真人一樣的按鍵 bits，所以規則不用為電腦另寫一套。
// 只在本機或線上房主執行（亂數不影響同步：客戶端只收房主算好的結果）。
window.Q = window.Q || {};
(function (Q) {
  const K = Q.K;
  // think 反應間隔（秒）、hit 進入射程後出手率、skill 用技能率、block 看到攻擊時防禦率
  // idle 每次想事情時發呆的機率（給玩家反擊空檔）、za 對齊判斷最寬可差多少（每次在 24～za 之間隨機；規則命中容許 40，超過就會揮空）
  const LV = {
    1: { think: 0.6, hit: 0.3, skill: 0.15, block: 0, idle: 0.35, za: 56 },        // 簡單
    2: { think: 0.45, hit: 0.4, skill: 0.2, block: 0.1, idle: 0.2, za: 48 },       // 普通
    3: { think: 0.15, hit: 0.75, skill: 0.6, block: 0.4, idle: 0.05, za: 24 },     // 困難
  };
  Q.AI_LEVELS = { 1: '簡單', 2: '普通', 3: '困難' };
  const spRange = (s) => s.w || (s.ahead || 0) + s.r;   // 必殺有效距離：直接讀角色設定檔
  const reach = (a) => a.p ? a.p.v * a.p.life * 0.8 : a.box ? a.box[0] + a.box[1] / 2 : 0;
  // 技能適合出手的距離；0 = 自身增益技（被逼近時才用）
  const skillRange = (s) => s.p ? reach(s) : s.box ? s.box[1] : s.ring || (s.z ? (s.z.k === 'ai' ? s.r : (s.z.ahead || 0) + s.z.r) : s.r || 0);

  Q.aiNew = (level) => ({ lv: LV[level] || LV[2], next: 0, move: 0 });

  // 清版動作遊戲式：先走到跟對手同一條縱深線，再左右接近出手
  Q.ai = (st, slot, m) => {
    const f = st.fighters.find((x) => x.slot === slot);
    if (!f || f.out) return 0;
    if (st.t < m.next) return m.move;   // 按鈕只在「想」的那一格按下，其餘時間只維持方向
    m.next = st.t + m.lv.think * (0.7 + Math.random() * 0.6);
    let move = 0, act = 0;
    const foes = st.fighters.filter((t) => t.slot !== slot && !t.out);
    if (!foes.length) return (m.move = 0);
    const hittable = foes.filter((e) => e.inv <= 0 && !(e.down > 0)), pool = hittable.length ? hittable : foes;   // 開場／起身無敵、倒地中的對手先不浪費招
    const d = (t) => Math.abs(t.x - f.x) + Math.abs(t.z - f.z) * 1.5;
    const t = pool.reduce((a, b) => (d(b) < d(a) ? b : a));
    const dx = t.x - f.x, dz = t.z - f.z, dist = Math.abs(dx), kit = Q.kitOf(f.c), rnd = Math.random;
    if (rnd() < (m.lv.idle || 0)) return (m.move = 0);   // 發呆：站著不動一下（亂走會越走越遠，反而拖很久）

    // 防守：同一條線附近有人正在出招朝向我
    const threat = foes.some((e) => (e.atk > 0 || e.sp > 0 || e.sk > 0) && Math.abs(e.x - f.x) < 200 && Math.abs(e.z - f.z) < 64 && Math.sign(f.x - e.x) === e.face);
    if (threat) {
      const buff = [1, 2].find((n) => kit['s' + n].fire === undefined && !kit['s' + n].near && f['cd' + n] <= 0);   // near：只對特定角色有用的技能，不拿來擋
      if (buff && f.ground && rnd() < m.lv.skill) return (m.move = 0) | (buff === 1 ? K.Q : K.E);
      if (f.ground && f.dg <= 0 && rnd() < m.lv.block * 0.5) return (m.move = 0) | K.V;   // 滑鏟躲開
      if (f.ground && rnd() < m.lv.block) return (m.move = K.B);
    }
    const s2 = kit.s2;   // 琪琪：小耕在旁邊才開「沛董你不懂」
    if (s2.near && f.cd2 <= 0 && f.ground && foes.some((e) => Q.CHARS[e.c].id === s2.near && Math.abs(e.x - f.x) < s2.r * 0.8 && Math.abs(e.z - f.z) < s2.r / 2) && rnd() < m.lv.skill) return (m.move = 0) | K.E;
    const face = dx > 0 ? K.R : K.L, facing = Math.sign(dx) === f.face || dist < 8;
    const lined = Math.abs(dz) < 24 + rnd() * ((m.lv.za || 24) - 24);   // 每次想都重骰誤差：偶爾沒對準就出手揮空，但不會一直卡在打不到的位置
    if (f.cd <= 0 && f.ground && Math.abs(dz) < 48 && dist < spRange(Q.SP[Q.CHARS[f.c].sp]) && rnd() < m.lv.skill * 0.6) act = K.S;
    else {
      const n = [1, 2].find((k) => { const s = kit['s' + k]; return s.fire !== undefined && f.ground && f['cd' + k] <= 0 && lined && dist < skillRange(s); });
      if (n && rnd() < m.lv.skill * 0.4) act = n === 1 ? K.Q : K.E;
      else if (lined && dist < reach(kit.atk) && rnd() < m.lv.hit) act = K.A;
    }
    if (act) move = facing ? 0 : face;                    // 出招前先轉向（同一格轉身再出手）
    else {
      if (!lined) move |= dz > 0 ? K.U : K.D;              // 先對齊縱深
      if (dist > reach(kit.atk) * 0.6) move |= face;       // 再左右靠近
      else if (!facing) move |= face;
      if (f.ground && rnd() < 0.03) act = K.J;             // 偶爾跳一下，不要太死板
    }
    return (m.move = move) | act;
  };
})(window.Q);
