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
  const TU = Q.TUNE, HP_MAX = TU.hp;   // 血量與共用數值在 data.js 的角色設定檔
  const DOWN = 0.9;                // 被必殺打飛落地後躺幾秒（躺著打不到），起身有 0.5 秒無敵
  const CB_T = 0.5;   // 連擊寬限：對手恢復後這段時間內再打中仍算同一串（普攻有冷卻，最慢的 0.75 秒也接得上）
  const SPAWNS = [[480, ZC], [1120, ZC], [800, 64], [800, 320]];   // [x, z]
  const K = { L: 1, R: 2, U: 4, D: 8, A: 16, S: 32, B: 64, Q: 128, E: 256, J: 512, V: 1024 };   // U／D = 往裡／往外走、J = 跳、Q = 技能一、E = 技能二、V = 滑鏟閃避

  const KIT = Q.KIT, SP = Q.SP;   // 招式數值都在 data.js 的角色設定檔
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
  const kitOf = (c, boss) => KIT[boss ? 'kaiBoss' : Q.CHARS[c].id];   // 魔王凱哥用自己的招式表（玩家解鎖的凱哥是另一套）
  // 會隨時間遞減的狀態（秒）
  const TIMERS = ['inv', 'cd', 'cd1', 'cd2', 'acd', 'wrap', 'mute', 'tough', 'nap', 'slow', 'charm', 'stick', 'stamp', 'weak', 'cimm', 'slide', 'dg', 'pose', 'peid', 'belle', 'poise', 'moved', 'expo', 'listen', 'spLock'];   // spLock：被必殺鎖定中（只有放必殺的人打得到）   // listen：玩家凱哥「聽大於說」反彈中   // moved：自我感動（打了沒用）、expo：魔王破綻   // peid：琪琪正在吸沛董、belle：沛董的女神正在圍繞（顯示用）
  Object.assign(Q, { DT, GY, FLOOR, ZC, HP_MAX, DOWN, FW, FH, K, kitOf, W: 1600, H: 900, SUPER: 1.4, CINE_T: 2.4 });   // SUPER：必殺發動過場、CINE_T：必殺命中動畫的全場靜止秒數（角色有素材時可用 Q.CINE[id].t 改）

  // 建一個角色。p：{ slot, c, cpu, team（預設 = slot）, spawn: [x, z], hpMax, boss: { dmgX }, item }
  const mkFighter = (p, i) => {
    const [x, z] = p.spawn || SPAWNS[i % 4];
    const f = { slot: p.slot, c: p.c, cpu: !!p.cpu, team: p.team ?? p.slot, x, y: GY, z, vx: 0, vy: 0, vz: 0, face: x < 800 ? 1 : -1, dmg: 0,
      ground: true, down: 0, kd: 0, atk: 0, sp: 0, sk: 0, skT: 0, stun: 0, block: false, bt: 0,
      out: false, outT: 0, gone: false, prev: 0, hit: [], walk: 0, stage: 0, px: 0, py: 0, pz: 0, cb: 0, cbBy: -1, cbD: 0, cbT: 0, slowF: 1, cc: 0, jn: 0, pg: 0 };
    for (const k of TIMERS) f[k] = 0;
    f.inv = 1;
    f.cd = SP[Q.CHARS[p.c].sp].cd * TU.spStart;   // 必殺能量：開場已充一部分
    if (p.hpMax) f.hpMax = p.hpMax;
    if (p.boss) { f.boss = 1; f.dmgX = p.boss.dmgX; f.spd = p.boss.spd; f.cd = 1e9; }   // 魔王不用一般必殺（大招由 stepBoss 觸發）   // 魔王：霸體（不會被打飛、不吃控制）、傷害倍率
    if (p.item) f.item = p.item;
    return f;
  };
  Q.newGame = (picks) => {
    const st = { t: 0, over: false, winner: -1, winTeam: -1, events: [], projs: [], zones: [], fighters: picks.map(mkFighter) };
    const IT = Q.ITEMS;   // 寶物（只有合作關卡會帶 item 進來）
    for (const f of st.fighters) {
      if (f.item === 'sword') f.dmgX = (f.dmgX || 1) * IT.sword.dmgX;
      if (f.item === 'shield') for (const m of st.fighters) if (m.team === f.team) m.shield = (m.shield || 0) + IT.shield.shield;
      if (f.item === 'potion') f.potion = 1;
      if (f.item === 'feather') st.feather = { ...st.feather, [f.team]: ((st.feather || {})[f.team] || 0) + 1 };
    }
    return st;
  };

  const ev = (st, k, x, y, z = ZC, n, ex) => st.events.push({ k, x: Math.round(x), y: Math.round(y), z: Math.round(z), n, ...ex });   // ex：打中類事件帶 o（攻擊者 slot）、d（傷害）：畫面用攻擊者顏色、自己打中才頓格
  const clampX = (x) => Math.max(FLOOR.x0 + FW / 2, Math.min(FLOOR.x1 - FW / 2, x));
  const clampZ = (z) => Math.max(FLOOR.z0, Math.min(FLOOR.z1, z));
  const zIn = (z, t, r) => Math.abs(t.z - z) < r;   // 縱深有沒有對齊
  const box = (f) => ({ x: f.x - FW / 2, y: f.y - FH, w: FW, h: FH });
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const circleHits = (cx, cy, cz, r, f) => {   // 地上的橢圓：左右 r（算身寬）、縱深 r/2，跟畫面上的範圍圈一樣；圈外的角落不算
    const b = box(f), nx = Math.max(b.x, Math.min(cx, b.x + b.w)), ny = Math.max(b.y, Math.min(cy, b.y + b.h)), zr = Math.max(ZR, r / 2);
    return ((cx - nx) ** 2 + (cy - ny) ** 2) / (r * r) + ((f.z - cz) / zr) ** 2 < 1;
  };
  const alive = (f) => !f.out;
  const bySlot = (st, s) => st.fighters.find((f) => f.slot === s);
  const hpMax = (f) => f.hpMax || HP_MAX;
  const teamUp = (st, tm) => st.fighters.filter((m) => m.team === tm && !m.out && m.of === undefined);   // 還站著的隊員（不含黑化分身）   // 血量上限：一般角色 = TUNE.hp，魔王另外給
  Q.bossGateMembers = (st) => teamUp(st, 0);
  Q.bossGateSide = (g, f) => {
    if (Math.hypot(f.x - g.ax, f.z - g.z) <= g.r) return 'A';
    if (Math.hypot(f.x - g.bx, f.z - g.z) <= g.r) return 'B';
    return '';
  };
  const humansUp = (st, tm) => teamUp(st, tm).filter((m) => !m.cpu);
  const breakRefl = (st, t) => { const R = Q.BOSS.refl; t.refl = 0; t.stun = R.weak; t.expo = R.expo; ev(st, 'broke', t.x, t.y - 120, t.z); };   // 反射法陣破了：凱哥硬直＋露出破綻
  const foe = (a, b) => a.team !== b.team;   // 大亂鬥每人一隊（team = slot）；合作關卡玩家同隊
  Q.hpMax = hpMax;

  // 命中處理：o = 攻擊者 slot。回傳 false = 沒碰到、1 = 碰到但沒受傷（防禦／閃避／午休）、2 = 真的打中
  // pierce：必殺技破防；kd：打飛後落地倒地
  function hit(st, t, o, dmg, base, growth, ang, dirX, stunPlus = 0, pierce = false, kd = false) {
    if (!alive(t) || t.inv > 0 || t.down > 0) return false;   // 倒地中打不到（不能一直追打躺著的人）
    if (t.spLock > 0 && t.spBy !== o) return false;   // 被別人的必殺鎖定中：其他人的攻擊打穿過去，必殺獨佔這個人
    if (t.slide > TU.dodge.t - TU.dodge.inv) { if (!t.dodged) { t.dodged = 1; ev(st, 'dodge', t.x, t.y - 150, t.z); } return false; }   // 滑鏟前段無敵：穿過去
    const a = bySlot(st, o), BS = Q.BOSS;
    if (a && a.moved > 0) { ev(st, 'nope', t.x, t.y - 120, t.z); return 1; }   // 自我感動中：攻擊、技能都沒用
    if (t.of !== undefined && a && t.of === a.slot && teamUp(st, a.team).length > 1) return false;   // 打不到自己的黑化分身（隊上只剩自己時例外）
    if (t.boss && t.sofa > 0) { ev(st, 'immune', t.x, t.y - 120, t.z); return 1; }   // 從容不迫：坐沙發免疫
    if (t.boss && t.aweT > 0 && a) {   // 自我感動：施放後幾秒內打凱哥的人中招
      a.moved = BS.awe.t; ev(st, 'moved', a.x, a.y - 150, a.z, a.slot);
      if (!t.aweL) { t.aweL = 1; ev(st, 'line', t.x, t.y - 200, t.z, 'moved'); }
      return 1;
    }
    if (t.nap > 0) { ev(st, 'zzz', t.x, t.y - 120, t.z); return 1; }
    if (a && a.weak > 0) dmg = Math.round(dmg * (1 - TU.weakCut));   // 被煙嗆到：輸出變低
    if (a && a.dmgX) dmg = Math.round(dmg * a.dmgX);   // 魔王、黃金武器、黑化分身
    if (t.expo > 0) dmg = Math.round(dmg * BS.expoX);   // 魔王破綻：受傷加重
    if (t.listen > 0 && a && a !== t) { hurt(st, a, dmg); ev(st, 'reflect', a.x, a.y - 80, a.z, a.slot); return 1; }   // 玩家凱哥聽大於說：短暫反彈（魔王版在下面，要合作才破得了）
    if (t.boss && t.refl > 0 && a) {   // 聽大於說（反射法陣）：傷害全彈回攻擊者；存活真人 ≥2 人在 win 秒內各打中一下就破陣（只剩一人：滑鏟撞他，見 stepFighter）
      hurt(st, a, dmg); ev(st, 'reflect', a.x, a.y - 80, a.z, a.slot);
      if (!a.cpu) {
        t.rh[a.slot] = st.t;
        const H = humansUp(st, a.team);
        if (H.length >= 2 && H.every((m) => st.t - (t.rh[m.slot] ?? -99) <= BS.refl.win)) breakRefl(st, t);
      }
      return 1;
    }
    if (t.block && !pierce) {
      t.vx = dirX * 160; hurt(st, t, Math.round(dmg * 0.2));
      ev(st, 'block', t.x, t.y - 80, t.z); return 1;
    }
    if (t.tough > 0 || t.cimm > 0) stunPlus = 0;   // 聽不到、剛解控：不吃暈眩／束縛
    // 連擊：同一人在對手還沒恢復（硬直、被打飛、剛落地 CB_T 秒內）時再打中就接上，換人打或對手恢復就重算
    const chain = t.cbBy === o && t.cbT > 0;
    if (!chain) endCombo(st, t);
    t.cb = chain ? t.cb + 1 : 1; t.cbBy = o; t.cbD = (chain ? t.cbD : 0) + dmg; t.cbT = CB_T;
    hurt(st, t, dmg);
    if (a && !(a.sp > 0)) a.cd = Math.max(0, a.cd - dmg * TU.spGainHit);   // 必殺能量：打人、被打都會充（必殺本身不算）
    if (!t.boss) t.cd = Math.max(0, t.cd - dmg * TU.spGainHurt);   // 魔王血多，被打充能會一直放必殺
    if (t.out) endCombo(st, t);
    if (pierce && a) { t.spBy = o; t.spLock = Math.max(t.spLock || 0, (a.sp || 0) + TU.spLock); }   // 必殺打中就鎖定：這招放完（再多一點）之前只有他打得到
    if (pierce && (kd || stunPlus)) ev(st, 'sphit', t.x, t.y - 80, t.z, a ? a.c : -1, { o });   // 被必殺打中：攻擊者顏色的大爆光（芭蕾分身的小下不爆）
    if (t.out) { t.vx = dirX * 420; t.vy = -520; t.ground = false; return 2; }   // 這一下打到沒血：往後倒飛
    if (t.boss && !(t.sp > 0) && !(t.poise > 0)) {   // 魔王：不會被打飛；每 BOSS.poise 秒才會被打出一次短暫硬直（不然一直霸體換血，打不贏）
      t.poise = Q.BOSS.poise; t.stun = Math.max(t.stun, Q.BOSS.flinch); t.atk = 0; t.sk = 0; t.skT = 0;
      ev(st, 'hit', t.x, t.y - 80, t.z, 0, { o, d: dmg }); return 2;
    }
    if (t.sp > 0 || t.boss) { ev(st, 'armor', t.x, t.y - 80, t.z, 0, { o, d: dmg }); return 2; }   // 必殺施放中、魔王硬直冷卻中：霸體，照樣扣血但不會被打飛、打斷
    // 擊退：血越少飛越遠，整體縮成 0.6 倍；場地有邊界，飛到邊就停
    const kb = (base + Math.min(1, t.dmg / hpMax(t)) * 100 * growth) / Q.CHARS[t.c].wt, v = kb * 0.6, rad = ang * Math.PI / 180;
    t.vx = Math.cos(rad) * v * dirX; t.vy = -Math.sin(rad) * v; t.vz = 0;
    t.ground = false; t.atk = 0; t.sp = 0; t.sk = 0; t.skT = 0; t.face = -dirX || t.face;
    t.stun = Math.max(t.stun, 0.22 + kb * 0.0003);   // 受擊硬直；不會把包膜／貼紙的長暈眩蓋短
    if (stunPlus > 0) { t.stun = Math.max(t.stun, Math.min(stunPlus, Math.max(TU.rootMax, TU.poseMax))); t.cc = 1; }   // 硬控：有上限（各招再各自限在 stunMax／rootMax／poseMax），結束後給 TU.ccImmune 秒免控
    if (kd) { t.kd = 1; t.vy = Math.min(t.vy, -420); t.stun = Math.max(t.stun, 0.5); }   // 必殺：一定被打飛、落地倒下
    ev(st, 'hit', t.x, t.y - 80, t.z, Math.round(kb), { o, d: dmg }); return 2;
  }
  // 連擊結束：2 下以上才報（總段數、總傷害），給畫面顯示評語
  function endCombo(st, t) {
    if (t.cb >= 2) ev(st, 'cbend', t.x, t.y - 200, t.z, { n: t.cb, d: t.cbD, o: t.cbBy });
    t.cb = 0; t.cbD = 0; t.cbT = 0;
  }
  // 扣血；血量歸零 = KO 出局（全平面場地，這是唯一的出局方式）
  function hurt(st, t, n) {
    if (t.shield > 0) {                       // 守護之盾：先扣護盾
      const s = Math.min(t.shield, n); t.shield -= s; n -= s;
      if (!t.shield) ev(st, 'shieldOff', t.x, t.y - 120, t.z);
      if (n <= 0) return;
    }
    t.dmg = Math.min(hpMax(t), t.dmg + n);
    if (t.boss && st.coop && !t.darkDone) t.dmg = Math.min(t.dmg, hpMax(t) * (1 - Q.BOSS.dark.at));   // 戰勝自己之前不會倒
    const P = Q.ITEMS.potion;
    if (t.potion && !t.out && t.dmg >= hpMax(t) * (1 - P.at)) {   // 生命藥水：掉到 30% 以下（含這一下會倒）自動喝
      t.potion = 0; t.dmg = Math.max(0, t.dmg - hpMax(t) * P.heal); ev(st, 'potion', t.x, t.y - 120, t.z);
    }
    if (t.dmg < hpMax(t) || t.out) return;
    Object.assign(t, { out: true, outT: st.t, atk: 0, sp: 0, sk: 0, skT: 0, stun: 0, block: false, vz: 0, slide: 0 });
    ev(st, 'ko', t.x, t.y - 80, t.z, t.slot);
    if (!t.boss && st.feather && st.feather[t.team] > 0) {   // 復活羽毛：隊上第一個倒下的人過幾秒站起來
      st.feather[t.team]--; t.revT = Q.ITEMS.feather.t; ev(st, 'feather', t.x, t.y - 120, t.z);
    }
  }
  Q._hurt = hurt; Q._hit = hit;   // 測試用
  // 命中後的附加效果（聽不到期間不吃負面狀態）
  function applyEff(st, t, f, eff) {
    if (!eff || t.tough > 0 || t.boss) return;
    if (eff.stick && t.cc) t.stick = eff.stick;   // 暈眩標籤只在真的被控時顯示（剛解控免控就不掛）
    if (eff.charm && t.cc) t.charm = eff.charm;
    if (eff.mute) t.mute = eff.mute;
    if (eff.stamp) t.stamp = eff.stamp;
    if (eff.pose && t.cc) t.pose = Math.min(TU.poseMax, eff.pose);   // 定格標籤跟定格一樣長
  }
  const hitD = (st, t, f, d, dir, eff) => {
    const r = hit(st, t, f.slot, d[0], d[1], d[2], d[3], dir, !eff ? 0 : eff.pose ? Math.min(TU.poseMax, eff.pose) : Math.min(TU.stunMax, eff.stick || eff.charm || 0));
    if (r === 2) applyEff(st, t, f, eff);
    return r;
  };

  const front = (f, w, h = 150, back = 0) => ({ x: f.face > 0 ? f.x - back : f.x - w, y: f.y - h, w: w + back, h });
  const near = (hb, f, t, zr) => overlap(hb, box(t)) && zIn(f.z, t, zr);   // 前方判定框＋縱深對齊
  const nearest = (f, others, r) => others.filter((t) => Math.abs(t.x - f.x) < r && zIn(f.z, t, Math.max(ZW, r / 2)))
    .sort((a, b) => Math.abs(a.x - f.x) + Math.abs(a.z - f.z) - Math.abs(b.x - f.x) - Math.abs(b.z - f.z))[0];
  const shoot = (st, f, p, dv = 0, grp = 0) => st.projs.push({ o: f.slot, tm: f.team, k: p.k, x: f.x + f.face * 40, y: f.y - 90, z: f.z,
    vx: f.face * (p.v + dv), vy: p.vy || 0, g: p.g || 0, life: p.life, r: p.r, d: p.d, eff: p.eff, grp });
  const slowT = (t, dur, k) => { if (t.tough > 0 || t.boss) return; if (!(t.slow > 0) || k < t.slowF) t.slowF = k; t.slow = Math.max(t.slow, dur); };   // 減速：同時多個取最慢

  // ===== 開始動作 =====
  function startSkill(st, f, n) {
    const s = kitOf(f.c, f.boss)['s' + n];
    f.sk = n; f.skT = s.t; f.stage = 0; f.hit = []; f['cd' + n] = s.cd; f.inv = 0;   // 出手就結束復活無敵
    if (f.boss && n === 1) kaiCut(st, f, 'sofa');   // 技一跟沙發同名「從容不迫」算同一招；技二「話中有話」沒有特寫；反射法陣「聽大於說」另外播
    ev(st, 'sk', f.x, f.y - 80, f.z, { c: f.c, s: s.n || Q.CHARS[f.c]['s' + n].n, k: n, f: f.face, b: f.boss ? 1 : 0 });   // 招名：魔王招式表有自己的名字；k／f／b 給各招專屬特效、音效用
    if (s.buff) for (const [k, v] of Object.entries(s.buff)) f[k] = v;
  }
  function startSpecial(st, f) {
    const kind = Q.CHARS[f.c].sp, s = SP[kind];
    f.sp = s.t; f.cd = s.cd; f.hit = []; f.stage = 0; f.inv = 0; f.cine = 0;
    ev(st, 'sp', f.x, f.y - 80, f.z, f.c);   // 帶施放者的角色：同一種必殺可能好幾個角色共用（沛董、凱哥都是芭蕾分身）
    if (Q.SUPER > 0 && !(st.frz > 0)) { st.frz = Q.SUPER; st.frzBy = f.slot; st.frzK = 'sp'; }   // 全場靜止播過場（同一格兩人放只播第一個）
    if (kind === 'booze') f.dmg = Math.min(hpMax(f) - 1, f.dmg + s.self);   // 自己先灌一口（不會把自己喝到 KO）
  }

  // ===== 普攻、技能每格的判定 =====
  function attackHits(st, f, others) {
    const a = kitOf(f.c, f.boss).atk, el = a.t - f.atk;
    if (a.box && el > a.from && el < a.to) {
      const [dx, w, h] = a.box, hb = { x: f.x + f.face * dx - w / 2, y: f.y - 80 - h / 2, w, h };
      for (const t of others) if (!f.hit.includes(t.slot) && near(hb, f, t, ZR) && hitD(st, t, f, a.d, f.face)) f.hit.push(t.slot);
    }
    if (a.p && el >= a.fire && f.stage === 0) {
      f.stage = 1;
      const grp = a.n > 1 ? (st.grp = (st.grp || 0) + 1) : 0;   // 一次撒好幾顆：同一人只吃一顆
      for (let i = 0; i < (a.n || 1); i++) shoot(st, f, a.p, i * 120, grp);
    }
  }
  function skillHits(st, f, others) {
    const id = Q.CHARS[f.c].id, s = kitOf(f.c, f.boss)['s' + f.sk], el = s.t - f.skT;
    if (s.fire === undefined || f.stage || el < s.fire) return;
    f.stage = 1;
    if (id === 'xin' && f.sk === 1) {         // 偷補一槍
      const t = nearest(f, others, s.r);
      if (!t) return ev(st, 'whiff', f.x, f.y - 120, f.z);
      ev(st, 'blink', f.x, f.y - 80, f.z);
      f.x = clampX(t.x - t.face * 80); f.y = GY; f.z = t.z; f.vx = f.vy = f.vz = 0;   // 閃到對手背後、同一條縱深
      f.face = Math.sign(t.x - f.x) || 1;
      ev(st, 'blink', f.x, f.y - 80, f.z);
      hitD(st, t, f, (hpMax(t) - t.dmg) / hpMax(t) < s.low ? [s.dLow, ...s.d.slice(1)] : s.d, f.face);   // 殘血補刀加重
      return;
    }
    if (s.belle) {                             // 沛董佳麗團：自己回血，身邊對手減速
      const b = s.belle; f.dmg = Math.max(0, f.dmg - hpMax(f) * b.heal); f.belle = b.show;
      ev(st, 'belle', f.x, f.y - 80, f.z);
      for (const t of others) if (circleHits(f.x, f.y - 75, f.z, b.r, t)) slowT(t, b.slow, b.slowF);
    }
    if (s.ring) {                              // 以自己為中心爆開（牛牛爆哭、琪琪網紅Pose）
      ev(st, s.fx || 'tears', f.x, f.y - 60, f.z);
      for (const t of others) if (circleHits(f.x, f.y - 75, f.z, s.ring, t)) hitD(st, t, f, s.d, Math.sign(t.x - f.x) || f.face, s.eff);
    }
    if (s.gate) {                              // 玩家凱哥給你選擇：場上兩端兩個問號圈，其中一個是壞的（時間到才揭曉）
      const g = s.gate;
      st.zones.push({ o: f.slot, tm: f.team, k: 'kgate', x: 800, y: GY, z: ZC, r: g.r, life: g.t, t0: g.t,
        ax: FLOOR.x0 + g.r + 32, bx: FLOOR.x1 - g.r - 32, bad: Math.random() < 0.5 ? 'a' : 'b', cut: g.cut, miss: g.miss });
      ev(st, 'gate', 800, GY - 200, ZC);
    }
    if (s.p) shoot(st, f, s.p);
    if (s.box) {
      const hb = front(f, s.box[1], s.box[2], -s.box[0]);
      for (const t of others) if (near(hb, f, t, ZW)) hitD(st, t, f, s.d, f.face, s.eff);
      if (id === 'jing') ev(st, 'stampSwing', f.x + f.face * 60, f.y - 80, f.z);
    }
    if (s.z) {
      const z = { o: f.slot, tm: f.team, k: s.z.k, x: clampX(f.x + f.face * (s.z.ahead || 0)), y: GY, z: f.z, r: s.z.r, life: s.z.life, t0: s.z.life, d: s.z.d, tg: -1,
        sf: s.z.slow, weak: s.z.weak, pull: s.z.pull };
      if (s.z.d0) for (const t of others) if (circleHits(z.x, GY - 75, z.z, z.r, t)) hitD(st, t, f, s.z.d0, Math.sign(t.x - z.x) || f.face);   // 展開當下的傷害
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
      const foes = st.fighters.filter((t) => t.slot !== z.o && t.team !== z.tm && alive(t)), o = bySlot(st, z.o) || { slot: z.o };
      const inside = (t) => Math.abs(t.x - z.x) < z.r && zIn(z.z, t, Math.max(ZW, z.r / 2)) && Math.abs(t.y - z.y) < 200;
      if (z.k === 'ai') {                     // 跟著目標，時間到拖鞋打頭
        const t = bySlot(st, z.tg);
        if (t && alive(t)) { z.x = t.x; z.y = t.y; z.z = t.z; }
        if (z.life <= 0 && t && alive(t)) { ev(st, 'slipper', t.x, t.y - 150, t.z); hitD(st, t, o, z.d, Math.sign(t.x - (o.x || t.x)) || 1); }
      }
      if (z.k === 'late' && z.life <= 0) {   // 慢半拍：提示圈時間到才爆，還站在裡面的人才吃到
        ev(st, 'boom', z.x, z.y - 80, z.z);
        for (const t of foes) if (circleHits(z.x, z.y - 75, z.z, z.r, t)) hitD(st, t, o, z.d, Math.sign(t.x - z.x) || 1);
      }
      if (z.k === 'kgate' && z.life <= 0) {   // 給你選擇揭曉：站在壞圈扣目前血量 cut、兩圈都沒進扣 miss（魔王不吃）
        const badX = z.bad === 'a' ? z.ax : z.bx, okX = z.bad === 'a' ? z.bx : z.ax;
        ev(st, 'kgate', badX, GY - 200, ZC, 'bad'); ev(st, 'kgate', okX, GY - 200, ZC, 'ok');
        for (const t of foes) {
          if (t.boss) continue;
          const pct = Math.abs(t.x - okX) < z.r ? 0 : Math.abs(t.x - badX) < z.r ? z.cut : z.miss, n = Math.round((hpMax(t) - t.dmg) * pct);
          if (n > 0) { hurt(st, t, n); ev(st, 'gpay', t.x, t.y - 160, t.z, n); }
        }
      }
      for (const t of foes) {
        if (!inside(t)) continue;
        if (z.k === 'ziwei') slowT(t, 0.1, z.sf);
        if (z.k === 'event' && t.tough <= 0 && !t.boss) {   // 把人往活動中心拉（左右、縱深都拉）
          if (Math.abs(t.x - z.x) > 40) t.x = clampX(t.x + Math.sign(z.x - t.x) * z.pull * DT);
          if (Math.abs(t.z - z.z) > 16) t.z = clampZ(t.z + Math.sign(z.z - t.z) * z.pull * 0.7 * DT);
        }
        if (z.k === 'smoke' && t.tough <= 0 && !t.boss) t.weak = Math.max(t.weak, z.weak);
      }
      return z.life > 0;
    });
  }

  // 琪琪「沛董你不懂」（被動）：只要靠近沛董（s2.near）就吸他的血補自己；其他人沒事
  function stepDrain(st) {
    for (const f of st.fighters) {
      const s = kitOf(f.c, f.boss).s2;
      if (!s.passive || f.out) continue;
      for (const t of st.fighters) {
        if (t === f || !foe(f, t) || t.out || Q.CHARS[t.c].id !== s.near || t.inv > 0 || t.nap > 0 || Math.abs(t.x - f.x) > s.r || !zIn(f.z, t, s.r / 2)) continue;
        hurt(st, t, s.dps * DT); f.dmg = Math.max(0, f.dmg - s.dps * DT); f.peid = 0.2;   // peid：頭上顯示「沛董」標籤
        if ((f.peT = (f.peT || 0) - DT) <= 0) { f.peT = 0.3; ev(st, 'peiname', t.x + (Math.random() - 0.5) * 180, t.y - 110 - Math.random() * 90, t.z); }   // 沛董身邊此起彼落跳出名字
      }
    }
  }

  function stepFighter(st, f, inp) {
    const C = Q.CHARS[f.c], pressed = inp & ~f.prev;
    f.prev = inp;
    for (const k of TIMERS) if (f[k] > 0) f[k] = Math.max(0, f[k] - DT);
    if (f.cb && f.stun <= 0 && !f.kd && (f.cbT -= DT) <= 0) endCombo(st, f);   // 恢復行動（或倒地）超過 CB_T 秒：連擊斷了
    const busy = f.sp > 0 || f.sk > 0;          // 必殺技、技能施放中原地不動（被打會中斷）

    if (f.down > 0) {                            // 倒地：不能動，時間到起身（短暫無敵）
      f.block = false; f.vx *= 1 - 8 * DT; f.vz = 0;
      if ((f.down -= DT) <= 0) { f.down = 0; f.inv = 0.5; ev(st, 'getup', f.x, f.y, f.z); }
    } else if (f.stun > 0) {
      f.stun -= DT; f.block = false;
      f.vx *= f.ground ? 1 - 8 * DT : 1 - 0.6 * DT; f.vz *= 1 - 8 * DT;
      if (f.stun <= 0 && f.cc) { f.cc = 0; f.cimm = TU.ccImmune; }   // 硬控結束：一段時間內不會再被控
    } else if (f.slide > 0) {                    // 滑鏟中：照原速度滑出去，不能出招
      f.block = false;
      if (!f.cpu && humansUp(st, f.team).length === 1) {   // 只剩一位真人：滑鏟撞到開著反射法陣的凱哥就破陣
        const B = st.fighters.find((t) => t.boss && t.refl > 0 && foe(f, t));
        if (B && Math.abs(B.x - f.x) < FW * Q.BOSS.scale && zIn(f.z, B, ZW)) breakRefl(st, B);
      }
    } else {
      f.block = !!(inp & K.B) && f.ground && f.atk <= 0 && !busy;
      f.bt = f.block ? f.bt + DT : Math.max(0, f.bt - DT);   // 連續防禦超過 2 秒會被破防，避免一直龜著
      if (f.bt > 2) { f.block = false; f.bt = 0; f.stun = 1; ev(st, 'gbreak', f.x, f.y - 120, f.z); }
      let dir = (inp & K.R ? 1 : 0) - (inp & K.L ? 1 : 0), dz = (inp & K.U ? 1 : 0) - (inp & K.D ? 1 : 0);
      if (f.block || busy || (f.atk > 0 && f.ground)) dir = dz = 0;
      if (dir) f.face = dir;
      const spd = (f.spd || C.spd) * (f.slow > 0 ? f.slowF : 1), acc = Math.min(1, (f.ground ? 20 : 6) * DT);   // 起步、煞車約 0.15 秒到位（原 16：0.19 秒偏滑；24 會讓凱哥平衡測試勝率超過 80%）
      f.vx += (dir * spd - f.vx) * acc;
      f.vz += (dz * spd * 0.6 - f.vz) * acc;   // 上下走（縱深）比左右慢一點
      if (pressed & K.J && (f.ground || f.jn < TU.jumps) && !f.block && !busy && f.slow <= 0) {   // 地上跳、空中再跳一次（二段跳）
        f.vy = -C.jmp * (f.ground ? 1 : TU.jump2); f.jn = f.ground ? 1 : f.jn + 1; f.ground = false; ev(st, 'jump', f.x, f.y, f.z);
      }
      const free = f.atk <= 0 && !busy && !f.block, canSkill = free && f.mute <= 0;
      if (pressed & K.V && f.ground && f.dg <= 0 && f.atk <= 0 && !busy) {   // 滑鏟閃避：往搖桿方向（沒按就往面向）滑，前段無敵
        const D = TU.dodge, sx = dir || (dz ? 0 : f.face);
        f.slide = D.t; f.dg = D.cd * (C.dodgeCd || 1); f.dodged = 0; f.block = false;
        f.vx = sx * D.v; f.vz = dz * D.v * 0.6; if (sx) f.face = sx;
        ev(st, 'slide', f.x, f.y, f.z);
      } else if (pressed & K.A && free && f.acd <= 0) {
        const a = kitOf(f.c, f.boss).atk; f.atk = a.t; f.acd = a.cd; f.hit = []; f.stage = 0; f.inv = 0; ev(st, 'swing', f.x, f.y - 80, f.z);
        if (f.boss) kaiCut(st, f, 'atk');
      } else if (pressed & K.Q && canSkill && f.cd1 <= 0) startSkill(st, f, 1);
      else if (pressed & K.E && canSkill && f.cd2 <= 0 && !kitOf(f.c, f.boss).s2.passive) startSkill(st, f, 2);   // 被動技：按了沒反應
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
    if (f.fly) { f.y = f.fly; f.vy = 0; f.x = clampX(f.x + f.vx * DT); f.z = clampZ(f.z + f.vz * DT); f.ground = false; return; }   // 魔王滯空：停在 fly 高度
    f.vy = Math.min(MAXFALL, f.vy + GRAV * DT);
    f.x += f.vx * DT; f.y += f.vy * DT; f.z += f.vz * DT;
    const x = clampX(f.x), z = clampZ(f.z);
    if (x !== f.x) { f.x = x; f.vx = 0; }
    if (z !== f.z) { f.z = z; f.vz = 0; }
    if (f.y >= GY) {
      if (!f.ground && f.vy > 200) ev(st, 'land', f.x, GY, f.z);
      if (!f.ground && f.kd && !f.out) { f.kd = 0; f.down = DOWN; f.stun = 0; f.vx *= 0.3; ev(st, 'down', f.x, GY, f.z); }
      f.y = GY; f.vy = 0; f.ground = true; f.jn = 0;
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
    if (el >= b3 && el - DT < b3) ev(st, 'sp3', f.x, f.y - 80, f.z, f.c);   // 進入第 4 格收招：畫面特別強調
    if (kind === 'ballet') {   // 抽完牌後每 gap 秒一個分身繞一圈打；同一人最多 cap，最後一個分身把人打飛
      while (f.stage < s.n && el >= s.cast + f.stage * s.gap) {
        const last = f.stage === s.n - 1; f.stage++;
        for (const t of others) {
          if (f.hit.filter((x) => x === t.slot).length * s.d + s.d > s.cap || !circleHits(f.x, f.y - 80, f.z, s.r, t)) continue;
          if (hs(t, s.d, last ? 340 : 60, last ? 10 : 2, last ? 55 : 20, dirTo(t), 0, last) === 2) f.hit.push(t.slot);
        }
        if (last && !f.cine) ev(st, 'spmiss', f.x, f.y - 160, f.z);
      }
      return;
    }
    if (kind === 'pei' && f.stage === 0 && el >= s.pop) {      // 沛董幻影：出現在雯雯前方，不追全場
      f.px = clampX(f.x + f.face * s.ahead); f.py = GY; f.pz = f.z; f.stage = 1;
      ev(st, 'pei', f.px, f.py - 80, f.pz);
    }
    if (f.stage === 2 || el < s.fire || (kind === 'pei' && f.stage !== 1)) return;
    f.stage = 2;
    if (kind === 'dark') {   // 玩家凱哥戰勝自己：每位對手旁冒出他的暗黑分身（電腦操控、站凱哥這隊），凱哥飛上空中等分身全倒
      let slot = Math.max(Q.BOSS.slot, ...st.fighters.map((m) => m.slot)), n = 0;   // 分身從第 6 格起（暗紫名牌，不跟玩家、魔王撞號）
      for (const t of others) {
        if (t.of !== undefined || slot >= Q.PCOLORS.length - 1) continue;   // 分身不再分身；名牌顏色只到第 9 格
        const c = mkFighter({ slot: ++slot, c: t.c, cpu: true, team: f.team, hpMax: Math.max(s.min, Math.round((hpMax(t) - t.dmg) * s.hp)), spawn: [clampX(t.x + (t.x < 800 ? 160 : -160)), t.z] }, 0);
        c.of = t.slot; c.by = f.slot; c.cd = 1e9; c.dmgX = s.dmgX; st.fighters.push(c); n++;   // 分身不放必殺
        ev(st, 'clone', c.x, c.y - 80, c.z, t.slot);
      }
      if (n) f.sky = 1;
      return;
    }
    if (kind === 'wrap') for (const t of others) {
      if (near(front(f, s.w), f, t, ZW) && hs(t, s.d, 90, 2, 15, f.face, s.root, false) === 2 && t.cc) t.wrap = s.root;   // 剛解控的人不會被包住
    }
    if (kind === 'iching') for (const t of others) {
      if (!circleHits(f.x, f.y - 80, f.z, s.r, t)) continue;
      const n = 1 + Math.floor(Math.random() * 9);
      ev(st, 'num', t.x, t.y - 170, t.z, n);
      hs(t, s.d + n * s.dn, 100 + n * 28, 7, 62, dirTo(t));
    }
    if (kind === 'reject') {
      const t = nearest(f, others, s.r);
      if (t) { const m = t.stamp > 0; ev(st, 'paper', t.x, t.y - 80, t.z); if (hs(t, m ? s.dMark : s.d, 300, 9, 72, dirTo(t)) === 2 && m) t.stamp = 0; }   // 有星鴻印記：加重並消除
    }
    if (kind === 'booze') {
      ev(st, 'booze', f.x + f.face * 110, f.y - 100, f.z);
      for (const t of others) if (near(front(f, s.w), f, t, ZW)) hs(t, s.d + Math.round(s.pct * Math.min(HP_MAX, hpMax(t) - t.dmg)), 240, 8, 40, f.face);   // 對手剩越多血被灌越多
    }
    if (kind === 'pei') {
      ev(st, 'laugh', f.px, f.py - 80, f.pz);
      for (const t of others) if (circleHits(f.px, f.py - 75, f.pz, s.r, t)) hs(t, s.d, 250, 9, 82, dirTo(t, f.px));
    }
    if (kind === 'strip') {   // 脫掉：鎖定最近一人，先扒掉身上所有免疫（聽不到、午休、凱哥聽大於說、護盾、解控免疫、無敵、滑鏟、防禦）再打；魔王的大招機制（沙發、反射法陣、自我感動）不算
      const t = nearest(f, others, s.r);
      if (t) { Object.assign(t, { tough: 0, nap: 0, listen: 0, shield: 0, cimm: 0, inv: 0, slide: 0, block: false }); ev(st, 'strip', t.x, t.y - 80, t.z); hs(t, s.d, 300, 9, 72, dirTo(t)); }
    }
    if (kind === 'incense') {
      ev(st, 'ash', f.x + f.face * 170, f.y - 210, f.z);
      for (const t of others) if (near(front(f, s.w, 280, -20), f, t, ZW) && hs(t, s.d, 270, 9, 45, f.face) === 2) slowT(t, s.slow, s.slowF);
    }
    if (!f.cine) ev(st, 'spmiss', f.x, f.y - 160, f.z);   // 必殺沒打中任何人
  }

  // 凱哥每招在這場第一次出現：全場靜止 BOSS.cut 秒播特寫（台詞、寓意在 Q.KAI_CUT）。
  // 回傳 true = 這次播特寫，呼叫端就不另外出上方台詞橫幅；剛好在別的過場中就等下次
  function kaiCut(st, B, k) {
    const seen = st.seen || (st.seen = {});
    if (!st.coop || !B.boss || seen[k] || st.frz > 0 || !Q.KAI_CUT[k]) return false;
    seen[k] = 1; st.frz = Q.BOSS.cut; st.frzBy = B.slot; st.frzK = 'kai';
    ev(st, 'kaicut', B.x, B.y - 80, B.z, k); return true;
  }
  // ===== 最終魔王（合作關卡）：機制與數值在 Q.BOSS；房主算、客戶端收快照 =====
  function stepBoss(st, inputs) {
    const B = st.fighters.find((f) => f.boss), S = Q.BOSS;
    if (!B || B.out) return inputs;
    const P = Q.bossGateMembers(st), cdX = st.rage ? S.rage.cdX : 1, hp = 1 - B.dmg / hpMax(B);
    const line = (k) => ev(st, 'line', B.x, B.y - 200, B.z, k), lock = () => ({ ...inputs, [B.slot]: 0 });
    const busy = (t) => { B.cdM = t + S.gap * cdX; };   // 招與招之間至少留 gap 秒正常對打
    for (const k of ['cdS', 'cdA', 'cdG', 'cdR', 'cdM']) B[k] = Math.max(0, (B[k] || 0) - DT);
    // 金幣：中了自我感動的人碰到就解除（沒中的人撿不到）
    st.coins = (st.coins || []).filter((c) => {
      if ((c.life -= DT) <= 0) return false;
      const m = st.fighters.find((t) => t.moved > 0 && !t.out && Math.abs(t.x - c.x) < 56 && Math.abs(t.z - c.z) < 56);
      if (m) { m.moved = 0; ev(st, 'coin', c.x, GY - 40, c.z, m.slot); }
      return !m;
    });
    // 戰勝自己：血量到 dark.at 強制一次。凱哥飛上空中無敵，每位存活隊員出現一個黑化分身
    if (!st.gate && !B.darkDone && hp <= S.dark.at + 1e-9) {
      Object.assign(B, { darkDone: 1, sofa: 0, refl: 0, aweT: 0, expo: 0, atk: 0, sk: 0, skT: 0, sp: 0 }); st.dark = 1; st.gate = null;   // expo 清掉：飛上天無敵時血條不能還掛「破綻」
      let slot = Math.max(...st.fighters.map((f) => f.slot));   // 新編號：玩家凱哥先前的分身（倒了也還在場上名單）不能撞號
      P.forEach((m, i) => {
        const c = mkFighter({ slot: ++slot, c: m.c, cpu: true, team: B.team, hpMax: Math.max(S.dark.cloneMin, Math.round((hpMax(m) - m.dmg) * S.dark.cloneHp)), spawn: [clampX(1120 - i * 96), m.z] }, 0);
        c.of = m.slot; c.dmgX = S.dark.cloneX; c.cd = SP[Q.CHARS[c.c].sp].cd; st.fighters.push(c); ev(st, 'clone', c.x, c.y - 80, c.z, m.slot);   // 分身必殺從零開始充
      });
      if (!kaiCut(st, B, 'dark')) line('dark');
    }
    if (st.dark) {
      if (st.fighters.some((c) => c.of !== undefined && c.team === B.team && !c.out)) { Object.assign(B, { inv: 1, x: 800, z: ZC, fly: GY - 320, vx: 0, vz: 0 }); return lock(); }   // 只等魔王這隊的分身：玩家凱哥召喚的分身不算
      st.dark = 0; st.rage = 1; B.inv = 0; B.fly = 0; B.spd = S.spd * S.rage.spdX; if (!kaiCut(st, B, 'rage')) line('rage');   // 分身全滅：凱哥認真了
    }
    // 空中漫步：跳到最高點後滯空
    if (B.fly) { if ((B.hover -= DT) <= 0) B.fly = 0; }
    else if (!B.ground && !B.hovUsed && B.jn > 0 && B.vy >= 0) { B.hovUsed = 1; B.hover = S.hover; B.fly = B.y; kaiCut(st, B, 'hover'); }   // 自己跳的才算（落下不算）
    if (B.ground) B.hovUsed = 0;
    if (B.expo > 0) B.sofa = 0;
    // 給你選擇：存活隊員都站在圈內、兩圈人數相同，才會破解。
    if (st.gate) {
      const g = st.gate;
      if ((g.t -= DT) <= 1e-6) {
        const sides = P.map((m) => Q.bossGateSide(g, m));
        const nA = sides.filter((side) => side === 'A').length;
        const nB = sides.filter((side) => side === 'B').length;
        if (nA > 0 && nA === nB && nA + nB === P.length) { B.expo = S.expo; B.sofa = 0; ev(st, 'solved', B.x, B.y - 160, B.z); }
        else {
          P.forEach((m, i) => {
            const side = sides[i], before = hpMax(m) - m.dmg;
            // 圈的代價直接扣剩餘血量，最多扣到 1 HP，不消耗護盾。
            const loss = side === 'B' ? 0 : Math.max(0, Math.min(before - 1, Math.round(before * S.gate.cut)));
            if (loss > 0) m.dmg += loss;
            if (side !== 'A') m.mute = Math.max(m.mute, S.gate.mute);
            ev(st, 'gatepay', m.x, m.y - 160, m.z, { side, loss });
          });
          line('choice');
        }
        st.gate = null;
      }
    } else if (hp <= S.gate.at && !B.cdG && !B.cdM) {
      st.gate = { t: S.gate.t, ax: FLOOR.x0 + S.gate.r + 32, bx: FLOOR.x1 - S.gate.r - 32, z: ZC, r: S.gate.r }; B.cdG = S.gate.cd * cdX; busy(S.gate.t);
      ev(st, 'gate', 800, GY - 200, ZC); kaiCut(st, B, 'gate');
    }
    // 聽大於說：反射法陣（只有 1 位真人時破不了，時間縮短）
    if (B.refl > 0) B.refl = Math.max(0, B.refl - DT);
    else if (hp <= S.refl.at && !B.cdR && !B.cdM) {
      B.refl = P.filter((m) => !m.cpu).length >= 2 ? S.refl.t : S.refl.solo; B.cdR = S.refl.cd * cdX; B.rh = {}; B.sofa = 0; busy(B.refl);
      if (!kaiCut(st, B, 'refl')) line('reflect');
    }
    // 自我感動：施放後 win 秒內打凱哥的人中招；場上出現「存活隊員數」枚金幣
    if (B.aweT > 0) B.aweT = Math.max(0, B.aweT - DT);
    else if (!B.cdA && !B.cdM) {
      B.aweT = S.awe.win; B.cdA = S.awe.cd * cdX; B.aweL = 0; busy(S.awe.win);
      const W = FLOOR.x1 - FLOOR.x0;
      st.coins = P.map((_, i) => ({ x: Math.round(FLOOR.x0 + (i + 0.5) * W / P.length), z: Math.round(FLOOR.z0 + 48 + Math.random() * (FLOOR.z1 - FLOOR.z0 - 96)), life: S.awe.life }));
      ev(st, 'awe', B.x, B.y - 160, B.z); kaiCut(st, B, 'awe');
    }
    // 從容不迫：有人靠近就坐沙發，免疫傷害、每隔一段時間彈指震波（認真了、破綻、反射中不坐）
    if (B.sofa > 0) {
      B.sofa = Math.max(0, B.sofa - DT); B.vx = B.vz = 0;
      if ((B.wave -= DT) <= 0) {
        B.wave = S.sofa.every; ev(st, 'wave', B.x, B.y - 60, B.z);
        for (const t of st.fighters) if (foe(B, t) && alive(t) && circleHits(B.x, B.y - 75, B.z, S.sofa.r, t)) hitD(st, t, B, S.sofa.d, Math.sign(t.x - B.x) || 1);
      }
      return lock();
    }
    if (!st.rage && !(B.expo > 0) && !(B.refl > 0) && !B.cdS && !B.cdM && B.ground && B.atk <= 0 && !(B.sk > 0)
      && st.fighters.some((t) => foe(B, t) && alive(t) && Math.abs(t.x - B.x) < S.sofa.near && Math.abs(t.z - B.z) < 96)) {
      B.sofa = S.sofa.t; B.cdS = S.sofa.cd; B.wave = S.sofa.every; busy(S.sofa.t); ev(st, 'sofa', B.x, B.y - 60, B.z); kaiCut(st, B, 'sofa');
      return lock();
    }
    return inputs;
  }

  // 魔王戰開場：所有人不能動、計時都停；凱哥從右上方飛到場中央落地，之後倒數（喊數字的時間點由規則決定，房主、客戶端一致）
  function stepEntry(st, inputs) {
    const E = Q.BOSS.entry, B = st.fighters.find((f) => f.boss), el = E.fly + E.wait + E.count - st.intro, X = (FLOOR.x0 + FLOOR.x1) / 2, x0 = FLOOR.x1 + 160;
    for (const f of st.fighters) f.prev = inputs[f.slot] | 0;   // 開場中按的鍵不算「剛按下」，開打瞬間不會誤出招
    if (B && !B.ground) {
      const k = (el + DT) / E.fly > 1 - 1e-6 ? 1 : (el + DT) / E.fly;   // 最後一格浮點誤差：直接落地
      // 前半段：從右上方滑到場中央上空（緩進緩出）；後半段：從上空慢慢降下，越接近地面越慢
      const a = Math.min(1, k * 2), ea = a * a * (3 - 2 * a), u = Math.max(0, k * 2 - 1), hi = E.h * E.top;
      Object.assign(B, { x: x0 + (X - x0) * ea, y: k < 0.5 ? GY - E.h + (E.h - hi) * ea : GY - hi * (1 - u) * (1 - u), ground: k >= 1, vy: k < 1 ? 1 : 0 });
      if (k >= 1) ev(st, 'bossland', B.x, GY, B.z);
    }
    const c0 = E.fly + E.wait;
    for (let i = 0; i <= E.count; i++) if (!st.kart && el < c0 + i - 1e-9 && el + DT >= c0 + i - 1e-9) ev(st, 'count', X, GY - 300, ZC, E.count - i);   // 3、2、1，最後 0 = 開始
    if ((st.intro -= DT) <= 1e-6) st.intro = 0;
  }

  Q.step = (st, inputs) => {
    if (st.pop) return Q.pop.step(st, inputs);
    if (st.intro > 0) return stepEntry(st, inputs);
    if (st.kart) return st.over ? undefined : stepKart(st, inputs);
    if (st.frz > 0) {      // 必殺過場／命中動畫：所有人、飛行物、計時都停住（最後一擊的命中動畫也先播完才 GAME!）
      for (const f of st.fighters) f.prev = inputs[f.slot] | 0;   // 過場中按的鍵不算「剛按下」，結束後不會誤出招
      if ((st.frz -= DT) <= 1e-6) {
        st.frz = 0;
        const f = bySlot(st, st.frzBy);
        if (f && st.frzK === 'sp') ev(st, 'spgo', f.x, f.y - 80, f.z, f.c);
      }
      return;
    }
    if (st.over) { st.t += DT; for (const f of st.fighters) move(st, f); return; }   // GAME! 之後：只讓被打飛的人落地，不再收按鍵
    st.t += DT;
    for (const f of st.fighters) if (f.revT > 0 && (f.revT -= DT) <= 1e-6) {   // 復活羽毛
      const F = Q.ITEMS.feather;
      Object.assign(f, { revT: 0, out: false, gone: false, dmg: hpMax(f) * (1 - F.hp), inv: 2, kd: 0, down: 0, stun: 0, vx: 0, vy: 0, y: GY, ground: true });
      ev(st, 'revive', f.x, f.y - 80, f.z, f.slot);
    }
    if (st.coop) inputs = stepBoss(st, inputs);
    if (st.puz) { stepPuzzle(st); inputs = {}; }   // 解謎：大家站著看劇情，選項走 Q.puzChoose（不是按鍵）
    const fs = st.fighters;
    for (const f of fs) if (f.sky) {   // 戰勝自己：分身還有人站著 → 凱哥在空中觀戰（不能動、打不到、必殺不充能）；全倒就降落
      if (fs.some((c) => c.by === f.slot && !c.out) && !f.out) { Object.assign(f, { inv: 1, fly: GY - 320, x: 800, z: ZC, vx: 0, vz: 0, cd: SP.dark.cd }); inputs = { ...inputs, [f.slot]: 0 }; }
      else { f.sky = 0; f.fly = 0; f.inv = 0.5; ev(st, 'land', f.x, GY, f.z); }
    }
    for (const f of fs) if (!f.out) stepFighter(st, f, inputs[f.slot] | 0); else { f.vx *= f.ground ? 1 - 8 * DT : 1; move(st, f); }   // KO 的人倒地滑停
    stepZones(st);
    stepDrain(st);

    for (const f of fs) {
      if (!alive(f)) continue;
      const others = fs.filter((t) => t !== f && alive(t) && foe(f, t));
      if (f.atk > 0) attackHits(st, f, others);
      if (f.sk > 0) skillHits(st, f, others);
      if (f.sp > 0) specialHits(st, f, others);
    }

    st.projs = st.projs.filter((p) => {
      p.vy += p.g * DT; p.x += p.vx * DT; p.y += p.vy * DT; p.life -= DT;
      if (p.life <= 0 || p.y > GY) return false;   // 落地就消失
      const o = bySlot(st, p.o) || { slot: p.o };
      for (const t of fs) {
        if (t.slot === p.o || t.team === p.tm || !alive(t) || !circleHits(p.x, p.y, p.z, p.r, t)) continue;
        if (p.grp && t.pg === p.grp) return false;   // 同一把豆子已經打中這個人：其他顆碰到就消失
        if (hitD(st, t, o, p.d, Math.sign(p.vx) || 1, p.eff)) { if (p.grp) t.pg = p.grp; return false; }
      }
      return true;
    });

    const up = new Set(fs.filter((f) => !f.out || f.revT > 0).map((f) => f.team));   // 等復活的人也算還在
    if (!st.over && new Set(fs.map((f) => f.team)).size > 1 && up.size <= 1) {   // 只剩一隊（大亂鬥：一人）還站著
      const w = fs.find((f) => !f.out && f.of === undefined) || fs.find((f) => !f.out);   // 分身打贏也算召喚的人贏
      st.over = true; st.winner = w ? (w.by ?? w.slot) : -1; st.winTeam = w ? w.team : -1;
    }
  };

  // 合作關卡：玩家全部同一隊（team 0），對上最終魔王（team 1）。team = [{ slot, c, cpu, item }]
  Q.newCoop = (team) => {
    const B = Q.BOSS, n = team.length;
    const list = team.map((p, i) => ({ ...p, team: 0, spawn: [384 + i * 64, 64 + i * 96] }));   // 玩家排在左邊、前後錯開
    list.push({ slot: B.slot, c: Q.KAI, cpu: true, team: 1, hpMax: B.hp[n], boss: { ...B, dmgX: B.dmgX[n] }, spawn: [1184, ZC] });   // 血量、傷害倍率都依人數
    const st = Q.newGame(list); st.coop = 1;
    Object.assign(st.fighters[st.fighters.length - 1], { cdA: B.awe.first, cdS: 0, cdG: 0, cdR: 0 });   // 開場幾秒後才第一次自我感動
    return st;
  };
  // ===== 第一章敲門問答（對話劇情）：一個情境、四個選項，誰先選算誰的；答對 → kai（漩渦捲入）→ done 直接進下一章。房主算、客戶端收快照 =====
  // puz = { ids, i, ph: 'ask'|'show'|'kai', pick, by, used: [選過的錯誤選項], t, tries }
  const puzOf = (st) => Q.PUZZLES.find((p) => p.id === st.puz.ids[st.puz.i]);
  Q.puzOf = puzOf;
  Q.newPuzzle = (team, ids) => {
    const st = Q.newGame(team.map((p, i) => ({ ...p, team: 0, spawn: [416 + i * 96, 128 + i * 64] })));
    st.puz = { ids: ids || [Q.PUZZLES[0].id], i: 0, ph: 'ask', pick: -1, by: -1, used: [], who: [], t: 0, tries: 0 };
    return st;
  };
  // 12/7 使用者：多人時每個人都要輪到選一次（大家才看得到不同選項的反應）；答對的選項（社宅）要其他選項都選過才開
  // 輪流：這一輪選過的真人（P.who）要等所有真人都選過才能再選。回傳 '' = 可以選、'used' 選過了、'lock' 還沒開、'wait' 等別人
  const puzHumans = (st) => st.fighters.filter((m) => m.team === 0 && !m.cpu && !m.gone && !m.out && m.of === undefined).map((m) => m.slot);
  Q.puzCan = (st, slot, k) => {
    const P = st.puz, q = puzOf(st), who = P.who || [];
    if (P.used.includes(k)) return 'used';
    if (q.opts[k].ok && q.opts.some((o, j) => !o.ok && !P.used.includes(j))) return 'lock';
    const hum = puzHumans(st);
    return who.includes(slot) && !hum.every((s) => who.includes(s)) ? 'wait' : '';
  };
  Q.puzChoose = (st, slot, k) => {   // 回傳 true = 這次選擇算數（線上房主收到客戶端的選擇也走這裡驗證）
    const P = st.puz, f = bySlot(st, slot);
    if (!P || st.over || P.ph !== 'ask' || !f || f.out || f.team !== 0 || !Number.isInteger(k) || !puzOf(st).opts[k] || Q.puzCan(st, slot, k)) return false;
    const say = puzOf(st).opts[k].say, Z = Q.PZ, t = Array.isArray(say) ? say.length * Z.rant + Z.hold : Z.show;   // 多句台詞：一句一句講完才結束
    const hum = puzHumans(st), who = (P.who || []).filter((s) => hum.includes(s));
    Object.assign(P, { ph: 'show', pick: k, by: slot, t, t0: t, who: [...(hum.every((s) => who.includes(s)) ? [] : who), slot] });   // 全員都選過 → 新的一輪
    ev(st, 'pzpick', 800, GY - 200, ZC, { id: P.ids[P.i], k, by: slot });
    return true;
  };
  // 看完反應要有人點一下才往下走（12/7 使用者：自動跳回去來不及看圖）。台詞還沒講完就點 = 一次全部顯示，再點才繼續
  // 漩渦（kai）：神秘人一句一句講，點一下換下一句（12/10 使用者：自動講來不及看）；最後一句再點 → go，Q.PZ.kai 秒捲進隧道
  Q.puzNext = (st, slot) => {
    const P = st.puz, f = bySlot(st, slot);
    if (!P || st.over || !f || f.out || f.team !== 0) return false;
    if (P.ph === 'kai' && !P.go) { if ((P.li || 0) < [puzOf(st).kai].flat().length - 1) P.li = (P.li || 0) + 1; else P.go = 1; return true; }
    if (P.ph !== 'show') return false;
    if (P.t > 0.1) P.t = 0; else puzResolve(st);   // 0.1：快照四捨五入到 0.1，客戶端看到「點一下繼續」時房主可能還剩一點點
    return true;
  };
  function stepPuzzle(st) {
    const P = st.puz;
    if (st.over || P.ph === 'ask' || P.ph === 'kai' && !P.go) return;   // 神秘人講話中：等人點
    if (P.ph === 'show') { P.t = Math.max(0, P.t - DT); return; }   // 停在最後一句，等 puzNext
    if ((P.t -= DT) <= 1e-6) puzResolve(st);
  }
  function puzResolve(st) {
    const P = st.puz, Z = Q.PZ, q = puzOf(st);
    if (P.ph === 'show' && !q.opts[P.pick].ok) {   // 選錯：全隊扣血（不會扣到倒），這個選項變灰，重選
      for (const m of st.fighters) if (!m.out && m.team === 0) m.dmg = Math.min(hpMax(m) - 1, m.dmg + hpMax(m) * Z.bad);
      P.used.push(P.pick); P.tries++; Object.assign(P, { ph: 'ask', pick: -1 });
      ev(st, 'pzbad', 800, GY - 200, ZC, P.ids[P.i]);
      return;
    }
    if (P.ph === 'show' && q.kai) { Object.assign(P, { ph: 'kai', t: Z.kai, li: 0, go: 0 }); ev(st, 'pzok', 800, GY - 200, ZC, P.ids[P.i]); return; }
    if (P.ph === 'show') ev(st, 'pzok', 800, GY - 200, ZC, P.ids[P.i]);
    if (++P.i >= P.ids.length) { st.over = true; st.winner = P.by; st.winTeam = 0; Object.assign(P, { ph: 'done' }); return; }
    Object.assign(P, { ph: 'ask', pick: -1, by: -1, used: [], who: [] });
  }

  // ===== 章節接力：上一章的傷害帶進下一章（先回一點血；倒下的人半血歸隊）=====
  // sh = 卡丁車名次換到的魔王戰護盾（點數），一路帶到魔王戰才套用；中間的敲門關原封不動傳下去
  Q.carryOut = (st) => {
    if (st.pop) return Q.pop.carryOut(st);
    const fs = st.fighters.filter((f) => f.team === 0 && f.of === undefined && !f.gone);
    const out = Object.fromEntries(fs.map((f) => {
      const H = hpMax(f), d = f.out ? H * (1 - Q.CARRY.outHp) : f.dmg;
      return [f.slot, st.kart ? d : Math.max(0, d - H * Q.CARRY.heal)];   // 卡丁車不扣血也不回血
    }));
    out.sh = st.kart ? Object.fromEntries(fs.map((f) => [f.slot, Math.round(hpMax(f) * (Q.KART.bonus[f.place - 1] || 0))])) : { ...(st.sh || {}) };
    return out;
  };
  Q.newChapter = (team, ch, carry) => {
    const k = Q.CHAPTERS[ch].k;
    if (k === 'pop') return Object.assign(Q.pop.newGame(team, { story: true, carry }), { ch });
    const st = { puz: Q.newPuzzle, kart: Q.newKart, boss: Q.newCoop }[k](team);
    st.ch = ch;
    if (k === 'kart') { const E = Q.BOSS.entry; st.intro = E.fly + E.wait + E.count; st.ent = 1; }   // 開場字幕播完再倒數 3 秒（沿用魔王戰開場的時間表，沒有魔王就不飛）
    if (Q.CHAPTERS[ch].k === 'boss') {   // 魔王戰開場：凱哥先在右上方場外，stepEntry 讓他飛進來
      const E = Q.BOSS.entry, B = st.fighters.find((f) => f.boss);
      st.intro = E.fly + E.wait + E.count; st.ent = 1;
      Object.assign(B, { x: FLOOR.x1 + 160, y: GY - E.h, z: ZC, ground: false, vy: 1, face: -1 });
    }
    for (const f of st.fighters) if (f.team === 0 && carry && carry[f.slot] !== undefined) f.dmg = Math.min(hpMax(f) - 1, carry[f.slot]);
    st.sh = (carry && carry.sh) || {};
    if (k === 'boss') for (const f of st.fighters) if (f.team === 0 && st.sh[f.slot] > 0) f.shield = (f.shield || 0) + st.sh[f.slot];   // 卡丁車名次護盾（守護之盾寶物另外疊加）
    return st;
  };

  // ===== 第一章：稅務局卡丁車。平面座標 x、z（公尺），h = 車頭方向（0 = 往 +z，往左轉 h 變大：前進方向 = (sin h, cos h)），y = 跳台騰空高度 =====
  // 距離從第一圈起點算起。同一段街道在每圈各有自己的索引，第三圈的索引不含折返支線。
  const TK = Q.TRACK, KS = TK.scale;
  const sample = (controls) => {
    const pts = controls.map(([x,y,z]) => [x*KS,-y*KS,z*KS]), out = [];
    const cr = (a,b,c,d,t) => 0.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t*t*t);
    for (let i=0; i<pts.length-1; i++) {
      const a=pts[Math.max(0,i-1)], b=pts[i], c=pts[i+1], d=pts[Math.min(pts.length-1,i+2)];
      for (let k=0; k<8; k++) out.push(b.map((v,j) => cr(a[j],v,c[j],d[j],k/8)));
    }
    return [...out,pts.at(-1)];
  };
  const distance = (pts) => pts.slice(1).reduce((n,p,i) => n+Math.hypot(p[0]-pts[i][0],p[1]-pts[i][1]),0);
  const shared=sample(TK.shared), loop=sample(TK.loop), office=sample(TK.office);
  const oneLap=[...shared,...loop.slice(1)], L=distance(oneLap), sharedLength=distance(shared);
  const grid=loop.slice(-9,-1), S=[...grid];
  for (let lap=1; lap<Q.KART.laps; lap++) S.push(...oneLap.slice(0,-1));
  S.push(...shared,...office.slice(1));
  const cum=[-distance([...grid,shared[0]])];
  for (let i=1; i<S.length; i++) cum.push(cum[i-1]+Math.hypot(S[i][0]-S[i-1][0],S[i][1]-S[i-1][1]));
  const branch=(Q.KART.laps-1)*L+sharedLength;
  const TP=Q.trackPath={ S, cum, L, shared, loop, office, branch, finish:cum.at(-1) };
  const wrapA=(a) => Math.atan2(Math.sin(a),Math.cos(a));
  const clamp=(value,lo,hi) => Math.min(hi,Math.max(lo,value));
  const trackLap=(s) => clamp(Math.floor(s/L)+1,1,Q.KART.laps);
  Q.trackLap=trackLap;
  const lapDistance=(s) => s-(trackLap(s)-1)*L;
  const segmentAt=(s) => {
    let lo=0, hi=S.length-1;
    while (hi-lo>1) { const mid=(lo+hi)>>1; if (cum[mid]<=s) lo=mid; else hi=mid; }
    return lo;
  };
  function trackNear(x,z,ti) {
    const start=ti===undefined ? 0 : Math.max(0,ti-9), end=ti===undefined ? S.length-1 : Math.min(S.length-1,ti+10);
    let score=Infinity,result;
    for (let i=start; i<end; i++) {
      const [ax,az]=S[i], [bx,bz]=S[i+1], dx=bx-ax, dz=bz-az, len=cum[i+1]-cum[i];
      const fx=dx/len, fz=dz/len, px=x-ax, pz=z-az;
      const u=clamp(px*fx+pz*fz,0,len), d=(px-u*fx)**2+(pz-u*fz)**2;
      if (d<score-1e-8) {
        score=d; result={ i,s:cum[i]+u,lat:px*fz-pz*fx,fx,fz };
      }
    }
    return result;
  }
  Q.trackNear=trackNear;
  const trackPt=(s,lat=0) => {
    const i=segmentAt(s), a=S[i], b=S[i+1], len=cum[i+1]-cum[i];
    const dx=b[0]-a[0], dz=b[1]-a[1], u=clamp((s-cum[i])/len,0,1);
    return { x:a[0]+dx*u+dz/len*lat, z:a[1]+dz*u-dx/len*lat, y:a[2]+(b[2]-a[2])*u, h:Math.atan2(dx,dz), i };
  };
  Q.trackPt=trackPt;
  Q.trackHgt=(s) => trackPt(s).y;
  const hill=(s) => {
    const h=Q.trackHgt(s), delta=3, a=Q.trackHgt(s-delta), b=Q.trackHgt(s+delta);
    return [h,(b-a)/(2*delta),(a+b-2*h)/(delta*delta)];
  };
  const rampH=(s,lat) => {
    if (Math.abs(lat)>=TK.w/2 || s>=branch) return 0;
    for (const r of TK.ramps) { const d=r.at*L-lapDistance(s); if (d>0 && d<r.len) return r.h*(1-d/r.len)**1.8; }
    return 0;
  };
  Q.rampH=rampH;
  const UP=TK.underpass;
  const positionOnStraight=(path,y) => {
    const z=-y*KS;
    const first=path.findLastIndex((p,i) => i+1<path.length && p[0]===0 && path[i+1][0]===0 && p[1]>=z && path[i+1][1]<=z);
    return distance(path.slice(0,first+1))+path[first][1]-z;
  };
  const tunnelStart=positionOnStraight(shared,UP.approach), tunnelEnd=positionOnStraight(shared,UP.daylight);
  const roofStart=positionOnStraight(shared,UP.entry), roofEnd=positionOnStraight(shared,UP.exit);
  const mergeStart=positionOnStraight(shared,UP.mergeStart), mergeEnd=positionOnStraight(shared,UP.mergeEnd);
  const shutterFront=(-TK.shutter.y+TK.shutter.depth/2)*KS+Q.KART.r;
  const shutterHalf=TK.shutter.half*KS+Q.KART.r;
  const dividerStart=positionOnStraight(shared,UP.dividerStart), dividerEnd=positionOnStraight(shared,UP.dividerEnd);
  const tunnelWall=TK.tunnelEdge*KS-Q.KART.r, dR=(-TK.dividerX-TK.dividerHalf)*KS, dL=(-TK.dividerX+TK.dividerHalf)*KS;
  const under=(s,m=0) => lapDistance(s)>=tunnelStart-m && lapDistance(s)<=tunnelEnd+m;
  const covered=(s) => lapDistance(s)>=roofStart && lapDistance(s)<=roofEnd;
  const officeStart=branch+positionOnStraight(office,TK.officeEntry);
  Q.kartZone=(s) => s>=officeStart ? 'office' : covered(s) ? 'tunnel' : 'street';
  Q.kartWeather=(s) => {
    if (s>=officeStart) return 'office';
    if (covered(s)) return 'tunnel';
    const ls=lapDistance(s), WZ=TK.weatherZones;
    if (!WZ) return 'sunny';
    if (ls>=WZ.snow.from && ls<WZ.snow.to) return 'snow';
    if (ls>=WZ.storm.from && ls<WZ.storm.to) return 'storm';
    if (ls>=WZ.overcast.from && ls<WZ.overcast.to) return 'overcast';
    return 'sunny';
  };
  const divider=(s) => s<branch && lapDistance(s)>=dividerStart && lapDistance(s)<=dividerEnd;
  const inArcade=() => 0;
  Q.inArcade=inArcade;
  // 真跨草地捷徑幾何與投影（僅混亂版 st.cx 啟用；單一真實來源供 main.js 小地圖、world3d 護欄開口、kart-alive 3D 路面共用）
  const SC_DEF=TK.shortcut;
  const KSC=Q.kartShortcut=(() => {
    if (!SC_DEF) return null;
    const edgeLat=TK.w/2-0.4;
    const A=trackPt(SC_DEF.s1,SC_DEF.side1*edgeLat), B=trackPt(SC_DEF.s2,SC_DEF.side2*edgeLat);
    const dx=B.x-A.x, dz=B.z-A.z, len=Math.hypot(dx,dz), fx=dx/len, fz=dz/len, hw=SC_DEF.w/2, h=Math.atan2(dx,dz);
    const proj=(x,z) => { const px=x-A.x, pz=z-A.z; return { u:px*fx+pz*fz, lat:px*fz-pz*fx }; };
    const at=(u,lat=0) => {
      const t=clamp(u/len,0,1);
      return { x:A.x+dx*t+fz*lat, z:A.z+dz*t-fx*lat, y:A.y+(B.y-A.y)*t, h };
    };
    const gap=(s,lat) => {
      if (s>=branch) return 0;
      const ls=lapDistance(s), sg=Math.sign(lat);
      if (sg===SC_DEF.side1 && Math.abs(ls-SC_DEF.s1)<=SC_DEF.entryHalf) return 1;
      if (sg===SC_DEF.side2 && Math.abs(ls-SC_DEF.s2)<=SC_DEF.exitHalf) return 1;
      return 0;
    };
    return { ...SC_DEF, A, B, dx, dz, len, fx, fz, hw, h, proj, at, gap };
  })();
  const wallAt=(s) => {
    if (s>=officeStart) return TK.officeEdge*KS-Q.KART.r;
    const local=lapDistance(s);
    if (local<tunnelStart || local>=mergeEnd) return TK.roadEdge*KS-Q.KART.r;
    const taper=clamp((local-mergeStart)/(mergeEnd-mergeStart),0,1);
    return tunnelWall-(TK.tunnelEdge-TK.roadEdge)*KS*taper;
  };
  const UND=Q.kartUnder={s0:tunnelStart,s1:tunnelEnd,roofStart,roofEnd,dividerStart,dividerEnd,split:sharedLength,lo:dR-Q.KART.r,hi:dL+Q.KART.r,inner:tunnelWall,under,wallAt,divider};
  const BOXES=TK.boxes.flatMap((b) => TK.boxLat.map((lat) => trackPt(b.at*L,lat)));
  Q.kartBoxes=BOXES;
  Q.kartChaseEye = (f, heading, back, lift, air) => {
    const desiredX=f.x-Math.sin(heading)*back, desiredZ=f.z-Math.cos(heading)*back;
    if (f.sc) return { x:desiredX, y:f.y+lift, z:desiredZ, s:f.prog };
    const near=trackNear(desiredX,desiredZ,f.ti), margin=wallAt(near.s)-.64;
    const lane=clamp(near.lat,-margin,margin), eye=trackPt(near.s,lane);
    const floor=eye.y+rampH(near.s,lane);
    const nominal=Math.max(f.gy-1.35,Q.trackHgt(f.prog-back))+(f.y-f.gy)*(.6+.35*air)+lift;
    const ceiling=covered(near.s) ? (UP.ceiling-.29)*KS : Infinity;
    return {...eye,y:clamp(nominal,floor+1.0,ceiling),s:near.s};
  };
  // 拿道具：名次越後面，odds 越偏向最後一名那欄
  const rollItem = (rank, n, st) => {
    const u = n > 1 ? (rank - 1) / (n - 1) : 0, E = Object.entries(Q.KITEMS), w = E.map(([, I]) => I.odds[0] * (1 - u) + I.odds[1] * u);
    let r = (st.cx ? Q.chaos.rand(st) : Math.random()) * w.reduce((a, b) => a + b, 0);   // 混亂版走局內種子，可重現
    for (let i = 0; i < E.length; i++) if ((r -= w[i]) < 0) return E[i][0];
    return E[0][0];
  };
  // 被香蕉皮或罰單打中：有護身公文就擋掉，不然打轉（不能操作、掉速）
  const kHit = (st, f) => {
    if (f.kinv > 0 || f.khov > 0) return;   // 個人技：酒駕無敵、飛天特斯拉不會被打中
    if (f.ksh > 0) { f.ksh = 0; ev(st, 'kblock', f.x, f.y, f.z, f.slot); return; }
    Object.assign(f, { spin: Q.KART.spin * (st.cx ? Q.chaos.car(st, f).spinX : 1), v: f.v * 0.3, dr: 0, dc: 0, boost: 0 }); ev(st, 'khit', f.x, f.y, f.z, f.slot);
  };
  Q.kHit = kHit;
  function useItem(st, f) {
    const KC = Q.KART, fx = Math.sin(f.h), fz = Math.cos(f.h), k = f.it; f.it = '';
    if (k === 'peel') { st.kp.push({ x: f.x - fx * 2.6, y: f.gy, z: f.z - fz * 2.6, arm: st.t + 0.4 }); if (st.kp.length > KC.peel.max) st.kp.shift(); }
    else if (k === 'ticket') { const tg = st.fighters.find((t) => t.rank === f.rank - 1 && !t.gone); st.kt.push({ x: f.x + fx * 2, y: f.y + 1, z: f.z + fz * 2, h: f.h, tg: tg ? tg.slot : -1, o: f.slot, life: KC.ticket.life }); }
    else if (k === 'coffee') { f.boost = Math.max(f.boost, KC.coffee); ev(st, 'kboost', f.x, f.y, f.z, f.slot); return; }
    else if (k === 'shield') f.ksh = KC.shield;
    else if (k === 'meat') return Q.chaos.throwMeat(st, f);
    ev(st, 'kuse', f.x, f.y, f.z, f.slot);
  }
  // team = 玩家隊（[{ slot, c, cpu, item }]）；沒被選的角色（不含凱哥）補成電腦對手到 KART.n 台，對手排在前面
  Q.newKart = (team) => {
    const KC = Q.KART, used = new Set(team.map((p) => p.c)), free = Q.CAST.filter((c) => !used.has(c) && c !== Q.KAI);
    const rivals = free.slice(0, Math.max(0, KC.n - team.length)).map((c, i) => ({ slot: 4 + i, c, cpu: true, team: 1 }));
    const list = [...rivals, ...team.map((p) => ({ ...p, team: 0 }))];
    const fighters = list.map((p, i) => {
      const back = 6 + Math.floor(i / 2) * 7, side = i % 2 ? -2.6 : 2.6;
      const q=trackPt(-back,side);
      return { slot: p.slot, c: p.c, cpu: !!p.cpu, team: p.team, item: p.item, x:q.x,y:q.y,gy:q.y,z:q.z,vy:0,h:q.h,v:0,prog:-back,ti:q.i,
        dr: 0, dc: 0, boost: 0, place: 0, rank: i + 1, fin: 0, dmg: 0, out: false, wall: 0, it: '', n: 0, nb: 0, spin: 0, ksh: 0, kx: 0, kz: 0 };
    });
    return { t: 0, over: false, winner: -1, winTeam: -1, events: [], projs: [], zones: [], kart: 1, done: 0, fighters, kb: BOXES.map(() => 0), kp: [], kt: [] };
  };
  function stepKart(st, inputs) {
    const KC = Q.KART, TK = Q.TRACK, HW = TK.w / 2, fs = st.fighters, NI = KC.nitro;
    st.t += DT;
    for (const f of fs) {
      if (f.gone || f.fin) continue;   // 斷線或抵達紅門的車停在原地。
      for (const k of ['spin', 'ksh', 'boost', 'wall']) if (f[k] > 0) f[k] = Math.max(0, f[k] - DT);
      if (st.t < f.stopUntil) {
        f.v = f.kx = f.kz = f.boost = 0;
        f.prev = inputs[f.slot] | 0;
        continue;
      }
      let inp = f.spin > 0 ? 0 : inputs[f.slot] | 0;   // 打轉中不能操作
      const cm = st.cx ? Q.chaos.car(st, f) : null;   // 混亂版：載具倍率、暴衝／攔停／被食物拉走先改按鍵
      if (st.cx && Q.kpow) inp = Q.kpow.input(st, f, inp);   // 個人技（kart-powers.js）：技能鍵、AI 代跑、超速審件接管方向盤；放在混亂版前面，警察攔車、山豬吃東西照樣停得住
      if (cm) inp = Q.chaos.input(st, f, inp);
      const press = inp & ~(f.prev | 0); f.prev = inp;
      const n0 = f.sc && KSC ? { s:f.prog, lat:0, fx:KSC.fx, fz:KSC.fz, i:f.ti } : trackNear(f.x, f.z, f.ti);
      const [h0, k0, c0] = f.sc ? [f.gy, 0, 0] : hill(n0.s), g0 = f.sc ? f.gy : h0 + rampH(n0.s, n0.lat), air = !!f.fly;   // fly：騰空中（1 = 衝過坡頂、2 = 跳台）
      const steer = (inp & K.L ? 1 : 0) - (inp & K.R ? 1 : 0);
      const tuning = f.cpu ? KC : KC.driver;
      const steerStep = (steer ? tuning.steerR : tuning.steerReturn ?? tuning.steerR) * DT;
      f.sw = (f.sw || 0) + clamp(steer - (f.sw || 0), -steerStep, steerStep);
      // 甩尾：按住甩尾鍵＋轉向就開始甩，方向鎖住；放開時甩夠久就加速。甩尾中氮氣漲得快
      if (inp & K.J && (steer || f.dr) && f.v > KC.driftMin && !air) { if (!f.dr) { f.dr = steer; ev(st, 'kdrift', f.x, f.y, f.z, f.slot); } f.dc += DT; }
      else { if (f.dr && f.dc >= KC.driftCharge) { f.boost = Math.max(f.boost, KC.driftBoost); ev(st, 'kboost', f.x, f.y, f.z, f.slot); } f.dr = 0; f.dc = 0; }
      if (f.nb < NI.max && (!cm || cm.v === 'nitro')) { f.n += (NI.fill + (f.dr ? NI.drift : 0)) * DT; if (f.n >= 1) { f.n = 0; f.nb++; } }
      if (press & K.V && f.nb > 0) { f.nb--; f.boost = Math.max(f.boost, NI.t); ev(st, 'kboost', f.x, f.y, f.z, f.slot); }   // 加速鍵
      if (press & K.A && f.it) useItem(st, f);                                                                                // 道具鍵
      const sv = Math.abs(f.v), fast = clamp((sv - KC.vmax * .5) / (KC.vmax * .5), 0, 1);
      const wm = st.cx && Q.chaos.weatherMod ? Q.chaos.weatherMod(st, f) : null;
      const grip = (f.cpu || f.dr ? 1 : 1 - (1 - tuning.turnFast) * fast) * (wm ? wm.grip : 1);
      const turn = tuning.turn * (cm ? cm.turn : 1) * Math.min(1, sv / tuning.turnV) * grip * (air ? (f.fly === 2 ? KC.airTurn : 0.4) : 1) * (f.v < 0 ? -1 : 1);
      f.h = wrapA(f.h + turn * DT * (f.dr ? f.dr * KC.driftX * (steer === f.dr ? 1.2 : steer ? 0.6 : 0.9) : f.sw));
      // 重力沿車頭投影。坡面改變能維持的極速，重力影響加速度，限制在最弱載具仍能起步的範圍。
      const grade = air ? 0 : k0 * Math.cos(f.h - Math.atan2(n0.fx, n0.fz));
      const gravity = clamp(grade * KC.slopeG, -5.6, 5.6);
      const gap0 = st.cx && KSC && !f.sc ? KSC.gap(n0.s, n0.lat) : 0;
      const off = !f.sc && !gap0 && Math.abs(n0.lat) > HW && !under(n0.s);
      const pw = st.cx && Q.kpow ? Math.max(0.25, 1 + 0.125 * Q.kpow.cells(st, f)) : 1;   // 個人技的格數照這台載具的極速比例加減
      const vmax = KC.vmax * ((cm ? cm.vmax : 1) * (off ? (cm ? cm.offX : KC.offX) : 1) * pw * (wm ? wm.vmax : 1) + (f.fly === 2 ? KC.flyAdd : f.boost > 0 ? KC.boostAdd : 0)) * (1 - gravity * 0.04);
      const fric = off ? KC.offDec : KC.coast;
      if (f.spin > 0) f.v -= Math.sign(f.v) * Math.min(sv, 20 * DT);
      else if (inp & K.D) {   // 倒車鍵（12/11：按住就好）：往前開時先煞停，停了繼續按住就倒退
        f.boost = 0;
        if (f.v > 0) f.v = Math.max(0, f.v - KC.brake * DT);
        else f.v = Math.max(-KC.rev * (off ? KC.offX : 1), f.v - KC.revAcc * DT);
      } else if (inp & K.U || f.boost > 0) {   // 油門（加速中不踩也會往前衝）
        if (f.v < 0) f.v += KC.brake * DT;   // 倒退中踩油門：先煞，可以直接越過 0 往前（停在上坡不會被坡度每格拉回負的卡死）
        else if (f.v < vmax) f.v = Math.min(vmax, f.v + KC.acc * (cm ? cm.acc : 1) * DT * (f.boost > 0 ? 3 : 1));
        else f.v = Math.max(vmax, f.v - (off ? KC.offDec : KC.drag) * DT);
      } else {
        // 滾動阻力在低速時衰減，讓鬆油門的車在斜坡自然停下再滑回去，平地仍能完全停穩。
        const drag = sv > vmax ? Math.max(fric, KC.drag) : Math.abs(grade) > 0.01 ? Math.min(fric, sv * 0.8) : fric;
        f.v -= Math.sign(f.v) * Math.min(sv, drag * DT);
      }
      if (!air && !(inp & K.D) && Math.abs(grade) > 0.01) {
        f.v = Math.max(-KC.rev, f.v - gravity * DT);
        if (gravity < 0 && f.v > vmax) f.v = Math.max(vmax, f.v + gravity * DT);
      }
      f.x += (Math.sin(f.h) * f.v + f.kx) * DT; f.z += (Math.cos(f.h) * f.v + f.kz) * DT;
      // 前兩圈的閘門封住直行支線，左轉折返仍可通行。
      if (trackLap(n0.s)<KC.laps && f.z<shutterFront && f.z>shutterFront-3 && Math.abs(f.x)<shutterHalf) {
        f.z=shutterFront;
        f.kz=0;
        if (!(f.wall>0) && Math.cos(f.h)*f.v< -2) { f.v*=.6; f.wall=.4; ev(st,'kwall',f.x,f.y,f.z,f.slot); }
      }
      const kd = Math.max(0, 1 - KC.knock * DT); f.kx *= kd; f.kz *= kd;
      // 真跨草地捷徑：進入 / 通行 / 出口匯回主賽道（僅混亂版 st.cx 啟用，第 3 圈不跳過 office 支線）
      if (st.cx && KSC) {
        if (!f.sc && f.prog < branch) {
          const sp = KSC.proj(f.x, f.z), ls0 = lapDistance(n0.s);
          if (Math.abs(ls0 - KSC.s1) <= KSC.entryHalf && sp.u >= -2.5 && sp.u <= 18 && Math.abs(sp.lat) <= KSC.hw + 1.4 && (Math.abs(trackNear(f.x, f.z, f.ti).lat) > HW || sp.u > 2.2)) {
            f.sc = 1; f.scLap = trackLap(n0.s);
            ev(st, 'kshortcut', f.x, f.y, f.z, f.slot);
          }
        }
        if (f.sc) {
          const sp = KSC.proj(f.x, f.z), lim = KSC.hw - KC.r;
          if (sp.u >= KSC.len - 1.5) {
            const hint = segmentAt((f.scLap - 1) * L + KSC.s2);
            const ne = trackNear(f.x, f.z, hint);
            f.sc = 0; f.ti = ne.i; f.prog = ne.s; f.y = f.gy = hill(ne.s)[0]; f.vy = 0; f.fly = 0;
            f.boost = Math.max(f.boost, 0.65); ev(st, 'kboost', f.x, f.y, f.z, f.slot);
          } else if (sp.u < -3.5) {
            const hint = segmentAt((f.scLap - 1) * L + KSC.s1);
            const ne = trackNear(f.x, f.z, hint);
            f.sc = 0; f.ti = ne.i; f.prog = ne.s; f.y = f.gy = hill(ne.s)[0]; f.vy = 0; f.fly = 0;
          } else {
            if (Math.abs(sp.lat) > lim) {
              const pClamp = Math.sign(sp.lat) * lim;
              f.x -= KSC.fz * (sp.lat - pClamp); f.z += KSC.fx * (sp.lat - pClamp);
              f.kx = f.kz = 0; f.v *= 1 - 0.8 * DT;
            }
            const tSc = clamp(sp.u / KSC.len, 0, 1);
            const ySc = KSC.A.y + (KSC.B.y - KSC.A.y) * tSc;
            if (air) { f.vy -= KC.g * DT; f.y += f.vy * DT; if (f.y <= ySc) { f.y = ySc; f.vy = 0; f.fly = 0; ev(st, 'kland', f.x, f.y, f.z, f.slot); } }
            else f.y = ySc;
            f.gy = ySc;
            f.prog = (f.scLap - 1) * L + KSC.s1 + (KSC.s2 - KSC.s1) * tSc;
            continue;
          }
        }
      }
      let n = trackNear(f.x, f.z, f.ti);
      if (n.s===cum[0]) {
        const [x,z]=S[0], behind=(f.x-x)*n.fx+(f.z-z)*n.fz;
        if (behind<0) {
          f.x-=behind*n.fx; f.z-=behind*n.fz; f.kx=f.kz=0;
          if ((Math.sin(f.h)*n.fx+Math.cos(f.h)*n.fz)*f.v<0) f.v=0;
          n=trackNear(f.x,f.z,f.ti);
        }
      }
      const g1 = hill(n.s)[0] + rampH(n.s, n.lat), va = f.v * (Math.sin(f.h) * n0.fx + Math.cos(f.h) * n0.fz);   // va：沿著路的速度
      if (air) {
        f.vy -= (f.fly === 2 ? KC.airG : KC.g) * DT; f.y += f.vy * DT;
        if (f.y <= g1) {
          if (f.fly === 2) { f.boost = Math.max(f.boost, KC.landBoost); ev(st, 'kboost', f.x, f.y, f.z, f.slot); }   // 跳台落地：送一小段加速
          f.y = g1; f.vy = 0; f.fly = 0; ev(st, 'kland', f.x, f.y, f.z, f.slot);
        }
      }
      else if (va * va * c0 < -KC.g) { f.vy = va * k0; f.y = g0; f.fly = 1; ev(st, 'kjump', f.x, f.y, f.z, f.slot); }   // 衝太快過坡頂：路面往下彎得比重力快，車子飛起來
      else f.y = g1;
      f.gy = g1;
      // 撞牆（地下道裡是擋土牆、分隔島）：推回、掉速（混亂版捷徑出入口側邊開放，不擋車）
      const scOpen = st.cx && KSC ? KSC.gap(n.s, n.lat) : 0;
      const wl = wallAt(n.s) + (scOpen ? 6.5 : 0), mid = (UND.lo + UND.hi) / 2;
      const push = Math.abs(n.lat) > wl ? (Math.abs(n.lat) - wl) * Math.sign(n.lat)
        : divider(n.s) && n.lat > UND.lo && n.lat < UND.hi ? n.lat - (n0.lat <= mid ? UND.lo : UND.hi) : 0;   // 分隔島：從哪邊來就推回哪邊
      if (push) {
        const into = Math.sign(push) * ((Math.sin(f.h) * f.v + f.kx) * n.fz - (Math.cos(f.h) * f.v + f.kz) * n.fx);   // 往牆裡衝的速度
        f.x -= n.fz * push; f.z += n.fx * push; f.kx = f.kz = 0;
        if ((inp & K.U) && !f.cpu && !air && !f.dr && f.v > 0 && into > 1) {
          const forwardAngle = wrapA(Math.atan2(n.fx, n.fz) - f.h);
          if (Math.abs(forwardAngle) <= Math.PI / 2) f.h = wrapA(f.h + clamp(forwardAngle, -tuning.wallAlign * DT, tuning.wallAlign * DT));
        }
        if (into > 2 && !(f.wall > 0)) { f.v *= 0.6; f.wall = 0.4; ev(st, 'kwall', f.x, f.y, f.z, f.slot); }   // 正面撞上才掉速
        else f.v *= 1 - 0.8 * DT;                                                                              // 貼著牆擦過去：一點點摩擦
      }
      // 加速板、跳台：往前開、中心線路程跨過該點才算（倒車經過不算）
      const s0=n0.s, s1=n.s;
      const crossed=(at) => {
        const mark=(trackLap(s1)-1)*TP.L+at*TP.L;
        return s1<branch && s0<mark && mark<=s1;
      };
      for (const p of TK.pads) if (crossed(p.at) && Math.abs(n.lat - p.lat) < p.w / 2) { f.boost = Math.max(f.boost, KC.padBoost); ev(st, 'kboost', f.x, f.y, f.z, f.slot); }
      for (const r of TK.ramps) if (crossed(r.at) && !air && Math.abs(n.lat) < HW) {   // 衝出跳台頂：越快飛越高
        f.y = hill(n.s)[0] + r.h; f.vy = KC.jump + Math.max(0, va) * KC.jumpK; f.fly = 2; ev(st, 'kjump', f.x, f.y, f.z, f.slot);
      }
      // 道具箱：吃到就拿一個（手上已經有就只打掉箱子）；香蕉皮：踩到打轉
      BOXES.forEach((b, j) => {
        if (st.kb[j] > 0 || (b.x - f.x) ** 2 + (b.z - f.z) ** 2 > KC.box.r ** 2 || f.y - b.y > 2) return;
        st.kb[j] = KC.box.respawn;
        if (!f.it) { f.it = rollItem(f.rank, fs.length, st); ev(st, 'kitem', f.x, f.y, f.z, f.slot); }
      });
      st.kp = st.kp.filter((p) => { if (st.t < p.arm || (p.x - f.x) ** 2 + (p.z - f.z) ** 2 > KC.peel.r ** 2 || f.y - p.y > 1) return true; kHit(st, f); return false; });
      f.prog = n.s; f.ti = n.i;
      if (f.prog >= TP.finish - 1e-6) {
        const stop=trackPt(TP.finish,clamp(n.lat,-1.9,1.9));
        Object.assign(f,{x:stop.x,z:stop.z,y:stop.y,gy:stop.y,h:stop.h,v:0,kx:0,kz:0,prog:TP.finish});
        f.fin=st.t; f.place=++st.done; ev(st,'kfin',f.x,f.y,f.z,f.slot);
      }
    }
    st.kb = st.kb.map((t) => Math.max(0, t - DT));
    st.kt = st.kt.filter((t) => {   // 罰單：追著目標飛（沒有目標就直直飛），打中或時間到就消失
      const g = fs.find((f) => f.slot === t.tg && !f.gone), TV = KC.ticket.v;
      if (g) { const a = Math.atan2(g.x - t.x, g.z - t.z); t.h += Math.max(-6 * DT, Math.min(6 * DT, wrapA(a - t.h))); t.y += (g.y + 1 - t.y) * Math.min(1, 4 * DT); }
      t.x += Math.sin(t.h) * TV * DT; t.z += Math.cos(t.h) * TV * DT; t.life -= DT;
      const hit = fs.find((f) => f.slot !== t.o && !f.gone && (f.x - t.x) ** 2 + (f.z - t.z) ** 2 < KC.ticket.r ** 2 && Math.abs(f.y + 1 - t.y) < 2);
      if (hit) kHit(st, hit);
      return !hit && t.life > 0;
    });
    if (st.cx) Q.chaos.step(st, inputs);   // 混亂版：事件、食物、體力、導演（房主權威）
    if (st.cx && Q.kpow) Q.kpow.step(st);    // 個人技：計時、豆花、補件章
    for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) {   // 車子互撞：推開，再依相對速度彈開（從後面撞的掉速比較多）
      const a = fs[i], b = fs[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), m = 2 * KC.r;
      if (a.gone || b.gone || a.fin || b.fin || st.t < a.stopUntil || st.t < b.stopUntil || !(d > 0 && d < m) || Math.abs(a.y - b.y) > 1) continue;
      const nx = dx / d, nz = dz / d, k = (m - d) / 2;
      for (const [f,sign] of [[a,-1],[b,1]]) {
        const n=trackNear(f.x+nx*k*sign,f.z+nz*k*sign,f.ti), wall=wallAt(n.s);
        const lat=clamp(n.lat,-wall,wall);
        const lane=divider(n.s) && lat>UND.lo && lat<UND.hi
          ? (trackNear(f.x,f.z,f.ti).lat <= (UND.lo+UND.hi)/2 ? UND.lo : UND.hi) : lat;
        const q=trackPt(n.s,lane);
        const above=Math.max(0,f.y-f.gy);
        Object.assign(f,{x:q.x,z:q.z,gy:q.y+rampH(n.s,lane),prog:n.s,ti:q.i});
        f.y=f.gy+above;
      }
      if (st.cx && Q.kpow && Q.kpow.ram(st, a, b, nx, nz)) continue;   // 酒駕上路：撞飛對方、自己不掉速
      const va = (Math.sin(a.h) * a.v + a.kx) * nx + (Math.cos(a.h) * a.v + a.kz) * nz, vb = (Math.sin(b.h) * b.v + b.kx) * nx + (Math.cos(b.h) * b.v + b.kz) * nz, c = va - vb;
      if (c <= 0) continue;   // 已經在分開
      const J = (c + KC.bump) / 2, ma = st.cx ? Q.chaos.car(st, a).mass : 1, mb = st.cx ? Q.chaos.car(st, b).mass : 1, ja = J * 2 * mb / (ma + mb), jb = J * 2 * ma / (ma + mb);   // 混亂版：重的車撞不開
      a.kx -= nx * ja; a.kz -= nz * ja; b.kx += nx * jb; b.kz += nz * jb;
      if (va > 0) a.v -= Math.min(Math.abs(a.v), c * 0.4) * Math.sign(a.v); if (vb < 0) b.v -= Math.min(Math.abs(b.v), c * 0.4) * Math.sign(b.v);
      if (c > 2) { ev(st, 'kbump', (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, a.slot); ev(st, 'kbump', (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, b.slot); }
    }
    const order = [...fs].sort((a, b) => (a.fin && b.fin ? a.place - b.place : a.fin ? -1 : b.fin ? 1 : b.prog - a.prog));
    order.forEach((f, i) => { f.rank = i + 1; });
    const mine = fs.filter((f) => f.team === 0 && !f.gone);
    if (st.done && !st.endT) st.endT = st.t + KC.timeout;   // 第一台跑完後最多再等 timeout 秒
    if (st.endT && (st.cx ? fs : mine).every((f) => f.gone || f.fin)) st.endT = Math.min(st.endT, st.t + KC.over);   // 獨立賽保留觀戰時間，劇情仍在自己隊跑完後快收
    if (st.endT && st.t >= st.endT) {   // 結束：還沒跑完的照目前名次排
      for (const f of order) if (!f.fin) f.place = ++st.done;
      st.over = true; st.winTeam = 0; st.winner = order[0].slot;
    }
  }
  // 斷線玩家：直接退場
  Q.removeSlot = (st, slot) => {
    if (st.pop) return Q.pop.remove(st, slot);
    const f = st.fighters.find((x) => x.slot === slot);
    if (f && !f.out) { f.out = true; f.gone = true; f.outT = st.t; ev(st, 'leave', 800, 450, ZC, slot); }
  };

  // 排名：勝者第一，其餘依淘汰時間由晚到早
  Q.ranking = (st) => st.fighters.filter((f) => f.of === undefined).sort((a, b) =>
    (b.slot === st.winner) - (a.slot === st.winner) || (a.out - b.out) || (b.outT - a.outT));

  Q.isFinishedBrawl = (st) => !!(st?.over && !st.coop && !st.kart && !st.puz && !st.pop && st.ch === undefined);
  // 大亂鬥有真人勝出才開放挑寶。
  Q.canClaimMatchLoot = (st) => Q.isFinishedBrawl(st) && st.winner >= 0 &&
    st.fighters.some((f) => f.slot === st.winner && f.of === undefined && !f.cpu && !f.gone);

  // 傳給線上客戶端的快照（去掉只有房主需要的欄位，數字四捨五入）
  const HOST_ONLY = new Set(['tm', 'hit', 'prev', 'events', 'stage', 'd', 'eff', 'cbD', 'cbT', 'grp', 'pg', 'cc', 'jn', 'dodged', 'sf', 'pull', 'peT', 'rh', 'hovUsed', 'aweL', 'wave', 'cdS', 'cdA', 'cdG', 'cdR', 'cdM', 'seen', 'bad', 'rs', 'clog', 'ccd', 'caff', 'chains', 'gl', 'cprev', 'stk', 'gcdT', 'kprev', 'jq', 'szcd', 'wcd', 'slp', 'boltNext']);   // 後十三個：混亂版導演與天氣內部狀態
  Q.snapshot = (st) => {
    const precision = st?.pop ? 1000 : 10;
    return JSON.stringify(st, (k, v) =>
      HOST_ONLY.has(k) || st?.pop && k === 'seed' ? undefined : typeof v === 'number' ? Math.round(v * precision) / precision : v);
  };
})(window.Q);
