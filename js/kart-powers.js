// kart-powers.js — 星鴻狂飆（玩命關頭）九人個人技：技能鍵（S）一按就放，冷卻轉完再用。
// 只在獨立賽（st.cx）生效；房主權威，客戶端只照快照裡的狀態與事件畫。
// 速度單位「格」＝該載具極速的 1/8（卡丁車一格 2.5 m/s）。慢坐騎照比例加減，吃到「大凶」也不會走不動。
window.Q = window.Q || {};
(function (Q) {
  const K = Q.K, DT = Q.DT;
  const P = Q.KPOWERS = {
    wen:  { n: '飛天特斯拉', q: '飛起來了耶 天啊！', ic: 'wen', d: '飛離地面 3 秒、速度 +2 格，香蕉皮、三寶、行人都碰不到', t: 3, cd: 16, cells: 2 },
    niu:  { n: '醉速傳說', q: '喝到你心裡發慌', ic: 'niu', d: '3 秒無敵、速度 +1 格，撞到誰就把誰撞飛打轉', t: 3, cd: 18, cells: 1 },
    geng: { n: '小耕老師上線啦', q: '沛你讀懂你的命盤', ic: 'geng', d: '幫 30 公尺內的對手算命 4 秒：大吉 +2、吉 +1、平、凶 −1、大凶 −2 格', t: 0.8, cd: 18, r: 30, dur: 4 },
    xin:  { n: '全車包膜', q: '專業包膜包到整台車發光', ic: 'xin', d: '28 公尺內的對手畫面幾乎全白 1.8 秒（電腦會減速 1 格）', t: 0.8, cd: 18, r: 28, dur: 1.8 },
    xian: { n: '豆花掐倒', q: '哎呀，不小心手滑了', ic: 'xian', d: '2.5 秒沿路灑豆花芋圓珍珠，後面的人踩到就打滑', t: 2.5, cd: 16, life: 8 },
    ami:  { n: 'AI 代跑', q: 'AI 幫我跑，我去沙發睡一會', ic: 'ami', d: '電腦接手自動駕駛 3 秒、速度 +2 格，不用操控', t: 3, cd: 16, cells: 2 },
    jing: { n: '超速審件', q: '認真起來你連車尾燈都看不到', ic: 'jing', d: '4 秒內自動追前面的人一一超車（+2 格），被超過的蓋「補件」章、−1 格 1 秒', t: 4, cd: 18, cells: 2, r: 60, dur: 1 },
    kai:  { n: '瞬間移動', q: '不要告訴他們我會過去', ic: 'kai', d: '瞬間往前移動 35 公尺', t: 0.5, cd: 20, jump: 35 },
    qi:   { n: '辣妹狂飆', q: '怎麼會這樣，他們不動了耶', ic: 'qi', d: '28 公尺內的對手被電到，速度 −1 格 3 秒', t: 0.8, cd: 18, r: 28, dur: 3 },
  };
  const FATE = [[2, '大吉'], [1, '吉'], [0, '平'], [-1, '凶'], [-2, '大凶']];
  Q.KFATE = Object.fromEntries(FATE.map(([v, n]) => [v, n]));
  const idOf = (f) => Q.CHARS[f.c] && Q.CHARS[f.c].id;
  const ev = (st, k, f, n) => st.events.push({ k, x: Math.round(f.x), y: Math.round(f.y || 0), z: Math.round(f.z), n });
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const live = (f) => !f.gone && !f.fin;
  // 朝賽道上 (s, lat) 那一點開：回傳轉向＋油門
  const steer = (f, s, lat) => {
    const p = Q.trackPt(s, lat), d = wrap(Math.atan2(p.x - f.x, p.z - f.z) - f.h);
    return K.U | (d > 0.04 ? K.L : d < -0.04 ? K.R : 0);
  };
  const latOf = (f) => Q.trackNear(f.x, f.z, f.ti).lat;
  // 自己周圍 r 公尺內、還在跑、沒有無敵的其他車
  const around = (st, f, r) => st.fighters.filter((g) => g !== f && live(g) && !(g.kinv > 0) && (g.x - f.x) ** 2 + (g.z - f.z) ** 2 < r * r);

  Q.kpow = {
    P, idOf,
    of: (f) => P[idOf(f)],
    init(st) {
      st.ktofu = [];
      for (const f of st.fighters) Object.assign(f, { ksk: 3, ksa: 0, kinv: 0, khov: 0, km: 0, kmT: 0, kmk: '', fate: 0, blind: 0, slip: 0 });
      return st;
    },
    // 自己技能加的格數＋被別人施加的格數（電腦被強光照到也減一格）
    cells(st, f) {
      const p = P[idOf(f)];
      return (f.ksa > 0 && p && p.cells ? p.cells : 0) + (f.kmT > 0 ? f.km : 0) + (f.cpu && f.blind > 0 ? -1 : 0);
    },
    // 規則前處理按鍵：按下技能鍵就放；AI 代跑、超速審件時方向盤交給技能
    input(st, f, inp) {
      if (f.spin > 0) { f.kprev = K.S; return inp; }   // 打轉中按著的技能鍵不算：轉完要重按一次
      const press = inp & ~(f.kprev | 0); f.kprev = inp;
      if (press & K.S) this.use(st, f);
      inp &= ~K.S;
      if (!(f.ksa > 0) || f.spin > 0) return inp;
      const id = idOf(f);
      if (id === 'ami') return steer(f, f.prog + 8 + Math.max(0, f.v) * 0.3, 0);
      if (id === 'jing') {
        const t = (f.jq || []).map((s) => st.fighters.find((g) => g.slot === s)).find((g) => g && live(g));
        if (!t) return steer(f, f.prog + 10, latOf(f) * 0.5);
        const tl = latOf(t), side = tl > 0 ? -2.4 : 2.4;   // 從路比較寬的那一邊超
        return steer(f, t.prog - f.prog > 20 ? f.prog + 12 : t.prog + 4, tl + side);
      }
      return inp;
    },
    use(st, f) {
      const p = P[idOf(f)];
      if (!p || f.ksk > 0 || !live(f) || st.over) return false;
      f.ksk = p.cd; f.ksa = p.t;
      const id = idOf(f);
      ev(st, 'kp_' + id, f, f.slot);
      if (id === 'wen') f.khov = p.t;
      else if (id === 'niu') { f.kinv = p.t; f.spin = 0; f.hold = 0; }
      else if (id === 'geng') for (const g of around(st, f, p.r)) {
        const [v] = FATE[Math.floor(Q.chaos.rand(st) * FATE.length) % FATE.length];
        Object.assign(g, { km: v, kmT: p.dur, kmk: 'fate', fate: v }); ev(st, 'kfate', g, g.slot);
      }
      else if (id === 'xin') for (const g of around(st, f, p.r)) { g.blind = p.dur; ev(st, 'kflash', g, g.slot); }
      else if (id === 'qi') for (const g of around(st, f, p.r)) { Object.assign(g, { km: -1, kmT: p.dur, kmk: 'qi' }); ev(st, 'kcharm', g, g.slot); }
      else if (id === 'jing') f.jq = st.fighters.filter((g) => g !== f && live(g) && g.prog > f.prog && g.prog - f.prog < p.r).sort((a, b) => a.prog - b.prog).map((g) => g.slot);
      else if (id === 'kai') this.blink(st, f, p.jump);
      return true;
    },
    // 凱哥瞬間移動：沿賽道往前 d 公尺，車道位置照舊（撞牆、地下道分隔島先修正），速度不變
    blink(st, f, d) {
      const TP = Q.trackPath, U = Q.kartUnder, s = Math.max(f.prog, Math.min(f.prog + d, TP.finish - 4)), w = U.wallAt(s) - 0.4;
      let lat = Math.max(-w, Math.min(w, latOf(f)));
      if (U.divider(s) && lat > U.lo && lat < U.hi) lat = lat < (U.lo + U.hi) / 2 ? U.lo : U.hi;
      const q = Q.trackPt(s, lat), y = q.y + Q.rampH(s, lat);
      ev(st, 'kport', f, f.slot);
      Object.assign(f, { x: q.x, z: q.z, y, gy: y, h: q.h, ti: q.i, prog: s, fly: 0, vy: 0, kx: 0, kz: 0, dr: 0, dc: 0 });
      ev(st, 'kport', f, f.slot);
    },
    // 醉速傳說撞到人：對方打轉、被撞飛，自己不掉速。回傳 true = 這次碰撞已處理
    ram(st, a, b, nx, nz) {
      const [w, l, s] = a.kinv > 0 && !(b.kinv > 0) ? [a, b, 1] : b.kinv > 0 && !(a.kinv > 0) ? [b, a, -1] : [];
      if (!w) return false;
      if (!(l.spin > 0) && !(l.khov > 0)) { Q.kHit(st, l); ev(st, 'kram', l, l.slot); }
      l.kx += nx * 9 * s; l.kz += nz * 9 * s;
      return true;
    },
    step(st) {
      const fs = st.fighters, KC = Q.KART;
      for (const f of fs) {
        for (const k of ['ksk', 'ksa', 'kinv', 'khov', 'blind', 'slip']) if (f[k] > 0) f[k] = Math.max(0, f[k] - DT);
        if (f.kmT > 0 && (f.kmT = Math.max(0, f.kmT - DT)) === 0) { f.km = 0; f.kmk = ''; }
        if (f.fin) f.ksa = f.khov = f.kinv = 0;   // 完賽：技能效果收掉
        if (!live(f)) continue;
        const id = idOf(f);
        if (f.kinv > 0) { f.spin = 0; f.hold = 0; f.stopUntil = 0; }
        if (id === 'xian' && f.ksa > 0 && Math.round(f.ksa / DT) % 12 === 0) {   // 每 0.2 秒在車尾留一灘
          const j = Q.chaos.rand(st) - 0.5;
          st.ktofu.push({ x: f.x - Math.sin(f.h) * 2.6 + Math.cos(f.h) * j * 2, y: f.gy, z: f.z - Math.cos(f.h) * 2.6 - Math.sin(f.h) * j * 2, t1: st.t + P.xian.life, o: f.slot });
          if (st.ktofu.length > 40) st.ktofu.shift();
        }
        if (id === 'jing' && f.jq && f.jq.length) {
          f.jq = f.jq.filter((s) => {
            const g = fs.find((x) => x.slot === s);
            if (!g || !live(g)) return false;
            if (f.ksa > 0 && f.prog > g.prog + 1) {
              if (!(g.kinv > 0)) { Object.assign(g, { km: -1, kmT: P.jing.dur, kmk: 'stamp' }); ev(st, 'kstamp', g, g.slot); }
              return false;
            }
            return f.ksa > 0;
          });
          if (!f.jq.length) f.ksa = Math.min(f.ksa, 0.6);   // 前面的人都超完：留一下尾勁就收
        }
      }
      st.ktofu = st.ktofu.filter((p) => st.t < p.t1);
      for (const g of fs) {   // 踩到豆花：打滑（比香蕉皮輕），1.5 秒內不會再滑一次
        if (!live(g) || g.slip > 0 || g.khov > 0 || g.kinv > 0 || g.fly) continue;
        const p = st.ktofu.find((p) => p.o !== g.slot && (p.x - g.x) ** 2 + (p.z - g.z) ** 2 < 2.6 && Math.abs(g.y - p.y) < 1.2);
        if (!p) continue;
        g.slip = 1.5;
        if (g.ksh > 0) { g.ksh = 0; ev(st, 'kblock', g, g.slot); continue; }
        Object.assign(g, { spin: KC.spin * 0.6, v: g.v * 0.55, dr: 0, dc: 0, boost: 0 }); ev(st, 'kslip', g, g.slot);
      }
    },
    // 電腦：開局冷靜保護期＋依位次錯開＋全域電腦間隔＋情境戰術判定（避免開場瞬間全場狂甩技能）
    ai(st, f, m, bits) {
      const p = P[idOf(f)];
      if (!p || f.ksk > 0 || f.ksa > 0 || st.intro > 0) return bits;
      const idle = m?.lv?.idle ?? 0.05;
      const tier = idle >= 0.05 ? 0 : idle <= 0.01 ? 2 : 1; // 0=簡單, 1=普通/ref, 2=困難
      const baseGrace = [10, 7, 5.5][tier], slotStagger = [4.5, 3.5, 2.5][tier], globalGap = [5.0, 3.5, 2.5][tier];
      const gapLo = [5.0, 2.5, 1.0][tier], gapSpan = [5.0, 3.5, 2.5][tier];
      if (!m.skT) {
        m.skT = baseGrace + (f.slot % 6) * slotStagger + Math.random() * 4;
        m.skWait = m.skT + 12;
      }
      if (st.t < m.skT || st.t < (st._aiSkAt ?? st._aiSkAt === 0 ? st._aiSkAt : 0)) return bits;
      if (st._aiSkAt && st.t < st._aiSkAt) return bits;
      const id = idOf(f), others = st.fighters.filter((g) => g !== f && live(g));
      const near = (r) => others.some((g) => (g.x - f.x) ** 2 + (g.z - f.z) ** 2 < r * r);
      const patient = st.t > (m.skWait || 0);
      const go = p.r && id !== 'jing'
        ? near(p.r * 0.72) && (f.rank > 1 || near(p.r * 0.55) || patient)
        : id === 'xian'
        ? others.some((g) => g.prog < f.prog - 4 && f.prog - g.prog < 22)
        : id === 'jing'
        ? others.some((g) => g.prog > f.prog + 4 && g.prog - f.prog < 36)
        : f.v > Q.KART.vmax * 0.45 && (f.rank >= 3 || near(22) || patient);
      if (go) {
        m.skT = st.t + p.cd + gapLo + Math.random() * gapSpan;
        m.skWait = m.skT + 12;
        st._aiSkAt = st.t + globalGap;
        return bits | K.S;
      }
      return bits;
    },
  };
})(window.Q);
