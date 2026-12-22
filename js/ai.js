// ai.js — 電腦對手。只讀遊戲 state，輸出跟真人一樣的按鍵 bits，所以規則不用為電腦另寫一套。
// 只在本機或線上房主執行（亂數不影響同步：客戶端只收房主算好的結果）。
window.Q = window.Q || {};
(function (Q) {
  const K = Q.K;
  // think 反應間隔（秒）、hit 進入射程後出手率、skill 用技能率、block 看到攻擊時防禦率
  // idle 每次想事情時發呆的機率（給玩家反擊空檔）、za 對齊判斷最寬可差多少（每次在 24～za 之間隨機；規則命中容許 40，超過就會揮空）
  const LV = {
    // dodge：躲投射物、走出對手預警圈／煙霧／法陣、對手被暈時追打的機率（只有這三級有；基準、魔王不變）
    // grace/skGap/skRate：玩家級難度開局不狂放技能的冷靜保護秒數、施放間隔與每次思考出手率（不動 ref/ally/boss 以守住平衡與魔王戰測試）
    1: { think: 0.3, hit: 0.68, skill: 0.4, block: 0.28, idle: 0.06, za: 38, dodge: 0.3, grace: 4.2, skGap: 4.8, skRate: 0.14 },     // 簡單
    2: { think: 0.16, hit: 0.88, skill: 0.62, block: 0.55, idle: 0.02, za: 30, dodge: 0.55, grace: 3.0, skGap: 3.2, skRate: 0.22 }, // 普通
    3: { think: 0.09, hit: 0.96, skill: 0.8, block: 0.75, idle: 0, za: 26, dodge: 0.85, grace: 1.8, skGap: 2.0, skRate: 0.30 },     // 困難
    ally: { think: 0.28, hit: 0.55, skill: 0.4, block: 0.25, idle: 0.12, za: 40 }, // 章節的電腦隊友（舊的困難）：固定這組，調上面三級不會讓魔王戰變簡單
    ref: { think: 0.4, hit: 0.4, skill: 0.25, block: 0.15, idle: 0.2, za: 48 },     // 基準（12/5 的困難）：魔王、角色平衡都對著這組調，黑化分身也用它；調上面三級不會動到魔王戰與平衡
    boss: { think: 0.22, hit: 0.7, skill: 0.5, block: 0, idle: 0.05, za: 36 },    // 最終魔王：反應快、不防禦（霸體）；12/7 兩度調兇
  };
  Q.AI_LEVELS = { 1: '簡單', 2: '普通', 3: '困難' };
  const spRange = (s) => s.w || (s.ahead || 0) + s.r;   // 必殺有效距離：直接讀角色設定檔
  const reach = (a) => a.p ? a.p.v * a.p.life * 0.8 : a.box ? a.box[0] + a.box[1] / 2 : 0;
  // 技能適合出手的距離；0 = 自身增益技（被逼近時才用）
  const skillRange = (s) => s.gate ? 2000 : s.belle ? s.belle.r : s.p ? reach(s) : s.box ? s.box[1] : s.ring || (s.z ? (s.z.k === 'ai' ? s.r : (s.z.ahead || 0) + s.z.r) : s.r || 0);

  Q.aiNew = (level) => ({ lv: LV[level] || LV[2], next: 0, move: 0 });
  const STALL = 1.5;   // 超過這麼久沒出招：不再發呆、對準就打（避免電腦在對手旁邊站著不動好幾秒）

  // 清版動作遊戲式：先走到跟對手同一條縱深線，再左右接近出手
  // 卡丁車：看中心線前方一段的點轉向；每隔幾秒換一條偏左／偏右的路線（不會排成一直線），急彎先煞車；卡住倒車；直線用加速、道具過一下才用。難度：idle 越高越常晚轉（開大彎）
  function aiKart(st, f, m) {
    const KC=Q.KART, rnd=Math.random;
    if (st.intro > 0) { m.slow = 0; m.lane = 0; return 0; }   // 12/11 修：倒數時停著不算「卡住」（以前一開跑就判卡住→倒車＋方向盤打反，起步又歪又慢）
    if (!m.lane) {   // 起跑：先沿自己的起跑格直線衝 2.5 秒，再換隨機路線
      const c = Q.trackPt(f.prog, 0), r = Q.trackPt(f.prog, 1);
      m.lane = st.t + 2.5; m.off = (f.x - c.x) * (r.x - c.x) + (f.z - c.z) * (r.z - c.z); m.lazy = 0;
    }
    if (st.t >= m.lane) { m.lane = st.t + 2 + rnd() * 3; m.off=(rnd()-0.5)*Q.TRACK.w*.30; m.lazy = rnd() < m.lv.idle ? 0.6 : 0; }
    const preview=f.prog+8+Math.max(0,f.v)*.32, zone=Q.kartZone(preview);
    const off=zone==='street' && !Q.kartUnder.under(preview,20) ? m.off : 0;
    const {x:tx,z:tz,h:targetHeading}=Q.trackPt(preview,off);
    const want = Math.atan2(tx - f.x, tz - f.z), d = Math.atan2(Math.sin(want - f.h), Math.cos(want - f.h)), dead = 0.04 + (m.lazy || 0) * 0.25;
    let bits = d > dead ? K.L : d < -dead ? K.R : 0;
    const bend=Math.abs(Math.atan2(Math.sin(targetHeading-f.h),Math.cos(targetHeading-f.h)));
    const targetSpeed=zone==='office' ? 16 : bend>.58 ? 14 : bend>.32 ? 20 : KC.vmax;
    bits |= f.v>targetSpeed+1 ? K.D : K.U;

    // 卡住（撞成橫的、頂著別台車）：倒車 1 秒、方向盤打反
    if (st.t < (m.rev || 0)) return K.D | (d > 0 ? K.R : K.L);
    m.slow = f.v < 2 && !(f.spin > 0) ? (m.slow || 0) + Q.DT : 0;   // 倒車中不算（不然倒完又判卡住，一路倒退）
    if (m.slow > 1.5) { m.rev = st.t + 1; m.slow = -1; }               // 倒完給 2.5 秒重新起步
    const straight = zone==='street' && bend<.13 && Math.abs(d)<.15;
    if (f.nb > 0 && straight && !(f.boost > 0) && f.v > KC.vmax * 0.6) bits |= K.V;   // 直線用掉加速
    if (f.it) {   // 道具：拿到後過一下才用（不會一拿就丟）
      if (!m.itT) m.itT = st.t + 0.8 + rnd() * 1.5;
      const behind = st.fighters.some((t) => t !== f && t.prog < f.prog && f.prog - t.prog < 25);
      const use = st.t > m.itT && (f.it === 'ticket' ? f.rank > 1 : f.it === 'peel' ? behind || st.t > m.itT + 6 : f.it === 'coffee' ? straight : true);
      if (use) { bits |= K.A; m.itT = 0; }
    }
    return bits;
  }

  Q.ai = (st, slot, m) => {
    const f = st.fighters.find((x) => x.slot === slot);
    if (st.kart) return !f ? 0 : st.cx ? (Q.kpow ? Q.kpow.ai(st, f, m, Q.chaos.ai(st, f, m, aiKart(st, f, m))) : Q.chaos.ai(st, f, m, aiKart(st, f, m))) : aiKart(st, f, m);
    if (!f || f.out) return 0;
    if (st.t < m.next) return m.move;   // 按鈕只在「想」的那一格按下，其餘時間只維持方向
    m.next = st.t + m.lv.think * (0.7 + Math.random() * 0.6);
    let move = 0, act = 0;
    const B = st.coop && st.fighters.find((x) => x.boss), ally = B && f.team !== B.team;
    const kg = !f.boss && (st.zones || []).find((z) => z.k === 'kgate' && z.tm !== f.team);   // 對手的凱哥放了給你選擇：隨便挑一圈走進去
    if (kg) {
      if (m.kg !== kg) { m.kg = kg; m.kx = Math.random() < 0.5 ? kg.ax : kg.bx; }
      m.next = st.t + 0.05;   // 走到圈裡就停，不要衝過頭
      return (m.move = Math.abs(m.kx - f.x) > 48 ? (m.kx > f.x ? K.R : K.L) : 0);
    }
    const mates = st.fighters.filter((t) => t.team === f.team && !t.out && t.of === undefined).length;
    if (ally) {   // 合作關卡的隊友會搶在倒數前補位，或撿金幣解除自我感動
      const go = (x, z) => (Math.abs(x - f.x) > 24 ? (x > f.x ? K.R : K.L) : 0) | (Math.abs(z - f.z) > 24 ? (z > f.z ? K.U : K.D) : 0);
      if (st.gate) {
        const g = st.gate, members = Q.bossGateMembers(st);
        const humanA = members.filter((t) => !t.cpu && (Q.bossGateSide(g, t) || (t.x < (g.ax + g.bx) / 2 ? 'A' : 'B')) === 'A').length;
        const cpuAhead = members.filter((t) => t.cpu && t.slot < f.slot).length;
        const chooseA = members.length % 2 === 0 && humanA + cpuAhead < members.length / 2;
        return (m.move = go(chooseA ? g.ax : g.bx, g.z));
      }
      const coins = f.moved > 0 && st.coins && st.coins.length ? st.coins : null;
      if (coins) { const c = coins.reduce((a, b) => (Math.abs(b.x - f.x) < Math.abs(a.x - f.x) ? b : a)); return (m.move = go(c.x, c.z)); }
      if ((B.sofa > 0 || B.refl > 0 || B.aweT > 0) && Math.abs(f.x - B.x) < Q.BOSS.sofa.r + 48) {   // 凱哥打不得（沙發、反射、自我感動）：先拉開距離（背後是牆就往另一邊）
        const left = f.x < B.x, wall = left ? f.x - Q.FLOOR.x0 < 64 : Q.FLOOR.x1 - f.x < 64;
        return (m.move = left !== wall ? K.L : K.R);
      }
    }
    const foes = st.fighters.filter((t) => t.slot !== slot && !t.out && t.team !== f.team
      && !(ally && (t.refl > 0 || t.sofa > 0 || t.aweT > 0))   // 反射法陣、坐沙發、自我感動施放中不打凱哥
      && !(t.of === slot && mates > 1));                 // 打不到自己的分身就別打
    if (!foes.length) return (m.move = 0);
    const hittable = foes.filter((e) => e.inv <= 0 && !(e.down > 0)), pool = hittable.length ? hittable : foes;   // 開場／起身無敵、倒地中的對手先不浪費招
    const d = (t) => Math.abs(t.x - f.x) + Math.abs(t.z - f.z) * 1.5;
    const t = pool.reduce((a, b) => (d(b) < d(a) ? b : a));
    const dx = t.x - f.x, dz = t.z - f.z, dist = Math.abs(dx), kit = Q.kitOf(f.c, f.boss), rnd = Math.random;
    if (m.acted === undefined) m.acted = st.t;
    const bored = st.t - m.acted > STALL;
    if (!bored && rnd() < (m.lv.idle || 0)) return (m.move = 0);   // 發呆：站著不動一下（亂走會越走越遠，反而拖很久）

    if (m.lv.dodge && f.ground && !(f.sk > 0 || f.sp > 0)) {
      // 躲投射物：同一條縱深線、朝我飛來、0.35 秒內會到 → 換線（偶爾跳）
      const p = (st.projs || []).find((p) => p.tm !== f.team && Math.abs(p.z - f.z) < 40 && Math.sign(f.x - p.x) === Math.sign(p.vx) && Math.abs(f.x - p.x) < Math.abs(p.vx) * 0.35);
      if (p && rnd() < m.lv.dodge) { m.next = st.t + 0.15; return (m.move = f.z > Q.ZC ? K.D : K.U) | (rnd() < 0.3 ? K.J : 0); }
      // 走出對手的預警圈、煙霧、法陣（往圈外、離牆遠的那邊）
      const z = (st.zones || []).find((z) => z.tm !== f.team && z.r && z.k !== 'kgate' && Math.abs(z.x - f.x) < z.r + 24 && Math.abs(z.z - f.z) < Math.max(40, z.r / 2));
      if (z && rnd() < m.lv.dodge) {
        const left = f.x < z.x, wall = left ? f.x - Q.FLOOR.x0 < 80 : Q.FLOOR.x1 - f.x < 80;
        m.next = st.t + 0.1; return (m.move = left !== wall ? K.L : K.R);
      }
    }
    // 防守：同一條線附近有人正在出招朝向我
    const skOk = !m.lv.grace || (st.t >= m.lv.grace && st.t >= (m.skNext || 0));
    const skRate = m.lv.skRate ?? (m.lv.skill * 0.4);
    const threat = foes.some((e) => (e.atk > 0 || e.sp > 0 || e.sk > 0) && Math.abs(e.x - f.x) < 200 && Math.abs(e.z - f.z) < 64 && Math.sign(f.x - e.x) === e.face);
    if (threat) {
      const buff = skOk && [1, 2].find((n) => kit['s' + n].fire === undefined && !kit['s' + n].passive && f['cd' + n] <= 0);   // 被動技不用按
      if (buff && f.ground && rnd() < (m.lv.skRate ?? m.lv.skill)) { m.skNext = m.lv.skGap ? st.t + m.lv.skGap * (0.8 + rnd() * 0.4) : 0; return (m.move = 0) | (buff === 1 ? K.Q : K.E); }
      if (f.ground && f.dg <= 0 && rnd() < m.lv.block * 0.5) return (m.move = 0) | K.V;   // 滑鏟躲開
      if (f.ground && rnd() < m.lv.block) return (m.move = K.B);
    }
    const face = dx > 0 ? K.R : K.L, facing = Math.sign(dx) === f.face || dist < 8;
    const lined = Math.abs(dz) < 24 + rnd() * ((m.lv.za || 24) - 24);   // 每次想都重骰誤差：偶爾沒對準就出手揮空，但不會一直卡在打不到的位置
    if (kit.atk.p && dist < 16 && lined) {   // 遠程角色疊在對手身上（前後 10px 內）：投射物從身前 40px 生出、第一格先飛再判定，會打不到，先拉開（背後是牆就往另一邊穿過去）
      const left = dx > 0, wall = left ? f.x - Q.FLOOR.x0 < 80 : Q.FLOOR.x1 - f.x < 80;
      return (m.move = left !== wall ? K.L : K.R);
    }
    if (skOk && f.cd <= 0 && f.ground && Math.abs(dz) < 48 && dist < spRange(Q.SP[Q.CHARS[f.c].sp]) && rnd() < (m.lv.skRate ?? m.lv.skill * 0.6)) act = K.S;
    else {
      const n = skOk && [1, 2].find((k) => { const s = kit['s' + k]; return s.fire !== undefined && f.ground && f['cd' + k] <= 0 && lined && dist < skillRange(s); });
      if (n && rnd() < skRate) act = n === 1 ? K.Q : K.E;
      else if (lined && dist < reach(kit.atk) && (bored || (m.lv.dodge && t.stun > 0 && rnd() < m.lv.dodge) || rnd() < m.lv.hit)) act = K.A;   // 對手被暈：追打
    }
    if (act & (K.Q | K.E | K.S) && m.lv.skGap) m.skNext = st.t + m.lv.skGap * (0.8 + rnd() * 0.4);
    if (act & (K.A | K.Q | K.E | K.S)) m.acted = st.t;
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
