// kart-chaos.js — 玩命關頭混亂版（第一階段實驗，網址 ?chaos=1）：載具、事件、導演。
// 規則依 docs/DESIGN_CHARTER.md。只在房主／本機跑；客戶端只畫快照。劇情章節不呼叫 init，維持經典規則。
window.Q = window.Q || {};
(function (Q) {
  const K = Q.K, DT = Q.DT;

  // 載具：數值是對 Q.KART 的倍率；v＝加速鍵行為（nitro 氮氣、sprint 衝刺、tame 野性／收韁）
  Q.VEHICLES = {
    kart: { n: '普通卡丁車', ic: '🏎️', vmax: 1, acc: 1, turn: 1, offX: 0.55, mass: 1, spinX: 1, v: 'nitro',
      strong: '均衡、有氮氣', weak: '出路面掉速多', counter: '臨檢最容易被攔', road: '長直線' },
    walker: { n: '步輪車', ic: '🦶', vmax: 1, acc: 1.5, turn: 1.25, offX: 0.85, mass: 0.8, spinX: 0.5, v: 'sprint',
      sta: { max: 100, drain: 15, regen: 30, pant: 2.2, sprint: 35 },
      strong: '起步快、彎道靈活、草地不太掉速、打轉恢復快', weak: '沒有氮氣；踩太快體力掉得兇，用完會喘', counter: '長直線被甩開；山豬撞得飛', road: '連續彎、地下道' },
    boar: { n: '山豬', ic: '🐗', vmax: 1.04, acc: 0.8, turn: 0.85, offX: 0.95, mass: 1.8, spinX: 0.8, v: 'tame',
      lure: { r: 14, eat: 0.6, boost: 1.2 }, bolt: { t: 1.2, x: 1.3 },
      strong: '極速高、很重撞不開、野地照跑', weak: '看到肉會被拉走、哨音一響就暴衝', counter: '丟豬肉引開；收韁可不受吸引但變慢', road: '寬路、野地' },
  };
  // 事件：warn 預警秒數、ttl 生效後秒數、cd 冷卻、pri 優先、grp 互斥群組、cost 預算
  Q.KEVENTS = {
    sanbao: { n: '三寶騎士', ic: '🛵', warn: 2, ttl: 7, cd: 16, pri: 2, grp: 'road', cost: 1,
      avoid: '看到路邊閃燈就換線或減速', exploit: '近身閃過送一點氮氣／體力；暴衝山豬撞倒他會留下路障', recover: '被撞打轉 1 秒多；摔車的路障 3 秒後消失' },
    food: { n: '肉販掉豬肉', ic: '🚚', warn: 2, ttl: 0.6, cd: 20, pri: 1, grp: 'drop', cost: 1,
      avoid: '從豬肉旁邊開過', exploit: '撿起豬肉當道具，丟在後面引開山豬；山豬吃了會加速', recover: '豬肉 14 秒後消失' },
    police: { n: '警察臨檢', ic: '🚓', warn: 3, ttl: 10, cd: 28, pri: 3, grp: 'road', cost: 1, limit: 0.62, len: 16, stop: 1,
      avoid: '看到限速牌就減速，照限速通過沒事', exploit: '攔人時吹哨，附近山豬受驚暴衝（山豬玩家可以拿來衝刺）', recover: '攔停 1 秒；護身公文可擋' },
  };
  // 混亂版專用道具（不進 Q.KITEMS，經典道具箱抽不到）
  Q.CHAOS_ITEMS = { meat: { n: '豬肉', ic: '🥩', d: '丟在車後，附近的山豬會被吸過去' } };
  // 導演硬限制
  Q.KDIR = { tick: 0.5, quiet: 8, gcd: 7, live: 2, perLap: 3, perRace: 7, chainDepth: 2, chainPerMin: 4,
    ahead: 26, foodMax: 8, foodTTL: 14, stuck: 4, whistle: 25, near: [1.6, 3.6] };

  const cx = (st) => st.cx;
  // mulberry32：狀態存在 st.cx.rs（整數），同種子同順序就同結果
  const rand = (st) => { const c = cx(st); let t = (c.rs = (c.rs + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const log = (st, e) => { const c = cx(st); c.clog.push({ t: +st.t.toFixed(2), ...e }); if (c.clog.length > 64) c.clog.shift(); };
  const fx = (st, k, f, n) => st.events.push({ k, x: Math.round(f.x), y: Math.round(f.y || 0), z: Math.round(f.z), n });
  const HW = () => Q.TRACK.w / 2;

  Q.chaos = {
    rand,
    // 線上相容版本：客戶端在 popReady 回報 chaos: V。快照、事件或大廳欄位改了就加一；房主開混亂版時，沒回報同一版的真人（舊版）不能開局
    // 2：大廳每人選載具（客戶端送 {t:'car'}，舊版不會送）
    V: 2,
    ok: (players) => players.every((p) => !p.slot || p.cpu || p.chaos === Q.chaos.V),
    // 合法載具名：只認字串、Q.VEHICLES 自己的鍵（constructor 等原型鍵、陣列都不算）。選單、大廳、開局共用
    isCar: (k) => typeof k === 'string' && Object.hasOwn(Q.VEHICLES, k),
    // 選單「規則」：網址 ?chaos=1&car= 優先，否則本機上次選的；回傳 '' 經典或載具名，未知載具當普通卡丁車
    rule: (q, saved) => { const k = q.has('chaos') ? q.get('car') || 'kart' : saved || ''; return k && (Q.chaos.isCar(k) ? k : 'kart'); },
    // opt: { seed, car（真人預設載具）, by（{slot: 載具}，線上大廳每人選的、房主已驗證）, cars（電腦對手依序輪用） }
    init(st, opt = {}) {
      const seed = (opt.seed >>> 0) || 1;
      st.cx = { seed, rs: seed, n: 0, ev: [], food: [], clog: [], ccd: {}, caff: {}, next: 0, gcdT: 0, used: 0, laps: {}, chains: [] };
      const cpu = opt.cars || ['boar', 'walker', 'kart', 'boar', 'walker', 'kart'];
      let i = 0;
      for (const f of st.fighters) {
        const want = f.cpu && f.team === 1 ? cpu[i++ % cpu.length] : opt.by?.[f.slot] || opt.car;
        f.car = Q.chaos.isCar(want) ? want : 'kart';
        const V = Q.VEHICLES[f.car];
        Object.assign(f, { sta: V.sta ? V.sta.max : 0, pant: 0, wild: 1, bolt: 0, hold: 0, eat: 0, stk: 0, cprev: 0 });
      }
      return st;
    },
    // 這一格的載具數值（含喘、暴衝、吃東西、收韁）
    car(st, f) {
      const V = Q.VEHICLES[f.car] || Q.VEHICLES.kart;
      let vmax = V.vmax;
      if (f.pant > 0) vmax *= 0.5;
      if (f.eat > 0) vmax *= 0.3;
      if (f.bolt > 0) vmax *= V.bolt ? V.bolt.x : 1;
      else if (V.v === 'tame' && !f.wild) vmax *= 0.92;
      return { vmax, acc: V.acc, turn: V.turn, offX: V.offX, mass: V.mass, spinX: V.spinX, v: V.v };
    },
    // 規則前處理玩家按鍵：暴衝、攔停、吃東西、山豬被食物拉、加速鍵改意義。回傳給經典規則用的按鍵
    input(st, f, raw) {
      const V = Q.VEHICLES[f.car] || Q.VEHICLES.kart, press = raw & ~(f.cprev | 0); f.cprev = raw;
      if (f.hold > 0) return raw & ~(K.U | K.V | K.A);   // 攔停優先：不能踩油門、衝刺、用道具（咖啡）
      let b = raw;
      if (V.v !== 'nitro') {
        b &= ~K.V;
        if (press & K.V) {
          if (V.v === 'sprint' && !(f.pant > 0) && f.sta >= V.sta.sprint) { f.sta -= V.sta.sprint; f.boost = Math.max(f.boost, 1); fx(st, 'kboost', f, f.slot); }
          if (V.v === 'tame') { f.wild = f.wild ? 0 : 1; fx(st, 'ktame', f, f.slot); }
        }
      }
      if (f.bolt > 0) return K.U;   // 暴衝：方向盤沒用、一路往前
      if (f.eat > 0) b &= ~(K.U | K.V);
      if (V.lure && f.wild && !(f.eat > 0) && !(f.spin > 0)) {   // 打轉中不被肉拉
        const m = this.lureOf(st, f);
        if (m && (Math.round(st.t / DT) % 5) < 3) {   // 約六成時間被肉拉著走，玩家還搶得回來
          const d = Math.atan2(Math.sin(Math.atan2(m.x - f.x, m.z - f.z) - f.h), Math.cos(Math.atan2(m.x - f.x, m.z - f.z) - f.h));
          if (Math.abs(d) > 0.06) b = (b & ~(K.L | K.R)) | (d > 0 ? K.L : K.R);
        }
      }
      return b;
    },
    lureOf(st, f) {
      const V = Q.VEHICLES[f.car]; if (!V || !V.lure) return null;
      let best = null, bd = V.lure.r ** 2;
      for (const m of cx(st).food) {
        if (st.t < (m.arm || 0)) continue;
        const dx = m.x - f.x, dz = m.z - f.z, d = dx * dx + dz * dz;
        if (d < bd && dx * Math.sin(f.h) + dz * Math.cos(f.h) > 0.2 * Math.sqrt(d)) { bd = d; best = m; }
      }
      return best;
    },
    throwMeat(st, f) {
      const c = cx(st); if (!c) return;
      c.food.push({ x: f.x - Math.sin(f.h) * 3, y: f.gy, z: f.z - Math.cos(f.h) * 3, t1: st.t + Q.KDIR.foodTTL, src: f.slot, arm: st.t + 0.5 });
      if (c.food.length > Q.KDIR.foodMax) c.food.shift();
      fx(st, 'kmeat', f, f.slot);
    },
    // 連鎖是否還能發生：深度與每分鐘上限
    chainOK(st, dep) {
      const c = cx(st), D = Q.KDIR;
      c.chains = c.chains.filter((t) => st.t - t < 60);
      return dep <= D.chainDepth && c.chains.length < D.chainPerMin;
    },
    chain(st, k, from, dep, who) { cx(st).chains.push(st.t); log(st, { k, id: ++cx(st).n, from, dep, who }); return cx(st).n; },
    // 每格：體力、計時、事件規則、食物、卡住救援、導演
    step(st, inputs) {
      const c = cx(st), D = Q.KDIR, fs = st.fighters;
      for (const f of fs) {
        if (f.gone || f.fin) continue;
        const V = Q.VEHICLES[f.car] || Q.VEHICLES.kart, raw = inputs[f.slot] | 0;
        for (const k of ['pant', 'hold', 'bolt']) if (f[k] > 0) f[k] = Math.max(0, f[k] - DT);
        if (f.bolt <= 0 && f.boltFrom !== undefined) delete f.boltFrom;
        if (f.bolt > 0 && f.wall > 0.35) f.bolt = 0;   // 暴衝撞牆就停
        if (f.eat > 0 && (f.eat -= DT) <= 0) { f.eat = 0; f.boost = Math.max(f.boost, V.lure.boost); fx(st, 'keat', f, f.slot); }
        if (V.sta) {   // 步輪車體力：越快踩越累（慢慢踩幾乎不耗），放開回得快；用完喘一下
          const on = (raw & K.U) && !(f.spin > 0) && !(f.hold > 0) && f.v > 2, k = Math.min(1, f.v / (Q.KART.vmax * V.vmax)) ** 2;
          if (on && !(f.pant > 0)) f.sta += (V.sta.regen * 0.25 * (1 - k) - V.sta.drain * k) * DT;
          else f.sta += V.sta.regen * DT;
          f.sta = Math.min(V.sta.max, f.sta);
          if (f.sta <= 0) { f.sta = 0; f.pant = V.sta.pant; fx(st, 'kpant', f, f.slot); }
        }
        // 卡住救援：按著油門 4 秒還幾乎不動 → 拖吊回路中央
        f.stk = (raw & K.U) && !(f.spin > 0) && !(f.hold > 0) && !(f.eat > 0) && Math.abs(f.v) < 1 && st.intro <= 0 ? f.stk + DT : 0;
        if (f.stk > D.stuck) {
          const p = Q.trackPt(f.prog, 0);
          Object.assign(f, { x: p.x, z: p.z, y: p.y + Q.rampH(f.prog, 0), gy: p.y + Q.rampH(f.prog, 0), h: p.h, ti: p.i, v: 0, kx: 0, kz: 0, fly: 0, vy: 0, stk: 0, bolt: 0 });
          fx(st, 'ktow', f, f.slot); log(st, { k: 'tow', id: ++c.n, from: -1, dep: 0, who: f.slot });
        }
        // 食物：山豬（野性）吃、其他人撿成道具
        c.food = c.food.filter((m) => {
          if (st.t < (m.arm || 0) || (m.x - f.x) ** 2 + (m.z - f.z) ** 2 > 1.5 ** 2 || Math.abs(f.y - m.y) > 1.5) return true;
          if (V.lure && f.wild) { f.eat = V.lure.eat; fx(st, 'keat', f, f.slot); return false; }
          if (!f.it) { f.it = 'meat'; fx(st, 'kitem', f, f.slot); return false; }
          return true;
        });
      }
      c.food = c.food.filter((m) => st.t < m.t1);
      for (const e of c.ev) this[e.k](st, e);
      c.ev = c.ev.filter((e) => st.t < e.t1);
      if (st.t >= c.next) { c.next = st.t + D.tick; this.direct(st); }
    },
    // 導演：開場安靜期、全域冷卻、同時數量、每圈與整局預算 → 選最久沒被影響的車 → 依優先加權抽事件 → 放到他前方
    direct(st) {
      const c = cx(st), D = Q.KDIR, t = st.t;
      if (st.intro > 0 || t < D.quiet || t < c.gcdT || st.over) return;
      if (c.ev.filter((e) => e.dep === 0).length >= D.live || c.used >= D.perRace) return;
      const lead = st.fighters.reduce((a, f) => (f.gone || f.fin ? a : Math.max(a, f.prog)), -1e9), lap = Q.trackLap(lead);
      if ((c.laps[lap] || 0) >= D.perLap) return;
      const can = st.fighters.filter((f) => !f.gone && !f.fin).sort((a, b) => (c.caff[a.slot] ?? -1) - (c.caff[b.slot] ?? -1) || a.slot - b.slot);
      for (const f of can) {
        const kinds = Object.entries(Q.KEVENTS).filter(([k, E]) => t >= (c.ccd[k] || 0) && !c.ev.some((e) => Q.KEVENTS[e.k].grp === E.grp));
        if (!kinds.length) return;
        let r = rand(st) * kinds.reduce((a, [, E]) => a + E.pri, 0), pick = kinds[0];
        for (const kv of kinds) if ((r -= kv[1].pri) < 0) { pick = kv; break; }
        const [k, E] = pick, s = f.prog + Math.max(D.ahead, Math.max(0, f.v) * (E.warn + 0.5) + 10);
        if (!this.safe(s, (E.len || 10) + 6)) continue;
        const side = rand(st) < 0.5 ? -1 : 1, p = Q.trackPt(s, side * (HW() + 1.5));
        const e = { id: ++c.n, k, s, lat: side * (HW() + 1.5), x: p.x, y: p.y, z: p.z, h: p.h, born: t, t0: t + E.warn, t1: t + E.warn + E.ttl, dep: 0, from: -1, who: f.slot, side, pass: [] };
        c.ev.push(e); c.ccd[k] = t + E.cd; c.gcdT = t + D.gcd; c.used++; c.laps[lap] = (c.laps[lap] || 0) + 1; c.caff[f.slot] = t;
        log(st, { k, id: e.id, from: -1, dep: 0, who: f.slot });
        return;
      }
    },
    // 只放在一般街道：避開起點、地下道、跳台、辦公室支線與終點
    safe(s, len) {
      const P = Q.trackPath, U = Q.kartUnder;
      if (s < 20 || s + len > P.branch - 20) return false;
      for (let d = -6; d <= len + 6; d += 4) {
        const q = s + d, local = q - (Q.trackLap(q) - 1) * P.L;
        if (Q.kartZone(q) !== 'street' || U.under(q, 12)) return false;
        if (Q.TRACK.ramps.some((r) => Math.abs(local - r.at * P.L) < 14)) return false;
      }
      return true;
    },
    // ===== 各事件規則（預警期間只顯示，不影響任何車）=====
    sanbao(st, e) {
      if (st.t < e.t0) return;
      const W = HW() + 1.5, R = 1.5;
      if (e.down) {   // 摔車：原地變路障，撞到掉速被推開
        for (const f of st.fighters) {
          if (f.gone || f.fin || (f.x - e.x) ** 2 + (f.z - e.z) ** 2 > R * R) continue;
          const d = Math.hypot(f.x - e.x, f.z - e.z) || 1; f.kx += (f.x - e.x) / d * 4; f.kz += (f.z - e.z) / d * 4;
          if (!(f.wall > 0)) { f.v *= 0.5; f.wall = 0.4; fx(st, 'kwall', f, f.slot); }
        }
        return;
      }
      e.lat -= e.side * 3.2 * DT;   // 慢慢橫越馬路
      const p = Q.trackPt(e.s, e.lat); e.x = p.x; e.y = p.y; e.z = p.z;
      if (Math.abs(e.lat) > W && Math.sign(e.lat) === -e.side) { e.t1 = st.t; return; }
      for (const f of st.fighters) {
        if (f.gone || f.fin || Math.abs(f.y - e.y) > 2) continue;
        const d = Math.hypot(f.x - e.x, f.z - e.z);
        if (d < R) {
          if (f.bolt > 0 && f.boltFrom !== undefined && this.chainOK(st, f.boltDep + 1)) {   // 連鎖：暴衝山豬撞倒三寶
            e.down = true; e.t1 = st.t + 3; e.dep = f.boltDep + 1; this.chain(st, 'fall', f.boltFrom, e.dep, f.slot); fx(st, 'kfall', e, f.slot); return;
          }
          Q.kHit(st, f); e.down = true; e.t1 = st.t + 3; fx(st, 'kfall', e, f.slot); log(st, { k: 'fall', id: ++cx(st).n, from: e.id, dep: e.dep, who: f.slot }); return;
        }
        if (d < Q.KDIR.near[1] && d > Q.KDIR.near[0] && !e.pass.includes(f.slot)) {   // 驚險閃過：給一點獎勵
          e.pass.push(f.slot);
          const V = Q.VEHICLES[f.car] || Q.VEHICLES.kart;
          if (V.v === 'nitro') { f.n = (f.n || 0) + 0.5; if (f.n >= 1 && f.nb < Q.KART.nitro.max) { f.n -= 1; f.nb++; } f.n = Math.min(f.n, 0.99); }
          else if (V.sta) f.sta = Math.min(V.sta.max, f.sta + 30);
          else f.boost = Math.max(f.boost, 0.6);
          fx(st, 'kclose', f, f.slot);
        }
      }
    },
    food(st, e) {
      if (st.t < e.t0 || e.drop) return;
      e.drop = true;
      for (let i = 0; i < 3; i++) {
        const p = Q.trackPt(e.s + i * 4, (i - 1) * 3);
        cx(st).food.push({ x: p.x, y: p.y, z: p.z, t1: st.t + Q.KDIR.foodTTL, src: -1, ev: e.id });
      }
      while (cx(st).food.length > Q.KDIR.foodMax) cx(st).food.shift();
      st.events.push({ k: 'kmeat', x: Math.round(e.x), y: Math.round(e.y), z: Math.round(e.z), n: -1 });
    },
    police(st, e) {
      if (st.t < e.t0) return;
      const E = Q.KEVENTS.police, lim = E.limit * Q.KART.vmax;
      for (const f of st.fighters) {
        if (f.gone || f.fin || e.pass.includes(f.slot) || f.prog < e.s - 2 || f.prog > e.s + E.len) continue;
        e.pass.push(f.slot);
        if (f.v <= lim) continue;
        if (f.ksh > 0) { f.ksh = 0; fx(st, 'kblock', f, f.slot); continue; }
        f.v = Math.min(f.v, 3); f.hold = E.stop; f.boost = 0; f.bolt = 0; fx(st, 'kcop', f, f.slot);
        log(st, { k: 'stop', id: ++cx(st).n, from: e.id, dep: e.dep, who: f.slot });
        for (const b of st.fighters) {   // 連鎖：哨音驚動附近山豬
          const V = Q.VEHICLES[b.car];
          if (b === f || !V || !V.bolt || b.gone || b.fin || b.bolt > 0 || Math.hypot(b.x - f.x, b.z - f.z) > Q.KDIR.whistle || !this.chainOK(st, e.dep + 1)) continue;
          b.bolt = V.bolt.t * (b.wild ? 1 : 0.5); b.boltDep = e.dep + 1;
          b.boltFrom = this.chain(st, 'bolt', e.id, b.boltDep, b.slot); fx(st, 'kbolt', b, b.slot);
        }
      }
    },
    // 電腦用同一套看得到的資訊應對：減速過臨檢、閃三寶、步輪車省體力、山豬一直野性
    ai(st, f, m, bits) {
      const V = Q.VEHICLES[f.car] || Q.VEHICLES.kart, c = cx(st);
      for (const e of c.ev) {
        const ahead = e.s - f.prog;
        if (e.k === 'police' && ahead > -2 && ahead < 30 + f.v && st.t > e.t0 - 1.5 && !e.pass.includes(f.slot) && f.v > Q.KEVENTS.police.limit * Q.KART.vmax - 1.5) bits = (bits & ~(K.U | K.V)) | K.D;
        if (e.k === 'sanbao' && ahead > 0 && ahead < 22 && st.t > e.t0 - 1) {
          const me = Q.trackNear(f.x, f.z, f.ti).lat, away = e.lat > me ? K.R : K.L;   // 往騎士的另一邊閃
          if (Math.abs(e.lat - me) < 4) bits = (bits & ~(K.L | K.R)) | away;
        }
      }
      if (V.sta) {
        if (f.sta < 12) m.rest = true; else if (f.sta > 45) m.rest = false;
        if (m.rest) bits &= ~K.U;
        if (f.sta > 80 && (bits & K.U) && f.v > 12) bits |= K.V;
      }
      if (V.v === 'tame') bits = (bits & ~K.V) | (f.wild ? 0 : K.V);   // 電腦山豬一直保持野性
      return bits;
    },
  };
})(window.Q);
