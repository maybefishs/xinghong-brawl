// game.js — 遊戲規則的唯一來源：本機模式與線上房主都只跑這一份 step()
window.Q = window.Q || {};
(function (Q) {
  const DT = 1 / 60, GRAV = 2600, MAXFALL = 1200;
  const FW = 56, FH = 150;           // 角色受擊框（x=中心、y=腳底）
  // 全平面場地：沒有平台、不會掉出場。x = 左右、y = 高度（跳）、z = 縱深（0 = 最靠鏡頭，越大越往裡）
  const GY = 704;                                          // 地面高度
  const FLOOR = { x0: 288, x1: 1312, z0: 0, z1: 384 };    // 可走範圍（碰到邊就停住）
  const ZC = (FLOOR.z0 + FLOOR.z1) / 2;
  const ZR = 40, ZW = 64;          // 縱深要對齊多少才打得到：普攻／飛行物 ZR，技能範圍與前方必殺 ZW
  const HP_MAX = 250;              // 血量：被扣到 0 = KO 出局（電腦對電腦模擬一局約 30 秒，原本 450 血約 80 秒）
  const DOWN = 0.9;                // 被必殺打飛落地後躺幾秒（躺著打不到），起身有 0.5 秒無敵
  const CB_T = 0.3;   // 連擊寬限：對手恢復後這段時間內再打中仍算同一串
  const SPAWNS = [[480, ZC], [1120, ZC], [800, 64], [800, 320]];   // [x, z]
  const K = { L: 1, R: 2, U: 4, D: 8, A: 16, S: 32, B: 64, Q: 128, E: 256, J: 512 };   // U／D = 往裡／往外走、J = 跳、Q = 技能一、E = 技能二

  // ===== 角色招式數值（名稱與說明在 data.js）=====
  // d = [傷害（扣血）, 基礎擊退, 擊退成長, 角度]。血量 HP_MAX 見下方；普攻約 3%、技能約 6～8%、必殺約 10%；t = 動作全長（技能施放中原地不動）；fire = 生效時間點
  // 普攻：box = 近戰判定 [前方距離, 寬, 高]、from~to 判定時間；p = 投射物
  // 技能：buff = 立刻給自己的狀態（秒）；p = 投射物；box = 前方範圍；z = 場上區域
  // eff = 命中附加：stick 貼紙暈 / charm 愛心暈（秒）、mute 禁技、stamp 蓋章、mark 延遲爆
  const KIT = {
    xin: {   // 小昕
      atk: { t: 0.3, fire: 0.1, p: { k: 'spray', v: 900, life: 0.25, r: 24, d: [7, 150, 6, 30] } },
      s1: { cd: 6, t: 0.35, fire: 0.12, r: 600, d: [14, 260, 9, 35] },          // 偷補一槍：閃到最近對手背後補一槍
      s2: { cd: 7, t: 0.35, fire: 0.15, p: { k: 'sticker', v: 800, life: 0.6, r: 20, d: [5, 60, 1, 10], eff: { stick: 1 } } },
    },
    niu: {   // 牛牛
      atk: { t: 0.4, from: 0.12, to: 0.26, box: [64, 128, 80], d: [12, 230, 9, 40] },   // 保麗龍棒：慢但長
      s1: { cd: 8, t: 0.2, buff: { tough: 1.5 } },                               // 聽不到：1.5 秒免疫負面狀態
      s2: { cd: 7, t: 0.4, fire: 0.2, z: { k: 'cry', r: 220, life: 1, d: [18, 280, 9, 60] } },   // 爆哭：1 秒後淚水爆開
    },
    geng: {  // 小耕
      atk: { t: 0.3, fire: 0.1, p: { k: 'card', v: 950, life: 0.5, r: 18, d: [8, 170, 7, 30] } },
      s1: { cd: 8, t: 0.25, buff: { guard: 3 } },                                // 羅盤護盾：3 秒內擋下一次攻擊
      s2: { cd: 9, t: 0.45, fire: 0.3, z: { k: 'ziwei', r: 260, life: 2.5 } },   // 命盤法陣：範圍內變慢、不能跳
    },
    jing: {  // 靖雯
      atk: { t: 0.3, fire: 0.1, p: { k: 'glare', v: 1300, life: 0.32, r: 16, d: [8, 170, 7, 25] } },
      s1: { cd: 9, t: 1.5, buff: { nap: 1.5 } },                                 // 午休：睡 1.5 秒，打不到
      s2: { cd: 6, t: 0.4, fire: 0.2, box: [0, 110, 120], d: [15, 250, 9, 70], eff: { stamp: 2 } },   // 公司章
    },
    ami: {   // 阿米
      atk: { t: 0.3, from: 0.08, to: 0.2, box: [48, 80, 64], d: [8, 190, 8, 40], buff: { dodge: 2 } },  // 裝傻：出手後 2 秒閃避 +25%
      s1: { cd: 7, t: 0.3, fire: 0.15, r: 700, z: { k: 'ai', r: 0, life: 0.5, d: [15, 240, 9, 70] } }, // AI 拖鞋：0.5 秒後拖鞋打頭
      s2: { cd: 9, t: 0.4, fire: 0.25, z: { k: 'smoke', r: 200, life: 3, ahead: 200 } },              // 吐菸：煙裡的人命中率 -25%
    },
    xian: {  // 小閑
      atk: { t: 0.3, fire: 0.1, n: 3, p: { k: 'bean', v: 600, vy: -380, g: 1800, life: 0.8, r: 14, d: [4, 120, 4, 35] } },
      s1: { cd: 7, t: 0.35, fire: 0.15, p: { k: 'heart', v: 700, life: 0.8, r: 22, d: [4, 40, 1, 10], eff: { charm: 1 } } },
      s2: { cd: 7, t: 0.35, fire: 0.15, box: [0, 260, 150], eff: { mark: 1 }, d: [20, 290, 9, 55] },  // 慢半拍：1 秒後才爆
    },
    wen: {   // 雯雯
      atk: { t: 0.3, fire: 0.1, p: { k: 'taunt', v: 650, life: 0.55, r: 26, d: [8, 180, 8, 35] } },
      s1: { cd: 8, t: 0.35, fire: 0.15, box: [0, 240, 160], d: [6, 120, 4, 30], eff: { mute: 1 } },   // 教學：1 秒禁技
      s2: { cd: 10, t: 0.4, fire: 0.2, z: { k: 'event', r: 360, life: 3 } },                         // 發起活動：3 秒把人拉過來
    },
  };
  // 必殺技數值：cd 冷卻、t 全長（施放中原地不能動）、fire 生效時間點（秒）
  const SP = {
    // 冷卻約 8～10 秒：每次必殺都有全場靜止的過場，太頻繁會一直被打斷
    // d = 傷害（扣血）；必殺命中一定把人打飛倒地（包膜除外：被包住原地動不了）
    wrap:    { cd: 8, t: 0.9, fire: 0.3, w: 260, d: 16 },             // 小昕：前方 260px 包膜
    iching:  { cd: 9, t: 1.1, fire: 0.6, r: 420, d: 6, dn: 3 },       // 小閑：420px 內每人隨機 1～9，傷害 d + 數字 × dn（9～33）
    ballet:  { cd: 8, t: 1.3, cast: 0.5, r: 220, d: 24 },             // 小耕：前 0.5 秒開羅盤抽牌，之後芭蕾分身繞圈
    reject:  { cd: 8, t: 0.9, fire: 0.35, r: 560, d: 26 },            // 靖雯：最近一人
    booze:   { cd: 8, t: 0.8, fire: 0.4, w: 220, self: 6, d: 12, dh: 16 },   // 牛牛：先自傷；對方越健康多加越多（最多 + dh）
    pei:     { cd: 10, t: 1.2, pop: 0.3, fire: 0.65, r: 210, d: 24 }, // 雯雯：小耕在對手旁冒出來
    incense: { cd: 9, t: 1.3, fire: 0.65, w: 280, d: 26 },            // 阿米：前方倒香灰
  };
  // 必殺 4 格動作（準備 → 蓄力 → 出手 → 收招）：各格多停 0.5 秒，第 4 格收招多停 1 秒。
  // 上表是原本的節奏；這裡把各格長度 ph 算好，生效時間點跟著往後移，全長 t 一起加長
  const POSE_ADD = [0.5, 0.5, 0.5, 1];
  for (const [k, s] of Object.entries(SP)) {
    const hit = s.fire ?? s.cast;
    const base = k === 'ballet' ? [0.12, 0.16, 0.22, s.t - 0.5] : [hit * 0.35, hit * 0.65, (s.t - hit) / 2, (s.t - hit) / 2];   // 芭蕾：前 3 格都在施法前
    const shift = k === 'ballet' ? 1.5 : 1;   // 生效點前面加長了幾格
    for (const f of ['fire', 'cast', 'pop']) if (s[f] !== undefined) s[f] += shift;
    s.ph = base.map((d, i) => d + POSE_ADD[i]);
    s.t = s.ph.reduce((a, b) => a + b);
  }
  Q.spPhase = (s, el) => { let i = 0, end = s.ph[0]; while (i < 3 && el >= end) end += s.ph[++i]; return i; };   // 目前第幾格（0～3）
  const kitOf = (c) => KIT[Q.CHARS[c].id];
  // 會隨時間遞減的狀態（秒）
  const TIMERS = ['inv', 'cd', 'cd1', 'cd2', 'wrap', 'mute', 'tough', 'nap', 'guard', 'dodge', 'slow', 'charm', 'stick', 'stamp'];
  Object.assign(Q, { DT, GY, FLOOR, ZC, HP_MAX, DOWN, FW, FH, K, SP, KIT, kitOf, W: 1600, H: 900, SUPER: 1.4, CINE_T: 2.4 });   // SUPER：必殺發動過場、CINE_T：必殺命中動畫的全場靜止秒數（角色有素材時可用 Q.CINE[id].t 改）

  Q.newGame = (picks) => ({
    t: 0, over: false, winner: -1, events: [], projs: [], zones: [],
    fighters: picks.map((p, i) => {
      const [x, z] = SPAWNS[i % 4];
      const f = { slot: p.slot, c: p.c, cpu: !!p.cpu, x, y: GY, z, vx: 0, vy: 0, vz: 0, face: x < 800 ? 1 : -1, dmg: 0,
        ground: true, down: 0, kd: 0, atk: 0, sp: 0, sk: 0, skT: 0, stun: 0, block: false, bt: 0,
        out: false, outT: 0, gone: false, prev: 0, hit: [], walk: 0, stage: 0, px: 0, py: 0, pz: 0, markT: 0, markBy: -1, smoked: false, cb: 0, cbBy: -1, cbD: 0, cbT: 0 };
      for (const k of TIMERS) f[k] = 0;
      f.inv = 1;
      return f;
    }),
  });

  const ev = (st, k, x, y, z = ZC, n) => st.events.push({ k, x: Math.round(x), y: Math.round(y), z: Math.round(z), n });
  const clampX = (x) => Math.max(FLOOR.x0 + FW / 2, Math.min(FLOOR.x1 - FW / 2, x));
  const clampZ = (z) => Math.max(FLOOR.z0, Math.min(FLOOR.z1, z));
  const zIn = (z, t, r) => Math.abs(t.z - z) < r;   // 縱深有沒有對齊
  const box = (f) => ({ x: f.x - FW / 2, y: f.y - FH, w: FW, h: FH });
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const circleHits = (cx, cy, cz, r, f) => {   // 圓形範圍：縱深方向用半徑的一半（地面上的橢圓）
    if (!zIn(cz, f, Math.max(ZR, r / 2))) return false;
    const b = box(f), nx = Math.max(b.x, Math.min(cx, b.x + b.w)), ny = Math.max(b.y, Math.min(cy, b.y + b.h));
    return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
  };
  const alive = (f) => !f.out;
  const bySlot = (st, s) => st.fighters.find((f) => f.slot === s);

  // 命中處理：o = 攻擊者 slot。回傳 false = 沒碰到、1 = 碰到但沒受傷（防禦／護盾／閃避／午休）、2 = 真的打中
  // pierce：必殺技破防；kd：打飛後落地倒地
  function hit(st, t, o, dmg, base, growth, ang, dirX, stunPlus = 0, pierce = false, kd = false) {
    if (!alive(t) || t.inv > 0 || t.down > 0) return false;   // 倒地中打不到（不能一直追打躺著的人）
    const a = bySlot(st, o);
    if (t.nap > 0) { ev(st, 'zzz', t.x, t.y - 120, t.z); return 1; }
    if (t.guard > 0) { t.guard = 0; ev(st, 'guard', t.x, t.y - 80, t.z); return 1; }
    if ((t.dodge > 0 || (a && a.smoked)) && Math.random() < 0.25) { ev(st, 'miss', t.x, t.y - 150, t.z); return 1; }
    if (t.block && !pierce) {
      t.vx = dirX * 160; hurt(st, t, Math.round(dmg * 0.2));
      ev(st, 'block', t.x, t.y - 80, t.z); return 1;
    }
    if (t.tough > 0) stunPlus = 0;           // 聽不到：不吃暈眩類效果
    // 連擊：同一人在對手還沒恢復（硬直、被打飛、剛落地 CB_T 秒內）時再打中就接上，換人打或對手恢復就重算
    const chain = t.cbBy === o && t.cbT > 0;
    if (!chain) endCombo(st, t);
    t.cb = chain ? t.cb + 1 : 1; t.cbBy = o; t.cbD = (chain ? t.cbD : 0) + dmg; t.cbT = CB_T;
    hurt(st, t, dmg);
    if (t.out) endCombo(st, t);
    if (pierce) ev(st, 'sphit', t.x, t.y - 80, t.z, a ? a.c : -1);   // 被必殺打中：攻擊者顏色的大爆光
    if (t.out) { t.vx = dirX * 420; t.vy = -520; t.ground = false; return 2; }   // 這一下打到沒血：往後倒飛
    if (t.sp > 0) { ev(st, 'armor', t.x, t.y - 80, t.z); return 2; }   // 必殺施放中霸體：照樣扣 %，但不會被打飛、打斷（動作變長，避免一直被中斷）
    // 擊退：血越少飛越遠，整體縮成 0.6 倍；場地有邊界，飛到邊就停
    const kb = (base + Math.min(1, t.dmg / HP_MAX) * 100 * growth) / Q.CHARS[t.c].wt, v = kb * 0.6, rad = ang * Math.PI / 180;
    t.vx = Math.cos(rad) * v * dirX; t.vy = -Math.sin(rad) * v; t.vz = 0;
    t.ground = false; t.atk = 0; t.sp = 0; t.sk = 0; t.skT = 0; t.face = -dirX || t.face;
    t.stun = Math.max(t.stun, 0.22 + kb * 0.0003 + stunPlus);   // 受擊硬直；小招不會把包膜／貼紙的長暈眩蓋短
    if (kd) { t.kd = 1; t.vy = Math.min(t.vy, -420); t.stun = Math.max(t.stun, 0.5); }   // 必殺：一定被打飛、落地倒下
    ev(st, 'hit', t.x, t.y - 80, t.z, Math.round(kb)); return 2;
  }
  // 連擊結束：2 下以上才報（總段數、總傷害），給畫面顯示評語
  function endCombo(st, t) {
    if (t.cb >= 2) ev(st, 'cbend', t.x, t.y - 200, t.z, { n: t.cb, d: t.cbD, o: t.cbBy });
    t.cb = 0; t.cbD = 0; t.cbT = 0;
  }
  // 扣血；血量歸零 = KO 出局（全平面場地，這是唯一的出局方式）
  function hurt(st, t, n) {
    t.dmg = Math.min(HP_MAX, t.dmg + n);
    if (t.dmg < HP_MAX || t.out) return;
    Object.assign(t, { out: true, outT: st.t, atk: 0, sp: 0, sk: 0, skT: 0, stun: 0, block: false, markT: 0, vz: 0 });
    ev(st, 'ko', t.x, t.y - 80, t.z, t.slot);
  }
  // 命中後的附加效果（聽不到期間不吃負面狀態）
  function applyEff(st, t, f, eff) {
    if (!eff || t.tough > 0) return;
    if (eff.stick) t.stick = eff.stick;
    if (eff.charm) t.charm = eff.charm;
    if (eff.mute) t.mute = eff.mute;
    if (eff.stamp) t.stamp = eff.stamp;
  }
  const hitD = (st, t, f, d, dir, eff) => {
    const r = hit(st, t, f.slot, d[0], d[1], d[2], d[3], dir, eff && (eff.stick || eff.charm) ? 1 : 0);
    if (r === 2) applyEff(st, t, f, eff);
    return r;
  };

  const front = (f, w, h = 150, back = 0) => ({ x: f.face > 0 ? f.x - back : f.x - w, y: f.y - h, w: w + back, h });
  const near = (hb, f, t, zr) => overlap(hb, box(t)) && zIn(f.z, t, zr);   // 前方判定框＋縱深對齊
  const nearest = (f, others, r) => others.filter((t) => Math.abs(t.x - f.x) < r && zIn(f.z, t, Math.max(ZW, r / 2)))
    .sort((a, b) => Math.abs(a.x - f.x) + Math.abs(a.z - f.z) - Math.abs(b.x - f.x) - Math.abs(b.z - f.z))[0];
  const shoot = (st, f, p, dv = 0) => st.projs.push({ o: f.slot, k: p.k, x: f.x + f.face * 40, y: f.y - 90, z: f.z,
    vx: f.face * (p.v + dv), vy: p.vy || 0, g: p.g || 0, life: p.life, r: p.r, d: p.d, eff: p.eff });

  // ===== 開始動作 =====
  function startSkill(st, f, n) {
    const s = kitOf(f.c)['s' + n];
    f.sk = n; f.skT = s.t; f.stage = 0; f.hit = []; f['cd' + n] = s.cd; f.inv = 0;   // 出手就結束復活無敵
    ev(st, 'sk', f.x, f.y - 80, f.z, Q.CHARS[f.c].id + n);
    if (s.buff) for (const [k, v] of Object.entries(s.buff)) f[k] = v;
  }
  function startSpecial(st, f) {
    const kind = Q.CHARS[f.c].sp, s = SP[kind];
    f.sp = s.t; f.cd = s.cd; f.hit = []; f.stage = 0; f.inv = 0; f.cine = 0;
    ev(st, 'sp', f.x, f.y - 80, f.z, kind);
    if (Q.SUPER > 0 && !(st.frz > 0)) { st.frz = Q.SUPER; st.frzBy = f.slot; st.frzK = 'sp'; }   // 全場靜止播過場（同一格兩人放只播第一個）
    if (kind === 'booze') f.dmg = Math.min(HP_MAX - 1, f.dmg + s.self);   // 自己先灌一口（不會把自己喝到 KO）
  }

  // ===== 普攻、技能每格的判定 =====
  function attackHits(st, f, others) {
    const a = kitOf(f.c).atk, el = a.t - f.atk;
    if (a.box && el > a.from && el < a.to) {
      const [dx, w, h] = a.box, hb = { x: f.x + f.face * dx - w / 2, y: f.y - 80 - h / 2, w, h };
      for (const t of others) if (!f.hit.includes(t.slot) && near(hb, f, t, ZR) && hitD(st, t, f, a.d, f.face)) f.hit.push(t.slot);
    }
    if (a.p && el >= a.fire && f.stage === 0) {
      f.stage = 1;
      for (let i = 0; i < (a.n || 1); i++) shoot(st, f, a.p, i * 120);
    }
  }
  function skillHits(st, f, others) {
    const id = Q.CHARS[f.c].id, s = kitOf(f.c)['s' + f.sk], el = s.t - f.skT;
    if (s.fire === undefined || f.stage || el < s.fire) return;
    f.stage = 1;
    if (id === 'xin' && f.sk === 1) {         // 偷補一槍
      const t = nearest(f, others, s.r);
      if (!t) return ev(st, 'whiff', f.x, f.y - 120, f.z);
      ev(st, 'blink', f.x, f.y - 80, f.z);
      f.x = clampX(t.x - t.face * 80); f.y = GY; f.z = t.z; f.vx = f.vy = f.vz = 0;   // 閃到對手背後、同一條縱深
      f.face = Math.sign(t.x - f.x) || 1;
      ev(st, 'blink', f.x, f.y - 80, f.z);
      hitD(st, t, f, s.d, f.face);
      return;
    }
    if (s.p) shoot(st, f, s.p);
    if (s.box) {
      const hb = front(f, s.box[1], s.box[2], -s.box[0]);
      for (const t of others) {
        if (!near(hb, f, t, ZW)) continue;
        if (s.eff && s.eff.mark) {            // 慢半拍：先做記號，1 秒後才爆
          if (t.inv <= 0 && t.nap <= 0) { t.markT = s.eff.mark; t.markBy = f.slot; ev(st, 'mark', t.x, t.y - 150, t.z); }
        } else hitD(st, t, f, s.d, f.face, s.eff);
      }
      if (id === 'jing') ev(st, 'stampSwing', f.x + f.face * 60, f.y - 80, f.z);
    }
    if (s.z) {
      const z = { o: f.slot, k: s.z.k, x: f.x + f.face * (s.z.ahead || 0), y: GY, z: f.z, r: s.z.r, life: s.z.life, t0: s.z.life, d: s.z.d, tg: -1 };
      if (z.k === 'ai') {
        const t = nearest(f, others, s.r);
        if (!t) return ev(st, 'whiff', f.x, f.y - 120, f.z);
        z.tg = t.slot; z.x = t.x; z.y = t.y; z.z = t.z;
      }
      st.zones.push(z);
    }
  }

  // 場上區域：每格作用
  function stepZones(st) {
    st.zones = st.zones.filter((z) => {
      z.life -= DT;
      const foes = st.fighters.filter((t) => t.slot !== z.o && alive(t)), o = bySlot(st, z.o) || { slot: z.o };
      const inside = (t) => Math.abs(t.x - z.x) < z.r && zIn(z.z, t, Math.max(ZW, z.r / 2)) && Math.abs(t.y - z.y) < 200;
      if (z.k === 'ai') {                     // 跟著目標，時間到拖鞋打頭
        const t = bySlot(st, z.tg);
        if (t && alive(t)) { z.x = t.x; z.y = t.y; z.z = t.z; }
        if (z.life <= 0 && t && alive(t)) { ev(st, 'slipper', t.x, t.y - 150, t.z); hitD(st, t, o, z.d, Math.sign(t.x - (o.x || t.x)) || 1); }
      }
      if (z.k === 'cry' && z.life <= 0) {
        ev(st, 'tears', z.x, z.y - 60, z.z);
        for (const t of foes) if (circleHits(z.x, z.y - 75, z.z, z.r, t)) hitD(st, t, o, z.d, Math.sign(t.x - z.x) || 1);
      }
      for (const t of foes) {
        if (!inside(t)) continue;
        if (z.k === 'ziwei' && t.tough <= 0) t.slow = Math.max(t.slow, 0.1);
        if (z.k === 'event' && t.tough <= 0) {   // 把人往活動中心拉（左右、縱深都拉）
          if (Math.abs(t.x - z.x) > 40) t.x = clampX(t.x + Math.sign(z.x - t.x) * 220 * DT);
          if (Math.abs(t.z - z.z) > 16) t.z = clampZ(t.z + Math.sign(z.z - t.z) * 160 * DT);
        }
        if (z.k === 'smoke') t.smoked = true;
      }
      return z.life > 0;
    });
  }

  function stepFighter(st, f, inp) {
    const C = Q.CHARS[f.c], pressed = inp & ~f.prev;
    f.prev = inp;
    for (const k of TIMERS) if (f[k] > 0) f[k] = Math.max(0, f[k] - DT);
    if (f.markT > 0 && (f.markT -= DT) <= 0) {      // 慢半拍的記號時間到：爆
      f.markT = 0;
      const m = bySlot(st, f.markBy);
      if (m) { ev(st, 'boom', f.x, f.y - 80, f.z); hitD(st, f, m, kitOf(m.c).s2.d, Math.sign(f.x - m.x) || 1); }
    }
    if (f.cb && f.stun <= 0 && !f.kd && (f.cbT -= DT) <= 0) endCombo(st, f);   // 恢復行動（或倒地）超過 CB_T 秒：連擊斷了
    const busy = f.sp > 0 || f.sk > 0;          // 必殺技、技能施放中原地不動（被打會中斷）

    if (f.down > 0) {                            // 倒地：不能動，時間到起身（短暫無敵）
      f.block = false; f.vx *= 1 - 8 * DT; f.vz = 0;
      if ((f.down -= DT) <= 0) { f.down = 0; f.inv = 0.5; ev(st, 'getup', f.x, f.y, f.z); }
    } else if (f.stun > 0) {
      f.stun -= DT; f.block = false;
      f.vx *= f.ground ? 1 - 8 * DT : 1 - 0.6 * DT; f.vz *= 1 - 8 * DT;
    } else {
      f.block = !!(inp & K.B) && f.ground && f.atk <= 0 && !busy;
      f.bt = f.block ? f.bt + DT : Math.max(0, f.bt - DT);   // 連續防禦超過 2 秒會被破防，避免一直龜著
      if (f.bt > 2) { f.block = false; f.bt = 0; f.stun = 1; ev(st, 'gbreak', f.x, f.y - 120, f.z); }
      let dir = (inp & K.R ? 1 : 0) - (inp & K.L ? 1 : 0), dz = (inp & K.U ? 1 : 0) - (inp & K.D ? 1 : 0);
      if (f.block || busy || (f.atk > 0 && f.ground)) dir = dz = 0;
      if (dir) f.face = dir;
      const spd = C.spd * (f.slow > 0 ? 0.4 : 1), acc = Math.min(1, (f.ground ? 16 : 5) * DT);
      f.vx += (dir * spd - f.vx) * acc;
      f.vz += (dz * spd * 0.6 - f.vz) * acc;   // 上下走（縱深）比左右慢一點
      if (pressed & K.J && f.ground && !f.block && !busy && f.slow <= 0) {
        f.vy = -C.jmp; f.ground = false; ev(st, 'jump', f.x, f.y, f.z);
      }
      const free = f.atk <= 0 && !busy && !f.block, canSkill = free && f.mute <= 0;
      if (pressed & K.A && free) {
        const a = kitOf(f.c).atk; f.atk = a.t; f.hit = []; f.stage = 0; f.inv = 0; ev(st, 'swing', f.x, f.y - 80, f.z);
        if (a.buff) for (const [k, v] of Object.entries(a.buff)) f[k] = v;
      } else if (pressed & K.Q && canSkill && f.cd1 <= 0) startSkill(st, f, 1);
      else if (pressed & K.E && canSkill && f.cd2 <= 0) startSkill(st, f, 2);
      else if (pressed & K.S && canSkill && f.cd <= 0) startSpecial(st, f);
    }
    f.atk = Math.max(0, f.atk - DT);
    f.sp = Math.max(0, f.sp - DT);
    if (f.sk > 0 && (f.skT -= DT) <= 0) { f.sk = 0; f.skT = 0; }
    move(st, f);
    f.walk += Math.hypot(f.vx, f.vz) * DT;
  }
  // 位置更新：重力、落地、碰到場地邊界就停（沒有場外，不會掉下去）
  function move(st, f) {
    f.vy = Math.min(MAXFALL, f.vy + GRAV * DT);
    f.x += f.vx * DT; f.y += f.vy * DT; f.z += f.vz * DT;
    const x = clampX(f.x), z = clampZ(f.z);
    if (x !== f.x) { f.x = x; f.vx = 0; }
    if (z !== f.z) { f.z = z; f.vz = 0; }
    if (f.y >= GY) {
      if (!f.ground && f.vy > 200) ev(st, 'land', f.x, GY, f.z);
      if (!f.ground && f.kd && !f.out) { f.kd = 0; f.down = DOWN; f.stun = 0; f.vx *= 0.3; ev(st, 'down', f.x, GY, f.z); }
      f.y = GY; f.vy = 0; f.ground = true;
    } else f.ground = false;
  }

  const hitP = (st, t, o, dmg, base, growth, ang, dirX, stunPlus = 0, kd = true) => hit(st, t, o, dmg, base, growth, ang, dirX, stunPlus, true, kd);   // 必殺技：防禦擋不住、打飛倒地
  // ===== 必殺技每格的判定。單次生效的招式用 f.stage 記錄進度，只觸發一次 =====
  function specialHits(st, f, others) {
    const kind = Q.CHARS[f.c].sp, s = SP[kind], el = s.t - f.sp, dirTo = (t, x = f.x) => Math.sign(t.x - x) || f.face;
    // 命中判定：必殺真的打中人（第一下）→ 全場靜止，播全螢幕命中動畫；每次必殺只播一次
    const hs = (t, ...a) => {
      const r = hitP(st, t, f.slot, ...a);
      if (r === 2 && !f.cine) {
        f.cine = 1;
        const C = Q.CINE && Q.CINE[Q.CHARS[f.c].id], T = (C && C.t) || Q.CINE_T;
        if (T > 0 && !(st.frz > 0)) { st.frz = T; st.frzBy = f.slot; st.frzK = 'hit'; ev(st, 'spcine', t.x, t.y - 80, t.z, { k: kind, c: f.c, v: t.c }); }
      }
      return r;
    };
    const b3 = s.t - s.ph[3];
    if (el >= b3 && el - DT < b3) ev(st, 'sp3', f.x, f.y - 80, f.z, kind);   // 進入第 4 格收招：畫面特別強調
    if (kind === 'ballet') {
      if (el > s.cast) for (const t of others) {
        if (!f.hit.includes(t.slot) && circleHits(f.x, f.y - 80, f.z, s.r, t) && hs(t, s.d, 340, 10, 55, dirTo(t))) f.hit.push(t.slot);
      }
      return;
    }
    if (kind === 'pei' && f.stage === 0 && el >= s.pop) {      // 小耕冒出來的位置
      const t = nearest(f, others, 2000);
      f.px = clampX(t ? t.x + (Math.random() < 0.5 ? -70 : 70) : f.x + f.face * 200);
      f.py = GY; f.pz = t ? t.z : f.z; f.stage = 1;
      ev(st, 'pei', f.px, f.py - 80, f.pz);
    }
    if (f.stage === 2 || el < s.fire || (kind === 'pei' && f.stage !== 1)) return;
    f.stage = 2;
    if (kind === 'wrap') for (const t of others) {
      if (near(front(f, s.w), f, t, ZW) && hs(t, s.d, 90, 2, 15, f.face, 1.3, false) === 2 && t.tough <= 0) t.wrap = 1.5;
    }
    if (kind === 'iching') for (const t of others) {
      if (!circleHits(f.x, f.y - 80, f.z, s.r, t)) continue;
      const n = 1 + Math.floor(Math.random() * 9);
      ev(st, 'num', t.x, t.y - 170, t.z, n);
      hs(t, s.d + n * s.dn, 100 + n * 28, 7, 62, dirTo(t));
    }
    if (kind === 'reject') {
      const t = nearest(f, others, s.r);
      if (t) { ev(st, 'paper', t.x, t.y - 80, t.z); hs(t, s.d, 300, 9, 72, dirTo(t)); }
    }
    if (kind === 'booze') {
      ev(st, 'booze', f.x + f.face * 110, f.y - 100, f.z);
      for (const t of others) if (near(front(f, s.w), f, t, ZW)) hs(t, s.d + Math.round((1 - t.dmg / HP_MAX) * s.dh), 240, 8, 40, f.face);   // 越健康的人被灌越多
    }
    if (kind === 'pei') {
      ev(st, 'laugh', f.px, f.py - 80, f.pz);
      for (const t of others) if (circleHits(f.px, f.py - 75, f.pz, s.r, t)) hs(t, s.d, 250, 9, 82, dirTo(t, f.px), 0.25);
    }
    if (kind === 'incense') {
      ev(st, 'ash', f.x + f.face * 170, f.y - 210, f.z);
      for (const t of others) if (near(front(f, s.w, 280, -20), f, t, ZW)) hs(t, s.d, 270, 9, 45, f.face);
    }
    if (!f.cine) ev(st, 'spmiss', f.x, f.y - 160, f.z);   // 必殺沒打中任何人
  }

  Q.step = (st, inputs) => {
    if (st.frz > 0) {      // 必殺過場／命中動畫：所有人、飛行物、計時都停住（最後一擊的命中動畫也先播完才 GAME!）
      for (const f of st.fighters) f.prev = inputs[f.slot] | 0;   // 過場中按的鍵不算「剛按下」，結束後不會誤出招
      if ((st.frz -= DT) <= 1e-6) {
        st.frz = 0;
        const f = bySlot(st, st.frzBy);
        if (f && st.frzK === 'sp') ev(st, 'spgo', f.x, f.y - 80, f.z, Q.CHARS[f.c].sp);
      }
      return;
    }
    if (st.over) { st.t += DT; for (const f of st.fighters) move(st, f); return; }   // GAME! 之後：只讓被打飛的人落地，不再收按鍵
    st.t += DT;
    const fs = st.fighters;
    for (const f of fs) if (!f.out) stepFighter(st, f, inputs[f.slot] | 0); else { f.vx *= f.ground ? 1 - 8 * DT : 1; move(st, f); }   // KO 的人倒地滑停
    for (const f of fs) f.smoked = false;
    stepZones(st);

    for (const f of fs) {
      if (!alive(f)) continue;
      const others = fs.filter((t) => t !== f && alive(t));
      if (f.atk > 0) attackHits(st, f, others);
      if (f.sk > 0) skillHits(st, f, others);
      if (f.sp > 0) specialHits(st, f, others);
    }

    st.projs = st.projs.filter((p) => {
      p.vy += p.g * DT; p.x += p.vx * DT; p.y += p.vy * DT; p.life -= DT;
      if (p.life <= 0 || p.y > GY) return false;   // 落地就消失
      const o = bySlot(st, p.o) || { slot: p.o };
      for (const t of fs) {
        if (t.slot === p.o || !alive(t) || !circleHits(p.x, p.y, p.z, p.r, t)) continue;
        if (hitD(st, t, o, p.d, Math.sign(p.vx) || 1, p.eff)) return false;
      }
      return true;
    });

    const left = fs.filter((f) => !f.out);
    if (!st.over && fs.length > 1 && left.length <= 1) {
      st.over = true; st.winner = left[0] ? left[0].slot : -1;
    }
  };

  // 斷線玩家：直接退場
  Q.removeSlot = (st, slot) => {
    const f = st.fighters.find((x) => x.slot === slot);
    if (f && !f.out) { f.out = true; f.gone = true; f.outT = st.t; ev(st, 'leave', 800, 450, ZC, slot); }
  };

  // 排名：勝者第一，其餘依淘汰時間由晚到早
  Q.ranking = (st) => [...st.fighters].sort((a, b) =>
    (b.slot === st.winner) - (a.slot === st.winner) || (a.out - b.out) || (b.outT - a.outT));

  // 傳給線上客戶端的快照（去掉只有房主需要的欄位，數字四捨五入）
  const HOST_ONLY = new Set(['hit', 'prev', 'events', 'stage', 'd', 'eff', 'smoked', 'markBy', 'cbD', 'cbT']);
  Q.snapshot = (st) => JSON.stringify(st, (k, v) =>
    HOST_ONLY.has(k) ? undefined : typeof v === 'number' ? Math.round(v * 10) / 10 : v);
})(window.Q);
