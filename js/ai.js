// ai.js — 電腦對手。只讀遊戲 state，輸出跟真人一樣的按鍵 bits，所以規則不用為電腦另寫一套。
// 只在本機或線上房主執行（亂數不影響同步：客戶端只收房主算好的結果）。
window.Q = window.Q || {};
(function (Q) {
  const K = Q.K, MAIN = Q.STAGE[0];
  const L = MAIN.x + 48, R = MAIN.x + MAIN.w - 48;   // 主平台內側的安全範圍
  const SIDE = [Q.STAGE[1].x + Q.STAGE[1].w / 2, Q.STAGE[2].x + Q.STAGE[2].w / 2];   // 左右浮空平台中心
  // think 反應間隔（秒）、hit 進入射程後出手率、skill 用技能率、block 看到攻擊時防禦率
  const LV = {
    1: { think: 0.4, hit: 0.45, skill: 0.25, block: 0 },     // 簡單
    2: { think: 0.2, hit: 0.7, skill: 0.5, block: 0.3 },     // 普通
    3: { think: 0.08, hit: 0.9, skill: 0.8, block: 0.6 },    // 困難
  };
  Q.AI_LEVELS = { 1: '簡單', 2: '普通', 3: '困難' };
  const SP_RANGE = { wrap: 260, iching: 420, ballet: 220, reject: 560, booze: 220, pei: 900, incense: 280 };
  const reach = (a) => a.p ? a.p.v * a.p.life * 0.8 : a.box ? a.box[0] + a.box[1] / 2 : 0;
  // 技能適合出手的距離；0 = 自身增益技（被逼近時才用）
  const skillRange = (s) => s.p ? reach(s) : s.box ? s.box[1] : s.z ? (s.z.k === 'ai' ? s.r : (s.z.ahead || 0) + s.z.r) : s.r || 0;

  Q.aiNew = (level) => ({ lv: LV[level] || LV[2], next: 0, move: 0 });

  Q.ai = (st, slot, m) => {
    const f = st.fighters.find((x) => x.slot === slot);
    if (!f || f.out || f.dead > 0) return 0;
    const off = f.x < L || f.x > R || f.y > MAIN.y + 8;   // 被打出主平台範圍
    if (st.t < m.next && !(off && !f.ground)) return m.move;   // 按鈕只在「想」的那一格按下，其餘時間只維持方向
    m.next = st.t + m.lv.think * (0.7 + Math.random() * 0.6);
    let move = 0, act = 0;
    const toward = (x) => (x > f.x ? K.R : K.L);

    if (off) {                                            // 回場：往中間飄，下落時補跳
      move = toward(800);
      if (!f.ground && f.vy > -120 && f.jumps > 0 && !(f.prev & K.U)) act = K.U;
      return (m.move = move) | act;
    }
    const foes = st.fighters.filter((t) => t.slot !== slot && !t.out && t.dead <= 0);
    if (!foes.length) return (m.move = 0);
    const hittable = foes.filter((e) => e.inv <= 0), pool = hittable.length ? hittable : foes;   // 剛復活無敵的對手先不浪費招
    const t = pool.reduce((a, b) => (Math.hypot(b.x - f.x, b.y - f.y) < Math.hypot(a.x - f.x, a.y - f.y) ? b : a));
    const dx = t.x - f.x, dy = t.y - f.y, dist = Math.abs(dx), kit = Q.kitOf(f.c), rnd = Math.random;

    // 防守：附近有人正在出招朝向我
    const threat = foes.some((e) => (e.atk > 0 || e.sp > 0 || e.sk > 0) && Math.abs(e.x - f.x) < 200 && Math.abs(e.y - f.y) < 120 && Math.sign(f.x - e.x) === e.face);
    if (threat) {
      const buff = [1, 2].find((n) => !kit['s' + n].fire && f['cd' + n] <= 0);
      if (buff && f.ground && rnd() < m.lv.skill) return (m.move = 0) | (buff === 1 ? K.Q : K.E);
      if (f.ground && rnd() < m.lv.block) return (m.move = K.B);
    }
    const face = toward(t.x), facing = Math.sign(dx) === f.face || dist < 8;
    const level = Math.abs(dy) < 120;
    if (f.cd <= 0 && f.ground && level && dist < SP_RANGE[Q.CHARS[f.c].sp] && rnd() < m.lv.skill * 0.6) act = K.S;
    else {
      const n = [1, 2].find((k) => { const s = kit['s' + k]; return s.fire !== undefined && f.ground && f['cd' + k] <= 0 && level && dist < skillRange(s); });
      if (n && rnd() < m.lv.skill * 0.4) act = n === 1 ? K.Q : K.E;
      else if (dist < reach(kit.atk) && Math.abs(dy) < 90 && rnd() < m.lv.hit) act = K.A;
    }
    if (act) move = facing ? 0 : face;                    // 出招前先轉向（同一格轉身再出手）
    else {
      let goal = Math.max(L, Math.min(R, t.x));           // 不追到場外
      if (dy < -100 && f.pi === 0 && t.y < 450) goal = t.x < 800 ? SIDE[0] : SIDE[1];   // 最上層：先跳上側邊平台
      if (Math.abs(goal - f.x) > (dy < -100 ? 24 : reach(kit.atk) * 0.6)) move = toward(goal);
      if (dy < -100) {                                    // 對手在上面：跳，空中再補一跳
        if (f.ground && Math.abs(goal - f.x) < 200) act = K.U;
        else if (!f.ground && f.vy > -150 && f.jumps > 0 && !(f.prev & K.U)) act = K.U;
      } else if (dy > 100 && f.ground && !Q.STAGE[f.pi].solid) move |= K.D;         // 對手在下面：往下穿
      else if (f.ground && rnd() < 0.04) act = K.U;                                 // 偶爾亂跳，不要太死板
    }
    return (m.move = move) | act;
  };
})(window.Q);
